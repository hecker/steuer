/** Die Lohnsteuerdatei: Summen aus dem Lohnprogramm für die Lohnsteuer-Anmeldung eines Jahres (§ 41a EStG). */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const LOHNSTEUER_FORMAT = "steuern-lohnsteuer/1";

export const ANMELDERHYTHMEN = ["monat", "quartal", "jahr"] as const;
export type Anmelderhythmus = (typeof ANMELDERHYTHMEN)[number];

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const LOHNSTEUER_AUSSCHLUESSE = {
  negativeBetraege: "Ein Betrag ist negativ, z. B. weil Lohnsteuer neu berechnet oder beim Lohnsteuer-Jahresausgleich erstattet wurde.",
  anderesJahr: "Im Zeitraum steckt Lohnsteuer für Lohn aus einem anderen Kalenderjahr. Sie ist getrennt anzumelden (§ 41a Abs. 1 Satz 1 Nr. 1 EStG).",
  andereKirche: "Jemand zahlt Kirchensteuer an eine andere Gemeinschaft als die evangelische oder die römisch-katholische Kirche, z. B. alt-katholisch oder jüdisch.",
  kammerbeitrag: "Du behältst Beiträge zur Arbeitskammer (Saarland) oder zur Arbeitnehmerkammer (Bremen) ein.",
  foerderbetrag: "Du ziehst den Förderbetrag zur betrieblichen Altersversorgung ab (§ 100 EStG).",
  handelsschiffe: "Du betreibst Handelsschiffe und behältst Lohnsteuer der Besatzung ein (§ 41a Abs. 4 EStG).",
  beteiligungen: "Du gibst eine Haftungserklärung für Anteile ab, die Beschäftigte vergünstigt bekommen haben (§ 19a Abs. 4a EStG).",
  mehrereBetriebsstaetten: "Die Löhne werden an mehreren Orten abgerechnet. Für jede Betriebsstätte ist eine eigene Anmeldung nötig (§ 41a Abs. 1 EStG).",
} as const;
export type LohnsteuerAusschluss = keyof typeof LOHNSTEUER_AUSSCHLUESSE;

/** Die Summen eines Zeitraums, so wie sie im Lohnprogramm stehen */
export interface Lohnsteuersummen {
  zeitraum: string;
  arbeitnehmer: number;
  lohnsteuer: Cent;
  pauschaleLohnsteuer: Cent;
  /** Geschenke und Sachzuwendungen (§ 37b EStG) */
  pauschaleLohnsteuer37b: Cent;
  solidaritaetszuschlag: Cent;
  kirchensteuerEvangelisch: Cent;
  kirchensteuerKatholisch: Cent;
  kirchensteuerPauschal: Cent;
  /** Gesamtbetrag laut Lohnprogramm, zur Kontrolle */
  gesamt: Cent;
  /** nur bei einer Berichtigung: Gesamtbetrag der letzten Anmeldung für diesen Zeitraum */
  bisherGesamt: Cent | null;
}

export interface Lohnsteuerdatei {
  arbeitgeber: string;
  jahr: number;
  betriebSeit: Tag;
  /** erster Lohn, nach einem ganzen Kalenderjahr ohne Lohn der erste danach */
  lohnSeit: Tag;
  /** einbehaltene und pauschale Lohnsteuer des Vorjahres, null, wenn es den Betrieb noch nicht gab */
  lohnsteuerVorjahr: Cent | null;
  /** nur bei erstem Lohn in diesem Jahr: Lohnsteuer des ersten vollen Kalendermonats ab „lohnSeit“, null, solange sie nicht feststeht */
  lohnsteuerErsterVollerMonat: Cent | null;
  /** nur, wenn das Finanzamt etwas anderes mitgeteilt hat */
  rhythmusLautFinanzamt: Anmelderhythmus | null;
  anmeldungen: Lohnsteuersummen[];
}

/** Erkennt das Programm nicht immer selbst */
export const LOHNSTEUER_NICHT_UNTERSTUETZT: readonly string[] = [
  "Lohnabrechnung: Lohnsteuer, Soli und Kirchensteuer je Person rechnet ein Lohnprogramm. Das Programm prüft die Summen nicht gegen die einzelnen Löhne",
  "Beiträge und Meldungen zur Sozialversicherung, auch an die Minijob-Zentrale",
  "Die Pauschsteuer von 2 % für Minijobs. Sie geht an die Minijob-Zentrale und gehört nicht in die Lohnsteuer-Anmeldung",
  "Verrechnung mit anderen Steuern, Widerruf der Lastschrift und ergänzende Angaben an das Finanzamt (Kennzahlen 21, 23, 26, 29 und 500)",
  "Säumniszuschlag und Verspätungszuschlag ausrechnen. Für den Säumniszuschlag gibt es den Befehl „verspaetet“",
  "Versand an das Finanzamt und eine Datei zum Hochladen. Du tippst die Werte selbst in „Mein ELSTER“ oder sendest sie aus dem Lohnprogramm",
];
