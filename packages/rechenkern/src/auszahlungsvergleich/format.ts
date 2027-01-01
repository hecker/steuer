/** Die Datei für den Auszahlungsvergleich: derselbe Teil vom Gewinn auf verschiedenen Wegen zum Gesellschafter. */
import { AUSSCHUETTUNG_AUSSCHLUESSE } from "../ausschuettung/format.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { HOLDING_RECHTSFORMEN, Prozent } from "../holding/format.ts";
import { GEHALT_AUSSCHLUESSE, KEIN_MINIJOB_AUSSCHLUESSE, LOHN_AUSSCHLUESSE, type SPERRMINORITAETEN } from "../lohn/format.ts";

export const AUSZAHLUNGSVERGLEICH_FORMAT = "steuern-auszahlungsvergleich/1";

/** Jede Frage muss mit true oder false beantwortet sein. Ein true bricht ab. */
export const AUSZAHLUNG_AUSSCHLUESSE = {
  kirchensteuer: "Du oder dein Ehepartner zahlen Kirchensteuer.",
  kindSonderfall: "Für ein Kind gibt es nicht das ganze Jahr Kindergeld, es lebt im Ausland, oder Freibeträge für Kinder wurden zwischen den Eltern übertragen.",
  andereKapitalertraege: "Es gibt noch andere Zinsen, Dividenden oder Gewinne aus Geldanlagen, die über dem Sparer-Pauschbetrag liegen. Ein Antrag auf den persönlichen Steuersatz gilt für alle zusammen.",
  lohnersatz: "Es gibt Elterngeld, Arbeitslosengeld, Krankengeld oder ähnliches, eine Abfindung oder andere Einkünfte mit besonderem Steuersatz.",
  verluste: "Du, die Firma oder die Holding haben Verluste aus früheren Jahren.",
  ausland: "Du, die Firma oder die Holding wohnen oder sitzen nicht in Deutschland, oder ein Umzug ist geplant.",
  zahlungsprobleme: AUSSCHUETTUNG_AUSSCHLUESSE.zahlungsprobleme,
  stammkapitalFehlt: "Das Vermögen der Firma deckt nach Abzug der Schulden das Stammkapital nicht, oder es ist nicht voll eingezahlt. Dann ist fast jede Zahlung an Gesellschafter verboten (§ 30 Abs. 1 GmbHG).",
  nichtNachAnteilen: AUSSCHUETTUNG_AUSSCHLUESSE.nichtNachAnteilen,
  besondereStimmrechte: GEHALT_AUSSCHLUESSE.besondereStimmrechte,
  mehrAlsFestesGehalt: LOHN_AUSSCHLUESSE.mehrAlsFestesGehalt,
  studiumOderRente: KEIN_MINIJOB_AUSSCHLUESSE.studiumOderRente,
  betrieb: "Die Anteile gehören zu einem eigenen Betrieb, oder die Firma nutzt etwas Wichtiges, das dir gehört, z. B. Räume (Betriebsaufspaltung).",
  andererGewinn: "Das Geschäftsjahr ist nicht das Kalenderjahr, es gibt einen Gewinnabführungsvertrag, oder Körperschaftsteuer und Gewerbesteuer gehen von verschiedenen Gewinnen aus, z. B. wegen hoher Zinsen, Mieten oder eigener Beteiligungen der Firma.",
  holdingMitAnderem: "Die Holding hat andere Einnahmen, gehört nicht allein dir, oder ist eine Bank oder ein Finanzdienstleister.",
} as const;
export type AuszahlungAusschluss = keyof typeof AUSZAHLUNG_AUSSCHLUESSE;

