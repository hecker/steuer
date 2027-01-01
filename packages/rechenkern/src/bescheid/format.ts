import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const BESCHEID_FORMAT = "steuern-bescheid/1";

export const BESCHEID_STEUERN = {
  einkommensteuer: "Einkommensteuer",
  koerperschaftsteuer: "Körperschaftsteuer",
  solidaritaetszuschlag: "Soli",
  umsatzsteuer: "Umsatzsteuer",
  gewerbesteuermessbetrag: "Gewerbesteuer-Messbetrag",
} as const;
export type Bescheidsteuer = keyof typeof BESCHEID_STEUERN;

/** Wie der Bescheid kam. Davon hängt ab, wann er als bekannt gegeben gilt. */
export type Zugangsweg =
  | { weg: "post-inland" | "post-ausland"; aufgabeZurPost: Tag | null }
  /** Bescheide aus 2025: Die Frist hängt an der Benachrichtigung. */
  | { weg: "elektronisch"; benachrichtigt: Tag }
  /** Bescheide ab 2026: Die Frist hängt an der Bereitstellung im Postfach. */
  | { weg: "elektronisch"; bereitgestellt: Tag };

export interface BescheidSteuerangabe {
  steuer: Bescheidsteuer;
  /** Laut eigener Erklärung, negativ bei Überschuss */
  erklaert: Cent;
  festgesetzt: Cent;
  /** Vorauszahlungen und angerechnete Steuer laut Abrechnung. null beim Messbetrag, dort gibt es keine Zahlung. */
  bezahlt: Cent | null;
  /** „Noch zu zahlen“ laut Bescheid, Erstattung negativ. null: nicht angegeben */
  restLautBescheid: Cent | null;
}

export interface Bescheidposition {
  text: string;
  erklaert: Cent;
  festgesetzt: Cent;
}

export interface Bescheidangaben {
  name: string;
  /** Steuerjahr, nicht das Jahr des Bescheids */
  jahr: number;
  bescheiddatum: Tag;
  zugangsweg: Zugangsweg;
  /** Tag, an dem der Brief wirklich ankam. null: unbekannt oder elektronisch */
  angekommen: Tag | null;
  rechtsbehelfsbelehrung: boolean;
  steuern: BescheidSteuerangabe[];
  positionen: Bescheidposition[];
}
