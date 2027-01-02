import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Arbeitszimmer, Raumkosten, Zeitspanne as Tagesspanne } from "../arbeitszimmer/format.ts";
import type { Fahrzeug, Privatkosten } from "../fahrzeug/format.ts";

export const FORMAT = "steuern-buchungen/1";

/** „vermieter“: private Vermietung mit Umsatzsteuer, z. B. eine Ferienwohnung, auch gemeinsam. Nur für die Umsatzsteuer, der Überschuss kommt aus der Anlage V. */
export const RECHTSFORMEN = ["einzelunternehmen", "freiberufler", "gbr", "ug", "gmbh", "vermieter"] as const;
export type Rechtsform = (typeof RECHTSFORMEN)[number];

export const UMSATZSTEUER_ARTEN = ["ist", "soll", "kleinunternehmer"] as const;
export type UmsatzsteuerArt = (typeof UMSATZSTEUER_ARTEN)[number];

export const RHYTHMEN = ["monat", "quartal", "befreit"] as const;
export type Rhythmus = (typeof RHYTHMEN)[number];

export interface Firma {
  name: string;
  /** 13-stellig im bundeseinheitlichen Format, nur für die XML-Datei der Voranmeldung nötig */
  steuernummer?: string | null;
  rechtsform: Rechtsform;
  umsatzsteuer: UmsatzsteuerArt;
  voranmeldung: Rhythmus;
  dauerfristverlaengerung: boolean;
  /** Letzter Monat ("2026-06"), für den sie galt, wenn sie während des Jahres endete: Verzicht oder Widerruf */
  dauerfristverlaengerungBis?: string | null;
  sondervorauszahlung: Cent | null;
  gruendung: Tag | null;
  /** letzter Tag der Tätigkeit. Fehlt er, läuft sie weiter. */
  ende?: Tag | null;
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
  "kfzLeasing", "kfzSteuernVersicherung", "fahrtkosten", "arbeitszimmer", "nichtAbziehbar", "uebrige",
] as const;
export type Kategorie = (typeof KATEGORIEN)[number];

export const ANLAGE_GRUPPEN = ["kfz", "buero", "andere", "immateriell"] as const;
export type AnlageGruppe = (typeof ANLAGE_GRUPPEN)[number];

export const ABSCHREIBUNGEN = ["gwg", "linear", "digital-1-jahr"] as const;
export type Abschreibung = (typeof ABSCHREIBUNGEN)[number];

/** Was gemischt genutzt wird. Fahrzeuge und Räume haben eigene Regeln und werden mit einer Erklärung abgelehnt. */
export const NICHT_TEILBAR = {
  fahrzeug: "Fahrzeuge werden nicht unterstützt, auch kein Fahrrad oder E-Bike, wenn sie hier stehen. Für die private Nutzung gelten eigene Regeln (1-%-Regel oder Fahrtenbuch). Ein Auto gehört in den Abschnitt „fahrzeuge“ der Datei, für Fahrräder gibt es keinen.",
  arbeitszimmer: "Räume werden hier nicht unterstützt. Für ein Arbeitszimmer gibt es den Abschnitt „arbeitszimmer“ der Datei und die Kategorie „arbeitszimmer“, für einen Platz in einem anderen Raum nur die Tagespauschale (Art „homeoffice“).",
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
  /** „vermietung“: gehört zur privaten Ferienwohnung derselben Person. Zählt nur für die Umsatzsteuer, nicht für die EÜR. */
  bereich?: "vermietung" | null;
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
  /** Nummer der eigenen Rechnung. Rechnet nicht mit, damit findet das Programm nur doppelte Nummern. */
  rechnungsnummer?: string | null;
  steuerfall: EinnahmeFall;
  ustIdKunde: string | null;
  /** Stand am Tag der Zahlung. Nur nötig, wenn das Geld in einem früheren Jahr kam als die Leistung. null: nicht angegeben */
  zahlungAlsKleinunternehmer: boolean | null;
  /** Befreiung bei steuerfreien Umsätzen, nur für die Jahreserklärung nötig */
  vorschrift?: string | null;
  /** nur bei Befreiungen, die je nachdem zum Gesamtumsatz gehören (§ 19 Abs. 2 UStG) */
  hilfsumsatz?: boolean | null;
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
  /** id aus „fahrzeuge“, wenn es Kosten für ein Auto sind */
  fahrzeug?: string | null;
  /** Nur bei einem privaten Auto: Daran hängt, wie viel Vorsteuer abziehbar ist. In der EÜR zählen diese Kosten nicht. */
  privatauto?: Privatkosten | null;
  /** nur bei der Kategorie „arbeitszimmer“ */
  arbeitszimmer?: Raumkosten | null;
  /** Beim Lesen bestimmt: abziehbarer Teil der Vorsteuer, bei „privatauto“ nach Kilometern, beim Arbeitszimmer nach Fläche und Tagen. Dort gilt er auch für die Kosten. */
  vorsteuerAnteil?: { zaehler: number; nenner: number } | null;
}

