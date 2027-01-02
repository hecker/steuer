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
  ["3430", "Gewinn aus Wertpapieren im Anlagevermögen", "ertrag", "4"],
  ["3435", "Gewinn aus Wertpapieren im Umlaufvermögen", "ertrag", "4"],
  ["3440", "Gewinn aus Kryptowerten im Anlagevermögen", "ertrag", "4"],
  ["3445", "Gewinn aus Kryptowerten im Umlaufvermögen", "ertrag", "4"],
  ["3450", "Zuschreibungen im Anlagevermögen des Depots", "ertrag", "4"],
  ["3455", "Zuschreibungen im Umlaufvermögen des Depots", "ertrag", "4"],
  ["4210", "Verlust aus Wertpapieren im Anlagevermögen", "aufwand", "8"],
  ["4215", "Verlust aus Wertpapieren im Umlaufvermögen", "aufwand", "8"],
  ["4220", "Verlust aus Kryptowerten im Anlagevermögen", "aufwand", "8"],
  ["4225", "Verlust aus Kryptowerten im Umlaufvermögen", "aufwand", "8"],
  ["4230", "Abschreibung auf Aktien im Anlagevermögen", "aufwand", "12"],
  ["4232", "Abschreibung auf Fonds im Anlagevermögen", "aufwand", "12"],
  ["4234", "Abschreibung auf Anleihen und Kryptowerte im Anlagevermögen", "aufwand", "12"],
  ["4236", "Abschreibung auf Wertpapiere im Umlaufvermögen", "aufwand", "12"],
  ["4240", "Abschreibung auf Kryptowerte im Umlaufvermögen", "aufwand", "8"],
  ["4250", "Depotgebühren", "aufwand", "8"],
  ["4440", "Ausländische Quellensteuer, anrechenbar", "aufwand", "14"],
  ["4445", "Ausländische Quellensteuer, nicht anrechenbar", "aufwand", "14"],
];

/** Gibt es nur, wenn die Datei ein Depot hat. */
export const DEPOTKONTEN: readonly Konto[] = LISTE.map(([nummer, name, art, posten]) => ({ nummer, name, art, posten }));

/** § 275 Abs. 2 Nr. 10 bis 12 HGB, mit Depot im vollen Wortlaut */
export const DEPOT_GUV = {
  "10": "Erträge aus anderen Wertpapieren und Ausleihungen des Finanzanlagevermögens",
  "11": "Sonstige Zinsen und ähnliche Erträge",
  "12": "Abschreibungen auf Finanzanlagen und auf Wertpapiere des Umlaufvermögens",
} as const;

export interface Wertpapierkonten {
  bestand: string;
  ertrag: string;
  gewinn: string;
  verlust: string;
  abschreibung: string;
  zuschreibung: string;
}

/** Auf welche Konten ein Wertpapier gebucht wird. Kryptowerte haben keinen laufenden Ertrag. Anlage- und Umlaufvermögen sind getrennt, weil die E-Bilanz das verlangt. */
export function depotkonten({ art, zuordnung }: Pick<Wertpapier, "art" | "zuordnung">): Wertpapierkonten {
  const anlage = zuordnung === "anlage";
  const zuschreibung = anlage ? "3450" : "3455";
  if (art === "krypto") {
    return anlage
      ? { bestand: "1710", ertrag: "3440", gewinn: "3440", verlust: "4220", abschreibung: "4234", zuschreibung }
      : { bestand: "1730", ertrag: "3445", gewinn: "3445", verlust: "4225", abschreibung: "4240", zuschreibung };
  }
  const ertrag = String({ aktie: 3400, fonds: 3410, anleihe: 3420 }[art] + (anlage ? 0 : 5));
  return anlage
    ? { bestand: "1700", ertrag, gewinn: "3430", verlust: "4210", abschreibung: { aktie: "4230", fonds: "4232", anleihe: "4234" }[art], zuschreibung }
    : { bestand: "1720", ertrag, gewinn: "3435", verlust: "4215", abschreibung: "4236", zuschreibung };
}
