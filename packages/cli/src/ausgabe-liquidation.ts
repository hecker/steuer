import { type Liquidationsbilanz, type Liquidationsergebnis, type Steuerfolge, alsText, tagAlsText } from "@steuern/rechenkern";
import { rechnung } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const BILANZ: Record<Liquidationsbilanz["art"], string> = { eroeffnung: "Eröffnungsbilanz zum", abschluss: "Jahresabschluss zum", schluss: "Schlussbilanz vor der Verteilung zum" };

function bilanz(b: Liquidationsbilanz): string[] {
  const seite = (titel: string, posten: Liquidationsbilanz["aktiva"]): string[] => rechnung(titel, posten.map((p) => [p.text, p.betragCent]), [["Summe", b.bilanzsummeCent]]);
  return [
    "", `${BILANZ[b.art]} ${tagAlsText(b.stichtag)}`, ...seite("Vermögen", b.aktiva), ...seite("Eigenkapital und Schulden", b.passiva),
    ...(b.ergebnis ? rechnung("Ergebnis seit der vorigen Bilanz", [["Vor Steuern", b.ergebnis.vorSteuernCent], ["Steuern auf den Gewinn", -b.ergebnis.steuernCent]], [["Nach Steuern", b.ergebnis.nachSteuernCent]]) : []),
  ];
}

const offen = (cent: number | null): string => (cent === null ? "nicht gerechnet" : alsText(cent));

function gesellschafter(g: Steuerfolge): string[] {
  const zeilen = [
    ["Bekommt", alsText(g.bekommtCent)],
    ["- davon Kapitalertrag", alsText(g.kapitalertragCent)],
    ["- davon Rückzahlung von Einlagen", alsText(g.rueckzahlungCent)],
    ["Kapitalertragsteuer, behält die GmbH ein", offen(g.kapitalertragsteuerCent)],
    ["Soli darauf", offen(g.solidaritaetszuschlagCent)],
    ["Überweisung", offen(g.ueberweisungCent)],
    [g.art === "mensch" ? "Anschaffungskosten der Anteile" : "Buchwert der Beteiligung", alsText(g.anschaffungskostenCent)],
    [g.gewinnCent < 0 ? "Verlust aus der Rückzahlung" : "Gewinn aus der Rückzahlung", alsText(g.gewinnCent)],
    ...(g.art === "mensch" ? [
      ...(g.freibetragCent > 0 ? [["Freibetrag", alsText(g.freibetragCent)]] : []),
      ["Davon zählt mit deinem persönlichen Steuersatz", offen(g.persoenlichZuVersteuernCent)],
    ] : []),
    ...(g.holding ? [
      ["Davon und vom Kapitalertrag zu versteuern (5 %)", alsText(g.holding.zuVersteuernCent)],
      [`Körperschaftsteuer ${g.holding.satz} %`, alsText(g.holding.koerperschaftsteuerCent)], ["Soli", alsText(g.holding.solidaritaetszuschlagCent)], ["Gewerbesteuer", alsText(g.holding.gewerbesteuerCent)],
      ["Steuer der Gesellschafterin zusammen", alsText(g.holding.summeCent)],
    ] : []),
  ];
  return ["", ...tabelle([g.name, ""], zeilen, [1])];
}

export function liquidationText(l: Liquidationsergebnis): string {
  const { gewinn, steuern, auskehrung, sperrjahr } = l;
  return [
    `Liquidation: ${l.firma}${l.geplant ? " (Plan)" : ""}`,
    ...l.gesellschafter.flatMap((g) => (g.sperrfrist ? ["", g.sperrfrist.text] : [])),
    "",
    `Verteilen ist erlaubt ab: ${tagAlsText(sperrjahr.fruehestens)}${sperrjahr.keinWerktag ? `, sicherer ab ${tagAlsText(sperrjahr.sicherAb)}` : ""}, wenn alle Schulden bezahlt sind`,
    `Steuern der GmbH auf die Liquidation: ${alsText(steuern.summeCent)}`,
    `Zu verteilen am ${tagAlsText(l.verteilung)}: ${alsText(auskehrung.gesamtCent)}`,
    "", "Termine:", ...l.termine.map((t) => `- ${tagAlsText(t.am)}: ${t.text} (${t.quelle.text})`),
    ...l.bilanzen.flatMap(bilanz),
    ...rechnung("Gewinn der Liquidation für die Steuer (§ 11 KStG)", [
      ["Vermögen am Ende, vor diesen Steuern", gewinn.endvermoegenCent], ["Vermögen im letzten Abschluss vor der Auflösung", -gewinn.anfangsvermoegenCent],
      ["Erträge, die nicht zählen", -gewinn.steuerfreieErtraegeCent], ["Kosten, die nicht zählen", gewinn.nichtAbziehbarCent],
    ], [["Gewinn", gewinn.gewinnCent]]),
    ...rechnung("Körperschaftsteuer", [["Verlustvortrag", -steuern.verlustabzugKoerperschaftsteuerCent]], [
      ["Zu versteuern", steuern.zuVersteuernCent], [`Körperschaftsteuer ${steuern.satz} %`, steuern.koerperschaftsteuerCent], ["Soli", steuern.solidaritaetszuschlagCent],
    ]),
    "", ...tabelle(["Gewerbesteuer", "Monate", "Gewerbeertrag", "Messbetrag", "Hebesatz", "Steuer"], steuern.gewerbesteuer.map((g) => [String(g.jahr), String(g.monate), alsText(g.ertragCent), alsText(g.messbetragCent), `${g.hebesatz} %`, alsText(g.gewerbesteuerCent)]), [1, 2, 3, 4, 5]),
    ...(steuern.verlustabzugGewerbesteuerCent > 0 ? [`Vom Gewinn ist ein Verlustvortrag von ${alsText(steuern.verlustabzugGewerbesteuerCent)} abgezogen.`] : []),
    ...rechnung("Steuern der GmbH", [["Zusammen", steuern.summeCent], ["Schon vorausgezahlt", -steuern.vorauszahlungenCent]], [["Noch zu zahlen", steuern.nochZuZahlenCent]]),
    ...rechnung("Verteilung", [["Kapitalertrag", auskehrung.kapitalertragCent], ["Aus dem Einlagekonto", auskehrung.ausEinlagekontoCent], ["Stammkapital", auskehrung.ausStammkapitalCent]], [["Zusammen", auskehrung.gesamtCent]]),
    ...l.gesellschafter.flatMap(gesellschafter),
    "", "Drei Wege nebeneinander. Das sind Folgen, keine Empfehlung:",
    ...l.wege.flatMap((w) => [...liste(`${w.titel}:`, w.folgen), `  Quellen: ${w.quellen.map((q) => q.text).join("; ")}`]),
    ...liste("Hinweise:", l.hinweise.filter((h) => !l.gesellschafter.some((g) => g.sperrfrist?.text === h))),
    ...liste("Offen, nicht amtlich geklärt:", l.offen),
    ...liste("Quellen:", l.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(l.nichtUnterstuetzt),
    ...SCHLUSS, "",
  ].join("\n");
}
