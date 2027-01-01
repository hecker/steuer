import { type Tag, jahrVon, landesfeiertage, keinWerktag, plusTage, spaeterer, tag } from "../gemeinsam/datum.ts";
import { steuerfreiAb } from "../krypto/krypto.ts";
import type { Verkaufsnutzung, Nutzungszeit } from "./format.ts";

/** Zählt als eigene Wohnnutzung: selbst, durch ein Kind mit Kindergeld, oder als häusliches Arbeitszimmer (BMF-Schreiben Rz. 22 und 23, BFH IX R 27/19) */
const EIGEN: ReadonlySet<Verkaufsnutzung> = new Set(["eigen", "kind", "arbeitszimmer"]);

interface Abschnitt { von: Tag; bis: Tag; art: Verkaufsnutzung }

const abschnitte = (nutzung: readonly Nutzungszeit[], ende: Tag): Abschnitt[] => nutzung.filter((n) => n.ab <= ende).map((n, i, alle) => {
  const naechste = alle[i + 1];
  return { von: n.ab, bis: naechste ? plusTage(naechste.ab, -1) : ende, art: n.art };
});

/** Immer selbst bewohnt. Erlaubt ist Leerstand vor dem Einzug und nach dem Auszug (Rz. 25). */
function ausschliesslich(a: readonly Abschnitt[]): boolean {
  const muster = a.map((x) => (EIGEN.has(x.art) ? "e" : x.art === "leer-vor-einzug" ? "v" : x.art === "leer-nach-auszug" ? "n" : "x")).join("");
  return /^v*e+n*$/.test(muster);
}

interface Zeit { von: Tag; bis: Tag }

/** Jede zusammenhängende Zeit mit eigener Nutzung. leer: danach kam bis zum Ende nur noch Leerstand nach dem Auszug. */
function eigeneZeiten(a: readonly Abschnitt[]): (Zeit & { leer: boolean })[] {
  const zeiten: (Zeit & { leer: boolean })[] = [];
  a.forEach((x, i) => {
    if (!EIGEN.has(x.art)) return;
    const letzte = zeiten.at(-1);
    const danach = a.slice(i + 1);
    const leer = danach.length > 0 && danach.every((y) => y.art === "leer-nach-auszug");
    const vorher = a[i - 1];
    if (letzte && vorher && EIGEN.has(vorher.art)) Object.assign(letzte, { bis: x.bis, leer });
    else zeiten.push({ von: x.von, bis: x.bis, leer });
  });
  return zeiten;
}

/** Am 31.12. des vorvorigen Jahres, das ganze Vorjahr und am 1.1. selbst bewohnt (EStH 2025, Anhang 26, Fußnote 251) */
const dreiJahre = (z: Zeit, jahr: number): boolean => z.von <= tag(jahr - 2, 12, 31) && z.bis >= tag(jahr, 1, 1);

/** Drei Jahre bis zum Jahr des Auszugs, danach nur noch leer (Rz. 25 letzter Satz) */
const leerNachDreiJahren = (a: readonly Abschnitt[]): boolean => eigeneZeiten(a).some((z) => z.leer && dreiJahre(z, jahrVon(z.bis)));
/** Was nach diesen Tagen im selben Jahr kommt, schadet nicht. Deshalb zählt jede Zeit, nicht nur die letzte. */
const dreiJahreBis = (a: readonly Abschnitt[], jahr: number): boolean => eigeneZeiten(a).some((z) => dreiJahre(z, jahr));

function bisZurTrennung(nutzung: readonly Nutzungszeit[], trennungAm: Tag): boolean {
  // Der Tag der Trennung gehört noch zur Zeit davor, auch wenn die nächste Nutzung an ihm beginnt.
  const a = abschnitte(nutzung.filter((n) => n.ab < trennungAm), trennungAm);
  return (ausschliesslich(a) && a.at(-1)?.art !== "leer-nach-auszug") || dreiJahreBis(a, jahrVon(trennungAm));
}

export type Ausnahme = "immer-selbst" | "drei-jahre" | "scheidung";
/** unklar: Das Ergebnis hängt davon ab, ob der Tag des Vertrags oder des Übergangs zählt. */
export type Nutzungsurteil = Ausnahme | "unklar" | null;

export function pruefeNutzung(nutzung: readonly Nutzungszeit[], vertragAm: Tag, uebergangAm: Tag, trennungAm: Tag | null): Nutzungsurteil {
  if (ausschliesslich(abschnitte(nutzung, uebergangAm))) return "immer-selbst";
  const urteile = [vertragAm, uebergangAm].map((ende) => {
    const a = abschnitte(nutzung, ende);
    return dreiJahreBis(a, jahrVon(ende)) || leerNachDreiJahren(a);
  });
  if (urteile.every(Boolean)) return "drei-jahre";
  if (trennungAm !== null && bisZurTrennung(nutzung, trennungAm)) return "scheidung";
  return urteile.some(Boolean) ? "unklar" : null;
}

/** Wovon ein freier Verkauf noch abhängt: dort wohnen bleiben, leer lassen, Scheidungsvereinbarung, Verkauf noch in diesem Jahr */
export type Bedingung = "bewohnt" | "leer" | "scheidung" | "jahr";
export interface Zeitfenster {
  ab: Tag;
  /** Letzter Tag für Vertrag und Übergabe. null: kein Ende, solange die Bedingungen stimmen */
  bis: Tag | null;
  bedingungen: Bedingung[];
}

/** Wann ein Teil durch eigene Nutzung frei wäre, wenn alles so bleibt wie heute. Das Fenster ohne Ende steht vorn. */
function fenster(nutzung: readonly Nutzungszeit[], heute: Tag, trennungAm: Tag | null): Zeitfenster[] {
  const a = abschnitte(nutzung, heute);
  const jahr = jahrVon(heute);
  const z = eigeneZeiten(a).at(-1);
  const wohntDort = z !== undefined && z.bis === heute;
  const ergebnis: Zeitfenster[] = [];
  if (wohntDort) ergebnis.push({ ab: ausschliesslich(a) ? heute : spaeterer(heute, tag(jahrVon(z.von) + 2, 1, 1)), bis: null, bedingungen: ["bewohnt"] });
  else if (ausschliesslich(a) || leerNachDreiJahren(a)) ergebnis.push({ ab: heute, bis: null, bedingungen: ["leer"] });
  if (trennungAm !== null && bisZurTrennung(nutzung, trennungAm)) ergebnis.push({ ab: heute, bis: null, bedingungen: ["scheidung"] });
  if (dreiJahreBis(a, jahr)) ergebnis.push({ ab: heute, bis: tag(jahr, 12, 31), bedingungen: ["jahr"] });
  return ergebnis;
}

/** Erstes Fenster, in dem alle Teile durch eigene Nutzung frei wären. null: keines, wenn alles so bleibt. */
export function freiDurchNutzung(teile: readonly (readonly Nutzungszeit[])[], heute: Tag, trennungAm: Tag | null): Zeitfenster | null {
  const je = teile.map((n) => fenster(n, heute, trennungAm));
  for (const ab of je.flat().map((f) => f.ab).sort()) {
    const passend = je.map((alle) => alle.find((f) => f.ab <= ab && (f.bis === null || f.bis >= ab)));
    if (!passend.every((f) => f !== undefined)) continue;
    return { ab, bis: passend.map((f) => f.bis).filter((t) => t !== null).sort()[0] ?? null, bedingungen: [...new Set(passend.flatMap((f) => f.bedingungen))] };
  }
  return null;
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
