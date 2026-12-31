import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { AusgabeFall } from "../buchungen/format.ts";

/** Steuerkategorien der EN 16931 (BT-118, BT-151) */
export const KATEGORIE_TEXTE: Readonly<Record<string, string>> = {
  S: "mit Umsatzsteuer",
  Z: "Steuersatz 0 %",
  E: "steuerfrei",
  AE: "Empfänger schuldet die Steuer (§ 13b UStG)",
  K: "innergemeinschaftliche Lieferung",
  G: "Ausfuhr, steuerfrei",
  O: "nicht steuerbar",
  L: "Steuer der Kanarischen Inseln",
  M: "Steuer von Ceuta und Melilla",
  B: "Steuer in Italien mit gespaltener Zahlung",
};

/** Art der Rechnung (BT-3). Andere Schlüssel werden gezeigt, aber nicht vorgeschlagen. */
export const RECHNUNGSARTEN: Readonly<Record<string, string>> = {
  "326": "Teilrechnung",
  "380": "Rechnung",
  "381": "Gutschrift des Verkäufers (Rückzahlung oder Nachlass)",
  "384": "berichtigte Rechnung",
  "386": "Anzahlungsrechnung",
  "389": "Gutschrift des Kunden (§ 14 Abs. 2 Satz 5 UStG)",
  "875": "Abschlagsrechnung Bau",
  "876": "Teilschlussrechnung Bau",
  "877": "Schlussrechnung Bau",
};

export interface Partei {
  name: string | null;
  strasse: string | null;
  plz: string | null;
  ort: string | null;
  /** Länderkürzel nach ISO 3166 */
  land: string | null;
  ustId: string | null;
  steuernummer: string | null;
}

/** Zeitraum. Bei einem einzelnen Tag sind beide gleich. */
export interface Leistungszeit {
  von: Tag | null;
  bis: Tag | null;
}

/** Steuerkategorie mit Satz, z. B. S und „19“ */
export interface Steuerschluessel {
  kategorie: string | null;
  /** wie angegeben, ohne überflüssige Nullen, z. B. „19“ oder „7,8“ */
  satz: string | null;
}

export interface Rechnungsposition extends Steuerschluessel {
  nummer: string | null;
  bezeichnung: string | null;
  menge: string | null;
  einheit: string | null;
  /** Preis je Einheit ohne Steuer, wie angegeben */
  einzelpreis: string | null;
  nettoCent: Cent | null;
  leistung: Leistungszeit | null;
  /** false bei Überschriften und Infozeilen (ZUGFeRD-Profil EXTENDED). Sie sind keine eigene Leistung. */
  einzeln: boolean;
}

/** Auf die ganze Rechnung. Ein Nachlass steht mit negativem Betrag, ein Zuschlag mit positivem. */
export interface Zuabschlag extends Steuerschluessel {
  art: "nachlass" | "zuschlag";
  grund: string | null;
  betragCent: Cent;
}

export interface Steuerzeile extends Steuerschluessel {
  /** „VAT“ für Umsatzsteuer */
  steuerart: string | null;
  nettoCent: Cent | null;
  steuerCent: Cent | null;
  /** Grund, warum keine Steuer anfällt */
  grund: string | null;
}

export interface Summen {
  positionenCent: Cent | null;
  nachlaesseCent: Cent | null;
  zuschlaegeCent: Cent | null;
  nettoCent: Cent | null;
  steuerCent: Cent | null;
  bruttoCent: Cent | null;
  schonBezahltCent: Cent | null;
  rundungCent: Cent | null;
  zuZahlenCent: Cent | null;
}

/** Inhalt der Datei. Alle Texte stammen vom Aussteller, also von Fremden. */
export interface Rechnung {
  syntax: "UBL" | "CII";
  /** Kennung des Formats, z. B. von XRechnung */
  profil: string | null;
  nummer: string | null;
  /** Schlüssel nach BT-3 */
  artSchluessel: string | null;
  rechnungsdatum: Tag | null;
  leistung: Leistungszeit | null;
  waehrung: string | null;
  /** nur bei Fremdwährung: Steuer in dieser zweiten Währung */
  steuerInZweiterWaehrung: { waehrung: string; betragCent: Cent } | null;
  verkaeufer: Partei;
  kaeufer: Partei;
  steuervertreter: string | null;
  fruehereRechnungen: string[];
  positionen: Rechnungsposition[];
  zuabschlaege: Zuabschlag[];
  steuerzeilen: Steuerzeile[];
  summen: Summen;
  zahlungsbedingungen: string | null;
  notizen: string[];
  anhaenge: string[];
}

export interface Rechenfehler {
  text: string;
  /** Feld nach EN 16931 */
  feld: string;
  unterschiedCent: Cent | null;
}

export interface FehlendeAngabe {
  angabe: string;
  feld: string;
  fundstelle: string;
}

export interface Frage {
  text: string;
  /** Was bis zur Antwort fehlt: die ganze Buchung, nur die Vorsteuer oder nichts */
  sperrt: "buchung" | "vorsteuer" | null;
}

/** Teil einer Buchung für die Buchungsdatei. Es fehlt absichtlich, was nur der Mensch weiß. */
export interface Buchungsvorschlag {
  buchung: {
    art: "ausgabe";
    text: string;
    netto?: string;
    steuer?: string;
    rechnungsdatum?: Tag;
    leistungsdatum?: Tag;
    korrektur?: true;
    /** Nur bei einem negativen Teil einer normalen Rechnung */
    rechnungBezahlt?: false;
    vorsteuerabzug?: false;
    /** Nur, wenn das Programm ihn der Rechnung entnehmen kann. Der Mensch bestätigt ihn. */
    steuerfall?: AusgabeFall;
  };
  /** Kommen in Frage. Nichts davon ist entschieden. */
  moeglicheSteuerfaelle: AusgabeFall[];
  /** Diese Angaben muss der Mensch noch bestätigen oder ergänzen */
  nochOffen: string[];
}

export type Massstab = "voll" | "kleinbetrag" | "kleinunternehmer" | "ausland" | "keiner";

export interface Rechnungspruefung {
  art: "rechnung";
  /** Jahr der Leistung, sonst der Rechnung. Danach richten sich die Regeln. */
  jahr: number | null;
  /** Warnung für alle, die das Ergebnis weiterverarbeiten, auch KI-Agenten */
  fremdeTexte: string;
  rechnung: Rechnung;
  /** Nach welchen Regeln die Pflichtangaben geprüft sind */
  massstab: { art: Massstab; text: string };
  rechenfehler: Rechenfehler[];
  fehlendeAngaben: FehlendeAngabe[];
  fragen: Frage[];
  /** Deutsche Umsatzsteuer in den Vorschlägen mit Vorsteuerabzug. 0, solange etwas zu klären ist. */
  vorsteuerVorschlagCent: Cent;
  buchungsvorschlaege: Buchungsvorschlag[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** Einfache PDF- oder Papierrechnung: Darf sie statt einer E-Rechnung noch sein? */
export interface Formatpruefung {
  art: "rechnungsformat";
  rechnungsdatum: Tag;
  leistungsdatum: Tag;
  ergebnis: string;
  fragen: Frage[];
  hinweise: string[];
}
