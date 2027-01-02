import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const ANLAGE_N_FORMAT = "steuern-anlage-n/1";

/** Fälle mit eigenen Regeln. Jede Frage braucht ein Ja oder Nein, „ja“ bricht ab. */
export const ANLAGE_N_AUSSCHLUESSE = {
  versorgungsbezuege: "Versorgungsbezüge mit einem Betrag bei Nr. 9 oder 32 der Lohnsteuerbescheinigung (Nachzahlung für mehrere Jahre, Sterbegeld, Kapitalauszahlung), mit mehreren Werten bei Nr. 29 bis 31 oder mit einer neuen Berechnung des Freibetrags im Jahr. Eine laufende Pension oder Betriebsrente mit Nr. 8, 29 und 30 gehört in „versorgung“ und ist hier kein Ja.",
  abfindung: "Abfindung, Entschädigung oder Lohn für mehrere Jahre (Nr. 10 der Lohnsteuerbescheinigung).",
  lohnOhneSteuerabzug: "Lohn, von dem keine Lohnsteuer einbehalten wurde und der in keiner Lohnsteuerbescheinigung steht, z. B. von Arbeitgebern im Ausland. Ein pauschal versteuerter Minijob zählt nicht dazu.",
  ausland: "Arbeit im Ausland mit steuerfreiem Lohn, Grenzgänger oder Wohnsitz im Ausland.",
  behinderung: "Grad der Behinderung von mindestens 70, oder mindestens 50 mit Merkzeichen „G“. Statt der Entfernungspauschale sind dann die tatsächlichen Kosten möglich.",
  doppelteHaushaltsfuehrung: "Zweite Wohnung am Arbeitsort (doppelte Haushaltsführung).",
  arbeitszimmer: "Häusliches Arbeitszimmer als Mittelpunkt der gesamten Arbeit, bei der Anstellung abgezogen mit den tatsächlichen Kosten oder der Jahrespauschale.",
  homeofficeAndereTaetigkeit: "Dieselben Kalendertage aus „homeoffice“ werden auch bei einer anderen Tätigkeit abgezogen, z. B. bei einer Selbständigkeit. Jeder Tag zählt nur einmal. Stehen dort andere Tage, trag hier false ein und ihre Zahl unter „homeoffice“ bei „tageAndereTaetigkeit“.",
  einzelneWege: "An manchen Tagen wurde nur der Hinweg oder nur der Rückweg gefahren. Dann zählt nur die halbe Pauschale.",
  mehrereStaettenOhneRueckkehr: "An einem Tag mehrere erste Tätigkeitsstätten, ohne dazwischen nach Hause zu fahren.",
  faehreFlugSammelbefoerderung: "Arbeitsweg mit Fähre oder Flugzeug oder kostenlos mit dem Sammeltransport des Arbeitgebers.",
  ersteAusbildung: "Kosten für die erste Ausbildung oder das erste Studium ohne Arbeitsvertrag. Das sind keine Werbungskosten.",
  auslandsreisen: "Dienstreisen ins Ausland. Dort gelten andere Verpflegungspauschalen.",
  langeAuswaertstaetigkeit: "Länger als drei Monate an demselben auswärtigen Einsatzort. Die Verpflegungspauschale endet dann.",
} as const;
export type AnlageNAusschluss = keyof typeof ANLAGE_N_AUSSCHLUESSE;

/** Pension oder Betriebsrente vom früheren Arbeitgeber */
export interface Versorgungsbezug {
  /** Nr. 8, im Bruttoarbeitslohn enthalten */
  betrag: Cent;
  /** Nr. 29 */
  bemessungsgrundlage: Cent;
  /** Nr. 30 */
  jahr: number;
  /** Nr. 31, sonst 1 und 12 */
  ersterMonat: number;
  letzterMonat: number;
}

