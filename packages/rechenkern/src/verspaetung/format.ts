import type { Zugangsweg } from "../bescheid/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const VERSPAETUNG_FORMAT = "steuern-verspaetet/1";

export const ERKLAERUNGEN = {
  einkommensteuer: "Einkommensteuer",
  koerperschaftsteuer: "Körperschaftsteuer",
  umsatzsteuer: "Umsatzsteuer",
  gewerbesteuermessbetrag: "Gewerbesteuer-Messbetrag",
} as const;
export type Erklaerungssteuer = keyof typeof ERKLAERUNGEN;

export const ZAHLUNGSSTEUERN = {
  einkommensteuer: "Einkommensteuer",
  koerperschaftsteuer: "Körperschaftsteuer",
  solidaritaetszuschlag: "Soli",
  umsatzsteuer: "Umsatzsteuer",
  lohnsteuer: "Lohnsteuer",
  gewerbesteuer: "Gewerbesteuer",
} as const;
export type Zahlungssteuer = keyof typeof ZAHLUNGSSTEUERN;

/** Woher der Abgabetag kommt. Davon hängt ab, ob das Finanzamt den Zuschlag festsetzen muss oder nur darf. */
export const FRISTARTEN = ["gesetzlich", "steuerberatung", "angeordnet", "verlaengert", "aufgefordert"] as const;
export type Fristart = (typeof FRISTARTEN)[number];

export interface VerspaetungBescheid {
  bescheiddatum: Tag;
  zugangsweg: Zugangsweg;
  rechtsbehelfsbelehrung: boolean;
  /** Das Finanzamt hat geschätzt, weil keine Erklärung da war. */
  geschaetzt: boolean;
  /** „unter Vorbehalt der Nachprüfung“ (§ 164 AO) */
  vorbehalt: boolean;
  /** Tag, an dem ein Einspruch beim Finanzamt einging */
  einspruchAm: Tag | null;
}

export interface VerspaeteteErklaerung {
  steuer: Erklaerungssteuer;
  jahr: number;
  /** War die Abgabe Pflicht? Ohne Pflicht kein Zuschlag (§ 152 Abs. 1 Satz 1 AO). null: nicht geklärt */
  abgabepflicht: boolean | null;
  fristart: Fristart;
  /** Abgabetag laut Finanzamt, nur bei „angeordnet“, „verlaengert“ und „aufgefordert“ */
  fristBis: Tag | null;
  /** null: noch nicht abgegeben */
  eingegangenAm: Tag | null;
  /** null: noch nicht bekannt. Beim Messbetrag immer null */
  festgesetzt: Cent | null;
  vorauszahlungen: Cent;
  abzugsbetraege: Cent;
  /** Vor dem Bescheid freiwillig gezahlt. Dann fallen Zinsen teilweise weg (§ 233a Abs. 8 AO). */
  vorabGezahlt: boolean;
  bescheid: VerspaetungBescheid | null;
}

export interface SpaeteZahlung {
  steuer: Zahlungssteuer;
  /** Betrag, der am Fälligkeitstag offen war */
  betrag: Cent;
  faelligAm: Tag;
  grundlage: "bescheid" | "anmeldung";
  angemeldetAm: Tag | null;
  weg: "ueberweisung" | "lastschrift";
  /** Nur bei Lastschrift: Das Mandat lag rechtzeitig vor (§ 224 Abs. 2 Nr. 3 AO). Sonst null */
  mandatRechtzeitig: boolean | null;
  /** Tag der Gutschrift beim Finanzamt. null: noch offen */
  gezahltAm: Tag | null;
}

export const GROESSEN = ["kleinst-hinterlegung", "klein", "mittel-gross"] as const;

export interface VerspaeteteOffenlegung {
  stichtag: Tag;
  groesse: (typeof GROESSEN)[number];
  offengelegtAm: Tag | null;
  androhung: { zugestelltAm: Tag; betrag: Cent } | null;
  festsetzung: { datum: Tag; zugestelltAm: Tag } | null;
}

export const VERSPAETUNG_AUSSCHLUESSE = {
  landwirtschaft: "Du hast Einkünfte aus Land- und Forstwirtschaft. Dafür gelten andere Fristen.",
  geaenderterBescheid: "Der Bescheid ändert einen früheren Bescheid für dasselbe Jahr. Zinsen und Zuschläge werden dann anders gerechnet.",
  rueckwirkung: "Ein Verlust aus einem späteren Jahr oder ein rückwirkendes Ereignis hat die Steuer geändert, z. B. eine nachträgliche Änderung des Kaufpreises.",
  spaeteVorauszahlungen: "Das Finanzamt hat Vorauszahlungen erst nach dem Beginn der Zinsen festgesetzt oder geändert.",
  betriebBeendet: "Die selbstständige Tätigkeit endete im Laufe des Jahres, und es geht um die Umsatzsteuer dieses Jahres. Dann war die Erklärung schon nach einem Monat fällig.",
  teilzahlung: "Eine Steuer wurde in mehreren Teilen gezahlt oder verrechnet.",
  stundungGewaehrt: "Das Finanzamt hat schon eine Stundung, Aussetzung der Vollziehung oder Ratenzahlung bewilligt.",
  steuerstraftat: "Es läuft ein Strafverfahren oder eine Steuerfahndung, oder Einnahmen wurden bewusst verschwiegen.",
  insolvenz: "Es läuft ein Insolvenzverfahren, oder es ist beantragt.",
  kapitalmarkt: "Die Gesellschaft ist am Kapitalmarkt notiert, oder es geht um einen Konzernabschluss.",
} as const;
export type VerspaetungAusschluss = keyof typeof VERSPAETUNG_AUSSCHLUESSE;

export const VERSPAETUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob das Finanzamt einen Verspätungszuschlag festsetzt, wenn es ihn nicht festsetzen muss. Gezeigt wird beides: 0 € und der Betrag nach dem Gesetz",
  "Verspätungszuschlag bei Voranmeldung und Lohnsteueranmeldung. Das Gesetz nennt keinen Satz, der Betrag bleibt offen",
  "Ob ein Einspruch, eine Aussetzung, eine Stundung, ein Erlass oder eine längere Frist Erfolg hat",
  "Zinsen zu deinen Gunsten bei einer Erstattung",
  "Zinsen zur Gewerbesteuer. Die rechnet die Gemeinde",
  "Zinsen für Stundung, Aussetzung und hinterzogene Steuern",
  "Erlass von Zinsen nach freiwilliger Zahlung vor dem Bescheid. Das Programm nennt dann nur den Höchstbetrag",
  "Kirchensteuer, dafür gelten Regeln der Länder",
  "Zahlung bar oder mit Scheck. Dann gibt es keine Schonfrist",
  "Feststellungserklärungen, z. B. für eine GbR, und Erklärungen zur Erbschaft-, Schenkung- und Grundsteuer",
  "Zwangsgeld, Mahnung und Vollstreckung",
  "Bescheide an mehrere Personen, förmliche Zustellung und Versand an eine Steuerberatung",
  "Offenlegung von Geschäftsjahren mit Stichtag vor dem 31.12.2022, von Zweigniederlassungen und ein zweites oder weiteres Ordnungsgeld",
  "Feiertage, die nur in einzelnen Ländern oder Orten gelten. Das Programm weist auf sie hin",
];

export interface Verspaetungsdatei {
  name: string;
  erklaerungen: VerspaeteteErklaerung[];
  zahlungen: SpaeteZahlung[];
  offenlegung: VerspaeteteOffenlegung | null;
}
