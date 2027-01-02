import { type Einbringungsergebnis, type Einbringungsrechnung, type Einzelrechnung, type Holdingkette, type Mehrsteuer, type Wechselschritt, alsText, tagAlsText } from "@steuern/rechenkern";
import { NACHWEISSTAND } from "./ausgabe-anteilstausch.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const WEG = { sachgruendung: "Gründung der GmbH mit dem Betrieb", sachkapitalerhoehung: "Kapitalerhöhung gegen den Betrieb", aufgeld: "Bareinlage mit dem Betrieb als Aufgeld", ausgliederung: "Ausgliederung nach dem Umwandlungsgesetz" } as const;
const offen = (cent: number | null): string => (cent === null ? "offen" : alsText(cent));
const steuer = (s: Mehrsteuer | null | undefined): string => (s ? alsText(s.gesamtCent) : "nicht gerechnet");
const buchwertName = (r: Einbringungsrechnung): string => (r.buchwert.aufstockungCent === 0 ? "zum Buchwert" : "so nah am Buchwert wie möglich");

/** Die Antwort in wenigen Sätzen */
function zuerst(e: Einbringungsergebnis): string[] {
  const r = e.einbringung;
  const kostet = (wie: string, s: Mehrsteuer | null | undefined, gewinn: number | null): string =>
    (s ? (s.gesamtCent < 0 ? `${wie} sinken Einkommensteuer und Soli sofort um ${alsText(-s.gesamtCent)}.` : `${wie} kostet der Wechsel sofort ${alsText(s.gesamtCent)} Einkommensteuer und Soli.`) : gewinn === null ? `${wie}: Die Kosten sind offen, es fehlen Angaben.` : `${wie} zählt sofort ein Gewinn von ${alsText(gewinn)}. Die Steuer darauf ist nicht gerechnet.`);
  const [voll, ermaessigt] = r?.voll?.varianten ?? [];
  return [
    ...e.hinweise.filter((h) => h.startsWith("ACHTUNG")),
    ...(r ? [
      kostet(r.buchwert.aufstockungCent === 0 ? "Zum Buchwert" : "So nah am Buchwert wie möglich", r.buchwert.steuer, r.buchwert.sofortCent),
      kostet("Mit vollem Wert", voll?.steuer, r.voll?.sofortCent ?? null) + (ermaessigt ? ` Mit ermäßigtem Satz sind es ${alsText(ermaessigt.steuer.gesamtCent)} (auf Antrag, einmal im Leben).` : ""),
    ] : e.einzeln ? [e.einzeln.neuanfang ? "Neu anfangen kostet selbst keine Steuer, solange nichts auf die GmbH übergeht." : kostet("Mit einzelnen Dingen", e.einzeln.steuer, e.einzeln.gewinnCent)] : []),
    ...(e.einzeln?.neuanfang && !r ? [] : ["Gewerbesteuer ist nicht enthalten."]),
    `Nächster Schritt: ${e.naechsterSchritt}`,
  ];
}

