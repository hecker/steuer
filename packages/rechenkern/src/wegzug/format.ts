import type { Anteilsbruch } from "../einkommensteuer/freibetrag.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";

export const WEGZUG_FORMAT = "steuern-wegzug/1";

/** Jede Frage muss mit true oder false beantwortet sein. true bricht ab. */
export const WEGZUG_AUSSCHLUESSE = {
  wohnungBleibt: "Du behältst in Deutschland eine Wohnung oder ein Zimmer, das du jederzeit nutzen kannst, auch bei Partner oder Familie, oder du bist weiter lange am Stück hier (§§ 8 und 9 AO). Dann endet deine Steuerpflicht in Deutschland vielleicht nicht. Die Wegzugsteuer kann trotzdem anfallen, das hängt vom Abkommen mit dem anderen Staat ab (§ 6 Abs. 1 Satz 1 Nr. 3 AStG).",
  schonImAusland: "Du hattest schon vor dem Umzug auch im Ausland eine Wohnung. Dann kann die Steuer schon früher entstanden sein, oder ein Abkommen kann sie ausschließen (BMF-Schreiben vom 15.12.2026, Tz. 6.1.4.3 und 6.1.7).",
  oeffentlicherDienst: "Du ziehst für den deutschen Staat ins Ausland, z. B. als Diplomat. Dann kann deine Steuerpflicht hier weitergehen (§ 1 Abs. 2 EStG).",
  schenkung: "Du verschenkst oder vererbst Anteile an jemanden, der nicht in Deutschland wohnt, oder hast das rund um den Umzug vor. Das löst die Steuer auch ohne eigenen Umzug aus (§ 6 Abs. 1 Satz 1 Nr. 2 AStG).",
  betriebsvermoegen: "Anteile gehören zu einem Betrieb, auch im Ausland, oder du legst sie rund um den Umzug in einen ein.",
  andereRechte: "Du hast Optionen, Genussrechte, ein Wandeldarlehen oder andere Rechte auf Anteile, oder Anteile an einer Genossenschaft.",
  ueberAndere: "Du hältst Anteile über einen Treuhänder, eine GbR, eine KG oder eine Stiftung. Anteile, die deiner Holding-GmbH gehören, sind damit nicht gemeint: Dann zählt dein Anteil an der Holding.",
  fonds: "Du hast Fonds oder ETFs privat, und einer davon hat mindestens 500.000 € gekostet, oder dir gehörte in den letzten fünf Jahren mindestens 1 % davon, oder es ist ein Spezialfonds. Dafür gibt es eine eigene Wegzugsteuer (§ 19 Abs. 3 und § 49 Abs. 5 InvStG).",
  zuzugSteuer: "Als du nach Deutschland gezogen bist, hat der andere Staat den Wertzuwachs der Anteile besteuert. Dann kann ein anderer Kaufpreis gelten (§ 17 Abs. 2 Satz 3 EStG).",
  gemischteKaeufe: "Anteile an derselben Firma kamen zu verschiedenen Preisen zu dir, und ein Teil davon ist heute weniger wert als bezahlt. Gewinn und Verlust werden dann nicht verrechnet (BMF-Schreiben vom 15.12.2026, Tz. 6.1.4).",
  betriebEingebracht: "Du hast in den letzten sieben Jahren einen Betrieb, einen Teil davon oder einen Anteil an einer GbR oder KG ohne Steuer in eine GmbH eingebracht. Der Umzug kann dann weitere Steuer auslösen (§ 22 Abs. 1 UmwStG).",
  firmaZiehtMit: "Auch die Firma verlegt ihren Sitz laut Gesellschaftsvertrag ins Ausland, oder sie wird rund um den Umzug aufgelöst oder umgewandelt (§ 17 Abs. 4 und 5 EStG).",
} as const;
export type WegzugAusschluss = keyof typeof WEGZUG_AUSSCHLUESSE;

export const WEGZUG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Den Wert deiner Anteile schätzen. Du trägst ihn selbst ein, am besten aus einem Gutachten",
  "Entscheiden, in welchem Staat du nach einem Abkommen wohnst und welcher Staat besteuern darf. Das Programm nennt nur, wo das Abkommen steht",
  "Entscheiden, wo nach dem Umzug der Ort der Geschäftsleitung deiner Firma liegt",
  "Steuern im neuen Land und die Anrechnung von Steuer, hier oder dort",
  "Kirchensteuer, Ermäßigungen wie Handwerkerkosten oder Gewerbesteuer, und Kinderfreibeträge",
  "Verkauf, Schenkung und hohe Ausschüttungen nach dem Umzug. Das Programm nennt nur die Grenze und die Pflicht, sie zu melden",
  "Zinsen, wenn du auf Raten verzichtest und dann doch nicht zurückkommst",
  "Steuer auf deutsche Einkünfte nach dem Umzug, auch die erweiterte nach § 2 AStG, und Erbschaft- und Schenkungsteuer",
  "Umzüge vor 2025",
];

export const SITZE = ["inland", "ausland"] as const;
/** Führst du das Tagesgeschäft der Firma? */
export const LEITUNGEN = ["allein", "mit-anderen", "nicht"] as const;

/** Beide Tage zählen mit */
export interface Wohnzeit {
  von: Tag;
  bis: Tag;
}

export interface Vorbesitzer {
  name: string;
  wohnzeiten: Wohnzeit[];
  rueckkehrregelGenutzt: boolean;
}

export interface Wegzuganteil {
  gesellschaft: string;
  sitz: (typeof SITZE)[number];
  leitung: (typeof LEITUNGEN)[number];
  /** Am Tag des Umzugs. Aus Nennbetrag und Stammkapital abgerundet, damit 0,9999999 % nie als 1 % zählt */
  anteil: Prozent;
  /** Derselbe Anteil genau, für den Freibetrag */
  bruch: Anteilsbruch;
  /** Als Prozentzahl eingetragen, also vielleicht gerundet */
  ausProzent: boolean;
  /** Höchster direkter und indirekter Anteil in den letzten fünf Jahren */
  hoechsterAnteil: Prozent;
  ausEinbringung: boolean;
  anschaffungskosten: Cent;
  /** Eigener Wert am Tag des Umzugs. null: unbekannt, dann wird kein Gewinn gerechnet */
  wert: Cent | null;
  wertGrundlage: string | null;
  /** Geschenkt oder geerbt: alle Vorbesitzer bis zum letzten Kauf */
  vorbesitzer: Vorbesitzer[];
}

export interface Wegzugeinkommen {
  /** Zu versteuerndes Einkommen des Umzugsjahres ohne den Gewinn aus den Anteilen */
  zuVersteuern: Cent;
  /** Einkünfte nach dem Umzug, die Deutschland nicht besteuert. Sie erhöhen nur den Steuersatz */
  auslandNachUmzug: Cent;
  splitting: boolean;
}

export interface Wegzugdatei {
  name: string;
  /** Letzter Tag mit Wohnung oder gewöhnlichem Aufenthalt in Deutschland */
  letzterTag: Tag;
  land: string;
  wohnzeiten: Wohnzeit[];
  rueckkehrregelGenutzt: boolean;
  einkommen: Wegzugeinkommen | null;
  anteile: Wegzuganteil[];
  /** Geplanter Tag der Rückkehr */
  rueckkehr: Tag | null;
  /** Tag, an dem der Steuerbescheid bekannt gegeben ist, oder eine Annahme */
  bescheid: Tag | null;
}
