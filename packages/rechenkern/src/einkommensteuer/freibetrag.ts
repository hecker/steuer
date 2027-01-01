import { type Cent, anteil } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";

/** Nennbetrag und Stammkapital, oder Prozentsatz und 100 %. Nur der Nennbetrag ist bei Anteilen wie einem Drittel genau. */
export interface Anteilsbruch {
  teil: number;
  ganzes: number;
}

/**
 * Freibetrag nach § 17 Abs. 3 EStG für Verkauf, Auflösung und Umzug ins Ausland.
 * Er richtet sich nach dem schon auf 60 % gekürzten Gewinn (R 17 Abs. 9 EStR).
 */
export function freibetragAnteile(steuerpflichtig: Cent, { teil, ganzes }: Anteilsbruch, jahr: number): { anteil: Cent; bleibt: Cent } {
  const wissen = ladeWissen("freibetrag-anteile", jahr);
  const voll = anteil(wissen.wert("freibetrag"), teil, ganzes);
  const ueber = Math.max(0, steuerpflichtig - anteil(wissen.wert("freibetragGrenze"), teil, ganzes));
  return { anteil: voll, bleibt: Math.max(0, Math.min(steuerpflichtig, voll - ueber)) };
}
