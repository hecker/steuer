/** Die Einbringungsdatei: Aus einem Einzelunternehmen wird eine GmbH. Der ganze Betrieb geht gegen neue Anteile über, oder nur einzelne Dinge. */
import type { Antwort, Nachweis, Zeitangabe } from "../anteilstausch/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const EINBRINGUNG_FORMAT = "steuern-einbringung/1";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const EINBRINGUNG_AUSSCHLUESSE = {
  mehrerePersonen: "Der Betrieb gehört nicht dir allein, sondern z. B. einer GbR, OHG oder Erbengemeinschaft.",
  nurTeil: "Es geht um einen Teil eines Betriebs, der für sich allein laufen kann (Teilbetrieb), oder du hast mehrere Betriebe.",
  ausland: "Du, der Betrieb oder die GmbH sitzt im Ausland, oder zum Betrieb gehört dort etwas.",
  grundstueck: "Zum Betrieb gehört ein Grundstück, ein Gebäude oder ein Teil davon, auch ein Arbeitszimmer im eigenen Haus. Nicht gemeint ist ein Raum bis 30 m² oder bis 40.000 € Wert, den du nie in den Betrieb aufgenommen hast (§ 8 EStDV).",
  beteiligungen: "Zum Betrieb gehören Anteile an Firmen, Wertpapiere oder Kryptowerte.",
  andereGesellschafter: "An der GmbH ist oder wird noch jemand anderes beteiligt.",
  gehoertHolding: "Die GmbH gehört schon deiner Holding oder einer anderen Firma. Dann bekommst nicht du die neuen Anteile, und der Weg hier passt nicht.",
  ruecklagen: "Im Betrieb gibt es steuerfreie Rücklagen, einen Investitionsabzugsbetrag oder Gewinn, der nach § 34a EStG niedrig besteuert wurde.",
  pension: "Der Betrieb hat Pensionen zugesagt, oder ein Vertrag mit Angehörigen oder der GmbH hängt am Betrieb, z. B. ein Nießbrauch oder eine stille Beteiligung.",
  zwischenwert: "Die GmbH soll freiwillig mehr als den Buchwert, aber weniger als den vollen Wert ansetzen.",
  landOderKammer: "Es geht um Land- oder Forstwirtschaft oder um einen Beruf mit Kammer, z. B. Arztpraxis, Kanzlei oder Architekturbüro.",
  schuldenZurueck: "Schulden des Betriebs sollen bei dir bleiben, oder die GmbH übernimmt private Schulden.",
  rueckzahlung: "Der Betrieb gehört zu einer Umwandlung, Erbschaft oder Schenkung, für die noch eine Sperrfrist läuft.",
} as const;
export type EinbringungAusschluss = keyof typeof EINBRINGUNG_AUSSCHLUESSE;

/**
 * anlage: Geräte, Möbel, Auto, gekaufte Software. selbst-geschaffen: eigene Software, Domain, Marke. kunden: Kundenstamm, Ruf, Firmenwert.
 * forderung: offene Rechnung an Kunden. erstattung: Vorsteuer oder anderes Geld, das der Betrieb noch bekommt. vorausbezahlt: bezahlt für die Zeit nach dem Stichtag.
 */
export const DINGARTEN = ["anlage", "selbst-geschaffen", "kunden", "ware", "forderung", "erstattung", "vorausbezahlt", "geld"] as const;
export type Dingart = (typeof DINGARTEN)[number];

export interface Ding {
  name: string;
  art: Dingart;
  /** Wert in der Steuerbilanz zum Stichtag. Eine offene Rechnung zählt mit Umsatzsteuer. */
  buchwert: Cent;
  /** Echter Wert, null: nicht bekannt. Das Programm schätzt nie. */
  wert: Cent | null;
  /** Braucht der Betrieb es, um so weiterzulaufen wie bisher? */
  wesentlich: Antwort;
}

/** rechnung: offene Rechnungen und andere Kosten. erhalten: Anzahlungen und Geld für die Zeit danach */
export const SCHULDARTEN = ["kredit", "rechnung", "umsatzsteuer", "rueckstellung", "erhalten"] as const;
export type Schuldart = (typeof SCHULDARTEN)[number];
export interface Betriebsschuld { name: string; art: Schuldart; betrag: Cent }

export const EINBRINGUNGSWEGE = ["sachgruendung", "sachkapitalerhoehung", "aufgeld", "ausgliederung"] as const;
export type Einbringungsweg = (typeof EINBRINGUNGSWEGE)[number];

