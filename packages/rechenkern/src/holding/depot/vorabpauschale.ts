import { type Cent } from "../../gemeinsam/geld.ts";
import { ladeWissen } from "../../gemeinsam/wissen.ts";
import type { Menge } from "../../krypto/format.ts";
import { hundertstel } from "../steuern.ts";
import type { Fondsvorjahr } from "./format.ts";

const EINS = 10n ** 18n;

/**
 * Vorabpauschale für das Jahr vor `jahr` in Cent (§ 18 InvStG), zugeflossen am ersten Werktag von `jahr`. Gerundet wird einmal am Ende (BMF-Schreiben Rz. 18.4).
 * Für jeden vollen Monat vor dem Kaufmonat fällt ein Zwölftel weg.
 */
export function vorabpauschale(bestand: Menge, v: Pick<Fondsvorjahr, "preisAnfang" | "preisEnde" | "ausschuettung" | "zukaeufe">, jahr: number): Cent {
  const w = ladeWissen("wertpapiere", jahr);
  return vorabpauschaleMitZins(bestand, v, w.wert("basisertragFaktor"), w.wert(`basiszins${jahr - 1}`));
}

/** Zwischenschritte je Anteil, ungerundet und mal `nenner`. Liegt `ergebnis` unter 0, gibt es keine Vorabpauschale. */
export interface VorabJeAnteil { nenner: bigint; basisertrag: bigint; mehrbetrag: bigint; niedriger: bigint; ergebnis: bigint }

export function vorabJeAnteil(v: Pick<Fondsvorjahr, "preisAnfang" | "preisEnde" | "ausschuettung">, faktor: number, basiszins: number): VorabJeAnteil {
  const nenner = 10_000n * 10_000n;
  const basisertrag = v.preisAnfang * BigInt(hundertstel(faktor)) * BigInt(hundertstel(basiszins));
  const ausschuettung = v.ausschuettung * nenner;
  const mehrbetrag = (v.preisEnde - v.preisAnfang) * nenner + ausschuettung;
  const niedriger = mehrbetrag < basisertrag ? mehrbetrag : basisertrag;
  return { nenner, basisertrag, mehrbetrag, niedriger, ergebnis: niedriger - ausschuettung };
}

/** Dieselbe Rechnung mit eigenem Basiszins, für Jahre, in denen er noch nicht bekannt ist */
export function vorabpauschaleMitZins(bestand: Menge, v: Pick<Fondsvorjahr, "preisAnfang" | "preisEnde" | "ausschuettung" | "zukaeufe">, faktor: number, basiszins: number): Cent {
  const { nenner, ergebnis: jeAnteil } = vorabJeAnteil(v, faktor, basiszins);
  if (jeAnteil <= 0n) return 0;
  const neu = v.zukaeufe.reduce((a, z) => a + z.menge, 0n);
  const zwoelftel = (bestand - neu) * 12n + v.zukaeufe.reduce((a, z) => a + z.menge * BigInt(13 - z.monat), 0n);
  const teiler = nenner * EINS * EINS * 12n;
  return Number((jeAnteil * zwoelftel * 100n * 2n + teiler) / (teiler * 2n));
}
