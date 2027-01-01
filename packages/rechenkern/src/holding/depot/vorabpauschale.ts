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
  const nenner = 10_000n * 10_000n;
  const basisertrag = v.preisAnfang * BigInt(hundertstel(w.wert("basisertragFaktor"))) * BigInt(hundertstel(w.wert(`basiszins${jahr - 1}`)));
  const ausschuettung = v.ausschuettung * nenner;
  const mehrbetrag = (v.preisEnde - v.preisAnfang) * nenner + ausschuettung;
  const begrenzt = mehrbetrag < basisertrag ? mehrbetrag : basisertrag;
  const jeAnteil = begrenzt - ausschuettung;
  if (jeAnteil <= 0n) return 0;
  const neu = v.zukaeufe.reduce((a, z) => a + z.menge, 0n);
  const zwoelftel = (bestand - neu) * 12n + v.zukaeufe.reduce((a, z) => a + z.menge * BigInt(13 - z.monat), 0n);
  const teiler = nenner * EINS * EINS * 12n;
  return Number((jeAnteil * zwoelftel * 100n * 2n + teiler) / (teiler * 2n));
}
