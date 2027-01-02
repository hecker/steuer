import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Prozent } from "../holding/format.ts";

export const IMMOBILIENVERGLEICH_FORMAT = "steuern-immobilienvergleich/1";

/** Diese Fälle fragt die Datei ab. Trifft einer zu, bricht das Programm ab. */
export const IMMOBILIEN_AUSSCHLUESSE = {
  geldAusEigenerFirma: "Das eigene Geld liegt noch in einer Firma und müsste für den privaten Kauf erst ausgeschüttet werden",
  keineWohnung: "Büro, Laden, gemischt genutztes Haus, unbebautes Grundstück oder Erbbaurecht statt einer Wohnung oder eines Wohnhauses",
  gewerblicheVermietung: "Ferienwohnung, tageweise Vermietung oder Vermietung mit Zusatzleistungen wie in einem Hotel",
  verbilligt: "Miete unter 66 % der ortsüblichen Miete, oder Vermietung an dich selbst oder an Angehörige",
  andereAbschreibung: "Degressive Abschreibung, Sonderabschreibung (§ 7b EStG), Denkmal, Sanierungsgebiet oder kürzere Nutzungsdauer mit Gutachten",
  grosseArbeiten: "Umbauten, Ausbauten oder in den ersten drei Jahren Arbeiten, die netto mehr als 15 % des Gebäudes kosten",
  kaufVonNahestehenden: "Kauf von dir selbst, von deiner Firma oder von Angehörigen",
  kreditVonNahestehenden: "Kredit von dir, von Angehörigen oder von einer eigenen Firma statt von einer Bank",
  grundstueckshandel: "Mehrere Käufe und Verkäufe von Immobilien in wenigen Jahren. Das kann ein gewerblicher Grundstückshandel sein",
  mehrerePersonen: "Mehrere Eigentümer oder mehrere Gesellschafter, auch Ehepaare",
  vorhandeneVerluste: "Alte Verluste der Holding oder der GmbH, oder eine Organschaft",
  kirchensteuer: "Kirchensteuer",
  ausland: "Immobilie, Wohnsitz oder Firma außerhalb Deutschlands, oder ein geplanter Wegzug",
} as const;
export type Immobilienausschluss = keyof typeof IMMOBILIEN_AUSSCHLUESSE;

/** Trifft eine Antwort zu, gibt es keine erweiterte Kürzung (§ 9 Nr. 1 Satz 2 bis 5 GewStG). */
export const KUERZUNG_FRAGEN = {
  andereTaetigkeit: "Die Firma tut noch etwas anderes, als eigene Immobilien und eigenes Kapital zu verwalten, z. B. Beratung, Handel oder bezahlte Arbeit für Tochterfirmen. Auch wenig davon schadet",
  gewerblicheBeteiligung: "Die Firma ist an einer gewerblichen oder gewerblich geprägten Personengesellschaft beteiligt, z. B. einer GmbH & Co. KG, oder es gibt eine Betriebsaufspaltung",
  fuerGesellschafterbetrieb: "Ein Teil der Immobilie dient dem Betrieb eines Gesellschafters, auch ein kleiner",
  andereEinnahmen: "Die Firma vermietet Maschinen oder andere Betriebsvorrichtungen mit, oder hat zu hohe Einnahmen aus Strom (über 20 % der Miete) oder aus anderen Leistungen an Mieter (über 5 % der Miete)",
} as const;
export type Kuerzungsfrage = keyof typeof KUERZUNG_FRAGEN;

export const IMMOBILIEN_NICHT_UNTERSTUETZT: readonly string[] = [
  "Kauf im Lauf des Jahres. Das Programm rechnet nur mit ganzen Jahren ab dem 1. Januar",
  "Verkauf der GmbH-Anteile statt der Immobilie. Gerechnet wird dafür nur die Grunderwerbsteuer",
  "Ausschüttungen, Gehalt oder Darlehen der Firma an dich in den Jahren vor dem Verkauf",
  "Ausschüttung voll mit dem persönlichen Steuersatz (Günstigerprüfung, § 32d Abs. 6 EStG). Bei einem niedrigen Satz kann das weniger Steuer bedeuten",
  "Gewinn aus dem Verkauf in eine neue Immobilie übertragen (§ 6b EStG)",
  "Zinsen auf angespartes Geld, Vorfälligkeitsentschädigung, neue Zinsen nach Ende der Zinsbindung und Leerstand",
  "Arbeiten an der Wohnung, die über die Abschreibung laufen, und Einrichtung, die mitgekauft wird",
  "Kosten für das Ende der Firma und Besonderheiten der UG, z. B. ihre Pflicht zur Rücklage",
  "Erbschaft- und Schenkungsteuer, Haftung, Bürgschaften und der eigene Zeitaufwand",
];

/** Was nach dem Verkauf mit der Holding passiert. Nur „aufgeloest“ macht einen Verlust mit ihr steuerlich wirksam (§ 17 Abs. 4 EStG). */
export const HOLDING_AM_ENDE = ["aufgeloest", "bleibt"] as const;

/** Kosten, die eine Firma wegen der Immobilie zusätzlich hat */
export interface Firmenkosten { laufendeKosten: Cent; gruendungskosten: Cent }
export interface Vermieterfirma extends Firmenkosten { hebesatz: number; kuerzung: Record<Kuerzungsfrage, boolean> }

export interface Immobilienvergleichsdatei {
  name: string;
  startjahr: number;
  jahre: number;
  kauf: { kaufpreis: Cent; vertrag: Tag; nebenkosten: Cent; grunderwerbsteuersatz: Prozent; gebaeudeanteil: Prozent; fertigstellungsjahr: number };
  kredit: { betrag: Cent; tilgung: Prozent; zinssatzPrivat: Prozent; zinssatzFirma: Prozent };
  miete: { imErstenJahr: Cent; entwicklung: number };
  kosten: { imErstenJahr: Cent; davonGrundsteuer: Cent; entwicklung: number };
  verkauf: { vertrag: Tag; wertentwicklung: number; kosten: Prozent; uebergangZumJahresende: boolean };
  privat: { steuersatz: Prozent; steuersatzVerkauf: Prozent; steuersatzAusschuettung: Prozent; solidaritaetszuschlag: boolean; verlusteVerrechenbar: boolean; freierPauschbetrag: Cent };
  /** null: nicht angegeben. Dann bricht die Rechnung ab, sobald ein Verlust mit der Holding entsteht */
  holdingAmEnde: (typeof HOLDING_AM_ENDE)[number] | null;
  holding: Vermieterfirma;
  eigeneGmbh: Vermieterfirma & { holding: Firmenkosten };
  /** Amtlicher Wert der Immobilie nach dem Bewertungsgesetz, null: nicht bekannt */
  grundbesitzwert: Cent | null;
  eigennutzung: { angemesseneMiete: Cent; gezahlteMiete: Cent } | null;
}