export const AUSZAHLUNG_NICHT_UNTERSTUETZT: readonly string[] = [
  "Geld, das schon versteuert in der Firma oder in der Holding liegt, also Gewinn aus früheren Jahren",
  "Welcher Weg der richtige ist. Das Programm zeigt Zahlen, Bedingungen und Risiken und empfiehlt nichts",
  "Ob ein Gehalt oder ein Zins angemessen ist. Das entscheidet das Finanzamt im Einzelfall",
  "Gehalt mit Sozialversicherung bis 2.000,00 € im Monat, also Minijob und Übergangsbereich",
  "Gehalt mit Sozialversicherung bei privater Krankenversicherung oder einer zweiten Anstellung",
  "Umlagen für Krankheit, Mutterschaft und Insolvenzgeld und der Beitrag zur Berufsgenossenschaft. Sie kommen beim Gehalt dazu",
  "Eigene Kosten für Kranken-, Pflege- und Altersvorsorge, wenn keine Versicherungspflicht besteht, und der Wert von Rente und Versicherungsschutz aus den Beiträgen",
  "Tantieme, Firmenwagen, Betriebsrente und andere Leistungen neben dem festen Gehalt",
  "Miete oder Lizenzen, die die Firma dir zahlt, und Stammkapital, das herabgesetzt wird",
  "Der Verkauf von Anteilen oder das Ende der Firma",
  "Zahlungen in anderen Jahren als 2027. Spätere Ausschüttungen sind mit dem Recht von 2027 gerechnet",
];

/** Wer schon anderen Lohn bekommt. Der Arbeitnehmer-Pauschbetrag gilt je Person (§ 9a EStG). */
export const ANDERER_LOHN = ["nein", "ich", "ehepartner", "beide"] as const;
export const ANTEILSINHABER = ["ich", "meine-holding"] as const;
/** nach-anteil: nach der Regel aus Anteil und Stimmen. Sonst nach dem Bescheid der Deutschen Rentenversicherung Bund. */
export const VERSICHERUNGSSTATUS = ["nach-anteil", "festgestellt-pflichtig", "festgestellt-frei"] as const;

export interface Versicherungsangaben {
  zusatzbeitrag: Prozent;
  kinderlosZuschlag: boolean;
  sachsen: boolean;
  /** eigene Kinder unter 25 Jahren, auch ohne Kindergeld */
  kinderUnter25: number;
}

export interface Auszahlungsvergleichsdatei {
  name: string;
  jahr: number;
  /** Teil vom Gewinn der Firma vor Steuern, der für diese Person gedacht ist */
  betrag: Cent;
  firma: {
    rechtsform: (typeof HOLDING_RECHTSFORMEN)[number];
    stammkapital: Cent;
    hebesatz: number;
    /** Ganzes Jahr, vor Steuern und vor allem, was hier verglichen wird. Andere Gehälter sind abgezogen. */
    gewinn: Cent;
    anteil: Prozent;
    inhaber: (typeof ANTEILSINHABER)[number];
    /** Ganze Firma, Ende des Vorjahres */
    kapitalruecklage: Cent;
    einlagekonto: Cent;
    ausschuettbarerGewinn: Cent;
  };
  person: {
    zusammenveranlagung: boolean;
    /** ohne Abzug der Freibeträge für Kinder */
    zuVersteuerndesEinkommen: Cent;
    /** Ganzes Jahr Kindergeld, das älteste zuerst. voll: Kind beider zusammen veranlagter Eltern, oder der andere Elternteil ist tot oder lebt im Ausland */
    kinder: { freibetraege: "voll" | "halb" }[];
    freierPauschbetrag: Cent;
    andererLohn: (typeof ANDERER_LOHN)[number];
    taetigMitEinfluss: boolean;
    /** Was die Anteile gekostet haben, mit allen Einlagen */
    anschaffungskosten: Cent;
    /** Was die Firma der Person aus einem Darlehen noch schuldet */
    darlehenAnFirma: Cent;
  };
  gehalt: {
    weitereGehaelter: Cent;
    sperrminoritaet: (typeof SPERRMINORITAETEN)[number];
    status: (typeof VERSICHERUNGSSTATUS)[number];
    /** nur bei 100 % in eigener Hand */
    befreiung181: boolean | null;
    versicherung: Versicherungsangaben | null;
  };
  /** Zins im Jahr für ein Darlehen der Firma an die Person */
  zinssatz: Prozent;
  holding: { rechtsform: (typeof HOLDING_RECHTSFORMEN)[number]; stammkapital: Cent; hebesatz: number; laufendeKosten: Cent; gibtEsSchon: boolean } | null;
  /** Monatsgehälter, bei denen der Rest ausgeschüttet wird */
  mischungen: Cent[];
}
