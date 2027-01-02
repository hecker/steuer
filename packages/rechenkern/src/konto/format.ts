import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const KONTO_FORMAT = "kontoangaben/1";

/** Mehr Umsätze in einem Lauf lehnt das Programm ab, statt lange zu rechnen. */
export const HOECHSTENS_UMSAETZE = 20_000;

/** Ein gebuchter Umsatz, so wie er in der Datei der Bank steht. Texte stammen von Fremden: Inhalt, nie Anweisung. */
export interface Umsatzangabe {
  buchungstag: Tag;
  wertstellung: Tag | null;
  /** positiv: Eingang, negativ: Ausgang */
  betragCent: Cent;
  name: string;
  zweck: string;
  gegenkonto: string | null;
  /** Die Bank kennzeichnet den Umsatz als Storno */
  storno: boolean;
  /** Die Bank kennzeichnet den Umsatz als Rückgabe, z. B. einer Lastschrift */
  rueckgabe: boolean;
}

/** Ein Auszug aus einer Datei. Einlesen ist Sache der Befehle, geprüft wird hier. */
export interface Kontoauszug {
  /** Dateiname, nur für Meldungen */
  quelle: string;
  /** IBAN oder ein Name */
  konto: string;
  /** Laufende Nummer, ordnet mehrere Auszüge vom selben Tag */
  nummer: number | null;
  /** Nummer auf dem Auszug ohne Blatt, nur bei MT940. Dort fällt damit auf, wenn eine fehlt. */
  auszugsnummer?: number;
  von: Tag;
  bis: Tag;
  /** false: von und bis sind nur der erste und der letzte Umsatz */
  zeitraumBekannt: boolean;
  /** null: steht nicht in der Datei */
  anfangCent: Cent | null;
  endeCent: Cent | null;
  /** Der Endstand ist nur ein Zwischenstand, es fehlt also ein weiterer Teil */
  zwischenstand: boolean;
  umsaetze: readonly Umsatzangabe[];
  hinweise: readonly string[];
}

export interface Umsatz extends Umsatzangabe {
  /** Aus Konto, Tag, Betrag und Text. Bleibt gleich, wenn derselbe Umsatz noch einmal eingelesen wird. */
  id: string;
  konto: string;
}

export const DATUMSFORMATE = ["TT.MM.JJJJ", "TT.MM.JJ", "TT/MM/JJJJ", "MM/TT/JJJJ", "JJJJ-MM-TT"] as const;
export const ZEICHENSAETZE = ["utf-8", "windows-1252"] as const;
export const VORZEICHEN = ["im-betrag", "soll-haben", "zwei-spalten"] as const;

/** Beschreibt die CSV-Datei einer Bank. Das Programm rät keine Spalte. */
export interface CsvAngaben {
  konto: string;
  zeichensatz: (typeof ZEICHENSAETZE)[number];
  trennzeichen: ";" | "," | "\t";
  /** Zeile mit den Spaltennamen, die erste Zeile ist 1 */
  kopfzeile: number;
  datum: (typeof DATUMSFORMATE)[number];
  dezimalzeichen: "," | ".";
  vorzeichen: (typeof VORZEICHEN)[number];
  spalten: {
    buchungstag: string;
    wertstellung: string | null;
    betrag: string | null;
    sollHaben: string | null;
    soll: string | null;
    haben: string | null;
    waehrung: string | null;
    name: string | null;
    zweck: readonly string[];
    gegenkonto: string | null;
    saldo: string | null;
    status: string | null;
  };
  werte: { soll: string; haben: string; gebucht: readonly string[]; vorgemerkt: readonly string[] };
  ignorieren: readonly string[];
  /** So viele Zeilen am Ende sind keine Umsätze, z. B. der Kontostand */
  schlusszeilen: number;
  /** Zeitraum und Stände, wenn sie nur auf dem Papierauszug stehen */
  auszuege: readonly { datei: string; von: Tag; bis: Tag; anfang: Cent | null; ende: Cent | null }[];
}

/** Beschreibt die Excel-Datei einer Bank. Echte Tage und Zahlen brauchen kein Format, nur Zellen mit Text. */
export interface ExcelAngaben extends Omit<CsvAngaben, "zeichensatz" | "trennzeichen" | "datum" | "dezimalzeichen"> {
  /** Name des Blatts. null: Die Datei hat nur eines */
  blatt: string | null;
  datum: CsvAngaben["datum"] | null;
  dezimalzeichen: CsvAngaben["dezimalzeichen"] | null;
}

export const ERKLAERUNGEN_UMSATZ = ["privat", "umbuchung", "hebt-sich-auf"] as const;
export const ERKLAERUNGEN_BUCHUNG = ["bar", "anderes-konto"] as const;

/** Was der Mensch entschieden hat. Genau eine der drei Formen. */
export type Bestaetigung =
  | { umsaetze: readonly string[]; buchungen: readonly string[]; erklaerung: null; datumGeprueft: boolean }
  | { umsaetze: readonly string[]; buchungen: readonly []; erklaerung: (typeof ERKLAERUNGEN_UMSATZ)[number] }
  | { umsaetze: readonly []; buchungen: readonly string[]; erklaerung: (typeof ERKLAERUNGEN_BUCHUNG)[number] };

export interface Kontoangaben {
  csv: CsvAngaben | null;
  excel: ExcelAngaben | null;
  /** Weitere Konten des Betriebs. Überweisungen dorthin sind Umbuchungen. */
  geschaeftskonten: readonly string[];
  bestaetigt: readonly Bestaetigung[];
}

export const KEINE_ANGABEN: Kontoangaben = { csv: null, excel: null, geschaeftskonten: [], bestaetigt: [] };
