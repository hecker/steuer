import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";
import type { Menge } from "../krypto/format.ts";

/** Heißt wie „kontoangaben“ nicht „steuern-…“: Die Datei beschreibt nur eine CSV und enthält selbst keine Steuerdaten. */
export const DEPOTANGABEN_FORMAT = "depotangaben/1";

/** Mehr Zeilen in einem Lauf lehnt das Programm ab, statt lange zu rechnen. */
export const HOECHSTENS_ZEILEN = 20_000;

export const DEPOTIMPORT_ZIELE = ["anlage-kap", "krypto", "holding", "bescheinigung"] as const;
export type Depotimportziel = (typeof DEPOTIMPORT_ZIELE)[number];

/** Zwei Formate mit veröffentlichtem Aufbau. Bei „spalten“ ordnet der Mensch zu. */
export const DEPOTIMPORT_QUELLEN = ["portfolio-performance", "kraken-trades", "spalten"] as const;
export type Depotimportquelle = (typeof DEPOTIMPORT_QUELLEN)[number];

export const ZEILENARTEN = ["kauf", "verkauf", "dividende", "zinsen", "gebuehr", "steuer", "steuererstattung", "geld"] as const;
export type Zeilenart = (typeof ZEILENARTEN)[number];

export const WERTPAPIERARTEN_IMPORT = ["aktie", "fonds", "krypto"] as const;

export const DATUMSFORMATE_IMPORT = ["TT.MM.JJJJ", "TT/MM/JJJJ", "MM/TT/JJJJ", "JJJJ-MM-TT", "JJJJMMTT"] as const;
export const KURSRICHTUNGEN = ["fremd-je-euro", "euro-je-fremd"] as const;
export const BETRAG_IST = ["vor-abzug", "nach-abzug"] as const;
export const ABZUEGE_MIT = ["plus", "minus"] as const;
export const ZEITZONEN = ["deutsch", "utc"] as const;

export const STEUERSPALTEN = ["quellensteuer", "kapitalertragsteuer", "solidaritaetszuschlag", "kirchensteuer", "steuern"] as const;
export type Steuerspalte = (typeof STEUERSPALTEN)[number];
export const SPALTEN = ["datum", "uhrzeit", "art", "kennung", "stueck", "preis", "betrag", "gebuehren", "gebuehrenWaehrung", "waehrung", "wechselkurs", "status", ...STEUERSPALTEN] as const;
export type Spalte = (typeof SPALTEN)[number];

/** Beschreibt eine CSV-Datei. Das Programm rät keine Spalte. */
export interface Spaltenangaben {
  /** null: gilt für alle Dateien */
  datei: string | null;
  zeichensatz: "utf-8" | "windows-1252";
  trennzeichen: ";" | "," | "\t";
  /** Zeile mit den Spaltennamen, die erste Zeile ist 1 */
  kopfzeile: number;
  schlusszeilen: number;
  datum: (typeof DATUMSFORMATE_IMPORT)[number];
  dezimalzeichen: "," | ".";
  betragIst: (typeof BETRAG_IST)[number];
  abzuegeMit: (typeof ABZUEGE_MIT)[number] | null;
  kursrichtung: (typeof KURSRICHTUNGEN)[number] | null;
  waehrung: string | null;
  /** Gilt für Uhrzeiten ohne eigene Zeitzone. null: nicht angegeben, zählt als deutsche Zeit */
  zeitzone: (typeof ZEITZONEN)[number] | null;
  /** Texte in der Spalte „status“, die „ausgeführt“ heißen */
  ausgefuehrt: readonly string[];
  spalten: Partial<Record<Spalte, string>>;
  arten: ReadonlyMap<string, Zeilenart>;
  ignorieren: readonly string[];
}

export interface Importwertpapier {
  /** ISIN, WKN, Kürzel oder Name, so wie in der CSV */
  kennung: string;
  name: string;
  art: (typeof WERTPAPIERARTEN_IMPORT)[number];
  sitz: "inland" | "ausland" | null;
  /** So viel der Dividende oder Ausschüttung darf als ausländische Steuer zählen, nach dem Abkommen. null: nicht angegeben */
  quellensteuerSatz: Prozent | null;
}

export interface Kurs { waehrung: string; datum: Tag; kurs: string }
export interface Handzeile { datei: string; zeile: number; datum: Tag; grund: string }
export interface Bescheinigungssummen { kapitalertragsteuer: Cent; solidaritaetszuschlag: Cent; kirchensteuer: Cent; auslaendischeSteuer: Cent }

export interface Depotangaben {
  ziel: Depotimportziel;
  quelle: Depotimportquelle;
  /** null bei Krypto: Dort zählen alle Jahre */
  jahr: number | null;
  /** Name des Depots oder der Wallet, so wie in der Zieldatei */
  depot: string;
  wertpapiere: readonly Importwertpapier[];
  kurse: readonly Kurs[];
  kursquelle: string | null;
  csv: readonly Spaltenangaben[];
  /** Handelspaare von Kraken: was gekauft und womit bezahlt wird */
  paare: ReadonlyMap<string, { wert: string; gegen: string }>;
  ignorieren: readonly string[];
  steuerbescheinigungVorhanden: boolean | null;
  steuerbescheinigung: Bescheinigungssummen | null;
  selbst: readonly Handzeile[];
}

