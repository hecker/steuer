/** Einbringungsgewinn II nach § 22 Abs. 2 Satz 3 UmwStG, nur aus genannten Werten */
import { type Cent, anteil, prozent } from "../gemeinsam/geld.ts";
import type { Wissen } from "../gemeinsam/wissen.ts";
import type { Einbringung } from "./format.ts";

export interface Einbringungsgewinn {
  /** Volle Jahre seit der Einbringung, je Jahr fällt ein Siebtel weg */
  abgelaufeneJahre: number;
  vorAbbauCent: Cent;
  abbauCent: Cent;
  /** Rückwirkend im Jahr der Einbringung zu versteuern */
  gewinnCent: Cent;
  /** Davon steuerpflichtig, der Rest ist steuerfrei (§ 3 Nr. 40, § 3c Abs. 2 EStG) */
  steuerpflichtigCent: Cent;
}

/** Wert abzüglich Kosten und Anschaffungskosten für alle eingebrachten Anteile. null ohne Wert. */
export function stilleReserven(e: Einbringung): Cent | null {
  return e.gemeinerWert === null ? null : Math.max(0, e.gemeinerWert - e.kosten - e.anschaffungskosten);
}

const fertig = (abgelaufeneJahre: number, vorAbbauCent: Cent, gewinnCent: Cent, wissen: Wissen): Einbringungsgewinn =>
  ({ abgelaufeneJahre, vorAbbauCent, abbauCent: vorAbbauCent - gewinnCent, gewinnCent, steuerpflichtigCent: prozent(gewinnCent, wissen.wert("steuerpflichtigerTeil")) });

/** Für Anteile im Nennbetrag `nennbetrag`, die nach `jahre` vollen Jahren abgegeben werden */
export function einbringungsgewinn(e: Einbringung, nennbetrag: Cent, jahre: number, wissen: Wissen): Einbringungsgewinn | null {
  const reserven = stilleReserven(e);
  if (reserven === null) return null;
  const dauer = wissen.wert("sperrfrist");
  return fertig(jahre, anteil(reserven, nennbetrag, e.nennbetrag), anteil(reserven, nennbetrag * (dauer - jahre), e.nennbetrag * dauer), wissen);
}

/** Zahlung aus dem Einlagekonto: nur was den Buchwert übersteigt, höchstens der ganze Einbringungsgewinn (Umwandlungssteuererlass Rn. 22.24) */
export function gewinnAusEinlagen(e: Einbringung, betrag: Cent, buchwertVorher: Cent, jahre: number, wissen: Wissen): Einbringungsgewinn | null {
  const reserven = stilleReserven(e);
  if (reserven === null) return null;
  const dauer = wissen.wert("sperrfrist");
  const vorher = Math.min(Math.max(0, betrag - buchwertVorher), reserven);
  return fertig(jahre, vorher, anteil(vorher, dauer - jahre, dauer), wissen);
}
