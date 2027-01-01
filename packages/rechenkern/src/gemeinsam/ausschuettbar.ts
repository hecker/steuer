/** Wie viel Gewinn die Gesellschafter höchstens verteilen können (§ 29 Abs. 1 GmbHG), ohne Rücklagen aufzulösen. */
import { type Cent, alsText } from "./geld.ts";

export interface Gewinnstand {
  jahresergebnis: Cent;
  vortrag: Cent;
  /** nur UG (§ 5a Abs. 3 GmbHG) */
  gesetzlicheRuecklage: Cent;
  /** Seit dem Ende dieses Geschäftsjahres schon ausgeschüttet. Der Abschluss zeigt dieses Geld noch im Vortrag. */
  schonAusgeschuettet: Cent;
}

/** Kann negativ sein. Minus Ausschüttung ist es der Vortrag auf neue Rechnung. */
export const verteilbar = (g: Gewinnstand): Cent => g.jahresergebnis + g.vortrag - g.gesetzlicheRuecklage - g.schonAusgeschuettet;

export const verteilbarText = (g: Gewinnstand): string =>
  `Ausgeschüttet werden können höchstens ${alsText(Math.max(verteilbar(g), 0))}: Jahresergebnis und Vortrag, bei der UG ohne die gesetzliche Rücklage${g.schonAusgeschuettet > 0 ? `, abzüglich ${alsText(g.schonAusgeschuettet)}, die seit dem Ende des Geschäftsjahres schon ausgeschüttet sind` : ""}.`;
