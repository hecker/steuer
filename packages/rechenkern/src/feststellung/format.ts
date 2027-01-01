import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const FESTSTELLUNG_FORMAT = "steuern-feststellung/1";

export const FESTSTELLUNG_ARTEN = ["freiberuflich", "gewerblich", "vermietung"] as const;
export type FeststellungArt = (typeof FESTSTELLUNG_ARTEN)[number];

/** miteigentum: zwei oder mehr stehen im Grundbuch, ohne als GbR aufzutreten */
export const GEMEINSCHAFTEN = ["gbr", "miteigentum"] as const;
export type Gemeinschaft = (typeof GEMEINSCHAFTEN)[number];

const IMMER = {
  andereGesellschaft: "Es geht um eine KG, GmbH & Co. KG, OHG, Partnerschaftsgesellschaft, stille Gesellschaft, Erbengemeinschaft oder eine Gesellschaft nach ausländischem Recht.",
  andereBeteiligte: "Beteiligt ist jemand, der minderjährig ist, im Ausland wohnt, seinen Anteil für andere hält oder keine natürliche Person ist, z. B. eine GmbH oder eine andere GbR.",
  wechsel: "Im Jahr kam jemand dazu, ging oder starb, oder die Anteile haben sich geändert. Habt ihr die Gemeinschaft erst im Jahr gegründet und seid seitdem alle dabei, ist das kein Wechsel.",
  andereVerteilung: "Gewinn und Verlust werden nicht alle nach demselben festen Anteil verteilt, z. B. nach Umsatz, Gewinnstufen oder mit verzinstem Kapital, oder Verluste trägt nur ein Teil von euch. Ein fester Vorabgewinn in einer GbR mit Betrieb zählt hier nicht.",
  rueckwirkend: "Die Verteilung wurde erst nach Beginn des Jahres für das ganze Jahr vereinbart oder geändert (H 15.8 (3) EStH).",
  anteilUebernommen: "Jemand hat seinen Anteil gekauft, geerbt, geschenkt bekommen oder dafür etwas anderes als Geld eingebracht, z. B. einen Betrieb, ein Auto oder Geräte.",
  besondereEinkuenfte: "Die Gemeinschaft hatte Kapitalerträge, Spenden, Einkünfte aus dem Ausland, Anteile an anderen Firmen oder einbehaltene Steuern.",
} as const;

const BETRIEB = {
  angehoerige: "Beteiligte sind miteinander verwandt, z. B. Eltern und Kinder oder Geschwister. Dann prüft das Finanzamt, ob die Verteilung angemessen ist (H 15.9 EStH). Ehe- und Lebenspartner zählen hier nicht.",
  eigeneWirtschaftsgueter: "Jemand überlässt der GbR eigene Räume, Grundstücke, Fahrzeuge, Geräte oder Rechte, hat ihr Geld geliehen oder seinen Anteil mit einem Kredit bezahlt. Auch kostenlos. Nicht gemeint sind ein eigener Laptop, ein Telefon oder ein Auto, die höchstens zur Hälfte beruflich genutzt werden (R 4.2 (1) und (2) EStR), und Homeoffice in einem Raum, der auch privat genutzt wird.",
  besondereKosten: "Jemand will eigene Kosten für die GbR absetzen, für die es eigene Regeln gibt: Auto im Betrieb, Arbeitszimmer, Geräte und Möbel, Zinsen, Essen auf Reisen, Bewirtung, Geschenke oder Wege zwischen Wohnung und Betrieb.",
} as const;

const FREIBERUFLICH = {
  nichtAlleFreiberuflich: "Nicht alle Beteiligten arbeiten selbst in einem freien Beruf und eigenverantwortlich in der GbR mit. Dann hat die ganze GbR ein Gewerbe (H 15.6 EStH).",
  auchGewerblich: "Die GbR hatte auch gewerbliche Umsätze, z. B. aus dem Verkauf von Waren, auch kleine. Ob dann alles gewerblich ist, hängt von Grenzen ab (H 15.8 (5) EStH).",
} as const;

