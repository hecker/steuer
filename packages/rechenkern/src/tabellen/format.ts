import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

/** Ein Betrag bleibt ganze Cent, bis er in der Datei steht. So kann beim Ausgeben nichts runden. `ganzeEuro` ist für Felder im Formular ohne Nachkommastellen. */
export type Zelle = string | null | { cent: Cent } | { ganzeEuro: number } | { tag: Tag } | { zahl: number };

export interface Tabelle {
  /** Name des Blatts in Excel und Ende des Dateinamens bei CSV, höchstens 31 Zeichen */
  name: string;
  titel: string;
  kopf: readonly string[];
  zeilen: readonly (readonly Zelle[])[];
  /** Nummern der Zeilen mit Summen, ab 0. Sie stehen in Excel fett. */
  summen?: readonly number[];
}

/** Alles, was in eine Excel-Datei oder in die CSV-Dateien eines Ergebnisses kommt */
export interface Mappe {
  titel: string;
  /** Warum das Ergebnis vorläufig ist. Leer: kein Grund bekannt */
  vorlaeufig: readonly string[];
  /** Version des Programms */
  programm: string;
  tabellen: readonly Tabelle[];
}

/** Was nicht im Ergebnis steht, aber in die Datei gehört */
export interface Umstaende {
  heute: Tag;
  /** Geschätzte Angaben, die in dieses Ergebnis eingehen */
  schaetzungen: readonly string[];
  /** Weitere Gründe, z. B. Angaben, die nicht zusammenpassen */
  offen: readonly string[];
  programm: string;
}

/** Steuerzeichen, Zeichen für die Leserichtung und einzelne Hälften von Zeichen: in XML verboten oder geeignet, etwas zu verstecken. */
const UNSICHTBAR = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\ufffe\uffff]+/gu;
/** Mehr passt in keine Zelle von Excel. */
const HOECHSTENS = 32_767;
const GEKUERZT = " … (gekürzt)";

export function zellentext(text: string): string {
  const t = text.replace(UNSICHTBAR, " ").trim();
  return t.length > HOECHSTENS ? `${t.slice(0, HOECHSTENS - GEKUERZT.length).replace(/[\ud800-\udbff]$/, "")}${GEKUERZT}` : t;
}

/** Die Zeilen über jeder Tabelle. Sie stehen auch in jeder CSV-Datei, damit „vorläufig“ beim Weitergeben nicht verloren geht. */
export const KOPFZEILE = 5;
export const vorspann = (m: Mappe, t: Tabelle): [string, string, string] => [
  t.titel,
  m.vorlaeufig.length > 0 ? `VORLÄUFIG, NICHT ABGEBEN: ${m.vorlaeufig.join(" ")}` : "Eigene Berechnung, keine Steuerberatung.",
  m.programm,
];
