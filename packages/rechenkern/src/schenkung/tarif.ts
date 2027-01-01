import { type Tag, jahrVon, monatVon, plusTage, tag } from "../gemeinsam/datum.ts";
import { type Cent, prozent } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Schenkungsdatei, Steuerklasse, Verhaeltnis } from "./format.ts";

const STUFEN = 7;
const HUNDERT_EURO = 10_000;

/** Auf volle 100 Euro nach unten (§ 10 Abs. 1 Satz 6 ErbStG), nie unter null. */
export const abgerundet = (cent: Cent): Cent => Math.floor(Math.max(0, cent) / HUNDERT_EURO) * HUNDERT_EURO;

export const nachJahren = (t: Tag, jahre: number): Tag => tag(jahrVon(t) + jahre, monatVon(t), Number(t.slice(8)));

/** Erster Tag des Zehnjahreszeitraums. Er wird zurückgerechnet, der Tag des letzten Erwerbs zählt mit (R E 14.1 Abs. 1). */
export const zeitraumBeginn = (am: Tag, wissen: Wissen): Tag => plusTage(nachJahren(am, -wissen.wert("zusammenrechnungJahre")), 1);

/** Besonderer Versorgungsfreibetrag im Erbfall, vor einer Kürzung (§ 17 ErbStG). */
export function versorgungsfreibetrag(d: Pick<Schenkungsdatei, "art" | "verhaeltnis" | "am" | "geburtstag">, wissen: Wissen): Cent {
  if (d.art !== "erbfall") return 0;
  if (d.verhaeltnis === "ehepartner") return wissen.wert("versorgungEhepartner");
  const { geburtstag } = d;
  if (d.verhaeltnis !== "kind" || geburtstag === null) return 0;
  for (const i of [1, 2, 3, 4]) if (d.am <= nachJahren(geburtstag, wissen.wert(`versorgungKindAlter${i}`))) return wissen.wert(`versorgungKind${i}`);
  return d.am < nachJahren(geburtstag, wissen.wert("versorgungKindAlter5")) ? wissen.wert("versorgungKind5") : 0;
}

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
