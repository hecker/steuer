import { type Betragszeile, type Einbringungsergebnis, type Einbringungsrechnung, type Einzelrechnung, type Holdingkette, type Mehrsteuer, type Wechselschritt, alsText, tagAlsText } from "@steuern/rechenkern";
import { NACHWEISSTAND } from "./ausgabe-anteilstausch.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const WEG = { sachgruendung: "Gründung der GmbH mit dem Betrieb", sachkapitalerhoehung: "Kapitalerhöhung gegen den Betrieb", aufgeld: "Bareinlage mit dem Betrieb als Aufgeld", ausgliederung: "Ausgliederung nach dem Umwandlungsgesetz" } as const;
const UEBERTRAGUNG = { verkauf: "Verkauf", "ohne-geld": "ohne Geld", ueberlassen: "überlassen" } as const;
const SATZ = { normal: "Einkommensteuer und Soli", fuenftelregelung: "Einkommensteuer und Soli mit Fünftelregelung", ermaessigt: "Einkommensteuer und Soli mit ermäßigtem Satz (auf Antrag, nur einmal)" } as const;

const zeilen = (z: readonly Betragszeile[]): string[][] => z.map((x) => [x.text, alsText(x.betragCent)]);
const offen = (cent: number | null): string => (cent === null ? "offen" : alsText(cent));
const steuer = (s: Mehrsteuer | null): string => (s === null ? "nicht gerechnet" : alsText(s.gesamtCent));

function einbringung(r: Einbringungsrechnung): string[] {
  const b = r.buchwert;
  const v = r.voll;
  return [
    "", `WEG 1: DEN GANZEN BETRIEB EINBRINGEN (${WEG[r.weg]})`,
    `Stichtag ${tagAlsText(r.stichtag)}, Vertrag ${tagAlsText(r.vertragAm)}, Übergang ${tagAlsText(r.uebergangAm)}.`,
    "", ...tabelle([b.aufstockungCent === 0 ? "Zum Buchwert" : "So nah am Buchwert wie möglich", ""], [
      ["Buchwert: Dinge minus Schulden", alsText(b.buchwertCent)],
      ["Ansatz bei der GmbH", alsText(b.ansatzCent)],
      ["Geld oder Darlehen neben den Anteilen, höchstens ohne Folgen", alsText(b.erlaubteGegenleistungCent)],
      ...zeilen(b.sofort),
      ["Gewinn, der sofort zählt", offen(b.sofortCent)],
      ["Einkommensteuer und Soli darauf, ohne Gewerbesteuer", steuer(b.steuer)],
      ["Anschaffungskosten deiner neuen Anteile", alsText(b.anschaffungskostenCent)],
    ], [1]),
    ...(v === null ? [] : [
      "", ...tabelle(["Mit vollem Wert", ""], [
        ["Wert des Betriebs", alsText(v.wertCent)],
        ["Buchwert", alsText(-b.buchwertCent)],
        ["Kosten der Einbringung, die du trägst", alsText(-r.kostenCent)],
        ...zeilen(v.bleibt),
        ["Gewinn aus der Einbringung", offen(v.gewinnCent)],
        ["Freibetrag", alsText(-v.freibetragCent)],
        ["Gewinn nach Freibetrag", offen(v.nachFreibetragCent)],
        ...zeilen(v.laufend),
        ...v.varianten.map((x) => [SATZ[x.satz], alsText(x.steuer.gesamtCent)]),
      ], [1]), `Freibetrag: ${v.freibetragGrund}`, `${v.gewerbesteuer}.`,
    ]),
    "", `Sperrfrist für die neuen Anteile, nur wenn die GmbH unter dem vollen Wert ansetzt: ${tagAlsText(r.sperrfrist.beginn)} bis ${tagAlsText(r.sperrfrist.ende)}${r.sperrfrist.stand === "vorbei" ? ", vorbei" : ""}. Sicher frei ab ${tagAlsText(r.sperrfrist.sicherFreiAb)}.`,
    ...(r.alteAnteileCent > 0 ? [`Auch deine alten Anteile (${alsText(r.alteAnteileCent)}) können mitgesperrt sein: soweit die neuen weniger wert sind, als du dafür gegeben hast, und der Wert auf die alten übergeht (§ 22 Abs. 7 UmwStG).`] : []),
    "", ...tabelle(["Verkauf aller Anteile", "Siebtel", "Einbringungsgewinn I", "Einkommensteuer und Soli"], r.jahre.map((j) => [
      `${tagAlsText(j.von)} bis ${tagAlsText(j.bis)}`, String(j.siebtel), offen(j.gewinnCent), steuer(j.steuer),
    ]), [1, 2, 3]),
    `Zu versteuern ist er rückwirkend für ${r.stichtag.slice(0, 4)}.`,
    "", ...tabelle(["Nachweis", "Stichtag", "muss ankommen bis", "Stand"], r.nachweise.map((n) => [String(n.nr), tagAlsText(n.stichtag), `${tagAlsText(n.frist)}${n.nichtEindeutig ? " *" : ""}`, NACHWEISSTAND[n.stand]]), []),
    ...(r.nachweise.some((n) => n.nichtEindeutig) ? ["* Ob dieser Nachweis noch nötig ist, ist nicht eindeutig. Gib ihn vorsichtshalber ab."] : []),
  ];
}

