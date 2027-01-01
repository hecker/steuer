import { type Beteiligungswechsel, type Verlustpruefung, type Wechselpruefung, type Wechselurteil, alsText, prozentText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const TITEL = { verkauf: "Verkauf von Anteilen", kapitalerhoehung: "Kapitalerhöhung" } as const;
const URTEIL: Record<Wechselurteil, string> = {
  unschaedlich: "Alte Verluste bleiben",
  schaedlich: "ALTE VERLUSTE FALLEN WEG, soweit unten nichts anderes steht",
  offen: "OFFEN: Es kommt darauf an, ob die Erwerber zusammengehören. Klär das, bevor du unterschreibst",
  vorgeschichte: "Nicht geprüft, weil die fünf Jahre davor nicht in der Datei stehen. Der Schritt zählt für spätere mit",
};
const ERGEBNIS = {
  moeglich: "Nach deinen Angaben sind die Bedingungen erfüllt. Ob das Finanzamt das auch so sieht, ist nicht sicher",
  "nicht-moeglich": "Nach deinen Angaben NICHT möglich",
  "nur-teil": "Nach deinen Angaben nur für einen Teil möglich. Verluste von vor der Pause oder aus dem früheren Betrieb fallen trotzdem weg (BMF-Schreiben vom 18.03.2021, Rn. 46 und 50)",
  offen: "Noch offen",
} as const;
const STAND = { erfuellt: "erfüllt", "nicht-erfuellt": "NICHT ERFÜLLT", "nur-teil": "NUR FÜR EINEN TEIL", offen: "offen" } as const;

const schritt = (s: Wechselpruefung): string[] => [
  "", `${TITEL[s.art]} am ${tagAlsText(s.am)}${s.geplant ? " (geplant)" : ""}, Stammkapital danach ${alsText(s.stammkapitalCent)}`,
  ...tabelle(["Gesellschafter", "Nennbetrag", "Vorher", "Nachher"], s.anteile.map((a) => [a.name, alsText(a.nennbetragCent), prozentText(a.anteilVorher), prozentText(a.anteil)]), [1, 2, 3]).map((z) => `  ${z}`),
  ...(s.erwerber.length > 0 ? [`Seit ${tagAlsText(s.fensterAb)} erworben: ${s.erwerber.join(" und ")}, zusammen ${prozentText(s.erworben)}`] : []),
  `${URTEIL[s.urteil]}.`,
];

function verlust(v: Verlustpruefung): string[] {
  const { koerperschaftsteuer: k, gewerbesteuer: g, fortfuehrung: f } = v;
  const zeile = (text: string, a: number, b: number): string[] => [text, alsText(a), alsText(b)];
  return [
    "", `${v.urteil === "offen" ? "Gehören die Erwerber zusammen, gilt für den" : "Verluste beim"} Wechsel am ${tagAlsText(v.am)}:`,
    ...tabelle(["", "Körperschaftsteuer", "Gewerbesteuer"], [
      zeile(`Verlust aus Vorjahren, Ende ${v.endeJahr}`, k.vortragCent, g.vortragCent),
      zeile("Gewinn oder Verlust im Jahr bis zum Wechsel", k.bisZumWechselCent, g.bisZumWechselCent),
      zeile("Bleibt, weil bis dahin Gewinn da war", k.durchGewinnErhaltenCent, g.durchGewinnErhaltenCent),
      ...(v.stilleReservenCent === null ? [] : [zeile(`Bleibt durch stille Reserven (${alsText(v.stilleReservenCent)})`, k.durchReservenErhaltenCent, g.durchReservenErhaltenCent)]),
      zeile("Fällt weg: Verlust des laufenden Jahres", k.verlorenLaufendCent, g.verlorenLaufendCent),
      zeile("Fällt weg: Verlust aus Vorjahren", k.verlorenVortragCent, g.verlorenVortragCent),
      zeile("FÄLLT ZUSAMMEN WEG", k.verlorenCent, g.verlorenCent),
    ], [1, 2]).map((z) => `  ${z}`),
    ...(f ? [
      "", "Antrag nach § 8d KStG: Damit können Verluste erhalten bleiben, solange derselbe Betrieb weiterläuft.",
      `${ERGEBNIS[f.ergebnis]}.`,
      `Die Bedingungen müssen vom ${tagAlsText(f.von)} bis zum ${tagAlsText(f.bis)} durchgehend stimmen:`,
      ...f.punkte.map((p) => `- ${STAND[p.stand]}: ${p.text} (§ 8d ${p.stelle} KStG)`),
      `Der Antrag gehört in die Körperschaftsteuererklärung für ${v.am.slice(0, 4)}. Endet der Betrieb später, pausiert er oder kommt ein zweiter dazu, fallen die Verluste doch noch weg, soweit keine stillen Reserven da sind (§ 8d Abs. 2 KStG).`,
    ] : []),
  ];
}

export function beteiligungswechselText(b: Beteiligungswechsel): string {
  return [
    `Gesellschafter und alte Verluste: ${b.gesellschaft}`,
    "", `Am ${tagAlsText(b.anfang.am)}, Stammkapital ${alsText(b.anfang.stammkapitalCent)}`,
    ...tabelle(["Gesellschafter", "Nennbetrag", "Anteil"], b.anfang.anteile.map((a) => [a.name, alsText(a.nennbetragCent), prozentText(a.anteil)]), [1, 2]).map((z) => `  ${z}`),
    ...b.schritte.flatMap(schritt),
    ...(b.verlust ? verlust(b.verlust) : []),
    ...liste("Hinweise:", b.hinweise),
    ...liste("Quellen:", b.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(b.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
