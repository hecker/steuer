import { type AnlageKap, alsText, herkunftText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function anlageKapText(a: AnlageKap): string {
  const r = a.rechnung;
  const k = a.kirchensteuer;
  const ergebnis = a.nachzahlungCent > 0 ? `Nachzahlung: ${alsText(a.nachzahlungCent)}.` : a.nachzahlungCent < 0 ? `Erstattung: ${alsText(-a.nachzahlungCent)}.` : "Es ist nichts zu zahlen und nichts zu erstatten.";
  const wenn = (cent: number, was: string): string[][] => cent === 0 ? [] : [[was, alsText(-cent)]];
  return [
    `Anlage KAP ${a.jahr}: ${a.name}`,
    "",
    `${ergebnis} Gerechnet mit 25 % Steuer${k ? "," : " und"} Solidaritätszuschlag${k ? ` und ${k.satz} % Kirchensteuer` : ""}, ohne dein übriges Einkommen.`,
    "",
    ...tabelle(["Erträge aller Banken und Depots", ""], [
      ["Aktien, Gewinne minus Verluste", alsText(r.aktienCent)],
      ["Zinsen, Dividenden und anderes, minus Verluste", alsText(r.sonstigeCent)],
      ...wenn(r.vortragAktienVerbrauchtCent, "Aktienverluste aus Vorjahren"),
      ...wenn(r.vortragSonstigeVerbrauchtCent, "Andere Verluste aus Vorjahren"),
      ["Nach Verlusten", alsText(r.nachVerlustenCent)],
      ["Sparer-Pauschbetrag", alsText(-r.sparerPauschbetragCent)],
      ["Zu versteuern", alsText(r.einkuenfteCent)],
    ], [1]),
    "",
    ...tabelle(["Steuer", ""], [
      ["Abgeltungsteuer, 25 %", alsText(a.steuerVorAnrechnungCent)],
      ["Ausländische Steuer, angerechnet", alsText(-a.angerechnetCent)],
      ...(k ? [["Ermäßigung, weil Kirchensteuer dazukommt", alsText(-k.ermaessigungCent)], ["Steuer", alsText(a.steuerCent)]] : []),
      ["Solidaritätszuschlag", alsText(a.solidaritaetszuschlagCent)],
      ...(k ? [[`Kirchensteuer, ${k.satz} % der Steuer`, alsText(k.kirchensteuerCent)]] : []),
      ["Schon einbehalten", alsText(-a.einbehalteneSteuerCent - a.einbehaltenerSolidaritaetszuschlagCent)],
      ...(k ? [["Kirchensteuer, schon einbehalten", alsText(-k.einbehaltenCent)]] : []),
      [a.nachzahlungCent < 0 ? "Erstattung" : "Nachzahlung", alsText(Math.abs(a.nachzahlungCent))],
    ], [1]),
    ...(r.verlustAktienCent + r.verlustSonstigeCent === 0 ? [] : ["", ...tabelle(["Verluste für kommende Jahre", ""], [["Aktien", alsText(r.verlustAktienCent)], ["Andere", alsText(r.verlustSonstigeCent)]], [1])]),
    ...(a.angerechnetCent < a.auslaendischeSteuerCent ? ["", `Von der ausländischen Steuer bleiben ${alsText(a.auslaendischeSteuerCent - a.angerechnetCent)} ungenutzt. Sie verfallen.`] : []),
    ...(a.verkaeufe.length === 0 ? [] : liste("Aktienverkäufe im ausländischen Depot, die ältesten Käufe zuerst:", a.verkaeufe.map(herkunftText))),
    "", "Ausfüllhilfe für die Anlage KAP. „offen“ heißt: Die Zeile ist nicht am Vordruck geprüft.",
    ...tabelle(["Zeile", "Kz", "Was", "Eintragen"], a.ausfuellhilfe.map((e) => [e.zeile === null ? "offen" : String(e.zeile), e.kennzahl ?? "", e.was, alsText(e.wertCent)]), [0, 1, 3]),
    ...(a.auswahl.length === 0 ? [] : ["", "Dazu auswählen:", ...tabelle(["Zeile", "Kz", "Was", "Auswahl"], a.auswahl.map((e) => [e.zeile === null ? "offen" : String(e.zeile), e.kennzahl ?? "", e.was, e.eingabe]), [0, 1])]),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
