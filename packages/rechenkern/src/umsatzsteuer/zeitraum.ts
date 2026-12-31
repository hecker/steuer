import type { Firma } from "../buchungen/format.ts";
import { type Tag, frueherer, jahrVon, keinWerktag, monatVon, monatsende, naechsterWerktag, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";

export interface Zeitraum {
  /** "2026-03" oder "2026-Q1" */
  schluessel: string;
  jahr: number;
  rhythmus: "monat" | "quartal";
  bezeichnung: string;
  von: Tag;
  bis: Tag;
}

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

export function leseZeitraum(text: string): Zeitraum {
  const m = /^(\d{4})-(?:(0[1-9]|1[0-2])|Q([1-4]))$/.exec(text);
  if (!m) throw new SteuernFehler(`„${text}“ ist kein Voranmeldungszeitraum. Beispiele: 2026-03 für März, 2026-Q1 für das 1. Quartal.`);
  const jahr = Number(m[1]);
  const quartal = m[3] ? Number(m[3]) : null;
  const letzterMonat = quartal ? quartal * 3 : Number(m[2]);
  const von = tag(jahr, quartal ? letzterMonat - 2 : letzterMonat, 1);
  return {
    schluessel: text,
    jahr,
    rhythmus: quartal ? "quartal" : "monat",
    bezeichnung: quartal ? `${quartal}. Quartal ${jahr}` : `${MONATE[letzterMonat - 1]} ${jahr}`,
    von,
    bis: monatsende(tag(jahr, letzterMonat, 1)),
  };
}

/** Liegen beide Tage im selben Monat oder Quartal? */
export function gleicherZeitraum(a: Tag, b: Tag, rhythmus: Zeitraum["rhythmus"]): boolean {
  return zeitraeumeImJahr(jahrVon(a), rhythmus).some((z) => [a, b].every((t) => t >= z.von && t <= z.bis));
}

/** Nummern der Kalendermonate im Zeitraum */
export function monateIm(z: Zeitraum): number[] {
  return Array.from({ length: monatVon(z.bis) - monatVon(z.von) + 1 }, (_, i) => monatVon(z.von) + i);
}

/** Alle Voranmeldungszeiträume eines Jahres */
export function zeitraeumeImJahr(jahr: number, rhythmus: Zeitraum["rhythmus"]): Zeitraum[] {
  return rhythmus === "quartal"
    ? [1, 2, 3, 4].map((q) => leseZeitraum(`${jahr}-Q${q}`))
    : Array.from({ length: 12 }, (_, i) => leseZeitraum(tag(jahr, i + 1, 1).slice(0, 7)));
}

/** Letzter Voranmeldungszeitraum des Jahres. Endet die Tätigkeit vorher, ist es der mit ihrem letzten Tag (§ 48 Abs. 4 UStDV). */
function istLetzter(z: Zeitraum, ende: Tag | null): boolean {
  return ende !== null && jahrVon(ende) === z.jahr ? z.von <= ende && z.bis >= ende : monatVon(z.bis) === 12;
}

/** Gilt die Dauerfristverlängerung für den Zeitraum, der an diesem Tag endet? */
export function istVerlaengert(firma: Firma, bis: Tag): boolean {
  return firma.dauerfristverlaengerung && (!firma.dauerfristverlaengerungBis || bis.slice(0, 7) <= firma.dauerfristverlaengerungBis);
}

/**
 * Letzter Zeitraum mit Dauerfristverlängerung. Hier geht die Sondervorauszahlung ab (§ 48 Abs. 4 UStDV),
 * auch bei Ende der Tätigkeit, Verzicht oder Widerruf im Jahr (UStAE Abschnitt 18.4 Abs. 5 Satz 4 und 5).
 */
export function istAbzugszeitraum(z: Zeitraum, firma: Firma): boolean {
  const bis = firma.dauerfristverlaengerungBis ? monatsende(`${firma.dauerfristverlaengerungBis}-01`) : null;
  const ende = firma.ende ?? null;
  return istLetzter(z, bis && ende ? frueherer(bis, ende) : bis ?? ende);
}

export interface Frist {
  /** Tag, an dem Meldung und Zahlung spätestens da sein müssen */
  faellig: Tag;
  /** gesetzlicher Tag vor der Verschiebung */
  gesetzlich: Tag;
  dauerfristverlaengerung: boolean;
  /** z. B. "Samstag", wenn der gesetzliche Tag kein Werktag ist */
  verschobenWegen: string | null;
}

/**
 * Berücksichtigt Wochenenden und bundesweite Feiertage. Feiertage einzelner Länder treffen 2025 bis 2027
 * keine dieser Fristen (siehe Test „Landesfeiertage“).
 */
export function abgabefrist(bis: Tag, dauerfristverlaengerung: boolean, wissen: Wissen): Frist {
  const monate = 1 + (dauerfristverlaengerung ? wissen.wert("dauerfristMonate") : 0);
  const gesetzlich = monatsende(bis, monate).slice(0, 8) + String(wissen.wert("abgabetag")).padStart(2, "0");
  return { faellig: naechsterWerktag(gesetzlich), gesetzlich, dauerfristverlaengerung, verschobenWegen: keinWerktag(gesetzlich) };
}
