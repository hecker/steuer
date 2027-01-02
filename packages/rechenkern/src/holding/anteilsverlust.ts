import { type Cent, anteil } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "./format.ts";
import { abgerundet } from "./steuern.ts";

/** Verlust einer Person, die aus ihrer GmbH, UG oder Holding weniger zurückbekommt, als sie eingezahlt hat */
export interface Anteilsverlust {
  verlustCent: Cent;
  /** So viel weniger Einkommensteuer und Soli auf andere Einkünfte. 0, wenn der Verlust nicht zählt */
  gespartCent: Cent;
  /** Teil des Verlusts ohne Steuerwirkung in dieser Rechnung, weil er nicht verrechenbar ist oder der Anteil zu klein ist */
  nichtGerechnetCent: Cent;
}

export interface Anteilseigner {
  beteiligung: Prozent;
  /** Eigener Satz in dem Jahr, in dem die Auflösung abgeschlossen ist */
  steuersatz: Prozent;
  solidaritaetszuschlag: boolean;
  /** Es gibt genug andere Einkünfte, und die Firma wird ganz aufgelöst */
  verrechenbar: boolean;
}

/**
 * § 17 Abs. 4 mit § 3c Abs. 2 EStG, je Person. Nur für Anteile im Privatvermögen, die sie seit der Gründung oder mehr als fünf Jahre hält (§ 17 Abs. 2 Satz 6 EStG).
 * Hält eine Holding die Anteile, zählt ihr Verlust nicht (§ 8b Abs. 3 Satz 3 KStG). Dann gehört hierher nur der Verlust der Person mit der Holding.
 * `w` ist das Wissen „aktienvergleich“. Kein Verlust: null.
 */
export function anteilsverlust(verlustCent: Cent, p: Anteilseigner, w: Wissen): Anteilsverlust | null {
  if (verlustCent <= 0) return null;
  if (!p.verrechenbar || p.beteiligung < w.wert("privatHoechstens") * EIN_PROZENT) return { verlustCent, gespartCent: 0, nichtGerechnetCent: verlustCent };
  const steuer = anteil(anteil(verlustCent, w.wert("anteilsverlustTeil"), 100), p.steuersatz, 100 * EIN_PROZENT);
  return { verlustCent, gespartCent: steuer + (p.solidaritaetszuschlag ? abgerundet(steuer, w.wert("soli"), 1) : 0), nichtGerechnetCent: 0 };
}

/** Quellen im Wissen „aktienvergleich“, die nur bei einem solchen Verlust zählen */
export const ANTEILSVERLUST_QUELLEN: readonly string[] = ["estg3c", "esth17"];