function wege(e: Einbringungsergebnis): string[] {
  const { einbringung: r, einzeln: z } = e;
  const v = r?.voll;
  const danach = "keine Sperrfrist";
  return [
    "", ...tabelle(["Weg", "Gewinn, der sofort zählt", "Einkommensteuer und Soli", "Danach"], [
      ...(r ? [[`Ganzer Betrieb ${buchwertName(r)}`, offen(r.buchwert.sofortCent), steuer(r.buchwert.steuer), "sieben Jahre Sperrfrist"]] : []),
      ...(v ? [["Ganzer Betrieb mit vollem Wert", offen(v.sofortCent), steuer(v.varianten[0]?.steuer), danach]] : []),
      ...(v?.varianten[1] ? [["- mit ermäßigtem Satz", offen(v.sofortCent), steuer(v.varianten[1].steuer), danach]] : []),
      ...(z ? [z.neuanfang ? ["Neu anfangen, alter Betrieb läuft aus", offen(0), offen(0), danach] : [`Nur einzelne Dinge, am ${tagAlsText(z.am)}`, offen(z.gewinnCent), steuer(z.steuer), danach]] : []),
    ], [1, 2]),
    "Auch Kirchensteuer und Zinsen sind nicht enthalten.",
    ...(r ? [
      `Ganzer Betrieb: ${WEG[r.weg]}. Stichtag ${tagAlsText(r.stichtag)}, Vertrag ${tagAlsText(r.vertragAm)}, Übergang ${tagAlsText(r.uebergangAm)}.`,
      `Buchwert ${alsText(r.buchwert.buchwertCent)}, Ansatz bei der GmbH ${alsText(r.buchwert.ansatzCent)}. Mehr als ${alsText(r.buchwert.erlaubteGegenleistungCent)} Geld oder Darlehen neben den Anteilen kostet sofort Steuer.`,
      `Anschaffungskosten deiner neuen Anteile dabei: ${alsText(r.buchwert.anschaffungskostenCent)}. Heb die Zahl für einen Verkauf auf.`,
    ] : []),
    ...(v ? [
      `Freibetrag beim vollen Wert: ${alsText(v.freibetragCent)}${v.freibetragCent > 0 ? ", schon abgezogen" : ""}. ${v.freibetragGrund}`,
      "Auf den Gewinn aus der Einbringung mit vollem Wert fällt bei dir als Person keine Gewerbesteuer an.",
    ] : []),
  ];
}

const einzeln = (z: Einzelrechnung): string[] => liste(z.neuanfang ? "Achtung beim Neuanfang:" : "Achtung bei einzelnen Dingen:", [
  ...z.posten.filter((p) => p.gewinnCent === null || p.verdeckteEinlageCent !== null).map((p) => `${p.name}: ${p.text}`), ...z.warnungen,
]);

function sperrfrist(r: Einbringungsrechnung, heute: string): string[] {
  const s = r.sperrfrist;
  const jetzt = r.jahre.find((j) => j.bis >= heute);
  return [
    "", `SPERRFRIST für die neuen Anteile, nur wenn die GmbH unter dem vollen Wert ansetzt: ${tagAlsText(s.beginn)} bis ${tagAlsText(s.ende)}${s.stand === "vorbei" ? ", vorbei" : ""}. Sicher frei ab ${tagAlsText(s.sicherFreiAb)}.`,
    ...(jetzt ? [jetzt.gewinnCent === null ? "- Verkaufst du vorher, versteuerst du den Gewinn von damals nachträglich. Wie viel, ist offen, weil „wertBetrieb“ fehlt." : `- Verkaufst du alle Anteile bis ${tagAlsText(jetzt.bis)}, versteuerst du rückwirkend für ${r.stichtag.slice(0, 4)} noch ${alsText(jetzt.gewinnCent)}. Einkommensteuer und Soli darauf: ${steuer(jetzt.steuer)}. Der Gewinn sinkt mit jedem vollen Jahr um ein Siebtel.`] : []),
    ...(r.alteAnteileCent > 0 ? [`- Auch deine alten Anteile (${alsText(r.alteAnteileCent)}) können mitgesperrt sein: soweit die neuen weniger wert sind, als du dafür gegeben hast, und der Wert auf die alten übergeht (§ 22 Abs. 7 UmwStG).`] : []),
    `- Nachweis, wem die Anteile gehören, muss ankommen bis: ${r.nachweise.map((n) => `${tagAlsText(n.frist)}${n.nichtEindeutig ? "*" : ""}${n.stand === "kuenftig" ? "" : ` (${NACHWEISSTAND[n.stand]})`}`).join(", ")}.`,
    ...(r.nachweise.some((n) => n.nichtEindeutig) ? ["  * Ob dieser noch nötig ist, ist nicht eindeutig. Gib ihn vorsichtshalber ab."] : []),
  ];
}

