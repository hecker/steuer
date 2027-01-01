/** Die Offenlegungsdatei: was für das Unternehmensregister zum Jahresabschluss dazukommt. Die Zahlen der Bilanz kommen aus den Dateien des Abschlusses. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const OFFENLEGUNG_FORMAT = "steuern-offenlegung/1";

export const WEGE = ["hinterlegen", "veroeffentlichen"] as const;
export type Einreichungsweg = (typeof WEGE)[number];

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const OFFENLEGUNG_AUSSCHLUESSE = {
  abschlussWeichtAb: "Der aufgestellte Abschluss hat andere Zahlen als die Ausgabe von „holding“ oder „gmbh“.",
  vorjahrWeichtAb: "Die Bilanz des Vorjahres wurde mit anderen Zahlen oder anders gegliedert festgestellt, als es in „vorjahr“ steht, oder sie lässt sich aus einem anderen Grund nicht vergleichen.",
  schonEingereicht: "Für dieses Jahr wurde schon ein Abschluss eingereicht, der jetzt geändert oder ersetzt werden soll.",
  pruefung: "Der Abschluss muss von einer Wirtschaftsprüfung geprüft werden oder wurde freiwillig geprüft.",
  besondereGesellschaft: "Die Gesellschaft ist eine Bank, Versicherung, Investment- oder Unternehmensbeteiligungsgesellschaft oder ihre Anleihen werden an der Börse gehandelt.",
  konzern: "Die Gesellschaft wird in einen Konzernabschluss einbezogen oder nutzt deshalb Befreiungen bei der Offenlegung.",
  andereMethoden: "Bewertung oder Bilanzierung sind anders als im Vorjahr oder anders, als es das Programm rechnet, z. B. nicht lineare Abschreibung.",
  sonderposten: "Es gibt Derivate, Sicherungsgeschäfte, miteinander verrechnete Posten, latente Steuern oder einen gekauften Firmenwert.",
  besondereUmstaende: "Besondere Umstände führen dazu, dass der Abschluss kein zutreffendes Bild der Lage zeigt (§ 264 Abs. 2 HGB).",
} as const;
export type OffenlegungAusschluss = keyof typeof OFFENLEGUNG_AUSSCHLUESSE;

/** Betrag am Stichtag und am Stichtag davor. Die Bilanz zeigt zu jedem Posten beide (§ 265 Abs. 2 HGB). */
export interface Zweijahresbetrag { jahr: Cent; vorjahr: Cent }

/** § 251 HGB, jede Art gesondert */
export const HAFTUNGSARTEN = {
  wechsel: "Haftung aus Wechseln",
  buergschaft: "Haftung aus Bürgschaften, auch für Wechsel und Schecks",
  gewaehrleistung: "Haftung aus Gewährleistungsverträgen",
  "sicherheit-fuer-andere": "Haftung aus Sicherheiten für fremde Schulden",
} as const;
export type Haftungsart = keyof typeof HAFTUNGSARTEN;

export interface Haftung {
  art: Haftungsart;
  betrag: Cent;
  /** null: keine Sicherheit gegeben */
  sicherheit: string | null;
  gegenueberVerbundenen: boolean;
  altersversorgung: boolean;
  /** zugunsten von Geschäftsführung, Aufsichtsrat oder Beirat (§ 285 Nr. 9 Buchst. c HGB) */
  fuerOrgane: boolean;
}

export const PERSONENGRUPPEN = { geschaeftsfuehrung: "die Geschäftsführung", aufsichtsrat: "den Aufsichtsrat", beirat: "den Beirat" } as const;

export interface Organkredit {
  an: keyof typeof PERSONENGRUPPEN;
  /** offen am Stichtag */
  betrag: Cent;
  zinssatz: string;
  bedingungen: string;
  zurueckgezahlt: Cent;
  erlassen: Cent;
}

export interface Anhangsangaben {
  schuldenUeberFuenfJahre: Cent;
  gesicherteSchulden: { betrag: Cent; sicherheit: string }[];
  /** nicht in der Bilanz und wichtig für die Finanzlage (§ 285 Nr. 3a HGB) */
  verpflichtungen: { was: string; betrag: Cent; gegenueberVerbundenen: boolean; altersversorgung: boolean }[];
  weitere: string[];
}

export interface Gesellschafter {
  name: string;
  /** nur bei Firmen und Vertretung */
  vertretenDurch: string | null;
  anteil: Cent;
}

export interface Beschlussangaben {
  ort: string;
  gesellschafter: Gesellschafter[];
  ausschuettung: Cent;
  /** seit dem Ende des Geschäftsjahres, vor diesem Beschluss */
  fruehereAusschuettungen: Cent;
  auszahlungAm: Tag | null;
}

export interface Offenlegungsdatei {
  jahr: number;
  weg: Einreichungsweg;
  /** genau wie im Handelsregister */
  firma: string;
  sitz: string;
  registergericht: string;
  registernummer: string;
  geschaeftsfuehrung: string[];
  /** null: noch nicht geschehen */
  unterzeichnetAm: Tag | null;
  festgestelltAm: Tag | null;
  uebermitteltAm: Tag | null;
  forderungenUeberEinJahr: Zweijahresbetrag;
  schuldenUeberEinJahr: Zweijahresbetrag;
  forderungenGegenGesellschafter: Zweijahresbetrag;
  schuldenGegenueberGesellschaftern: Zweijahresbetrag;
  haftungen: Haftung[];
  kredite: Organkredit[];
  /** null: nicht angegeben. Nötig, sobald ein Anhang nötig ist */
  anhang: Anhangsangaben | null;
  beschluss: Beschlussangaben | null;
}

/** Erkennt das Programm nicht immer selbst */
export const OFFENLEGUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Hochladen, Registrieren und Identifizieren beim Unternehmensregister. Das macht immer der Mensch",
  "XML- und XBRL-Dateien ohne Umwandlungskosten: Die amtliche Beschreibung gibt es nur nach persönlicher Freischaltung",
  "Der vollständige Jahresabschluss mit Gewinn- und Verlustrechnung zum Unterschreiben. Die Datei enthält nur, was an das Unternehmensregister geht",
  "Abschlüsse, die „holding“ oder „gmbh“ nicht rechnen, auch mittelgroße und große Gesellschaften",
  "Kleine UG oder frühere UG, die Bilanz und Anhang einreicht, mit Gewinn und gesetzlicher Rücklage im Vorjahr, aber ohne neue Einstellung in diesem Jahr, z. B. eine UG-Holding mit Verlust nach einem Gewinnjahr",
  "Gewinnrücklagen nach Wahl der Gesellschafter, Vorabausschüttungen und Ausschüttungen, die nicht nach Anteilen verteilt werden",
  "Beschlüsse ohne Versammlung, mit fehlenden Gesellschaftern oder mit besonderen Regeln im Gesellschaftsvertrag",
  "Einspruch gegen ein Ordnungsgeld und Wiedereinsetzung",
  "Korrektur eines schon eingereichten Abschlusses",
];
