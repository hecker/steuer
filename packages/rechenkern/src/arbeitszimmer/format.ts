import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const ZIMMER_ABZUG = ["jahrespauschale", "kosten"] as const;
export type Abzugsart = (typeof ZIMMER_ABZUG)[number];

/** Kosten der Wohnung. „renovierung“ und „ausstattung“ betreffen nur das Zimmer selbst und zählen ganz, alles andere nach Fläche. */
export const RAUMKOSTEN = ["miete", "energie", "reinigung", "hauskosten", "zinsen", "reparatur", "renovierung", "ausstattung"] as const;
export type Raumkostenart = (typeof RAUMKOSTEN)[number];
export const NUR_ZIMMER: ReadonlySet<Raumkostenart> = new Set(["renovierung", "ausstattung"]);
/** Hängen am Verbrauch, nicht am Haus: Wer sie trägt, darf sie abziehen, auch wenn Vertrag oder Haus noch anderen gehören (BMF-Schreiben vom 15.08.2023, Rn. 19). */
export const NACH_VERBRAUCH: ReadonlySet<Raumkostenart> = new Set(["energie", "reinigung"]);

/** Wer neben dir im Mietvertrag steht. Nur bei zwei Mietern, die zusammenleben, trägt die Quelle den Abzug (BMF-Schreiben vom 15.08.2023, Rn. 19). */
export const MITMIETER = ["ehepartner", "partner", "andere"] as const;
export type Mitmieter = (typeof MITMIETER)[number];

/** Fälle, in denen es kein Arbeitszimmer ist oder eigene Regeln gelten. Jede Frage braucht ein Ja oder Nein, „ja“ bricht ab. */
export const ARBEITSZIMMER_AUSSCHLUESSE = {
  auchPrivat: "Nutzt du den Raum auch privat, zu 10 % oder mehr, oder ist es nur ein Platz in einem anderen Raum? Beispiele: Schreibtisch im Schlafzimmer, Arbeitsecke im Wohnzimmer, Raum mit Gästebett, Flur. Das ist kein Arbeitszimmer. Dafür gibt es nur die Tagespauschale (Art „homeoffice“)",
  mittelpunktWoanders: "Machst du das, was deine Arbeit im Kern ausmacht, in der eingetragenen Zeit vor allem woanders, z. B. beim Kunden oder im Außendienst? Es zählt deine ganze Arbeit, auch eine Anstellung. Dann ist das Zimmer nicht der Mittelpunkt, und es gibt nur die Tagespauschale",
  keinBuero: "Ist es Praxis mit Publikumsverkehr, Laden, Werkstatt, Studio oder Lager, oder liegt es nicht in deiner Wohnung oder deinem Haus? Für solche Räume gelten die Grenzen des Arbeitszimmers nicht. Gemietete Räume außerhalb der Wohnung gehören in die Kategorie „miete“",
  zweitwohnung: "Liegt das Zimmer in einer zweiten Wohnung am Arbeitsort, deren Kosten du schon als doppelte Haushaltsführung abziehst?",
  ersatz: "Bekommst du für das Zimmer Geld, z. B. Miete oder einen Zuschuss von Auftraggeber, Arbeitgeber oder eigener GmbH, oder hast du es untervermietet?",
} as const;
/** Nur bei den tatsächlichen Kosten. Die Jahrespauschale gilt je Person, auch wenn sich zwei das Zimmer teilen (BMF-Schreiben vom 15.08.2023, Rn. 20). */
export const ARBEITSZIMMER_KOSTEN_AUSSCHLUESSE = {
  weitereNutzer: "Arbeitet noch jemand in dem Zimmer, z. B. dein Partner? Dann zählt nur dein Anteil an Nutzung und Kosten. Die Jahrespauschale kann dagegen jede Person für sich abziehen, die dort ihren Mittelpunkt hat",
  nebenraum: "Liegt das Zimmer im Keller oder unter dem Dach außerhalb der Wohnfläche, oder sind es mehrere Räume zugleich? Dann passt die Teilung nach Wohnfläche nicht",
} as const;

