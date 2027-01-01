/** Die Schenkungsdatei: eine Schenkung oder ein Erbfall, aus Sicht einer Person, die etwas bekommt. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Adoption } from "./adoption.ts";
import type { Ausland } from "./ausland.ts";
import type { Abzugszeile, ErwerbAls, Vermoegenszeile } from "./erklaerung.ts";
import { FIRMENANTEIL_NICHT_UNTERSTUETZT, type Firmenanteil } from "./firmenanteil-format.ts";
import type { Versorgung } from "./versorgung.ts";
import type { Gegenstaende, GeschenkBefreiung, Pflege, Zugewinn } from "./befreiung-format.ts";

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
  immobilie: "Zum Erwerb gehört eine Immobilie, die weder unter „immobilien“ noch unter „ausland“ steht, z. B. mit Erbbaurecht, oder das Geld ist für den Kauf oder Bau einer bestimmten Immobilie oder für deren Kredit bestimmt.",
  betrieb: "Zum Erwerb gehören ein Betrieb, ein Anteil an einer Personengesellschaft, Aktien einer nicht börsennotierten AG, Land- und Forstwirtschaft oder Anteile an mehr als einer GmbH, oder zu einem früheren Erwerb gehörte Firmenvermögen. Ein Anteil an genau einer GmbH oder UG geht über den Abschnitt „firmenanteil“.",
  nutzungsrecht: "Jemand behält oder bekommt ein Nutzungsrecht oder eine Rente, die weder bei einer Immobilie unter „nutzungsrecht“ noch unter „versorgung“ steht, z. B. Nießbrauch an Aktien, ein befristetes Recht oder eines, das nach dem Tod auf jemand anderen übergeht. Oder der Erwerb besteht aus einem solchen Recht oder dem Verzicht darauf.",
  steuerUebernommen: "Der Schenker oder jemand anderes übernimmt die Steuer, und „steuerUebernahme“ steht nicht auf true, oder er übernimmt nur einen Teil.",
  auslandOhneInland: "Weder der Schenker oder Verstorbene noch der Empfänger wohnt in Deutschland.",
  auslandssteuer: "Ein anderer Staat verlangt für denselben Erwerb ebenfalls Steuer, und sie steht nicht unter „ausland“. Oder der Schenker oder Verstorbene wohnte in Dänemark, Frankreich, Griechenland, der Schweiz oder den USA oder war dort Staatsbürger, und der Abschnitt „ausland“ fehlt.",
  nacherbe: "Es geht um eine Vor- oder Nacherbschaft oder um eine Familienstiftung.",
  schenkerUnklar: "Es ist unklar, wer der Schenker ist, z. B. weil Geld auf Wunsch von jemandem weitergegeben wurde oder von einer Firma kommt.",
} as const;
export type SchenkungAusschluss = keyof typeof SCHENKUNG_AUSSCHLUESSE;

export interface Erwerbsposten { was: string; betrag: Cent }

/** Wozu ein Abzug gehört. Mit einer Immobilie oder einem Firmenanteil hängt davon ab, ob er gekürzt wird (§ 10 Abs. 6a ErbStG). */
export const ABZUG_ARTEN = {
  kosten: "Notar, Grundbuch, Handelsregister und Steuererklärung bei einer Schenkung",
  allgemein: "gehört zu keinem einzelnen Gegenstand, z. B. Vermächtnis in Geld, Pflichtteil oder Steuerschulden des Verstorbenen",
  position: "gehört zu etwas unter „positionen“, z. B. der Kredit für ein Auto",
} as const;
export type AbzugArt = keyof typeof ABZUG_ARTEN;
export interface Abzug extends Erwerbsposten {
  art: AbzugArt;
  /** Nur mit `erklaerung` */
  formular: Abzugszeile | null;
}

