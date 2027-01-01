/** Kleine doppelte Buchführung der Liquidation: Stand aller Posten an einem Tag */
import { type Tag, tagAlsText } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { type Cent, alsText, summe } from "../gemeinsam/geld.ts";
import type { Liquidation, Liquidationsvorgang, Schuld, Vermoegen } from "./format.ts";

export interface Bilanzposten { text: string; betragCent: Cent }

export interface Stand {
  bank: Cent;
  /** Forderungen und Gegenstände mit ihrem Restwert, dazu unbezahlte Ausgangsrechnungen */
  aktiva: Bilanzposten[];
  schulden: Bilanzposten[];
  /** Über 0: Schuld beim Finanzamt, unter 0: Erstattung */
  umsatzsteuer: Cent;
  vorauszahlungen: Cent;
  /** Ergebnis seit der Eröffnungsbilanz, vor Steuern auf den Gewinn */
  ergebnis: Cent;
  /** Davon steuerlich nicht zu berücksichtigen: Erträge minus Kosten */
  ohneSteuerwirkung: Cent;
}

const INSOLVENZ = "Reicht das Geld nicht für alle Schulden, ist die Liquidation der falsche Weg. Dann kann eine Pflicht zum Insolvenzantrag bestehen, auch für Liquidatoren (§ 15a InsO). Bitte sofort an eine Kanzlei für Insolvenzrecht wenden.";

/** Was auf dem Konto ankommt (über 0) oder abgeht, mit Tag */
function zahlungen(d: Liquidation): { am: Tag; betrag: Cent }[] {
  return d.vorgaenge.flatMap((v) => {
    switch (v.art) {
      case "einzug": case "umsatzsteuer-erstattung": return [{ am: v.datum, betrag: v.betrag }];
      case "zahlung": return [{ am: v.datum, betrag: -v.betrag - v.umsatzsteuer }];
      case "umsatzsteuer-zahlung": case "steuer-vorauszahlung": return [{ am: v.datum, betrag: -v.betrag }];
      case "verkauf": case "ertrag": return [{ am: v.bezahltAm, betrag: v.netto + v.umsatzsteuer }];
      case "kosten": return [{ am: v.bezahltAm, betrag: -v.netto - v.umsatzsteuer }];
      default: return [];
    }
  });
}

const startguthaben = (d: Liquidation): Cent => summe(d.vermoegen.filter((v) => v.art === "bank").map((v) => v.eroeffnung));

