import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Fonds } from "./fonds-format.ts";
import type { Bundesland } from "../immobilienkauf/format.ts";

export const ANLAGE_KAP_FORMAT = "steuern-anlage-kap/1";

/** Fälle mit eigenen Regeln. Jede Frage braucht ein Ja oder Nein, „ja“ bricht ab. */
export const ANLAGE_KAP_AUSSCHLUESSE = {
  andereWertpapiereImAuslandsdepot: "Anleihen, Zertifikate, Optionen, CFDs, Futures oder anderes außer Aktien und Fonds in einem ausländischen Depot, auch Hinterlegungsscheine wie ADRs.",
  fremdwaehrungskonto: "Geld auf einem verzinsten Fremdwährungskonto, das du umgetauscht oder ausgegeben hast. Der Kursgewinn kann steuerpflichtig sein.",
  kapitalmassnahmen: "Bei Aktien im ausländischen Depot gab es Aktiensplit, Abspaltung, Fusion, Umtausch, Bezugsrechte oder Dividende in Aktien.",
  geerbtGeschenktUebertragen: "Aktien im ausländischen Depot sind geerbt, geschenkt, vom Arbeitgeber oder aus einem anderen Depot übertragen.",
  beteiligung: "Du hattest in den letzten fünf Jahren mindestens 1 % an einer der Gesellschaften.",
  nahestehende: "Zinsen oder Gewinnanteile von Angehörigen, von der eigenen GmbH oder von jemandem, mit dem ihr verflochten seid, auch Darlehen an andere Privatpersonen.",
  betrieb: "Konten oder Depots gehören zu einem Betrieb oder zu einer Vermietung.",
  ausland: "Du hattest im Jahr deinen Wohnsitz nicht durchgehend in Deutschland oder auch einen in einem anderen Land.",
  partnerMitKapitalertraegen: "Ihr gebt eine gemeinsame Steuererklärung ab, und beide haben Kapitalerträge oder ein gemeinsames Konto oder Depot.",
  deutscheDividendeImAuslandsdepot: "Dividende einer deutschen Firma im ausländischen Depot. Für die deutsche Steuer darauf gibt es eigene Nachweise.",
  besondereZeilen: "Auf einer Steuerbescheinigung steht ein Betrag zu Zeile 10, 11, 14 oder 15 der Anlage KAP oder ein Hinweis auf § 36a EStG oder auf Erträge, die der tariflichen Steuer unterliegen.",
  steuerOhneAbkommen: "Ausländische Steuer aus einem Land ohne Doppelbesteuerungsabkommen mit Deutschland oder fiktive Quellensteuer.",
} as const;
/** „fondsImAuslandsdepot“ steht auch unter `ausschluss`, bricht aber nicht ab: Ein Ja verlangt die Fragen aus `ANLAGE_KAP_INV_AUSSCHLUESSE`. */
export type AnlageKapAusschluss = keyof typeof ANLAGE_KAP_AUSSCHLUESSE;

/** Kurse und Stückzahlen haben bis zu sechs Nachkommastellen und werden als ganze Millionstel gerechnet. */
export const MILLIONSTEL = 1_000_000;

/** Die Nummern sind die Zeilen der Anlage KAP, so stehen sie auf der Bescheinigung. */
export interface Steuerbescheinigung {
  bank: string;
  kapitalertraege: Cent;
  aktiengewinne: Cent;
  /** nachrichtlich: bevor die Bank sie mit anderen Verlusten verrechnet hat */
  aktiengewinneVorVerrechnung: Cent;
  verlusteOhneAktien: Cent;
  verlusteAktien: Cent;
  sparerPauschbetrag: Cent;
  kapitalertragsteuer: Cent;
  solidaritaetszuschlag: Cent;
  kirchensteuer: Cent;
  auslaendischeSteuerAngerechnet: Cent;
  auslaendischeSteuerNichtAngerechnet: Cent;
}

/** Beträge schon in Euro */
export interface Handel {
  datum: Tag;
  /** in Millionstel */
  stueck: number;
  betrag: Cent;
  gebuehren: Cent;
  /** Anzeige, z. B. "1.000,00 USD / 1,25" */
  umrechnung: string | null;
}

export interface Wertpapier {
  name: string;
  sitz: "inland" | "ausland";
  kaeufe: Handel[];
  verkaeufe: Handel[];
}

export const ERTRAGSARTEN = ["dividende", "zinsen"] as const;
export interface Auslandsertrag {
  datum: Tag;
  art: (typeof ERTRAGSARTEN)[number];
  name: string;
  /** vor Abzug der ausländischen Steuer */
  betrag: Cent;
  quellensteuer: Cent;
  /** Teil der Quellensteuer, den der andere Staat auf Antrag erstattet */
  erstattungsanspruch: Cent;
  umrechnung: string | null;
}

export interface Auslandsdepot { name: string; wertpapiere: Wertpapier[]; ertraege: Auslandsertrag[]; fonds: Fonds[] }

/** Gilt für die Person, der die Kapitalerträge gehören, und für das ganze Jahr. */
export interface KapKirchensteuerangaben {
  /** Wohnsitz, danach richtet sich der Satz */
  land: Bundesland;
  /** Römisch-katholisch in Bad Wimpfen: 9 % statt 8 % */
  badWimpfenKatholisch: boolean;
}

export interface AnlageKapAngaben {
  jahr: number;
  name: string;
  veranlagung: "einzeln" | "zusammen";
  /** null: nicht in einer Kirche, die Kirchensteuer erhebt */
  kirchensteuer: KapKirchensteuerangaben | null;
  /** Freistellungsaufträge, verbraucht für Erträge, die hier nicht stehen (Zeile 17) */
  sparerPauschbetragAnderswo: Cent;
  /** laut Feststellungsbescheid zum Ende des Vorjahres */
  verlustvortrag: { aktien: Cent; sonstige: Cent };
  kursquelle: string | null;
  steuerbescheinigungen: Steuerbescheinigung[];
  auslandsdepots: Auslandsdepot[];
}