export const WERT_LAUT = { bescheid: "Bescheid", gutachten: "Gutachten", kaufpreis: "Kaufpreis", erwartet: "eigener Erwartung" } as const;
export type WertLaut = keyof typeof WERT_LAUT;

/** Hundertstel Quadratmeter */
export type Flaeche = number;

export interface Berechtigter { geburtstag: Tag; geschlecht: "mann" | "frau" }

/** Nießbrauch oder Wohnrecht auf Lebenszeit, das `an` dulden muss. Beträge für die ganze Immobilie und ein Jahr. */
export interface Nutzungsrecht {
  art: "niessbrauch" | "wohnrecht";
  ertrag: Cent;
  kosten: Cent;
  /** Fläche, für die das Recht gilt */
  flaeche: Flaeche | null;
  berechtigte: Berechtigter[];
  /** Nur bei zwei Berechtigten */
  endet: "erster-tod" | "letzter-tod" | null;
  /** Das Recht hat den Wert der Immobilie schon gesenkt (§ 10 Abs. 6b ErbStG) */
  imWertEnthalten: boolean;
}

export interface Familienheim {
  /** Wohnfläche der Wohnung, die selbst bewohnt wird */
  flaeche: Flaeche;
  /** Im Erbfall: Tag des Einzugs, null solange er noch aussteht. Bei einer Schenkung immer null */
  einzugAm: Tag | null;
  /** Der Verstorbene konnte aus zwingenden Gründen nicht mehr dort wohnen */
  pflege: boolean;
}

export interface Immobilie {
  was: string;
  /** Wert der ganzen Immobilie */
  wert: Cent;
  wertLaut: WertLaut;
  anteil: { zaehler: number; nenner: number };
  /** null bei einem unbebauten Grundstück */
  flaechen: { gesamt: Flaeche; vermietet: Flaeche } | null;
  familienheim: Familienheim | null;
  /** Nur der Teil, den `an` übernimmt */
  schulden: Erwerbsposten[];
  nutzungsrecht: Nutzungsrecht | null;
  /** Kaufvertrag des Schenkers oder Verstorbenen, null wenn nicht gekauft oder unbekannt */
  gekauftAm: Tag | null;
}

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
  /** `formular` nur mit `erklaerung` */
  positionen: (Erwerbsposten & { steuerfrei: GeschenkBefreiung | null; formular: Vermoegenszeile | null })[];
  /** Mit diesem Abschnitt nennt das Ergebnis die Zeilen der amtlichen Erklärung */
  erklaerung: ErwerbAls | null;
  adoption: Adoption | null;
  gegenstaende: Gegenstaende | null;
  pflege: Pflege | null;
  /** Nur im Erbfall für den Ehepartner */
  zugewinn: Zugewinn | null;
  /** Der Schenker zahlt die ganze Steuer, oder er oder der Verstorbene hat sie einem anderen auferlegt (§ 10 Abs. 2 ErbStG) */
  steuerUebernahme: boolean;
  /** Anteil an einer GmbH oder UG, sonst null */
  firmenanteil: Firmenanteil | null;
  immobilien: Immobilie[];
  /** Immobilien und anderes im Ausland, mit der Steuer dort */
  ausland: Ausland | null;
  abzuege: Abzug[];
  /** nur im Erbfall */
  erbfallkosten: { nachgewiesen: Cent; pauschale: Cent } | null;
  /** Kind unter 27 im Erbfall */
  geburtstag: Tag | null;
  /** Ehepartner oder Kind im Erbfall, null ohne Versorgung */
  versorgung: Versorgung | null;
  fruehere: FruehererErwerb[];
}

