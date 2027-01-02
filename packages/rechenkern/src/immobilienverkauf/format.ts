import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const IMMOBILIENVERKAUF_FORMAT = "steuern-immobilienverkauf/1";

/** Diese Fälle fragt die Datei ab. Trifft einer zu, bricht das Programm ab. */
export const IMMOBILIENVERKAUF_AUSSCHLUESSE = {
  zumVerkaufGebaut: "Du hast gebaut, geteilt oder gekauft, um gleich wieder zu verkaufen, z. B. mit Makler oder Vorvertrag schon während der Bauzeit. Das kann ein Gewerbe sein, auch bei einem einzigen Objekt.",
  modernisiertVorVerkauf: "Du hast vor dem Verkauf umfassend saniert, umgebaut oder erweitert, um besser zu verkaufen. Das kann ein Gewerbe sein.",
  baulandErschlossen: "Du hast Land in Bauplätze aufgeteilt und erschließen lassen oder einen Bebauungsplan betrieben. Das kann ein Gewerbe sein.",
  beruflich: "Du handelst beruflich mit Immobilien oder arbeitest hauptberuflich auf dem Bau, als Makler oder in der Architektur.",
  betriebsvermoegen: "Das Objekt oder ein Teil davon gehört beim Verkauf zu einem Betrieb oder wurde früher einmal aus dem Privatvermögen in einen Betrieb eingelegt.",
  gesellschaft: "Das Objekt gehört einer GbR oder anderen Gesellschaft, einer Erbengemeinschaft oder mehreren Personen, die keine gemeinsame Steuererklärung abgeben.",
  teilweiseBezahlt: "Bei einer Schenkung, Erbschaft oder Trennung hast du etwas bezahlt, Schulden übernommen oder Geschwister, Miterben oder den Partner ausgezahlt.",
  anteilSpaeter: "Dein Anteil kam in mehreren Schritten zusammen, z. B. erst eine Hälfte, später die zweite.",
  verbilligt: "Du verkaufst unter Wert an Angehörige, tauschst oder überträgst gegen Übernahme von Schulden, oder der Verkauf erfüllt einen Anspruch, z. B. auf Zugewinn. Für den Zugewinn gibt es den Befehl „zugewinn“.",
  raten: "Der Kaufpreis wird in verschiedenen Jahren gezahlt, als Rente, oder ein Teil hängt von einer Bedingung ab.",
  vorvertrag: "Vor dem Kaufvertrag gab es beim Kauf oder Verkauf einen bindenden Vorvertrag, ein bindendes Angebot oder ein Ankaufsrecht, oder der Vertrag war zuerst unwirksam.",
  staatlich: "Es gab eine Enteignung, eine Zwangsversteigerung deines Objekts, ein Umlegungsverfahren oder eine Rückgabe nach dem Vermögensgesetz.",
  erbbaurecht: "Es geht um ein Erbbaurecht oder ein Haus auf fremdem Grund.",
  nichtFertig: "Das Haus, ein Anbau oder ein Ausbau ist beim Verkauf noch nicht fertig.",
  grosseFlaeche: "Zu einem selbst bewohnten Haus gehört mehr Land als üblich, oder ein Teil davon ließe sich als eigener Bauplatz verkaufen.",
  zuschuesse: "Andere haben Kosten für Kauf oder Bau übernommen oder bezuschusst, außer Eigenheimzulage und Investitionszulage.",
  ausland: "Das Objekt liegt im Ausland, oder du wohnst beim Verkauf nicht in Deutschland.",
  verlusteAndererJahre: "Ein Verlust aus privaten Verkäufen eines anderen Jahres soll abgezogen werden.",
} as const;
export type ImmobilienverkaufAusschluss = keyof typeof IMMOBILIENVERKAUF_AUSSCHLUESSE;

