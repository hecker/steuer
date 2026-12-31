import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const FORMAT = "steuern-buchungen/1";

export const RECHTSFORMEN = ["einzelunternehmen", "freiberufler", "ug", "gmbh"] as const;
export type Rechtsform = (typeof RECHTSFORMEN)[number];

export const UMSATZSTEUER_ARTEN = ["ist", "soll", "kleinunternehmer"] as const;
export type UmsatzsteuerArt = (typeof UMSATZSTEUER_ARTEN)[number];

export const RHYTHMEN = ["monat", "quartal", "befreit"] as const;
export type Rhythmus = (typeof RHYTHMEN)[number];

export interface Firma {
  name: string;
  rechtsform: Rechtsform;
  umsatzsteuer: UmsatzsteuerArt;
  voranmeldung: Rhythmus;
  dauerfristverlaengerung: boolean;
  sondervorauszahlung: Cent | null;
  gruendung: Tag | null;
  gesamtumsatzVorjahr: Cent | null;
  /** Erster Tag der heutigen Besteuerung, getrennt nur nach Kleinunternehmer und normal. immer: nie gewechselt. null: nicht angegeben */
  umsatzsteuerSeit: Tag | "immer" | null;
}

export const EINNAHME_FAELLE = {
  "regel-19": 19,
  "regel-7": 7,
  "steuerfrei-mit-vorsteuer": 0,
  "steuerfrei-ohne-vorsteuer": 0,
  "eu-lieferung": 0,
  "eu-leistung": 0,
  "ausland": 0,
  "13b-kunde-schuldet": 0,
  "kleinunternehmer": 0,
  "kein-umsatz": 0,
} as const;
export type EinnahmeFall = keyof typeof EINNAHME_FAELLE;

/** Steuersatz, der auf der Rechnung steht oder den der Leistungsempfänger selbst berechnet. */
export const AUSGABE_FAELLE = {
  "inland-19": 19,
  "inland-7": 7,
  "ohne-umsatzsteuer": 0,
  "13b-eu-19": 19,
  "13b-eu-7": 7,
  "13b-drittland-19": 19,
  "13b-drittland-7": 7,
  "eu-erwerb-19": 19,
  "eu-erwerb-7": 7,
} as const;
export type AusgabeFall = keyof typeof AUSGABE_FAELLE;

/** Kategorien der Ausgaben. Die Namen sind zugleich die Schlüssel der Formularzeilen im Wissen. */
export const KATEGORIEN = [
  "waren", "fremdleistungen", "personal", "miete", "grundstueck", "telekommunikation", "reise", "fortbildung",
  "beratung", "mieteBeweglich", "reparatur", "beitraege", "edv", "arbeitsmittel", "entsorgung",
  "verpackungTransport", "werbung", "schuldzinsenAnlage", "schuldzinsenUebrige", "geschenke", "bewirtung",
  "fahrtkosten", "nichtAbziehbar", "uebrige",
] as const;
export type Kategorie = (typeof KATEGORIEN)[number];

export const ANLAGE_GRUPPEN = ["buero", "andere", "immateriell"] as const;
export type AnlageGruppe = (typeof ANLAGE_GRUPPEN)[number];

export const ABSCHREIBUNGEN = ["gwg", "linear", "digital-1-jahr"] as const;
export type Abschreibung = (typeof ABSCHREIBUNGEN)[number];

/** Was gemischt genutzt wird. Fahrzeuge und Räume haben eigene Regeln und werden mit einer Erklärung abgelehnt. */
export const NICHT_TEILBAR = {
  fahrzeug: "Fahrzeuge werden nicht unterstützt, auch kein Fahrrad oder E-Bike. Für die private Nutzung gelten eigene Regeln (z. B. 1-%-Regelung oder Fahrtenbuch).",
  arbeitszimmer: "Arbeitszimmer und andere Räume werden nicht unterstützt. Für die Arbeit zu Hause gibt es die Tagespauschale (Art „homeoffice“).",
} as const;
export const GEMISCHT_GEGENSTAENDE = ["geraet", "vertrag"] as const;
export type GemischtGegenstand = (typeof GEMISCHT_GEGENSTAENDE)[number];

/** Laufende Kosten, die betrieblich und privat sind, z. B. ein Handyvertrag */
export interface GemischteKosten {
  gegenstand: GemischtGegenstand;
  betrieblichProzent: number;
}

