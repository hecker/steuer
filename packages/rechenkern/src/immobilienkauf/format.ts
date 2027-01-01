/** Die Immobilienkaufdatei: Kauf eines Hauses oder einer Wohnung in Deutschland im Privatvermögen. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Darlehen, Prozent } from "../holding/format.ts";

export const IMMOBILIENKAUF_FORMAT = "steuern-immobilienkauf/1";

export const BUNDESLAENDER = {
  BW: "Baden-Württemberg", BY: "Bayern", BE: "Berlin", BB: "Brandenburg", HB: "Bremen", HH: "Hamburg", HE: "Hessen", MV: "Mecklenburg-Vorpommern",
  NI: "Niedersachsen", NW: "Nordrhein-Westfalen", RP: "Rheinland-Pfalz", SL: "Saarland", SN: "Sachsen", ST: "Sachsen-Anhalt", SH: "Schleswig-Holstein", TH: "Thüringen",
} as const;
export type Bundesland = keyof typeof BUNDESLAENDER;

/** Was der Käufer für den Verkäufer ist. `frei`: Befreiung nach § 3 GrEStG */
export const KAEUFER_VERHAELTNISSE = {
  fremd: { text: "nicht verwandt", frei: null },
  geschwister: { text: "Bruder, Schwester oder andere Verwandte in der Seitenlinie", frei: null },
  ehepartner: { text: "verheiratet oder verpartnert", frei: "§ 3 Nr. 4 GrEStG" },
  "geschieden-aufteilung": { text: "geschieden, Kauf gehört zur Aufteilung des Vermögens nach der Scheidung", frei: "§ 3 Nr. 5 und 5a GrEStG" },
  "gerade-linie": { text: "Kind, Enkel, Eltern oder Großeltern", frei: "§ 3 Nr. 6 Satz 1 GrEStG" },
  stiefkind: { text: "Stiefkind", frei: "§ 3 Nr. 6 Satz 2 GrEStG" },
  "partner-gerade-linie": { text: "verheiratet oder verpartnert mit Kind, Stiefkind, Enkel oder Elternteil", frei: "§ 3 Nr. 6 Satz 3 GrEStG" },
} as const;
export type KaeuferVerhaeltnis = keyof typeof KAEUFER_VERHAELTNISSE;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const IMMOBILIENKAUF_AUSSCHLUESSE = {
  unfertig: "Das Gebäude ist noch nicht fertig, oder du kaufst ein Grundstück und lässt darauf bauen. Dann kann auch der Bauvertrag Grunderwerbsteuer auslösen",
  zwangsversteigerung: "Kauf in der Zwangsversteigerung oder Tausch",
  erbbaurecht: "Erbbaurecht, oder zum Kauf gehören nur Anteile an einer Gesellschaft",
  unterWert: "Kauf unter Wert, z. B. von den Eltern. Der geschenkte Teil gehört in den Befehl „schenkung“, die Abschreibung folgt dann anderen Regeln",
  nutzungsrecht: "Der Verkäufer behält ein Wohnrecht oder Nießbrauch, oder ein Teil des Preises ist eine Rente oder Rate",
  gesellschaft: "Eine GmbH, GbR oder andere Gesellschaft kauft oder verkauft, oder der Kauf gehört zu einem Betrieb",
  verkaeuferGemischt: "Mehrere Verkäufer, zu denen ein Käufer unterschiedlich verwandt ist",
  ausland: "Das Haus liegt im Ausland oder in mehreren Bundesländern, oder ein Käufer wohnt im Ausland",
  umsatzsteuer: "Auf den Kaufpreis kommt Umsatzsteuer",
  gewerberaum: "Im Gebäude sind Räume, die nicht zum Wohnen dienen, z. B. Laden, Büro oder Praxis, oder ein Arbeitszimmer, das abgesetzt werden soll",
  denkmal: "Erhöhte Abschreibung als Denkmal oder im Sanierungsgebiet, oder Sonderabschreibung für neue Mietwohnungen (§ 7b EStG)",
  besondererKredit: "Kredit in fremder Währung, mit veränderlichem Zins, mit Auszahlung in Teilen oder mit Bausparvertrag oder Versicherung zur Tilgung",
} as const;
export type ImmobilienkaufAusschluss = keyof typeof IMMOBILIENKAUF_AUSSCHLUESSE;

/** Nur bei Vermietung gefragt */
export const VERMIETUNG_BEIM_KAUF_AUSSCHLUESSE = {
  ferienwohnung: "Vermietung als Ferienwohnung, auf kurze Zeit oder nicht auf Dauer",
  verbilligt: "Miete unter 66 % der ortsüblichen Miete",
  selbstGenutzt: "Die vermieteten Räume sollen vorher oder zwischendurch selbst genutzt oder kostenlos überlassen werden",
  kuerzereNutzungsdauer: "Abschreibung nach einem Gutachten über eine kürzere Nutzungsdauer",
  andereAufteilung: "Haus mit eigener und vermieteter Wohnung, bei dem der Kaufpreis anders als nach der Wohnfläche verteilt werden soll",
} as const;

