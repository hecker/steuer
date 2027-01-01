import { type Gewerbesteuererklaerung, alsEingabe, alsText, tagAlsText } from "@steuern/rechenkern";
import { rechnung } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function gewerbesteuerText(g: Gewerbesteuererklaerung): string {
  const { finanzierung: f, abgabe } = g;
  const offen = g.eintragungen.some((e) => e.zeile === null);
  return [
    `Gewerbesteuer ${g.jahr}: ${g.betrieb}, ${g.gemeinde}`,
    "",
    `Voraussichtliche Gewerbesteuer: ${alsText(g.gewerbesteuerCent)}`,
    `${g.abschlussCent >= 0 ? "Noch zu zahlen" : "Zurück"}: ${alsText(Math.abs(g.abschlussCent))} (schon vorausgezahlt: ${alsText(g.vorauszahlungenCent)})`,
    "",
    ...(abgabe.pflicht ? [`Erklärung abgeben: ja, bis ${tagAlsText(abgabe.frist)} (ohne Steuerberatung)`, ...abgabe.gruende.map((x) => `- ${x}`)] : ["Erklärung abgeben: nach deinen Angaben keine Pflicht", `Für eine freiwillige Erklärung oder auf Verlangen: möglichst bis ${tagAlsText(abgabe.frist)}`]),
    ...(f.posten.length > 0 ? ["", ...tabelle(["Zinsen, Mieten, Lizenzen", "Betrag", "Anteil", "Zählt"], f.posten.map((p) => [p.text, alsText(p.betragCent), `${p.anteilProzent} %`, alsText(p.zaehltCent)]), [1, 2, 3]),
      `Zusammen ${alsText(f.summeCent)}, frei sind ${alsText(f.freibetragCent)}. ${g.hinzurechnungCent > 0 ? "Vom Rest zählt ein Viertel." : "Es kommt nichts hinzu."}`] : []),
    ...rechnung("So wird gerechnet", [
      ...(g.gbr ? [
        ["Gewinn laut EÜR", g.gewinnEuerCent],
        ["Vergütungen an Beteiligte", g.gbr.verguetungenCent],
        ["Eigene Kosten der Beteiligten", -g.gbr.eigeneKostenCent],
        ["Abrunden auf volle Euro", g.gewinnCent - (g.gewinnEuerCent + g.gbr.verguetungenCent - g.gbr.eigeneKostenCent)],
      ] as [string, number][] : [["Gewinn laut EÜR, in vollen Euro", g.gewinnCent] as [string, number]]),
      ["Hinzurechnung für Zinsen, Mieten, Lizenzen", g.hinzurechnungCent],
      ["Kürzung für Spenden", -g.spendenCent],
      ["Verlust aus Vorjahren", -g.verlustabzugCent],
    ], [
      ["Gewerbeertrag, auf volle 100 € abgerundet", g.gewerbeertragCent],
      ["Freibetrag", 0 - g.freibetragCent],
      ["Messbetrag, auf volle Euro abgerundet", g.messbetragCent],
      [`Gewerbesteuer: Messbetrag × ${g.hebesatz} %`, g.gewerbesteuerCent],
    ]),
    ...(g.verlustvortragJahresendeCent > 0 ? ["", `Verlust für spätere Jahre: ${alsText(g.verlustvortragJahresendeCent)}`] : []),
    "",
    ...tabelle(["Vordruck", "Zeile", "Was", "Eintragen"], g.eintragungen.map((e) => [e.vordruck, e.zeile ?? "offen", e.was, alsEingabe(e.betragCent)]), [3]),
    ...(offen ? ["„offen“: Die Zeile haben wir nicht an einer amtlichen Quelle geprüft. Such in „Mein ELSTER“ nach der Bezeichnung und lies dort, ob der volle Betrag gefragt ist."] : []),
    ...liste("Hinweise:", g.hinweise),
    ...liste("Quellen:", g.quellen.map((x) => `${x.titel}: ${x.url}`)),
    ...nichtUnterstuetzt(g.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
