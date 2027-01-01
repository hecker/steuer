/** Der Abschnitt „firmenanteil“ der Schenkungsdatei: ein Anteil an einer GmbH oder UG, auch an einer Holding. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

/** § 13b Abs. 4 Nr. 1 bis 4 ErbStG. Geld und Forderungen (Nr. 5) stehen in eigenen Feldern. */
export const VERWALTUNGSVERMOEGEN = {
  grundstueck: "Grundstücke und Gebäude, die anderen überlassen sind",
  kleinbeteiligung: "Beteiligungen an Kapitalgesellschaften von 25 % oder weniger",
  sammlung: "Kunst, Edelmetalle, Oldtimer, Yachten und Ähnliches",
  wertpapiere: "Wertpapiere und vergleichbare Forderungen",
} as const;
export type Verwaltungsvermoegensart = keyof typeof VERWALTUNGSVERMOEGEN;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const FIRMENANTEIL_AUSSCHLUESSE = {
  ausland: "Die Gesellschaft hat weder Sitz noch Geschäftsleitung in Deutschland, der EU oder dem EWR.",
  nichtDirektGehalten: "Der Schenker oder Verstorbene hielt den Anteil nicht selbst, sondern über eine andere Gesellschaft, einen Treuhänder oder eine Unterbeteiligung.",
  eigeneAnteile: "Die Gesellschaft hält eigene Anteile.",
  andereVerteilung: "Gewinn, Vermögen oder Stimmen sind anders verteilt als das Stammkapital, oder der Vertrag enthält andere Regeln, die den Wert des Anteils ändern.",
  gegenleistungOderSchulden: "Der Empfänger zahlt etwas für den Anteil oder übernimmt Schulden, die mit ihm zusammenhängen.",
  weitergabe: "Der Empfänger muss den Anteil ganz oder teilweise weitergeben, oder Erben teilen ihn anders auf, als er ihnen zusteht.",
  familienunternehmen: "Es soll der zusätzliche Abschlag für Familienunternehmen gelten (§ 13a Abs. 9 ErbStG).",
  altersversorgung: "Vermögen der Gesellschaft ist für Betriebsrenten gesichert und dem Zugriff anderer Gläubiger entzogen.",
  investitionsplan: "Im Erbfall soll Verwaltungsvermögen nach einem Plan des Verstorbenen investiert oder für Löhne verwendet werden (§ 13b Abs. 5 ErbStG).",
  bankOderVersicherung: "Die Gesellschaft oder eine Tochter ist eine Bank, ein Finanzdienstleister oder eine Versicherung.",
  andererVerstoss: "Seit der Übertragung ist etwas anderes passiert als ein Verkauf des Anteils oder die Auflösung der Gesellschaft: Stammkapital zurückgezahlt, wichtige Teile des Betriebs verkauft und der Erlös verteilt, wichtige Teile des Betriebs in einer Insolvenz verkauft (auch ohne dass Erlös verteilt wurde), Poolvertrag aufgehoben, Anteil eingebracht, getauscht, zum Teil gegen Geld weitergegeben oder als Abfindung hingegeben. Dann läuft für die Anzeige beim Finanzamt meist nur ein Monat (§ 13a Abs. 7 ErbStG).",
} as const;
export type FirmenanteilAusschluss = keyof typeof FIRMENANTEIL_AUSSCHLUESSE;

/** „fehlt“ bricht ab: Ohne die Zahlen der Töchter ist das Verwaltungsvermögen falsch (§ 13b Abs. 9 ErbStG). */
export const TOECHTER = ["keine", "eingerechnet", "fehlt"] as const;
export type Toechter = (typeof TOECHTER)[number];

export interface Pool { beteiligung: Cent; verfuegung: boolean; stimmrecht: boolean; schriftlich: boolean }

export interface Betriebsergebnis { endetAm: Tag; gewinn: Cent; hinzu: Cent; ab: Cent }

/** Vereinfachtes Ertragswertverfahren, immer für die ganze Gesellschaft (§§ 199 bis 203 BewG) */
export interface Ertragswert {
  jahre: Betriebsergebnis[];
  nichtNotwendig: Cent;
  beteiligungen: Cent;
  jungeEinlagen: Cent;
  substanzwert: Cent;
}

