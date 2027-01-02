import { type Cent, anteil } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT, type Prozent } from "./format.ts";
import { abgerundet } from "./steuern.ts";

/** Verlust einer Person, die aus ihrer GmbH, UG oder Holding weniger zurückbekommt, als sie eingezahlt hat */
export interface Anteilsverlust {
  verlustCent: Cent;
  /** So viel weniger Einkommensteuer und Soli auf andere Einkünfte. 0, wenn der Verlust nicht zählt */
  gespartCent: Cent;
}

/**
 * § 17 Abs. 4 mit § 3c Abs. 2 EStG, je Person mit mindestens 1 % der Anteile im Privatvermögen, die sie seit der Gründung oder mehr als fünf Jahre hält (§ 17 Abs. 2 Satz 6 EStG).
 * Hält eine Holding die Anteile, zählt ihr Verlust nicht (§ 8b Abs. 3 Satz 3 KStG). Dann gehört hierher nur der Verlust der Person mit der Holding.
 * `satz` ist der eigene Satz in dem Jahr, in dem die Auflösung abgeschlossen ist. null: Der Verlust zählt nicht, z. B. weil die Firma bestehen bleibt.
 * `w` ist das Wissen „aktienvergleich“. Kein Verlust: null.
 */
export function anteilsverlust(verlustCent: Cent, satz: { steuersatz: Prozent; solidaritaetszuschlag: boolean } | null, w: Wissen): Anteilsverlust | null {
  if (verlustCent <= 0) return null;
  if (satz === null) return { verlustCent, gespartCent: 0 };
  const steuer = anteil(anteil(verlustCent, w.wert("anteilsverlustTeil"), 100), satz.steuersatz, 100 * EIN_PROZENT);
  return { verlustCent, gespartCent: steuer + (satz.solidaritaetszuschlag ? abgerundet(steuer, w.wert("soli"), 1) : 0) };
}

/** Steht bei jedem Ergebnis mit einer solchen Ersparnis */
export const SATZ_BEI_VERLUST = "Ein großer Verlust kann deinen Steuersatz senken, dann ist die Ersparnis kleiner. Nimm für den Satz den Durchschnitt über den Teil deines Einkommens, den der Verlust wegnimmt.";

/** Quellen im Wissen „aktienvergleich“, die nur bei einem solchen Verlust zählen */
export const ANTEILSVERLUST_QUELLEN: readonly string[] = ["estg3c", "esth17"];