const holding = (h: Holdingkette): string[] => [
  "", `SPÄTER IN DIE HOLDING: ${h.name}${h.am ? `, ${tagAlsText(h.am)}` : ", noch ohne Tag"}`, ...h.regeln.slice(0, 3).map((x) => `- ${x}`),
  ...(h.sperrfrist ? [`- Zweite Sperrfrist: ${tagAlsText(h.sperrfrist.beginn)} bis ${tagAlsText(h.sperrfrist.ende)}. Nachweise dafür bis: ${h.nachweise.map((n) => tagAlsText(n.frist)).join(", ")}.`] : []),
];

/** Was auf beiden Wegen gleich ist, steht nur einmal da. */
function schritte(e: Einbringungsergebnis): string[] {
  const schon = new Map<string, number>();
  const gleich = (s: Wechselschritt): string => [s.was, s.wer, s.bis, s.wann].join("|");
  return e.schritte.flatMap((w) => {
    const wieOben = w.schritte.filter((s) => schon.has(gleich(s))).map((s) => schon.get(gleich(s)));
    const neu = w.schritte.filter((s) => !schon.has(gleich(s)));
    const zeilen = neu.flatMap((s, i) => [`${i + 1}. ${s.was} (${s.wer}): ${s.wann}${s.bis ? `. Letzter Tag: ${tagAlsText(s.bis)}` : ""}`, ...(s.wichtig ? [`   ${s.text}`] : [])]);
    neu.forEach((s, i) => schon.set(gleich(s), i + 1));
    return ["", `SCHRITTE: ${w.weg}`, ...zeilen, ...(wieOben.length > 0 ? [`Dazu wie oben: Schritt ${wieOben.join(", ")}.`] : [])];
  });
}

export function einbringungText(e: Einbringungsergebnis): string {
  return [
    `Vom Einzelunternehmen in die GmbH oder UG: ${e.betrieb} und ${e.gesellschaft}`, `Stand ${tagAlsText(e.heute)}, Recht ${e.rechtsstand}.`,
    "", ...zuerst(e),
    ...liste("Es fehlt noch:", e.offeneAngaben),
    ...wege(e),
    ...schritte(e),
    ...(e.einbringung ? sperrfrist(e.einbringung, e.heute) : []),
    ...(e.einzeln ? einzeln(e.einzeln) : []),
    ...(e.holding ? holding(e.holding) : []),
    ...liste("Hier brauchst du jemanden:", e.hilfe),
    ...liste("Hinweise:", e.hinweise.filter((h) => !h.startsWith("ACHTUNG"))),
    ...liste("Nicht sicher geklärt:", e.offeneRechtsfragen),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    "", "Rechenweg, Beträge für jedes Jahr der Sperrfrist, weitere Hinweise und Quellen: derselbe Befehl mit --json.",
    ...SCHLUSS,
    "",
  ].join("\n");
}

export function einbringungSchreibenText(e: Einbringungsergebnis): string {
  const s = e.schreiben;
  if (!s) return ["Gerade gibt es nichts zu schreiben. Warum, steht in der Ausgabe ohne --schreiben.", ...SCHLUSS, ""].join("\n");
  return [
    "Vorlagen zum Prüfen und Ergänzen", ...s.weg.map((w, i) => `${i + 1}. ${w}`),
    ...(s.antrag ? ["", "--- Antrag der GmbH ---", "", s.antrag] : []),
    ...(s.nachweis ? ["", `--- Nachweis zum ${tagAlsText(s.nachweis.stichtag)}: frühestens ab ${tagAlsText(s.nachweis.fruehestens)}, spätestens bis ${tagAlsText(s.nachweis.spaetestens)} ---`, "", s.nachweis.brief, "--- Anlage: Bestätigung der GmbH ---", "", s.nachweis.bestaetigung] : []),
    ...SCHLUSS, "",
  ].join("\n");
}