function einzeln(e: Einzelrechnung): string[] {
  return [
    "", e.neuanfang ? "WEG 2: NEU ANFANGEN, DEN ALTEN BETRIEB AUSLAUFEN LASSEN" : `WEG 2: NUR EINZELNE DINGE ÜBERTRAGEN, AM ${tagAlsText(e.am)}`,
    ...(e.neuanfang
      ? ["Nichts geht über, also entsteht daraus kein Gewinn. Der alte Betrieb läuft mit seinen Aufträgen aus. Sein Ende rechnet „pnpm steuern aufgabe“."]
      : ["", ...tabelle(["Ding", "Weg", "Wert", "Preis", "Buchwert", "Gewinn"], [
        ...e.posten.map((p) => [p.name, UEBERTRAGUNG[p.weg], offen(p.wertCent), alsText(p.preisCent), alsText(p.buchwertCent), offen(p.gewinnCent)]),
        ["zusammen", "", "", "", "", offen(e.gewinnCent)],
        ["Einkommensteuer und Soli, ohne Gewerbesteuer", "", "", "", "", steuer(e.steuer)],
      ], [2, 3, 4, 5]), ...e.posten.map((p) => `- ${p.name}: ${p.text}`)]),
    ...liste("Achtung:", e.warnungen),
  ];
}

const holding = (h: Holdingkette): string[] => [
  "", `SPÄTER IN DIE HOLDING: ${h.name}${h.am ? `, ${tagAlsText(h.am)}` : ", noch ohne Tag"}`, ...h.regeln.map((x) => `- ${x}`),
  ...(h.sperrfrist ? [
    `Zweite Sperrfrist: ${tagAlsText(h.sperrfrist.beginn)} bis ${tagAlsText(h.sperrfrist.ende)}.`,
    `Nachweise dafür, Stichtag und letzter Tag: ${h.nachweise.map((n) => `${tagAlsText(n.stichtag)} (${tagAlsText(n.frist)})`).join(", ")}.`,
  ] : []),
];

const schritt = (s: Wechselschritt, i: number): string[] => [
  `${i + 1}. ${s.was}`, `   Wer: ${s.wer}`, `   Wann: ${s.wann}${s.bis ? `. Letzter Tag: ${tagAlsText(s.bis)}` : ""}`, `   ${s.text}`,
  ...(s.quellen.length > 0 ? [`   Quelle: ${s.quellen.map((q) => q.text).join("; ")}`] : []),
];

export function einbringungText(e: Einbringungsergebnis): string {
  return [
    `Vom Einzelunternehmen in die GmbH oder UG: ${e.betrieb} und ${e.gesellschaft}`, `Stand ${tagAlsText(e.heute)}, Recht ${e.rechtsstand}.`,
    ...liste("Hier brauchst du jemanden:", e.hilfe),
    ...liste("Es fehlt noch:", e.offeneAngaben),
    ...(e.einbringung ? einbringung(e.einbringung) : []), ...(e.holding ? holding(e.holding) : []), ...(e.einzeln ? einzeln(e.einzeln) : []),
    ...e.schritte.flatMap((w) => ["", `SCHRITTE: ${w.weg}`, ...w.schritte.flatMap(schritt)]),
    ...liste("Hinweise:", e.hinweise),
    ...liste("Nicht sicher geklärt:", e.offeneRechtsfragen),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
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
