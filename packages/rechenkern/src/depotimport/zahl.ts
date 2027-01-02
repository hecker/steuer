import { SteuernFehler } from "../gemeinsam/fehler.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import { istTag } from "../gemeinsam/datum.ts";
import type { DATUMSFORMATE_IMPORT } from "./format.ts";

/** Wie die Mengen der Kryptodatei: 18 Nachkommastellen, nie als Kommazahl */
export const EINS = 10n ** 18n;

export const betragVon = (z: bigint): bigint => (z < 0n ? -z : z);

/** zaehler / nenner, kaufmännisch gerundet. nenner > 0 */
export function teile(zaehler: bigint, nenner: bigint): bigint {
  const q = (betragVon(zaehler) * 2n + nenner) / (nenner * 2n);
  return zaehler < 0n ? -q : q;
}

export interface Zahl {
  wert: bigint;
  stellen: number;
  /** „1.234“: Tausenderpunkt ohne Nachkommastellen. Könnte mit dem anderen Dezimalzeichen auch 1,234 heißen. */
  mehrdeutig: boolean;
}

/** „-1.234,56“ mit dem angegebenen Dezimalzeichen. Passt der Aufbau nicht genau, gibt es null. */
export function leseZahl(text: string, dezimal: "," | "."): Zahl | null {
  const [d, t] = dezimal === "," ? [",", "\\."] : ["\\.", ","];
  const m = new RegExp(`^([+\\-\u2212]?)(\\d{1,3}(?:${t}\\d{3}){1,4}|\\d{1,13})(?:${d}(\\d{1,18}))?$`).exec(text);
  if (!m) return null;
  const ganz = m[2] ?? "";
  const rest = m[3] ?? "";
  const betrag = BigInt(ganz.replace(/\D/g, "")) * EINS + BigInt(rest.padEnd(18, "0"));
  return { wert: m[1] === "" || m[1] === "+" ? betrag : -betrag, stellen: rest.length, mehrdeutig: rest === "" && /\D/.test(ganz) };
}

export function alsCent(z: bigint): Cent {
  const cent = Number(teile(z * 100n, EINS));
  if (!Number.isSafeInteger(cent)) throw new SteuernFehler("Ein Betrag in der CSV ist zu groß.");
  return cent === 0 ? 0 : cent;
}

/** Liest den Tag und eine Uhrzeit dahinter, z. B. „2026-03-02T09:30:00Z“. */
export function leseZeitpunkt(text: string, format: (typeof DATUMSFORMATE_IMPORT)[number]): { tag: string; zeit: string; utc: boolean } | null {
  const vorn = text.slice(0, format.length);
  const hinten = text.slice(format.length);
  const teil = (zeichen: string): string => [...format].flatMap((f, i) => (f === zeichen ? [vorn[i] ?? ""] : [])).join("");
  if (vorn.length < format.length || [...format].some((f, i) => (/[TMJ]/.test(f) ? !/\d/.test(vorn[i] ?? "") : f !== vorn[i]))) return null;
  const tag = `${teil("J")}-${teil("M")}-${teil("T")}`;
  if (!istTag(tag)) return null;
  if (hinten === "") return { tag, zeit: "", utc: false };
  const m = /^[T ;,]\s?(\d{2}):?(\d{2})(?::?(\d{2})(?:\.\d{1,9})?)?(Z?)$/.exec(hinten);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3] ?? 0) > 59) return null;
  return { tag, zeit: `${m[1]}:${m[2]}:${m[3] ?? "00"}`, utc: m[4] === "Z" };
}
