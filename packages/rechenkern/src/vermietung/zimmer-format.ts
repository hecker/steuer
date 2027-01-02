/** Der Abschnitt „zimmer“ der Vermietungsdatei: einzelne Zimmer in der Wohnung, in der du selbst wohnst, zur Miete oder im Eigentum */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Moebel } from "./ferienwohnung-format.ts";
import type { Zuordnung } from "./format.ts";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const ZIMMER_AUSSCHLUESSE = {
  angehoerige: "Das Zimmer geht an Partner, Angehörige oder Freunde, oder die Miete ist niedriger als für Fremde.",
  gemeinsamVermietet: "Noch jemand vermietet das Zimmer mit dir, oder in einer gemieteten Wohnung steht noch jemand im Mietvertrag, z. B. eine Mitbewohnerin. Ein Paar mit gemeinsamer Steuererklärung, das zusammen vermietet, nimmt stattdessen die Datei für mehrere Objekte und trägt dort beide ein.",
  anderes: "In derselben Wohnung oder im selben Haus vermietest du noch etwas anderes, z. B. eine zweite Wohnung, oder zeitweise die ganze Wohnung.",
  geaendert: "Zwischen dem ersten und dem letzten Tag der Vermietung haben sich die Flächen geändert, z. B. erst ein Zimmer vermietet, dann zwei.",
  arbeitszimmer: "Im vermieteten Zimmer arbeitest du auch, oder du ziehst es als Arbeitszimmer ab.",
  zwischendurch: "Zwischen zwei Mietern hast du das Zimmer selbst genutzt, oder es stand leer, und du hast niemanden gesucht.",
  hotelaehnlich: "Du bietest so viele Zimmer oder Leistungen an, dass du dafür eine Organisation wie ein Hotel oder eine Pension brauchst.",
  moebelPrivat: "Möbel oder Geräte, die noch abgeschrieben werden, hast du vorher privat genutzt, geschenkt bekommen, verkauft oder danach privat behalten.",
} as const;
export type ZimmerAusschluss = keyof typeof ZIMMER_AUSSCHLUESSE;
/** Steht „ferienwohnung“ in der Datei, fragt schon dieser Abschnitt danach. */
export const NUR_FESTE_MIETER: ReadonlySet<string> = new Set<ZimmerAusschluss>(["zwischendurch", "hotelaehnlich", "moebelPrivat"]);

export const ZIMMER_WOHNUNG = ["eigentum", "gemietet"] as const;
/** Nur für Mieter oder Gäste, nur für das Zimmer, für Küche, Bad und Flur, für die ganze Wohnung */
export const ZIMMER_ZUORDNUNGEN = { mieter: "vermietet", zimmer: "wohnung", gemeinschaft: "gemeinschaft", wohnung: "gemeinsam" } as const satisfies Record<string, Zuordnung>;
export const GEMIETET_KOSTEN = ["wohnungsmiete", "sonstige"] as const;

/** Was eine Mieterin bei ihrer Wohnung nie eintragen muss */
export const NUR_EIGENTUM: ReadonlySet<string> = new Set(["miteigentum", "unentgeltlich", "niessbrauch", "denkmal", "sonderabschreibung", "andereNutzungsdauer"]);

/** Danach fragt der Abschnitt „zimmer“ selbst. Diese allgemeinen Fragen dürfen fehlen. */
export const ZIMMER_FRAGT_SELBST: ReadonlySet<string> = new Set(["zimmer", "ferienwohnung", "befristet", "selbstGenutzt", "endeImJahr", "einrichtung"]);

/** Tage mit gleich vielen Menschen in der Wohnung. Tage ohne Mieter stehen nicht in der Liste. */
export interface Belegung {
  tage: number;
  /** Mieter oder Gäste */
  mieter: number;
  /** Alle, die dort wohnen und nicht mieten */
  bewohner: number;
}

export interface Zimmer {
  wohnung: (typeof ZIMMER_WOHNUNG)[number];
  /** Zeit der Vermietung in diesem Jahr, mit Leerstand zwischen zwei Mietern */
  von: Tag;
  bis: Tag;
  /** Küche, Bad, Flur und andere Räume, die alle nutzen, in Hundertstel Quadratmetern */
  gemeinsam: number;
  belegung: Belegung[];
  voruebergehend: boolean;
  /** Nur bei festen Mietern. Bei Gästen stehen sie unter „ferienwohnung“. */
  moebel: Moebel[];
}
