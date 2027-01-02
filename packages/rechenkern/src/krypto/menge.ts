import { type Cent } from "../gemeinsam/geld.ts";
import type { Menge } from "./format.ts";

const STELLEN = 18;
const EINS = 10n ** BigInt(STELLEN);

/** Liest "0,5" oder "0.5" mit höchstens 18 Nachkommastellen. Alles andere ist null, auch 0. */
export function leseMenge(text: string): Menge | null {
  const m = /^(\d{1,15})(?:[.,](\d{1,18}))?$/.exec(text);
  if (!m) return null;
  const menge = BigInt(m[1] ?? "0") * EINS + BigInt((m[2] ?? "").padEnd(STELLEN, "0"));
  return menge > 0n ? menge : null;
}

/** "0,5", ohne Rundung und ohne Nullen am Ende */
export function mengeAlsText(menge: Menge): string {
  const rest = (menge % EINS).toString().padStart(STELLEN, "0").replace(/0+$/, "");
  return `${menge / EINS}${rest ? `,${rest}` : ""}`;
}

/** zaehler / nenner kaufmännisch gerundet, mit fester Zahl an Nachkommastellen, auch unter 0: „107,69“ */
export function gerundetAlsText(zaehler: bigint, nenner: bigint, stellen: number): string {
  const eins = 10n ** BigInt(stellen);
  const betrag = ((zaehler < 0n ? -zaehler : zaehler) * eins * 2n + nenner) / (nenner * 2n);
  return `${zaehler < 0n && betrag > 0n ? "-" : ""}${betrag / eins},${(betrag % eins).toString().padStart(stellen, "0")}`;
}

/** cent × teil / ganz, kaufmännisch auf ganze Cent gerundet. Nur für Beträge ab 0. */
export function centAnteil(cent: Cent, teil: Menge, ganz: Menge): Cent {
  return Number((BigInt(cent) * teil * 2n + ganz) / (ganz * 2n));
}

/** Verteilt einen Betrag nach Mengen. Gerundet wird die laufende Summe, deshalb geht nie ein Cent verloren. */
export function verteile(cent: Cent, mengen: readonly Menge[]): Cent[] {
  const ganz = mengen.reduce((a, b) => a + b, 0n);
  let bisher = 0n;
  let verteilt = 0;
  return mengen.map((m) => {
    bisher += m;
    const teil = centAnteil(cent, bisher, ganz) - verteilt;
    verteilt += teil;
    return teil;
  });
}