/** Gerät, das betrieblich und privat genutzt wird. Einkommensteuer und Umsatzsteuer ordnen unabhängig voneinander zu. */
export interface GemischtesGeraet {
  gegenstand: "geraet";
  /** betrieblicher Anteil in diesem Jahr */
  betrieblichProzent: number;
  einkommensteuer: "betrieb" | "privat";
  /** ganz: volle Vorsteuer, Privatnutzung wird versteuert. anteilig: Vorsteuer nur für den betrieblichen Teil. */
  umsatzsteuer: "ganz" | "anteilig" | "keine";
  /** nur bei „anteilig“: beim Kauf zugeordneter Teil */
  umsatzsteuerProzent: number | null;
  /** nur bei „ganz“: Zeitraum, über den die Privatnutzung versteuert wird */
  verteilungJahre: number | null;
}

interface Basis {
  id: string;
  text: string;
  /** Freie Angaben zum Wiederfinden, ohne Einfluss auf die Rechnung */
  beleg: string | null;
  notiz: string | null;
}

/** Regelmäßig wiederkehrende Zahlung um den Jahreswechsel (§ 11 EStG). */
export interface Wiederkehrend {
  gehoertZuJahr: number;
  faelligkeit: Tag;
}

interface MitBeleg extends Basis {
  netto: Cent;
  /** Steuer laut Rechnung. Bei § 13b und EU-Erwerb 0, denn dort weist die Rechnung keine deutsche Steuer aus. */
  steuer: Cent;
  rechnungsdatum: Tag;
  leistungsdatum: Tag;
  /** null: noch nicht bezahlt */
  zahlungsdatum: Tag | null;
  korrektur: boolean;
  /** Nur bei `korrektur`: War das Geld schon geflossen, zählt der Tag der Rückzahlung statt der Änderung. null: nicht angegeben, wird bei Bedarf erfragt. */
  rechnungBezahlt: boolean | null;
  wiederkehrend: Wiederkehrend | null;
}

export interface Einnahme extends MitBeleg {
  art: "einnahme";
  steuerfall: EinnahmeFall;
  ustIdKunde: string | null;
  /** Stand am Tag der Zahlung. Nur nötig, wenn das Geld in einem früheren Jahr kam als die Leistung. null: nicht angegeben */
  zahlungAlsKleinunternehmer: boolean | null;
}

interface Eingang extends MitBeleg {
  steuerfall: AusgabeFall;
  /** false: Vorsteuer darf nicht abgezogen werden */
  vorsteuerabzug: boolean;
  /** tatsächlich abgebuchter Eurobetrag, wenn er wegen Fremdwährung abweicht */
  zahlbetrag: Cent | null;
  /**
   * Stand beim Kauf, wenn er in einem früheren Jahr liegt. Bei `korrektur` der Stand beim ursprünglichen Kauf.
   * Nach dem Lesen aus `umsatzsteuerSeit` ergänzt. null: nicht bekannt
   */
  kaufAlsKleinunternehmer: boolean | null;
}

export interface Ausgabe extends Eingang {
  art: "ausgabe";
  kategorie: Kategorie;
  empfaenger: string | null;
  /** Pfand oder Rabatt mit eigenem Steuersatz in einer normalen Rechnung. Der Betrag ist negativ, es gelten dieselben Tage und Regeln wie für den Rest der Rechnung. */
  negativerTeil: boolean;
  gemischteNutzung: GemischteKosten | null;
}

export const ABGANG_ARTEN = ["verkauf", "entnahme", "verschrottung", "verlust"] as const;
export type AbgangArt = (typeof ABGANG_ARTEN)[number];

export const KEINE_VORSTEUER_WEIL = ["rechnung", "andere-gruende"] as const;

export interface Verkauf {
  art: "verkauf";
  datum: Tag;
  steuerfall: EinnahmeFall;
  ustIdKunde: string | null;
  netto: Cent;
  steuer: Cent;
  /** Teil des Preises ohne Umsatzsteuer, weil das Gerät nur anteilig dem Unternehmen zugeordnet ist. Sonst 0. */
  nichtSteuerbar: Cent;
  rechnungsdatum: Tag | null;
  /** null: noch nicht bezahlt */
  zahlungsdatum: Tag | null;
  /** Stand am Tag der Zahlung. Nur nötig, wenn das Geld in einem früheren Jahr kam als der Verkauf. null: nicht angegeben */
  zahlungAlsKleinunternehmer: boolean | null;
  /** Warum aus dem Kauf keine Vorsteuer abziehbar war. Nur nötig, wenn davon eine Berichtigung nach § 15a UStG abhängt. */
  keineVorsteuerWeil: (typeof KEINE_VORSTEUER_WEIL)[number] | null;
}

