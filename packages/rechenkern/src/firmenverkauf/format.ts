/** Die Verkaufsdatei: Eine Person oder ihre Holding verkauft Anteile an einer GmbH oder UG, geplant oder schon geschehen. */
import type { Antwort } from "../anteilstausch/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";

export const VERKAUF_FORMAT = "steuern-firmenverkauf/1";
export const VERKAEUFER = ["privat", "holding"] as const;
export type Verkaeufer = (typeof VERKAEUFER)[number];

/** Jede Frage muss mit true oder false beantwortet sein. true bricht ab. */
export const VERKAUF_AUSSCHLUESSE = {
  raten: "Der Preis kommt nicht auf einmal: Raten, Rente, ein gestundeter Teil, Geld auf einem Treuhandkonto oder ein Darlehen an den Käufer (R 17 Abs. 7 EStR).",
  preisOffen: "Der Preis steht noch nicht fest: Earn-out, Bonus nach Zielen oder eine spätere Anpassung des Preises. Für Verkäufe ab 2027 gibt es dafür eine neue Regel (§ 17 Abs. 2 Satz 7 EStG).",
  rueckbeteiligung: "Der Verkäufer bekommt Anteile an der Firma des Käufers oder beteiligt sich dort wieder.",
  andereZahlungen: "Der Käufer zahlt auch für etwas anderes als die Anteile, z. B. für ein Wettbewerbsverbot, Beratung, ein Gesellschafterdarlehen oder einen Gewinnanspruch (H 17 Abs. 7 EStH).",
  nichtMarktpreis: "Der Preis ist kein Preis wie unter Fremden, z. B. beim Verkauf an Angehörige, an die eigene Firma oder teilweise geschenkt.",
  ausland: "Verkäufer oder GmbH sitzt oder wohnt im Ausland, ist von dort zugezogen, oder der Preis ist nicht in Euro.",
  eigeneAnteile: "Die GmbH hält eigene Anteile, oder sie ist selbst der Käufer.",
  einlageOffen: "Auf die verkauften Anteile ist das Stammkapital nicht ganz eingezahlt.",
  geldAusEinlagen: "Die GmbH hat Einlagen zurückgezahlt, das Kapital herabgesetzt oder wird aufgelöst (§ 17 Abs. 4 EStG).",
  darlehenOderBuergschaft: "Ein Darlehen an die GmbH oder eine Bürgschaft für sie ist ausgefallen und soll mitzählen (§ 17 Abs. 2a EStG).",
  treuhand: "Jemand hält die Anteile als Treuhänder, oder es gibt Optionen, Vorverträge oder virtuelle Anteile für Mitarbeiter, die beim Verkauf bezahlt werden.",
  weitereVerkaeufe: "In demselben Jahr gibt es noch einen Verkauf von Anteilen an dieser oder einer anderen Firma, beim gemeinsamen Versteuern auch durch den Ehepartner.",
} as const;
export const VERKAUF_AUSSCHLUESSE_PRIVAT = {
  betriebsvermoegen: "Die Anteile gehören zum Vermögen eines Einzelunternehmens oder einer Personengesellschaft, auch bei einer Betriebsaufspaltung (R 17 Abs. 1 EStR).",
  geschenktOderGeerbt: "Die Anteile sind ganz oder teilweise geschenkt oder geerbt (§ 17 Abs. 2 Satz 5 EStG).",
  ausEinbringung: "Die Anteile kamen aus einer Einbringung oder Umwandlung, z. B. Anteile an einer Holding, in die eine GmbH eingebracht wurde. Dafür gilt § 22 UmwStG, siehe den Befehl „anteilstausch“.",
  mitarbeiteranteile: "Die Anteile kamen verbilligt vom Arbeitgeber, oder der Gewinn kann Arbeitslohn sein.",
  besondereSteuer: "Für das Jahr gibt es Besonderheiten bei der Steuer: Elterngeld, Arbeitslosengeld oder ähnliche Zahlungen, ausländische Einkünfte, eine Abfindung mit ermäßigtem Steuersatz oder einen Verlust aus einem anderen Jahr.",
} as const;
export const VERKAUF_AUSSCHLUESSE_HOLDING = {
  ausBetriebseinbringung: "Die Holding hat Anteile an der GmbH bekommen, weil sie einen Betrieb oder einen Teil davon dort eingebracht oder ausgegliedert hat, oder die Anteile kommen aus einer Abspaltung oder anderen Umwandlung. Dann kann ein viel größerer Teil des Gewinns zu versteuern sein als 5 % (§ 22 Abs. 1, § 15 Abs. 2 UmwStG).",
  finanzunternehmen: "Die Holding ist eine Bank oder ein Finanzinstitut, oder einer Bank gehört mehr als die Hälfte der Holding und die Anteile waren von Anfang an zum schnellen Verkauf gedacht (§ 8b Abs. 7 KStG).",
  fruehereAbschreibung: "Die Holding hat die Anteile früher mit Wirkung für die Steuer abgeschrieben (§ 8b Abs. 2 Satz 4 KStG).",
  organschaft: "Zwischen Holding und GmbH oder zwischen Holding und ihrer Mutter gibt es einen Gewinnabführungsvertrag.",
  mehrereGemeinden: "Die Holding hat Betriebsstätten in mehr als einer Gemeinde (§ 28 GewStG).",
  abweichendesJahr: "Das Geschäftsjahr der Holding ist nicht das Kalenderjahr.",
} as const;

