import { type Cent, volleEuro } from "../gemeinsam/geld.ts";

/** Cent zu Gunsten runden, wie es die amtliche Anleitung für die Formulare vorsieht */
export const auf = (cent: Cent): Cent => volleEuro(cent + 99);
export const ab = volleEuro;
/** Einkünfte: Gewinn ab, Verlust auf */
export const einkunft = (cent: Cent): Cent => (cent >= 0 ? ab(cent) : 0 - auf(-cent));
