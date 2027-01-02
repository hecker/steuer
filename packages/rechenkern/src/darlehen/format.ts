/** Die Darlehensdatei: ein Darlehen zwischen Angehörigen oder zwischen einer GmbH oder UG und ihrem Gesellschafter. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Darlehensverzicht } from "../gmbh/format.ts";
import type { Prozent, ZINSMETHODEN } from "../holding/format.ts";

export const DARLEHENSFORMAT = "steuern-darlehen/1";

export const DARLEHENSFAELLE = {
  familie: "Darlehen zwischen Angehörigen",
  "an-gesellschaft": "Darlehen an die Gesellschaft",
  "von-gesellschaft": "Darlehen von der Gesellschaft",
} as const;
export type Darlehensfall = keyof typeof DARLEHENSFAELLE;

export const TILGUNGSARTEN = ["endfaellig", "gleiche-tilgung", "gleiche-rate"] as const;
/** Monate zwischen zwei Zahlungen. `ende`: Zinsen erst mit der Rückzahlung */
export const RHYTHMUS_MONATE = { monat: 1, quartal: 3, halbjahr: 6, jahr: 12, ende: 0 } as const;
export const BEHERRSCHUNG = ["ja", "nein", "unklar"] as const;
export const ZAHLUNGSFAEHIG = BEHERRSCHUNG;
/** Nur diese Gründe im Befehl „darlehenskrise“ stehen für einen Verlust, der feststeht. */
export const ENDGUELTIGE_AUSFAELLE = ["mangels-masse-abgelehnt", "masseunzulaenglich", "beendet-ohne-rueckzahlung"] as const;
export const PERSONEN = ["gesellschafter", "nahestehende-person"] as const;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const DARLEHENSVERTRAG_AUSSCHLUESSE = {
  rangruecktritt: "Es gibt einen Rangrücktritt, und der Befehl „darlehenskrise“ sagt nicht, dass die Schuld in der Steuerbilanz bleibt. Der Wortlaut entscheidet: Muss die Gesellschaft nur aus künftigen Gewinnen oder Einnahmen zurückzahlen, verschwindet die Schuld aus der Steuerbilanz und erhöht den Gewinn (§ 5 Abs. 2a EStG, BMF-Schreiben vom 08.09.2006).",
  verzicht: "Jemand verzichtet auf Zinsen oder auf ein Darlehen, auch nur teilweise oder vorübergehend. Nicht gemeint ist ein Gesellschafter, der auf das Darlehen an seine GmbH oder UG oder auf Zinsen dafür verzichtet: Das rechnet zuerst der Befehl „darlehenskrise“. Den Eintrag daraus trägst du hier unter „verzicht“, „zinsverzicht“ oder „zinspause“ ein. In der Familie kann es eine Schenkung sein.",
  ausfall: "Das Geld oder die Zinsen sind ganz oder teilweise verloren oder gefährdet, z. B. durch Zahlungsprobleme oder Insolvenz, oder damit war schon bei der Auszahlung zu rechnen. Nicht gemeint ist ein Darlehen an eine GmbH oder UG, wenn „darlehenskrise“ den Verzicht oder den endgültigen Ausfall rechnet und der Eintrag daraus hier steht, z. B. unter „ausfall“.",
  geaendert: "Der Vertrag wurde nach der ersten Auszahlung geändert, z. B. Zins, Rate oder Laufzeit, oder Zahlungen wurden gestundet.",
  ohneVertrag: "Es gibt gar keine Vereinbarung, das Geld läuft nur über ein Verrechnungskonto.",
  gewinnabhaengig: "Zins oder Rückzahlung hängen vom Gewinn ab, oder das Darlehen kann in Anteile getauscht werden, z. B. stille Beteiligung, Wandeldarlehen oder SAFE. Was Wandeldarlehen und SAFE für den Geldgeber bedeuten, rechnet der Befehl „wandeldarlehen“.",
  andereZinsen: "Der Zins ist nicht fest, es gibt Zinseszins, Gebühren, einen Abschlag bei der Auszahlung oder tilgungsfreie Zeiten mit späteren Raten.",
  fremdwaehrung: "Das Darlehen lautet auf eine fremde Währung.",
  ausland: "Jemand der Beteiligten wohnt oder sitzt nicht in Deutschland.",
  andereBeteiligte: "Auf einer Seite stehen mehrere Personen, eine Personengesellschaft wie GbR oder KG, eine Genossenschaft, eine Stiftung, oder zwei Gesellschaften leihen einander Geld.",
  betriebsvermoegen: "Der private Geldgeber hält das Darlehen in einem eigenen Betrieb, oder es gehört zu einer Betriebsaufspaltung.",
  minderjaehrig: "Jemand der Beteiligten ist minderjährig oder steht unter Betreuung.",
  geschenktesGeld: "Das verliehene Geld hat der Geldgeber vorher vom Geldnehmer oder von dessen Familie geschenkt bekommen. Dann zählt das Darlehen in der Familie oft nicht (BMF-Schreiben vom 23.12.2010, Rn. 10 bis 14).",
  dritter: "Eine Bank oder ein anderer Dritter ist verbunden, z. B. weil der Geldgeber für einen Kredit Geld anlegt oder bürgt (§ 32d Abs. 2 Nr. 1 Buchst. c EStG).",
  mittelbar: "Der Gesellschafter hält Anteile an der Gesellschaft auch oder nur über eine andere Gesellschaft oder einen Treuhänder.",
  anteilGewechselt: "Der Anteil an der Gesellschaft lag im Steuerjahr einmal unter und einmal ab 10 %, oder einmal bis und einmal über 50 %.",
  keinGeld: "Es wurde kein Geld verliehen, sondern z. B. ein Kaufpreis, ein Erbteil oder ein Gehalt gestundet.",
  lebenszeit: "Das Darlehen endet mit dem Tod einer Person, oder Geldgeber oder Geldnehmer sind seit der Auszahlung verstorben.",
} as const;
export type DarlehenAusschluss = keyof typeof DARLEHENSVERTRAG_AUSSCHLUESSE;

