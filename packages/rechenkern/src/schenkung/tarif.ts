import { type Cent, prozent } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Schenkungsdatei, Steuerklasse, Verhaeltnis } from "./format.ts";

const STUFEN = 7;
const HUNDERT_EURO = 10_000;

/** Auf volle 100 Euro nach unten (§ 10 Abs. 1 Satz 6 ErbStG), nie unter null. */
export const abgerundet = (cent: Cent): Cent => Math.floor(Math.max(0, cent) / HUNDERT_EURO) * HUNDERT_EURO;

/** Steuer auf den abgerundeten steuerpflichtigen Erwerb, mit Härteausgleich (§ 19 Abs. 1 und 3 ErbStG). */
export function steuer(erwerb: Cent, klasse: Steuerklasse, wissen: Wissen): { satz: number; steuerCent: Cent; haerteausgleich: boolean } {
  const grenze = (stufe: number): Cent => wissen.wert(`grenze${stufe}`);
  const satzVon = (stufe: number): number => wissen.wert(`satz${klasse}Stufe${stufe}`);
  let stufe = 1;
  while (stufe < STUFEN && erwerb > grenze(stufe)) stufe++;
  const satz = satzVon(stufe);
  const voll = prozent(erwerb, satz);
  if (stufe === 1) return { satz, steuerCent: voll, haerteausgleich: false };
  const unten = grenze(stufe - 1);
  const hoechstens = prozent(unten, satzVon(stufe - 1)) + prozent(erwerb - unten, satz <= 30 ? 50 : 75);
  return { satz, steuerCent: Math.min(voll, hoechstens), haerteausgleich: hoechstens < voll };
}

/** Steuerklasse und persönlicher Freibetrag (§§ 15, 16 ErbStG). */
export function einordnung(verhaeltnis: Verhaeltnis, art: Schenkungsdatei["art"], wissen: Wissen): { klasse: Steuerklasse; freibetragCent: Cent } {
  const mit = (klasse: Steuerklasse, name: string) => ({ klasse, freibetragCent: wissen.wert(name) });
  switch (verhaeltnis) {
    case "ehepartner": return mit(1, "freibetragEhepartner");
    case "kind":
    case "enkel-elternteil-verstorben": return mit(1, "freibetragKind");
    case "enkel": return mit(1, "freibetragEnkel");
    case "urenkel": return mit(1, "freibetragKlasse1");
    case "eltern-grosseltern": return art === "erbfall" ? mit(1, "freibetragKlasse1") : mit(2, "freibetragKlasse2");
    case "geschwister":
    case "nichte-neffe":
    case "stiefelternteil":
    case "schwiegerkind":
    case "schwiegereltern":
    case "frueherer-ehepartner": return mit(2, "freibetragKlasse2");
    case "sonstige": return mit(3, "freibetragKlasse3");
  }
}
