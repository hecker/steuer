/** Die Liquidationsdatei: Auflösung einer kleinen GmbH oder UG vom Beschluss bis zur Schlussverteilung. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const LIQUIDATION_FORMAT = "steuern-liquidation/1";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const LIQUIDATION_AUSSCHLUESSE = {
  insolvenz: "Die GmbH kann fällige Rechnungen nicht bezahlen, das Vermögen deckt die Schulden womöglich nicht, oder ein Insolvenzverfahren läuft. Dann kann eine Pflicht zum Insolvenzantrag bestehen, auch für Liquidatoren (§ 15a InsO). Bitte sofort an eine Kanzlei für Insolvenzrecht wenden.",
  einlagenOffen: "Das Stammkapital ist nicht voll eingezahlt.",
  ausschuettungInLiquidation: "Nach der Auflösung wurde oder wird vor der Schlussverteilung schon etwas an Gesellschafter gezahlt, auch ein Gewinn aus einem früheren Jahr, ein Abschlag oder ein Darlehen.",
  sachverteilung: "Gesellschafter bekommen statt Geld auch Gegenstände, Rechte oder Forderungen.",
  andereVerteilung: "Der Gesellschaftsvertrag oder ein Beschluss verteilt den Rest anders als nach den Geschäftsanteilen, oder die GmbH hält eigene Anteile.",
  streitigeSchulden: "Eine Schuld ist streitig, noch nicht fällig oder der Gläubiger meldet sich nicht, sodass Geld hinterlegt oder Sicherheit geleistet werden muss.",
  gesellschafterSchuldet: "Ein Gesellschafter oder eine ihm nahestehende Person schuldet der GmbH Geld.",
  verdeckteAusschuettung: "Gesellschafter oder ihnen nahestehende Personen kaufen etwas unter Wert, oder die GmbH zahlt ihnen mehr als üblich.",
  glaeubigerVerzichtet: "Ein Gläubiger verzichtet auf sein Geld, auch ein Gesellschafter auf sein Darlehen.",
  immobilien: "Der GmbH gehört ein Grundstück oder Gebäude.",
  beteiligungen: "Die GmbH hält Anteile an anderen Gesellschaften, Fonds, Wertpapiere oder Krypto, oder es gibt einen Organkreis.",
  steuerabzug: "Die GmbH bekommt Zinsen oder andere Erträge, von denen schon Kapitalertragsteuer abgezogen ist.",
  andereSteuerwerte: "Ein Posten hat in der Steuerbilanz einen anderen Wert als in der Handelsbilanz.",
  abweichendesWirtschaftsjahr: "Das Geschäftsjahr war vor der Auflösung nicht das Kalenderjahr. Ein kurzes Geschäftsjahr bis zur Auflösung ist erlaubt.",
  mehrereGemeinden: "Es gab oder gibt Betriebsstätten in mehreren Gemeinden oder im Ausland, oder die GmbH zieht während der Liquidation um.",
  hoheFinanzierungskosten: "Zinsen, Mieten, Leasing und Lizenzen kosten in der ganzen Liquidation zusammen mehr als 200.000 €, oder andere Beträge sind bei der Gewerbesteuer hinzuzurechnen oder zu kürzen, z. B. Spenden.",
  verlusteUnsicher: "In den letzten fünf Jahren haben mehr als 50 % der Anteile den Besitzer gewechselt, und es gibt Verlustvorträge.",
  nichtKlein: "Die GmbH ist mittelgroß oder groß, oder ihr Abschluss muss geprüft werden.",
  auslandGesellschafter: "Ein Gesellschafter wohnt oder sitzt nicht in Deutschland.",
  nichtPrivatvermoegen: "Ein Mensch hält seine Anteile in einem Betrieb oder über eine Personengesellschaft oder Treuhand.",
} as const;
export type LiquidationAusschluss = keyof typeof LIQUIDATION_AUSSCHLUESSE;

export const VERMOEGEN_ARTEN = ["bank", "forderung", "gegenstand"] as const;
export const SCHULD_ARTEN = ["verbindlichkeit", "rueckstellung", "steuer", "umsatzsteuer", "gesellschafterdarlehen"] as const;
export const STICHTAGE = ["kalenderjahr", "zwoelf-monate"] as const;

export interface Vermoegen {
  name: string;
  art: (typeof VERMOEGEN_ARTEN)[number];
  /** Wert in der letzten Bilanz vor der Auflösung */
  buchwert: Cent;
  /** Wert in der Eröffnungsbilanz, nie höher als der Buchwert */
  eroeffnung: Cent;
}

