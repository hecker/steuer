import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const ZUORDNUNGEN = ["betrieb", "privat"] as const;
export const ANTRIEBE = ["verbrenner", "elektro", "hybrid"] as const;
/** pauschal: 1-%-Regel. anteil: geschätzter privater Anteil an den Kosten, nur bei 10 bis 50 % betrieblicher Nutzung. */
export const PRIVATNUTZUNGEN = ["pauschal", "fahrtenbuch", "anteil"] as const;
export type Privatnutzung = (typeof PRIVATNUTZUNGEN)[number];

/** Gefahrene Kilometer in diesem Jahr, solange das Auto zum Betrieb gehört */
export interface Fahrzeugkilometer {
  gesamt: number;
  /** nur rein private Fahrten. Wege zum Betrieb gehören nicht dazu. */
  privat: number;
  /** Wege zwischen Wohnung und Betrieb. null bei „pauschal“, dort zählen Entfernung und Monate. */
  wege: number | null;
}

/** Wege zwischen Wohnung und Betrieb */
export interface Betriebswege {
  /** volle Kilometer, einfache Strecke */
  entfernung: number;
  tage: number;
  /** Monate mit solchen Wegen. null: alle Monate, in denen es das Auto gab */
  monate: number | null;
}

export interface Leasing {
  beginn: Tag;
  ende: Tag;
  /** `kosten` ohne abziehbare Vorsteuer. Für die Deckelung wird sie auf die Laufzeit verteilt. */
  sonderzahlung: { kosten: Cent; bezahltAm: Tag } | null;
}

export interface Betriebsfahrzeug {
  id: string;
  text: string;
  zuordnung: "betrieb";
  antrieb: (typeof ANTRIEBE)[number];
  /** nur bei „hybrid“ */
  hybrid: { co2: number; reichweite: number } | null;
  /** Inländischer Listenpreis bei der ersten Zulassung mit Sonderausstattung und Umsatzsteuer */
  listenpreis: Cent;
  privatnutzung: Privatnutzung;
  /** null nur, wenn das Auto in diesem Jahr nicht zum Betrieb gehört, z. B. weil nur noch Geld fließt */
  kilometer: Fahrzeugkilometer | null;
  wege: Betriebswege | null;
  /** null: gekauft. Dann gibt es genau eine Anlage mit der Gruppe „kfz“. */
  leasing: Leasing | null;
  /** ganz: volle Vorsteuer, private Nutzung wird versteuert. keine: nie Vorsteuer aus Kauf und Kosten. */
  umsatzsteuer: "ganz" | "keine";
  /** Nur bei „ganz“. pauschal: 80 % des 1-%-Werts. kilometer: privater Anteil an den Kosten mit Vorsteuer. */
  umsatzsteuerWert: "pauschal" | "kilometer" | null;
}

/**
 * Kosten eines privaten Autos mit Vorsteuer (UStAE 15.2c Abs. 3, 15.23 Abs. 4 und 7).
 * Mit „betriebsfahrt“ im Namen: ganz für den Betrieb, volle Vorsteuer. Sonst nur der Anteil nach Kilometern.
 */
export const PRIVATKOSTEN = ["tanken", "tanken-betriebsfahrt", "werkstatt", "teile", "leasing", "unfall-betriebsfahrt"] as const;
export type Privatkosten = (typeof PRIVATKOSTEN)[number];

/** Auto im Privatvermögen. In der EÜR zählen nur die Kilometersätze. */
export interface Privatfahrzeug {
  id: string;
  text: string;
  zuordnung: "privat";
  kilometer: Fahrzeugkilometer;
  wege: Betriebswege | null;
}

export type Fahrzeug = Betriebsfahrzeug | Privatfahrzeug;

/** Auch die Umsatzsteuer wäre zu teilen (UStAE 15.23 Abs. 7). Als „reise“ gebucht, zählt es ganz, und das Programm merkt es nicht. */
const KURZMIETE = "Kurz gemietetes Auto, das du auch privat fährst";

export const FAHRZEUG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Autos in einer GbR, UG oder GmbH und Autos, die Angestellte nutzen",
  "Lastwagen, Werkstattwagen und andere Fahrzeuge, die nach ihrer Bauart nicht für private Fahrten taugen, Motorräder, Fahrräder, E-Bikes und Anhänger",
  "Elektroautos und Hybride, für die noch der Batterieabzug gilt: Kauf vor 2019, Hybride ohne genug Reichweite auch bis Ende 2022",
  "Ein privates Auto in den Betrieb einlegen, auch weil du damit mehr als die Hälfte für den Betrieb fährst, Kauf im Ausland, nur teilweise Zuordnung in der Umsatzsteuer",
  "Degressive Abschreibung und die Abschreibung von 75 % im ersten Jahr für Elektroautos (§ 7 Abs. 2 und 2a EStG)",
  "Fahrten zu mehreren Betriebsstätten, Wege zum Betrieb ohne Auto, z. B. mit Fahrrad oder Bahn, doppelte Haushaltsführung, Wege von Menschen mit Behinderung, Fahrten für andere Einkünfte",
  "Sonderzahlung beim Leasing zusammen mit Fahrtenbuch oder einem Anteil nach Kilometern, mit Vorsteuerabzug auch dann, wenn die 1-%-Regel höher ist als die echten Kosten",
  "Volle Monate, in denen private Fahrten ausgeschlossen sind: Die 1-%-Regel rechnet sie trotzdem mit, der Gewinn ist dann zu hoch (BMF-Schreiben vom 18.11.2009, Rn. 15)",
  "Echte Kosten des privaten Autos statt der Kilometerpauschale, auch Unfallkosten neben der Pauschale",
  KURZMIETE,
];

/** Kurze Fassung für Voranmeldung und Jahreserklärung: nur, was die Umsatzsteuer betrifft */
export const FAHRZEUG_UMSATZSTEUER_NICHT_UNTERSTUETZT: readonly string[] = [
  "Autos in einer GbR, UG oder GmbH, Autos für Angestellte, Lastwagen, Motorräder und Fahrräder",
  "Bei Autos: Einlage, auch weil ein privates Auto mehr als zur Hälfte für den Betrieb fährt, Kauf im Ausland, nur teilweise Zuordnung zum Unternehmen, Sonderzahlung beim Leasing zusammen mit „umsatzsteuerWert“: „kilometer“, volle Monate ohne private Fahrten bei der 1-%-Regel",
  "Vorsteuer aus Kosten des privaten Autos bei einer Sonderzahlung für das Leasing, bei Gutschriften und wenn Leistung oder Lieferung in einem anderen Jahr liegen",
  KURZMIETE,
];
