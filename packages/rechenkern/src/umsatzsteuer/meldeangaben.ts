import type { Buchhaltung, Buchung, Firma } from "../buchungen/format.ts";
import { abziehbareVorsteuer } from "../buchungen/gemischt.ts";
import { type Tag, jahrVon, monatVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { leseZeitraum, monateIm } from "./zeitraum.ts";

/**
 * Ergebnis der einen Prüfung, die alle Befehle und die App nutzen.
 * Sie rechnet keinen Zeitraum aus, sie findet nur Angaben, die nicht zusammenpassen.
 */
export interface Meldepruefung {
  /** Die Datei widerspricht sich. Nichts wird gerechnet. */
  fehler: string[];
  /** Ob je Monat oder je Quartal gilt, lässt sich so nicht sagen. „fristen“ bricht ab, sonst wie `klaeren`. */
  unentscheidbar: string[];
  /** Zeitraum oder Frist kann falsch sein, bis das geklärt ist. */
  klaeren: string[];
  hinweise: string[];
  /** In der Datei steht „monat“, nach den Steuerbeträgen gilt das Quartal. */
  monatStattQuartal: boolean;
}

/** Beginn in diesem oder im letzten Jahr */
export const istGruender = (beginn: Tag, jahr: number): boolean => jahrVon(beginn) >= jahr - 1;

const STEUERPFLICHTIG = new Set(["regel-19", "regel-7"]);
const OHNE_STEUER = new Set(["steuerfrei-ohne-vorsteuer", "kein-umsatz"]);
const empfaengerSchuldet = (b: Buchung): boolean => (b.art === "ausgabe" || b.art === "anlage") && /^(13b|eu-erwerb)/.test(b.steuerfall);
const ids = (buchungen: readonly Buchung[]): string => buchungen.map((b) => `„${b.id}“`).join(", ");

function ziehtVorsteuerAb(firma: Firma, b: Buchung): boolean {
  if (b.art !== "ausgabe" && b.art !== "anlage") return false;
  return empfaengerSchuldet(b) ? b.vorsteuerabzug : abziehbareVorsteuer(firma, b) !== 0;
}

/** Summe der Voranmeldungen des Vorjahres mit der abgezogenen Sondervorauszahlung. null, wenn ein Monat fehlt. */
function summeVorjahr({ jahr, firma, umsatzsteuerangaben: a }: Buchhaltung): Cent | null {
  const liste = a?.voranmeldungenVorjahr ?? null;
  if (liste === null) return null;
  const gemeldet = new Set(liste.flatMap((v) => monateIm(leseZeitraum(v.zeitraum))));
  const erster = firma.gruendung !== null && jahrVon(firma.gruendung) === jahr - 1 ? monatVon(firma.gruendung) : 1;
  for (let m = erster; m <= 12; m++) if (!gemeldet.has(m)) return null;
  return summe(liste.map((v) => v.betrag)) + (a?.sondervorauszahlungVorjahr ?? 0);
}

function pruefeSteuerfrei({ firma, buchungen, umsatzsteuerangaben: a }: Buchhaltung, imVorjahr: Cent | null, p: Meldepruefung): void {
  const feld = "umsatzsteuerangaben: „nurSteuerfreieUmsaetze“ steht auf true";
  const pflichtig = buchungen.filter((b) => b.art === "einnahme" && STEUERPFLICHTIG.has(b.steuerfall));
  const andere = buchungen.filter((b) => b.art === "einnahme" && !STEUERPFLICHTIG.has(b.steuerfall) && !OHNE_STEUER.has(b.steuerfall));
  const vorsteuer = buchungen.filter((b) => ziehtVorsteuerAb(firma, b));
  const ohneVorsteuer = buchungen.filter((b) => empfaengerSchuldet(b) && !ziehtVorsteuerAb(firma, b));

  if (pflichtig.length > 0) p.fehler.push(`${feld}, aber es gibt Einnahmen mit Umsatzsteuer: ${ids(pflichtig)}. Beides zusammen geht nicht. Bitte auf false ändern oder die Buchungen prüfen.`);
  if (vorsteuer.length > 0) p.fehler.push(`${feld}, aber hier wird Vorsteuer abgezogen: ${ids(vorsteuer)}. Gemeint sind nur Umsätze ohne Vorsteuerabzug. Bitte bei den Buchungen „vorsteuerabzug“: false eintragen oder die Angabe auf false ändern.`);
  if (andere.length > 0) p.klaeren.push(`${feld}. Diese Einnahmen passen vielleicht nicht dazu, weil sie Vorsteuerabzug erlauben oder nicht steuerfrei sind: ${ids(andere)}. Im Zweifel auf false ändern.`);

  const betraege: [string, Cent | null | undefined][] = [["steuerVorjahr", a?.steuerVorjahr], ["voranmeldungenVorjahr", imVorjahr], ["erwarteteSteuer", a?.erwarteteSteuer]];
  const mitSteuer = betraege.flatMap(([name, betrag]) => (betrag ? [`„${name}“ ergibt ${alsText(betrag)}`] : []));
  if (mitSteuer.length > 0) {
    p.unentscheidbar.push(`${feld}, aber ${mitSteuer.join(" und ")}. Ohne steuerpflichtige Umsätze und Vorsteuer müssten es 0,00 € sein. Bitte die Angaben prüfen. Kommt die Steuer nur aus § 13b UStG oder Waren aus dem EU-Ausland, frag beim Finanzamt nach: Ob Gründer dann jeden Monat melden, ist amtlich nicht ausdrücklich geregelt.`);
  }
  if (ohneVorsteuer.length > 0 && firma.gruendung !== null) {
    p.hinweise.push(`Offen: Du machst nur steuerfreie Umsätze, schuldest aber Steuer aus ${ids(ohneVorsteuer)}. Ob Gründer dann jeden Monat melden, ist amtlich nicht ausdrücklich geregelt. Bitte beim Finanzamt nachfragen.`);
  }
}

/** Prüft, ob Rhythmus, Beginn, Steuerbeträge und Buchungen zusammenpassen. */
export function pruefeMeldeangaben(buchhaltung: Buchhaltung): Meldepruefung {
  const { jahr, firma, buchungen, umsatzsteuerangaben: a } = buchhaltung;
  const p: Meldepruefung = { fehler: [], unentscheidbar: [], klaeren: [], hinweise: [], monatStattQuartal: false };
  if (firma.umsatzsteuer === "kleinunternehmer") return p;
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const gruenderMonatlich = wissen.wert("gruenderMonatlich") === 1;
  const beginn = firma.gruendung;
  const gruender = beginn !== null && istGruender(beginn, jahr);
  const { voranmeldung } = firma;
  // Vor 2027 hängt nichts an diesen Angaben, solange sie niemand macht. Dann fehlt auch der Vergleich.
  if (!gruenderMonatlich && !a && !(gruender && voranmeldung === "befreit")) return p;

  const grenze = wissen.wert("grenzeMonatlich");
  const grenzeBefreiung = wissen.wert("grenzeBefreiung");
  const steuerfrei = a?.nurSteuerfreieUmsaetze === true;
  const imJahr = beginn !== null && jahrVon(beginn) === jahr;
  const imVorjahr = summeVorjahr(buchhaltung);
  if (steuerfrei) pruefeSteuerfrei(buchhaltung, imVorjahr, p);

  const sonderfall = a?.sonderfall ?? "keiner";
  if (sonderfall === "organschaft") {
    p.klaeren.push("Laut Datei gehört die Firma steuerlich zu einer anderen („organschaft“). Das wird nicht unterstützt. Meist meldet dann nur die andere Firma. Bitte mit Finanzamt oder Steuerberatung klären.");
  } else if (sonderfall !== "keiner") {
    const text = `Sonderfall „${sonderfall}“: Hier kann ab der tatsächlichen Tätigkeit, der Übernahme oder der Umwandlung in diesem und im folgenden Jahr die Meldung je Monat gelten (§ 18 Abs. 2 Satz 5 UStG, Umsatzsteuer-Anwendungserlass Abschnitt 18.7). Das Programm prüft es nicht.`;
    if (voranmeldung === "monat") p.hinweise.push(text);
    else p.klaeren.push(`${text} In der Datei steht „${voranmeldung}“. Bitte mit dem Finanzamt klären. Liegt es länger zurück, trag „keiner“ ein.`);
  }

  if (gruenderMonatlich && beginn === null && voranmeldung !== "monat" && !steuerfrei) {
    p.klaeren.push(`Hast du ${jahr - 1} oder ${jahr} angefangen? Dann meldest du ${jahr} meist jeden Monat, ${voranmeldung === "befreit" ? "eine Befreiung gibt es nicht" : "nicht je Quartal"}. Trag „gruendung“ ein und prüf es mit „pnpm steuern fristen“.`);
  }
  const immerMonatlich = gruender && gruenderMonatlich && !steuerfrei;
  if (beginn !== null && gruender && !steuerfrei) {
    const ausnahme = a?.nurSteuerfreieUmsaetze === false ? "" : " Ausnahme: Es fällt keine Umsatzsteuer an, weil du nur steuerfreie Umsätze ohne Vorsteuerabzug machst („nurSteuerfreieUmsaetze“).";
    const ab = `Beginn am ${tagAlsText(beginn)}`;
    if (immerMonatlich && voranmeldung !== "monat") {
      p.klaeren.push(`${ab}: ${jahr} meldest du jeden Monat${voranmeldung === "befreit" ? "" : ", nicht je Quartal"} (§ 18 Abs. 2 Satz 4 UStG).${voranmeldung === "befreit" ? " Eine Befreiung gibt es für Gründer nicht." : ""}${ausnahme} Prüf es mit „pnpm steuern fristen“.`);
    } else if (voranmeldung === "befreit") {
      p.klaeren.push(`${ab}: Im Jahr des Beginns und im Jahr danach gibt es keine Befreiung (Umsatzsteuer-Anwendungserlass Abschnitt 18.7 Abs. 5).${ausnahme} Prüf mit „pnpm steuern fristen“, ob du je Monat oder je Quartal meldest.`);
    }
  }

  const vorBeginn = beginn === null ? [] : buchungen.filter((b) => b.art === "einnahme" && b.leistungsdatum < beginn);
  if (beginn !== null && vorBeginn.length > 0) p.klaeren.push(`Diese Einnahmen liegen vor dem Beginn der Tätigkeit am ${tagAlsText(beginn)}: ${ids(vorBeginn)}. Bitte „gruendung“ oder das Datum prüfen.`);
  if (imJahr && (a?.steuerVorjahr || a?.voranmeldungenVorjahr?.some((v) => v.betrag !== 0) || a?.sondervorauszahlungVorjahr)) {
    p.klaeren.push(`Laut „gruendung“ hast du erst ${jahr} angefangen, für ${jahr - 1} ist aber Umsatzsteuer angegeben. Stimmt der Beginn? Gerechnet wird ohne die Beträge aus ${jahr - 1}.`);
  }
  if (beginn !== null && !imJahr && (a?.erwarteteSteuer ?? null) !== null) {
    p.hinweise.push(`„erwarteteSteuer“ zählt nur bei Beginn in ${jahr}. Der Betrag wird nicht benutzt.`);
  }

  pruefeSteuerhoehe();
  return p;

  function pruefeSteuerhoehe(): void {
    const imGanzenJahr = (steuer: Cent): Cent => (beginn !== null && jahrVon(beginn) === jahr - 1 ? anteil(steuer, 12, 13 - monatVon(beginn)) : steuer);
    const erklaert = a?.steuerVorjahr ?? null;
    if (!imJahr && erklaert !== null && imVorjahr !== null && erklaert !== imVorjahr) {
      const stufe = (steuer: Cent): number => [-grenze - 1, grenzeBefreiung, grenze].filter((g) => imGanzenJahr(steuer) > g).length;
      const text = `„steuerVorjahr“ ist ${alsText(erklaert)}, die Voranmeldungen ${jahr - 1} ergeben zusammen ${alsText(imVorjahr)}.`;
      if (stufe(erklaert) === stufe(imVorjahr) || immerMonatlich) p.hinweise.push(`${text} Das kann an der Jahreserklärung liegen und ändert nicht, wie oft du meldest.`);
      else p.klaeren.push(`${text} Davon hängt ab, wie oft du meldest. Hat die Jahreserklärung den Betrag geändert, gilt „steuerVorjahr“ (Umsatzsteuer-Anwendungserlass Abschnitt 18.2 Abs. 3). Sonst bitte die Angaben berichtigen.`);
    }
    if (immerMonatlich) return;
    const steuer = imJahr ? (a?.erwarteteSteuer ?? null) : (erklaert ?? imVorjahr);
    if (steuer === null) return;
    const jahressteuer = imJahr ? steuer : imGanzenJahr(steuer);
    const was = `Die Umsatzsteuer ${imJahr ? `für ${jahr}` : `für ${jahr - 1}`} beträgt nach deinen Angaben ${alsText(jahressteuer)}${jahressteuer === steuer ? "" : " (auf ein ganzes Jahr umgerechnet)"}.`;
    if (voranmeldung === "quartal" && jahressteuer > grenze) p.klaeren.push(`${was} Über ${alsText(grenze)} meldest du je Monat, nicht je Quartal (§ 18 Abs. 2 Satz 2 UStG). Bitte „voranmeldung“ oder die Angaben prüfen.`);
    if (voranmeldung === "befreit" && jahressteuer > grenzeBefreiung) p.klaeren.push(`${was} Eine Befreiung gibt es in der Regel nur bis ${alsText(grenzeBefreiung)} (§ 18 Abs. 2 Satz 3 UStG). Hast du einen Bescheid vom Finanzamt? Sonst meldest du ${jahressteuer > grenze ? "je Monat" : "je Quartal"}.`);
    if (voranmeldung === "monat" && jahressteuer <= grenze) {
      p.monatStattQuartal = true;
      p.hinweise.push(`${was} Danach meldest du je Quartal. In der Datei steht „monat“. Das ist richtig, wenn das Finanzamt es verlangt oder du es wirksam gewählt hast (§ 18 Abs. 2a UStG).`);
    }
  }
}

export const alsKlaeren = (texte: readonly string[]): string[] => texte.map((t) => `Bitte klären: ${t}`);

/** Alle Warnungen in der Form, in der jeder Befehl und die App sie zeigen. */
export const meldehinweise = (p: Meldepruefung): string[] => [...alsKlaeren([...p.unentscheidbar, ...p.klaeren]), ...p.hinweise];
