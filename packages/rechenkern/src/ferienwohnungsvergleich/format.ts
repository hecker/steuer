import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";
import { IMMOBILIEN_AUSSCHLUESSE, type Kuerzungsfrage } from "../immobilienvergleich/format.ts";
import { type FEWO_UMSATZSTEUER, FERIENWOHNUNG_AUSSCHLUESSE, type Ferienwohnung, type GEWINNABSICHT } from "../vermietung/ferienwohnung-format.ts";

export const FERIENWOHNUNGSVERGLEICH_FORMAT = "steuern-ferienwohnungsvergleich/1";

/** Diese Fälle fragt die Datei ab. Trifft einer zu, bricht das Programm ab. */
export const FEWO_VERGLEICH_AUSSCHLUESSE = {
  keineGanzeWohnung: "Einzelne Zimmer, Untervermietung, Hotel, Pension, unbebautes Grundstück oder Erbbaurecht statt einer ganzen Ferienwohnung oder eines Ferienhauses",
  auchLangfristig: "Dieselbe Wohnung wird im selben Jahr auch auf Dauer an einen festen Mieter vermietet",
  verbilligt: "Angehörige, Freunde oder andere Gäste zahlen weniger als Fremde. Kostenlose Aufenthalte sind nicht gemeint, sie zählen als eigene Nutzung",
  vorsteuerGebaeude: FERIENWOHNUNG_AUSSCHLUESSE.vorsteuerGebaeude.replace(/\.$/, ""),
  geldAusEigenerFirma: IMMOBILIEN_AUSSCHLUESSE.geldAusEigenerFirma,
  bestehendeFirma: "Die GmbH oder UG gibt es schon, oder sie tut noch etwas anderes, als diese eine Wohnung zu vermieten",
  firmaAlsGesellschafter: "Eine Firma oder Holding ist an der GbR, UG oder GmbH beteiligt",
  andereAbschreibung: IMMOBILIEN_AUSSCHLUESSE.andereAbschreibung,
  grosseArbeiten: IMMOBILIEN_AUSSCHLUESSE.grosseArbeiten,
  kaufVonNahestehenden: "Kauf von dir selbst, von deiner Firma oder von Angehörigen",
  teilweiseGeschenktOderGeerbt: "Die Wohnung, die schon dir gehört, wurde nur zum Teil geschenkt oder geerbt, oder es gab dafür eine Gegenleistung: eine Zahlung, auch an Geschwister, einen Nießbrauch, ein Wohnrecht oder bei einer Schenkung einen übernommenen Kredit. Ein Kredit, der zum Erbe gehört, ist nicht gemeint, außer du hast mehr Schulden als deinen Anteil übernommen, damit das Erbe früher geteilt wird",
  ausBetrieb: "Die Wohnung, die schon dir gehört, kam bei dir oder beim Vorgänger aus einem Betrieb",
  selbstGebaut: "Die Wohnung, die schon dir gehört, hast du oder der Vorgänger selbst gebaut, ausgebaut oder nach dem Kauf erweitert",
  kreditVonNahestehenden: IMMOBILIEN_AUSSCHLUESSE.kreditVonNahestehenden,
  grundstueckshandel: IMMOBILIEN_AUSSCHLUESSE.grundstueckshandel,
  kirchensteuer: IMMOBILIEN_AUSSCHLUESSE.kirchensteuer,
  ausland: IMMOBILIEN_AUSSCHLUESSE.ausland,
} as const;
export type FewoVergleichAusschluss = keyof typeof FEWO_VERGLEICH_AUSSCHLUESSE;

export const FEWO_VERGLEICH_NICHT_UNTERSTUETZT: readonly string[] = [
  "Ob die Vermietung ein Gewerbe ist. Das kann nur das Finanzamt entscheiden. Das Programm rechnet den Fall, den du angibst",
  "Ferienwohnung, die schon zu einem Gewerbe gehört und in eine GbR, UG oder GmbH wechseln soll",
  "Wohnung ohne Gegenleistung in die UG oder GmbH einlegen (verdeckte Einlage), oder zu einem anderen Preis als dem Marktwert übertragen",
  "Wohnung mit Kredit gegen neue Anteile in die GmbH einbringen. Mit Kredit geht nur der Verkauf an die Firma",
  "Beim Wechsel in die UG oder GmbH neue Mitgesellschafter aufnehmen oder Anteile verschieben",
  "Umsatzsteuer: Wechsel zwischen Kleinunternehmer und normaler Umsatzsteuer während der Rechnung, Wechsel in eine GbR oder Firma als Kleinunternehmer nach normaler Umsatzsteuer, und eigene Nutzung zusammen mit normaler Umsatzsteuer",
  "Gehalt oder Darlehen der Firma an dich, und Zinsen für Geld, das du der Firma leihst",
  "Verkauf der Anteile statt der Wohnung",
  "Ausschüttung voll mit dem persönlichen Steuersatz (Günstigerprüfung, § 32d Abs. 6 EStG). Bei einem niedrigen Satz kann das weniger Steuer bedeuten",
  "Gewerbe: Freibetrag und ermäßigter Steuersatz beim Aufhören (§§ 16 und 34 EStG) und Gewinn in eine neue Immobilie übertragen (§ 6b EStG)",
  "Zinsen auf angespartes Geld, neue Zinsen nach Ende der Zinsbindung und Kauf oder Verkauf im Lauf des Jahres",
  "Kosten für das Ende der Firma, Haftung, Bürgschaften und der eigene Zeitaufwand",
  "Kurtaxe, Übernachtungssteuer, Zweitwohnungsteuer, Registrierung und Verbote der Gemeinde",
];

