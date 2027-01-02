/** Was der Wechsel in die Firma einmal kostet. Den Gewinn daraus rechnet „einbringung“, die Steuer darauf dieselbe Person wie in jedem anderen Jahr. */
import { berechneEinbringung, type Verkaufsjahr } from "../einbringung/einbringung.ts";
import { leseEinbringungsdatei } from "../einbringung/lesen.ts";
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import { type Quelle, ladeWissen } from "../gemeinsam/wissen.ts";
import { NICHTS, type Person, anrechenbar, gewerbesteuerPerson } from "../projektvergleich/person.ts";
import type { Betriebsvergleichsdatei } from "./format.ts";

/** Warum der Wechsel in eine UG hier keinen Betrag hat */
export const UG_WECHSEL = "Bei der Gründung einer UG darf der Betrieb nicht die Einlage auf das Stammkapital sein (§ 5a Abs. 2 Satz 2 GmbHG). Ob er daneben zum Buchwert in die UG gehen kann, ist für uns nicht amtlich belegt.";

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
  /** Was für das Jahr des Wechsels zusammen nötig ist */
  gesamtCent: Cent;
  /** Davon Steuer und Beitrag auf den Übergang von der EÜR zur Bilanz: offene Rechnungen, Lager, offene Schulden. Negativ: gespart. Kommt als Selbstständiger später auch und zählt im Vergleich nicht. */
  nurFrueherCent: Cent;
  /** Teil von `nurFrueherCent`. Kann auch dann anfallen, wenn `krankenkasseCent` 0 ist: Kosten und Übergang heben sich an der Beitragsgrenze auf. */
  nurFrueherKrankenkasseCent: Cent;
  /** Der Rest. Nur er kommt durch den Wechsel dazu. */
  zaehltCent: Cent;
  /** Ergibt zusammen `gesamtCent`. Gewerbesteuer, Einkommensteuer und Krankenkasse stecken darin. */
  posten: { text: string; betragCent: Cent }[];
  /** Verkauf der Anteile in der Sperrfrist. Beträge sind null, wenn der Wert des Betriebs oder Angaben zur Steuer fehlen. */
  sperrfrist: { ende: Tag; jahre: Verkaufsjahr[]; einkommenCent: Cent | null };
  vertragAm: Tag;
  /** Was du neben den Anteilen bekommst */
  gegenleistungCent: Cent;
  /** Tag, ab dem die Holding in der Einbringungsdatei steht. null: kein Tag */
  holdingAm: Tag | null;
  quellen: Pick<Quelle, "titel" | "url">[];
}

/** Worauf der Betrag entfällt, der nur früher kommt */
export const OFFENE_BETRAEGE = "offene Rechnungen, Lager und offene Schulden";

function wechselposten(kostenCent: Cent, frueher: { cent: Cent; kasse: Cent }, rest: { cent: Cent; kasse: Cent }): Wechsel["posten"] {
  const was = (kasse: Cent): string => (kasse === 0 ? "Steuer" : "Steuer und Krankenkasse");
  const gespart = (cent: Cent): string => (cent < 0 ? ", Minus heißt gespart" : "");
  return [
    { text: "Kosten, die du trägst", betragCent: kostenCent },
    { text: `${was(frueher.kasse)} auf ${OFFENE_BETRAEGE}${gespart(frueher.cent)}`, betragCent: frueher.cent },
    { text: `${frueher.cent === 0 ? "" : "Übrige "}${was(rest.kasse)}${gespart(rest.cent)}`, betragCent: rest.cent },
  ].filter((p) => p.betragCent !== 0);
}

