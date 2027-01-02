/** Einbringungsgewinn II (§ 22 Abs. 2 Satz 3 UmwStG) und Zwischenwert (§ 21 Abs. 1 UmwStG), nur aus genannten Werten */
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

/** Ansatz der Anteile, wenn neben den neuen Anteilen zu viel fließt (Umwandlungssteuererlass Rn. 20.19a und 21.10) */
export interface Zwischenwert {
  gegenleistungCent: Cent;
  erlaubtCent: Cent;
  uebersteigendCent: Cent;
  /** Teil der Anschaffungskosten, der zum Buchwert übergeht */
  buchwertanteilCent: Cent;
  /** Buchwertanteil und übersteigender Teil, mindestens die ganze Gegenleistung */
  ansatzCent: Cent;
  /** Schon im Jahr der Einbringung zu versteuern. Die Kosten mindern ihn (Umwandlungssteuererlass Rn. 22.09). */
  sofortNachKostenCent: Cent;
  /** Entsteht später für alle Anteile ein Einbringungsgewinn II, zieht der die Kosten ab (Rn. 22.14). Der sofortige Gewinn steigt dann rückwirkend auf diesen Betrag. */
  sofortVorKostenCent: Cent;
  sofortSteuerpflichtigVorKostenCent: Cent;
  sofortSteuerpflichtigNachKostenCent: Cent;
}

/** So viel darf neben den neuen Anteilen fließen: 25 % des Buchwerts oder 500.000 €, nie mehr als der Buchwert */
export const hoechsteGegenleistung = (buchwert: Cent, wissen: Wissen): Cent =>
  Math.max(prozent(buchwert, wissen.wert("gegenleistungProzent")), Math.min(wissen.wert("gegenleistungBetrag"), buchwert));

/** Ansatz, wenn die Gegenleistung um `uebersteigendCent` zu hoch ist (Umwandlungssteuererlass Rn. 20.19a) */
export function ansatzMitGegenleistung(wert: Cent, buchwert: Cent, gegenleistung: Cent, uebersteigendCent: Cent): { buchwertanteilCent: Cent; ansatzCent: Cent } {
  const buchwertanteilCent = anteil(buchwert, wert - uebersteigendCent, wert);
  return { buchwertanteilCent, ansatzCent: Math.max(buchwertanteilCent + uebersteigendCent, gegenleistung) };
}

/** null, wenn die Gegenleistung erlaubt ist, der Wert fehlt oder die Gegenleistung ihn erreicht. Im letzten Fall passen die Angaben nicht zu einem Tausch. */
export function zwischenwert(e: Einbringung, wissen: Wissen): Zwischenwert | null {
  const { gemeinerWert: wert, anschaffungskosten, sonstigeGegenleistung: gegenleistungCent, kosten } = e;
  const erlaubtCent = hoechsteGegenleistung(anschaffungskosten, wissen);
  const uebersteigendCent = gegenleistungCent - erlaubtCent;
  if (uebersteigendCent <= 0 || wert === null || gegenleistungCent >= wert || anschaffungskosten > wert) return null;
  const { buchwertanteilCent, ansatzCent } = ansatzMitGegenleistung(wert, anschaffungskosten, gegenleistungCent, uebersteigendCent);
  const sofortVorKostenCent = ansatzCent - anschaffungskosten;
  const sofortNachKostenCent = Math.max(0, sofortVorKostenCent - kosten);
  const pflichtig = (cent: Cent) => prozent(cent, wissen.wert("steuerpflichtigerTeil"));
  return {
    gegenleistungCent, erlaubtCent, uebersteigendCent, buchwertanteilCent, ansatzCent, sofortVorKostenCent, sofortNachKostenCent,
    sofortSteuerpflichtigVorKostenCent: pflichtig(sofortVorKostenCent), sofortSteuerpflichtigNachKostenCent: pflichtig(sofortNachKostenCent),
  };
}

/** Gesperrte Anteile: ihr Nennbetrag und ihr Wertzuwachs vor dem Abbau, der noch nicht versteuert ist */
export interface Gesperrt {
  /** null, wenn der Wert fehlt oder nicht passt */
  reserven: Cent | null;
  nennbetrag: Cent;
}

/** Wert abzüglich Kosten und dem Wert, mit dem die Anteile angesetzt sind */
export function gesperrt(e: Einbringung, wissen: Wissen): Gesperrt {
  const zuViel = e.sonstigeGegenleistung > hoechsteGegenleistung(e.anschaffungskosten, wissen);
  const ansatz = zuViel ? zwischenwert(e, wissen)?.ansatzCent ?? null : e.anschaffungskosten;
  return { nennbetrag: e.nennbetrag, reserven: e.gemeinerWert === null || ansatz === null ? null : Math.max(0, e.gemeinerWert - e.kosten - ansatz) };
}

const fertig = (abgelaufeneJahre: number, vorAbbauCent: Cent, gewinnCent: Cent, wissen: Wissen): Einbringungsgewinn =>
  ({ abgelaufeneJahre, vorAbbauCent, abbauCent: vorAbbauCent - gewinnCent, gewinnCent, steuerpflichtigCent: prozent(gewinnCent, wissen.wert("steuerpflichtigerTeil")) });

/** Für Anteile im Nennbetrag `nennbetrag`, die nach `jahre` vollen Jahren abgegeben werden */
export function einbringungsgewinn(g: Gesperrt, nennbetrag: Cent, jahre: number, wissen: Wissen): Einbringungsgewinn | null {
  if (g.reserven === null) return null;
  if (g.nennbetrag === 0) return fertig(jahre, 0, 0, wissen);
  const dauer = wissen.wert("sperrfrist");
  return fertig(jahre, anteil(g.reserven, nennbetrag, g.nennbetrag), anteil(g.reserven, nennbetrag * (dauer - jahre), g.nennbetrag * dauer), wissen);
}

/** Zahlung aus dem Einlagekonto auf die eingebrachten Anteile: nur was den Buchwert übersteigt, höchstens ihr noch nicht versteuerter Wertzuwachs (Umwandlungssteuererlass Rn. 22.24) */
export function gewinnAusEinlagen(g: Gesperrt, zuViel: Cent, jahre: number, wissen: Wissen): Einbringungsgewinn | null {
  if (g.reserven === null) return null;
  const dauer = wissen.wert("sperrfrist");
  const vorher = Math.min(zuViel, g.reserven);
  return fertig(jahre, vorher, anteil(vorher, dauer - jahre, dauer), wissen);
}