/** Eine zerlegte CSV-Datei. Zerlegen ist Sache der Befehle, gedeutet wird hier. Texte stammen von Fremden. */
export interface Tabelle {
  datei: string;
  spalten: readonly string[];
  zeilen: readonly { nummer: number; felder: readonly string[] }[];
  /** Laut „schlusszeilen“ keine Geschäfte, z. B. eine Summe */
  ausgelassen: readonly { nummer: number; felder: readonly string[] }[];
}

export interface Steuern { quellensteuer: Menge; kapitalertragsteuer: Menge; solidaritaetszuschlag: Menge; kirchensteuer: Menge; steuern: Menge }

/** Eine Zeile, so wie sie dasteht. Zahlen in Einheiten der 18. Nachkommastelle, mit Vorzeichen der Datei. */
export interface Rohzeile {
  datei: string;
  zeile: number;
  /** In deutscher gesetzlicher Zeit */
  tag: Tag;
  /** Weicht ab, wenn die Datei Weltzeit oder eine andere Zeitzone nennt */
  tagInDatei: Tag;
  /** "HH:MM:SS" in deutscher gesetzlicher Zeit, leer: nicht bekannt */
  zeit: string;
  /** Zum Ordnen nach Zeit, auch in der doppelten Stunde am Ende der Sommerzeit */
  folge: string;
  /** „hand“: bekannt, aber nicht sicher zu übernehmen. Warum, steht in `grund` */
  art: Zeilenart | "hand";
  grund: string;
  kennungen: readonly string[];
  bezeichnung: string;
  stueck: bigint | null;
  /** So viele Nachkommastellen zeigt die Datei */
  stueckStellen: number;
  preis: { wert: bigint; stellen: number } | null;
  betrag: bigint;
  betragIst: (typeof BETRAG_IST)[number];
  /** Ab 0. Nur beim Ziel „bescheinigung“ darf eine Steuer negativ sein: eine Erstattung */
  gebuehren: bigint;
  gebuehrenInEuro: boolean;
  steuern: Steuern;
  waehrung: string;
  kurs: { text: string; wert: bigint; richtung: (typeof KURSRICHTUNGEN)[number] } | null;
  /** Nur zur Kontrolle: derselbe Betrag in fremder Währung */
  fremd: { betrag: bigint; kurs: bigint; waehrung: string } | null;
  /** Eindeutige Nummer des Anbieters */
  nummer: string | null;
}

export type Zeilenstand = "uebernommen" | "nicht-noetig" | "von-hand";
export interface Zeilenergebnis { datei: string; zeile: number; stand: Zeilenstand; text: string }

export interface Vorschauzeile {
  datei: string;
  zeile: number;
  datum: Tag;
  /** Tag laut CSV, wenn er in deutscher Zeit ein anderer ist. Sonst null */
  datumInDatei: Tag | null;
  art: string;
  wertpapier: string;
  menge: string;
  waehrung: string;
  betragCent: Cent;
  gebuehrenCent: Cent;
  steuerCent: Cent;
}

export interface Depotsteuervergleich { was: string; dateiCent: Cent; bescheinigungCent: Cent; unterschiedCent: Cent }

export interface Depotimport {
  ziel: Depotimportziel;
  quelle: Depotimportquelle;
  jahr: number | null;
  depot: string;
  /** Jede Zeile mit Daten zählt genau einmal. */
  zaehlung: { zeilen: number; uebernommen: number; nichtNoetig: number; vonHand: number };
  vorschau: Vorschauzeile[];
  zeilen: Zeilenergebnis[];
  /** Zum Einfügen in die Zieldatei. null beim Ziel „bescheinigung“ */
  abschnitt: Record<string, unknown> | null;
  einfuegen: string;
  abgleich: { zeilen: Depotsteuervergleich[]; passt: boolean } | null;
  offen: string[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
  quellen: readonly { titel: string; url: string }[];
}

export const AUFBAU_QUELLEN: Readonly<Record<Depotimportquelle, readonly { titel: string; url: string }[]>> = {
  "portfolio-performance": [{ titel: "Portfolio Performance, Handbuch, Export", url: "https://help.portfolio-performance.info/de/reference/file/export/" }],
  "kraken-trades": [{ titel: "Kraken, Felder im Handelsverlauf", url: "https://support.kraken.com/articles/360001184886-how-to-interpret-trades-history-fields" }],
  spalten: [],
};

export const DEPOTIMPORT_NICHT_UNTERSTUETZT: readonly string[] = [
  "PDF-Abrechnungen und Excel-Dateien. Nur CSV",
  "Anleihen, Zertifikate, Optionen, Futures und Margin-Handel",
  "Kapitalmaßnahmen wie Split oder Abspaltung, Einlieferungen und Depotüberträge. Diese Zeilen trägst du selbst ein",
  "Tausch zwischen zwei Kryptowerten, Staking, Ein- und Auszahlungen von Krypto",
  "Fondsart, Preise des Vorjahres und frühere Vorabpauschalen für die Anlage KAP-INV. Käufe, Verkäufe und Ausschüttungen übernimmt es, den Rest trägst du ein",
  "Zeile 7 und 8 der Anlage KAP aus der CSV nachrechnen. Verglichen wird nur die einbehaltene Steuer",
  "Fremdwährung bei Krypto und Holding",
];
