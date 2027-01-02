import type { Cent } from "../gemeinsam/geld.ts";

export const GEWST_FORMAT = "steuern-gewerbesteuer/1";

/** Jede Frage muss mit true oder false beantwortet sein. true bricht ab. */
export const GEWST_AUSSCHLUESSE = {
  mehrereGemeinden: "Der Betrieb hatte in diesem Jahr Räume, Lager, Werkstätten oder andere feste Orte in mehr als einer Gemeinde, auch nur zeitweise. Dazu zählen ein Umzug in eine andere Gemeinde und Baustellen über sechs Monate. Die Steuer wird dann aufgeteilt (§ 28 GewStG, § 12 AO).",
  ausland: "Der Betrieb hat einen festen Ort im Ausland (§ 9 Nr. 3 GewStG).",
  mehrereBetriebe: "Du hast mehrere Betriebe, oder in der Buchungsdatei stecken auch freiberufliche Einkünfte. Ob das ein Betrieb ist oder mehrere, ist oft eine Frage des Einzelfalls (R 2.4 GewStR).",
  beteiligungen: "Zum Betrieb gehören Anteile an anderen Firmen, z. B. an einer GmbH, GbR oder KG (§ 8 Nr. 5 und 8, § 9 Nr. 2 und 2a GewStG).",
  stilleBeteiligungOderRente: "Am Betrieb ist jemand still beteiligt, oder der Betrieb zahlt eine Rente oder dauernde Last, z. B. für den Kauf des Betriebs (§ 8 Nr. 1 Buchst. b und c GewStG).",
  grundbesitz: "Ein eigenes Grundstück, ein Gebäude oder ein Teil davon gehört zum Betrieb (§ 9 Nr. 1 GewStG). Auch die EÜR dafür rechnet das Programm nicht.",
  fahrzeuge: "Der Betrieb hat ein Fahrrad, einen Lastwagen oder ein anderes Fahrzeug geleast oder auf Dauer gemietet, das nicht unter „fahrzeuge“ in der Buchungsdatei steht. Ein geleastes Auto mit der Kategorie „kfzLeasing“ zählt hier nicht. Ein kurz gemieteter Wagen, z. B. auf einer Dienstreise, zählt hier nicht: Er gehört in „mietfahrzeuge“.",
  hausgewerbe: "Du arbeitest als Hausgewerbetreibender zu Hause für andere Firmen (§ 11 Abs. 3 GewStG).",
  reisegewerbe: "Du hast nur ein Reisegewerbe, z. B. mit Reisegewerbekarte (§ 35a GewStG).",
  befreiung: "Der Betrieb oder ein Teil davon kann von der Gewerbesteuer befreit sein, z. B. kleine Solaranlagen, Pflege oder Unterricht (§ 3 GewStG).",
  betriebsende: "Der Betrieb oder ein Teil davon wurde in diesem Jahr verkauft, verpachtet, aufgegeben oder für längere Zeit eingestellt (R 2.6, R 7.1 Abs. 3 GewStR).",
  uebernommen: "Du hast den Betrieb oder einen Teil davon in diesem Jahr gekauft, geerbt oder geschenkt bekommen, oder die Rechtsform hat gewechselt (§ 2 Abs. 5 GewStG).",
  kostenVorEroeffnung: "In der Buchungsdatei stehen Kosten aus der Zeit vor der Eröffnung. Bei der Gewerbesteuer zählen sie nicht (H 2.5 (1) GewStH).",
  erstattungen: "Du hast Zinsen, Mieten oder Lizenzen zurückbekommen, die in einem früheren Jahr den Gewerbeertrag erhöht haben (R 7.1 Abs. 1 GewStR).",
  besondereSpenden: "Es gibt Spenden in das Vermögen einer Stiftung, oder aus einem früheren Jahr sind Spenden übrig, die noch nicht abgezogen sind (§ 9 Nr. 5 Satz 8 und 9 GewStG).",
} as const;
export type GewstAusschluss = keyof typeof GEWST_AUSSCHLUESSE;

export const GEWST_NICHT_UNTERSTUETZT: readonly string[] = [
  "Entscheiden, ob du Freiberufler bist oder ein Gewerbe hast. Das entscheidet das Finanzamt",
  "Betriebe mit Bilanz. Der Gewinn kommt immer aus der EÜR",
  "KG, OHG, GmbH & Co. KG und andere Personengesellschaften außer der GbR",
  "Spenden einer GbR",
  "Alte Verluste einer GbR, wenn seit dem Verlust jemand kam, ging oder die Anteile sich geändert haben (§ 10a Satz 4 und 5 GewStG)",
  "Mitgliedsbeiträge als Kürzung und Spenden über 20 % des Gewinns",
  "Kurz gemietete Fahrzeuge, wenn Zinsen, Mieten und Lizenzen damit über den Freibetrag kommen können",
  "Hebesatz nachsehen. Ihn nennt die Gemeinde",
  "Vorauszahlungen für das nächste Jahr, Zinsen und Zuschläge",
  "Lizenzen, die in der Buchungsdatei unter anderen Kosten stehen und die du nicht angibst",
];

/** null: Betrag aus der Buchungsdatei */
export interface Finanzierungskosten {
  schuldzinsen: Cent | null;
  mieteGeraete: Cent | null;
  mieteRaeume: Cent | null;
  lizenzen: Cent;
  /** kurz gemietet, voller Betrag. Zählt nicht mit, bricht aber ab, wenn er wichtig sein kann */
  mietfahrzeuge: Cent;
  /** Pflicht, wenn ein Betrag unter dem in der Buchungsdatei liegt */
  begruendung: string | null;
}

export interface Spende {
  an: string;
  betrag: Cent;
}

export interface Gewerbesteuerangaben {
  jahr: number;
  /** Name wie in der Buchungsdatei */
  betrieb: string;
  gemeinde: string;
  hebesatz: number;
  finanzierung: Finanzierungskosten;
  spenden: Spende[];
  /** Gesondert festgestellt zum Ende des Vorjahres */
  verlustvortrag: Cent;
  /** Nur GbR mit Verlustvortrag: seit dem Verlust dieselben Beteiligten mit denselben Anteilen. null: nicht angegeben */
  gleicheBeteiligteSeitVerlust: boolean | null;
  vomFinanzamtVerlangt: boolean;
  vorauszahlungen: Cent;
}
