/** Körperschaftsteuer, Soli und Gewerbesteuer für den Zeitraum der Abwicklung (§ 11 KStG, § 16 GewStDV) */
import { type Tag, jahrVon, monatVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen, unterstuetzteJahre } from "../gemeinsam/wissen.ts";
import { abgerundet, gewerbesteuer } from "../holding/steuern.ts";
import { verlustabzug } from "../verluste/verlustabzug.ts";
import type { Liquidation } from "./format.ts";

/** Für Jahre, deren Recht noch nicht im Wissen steht, gilt das jüngste bekannte. Die Ausgabe weist darauf hin. */
export const rechtsjahr = (jahr: number): number => Math.min(jahr, Math.max(...unterstuetzteJahre("gewerbesteuer")));

export interface Gewerbesteuerjahr {
  jahr: number;
  monate: number;
  ertragCent: Cent;
  ertragAbgerundetCent: Cent;
  messbetragCent: Cent;
  hebesatz: number;
  gewerbesteuerCent: Cent;
}

export interface Abwicklungssteuern {
  verlustabzugKoerperschaftsteuerCent: Cent;
  zuVersteuernCent: Cent;
  satz: number;
  koerperschaftsteuerCent: Cent;
  solidaritaetszuschlagCent: Cent;
  verlustabzugGewerbesteuerCent: Cent;
  gewerbesteuer: Gewerbesteuerjahr[];
  summeCent: Cent;
}

/** Kalendermonate je Jahr. Angefangene zählen voll (R 7.1 Abs. 8 GewStR). */
export function monateJeJahr(von: Tag, bis: Tag): { jahr: number; monate: number }[] {
  const ergebnis = [];
  for (let jahr = jahrVon(von); jahr <= jahrVon(bis); jahr++) {
    const erster = jahr === jahrVon(von) ? monatVon(von) : 1;
    const letzter = jahr === jahrVon(bis) ? monatVon(bis) : 12;
    ergebnis.push({ jahr, monate: letzter - erster + 1 });
  }
  return ergebnis;
}

/** Teilt einen Betrag nach Gewichten. Die Teile ergeben genau den Betrag. */
export function aufteilen(betrag: Cent, gewichte: readonly number[]): Cent[] {
  const gesamt = summe(gewichte);
  let bisher = 0;
  let verteilt = 0;
  return gewichte.map((g) => {
    bisher += g;
    const ziel = anteil(betrag, bisher, gesamt);
    const teil = ziel - verteilt;
    verteilt = ziel;
    return teil;
  });
}

/** `satzJahr`: Jahr, in dem die Abwicklung endet. Sein Steuersatz gilt für den ganzen Gewinn (BFH I R 35/12, Rn. 14). */
export function abwicklungssteuern(d: Liquidation, gewinn: Cent, bis: Tag, satzJahr: number, wissen: Wissen): Abwicklungssteuern {
  const recht = rechtsjahr(satzJahr);
  const kst = ladeWissen("koerperschaftsteuer", recht);
  const sockel = kst.wert("verlustvortragSockel");
  if (gewinn > sockel && Math.max(d.verlustvortragKoerperschaftsteuer, d.verlustvortragGewerbesteuer) > sockel) {
    throw new SteuernFehler("Gewinn der Liquidation und Verlustvortrag liegen beide über 1.000.000 €. Dann ist der Abzug begrenzt, und die Grenze ändert sich nach 2027. Das wird nicht unterstützt.");
  }
  const abzugKst = verlustabzug("koerperschaftsteuer", gewinn, d.verlustvortragKoerperschaftsteuer, recht).abzug;
  const abzugGew = verlustabzug("gewerbesteuer", gewinn, d.verlustvortragGewerbesteuer, recht).abzug;
  const zuVersteuern = Math.max(gewinn, 0) - abzugKst;
  const satz = wissen.wert(`satz${satzJahr}`);
  const koerperschaftsteuer = abgerundet(zuVersteuern, satz, kst.wert("rundung"));
  const soli = abgerundet(koerperschaftsteuer, kst.wert("soliSatz"), 1);
  const monate = monateJeJahr(d.aufloesung, bis);
  const ertraege = aufteilen(Math.max(gewinn, 0) - abzugGew, monate.map((m) => m.monate));
  const jahre = monate.map((m, i): Gewerbesteuerjahr => {
    const hebesatz = d.hebesaetze.get(m.jahr) ?? 0;
    const ertrag = ertraege[i] ?? 0;
    const g = gewerbesteuer(ertrag, hebesatz, rechtsjahr(m.jahr));
    return { ...m, ertragCent: ertrag, ertragAbgerundetCent: g.gewerbeertragAbgerundet, messbetragCent: g.messbetrag, hebesatz, gewerbesteuerCent: g.gewerbesteuer };
  });
  return {
    verlustabzugKoerperschaftsteuerCent: abzugKst, zuVersteuernCent: zuVersteuern, satz, koerperschaftsteuerCent: koerperschaftsteuer, solidaritaetszuschlagCent: soli,
    verlustabzugGewerbesteuerCent: abzugGew, gewerbesteuer: jahre, summeCent: koerperschaftsteuer + soli + summe(jahre.map((j) => j.gewerbesteuerCent)),
  };
}