export function rechneWechsel(d: Betriebsvergleichsdatei, inhalt: string, person: Person, heute: Tag): Wechsel {
  if (d.firma.rechtsform === "ug") throw new SteuernFehler(`Nicht unterstützt: Kosten und Steuer des Wechsels in eine UG. ${UG_WECHSEL} Ohne --anlage rechnet der Vergleich die Jahre danach. Soll es eine GmbH werden, trag bei „firma“ "rechtsform": "gmbh" ein.`);
  const e = berechneEinbringung(inhalt, heute);
  const datei = leseEinbringungsdatei(inhalt, heute, ladeWissen("einbringung", e.rechtsstand));
  const stichtag: Tag = `${d.startjahr - 1}-12-31`;
  const r = e.einbringung;
  const nein = (text: string): never => { throw new SteuernFehler(`Einbringungsdatei: ${text}`); };
  if (!r) return nein("Nötig ist der Abschnitt „einbringung“. Der Vergleich rechnet nur den Wechsel des ganzen Betriebs gegen neue Anteile.");
  if (r.stichtag !== stichtag) nein(`Der Stichtag ist der ${tagAlsText(r.stichtag)}. Der Vergleich rechnet die Firma ab dem 01.01.${d.startjahr}, dafür ist es der ${tagAlsText(stichtag)}.`);
  const { buchwert } = r;
  if (buchwert.aufstockungCent > 0) nein("Die Firma muss mehr als den Buchwert ansetzen. Dann ändern sich auch ihre Abschreibungen und damit jedes spätere Jahr. Das rechnet der Vergleich nicht.");
  const gewinnCent = buchwert.sofortCent ?? nein("Für etwas, das bei dir bleibt, fehlt der Wert. Ohne ihn fehlt die Steuer auf den Wechsel.");
  const davor = d.betrieb.gewinnDavor;
  const uebergang = buchwert.laufendCent;
  const kleinster = Math.min(gewinnCent, uebergang, gewinnCent - uebergang);
  if (davor + kleinster < 0) nein(`Im Jahr des Wechsels entsteht ein Verlust: ${alsText(davor)} Gewinn und ${alsText(kleinster)} durch den Wechsel oder einen Teil davon. Wie er sich verrechnet, rechnet der Vergleich nicht.`);

  // Zur Gewerbesteuer zählt nur der Übergang zur Bilanz. Der Rest gehört zum Ende des Betriebs bei dir (R 7.1 Abs. 3 GewStR).
  const { hebesatz } = d.betrieb;
  const lage = (dazu: Cent, gewerbe: Cent) => {
    const g = hebesatz === null ? { messbetrag: 0, gewerbesteuer: 0 } : gewerbesteuerPerson(davor + gewerbe, 0, hebesatz, d.startjahr);
    return { ...person.mehrsteuer({ ...NICHTS, betrieb: davor + dazu, anrechenbar: anrechenbar(g, d.startjahr) }, d.startjahr - 1), gewerbesteuer: g.gewerbesteuer };
  };
  const abgaben = (x: ReturnType<typeof lage>): Cent => x.gewerbesteuer + x.steuerCent + x.krankenkasseCent;
  // Der Übergang holt nur nach, was die EÜR noch nicht gezählt hat (R 4.6 EStR). Er kommt oben auf den Rest.
  const [ohne, ohneUebergang, mit] = [lage(0, 0), lage(gewinnCent - uebergang, 0), lage(gewinnCent, uebergang)];
  const summen = { kostenCent: r.kostenCent, gewerbesteuerCent: mit.gewerbesteuer - ohne.gewerbesteuer, steuerCent: mit.steuerCent - ohne.steuerCent, krankenkasseCent: mit.krankenkasseCent - ohne.krankenkasseCent };
  const nurFrueherCent = abgaben(mit) - abgaben(ohneUebergang);
  const nurFrueherKrankenkasseCent = mit.krankenkasseCent - ohneUebergang.krankenkasseCent;
  const rest = { cent: abgaben(ohneUebergang) - abgaben(ohne), kasse: ohneUebergang.krankenkasseCent - ohne.krankenkasseCent };
  return {
    jahr: d.startjahr - 1, betrieb: e.betrieb, gesellschaft: e.gesellschaft, gewinnCent, gewerbegewinnCent: hebesatz === null ? 0 : uebergang, ...summen,
    gesamtCent: r.kostenCent + abgaben(mit) - abgaben(ohne), nurFrueherCent, nurFrueherKrankenkasseCent, zaehltCent: r.kostenCent + rest.cent,
    posten: wechselposten(r.kostenCent, { cent: nurFrueherCent, kasse: nurFrueherKrankenkasseCent }, rest),
    sperrfrist: { ende: r.sperrfrist.ende, jahre: r.jahre, einkommenCent: datei.steuer?.einkommen ?? null }, vertragAm: datei.einbringung!.vertragAm, gegenleistungCent: datei.einbringung!.sonstigeGegenleistung, holdingAm: e.holding?.am ?? null, quellen: e.quellen,
  };
}
