import { type Tag, jahrVon, landesfeiertage, monatsende, naechsterWerktag, plusMonate, tag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import { EIN_PROZENT, type Prozent } from "../holding/format.ts";
import { tageszahl, vortag } from "../holding/zinsen.ts";
import { type Darlehensdatei, RHYTHMUS_MONATE } from "./format.ts";

type Zinsregeln = Pick<Darlehensdatei, "zinsmethode" | "letzterTagZaehlt"> & { zinssatz: Prozent };
export type Auszahlungsplan = Zinsregeln & Pick<Darlehensdatei, "auszahlungen" | "rueckzahlung">;

/** Zeiten ohne Zinsen, beide Tage eingeschlossen. `bis` null: bis auf Weiteres */
export interface Pause { von: Tag; bis: Tag | null }

/** So viele Zahlungen rechnet das Programm höchstens. Monatlich sind das 50 Jahre. */
const MAX_ZAHLUNGEN = 600;

/**
 * Läuft durch die Zeit und zählt Zinsen. Gerundet wird je Kalenderjahr einmal, genau wie im Jahresabschluss der Holding.
 * Zinsen für eine Zahlung sind der Zuwachs seit der letzten: So ergeben alle Zahlungen eines Jahres zusammen die Jahreszinsen.
 */
export class Zinslauf {
  kapital: Cent = 0;
  private readonly regeln: Zinsregeln;
  private readonly nenner: bigint;
  private stand: Tag;
  private produkt = 0n;
  private fertig: Cent = 0;

  private readonly pausen: readonly Pause[];

  /** Die Pausen dürfen sich nicht überschneiden. */
  constructor(regeln: Zinsregeln, beginn: Tag, pausen: readonly Pause[] = []) {
    this.regeln = regeln;
    this.pausen = pausen;
    this.stand = vortag(beginn);
    this.nenner = BigInt(100 * EIN_PROZENT) * BigInt(regeln.zinsmethode === "act/365" ? 365 : 360);
  }

  /** Alle Zinsen bis einschließlich `bis`. Zurück geht es nicht. */
  zinsenBis(bis: Tag): Cent {
    while (jahrVon(this.stand) < jahrVon(bis)) {
      const silvester = tag(jahrVon(this.stand), 12, 31);
      this.vor(silvester);
      this.fertig += this.gerundet();
      this.produkt = 0n;
      this.stand = tag(jahrVon(silvester) + 1, 1, 1);
      // Der 1. Januar selbst zählt mit: ein Tag nach dem 31. Dezember
      this.produkt += BigInt(this.kapital) * BigInt(this.tage(silvester, this.stand));
    }
    this.vor(bis);
    return this.fertig + this.gerundet();
  }

  /** Kapital ändert sich ab dem Tag nach `nach`. */
  aendere(nach: Tag, betrag: Cent): void {
    this.zinsenBis(nach);
    this.kapital += betrag;
  }

  private vor(bis: Tag): void {
    if (bis <= this.stand) return;
    this.produkt += BigInt(this.kapital) * BigInt(this.tage(this.stand, bis));
    this.stand = bis;
  }

  /** Zinstage nach `nach` bis einschließlich `bis`, ohne die Pausen */
  private tage(nach: Tag, bis: Tag): number {
    const zahl = (a: Tag, b: Tag): number => tageszahl(b, this.regeln.zinsmethode) - tageszahl(a, this.regeln.zinsmethode);
    return this.pausen.reduce((summe, p) => {
      const ab = vortag(p.von) > nach ? vortag(p.von) : nach;
      const letzter = p.bis !== null && p.bis < bis ? p.bis : bis;
      return ab < letzter ? summe - zahl(ab, letzter) : summe;
    }, zahl(nach, bis));
  }

  private gerundet(): Cent {
    return Number((this.produkt * BigInt(this.regeln.zinssatz) * 2n + this.nenner) / (this.nenner * 2n));
  }
}

export interface Planzeile {
  faellig: Tag;
  /** Am Wochenende oder Feiertag reicht der nächste Werktag (§ 193 BGB) */
  zahlbarBis: Tag;
  /** Feiertag nur in einzelnen Ländern */
  landesfeiertag: string | null;
  zinsenCent: Cent;
  tilgungCent: Cent;
  zahlungCent: Cent;
  restCent: Cent;
}

/** Letzter Tag mit Zinsen, wenn am Tag `t` gezahlt wird. */
export const letzterZinstag = (r: Pick<Zinsregeln, "letzterTagZaehlt">, t: Tag): Tag => (r.letzterTagZaehlt ? t : vortag(t));

/** Vereinbarte Zahlungstage bis zum Ende, ohne Ende bis `horizont`. */
function zahlungstage(d: Auszahlungsplan, horizont: Tag): Tag[] {
  const { rhythmus, ersteZahlung, immerMonatsende, ende } = d.rueckzahlung;
  const schritt = RHYTHMUS_MONATE[rhythmus];
  const tage: Tag[] = [];
  if (ersteZahlung !== null && schritt > 0) {
    for (let i = 0; ; i++) {
      const t = immerMonatsende ? monatsende(ersteZahlung, i * schritt) : plusMonate(ersteZahlung, i * schritt);
      if (ende !== null ? t >= ende : t > horizont) break;
      tage.push(t);
      if (tage.length > MAX_ZAHLUNGEN) {
        if (ende === null) break;
        throw new SteuernFehler(`Der Plan hätte mehr als ${MAX_ZAHLUNGEN} Zahlungen. Bitte „rhythmus“ und „ende“ prüfen.`);
      }
    }
  }
  return ende === null ? tage : [...tage, ende];
}

interface Lauf { zeilen: Planzeile[]; zuKlein: boolean }

function simuliere(d: Auszahlungsplan, tage: readonly Tag[], betrag: Cent): Lauf {
  const { art, ende } = d.rueckzahlung;
  const lauf = new Zinslauf(d, d.auszahlungen[0]!.datum);
  const offen = [...d.auszahlungen];
  const zeilen: Planzeile[] = [];
  let bezahlt = 0;
  for (const t of tage) {
    while (offen[0] && offen[0].datum <= t) {
      const a = offen.shift()!;
      lauf.aendere(vortag(a.datum), a.betrag);
    }
    const bis = letzterZinstag(d, t);
    const zinsen = lauf.zinsenBis(bis) - bezahlt;
    const allesZurueck = t === ende;
    if (art === "gleiche-rate" && !allesZurueck && betrag <= zinsen) return { zeilen, zuKlein: true };
    const gewollt = art === "endfaellig" ? 0 : art === "gleiche-tilgung" ? betrag : betrag - zinsen;
    const tilgung = allesZurueck ? lauf.kapital : Math.min(gewollt, lauf.kapital);
    lauf.aendere(bis, -tilgung);
    bezahlt += zinsen;
    const zahlbarBis = naechsterWerktag(t);
    zeilen.push({
      faellig: t, zahlbarBis, landesfeiertag: landesfeiertage(jahrVon(zahlbarBis)).get(zahlbarBis) ?? null,
      zinsenCent: zinsen, tilgungCent: tilgung, zahlungCent: zinsen + tilgung, restCent: lauf.kapital,
    });
    if (lauf.kapital === 0 && offen.length === 0) break;
  }
  return { zeilen, zuKlein: false };
}

/** Kleinste gleiche Rate, mit der die letzte Zahlung nicht höher ist als die anderen. Gesucht statt mit Formel, damit Tage und Rundung genau passen. */
function sucheRate(d: Auszahlungsplan, tage: readonly Tag[]): Cent {
  const reicht = (rate: Cent): boolean => {
    const { zeilen, zuKlein } = simuliere(d, tage, rate);
    return !zuKlein && zeilen.at(-1)!.zahlungCent <= rate;
  };
  let zuWenig = 0;
  let genug = simuliere({ ...d, rueckzahlung: { ...d.rueckzahlung, art: "endfaellig" } }, tage, 0).zeilen.reduce((s, z) => s + z.zahlungCent, 0);
  while (genug - zuWenig > 1) {
    const mitte = Math.floor((zuWenig + genug) / 2);
    if (reicht(mitte)) genug = mitte;
    else zuWenig = mitte;
  }
  return genug;
}

export interface Tilgungsplan {
  /** Gleiche Tilgung oder Rate je Zahlung, null bei Rückzahlung in einer Summe */
  betragCent: Cent | null;
  berechnet: boolean;
  zeilen: Planzeile[];
  zinsenCent: Cent;
}

export function erstellePlan(d: Auszahlungsplan, horizont: Tag): Tilgungsplan {
  const { art, betrag: vereinbart, ende } = d.rueckzahlung;
  // Ohne Ende läuft eine Tilgung weiter, bis nichts mehr offen ist.
  const tage = zahlungstage(d, art === "endfaellig" ? horizont : "9999-12-31");
  const kapital = summe(d.auszahlungen.map((a) => a.betrag));
  const betrag = art === "endfaellig" ? null : vereinbart ?? (art === "gleiche-tilgung" ? Math.ceil(kapital / tage.length) : sucheRate(d, tage));
  const { zeilen, zuKlein } = simuliere(d, tage, betrag ?? 0);
  if (zuKlein) throw new SteuernFehler(`Die Rate von ${alsText(betrag ?? 0)} reicht nicht einmal für die Zinsen. Das Darlehen würde nie kleiner.`);
  if (ende === null && art !== "endfaellig" && zeilen.at(-1)!.restCent > 0) {
    throw new SteuernFehler(`Mit ${alsText(betrag ?? 0)} je Zahlung ist das Darlehen auch nach ${MAX_ZAHLUNGEN} Zahlungen nicht zurückgezahlt. Bitte „betrag“ und „rhythmus“ prüfen.`);
  }
  return { betragCent: betrag, berechnet: art !== "endfaellig" && vereinbart === null, zeilen, zinsenCent: summe(zeilen.map((z) => z.zinsenCent)) };
}
