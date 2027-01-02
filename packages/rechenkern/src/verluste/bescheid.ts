import { type Tag, tag, tagAlsText } from "../gemeinsam/datum.ts";
import { type Cent, alsText } from "../gemeinsam/geld.ts";
import type { HoldingLeser } from "../holding/lesen.ts";

/** Bescheide über den Verlust zum 31.12. des Vorjahres. null: liegt nicht vor */
export type Verlustbescheid = Record<"koerperschaftsteuer" | "gewerbesteuer", { betrag: Cent; vom: Tag } | null>;

interface VorjahrMitVerlust {
  salden: ReadonlyMap<string, Cent>;
  verlustvortragKoerperschaftsteuer: Cent;
  verlustvortragGewerbesteuer: Cent;
  /** null: nicht angegeben */
  verlustbescheid: Verlustbescheid | null;
}

const STEUERN = [["koerperschaftsteuer", "verlustvortragKoerperschaftsteuer", "Körperschaftsteuer"], ["gewerbesteuer", "verlustvortragGewerbesteuer", "Gewerbesteuer"]] as const;

/** Der Bescheid ist bindend (§ 10d Abs. 4 EStG, § 10a GewStG, § 182 Abs. 1 AO). Weicht der Vortrag ab, gibt es kein Ergebnis. */
export function leseVerlustbescheid(l: HoldingLeser, jahr: number, vortrag: Pick<VorjahrMitVerlust, "verlustvortragKoerperschaftsteuer" | "verlustvortragGewerbesteuer">): Verlustbescheid | null {
  if (!l.hat("verlustbescheid") || l.roh("verlustbescheid") === null) return null;
  const b = l.abschnitt("verlustbescheid");
  const ergebnis: Verlustbescheid = { koerperschaftsteuer: null, gewerbesteuer: null };
  for (const [steuer, feld, name] of STEUERN) {
    if (!b.hat(steuer)) b.melde(`„${steuer}“ fehlt. Gibt es keinen Bescheid, null eintragen.`);
    if (!b.hat(steuer) || b.roh(steuer) === null) continue;
    const s = b.abschnitt(steuer, `verlustbescheid, ${steuer}`);
    const x = { betrag: s.positiv("betrag"), vom: s.tag("vom") };
    s.unbekannteFelder();
    ergebnis[steuer] = x;
    if (x.vom < tag(jahr, 1, 1)) s.melde(`Der Bescheid vom ${tagAlsText(x.vom)} kann nicht den Verlust zum 31.12.${jahr - 1} feststellen. Nimm den neuesten Bescheid.`);
    if (x.betrag !== vortrag[feld]) {
      l.melde(`${name}: Der Bescheid vom ${tagAlsText(x.vom)} stellt zum 31.12.${jahr - 1} einen Verlust von ${alsText(x.betrag)} fest, unter „${feld}“ stehen ${alsText(vortrag[feld])}. ${vortrag[feld] === 0 ? "Der Verlust aus dem Bescheid fehlt. " : ""}Es zählt der Bescheid. Ist er falsch, hilft nur ein Einspruch in der Frist.`);
    }
  }
  b.unbekannteFelder();
  return ergebnis;
}

export function verlustbescheidHinweise(v: VorjahrMitVerlust, jahr: number): string[] {
  const ohne = STEUERN.filter(([steuer]) => !v.verlustbescheid?.[steuer]);
  const angesetzt = ohne.filter(([, feld]) => v[feld] > 0).map(([, , name]) => name);
  const bilanzverlust = (v.salden.get("2020") ?? 0) + (v.salden.get("2030") ?? 0) < 0;
  const leer = bilanzverlust ? ohne.filter(([, feld]) => v[feld] === 0).map(([, , name]) => name) : [];
  return [
    ...(angesetzt.length > 0 ? [`Verlustvortrag bei ${angesetzt.join(" und ")}: Trag Datum und Betrag des Bescheids zum 31.12.${jahr - 1} unter „verlustbescheid“ ein. Dann prüft das Programm, ob beide gleich sind. Abgezogen wird nur, was festgestellt ist.`] : []),
    ...(leer.length > 0 ? [`In der Bilanz steht ein Verlust aus Vorjahren, der Verlustvortrag bei ${leer.join(" und ")} ist aber 0. Sieh im Bescheid zum 31.12.${jahr - 1} nach. Ein vergessener Verlust kostet Steuern. Trag den Bescheid unter „verlustbescheid“ ein, auch wenn 0 darin steht.`] : []),
  ];
}

/** Hinweis im Abschluss eines Verlustjahres */
export const VERLUSTJAHR = "Der Verlust steht hier ganz im Verlustvortrag. Ohne Verzicht geht er bei der Körperschaftsteuer aber zuerst in die beiden Vorjahre zurück (Verlustrücktrag), und der Vortrag wird kleiner (§ 10d Abs. 1 EStG, § 8 Abs. 1 KStG). Was zurückkommt, rechnet der Befehl „verluste“. Die Erstattung daraus fehlt in dieser Bilanz. Klär vor dem Beschluss über den Abschluss, ob sie hineingehört. Steuern der Gesellschaft, auch für frühere Jahre, erhöhen den steuerlichen Verlust nicht (§ 10 Nr. 2 KStG, § 4 Abs. 5b EStG).";
