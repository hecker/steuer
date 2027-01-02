import { type AnlageN, alsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function anlageNText(a: AnlageN): string {
  const v = a.versorgung;
  const nurPension = v !== null && a.aktivlohnCent === 0;
  const grund = nurPension ? "Werbungskosten für einen laufenden Job gibt es nicht, nur die zur Pension oder Betriebsrente." : a.abzug === "werbungskosten" ? "Deine Werbungskosten sind höher als der Pauschbetrag und zählen." : "Der Pauschbetrag ist mindestens so hoch wie deine Werbungskosten und zählt.";
  return [
    `Anlage N ${a.jahr}: ${a.name}`,
    "",
    grund,
    "",
    ...(nurPension ? [] : [...tabelle(["Werbungskosten", ""], [...a.posten.map((p) => [p.text, alsText(p.betragCent)]), ["Summe", alsText(a.werbungskostenCent)]], [1]),
    ...liste("Rechenweg:", a.posten.flatMap((p) => p.rechenweg.map((r) => `${p.text}: ${r}`))), ""]),
    ...tabelle([v ? "Einkünfte aus Job und Pension" : "Einkünfte aus dem Job", ""], [
      ["Bruttoarbeitslohn", alsText(a.bruttoarbeitslohnCent)],
      ...(nurPension ? [] : a.abzug === "werbungskosten" ? [["Werbungskosten", alsText(-a.abzugCent)]] : [
        ["Arbeitnehmer-Pauschbetrag", alsText(-a.pauschbetragCent)],
        ...(a.gewerkschaftZusaetzlichCent > 0 ? [["Gewerkschaft, zählt zusätzlich", alsText(-a.gewerkschaftZusaetzlichCent)]] : []),
      ]),
      ...(v ? [
        ["Versorgungsfreibetrag", alsText(-v.freibetragCent)],
        ["Zuschlag zum Versorgungsfreibetrag", alsText(-v.zuschlagCent)],
        [v.abzug === "werbungskosten" ? "Werbungskosten zur Pension" : v.abzugCent > v.pauschbetragCent ? "Pauschbetrag zur Pension, dazu Gewerkschaft" : "Pauschbetrag zur Pension", alsText(-v.abzugCent)],
      ] : []),
      ["Einkünfte", alsText(a.einkuenfteCent)],
    ], [1]),
    ...(v ? liste("Rechenweg zur Pension oder Betriebsrente:", v.rechenweg) : []),
    "",
    ...tabelle(["Schon vom Lohn einbehalten", ""], [["Lohnsteuer", alsText(a.lohnsteuerCent)], ["Solidaritätszuschlag", alsText(a.solidaritaetszuschlagCent)], ["Kirchensteuer", alsText(a.kirchensteuerCent)]], [1]),
    "", "Ausfüllhilfe für die Anlage N. „offen“ heißt: Die Zeile ist nicht am Vordruck geprüft.",
    ...tabelle(["Zeile", "Kz", "Was", "Eintragen"], a.ausfuellhilfe.map((e) => [e.zeile === null ? "offen" : String(e.zeile), e.kennzahl ?? "", e.was, e.einheit === "Cent" ? alsText(e.wert) : e.einheit === "Klasse" || e.einheit === "Zahl" ? String(e.wert) : `${e.wert} ${e.einheit}`]), [0, 1, 3]),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
