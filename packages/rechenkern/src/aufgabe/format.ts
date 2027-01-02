/** Die Aufgabedatei: ein Einzelunternehmen oder eine freiberufliche Tätigkeit ganz beenden (§ 16 Abs. 3, § 18 Abs. 3 EStG). Die Zahlen kommen aus der Buchungsdatei. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const AUFGABE_FORMAT = "steuern-aufgabe/1";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab und nennt den Grund. */
export const AUFGABE_AUSSCHLUESSE = {
  ganzUebertragen: ["Jemand übernimmt den Betrieb oder wesentliche Teile davon im Ganzen, z. B. durch Kauf, Schenkung, Erbe oder Einbringung in eine GmbH.", "Dann gelten andere Regeln, auch für die Umsatzsteuer (§ 1 Abs. 1a UStG, § 6 Abs. 3 EStG, § 20 UmwStG). Den Wechsel in die eigene GmbH rechnet der Befehl „einbringung“."],
  nurPause: ["Du machst nur eine Pause, verpachtest den Betrieb oder machst mit denselben Dingen anders weiter.", "Dann ist der Betrieb vielleicht gar nicht aufgegeben (§ 16 Abs. 3b EStG)."],
  mehrereJahre: ["Die Auflösung geht über den Jahreswechsel: Etwas Wichtiges wurde schon im Vorjahr verkauft oder entnommen, oder das passiert erst im nächsten Jahr.", "Dann verteilt sich der Gewinn auf zwei Jahre."],
  grundstueck: ["Zum Betrieb gehört ein Grundstück, ein Gebäude, ein eigener Raum im eigenen Haus, ein Fahrzeug oder ein Anteil an einer GmbH.", "Das kann der größte Teil des Gewinns sein und wird nicht gerechnet."],
  waren: ["Es sind noch Waren oder Material übrig, oder du hast welche für dich behalten.", "Die Entnahme von Waren wird nicht gerechnet. Verkauf sie vorher oder lass dich beraten."],
  firmenwert: ["Du bekommst Geld für Kunden, den Namen, eine Internetadresse, selbst gemachte Software oder Rechte.", "Solche Werte stehen in keiner Buchung und werden nicht gerechnet."],
  ruecklagen: ["Du hast früher einen Investitionsabzugsbetrag, eine Rücklage, Sonderabschreibungen, einen Sammelposten oder die Begünstigung für nicht entnommene Gewinne genutzt.", "Das muss bei der Aufgabe aufgelöst werden (§§ 6, 7g, 34a EStG)."],
  weitererBetrieb: ["Du hast noch einen Betrieb oder eine andere selbständige Tätigkeit, oder du gibst nur einen Teil auf.", "Dann bleibst du Unternehmer, und die Gegenstände können in den anderen Betrieb gehen."],
  bilanz: ["Du machst eine Bilanz statt einer EÜR.", "Dann gibt es keinen Übergang, und andere Werte zählen."],
  landwirtschaft: ["Es geht um Land- und Forstwirtschaft.", "Dort gelten eigene Regeln (§ 14 EStG)."],
  ausland: ["Der Betrieb hat eine Betriebsstätte im Ausland, oder du ziehst ins Ausland.", "Dann gelten eigene Regeln (§ 16 Abs. 3a EStG)."],
  unterWert: ["Du verkaufst etwas an Angehörige oder Freunde unter Wert.", "Dann zählt nicht der Kaufpreis."],
  nichtErfasst: ["Es gibt Forderungen, Schulden oder Zahlungen, die nicht in der Buchungsdatei stehen: z. B. Kaution, Darlehen mit offenen Zinsen, im Voraus bezahlte Miete oder Versicherung, die du zurückbekommst, Anzahlungen von Kunden ohne Leistung, erwartete Erstattung oder Nachzahlung.", "Sie gehören in die Rechnung. Trag ein, was sich als Buchung eintragen lässt. Für den Rest brauchst du Beratung."],
} as const satisfies Record<string, readonly [frage: string, grund: string]>;
export type AufgabeAusschluss = keyof typeof AUFGABE_AUSSCHLUESSE;

export interface Aufgabegegenstand {
  /** „id“ der Anlage in der Buchungsdatei */
  id: string;
  /** aufgabe: wegen des Aufhörens verkauft, behalten oder weggeworfen. laufend: gehörte noch zum normalen Betrieb */
  zu: "aufgabe" | "laufend";
  /** nur bei Entnahmen zur Aufgabe: Preis bei einem normalen Verkauf (§ 9 Abs. 2 BewG) */
  gemeinerWert: Cent | null;
}

export interface Aufgabedatei {
  jahr: number;
  /** Tag, an dem das letzte Wichtige verkauft oder ins Private genommen war */
  aufgabe: Tag;
  gegenstaende: readonly Aufgabegegenstand[];
  /** „id“ der Ausgaben, die nur wegen der Aufgabe angefallen sind */
  kosten: readonly string[];
  /** Umsatzsteuer früherer Jahre, die noch offen ist und nicht in der Buchungsdatei steht. Negativ: Erstattung */
  umsatzsteuerVorjahreOffen: Cent;
  hatPersonal: boolean;
  freibetrag: { geburtstag: Tag; dauerndBerufsunfaehig: boolean; schonGenutzt: boolean };
}

export const AUFGABE_NICHT_UNTERSTUETZT: readonly string[] = [
  "Zeilen in Anlage EÜR, Anlage G und Anlage S für Übergang und Aufgabegewinn. Frag sie beim Finanzamt nach",
  "Einkommensteuer und Gewerbesteuer selbst: „est“ und „gewerbesteuer“ brechen im Jahr der Aufgabe ab",
  "Zahlungen, die später anders ausfallen, z. B. ein Kunde, der nicht zahlt. Das kann das Jahr der Aufgabe rückwirkend ändern",
  "Einnahmen und Ausgaben nach der Aufgabe in späteren Jahren (§ 24 Nr. 2 EStG)",
  "Ob es wirklich eine Aufgabe in einem Zug ist und ob etwas zur Aufgabe oder zum laufenden Geschäft gehört",
  "Entnahme von Software mit Vorsteuer, Berichtigung der Vorsteuer (§ 15a UStG)",
  "Betrieb mit einer privaten Ferienwohnung in derselben Buchungsdatei. In der Umsatzsteuer läuft die Vermietung weiter",
  "Krankenkasse, Kammer, Berufsgenossenschaft, Förderungen, Verträge und Kündigungen",
];
