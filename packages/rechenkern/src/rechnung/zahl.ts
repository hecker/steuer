import type { Cent } from "../gemeinsam/geld.ts";

/** Genaue Dezimalzahl: ziffern / 10^stellen. Preise und Mengen haben oft mehr als zwei Nachkommastellen. */
export interface Zahl {
  ziffern: bigint;
  stellen: number;
}

/** null, wenn es keine Zahl nach XML-Schema ist. Exponenten und Kommas gibt es dort nicht. */
export function leseZahl(text: string): Zahl | null {
  const m = /^([+-]?)(\d{0,18})(?:\.(\d{0,20}))?$/.exec(text.trim());
  if (!m || (!m[2] && !m[3])) return null;
  const nach = (m[3] ?? "").replace(/0+$/, "");
  const ziffern = BigInt(`${m[2]}${nach}` || "0");
  return { ziffern: m[1] === "-" ? -ziffern : ziffern, stellen: nach.length };
}

export const mal = (a: Zahl, b: Zahl): Zahl => ({ ziffern: a.ziffern * b.ziffern, stellen: a.stellen + b.stellen });
export const vonCent = (cent: Cent): Zahl => ({ ziffern: BigInt(cent), stellen: 2 });
export const zahlAlsText = (z: Zahl): string => {
  const s = String(z.ziffern < 0n ? -z.ziffern : z.ziffern).padStart(z.stellen + 1, "0");
  return `${z.ziffern < 0n ? "-" : ""}${s.slice(0, s.length - z.stellen)}${z.stellen > 0 ? `,${s.slice(-z.stellen)}` : ""}`;
};

/** a / b in Cent, kaufmännisch gerundet (ab 0,5 vom Nullpunkt weg). null, wenn es nicht darstellbar ist. */
export function inCent(a: Zahl, b: Zahl = { ziffern: 1n, stellen: 0 }): Cent | null {
  if (b.ziffern === 0n) return null;
  let zaehler = a.ziffern * 10n ** BigInt(b.stellen + 2);
  let nenner = b.ziffern * 10n ** BigInt(a.stellen);
  if (nenner < 0n) [zaehler, nenner] = [-zaehler, -nenner];
  const betrag = zaehler < 0n ? -zaehler : zaehler;
  const cent = Number((betrag * 2n + nenner) / (nenner * 2n));
  if (!Number.isSafeInteger(cent)) return null;
  return zaehler < 0n && cent !== 0 ? -cent : cent;
}