export interface Entnahme {
  art: "entnahme";
  datum: Tag;
  /** Wert für den Betrieb (§ 6 Abs. 1 Nr. 4 EStG) */
  teilwert: Cent | null;
  /** heutiger Einkaufspreis ohne Umsatzsteuer (§ 10 Abs. 4 Satz 1 Nr. 1 UStG) */
  einkaufspreis: Cent | null;
  /** wie beim Verkauf: Nur der Grund entscheidet, ob Umsatzsteuer anfallen kann (§ 3 Abs. 1b Satz 2 UStG). */
  keineVorsteuerWeil: (typeof KEINE_VORSTEUER_WEIL)[number] | null;
}

export type Abgang =
  | Verkauf
  | Entnahme
  | { art: "verschrottung"; datum: Tag }
  /** zerstört, gestohlen oder verloren. Bei privater Nutzung mindert der Restbuchwert den Gewinn nicht (R 4.7 Abs. 1 EStR). */
  | { art: "verlust"; datum: Tag; beiPrivaterNutzung: boolean };

export interface Anlage extends Eingang {
  art: "anlage";
  gruppe: AnlageGruppe;
  abschreibung: Abschreibung;
  nutzungsdauerJahre: number | null;
  buchwertVorjahr: Cent | null;
  gemischteNutzung: GemischtesGeraet | null;
  abgang: Abgang | null;
}

/** Zahlung an das Finanzamt oder Erstattung vom Finanzamt. */
export interface Umsatzsteuerzahlung extends Basis {
  art: "umsatzsteuer";
  richtung: "gezahlt" | "erstattet";
  betrag: Cent;
  zahlungsdatum: Tag;
  fuer: string;
  lastschrift: boolean;
}

export interface Privat extends Basis {
  art: "privatentnahme" | "privateinlage";
  betrag: Cent;
  zahlungsdatum: Tag;
}

export interface Homeoffice extends Basis {
  art: "homeoffice";
  tage: number;
}

export interface Kilometer extends Basis {
  art: "kilometer";
  kilometer: number;
}

export type Buchung = Einnahme | Ausgabe | Anlage | Umsatzsteuerzahlung | Privat | Homeoffice | Kilometer;

/** Fälle mit eigenen Regeln zum Voranmeldungszeitraum. Nur „keiner“ wird gerechnet. */
export const SONDERFAELLE = ["keiner", "vorratsgesellschaft", "firmenmantel", "umwandlung", "organschaft"] as const;
export type Sonderfall = (typeof SONDERFAELLE)[number];

/** Angaben für Voranmeldungszeitraum und Sondervorauszahlung. null: nicht angegeben, wird bei Bedarf erfragt. */
export interface Umsatzsteuerangaben {
  /** Umsatzsteuer des Vorjahres nach Abzug der Vorsteuer, negativ bei Überschuss */
  steuerVorjahr: Cent | null;
  /** nur bei Beginn in diesem Jahr: erwartete Umsatzsteuer vom Beginn bis Dezember */
  erwarteteSteuer: Cent | null;
  /** nur steuerfreie Umsätze ohne Vorsteuerabzug, also keine festzusetzende Umsatzsteuer */
  nurSteuerfreieUmsaetze: boolean | null;
  sonderfall: Sonderfall | null;
  /** Kennzahl 83 je Voranmeldung des Vorjahres */
  voranmeldungenVorjahr: readonly { zeitraum: string; betrag: Cent }[] | null;
  /** Kennzahl 39 im Dezember des Vorjahres */
  sondervorauszahlungVorjahr: Cent | null;
}

/** Monate als "JJJJ-MM", beide eingeschlossen. bis null: gilt weiter */
export interface Zeitspanne {
  seit: string;
  bis: string | null;
}

/** Angaben für die Zusammenfassende Meldung, die sich nicht aus den Buchungen des Jahres ergeben */
export interface ZmAngaben {
  /** Waren in andere EU-Länder je Quartal des Vorjahres. null: nicht angegeben */
  warenVorjahr: readonly { zeitraum: string; betrag: Cent }[] | null;
  /** freiwillig je Monat statt je Quartal (§ 18a Abs. 1 Satz 4 UStG) */
  warenMonatlich: Zeitspanne | null;
  /** Leistungen im eigenen Monat statt im letzten Monat des Quartals (§ 18a Abs. 3 UStG) */
  leistungenMonatlich: Zeitspanne | null;
}

/** Geprüfte einfache Buchführung eines Jahres. Entsteht nur durch `leseBuchhaltung`. */
export interface Buchhaltung {
  jahr: number;
  firma: Firma;
  buchungen: readonly Buchung[];
  umsatzsteuerangaben?: Umsatzsteuerangaben | null;
  zusammenfassendeMeldung?: ZmAngaben | null;
}
