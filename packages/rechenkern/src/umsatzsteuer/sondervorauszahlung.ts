import type { Buchhaltung } from "../buchungen/format.ts";
import { jahrVon, monatVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { alsKlaeren, meldehinweise, pruefeMeldeangaben } from "./meldeangaben.ts";
import { bestimmeVoranmeldungspflicht, feiertagshinweise, pruefeSonderfall } from "./pflicht.ts";
import { type Frist, abgabefrist, leseZeitraum, monateIm, zeitraeumeImJahr } from "./zeitraum.ts";

export interface SondervorauszahlungPosition {
  kennzahl: string;
  zeile: number;
  text: string;
  /** auf ganze Cent gerundet */
  betragCent: Cent;
  /** volle Euro für „Mein ELSTER“. null: krummer Betrag, die Rundung ist amtlich offen */
  eingabe: string | null;
}

export interface Sondervorauszahlung {
  art: "sondervorauszahlung";
  jahr: number;
  firma: string;
  noetig: boolean;
  grund: string;
  /** Frist für Anmeldung und Zahlung, nur wenn nötig */
  frist: Frist | null;
  positionen: SondervorauszahlungPosition[];
  /** Kennzahl 38, auf ganze Cent gerundet */
  betragCent: Cent;
  rechenweg: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

export const SONDERVORAUSZAHLUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Vorratsgesellschaft, gekaufter Firmenmantel, Umwandlung, Organschaft (steht es unter „sonderfall“, bricht das Programm ab)",
  "Kleinunternehmer, die wegen § 13b UStG jeden Monat melden (das Programm bricht ab)",
  "Niedrigere Festsetzung auf Antrag, z. B. wegen außergewöhnlicher Umsätze im Vorjahr",
  "Ende der Tätigkeit oder Verzicht auf die Dauerfristverlängerung während des Jahres",
];

const nummer = (monat: number): string => String(monat).padStart(2, "0");

/** Summe der Vorauszahlungen des Vorjahres. Bricht ab, wenn ein Monat fehlt. */
function vorauszahlungen({ jahr, umsatzsteuerangaben: a }: Buchhaltung, ersterMonat: number): { summeCent: Cent; abzugCent: Cent; nurQuartale: boolean } {
  const fehlt: string[] = [];
  const liste = a?.voranmeldungenVorjahr ?? null;
  const abzugCent = a?.sondervorauszahlungVorjahr ?? null;
  if (liste === null) fehlt.push(`umsatzsteuerangaben: „voranmeldungenVorjahr“ fehlt. Bitte Kennzahl 83 aus jeder Voranmeldung ${jahr - 1} eintragen, Erstattungen mit Minus.`);
  if (abzugCent === null) fehlt.push(`umsatzsteuerangaben: „sondervorauszahlungVorjahr“ fehlt. Welche Sondervorauszahlung wurde im Dezember ${jahr - 1} abgezogen (Kennzahl 39)? Gab es keine, "0,00".`);
  const zeitraeume = (liste ?? []).map((v) => leseZeitraum(v.zeitraum));
  const gemeldet = new Set(zeitraeume.flatMap(monateIm));
  if (liste !== null) {
    const offen = Array.from({ length: 13 - ersterMonat }, (_, i) => ersterMonat + i).filter((m) => !gemeldet.has(m));
    if (offen.length > 0) fehlt.push(`umsatzsteuerangaben: In „voranmeldungenVorjahr“ fehlen: ${offen.map((m) => `${jahr - 1}-${nummer(m)}`).join(", ")}. Bei einer Nullmeldung "0,00" eintragen.`);
    const zuFrueh = zeitraeume.filter((z) => monatVon(z.bis) < ersterMonat);
    if (zuFrueh.length > 0) fehlt.push(`umsatzsteuerangaben: ${zuFrueh.map((z) => z.schluessel).join(", ")} liegt vor dem Beginn der Tätigkeit („gruendung“).`);
  }
  const nurQuartale = zeitraeume.every((z) => z.rhythmus === "quartal");
  if (liste !== null && nurQuartale && (abzugCent ?? 0) > 0) fehlt.push("umsatzsteuerangaben: Bei Meldung je Quartal gibt es keine Sondervorauszahlung. Bitte „sondervorauszahlungVorjahr“ prüfen.");
  if (fehlt.length > 0) throw new SteuernFehler(fehlt);
  return { summeCent: summe((liste ?? []).map((v) => v.betrag)), abzugCent: abzugCent ?? 0, nurQuartale };
}

/** Sondervorauszahlung für die Dauerfristverlängerung (§§ 46 bis 48 UStDV, Vordruck USt 1 H). */
export function berechneSondervorauszahlung(buchhaltung: Buchhaltung): Sondervorauszahlung {
  const { jahr, firma, umsatzsteuerangaben: a } = buchhaltung;
  const wissen = ladeWissen("sondervorauszahlung", jahr);
  const ust = ladeWissen("umsatzsteuer", jahr);
  const teiler = wissen.wert("teiler");
  const kopf = { art: "sondervorauszahlung", jahr, firma: firma.name, nichtUnterstuetzt: SONDERVORAUSZAHLUNG_NICHT_UNTERSTUETZT } as const;

  if (firma.umsatzsteuer === "kleinunternehmer" && firma.voranmeldung === "monat") {
    throw new SteuernFehler("Die Sondervorauszahlung für Kleinunternehmer, die wegen § 13b UStG jeden Monat melden, wird nicht unterstützt. Bitte beim Finanzamt nachfragen.");
  }
  if (firma.voranmeldung !== "monat") {
    const pflicht = bestimmeVoranmeldungspflicht(buchhaltung);
    if (pflicht.rhythmus === "monat") {
      throw new SteuernFehler(`In der Datei steht nicht „monat“, aber ${jahr} ist je Monat zu melden: ${pflicht.grund} Bitte „voranmeldung“ prüfen.`);
    }
    return {
      ...kopf, noetig: false, frist: null, positionen: [], betragCent: 0, rechenweg: [], hinweise: meldehinweise(pruefeMeldeangaben(buchhaltung)),
      grund: pflicht.rhythmus === "quartal" && firma.voranmeldung === "quartal"
        ? "Keine Sondervorauszahlung: Sie gibt es nur bei Meldung je Monat (§ 47 Abs. 1 UStDV). Die Dauerfristverlängerung beantragst du einmal, sie gilt dann weiter."
        : "Keine Sondervorauszahlung: Du gibst keine laufenden Voranmeldungen ab.",
    };
  }

  const pruefung = pruefeMeldeangaben(buchhaltung);
  const fehlt = [...pruefeSonderfall(buchhaltung), ...pruefung.fehler, ...pruefung.unentscheidbar];
  if (fehlt.length > 0) throw new SteuernFehler(fehlt);
  const beginn = firma.gruendung;
  if (beginn === null) throw new SteuernFehler("firma: „gruendung“ fehlt. Wann hast du mit der Tätigkeit angefangen? Davon hängt ab, wie die Sondervorauszahlung gerechnet wird.");
  if (jahrVon(beginn) > jahr) throw new SteuernFehler(`firma: „gruendung“ liegt nach ${jahr}.`);
  const imJahr = jahrVon(beginn) === jahr;
  const hinweise = meldehinweise(pruefung);
  if (pruefung.monatStattQuartal) hinweise.push(...alsKlaeren(["Bei Meldung je Quartal gibt es keine Sondervorauszahlung (§ 47 Abs. 1 UStDV). Der gerechnete Betrag gilt nur, wenn du wirklich jeden Monat melden musst oder das wirksam gewählt hast."]));
  const rechenweg: string[] = [];
  const positionen: SondervorauszahlungPosition[] = [];
  let zaehler: Cent;
  let nenner: number;

  /** Betrag = cent / geteilt. Nur glatte Eurobeträge bekommen eine Eingabe. */
  const position = (schluessel: string, cent: Cent, geteilt: number): Cent => {
    const { zeile, kennzahl, text } = wissen.zeile(schluessel);
    const betragCent = anteil(cent, 1, geteilt);
    positionen.push({ zeile, kennzahl, text, betragCent, eingabe: cent % (100 * geteilt) === 0 ? String(betragCent / 100) : null });
    return betragCent;
  };

  if (imJahr) {
    const erwartet = a?.erwarteteSteuer ?? null;
    if (erwartet === null) throw new SteuernFehler(`umsatzsteuerangaben: „erwarteteSteuer“ fehlt. Wie viel Umsatzsteuer nach Abzug der Vorsteuer erwartest du vom Beginn bis Dezember ${jahr}?`);
    const monate = 13 - monatVon(beginn);
    [zaehler, nenner] = [erwartet, monate];
    rechenweg.push(
      `Erwartete Vorauszahlungen vom Beginn bis Dezember ${jahr}: ${alsText(erwartet)}`,
      `Durchschnitt je Monat: ${alsText(erwartet)} ÷ ${monate} = ${alsText(anteil(erwartet, 1, monate))}. Angefangene Monate zählen voll.`,
    );
    hinweise.push("Schick dem Finanzamt eine kurze Erläuterung der Rechnung mit. Das verlangt die Anleitung bei Beginn im laufenden Jahr. In „Mein ELSTER“ geht das über „Sonstige Nachricht an das Finanzamt“.");
    hinweise.push("Offen: Was bei Beginn im laufenden Jahr in Zeile 8 steht, sagt die Anleitung nicht. Bitte beim Finanzamt nachfragen.");
  } else {
    const teiljahr = jahrVon(beginn) === jahr - 1;
    const ersterMonat = teiljahr ? monatVon(beginn) : 1;
    const { summeCent, abzugCent, nurQuartale } = vorauszahlungen(buchhaltung, ersterMonat);
    const gesamt = summeCent + abzugCent;
    const monate = 13 - ersterMonat;
    rechenweg.push(
      `Summe der Voranmeldungen ${jahr - 1} (Kennzahl 83): ${alsText(summeCent)}`,
      `Dazu die Sondervorauszahlung ${jahr - 1} (Kennzahl 39): ${alsText(summeCent)} + ${alsText(abzugCent)} = ${alsText(gesamt)}`,
    );
    if (monate < 12) rechenweg.push(`Auf ein ganzes Jahr umgerechnet: ${alsText(gesamt)} ÷ ${monate} × 12 = ${alsText(anteil(gesamt, 12, monate))}. Angefangene Monate zählen voll.`);
    // Ein Bruch bis zum Schluss, damit nichts doppelt gerundet wird.
    [zaehler, nenner] = [gesamt * 12, monate * teiler];
    const jahressumme = position("summe", gesamt * 12, monate);
    rechenweg.push(`${alsText(jahressumme)} ÷ ${teiler} = ${alsText(anteil(zaehler, 1, nenner))}`);
    if (nurQuartale) hinweise.push(`${jahr - 1} hast du je Quartal gemeldet. ${jahr} fällt die Sondervorauszahlung deshalb zum ersten Mal an, auch wenn die Dauerfristverlängerung schon gilt (§ 48 Abs. 2 UStDV).`);
  }
  if (zaehler <= 0) {
    rechenweg.push("Kein positiver Betrag: Einzutragen sind 0 €.");
    [zaehler, nenner] = [0, 1];
  }
  const betragCent = position("38", zaehler, nenner);

  const erster = zeitraeumeImJahr(jahr, "monat").find((z) => z.bis >= beginn);
  const frist = erster ? abgabefrist(erster.bis, false, ust) : null;
  if (positionen.some((p) => p.eingabe === null)) {
    hinweise.push("Offen: Das Formular nimmt nur volle Euro. Wie zu runden ist, steht weder im Gesetz noch im Vordruck, in der Anleitung oder in der ELSTER-Hilfe. Der Betrag ist deshalb nicht auf Euro gerundet. Bitte beim Finanzamt nachfragen.");
  }
  if (firma.sondervorauszahlung !== null && Math.abs(firma.sondervorauszahlung - betragCent) >= 100) {
    hinweise.push(`Unter „sondervorauszahlung“ stehen ${alsText(firma.sondervorauszahlung)}, gerechnet sind ${alsText(betragCent)}. Im Dezember wird der Betrag aus der Datei abgezogen. Hat das Finanzamt ihn so festgesetzt? Sonst bitte ändern.`);
  }
  if (!firma.dauerfristverlaengerung) hinweise.push("Laut Datei gibt es noch keine Dauerfristverlängerung. Den Antrag stellst du im selben Formular. Ohne Antrag ist keine Sondervorauszahlung nötig. Soll sie erst ab einem späteren Monat gelten, zählt die Frist dieses Monats.");
  hinweise.push(`Die Sondervorauszahlung wird in der letzten Voranmeldung ${jahr} wieder abgezogen, meist im Dezember. Trag den festgesetzten Betrag dafür unter „sondervorauszahlung“ ein.`);
  if (frist) hinweise.push(...feiertagshinweise([frist]));
  return { ...kopf, noetig: true, grund: "Bei Meldung je Monat gibt es die Dauerfristverlängerung nur mit Sondervorauszahlung (§ 47 Abs. 1 UStDV).", frist, positionen, betragCent, rechenweg, hinweise };
}
