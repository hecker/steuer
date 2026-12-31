import { type Tag, jahrVon, monatVon, monatsende, plusTage, tag } from "../gemeinsam/datum.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { type Darlehen, EIN_PROZENT } from "./format.ts";

const TAG_MS = 86_400_000;

/** Fortlaufende Tageszahl bis einschließlich `t`. Bei 30/360 hat jeder Monat 30 Tage. */
export function tageszahl(t: Tag, methode: Darlehen["zinsmethode"]): number {
  if (methode !== "30/360") return Date.parse(`${t}T00:00:00Z`) / TAG_MS;
  const imMonat = t === monatsende(t) ? 30 : Math.min(Number(t.slice(8, 10)), 30);
  return 360 * jahrVon(t) + 30 * (monatVon(t) - 1) + imMonat;
}

/** Änderung des Kapitals, wirksam ab dem Tag nach `nach` */
export interface Kapitalaenderung {
  nach: Tag;
  betrag: Cent;
}

export const vortag = (t: Tag): Tag => plusTage(t, -1);

/** Zinsen vom 1. Januar des Jahres bis einschließlich `bis`, erst am Ende einmal auf Cent gerundet. */
export function zinsen(d: Pick<Darlehen, "zinssatz" | "zinsmethode">, aenderungen: readonly Kapitalaenderung[], jahr: number, bis: Tag): Cent {
  const jahresanfang = tag(jahr - 1, 12, 31);
  let produkt = 0n;
  for (const { nach, betrag } of aenderungen) {
    const tage = tageszahl(bis, d.zinsmethode) - tageszahl(nach < jahresanfang ? jahresanfang : nach, d.zinsmethode);
    if (tage > 0) produkt += BigInt(betrag) * BigInt(tage);
  }
  const nenner = BigInt(100 * EIN_PROZENT) * BigInt(d.zinsmethode === "act/365" ? 365 : 360);
  return Number((produkt * BigInt(d.zinssatz) * 2n + nenner) / (nenner * 2n));
}
