import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Quelle } from "../gemeinsam/wissen.ts";
import type { Kontoabgleich } from "../konto/abgleich.ts";
import type { Schaetzung } from "./schaetzung.ts";

export interface Abgabetext {
  /** Dateiname, nur für Meldungen */
  name: string;
  text: string;
}

/** Was über das Konto bekannt ist. null: Es ist kein Auszug angegeben. */
export type Kontoangabe =
  /** Gleicht die Buchungsdatei ab. Bekommt ihren Inhalt ohne „schaetzungen“. */
  | { art: "auszug"; gleicheAb: (buchungen: string) => Kontoabgleich }
  /** Der Mensch gibt bewusst ohne Auszug ab */
  | { art: "ohne"; grund: string }
  | null;

export interface Abgabeeingabe {
  /** Die erste Datei bestimmt, was abgegeben wird. Die übrigen sind ihre Anlagen. */
  dateien: readonly Abgabetext[];
  fragen: readonly Abgabetext[];
  /** z. B. „2026-Q1“. null: das ganze Jahr */
  zeitraum: string | null;
  /** Nur für eine Kryptodatei, sie gilt für mehrere Jahre */
  jahr: number | null;
  konto: Kontoangabe;
  heute: Tag;
}

export type Punktart = "schaetzung" | "frage" | "klaeren" | "konto" | "zeitraum" | "angabe";

export interface Abgabepunkt {
  art: Punktart;
  text: string;
}

export interface Geschaetzt extends Schaetzung {
  datei: string;
  /** true: gehört sicher in einen späteren Zeitraum und hält diesen nicht auf */
  spaeter: boolean;
}

export interface Abgabepruefung {
  art: "abgabe";
  /** Nur true, wenn `offen` leer ist */
  bereit: boolean;
  was: string;
  jahr: number | null;
  frist: { bis: Tag; text: string } | null;
  offen: Abgabepunkt[];
  /** Offen, aber erst für einen späteren Zeitraum wichtig */
  spaeter: Abgabepunkt[];
  schaetzungen: Geschaetzt[];
  /** Was geprüft wurde, damit niemand mehr hineinliest */
  geprueft: string[];
  konto: { ergebnis: Kontoabgleich["ergebnis"]; unterschiedCent: Cent } | null;
  /** Begründung, warum kein Auszug geprüft wurde */
  ohneAuszug: string | null;
  hinweise: string[];
  regeln: { text: string; fundstelle: string; url: string }[];
  offeneRechtsfragen: string[];
  quellen: Quelle[];
  nichtUnterstuetzt: readonly string[];
}

export const ABGABE_NICHT_UNTERSTUETZT: readonly string[] = [
  "Belege, Einnahmen und Konten, die in keiner Datei stehen und nach denen niemand gefragt hat",
  "Eine Schätzung, die nicht unter „schaetzungen“ markiert ist. Auf Wörter wie „geschätzt“ im Text weist das Programm nur hin",
  "Ob eine Schätzung richtig oder erlaubt ist, und ob du sie trotzdem abgeben darfst",
  "Geschätzte Tage, Texte und Antworten mit Ja oder Nein. Sie gehören als Frage in die Liste offener Punkte",
  "Schätzungen in Kontoangaben und im Kontoauszug",
  "Kontoauszug zu einer Holdingdatei, zu mehreren Firmen auf einmal und zu privaten Dateien, z. B. Vermietung oder Lohn",
  "Zahlen, die du von Hand in „Mein ELSTER“ einträgst. Gesperrt werden nur die Dateien dieses Programms",
  "Berichtigung einer schon abgegebenen Erklärung und Anträge auf mehr Zeit",
  "Erklärungen und Abschlüsse in der Liquidation einer GmbH oder UG",
  "Lohnsteuer-Anmeldung, Gewinnausschüttung mit ihrer Anmeldung zur Kapitalertragsteuer und Antrag auf andere Vorauszahlungen. Die Werte zeigen die Befehle dafür, geprüft werden sie hier noch nicht",
  "Fragebogen zur steuerlichen Erfassung und Mitteilungen zum Ende eines Betriebs. Die Werte zeigen „anmeldung“ und „aufgabe“, geprüft werden sie hier noch nicht",
  "Steuererklärung nach einem Umzug ins Ausland und Antworten in einer Außenprüfung. Die Zahlen und Fristen zeigen „wegzug“ und „pruefung“",
  "Aktienvergleich, Immobilienvergleich, Vergleich für die Ferienwohnung, Altersvorsorgedepot, Steuerbescheid, verpasste Fristen und andere Dateien, aus denen keine Meldung entsteht. Dort gibt es nichts abzugeben",
];
