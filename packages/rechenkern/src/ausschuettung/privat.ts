/** Drei Wege, wie eine private Person die Ausschüttung versteuern kann. Ohne Kirchensteuer, mit den Angaben des Menschen. */
import { type Cent, anteil } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { abgerundet, vomHundert } from "../holding/steuern.ts";
import { solidaritaetszuschlag, tarifjahr, tariflicheEinkommensteuer } from "../einkommensteuer/tarif.ts";
import type { Privatangaben } from "./format.ts";

export interface Privatweg {
  weg: "abgeltung" | "guenstigerpruefung" | "teileinkuenfte";
  /** So viel der Ausschüttung zählt für die Steuer */
  zaehltCent: Cent;
  /** Einkommensteuer und Soli, die durch die Ausschüttung dazukommen */
  steuerCent: Cent;
  /** einbehaltene Steuer minus `steuerCent`. Negativ: Nachzahlung */
  erstattungCent: Cent;
  /** Warum der Weg hier nicht gilt, sonst null */
  gehtNicht: string | null;
}

/** Ab 25 % oder ab 1 % mit beruflicher Tätigkeit und maßgeblichem Einfluss (§ 32d Abs. 2 Nr. 3 EStG) */
export function teileinkuenfteMoeglich(anteilCent: Cent, stammkapital: Cent, taetig: boolean, jahr: number): boolean {
  const w = ladeWissen("ausschuettung", jahr);
  return anteilCent * 100 >= stammkapital * w.wert(taetig ? "teileinkuenfteMitTaetigkeit" : "teileinkuenfteBeteiligung");
}

/** `steuer`: Einkommensteuer und Soli auf ein Einkommen, wenn der Tarif allein nicht reicht, z. B. mit Kindern */
export function vergleichePrivat(p: Privatangaben, kapitalertrag: Cent, einbehalten: Cent, teileinkuenfte: boolean, jahr: number, steuer?: (einkommen: Cent) => Cent): Privatweg[] {
  const w = ladeWissen("ausschuettung", jahr);
  const ab = tarifjahr(jahr);
  const tarif = steuer ?? ((einkommen: Cent): Cent => {
    const est = tariflicheEinkommensteuer(Math.max(einkommen, 0), ab, p.zusammenveranlagung);
    return est + solidaritaetszuschlag(est, ab, p.zusammenveranlagung);
  });
  const ohne = tarif(p.zuVersteuerndesEinkommen);
  const weg = (name: Privatweg["weg"], zaehltCent: Cent, steuerCent: Cent, gehtNicht: string | null = null): Privatweg => ({ weg: name, zaehltCent, steuerCent, erstattungCent: einbehalten - steuerCent, gehtNicht });

  const nachPauschbetrag = Math.max(kapitalertrag - p.freierPauschbetrag, 0);
  const est = vomHundert(nachPauschbetrag, w.wert("kapitalertragsteuer"));
  const abgeltung = est + abgerundet(est, w.wert("soliSatz"), 1);
  const imTarif = tarif(p.zuVersteuerndesEinkommen + nachPauschbetrag) - ohne;
  const teil = kapitalertrag - anteil(kapitalertrag, w.wert("teileinkuenfteSteuerfrei"), 100) - anteil(p.werbungskosten, w.wert("teileinkuenfteKosten"), 100);
  return [
    weg("abgeltung", nachPauschbetrag, abgeltung),
    weg("guenstigerpruefung", nachPauschbetrag, imTarif, imTarif < abgeltung ? null : "Der persönliche Tarif ist nicht günstiger. Das Finanzamt bleibt dann bei 25 %."),
    weg("teileinkuenfte", teil, tarif(p.zuVersteuerndesEinkommen + teil) - ohne, teileinkuenfte ? null : `Nötig sind mindestens ${w.wert("teileinkuenfteBeteiligung")} % Anteil oder mindestens ${w.wert("teileinkuenfteMitTaetigkeit")} % mit beruflicher Tätigkeit und maßgeblichem Einfluss.`),
  ];
}
