import { ABZUEGE, type Abzug, type Ferienwohnungsvergleich, type Fewovergleichsweg, type Wegzahlen, alsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function ferienwohnungsvergleichText(v: Ferienwohnungsvergleich): string {
  const spalten = ["", ...v.wege.map((w) => w.name)];
  const rechts = [1, 2, 3, 4];
  const zeile = (titel: string, wert: (z: Wegzahlen, w: Fewovergleichsweg) => string): string[] => [titel, ...v.wege.map((w) => (w.zahlen ? wert(w.zahlen, w) : "–"))];
  const cent = (titel: string, wert: (z: Wegzahlen) => number): string[] => zeile(titel, (z) => alsText(wert(z)));
  const posten = (Object.keys(ABZUEGE) as Abzug[]).filter((a) => v.wege.some((w) => w.zahlen && w.zahlen.abzuege[a] !== 0));
  const nichtGerechnet = v.wege.filter((w) => w.gehtNicht);
  const mitKuerzung = v.wege.filter((w) => w.mitKuerzung);
  return [
    `Ferienwohnung privat oder über eine Firma, ${v.von} bis ${v.bis}: ${v.name}`,
    v.ausgangslage === "kauf" ? "Ausgangslage: Die Wohnung wird jetzt gekauft." : "Ausgangslage: Die Wohnung gehört euch schon.",
    v.einordnung === "gewerbe" ? "Gerechnet als Gewerbe, wie angegeben." : "Gerechnet als private Vermietung, kein Gewerbe.",
    "", v.hinweise[0]!, "", ...v.ergebnis, "",
    "Was übrig bleibt:",
    ...tabelle(spalten, [
      cent("Eigenes Geld und Wert der Wohnung ohne Kredit", (z) => z.eingezahltCent),
      cent("  davon später nachgelegt", (z) => z.nachgelegtCent),
      cent("Dazu privat gezahlt*", (z) => z.privatGezahltCent),
      cent("Am Ende auf euren Konten, mit Auszahlungen davor", (z) => z.amEndeCent),
      cent("Plus: am Ende minus alles Gezahlte", (z) => z.plusCent),
      ["  mehr oder weniger als privat", ...v.wege.map((w) => (w.weg === "privat" || w.mehrAlsPrivatCent === null ? "–" : alsText(w.mehrAlsPrivatCent)))],
    ], rechts),
    "* Steuer auf den Wechsel in die Firma, Kosten für den alten Kredit und Miete an die eigene Firma.",
    ...nichtGerechnet.flatMap((w) => ["", `${w.name} ist nicht gerechnet: ${w.gehtNicht}`]),
    "", "Woher der Unterschied kommt:",
    ...tabelle(spalten, [
      ["Gemeinsamer Ertrag vor allen Abzügen", ...v.wege.map((w) => (w.zahlen ? alsText(v.gemeinsamerErtragCent) : "–"))],
      ...posten.map((a) => cent(`− ${ABZUEGE[a]}`, (z) => z.abzuege[a])),
      cent("  Plus", (z) => z.plusCent),
    ], rechts),
    "Steht vor Steuern ein Minus, spart die Vermietung Steuern auf andere Einkünfte. Beim Runden kann ein Cent je Jahr fehlen.",
    "", "Dazu im Einzelnen:",
    ...tabelle(spalten, [
      cent("Gewinn oder Überschuss im ersten Jahr", (z) => z.gewinnErstesJahrCent),
      zeile("Abschreibung des Gebäudes im Jahr", (z) => `${String(z.abschreibungssatz).replace(".", ",")} %`),
      cent("Grunderwerbsteuer", (z) => z.grunderwerbsteuerCent),
      cent("Gewerbesteuer, alle Jahre", (z) => z.gewerbesteuerCent),
      cent("Gewinn aus dem Verkauf für die Steuer", (z) => z.verkaufsgewinnCent),
      zeile("  steuerpflichtig", (z) => (z.verkauf.steuerpflichtig ? "ja" : "nein, über zehn Jahre")),
    ], rechts),
    `Angenommener Verkaufspreis ${v.bis}: ${alsText(v.verkaufspreisCent)}, Wert zu Beginn: ${alsText(v.startwertCent)}.`,
    ...(mitKuerzung.length > 0 ? [
      "", "Offen: Bekommt die Firma die erweiterte Kürzung (weniger Gewerbesteuer auf Mieten, § 9 Nr. 1 Satz 2 GewStG)? Oben ist ohne gerechnet. Mit Kürzung wäre es:",
      ...tabelle(["", "Gewerbesteuer", "Plus", "mehr oder weniger als privat"], mitKuerzung.map((w) => [
        `${w.name}${w.mitKuerzung!.kuerzung === "ohne-verkaufsjahr" ? ", Kürzung nicht im Verkaufsjahr" : ""}`, alsText(w.mitKuerzung!.gewerbesteuerCent), alsText(w.mitKuerzung!.plusCent), w.mitKuerzung!.mehrAlsPrivatCent === null ? "–" : alsText(w.mitKuerzung!.mehrAlsPrivatCent),
      ]), [1, 2, 3]),
    ] : []),
    ...liste("Keine erweiterte Kürzung bei der Gewerbesteuer, weil:", v.kuerzungAusgefallen),
    "", "Kippgrenze: Ab wann lässt ein anderer Weg mehr übrig als privat? Alles andere bleibt wie angegeben.",
    ...(v.kippgrenzen.length === 0 ? ["Nicht berechnet, weil sich kein Weg mit dem privaten vergleichen lässt."] : v.kippgrenzen.flatMap((k) => [`${k.name}:`, ...k.text.map((t) => `  - ${t}`)])),
    ...liste("Annahmen:", v.annahmen),
    ...liste("Hinweise:", v.hinweise.slice(1)),
    ...liste("Geplante Gesetze:", v.geplant),
    ...liste("Offen:", v.offen),
    "", `Quellen, mit Links in der Ausgabe von --json: ${v.quellen.map((q) => q.titel).join("; ")}.`,
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