export interface Betriebseinbringung {
  weg: Einbringungsweg;
  /** Steuerlicher Übertragungsstichtag */
  stichtag: Tag;
  vertragAm: Tag;
  /** Tag, an dem Nutzen und Lasten auf die GmbH übergehen */
  uebergangAm: Tag;
  /** Nur bei der Ausgliederung: Anmeldung zum Handelsregister */
  anmeldungAm: Tag | null;
  /** Nennbetrag der neuen Anteile, die es für den Betrieb oder zusammen mit ihm gibt */
  neueAnteile: Cent;
  /** Nur beim Aufgeld: Geld, das du für die neuen Anteile einzahlst */
  bareinlage: Cent;
  /** Entsteht die GmbH erst mit diesem Vertrag? */
  neueGmbh: boolean;
  /** Nennbetrag der Anteile, die du an einer bestehenden GmbH schon hast */
  alteAnteile: Cent;
  /** Wert des ganzen Betriebs, der übergeht, mit Kunden und Schulden. null: noch nicht bewertet */
  wertBetrieb: Cent | null;
  kosten: Cent;
  /** Geld, Darlehen und anderes, das du neben den Anteilen bekommst */
  sonstigeGegenleistung: Cent;
  /** Nach dem Stichtag bis zum Übergang */
  entnahmen: Cent;
  einlagen: Cent;
  /** Namen der Dinge, die bei dir bleiben und danach privat sind */
  bleibt: string[];
  antragGestellt: Zeitangabe;
  schlussbilanzAbgegeben: Zeitangabe;
  nachweise: Nachweis[];
}

export const UEBERTRAGUNGSWEGE = ["verkauf", "ohne-geld", "ueberlassen"] as const;
export interface Uebertragung {
  ding: string;
  weg: (typeof UEBERTRAGUNGSWEGE)[number];
  /** Nur beim Verkauf, ohne Umsatzsteuer */
  preis: Cent;
  /** In den letzten drei Jahren gekauft oder gebaut? */
  inDreiJahren: Antwort;
}

/** Einzelne Dinge gehen auf die GmbH über. Eine leere Liste heißt: neu anfangen und den alten Betrieb auslaufen lassen. */
export interface Einzeln {
  am: Tag;
  /** Tag beim Notariat, wenn die GmbH für den Wechsel neu gegründet wird. null: gibt es schon, oder noch kein Tag */
  gruendungAm: Tag | null;
  uebertragungen: Uebertragung[];
  /** Arbeitet die GmbH mit deinen bisherigen Kunden weiter? */
  gleicheKunden: Antwort;
  /** Zu versteuerndes Einkommen in diesem Jahr ohne den Wechsel. null: Die Steuer wird nicht gerechnet. */
  einkommen: Cent | null;
}

/** Für die Einkommensteuer im Jahr des Stichtags */
export interface Steuerangaben {
  /** Zu versteuerndes Einkommen ohne den Wechsel, mit dem laufenden Gewinn des Betriebs */
  einkommen: Cent;
  zusammen: boolean;
  geburtstag: Tag;
  dauerndBerufsunfaehig: boolean;
  freibetragGenutzt: boolean;
  ermaessigterSatzGenutzt: boolean;
}

export interface Einbringungsdatei {
  person: string;
  betrieb: string;
  gesellschaft: string;
  rechtsform: "gmbh" | "ug";
  gewinnermittlung: "euer" | "bilanz";
  beschaeftigte: boolean;
  dinge: Ding[];
  schulden: Betriebsschuld[];
  einbringung: Betriebseinbringung | null;
  einzeln: Einzeln | null;
  steuer: Steuerangaben | null;
  /** Anteile an der GmbH sollen später in die eigene Holding. am: null, wenn noch kein Tag feststeht */
  holding: { name: string; am: Tag | null } | null;
}

export const EINBRINGUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Den Wert des Betriebs oder einzelner Dinge bestimmen: Das Programm schätzt ihn nie",
  "Prüfen, ob etwas wesentlich ist und ob die GmbH wirklich den ganzen Betrieb bekommt",
  "Verträge, Gesellschaftsvertrag, Sachgründungsbericht, Übergangsbilanz und die Arbeit von Notariat und Handelsregister",
  "Gewerbesteuer, Kirchensteuer und Zinsen",
  "Ob sich eine GmbH lohnt, und die laufenden Steuern danach. Das rechnet „betriebsvergleich“",
  "Umsatzsteuer auf einzelne Dinge, die an die GmbH gehen",
  "Offene Rechnungen an Kunden, die bei dir bleiben, während der Betrieb übergeht",
  "Der Gewinn aus dem Verkauf der Anteile selbst und der Gewinn der Holding",
  "Nach dem Stichtag entnommene Dinge. Nur entnommenes Geld wird gerechnet",
];