export interface Auszahlung { datum: Tag; betrag: Cent }
export interface Darlehenszahlung { datum: Tag; zinsen: Cent; tilgung: Cent }

/** Verzicht auf Zinsen, die schon entstanden sind */
export type Zinsverzicht = Omit<Darlehensverzicht, "besserungsschein">;
/** Verzicht vor der Entstehung: Von `von` bis `bis`, beide Tage eingeschlossen, gibt es keine Zinsen. `bis` null: bis auf Weiteres */
export interface Zinspause { datum: Tag; von: Tag; bis: Tag | null }
/** Endgültiger Ausfall. Die drei Teile ergeben zusammen `betrag`. */
export interface Darlehensausfall {
  datum: Tag;
  grund: (typeof ENDGUELTIGE_AUSFAELLE)[number];
  betrag: Cent;
  /** Erhöht die Anschaffungskosten der Anteile (§ 17 Abs. 2a EStG) */
  paragraf17: Cent;
  /** Verlust bei den Kapitalerträgen (§ 20 Abs. 2 EStG) */
  paragraf20: Cent;
  zaehltNicht: Cent;
}

export interface Rueckzahlung {
  art: (typeof TILGUNGSARTEN)[number];
  rhythmus: keyof typeof RHYTHMUS_MONATE;
  ersteZahlung: Tag | null;
  /** Alle Zahlungen am letzten Tag des Monats */
  immerMonatsende: boolean;
  /** null: unbestimmte Zeit */
  ende: Tag | null;
  /** Tilgung oder Rate je Zahlung. null: Das Programm rechnet sie aus der Laufzeit */
  betrag: Cent | null;
}

export interface Darlehensdatei {
  fall: Darlehensfall;
  name: string;
  geber: string;
  nehmer: string;
  zinssatz: Prozent;
  zinsmethode: (typeof ZINSMETHODEN)[number];
  letzterTagZaehlt: boolean;
  auszahlungen: Auszahlung[];
  rueckzahlung: Rueckzahlung;
  /** null: noch nichts eingetragen, alles nach Plan */
  zahlungen: Darlehenszahlung[] | null;
  /** Nur beim Darlehen eines Gesellschafters an seine Gesellschaft: Werte aus dem Befehl „darlehenskrise“ */
  verzicht: Darlehensverzicht | null;
  /** Wie `verzicht` vom Gesellschafter, aus dem Befehl „darlehenskrise“ */
  zinsverzicht: Zinsverzicht | null;
  zinspause: Zinspause | null;
  /** Darlehen eines Gesellschafters oder einer nahestehenden Person an die Gesellschaft, aus dem Befehl „darlehenskrise“ */
  ausfall: Darlehensausfall | null;
  schriftlichAm: Tag | null;
  sicherheit: string | null;
  vergleichszins: { satz: Prozent; quelle: string; vom: Tag } | null;
  nehmerZiehtZinsenAb: boolean;
  /** Geldgeber und die andere Seite: hat einer über den anderen beherrschenden Einfluss? null, wenn nicht nötig */
  beherrschung: (typeof BEHERRSCHUNG)[number] | null;
  familie: { unabhaengig: boolean; fuerAnschaffung: boolean } | null;
  gesellschaft: {
    person: (typeof PERSONEN)[number];
    anteil: Prozent;
    geschaeftsfuehrer: boolean;
    /** Konnte die Gesellschaft fällige Zinsen zahlen, und waren sie unstrittig? null: nicht beantwortet, zählt wie unklar */
    zahlungsfaehig: (typeof ZAHLUNGSFAEHIG)[number] | null;
  } | null;
}

/** Erkennt das Programm nicht immer selbst */
export const DARLEHEN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob ein Zins fremdüblich ist. Das Programm nennt nur die Belege, die man dafür sammelt",
  "Ob ein Vertrag wirksam ist, z. B. wenn jemand ihn auf beiden Seiten unterschreibt (§ 181 BGB)",
  "Die Höhe einer verdeckten Gewinnausschüttung. Das Programm nennt nur den Unterschied zum Vergleichszins",
  "Kirchensteuer auf die Zinsen",
  "Zinsen aus diesen Darlehen in den Befehlen „anlage-kap“ und „est“. Sie gehören in die Steuererklärung, dort rechnet das Programm sie nicht mit",
  "Die Zeile für die Zinsen in der Anlage KAP",
  "Begrenzter Zinsabzug bei sehr hohen Zinsen (Zinsschranke, § 4h EStG)",
  "Ob das Darlehen nach dem Gesellschaftsrecht erlaubt ist (§§ 30, 43a GmbHG)",
  "Ob bei einem Darlehen an eine Gesellschaft ein Mitgesellschafter beschenkt wird (§ 7 Abs. 8 ErbStG)",
];