/** Gilt für beide */
const NICHT_UNTERSTUETZT: readonly string[] = [
  "Verkauf des Betriebs selbst statt der Anteile (Asset Deal) und Verkauf einer Einzelfirma oder Personengesellschaft",
  "AG, börsennotierte Aktien und Genossenschaften",
  "Kirchensteuer, Zinsen und Vorauszahlungen",
  "Grunderwerbsteuer, wenn der GmbH Grundstücke gehören",
  "Prüfen, ob der Preis stimmt, und alles, was im Kaufvertrag steht",
];
const NUR_PRIVAT: readonly string[] = [
  "Verkauf mit Verlust aus dem Privatvermögen",
  "Privater Verkauf, wenn du in den letzten fünf Jahren immer unter 1 % hattest. Dann gilt die Steuer auf Kapitalerträge",
  "Steuerermäßigungen und Kinderfreibeträge, die sich durch das höhere Einkommen ändern",
];
const NUR_HOLDING: readonly string[] = [
  "Steuer des Gründers nach seinem eigenen Steuersatz, wenn die Sperrfrist verletzt ist",
];
export const VERKAUF_NICHT_UNTERSTUETZT: Readonly<Record<Verkaeufer | "alle", readonly string[]>> = {
  privat: [...NUR_PRIVAT, ...NICHT_UNTERSTUETZT],
  holding: [...NUR_HOLDING, ...NICHT_UNTERSTUETZT],
  alle: [...NUR_PRIVAT, ...NUR_HOLDING, ...NICHT_UNTERSTUETZT],
};

export interface Verkaufsangaben {
  gesellschaft: string;
  stammkapital: Cent;
  nennbetrag: Cent;
  /** Tag, an dem die Anteile wirtschaftlich übergehen. Er entscheidet über das Jahr, nicht die Zahlung. */
  uebergang: Tag;
  kaufpreis: Cent;
  verkaufskosten: Cent;
  /** Privat: Anschaffungskosten. Holding: Buchwert in der Steuerbilanz. Nur für die verkauften Anteile. */
  anschaffungskosten: Cent;
}
export interface Verkaeuferangaben {
  hoechsterAnteil: Prozent;
  zusammen: boolean;
  /** Zu versteuerndes Einkommen des Jahres ohne den Verkauf */
  zuVersteuern: Cent;
}
export interface Holdingangaben {
  name: string;
  hebesatz: number;
  /** Steuerliches Ergebnis des Jahres ohne den Verkauf und vor dem Abzug alter Verluste. Negativ ist ein Verlust. */
  ergebnisKoerperschaftsteuer: Cent;
  ergebnisGewerbesteuer: Cent;
  verlustvortragKoerperschaftsteuer: Cent;
  verlustvortragGewerbesteuer: Cent;
  eingebracht: Antwort;
  /** Nennbetrag der verkauften Anteile, die aus der Einbringung stammen */
  davonEingebracht: Cent;
}
export type Firmenverkaufsdatei = Verkaufsangaben & ({ verkaeufer: "privat"; privat: Verkaeuferangaben } | { verkaeufer: "holding"; holding: Holdingangaben });
