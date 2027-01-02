/** Einkommensteuer und Soli einer Person oder eines Paares für ein Jahr, mit allem, was ein Projekt dazubringt. */
import { familienausgleich, kinderfreibetrag, kindergeld } from "../einkommensteuer/abzuege.ts";
import { freibetragAnteile } from "../einkommensteuer/freibetrag.ts";
import { ab, auf, einkunft } from "../einkommensteuer/runden.ts";
import { solidaritaetszuschlag, tariflicheEinkommensteuer } from "../einkommensteuer/tarif.ts";
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet, gewerbesteuer, verlustabzug, verrechneVerlust, vomHundert } from "../holding/steuern.ts";
import type { Projektvergleichsdatei } from "./format.ts";

/** So viel eines Gewinns über dem Sockel darf ein alter Verlust mindern. Nur bis 2027 sind es 70 %. */
export function mindestbesteuerung(jahr: number, startjahr: number): number {
  const w = ladeWissen("projektvergleich", startjahr);
  return jahr >= w.wert("verlustGrenzeWiederAb") ? w.wert("verlustDarueberSpaeter") : ladeWissen("koerperschaftsteuer", startjahr).wert("verlustvortragDarueber");
}

export interface Privatjahr {
  /** Laufender Gewinn oder Verlust als Selbstständiger */
  betrieb: Cent;
  /** Gewinn aus dem Verkauf des Betriebs (§ 16, § 18 Abs. 3 EStG) */
  betriebsverkauf: Cent;
  gehalt: Cent;
  ausschuettung: Cent;
  /** Gewinn aus dem Verkauf von 100 % der Anteile (§ 17 EStG), vor dem Teileinkünfteverfahren */
  anteilsverkauf: Cent;
  /** Verlustvortrag vom Ende des Vorjahres (§ 10d Abs. 4 EStG) */
  verlustvortrag: Cent;
  gewerbe: { messbetrag: Cent; gewerbesteuer: Cent };
}
export const NICHTS: Privatjahr = { betrieb: 0, betriebsverkauf: 0, gehalt: 0, ausschuettung: 0, anteilsverkauf: 0, verlustvortrag: 0, gewerbe: { messbetrag: 0, gewerbesteuer: 0 } };

export interface Privatsteuer {
  steuerCent: Cent;
  verlustvortrag: Cent;
}

export class Person {
  private readonly d: Projektvergleichsdatei;
  private readonly tarifjahr: number;
  private readonly kinder: { freibetragCent: Cent; kindergeldCent: Cent }[];
  private readonly ohneProjekt: Cent;

  constructor(d: Projektvergleichsdatei) {
    this.d = d;
    this.tarifjahr = ladeWissen("vorauszahlungen", d.startjahr).wert("tarifjahr");
    const w = ladeWissen("einkommensteuer", this.tarifjahr);
    this.kinder = d.person.kinder.map((k) => ({ freibetragCent: kinderfreibetrag({ ...k, monate: 12 }, w), kindergeldCent: kindergeld({ ...k, monate: 12 }, w) }));
    this.ohneProjekt = this.rechne(NICHTS, d.startjahr).steuerCent;
  }

  /** Steuer, die das Projekt in diesem Jahr dazubringt. Negativ: So viel spart sein Verlust. */
  mehrsteuer(x: Privatjahr, jahr: number): Privatsteuer {
    const s = this.rechne(x, jahr);
    return { ...s, steuerCent: s.steuerCent - this.ohneProjekt };
  }

  private rechne(x: Privatjahr, jahr: number): Privatsteuer {
    const { person: p, startjahr } = this.d;
    const wa = ladeWissen("ausschuettung", startjahr);
    const ausKapital = Math.max(x.ausschuettung - p.freierPauschbetrag, 0);
    if (p.teileinkuenfte) return this.tarif(x, x.ausschuettung - anteil(x.ausschuettung, wa.wert("teileinkuenfteSteuerfrei"), 100), jahr);
    const est = vomHundert(ausKapital, wa.wert("kapitalertragsteuer"));
    const ohne = this.tarif(x, 0, jahr);
    const abgeltung = { ...ohne, steuerCent: ohne.steuerCent + est + abgerundet(est, wa.wert("soliSatz"), 1) };
    // Günstigerprüfung (§ 32d Abs. 6 EStG)
    const imTarif = ausKapital > 0 ? this.tarif(x, ausKapital, jahr) : abgeltung;
    return imTarif.steuerCent < abgeltung.steuerCent ? imTarif : abgeltung;
  }

