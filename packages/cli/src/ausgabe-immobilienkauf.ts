import { type Immobilienkaufergebnis, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const prozent = (satz: number): string => `${String(satz).replace(".", ",")} %`;
const mitVorzeichen = (cent: number): string => (cent > 0 ? `+${alsText(cent)}` : alsText(cent));

export function immobilienkaufText(e: Immobilienkaufergebnis): string {
  const { grunderwerbsteuer: g, finanzierung: f, vermietung: v, selbstnutzung: s } = e;
  const kosten: [string, number][] = [
    ["Kaufpreis mit Inventar und übernommenen Leistungen", e.bedarfCent - e.kaufnebenkostenCent - (e.grundschuld?.summeCent ?? 0) - e.weitereKostenCent],
    [`Grunderwerbsteuer ${e.bundesland}, ${prozent(g.satzProzent)}`, g.summeCent],
    ["Notar für den Kauf", e.notar.summeCent],
    ["Grundbuch für den Kauf", e.grundbuch.summeCent],
    ["Makler, eigene Angabe", e.maklerCent],
    ["Notar und Grundbuch für die Grundschuld", e.grundschuld?.summeCent ?? 0],
    ["Weitere Kosten, eigene Angabe", e.weitereKostenCent],
  ];
  return [
    `Immobilienkauf ${tagAlsText(e.kaufvertrag)}: ${e.objekt}`,
    "", "Rechnung mit Annahmen, keine Empfehlung für Kauf, Bank oder Kredit.", "",
    ...tabelle(["Was du brauchst", ""], [...kosten.filter(([, cent]) => cent > 0), ["Zusammen", e.bedarfCent] as const].map(([t, cent]) => [t, alsText(cent)]), [1]),
    "",
    `Eigenes Geld, Geschenke und Darlehen der Familie ${alsText(f.eigenmittelCent)}, Kredite ${alsText(f.krediteCent)}.`,
    f.luecke > 0 ? `Es fehlen noch ${alsText(f.luecke)}.` : f.luecke < 0 ? `Das sind ${alsText(-f.luecke)} mehr als nötig.` : "Das passt genau.",
    ...(g.faellig ? [`Grunderwerbsteuer zahlen bis: ${tagAlsText(g.faellig)}`] : []),
    ...e.kredite.flatMap((p) => [
      "", `Kredit „${p.name}“: ${alsText(p.betragCent)}, Rate ${alsText(p.rateCent)} im Monat`,
      ...tabelle(["Jahr", "Zinsen", "Tilgung", "Sondertilgung", "Restschuld"], [
        ...p.jahre.map((j) => [String(j.jahr), ...[j.zinsenCent, j.tilgungCent, j.sondertilgungCent, j.restCent].map(alsText)]),
        ["Summe", alsText(p.zinsenCent), alsText(p.tilgungCent), alsText(p.sondertilgungCent), ""],
      ], [1, 2, 3, 4]),
      p.abbezahltAm ? `Abbezahlt am ${tagAlsText(p.abbezahltAm)}.` : `Restschuld am Ende der Zinsbindung (${tagAlsText(p.zinsbindungBis)}): ${alsText(p.restschuldCent)}`,
    ]),
    ...(v ? [
      "", `Vermietung: Abschreibung ${v.abschreibung.methode}, ${prozent(v.abschreibung.satzProzent)}`,
      `Anschaffungskosten ${alsText(v.anschaffungskosten.gesamtCent)}, davon Gebäude ${alsText(v.anschaffungskosten.gebaeudeCent)} und Boden ${alsText(v.anschaffungskosten.bodenCent)}`, "",
      ...tabelle(["Jahr", "Miete", "Zinsen", "Abschreibung", "Andere Kosten", "Ergebnis", ...(v.tarifjahr ? ["Steuer"] : [])], v.jahre.map((j) => [
        String(j.jahr), ...[j.mieteCent, j.zinsenCent, j.abschreibungCent, j.andereKostenCent, j.ueberschussCent].map(alsText), ...(j.steuerCent === null ? [] : [mitVorzeichen(j.steuerCent)]),
      ]), [1, 2, 3, 4, 5, 6]),
      ...(v.tarifjahr ? ["Steuer: Plus heißt mehr Steuer, Minus heißt weniger Steuer."] : []),
      ...(v.zuordnung ? [
        "", "Zinsen für die vermietete Wohnung in der ganzen Zinsbindung:",
        ...tabelle(["", ""], [["So wie in der Datei bezahlt", alsText(v.zuordnung.gerechnetCent)], ["Alles in einer Summe bezahlt, nach Fläche verteilt", alsText(v.zuordnung.nachFlaecheCent)]], [1]).slice(1),
        `Der vermieteten Wohnung sind ${alsText(v.zuordnung.zugeordneteKrediteCent)} Kredit zugeordnet. Sie kostet ${alsText(v.zuordnung.hoechsterKreditVermietetCent)}.`,
      ] : []),
      "", "Für die Vermietungsdatei (docs/vermietungsdatei.md):",
      JSON.stringify({ ...(v.fuerVermietungsdatei.wohnflaeche ? { wohnflaeche: v.fuerVermietungsdatei.wohnflaeche } : {}), gebaeude: v.fuerVermietungsdatei.gebaeude, ausgaben: v.fuerVermietungsdatei.ausgaben }, null, 2),
    ] : []),
    ...(s ? [
      ...liste("Selbst bewohnt, das lässt sich nicht absetzen:", s.nichtAbsetzbar),
      ...liste("Das senkt die Steuer direkt:", [
        ...(s.handwerker ? [`Handwerker ${s.handwerker.jahr}: bis zu ${alsText(s.handwerker.ermaessigungCent)}`] : []),
        ...(s.sanierung ? [`Energetische Sanierung „${s.sanierung.text}“: ${s.sanierung.jahre.map((j) => `${j.jahr} ${alsText(j.ermaessigungCent)}`).join(", ")}, zusammen ${alsText(s.sanierung.summeCent)}`] : []),
      ]),
    ] : []),
    ...liste("Rechenweg:", e.rechenweg),
    ...liste("Annahmen:", e.annahmen),
    ...liste("Hinweise:", e.hinweise),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
