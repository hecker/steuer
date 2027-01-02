import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const ANLAGE_AV_FORMAT = "steuern-anlage-av/1";

/** Fälle mit eigenen Regeln. Jede Frage braucht ein Ja oder Nein, „ja“ bricht ab. Bei einem Paar gelten sie für beide. */
export const ANLAGE_AV_AUSSCHLUESSE = {
  partnerOhneAngabe: "Du bist verheiratet oder verpartnert, lebst nicht dauernd getrennt, und dein Partner steht nicht in dieser Datei. Seine Verträge und Zulagen können deinen nötigen Beitrag ändern.",
  besondereEinnahmen: "Im Vorjahr gab es Arbeitslosengeld, Krankengeld, Kurzarbeitergeld, Altersteilzeit, Lohn für Pflege von Angehörigen, eine Ausbildung mit sehr kleinem Lohn oder einen anderen Fall, in dem die Rentenversicherung mit einem anderen Betrag rechnet als mit dem Lohn. Elterngeld zählt nicht dazu.",
  landwirtschaft: "Jemand ist in der Alterssicherung der Landwirte versichert.",
  erwerbsminderung: "Jemand bekommt eine Rente wegen voller Erwerbsminderung oder Geld wegen Dienstunfähigkeit.",
  ausland: "Jemand wohnte nicht das ganze Jahr in Deutschland, war dort nicht rentenversichert oder arbeitete für eine ausländische oder zwischenstaatliche Stelle.",
  ueberBetrieb: "Ein geförderter Vertrag läuft über den Arbeitgeber (betriebliche Altersversorgung mit Riester-Förderung).",
  auszahlung: "Ein Vertrag wurde gekündigt oder wird schon ausgezahlt, oder Geld daraus ging in ein Haus oder eine Wohnung.",
  abzugVerzichtet: "Für einen Vertrag soll kein Abzug bei der Steuer stattfinden, oder das wurde dem Anbieter früher so erklärt.",
  einwilligungFehlt: "Jemand mit Besoldung oder im Versorgungswerk hat bis zum Ende des Jahres nicht eingewilligt, dass die zuständige Stelle Daten an die Zulagenstelle meldet.",
  kindergeldGeaendert: "Das Kindergeld für ein Kind aus dieser Datei wurde für das ganze Jahr zurückgefordert, oder im Lauf des Jahres bekam es erst die eine und dann eine andere Person.",
} as const;
export type AvAusschluss = keyof typeof ANLAGE_AV_AUSSCHLUESSE;

/** Erkennt das Programm nicht selbst. Steht unter jedem Ergebnis. */
export const ANLAGE_AV_NICHT_ERKANNT: readonly string[] = [
  "Ob jemand wirklich rentenversicherungspflichtig oder aus anderem Grund gefördert ist. Das sagt die Deutsche Rentenversicherung",
  "Ob die Zulage beantragt und ausgezahlt wurde. Das steht in der jährlichen Bescheinigung des Anbieters",
  "Der Zulageantrag selbst, Nachzahlungen in Fällen mit Kindererziehungszeiten und Korrekturen früherer Jahre",
  "Steuer auf die spätere Auszahlung und Rückzahlung der Förderung nach einer Kündigung",
  "Basisrente (Rürup) und betriebliche Altersversorgung ohne Riester-Förderung",
];

/** Die ganze Liste für den Umfang. Die drei letzten Punkte ändern kein Ergebnis: Das erste rechnet das Programm nicht, bei den anderen bricht es ab. */
export const ANLAGE_AV_NICHT_UNTERSTUETZT: readonly string[] = [
  ...ANLAGE_AV_NICHT_ERKANNT,
  "Ob sich ein Vertrag oder ein Wechsel zum neuen Recht lohnt",
  "Mehr als zwei Verträge mit Beiträgen nach neuem Recht",
  "Nur über den Partner gefördert (mittelbar) und mehr als ein Vertrag",
];

/**
 * pflichtversichert: in der gesetzlichen Rentenversicherung. besoldung: Beamte und Gleichgestellte.
 * selbststaendig und versorgungswerk: erst nach neuem Recht gefördert. mittelbar: nur über den Partner. keine: nicht gefördert.
 */
export const AV_BERECHTIGUNGEN = ["pflichtversichert", "besoldung", "selbststaendig", "versorgungswerk", "mittelbar", "keine"] as const;
export type AvBerechtigung = (typeof AV_BERECHTIGUNGEN)[number];

export interface AvVertrag {
  abgeschlossen: Tag;
  /** Eigene Beiträge im Jahr, ohne Zulagen */
  beitrag: Cent;
}

export interface AvPersonenangaben {
  name: string;
  geburtstag: Tag;
  berechtigung: AvBerechtigung;
  vertraege: AvVertrag[];
  /** Nur bei altem Recht und eigener Förderung: Einnahmen des Vorjahres */
  einnahmenVorjahr: { rentenversicherung: Cent; besoldung: Cent } | null;
  bonusSchonErhalten: boolean;
  /** Dem Anbieter bis zum Ende des Jahres erklärt, dass für alle alten Verträge neues Recht gilt (§ 52 Abs. 50a Satz 4 EStG) */
  erklaerungNeuesRecht: boolean;
}

/** Name einer Person aus der Datei, oder: andere (nicht in dieser Datei), keine (niemand) */
export interface AvKind { name: string; geboren: Tag; zulage: string }
export const KEINE_ZULAGE_HIER: readonly string[] = ["andere", "keine"];

export interface AnlageAvAngaben {
  jahr: number;
  veranlagung: "einzeln" | "zusammen";
  /** Vor dem Abzug nach § 10a EStG. null: kein Vergleich in dieser Datei. Der Befehl „est“ nimmt seinen eigenen Wert. */
  zuVersteuerndesEinkommen: Cent | null;
  personen: AvPersonenangaben[];
  kinder: AvKind[];
}
