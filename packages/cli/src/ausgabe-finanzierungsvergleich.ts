import { type Elternzinsen, type Finanzierungsvergleich, type Finanzierungsweg, type Geschenk, type Holdingwirkung, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const mitVorzeichen = (cent: number): string => (cent > 0 ? `+${alsText(cent)}` : alsText(cent));
const summe = (werte: readonly number[]): number => werte.reduce((a, b) => a + b, 0);
const SATZ: Record<Elternzinsen["gerechnet"], string> = { abgeltung: "25 %", persoenlich: "persönlicher Satz", hoeherer: "offen, höhere Steuer" };

const elternText = (eltern: readonly Elternzinsen[]): string[] => tabelle(
  ["Zinsen der Eltern", "Zinsen", "Steuer mit 25 %", "mit persönlichem Satz", "Gerechnet", ""],
  eltern.map((e) => [e.name, alsText(e.zinsenCent), alsText(e.abgeltungCent), alsText(e.persoenlichCent), alsText(e.steuerCent), SATZ[e.gerechnet]]), [1, 2, 3, 4],
);

type Spalte = [string, (j: Holdingwirkung["jahre"][number]) => number];

/** Hinzurechnung und Rücktrag nur, wenn es sie gibt. In --json stehen sie immer. */
function holdingText(h: Holdingwirkung): string[] {
  const spalten: Spalte[] = [
    ["Zinsen", (j) => j.zinsenCent],
    ...(h.jahre.some((j) => j.hinzurechnungCent > 0) ? [["Hinzurechnung", (j) => j.hinzurechnungCent] as Spalte] : []),
    ...(h.jahre.some((j) => j.ruecktragCent > 0) ? [["Verlust zurück", (j) => j.ruecktragCent] as Spalte] : []),
    ["Steuer ohne diese Zinsen", (j) => j.steuerOhneCent], ["Mit Zinsen", (j) => j.steuerMitCent], ["Gespart", (j) => j.steuerOhneCent - j.steuerMitCent],
  ];
  return tabelle(["Holding", ...spalten.map(([titel]) => titel)], h.jahre.map((j) => [String(j.jahr), ...spalten.map(([, wert]) => alsText(wert(j)))]), spalten.map((_, i) => i + 1));
}

/** Der Rechenweg steht in --json. */
const geschenkeText = (titel: string, geschenke: readonly Geschenk[]): string[] => (geschenke.length === 0 ? [] : [
  "", ...tabelle([titel, "Wert", "Freibetrag danach noch", "Steuer", "Anzeige beim Finanzamt"], geschenke.map((g) => [
    g.von, alsText(g.wertCent), alsText(g.freibetragRestCent), alsText(g.steuerCent), g.anzeigeBis ? `bis ${tagAlsText(g.anzeigeBis)}` : g.anzeigeText,
  ]), [1, 2, 3]),
  `Ab ${tagAlsText(geschenke[0]!.zaehltNichtMehrAb)} zählt das nicht mehr mit.`,
]);

const PUNKTE = [["Bedingungen", "bedingungen"], ["Risiken", "risiken"], ["Offen", "offen"], ["Wenn ein Elternteil stirbt", "todesfall"]] as const;
const istDarlehen = (w: Finanzierungsweg): boolean => w.art === "darlehen-holding" || w.art === "darlehen-kind";

function wegText(w: Finanzierungsweg, nummer: number, schonGesagt: ReadonlySet<string>): string[] {
  const k = w.kindzinsen;
  return [
    "", `${nummer}. ${w.titel}`, w.ablauf,
    ...(w.eltern.some((e) => e.zinsenCent > 0) ? ["", ...elternText(w.eltern)] : []),
    ...(k && k.bekommtCent > 0 ? ["", `Kind: ${alsText(k.bekommtCent)} Zinsen von der Holding − ${alsText(k.zahltCent)} an die Eltern = ${alsText(k.bekommtCent - k.zahltCent)}, Steuer darauf ${alsText(k.steuerCent)}`] : []),
    ...(w.kindOhneAbzugCent > 0 ? ["", `Kind: ${alsText(w.kindOhneAbzugCent)} Zinsen an die Eltern, ohne Abzug bei der Steuer`] : []),
    ...(w.holding && w.holding.zinsenCent > 0 ? ["", ...holdingText(w.holding)] : []),
    ...(istDarlehen(w) ? [] : geschenkeText(`Geschenkt an ${w.geschenke[0]!.an}`, w.geschenke)),
    ...geschenkeText("Andere Einordnung: Die Holding ist beschenkt", w.geschenkeAnHolding),
    ...PUNKTE.flatMap(([titel, feld]) => liste(`${titel}:`, w[feld].filter((t) => !schonGesagt.has(t)))),
  ];
}

/** Punkte, die auf mehreren Wegen gleich sind, stehen nur einmal da. */
function gemeinsamText(wege: readonly Finanzierungsweg[]): { zeilen: string[]; texte: Set<string> } {
  const texte = new Set<string>();
  const punkte = PUNKTE.flatMap(([titel, feld]) => [...new Set(wege.flatMap((w) => w[feld]))].flatMap((text) => {
    const nummern = wege.flatMap((w, i) => (w[feld].includes(text) ? [i + 1] : []));
    if (nummern.length < 2) return [];
    texte.add(text);
    return [`${titel}, Weg ${nummern.join(" und ")}: ${text}`];
  }));
  return { zeilen: liste("Gilt auf mehreren Wegen:", punkte), texte };
}

/** Der Zinsvorteil ist bei beiden Darlehen gleich und steht deshalb nur einmal da. */
function zinsvorteilText(f: Finanzierungsvergleich): string[] {
  const zeilen = f.zinsvorteil.flatMap(({ name, faelle }) => faelle.map((x) => [name, x.vergleich, alsText(x.jahresvorteilCent), alsText(x.wertCent), alsText(x.steuerCent)]));
  if (zeilen.length === 0) return [];
  const genau = f.zinsvorteil.every((z) => z.vorteil.genau);
  const geschenke = f.wege.find(istDarlehen)?.geschenke ?? [];
  return [
    "", ...tabelle(["Zinsvorteil beim Darlehen von", "Vergleich mit", "Vorteil im Jahr", genau ? "Wert" : "Wert höchstens", "Schenkungsteuer"], zeilen, [1, 2, 3, 4]),
    ...new Set(f.zinsvorteil.flatMap(({ vorteil, faelle }) => [vorteil.text, ...faelle.map((x) => `${x.vergleich}: ${x.grund}.`)])),
    ...geschenkeText(`Gerechnet, an ${f.kind}`, geschenke),
  ];
}

/** Schenkungsteuer je Weg. Gibt es zwei Vergleichszinsen, steht jeder in einer eigenen Zeile. */
function schenkungsteuerZeilen(f: Finanzierungsvergleich): string[][] {
  const faelle = f.zinsvorteil[0]?.faelle ?? [];
  const gerechnet = f.wege.map((w) => summe(w.geschenke.map((g) => g.steuerCent)));
  if (faelle.length < 2) return [["Schenkungsteuer", ...gerechnet.map(alsText)]];
  return faelle.map((fall, i) => [
    `Schenkungsteuer, ${i === 0 ? "gesetzlicher Zins" : "dein Vergleichszins"} ${fall.vergleich}`,
    ...f.wege.map((w, j) => alsText(istDarlehen(w) ? summe(f.zinsvorteil.map((z) => z.faelle[i]!.steuerCent)) : gerechnet[j]!)),
  ]);
}

export function finanzierungsvergleichText(f: Finanzierungsvergleich): string {
  const spalte = (wert: (w: Finanzierungsweg) => string): string[] => f.wege.map(wert);
  const betraege = (wert: (w: Finanzierungsweg) => number): string[] => spalte((w) => alsText(wert(w)));
  const rechts = f.wege.map((_, i) => i + 1);
  const darlehen = f.wege.some(istDarlehen);
  const schenkungsteuer = schenkungsteuerZeilen(f);
  const gemeinsam = gemeinsamText(f.wege);
  return [
    `Geld von den Eltern für die Holding: ${f.name}`,
    `${f.eltern.map((e) => `${e.name} ${alsText(e.betragCent)}`).join(", ")}. Auszahlung ${tagAlsText(f.auszahlung)}, verglichen bis ${tagAlsText(f.ende)}`,
    ...f.nichtGerechnet.map((n) => `Nicht gerechnet: ${n.titel}. ${n.grund}`),
    "", ...tabelle(["", ...spalte((w) => w.titel)], [
      ...(darlehen ? [
        ["Zinsen an die Eltern", ...betraege((w) => summe(w.eltern.map((e) => e.zinsenCent)))],
        ["Zinsen, die die Holding zahlt", ...betraege((w) => w.holding?.zinsenCent ?? 0)],
        ["Steuer der Eltern auf Zinsen", ...betraege((w) => summe(w.eltern.map((e) => e.steuerCent)))],
        ["Steuer des Kindes auf Zinsen", ...betraege((w) => w.kindzinsen?.steuerCent ?? 0)],
      ] : []),
      ...schenkungsteuer,
      ...(darlehen ? [["Steuer, die die Holding spart", ...betraege((w) => w.holding?.ersparnisCent ?? 0)]] : []),
      ["Anzeige beim Finanzamt bis", ...spalte((w) => (w.geschenke[0]?.anzeigeBis ? tagAlsText(w.geschenke[0].anzeigeBis) : "keine"))],
    ], rechts),
    "", ...tabelle([`Mehr oder weniger als vorher, am ${tagAlsText(f.ende)}`, ...spalte((w) => w.titel)], [
      ["Eltern", ...spalte((w) => mitVorzeichen(w.veraenderung.elternCent))],
      ["Kind, ohne Holding", ...spalte((w) => mitVorzeichen(w.veraenderung.kindCent))],
      ["Holding", ...spalte((w) => mitVorzeichen(w.veraenderung.holdingCent))],
      ["Alle zusammen", ...spalte((w) => mitVorzeichen(w.veraenderung.zusammenCent))],
    ], rechts),
    darlehen ? "Ein Darlehen ist dann zurückgezahlt. Bei einer Schenkung bleibt das Geld in der Holding." : "Das Geld bleibt in der Holding.",
    ...(schenkungsteuer.length > 1 ? ["Beim Darlehen zählt hier die höhere Schenkungsteuer der beiden Zeilen oben. Welche gilt, entscheidet das Finanzamt."] : []),
    ...zinsvorteilText(f),
    ...(darlehen ? ["", ...tabelle(["Darlehen der Eltern, Plan", "Zinsen", "Tilgung", "Offen am Jahresende"], f.plan.map((j) => [String(j.jahr), alsText(j.zinsenCent), alsText(j.tilgungCent), alsText(j.offenCent)]), [1, 2, 3])] : []),
    ...gemeinsam.zeilen,
    ...f.wege.flatMap((w, i) => wegText(w, i + 1, gemeinsam.texte)),
    ...liste("Außerhalb der Steuer, nur als Hinweis:", f.ausserhalbSteuer),
    ...liste("Annahmen:", f.annahmen), ...liste("Hinweise:", f.hinweise),
    ...nichtUnterstuetzt(f.nichtUnterstuetzt),
    "", "Jeden Rechenschritt und die Links zu allen Quellen zeigt derselbe Befehl mit --json.",
    ...SCHLUSS, "",
  ].join("\n");
}