/** Was seit der Übertragung geschehen ist, für die jährliche Prüfung */
export interface Zwischenstand {
  /** Löhne zählen bis zum Ende der Behaltensfrist, Ausschüttungen nur bis zum Ende des letzten Wirtschaftsjahrs darin */
  bis: Tag;
  lohnsumme: Cent;
  ausschuettungenBis: Tag;
  ausschuettungen: Cent;
  gewinneUndEinlagen: Cent;
}

/** Verkauf des Anteils oder Auflösung der Gesellschaft nach der Übertragung (§ 13a Abs. 6 Satz 1 Nr. 4 ErbStG) */
export interface Verstoss {
  /** Nach Datum sortiert. `am` ist der Tag des Kaufvertrags */
  verkaeufe: { am: Tag; nennbetrag: Cent }[];
  /** Nennbetrag, den der Empfänger schon vor der Übertragung hatte */
  vorherGehalten: Cent;
  /** Bei einer Insolvenz erst der Tag, an dem der Betrieb aufgegeben wurde. Ein früherer Verkauf wesentlicher Betriebsgrundlagen zählt auch schon und gehört zu `andererVerstoss` */
  aufgeloestAm: Tag | null;
}

export interface Firmenanteil {
  gesellschaft: string;
  stammkapital: Cent;
  /** Nennbetrag, den Schenker oder Verstorbener vorher selbst hielt */
  beteiligungVorher: Cent;
  /** Nennbetrag, der übergeht */
  uebertragen: Cent;
  pool: Pool | null;
  verschonung: "85" | "100";
  /** Hauptzweck ist ein Gewerbe, freier Beruf oder Land- und Forstwirtschaft, bei einer Holding in den Töchtern */
  hauptzweckBetrieb: boolean;
  /** Ob die Werte für die ganze Gesellschaft oder schon für den übertragenen Anteil gelten */
  werteFuer: "gesellschaft" | "anteil";
  wert: Cent | Ertragswert;
  verwaltungsvermoegen: { art: Verwaltungsvermoegensart; was: string; betrag: Cent; jung: boolean }[];
  finanzmittel: Cent;
  jungeFinanzmittel: Cent;
  /** Schulden, die verrechnet werden dürfen (§ 13b Abs. 8 ErbStG) */
  schulden: Cent;
  schuldenGekuerzt: boolean;
  beschaeftigte: number;
  ausgangslohnsumme: Cent;
  /** Ende des Wirtschaftsjahrs, z. B. "12-31" */
  wirtschaftsjahrEnde: string;
  stand: Zwischenstand | null;
  verstoss: Verstoss | null;
}

/** Erkennt das Programm nicht immer selbst */
export const FIRMENANTEIL_NICHT_UNTERSTUETZT: readonly string[] = [
  "Firmenanteil: Ein neues Urteil. Das Bundesverfassungsgericht prüft die Steuerbefreiung (1 BvR 804/22), die Regeln können sich ändern. Gerechnet ist mit dem Gesetz vom 01.01.2027",
  "Firmenanteil: Einzelunternehmen, Praxen, Anteile an Personengesellschaften, Aktien und Land- und Forstwirtschaft. Nur Anteile an einer GmbH oder UG gehen",
  "Firmenanteil: Begünstigtes Vermögen über 26 Mio. €, mit sinkendem Abschlag oder Erlass auf Antrag (§§ 13c, 28a ErbStG)",
  "Firmenanteil: Nachsteuer, wenn Stammkapital zurückgezahlt, der Betrieb in Teilen verkauft, der Poolvertrag aufgehoben oder der Erlös neu angelegt wurde. Auch nicht, wenn verkauft und zugleich zu viel ausgeschüttet wurde",
  "Firmenanteil: Der Abschlag für Familienunternehmen (§ 13a Abs. 9 ErbStG) und seine Nachsteuer. Dafür gelten die Regeln im Gesellschaftsvertrag 20 Jahre lang, jede Änderung gehört binnen eines Monats angezeigt",
  "Firmenanteil: Ob ein Gegenstand Verwaltungsvermögen ist und was die Töchter einer Holding beitragen. Diese Werte trägst du selbst ein",
  "Firmenanteil: Stundung der Steuer im Erbfall (§ 28 ErbStG)",
  "Firmenanteil: Ob ein Poolvertrag oder Gesellschaftsvertrag die Bedingungen wirklich erfüllt",
];
