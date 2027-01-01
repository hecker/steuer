/** Die Prüfungsdatei: Aufbewahrung, Nachfrage, Außenprüfung, Berichtigung und Angaben für die Verfahrensdokumentation. Jeder Abschnitt ist freiwillig. */
import type { Zugangsweg } from "../bescheid/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";

export const PRUEFUNG_FORMAT = "steuern-pruefung/1";

/** Wert im Wissen mit den Jahren, und wie die Unterlagen in der Ausgabe heißen */
export const UNTERLAGEN = {
  buecher: ["jahreBuecher", "Bücher und Aufzeichnungen"],
  belege: ["jahreBelege", "Buchungsbelege"],
  briefe: ["jahreBriefe", "Geschäftsbriefe und sonstige Unterlagen"],
  lohnkonto: ["jahreLohnkonto", "Lohnkonto"],
  "handwerker-privat": ["jahrePrivat", "Rechnung über Arbeiten an Haus oder Grundstück, privat"],
} as const;
export type Unterlagenart = keyof typeof UNTERLAGEN;

export interface Aufbewahrungsangabe {
  was: string;
  art: Unterlagenart;
  /** Jahr, in dem die Frist beginnt: letzte Eintragung, Abschluss aufgestellt, Beleg entstanden, letzte Lohnzahlung */
  jahr: number;
  /** Letztes Steuerjahr, für das die Unterlage noch wichtig ist. null: für keine Steuer, nur bei privaten Rechnungen */
  steuerjahr: number | null;
  /** Jahr, in dem die letzte Erklärung für dieses Steuerjahr abgegeben wurde. null: noch nicht */
  abgegebenIm: number | null;
  /** Einspruch, Klage, Außenprüfung oder ein vorläufiger Bescheid ist noch offen */
  nochOffen: boolean;
}

export interface Anfrage {
  betreff: string;
  aktenzeichen: string | null;
  schreibenVom: Tag;
  zugang: Zugangsweg;
  /** Tag aus dem Brief, eine Dauer in Wochen, oder null: Der Brief nennt keine Frist. */
  frist: Tag | { wochen: number } | null;
  fragen: { frage: string; antwort: string | null; anlagen: string[] }[];
  verlaengerung: { bis: Tag; grund: string } | null;
}

export interface Aussenpruefung {
  anordnungVom: Tag;
  zugang: Zugangsweg;
  rechtsbehelfsbelehrung: boolean;
  aktenzeichen: string | null;
  steuern: string;
  zeitraum: string;
  beginn: Tag;
  grossbetrieb: boolean;
  verschiebung: { bis: Tag; grund: string } | null;
  mitwirkungsverlangen: { vom: Tag; zugang: Zugangsweg; erfuelltAm: Tag | null } | null;
}

export const BERICHTIGUNG_STEUERN = {
  einkommensteuer: "Einkommensteuer",
  koerperschaftsteuer: "Körperschaftsteuer",
  gewerbesteuer: "Gewerbesteuer",
  umsatzsteuer: "Umsatzsteuer",
} as const;
export type Berichtigungssteuer = keyof typeof BERICHTIGUNG_STEUERN;

export interface Berichtigung {
  steuer: Berichtigungssteuer;
  jahr: number;
  abgegebenAm: Tag;
  abgabepflicht: boolean;
  erkanntAm: Tag;
  /** Was der Fehler mit der Steuer gemacht hat */
  steuerWar: "zu-niedrig" | "zu-hoch" | "unklar";
  /** Wer den Fehler gemacht hat */
  fehlerVon: "erklaerung" | "finanzamt";
  falsch: string;
  richtig: string;
  /** Tag, an dem die Anzeige beim Finanzamt einging. null: noch nicht angezeigt */
  angezeigtAm: Tag | null;
}

/** Fragen für die Verfahrensdokumentation. Fehlt eine Antwort, steht in der Vorlage „offen“. */
export const VERFAHREN_FRAGEN = {
  taetigkeit: "Was macht der Betrieb, und wer arbeitet mit?",
  zustaendig: "Wer sammelt Belege, wer bucht, wer prüft und wer gibt die Erklärungen ab?",
  rechnungenSchreiben: "Womit entstehen eigene Rechnungen, und wie werden die Nummern vergeben?",
  belegeEmpfangen: "Auf welchen Wegen kommen Belege an, z. B. Post, E-Mail, Portal?",
  belegeAblegen: "Wo liegen die Belege, und wie heißen die Dateien?",
  papierbelege: "Was passiert mit Papier? Wird es gescannt: wer, wann, wie wird das Bild geprüft, und was passiert mit dem Original?",
  buchen: "Wie oft und wonach wird gebucht? Wie findet man von der Buchung zum Beleg und zurück?",
  aendern: "Was passiert, wenn eine Buchung falsch war? Wie bleibt der alte Stand lesbar?",
  kontrolle: "Wie wird geprüft, ob alles erfasst ist, z. B. mit dem Kontoauszug?",
  sichern: "Wo und wie oft wird gesichert? Wer hat Zugriff? Wurde das Zurückspielen probiert?",
  aufbewahren: "Wo liegen alte Jahre, und wie bleiben sie lesbar?",
} as const;
export type Verfahrensfrage = keyof typeof VERFAHREN_FRAGEN;

