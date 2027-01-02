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

/** Schreibweisen für Menschen: „€800.00“, „100,00 €“, „1.000,00-“ und „-“ für ein leeres Feld. Die Zahl selbst bleibt, wie sie ist. */
export function bereinigeZahl(text: string): { text: string; euro: boolean } {
  const ohne = text.replace(/^([+\-\u2212]?)\s?€\s?/, "$1").replace(/\s?€$/, "");
  const euro = ohne !== text;
  if (/^[-\u2212\u2013\u2014]{1,2}$/.test(ohne)) return { text: "", euro };
  return { text: ohne.replace(/^(\d.*)[-\u2212]$/, "-$1"), euro };
}

const DEUTSCHE_ZEIT = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Gesetzliche Zeit nach § 4 EinhZeitG: Weltzeit plus eine Stunde, in der Sommerzeit plus zwei. */
function deutscheZeit(ms: number): { tag: string; zeit: string } {
  const t = Object.fromEntries(DEUTSCHE_ZEIT.formatToParts(ms).map((p) => [p.type, p.value]));
  return { tag: `${t["year"]}-${t["month"]}-${t["day"]}`, zeit: `${t["hour"]}:${t["minute"]}:${t["second"]}` };
}

export interface Zeitpunkt {
  /** Tag und Uhrzeit in deutscher gesetzlicher Zeit */
  tag: string;
  zeit: string;
  tagInDatei: string;
  folge: string;
  /** Die Datei nennt eine Uhrzeit, aber keine Zeitzone */
  ohneZone: boolean;
}

/** Liest den Tag und eine Uhrzeit dahinter, z. B. „2026-03-02T09:30:00Z“. `zone` gilt, wenn der Text keine nennt. */
export function leseZeitpunkt(text: string, format: (typeof DATUMSFORMATE_IMPORT)[number], zone: "deutsch" | "utc" = "deutsch"): Zeitpunkt | null {
  const vorn = text.slice(0, format.length);
  const hinten = text.slice(format.length);
  const teil = (zeichen: string): string => [...format].flatMap((f, i) => (f === zeichen ? [vorn[i] ?? ""] : [])).join("");
  if (vorn.length < format.length || [...format].some((f, i) => (/[TMJ]/.test(f) ? !/\d/.test(vorn[i] ?? "") : f !== vorn[i]))) return null;
  const tag = `${teil("J")}-${teil("M")}-${teil("T")}`;
  if (!istTag(tag)) return null;
  if (hinten === "") return { tag, zeit: "", tagInDatei: tag, folge: tag, ohneZone: false };
  const m = /^[T ;,]\s?(\d{2}):?(\d{2})(?::?(\d{2})(?:\.\d{1,9})?)?(?:(Z| ?UTC| ?GMT)| ?([+-])(\d{2}):?(\d{2}))?$/.exec(hinten);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3] ?? 0) > 59 || Number(m[6] ?? 0) > 14 || Number(m[7] ?? 0) > 59) return null;
  const zeit = `${m[1]}:${m[2]}:${m[3] ?? "00"}`;
  const genannt = m[4] !== undefined || m[5] !== undefined;
  // Genau Mitternacht schreiben viele Dateien, wenn sie die Uhrzeit nicht kennen.
  const bekannt = zeit !== "00:00:00" || m[5] !== undefined;
  if (!genannt && zone === "deutsch") return { tag, zeit: bekannt ? zeit : "", tagInDatei: tag, folge: `${tag} ${zeit}`, ohneZone: bekannt };
  const versatz = (m[5] === "-" ? -1 : 1) * (Number(m[6] ?? 0) * 60 + Number(m[7] ?? 0)) * 60_000;
  const ms = Date.parse(`${tag}T${zeit}Z`) - versatz;
  const hier = deutscheZeit(ms);
  // Am Ende der Sommerzeit gibt es die Stunde ab 2 Uhr zweimal. „A“ und „B“ halten die Reihenfolge.
  const gleich = (anders: number): boolean => deutscheZeit(anders).zeit === hier.zeit;
  const stunde = gleich(ms + 3_600_000) ? "A" : gleich(ms - 3_600_000) ? "B" : "";
  return { tag: hier.tag, zeit: bekannt ? hier.zeit : "", tagInDatei: tag, folge: `${hier.tag} ${hier.zeit.slice(0, 2)}${stunde}${hier.zeit.slice(2)}`, ohneZone: !genannt && bekannt };
}
