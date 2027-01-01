/** Die Ausschüttungsdatei: ein Beschluss über die Ausschüttung eines festgestellten Gewinns, mit allen Gesellschaftern. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const AUSSCHUETTUNG_FORMAT = "steuern-ausschuettung/1";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const AUSSCHUETTUNG_AUSSCHLUESSE = {
  zahlungsprobleme: "Nach der Auszahlung kann die Gesellschaft in den nächsten 24 Monaten vielleicht nicht alles bezahlen, oder sie ist vielleicht überschuldet. Dann darf sie nicht einfach ausschütten, und die Geschäftsführung haftet.",
  vorab: "Ausgeschüttet wird Gewinn eines Jahres, dessen Abschluss noch nicht festgestellt ist (Vorabausschüttung).",
  schonVerwendet: "Über den Gewinn aus diesem Abschluss gibt es schon einen anderen Beschluss.",
  ruecklagen: "Ausgeschüttet wird auch Geld aus der Kapitalrücklage, aus anderen Rücklagen oder aus einer Herabsetzung des Stammkapitals.",
  nichtEingefordert: "Ein Teil des Stammkapitals ist noch nicht eingefordert, oder er war es am 1. Januar des Jahres der Auszahlung noch nicht. Wie viel dann ausgeschüttet werden darf, haben wir nicht amtlich belegt (§ 30 Abs. 1 GmbHG).",
  nichtNachAnteilen: "Die Gesellschafter bekommen nicht genau so viel, wie ihrem Anteil am Stammkapital entspricht, oder die Gesellschaft hält eigene Anteile.",
  keinGeld: "Statt Geld gibt es Sachwerte, oder die Ausschüttung wird gestundet, verrechnet oder in Raten gezahlt.",
  steuerUebernommen: "Die Gesellschaft zahlt den vollen Betrag aus und trägt die Steuer der Gesellschafter selbst.",
  andereEmpfaenger: "Ein Gesellschafter wohnt oder sitzt im Ausland, ist eine Personengesellschaft, ein Verein oder eine Stiftung, hält den Anteil in einem Betrieb, zusammen mit anderen oder für andere, oder jemand hat ein Recht am Gewinn (Nießbrauch, Pfand).",
  befreiung: "Ein Gesellschafter hat eine Bescheinigung vom Finanzamt, nach der keine oder weniger Kapitalertragsteuer abgezogen wird.",
  anteilswechsel: "Zwischen dem Ende des Geschäftsjahres und der Auszahlung wurden Anteile verkauft, verschenkt, vererbt, eingebracht oder neu ausgegeben.",
  ausschuettungssperre: "In der Bilanz stehen selbst entwickelte Software oder andere selbst geschaffene Werte, aktive latente Steuern oder Vermögen für Betriebsrenten, oder es gibt Rückstellungen für Betriebsrenten.",
  steuerbilanz: "Die Steuerbilanz weicht von der Handelsbilanz ab, oder das Geschäftsjahr ist nicht das Kalenderjahr.",
  umwandlung: "Die Gesellschaft ist durch Umwandlung oder Einbringung entstanden, hat eine andere aufgenommen, hat einen Gewinnabführungsvertrag oder ist aufgelöst.",
} as const;
export type AusschuettungAusschluss = keyof typeof AUSSCHUETTUNG_AUSSCHLUESSE;

/**
 * abgefragt: Antwort des Bundeszentralamts für Steuern liegt vor
 * kein-mitglied: Alleiniger Gesellschafter führt die Geschäfte selbst und gehört sicher keiner Religionsgemeinschaft an, die Steuern erhebt
 */
export const KIRCHENABFRAGEN = ["abgefragt", "kein-mitglied", "offen"] as const;
export const KIRCHENSTEUERSAETZE = ["keine", "8", "9"] as const;

