/** Die Anteilstauschdatei: Ein Gründer hat GmbH-Anteile zum Buchwert in seine Holding eingebracht oder plant es. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";

export const ANTEILSTAUSCH_FORMAT = "steuern-anteilstausch/1";

export const ANTWORTEN = ["ja", "nein", "unklar"] as const;
export type Antwort = (typeof ANTWORTEN)[number];

/** Tag, null für „noch nicht geschehen“ oder "unklar" */
export type Zeitangabe = Tag | null | "unklar";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const TAUSCH_AUSSCHLUESSE = {
  betriebsvermoegen: "Die Anteile lagen vor der Einbringung in einem Betriebsvermögen, nicht im Privatvermögen.",
  keineNatuerlichePerson: "Eingebracht hat kein Mensch, sondern eine Gesellschaft, z. B. eine GbR oder eine andere GmbH.",
  ausland: "Gründer, Holding oder GmbH saß bei der Einbringung im Ausland, oder ein anderer Staat durfte den Gewinn aus den Anteilen besteuern.",
  andererWert: "Die Holding hat die Anteile in ihrer Steuerbilanz freiwillig mit mehr als dem Buchwert angesetzt, nicht nur wegen einer zu hohen Gegenleistung.",
  schonGesperrt: "Für die Anteile lief schon vorher eine Sperrfrist, z. B. aus einer früheren Einbringung oder Umwandlung.",
  mitBetrieb: "Zusammen mit den Anteilen wurde ein Betrieb oder ein Teil davon eingebracht.",
  verschiedeneTage: "Die Anteile sind an verschiedenen Tagen auf die Holding übergegangen. Dann braucht jeder Tag eine eigene Datei.",
} as const;
export type TauschAusschluss = keyof typeof TAUSCH_AUSSCHLUESSE;

export interface Einbringung {
  /** Tag des Notarvertrags */
  vertrag: Tag;
  /** Tag, an dem die Anteile wirtschaftlich auf die Holding übergehen. Ab hier läuft die Sperrfrist. */
  uebergang: Tag;
  /** Nennbetrag der eingebrachten Anteile */
  nennbetrag: Cent;
  /** Stimmrechte der Holding an der GmbH danach, mit dem, was sie vorher schon hatte */
  stimmrechteDanach: Prozent | "unklar";
  neueAnteile: Antwort;
  anschaffungskosten: Cent;
  /** Was der Gründer außer den neuen Anteilen bekommen hat, z. B. Geld oder ein Darlehen */
  sonstigeGegenleistung: Cent;
  /** Antrag der Holding auf den Buchwert */
  antragGestellt: Zeitangabe;
  /** Erste Abgabe der Steuerbilanz, in der die Anteile stehen */
  schlussbilanzAbgegeben: Zeitangabe;
  /** Wert der eingebrachten Anteile am Tag des Übergangs. null: nicht bekannt, dann gibt es keine Rechnung. */
  gemeinerWert: Cent | null;
  kosten: Cent;
}

export interface Nachweis {
  stichtag: Tag;
  /** Tag, an dem der Nachweis beim Finanzamt ankam */
  eingegangen: Tag;
  beleg: string | null;
  /** Nur bei verspäteten: Hat das Finanzamt ihn trotzdem berücksichtigt? */
  vomFinanzamtBeruecksichtigt: Antwort;
}

export const EMPFAENGER = ["person-inland", "person-ausland", "gesellschaft-oder-stiftung", "unklar"] as const;
export const ORTE = ["inland", "eu-ewr", "drittstaat", "unklar"] as const;
export const VERSCHMELZUNGEN = ["gesellschaft-auf-holding", "gesellschaft-auf-andere", "holding-auf-andere", "andere-auf-gesellschaft", "andere-auf-holding", "unklar"] as const;
export const FIRMEN = ["gesellschaft", "holding"] as const;
export const VERFAHREN = ["eroeffnet", "mangels-masse-abgelehnt", "unklar"] as const;
export const ZIELFORMEN = ["kapitalgesellschaft", "personengesellschaft"] as const;

/** „gesellschaft“ ist die GmbH, deren Anteile eingebracht wurden. */
export type Schritt = { am: Tag } & (
  | { art: "verkauf-gesellschaft"; nennbetrag: Cent }
  | { art: "verkauf-holding"; zumVollenWert: Antwort }
  | { art: "schenkung-holding" | "erbfall"; an: (typeof EMPFAENGER)[number] }
  | { art: "schenkung-gesellschaft"; an: (typeof EMPFAENGER)[number] | "kapitalgesellschaft"; nennbetrag: Cent }
  | { art: "weitereinbringung"; in: (typeof ZIELFORMEN)[number]; zumBuchwert: Antwort; gegenNeueAnteile: Antwort; gegenleistungInGrenzen: Antwort; nennbetrag: Cent }
  | { art: "liquidation" | "loeschung" | "spaltung" | "darlehensverzicht" | "verpfaendung"; wer: (typeof FIRMEN)[number] }
  | { art: "gewinnausschuettung"; ausEinlagekonto: Antwort }
  | { art: "einlagenrueckgewaehr"; betrag: Cent; nennbetragHolding: Cent; buchwertVorher: Cent }
  | { art: "verschmelzung"; wie: (typeof VERSCHMELZUNGEN)[number] }
  | { art: "formwechsel"; wer: (typeof FIRMEN)[number]; in: (typeof ZIELFORMEN)[number] }
  | { art: "insolvenz"; wer: (typeof FIRMEN)[number]; verfahren: (typeof VERFAHREN)[number] }
  | { art: "kapitalerhoehung"; neueZahlenVollenWert: Antwort; holdingVerkauftRechteOderAnteile: Antwort }
  | { art: "kapitalerhoehung-holding"; neueZahlenVollenWert: Antwort; gruenderVerkauftRechteOderAnteile: Antwort }
  | { art: "kapitalerhoehung-aus-ruecklagen" }
  | { art: "umzug"; wer: "holding" | "gruender"; wohin: (typeof ORTE)[number] }
  | { art: "anderer-schritt"; text: string }
);
export type Schrittart = Schritt["art"];

export interface Anteilstausch {
  gruender: string;
  holding: string;
  gesellschaft: string;
  stammkapital: Cent;
  einbringung: Einbringung;
  nachweise: Nachweis[];
  schritte: Schritt[];
}

/** Erkennt das Programm nicht immer selbst */
export const TAUSCH_NICHT_UNTERSTUETZT: readonly string[] = [
  "Einbringung eines Betriebs, einer Einzelfirma oder aus einem Betriebsvermögen",
  "Gründer, Holding oder GmbH im Ausland",
  "Ansatz über dem Buchwert, den die Holding freiwillig gewählt hat",
  "Weiterrechnen, nachdem Anteile verschenkt, vererbt oder weiter eingebracht wurden",
  "Anteile mit Treuhand, Option oder Rückkaufrecht, bei denen unklar ist, wem sie wirtschaftlich gehören",
  "Verkaufte Bezugsrechte und Wert, der auf Anteile anderer übergegangen ist",
  "Bewertung der GmbH: Den Wert schätzt das Programm nie",
  "Deine persönliche Steuer, Zinsen, Kirchensteuer und die Steuer der Holding",
  "Verträge, Beschlüsse und die Arbeit von Notariat und Handelsregister",
];