export interface Lohnsteuerbescheinigung {
  arbeitgeber: string;
  steuerklasse: number;
  bruttoarbeitslohn: Cent;
  lohnsteuer: Cent;
  solidaritaetszuschlag: Cent;
  kirchensteuer: Cent;
  /** Nr. 15, zählt für den Progressionsvorbehalt */
  lohnersatz: Cent;
  /** Nr. 17 */
  fahrtkostenSteuerfrei: Cent;
  /** Nr. 18 */
  fahrtkostenPauschal: Cent;
  versorgung: Versorgungsbezug | null;
}

export interface Arbeitsweg {
  name: string;
  tage: number;
  /** einfache Entfernung, volle Kilometer */
  kilometer: number;
  davonAuto: number;
  /** tatsächliche Kosten für Bus und Bahn im Jahr */
  kostenOeffentliche: Cent;
}

export const ARBEITSMITTEL_ABZUG = ["sofort", "digital", "verteilen"] as const;
export interface Arbeitsmittel {
  name: string;
  datum: Tag;
  /** mit Umsatzsteuer */
  preis: Cent;
  preisNetto: Cent | null;
  /** beruflicher Anteil in Prozent */
  beruflich: number;
  abzug: (typeof ARBEITSMITTEL_ABZUG)[number];
  nutzungsdauer: number | null;
}

export const REISETAGE = ["ueber-8-stunden", "an-oder-abreise", "24-stunden"] as const;
export const MAHLZEITEN = ["fruehstueck", "mittagessen", "abendessen"] as const;
export interface Reisetag {
  art: (typeof REISETAGE)[number];
  /** vom Arbeitgeber gestellt */
  mahlzeiten: (typeof MAHLZEITEN)[number][];
}

export const FAHRZEUGE = ["auto", "anderes-motorfahrzeug", "keines"] as const;
export interface Reise {
  name: string;
  fahrzeug: (typeof FAHRZEUGE)[number];
  /** gefahrene Kilometer, hin und zurück */
  kilometer: number;
  fahrkarten: Cent;
  uebernachtung: Cent;
  nebenkosten: Cent;
  tage: Reisetag[];
  ersetztReisekosten: Cent;
  ersetztVerpflegung: Cent;
}

export interface Kostenbeleg { name: string; betrag: Cent }

export interface AnlageNAngaben {
  jahr: number;
  name: string;
  lohnsteuerbescheinigungen: Lohnsteuerbescheinigung[];
  arbeitswege: Arbeitsweg[];
  homeoffice: {
    /** überwiegend zu Hause gearbeitet, erste Tätigkeitsstätte nicht aufgesucht */
    tageOhneBetrieb: number;
    /** für die Arbeit steht dauerhaft kein anderer Platz bereit, der Betrieb darf am selben Tag aufgesucht werden */
    tageOhneAnderenArbeitsplatz: number;
    /** andere Kalendertage, deren Tagespauschale schon bei einer anderen Tätigkeit zählt. Sie verbrauchen den Höchstbetrag zuerst. */
    tageAndereTaetigkeit: number;
    /** nötig, wenn für einen Teil des Jahres ein Arbeitszimmer abgezogen wird */
    zeitraum: { von: Tag; bis: Tag } | null;
  };
  arbeitsmittel: Arbeitsmittel[];
  /** Rechnungsbetrag je Monat, höchstens einer je Monat */
  telefon: { monat: number; betrag: Cent; ersetzt: Cent }[];
  fortbildungen: Kostenbeleg[];
  gewerkschaft: Cent;
  /** ohne Gewerkschaft */
  berufsverbaende: Kostenbeleg[];
  reisen: Reise[];
  weitere: Kostenbeleg[];
  /** Kosten, die nur zur Pension oder Betriebsrente gehören */
  versorgungWerbungskosten: Cent;
  /** Gewerkschaftsbeitrag, der zur Pension oder Betriebsrente gehört. Darf fehlen */
  versorgungGewerkschaft: Cent;
}
