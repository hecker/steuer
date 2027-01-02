import type { Cent } from "./geld.ts";

export interface Werbungskostenabzug {
  /** Zählen die tatsächlichen Kosten und nicht der Pauschbetrag? */
  tatsaechlich: boolean;
  abzugCent: Cent;
}

/** Werbungskosten oder Pauschbetrag nach § 9a EStG. Mit `zusaetzlich` zählt der Gewerkschaftsbeitrag neben dem Pauschbetrag (Satz 3, ab 2026). */
export function werbungskostenOderPauschbetrag(kosten: Cent, gewerkschaft: Cent, pauschbetrag: Cent, zusaetzlich: boolean): Werbungskostenabzug {
  const tatsaechlich = kosten + gewerkschaft;
  const pauschal = pauschbetrag + (zusaetzlich ? gewerkschaft : 0);
  return tatsaechlich > pauschal ? { tatsaechlich: true, abzugCent: tatsaechlich } : { tatsaechlich: false, abzugCent: pauschal };
}