/** Nur für den Vergleich der privaten Steuer. Alles ohne diese Ausschüttung. */
export interface Privatangaben {
  zusammenveranlagung: boolean;
  zuVersteuerndesEinkommen: Cent;
  /** Teil des Sparer-Pauschbetrags, den noch nichts verbraucht */
  freierPauschbetrag: Cent;
  /** Kosten für diese Beteiligung, z. B. Zinsen für den Kauf */
  werbungskosten: Cent;
  /** berufliche Tätigkeit für die Gesellschaft mit maßgeblichem Einfluss */
  taetigMitEinfluss: boolean;
}

export interface Empfaenger {
  name: string;
  anschrift: string;
  /** nur bei Firmen und Vertretung */
  vertretenDurch: string | null;
  /** Anteil am Stammkapital */
  anteil: Cent;
  art: "privat" | "gmbh";
  kirchensteuer: (typeof KIRCHENSTEUERSAETZE)[number];
  kirchenabfrage: (typeof KIRCHENABFRAGEN)[number] | null;
  religionsgemeinschaft: string | null;
  privat: Privatangaben | null;
}

export interface Ausschuettungsdatei {
  firma: string;
  anschrift: string;
  sitz: string;
  registergericht: string;
  registernummer: string;
  rechtsform: "gmbh" | "ug";
  stammkapital: Cent;
  /** Der festgestellte Abschluss, aus dem ausgeschüttet wird. `spaeterAusgeschuettet`: nach seinem Ende bis zum 31.12. vor dem Jahr der Auszahlung. `spaetererVerlust`: im selben Zeitraum, nur UG */
  abschluss: { jahr: number; festgestelltAm: Tag; jahresergebnis: Cent; vortrag: Cent; gesetzlicheRuecklage: Cent; spaeterAusgeschuettet: Cent; spaetererVerlust: Cent };
  /** Stand am 31.12. vor dem Jahr der Auszahlung (§ 27 Abs. 1 Satz 3 und 5 KStG) */
  vorjahresende: { eigenkapital: Cent; einlagekonto: Cent };
  /** Ausschüttungen, die im Jahr der Auszahlung schon geflossen sind */
  fruehereAusschuettungen: Cent;
  ort: string;
  beschlossenAm: Tag;
  auszahlungAm: Tag;
  betrag: Cent;
  /** null: noch nicht geschehen. Nie vor `auszahlungAm` */
  ausgezahltAm: Tag | null;
  gesellschafter: Empfaenger[];
}

/** Erkennt das Programm nicht immer selbst */
export const AUSSCHUETTUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Anmeldung absenden, Steuer überweisen, Kirchensteuer abfragen. Das macht immer der Mensch",
  "Verdeckte Gewinnausschüttungen, z. B. zu hohes Gehalt oder private Kosten auf Firmenrechnung",
  "Steuerbescheinigung für Auszahlungen vor 2026 und Sammelbescheinigungen. Ersatz für eine verlorene Bescheinigung",
  "Gemeinsam gehaltene Anteile von Ehepaaren",
  "Gesellschafter mit Sperrvermerk bei der Kirchensteuer: Die Abfrage zeigt dann keine Kirchensteuer, sie ist privat nachzuerklären",
  "Auszahlung erst im Jahr nach dem Beschluss",
  "Steuer des Gesellschafters auf die Rückzahlung von Einlagen: Sie senkt die Anschaffungskosten des Anteils und kann darüber hinaus steuerpflichtig sein (§ 17 EStG)",
  "Privater Vergleich mit Kirchensteuer, mit anderen Kapitalerträgen, mit Kindern, mit Lohnersatz wie Elterngeld, mit Steuerermäßigungen und ab 2027",
  "Steuer der Holding, die eine Ausschüttung bekommt. Das rechnet „holding“",
  "Korrektur einer schon gemeldeten Ausschüttung und Rückzahlung an die Gesellschaft",
  "Besondere Regeln im Gesellschaftsvertrag und Beschlüsse ohne Versammlung oder mit fehlenden Gesellschaftern",
];
