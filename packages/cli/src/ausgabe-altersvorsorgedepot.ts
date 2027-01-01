import { type Altersvorsorgevergleich, alsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function altersvorsorgedepotText(a: Altersvorsorgevergleich): string {
  const { vorsorge: v, normal: n } = a;
  const abstand = v.nettoCent - n.nettoCent;
  return [
    `Altersvorsorgedepot oder normales Depot, Sparen ab ${a.von}, Auszahlung ${a.auszahlungVon} bis ${a.auszahlungBis}: ${a.name}`,
    "", "Rechnung mit Annahmen, keine Empfehlung und kein Versprechen.", "",
    ...tabelle(["", "Altersvorsorgedepot", "Normales Depot"], [
      ["Eigene Beiträge", alsText(a.beitraegeCent), alsText(a.beitraegeCent)],
      ["Zulagen vom Staat", alsText(a.zulagenCent), ""],
      ["Zusätzliche Steuererstattung", alsText(a.steuervorteilCent), ""],
      [`Kapital zu Beginn ${a.auszahlungVon}`, alsText(v.kapitalCent), alsText(n.kapitalCent)],
      ["Dazu Depot aus der Steuererstattung", alsText(v.depotAusSteuervorteilCent), ""],
      ["Steuern auf die Auszahlung", alsText(v.steuernCent), alsText(n.steuernCent)],
      ["Ausgezahlt nach Steuern", alsText(v.nettoCent), alsText(n.nettoCent)],
    ], [1, 2]),
    "",
    abstand === 0 ? "Mit diesen Annahmen kommt auf beiden Wegen gleich viel heraus." : `Mit diesen Annahmen bringt das ${abstand > 0 ? "Altersvorsorgedepot" : "normale Depot"} ${alsText(Math.abs(abstand))} mehr.`,
    "", "Sparen:",
    ...tabelle(["Jahr", "Beitrag", "Grundzulage", "Bonus", "Kinderzulage", "Steuererstattung", "Vorsorgedepot", "Normales Depot"], a.ansparen.map((j) => [
      String(j.jahr), ...[j.beitragCent, j.grundzulageCent, j.bonusCent, j.kinderzulageCent, j.steuervorteilCent, j.vorsorgedepotCent, j.normalesDepotCent].map(alsText),
    ]), [1, 2, 3, 4, 5, 6, 7]),
    "", "Auszahlung je Jahr:",
    ...tabelle(["Jahr", "Vorsorgedepot", "Aus Erstattung", "Steuer", "Bleibt", "Normales Depot", "Steuer", "Bleibt"], a.auszahlung.map((j) => [
      String(j.jahr), ...[j.vorsorge.auszahlungCent, j.vorsorge.ausSteuervorteilCent, j.vorsorge.steuerCent, j.vorsorge.nettoCent, j.normal.auszahlungCent, j.normal.steuerCent, j.normal.nettoCent].map(alsText),
    ]), [1, 2, 3, 4, 5, 6, 7]),
    ...liste("Annahmen:", a.annahmen),
    ...liste("Hinweise:", a.hinweise),
    ...liste("Quellen:", a.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