export const IMMOBILIENKAUF_NICHT_UNTERSTUETZT: readonly string[] = [
  "Kaufverträge vor 2026. Der Steuersatz richtet sich nach dem Tag des Vertrags und kann sich in den Ländern noch ändern",
  "Kaufpreis oder Kredit über 5.000.000 €",
  "Anlagen für einen Betrieb auf dem Grundstück und Solaranlagen",
  "Möbel, Küche und anderes Inventar in einer vermieteten Wohnung. Sie brauchen eine eigene Abschreibung",
  "Reparaturen an der vermieteten Wohnung in den ersten drei Jahren, die zusammen über 15 % der Kosten des Gebäudes liegen, und größere Umbauten",
  "Kredite, die bei Vermietung auch Umzug, Möbel, Auto oder anderes Privates bezahlen",
  "Kredite ohne laufende Tilgung und Raten am 2. bis 10., am 29. oder am 30. des Monats, wenn das nicht der letzte Tag ist",
  "Höherer Wert für Notar und Grundbuch, wenn der Kaufpreis unter dem Verkehrswert liegt (§ 47 Satz 3 GNotKG)",
  "Weitere Kosten beim Notar, z. B. Treuhandauftrag der alten Bank, Vollmachten, Genehmigungen, Kopien, Fahrten und Arbeit außerhalb der Geschäftszeit",
  "Zinsen vor der ersten vollen Auszahlung, Bereitstellungszinsen, Vorfälligkeitsentschädigung, Umschuldung und Zinsen nach der Zinsbindung",
  "Energetische Sanierung, die vor 2027 fertig wurde oder deren Maßnahmen in verschiedenen Jahren enden, und die 50 % für die Energieberatung",
  "Kirchensteuer, andere Steuerermäßigungen und künftige Änderungen von Tarif und Gesetz. Gerechnet wird mit dem Tarif 2026",
  "Steuer je Person, wenn mehrere Käufer keine gemeinsame Erklärung abgeben. Den Überschuss teilt der Befehl „feststellung“ auf",
  "Wertsteigerung, Verkauf, Vergleich mit Mieten und die Frage, ob sich der Kauf lohnt",
  "Förderkredite und Zuschüsse, auch der Zuschuss in Thüringen zur Grunderwerbsteuer beim ersten Eigenheim",
];

export const NUTZUNGEN = ["selbst", "vermietet", "gemischt"] as const;
export type Nutzung = (typeof NUTZUNGEN)[number];

export interface Kaeufer {
  name: string;
  /** Anteil am Eigentum als Bruch */
  anteil: { zaehler: number; nenner: number };
  verhaeltnis: KaeuferVerhaeltnis;
  eigenesGeld: Cent;
  geschenktesGeld: Cent;
  familiendarlehen: Cent;
}

export const KREDITZWECKE = ["gemeinsam", "vermietet", "selbst"] as const;
export type Kreditzweck = (typeof KREDITZWECKE)[number];

export interface Kredit {
  name: string;
  betrag: Cent;
  auszahlung: Tag;
  zinssatz: Prozent;
  zinsmethode: Darlehen["zinsmethode"];
  ersteRate: Tag;
  /** Gleiche Rate im Monat. Aus der anfänglichen Tilgung schon ausgerechnet */
  rate: Cent;
  anfangstilgung: Prozent | null;
  zinsbindungBis: Tag;
  sondertilgungen: { datum: Tag; betrag: Cent }[];
  zweck: Kreditzweck;
}

export const AUFTEILUNG_GRUNDLAGEN = ["kaufvertrag", "arbeitshilfe", "gutachten", "annahme"] as const;
export type AufteilungGrundlage = (typeof AUFTEILUNG_GRUNDLAGEN)[number];

export interface Vermietungsplan {
  fertigstellungsjahr: number;
  abschreibung: "linear" | "degressiv";
  aufteilung: { grundlage: AufteilungGrundlage; boden: Cent; gebaeude: Cent };
  /** Hundertstel Quadratmeter */
  flaeche: { gesamt: number; vermietet: number };
  mietbeginn: Tag;
  /** Kaltmiete für den vermieteten Teil */
  mieteImMonat: Cent;
  nichtUmgelegtImJahr: Cent;
  reparaturenImJahr: Cent;
  /** Nur bei „gemischt“: Der vermietete Teil wird getrennt aus dem eigenen Kredit bezahlt */
  getrenntBezahlt: boolean;
  steuer: { zuVersteuerndesEinkommen: Cent; zusammen: boolean } | null;
}

export interface Selbstnutzung {
  handwerker: { jahr: number; arbeitskosten: Cent } | null;
  sanierung: { text: string; beginn: Tag; abschluss: Tag; kosten: Cent; herstellungBegonnen: Tag } | null;
}

export interface Immobilienkauf {
  objekt: string;
  bundesland: Bundesland;
  art: "wohnung" | "einfamilienhaus" | "mehrfamilienhaus";
  nutzung: Nutzung;
  kaufvertrag: Tag;
  uebergang: Tag;
  kaufpreis: { gesamt: Cent; davonInventar: Cent; uebernommeneLeistungen: Cent };
  kaeufer: Kaeufer[];
  steuerbescheid: Tag | null;
  notar: { vollzug: "voll" | "nur-behoerden" | "keiner"; betreuung: boolean; weitereAuslagen: Cent };
  grundschuld: { betrag: Cent; brief: boolean } | null;
  makler: { betrag: Cent; verkaeuferZahlt: Cent | null } | null;
  weitereKosten: { text: string; betrag: Cent }[];
  kredite: Kredit[];
  vermietung: Vermietungsplan | null;
  selbstnutzung: Selbstnutzung | null;
}
