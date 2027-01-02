/** Die Vermietungsdatei: eine vermietete Wohnung oder ein Haus im Privatvermögen, ein Jahr. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Mietdenkmal } from "../denkmal/format.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Ferienwohnung } from "./ferienwohnung-format.ts";
import type { Zimmer } from "./zimmer-format.ts";

export const VERMIETUNG_FORMAT = "steuern-vermietung/1";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const VERMIETUNG_AUSSCHLUESSE = {
  ferienwohnung: "Die Wohnung wird als Ferienwohnung oder nur kurz vermietet, auch zeitweise, und „ferienwohnung“ steht nicht in der Datei.",
  befristet: "Die Vermietung ist nicht auf Dauer angelegt, z. B. weil bald verkauft oder selbst eingezogen werden soll, und „zimmer“ steht nicht in der Datei.",
  keineVermietungsabsicht: "Die Wohnung stand leer, und es wurde nicht ernsthaft ein Mieter gesucht.",
  umsatzsteuer: "Die Vermietung ist umsatzsteuerpflichtig, und es ist keine Ferienwohnung mit dem Abschnitt „ferienwohnung“.",
  keinWohnraum: "Vermietet sind auch Räume, die nicht zum Wohnen dienen, z. B. Laden, Büro oder Praxis.",
  zimmer: "Vermietet sind nur einzelne Zimmer der Wohnung, in der du selbst wohnst, oder du bist selbst nur Mieter (Untervermietung), und „zimmer“ steht nicht in der Datei.",
  ausland: "Du wohnst im Ausland, oder die Wohnung liegt im Ausland und „staat“ steht nicht in der Datei.",
  miteigentum: "Die Wohnung gehört auch anderen Personen oder einer Gesellschaft. Ein Ehepaar mit gemeinsamer Erklärung nimmt am besten die Datei für mehrere Objekte.",
  betriebsvermoegen: "Die Wohnung gehört zu einem Betrieb.",
  unentgeltlich: "Die Wohnung wurde geerbt, geschenkt oder unter Wert gekauft.",
  niessbrauch: "Es gibt Nießbrauch, ein Wohnrecht, Erbbaurecht oder eine Rente als Teil des Kaufpreises.",
  selbstGenutzt: "Die vermieteten Räume wurden vor der Vermietung selbst bewohnt oder kostenlos überlassen. Eigene Nutzung einer Ferienwohnung zwischen den Gästen ist nicht gemeint, ein Zimmer mit dem Abschnitt „zimmer“ auch nicht.",
  endeImJahr: "Im Jahr wurde die Wohnung verkauft, verschenkt oder die Vermietung beendet, oder die selbst genutzte Fläche hat sich geändert. Das Ende der Vermietung eines Zimmers steht dort unter „bis“ und ist nicht gemeint.",
  denkmal: "Für das Gebäude gibt es erhöhte Abschreibungen, z. B. als Denkmal oder im Sanierungsgebiet, und „denkmal“ steht nicht in der Datei.",
  sonderabschreibung: "Es gibt eine Sonderabschreibung für neue Mietwohnungen (§ 7b EStG) oder eine alte degressive Abschreibung mit Bauantrag oder Kaufvertrag vor 2006.",
  andereNutzungsdauer: "Die Abschreibung richtet sich nach einem Gutachten über eine kürzere Nutzungsdauer, oder die Methode wurde gewechselt.",
  zuschuesse: "Es gab Zuschüsse, Zahlungen einer Versicherung oder Geld vom Verkäufer oder von Handwerkern zurück, außer Zuschüssen, die unter „denkmal“ stehen.",
  einrichtung: "Möbel, Einbauküche, Geräte oder Gartenanlagen sind noch abzuschreiben oder wurden gekauft und stehen nicht unter „ferienwohnung“ oder „zimmer“.",
} as const;
export type VermietungAusschluss = keyof typeof VERMIETUNG_AUSSCHLUESSE;

export const EINNAHME_ARTEN = ["miete", "nebenkosten", "nebenkosten-abrechnung", "miete-frueherer-jahre", "garage"] as const;
export type MietEinnahmeArt = (typeof EINNAHME_ARTEN)[number] | "umsatzsteuer-erstattet";

export const KOSTEN_ARTEN = ["schuldzinsen", "finanzierung", "umgelegt", "nicht-umgelegt", "sonstige"] as const;
export type MietKostenArt = (typeof KOSTEN_ARTEN)[number] | "umsatzsteuer-gezahlt" | "wohnungsmiete";

/** Gehört die Ausgabe nur zum vermieteten Teil oder zum ganzen Haus? */
export const ZUORDNUNGEN = ["vermietet", "gemeinsam"] as const;
/** „wohnung“ gibt es nur bei Ferienwohnungen mit eigener Nutzung und beim Zimmer: Die Kosten zählen nach Zeit, nicht nach Fläche. „gemeinschaft“ gibt es nur beim Zimmer und zählt nach Personen. */
export type Zuordnung = (typeof ZUORDNUNGEN)[number] | "wohnung" | "gemeinschaft";

