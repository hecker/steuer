import type { Buchhaltung, Buchung, Firma } from "../buchungen/format.ts";
import { abziehbareVorsteuer } from "../buchungen/gemischt.ts";
import { type Tag, jahrVon, monatVon, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { leseZeitraum, monateIm, zeitraeumeImJahr } from "./zeitraum.ts";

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

interface Vorjahr {
  /** Kennzahl 83 aller genannten Voranmeldungen und die abgezogene Sondervorauszahlung */
  summe: Cent;
  /** Monate ab dem Beginn, für die nichts genannt ist */
  fehlend: string[];
  /** Zeiträume, die vor dem Beginn enden */
  vorBeginn: string[];
  /** Je Monat gemeldet, aber Kennzahl 39 ist nicht genannt. Dann kann in der Summe etwas fehlen. */
  abzugOffen: boolean;
  nurQuartale: boolean;
}

function voranmeldungenVorjahr({ jahr, firma: { gruendung }, umsatzsteuerangaben: a }: Buchhaltung): Vorjahr | null {
  const liste = a?.voranmeldungenVorjahr ?? null;
  if (liste === null || liste.length === 0) return null;
  const zeitraeume = liste.map((v) => leseZeitraum(v.zeitraum));
  const gemeldet = new Set(zeitraeume.flatMap(monateIm));
  const alle = zeitraeumeImJahr(jahr - 1, "monat").filter((z) => gruendung === null || z.bis >= gruendung);
  const abzug = a?.sondervorauszahlungVorjahr ?? null;
  return {
    summe: summe(liste.map((v) => v.betrag)) + (abzug ?? 0),
    fehlend: alle.filter((z) => !gemeldet.has(monatVon(z.bis))).map((z) => z.schluessel),
    vorBeginn: zeitraeume.filter((z) => gruendung !== null && z.bis < gruendung).map((z) => z.schluessel),
    abzugOffen: abzug === null && zeitraeume.some((z) => z.schluessel.endsWith("-12")),
    nurQuartale: zeitraeume.every((z) => z.rhythmus === "quartal"),
  };
}

/** Beträge, die zu „nur steuerfreie Umsätze“ nicht passen, solange keine Steuer nach § 13b UStG dahintersteckt */
function betraegeMitSteuer({ jahr, firma: { gruendung }, umsatzsteuerangaben: a }: Buchhaltung): string[] {
  const alle: [string, Cent | null | undefined][] = [["erwarteteSteuer", a?.erwarteteSteuer]];
  // Beträge aus einem Jahr vor dem Beginn meldet schon die Prüfung des Beginns.
  if (gruendung === null || jahrVon(gruendung) < jahr) {
    alle.push(["steuerVorjahr", a?.steuerVorjahr], ["sondervorauszahlungVorjahr", a?.sondervorauszahlungVorjahr]);
    for (const v of a?.voranmeldungenVorjahr ?? []) alle.push([v.zeitraum, v.betrag]);
  }
  const treffer = alle.flatMap(([name, betrag]) => (betrag ? [`„${name}“ mit ${alsText(betrag)}`] : []));
  return treffer.length > 4 ? [...treffer.slice(0, 3), `${treffer.length - 3} weitere Beträge`] : treffer;
}

/** Steuer des Vorjahres, bei Beginn im Vorjahr auf zwölf Monate umgerechnet. Nur 2021 bis 2026 (§ 18 Abs. 2 Satz 6 UStG). */
const imGanzenJahr = (steuer: Cent, beginn: Tag | null, jahr: number): Cent =>
  (beginn !== null && jahrVon(beginn) === jahr - 1 ? anteil(steuer, 12, 13 - monatVon(beginn)) : steuer);

function pruefeSteuerfrei(buchhaltung: Buchhaltung, haengtDavonAb: boolean, grenze: Cent, p: Meldepruefung): void {
  const { jahr, firma, buchungen, umsatzsteuerangaben: a } = buchhaltung;
  const beginn = firma.gruendung;
  const imJahr = beginn !== null && jahrVon(beginn) >= jahr;
  const steuer = (imJahr ? a?.erwarteteSteuer : a?.steuerVorjahr) ?? 0;
  const feld = "umsatzsteuerangaben: „nurSteuerfreieUmsaetze“ steht auf true";
  const pflichtig = buchungen.filter((b) => b.art === "einnahme" && STEUERPFLICHTIG.has(b.steuerfall));
  const andere = buchungen.filter((b) => b.art === "einnahme" && !STEUERPFLICHTIG.has(b.steuerfall) && !OHNE_STEUER.has(b.steuerfall));
  const vorsteuer = buchungen.filter((b) => ziehtVorsteuerAb(firma, b));
  const ohneVorsteuer = buchungen.filter((b) => empfaengerSchuldet(b) && !ziehtVorsteuerAb(firma, b));

  if (pflichtig.length > 0) p.fehler.push(`${feld}, aber es gibt Einnahmen mit Umsatzsteuer: ${ids(pflichtig)}. Beides zusammen geht nicht. Bitte auf false ändern oder die Buchungen prüfen.`);
  if (vorsteuer.length > 0) p.fehler.push(`${feld}, aber hier wird Vorsteuer abgezogen: ${ids(vorsteuer)}. Gemeint sind nur Umsätze ohne Vorsteuerabzug. Bitte bei den Buchungen „vorsteuerabzug“: false eintragen oder die Angabe auf false ändern.`);
  if (andere.length > 0) p.klaeren.push(`${feld}. Diese Einnahmen passen vielleicht nicht dazu, weil sie Vorsteuerabzug erlauben oder nicht steuerfrei sind: ${ids(andere)}. Im Zweifel auf false ändern.`);

  const mitSteuer = betraegeMitSteuer(buchhaltung);
  if (mitSteuer.length > 0) {
    const text = `${feld}, aber es ist Umsatzsteuer angegeben: ${mitSteuer.join(", ")}. Das passt nur, wenn sie allein aus § 13b UStG oder aus Waren aus dem EU-Ausland kommt.`;
    // Lag die tatsächliche Steuer des Vorjahres über der Grenze, gilt der Monat mit und ohne Ausnahme für Gründer (§ 18 Abs. 2 Satz 2 und 4 UStG).
    const immerMonat = !imJahr && steuer > grenze;
    const falls = !haengtDavonAb ? "Wie oft du meldest, ändert sich dadurch nicht."
      : immerMonat ? "Bitte die Angaben prüfen. Jeden Monat meldest du in beiden Fällen."
      : "Sonst bitte die Angaben berichtigen. Kommt sie daher, frag beim Finanzamt nach: Ob Gründer dann jeden Monat melden, ist amtlich nicht ausdrücklich geregelt.";
    // Einen Überschuss gibt es ohne Vorsteuerabzug nie. Bei einzelnen Voranmeldungen kann es eine Berichtigung sein.
    if (steuer < 0) {
      (haengtDavonAb ? p.unentscheidbar : p.klaeren).push(`${feld}, aber „${imJahr ? "erwarteteSteuer" : "steuerVorjahr"}“ ist ein Überschuss: ${alsText(steuer)}. Ohne Vorsteuerabzug gibt es keinen. Bitte die Angaben prüfen.`);
    } else {
      (!haengtDavonAb ? p.hinweise : immerMonat ? p.klaeren : p.unentscheidbar).push(`${text} ${falls}`);
    }
  }
  if (ohneVorsteuer.length > 0 && haengtDavonAb) {
    p.hinweise.push(`Offen: Du machst nur steuerfreie Umsätze, schuldest aber Steuer aus ${ids(ohneVorsteuer)}. Ob Gründer dann jeden Monat melden, ist amtlich nicht ausdrücklich geregelt. Bitte beim Finanzamt nachfragen.`);
  }
}

/** Prüft, ob Rhythmus, Beginn, Steuerbeträge und Buchungen zusammenpassen. */
export function pruefeMeldeangaben(buchhaltung: Buchhaltung): Meldepruefung {
  const { jahr, firma, buchungen, umsatzsteuerangaben: a } = buchhaltung;
  const p: Meldepruefung = { fehler: [], unentscheidbar: [], klaeren: [], hinweise: [], monatStattQuartal: false };
  const wissen = ladeWissen("umsatzsteuer", jahr);
  const gruenderMonatlich = wissen.wert("gruenderMonatlich") === 1;
  const beginn = firma.gruendung;
  const gruender = beginn !== null && istGruender(beginn, jahr);
  const { voranmeldung } = firma;
  const nachEnde = firma.ende ? buchungen.filter((b) => (b.art === "einnahme" || b.art === "ausgabe" || b.art === "anlage") && b.leistungsdatum > (firma.ende ?? "")) : [];
  if (firma.ende && nachEnde.length > 0) p.klaeren.push(`Diese Buchungen liegen nach dem Ende der Tätigkeit am ${tagAlsText(firma.ende)}: ${ids(nachEnde)}. Die Tätigkeit endet erst, wenn alles abgewickelt ist. Bitte „ende“ oder das Datum prüfen.`);
  // Vor 2027 hängt nichts an diesen Angaben, solange sie niemand macht. Dann fehlt auch der Vergleich.
  if (!gruenderMonatlich && !a && !(gruender && voranmeldung === "befreit")) return p;

  const grenze = wissen.wert("grenzeMonatlich");
  const grenzeBefreiung = wissen.wert("grenzeBefreiung");
  const steuerfrei = a?.nurSteuerfreieUmsaetze === true;
  const imJahr = beginn !== null && jahrVon(beginn) === jahr;
  const vorjahr = voranmeldungenVorjahr(buchhaltung);

  const sonderfall = a?.sonderfall ?? "keiner";
  if (sonderfall === "organschaft") {
    p.klaeren.push("Laut Datei gehört die Firma steuerlich zu einer anderen („organschaft“). Das wird nicht unterstützt. Meist meldet dann nur die andere Firma. Bitte mit Finanzamt oder Steuerberatung klären.");
  } else if (sonderfall !== "keiner" && firma.umsatzsteuer !== "kleinunternehmer") {
    const text = `Sonderfall „${sonderfall}“: Hier kann ab der tatsächlichen Tätigkeit, der Übernahme oder der Umwandlung in diesem und im folgenden Jahr die Meldung je Monat gelten (§ 18 Abs. 2 Satz 5 UStG, Umsatzsteuer-Anwendungserlass Abschnitt 18.7). Das Programm prüft es nicht.`;
    if (voranmeldung === "monat") p.hinweise.push(text);
    else p.klaeren.push(`${text} In der Datei steht „${voranmeldung}“. Bitte mit dem Finanzamt klären. Liegt es länger zurück, trag „keiner“ ein.`);
  }

  if (beginn !== null && jahrVon(beginn) > jahr) p.fehler.push(`firma: „gruendung“ (${tagAlsText(beginn)}) liegt nach ${jahr}. Vorbereitungen für den Betrieb zählen schon als Beginn. Bitte „gruendung“ oder „jahr“ prüfen.`);
  // Private Dinge können lange vor dem Beginn gekauft sein, deshalb zählen Ausgaben nur aus diesem Jahr.
  const vorBeginn = beginn === null ? [] : buchungen.filter((b) => (b.art === "einnahme" || ((b.art === "ausgabe" || b.art === "anlage") && jahrVon(b.leistungsdatum) === jahr)) && b.leistungsdatum < beginn);
  if (beginn !== null && vorBeginn.length > 0) p.klaeren.push(`Diese Buchungen liegen vor dem Beginn der Tätigkeit am ${tagAlsText(beginn)}: ${ids(vorBeginn)}. Vorbereitungen zählen schon als Beginn. Bitte „gruendung“ oder das Datum prüfen.`);
  if (firma.umsatzsteuer === "kleinunternehmer") return p;

  if (steuerfrei) pruefeSteuerfrei(buchhaltung, gruender && gruenderMonatlich, grenze, p);
  const mitSteuer = steuerfrei && betraegeMitSteuer(buchhaltung).length > 0;
  if (gruenderMonatlich && beginn === null && voranmeldung !== "monat" && (!steuerfrei || mitSteuer)) {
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
  if (gruender && !gruenderMonatlich && mitSteuer && voranmeldung === "befreit") {
    p.klaeren.push("Im Jahr des Beginns und im Jahr danach gibt es keine Befreiung. Ob das auch gilt, wenn du nur steuerfreie Umsätze machst und trotzdem Steuer schuldest, ist amtlich nicht ausdrücklich geregelt. Hast du einen Bescheid vom Finanzamt? Sonst bitte nachfragen.");
  }

  if (imJahr && (a?.steuerVorjahr || vorjahr !== null || a?.sondervorauszahlungVorjahr)) {
    p.klaeren.push(`Laut „gruendung“ hast du erst ${jahr} angefangen, für ${jahr - 1} ist aber Umsatzsteuer angegeben${vorjahr === null ? "" : ` (Voranmeldungen: ${vorjahr.vorBeginn.join(", ")})`}. Stimmt der Beginn? Gerechnet wird ohne die Beträge aus ${jahr - 1}.`);
  }
  if (beginn !== null && !imJahr && (a?.erwarteteSteuer ?? null) !== null) {
    p.hinweise.push(`„erwarteteSteuer“ zählt nur bei Beginn in ${jahr}. Der Betrag wird nicht benutzt.`);
  }

  pruefeSteuerhoehe();
  return p;

  function pruefeSteuerhoehe(): void {
    const hochgerechnet = (steuer: Cent): Cent => (gruenderMonatlich ? steuer : imGanzenJahr(steuer, beginn, jahr));
    const erklaert = a?.steuerVorjahr ?? null;
    const stufe = (steuer: Cent): number => [-grenze - 1, grenzeBefreiung, grenze].filter((g) => hochgerechnet(steuer) > g).length;
    /** Nur wenn sich dadurch ändert, wie oft gemeldet wird, ist es eine Frage. */
    const melde = (folge: boolean, text: string): void => void (folge && !immerMonatlich ? p.klaeren : p.hinweise).push(text);
    let gemeldet: Cent | null = null;

    if (!imJahr && vorjahr !== null) {
      const { summe: zusammen, fehlend, abzugOffen } = vorjahr;
      const erklaertText = erklaert === null ? "" : `, „steuerVorjahr“ ist ${alsText(erklaert)}`;
      const hoechstens = { monat: Infinity, quartal: grenze, befreit: grenzeBefreiung }[voranmeldung];
      const folge = erklaert === null ? hochgerechnet(zusammen) > hoechstens : stufe(erklaert) !== stufe(zusammen);
      if (vorjahr.nurQuartale && (a?.sondervorauszahlungVorjahr ?? 0) > 0) {
        p.klaeren.push(`${jahr - 1} hast du je Quartal gemeldet. Dann gibt es keine Sondervorauszahlung, unter „sondervorauszahlungVorjahr“ steht aber ein Betrag. Bitte prüfen.`);
      }
      if (vorjahr.vorBeginn.length > 0) {
        p.klaeren.push(`Diese Voranmeldungen ${jahr - 1} liegen vor dem Beginn der Tätigkeit am ${tagAlsText(beginn as Tag)}: ${vorjahr.vorBeginn.join(", ")}. War der Beginn früher, kann ein anderer Meldezeitraum gelten. Bitte „gruendung“ oder die Zeiträume prüfen.`);
      }
      if (fehlend.length > 0) {
        melde(folge, `In „voranmeldungenVorjahr“ fehlen: ${fehlend.join(", ")}. Die übrigen ergeben zusammen ${alsText(zusammen)}${erklaertText}. Bitte ergänzen, bei einer Nullmeldung mit "0,00".${beginn === null ? ` Hast du erst im Lauf von ${jahr - 1} angefangen, trag „gruendung“ ein.` : ""}`);
      } else if (vorjahr.vorBeginn.length === 0) {
        gemeldet = zusammen;
        if (abzugOffen && (erklaert === null ? !immerMonatlich : erklaert > zusammen)) {
          melde(folge, `„sondervorauszahlungVorjahr“ fehlt. Wurde ${jahr - 1} eine Sondervorauszahlung abgezogen, meist im Dezember (Kennzahl 39)? Sie gehört zur Steuer dazu (§ 48 Abs. 4 UStDV). Ohne sie ergeben die Voranmeldungen ${alsText(zusammen)}${erklaertText}. Gab es keine, trag "0,00" ein.`);
          if (hochgerechnet(zusammen) <= hoechstens || voranmeldung === "monat") gemeldet = null;
        } else if (erklaert !== null && erklaert !== zusammen) {
          const text = `„steuerVorjahr“ ist ${alsText(erklaert)}, die Voranmeldungen ${jahr - 1} ergeben zusammen ${alsText(zusammen)}.`;
          melde(folge, folge && !immerMonatlich
            ? `${text} Davon hängt ab, wie oft du meldest. Hat die Jahreserklärung den Betrag geändert, gilt „steuerVorjahr“ (Umsatzsteuer-Anwendungserlass Abschnitt 18.2 Abs. 3). Sonst bitte die Angaben berichtigen.`
            : `${text} Das kann an der Jahreserklärung liegen und ändert nicht, wie oft du meldest.`);
        }
      }
    }
    if (immerMonatlich) return;
    // Erwartete Steuer zählt nur bis 2026. Danach bleibt bei Beginn in diesem Jahr nur das Vorjahr ohne Steuer.
    const steuer = !imJahr ? (erklaert ?? gemeldet) : gruenderMonatlich ? 0 : (a?.erwarteteSteuer ?? (steuerfrei ? 0 : null));
    if (steuer === null) return;
    const jahressteuer = imJahr ? steuer : hochgerechnet(steuer);
    const was = imJahr && gruenderMonatlich ? `${jahr - 1} gab es noch keine Umsatzsteuer.` : `Die Umsatzsteuer ${imJahr ? `für ${jahr}` : `für ${jahr - 1}`} beträgt nach deinen Angaben ${alsText(jahressteuer)}${jahressteuer === steuer ? "" : " (auf ein ganzes Jahr umgerechnet)"}.`;
    if (voranmeldung === "quartal" && jahressteuer > grenze) p.klaeren.push(`${was} Über ${alsText(grenze)} meldest du je Monat, nicht je Quartal (§ 18 Abs. 2 Satz 2 UStG). Bitte „voranmeldung“ oder die Angaben prüfen.`);
    if (voranmeldung === "befreit" && jahressteuer > grenzeBefreiung) p.klaeren.push(`${was} Eine Befreiung gibt es in der Regel nur bis ${alsText(grenzeBefreiung)} (§ 18 Abs. 2 Satz 3 UStG). Hast du einen Bescheid vom Finanzamt? Sonst meldest du ${jahressteuer > grenze ? "je Monat" : "je Quartal"}.`);
    // Hängt der Zeitraum von einer offenen Frage ab, steht das Quartal noch nicht fest.
    if (voranmeldung === "monat" && jahressteuer <= grenze && p.unentscheidbar.length === 0) {
      p.monatStattQuartal = true;
      p.hinweise.push(`${was} Danach meldest du je Quartal. In der Datei steht „monat“. Das ist richtig, wenn das Finanzamt es verlangt oder du es wirksam gewählt hast (§ 18 Abs. 2a UStG).`);
    }
  }
}

export const alsKlaeren = (texte: readonly string[]): string[] => texte.map((t) => `Bitte klären: ${t}`);

/** Alle Warnungen in der Form, in der jeder Befehl und die App sie zeigen. */
export const meldehinweise = (p: Meldepruefung): string[] => [...alsKlaeren([...p.unentscheidbar, ...p.klaeren]), ...p.hinweise];
