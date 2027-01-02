/** Was der Wechsel in die Firma einmal kostet. Den Gewinn daraus rechnet „einbringung“, die Steuer darauf dieselbe Person wie in jedem anderen Jahr. */
import { berechneEinbringung, type Verkaufsjahr } from "../einbringung/einbringung.ts";
import { leseEinbringungsdatei } from "../einbringung/lesen.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { NICHTS, type Person, anrechenbar, gewerbesteuerPerson } from "../projektvergleich/person.ts";
import type { Betriebsvergleichsdatei } from "./format.ts";

export interface Wechsel {
  /** Jahr, in dem die Steuer anfällt: das letzte als Selbstständiger */
  jahr: number;
  betrieb: string;
  gesellschaft: string;
  /** Kosten, die du trägst */
  kostenCent: Cent;
  /** Was sofort zählt, mit Kosten */
  gewinnCent: Cent;
  /** Davon für die Gewerbesteuer */
  gewerbegewinnCent: Cent;
  gewerbesteuerCent: Cent;
  /** Einkommensteuer und Soli nach Anrechnung. Negativ: gespart */
  steuerCent: Cent;
  krankenkasseCent: Cent;
  gesamtCent: Cent;
  /** Verkauf der Anteile in der Sperrfrist. Beträge sind null, wenn der Wert des Betriebs oder Angaben zur Steuer fehlen. */
  sperrfrist: { ende: Tag; jahre: Verkaufsjahr[] };
  vertragAm: Tag;
  /** Was du neben den Anteilen bekommst */
  gegenleistungCent: Cent;
  /** Tag, ab dem die Holding in der Einbringungsdatei steht. null: kein Tag */
  holdingAm: Tag | null;
  quellen: Pick<Quelle, "titel" | "url">[];
}

export function rechneWechsel(d: Betriebsvergleichsdatei, inhalt: string, person: Person, heute: Tag): Wechsel {
  const e = berechneEinbringung(inhalt, heute);
  const datei = leseEinbringungsdatei(inhalt, heute, ladeWissen("einbringung", e.rechtsstand));
  const stichtag: Tag = `${d.startjahr - 1}-12-31`;
  const r = e.einbringung;
  const nein = (text: string): never => { throw new SteuernFehler(`Einbringungsdatei: ${text}`); };
  if (!r) return nein("Nötig ist der Abschnitt „einbringung“. Der Vergleich rechnet nur den Wechsel des ganzen Betriebs gegen neue Anteile.");
  if (r.stichtag !== stichtag) nein(`Der Stichtag ist der ${tagAlsText(r.stichtag)}. Der Vergleich rechnet die Firma ab dem 01.01.${d.startjahr}, dafür ist es der ${tagAlsText(stichtag)}.`);
  if (datei.rechtsform !== d.firma.rechtsform) nein("„rechtsform“ ist dort anders als bei „firma“.");
  const { buchwert } = r;
  if (buchwert.aufstockungCent > 0) nein("Die Firma muss mehr als den Buchwert ansetzen. Dann ändern sich auch ihre Abschreibungen und damit jedes spätere Jahr. Das rechnet der Vergleich nicht.");
  const gewinnCent = buchwert.sofortCent ?? nein("Für etwas, das bei dir bleibt, fehlt der Wert. Ohne ihn fehlt die Steuer auf den Wechsel.");
  const davor = d.betrieb.gewinnDavor;
  if (davor + Math.min(gewinnCent, buchwert.laufendCent) < 0) nein(`Im Jahr des Wechsels entsteht ein Verlust: ${alsText(davor)} Gewinn und ${alsText(gewinnCent)} durch den Wechsel. Wie er sich verrechnet, rechnet der Vergleich nicht.`);

  // Zur Gewerbesteuer zählt nur der Übergang zur Bilanz. Der Rest gehört zum Ende des Betriebs bei dir (R 7.1 Abs. 3 GewStR).
  const { hebesatz } = d.betrieb;
  const lage = (dazu: Cent, gewerbe: Cent) => {
    const g = hebesatz === null ? { messbetrag: 0, gewerbesteuer: 0 } : gewerbesteuerPerson(davor + gewerbe, 0, hebesatz, d.startjahr);
    return { ...person.mehrsteuer({ ...NICHTS, betrieb: davor + dazu, anrechenbar: anrechenbar(g, d.startjahr) }, d.startjahr - 1), gewerbesteuer: g.gewerbesteuer };
  };
  const [ohne, mit] = [lage(0, 0), lage(gewinnCent, buchwert.laufendCent)];
  const posten = { kostenCent: r.kostenCent, gewerbesteuerCent: mit.gewerbesteuer - ohne.gewerbesteuer, steuerCent: mit.steuerCent - ohne.steuerCent, krankenkasseCent: mit.krankenkasseCent - ohne.krankenkasseCent };
  return {
    jahr: d.startjahr - 1, betrieb: e.betrieb, gesellschaft: e.gesellschaft, gewinnCent, gewerbegewinnCent: hebesatz === null ? 0 : buchwert.laufendCent, ...posten,
    gesamtCent: posten.kostenCent + posten.gewerbesteuerCent + posten.steuerCent + posten.krankenkasseCent,
    sperrfrist: { ende: r.sperrfrist.ende, jahre: r.jahre }, vertragAm: datei.einbringung!.vertragAm, gegenleistungCent: datei.einbringung!.sonstigeGegenleistung, holdingAm: e.holding?.am ?? null, quellen: e.quellen,
  };
}