export interface Schuld {
  name: string;
  art: (typeof SCHULD_ARTEN)[number];
  betrag: Cent;
}

export const VORGANG_ARTEN = ["einzug", "verkauf", "abwertung", "zahlung", "aufloesung-rueckstellung", "ertrag", "kosten", "umsatzsteuer-zahlung", "umsatzsteuer-erstattung", "steuer-vorauszahlung"] as const;

interface Basis { datum: Tag }
export type Liquidationsvorgang =
  /** Forderung geht ganz oder teilweise auf dem Konto ein */
  | (Basis & { art: "einzug"; posten: string; betrag: Cent })
  /** Ein ganzer Gegenstand wird verkauft */
  | (Basis & { art: "verkauf"; posten: string; netto: Cent; umsatzsteuer: Cent; bezahltAm: Tag })
  /** Ein Posten ist weniger wert, auch: Forderung fällt aus */
  | (Basis & { art: "abwertung"; posten: string; betrag: Cent })
  /** `umsatzsteuer` nur bei Rückstellungen: Vorsteuer aus der Rechnung, die danach kommt */
  | (Basis & { art: "zahlung"; posten: string; betrag: Cent; umsatzsteuer: Cent })
  | (Basis & { art: "aufloesung-rueckstellung"; posten: string; betrag: Cent; zaehltFuerSteuer: boolean })
  | (Basis & { art: "ertrag" | "kosten"; was: string; netto: Cent; umsatzsteuer: Cent; bezahltAm: Tag; zaehltFuerSteuer: boolean })
  | (Basis & { art: "umsatzsteuer-zahlung" | "umsatzsteuer-erstattung" | "steuer-vorauszahlung"; betrag: Cent });

export interface Liquidationsgesellschafter {
  name: string;
  art: "mensch" | "gmbh";
  /** Summe der Nennbeträge der eigenen Geschäftsanteile */
  nennbetrag: Cent;
  /** Mensch: Anschaffungskosten. GmbH: Buchwert der Beteiligung in der Steuerbilanz */
  anschaffungskosten: Cent;
  /** Tag der Einbringung zu Buch- oder Zwischenwerten, sonst null */
  eingebrachtAm: Tag | null;
  /** nur Mensch */
  kirchensteuer: boolean;
  /** nur Mensch: Zählt ein Verlust nach § 17 Abs. 2 Satz 6 EStG? */
  verlustZaehlt: boolean;
  /** nur GmbH */
  hebesatz: number;
}

export interface Liquidation {
  firma: string;
  rechtsform: "gmbh" | "ug";
  stammkapital: Cent;
  einlagekonto: Cent;
  sonderausweis: Cent;
  verlustvortragKoerperschaftsteuer: Cent;
  verlustvortragGewerbesteuer: Cent;
  hebesaetze: ReadonlyMap<number, number>;
  beschluss: Tag;
  /** Erster Tag der Liquidation */
  aufloesung: Tag;
  glaeubigeraufruf: Tag;
  /** Tag der Schlussverteilung und der Schlussbilanz */
  verteilung: Tag;
  abschluesse: (typeof STICHTAGE)[number];
  vermoegen: Vermoegen[];
  schulden: Schuld[];
  vorgaenge: Liquidationsvorgang[];
  gesellschafter: Liquidationsgesellschafter[];
}

/** Erkennt das Programm nicht immer selbst */
export const LIQUIDATION_NICHT_UNTERSTUETZT: readonly string[] = [
  "Gesellschafterdarlehen, die nicht ganz zurückgezahlt werden",
  "Liquidationen, die länger als drei Jahre dauern",
  "Auflösung im Lauf des Jahres ohne kurzes Geschäftsjahr bis zur Auflösung",
  "Menschen mit weniger als 1 % der Anteile und Gesellschaften mit weniger als 15 %",
  "Löschung ohne Vermögen (§ 394 FamFG), Nachtragsliquidation und Fortsetzung der GmbH",
  "Verschmelzung und Verkauf: Das Programm nennt nur die Folgen und rechnet sie nicht",
  "Steuer bei laufender Sperrfrist: Das Programm warnt nur. Die Folgen eines Anteilstauschs rechnet „anteilstausch“",
  "Kirchensteuer, Sparer-Pauschbetrag und der persönliche Steuersatz der Gesellschafter",
  "Steuererklärungen, E-Bilanz, Anhang und Lagebericht für die Liquidation. Das Programm liefert nur die Zahlen",
  "Umsatzsteuer: Das Programm führt nur das Konto. Die Meldungen rechnet „ustva“",
  "Arbeitsrecht, Verträge, Kosten für Notar und Register",
];
