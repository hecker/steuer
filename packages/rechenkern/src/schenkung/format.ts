/** Die Schenkungsdatei: eine Schenkung oder ein Erbfall, aus Sicht einer Person, die etwas bekommt. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { FIRMENANTEIL_NICHT_UNTERSTUETZT, type Firmenanteil } from "./firmenanteil-format.ts";

export const SCHENKUNG_FORMAT = "steuern-schenkung/1";

/** Was der Empfänger für den Schenker oder Verstorbenen ist. Davon hängen Steuerklasse und Freibetrag ab (§§ 15, 16 ErbStG). */
export const VERHAELTNISSE = {
  ehepartner: "Ehe- oder Lebenspartner",
  kind: "Kind, Stief- oder Adoptivkind",
  enkel: "Enkel, auch Stief- oder Adoptivkind eines Kindes oder Stiefkindes",
  "enkel-elternteil-verstorben": "Enkel, dessen Elternteil (das Kind oder Stiefkind des Schenkers oder Verstorbenen) nicht mehr lebt",
  urenkel: "Urenkel oder weiterer Nachkomme, auch als Stief- oder Adoptivkind",
  "eltern-grosseltern": "Elternteil oder Großelternteil",
  geschwister: "Bruder oder Schwester",
  "nichte-neffe": "Nichte oder Neffe, also Kind, Stief- oder Adoptivkind von Bruder oder Schwester",
  stiefelternteil: "Stiefelternteil",
  schwiegerkind: "Schwiegerkind, auch Ehepartner eines Stiefkindes",
  schwiegereltern: "Schwiegervater oder Schwiegermutter",
  "frueherer-ehepartner": "geschiedener Ehepartner",
  sonstige: "alle anderen, z. B. Großnichte, Großneffe, Cousin, Partner ohne Trauschein, Freunde",
} as const;
export type Verhaeltnis = keyof typeof VERHAELTNISSE;
export type Steuerklasse = 1 | 2 | 3;

/** `deutscher-notar` gilt nur bei Schenkungen, `testament-eroeffnet` nur im Erbfall: § 30 Abs. 3 ErbStG verlangt dort eine eröffnete Verfügung von Todes wegen. */
export const URKUNDEN = ["keine", "deutscher-notar", "testament-eroeffnet", "ausland"] as const;
export type Urkunde = (typeof URKUNDEN)[number];

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const SCHENKUNG_AUSSCHLUESSE = {
  immobilie: "Zum Erwerb gehört ein Haus, eine Wohnung oder ein Grundstück, oder das Geld ist für den Kauf oder Bau einer bestimmten Immobilie bestimmt.",
  betrieb: "Zum Erwerb gehören ein Betrieb, ein Anteil an einer Personengesellschaft, Aktien einer nicht börsennotierten AG, Land- und Forstwirtschaft oder Anteile an mehr als einer GmbH, oder zu einem früheren Erwerb gehörte Firmenvermögen. Ein Anteil an genau einer GmbH oder UG geht über den Abschnitt „firmenanteil“.",
  nutzungsrecht: "Jemand behält oder bekommt ein Nutzungsrecht oder eine Rente, z. B. Nießbrauch oder Wohnrecht, oder der Erwerb besteht aus einem solchen Recht.",
  steuerUebernommen: "Der Schenker oder jemand anderes übernimmt die Steuer.",
  auslandOhneInland: "Weder der Schenker oder Verstorbene noch der Empfänger wohnt in Deutschland.",
  auslandssteuer: "Ein anderer Staat verlangt für denselben Erwerb ebenfalls Steuer, oder es gilt ein Abkommen zur Erbschaftsteuer, z. B. mit der Schweiz oder den USA.",
  nacherbe: "Es geht um eine Vor- oder Nacherbschaft oder um eine Familienstiftung.",
  schenkerUnklar: "Es ist unklar, wer der Schenker ist, z. B. weil Geld auf Wunsch von jemandem weitergegeben wurde oder von einer Firma kommt.",
} as const;
export type SchenkungAusschluss = keyof typeof SCHENKUNG_AUSSCHLUESSE;

export interface Erwerbsposten { was: string; betrag: Cent }

/** Wozu ein Abzug gehört. Mit einem Firmenanteil hängt davon ab, ob er gekürzt wird (§ 10 Abs. 6a ErbStG). */
export const ABZUG_ARTEN = {
  kosten: "Notar, Register und Steuererklärung bei einer Schenkung",
  allgemein: "gehört zu keinem einzelnen Gegenstand, z. B. Vermächtnis in Geld, Pflichtteil oder Steuerschulden des Verstorbenen",
  position: "gehört zu etwas unter „positionen“, z. B. der Kredit für ein Auto",
} as const;
export type AbzugArt = keyof typeof ABZUG_ARTEN;
export interface Abzug extends Erwerbsposten { art: AbzugArt }

/** Ein früherer Erwerb von derselben Person, mit dem Wert vor dem persönlichen Freibetrag */
export interface FruehererErwerb {
  am: Tag;
  wert: Cent;
  /** Steuer, die dafür zu zahlen war */
  steuer: Cent;
  /** null: Das Programm rechnet den verbrauchten Freibetrag selbst aus */
  freibetragVerbraucht: Cent | null;
}

export interface Schenkungsdatei {
  art: "schenkung" | "erbfall";
  von: string;
  an: string;
  /** Tag, an dem die Schenkung ausgeführt war, oder Todestag */
  am: Tag;
  /** Tag, an dem der Empfänger davon erfahren hat. Ein Schenker weiß es immer seit `am` */
  bekanntSeit: Tag;
  verhaeltnis: Verhaeltnis;
  urkunde: Urkunde;
  auslandsvermoegen: boolean;
  positionen: Erwerbsposten[];
  /** Anteil an einer GmbH oder UG, sonst null */
  firmenanteil: Firmenanteil | null;
  abzuege: Abzug[];
  /** nur im Erbfall */
  erbfallkosten: { nachgewiesen: Cent; pauschale: Cent } | null;
  /** Kind unter 27 im Erbfall */
  geburtstag: Tag | null;
  fruehere: FruehererErwerb[];
}

/** Erkennt das Programm nicht immer selbst */
export const SCHENKUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Steuerbefreiungen nach § 13 ErbStG, z. B. für Hausrat, übliche Gelegenheitsgeschenke, Pflege oder das Familienheim. Die Steuer ist dann zu hoch gerechnet",
  "Steuerfreier Zugewinnausgleich beim Tod des Ehepartners (§ 5 ErbStG). Die Steuer ist dann zu hoch gerechnet",
  "Ermäßigung, wenn dasselbe Vermögen in der Familie in zehn Jahren zweimal vererbt wird (§ 27 ErbStG)",
  "Adoption, die den Grad der Verwandtschaft ändert: Welches Verhältnis gilt, entscheidet das Programm nicht",
  "Ermittlung von Werten: Kurse, Gutachten und Werte von Gegenständen trägst du selbst ein",
  "Wer was erbt, Testament, Pflichtteil und Erbvertrag",
  "Schenkungen, die zurückgefordert oder zurückgegeben wurden",
  ...FIRMENANTEIL_NICHT_UNTERSTUETZT,
  "Die amtliche Steuererklärung. Das Finanzamt fordert sie an, wenn es sie braucht",
];
