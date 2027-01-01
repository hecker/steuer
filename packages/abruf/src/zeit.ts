/** Qonto und Stripe nennen Zeitpunkte in Weltzeit. Für den Auszug zählt der Tag in Deutschland. */
import type { Tag } from "@steuern/rechenkern";

const BERLIN = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });

export function berlinerTag(zeitpunkt: Date): Tag {
  const teile = Object.fromEntries(BERLIN.formatToParts(zeitpunkt).map((t) => [t.type, t.value]));
  return `${teile["year"]}-${teile["month"]}-${teile["day"]}`;
}

export function plusTage(tag: Tag, tage: number): Tag {
  return new Date(Date.parse(`${tag}T00:00:00Z`) + tage * 86_400_000).toISOString().slice(0, 10);
}

/** Ein Kalendermonat, von und bis einschließlich */
export interface Monat {
  name: string;
  von: Tag;
  bis: Tag;
}

export function monat(name: string): Monat {
  const [jahr = 0, nr = 0] = name.split("-").map(Number);
  return { name, von: `${name}-01`, bis: new Date(Date.UTC(jahr, nr, 0)).toISOString().slice(0, 10) };
}

export function monateVon(erster: string, letzter: string): Monat[] {
  const monate: Monat[] = [];
  for (let name = erster; name <= letzter; name = plusTage(monat(name).bis, 1).slice(0, 7)) monate.push(monat(name));
  return monate;
}