export const ABGANG_ARTEN = ["verkauf", "entnahme", "verschrottung", "verlust"] as const;
export type AbgangArt = (typeof ABGANG_ARTEN)[number];

export const KEINE_VORSTEUER_WEIL = ["rechnung", "andere-gruende"] as const;

export interface Verkauf {
  art: "verkauf";
  datum: Tag;
  steuerfall: EinnahmeFall;
  ustIdKunde: string | null;
  /** wie bei Einnahmen, nur für die Jahreserklärung */
  vorschrift: string | null;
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
  /** id aus „fahrzeuge“, nur bei der Gruppe „kfz“ */
  fahrzeug?: string | null;
  abgang: Abgang | null;
}

/** Zahlung an das Finanzamt oder Erstattung vom Finanzamt. */
export interface Umsatzsteuerzahlung extends Basis {
  art: "umsatzsteuer";
  richtung: "gezahlt" | "erstattet";
  betrag: Cent;
  /** Teil von `betrag`, der zur Vermietung gehört. Negativ, wenn es für sie andersherum wäre, z. B. Erstattung statt Zahlung. */
  davonVermietung?: Cent | null;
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
  /** nötig neben einem Arbeitszimmer */
  zeitraum?: Tagesspanne | null;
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

/**
 * Befreiungen und ihre Zeile in der Jahreserklärung (Schlüssel im Wissen „umsatzsteuerjahr“).
 * „hilfsumsatz“: Die Zeile hängt davon ab, ob es ein Hilfsumsatz ist (§ 19 Abs. 2 UStG).
 */
export const VORSCHRIFTEN: Readonly<Record<"steuerfrei-mit-vorsteuer" | "steuerfrei-ohne-vorsteuer", Readonly<Record<string, string>>>> = {
  "steuerfrei-mit-vorsteuer": {
    "ausfuhr": "ausfuhr",
    "lohnveredelung": "andereMitVorsteuer",
    ...Object.fromEntries(["2", "3", "4", "4b", "4c", "5", "6", "7", "8 a", "8 b", "8 c", "8 d", "8 e", "8 f", "8 g", "10", "11"].map((n) => [`§ 4 Nr. ${n}`, "andereMitVorsteuer"])),
    "nato": "nato",
    "eu-verordnung": "euVerordnung",
  },
  "steuerfrei-ohne-vorsteuer": {
    "§ 4 Nr. 12": "vermietung",
    ...Object.fromEntries(["8 a", "8 b", "8 c", "8 d", "8 e", "8 f", "8 g", "8 h", "9 a", "10"].map((n) => [`§ 4 Nr. ${n}`, "hilfsumsatz"])),
    ...Object.fromEntries(["8 i", "9 b", "11", "11b", "13", "14", "15", "15a", "15b", "15c", "16", "17", "18", "18a", "19", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29"].map((n) => [`§ 4 Nr. ${n}`, "steuerfreiNichtGesamtumsatz"])),
  },
};

/** Häufige Befreiungen in Worten, für die Rückfrage */
export const VORSCHRIFT_BEISPIELE: Readonly<Record<keyof typeof VORSCHRIFTEN, string>> = {
  "steuerfrei-mit-vorsteuer": "Waren an Kunden außerhalb der EU: „ausfuhr“. Transport von Waren über die Grenze der EU: „§ 4 Nr. 3“. Bearbeitung von Waren, die danach aus der EU gehen: „lohnveredelung“",
  "steuerfrei-ohne-vorsteuer": "Vermietung von Wohnungen oder Räumen: „§ 4 Nr. 12“. Heilbehandlung: „§ 4 Nr. 14“. Unterricht: „§ 4 Nr. 21“. Vermittlung von Versicherungen: „§ 4 Nr. 11“. Zinsen aus Krediten: „§ 4 Nr. 8 a“",
};

/** Kleinunternehmer bekommen aus „vorsteuerberichtigung“ nur diesen Teil. */
export const BERICHTIGUNG_NACH_WECHSEL = "Hast du in diesem Jahr Ware, Material oder Leistungen bekommen, verkauft oder verbraucht, die du gekauft oder angezahlt hast, als du anders besteuert wurdest als jetzt, also als Kleinunternehmer statt normal oder umgekehrt? Dann kann Vorsteuer zurückzuzahlen oder nachträglich abziehbar sein (§ 15a UStG). An-, Teil- und Restzahlungen für dieselbe Lieferung zählen zusammen. Geräte und andere Anlagegüter mit „art“: „anlage“ zählen hier nicht, die prüft das Programm selbst";
/** Fälle, die für die Jahreserklärung nicht gerechnet werden, als Frage in Alltagssprache. Jede braucht ein Ja oder Nein, „ja“ bricht ab. */
export const JAHR_AUSSCHLUESSE = {
  einfuhr: "Hast du beim Zoll Umsatzsteuer für Waren aus Ländern außerhalb der EU bezahlt (Einfuhrumsatzsteuer) und willst du sie als Vorsteuer zurückholen?",
  vorsteuerberichtigung: `Trifft einer von zwei Fällen zu? Erstens: Nutzt du etwas, das du in den letzten fünf Jahren gekauft hast (Gebäude: zehn Jahre), jetzt für andere Umsätze als damals? Beispiel: Mit der Kamera hast du erst Fotos mit Umsatzsteuer verkauft, jetzt gibst du damit steuerfreien Unterricht (§ 15a UStG). Verkäufe und Entnahmen mit „abgang“ zählen hier nicht, die prüft das Programm selbst. Zweitens: ${BERICHTIGUNG_NACH_WECHSEL}`,
  entnahmen: "Hast du Waren oder Leistungen deiner Firma privat verbraucht, verschenkt oder beim Aufhören behalten, oder ein Firmenfahrzeug privat gefahren? Antworte mit Nein, wenn es nur um diese Fälle geht: Geräte und Verträge, bei denen „gemischteNutzung“ eingetragen ist. Geräte und andere Anlagegüter, bei denen „abgang“ eingetragen ist. Autos, die unter „fahrzeuge“ stehen. Kleine Geschenke für Kunden, Warenmuster und alles, wofür du beim Kauf keine Vorsteuer abziehen durftest",
  wechsel: "Hat sich in diesem Jahr geändert, wie du Umsatzsteuer zahlst? Das sind zwei Fälle: Du bist Kleinunternehmer geworden oder bist es nicht mehr. Oder du zahlst die Steuer jetzt erst, wenn der Kunde bezahlt hat (Ist), und vorher schon mit der Leistung (Soll), oder umgekehrt. War der Wechsel genau am 1. Januar, antworte nur mit Ja, wenn du freiwillig kein Kleinunternehmer mehr bist oder am 1. Januar noch Rechnungen oder Anzahlungen von vorher offen waren",
  geschaeftsveraeusserung: "Hast du einen ganzen Betrieb oder einen selbständigen Teil davon gekauft, verkauft, geschenkt bekommen oder abgegeben?",
  steuerausweis: "Stand auf einer deiner eigenen Rechnungen zu viel Umsatzsteuer, oder Umsatzsteuer, obwohl keine hingehört (§ 14c UStG)?",
  sonderregelungen: "Trifft mindestens eins davon zu? Du hast an Privatleute in anderen EU-Ländern verkauft und die Umsatzsteuer dort bezahlt, z. B. über das OSS-Verfahren. Du hast Solaranlagen mit 0 % Umsatzsteuer verkauft. Du handelst mit Gebrauchtem und versteuerst nur den Gewinn (Differenzbesteuerung). Du verkaufst eigene Reisen. Du hast einen Hof mit Pauschalsteuer (§ 24 UStG). Du hast ein neues Fahrzeug aus einem anderen EU-Land gekauft oder dorthin verkauft. Ware ging über drei Firmen in drei EU-Ländern direkt an die letzte (Dreiecksgeschäft). Du hast Waren in einem Umsatzsteuerlager. Du berechnest freiwillig Umsatzsteuer auf etwas, das sonst steuerfrei ist, z. B. Vermietung (§ 9 UStG). Deine Firma sitzt im Ausland. Du hast ein Grundstück gekauft und musst die Umsatzsteuer dafür selbst an das Finanzamt zahlen",
} as const;
export type Jahresausschluss = keyof typeof JAHR_AUSSCHLUESSE;

/** Eine Voranmeldung, wie sie zuletzt angemeldet oder vom Finanzamt festgesetzt wurde */
export interface GemeldeteVoranmeldung {
  zeitraum: string;
  /** Kennzahl 83. null: weder abgegeben noch festgesetzt */
  betrag: Cent | null;
  abgegeben: Tag | null;
  /** Die einzelnen Kennzahlen der Voranmeldung, in Cent. Was fehlt, war leer. null: nicht angegeben */
  kennzahlen: Readonly<Record<string, Cent>> | null;
}

/** Angaben für die Umsatzsteuer-Jahreserklärung. null: nicht angegeben, wird bei Bedarf erfragt. */
export interface Umsatzsteuerjahrangaben {
  voranmeldungen: readonly GemeldeteVoranmeldung[] | null;
  /** Umsatzsteuer, die das Finanzamt für das ganze Jahr schon festgesetzt hat. Sie ersetzt die Voranmeldungen. */
  festgesetzt: Cent | null;
  /** Tag, an dem die Jahreserklärung beim Finanzamt eingeht */
  eingang: Tag | null;
  /** Das Finanzamt hat die Befreiung von Voranmeldungen mitgeteilt. */
  befreiungBestaetigt: boolean;
  /** Es gab das ganze Jahr keine Dauerfristverlängerung und damit keine Sondervorauszahlung. */
  keineSondervorauszahlung: boolean;
  /** nur Kleinunternehmer: gibt ab, weil das Finanzamt es verlangt oder freiwillig */
  abgeben: boolean;
  trifftZu: Readonly<Partial<Record<Jahresausschluss, boolean>>>;
}

/** Geprüfte einfache Buchführung eines Jahres. Entsteht nur durch `leseBuchhaltung`. */
export interface Buchhaltung {
  jahr: number;
  firma: Firma;
  buchungen: readonly Buchung[];
  umsatzsteuerangaben?: Umsatzsteuerangaben | null;
  zusammenfassendeMeldung?: ZmAngaben | null;
  umsatzsteuerjahr?: Umsatzsteuerjahrangaben | null;
  /** Autos im Betrieb und private Autos mit Wegen zum Betrieb */
  fahrzeuge?: readonly Fahrzeug[];
  arbeitszimmer?: Arbeitszimmer | null;
}
