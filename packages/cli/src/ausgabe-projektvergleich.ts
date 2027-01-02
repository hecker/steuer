import { type Projektkippgrenze, type Projektvergleich, type Projektweg, alsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const ZEILEN: [string, (w: Projektweg) => number, immer?: boolean][] = [
  ["Ergebnis des Projekts, mit Verkauf", (w) => w.summe.projektCent, true],
  ["Kosten", (w) => -w.summe.kostenCent, true],
  ["Steuern von Betrieb, Firma und Holding", (w) => -w.summe.betriebssteuernCent, true],
  ["Deine Einkommensteuer mit Soli, plus: gespart", (w) => -w.summe.privateSteuerCent, true],
  ["Teil der anderen Gesellschafter", (w) => -w.summe.andereCent],
  ["Davon privat angekommen", (w) => w.summe.privatCent, true],
  ["Davon noch in der Firma", (w) => w.summe.inFirmaCent],
  ["Davon noch in der Holding", (w) => w.summe.inHoldingCent],
  ["A. Privat und in den Firmen zusammen", (w) => w.bleibtCent, true],
  ["Steuer, wenn am Ende alles zu dir kommt", (w) => -w.spaetereSteuerCent],
  ["B. Alles privat ausgezahlt", (w) => w.allesPrivatCent, true],
];

function grenzeText(k: Projektkippgrenze, titel: (weg: string) => string): string[] {
  const wert = (x: number): string => (k.was === "gewinn" ? alsText(x) : `${x} %`);
  return [
    `${k.titel}. Bei dir: ${wert(k.jetzt)}`,
    ...(k.abschnitte.length === 1
      ? [`  Von ${wert(k.bereich.von)} bis ${wert(k.bereich.bis)} bleibt immer hier am meisten: ${titel(k.abschnitte[0]!.vorn)}. Es kippt nicht.`]
      : k.abschnitte.map((a, i) => {
        const bis = k.abschnitte[i + 1]?.ab;
        return `  ${i === 0 ? `unter ${wert(bis!)}` : bis === undefined ? `ab ${wert(a.ab)}` : `${wert(a.ab)} bis unter ${wert(bis)}`}: ${titel(a.vorn)}`;
      })),
  ];
}

export function projektvergleichText(v: Projektvergleich): string {
  const rechts = v.wege.map((_, i) => i + 1);
  const titel = (weg: string): string => v.wege.find((w) => w.weg === weg)!.titel;
  return [
    `Neues Projekt, ${v.startjahr} bis ${v.startjahr + v.jahre - 1}: ${v.name}`,
    "", "Rechnung mit deinen Annahmen, keine Empfehlung. Die Reihenfolge der Spalten ist keine Wertung.", "",
    ...tabelle(["Summe aller Jahre", ...v.wege.map((w) => w.titel)], ZEILEN.filter(([, wert, immer]) => immer || v.wege.some((w) => wert(w) !== 0)).map(([name, wert]) => [name, ...v.wege.map((w) => alsText(wert(w)))]), rechts),
    "", "A enthält Geld, das noch in Firma oder Holding liegt. Die Steuer auf seine Auszahlung fehlt dort. B zieht sie ab.",
    ...v.raenge.flatMap((r, i) => ["", `${i === 0 ? "A" : "B"}. ${r.titel}`, ...r.saetze.map((s) => `  ${s}`)]),
    "", "Ab wann kippt es? Alle anderen Angaben bleiben gleich, die Grenzen sind rund.",
    ...v.kippgrenzen.flatMap((k) => ["", ...grenzeText(k, titel)]),
    ...(v.kippgrenzen.some((k) => k.was === "gewinn") ? ["", "Gewinn heißt hier: Durchschnitt deiner Jahre mit Gewinn, vor Kosten und Steuern. Jahre mit Verlust und ein Verkaufspreis bleiben, wie sie sind."] : []),
    ...(v.kippgrenzeFehlt ? ["", v.kippgrenzeFehlt] : []),
    ...(v.alterVerlust ? liste("Alter Verlust der vorhandenen GmbH:", v.alterVerlust.text) : []),
    "", ...tabelle(["Kommt dazu, je Jahr", ...v.wege.map((w) => w.titel)], v.wege[0]!.jahre.map((j, i) => [String(j.jahr), ...v.wege.map((w) => {
      const x = w.jahre[i]!;
      return alsText(x.privatCent + x.inFirmaCent + x.inHoldingCent);
    })]), rechts),
    ...v.wege.flatMap((w) => liste(`Nicht in Euro, ${w.titel}:`, w.nichtInEuro)),
    ...liste("Offen, nicht gerechnet:", v.offen),
    ...liste("Annahmen:", v.annahmen), ...liste("Hinweise:", v.hinweise),
    ...liste("Quellen:", v.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
