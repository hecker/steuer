import { type Cent, anteil, prozent, summe } from "../gemeinsam/geld.ts";
import { ladeWissen } from "../gemeinsam/wissen.ts";
import { BUNDESLAENDER, type Bundesland } from "../immobilienkauf/format.ts";
import { ab } from "./runden.ts";
import { tariflicheEinkommensteuer } from "./tarif.ts";

/** Einkünfte und Steuer einmal ohne und einmal mit den Kapitalerträgen im normalen Tarif */
export interface Kirchenvergleich {
  jahr: number;
  /** Summe der Einkünfte je Person und ihr Altersentlastungsbetrag */
  personen: { mitglied: boolean; ohneCent: Cent; mitCent: Cent; entlastungOhneCent: Cent; entlastungMitCent: Cent }[];
  /** Einkommensteuer nach § 51a Abs. 2 EStG: immer mit Kinderfreibeträgen, ohne Anrechnung der Gewerbesteuer */
  basisOhneCent: Cent;
  basisMitCent: Cent;
  /** Mit Kapitalerträgen, vor den Freibeträgen für Kinder. Danach richtet sich das Kirchgeld. */
  einkommenCent: Cent;
  /** null: Nur der Partner ohne Kapitalerträge ist in der Kirche, sein Satz ist nicht bekannt. */
  satz: number | null;
  /** Wohnsitz des Mitglieds. null: nicht bekannt, weil die Datei zur Anlage KAP nur das Land der anderen Person kennt */
  land: Bundesland | null;
  /** In Bad Wimpfen können Ehepartner verschiedene Sätze haben. */
  satzKannAbweichen: boolean;
}

/** Länder, deren Gesetz gelesen ist (Wissen „anlage-kap“, kirchensteuerAufteilungTarif und kirchensteuerAufteilungBayern). In den übrigen gelten beide Regeln als möglich. */
const AUFTEILUNG: Partial<Record<Bundesland, "grundtarif" | "einkuenfte">> = { NW: "grundtarif", SN: "grundtarif", HE: "grundtarif", BY: "einkuenfte" };

/** Hier zählt nach dem Gesetz die Summe der Einkünfte, also vor dem Altersentlastungsbetrag (§ 2 Abs. 3 EStG). Anderswo kann es der Gesamtbetrag der Einkünfte sein. */
const NACH_SUMME: readonly (Bundesland | null)[] = ["NW", "SN", "BY"];

/** Was bei der Aufteilung auf das Mitglied entfallen kann: nach dem Grundtarif (z. B. NRW) und nach den Einkünften (Bayern) */
function teile(basis: Cent, mitglied: Cent, andere: Cent, { jahr, land }: Kirchenvergleich): Cent[][] {
  const [m, a] = [ab(Math.max(mitglied, 0)), ab(Math.max(andere, 0))];
  const nach = (x: Cent, y: Cent): Cent[] => (x + y === 0 ? [0, basis] : [anteil(basis, x, x + y)]);
  const regel = land === null ? undefined : AUFTEILUNG[land];
  return [
    ...(regel === "einkuenfte" ? [] : [nach(tariflicheEinkommensteuer(m, jahr), tariflicheEinkommensteuer(a, jahr))]),
    ...(regel === "grundtarif" ? [] : [nach(m, a)]),
  ];
}

/**
 * Um wie viel die Kirchensteuer steigt, wenn die Kapitalerträge im normalen Tarif stehen.
 * Bei Paaren mit einem Mitglied hängt das vom Land ab. Ist dessen Regel nicht bekannt oder kommt Kirchgeld in Frage, ist es ein Bereich, in dem jede gelesene Regel liegt.
 */
export function kirchensteuerAnstieg(v: Kirchenvergleich): { vonCent: Cent; bisCent: Cent } {
  const mitglieder = v.personen.filter((p) => p.mitglied);
  if (mitglieder.length === 0) return { vonCent: 0, bisCent: 0 };
  const w = ladeWissen("anlage-kap", v.jahr);
  const alleSaetze = Object.keys(BUNDESLAENDER).map((land) => w.wert(`kirchensteuer${land}`));
  const saetze = v.satz === null || v.satzKannAbweichen ? [Math.min(...alleSaetze), Math.max(...alleSaetze)] : [v.satz];
  const unterschiede = ((): Cent[] => {
    if (mitglieder.length === v.personen.length) return [v.basisMitCent - v.basisOhneCent];
    const andere = v.personen.filter((p) => !p.mitglied);
    const abzuege = NACH_SUMME.includes(v.land) ? [0] : [0, 1];
    const ohne = abzuege.flatMap((e) => {
      const von = (wer: typeof andere): Cent => summe(wer.map((p) => p.ohneCent - e * p.entlastungOhneCent));
      return teile(v.basisOhneCent, von(mitglieder), von(andere), v);
    });
    const mit = abzuege.flatMap((e) => {
      const von = (wer: typeof andere): Cent => summe(wer.map((p) => p.mitCent - e * p.entlastungMitCent));
      return teile(v.basisMitCent, von(mitglieder), von(andere), v);
    });
    return mit.flatMap((werte, i) => werte.flatMap((x) => (ohne[i] ?? []).map((y) => x - y)));
  })();
  const betraege = saetze.flatMap((s) => unterschiede.map((u) => prozent(u, s)));
  // Ist das Kirchgeld höher, gilt es statt der Kirchensteuer. Es steigt höchstens um seinen höchsten Betrag.
  const kirchgeld = mitglieder.length < v.personen.length && v.einkommenCent >= w.wert("kirchgeldAb");
  return {
    vonCent: Math.min(...betraege, ...(kirchgeld ? [0] : [])),
    bisCent: Math.max(...betraege, ...(kirchgeld ? [w.wert("kirchgeldHoechstens")] : [])),
  };
}
