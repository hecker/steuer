import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const ZUORDNUNGEN = ["betrieb", "privat", "ueberlassen"] as const;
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

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const UEBERLASSUNG_AUSSCHLUESSE = {
  ohneBeschluss: "Die Person ist in der Geschäftsführung, und die Gesellschafter haben der privaten Nutzung nicht zugestimmt, oder erst nachdem sie begonnen hat.",
  nahestehend: "Die Person ist selbst nicht beteiligt, aber mit einem Gesellschafter verheiratet, verwandt, verschwägert oder steht ihm sonst nahe, oder sie lebt mit ihm zusammen.",
  fahrtenbuch: "Die private Nutzung soll mit einem Fahrtenbuch und den echten Kosten gerechnet werden.",
  zuzahlung: "Die Person zahlt etwas für das Auto: ein Entgelt an die Firma, einen Teil des Kaufpreises oder der Raten, oder Tanken, Strom und andere Kosten ohne Erstattung.",
  festerWert: "Im Vertrag steht ein fester Geldwert für die private Nutzung, oder die Person verzichtet dafür auf einen Teil ihres Gehalts.",
  mehrerePersonen: "Im Jahr der Datei darf auch eine andere Person das Auto privat fahren, zugleich oder nacheinander, oder es gehört zu einem Pool.",
  weitererFirmenwagen: "Die Person darf zur selben Zeit noch ein anderes Auto der Firma privat fahren.",
  nurGelegentlich: "Das Auto wird nur für einzelne Anlässe überlassen, an höchstens fünf Tagen im Monat.",
  monateOhneAuto: "Zwischen Beginn und Ende der Überlassung gibt es einen vollen Kalendermonat, in dem die Person das Auto nicht privat fahren durfte.",
  einzelneFahrten: "Die Wege zur Arbeit sollen nach einzelnen Tagen gerechnet werden (0,002 % je Fahrt) statt mit 0,03 % je Monat, oder die Entfernung hat sich in diesem Jahr geändert.",
  doppelterHaushalt: "Die Person hat wegen der Arbeit eine zweite Wohnung und fährt mit dem Auto nach Hause (doppelte Haushaltsführung).",
  fahrer: "Die Firma stellt auch einen Fahrer.",
  ausland: "Die Person wohnt oder arbeitet im Ausland.",
  minijob: "Die Person ist in einem Minijob angestellt.",
} as const;
export type UeberlassungAusschluss = keyof typeof UEBERLASSUNG_AUSSCHLUESSE;

/** Private Nutzung durch eine angestellte Person, auch in der Geschäftsführung */
export interface Ueberlassung {
  /** Name oder Kürzel. Gleich bei allen Autos derselben Person, davon hängt der Autowechsel ab. */
  person: string;
  /** beteiligt, auch über eine andere Gesellschaft */
  gesellschafter: boolean;
  vereinbartAm: Tag;
  /** erster Tag, an dem die Person das Auto privat fahren darf */
  von: Tag;
  /** letzter Tag. null: läuft weiter */
  bis: Tag | null;
  /** Nur bei Elektro und Hybrid: Tag, an dem die Gesellschaft das Auto zum ersten Mal jemandem privat überlassen hat */
  ersteUeberlassung: Tag | null;
  /** volle Kilometer zwischen Wohnung und erster Tätigkeitsstätte. null: keine solchen Wege */
  entfernung: number | null;
}

/** Auto einer UG oder GmbH, das eine angestellte Person laut Vertrag auch privat fahren darf */
export interface Firmenwagen {
  id: string;
  text: string;
  zuordnung: "ueberlassen";
  antrieb: Betriebsfahrzeug["antrieb"];
  hybrid: Betriebsfahrzeug["hybrid"];
  listenpreis: Cent;
  /** null: gekauft. Dann gibt es genau eine Anlage mit der Gruppe „kfz“. Beides zusammen: nach dem Leasing gekauft */
  leasing: Leasing | null;
  ueberlassung: Ueberlassung;
}

export type Fahrzeug = Betriebsfahrzeug | Privatfahrzeug | Firmenwagen;

export const FIRMENWAGEN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Firmenwagen mit Fahrtenbuch, Zuzahlungen, Gehaltsverzicht, doppelter Haushaltsführung, Fahrer oder einzeln gerechneten Fahrten zur Arbeit",
  "Firmenwagen ohne vereinbarte private Nutzung, für mehrere Personen, für Angehörige von Gesellschaftern, im Minijob oder im Ausland",
  "Firmenwagen bei Einzelunternehmen, GbR und Kleinunternehmern, Autos der UG oder GmbH ohne private Nutzung",
  "Elektroautos und Hybride als Firmenwagen, für die noch der Batterieabzug gilt, und nach dem Leasing gekaufte Elektroautos, wenn Leasing und Kauf zu verschiedenen Kürzungen führen",
];

/** Nur für den Befehl „firmenwagen“ */
export const FIRMENWAGEN_LOHN_NICHT_UNTERSTUETZT: readonly string[] = [
  ...FIRMENWAGEN_NICHT_UNTERSTUETZT,
  "Jahresabschluss, Zwischenstand und Offenlegung einer UG oder GmbH mit Auto",
  "Der geringere Wert, wenn die echten Kosten des Autos im Jahr kleiner sind als die Werte nach der 1-%-Regel (Kostendeckelung)",
  "Lohnabrechnung, Lohnsteuer, Pauschalsteuer von 15 % für Wege zur Arbeit und Beiträge zur Sozialversicherung. Das macht dein Lohnprogramm",
  "Ob Gehalt und Auto zusammen angemessen sind. Das entscheidet das Finanzamt im Einzelfall",
];

/** Auch die Umsatzsteuer wäre zu teilen (UStAE 15.23 Abs. 7). Als „reise“ gebucht, zählt es ganz, und das Programm merkt es nicht. */
const KURZMIETE = "Kurz gemietetes Auto, das du auch privat fährst";

export const FAHRZEUG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Autos in einer GbR und Autos, die Angestellte privat fahren. Für UG und GmbH gibt es den Firmenwagen in der Umsatzsteuer, aber nicht im Abschluss",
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
  "Autos in einer GbR, Lastwagen, Motorräder und Fahrräder",
  ...FIRMENWAGEN_NICHT_UNTERSTUETZT,
  "Bei Autos: Einlage, auch weil ein privates Auto mehr als zur Hälfte für den Betrieb fährt, Kauf im Ausland, nur teilweise Zuordnung zum Unternehmen, Sonderzahlung beim Leasing zusammen mit „umsatzsteuerWert“: „kilometer“, volle Monate ohne private Fahrten bei der 1-%-Regel",
  "Vorsteuer aus Kosten des privaten Autos bei einer Sonderzahlung für das Leasing, bei Gutschriften und wenn Leistung oder Lieferung in einem anderen Jahr liegen",
  KURZMIETE,
];
