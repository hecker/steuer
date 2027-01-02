/** Tabelle als CSV, so wie Excel mit deutschen Einstellungen sie öffnet: UTF-8 mit Kennung am Anfang, Semikolon, Dezimalkomma. */
import { tagAlsText } from "../gemeinsam/datum.ts";
import { alsEingabe } from "../gemeinsam/geld.ts";
import { type Mappe, type Tabelle, type Zelle, vorspann, zellentext } from "./format.ts";

/**
 * Programme halten Text mit =, +, - oder @ am Anfang für eine Formel, auch in Anführungszeichen. Ein Apostroph davor verhindert es.
 * Die breiten Zeichen stammen aus asiatischen Schriften, manche Programme behandeln sie gleich.
 */
export const wieFormel = (text: string): boolean => /^[\s\p{Cc}\p{Cf}]*[=+\-@\uff1d\uff0b\uff0d\uff20]/u.test(text);
export const ohneFormel = (text: string): string => (wieFormel(text) ? `'${text}` : text);

function feld(z: Zelle): string {
  if (z === null) return "";
  if (typeof z === "string") return `"${ohneFormel(zellentext(z)).replaceAll('"', '""')}"`;
  if ("cent" in z) return alsEingabe(z.cent);
  if ("ganzeEuro" in z) return String(z.ganzeEuro);
  return "tag" in z ? tagAlsText(z.tag) : String(z.zahl).replace(".", ",");
}

export function alsCsv(m: Mappe, t: Tabelle): string {
  const breit = (z: readonly Zelle[]): string => Array.from({ length: t.kopf.length }, (_, i) => feld(z[i] ?? null)).join(";");
  return `\uFEFF${[...vorspann(m, t).map((v) => [v]), [], t.kopf, ...t.zeilen].map((z) => `${breit(z)}\r\n`).join("")}`;
}
