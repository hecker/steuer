/** Welcher Teil einer Rechnung auf das Arbeitszimmer entfällt, und welche Zeiten es belegt (§ 4 Abs. 5 Satz 1 Nr. 6b EStG, BMF-Schreiben vom 15.08.2023). */
import type { Ausgabe, Buchung } from "../buchungen/format.ts";
import { type Tag, frueherer, monatsende, spaeterer, tag, tageZwischen } from "../gemeinsam/datum.ts";
import { type Arbeitsraum, type Arbeitszimmer, NUR_ZIMMER, type Raumkosten, type Zeitspanne } from "./format.ts";

export type Raumausgabe = Ausgabe & { arbeitszimmer: Raumkosten };
export const istRaumausgabe = (b: Buchung): b is Raumausgabe => b.art === "ausgabe" && !!b.arbeitszimmer;

export const tageIn = (z: Zeitspanne): number => tageZwischen(z.von, z.bis) + 1;
/** Gemeinsame Zeit, null: keine */
export function schnitt(a: Zeitspanne, b: { von: Tag; bis: Tag | null }): Zeitspanne | null {
  const von = spaeterer(a.von, b.von);
  const bis = b.bis === null ? a.bis : frueherer(a.bis, b.bis);
  return von <= bis ? { von, bis } : null;
}
export const dasJahr = (jahr: number): Zeitspanne => ({ von: tag(jahr, 1, 1), bis: tag(jahr, 12, 31) });
export const qm = (flaeche: number): string => `${Math.trunc(flaeche / 100)},${String(flaeche % 100).padStart(2, "0")} m²`;

/**
 * Abziehbarer Teil einer Rechnung: Fläche mal Tage. Tage ohne Mittelpunkt zählen nicht (Rn. 21). null: Angaben fehlen
 * Läuft der Mietvertrag auf zwei, ist die Hälfte der Miete eigener Aufwand (BFH VI R 86/13, Rn. 18). Sie zählt zuerst für den Raum, den du allein nutzt (H 4.7 EStH, FG Düsseldorf 3 K 2483/20 E). Erst über der halben Wohnung fehlt deshalb ein Teil.
 */
export function raumanteil(r: Arbeitsraum, k: Raumkosten): { zaehler: number; nenner: number } | null {
  if (NUR_ZIMMER.has(k.kosten)) return { zaehler: 1, nenner: 1 };
  if (k.zeitraum === null || r.flaeche === null || r.wohnflaeche === null) return null;
  const gemeinsam = schnitt(k.zeitraum, r);
  const tage = gemeinsam === null ? 0 : tageIn(gemeinsam);
  if (nurHaelfte(r, k)) return { zaehler: tage, nenner: 2 * tageIn(k.zeitraum) };
  return { zaehler: r.flaeche * tage, nenner: r.wohnflaeche * tageIn(k.zeitraum) };
}

export const nurHaelfte = (r: Arbeitsraum, k: Raumkosten): boolean => k.kosten === "miete" && r.mitmieter !== null && r.flaeche !== null && r.wohnflaeche !== null && 2 * r.flaeche > r.wohnflaeche;

/** Derselbe Anteil gilt für Kosten und Vorsteuer. Die Grenzen der Einkommensteuer gelten in der Umsatzsteuer nicht (UStAE 15.6 Abs. 1 Satz 3 und 4). */
export function ergaenzeRaumanteil(buchungen: readonly Buchung[], zimmer: Arbeitszimmer | null): Buchung[] {
  return buchungen.map((b) => {
    if (!istRaumausgabe(b)) return b;
    const raum = zimmer?.raeume.find((r) => r.id === b.arbeitszimmer.raum);
    return { ...b, vorsteuerAnteil: raum ? raumanteil(raum, b.arbeitszimmer) : null };
  });
}

/** Monate des Jahres mit Arbeitszimmer und dem ersten Raum darin. Ein angefangener Monat zählt: Gekürzt wird nur um volle Monate ohne Mittelpunkt. */
export function zimmermonate(zimmer: Arbeitszimmer, jahr: number): ReadonlyMap<number, string> {
  return new Map(Array.from({ length: 12 }, (_, i) => i + 1).flatMap((m): [number, string][] => {
    const monat = { von: tag(jahr, m, 1), bis: monatsende(tag(jahr, m, 1)) };
    const raum = zimmer.raeume.find((r) => schnitt(monat, r) !== null);
    return raum ? [[m, raum.id]] : [];
  }));
}

/** In diesen Zeiten ersetzt das Arbeitszimmer die Tagespauschale (§ 4 Abs. 5 Satz 1 Nr. 6c Satz 3 EStG, Rn. 21 und 39). */
export function gesperrteZeiten(zimmer: Arbeitszimmer, jahr: number): Zeitspanne[] {
  if (zimmer.abzug === "jahrespauschale") return [...zimmermonate(zimmer, jahr).keys()].map((m) => ({ von: tag(jahr, m, 1), bis: monatsende(tag(jahr, m, 1)) }));
  return zimmer.raeume.flatMap((r) => schnitt(dasJahr(jahr), r) ?? []);
}

/** Jeder Kalendertag zählt nur einmal (§ 4 Abs. 5 Satz 1 Nr. 6c EStG). Sucht eine Zeit, für die mehr Tage eingetragen sind, als es dort ohne Arbeitszimmer gibt. null: alles passt */
export function zuVieleTage(eintraege: readonly { tage: number; zeitraum: Zeitspanne | null }[], gesperrt: readonly Zeitspanne[], jahr: number): { zeit: Zeitspanne; tage: number; moeglich: number } | null {
  const alle = eintraege.map((e) => ({ tage: e.tage, zeit: e.zeitraum ?? dasJahr(jahr) }));
  for (const von of new Set(alle.map((e) => e.zeit.von).sort())) for (const bis of new Set(alle.map((e) => e.zeit.bis).sort())) {
    if (bis < von) continue;
    const zeit = { von, bis };
    const tage = alle.filter((e) => e.zeit.von >= von && e.zeit.bis <= bis).reduce((s, e) => s + e.tage, 0);
    const moeglich = gesperrt.reduce((s, g) => { const weg = schnitt(zeit, g); return weg === null ? s : s - tageIn(weg); }, tageIn(zeit));
    if (tage > moeglich) return { zeit, tage, moeglich };
  }
  return null;
}
