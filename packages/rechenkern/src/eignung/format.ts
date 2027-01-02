/** Die Eignungsdatei: Antworten auf den Fragebogen „Kann ich das selbst machen?“. Die Fälle dazu stehen nur in `umfang.ts`, die Fragen in `fragen.ts`. */

export const EIGNUNG_FORMAT = "steuern-eignung/2";
/** Bis hierhin gab es nur die langen Listen, ohne einfache Fragen davor. Die Antworten passen nicht mehr. */
export const EIGNUNG_FORMAT_ALT = "steuern-eignung/1";

/** Antwort auf eine einfache Frage, wenn es keine Einzelheiten braucht */
export const NEIN = "nein";
export const WEISS_NICHT = "weiß nicht";
/** Steht nur in einer halb ausgefüllten Datei: Die Einzelheiten fehlen noch. */
export const JA = "ja";

/** Buchstaben aus dem Fragebogen, je Frage. `offen`: Schon die einfache Frage konnte der Mensch nicht beantworten. */
export type Antworten = ReadonlyMap<string, { trifftZu: string[]; unsicher: string[]; offen: boolean }>;

export interface Beleg {
  was: string;
  vorhanden: boolean;
}

/** Ein Aufruf des passenden Befehls. Pfade gelten ab dem Ordner der Eignungsdatei. */
export interface Rechenauftrag {
  datei: string;
  zeitraum: string | null;
  angaben: string | null;
  anlagen: string[];
  auszuege: string[];
}

export interface Eignungsthema {
  thema: string;
  /** Unterscheidet zwei Einträge zum selben Thema, z. B. zwei Wohnungen */
  name: string | null;
  rechnung: Rechenauftrag | null;
  fragen: string[];
  belege: Beleg[];
}

export interface Eignungsdatei {
  /** Steuerjahr. Bei „bescheid“ das Jahr, von dem der Bescheid ist, bei „auskunft“ das Jahr des Antrags. */
  jahr: number;
  themen: Eignungsthema[];
  antworten: Antworten;
  /** Was der Mensch sonst noch braucht und in keiner Liste findet */
  anderes: string[];
}

export const EIGNUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Beurteilen, ob deine Antworten stimmen. Was du nicht nennst, kann das Programm nicht wissen",
  "Die Entscheidung für dich. „Geht mit Vorsicht“ heißt nur: Nach deinen Antworten liegt kein Fall vor, den das Programm ausschließt",
  "Eine Steuerberatung auswählen, beauftragen oder ihren Preis nennen",
  "Unterlagen verschicken. Das macht immer der Mensch",
  "Längere Frist bei Land- und Forstwirtschaft, nach einem Schreiben des Finanzamts mit eigenem Tag und in der Umsatzsteuer, wenn die Tätigkeit im Jahr endete. Das Programm nennt dann keinen Tag",
  "Ob die längere Frist auch gilt, wenn die Steuerberatung eine fertige Erklärung nur prüft",
  "Fristen für freiwillige Erklärungen, Voranmeldungen, Offenlegung, Schenkung und Einspruch. Sie stehen bei den Befehlen dafür",
];
