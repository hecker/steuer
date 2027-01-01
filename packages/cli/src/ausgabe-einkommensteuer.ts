import { type Einkommensteuer, alsText, tagAlsText } from "@steuern/rechenkern";
import { rechnung } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export const abschlusszeile = (cent: number): readonly [string, number] => (cent >= 0 ? ["Nachzahlung", cent] : ["Erstattung", -cent]);

export function einkommensteuerText(e: Einkommensteuer): string {
  const [was, betrag] = abschlusszeile(e.abschluss.summeCent);
  const offen = e.eintragungen.some((x) => x.zeile === null);
  return [
    `Einkommensteuer ${e.jahr}: ${e.firma}`,
    "",
    `${was}: ${alsText(betrag)}`,
    `Abgabe bis ${tagAlsText(e.abgabefrist)}, ohne Steuerberatung. Was zu zahlen ist und bis wann, steht im Bescheid.`,
    ...rechnung("So entsteht das zu versteuernde Einkommen", [
      ["Gewinn laut EÜR, in vollen Euro", e.einkuenfteCent],
      ["Altersvorsorge", -e.altersvorsorge.abziehbarCent],
      ["Kranken- und Pflegeversicherung und andere Versicherungen", -e.sonstigeVorsorge.abziehbarCent],
      [e.uebrigeSonderausgaben.pauschbetrag ? "Pauschbetrag für Sonderausgaben" : "Spenden und Kirchensteuer", -e.uebrigeSonderausgaben.abziehbarCent],
    ], [["Zu versteuern", e.zuVersteuernCent]]),
    ...rechnung("Einkommensteuer", [
      ["Nach dem Grundtarif", e.tariflicheSteuerCent],
      ["Angerechnete Gewerbesteuer (§ 35 EStG)", -e.ermaessigungGewerbesteuerCent],
    ], [
      ["Festzusetzen", e.einkommensteuerCent],
      ["Vorauszahlungen", 0 - e.vorauszahlungen.einkommensteuerCent],
      abschlusszeile(e.abschluss.einkommensteuerCent),
    ]),
    ...rechnung("Soli", [], [
      ["Festzusetzen", e.solidaritaetszuschlagCent],
      ["Vorauszahlungen", 0 - e.vorauszahlungen.solidaritaetszuschlagCent],
      abschlusszeile(e.abschluss.solidaritaetszuschlagCent),
    ]),
    "", "Was in „Mein ELSTER“ einzutragen ist, in vollen Euro. Dazu kommt die Anlage EÜR",
    ...tabelle(["Formular", "Zeile", "Kz", "Bezeichnung", "Eintrag"], e.eintragungen.map((x) => [x.formular, x.zeile === null ? "offen" : String(x.zeile), x.kennzahl ?? "offen", x.text, x.eingabe]), [1, 2, 4]),
    ...(offen ? ["„offen“ heißt: Die Zeile ist nicht am amtlichen Vordruck geprüft. Such das Feld nach der Bezeichnung."] : []),
    ...liste("Rechenweg:", e.rechenweg),
    ...liste("Hinweise:", e.hinweise),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
