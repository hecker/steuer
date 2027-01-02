import { hundertstel } from "../holding/steuern.ts";
import type { Cent } from "./geld.ts";

/** Prozentsatz anwenden und auf volle Euro aufrunden, für Beträge ab 0 (Altersentlastungsbetrag nach R 24a Abs. 1 EStR, Versorgungsfreibetrag nach § 19 Abs. 2 EStG) */
export function volleEuroAuf(cent: Cent, satz: number): Cent {
  const nenner = 1_000_000n;
  return Number((BigInt(cent) * BigInt(hundertstel(satz)) + nenner - 1n) / nenner) * 100;
}