  private tarif(x: Privatjahr, kapital: Cent, jahr: number): Privatsteuer {
    const { person: p, startjahr } = this.d;
    const w = ladeWissen("einkommensteuer", this.tarifjahr);
    const wp = ladeWissen("projektvergleich", startjahr);
    const splitting = p.zusammenveranlagung;
    const betrieb = einkunft(x.betrieb);
    const betriebsverkauf = einkunft(x.betriebsverkauf);
    const lohn = einkunft(Math.max(x.gehalt - (p.eigenerLohn ? 0 : ladeWissen("auszahlungsvergleich", startjahr).wert("arbeitnehmerPauschbetrag")), 0));
    const teil = vomHundert(Math.max(x.anteilsverkauf, 0), ladeWissen("firmenverkauf", startjahr).wert("steuerpflichtigerTeil"));
    const anteilsverkauf = einkunft(teil - freibetragAnteile(teil, { teil: 1, ganzes: 1 }, startjahr).bleibt);
    const einkuenfte = [p.einkuenfte, betrieb, betriebsverkauf, lohn, ab(kapital), anteilsverkauf];

    // Erst gleicht sich alles im Jahr aus, der Rest geht in die nächsten Jahre (§ 2 Abs. 3, § 10d Abs. 2 EStG).
    const gesamt = summe(einkuenfte);
    const verlust = verrechneVerlust(gesamt, x.verlustvortrag, wp.wert(splitting ? "verlustSockelZusammen" : "verlustSockel"), mindestbesteuerung(jahr, startjahr));
    const einkommen = Math.max(gesamt, 0) - verlust.abzug - p.abzuege;

    // Fünftelregelung (§ 34 Abs. 1 EStG). Was Verluste und Abzüge mindern, trifft zuerst die laufenden Einkünfte.
    const nachTarif = (cent: Cent): Cent => tariflicheEinkommensteuer(ab(Math.max(cent, 0)), this.tarifjahr, splitting);
    const steuer = (cent: Cent): Cent => {
      const zuVersteuern = ab(Math.max(cent, 0));
      if (betriebsverkauf <= 0) return nachTarif(zuVersteuern);
      const teiler = wp.wert("fuenftel");
      const rest = zuVersteuern - betriebsverkauf;
      if (rest < 0) return teiler * nachTarif(Math.floor(zuVersteuern / teiler));
      return nachTarif(rest) + teiler * (nachTarif(rest + Math.floor(betriebsverkauf / teiler)) - nachTarif(rest));
    };
    // § 35 EStG: Vielfaches des Messbetrags, höchstens die Gewerbesteuer und der Teil der Steuer, der auf den laufenden Betrieb fällt.
    const positive = summe(einkuenfte.filter((e) => e > 0));
    const nachAnrechnung = (tariflich: Cent): Cent => (x.gewerbe.gewerbesteuer === 0 || betrieb <= 0 ? tariflich
      : tariflich - Math.min(auf(x.gewerbe.messbetrag * w.wert("gewerbesteuerFaktor")), auf(x.gewerbe.gewerbesteuer), auf(anteil(tariflich, betrieb, positive)), tariflich));

    const a = familienausgleich(this.kinder, einkommen, steuer);
    const zurueck = summe(a.kinder.map((k) => (k.freibetragBesser ? k.kindergeldCent : 0)));
    // Für den Soli zählen die Freibeträge immer (§ 3 Abs. 2 SolzG).
    const fuerSoli = nachAnrechnung(steuer(einkommen - summe(this.kinder.map((k) => k.freibetragCent))));
    return { steuerCent: nachAnrechnung(steuer(a.rest)) + zurueck + solidaritaetszuschlag(fuerSoli, this.tarifjahr, splitting), verlustvortrag: verlust.rest };
  }
}

/** Gewerbesteuer eines Einzelunternehmens mit Freibetrag. Der alte Verlust geht vor dem Freibetrag ab (§ 10a Satz 1, § 11 Abs. 1 GewStG). */
export function gewerbesteuerPerson(gewinn: Cent, vortrag: Cent, hebesatz: number, startjahr: number): { messbetrag: Cent; gewerbesteuer: Cent; vortrag: Cent } {
  const ertrag = einkunft(gewinn);
  const v = verlustabzug("gewerbesteuer", ertrag, vortrag, startjahr);
  const gerundet = abgerundet(Math.max(ertrag - v.abzug, 0), 100, ladeWissen("gewerbesteuer", startjahr).wert("ertragAbrundung"));
  const freibetrag = ladeWissen("einkommensteuer", ladeWissen("vorauszahlungen", startjahr).wert("tarifjahr")).wert("gewerbesteuerFreibetrag");
  const s = gewerbesteuer(gerundet - freibetrag, hebesatz, startjahr);
  return { messbetrag: s.messbetrag, gewerbesteuer: s.gewerbesteuer, vortrag: v.rest };
}
