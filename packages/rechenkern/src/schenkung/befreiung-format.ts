/** Teile der Schenkungsdatei zu Befreiungen (§ 13 ErbStG) und Zugewinnausgleich (§ 5 ErbStG). */
import type { Tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";

/** Geschenke, die ganz steuerfrei sind. Einen festen Betrag dafür gibt es nicht. */
export const GESCHENK_BEFREIUNGEN = {
  gelegenheitsgeschenk: "übliches Gelegenheitsgeschenk, steuerfrei (§ 13 Abs. 1 Nr. 14 ErbStG)",
  "unterhalt-ausbildung": "angemessener Unterhalt oder Ausbildung, steuerfrei (§ 13 Abs. 1 Nr. 12 ErbStG)",
} as const;
export type GeschenkBefreiung = keyof typeof GESCHENK_BEFREIUNGEN;

/** Hausrat und andere bewegliche Gegenstände, nur der Teil, den `an` bekommt (§ 13 Abs. 1 Nr. 1 ErbStG) */
export interface Gegenstaende { hausrat: Cent; andere: Cent }

/** Pflege oder Unterhalt für den Schenker oder Verstorbenen (§ 13 Abs. 1 Nr. 9 ErbStG) */
export interface Pflege {
  /** Stunden, für die der pauschale Satz gilt, oder ein nachgewiesener Wert */
  leistung: { stunden: number } | { wert: Cent };
  /** Lohn und weitergegebenes Pflegegeld */
  erhalten: Cent;
}

/** Vermögen nach Abzug der Schulden, auch unter null */
export interface Vermoegensstand {
  anfang: Cent;
  /** Während der Ehe geerbt oder von anderen geschenkt bekommen (§ 1374 Abs. 2 BGB) */
  dazu: { am: Tag; betrag: Cent }[];
  ende: Cent;
}

export interface Zugewinn {
  beginn: Tag;
  verstorbener: Vermoegensstand;
  ueberlebender: Vermoegensstand;
  /** Was der Überlebende am Nachlass vorbei bekommt, z. B. aus einer Lebensversicherung (R E 5.1 Abs. 4) */
  vertraege: Cent;
  /** Endvermögen des Verstorbenen nach steuerlichen Werten, ohne `vertraege`, vor Befreiungen */
  steuerwert: Cent;
  /** Jahresdurchschnitt im Todesjahr in Zehnteln, wenn er im Wissen noch fehlt */
  indexTodesjahr: number | null;
}
