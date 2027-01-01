import { type Elternzinsen, type Finanzierungsvergleich, type Finanzierungsweg, type Geschenk, type Holdingwirkung, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const mitVorzeichen = (cent: number): string => (cent > 0 ? `+${alsText(cent)}` : alsText(cent));
const summe = (werte: readonly number[]): number => werte.reduce((a, b) => a + b, 0);
const SATZ: Record<Elternzinsen["gerechnet"], string> = { abgeltung: "25 %", persoenlich: "persönlicher Satz", hoeherer: "offen, höhere Steuer" };

const elternText = (eltern: readonly Elternzinsen[]): string[] => tabelle(
  ["Zinsen der Eltern", "Zinsen", "Steuer mit 25 %", "mit persönlichem Satz", "Gerechnet", ""],
  eltern.map((e) => [e.name, alsText(e.zinsenCent), alsText(e.abgeltungCent), alsText(e.persoenlichCent), alsText(e.steuerCent), SATZ[e.gerechnet]]), [1, 2, 3, 4],
);

const holdingText = (h: Holdingwirkung): string[] => tabelle(
  ["Steuer der Holding", "Zinsen", "Hinzurechnung", "Ohne diese Zinsen", "Mit Zinsen", "Gespart"],
  h.jahre.map((j) => [String(j.jahr), alsText(j.zinsenCent), alsText(j.hinzurechnungCent), alsText(j.steuerOhneCent), alsText(j.steuerMitCent), alsText(j.steuerOhneCent - j.steuerMitCent)]), [1, 2, 3, 4, 5],
);

/** Den Rechenweg gibt es nur, wenn Steuer anfällt. In --json steht er immer. */
const geschenkText = (g: Geschenk): string[] => [
  "", `Schenkung von ${g.von} an ${g.an}: Wert ${alsText(g.wertCent)}, Steuer ${alsText(g.steuerCent)}`,
  g.steuerCent === 0 ? `${g.was}. Mit dem Freibetrag von ${alsText(g.freibetragCent)} bleibt nichts zu versteuern.` : `${g.was}. Rechenweg:`,
  ...(g.steuerCent === 0 ? [] : g.rechnung).flatMap((r) => tabelle([r.titel, ""], r.schritte.map((z) => [`  ${z.text}`, alsText(z.betragCent)]), [1])),
  g.anzeigeBis ? `Anzeige beim Finanzamt: bis ${tagAlsText(g.anzeigeBis)} (${g.anzeigeText})` : `Anzeige beim Finanzamt: ${g.anzeigeText}`,
  `Freibetrag danach noch: ${alsText(g.freibetragRestCent)}. Ab ${tagAlsText(g.zaehltNichtMehrAb)} zählt diese Schenkung nicht mehr mit.`,
];

function wegText(w: Finanzierungsweg, nummer: number, schonGezeigt: readonly Geschenk[]): string[] {
  const gleich = (g: Geschenk): boolean => g.steuerCent > 0 && schonGezeigt.some((x) => x.von === g.von && x.wertCent === g.wertCent && x.steuerCent === g.steuerCent);
  const k = w.kindzinsen;
  return [
    "", `${nummer}. ${w.titel}`, w.ablauf,
    ...(w.eltern.length > 0 && w.eltern.some((e) => e.zinsenCent > 0) ? ["", ...elternText(w.eltern)] : []),
    ...(k && k.bekommtCent > 0 ? ["", `Kind: ${alsText(k.bekommtCent)} Zinsen von der Holding − ${alsText(k.zahltCent)} an die Eltern = ${alsText(k.bekommtCent - k.zahltCent)}, Steuer darauf ${alsText(k.steuerCent)}`] : []),
    ...(w.kindOhneAbzugCent > 0 ? ["", `Kind: ${alsText(w.kindOhneAbzugCent)} Zinsen an die Eltern, ohne Abzug bei der Steuer`] : []),
    ...(w.holding && w.holding.zinsenCent > 0 ? ["", ...holdingText(w.holding)] : []),
    ...w.geschenke.flatMap((g) => (gleich(g) ? ["", `Schenkung von ${g.von} an ${g.an}: Wert ${alsText(g.wertCent)}, Steuer ${alsText(g.steuerCent)}`, `${g.was}. Rechenweg, Anzeige und Freibetrag wie oben.`] : geschenkText(g))),
    ...(w.geschenkeAnHolding.length > 0 ? ["", "Andere Einordnung, falls die Holding selbst als beschenkt gilt:", ...w.geschenkeAnHolding.flatMap(geschenkText)] : []),
    ...liste("Bedingungen:", w.bedingungen), ...liste("Risiken:", w.risiken), ...liste("Offen:", w.offen), ...liste("Wenn ein Elternteil stirbt:", w.todesfall),
  ];
}

export function finanzierungsvergleichText(f: Finanzierungsvergleich): string {
  const spalte = (wert: (w: Finanzierungsweg) => string): string[] => f.wege.map(wert);
  const betraege = (wert: (w: Finanzierungsweg) => number): string[] => spalte((w) => alsText(wert(w)));
  return [
    `Geld von den Eltern für die Holding: ${f.name}`,
    `${f.eltern.map((e) => `${e.name} ${alsText(e.betragCent)}`).join(", ")}. Auszahlung ${tagAlsText(f.auszahlung)}, verglichen bis ${tagAlsText(f.ende)}`,
    "", ...tabelle(["", ...spalte((w) => w.titel)], [
      ["Zinsen an die Eltern", ...betraege((w) => summe(w.eltern.map((e) => e.zinsenCent)))],
      ["Zinsen, die die Holding zahlt", ...betraege((w) => w.holding?.zinsenCent ?? 0)],
      ["Steuer der Eltern auf Zinsen", ...betraege((w) => summe(w.eltern.map((e) => e.steuerCent)))],
      ["Steuer des Kindes auf Zinsen", ...betraege((w) => w.kindzinsen?.steuerCent ?? 0)],
      ["Schenkungsteuer", ...betraege((w) => summe(w.geschenke.map((g) => g.steuerCent)))],
      ["Steuer, die die Holding spart", ...betraege((w) => w.holding?.ersparnisCent ?? 0)],
      ["Anzeige beim Finanzamt bis", ...spalte((w) => (w.geschenke[0]?.anzeigeBis ? tagAlsText(w.geschenke[0].anzeigeBis) : "keine"))],
    ], [1, 2, 3, 4]),
    "", ...tabelle([`Mehr oder weniger als vorher, am ${tagAlsText(f.ende)}`, ...spalte((w) => w.titel)], [
      ["Eltern", ...spalte((w) => mitVorzeichen(w.veraenderung.elternCent))],
      ["Kind, ohne Holding", ...spalte((w) => mitVorzeichen(w.veraenderung.kindCent))],
      ["Holding", ...spalte((w) => mitVorzeichen(w.veraenderung.holdingCent))],
      ["Alle zusammen", ...spalte((w) => mitVorzeichen(w.veraenderung.zusammenCent))],
    ], [1, 2, 3, 4]),
    "Ein Darlehen ist dann zurückgezahlt. Bei einer Schenkung bleibt das Geld in der Holding.",
    ...f.zinsvorteil.flatMap(({ name, vorteil: v }) => [
      "", `Niedrige oder keine Zinsen, Darlehen von ${name}`, v.text,
      ...(v.varianten.length === 0 ? [] : tabelle(["Vergleich mit", "Vorteil im Jahr", v.genau ? "Wert" : "Wert höchstens", ""], v.varianten.map((x) => [x.vergleich, alsText(x.jahresvorteilCent), alsText(x.wertCent), x.grund]), [1, 2])),
    ]),
    "", ...tabelle(["Darlehen der Eltern, Plan", "Zinsen", "Tilgung", "Offen am Jahresende"], f.plan.map((j) => [String(j.jahr), alsText(j.zinsenCent), alsText(j.tilgungCent), alsText(j.offenCent)]), [1, 2, 3]),
    ...f.wege.flatMap((w, i) => wegText(w, i + 1, f.wege.slice(0, i).flatMap((x) => x.geschenke))),
    ...liste("Außerhalb der Steuer, nur als Hinweis:", f.ausserhalbSteuer),
    ...liste("Annahmen:", f.annahmen), ...liste("Hinweise:", f.hinweise),
    ...liste("Quellen:", f.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(f.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
