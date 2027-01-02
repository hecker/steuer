import { type Tag, jahrVon, plusTage } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { hundertstel } from "../holding/steuern.ts";

/** Prozentsatz anwenden und auf volle Euro aufrunden (R 24a Abs. 1 EStR) */
export function volleEuroAuf(cent: Cent, satz: number): Cent {
  const nenner = 1_000_000n;
  return Number((BigInt(cent) * BigInt(hundertstel(satz)) + nenner - 1n) / nenner) * 100;
}

export interface Altersentlastung {
  name: string;
  /** Das Jahr nach dem 64. Geburtstag. Es legt Satz und Höchstbetrag für immer fest. */
  jahr: number;
  satz: number;
  hoechstensCent: Cent;
  /** Lohn ohne Pension und die Summe der übrigen Einkünfte, ohne Renten */
  grundlageCent: Cent;
  betragCent: Cent;
  /** Teil, der schon auf den Lohn entfällt. Nur der Rest mindert den Ausgleich für kleine Nebeneinkünfte (§ 46 Abs. 3 Satz 2 EStG). */
  lohnanteilCent: Cent;
}

/**
 * § 24a EStG, für jede Person einzeln. `lohn` ist der Bruttolohn ohne Versorgungsbezüge, `uebrige` die Summe der anderen Einkünfte
 * ohne Renten. null, wenn die Person vor dem Jahr noch nicht 64 war.
 */
export function altersentlastung(name: string, geboren: Tag | null, jahr: number, lohn: Cent, uebrige: Cent): Altersentlastung | null {
  if (geboren === null) return null;
  const w = ladeWissen("rente", jahr);
  // Ein Lebensjahr endet am Tag vor dem Geburtstag (§ 187 Abs. 2, § 188 Abs. 2 BGB). Am 1. Januar Geborene werden im Jahr davor 64.
  const danach = jahrVon(plusTage(geboren, -1)) + w.wert("altersentlastungAlter") + 1;
  if (danach > jahr) return null;
  const [satz = 0, hoechstens = 0] = w.kohorte("altersentlastung", danach);
  const grundlageCent = lohn + Math.max(0, uebrige);
  return { name, jahr: danach, satz, hoechstensCent: hoechstens, grundlageCent, betragCent: Math.min(volleEuroAuf(grundlageCent, satz), hoechstens), lohnanteilCent: volleEuroAuf(lohn, satz) };
}
