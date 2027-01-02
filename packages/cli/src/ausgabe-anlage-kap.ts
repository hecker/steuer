import { type AnlageKap, type Fondsergebnis, type Fondsrechnung, alsText, herkunftText, stueckText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

function fondsText(f: Fondsergebnis, zeilen: Fondsrechnung["nebenrechnung"]): string[] {
  const mit = (schluessel: string, was: string): string => `${was} (${zeilen[schluessel] == null ? "Zeile offen" : `Zeile ${zeilen[schluessel]}`})`;
  const v = f.vorabpauschale;
  return [
    "", `${f.name}, ${f.isin}, ${f.depot}`,
    ...(f.ausschuettungenCent === 0 ? [] : [`- Ausschüttungen: ${alsText(f.ausschuettungenCent)}`]),
    ...(v === null ? [] : [
      `- Vorabpauschale für ${v.jahr}, zugeflossen am ${tagAlsText(v.zufluss)}: ${alsText(v.betragCent)}`,
      `  ${mit("vorabPreisAnfang", `Preis am Jahresanfang: ${v.preisAnfang}`)}, ${mit("vorabPreisEnde", `am Jahresende: ${v.preisEnde}`)}`,
      ...(v.ausschuettungen.length === 0 ? [] : [`  ${mit("vorabAusschuettungen", `Ausschüttungen je Anteil: ${v.ausschuettungen.join("; ")}`)}`]),
      ...v.teile.map((t) => `  ${mit("vorabAnteile", `${stueckText(t.stueck)} Anteile`)}, ${t.kaufmonat === null ? `schon vor ${v.jahr} gekauft` : `gekauft im ${MONATE[t.kaufmonat - 1]} ${v.jahr}, ${t.zwoelftel}/12`}: ${mit("vorabBetrag", alsText(t.betragCent))}`),
    ]),
    ...f.verkaeufe.flatMap((k) => [
      `- Verkauf am ${tagAlsText(k.datum)}, ${stueckText(k.stueck)} Anteile: ${alsText(k.gewinnCent)}`,
      ...k.teile.map((t) => `  ${mit("verkaufAnteile", `${stueckText(t.stueck)} Anteile vom ${tagAlsText(t.kauf)}`)}: ${mit("verkaufErloes", `Erlös ${alsText(t.erloesCent)}`)} − ${mit("verkaufAnschaffung", `Kauf ${alsText(t.anschaffungCent)}`)} − ${mit("verkaufKosten", `Gebühren ${alsText(t.verkaufskostenCent)}`)} − ${mit("verkaufVorabpauschalen", `Vorabpauschalen ${alsText(t.vorabpauschalenCent)}`)} = ${mit("verkaufGewinn", alsText(t.gewinnCent))}`),
    ]),
  ];
}

const fondsteil = (f: Fondsrechnung): string[] => [
  "", "Ausfüllhilfe für die Anlage KAP-INV, Beträge vor der Teilfreistellung. „Steuerpflichtig“ rechnet das Finanzamt selbst aus.",
  ...tabelle(["Zeile", "Kz", "Was", "Eintragen", "Steuerpflichtig"], f.ausfuellhilfe.map((z) => [z.zeile === null ? "offen" : String(z.zeile), z.kennzahl ?? "", z.was, alsText(z.wertCent), alsText(z.steuerpflichtigCent)]), [0, 1, 3, 4]),
  "", "Nebenrechnungen für die Anlage KAP-INV, je Fonds:",
  ...f.fonds.flatMap((x) => fondsText(x, f.nebenrechnung)),
];

export function anlageKapText(a: AnlageKap): string {
  const r = a.rechnung;
  const ergebnis = a.nachzahlungCent > 0 ? `Nachzahlung: ${alsText(a.nachzahlungCent)}.` : a.nachzahlungCent < 0 ? `Erstattung: ${alsText(-a.nachzahlungCent)}.` : "Es ist nichts zu zahlen und nichts zu erstatten.";
  const wenn = (cent: number, was: string): string[][] => cent === 0 ? [] : [[was, alsText(-cent)]];
  return [
    `Anlage KAP ${a.jahr}: ${a.name}`,
    "",
    `${ergebnis} Gerechnet mit 25 % Steuer und Solidaritätszuschlag, ohne dein übriges Einkommen.`,
    "",
    ...tabelle(["Erträge aller Banken und Depots", ""], [
      ["Aktien, Gewinne minus Verluste", alsText(r.aktienCent)],
      [a.fonds ? "Zinsen, Dividenden, Fonds nach Teilfreistellung und anderes, minus Verluste" : "Zinsen, Dividenden und anderes, minus Verluste", alsText(r.sonstigeCent)],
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
      ["Solidaritätszuschlag", alsText(a.solidaritaetszuschlagCent)],
      ["Schon einbehalten", alsText(-a.einbehalteneSteuerCent - a.einbehaltenerSolidaritaetszuschlagCent)],
      [a.nachzahlungCent < 0 ? "Erstattung" : "Nachzahlung", alsText(Math.abs(a.nachzahlungCent))],
    ], [1]),
    ...(r.verlustAktienCent + r.verlustSonstigeCent === 0 ? [] : ["", ...tabelle(["Verluste für kommende Jahre", ""], [["Aktien", alsText(r.verlustAktienCent)], ["Andere", alsText(r.verlustSonstigeCent)]], [1])]),
    ...(a.angerechnetCent < a.auslaendischeSteuerCent ? ["", `Von der ausländischen Steuer bleiben ${alsText(a.auslaendischeSteuerCent - a.angerechnetCent)} ungenutzt. Sie verfallen.`] : []),
    ...(a.verkaeufe.length === 0 ? [] : liste("Aktienverkäufe im ausländischen Depot, die ältesten Käufe zuerst:", a.verkaeufe.map(herkunftText))),
    "", "Ausfüllhilfe für die Anlage KAP. „offen“ heißt: Die Zeile ist nicht am Vordruck geprüft.",
    ...tabelle(["Zeile", "Kz", "Was", "Eintragen"], a.ausfuellhilfe.map((e) => [e.zeile === null ? "offen" : String(e.zeile), e.kennzahl ?? "", e.was, alsText(e.wertCent)]), [0, 1, 3]),
    ...(a.fonds ? fondsteil(a.fonds) : []),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
