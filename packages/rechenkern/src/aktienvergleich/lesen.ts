import { leseJson } from "../buchungen/json.ts";
import { istObjekt } from "../buchungen/lesen.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { alsText } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../holding/format.ts";
import { HoldingLeser } from "../holding/lesen.ts";
import { AKTIENVERGLEICH_FORMAT, AKTIEN_AUSSCHLUESSE, type Aktienausschluss, type Aktienvergleichsdatei } from "./format.ts";

export const HOECHSTE_RENDITE = 20;
/** Darüber würden Centbeträge über 40 Jahre zu groß für genaue ganze Zahlen. */
export const HOECHSTE_ANLAGE = 1_000_000_000;

/** Wie ein Prozentsatz, aber auch mit Minus: "-3,5" */
export function entwicklung(l: HoldingLeser, feld: string): number {
  const wert = l.roh(feld);
  const m = typeof wert === "string" ? /^(-?)(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(wert) : null;
  const betrag = m ? Number(m[2]) * EIN_PROZENT + Number((m[3] ?? "").padEnd(2, "0")) * (EIN_PROZENT / 100) : Number.NaN;
  if (betrag <= HOECHSTE_RENDITE * EIN_PROZENT) return m?.[1] && betrag > 0 ? -betrag : betrag;
  l.melde(`„${feld}“ muss ein Prozentsatz in Anführungszeichen von -${HOECHSTE_RENDITE} bis ${HOECHSTE_RENDITE} sein, z. B. "4,5" oder "-2".`);
  return 0;
}

export function leseAktienvergleich(inhalt: string): Aktienvergleichsdatei {
  const daten = leseJson(inhalt);
  if (!istObjekt(daten)) throw new SteuernFehler("Die Datei muss ein JSON-Objekt sein.");
  if (daten["format"] !== AKTIENVERGLEICH_FORMAT) throw new SteuernFehler(`„format“ muss "${AKTIENVERGLEICH_FORMAT}" sein.`);
  const fehler: string[] = [];
  const l = new HoldingLeser(daten, "Datei", fehler);
  l.roh("format");
  const name = l.text("name");
  const startjahr = l.ganzeZahl("startjahr", 2000, 2100);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const wissen = ladeWissen("aktienvergleich", startjahr);
  const jahre = l.ganzeZahl("jahre", 1, 40);
  const anlagebetrag = l.groesserNull("anlagebetrag");
  if (anlagebetrag > HOECHSTE_ANLAGE) l.melde(`„anlagebetrag“ darf höchstens ${alsText(HOECHSTE_ANLAGE)} sein.`);
  const beteiligung = l.prozent("hoechsteBeteiligung", 100);
  if (beteiligung >= wissen.wert("privatHoechstens") * EIN_PROZENT) {
    l.melde(`Nicht unterstützt: „hoechsteBeteiligung“ ist ${wissen.wert("privatHoechstens")} % oder mehr. Privat gilt dann § 17 EStG mit anderen Regeln.`);
  }
  const dividende = l.prozent("dividende", HOECHSTE_RENDITE);
  const kursentwicklung = entwicklung(l, "kursentwicklung");
  const h = l.abschnitt("holding");
  const hebesatz = h.ganzeZahl("hebesatz", wissen.wert("mindesthebesatz"), 1000);
  const holding = { laufendeKosten: h.positiv("laufendeKosten"), gruendungskosten: h.positiv("gruendungskosten") };
  h.unbekannteFelder();
  const freierPauschbetrag = l.positiv("freierPauschbetrag");
  if (freierPauschbetrag > wissen.wert("sparerPauschbetrag")) l.melde(`„freierPauschbetrag“ darf höchstens ${alsText(wissen.wert("sparerPauschbetrag"))} sein. Gemeint ist der Teil einer Person, den andere Geldanlagen nicht brauchen.`);
  const a = l.abschnitt("ausschluss");
  const gruende = (Object.keys(AKTIEN_AUSSCHLUESSE) as Aktienausschluss[]).filter((frage) => a.antwort(frage)).map((frage) => `Nicht unterstützt: ${AKTIEN_AUSSCHLUESSE[frage]}`);
  a.unbekannteFelder();
  l.unbekannteFelder();
  if (holding.gruendungskosten >= anlagebetrag) l.melde("„gruendungskosten“ sind so hoch wie der ganze Anlagebetrag.");
  if (fehler.length + gruende.length > 0) throw new SteuernFehler([...fehler, ...gruende]);
  return { name, startjahr, jahre, anlagebetrag, dividende, kursentwicklung, hebesatz, ...holding, freierPauschbetrag };
}
