import ausschuettung2025 from "../../wissen/2025/ausschuettung.json" with { type: "json" };
import euer2025 from "../../wissen/2025/euer.json" with { type: "json" };
import fristen2025 from "../../wissen/2025/fristen.json" with { type: "json" };
import gewerbesteuer2025 from "../../wissen/2025/gewerbesteuer.json" with { type: "json" };
import jahresabschluss2025 from "../../wissen/2025/jahresabschluss.json" with { type: "json" };
import koerperschaftsteuer2025 from "../../wissen/2025/koerperschaftsteuer.json" with { type: "json" };
import rechnung2025 from "../../wissen/2025/rechnung.json" with { type: "json" };
import umsatzsteuer2025 from "../../wissen/2025/umsatzsteuer.json" with { type: "json" };
import anteilstausch2026 from "../../wissen/2026/anteilstausch.json" with { type: "json" };
import ausschuettung2026 from "../../wissen/2026/ausschuettung.json" with { type: "json" };
import ebilanz2026 from "../../wissen/2026/ebilanz.json" with { type: "json" };
import euer2026 from "../../wissen/2026/euer.json" with { type: "json" };
import fristen2026 from "../../wissen/2026/fristen.json" with { type: "json" };
import gewerbesteuer2026 from "../../wissen/2026/gewerbesteuer.json" with { type: "json" };
import jahresabschluss2026 from "../../wissen/2026/jahresabschluss.json" with { type: "json" };
import koerperschaftsteuer2026 from "../../wissen/2026/koerperschaftsteuer.json" with { type: "json" };
import rechnung2026 from "../../wissen/2026/rechnung.json" with { type: "json" };
import umsatzsteuer2026 from "../../wissen/2026/umsatzsteuer.json" with { type: "json" };
import ausschuettung2027 from "../../wissen/2027/ausschuettung.json" with { type: "json" };
import ebilanz2027 from "../../wissen/2027/ebilanz.json" with { type: "json" };
import fristen2027 from "../../wissen/2027/fristen.json" with { type: "json" };
import gewerbesteuer2027 from "../../wissen/2027/gewerbesteuer.json" with { type: "json" };
import jahresabschluss2027 from "../../wissen/2027/jahresabschluss.json" with { type: "json" };
import koerperschaftsteuer2027 from "../../wissen/2027/koerperschaftsteuer.json" with { type: "json" };
import rechnung2027 from "../../wissen/2027/rechnung.json" with { type: "json" };
import anteilstausch2027 from "../../wissen/2027/anteilstausch.json" with { type: "json" };
import sondervorauszahlung2027 from "../../wissen/2027/sondervorauszahlung.json" with { type: "json" };
import umsatzsteuer2027 from "../../wissen/2027/umsatzsteuer.json" with { type: "json" };
import zusammenfassend2025 from "../../wissen/2025/zusammenfassende-meldung.json" with { type: "json" };
import zusammenfassend2026 from "../../wissen/2026/zusammenfassende-meldung.json" with { type: "json" };
import zusammenfassend2027 from "../../wissen/2027/zusammenfassende-meldung.json" with { type: "json" };
import umsatzsteuerjahr2026 from "../../wissen/2026/umsatzsteuerjahr.json" with { type: "json" };
import umsatzsteuerjahr2027 from "../../wissen/2027/umsatzsteuerjahr.json" with { type: "json" };
import { SteuernFehler } from "./fehler.ts";

export interface Quelle {
  titel: string;
  url: string;
  geprueft: string;
  hinweis?: string;
}

export interface Wert {
  /** null, solange der Wert offen ist */
  wert: number | null;
  einheit: string;
  text: string;
  quelle: string;
  stelle: string;
  geprueft: string;
  /** "belegt" oder "offen" */
  status: string;
}

export interface Formularzeile {
  zeile: number;
  kennzahl: string;
  text: string;
  formular?: string;
  quelle: string;
  geprueft: string;
  status: string;
}

/** Position der Taxonomie und die Seite, auf der ihr Wert positiv ist: "soll" oder "haben" */
export type Taxonomieposition = readonly string[];

/** Auszug aus der amtlichen HGB-Taxonomie für die E-Bilanz einer kleinen Kapitalgesellschaft */
export interface EBilanzwissen {
  /** Datum der Taxonomie, Teil der Namensräume */
  stand: string;
  /** Konten der Holding */
  konten: Record<string, Taxonomieposition>;
  /** Konten der GmbH mit laufendem Geschäft */
  kontenGmbh: Record<string, Taxonomieposition>;
  ergebnisverwendung: Record<string, Taxonomieposition>;
  /** Position zu Oberposition und Vorzeichen in der Summe */
  summen: Record<string, readonly (string | number)[]>;
  /** Mussfelder für Körperschaften mit Gesamtkostenverfahren. Ohne Wert werden sie leer übermittelt. */
  pflicht: Record<"bilanz" | "guv" | "betriebsvermoegen" | "ergebnisverwendung" | "anlagen", readonly string[]>;
}

