import { Zinslauf, letzterZinstag } from "../darlehen/plan.ts";
import { type Tag, jahrVon, monatVon, monatsende, plusMonate, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import { vortag } from "../holding/zinsen.ts";
import type { Kredit, Kreditzweck } from "./format.ts";

/** Übliche Rate: Zins und anfängliche Tilgung im Jahr, geteilt durch zwölf */
export function rateAusTilgung(betrag: Cent, zinssatz: Prozent, tilgung: Prozent): Cent {
  const nenner = BigInt(100 * EIN_PROZENT) * 12n;
  return Number((BigInt(betrag) * BigInt(zinssatz + tilgung) * 2n + nenner) / (nenner * 2n));
}

export interface Kreditjahr { jahr: number; zinsenCent: Cent; tilgungCent: Cent; sondertilgungCent: Cent; restCent: Cent }

export interface Kreditplan {
  name: string;
  zweck: Kreditzweck;
  betragCent: Cent;
  rateCent: Cent;
  /** Die letzte Rate in der Zinsbindung kann kleiner sein, wenn der Kredit vorher abbezahlt ist. */
  abbezahltAm: Tag | null;
  zinsbindungBis: Tag;
  /** Nach der letzten Rate in der Zinsbindung */
  restschuldCent: Cent;
  zinsenCent: Cent;
  tilgungCent: Cent;
  sondertilgungCent: Cent;
  jahre: Kreditjahr[];
  /** Letztes Jahr, für das auch die Rate für Dezember in der Zinsbindung liegt. null: keines */
  letztesVollesJahr: number | null;
  /** Kündigung nach § 489 BGB, wenn die Zinsbindung länger läuft */
  kuendbarZum: Tag | null;
}

/** Eine Rate am Monatsersten gehört zum Monat davor, am 1. Januar also zum alten Jahr (§ 11 Abs. 2 Satz 2 EStG). */
const gehoertZu = (t: Tag): Tag => (t.endsWith("-01") ? vortag(t) : t);

export function kreditplan(k: Kredit, w: Wissen): Kreditplan {
  const immerMonatsende = k.ersteRate === monatsende(k.ersteRate);
  const regeln = { zinssatz: k.zinssatz, zinsmethode: k.zinsmethode, letzterTagZaehlt: immerMonatsende };
  const lauf = new Zinslauf(regeln, k.auszahlung);
  lauf.aendere(vortag(k.auszahlung), k.betrag);
  const offen = [...k.sondertilgungen];
  const jahre = new Map<number, Kreditjahr>();
  const imJahr = (jahr: number): Kreditjahr => {
    const j = jahre.get(jahr) ?? { jahr, zinsenCent: 0, tilgungCent: 0, sondertilgungCent: 0, restCent: 0 };
    jahre.set(jahr, j);
    return j;
  };
  let bezahlteZinsen = 0;
  let abbezahltAm: Tag | null = null;
  let letztesVollesJahr: number | null = null;
  const sondertilgungenVor = (grenze: (t: Tag) => boolean): void => {
    while (offen[0] && grenze(offen[0].datum)) {
      const s = offen.shift()!;
      if (s.betrag > lauf.kapital) throw new SteuernFehler(`Kredit „${k.name}“: Die Sondertilgung am ${tagAlsText(s.datum)} ist höher als die Restschuld von ${alsText(lauf.kapital)}.`);
      lauf.aendere(letzterZinstag(regeln, s.datum), -s.betrag);
      const j = imJahr(jahrVon(s.datum));
      j.sondertilgungCent += s.betrag;
      j.restCent = lauf.kapital;
    }
  };
  for (let i = 0; abbezahltAm === null; i++) {
    const t = immerMonatsende ? monatsende(k.ersteRate, i) : plusMonate(k.ersteRate, i);
    if (t > k.zinsbindungBis) break;
    sondertilgungenVor((s) => s < t);
    const bis = letzterZinstag(regeln, t);
    const zinsen = lauf.zinsenBis(bis) - bezahlteZinsen;
    if (k.rate <= zinsen && lauf.kapital > 0) throw new SteuernFehler(`Kredit „${k.name}“: Die Rate von ${alsText(k.rate)} deckt am ${tagAlsText(t)} nur die Zinsen von ${alsText(zinsen)} oder nicht einmal diese. Der Kredit würde nie kleiner. Kredite ohne laufende Tilgung werden nicht unterstützt.`);
    const tilgung = Math.min(k.rate - zinsen, lauf.kapital);
    lauf.aendere(bis, -tilgung);
    bezahlteZinsen += zinsen;
    const monat = gehoertZu(t);
    if (monatVon(monat) === 12) letztesVollesJahr = jahrVon(monat);
    const j = imJahr(jahrVon(monat));
    j.zinsenCent += zinsen;
    j.tilgungCent += tilgung;
    j.restCent = lauf.kapital;
    if (lauf.kapital === 0) abbezahltAm = t;
    sondertilgungenVor((s) => s === t);
  }
  sondertilgungenVor(() => true);
  const zeilen = [...jahre.values()].sort((a, b) => a.jahr - b.jahr);
  const kuendigung = plusMonate(k.auszahlung, 12 * w.wert("kuendigungJahre") + w.wert("kuendigungMonate"));
  return {
    name: k.name, zweck: k.zweck, betragCent: k.betrag, rateCent: k.rate, abbezahltAm, zinsbindungBis: k.zinsbindungBis, restschuldCent: lauf.kapital,
    zinsenCent: summe(zeilen.map((j) => j.zinsenCent)), tilgungCent: summe(zeilen.map((j) => j.tilgungCent)), sondertilgungCent: summe(zeilen.map((j) => j.sondertilgungCent)),
    jahre: zeilen, letztesVollesJahr, kuendbarZum: abbezahltAm === null && kuendigung < k.zinsbindungBis ? kuendigung : null,
  };
}
