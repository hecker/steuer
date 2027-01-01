import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, volleEuro } from "../gemeinsam/geld.ts";
import { type Wissen, ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet, hundertstel } from "../holding/steuern.ts";

/** (a · y + b) · y + c mit y = Teil über `ab` in Zehntausend Euro, auf volle Euro abgerundet. Ganze Zahlen, damit nichts ungenau wird. */
function progression(euro: number, ab: number, a: number, b: number, c: number): number {
  const d = BigInt(euro - ab);
  // y² hat den Nenner 10^8, a ist in Hundertsteln: gemeinsamer Nenner 10^10.
  const zaehler = BigInt(hundertstel(a)) * d * d + BigInt(hundertstel(b)) * d * 10_000n + BigInt(hundertstel(c)) * 100_000_000n;
  return Number(zaehler / 10_000_000_000n);
}

const gerade = (euro: number, satz: number, abzug: number): number => Number((BigInt(euro) * BigInt(hundertstel(satz)) / 100n - BigInt(hundertstel(abzug))) / 100n);

const euroWert = (w: Wissen, name: string): number => w.wert(name) / 100;

/** Grundtarif nach § 32a Abs. 1 EStG, Ergebnis in Cent */
export function tariflicheEinkommensteuer(zuVersteuern: Cent, jahr: number): Cent {
  if (!Number.isSafeInteger(zuVersteuern) || zuVersteuern < 0) throw new SteuernFehler("Interner Fehler: Der Tarif gilt nur für ganze Beträge ab 0.");
  const w = ladeWissen("einkommensteuer", jahr);
  const x = volleEuro(zuVersteuern) / 100;
  const [grund, zone2, zone3, zone4] = ["grundfreibetrag", "zone2Bis", "zone3Bis", "zone4Bis"].map((n) => euroWert(w, n)) as [number, number, number, number];
  const euro = x <= grund ? 0
    : x <= zone2 ? progression(x, grund, w.wert("zone2Quadrat"), w.wert("zone2Linear"), 0)
    : x <= zone3 ? progression(x, zone2, w.wert("zone3Quadrat"), w.wert("zone3Linear"), w.wert("zone3Sockel"))
    : x <= zone4 ? gerade(x, w.wert("zone4Satz"), w.wert("zone4Abzug"))
    : gerade(x, w.wert("zone5Satz"), w.wert("zone5Abzug"));
  return euro * 100;
}

/** Soli auf die festgesetzte Einkommensteuer bei Einzelveranlagung (§§ 3 und 4 SolzG 1995). Bruchteile eines Cents fallen weg. */
export function solidaritaetszuschlag(einkommensteuer: Cent, jahr: number): Cent {
  const w = ladeWissen("einkommensteuer", jahr);
  const darueber = einkommensteuer - w.wert("soliFreigrenze");
  return darueber <= 0 ? 0 : Math.min(abgerundet(einkommensteuer, w.wert("soliSatz"), 1), abgerundet(darueber, w.wert("soliMilderung"), 1));
}
