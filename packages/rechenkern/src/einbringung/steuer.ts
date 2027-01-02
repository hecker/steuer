/** Einkommensteuer und Soli, die durch den Wechsel dazukommen. Ohne Kirchensteuer, Gewerbesteuer und Zinsen. */
import { solidaritaetszuschlag, tarifjahr, tariflicheEinkommensteuer } from "../einkommensteuer/tarif.ts";
import type { Cent } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";

export interface Mehrsteuer {
  einkommensteuerCent: Cent;
  soliCent: Cent;
  gesamtCent: Cent;
}

export interface Tariflage { jahr: number; splitting: boolean }
export type Satz = "normal" | "fuenftelregelung" | "ermaessigt";

/** Steuer auf `laufend` und darüber auf `gewinn` nach dem gewählten Satz (§ 34 Abs. 1 und 3 EStG) */
function einkommensteuer(laufend: Cent, gewinn: Cent, satz: Satz, { jahr, splitting }: Tariflage, wissen: Wissen): Cent {
  const tarif = (cent: Cent): Cent => tariflicheEinkommensteuer(cent, jahr, splitting);
  const sockel = tarif(laufend);
  if (gewinn <= 0 || satz === "normal") return tarif(laufend + gewinn);
  if (satz === "fuenftelregelung") {
    const teile = wissen.wert("fuenftel");
    return sockel + teile * (tarif(laufend + Math.trunc(gewinn / teile)) - sockel);
  }
  // 56 % des Durchschnittssatzes, mindestens 14 %. Ganze Zahlen, abgerundet auf volle Cent.
  const gesamt = BigInt(laufend + gewinn);
  const ermaessigt = BigInt(gewinn) * BigInt(tarif(laufend + gewinn)) * BigInt(wissen.wert("ermaessigterSatz")) / (gesamt * 100n);
  const mindestens = BigInt(gewinn) * BigInt(wissen.wert("mindestsatz")) / 100n;
  return sockel + Number(ermaessigt > mindestens ? ermaessigt : mindestens);
}

/** Steuer mit dem Wechsel minus Steuer ohne ihn */
export function mehrsteuer(vorher: Cent, laufend: Cent, gewinn: Cent, satz: Satz, { jahr, splitting }: Tariflage, wissen: Wissen): Mehrsteuer {
  const lage = { jahr: tarifjahr(jahr), splitting };
  const ohne = tariflicheEinkommensteuer(vorher, lage.jahr, lage.splitting);
  const mit = einkommensteuer(laufend, gewinn, satz, lage, wissen);
  const einkommensteuerCent = mit - ohne;
  const soliCent = solidaritaetszuschlag(mit, lage.jahr, lage.splitting) - solidaritaetszuschlag(ohne, lage.jahr, lage.splitting);
  return { einkommensteuerCent, soliCent, gesamtCent: einkommensteuerCent + soliCent };
}
