import type { Buchhaltung } from "../buchungen/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Abschlussangaben } from "../gmbh/format.ts";
import type { Holding } from "../holding/format.ts";
import type { Herkunft, Kontoart } from "../holding/konten.ts";

/** Die Dateien eines Jahres, fertig gelesen */
export type Jahresdateien =
  | { art: "gmbh"; buchhaltung: Buchhaltung; angaben: Abschlussangaben; hinweise: string[] }
  | { art: "holding"; holding: Holding; hinweise: string[] };

export interface Journalzeile {
  /** Laufende Nummer in zeitlicher Reihenfolge. Abschlussbuchungen stehen am Ende. */
  nr: number;
  datum: Tag;
  soll: string;
  haben: string;
  betragCent: Cent;
  text: string;
  herkunft: Herkunft;
  abschluss: boolean;
}

export interface Kontozeile {
  /** Nummer im Journal */
  nr: number;
  datum: Tag;
  text: string;
  gegenkonto: string;
  sollCent: Cent;
  habenCent: Cent;
  /** Laufender Saldo nach dieser Zeile, Soll positiv */
  saldoCent: Cent;
  herkunft: Herkunft;
}

export interface Kontoblatt {
  konto: string;
  name: string;
  art: Kontoart;
  /** Zeile der Bilanz oder GuV, in der das Konto steht, z. B. „aktiva:B.IV“ */
  zeile: string;
  /** Soll positiv, Haben negativ */
  anfangCent: Cent;
  zeilen: Kontozeile[];
  sollCent: Cent;
  habenCent: Cent;
  endeCent: Cent;
}

export interface Abschlusszeile {
  /** z. B. „aktiva:B.II.1“ oder „guv:8“ */
  schluessel: string;
  /** Nummer nach § 266 oder § 275 HGB */
  posten: string;
  text: string;
  betragCent: Cent;
  /** null: steht in keiner Datei, also nicht bekannt */
  vorjahrCent: Cent | null;
  /** Steht der Betrag des Vorjahres in einer anderen Zeile, ist hier gesagt, in welcher. Dann ist `vorjahrCent` null. */
  vorjahrText: string | null;
  /** Konten dieser Zeile, auf der üblichen Seite positiv */
  konten: { konto: string; name: string; betragCent: Cent }[];
  /** Teil, der aus der Gewinn- und Verlustrechnung kommt, sonst 0 */
  ausGuvCent: Cent;
}

/** offen: nicht geprüft, weil eine Angabe fehlt. ohne-konto: Die Zahl kommt von außerhalb der Konten, z. B. aus einem Bescheid. */
export type Buchpruefstand = "passt" | "passt-nicht" | "offen" | "ohne-konto";

export interface Buchpruefung {
  thema: "buchfuehrung" | "vorjahr" | "geld" | "steuer" | "belege";
  was: string;
  stand: Buchpruefstand;
  text: string;
  /** Laut Datei oder Steuererklärung minus laut Konten, nur bei „passt-nicht“ */
  unterschiedCent: Cent | null;
  konten: string[];
  /** Nachweise laut Datei, z. B. der Kontoauszug */
  belege?: string[];
}

export interface Belegzeile {
  herkunft: Herkunft;
  /** Erster Tag, an dem diese Angabe gebucht ist */
  datum: Tag;
  /** berechnet: kein fremder Beleg, die Rechnung des Programms ist der Nachweis */
  stand: "genannt" | "fehlt" | "berechnet";
  /** Nummern im Journal */
  nummern: number[];
  konten: string[];
}

export interface Buecher {
  art: "buecher";
  gesellschaft: "gmbh" | "holding";
  jahr: number;
  firma: string;
  stand: Tag;
  /** true: ohne Abschlussbuchungen, also keine Bilanz im Sinne des Gesetzes */
  zwischenstand: boolean;
  aktiva: Abschlusszeile[];
  passiva: Abschlusszeile[];
  summeCent: Cent;
  summeVorjahrCent: Cent;
  guv: Abschlusszeile[];
  ergebnisCent: Cent;
  ergebnisVorjahrCent: Cent | null;
  /** dateien: aus den Dateien des Vorjahres gerechnet, salden: nur die Bilanz aus den Anfangssalden */
  vorjahr: "dateien" | "salden";
  konten: Kontoblatt[];
  journal: Journalzeile[];
  belege: Belegzeile[];
  pruefungen: Buchpruefung[];
  /** Was im Zwischenstand fehlt */
  fehltNoch: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

export const BUECHER_NICHT_UNTERSTUETZT: readonly string[] = [
  "Einzelunternehmen, Vereine und Personengesellschaften. Alles, was beim Jahresabschluss selbst abbricht, bricht auch hier ab",
  "Das Jahr der Gründung, auch als Vorjahr. Den Abschluss dafür rechnen „gmbh“ und „holding“",
  "Zwischenstand mit anteiliger Abschreibung, Inventur, Rückstellungen und Steuern. Er zeigt nur, was bis zu dem Tag gebucht ist, und ist keine Bilanz im Sinne des Gesetzes",
  "Zwischenstand, wenn sich ein Darlehen oder eine Kaution ohne einzelne Tage geändert hat",
  "Eigene Blätter je Kunde, Lieferant oder Bankkonto. Offene Rechnungen und Geld stehen je auf einem Konto",
  "Abgleich der Umsatzsteuer-Meldungen mit den Konten",
  "Festschreiben, Protokoll der Änderungen und Verfahrensdokumentation. Die Dateien lassen sich jederzeit ändern",
  "Export von Journal und Konten für die Betriebsprüfung oder für ein Buchhaltungsprogramm. Nur die Buchungsdatei gibt „export“ als CSV aus",
];
