/** Ein Gastpreis, der Übernachtung (7 %) und Extras (19 %) enthält. Beim Lesen werden daraus zwei Einnahmen (§ 12 Abs. 2 Nr. 11 UStG). */
import { jahrVon } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsEingabe, alsText, prozent } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import type { Firma } from "./format.ts";
import type { Leser } from "./lesen.ts";

/** Leistungen, die nicht unmittelbar der Vermietung dienen und mit dem Gastpreis abgegolten sind (UStAE Abschnitt 12.16 Abs. 8 und 12) */
export const UEBERNACHTUNG_EXTRAS = ["internet", "parkplatz", "sauna", "fitness", "waesche", "transport", "sportgeraete", "andere"] as const;
/** Nur diese Leistungen nennt der Erlass bei der Pauschale. */
const MIT_PAUSCHALE: ReadonlySet<string> = new Set(["internet", "parkplatz", "sauna", "fitness", "waesche", "transport"]);

/** Zwei Rohbuchungen oder eine, wenn nichts zum Regelsatz enthalten ist. Fehler sammelt `l`. */
export function zerlegeUebernachtung(l: Leser, roh: Record<string, unknown>, id: string, firma: Pick<Firma, "rechtsform" | "umsatzsteuer">, hinweise: string[]): { id: string; roh: Record<string, unknown> }[] {
  const vorher = l.fehler.length;
  const brutto = l.betrag("brutto");
  const leistung = l.tag("leistungsdatum");
  const liste = l.roh("enthalten");
  const extras = Array.isArray(liste) ? (liste as unknown[]) : [];
  if (!Array.isArray(liste)) l.melde(`„enthalten“ fehlt: Was ist im Preis neben der Übernachtung dabei? Möglich: ${UEBERNACHTUNG_EXTRAS.join(", ")}. Nichts davon: [].`);
  for (const e of extras) if (!(UEBERNACHTUNG_EXTRAS as readonly unknown[]).includes(e)) l.melde(`„enthalten“: „${String(e)}“ kennt das Programm nicht. Möglich: ${UEBERNACHTUNG_EXTRAS.join(", ")}. Frühstück und andere Mahlzeiten gehören nicht hierher: Bei einer Ferienwohnung sprechen sie für ein Gewerbe, bei einem einzelnen Zimmer teilt das Programm sie nicht nach Steuersätzen auf. Bitte an eine Steuerberatung wenden.`);
  if (firma.rechtsform !== "vermieter") l.melde("Die Art „uebernachtung“ gibt es nur mit „rechtsform“: \"vermieter\". Eine private Ferienwohnung gehört nicht in die Buchungsdatei eines Betriebs, sonst zählt sie dort zum Gewinn.");
  if (firma.umsatzsteuer === "kleinunternehmer") l.melde("Die Art „uebernachtung“ gibt es nur bei normaler Umsatzsteuer. Kleinunternehmer nehmen „einnahme“ mit „steuerfall“: \"kleinunternehmer\".");
  if (l.fehler.length === vorher && brutto <= 0 && !l.jaNein("korrektur", false)) l.melde("„brutto“ muss größer als 0,00 sein.");
  let teil: Cent = 0;
  let weg = "";
  if (extras.length === 0) {
    if (l.hat("anteilExtras")) l.melde("„anteilExtras“ gehört nur zu Extras unter „enthalten“.");
  } else if (l.roh("anteilExtras") === "pauschale") {
    // Unbekanntes ist oben schon gemeldet.
    const ohne = extras.filter((e) => (UEBERNACHTUNG_EXTRAS as readonly unknown[]).includes(e) && !MIT_PAUSCHALE.has(String(e)));
    if (ohne.length > 0) l.melde(`Die Pauschale nennt ${ohne.map((e) => `„${String(e)}“`).join(", ")} nicht. Trag unter „anteilExtras“ den Betrag ein, den du dafür geschätzt hast.`);
    if (l.fehler.length === vorher) {
      try {
        const satz = ladeWissen("umsatzsteuer", jahrVon(leistung)).wert("uebernachtungPauschale");
        teil = prozent(brutto, satz);
        weg = `${satz} % pauschal`;
      } catch (e) {
        if (!(e instanceof SteuernFehler)) throw e;
        e.meldungen.forEach((m) => l.melde(m));
      }
    }
  } else if (!l.hat("anteilExtras")) l.melde("„anteilExtras“ fehlt: Welcher Teil des Preises entfällt auf die Extras? „pauschale“ oder ein Betrag mit Umsatzsteuer. Auf diesen Teil fallen 19 % an, auch wenn der Gast dafür nicht extra zahlt.");
  else {
    teil = l.betrag("anteilExtras");
    weg = "nach deiner Schätzung";
    if (l.fehler.length === vorher && (teil === 0 || Math.sign(teil) !== Math.sign(brutto) || Math.abs(teil) >= Math.abs(brutto))) l.melde("„anteilExtras“ muss größer als 0,00 und kleiner als „brutto“ sein.");
  }
  if (l.fehler.length > vorher) return [];
  const { enthalten: _e, anteilExtras: _a, ...rest } = roh;
  const buchung = (neu: string, steuerfall: string, cent: Cent, text: string): { id: string; roh: Record<string, unknown> } => ({ id: neu, roh: { ...rest, id: neu, art: "einnahme", steuerfall, brutto: alsEingabe(cent), text } });
  const text = typeof roh["text"] === "string" ? roh["text"] : "";
  if (teil === 0) return [buchung(id, "regel-7", brutto, text)];
  hinweise.push(`Buchung „${id}“: Von ${alsText(brutto)} zählen ${alsText(brutto - teil)} als Übernachtung zu 7 % und ${alsText(teil)} als Extras zu 19 %, ${weg}.`);
  return [buchung(id, "regel-7", brutto - teil, text), buchung(`${id}-extras`, "regel-19", teil, `${text}, Extras`)];
}
