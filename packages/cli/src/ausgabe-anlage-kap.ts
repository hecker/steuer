import { type AnlageKap, type Fondsergebnis, type Fondsrechnung, type Fondsvorab, alsText, herkunftText, stueckText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** Nebenrechnung wie im Vordruck: je Anteil in Euro, danach je Kaufmonat eine Spalte */
function vorabText(v: Fondsvorab, zeilen: Fondsrechnung["nebenrechnung"]): string[] {
  const nr = (schluessel: string): string => String(zeilen[schluessel] ?? "offen");
  const j = v.jeAnteil;
  const euro = (wert: string): string => `${wert} €`;
  return [
    "", "  Für einen Anteil, in jeder Spalte gleich:",
    ...tabelle(["Zeile", "Was", "Eintragen", "Rechenweg"], [
      [nr("vorabPreisAnfang"), "Preis am Jahresanfang", euro(j.preisAnfang), v.preisAnfang],
      [nr("vorabBasisertrag"), "Basisertrag", euro(j.basisertrag), `Jahresanfang × ${v.rechnungszins} %`],
      [nr("vorabPreisEnde"), "Preis am Jahresende", euro(j.preisEnde), v.preisEnde],
      [nr("vorabAbzugPreisAnfang"), "minus Preis am Jahresanfang", euro(j.preisAnfang), ""],
      [nr("vorabAusschuettungen"), "plus Ausschüttungen", euro(j.ausschuettungen), v.ausschuettungen.join("; ")],
      [nr("vorabMehrbetrag"), "Mehrbetrag", euro(j.mehrbetrag), ""],
      [nr("vorabNiedrigererWert"), "Niedrigerer Wert", euro(j.niedrigererWert), "Basisertrag oder Mehrbetrag"],
      [nr("vorabAbzugAusschuettungen"), "minus Ausschüttungen", euro(j.ausschuettungen), ""],
      [nr("vorabZwischenergebnis"), "Zwischenergebnis", euro(j.zwischenergebnis), j.zwischenergebnis.startsWith("-") ? "unter 0, also keine Vorabpauschale" : ""],
    ], [0, 2]).map((z) => `  ${z}`),
    ...v.teile.flatMap((t) => [
      "", `  Spalte für Anteile, ${t.kaufmonat === null ? `schon vor ${v.jahr} gekauft` : `gekauft im ${MONATE[t.kaufmonat - 1]} ${v.jahr}`}:`,
      ...tabelle(["Zeile", "Was", "Eintragen", "Rechenweg"], [
        [nr("vorabKuerzung"), "Kürzung im Jahr des Kaufs", euro(t.kuerzung), t.zwoelftel === 12 ? "" : `${12 - t.zwoelftel}/12 vom Zwischenergebnis`],
        [nr("vorabErgebnis"), "Vorabpauschale je Anteil", euro(t.ergebnis), ""],
        [nr("vorabAnteile"), "Anteile", stueckText(t.stueck), ""],
        [nr("vorabBetrag"), "Vorabpauschale", alsText(t.betragCent), ""],
      ], [0, 2]).map((z) => `  ${z}`),
    ]),
  ];
}

function fondsText(f: Fondsergebnis, zeilen: Fondsrechnung["nebenrechnung"]): string[] {
  const mit = (schluessel: string, was: string): string => `${was} (${zeilen[schluessel] == null ? "Zeile offen" : `Zeile ${zeilen[schluessel]}`})`;
  const v = f.vorabpauschale;
  return [
    "", `${f.name}, ${f.isin}, ${f.depot}`,
    ...(f.ausschuettungenCent === 0 ? [] : [`- Ausschüttungen: ${alsText(f.ausschuettungenCent)}`]),
    ...(v === null ? [] : [
      `- Vorabpauschale für ${v.jahr}, zugeflossen am ${tagAlsText(v.zufluss)}: ${alsText(v.betragCent)}`,
      ...vorabText(v, zeilen), ...(f.verkaeufe.length > 0 ? [""] : []),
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
  ...(f.fonds.some((x) => x.vorabpauschale !== null) ? ["Preise je Anteil stehen in Cent da, Rechenschritte mit vier Nachkommastellen. Gerechnet wird ohne Zwischenrunden. Wie viele Stellen der Vordruck will und wie die Kürzung zu runden ist, ist offen."] : []),
  ...f.fonds.flatMap((x) => fondsText(x, f.nebenrechnung)),
];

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
    ...(a.fonds ? fondsteil(a.fonds) : []),
    ...liste("Hinweise:", a.hinweise),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