const VERMIETUNG = {
  auchBetrieb: "Die Gemeinschaft hat neben der Vermietung einen Betrieb.",
  mehrereObjekte: "Der Gemeinschaft gehören weitere vermietete Häuser oder Wohnungen.",
  selbstGenutzt: "Jemand von euch wohnt im Haus oder mietet dort etwas, auch nur einen Teil.",
  verschiedenErworben: "Ihr habt eure Anteile zu verschiedenen Zeiten oder zu verschiedenen Preisen bekommen. Dann hat jeder eine eigene Abschreibung.",
  verwaltungBezahlt: "Jemand von euch bekommt Geld dafür, dass er die Vermietung verwaltet.",
} as const;

/** Jede Frage, die zur Art gehört, muss mit true oder false beantwortet sein. true bricht ab. */
export const ausschluesse = (art: FeststellungArt): Readonly<Record<string, string>> => ({
  ...IMMER, ...(art === "vermietung" ? VERMIETUNG : BETRIEB), ...(art === "freiberuflich" ? FREIBERUFLICH : {}),
});
/** Für die Übersicht: alle Fragen aller Arten */
export const FESTSTELLUNG_AUSSCHLUESSE: readonly string[] = [
  ...Object.values(IMMER),
  ...Object.values(BETRIEB).map((t) => `Mit Betrieb: ${t}`),
  ...Object.values(FREIBERUFLICH).map((t) => `Freie Berufe: ${t}`),
  ...Object.values(VERMIETUNG).map((t) => `Vermietung: ${t}`),
];

export const FESTSTELLUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "KG, GmbH & Co. KG, OHG, Partnerschaftsgesellschaft, stille Gesellschaft und Erbengemeinschaft",
  "Gesellschaften mit Bilanz. Der Gewinn kommt immer aus der EÜR",
  "Entscheiden, ob die GbR ein Gewerbe hat oder einen freien Beruf ausübt. Das entscheidet das Finanzamt",
  "Auto, Räume, Geräte und Darlehen der Beteiligten (Sonderbetriebsvermögen), Ergänzungsrechnungen nach dem Kauf eines Anteils",
  "Wechsel der Beteiligten oder der Anteile im Jahr, Auflösung und Verkauf",
  "Prüfen, ob Vertrag und Verteilung steuerlich anerkannt werden",
  "Umsatzsteuer der Beteiligten, wenn sie der GbR eine Rechnung mit Umsatzsteuer schreiben",
  "Gemeinsame Einkünfte aus Kapital, Land- und Forstwirtschaft oder Ferienwohnungen",
];

/** Eigene Kosten für die GbR. Der Schlüssel führt zur Zeile der Anlage SE. */
export const SONDERKOSTEN = {
  telekommunikation: "seTelekommunikation", reise: "seReise", fortbildung: "seFortbildung", beratung: "seBeratung",
  beitraege: "seBeitraege", edv: "seEdv", arbeitsmittel: "seArbeitsmittel", uebrige: "seUebrige",
} as const;
export type Sonderkostenart = keyof typeof SONDERKOSTEN;

export interface Eigenkosten {
  text: string;
  datum: Tag;
  betrag: Cent;
  /** null bei Vermietung */
  art: Sonderkostenart | null;
}

export interface Beteiligter {
  name: string;
  anteil: { zaehler: number; nenner: number };
  /** Fester Teil des Gewinns vor der Verteilung, keine Ausgabe der GbR */
  vorabgewinn: Cent;
  /** Ids von Ausgaben in der Buchungsdatei, mit denen die GbR die Arbeit dieser Person bezahlt hat */
  verguetungen: string[];
  eigeneKosten: Eigenkosten[];
  /** Fahrten für die Gemeinschaft mit dem privaten Auto */
  kilometer: number;
  homeofficeTage: number;
}

export type Feststellungsgewerbesteuer =
  | { art: "bescheid"; messbetrag: Cent; zuZahlen: Cent }
  | { art: "hebesatz"; hebesatz: number }
  | { art: "offen" };

export interface Feststellungsangaben {
  jahr: number;
  /** Name der Firma in der Buchungsdatei oder „objekt“ der Vermietungsdatei */
  name: string;
  art: FeststellungArt;
  gemeinschaft: Gemeinschaft;
  beteiligte: Beteiligter[];
  /** Ids von Ausgaben, die eine beteiligte Person nennen, aber nicht ihre Arbeit bezahlen */
  keineVerguetung: string[];
  /** nur gewerblich */
  gewerbesteuer: Feststellungsgewerbesteuer | null;
  /** Nur Vermietung: Die zwei Beteiligten sind ein Paar mit gemeinsamer Steuererklärung. */
  paarZusammen: boolean;
}
