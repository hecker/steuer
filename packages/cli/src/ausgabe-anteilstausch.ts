import { type Einbringungsgewinn, type Nachweisfrist, type Nachweisstand, SteuernFehler, type Schrittpruefung, type Spanne, type Tauschergebnis, type Urteil, type Versaeumnis, type Voraussetzung, type Zwischenwert, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const BUCHWERT = {
  moeglich: "Buchwert: Nach deinen Angaben sind alle geprüften Voraussetzungen erfüllt.",
  "nur-zum-teil": "Buchwert: Nach deinen Angaben nur ZUM TEIL möglich, weil die Gegenleistung zu hoch ist. Sperrfrist und Nachweis gelten trotzdem.",
  "nicht-moeglich": "Buchwert: Nach deinen Angaben NICHT möglich.",
  offen: "Buchwert: Noch offen, es fehlen Angaben.",
} as const;
const VORAUSSETZUNG: Record<Voraussetzung["stand"], string> = { erfuellt: "ja", "zum-teil": "NUR ZUM TEIL", "nicht-erfuellt": "NEIN", offen: "offen" };
export const NACHWEISSTAND: Record<Nachweisstand, string> = {
  erbracht: "erbracht", verspaetet: "zu spät, klären", anerkannt: "zu spät, aber anerkannt", abgelehnt: "zu spät, nicht anerkannt", abgegeben: "Anteile schon abgegeben, klären", "zu-frueh": "zu früh, noch einmal schicken", fehlt: "FEHLT", faellig: "jetzt schicken", kuenftig: "kommt noch",
};
const URTEIL: Record<Urteil, string> = { schaedlich: "SCHÄDLICH", unschaedlich: "unschädlich", "vorher-klaeren": "VORHER KLÄREN" };

function rechnung(g: Einbringungsgewinn): string[] {
  return tabelle(["Rechnung", ""], [
    ["Wertzuwachs bis zur Einbringung, für diese Anteile", alsText(g.vorAbbauCent)],
    [`Abbau: ein Siebtel je vollem Jahr, ${g.abgelaufeneJahre} vorbei`, alsText(-g.abbauCent)],
    ["Einbringungsgewinn II, rückwirkend", alsText(g.gewinnCent)],
    ["davon steuerpflichtig", alsText(g.steuerpflichtigCent)],
  ], [1]).map((z) => `  ${z}`);
}

function schritt(s: Schrittpruefung): string[] {
  return [
    "", `${URTEIL[s.urteil]}: ${s.titel}, ${tagAlsText(s.am)}${s.geplant ? " (geplant)" : ""}`, s.grund, ...s.folgen.map((f) => `- ${f}`),
    ...(s.gewinn ? rechnung(s.gewinn) : []),
    ...(s.hoechstens ? [`Im ungünstigsten Fall: Einbringungsgewinn II bis ${alsText(s.hoechstens.gewinnCent)}, davon steuerpflichtig ${alsText(s.hoechstens.steuerpflichtigCent)}.`] : []),
    `Quelle: ${s.quellen.map((q) => q.text).join("; ")}`,
  ];
}

/** „600.000,00 € bis 700.000,00 €“, bei gleichen Beträgen nur einer */
export const spanne = (s: Spanne): string => (s.von === s.bis ? alsText(s.bis) : `${alsText(s.von)} bis ${alsText(s.bis)}`);

export const VERSAEUMT = (v: Versaeumnis): string => {
  const [erster] = v.faelle;
  const fehlend = v.faelle.at(-1);
  if (!erster || !fehlend) return "";
  const warum = { abgelehnt: "kam zu spät und zählt nach deinen Angaben nicht", "zu-frueh": "zählt nicht, weil er zu früh kam", verspaetet: "kam zu spät, klären" } as const;
  const grund = (stand: Nachweisstand): string => (stand === "abgelehnt" || stand === "zu-frueh" || stand === "verspaetet" ? warum[stand] : "fehlt nach deinen Angaben");
  const spaet = v.faelle.filter((f) => f.stand === "verspaetet").map((f) => tagAlsText(f.stichtag)).join(", ");
  return [
    ...(spaet ? [`Zu spät angekommen: Nachweis zum ${spaet}. Ob er zählt, entscheidet das Finanzamt.`] : []),
    ...(v.sicher ? [`Der Nachweis zum ${tagAlsText(fehlend.stichtag)} ${grund(fehlend.stand)}. Frist war der ${tagAlsText(fehlend.frist)}.`] : []),
    ...v.weitere.map((f) => `Der Nachweis zum ${tagAlsText(f.stichtag)} ${grund(f.stand)}. Frist war der ${tagAlsText(f.frist)}.`),
  ].join(" ");
};

const versaeumnis = (v: Versaeumnis): string[] => {
  const [einziger] = v.faelle;
  return [
    "", `ACHTUNG: ${VERSAEUMT(v)}`,
    v.sicher ? "Das gilt dann:" : "Das gilt, wenn er nicht zählt:", ...v.folgen.map((f) => `- ${f}`),
    ...(v.faelle.length === 1 && einziger?.gewinn ? rechnung(einziger.gewinn) : []),
    ...(v.gewinn && v.steuerpflichtig && v.gewinn.von !== v.gewinn.bis ? [`Spanne: Einbringungsgewinn II ${spanne(v.gewinn)}, davon steuerpflichtig ${spanne(v.steuerpflichtig)}.`] : []),
    "Das ist noch möglich:", ...v.nochMoeglich.map((f) => `- ${f}`),
    ...([...v.faelle, ...v.weitere].some((f) => f.stand === "fehlt") ? ["Hast du einen fehlenden doch geschickt, trag ihn bei „nachweise“ ein."] : []),
  ];
};

const zwischenwert = (z: Zwischenwert, jahr: string): string[] => [
  "", ...tabelle([`Ansatz bei zu hoher Gegenleistung, zu versteuern für ${jahr}`, ""], [
    ["Gegenleistung neben den Anteilen", alsText(z.gegenleistungCent)],
    ["davon über der Grenze", alsText(z.uebersteigendCent)],
    ["Teil der Anschaffungskosten, der zum Buchwert übergeht", alsText(z.buchwertanteilCent)],
    ["Zwischenwert, mindestens die ganze Gegenleistung", alsText(z.ansatzCent)],
    ["Sofort zu versteuernder Gewinn, Kosten abgezogen", alsText(z.sofortNachKostenCent)],
    ["davon steuerpflichtig", alsText(z.sofortSteuerpflichtigNachKostenCent)],
  ], [1]),
  ...(z.sofortVorKostenCent === z.sofortNachKostenCent ? [] : [`Entsteht später für alle Anteile ein Einbringungsgewinn II, zieht der die Kosten ab. Der sofortige Gewinn steigt dann rückwirkend auf ${alsText(z.sofortVorKostenCent)}, davon steuerpflichtig ${alsText(z.sofortSteuerpflichtigVorKostenCent)}.`]),
];

const nachweiszeile = (n: Nachweisfrist): string[] => [
  String(n.nr), tagAlsText(n.stichtag), `${tagAlsText(n.frist)}${n.nichtEindeutig ? " *" : ""}`,
  n.eingegangen ? `${NACHWEISSTAND[n.stand]} (${tagAlsText(n.eingegangen)})` : NACHWEISSTAND[n.stand],
];

export function anteilstauschText(t: Tauschergebnis): string {
  const f = t.sperrfrist;
  const v = t.buchwert.voraussetzungen;
  return [
    `Anteilstausch: ${t.gesellschaft} in ${t.holding}`,
    `Eingebracht von ${t.gruender} am ${tagAlsText(t.uebergang)}, Nennbetrag ${alsText(t.nennbetragCent)}. Stand ${tagAlsText(t.heute)}, Recht ${t.rechtsstand}.`,
    "", BUCHWERT[t.buchwert.ergebnis],
    ...v.map((x) => `- ${x.punkt}: ${VORAUSSETZUNG[x.stand]}. ${x.text} (${x.quelle.text})`),
    ...(t.zwischenwert ? zwischenwert(t.zwischenwert, t.uebergang.slice(0, 4)) : []),
    ...(f ? [
      "", `Sperrfrist: ${tagAlsText(f.beginn)} bis ${tagAlsText(f.ende)}${f.stand === "vorbei" ? ", vorbei" : ""}`,
      ...(f.stand === "vorbei" ? [] : ["Verkauft die Holding in dieser Zeit eingebrachte Anteile, versteuert der Gründer rückwirkend. Je vollem Jahr fällt ein Siebtel weg."]),
      ...(t.versaeumnis ? versaeumnis(t.versaeumnis) : []),
      "", "Verkauf aller eingebrachten Anteile in diesem Zeitraum:",
      ...tabelle(["Jahr", "von", "bis", "zu versteuern", "Einbringungsgewinn II", "davon steuerpflichtig"], t.jahre.map((j) => [
        String(j.nr), tagAlsText(j.von), tagAlsText(j.bis), `${j.siebtel}/7`, j.gewinn ? alsText(j.gewinn.gewinnCent) : "Wert fehlt", j.gewinn ? alsText(j.gewinn.steuerpflichtigCent) : "Wert fehlt",
      ]), [0, 3, 4, 5]),
      ...(t.werte ? [`Vor dem Abbau: ${alsText(t.werte.gemeinerWertCent)} Wert − ${alsText(t.werte.kostenCent)} Kosten − ${alsText(t.werte.ansatzCent)} ${t.zwischenwert ? "Zwischenwert" : "Anschaffungskosten"} = ${alsText(t.werte.vorAbbauCent)}`] : []),
      "", "Nachweis an das Finanzamt des Gründers, jedes Jahr:",
      ...tabelle(["Nr.", "Stichtag", "Frist", "Stand"], t.nachweise.map(nachweiszeile), [0]),
      ...(t.nachweise.some((n) => n.nichtEindeutig) ? ["* nicht eindeutig, siehe offene Rechtsfragen"] : []),
      ...(t.schreiben ? ["Vorlage für den Brief: derselbe Befehl mit --schreiben"] : []),
    ] : []),
    ...(t.schritte.length > 0 ? ["", "Eingetragene Schritte", ...t.schritte.flatMap(schritt)] : []),
    ...(t.gesamt ? ["", `Alles bisher Passierte zusammen: Einbringungsgewinn II ${spanne(t.gesamt.gewinn)}, davon steuerpflichtig ${spanne(t.gesamt.steuerpflichtig)}. Unklare Schritte und verkaufte Bezugsrechte sind nicht enthalten.`] : []),
    ...liste("Hinweise:", t.hinweise),
    ...liste("Offene Rechtsfragen:", t.offeneRechtsfragen),
    ...(f ? [] : liste("Typische Fehler:", t.typischeFehler)),
    ...nichtUnterstuetzt(t.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}

export function schreibenText(t: Tauschergebnis): string {
  const s = t.schreiben;
  if (!s) throw new SteuernFehler(["Für diese Datei gibt es keine Vorlage.", ...t.hinweise]);
  const strich = "-".repeat(60);
  return [
    "Vorlage, nur verwenden, wenn jeder Satz stimmt.",
    s.ueberfaellig ? `Mindestens eine Frist ist vorbei (${tagAlsText(s.spaetestens)}). Schick die fehlenden Nachweise jetzt und hol dir Hilfe.` : `Abschicken frühestens am ${tagAlsText(s.fruehestens)}, ankommen spätestens am ${tagAlsText(s.spaetestens)}.`,
    "", strich, s.brief, strich, s.bestaetigung, strich, "", "So geht es über „Mein ELSTER“:", ...s.weg.map((w, i) => `${i + 1}. ${w}`), ...SCHLUSS, "",
  ].join("\n");
}
