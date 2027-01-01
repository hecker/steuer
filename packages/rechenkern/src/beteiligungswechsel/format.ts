/** Die Beteiligungsdatei: Wem gehört die GmbH, was ändert ein Verkauf oder eine Kapitalerhöhung, und was wird aus alten Verlusten? */
import { ANTWORTEN, type Antwort } from "../anteilstausch/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const WECHSEL_FORMAT = "steuern-beteiligungswechsel/1";
export const WECHSEL_ANTWORTEN = ANTWORTEN;

/** Jede Frage muss mit true oder false beantwortet sein. true bricht ab. */
export const WECHSEL_AUSSCHLUESSE = {
  mittelbar: "Bei einem Gesellschafter, der selbst eine Firma ist, hat in den letzten fünf Jahren der Besitzer gewechselt oder wechselt jetzt. Das zählt mit (§ 8c Abs. 1 Satz 1 KStG).",
  konzern: "Anteile gehen innerhalb derselben Firmengruppe über, z. B. an die eigene Holding. Dafür gibt es eine Ausnahme (§ 8c Abs. 1 Satz 4 KStG).",
  sanierung: "Der Einstieg soll die GmbH vor der Pleite retten (§ 8c Abs. 1a KStG).",
  unentgeltlich: "Anteile wurden verschenkt oder vererbt (BMF-Schreiben vom 28.11.2017, Rn. 4).",
  andereRechte: "Stimmrechte oder Gewinnanteile weichen von den Nennbeträgen ab, z. B. durch Vorzugsanteile, Stimmbindung, Genussrechte oder stille Beteiligungen.",
  optionen: "Jemand hat eine Option, ein Vorkaufsrecht mit festem Preis oder hält Anteile als Treuhänder.",
  eigeneAnteile: "Die GmbH hält eigene Anteile, hat Anteile eingezogen oder ihr Kapital herabgesetzt.",
  umwandlung: "Es gab eine Verschmelzung, Spaltung oder einen Formwechsel der GmbH oder eines Gesellschafters.",
  organschaft: "Es gibt einen Gewinnabführungsvertrag.",
  personengesellschaft: "Die GmbH ist an einer GbR, KG oder OHG beteiligt, oder eine solche Gesellschaft hält Anteile an der GmbH.",
  abweichendesJahr: "Das Geschäftsjahr ist nicht das Kalenderjahr.",
  andereVerluste: "Es gibt Verluste mit eigenen Regeln: einen Zinsvortrag, Verluste aus dem Ausland oder einen Verlustvortrag, der schon nach § 8d KStG festgestellt ist.",
} as const;

export const WECHSEL_NICHT_UNTERSTUETZT: readonly string[] = [
  "Entscheiden, ob Erwerber sich nahestehen oder gemeinsame Interessen haben. Das gibst du an",
  "Entscheiden, ob ein Antrag nach § 8d KStG möglich ist oder sich lohnt",
  "Wert der GmbH und stille Reserven schätzen",
  "Wandeldarlehen und SAFE vor der Umwandlung in Anteile. Danach zählen sie als Kapitalerhöhung",
  "Kapitalerhöhung aus Rücklagen ohne neues Geld",
  "AG, Genossenschaften und Personengesellschaften",
  "Nutzen alter Verluste nach dem Wechsel und die Steuer des laufenden Jahres",
  "Beschlüsse, Verträge, Notar und Handelsregister",
];

export interface Inhaber {
  name: string;
  nennbetrag: Cent;
}
export type Wechselschritt =
  | { art: "verkauf"; am: Tag; von: string; an: string; nennbetrag: Cent }
  /** am: Tag der Eintragung im Handelsregister */
  | { art: "kapitalerhoehung"; am: Tag; neueAnteile: Inhaber[] };

export interface Steuerpaar {
  koerperschaftsteuer: Cent;
  gewerbesteuer: Cent;
}
export interface Verlustangaben {
  /** Die Verluste sind zum Ende dieses Jahres festgestellt */
  endeJahr: number;
  vortrag: Steuerpaar;
  /** Ergebnis vom 1. Januar des Folgejahres bis zum Tag des Wechsels. Negativ ist ein Verlust. */
  bisZumWechsel: Steuerpaar;
  /** null: nicht bekannt. Dann gibt es keine Rechnung dazu. */
  reserven: { wertAllerAnteile: Cent; eigenkapital: Cent } | null;
  fortfuehrung: Fortfuehrung | null;
}

/** Bedingungen für den Antrag nach § 8d KStG. „gut“ ist die Antwort, mit der die Bedingung erfüllt ist. */
export const FORTFUEHRUNG = {
  nurDieserBetrieb: { gut: "ja", text: "Die GmbH hatte in dieser Zeit nur diesen einen Betrieb, mit denselben Produkten, Kunden und Fachleuten", stelle: "Abs. 1 Satz 1 und 3" },
  pausiert: { gut: "nein", text: "Der Betrieb wurde eingestellt, stillgelegt oder verpachtet, auch nur für eine Zeit", stelle: "Abs. 2 Satz 1 und Satz 2 Nr. 1" },
  andererZweck: { gut: "nein", text: "Der Betrieb hat die Branche gewechselt oder einen zweiten Betrieb dazugenommen", stelle: "Abs. 2 Satz 2 Nr. 2 und 3" },
  mitunternehmer: { gut: "nein", text: "Die GmbH war oder wird an einer Personengesellschaft beteiligt oder hat einen Gewinnabführungsvertrag als Mutter", stelle: "Abs. 1 Satz 2 Nr. 2, Abs. 2 Satz 2 Nr. 4 und 5" },
  unterWert: { gut: "nein", text: "Die GmbH hat bei einer Umwandlung oder Einbringung etwas unter seinem vollen Wert übernommen", stelle: "Abs. 2 Satz 2 Nr. 6" },
  verlusteVorPause: { gut: "nein", text: "Ein Teil der Verluste stammt aus der Zeit vor einer früheren Pause oder aus einem anderen Betrieb, den es nicht mehr gibt", stelle: "Abs. 1 Satz 2 Nr. 1" },
} as const satisfies Record<string, { gut: Antwort; text: string; stelle: string }>;
export type Fortfuehrung = Record<keyof typeof FORTFUEHRUNG, Antwort>;

export interface Beteiligungsdatei {
  gesellschaft: string;
  /** Tag des notariellen Gesellschaftsvertrags */
  gruendung: Tag;
  anfang: { am: Tag; gesellschafter: Inhaber[] };
  schritte: Wechselschritt[];
  /** Gruppen von Gesellschaftern, die sich nahestehen oder gemeinsam handeln */
  kreise: string[][];
  weitereAbsprachen: Antwort;
  verluste: Verlustangaben | null;
}
