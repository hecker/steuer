import { type Aufgabeergebnis, alsText, tagAlsText } from "@steuern/rechenkern";
import { rechnung } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const ART = { verkauf: "verkauft", entnahme: "behalten", verschrottung: "weggeworfen", verlust: "verloren" } as const;

export function aufgabeText(a: Aufgabeergebnis): string {
  const { euer: e, uebergang: u, freibetrag: f } = a;
  const ergebnis = (cent: number): string => (cent < 0 ? "Verlust" : "Gewinn");
  return [
    `Betrieb aufgeben: ${a.firma}, Ende am ${tagAlsText(a.aufgabe)}`,
    "",
    `Laufender ${ergebnis(a.laufenderGewinnCent)} ${a.jahr}, mit offenen Rechnungen: ${alsText(a.laufenderGewinnCent)}`,
    `${ergebnis(a.aufgabegewinnCent)} aus der Aufgabe: ${alsText(a.aufgabegewinnCent)}`,
    `Freibetrag dafür (§ 16 Abs. 4 EStG): ${f.moeglich === "ja" ? `${alsText(f.betragCent ?? 0)}, nur auf Antrag` : f.moeglich === "offen" ? "offen" : "nein"}. ${f.grund}`,
    ...rechnung("Laufender Gewinn", [
      ["Gewinn laut EÜR", e.gewinnCent],
      ["Davon aus der Aufgabe", 0 - e.ausAufgabeCent],
      ["Kosten der Aufgabe, zählen unten", e.kostenCent],
    ], [["Zwischenstand", e.laufendCent]]),
    ...rechnung("Übergang: als wäre am letzten Tag alles bezahlt", [
      ["Offene Rechnungen an Kunden", u.offeneEinnahmenCent],
      ["Offene Ausgaben", 0 - u.offeneAusgabenCent],
      [u.offeneUmsatzsteuerCent < 0 ? "Umsatzsteuer, die du noch zurückbekommst" : "Umsatzsteuer, die du noch zahlen musst", 0 - u.offeneUmsatzsteuerCent],
    ], [["Übergang", u.gewinnCent], ["Laufender Gewinn mit Übergang", a.laufenderGewinnCent]]),
    "",
    ...(a.posten.length > 0 ? tabelle(["Aufgabe", "Was", "Am", "Wert", "Restbuchwert", "Gewinn", "Umsatzsteuer"], a.posten.map((p) => [p.text, ART[p.art], tagAlsText(p.datum), alsText(p.wertCent), alsText(p.restbuchwertCent), alsText(p.gewinnCent), alsText(p.umsatzsteuerCent)]), [3, 4, 5, 6]) : ["Keine Gegenstände in der Aufgabe."]),
    ...a.kosten.map((k) => `Kosten der Aufgabe: ${k.text}, ${alsText(k.betragCent)}`),
    "",
    "Was jetzt zu tun ist:",
    ...a.schritte.map((s) => `- ${s.was}${s.bis ? `, bis ${tagAlsText(s.bis)}` : ""}: ${s.text}`),
    "",
    "Brief an das Finanzamt: derselbe Befehl mit --schreiben",
    ...liste("Hinweise:", a.hinweise),
    ...liste("Quellen:", a.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function mitteilungText(a: Aufgabeergebnis): string {
  const strich = "-".repeat(60);
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt. Die eckigen Klammern füllst du selbst aus.",
    "Du kannst sie mit der Post schicken oder den Text in „Mein ELSTER“ als Nachricht an dein Finanzamt schreiben.",
    "", strich, a.brief.trimEnd(), strich, ...SCHLUSS, "",
  ].join("\n");
}