/** Erkennt das Programm nicht immer selbst */
export const SCHENKUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Andere Steuerbefreiungen nach § 13 ErbStG, z. B. für Kunst und Denkmäler, den Erlass von Schulden, weitergegebenes Pflegegeld, arme und kranke Eltern, Geschenke, die an die Eltern zurückfallen, und Spenden. Die Steuer ist dann zu hoch gerechnet",
  "Hausrat, andere Gegenstände oder Pflege, wenn dafür schon einmal etwas von derselben Person steuerfrei war",
  "Zugewinnausgleich, wenn die Ehe anders endet als durch Tod, der Überlebende nichts erbt oder ausschlägt, sich das Paar größere Geschenke gemacht hat oder einer Vermögen verschenkt oder verschwendet hat",
  "Zugewinnausgleich zusammen mit dem Freibetrag für Pflege",
  "Firmenanteil zusammen mit Immobilien und Steuer im Ausland",
  "Nachsteuer für einen Firmenanteil, wenn jemand anderes die Steuer übernommen hat, und in Steuerklasse II und III meist auch zusammen mit dem Freibetrag für Pflege",
  "Übernommene Steuer, wenn es in den zehn Jahren davor weitere Geschenke gab oder nur ein Teil übernommen wird",
  "Renten für Hinterbliebene, die selbst steuerpflichtig sind, mehr als vier Monate nach dem Todesmonat beginnen oder deren Höhe sich sicher ändert, und Waisenrente auf Lebenszeit",
  "Ausländische Steuer zusammen mit Zugewinnausgleich, Pflegefreibetrag oder übernommener Steuer, und ausländische Steuer auf Konten, Wertpapiere, Gegenstände und Anteile an Gesellschaften, wenn der Schenker oder Verstorbene in Deutschland wohnte. Steuer aus Frankreich auf Gegenstände und auf Gesellschaften mit Immobilien dort kann anrechenbar sein",
  "Immobilien im Ausland als Familienheim, mit Nießbrauch oder nur zum Teil vermietet, und Fälle mit Wohnsitz in mehreren Staaten",
  "Ermäßigung, wenn dasselbe Vermögen in der Familie in zehn Jahren zweimal vererbt wird (§ 27 ErbStG)",
  "Adoption vor 1977, durch ein Gericht im Ausland oder in der DDR, mehrere oder aufgehobene Adoptionen und der Ehepartner von jemandem, der einen Erwachsenen adoptiert hat",
  "Ermittlung von Werten: Kurse, Gutachten und Werte von Gegenständen und Immobilien trägst du selbst ein",
  "Familienheim, wenn es mehr als eines ist, der Einzug länger als sechs Monate dauert, auch aus zwingenden Gründen, der Verstorbene ohne zwingenden Grund ausgezogen war oder jemand ein Nutzungsrecht daran hat",
  "Immobilien, die beim Teilen des Erbes oder wegen Testament oder Vertrag an jemand anderen gehen",
  "Immobilien mit Schulden und Nutzungsrechten, die zusammen so hoch sind wie ihr Wert oder höher",
  "Nießbrauch oder Wohnrecht nur an einem Teil des Hauses, wenn das Haus zugleich vermietet ist oder der Jahreswert über der Grenze für diesen Teil liegt",
  "Schulden, die der Schenker weiter bezahlt oder die erst nach seinem Tod übergehen, und versprochene Pflege. Sie mindern die Steuer heute nicht",
  "Familienheim unter Eheleuten, wenn nur ein Kredit abbezahlt oder ein Umbau bezahlt wird",
  "Einkommensteuer und Grunderwerbsteuer bei der Übertragung. Das Programm weist nur darauf hin",
  "Wer was erbt, Testament, Pflichtteil und Erbvertrag",
  "Schenkungen, die zurückgefordert oder zurückgegeben wurden",
  ...FIRMENANTEIL_NICHT_UNTERSTUETZT,
  "Eine fertige Steuererklärung. Mit dem Abschnitt „erklaerung“ nennt das Programm die Zeilen und Beträge, ausfüllen und abgeben musst du selbst. Nicht dabei sind die Zeilen der Anlagen zu Familienheim, vermieteten Wohnungen und Bedarfswerten. Mit einem Firmenanteil bricht der Abschnitt ab",
];
