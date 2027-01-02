/** Die Datei für den Betriebsvergleich: Der Betrieb läuft schon. Selbstständig bleiben, GmbH oder UG, oder dieselbe Firma unter einer Holding? */
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";
import { type Holdingannahmen, type Krankenkasse, type NeueFirma, PROJEKT_AUSSCHLUESSE, type Projektvergleichsdatei } from "../projektvergleich/format.ts";

export const BETRIEBSVERGLEICH_FORMAT = "steuern-betriebsvergleich/1";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const BETRIEB_AUSSCHLUESSE = {
  kirchensteuer: PROJEKT_AUSSCHLUESSE.kirchensteuer,
  kindSonderfall: PROJEKT_AUSSCHLUESSE.kindSonderfall,
  andereKapitalertraege: PROJEKT_AUSSCHLUESSE.andereKapitalertraege,
  lohnersatz: PROJEKT_AUSSCHLUESSE.lohnersatz,
  weitererBetrieb: "Du hast mehr als einen Betrieb oder freien Beruf, dein Ehepartner hat einen, oder jemand von euch hat einen Anteil an einer GbR oder KG.",
  verluste: "Der Betrieb hat Verluste aus früheren Jahren, auch bei der Gewerbesteuer, oder es gibt bei dir oder deinem Ehepartner eine andere Einkunftsart mit Verlust. Alte Verluste gehen nicht auf die Firma über (§ 23 Abs. 5 UmwStG).",
  bleibtZurueck: "Etwas Wichtiges für den Betrieb soll bei dir bleiben und die Firma soll es nutzen, z. B. Räume, ein Grundstück, Maschinen, Software oder Rechte. Dann gilt der Buchwert in der Regel nicht, und du kannst als Vermieter einen zweiten Betrieb haben (Betriebsaufspaltung).",
  grundstueck: "Zum Betrieb gehört ein Grundstück, ein Gebäude oder ein Teil davon, auch ein Arbeitszimmer im eigenen Haus. Nicht gemeint ist ein Raum bis 30 m² oder bis 40.000 € Wert, den du nie in den Betrieb aufgenommen hast (§ 8 EStDV).",
  besonderesImBetrieb: "Im Betrieb gibt es einen Investitionsabzugsbetrag, steuerfreie Rücklagen, zugesagte Pensionen, Anteile an Firmen, Wertpapiere, Kryptowerte oder Gewinn, der nach § 34a EStG niedrig besteuert wurde.",
  landOderKammer: "Es geht um Land- oder Forstwirtschaft oder um einen Beruf mit Kammer, z. B. Arztpraxis, Kanzlei oder Architekturbüro.",
  firmaGibtEsSchon: "Die GmbH oder UG gibt es schon, und sie hat ein eigenes Geschäft, Vermögen, Schulden oder Verluste.",
  mitgesellschafter: "An der Firma oder der Holding ist oder wird noch jemand anderes beteiligt.",
  ausland: "Du, dein Ehepartner oder eine der Firmen wohnen oder sitzen nicht in Deutschland, ein Umzug ist geplant, oder der Betrieb hat Mitarbeiter oder Räume im Ausland.",
  grosseFinanzierung: "Der Betrieb oder die Firma zahlt Zinsen, Mieten, Leasing und Lizenzen, die für die Gewerbesteuer zusammen über 200.000 € im Jahr zählen.",
  andererGewinn: "Ein Geschäftsjahr ist nicht das Kalenderjahr, der Betrieb hat Räume in mehreren Gemeinden, oder der Gewinn weicht für die Gewerbesteuer sonst vom Gewinn in der Steuererklärung ab.",
} as const;
export type BetriebAusschluss = keyof typeof BETRIEB_AUSSCHLUESSE;

export const BETRIEBSVERGLEICH_NICHT_UNTERSTUETZT: readonly string[] = [
  "Welcher Weg der richtige ist. Das Programm zeigt, was mit deinen Annahmen übrig bleibt, und empfiehlt nichts",
  "Ob ein Gehalt angemessen ist. Das entscheidet das Finanzamt im Einzelfall. Die Ausgabe sagt nur, wenn eine Faustregel der Finanzverwaltung nicht eingehalten ist",
  "Was es kostet, wenn das Finanzamt einen Teil des Gehalts nicht anerkennt",
  "Ein Gehalt, auf das Sozialversicherung anfällt, und Rentenversicherung",
  "Kosten und Steuer des Wechsels in eine UG. Bei ihrer Gründung darf der Betrieb nicht die Einlage auf das Stammkapital sein (§ 5a Abs. 2 Satz 2 GmbHG), und andere Wege zum Buchwert sind für uns nicht amtlich belegt. Die Jahre danach rechnet das Programm, das Ergebnis der UG ist dann ein Zwischenstand",
  "Kranken- und Pflegeversicherung genau. Für freiwillig gesetzlich Versicherte schätzt das Programm sie mit deinen Angaben, sonst steht beim Ergebnis, was fehlt. Die Künstlersozialkasse rechnet es nicht",
  "Was sich durch die Firma am Gewinn selbst ändert, z. B. durch Auto, Arbeitszimmer, Versicherungen oder andere Preise. Gerechnet ist derselbe Gewinn",
  "Verkauf des Betriebs oder der Firma im Vergleich selbst. Was ein Verkauf in der Sperrfrist nachträglich auslöst, steht mit der Einbringungsdatei daneben",
  "Begünstigter Steuersatz für Gewinne, die im Einzelunternehmen bleiben (§ 34a EStG)",
  "Umsatzsteuer. Alle Beträge sind ohne Umsatzsteuer",
  "Zinsen oder Gewinne auf Geld, das in der Firma bleibt",
  "Steuerermäßigungen, z. B. für Handwerker, Hilfe im Haushalt oder Parteispenden",
  "Jahre mit Verlust und ein Gehalt, das der Gewinn nicht deckt",
  "Ein Wechsel mitten im Jahr, der Verkauf einzelner Dinge an die Firma und ein Neuanfang ohne den alten Betrieb. Was das kostet, rechnet „einbringung“",
  "GbR, KG und andere Personengesellschaften",
];

export interface Betriebsvergleichsdatei {
  name: string;
  /** Erstes ganzes Jahr der Firma. Der Betrieb geht zum 31.12. davor über. */
  startjahr: number;
  betrieb: {
    art: Projektvergleichsdatei["projekt"]["art"];
    hebesatz: number | null;
    /** je Jahr, wie heute gerechnet: vor Gehalt, Kosten der Firma und Steuern */
    gewinne: Cent[];
    /** Gewinn im letzten Jahr vor dem Wechsel */
    gewinnDavor: Cent;
  };
  /** `einkuenfte`: ohne den Betrieb. `abzuege`: mit Krankenkasse in der Datei ohne deren Beiträge */
  person: Projektvergleichsdatei["person"];
  /** `einnahmenOhneProjekt`: was ohne den Betrieb für den Beitrag zählt */
  krankenkasse: Krankenkasse | null;
  /** So viel vom Gewinn nach Steuern bleibt jedes Jahr in der Firma */
  bleibtInFirma: Prozent;
  gehalt: Cent;
  firma: NeueFirma;
  holding: Holdingannahmen | null;
}
