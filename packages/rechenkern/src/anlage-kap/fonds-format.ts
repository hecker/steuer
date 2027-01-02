import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Fondsart } from "../holding/depot/format.ts";
import type { Menge } from "../krypto/format.ts";
import type { Handel } from "./format.ts";

/** Fälle mit eigenen Regeln bei Fonds im ausländischen Depot. Gefragt wird nur, wenn es welche gibt, „ja“ bricht ab. */
export const ANLAGE_KAP_INV_AUSSCHLUESSE = {
  fondsartGewechselt: "Ein Fonds hat seit deinem Kauf die Art gewechselt, z. B. vom Mischfonds zum Aktienfonds. Dann gelten die Anteile als verkauft und neu gekauft.",
  fondsAufgeloest: "Ein Fonds wird oder wurde aufgelöst. Ausschüttungen können dann Rückzahlung deines eigenen Geldes sein.",
  fondsMassnahmen: "Bei einem Fonds gab es eine Verschmelzung, einen Anteilssplit, einen Umtausch oder neue Anteile statt Geld.",
  fondsUebertragen: "Fondsanteile sind geerbt, geschenkt oder aus einem anderen Depot übertragen, auch aus einem deutschen.",
  besondererFonds: "Ein Fonds ist ein Spezialfonds, ein geschlossener Fonds oder eine Personengesellschaft (Anlage KAP-BET).",
  hoehereFreistellung: "Du willst für einen Fonds eine höhere Teilfreistellung einzeln nachweisen oder hast das früher getan.",
} as const;
export type AnlageKapInvAusschluss = keyof typeof ANLAGE_KAP_INV_AUSSCHLUESSE;

/** Je Anteil, in Euro umgerechnet, mit 18 Nachkommastellen */
export interface Anteilspreis { euro: Menge; anzeige: string }

/** Was für die Vorabpauschale des Vorjahres nötig ist */
export interface Fondspreise {
  anfang: Anteilspreis;
  ende: Anteilspreis;
  ausschuettungen: (Anteilspreis & { datum: Tag })[];
}

export const VERSTEUERT = ["erklaert", "unter-pauschbetrag", "nein"] as const;
export interface FruehereVorabpauschale {
  /** Das Jahr, für das sie berechnet ist. Zugeflossen ist sie im Jahr danach. */
  jahr: number;
  /** für alle Anteile am 31.12. zusammen, vor der Teilfreistellung */
  betrag: Cent;
  versteuert: (typeof VERSTEUERT)[number];
}

export interface Fondsausschuettung {
  datum: Tag;
  /** vor Abzug der ausländischen Steuer und vor der Teilfreistellung */
  betrag: Cent;
  quellensteuer: Cent;
  erstattungsanspruch: Cent;
  umrechnung: string | null;
}

export interface Fonds {
  name: string;
  isin: string;
  fondsart: Fondsart;
  /** Woher die Fondsart bekannt ist */
  nachweisFondsart: string;
  kaeufe: Handel[];
  verkaeufe: Handel[];
  ausschuettungen: Fondsausschuettung[];
  vorjahr: Fondspreise | null;
  fruehereVorabpauschalen: FruehereVorabpauschale[];
}
