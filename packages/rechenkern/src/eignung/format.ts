/** Die Eignungsdatei: Antworten auf den Fragebogen „Kann ich das selbst machen?“. Die Fragen selbst stehen nur in `umfang.ts`. */

export const EIGNUNG_FORMAT = "steuern-eignung/1";

/** Nummern aus dem Fragebogen. `stand` gehört zu genau der Liste, die der Mensch gesehen hat. */
export interface Antworten {
  trifftZu: number[];
  unsicher: number[];
}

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
  jahr: number;
  /** Unterscheidet zwei Einträge zum selben Thema, z. B. zwei Wohnungen */
  name: string | null;
  antworten: Antworten;
  rechnung: Rechenauftrag | null;
  fragen: string[];
  belege: Beleg[];
}

export interface Eignungsdatei {
  ohneBefehl: Antworten;
  /** Was der Mensch sonst noch braucht und in keiner Liste findet */
  anderes: string[];
  frist: {
    /** Das Finanzamt hat einen eigenen Tag genannt (§ 149 Abs. 4, § 109 AO) */
    finanzamtNenntTag: boolean;
    /** Land- und Forstwirtschaft (§ 149 Abs. 2 Satz 2 AO) */
    landUndForst: boolean;
    /** Selbständige Tätigkeit im Jahr beendet (§ 149 Abs. 5 AO, § 18 Abs. 3 UStG) */
    taetigkeitBeendet: boolean;
  };
  themen: Eignungsthema[];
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
