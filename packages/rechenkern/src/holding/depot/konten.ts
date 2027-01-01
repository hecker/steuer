import type { Konto, Kontoart } from "../konten.ts";
import type { Wertpapier } from "./format.ts";

const LISTE: readonly (readonly [string, string, Kontoart, string])[] = [
  ["1440", "Erstattungsanspruch ausländische Quellensteuer", "aktiv", "B.II.4"],
  ["1700", "Wertpapiere im Anlagevermögen", "aktiv", "A.III.5"],
  ["1710", "Kryptowerte im Anlagevermögen", "aktiv", "A.III.7"],
  ["1720", "Wertpapiere im Umlaufvermögen", "aktiv", "B.III.2"],
  ["1730", "Kryptowerte im Umlaufvermögen", "aktiv", "B.II.4"],
  ["1740", "Zinsforderungen aus Anleihen", "aktiv", "B.II.4"],
  ["3400", "Dividenden, Aktien im Anlagevermögen", "ertrag", "10"],
  ["3405", "Dividenden, Aktien im Umlaufvermögen", "ertrag", "11"],
  ["3410", "Ausschüttungen, Fonds im Anlagevermögen", "ertrag", "10"],
  ["3415", "Ausschüttungen, Fonds im Umlaufvermögen", "ertrag", "11"],
  ["3420", "Zinsen, Anleihen im Anlagevermögen", "ertrag", "10"],
  ["3425", "Zinsen, Anleihen im Umlaufvermögen", "ertrag", "11"],
  ["3430", "Gewinn aus Wertpapieren", "ertrag", "4"],
  ["3440", "Gewinn aus Kryptowerten", "ertrag", "4"],
  ["3450", "Zuschreibungen im Depot", "ertrag", "4"],
  ["4210", "Verlust aus Wertpapieren", "aufwand", "8"],
  ["4220", "Verlust aus Kryptowerten", "aufwand", "8"],
  ["4230", "Abschreibung auf Wertpapiere und Kryptowerte im Anlagevermögen und Wertpapiere im Umlaufvermögen", "aufwand", "12"],
  ["4240", "Abschreibung auf Kryptowerte im Umlaufvermögen", "aufwand", "8"],
  ["4250", "Depotgebühren", "aufwand", "8"],
  ["4440", "Ausländische Quellensteuer", "aufwand", "14"],
];

/** Gibt es nur, wenn die Datei ein Depot hat. */
export const DEPOTKONTEN: readonly Konto[] = LISTE.map(([nummer, name, art, posten]) => ({ nummer, name, art, posten }));

/** § 275 Abs. 2 Nr. 10 bis 12 HGB, mit Depot im vollen Wortlaut */
export const DEPOT_GUV = {
  "10": "Erträge aus anderen Wertpapieren und Ausleihungen des Finanzanlagevermögens",
  "11": "Sonstige Zinsen und ähnliche Erträge",
  "12": "Abschreibungen auf Finanzanlagen und auf Wertpapiere des Umlaufvermögens",
} as const;

/** Auf welche Konten ein Wertpapier gebucht wird. Kryptowerte haben keinen laufenden Ertrag. */
export function depotkonten({ art, zuordnung }: Pick<Wertpapier, "art" | "zuordnung">): { bestand: string; ertrag: string; gewinn: string; verlust: string; abschreibung: string } {
  const anlage = zuordnung === "anlage";
  if (art === "krypto") return { bestand: anlage ? "1710" : "1730", ertrag: "3440", gewinn: "3440", verlust: "4220", abschreibung: anlage ? "4230" : "4240" };
  const ertrag = { aktie: 3400, fonds: 3410, anleihe: 3420 }[art] + (anlage ? 0 : 5);
  return { bestand: anlage ? "1700" : "1720", ertrag: String(ertrag), gewinn: "3430", verlust: "4210", abschreibung: "4230" };
}