export const IMMOBILIENVERKAUF_NICHT_UNTERSTUETZT: readonly string[] = [
  "Die Einkommensteuer selbst. Dieser Befehl nennt nur, welcher Betrag zu versteuern ist, die Steuer rechnet „est“ mit dieser Datei (2025 und 2026)",
  "Ob deine Verkäufe ein Gewerbe sind. Das Programm zählt nur mit und bricht ab vier Objekten in fünf Jahren ab, entscheiden muss ein Mensch",
  "Häusliches Arbeitszimmer von Selbständigen",
  "Aufteilung nach etwas anderem als der Fläche, z. B. bei einem Laden im Erdgeschoss mit viel höherem Wert",
  "Möbel, Einbauküche und anderes, was nicht zum Gebäude gehört",
  "Grunderwerbsteuer, Umsatzsteuer und Schenkungsteuer",
];

export const OBJEKTARTEN = ["haus", "wohnung", "grundstueck"] as const;
export type Objektart = (typeof OBJEKTARTEN)[number];

/** kauf: mit Vertrag. entnahme: aus dem eigenen Betrieb ins Privatvermögen, auch bei Betriebsaufgabe. */
export const ERWERBSARTEN = ["kauf", "entnahme"] as const;
export const UNENTGELTLICH = ["schenkung", "erbschaft"] as const;

export const VERKAUFSNUTZUNGEN = ["eigen", "kind", "arbeitszimmer", "arbeitszimmer-selbstaendig", "leer-vor-einzug", "leer-nach-auszug", "leer", "vermietet", "angehoerige"] as const;
export type Verkaufsnutzung = (typeof VERKAUFSNUTZUNGEN)[number];

export interface Nutzungszeit {
  /** Erster Tag. Die Zeit dauert bis zum Tag vor der nächsten. */
  ab: Tag;
  art: Verkaufsnutzung;
}

/** In hundertstel Quadratmetern */
export type Flaechenmass = number;

export interface Objektteil {
  name: string;
  flaeche: Flaechenmass;
  /** Alles, was bei Lohn, Vermietung oder anderen Überschusseinkünften schon abgezogen wurde */
  abschreibung: Cent;
  nutzung: Nutzungszeit[];
}

export interface Erwerb {
  art: (typeof ERWERBSARTEN)[number];
  /** Notarvertrag, bei einer Entnahme der Tag der Entnahme */
  vertragAm: Tag;
  /** Besitz, Nutzen und Lasten gehen über */
  uebergangAm: Tag;
  /** Kaufpreis oder Wert, mit dem die Entnahme angesetzt wurde */
  preis: Cent;
  nebenkosten: Cent;
  /** Bau, Ausbau, Anbau und andere nachträgliche Anschaffungs- und Herstellungskosten */
  baukosten: Cent;
  /** Nur wenn nach dem Erwerb neu gebaut wurde */
  fertigAm: Tag | null;
}

export interface Verkaufskosten {
  was: string;
  betrag: Cent;
  /** Betrifft nur diesen Teil, sonst nach Fläche */
  teil: string | null;
}

export interface Immobilienveraeusserung {
  vertragAm: Tag;
  uebergangAm: Tag;
  gezahltAm: Tag;
  preis: Cent;
  kosten: Verkaufskosten[];
}

export interface Verkaufsobjekt {
  objekt: string;
  art: Objektart;
  /** Anteil der Person, 1/1 bei Alleineigentum */
  anteil: { zaehler: number; nenner: number };
  erwerb: Erwerb;
  /** Geschenkt oder geerbt. „erwerb“ ist dann der letzte Kauf davor. */
  unentgeltlich: { art: (typeof UNENTGELTLICH)[number]; am: Tag } | null;
  teile: Objektteil[];
  /** Verkauf als Teil oder Folge einer Scheidungsfolgenvereinbarung oder eines Scheidungsverbundverfahrens */
  scheidung: { trennungAm: Tag } | null;
  /** null: noch kein Verkauf */
  verkauf: Immobilienveraeusserung | null;
}

export interface Immobilienverkaufsdatei {
  name: string;
  jahr: number;
  /** Gewinn oder Verlust aus allen anderen privaten Veräußerungsgeschäften des Jahres */
  andereVeraeusserungen: Cent;
  objekteInFuenfJahren: number;
  objekte: Verkaufsobjekt[];
}
