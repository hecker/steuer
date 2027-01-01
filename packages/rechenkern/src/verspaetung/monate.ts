import { type Tag, frueherer, jahrVon, monatVon, monatsende, naechsterWerktag, tag } from "../gemeinsam/datum.ts";

/**
 * Letzter Tag des n-ten Monats, wenn der erste mit dem Tag `beginn` anfängt: der Tag vor dem gleichen Kalendertag,
 * am Monatsersten also der Monatsletzte (§ 187 Abs. 2, § 188 Abs. 2 und 3 BGB).
 */
export function monatsabschluss(beginn: Tag, n: number): Tag {
  const t = Number(beginn.slice(8, 10));
  return t === 1 ? monatsende(beginn, n - 1) : frueherer(tag(jahrVon(beginn), monatVon(beginn) + n, t - 1), monatsende(beginn, n));
}

/** Angefangene Monate von `beginn` bis `bis`, beide Tage eingeschlossen. 0, wenn `bis` davor liegt */
export function angefangeneMonate(beginn: Tag, bis: Tag): number {
  if (bis < beginn) return 0;
  let n = 1;
  while (monatsabschluss(beginn, n) < bis) n++;
  return n;
}

/** Volle Monate von `beginn` bis `bis`, beide Tage eingeschlossen (Anwendungserlass zu § 238 AO, Nr. 1) */
export function volleMonate(beginn: Tag, bis: Tag): number {
  let n = 0;
  while (monatsabschluss(beginn, n + 1) <= bis) n++;
  return n;
}

/** Der letzte volle Monat endete an einem Wochenende oder Feiertag, und `bis` liegt spätestens am Werktag danach. */
export function nurWegenWochenende(beginn: Tag, bis: Tag): boolean {
  const n = angefangeneMonate(beginn, bis);
  return n > 1 && naechsterWerktag(monatsabschluss(beginn, n - 1)) >= bis;
}
