/** Die Lohndatei: eine geplante Anstellung oder ein geplantes Geschäftsführergehalt. Sie bereitet vor, sie rechnet keinen Lohn ab. */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";

export const LOHN_FORMAT = "steuern-lohn/1";

export const LOHN_RECHTSFORMEN = ["einzelunternehmen", "freiberufler", "gmbh", "ug"] as const;
export const LOHN_ARTEN = ["minijob", "angestellt", "geschaeftsfuehrung"] as const;
export const SPERRMINORITAETEN = ["keine", "teilweise", "umfassend"] as const;

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const LOHN_AUSSCHLUESSE = {
  ausland: "Die Person wohnt oder arbeitet im Ausland.",
  besonderePerson: "Ausbildung oder Praktikum, auch während eines Studiums, oder die Person ist unter 18 Jahre alt.",
  angehoerige: "Die Person ist mit dir oder einem Gesellschafter verheiratet, verwandt oder verschwägert oder lebt mit ihm zusammen. Das eigene Gehalt als Gesellschafter ist nicht gemeint.",
  kurzfristig: "Die Arbeit ist von vornherein auf höchstens drei Monate oder 70 Arbeitstage im Jahr begrenzt und soll als kurzfristige Beschäftigung frei von Beiträgen sein.",
  privathaushalt: "Die Person arbeitet in deinem Privathaushalt, nicht im Betrieb.",
  leiharbeit: "Du verleihst die Person an andere Firmen, oder sie kommt von einer Zeitarbeitsfirma.",
  weitereMinijobs: "Die Person hat noch einen anderen Minijob oder mehrere Arbeitsverhältnisse bei dir. Minijobs werden zusammengezählt (§ 8 Abs. 2 SGB IV). Ein normaler Hauptjob woanders ist nicht gemeint.",
  mehrAlsFestesGehalt: "Es gibt mehr als einen festen, jeden Monat gleichen Betrag: z. B. Weihnachtsgeld, Provision, Tantieme, Pension, Firmenwagen, Zuschläge oder bezahlte Überstunden. Nur den Wert eines Firmenwagens rechnet der Befehl „firmenwagen“.",
} as const;
export type LohnAusschluss = keyof typeof LOHN_AUSSCHLUESSE;

/** Gilt nicht für Minijobs: Dort zahlt der Arbeitgeber für Studierende und Rentner dieselben Beiträge (§ 249b SGB V, § 172 Abs. 3 SGB VI). */
export const KEIN_MINIJOB_AUSSCHLUESSE = {
  studiumOderRente: "Die Person studiert oder bekommt eine Rente oder Pension. Dann gelten über der Minijob-Grenze andere Beiträge.",
} as const;

/** Nur für ein Gehalt an Gesellschafter in der Geschäftsführung */
export const GEHALT_AUSSCHLUESSE = {
  nichtSelbstBeteiligt: "Die Person hält ihre Anteile nicht selbst, sondern z. B. über eine Holding, oder sie ist gar nicht beteiligt.",
  besondereStimmrechte: "Die Stimmen richten sich nicht nach den Anteilen, oder es gibt Treuhand, Vollmachten, Absprachen über Stimmen oder ein Vetorecht außerhalb des Gesellschaftsvertrags.",
  schonGearbeitet: "Das Gehalt soll auch für Arbeit gelten, die vor dem Vertrag lag.",
} as const;
export type GehaltAusschluss = keyof typeof GEHALT_AUSSCHLUESSE;

interface Arbeit {
  monatslohn: Cent;
  /** in Hundertsteln: 10,50 Stunden sind 1050 */
  wochenstunden: number;
}
export type Beschaeftigung =
  | (Arbeit & { art: "minijob"; gesetzlichKrankenversichert: boolean })
  | (Arbeit & { art: "angestellt" })
  | {
    art: "geschaeftsfuehrung";
    monatsgehalt: Cent;
    /** monatlich, an andere Gesellschafter in der Geschäftsführung zusammen */
    weitereGehaelter: Cent;
    /** Tag der Unterschrift, null, solange es keinen Vertrag gibt */
    vertragAm: Tag | null;
    /** Beschluss der Gesellschafter über Anstellung und Gehalt */
    beschlussAm: Tag | null;
    anteil: Prozent;
    sperrminoritaet: (typeof SPERRMINORITAETEN)[number];
    /** nur bei 100 %: Befreiung von § 181 BGB steht in Satzung und Handelsregister */
    befreiung181: boolean | null;
    /** erwarteter Gewinn eines ganzen Jahres vor diesen Gehältern und vor Steuern */
    gewinnVorGehalt: Cent | null;
  };

export interface Lohndatei {
  arbeitgeber: string;
  rechtsform: (typeof LOHN_RECHTSFORMEN)[number];
  beginn: Tag;
  bereitsArbeitgeber: boolean;
  /** Branche aus § 28a Abs. 4 SGB IV und § 2a SchwarzArbG */
  sofortmeldung: boolean;
  beschaeftigung: Beschaeftigung;
}

export const SOFORTMELDUNG_BRANCHEN = "Bau, Gaststätten und Hotels, Personenbeförderung, Spedition, Transport, Logistik und Lieferdienste, Schausteller, Gebäudereinigung, Messebau, Fleischwirtschaft (nicht das Fleischerhandwerk, z. B. eine Metzgerei), Prostitution, Wachdienste, Friseur und Kosmetik";

/** Erkennt das Programm nicht immer selbst */
export const LOHN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Lohnabrechnung, Nettolohn und Beiträge zur Sozialversicherung je Monat. Dafür brauchst du ein zugelassenes Lohnprogramm oder Lohnbüro",
  "Meldungen an Krankenkasse, Minijob-Zentrale, Berufsgenossenschaft, Bundesagentur für Arbeit und Rentenversicherung. Du machst sie selbst oder dein Lohnprogramm",
  "Ob ein Gehalt angemessen ist. Das entscheidet das Finanzamt im Einzelfall, feste Beträge gibt es nicht",
  "Ob jemand sozialversicherungspflichtig ist. Verbindlich entscheidet das die Deutsche Rentenversicherung Bund",
  "Umlagen für Krankheit, Mutterschaft und Insolvenzgeld und der Beitrag zur Berufsgenossenschaft. Sie kommen zu den genannten Kosten dazu",
  "Mindestlöhne einzelner Branchen und Tarifverträge. Sie können höher sein als der gesetzliche Mindestlohn",
  "Ein Lohn unter dem Mindestlohn, der in den ersten sechs Monaten für vorher Langzeitarbeitslose erlaubt ist (§ 22 Abs. 4 MiLoG)",
  "Arbeitsverträge und andere arbeitsrechtliche Fragen, z. B. Kündigung, Urlaub, Arbeitsschutz und Betriebsrat",
  "Gehalt für Gesellschafter einer GbR oder anderen Personengesellschaft und für dich selbst als Einzelunternehmer. Dort gibt es keinen Lohn an sich selbst",
  "Beschäftigungen, die vor 2027 beginnen",
];
