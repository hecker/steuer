/** Der Abschnitt „zimmer“ der Vermietungsdatei: einzelne Zimmer in der Wohnung, in der du selbst wohnst, zur Miete oder im Eigentum */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Moebel } from "./ferienwohnung-format.ts";
import type { Zuordnung } from "./format.ts";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const ZIMMER_AUSSCHLUESSE = {
  angehoerige: "Das Zimmer geht an Partner, Angehörige oder Freunde, oder die Miete ist niedriger als für Fremde.",
  gemeinsamVermietet: "Andere vermieten mit dir, z. B. dein Ehepartner oder eine Mitbewohnerin, die auch im Mietvertrag der Wohnung steht.",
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

export interface Zimmer {
  wohnung: (typeof ZIMMER_WOHNUNG)[number];
  /** Zeit der Vermietung in diesem Jahr, mit Leerstand zwischen zwei Mietern */
  von: Tag;
  bis: Tag;
  /** Küche, Bad, Flur und andere Räume, die alle nutzen, in Hundertstel Quadratmetern */
  gemeinsam: number;
  /** Personen mal Tage in der Zeit der Vermietung */
  tage: { bewohner: number; mieter: number };
  voruebergehend: boolean;
  /** Nur bei festen Mietern. Bei Gästen stehen sie unter „ferienwohnung“. */
  moebel: Moebel[];
}