export const AUSGANGSLAGEN = ["kauf", "bestand"] as const;
/** Ganz geschenkt oder geerbt: Es zählen Vertrag, Kosten und Abschreibung dessen, der zuletzt gekauft hat. */
export const ERWERBE = ["kauf", "schenkung", "erbschaft"] as const;
export const UEBERTRAGUNGSARTEN = ["verkauf", "einbringung"] as const;
export const AUSZAHLUNGEN = ["jaehrlich", "am-ende"] as const;
export const EINORDNUNGEN = ["vermietung", "gewerbe"] as const;

/** In dieser Reihenfolge stehen die Wege immer. Nach dem Ergebnis wird nichts sortiert. */
export const FEWO_WEGE = { privat: "Privat", gbr: "GbR", ug: "UG", gmbh: "GmbH" } as const;
export type Fewoweg = keyof typeof FEWO_WEGE;

export type Umsatzsteuerart = (typeof FEWO_UMSATZSTEUER)[number];
export interface NettoUndSteuer { netto: Cent; umsatzsteuer: Cent }
export interface Firmenangaben { hebesatz: number; laufendeKosten: Cent; gruendungskosten: Cent }
export interface Vergleichsperson {
  name: string;
  anteile: { privat: Prozent; gbr: Prozent; firma: Prozent };
  steuersatz: Prozent; steuersatzVerkauf: Prozent; steuersatzAusschuettung: Prozent;
  /** Im Jahr des Wechsels in die Firma. null: Die Wohnung wird erst gekauft */
  steuersatzWechsel: Prozent | null;
  solidaritaetszuschlag: boolean; freierPauschbetrag: Cent;
}

export interface Ferienwohnungsvergleichsdatei {
  name: string; startjahr: number; jahre: number;
  lage:
    | { art: "kauf"; kaufpreis: Cent; vertrag: Tag; nebenkosten: Cent; grunderwerbsteuersatz: Prozent; gebaeudeanteil: Prozent }
    | {
      art: "bestand"; erwerb: (typeof ERWERBE)[number]; vertrag: Tag; anschaffungskosten: Cent; gebaeudekosten: Cent;
      /** Abschreibung bis zum Beginn der Rechnung, und was davon die Steuer gemindert hat */
      bisherAbgeschrieben: Cent; davonAbgezogen: Cent;
      marktwert: Cent; gebaeudeanteil: Prozent;
      /** Amtlicher Wert, nur für die Einbringung nötig */
      grundbesitzwert: Cent | null;
      uebertragung: { art: (typeof UEBERTRAGUNGSARTEN)[number]; vertrag: Tag; grunderwerbsteuersatz: Prozent; nebenkosten: Cent; kreditkosten: Cent };
    };
  gebaeude: { fertigstellungsjahr: number; bauantragNachMaerz1985: boolean };
  moebel: NettoUndSteuer & { jahre: number };
  kredit: { betrag: Cent; tilgung: Prozent; zinssatzPrivat: Prozent; zinssatzFirma: Prozent };
  /** Was Gäste zahlen, mit Umsatzsteuer und vor der Gebühr des Portals */
  einnahmen: { gaeste: Cent; davon19: Cent; entwicklung: number };
  kosten: { gaeste: NettoUndSteuer; wohnung: NettoUndSteuer; davonGrundsteuer: Cent; entwicklung: number };
  nutzung: Pick<Ferienwohnung, "selbstnutzung" | "tage" | "vorbehalten" | "zeitanteil">;
  gewinnabsicht: (typeof GEWINNABSICHT)[number] | null;
  /** Miete, die ihr der UG oder GmbH für eigene Aufenthalte im ersten Jahr zahlt. null: keine eigene Nutzung */
  eigeneMiete: { angemessen: Cent; gezahlt: Cent } | null;
  /** Hebesatz nur beim Gewerbe, sonst null */
  gewerbe: { hebesatz: number } | null;
  umsatzsteuer: { privat: Umsatzsteuerart; gbr: Umsatzsteuerart; firma: Umsatzsteuerart; andererUmsatz: Cent };
  verkauf: { vertrag: Tag; wertentwicklung: number; kosten: Prozent; uebergangZumJahresende: boolean };
  verlusteVerrechenbar: boolean;
  personen: Vergleichsperson[];
  /** null: keine GbR, z. B. weil es nur eine Person gibt */
  gbr: { laufendeKosten: Cent; gruendungskosten: Cent; anteilGeschenkt: boolean } | null;
  ug: Firmenangaben; gmbh: Firmenangaben;
  auszahlung: (typeof AUSZAHLUNGEN)[number];
  kuerzung: Record<Kuerzungsfrage, boolean>;
}
