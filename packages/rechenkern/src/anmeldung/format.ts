/** Die Anmeldungsdatei: ein neues Unternehmen beim Finanzamt anmelden (§§ 137, 138 AO), mit Umsatzsteuer-Identifikationsnummer (§ 27a UStG). */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

export const ANMELDUNG_FORMAT = "steuern-anmeldung/1";

export const ANMELDUNG_ARTEN = ["einzelunternehmen", "freiberufler", "gmbh", "ug"] as const;
export type Anmeldungsart = (typeof ANMELDUNG_ARTEN)[number];

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab und nennt den Grund. */
export const ANMELDUNG_AUSSCHLUESSE = {
  ausland: ["Du wohnst im Ausland, oder Sitz, Geschäftsleitung oder eine Betriebsstätte liegt dort.", "Dann gelten andere Fragebögen und oft ein anderes Finanzamt (Umsatzsteuerzuständigkeitsverordnung)."],
  personengesellschaft: ["Mehrere gründen zusammen ohne GmbH oder UG, z. B. als GbR, oder du beteiligst dich an einer Personengesellschaft.", "Dafür gibt es einen eigenen Fragebogen."],
  landwirtschaft: ["Es geht um Land- und Forstwirtschaft.", "Dort gelten eigene Regeln für Gewinn und Umsatzsteuer (§ 13a EStG, § 24 UStG)."],
  uebernahme: ["Du übernimmst einen Betrieb oder wesentliche Teile davon, z. B. durch Kauf, Erbe, Schenkung, Pacht, Einbringung oder Umwandlung. Auch: Das Stammkapital ist nicht nur Geld.", "Dann braucht das Finanzamt Verträge und Angaben zum Vorgänger, und für die Umsatzsteuer gelten eigene Regeln (§ 1 Abs. 1a UStG, §§ 20 bis 22 UmwStG). Lass dich vor der Unterschrift beraten."],
  organschaft: ["Die Gesellschaft gehört steuerlich zu einer anderen Firma (Organschaft), oder sie nutzt ein Grundstück oder andere wichtige Dinge ihrer Gesellschafter (Betriebsaufspaltung).", "Dafür fragt der Fragebogen viel mehr ab."],
  mantel: ["Die Gesellschaft wurde auf Vorrat gegründet oder als leere Hülle gekauft.", "Dann gelten eigene Regeln, auch für die Voranmeldung (§ 18 Abs. 2 Satz 5 UStG)."],
  wirtschaftsjahr: ["Das Geschäftsjahr endet nicht am 31.12.", "Das wird nicht unterstützt."],
  weitererBetrieb: ["Du bist schon selbständig oder vermietest etwas, oder du meldest eine Tätigkeit wieder an.", "Für die Umsatzsteuer zählen alle Tätigkeiten zusammen (§ 2 Abs. 1 UStG). Oft gibt es schon eine Steuernummer. Die neue Tätigkeit musst du dem Finanzamt trotzdem innerhalb eines Monats nach dem Beginn mitteilen (§ 138 Abs. 1, 1b und 4 AO). Frag dort, ob es dafür einen neuen Fragebogen braucht."],
} as const satisfies Record<string, readonly [frage: string, grund: string]>;
export type AnmeldungAusschluss = keyof typeof ANMELDUNG_AUSSCHLUESSE;

export interface Anmeldungsdatei {
  name: string;
  art: Anmeldungsart;
  taetigkeit: string;
  /** erster Tag der Tätigkeit, Vorbereitungen zählen mit */
  beginn: Tag;
  /** nur GmbH und UG */
  gesellschaft: { notartermin: Tag; eintragung: Tag | null } | null;
  /** geschätzt, ohne Umsatzsteuer. jahr: vom Beginn bis 31.12. */
  umsatz: { jahr: Cent; folgejahr: Cent };
  /** geschätzt, vor Steuern */
  gewinn: { jahr: Cent; folgejahr: Cent };
  umsatzsteuer: {
    art: "kleinunternehmer" | "normal";
    nurSteuerfreieUmsaetze: boolean;
    /** Umsatzsteuer minus Vorsteuer vom Beginn bis 31.12., negativ bei Überschuss */
    erwarteteSteuer: Cent;
    /** null bei Kleinunternehmern */
    versteuerung: "ist" | "soll" | null;
  };
  ustId: {
    brauche: boolean;
    fragebogenAbgeschickt: Tag | null;
    steuernummerErhalten: boolean;
    /** Tag des eigenen Antrags beim Bundeszentralamt für Steuern */
    antragBzst: Tag | null;
  };
  /** nur Einzelunternehmen und freie Berufe */
  gewinnermittlung: "euer" | "bilanz" | null;
  beschaeftigte: {
    anzahl: number;
    davonMinijobs: number;
    davonFamilie: number;
    beginn: Tag;
    /** Lohnsteuer im ersten vollen Monat */
    lohnsteuerErsterMonat: Cent;
  } | null;
}

export const ANMELDUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob deine Tätigkeit ein freier Beruf oder ein Gewerbe ist. Das entscheidet das Finanzamt, im Zweifel frag dort",
  "Welches Finanzamt zuständig ist. Die Suche steht auf www.bzst.de/gemfa",
  "Zeilennummern und genaue Reihenfolge der Felder. Den Fragebogen gibt es nur elektronisch, geprüft haben wir die Hilfe von „Mein ELSTER“ und den älteren Vordruck für GmbH und UG",
  "Ob deine Schätzungen stimmen und wie hoch die Vorauszahlungen werden",
  "Felder für seltene Fälle: Bauleistungen und Gebäudereinigung, Verkäufe an Privatleute in anderen EU-Ländern (One-Stop-Shop), Zoll",
  "Gewerbeanmeldung, Handelsregister, Transparenzregister, Kammer, Krankenkasse, Berufsgenossenschaft und Erlaubnisse",
  "Betriebsnummer, Anmeldung der Beschäftigten und Lohnabrechnung",
];
