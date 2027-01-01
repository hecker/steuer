import { type Tag, jahrVon, landesfeiertage, keinWerktag, plusTage, tag } from "../gemeinsam/datum.ts";
import { steuerfreiAb } from "../krypto/krypto.ts";
import type { Nutzung, Nutzungszeit } from "./format.ts";

/** Zählt als eigene Wohnnutzung: selbst, durch ein Kind mit Kindergeld, oder als häusliches Arbeitszimmer (BMF-Schreiben Rz. 22 und 23, BFH IX R 27/19) */
const EIGEN: ReadonlySet<Nutzung> = new Set(["eigen", "kind", "arbeitszimmer"]);

interface Abschnitt { von: Tag; bis: Tag; art: Nutzung }

const abschnitte = (nutzung: readonly Nutzungszeit[], ende: Tag): Abschnitt[] => nutzung.filter((n) => n.ab <= ende).map((n, i, alle) => {
  const naechste = alle[i + 1];
  return { von: n.ab, bis: naechste ? plusTage(naechste.ab, -1) : ende, art: n.art };
});

/** Immer selbst bewohnt. Erlaubt ist Leerstand vor dem Einzug und nach dem Auszug (Rz. 25). */
function ausschliesslich(a: readonly Abschnitt[]): boolean {
  const muster = a.map((x) => (EIGEN.has(x.art) ? "e" : x.art === "leer-vor-einzug" ? "v" : x.art === "leer-nach-auszug" ? "n" : "x")).join("");
  return /^v*e+n*$/.test(muster);
}

/** Letzte zusammenhängende Zeit mit eigener Nutzung, und ob danach nur noch Leerstand bis zum Ende kam */
function letzteEigene(a: readonly Abschnitt[]): { von: Tag; bis: Tag; danachLeer: boolean } | null {
  let ende = a.length - 1;
  while (ende >= 0 && !EIGEN.has((a[ende] as Abschnitt).art)) ende--;
  if (ende < 0) return null;
  let anfang = ende;
  while (anfang > 0 && EIGEN.has((a[anfang - 1] as Abschnitt).art)) anfang--;
  const danach = a.slice(ende + 1);
  return { von: (a[anfang] as Abschnitt).von, bis: (a[ende] as Abschnitt).bis, danachLeer: danach.length > 0 && danach.every((x) => x.art === "leer-nach-auszug") };
}

/** Am 31.12. des vorvorigen Jahres, das ganze Vorjahr und am 1.1. selbst bewohnt (EStH 2025, Anhang 26, Fußnote 251) */
const dreiJahre = (z: { von: Tag; bis: Tag }, jahr: number): boolean => z.von <= tag(jahr - 2, 12, 31) && z.bis >= tag(jahr, 1, 1);

export type Ausnahme = "immer-selbst" | "drei-jahre" | "scheidung";
/** unklar: Das Ergebnis hängt davon ab, ob das Jahr des Vertrags oder des Übergangs zählt. */
export type Nutzungsurteil = Ausnahme | "unklar" | null;

export function pruefeNutzung(nutzung: readonly Nutzungszeit[], vertragAm: Tag, uebergangAm: Tag, trennungAm: Tag | null): Nutzungsurteil {
  const a = abschnitte(nutzung, uebergangAm);
  if (ausschliesslich(a)) return "immer-selbst";
  const z = letzteEigene(a);
  const jahre = z === null ? [] : z.danachLeer ? [jahrVon(z.bis)] : [...new Set([jahrVon(vertragAm), jahrVon(uebergangAm)])];
  const urteile = jahre.map((j) => z !== null && dreiJahre(z, j));
  if (urteile.length > 0 && urteile.every(Boolean)) return "drei-jahre";
  if (trennungAm !== null) {
    // Der Tag der Trennung gehört noch zur Zeit davor, auch wenn die nächste Nutzung an ihm beginnt.
    const bisTrennung = abschnitte(nutzung.filter((n) => n.ab < trennungAm), trennungAm);
    const t = letzteEigene(bisTrennung);
    if (/^v*e+$/.test(bisTrennung.map((x) => (EIGEN.has(x.art) ? "e" : x.art === "leer-vor-einzug" ? "v" : "x")).join(""))) return "scheidung";
    if (t !== null && t.bis === trennungAm && dreiJahre(t, jahrVon(trennungAm))) return "scheidung";
  }
  return urteile.some(Boolean) ? "unklar" : null;
}

/** Erster Tag, an dem ein Verkauf durch eigene Nutzung frei wäre, wenn alles so bleibt. null: zurzeit nicht selbst bewohnt. */
export function freiDurchNutzung(nutzung: readonly Nutzungszeit[], heute: Tag): Tag | null {
  const a = abschnitte(nutzung, heute);
  const z = letzteEigene(a);
  if (z === null || z.bis !== heute) return null;
  return ausschliesslich(a) ? heute : tag(jahrVon(z.von) + 2, 1, 1);
}

export interface Frist {
  /** Letzter Tag der Frist */
  endet: Tag;
  /** Erster steuerfreier Tag nach dem Kalender */
  freiAb: Tag;
  /** Erster Tag, der auch dann frei ist, wenn sich das Ende auf den nächsten Werktag verschiebt (§ 108 Abs. 3 AO) */
  sicherAb: Tag;
}

const feiertag = (t: Tag): boolean => keinWerktag(t) !== null || landesfeiertage(jahrVon(t)).has(t);

export function zehnjahresfrist(vertragAm: Tag, jahre: number): Frist {
  const freiAb = steuerfreiAb(vertragAm, jahre);
  const endet = plusTage(freiAb, -1);
  let werktag = endet;
  while (feiertag(werktag)) werktag = plusTage(werktag, 1);
  return { endet, freiAb, sicherAb: plusTage(werktag, 1) };
}
