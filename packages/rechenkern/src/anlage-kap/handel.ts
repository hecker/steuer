/** Käufe, Verkäufe und Wechselkurse lesen, für Aktien und Fonds gleich. */
import { jahrVon } from "../gemeinsam/datum.ts";
import { type Cent, alsEingabe, anteil } from "../gemeinsam/geld.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import { type Handel, MILLIONSTEL } from "./format.ts";

function millionstel(l: HoldingLeser, feld: string, beispiel: string): number {
  const wert = l.roh(feld);
  const m = typeof wert === "string" ? /^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(wert) : null;
  const zahl = m ? Number(m[1]) * MILLIONSTEL + Number((m[2] ?? "").padEnd(6, "0")) : 0;
  if (zahl > 0) return zahl;
  const zuGenau = typeof wert === "string" && /^\d{1,9}[.,]\d{7,}$/.test(wert);
  l.melde(`„${feld}“ muss eine Zahl größer als 0 in Anführungszeichen sein, höchstens sechs Nachkommastellen, ohne Tausenderpunkt, z. B. "${beispiel}".${zuGenau ? " Hat die Abrechnung mehr Stellen, runde auf sechs. Sind alle Stücke verkauft, müssen Käufe und Verkäufe zusammen genau aufgehen." : ""}`);
  return MILLIONSTEL;
}

interface Umrechner {
  inEuro: (betrag: Cent) => Cent;
  anzeige: (betrag: Cent) => string | null;
  waehrung: string;
  /** in Millionstel, bei Euro 1 */
  kurs: number;
  kursText: string | null;
}

/** `kurs` sagt, wie viel fremdes Geld ein Euro kostet. So veröffentlichen ihn auch Zentralbanken. */
export function leseWaehrung(l: HoldingLeser): Umrechner {
  const waehrung = l.text("waehrung");
  if (waehrung !== "" && !/^[A-Z]{3}$/.test(waehrung)) l.melde("„waehrung“ muss das Kürzel aus drei Buchstaben sein, z. B. EUR oder USD.");
  if (waehrung === "EUR") {
    if (l.hat("kurs")) l.melde("„kurs“ gibt es nur bei fremder Währung.");
    return { inEuro: (b) => b, anzeige: () => null, waehrung, kurs: MILLIONSTEL, kursText: null };
  }
  const kurs = millionstel(l, "kurs", "1,0812");
  const text = String(l.roh("kurs")).replace(".", ",");
  return { inEuro: (b) => anteil(b, MILLIONSTEL, kurs), anzeige: (b) => `${alsEingabe(b)} ${waehrung} / ${text}`, waehrung, kurs, kursText: text };
}

export function handel(l: HoldingLeser, jahr: number): Handel {
  const datum = l.tag("datum");
  const stueck = millionstel(l, "stueck", "10");
  const betrag = l.groesserNull("betrag");
  const gebuehren = l.positiv("gebuehren");
  const inEuroGezahlt = l.betragOderNull("gebuehrenEuro") ?? 0;
  const w = leseWaehrung(l);
  if (jahrVon(datum) > jahr) l.melde(`Der Tag liegt nach ${jahr}. Spätere Käufe und Verkäufe gehören nicht in diese Datei.`);
  return { datum, stueck, betrag: w.inEuro(betrag), gebuehren: w.inEuro(gebuehren) + inEuroGezahlt, umrechnung: w.anzeige(betrag) };
}

/** Zu keinem Zeitpunkt darf mehr verkauft sein, als gekauft wurde. */
export function pruefeBestand(w: { name: string; kaeufe: Handel[]; verkaeufe: Handel[] }, ort: string, fehler: string[]): void {
  for (const v of w.verkaeufe) {
    const bis = (liste: readonly Handel[]): number => liste.filter((h) => h.datum <= v.datum).reduce((s, h) => s + h.stueck, 0);
    if (bis(w.verkaeufe) > bis(w.kaeufe)) {
      fehler.push(`${ort}, ${w.name}: Am ${v.datum} sind mehr Stück verkauft als gekauft. Es müssen alle Käufe und Verkäufe seit dem ersten Kauf in der Datei stehen, auch aus früheren Jahren.`);
      return;
    }
  }
}

/** „10“ oder „0,5“ */
export function stueckText(millionstel: number): string {
  const rest = String(millionstel % MILLIONSTEL).padStart(6, "0").replace(/0+$/, "");
  return `${Math.trunc(millionstel / MILLIONSTEL)}${rest === "" ? "" : `,${rest}`}`;
}
