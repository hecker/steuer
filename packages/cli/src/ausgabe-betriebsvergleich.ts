import { OFFENE_BETRAEGE, type Betriebskippgrenze, type Betriebsvergleich, type Betriebsweg, type Wechsel, alsText, tagAlsText } from "@steuern/rechenkern";
import { KURZE_STUECKE, SCHLUSS, kippzeilen, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";
import { ZEILEN } from "./ausgabe-projektvergleich.ts";

type Spalte = [string, (j: Betriebsweg["jahre"][number]) => number];
const JAHRESSPALTEN: Spalte[] = [
  ["Kosten", (j) => j.kostenCent], ["Steuern der Firma", (j) => j.betriebssteuernCent], ["Gehalt", (j) => j.gehaltCent], ["Ausschüttung an dich", (j) => j.ausschuettungCent],
  ["Deine Steuer", (j) => j.privateSteuerCent], ["Krankenkasse", (j) => j.krankenkasseCent], ["Bleibt in den Firmen", (j) => j.inFirmaCent + j.inHoldingCent], ["Privat übrig", (j) => j.privatCent],
];

function jahre(w: Betriebsweg): string[] {
  const spalten = JAHRESSPALTEN.filter(([, wert]) => w.jahre.some((j) => wert(j) !== 0));
  const name = (titel: string): string => (w.weg === "einzelunternehmen" && titel === "Steuern der Firma" ? "Gewerbesteuer" : titel);
  return ["", `${w.titel}, Jahr für Jahr:`, ...tabelle(["Jahr", ...spalten.map(([titel]) => name(titel))], w.jahre.map((j) => [String(j.jahr), ...spalten.map(([, wert]) => alsText(wert(j)))]), spalten.map((_, i) => i + 1))];
}

function wechselText(w: Wechsel): string[] {
  const uebrig = w.posten.at(-1)?.text ?? "";
  const gewinn = alsText(Math.abs(w.gewinnCent));
  const trotz = w.kostenCent > 0 ? " trotz der Kosten" : "";
  const weil = w.nurFrueherCent > 0 ? ", auch weil offene Rechnungen oder Lager sofort zählen" : "";
  const gewinnsatz = w.gewinnCent === 0 ? "bleibt dein Gewinn gleich, mit Kosten" : w.gewinnCent < 0 ? `sinkt dein Gewinn um ${gewinn}, mit Kosten` : `steigt dein Gewinn${trotz} um ${gewinn}${weil}`;
  const kasse = w.krankenkasseCent !== 0 || w.nurFrueherKrankenkasseCent !== 0;
  const arten: [string, number][] = [["Gewerbesteuer", w.gewerbesteuerCent], ["Einkommensteuer mit Soli", w.steuerCent], ["Krankenkasse, geschätzt", w.krankenkasseCent]];
  const darin = arten.filter(([name, x]) => x !== 0 || (kasse && name.startsWith("Krankenkasse"))).map(([name, x]) => `${name}: ${alsText(x)}`);
  const zeilen: [string, number][] = [
    ...w.posten.map((p): [string, number] => [p.text, p.betragCent]), [w.gesamtCent < 0 ? "Zusammen sofort, Minus heißt gespart" : "Zusammen sofort nötig", w.gesamtCent],
    ...(w.nurFrueherCent === 0 ? [] : [[`Zählt im Vergleich, ohne die ${w.nurFrueherKrankenkasseCent === 0 ? "Steuer" : "Steuer und Krankenkasse"} auf ${OFFENE_BETRAEGE}`, w.zaehltCent] satisfies [string, number]]),
  ];
  return [
    "", `Was der Wechsel kostet, im Jahr ${w.jahr}:`, ...tabelle(["Posten", "Betrag"], zeilen.map(([name, x]) => [name, alsText(x)]), [1]),
    ...(darin.length > 0 ? [`In ${kasse ? "Steuer und Krankenkasse" : "der Steuer"} zusammen enthalten: ${darin.join(". ")}.`] : []),
    ...(w.kostenCent > 0 && w.zaehltCent < w.kostenCent ? [`Minus bei „${uebrig.split(",")[0]}“: Deine Kosten senken den Gewinn und damit ${uebrig.includes("Krankenkasse") ? "Steuer und Krankenkasse" : "die Steuer"}.`] : []),
    `Durch den Wechsel ${gewinnsatz}. Danach richtet sich die Steuer. Was darin steckt, zeigt „pnpm steuern einbringung“.`,
  ];
}

function sperrfristText(v: Betriebsvergleich): string[] {
  const s = v.wechsel?.sperrfrist;
  const mitGewinn = s?.jahre.filter((j) => j.gewinnCent !== null) ?? [];
  return [
    ...liste("Sperrfrist:", v.sperrfrist),
    ...(s && mitGewinn.length > 0 ? [
      "", `Verkauf der Anteile bis ${tagAlsText(s.ende)}, das kommt nachträglich für das Jahr des Wechsels dazu:`,
      ...tabelle(["Verkauf", "Gewinn", "Steuer darauf"], mitGewinn.map((j) => [`${tagAlsText(j.von)} bis ${tagAlsText(j.bis)}`, alsText(j.gewinnCent!), j.steuer ? alsText(j.steuer.gesamtCent) : "offen"]), [1, 2]),
      `Gerechnet mit dem Einkommen aus der Einbringungsdatei${s.einkommenCent === null ? "" : ` von ${alsText(s.einkommenCent)}`}, nicht mit dem Gewinn aus diesem Vergleich. Passt es nicht, ändere es dort. Dafür zählt der Gewinn aus dem Verkauf der Anteile selbst niedriger.`,
    ] : []),
  ];
}

function grenzeText(k: Betriebskippgrenze, titel: (weg: string) => string): string[] {
  const wert = (x: number): string => (k.was === "gewinn" ? alsText(x) : `${x} %`);
  return kippzeilen({ titel: k.titel, jetzt: k.jetzt, von: k.bereich.von, bis: k.bereich.bis, genau: k.was !== "gewinn", abschnitte: k.abschnitte.map((a) => ({ ab: a.ab, vorn: titel(a.vorn) })) }, wert);
}

export function betriebsvergleichText(v: Betriebsvergleich): string {
  const titel = (weg: string): string => v.wege.find((w) => w.weg === weg)!.titel;
  const zeilen: typeof ZEILEN = ZEILEN.flatMap(([name, wert, immer], i) => {
    const zeile = [i === 0 ? "Gewinn vor Kosten der Firma und Steuern" : name.replace(", plus: gespart", ""), wert, immer] as (typeof ZEILEN)[number];
    return name.startsWith("A.") ? [["Wechsel, einmal", (w) => -(w as Betriebsweg).wechselCent] as (typeof ZEILEN)[number], zeile] : [zeile];
  });
  return [
    `Laufender Betrieb, ${v.startjahr} bis ${v.startjahr + v.jahre - 1}: ${v.name}`,
    "", ...v.ergebnis, "", "Rechnung mit deinen Annahmen, keine Empfehlung. Die Reihenfolge der Spalten ist keine Wertung.", "",
    ...tabelle(["Summe aller Jahre", ...v.wege.map((w) => w.titel)], zeilen.filter(([, wert, immer]) => immer || v.wege.some((w) => wert(w) !== 0)).map(([name, wert]) => [name, ...v.wege.map((w) => alsText(wert(w)))]), v.wege.map((_, i) => i + 1)),
    "", "A enthält Geld, das noch in Firma oder Holding liegt. Die Steuer auf seine Auszahlung fehlt dort. B zieht sie ab.",
    ...v.raenge.flatMap((r, i) => ["", `${i === 0 ? "A" : "B"}. ${r.titel}: am meisten bei „${titel(r.vorn)}“`, ...r.saetze.map((s) => `  ${s}`)]),
    ...(v.wechsel ? wechselText(v.wechsel) : []),
    "", `Ab wann kippt es? Alle anderen Angaben bleiben gleich, auch das Gehalt. Die Grenzen sind rund. ${KURZE_STUECKE}`,
    ...v.kippgrenzen.flatMap((k) => ["", ...grenzeText(k, titel)]),
    "", "Gewinn heißt hier: Durchschnitt deiner Jahre, vor Gehalt, Kosten der Firma und Steuern. Weniger als den kleinsten Wert rechnet das Programm nicht, weil die Firma dann Gehalt und Kosten nicht tragen kann.",
    ...v.wege.flatMap(jahre), "", ...v.zurTabelle,
    ...liste("Gehalt:", v.gehalt), ...sperrfristText(v),
    ...liste("Offen, nicht gerechnet:", v.offen), ...liste("Annahmen:", v.annahmen), ...liste("Hinweise:", v.hinweise),
    "", "Alle Quellen mit Links stehen in der Ausgabe mit --json.",
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