export const ERHALTUNG_ARTEN = ["instandsetzung", "jaehrlich", "spaeterer-schaden"] as const;
export type ErhaltungArt = (typeof ERHALTUNG_ARTEN)[number];

/** Betrag, der in diesem Jahr zählt. Die 10-Tage-Regel ist schon angewendet. */
export interface Geldbewegung<A extends string> {
  text: string;
  art: A;
  betrag: Cent;
}

export interface Kaufnah {
  text: string;
  /** Tag, an dem gearbeitet wurde */
  leistung: Tag;
  netto: Cent;
  zuordnung: Zuordnung;
}

export interface Erhaltung {
  text: string;
  art: ErhaltungArt;
  bezahlt: Tag;
  leistung: Tag;
  betrag: Cent;
  netto: Cent;
  zuordnung: Zuordnung;
  /** 1 heißt sofort */
  verteilenAufJahre: number;
}

export interface Vermietung {
  jahr: number;
  objekt: string;
  /** null: Deutschland */
  staat: string | null;
  eigentumswohnung: boolean;
  /** Wohnfläche in Hundertstel Quadratmetern */
  flaeche: { gesamt: number; vermietet: number };
  gebaeude: {
    erwerb: "kauf" | "bau";
    fertigstellungsjahr: number;
    /** Kauf: Übergang von Nutzen und Lasten. Bau: Tag der Fertigstellung */
    uebergang: Tag;
    gebaeudekosten: Cent;
    bodenkosten: Cent;
    abschreibung: "linear" | "degressiv";
    /** Abschreibung aller Vorjahre für das ganze Gebäude */
    bisherAbgeschrieben: Cent;
    nachtraeglich: {
      text: string;
      jahr: number;
      betrag: Cent;
      /** true: wegen der 15-%-Grenze nicht sofort abziehbar */
      kaufnah: boolean;
      /** Zählt für die 15-%-Grenze, auch eine wesentliche Verbesserung. null bei Erweiterungen und lange nach dem Kauf */
      arbeiten: Kaufnah | null;
    }[];
  };
  wohnungen: { name: string; vereinbart: Cent; ortsueblich: Cent; angehoerige: boolean }[];
  einnahmen: Geldbewegung<MietEinnahmeArt>[];
  ausgaben: (Geldbewegung<MietKostenArt> & { zuordnung: Zuordnung })[];
  fahrten: { text: string; datum: Tag; kilometer: number; zuordnung: Zuordnung }[];
  erhaltung: Erhaltung[];
  weitereArbeiten: Kaufnah[];
  /** `netto`: nur vermieteter Teil und nur, was für die 15-%-Grenze zählt */
  erhaltungFrueher: { jahr: number; betrag: Cent; jahre: number; netto: Cent }[];
  /** Erhöhte Abschreibung nach den §§ 7h und 7i EStG. Leer ohne den Abschnitt „denkmal“ */
  denkmal: Mietdenkmal[];
  /** null: keine Ferienwohnung */
  ferienwohnung: Ferienwohnung | null;
  /** null: keine einzelnen Zimmer in der eigenen Wohnung. Ist die Wohnung gemietet, steht unter `gebaeude` nur ein leerer Eintrag. */
  zimmer: Zimmer | null;
  hinweise: string[];
}