/** Meldet Vorgänge, die nicht zusammenpassen, und jeden Tag, an dem das Konto leer wäre. */
export function pruefeVerlauf(d: Liquidation): void {
  const fehler: string[] = [];
  for (const v of d.vorgaenge) {
    const ende = "bezahltAm" in v ? v.bezahltAm : v.datum;
    if (v.datum < d.aufloesung) fehler.push(`Vorgang vom ${tagAlsText(v.datum)} (${v.art}): liegt vor der Auflösung und gehört in den letzten Abschluss davor.`);
    if (ende > d.verteilung) fehler.push(`Vorgang vom ${tagAlsText(v.datum)} (${v.art}): ist erst nach der Schlussverteilung bezahlt. Vorher müssen alle Forderungen eingezogen und alle Rechnungen bezahlt sein.`);
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const offen = summe(d.vermoegen.map((v) => v.eroeffnung)) - summe(d.schulden.map((s) => s.betrag));
  if (offen < 0) throw new SteuernFehler(`In der Eröffnungsbilanz sind die Schulden um ${alsText(-offen)} höher als das Vermögen. ${INSOLVENZ}`);
  const alle = zahlungen(d);
  for (const am of [...new Set(alle.map((z) => z.am))].sort()) {
    const bank = startguthaben(d) + summe(alle.filter((z) => z.am <= am).map((z) => z.betrag));
    if (bank < 0) throw new SteuernFehler(`Am ${tagAlsText(am)} fehlen ${alsText(-bank)} auf dem Konto. Prüf zuerst Beträge und Tage. ${INSOLVENZ}`);
  }
}

/** Bucht alle Vorgänge bis einschließlich `am`. */
export function standAm(d: Liquidation, am: Tag): Stand {
  const vermoegen = new Map<string, { posten: Vermoegen; rest: Cent }>(d.vermoegen.map((v) => [v.name, { posten: v, rest: v.eroeffnung }]));
  const schulden = new Map<string, { posten: Schuld; rest: Cent }>(d.schulden.map((s) => [s.name, { posten: s, rest: s.betrag }]));
  const unbezahlt: { aktiva: Bilanzposten[]; schulden: Bilanzposten[] } = { aktiva: [], schulden: [] };
  let umsatzsteuer = summe(d.schulden.filter((s) => s.art === "umsatzsteuer").map((s) => s.betrag));
  let vorauszahlungen = 0;
  let ergebnis = 0;
  let ohneSteuerwirkung = 0;

  const abbruch = (v: Liquidationsvorgang, text: string): never => { throw new SteuernFehler(`Vorgang vom ${tagAlsText(v.datum)} (${v.art}): ${text}`); };
  const nimm = (v: Liquidationsvorgang & { posten: string }, liste: Map<string, { posten: Vermoegen | Schuld; rest: Cent }>, arten: readonly string[], betrag: Cent | null): Cent => {
    const p = liste.get(v.posten);
    if (!p) return abbruch(v, `Den Posten „${v.posten}“ gibt es nicht.`);
    if (!arten.includes(p.posten.art)) return abbruch(v, `passt nicht zu „${v.posten}“ (${p.posten.art}). Erlaubt: ${arten.join(", ")}.`);
    const weg = betrag ?? p.rest;
    if (weg > p.rest) return abbruch(v, `„${v.posten}“ steht nur noch mit ${alsText(p.rest)} in den Büchern. Kam mehr, trag den Rest als „ertrag“ ein, war mehr zu zahlen, als „kosten“.`);
    p.rest -= weg;
    return weg;
  };
  const erfolg = (betrag: Cent, zaehlt: boolean): void => {
    ergebnis += betrag;
    if (!zaehlt) ohneSteuerwirkung += betrag;
  };

  const verkauft = new Set<string>();
  for (const v of d.vorgaenge.filter((x) => x.datum <= am).sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0))) {
    switch (v.art) {
      case "einzug": nimm(v, vermoegen, ["forderung"], v.betrag); break;
      case "abwertung": erfolg(-nimm(v, vermoegen, ["forderung", "gegenstand"], v.betrag), true); break;
      case "verkauf": {
        if (verkauft.has(v.posten)) abbruch(v, `„${v.posten}“ ist schon verkauft. Verkaufst du Teile einzeln, trag sie als eigene Posten ein.`);
        verkauft.add(v.posten);
        erfolg(v.netto - nimm(v, vermoegen, ["gegenstand"], null), true);
        umsatzsteuer += v.umsatzsteuer;
        if (v.bezahltAm > am) unbezahlt.aktiva.push({ text: `Noch nicht bezahlt: ${v.posten}`, betragCent: v.netto + v.umsatzsteuer });
        break;
      }
      case "zahlung":
        nimm(v, schulden, v.umsatzsteuer > 0 ? ["rueckstellung"] : ["verbindlichkeit", "rueckstellung", "steuer", "gesellschafterdarlehen"], v.betrag);
        umsatzsteuer -= v.umsatzsteuer;
        break;
      case "aufloesung-rueckstellung": erfolg(nimm(v, schulden, ["rueckstellung", "steuer"], v.betrag), v.zaehltFuerSteuer); break;
      case "ertrag":
        erfolg(v.netto, v.zaehltFuerSteuer);
        umsatzsteuer += v.umsatzsteuer;
        if (v.bezahltAm > am) unbezahlt.aktiva.push({ text: `Noch nicht bezahlt: ${v.was}`, betragCent: v.netto + v.umsatzsteuer });
        break;
      case "kosten":
        erfolg(-v.netto, v.zaehltFuerSteuer);
        umsatzsteuer -= v.umsatzsteuer;
        if (v.bezahltAm > am) unbezahlt.schulden.push({ text: `Offene Rechnung: ${v.was}`, betragCent: v.netto + v.umsatzsteuer });
        break;
      case "umsatzsteuer-zahlung": umsatzsteuer -= v.betrag; break;
      case "umsatzsteuer-erstattung": umsatzsteuer += v.betrag; break;
      case "steuer-vorauszahlung": vorauszahlungen += v.betrag; break;
    }
  }
  return {
    bank: startguthaben(d) + summe(zahlungen(d).filter((z) => z.am <= am).map((z) => z.betrag)),
    aktiva: [...[...vermoegen.values()].filter((p) => p.posten.art !== "bank" && p.rest > 0).map((p) => ({ text: p.posten.name, betragCent: p.rest })), ...unbezahlt.aktiva],
    schulden: [...[...schulden.values()].filter((p) => p.posten.art !== "umsatzsteuer" && p.rest > 0).map((p) => ({ text: p.posten.name, betragCent: p.rest })), ...unbezahlt.schulden],
    umsatzsteuer, vorauszahlungen, ergebnis, ohneSteuerwirkung,
  };
}

/** Vor der Schlussverteilung darf nur noch Geld da sein. */
export function pruefeSchluss(d: Liquidation, s: Stand): void {
  const fehler: string[] = [];
  const darlehen = d.schulden.filter((x) => x.art === "gesellschafterdarlehen" && s.schulden.some((o) => o.text === x.name));
  for (const x of darlehen) fehler.push(`Das Gesellschafterdarlehen „${x.name}“ ist nicht ganz zurückgezahlt. Verzicht oder Ausfall hat eigene Steuerfolgen bei der GmbH und beim Gesellschafter. Das wird nicht unterstützt, bitte an eine Steuerberatung wenden.`);
  for (const o of s.schulden.filter((x) => !darlehen.some((y) => y.name === x.text))) fehler.push(`„${o.text}“ ist mit ${alsText(o.betragCent)} noch offen. Vor der Verteilung müssen alle Schulden bezahlt sein (§ 73 Abs. 1 GmbHG). Trag die Zahlung ein. War eine Rückstellung zu hoch, nimm „aufloesung-rueckstellung“.`);
  for (const a of s.aktiva) fehler.push(`„${a.text}“ steht mit ${alsText(a.betragCent)} noch in den Büchern. Vor der Verteilung muss alles zu Geld gemacht sein. Ist es nichts mehr wert, nimm „abwertung“. Sachen an Gesellschafter zu verteilen wird nicht unterstützt.`);
  if (s.umsatzsteuer !== 0) fehler.push(`Auf dem Umsatzsteuerkonto sind noch ${alsText(Math.abs(s.umsatzsteuer))} ${s.umsatzsteuer > 0 ? "an das Finanzamt zu zahlen" : "vom Finanzamt zu erstatten"}. Trag die Zahlung ein.`);
  if (fehler.length > 0) throw new SteuernFehler(fehler);
}

export const keinGeldFuerSteuern = (fehlt: Cent): SteuernFehler => new SteuernFehler(`Für die Steuern auf den Gewinn der Liquidation fehlen ${alsText(fehlt)}. ${INSOLVENZ}`);