export interface Verfahren {
  gueltigAb: Tag;
  antworten: Record<Verfahrensfrage, string | null>;
  programme: { name: string; version: string; wofuer: string }[];
  aenderungen: { am: Tag; was: string }[];
}

export interface Pruefungsdatei {
  name: string;
  aufbewahrung: Aufbewahrungsangabe[];
  anfrage: Anfrage | null;
  aussenpruefung: Aussenpruefung | null;
  berichtigung: Berichtigung | null;
  verfahren: Verfahren | null;
}

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const PRUEFUNG_AUSSCHLUESSE = {
  bank: "Der Betrieb ist eine Bank, eine Versicherung oder ein Wertpapierinstitut. Für Belege gelten dort andere Fristen (Art. 97 § 19a Abs. 3 EGAO).",
  strafverfahren: "Es läuft ein Straf- oder Bußgeldverfahren wegen Steuern, oder die Steuerfahndung hat sich gemeldet.",
  drittstaat: "Es geht um Kapitalerträge aus Ländern außerhalb von EU und EFTA oder um eine beherrschte Gesellschaft dort. Die Frist des Finanzamts beginnt dann oft später (§ 170 Abs. 6 und 7 AO).",
} as const;

export const AUSSENPRUEFUNG_AUSSCHLUESSE = {
  verrechnungspreise: "Es gibt Geschäfte mit eigenen oder nahestehenden Firmen im Ausland. Für diese Unterlagen gilt eine eigene Frist von 30 Tagen (§ 90 Abs. 4 AO).",
} as const;

export const BERICHTIGUNG_AUSSCHLUESSE = {
  absicht: "Die falsche Angabe könnte Absicht oder grob leichtsinnig gewesen sein, oder es fehlten bewusst Einnahmen. Dann geht es um eine Selbstanzeige (§§ 371, 378 AO).",
  pruefung: "Für diese Steuer und dieses Jahr ist eine Außenprüfung angekündigt oder läuft schon.",
} as const;

export const VERFAHREN_AUSSCHLUESSE = {
  kasse: "Der Betrieb nutzt eine Registrierkasse, ein Kassenprogramm oder eine offene Ladenkasse. Dafür gelten eigene Regeln (§§ 146, 146a AO).",
} as const;

export const PRUEFUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob das Finanzamt eine Antwort, eine Verschiebung oder eine längere Frist akzeptiert, und was bei einer Prüfung herauskommt",
  "Selbstanzeige, Steuerstrafverfahren und die Frage, ob etwas Absicht war",
  "Ob deine Aufzeichnungen ordnungsmäßig sind. Eine Bestätigung dafür gibt es auch vom Finanzamt nicht",
  "Prüfungen ohne Ankündigung (Umsatzsteuer-, Lohnsteuer- und Kassen-Nachschau) und Prüfungen der Renten- oder Krankenversicherung",
  "Kassen, auch der Export daraus, und Daten aus der Lohnabrechnung",
  "Aufbewahrung von Lieferscheinen, Zollunterlagen, privaten Unterlagen bei sehr hohen Einkünften (§ 147a AO) und Fristen außerhalb des Steuerrechts, z. B. für Verträge, Gewährleistung oder Personalakten",
  "Berichtigung einer Voranmeldung oder Zusammenfassenden Meldung. Dafür gibst du eine berichtigte Meldung ab",
  "Erbschaft-, Schenkung-, Grund- und Lohnsteuer, Feststellungserklärungen und Gesellschaften mit mehreren Inhabern wie GbR",
  "Ob ein alter Bescheid nach dem Hinweis auf einen Fehler zu deinen Gunsten geändert wird",
  "Was nach einer Außenprüfung in anderen Erklärungen zu berichtigen ist (§ 153 Abs. 4 AO). Das Programm weist auf die Pflicht hin, prüft sie aber nicht",
  "Ende der Mitwirkungsverzögerung durch die Schlussbesprechung (§ 200a Abs. 2 Satz 5 AO). War sie vorher, ist das Verzögerungsgeld niedriger als berechnet",
  "Zuschlag zum Mitwirkungsverzögerungsgeld, Verzögerungsgeld nach § 146 Abs. 2c AO und Zwangsgeld",
  "Andere Gründe, aus denen die Frist des Finanzamts später endet, z. B. nachträglich gemeldete Daten oder ein Grundlagenbescheid (§ 171 AO)",
  "Förmliche Zustellung und Briefe an eine Steuerberatung",
  "Feiertage, die nur in einzelnen Ländern oder Orten gelten. Das Programm weist auf sie hin",
  "Prüfung des Steuerordners: Lücken in Rechnungsnummern und doppelte Nummern in verschiedenen Jahren",
  "Festgehaltene Stände: Wer Datei und Prüfsumme hat, kann beides neu erzeugen. Der Schutz entsteht erst, wenn die Prüfsumme auch woanders liegt",
  "Export: nur Buchungsdateien, keine index.xml nach dem Beschreibungsstandard der Prüfsoftware und kein Versand",
];
