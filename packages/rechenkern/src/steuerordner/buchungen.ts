/** Auffälligkeiten in den Buchungen selbst. Es sind Fragen an den Menschen, keine Fehler. */
import type { Buchung } from "../buchungen/format.ts";
import type { Tag } from "../gemeinsam/datum.ts";

export interface Nummernfund { nummer: string; ids: string[]; tage: Tag[] }

export interface Buchungspruefung {
  /** Gleiche Art, gleicher Betrag und gleicher Tag */
  vielleichtDoppelt: string[][];
  /** Dieselbe Rechnungsnummer mit verschiedenen Rechnungstagen oder Belegen */
  nummernDoppelt: Nummernfund[];
  /** Eigene Rechnungen ohne `rechnungsnummer` */
  ohneNummer: string[];
}

function gruppen<T>(werte: readonly T[], schluessel: (w: T) => string | null): Map<string, T[]> {
  const ergebnis = new Map<string, T[]>();
  for (const w of werte) {
    const s = schluessel(w);
    if (s !== null) ergebnis.set(s, [...(ergebnis.get(s) ?? []), w]);
  }
  return new Map([...ergebnis].filter(([, liste]) => liste.length > 1));
}

/** Zwei Zeilen derselben Rechnung haben oft denselben Tag, aber selten denselben Betrag. */
function merkmal(b: Buchung): string | null {
  switch (b.art) {
    case "einnahme":
    case "ausgabe":
    case "anlage":
      return JSON.stringify([b.art, b.netto, b.rechnungsdatum]);
    case "umsatzsteuer":
      return JSON.stringify([b.art, b.richtung, b.betrag, b.zahlungsdatum]);
    case "privatentnahme":
    case "privateinlage":
      return JSON.stringify([b.art, b.betrag, b.zahlungsdatum]);
    case "homeoffice":
    case "kilometer":
      return null;
  }
}

/** „RE 12“ und „re12“ sind für das Auge dieselbe Nummer. */
const einheitlich = (nummer: string): string => nummer.toUpperCase().replace(/\s/g, "");

export function pruefeBuchungen(buchungen: readonly Buchung[]): Buchungspruefung {
  const einnahmen = buchungen.filter((b) => b.art === "einnahme");
  const nummern = gruppen(einnahmen, (b) => (b.rechnungsnummer == null || b.korrektur ? null : einheitlich(b.rechnungsnummer)));
  return {
    vielleichtDoppelt: [...gruppen(buchungen, merkmal).values()].map((liste) => liste.map((b) => b.id)),
    // Eine Korrektur nennt oft die Nummer der ursprünglichen Rechnung und zählt deshalb nicht mit.
    // Eine Rechnung mit zwei Steuersätzen steht in mehreren Buchungen, dann mit demselben Tag und Beleg.
    nummernDoppelt: [...nummern.values()].filter((liste) => new Set(liste.map((b) => `${b.rechnungsdatum} ${b.beleg}`)).size > 1)
      .map((liste) => ({ nummer: liste[0]?.rechnungsnummer ?? "", ids: liste.map((b) => b.id), tage: [...new Set(liste.map((b) => b.rechnungsdatum))] })),
    ohneNummer: einnahmen.filter((b) => b.rechnungsnummer == null).map((b) => b.id),
  };
}