export interface Gebaeude {
  /** Kaufpreis oder Baukosten der ganzen Wohnung mit Nebenkosten, ohne Grund und Boden */
  kosten: Cent;
  fertigstellungsjahr: number;
  /** Übergang beim Kauf oder Tag der Fertigstellung */
  uebergang: Tag;
}

export interface Arbeitsraum {
  id: string;
  text: string;
  /** Zeitraum, in dem das Zimmer der Mittelpunkt der ganzen Arbeit ist. Er darf vor diesem Jahr beginnen. */
  von: Tag;
  bis: Tag | null;
  wohnen: "miete" | "eigentum";
  /** Hundertstel Quadratmeter. null: nicht angegeben */
  flaeche: number | null;
  wohnflaeche: number | null;
  /** Mietvertrag läuft nur auf dich oder die Wohnung gehört dir allein. null: nicht angegeben */
  allein: boolean | null;
  /** nur bei Miete und „allein“: false. „ehepartner“ ist auch eine eingetragene Lebenspartnerschaft, „andere“ sind weitere Personen oder ein Vertrag ohne dich. null: nicht angegeben */
  mitmieter: Mitmieter | null;
  /** nur bei „partner“: Du trägst mindestens die Hälfte der Miete. Unter Eheleuten gilt die Hälfte ohne Nachweis als selbst getragen, hier nicht. */
  mieteZurHaelfte: boolean | null;
  /** nur bei Eigentum: Wert des Zimmers mit Anteil am Boden, nötig ab mehr als 30 m² */
  wert: Cent | null;
  /** nur bei Eigentum: Das Zimmer stand nie im Betriebsvermögen. */
  nieBetriebsvermoegen: boolean | null;
  gebaeude: Gebaeude | null;
}

export interface Arbeitszimmer {
  /** gilt für das ganze Jahr und alle Räume */
  abzug: Abzugsart;
  /** nur bei Kosten: Auch für frühere Jahre, zu denen eine Buchung gehört, galten die tatsächlichen Kosten. */
  vorjahrMitKosten: boolean;
  /** Das Zimmer dient auch einer anderen Tätigkeit, z. B. einer Anstellung. */
  auchAndereTaetigkeit: boolean;
  raeume: readonly Arbeitsraum[];
}

/** Steht bei einer Ausgabe der Kategorie „arbeitszimmer“ */
export interface Raumkosten {
  raum: string;
  kosten: Raumkostenart;
  /** Zeitraum, für den bezahlt wurde. null bei „renovierung“ und „ausstattung“ */
  zeitraum: Zeitspanne | null;
}

export interface Zeitspanne { von: Tag; bis: Tag }

export const ARBEITSZIMMER_NICHT_UNTERSTUETZT: readonly string[] = [
  "Häusliches Arbeitszimmer, das sich mehrere Personen teilen, im Keller oder in mehreren Räumen zugleich: nur die Jahrespauschale, nicht die tatsächlichen Kosten",
  "Häusliches Arbeitszimmer, die Miete: Wohngemeinschaft, Mietvertrag ohne dich oder noch mit anderen als deinem Partner, oder ihr seid nicht verheiratet und du trägst weniger als die Hälfte",
  "Häusliches Arbeitszimmer in einem Haus oder einer Wohnung, die dir nicht allein gehört: Zinsen, Grundsteuer, Reparaturen und Abschreibung",
  "Häusliches Arbeitszimmer im eigenen Haus, ab 2026: alle Kosten außer Strom, Heizung, Wasser und Reinigung",
  "Häusliches Arbeitszimmer im eigenen Haus, das zum Betriebsvermögen gehört oder größer als 30 m² und mehr als 40.000 € wert ist",
  "Häusliches Arbeitszimmer: Möbel, Lampen und andere Ausstattung des Zimmers über 800 € netto, Kosten vor dem Beginn der Tätigkeit, Aufteilung auf mehrere Tätigkeiten",
];