/** Eine Wissensdatei: ein Thema in einem Steuerjahr. Neue Themen sind neue Dateien. */
export interface Wissensdatei {
  jahr: number;
  thema: string;
  quellen: Record<string, Quelle>;
  werte: Record<string, Wert>;
  zeilen: Record<string, Formularzeile>;
  /** Aufbau der USt-IdNr. nach dem Länderkürzel, als regulärer Ausdruck */
  ustIdNr?: Record<string, string>;
  ebilanz?: EBilanzwissen;
}

export const wissensdateien: readonly Wissensdatei[] = [
  umsatzsteuer2025, umsatzsteuer2026, umsatzsteuer2027, sondervorauszahlung2027, euer2025, euer2026,
  umsatzsteuerjahr2026, umsatzsteuerjahr2027,
  jahresabschluss2025, jahresabschluss2026, jahresabschluss2027,
  koerperschaftsteuer2025, koerperschaftsteuer2026, koerperschaftsteuer2027,
  gewerbesteuer2025, gewerbesteuer2026, gewerbesteuer2027,
  ausschuettung2025, ausschuettung2026, ausschuettung2027,
  // Die Taxonomie 6.9 gilt auch für 2025 (BMF-Schreiben vom 10.06.2025).
  { ...ebilanz2026, jahr: 2025 }, ebilanz2026, ebilanz2027,
  fristen2025, fristen2026, fristen2027,
  zusammenfassend2025, zusammenfassend2026, zusammenfassend2027,
  rechnung2025, rechnung2026, rechnung2027,
  anteilstausch2026, anteilstausch2027,
];

export class Wissen {
  readonly datei: Wissensdatei;

  constructor(datei: Wissensdatei) {
    this.datei = datei;
  }

  wert(name: string): number {
    const w = this.datei.werte[name];
    if (!w || w.status !== "belegt" || w.wert === null) {
      throw new SteuernFehler(`Der Wert „${name}“ ist für ${this.datei.jahr} nicht belegt. Es wird nichts berechnet.`);
    }
    return w.wert;
  }

  zeile(schluessel: string): Formularzeile {
    const z = this.datei.zeilen[schluessel];
    if (!z || z.status !== "belegt") {
      throw new SteuernFehler(`Die Formularzeile „${schluessel}“ ist für ${this.datei.jahr} nicht belegt. Es wird nichts berechnet.`);
    }
    return z;
  }
}

export function unterstuetzteJahre(thema: string): number[] {
  return wissensdateien.filter((d) => d.thema === thema).map((d) => d.jahr);
}

/** So heißt die Aufgabe in der Meldung, wenn es für ein Jahr noch kein Wissen gibt. */
const AUFGABEN: Readonly<Record<string, string>> = {
  umsatzsteuer: "Umsatzsteuer-Voranmeldung", euer: "EÜR", sondervorauszahlung: "Sondervorauszahlung",
  anteilstausch: "Anteilstausch",
  umsatzsteuerjahr: "Umsatzsteuer-Jahreserklärung",
  koerperschaftsteuer: "Jahresabschluss", gewerbesteuer: "Jahresabschluss", jahresabschluss: "Jahresabschluss", ausschuettung: "Jahresabschluss", ebilanz: "E-Bilanz",
};

export function ladeWissen(thema: string, jahr: number): Wissen {
  const datei = wissensdateien.find((d) => d.thema === thema && d.jahr === jahr);
  if (!datei) {
    const jahre = unterstuetzteJahre(thema).join(", ");
    throw new SteuernFehler(`${AUFGABEN[thema] ?? thema}: Das Steuerjahr ${jahr} wird nicht unterstützt. Vorhanden: ${jahre || "keines"}.`);
  }
  return new Wissen(datei);
}

/**
 * Grenzen für den Abzug von Kosten. Sie sperren auch die Vorsteuer (§ 15 Abs. 1a UStG) und sind deshalb schon für die
 * Voranmeldung nötig, außerdem für den Jahresabschluss. Gibt es für ein Jahr noch keine EÜR, stehen sie im Wissen zur Umsatzsteuer.
 */
export function ladeAbzugsgrenzen(jahr: number): Wissen {
  return ladeWissen(unterstuetzteJahre("euer").includes(jahr) ? "euer" : "umsatzsteuer", jahr);
}
