import { type Tag, istTag, jahrVon, tag, tagAlsText, tageZwischen } from "../gemeinsam/datum.ts";
import { summe } from "../gemeinsam/geld.ts";
import type { HoldingLeser } from "../holding/lesen.ts";
import type { Zuordnung } from "./format.ts";
import { NUR_FESTE_MIETER, ZIMMER_AUSSCHLUESSE, ZIMMER_WOHNUNG, ZIMMER_ZUORDNUNGEN, type Zimmer } from "./zimmer-format.ts";

const NICHT = "Das wird nicht unterstützt. Bitte an eine Steuerberatung wenden.";

export const leseZimmerZuordnung = (l: HoldingLeser): Zuordnung => ZIMMER_ZUORDNUNGEN[l.auswahl("zuordnung", Object.keys(ZIMMER_ZUORDNUNGEN) as (keyof typeof ZIMMER_ZUORDNUNGEN)[])];

/** `uebergang`: Tag, ab dem die Wohnung dir gehört. null bei einer gemieteten Wohnung oder einem Fehler darin */
export function leseZimmer(l: HoldingLeser, jahr: number, flaeche: { gesamt: number; vermietet: number }, uebergang: Tag | null, { mitGaesten, paar }: { mitGaesten: boolean; paar: boolean }): Zimmer {
  const a = l.abschnitt("ausschluss", "zimmer, ausschluss");
  for (const [feld, text] of Object.entries(ZIMMER_AUSSCHLUESSE)) {
    if (!a.hat(feld) && ((mitGaesten && NUR_FESTE_MIETER.has(feld)) || (paar && feld === "gemeinsamVermietet"))) continue;
    if (a.antwort(feld)) a.melde(`„${feld}“: ${text} ${feld === "gemeinsamVermietet" ? "Mit anderen Personen wird das nicht unterstützt. Dann bitte an eine Steuerberatung wenden." : NICHT}`);
  }
  a.unbekannteFelder();

  const vorher = l.fehler.length;
  const wohnung = l.auswahl("wohnung", ZIMMER_WOHNUNG);
  const [von, bis] = [l.tag("von"), l.tag("bis")];
  const gemeinsam = l.positiv("gemeinsameFlaeche");
  const belegung = l.liste("belegung", (b) => ({ tage: b.ganzeZahl("tage", 1, 366), mieter: b.ganzeZahl("mieter", 1, 20), bewohner: b.ganzeZahl("bewohner", 1, 20) }));
  const voruebergehend = l.antwort("voruebergehend");
  if (l.fehler.length === vorher) {
    if (jahrVon(von) !== jahr || jahrVon(bis) !== jahr) l.melde(`„von“ und „bis“ müssen in ${jahr} liegen. Läuft die Vermietung schon länger, ist „von“ der 01.01., läuft sie weiter, ist „bis“ der 31.12.`);
    else if (bis < von) l.melde("„bis“ liegt vor „von“.");
    else if (uebergang !== null && von < uebergang) l.melde("„von“ liegt vor dem Übergang der Wohnung.");
    const gesamt = tageZwischen(von, bis) + 1;
    const belegt = summe(belegung.map((b) => b.tage));
    if (belegt > gesamt) l.melde(`„belegung“ hat ${belegt} Tage. Vom ${tagAlsText(von)} bis ${tagAlsText(bis)} sind es nur ${gesamt}. Jeder Tag zählt einmal, auch wenn mehrere Mieter da waren.`);
    if (flaeche.vermietet + gemeinsam > flaeche.gesamt) l.melde("„gemeinsameFlaeche“ und „vermietet“ sind zusammen größer als „gesamt“.");
    if (flaeche.vermietet === flaeche.gesamt) l.melde("Die ganze Wohnung ist vermietet. „zimmer“ ist nur für einzelne Zimmer der Wohnung, in der du selbst wohnst.");
  }
  return { wohnung, von: istTag(von) ? von : tag(jahr, 1, 1), bis: istTag(bis) ? bis : tag(jahr, 12, 31), gemeinsam, belegung, voruebergehend, moebel: [] };
}
