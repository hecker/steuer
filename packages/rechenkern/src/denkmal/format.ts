/** Arbeiten an einem Baudenkmal oder im Sanierungsgebiet: Abschnitt „denkmal“ in der Vermietungsdatei (§§ 7h, 7i EStG) und in der Einkommensteuerdatei (§ 10f EStG) */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const DENKMAL_ARTEN = ["denkmal", "sanierungsgebiet"] as const;
export type DenkmalArt = (typeof DENKMAL_ARTEN)[number];

/** herstellung: selbst beauftragt. kauf: Teil des Kaufpreises beim Bauträger. */
export const DENKMAL_KOSTENARTEN = ["herstellung", "kauf"] as const;
/** erhaltung: Reparaturen am selbst bewohnten Haus (§ 10f Abs. 2 EStG) */
export const EIGENHEIM_KOSTENARTEN = [...DENKMAL_KOSTENARTEN, "erhaltung"] as const;

/** Eine abgeschlossene Baumaßnahme mit Bescheinigung */
export interface Denkmalmassnahme {
  text: string;
  art: DenkmalArt;
  kostenart: (typeof EIGENHEIM_KOSTENARTEN)[number];
  beginn: Tag;
  abgeschlossen: Tag;
  /** Vor Abzug der Zuschüsse, höchstens so viel wie bescheinigt */
  kosten: Cent;
  bescheinigt: Cent;
  zuschuesse: {
    /** Jahr der Bewilligung */
    jahr: number;
    betrag: Cent;
  }[];
}

/** Vermietet: erhöhte Abschreibung */
export interface Mietdenkmal extends Denkmalmassnahme {
  /** Erhöhte Abschreibung aller Vorjahre */
  bisherAbgezogen: Cent;
  /** Zählt für die 15-%-Grenze: netto, soweit in den drei Jahren nach dem Kauf gearbeitet wurde. Sonst null */
  kaufnahNetto: Cent | null;
}

/** Je selbst bewohntem Gebäude. Jede Frage braucht ein Ja oder Nein, ein true bricht ab. */
export const EIGENHEIM_AUSSCHLUESSE = {
  weitereEigentuemer: "Das Haus oder die Wohnung gehört auch anderen Personen. Der Ehe- oder Lebenspartner zählt bei einer gemeinsamen Erklärung nicht als andere Person.",
  nichtGanzJahrBewohnt: "Du hast nicht das ganze Jahr dort gewohnt, z. B. weil du ein- oder ausgezogen bist. Ob dann der ganze Jahresbetrag zählt, haben wir nicht amtlich belegt gefunden.",
  andersGenutzt: "Ein Teil ist vermietet, steht leer, wird als Arbeitszimmer oder im Betrieb genutzt oder ist eine eigene Wohnung für andere.",
  unentgeltlich: "Das Haus oder ein Anteil daran wurde geerbt oder geschenkt. Der Abzug geht meist nicht auf Erben über (BFH vom 25.03.2026, X R 23/24).",
  andereFoerderung: "Dieselben Kosten stehen auch an anderer Stelle: als Handwerker (§ 35a EStG), energetische Sanierung (§ 35c EStG), bei der Eigenheimzulage oder früher als Abschreibung bei einer Vermietung.",
} as const;

export interface Eigenheim {
  objekt: string;
  massnahmen: (Denkmalmassnahme & { oeffentlicheZuschuesseImJahr: Cent })[];
}
