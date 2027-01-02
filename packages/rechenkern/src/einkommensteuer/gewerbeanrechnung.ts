import { type Cent, anteil, summe } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { auf } from "./runden.ts";

/** Das Vierfache des Messbetrags, für jeden Betrieb höchstens die zu zahlende Gewerbesteuer (§ 35 Abs. 1 Satz 1 und 5 EStG) */
export const anrechenbareGewerbesteuer = (betriebe: readonly { messbetragCent: Cent; zuZahlenCent: Cent }[], w: Wissen): Cent =>
  summe(betriebe.map((b) => Math.min(Math.floor(b.messbetragCent * w.wert("gewerbesteuerFaktor")), auf(b.zuZahlenCent))));

/** Höchstbetrag: der Teil der Steuer, der auf die gewerblichen Einkünfte fällt (§ 35 Abs. 1 Satz 2 EStG). `gewerblich` und `alle` enthalten nur positive Einkünfte. */
export const ermaessigungGewerbesteuer = (steuer: Cent, gewerblich: Cent, alle: Cent, anrechenbar: Cent): Cent =>
  gewerblich === 0 ? 0 : Math.min(auf(anrechenbar), auf(anteil(steuer, gewerblich, alle)), steuer);
