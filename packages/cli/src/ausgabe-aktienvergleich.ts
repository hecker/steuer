import { type Aktienvergleich, alsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

export function aktienvergleichText(a: Aktienvergleich): string {
  const { privat: p, holding: h } = a;
  const abstand = h.privatAusgeschuettetCent - p.nachVerkaufCent;
  return [
    `Aktien privat oder in der Holding, ${a.von} bis ${a.bis}: ${a.name}`,
    "", "Rechnung mit Annahmen, keine Empfehlung.", "",
    ...tabelle(["", "Privat", "Holding"], [
      ["Eigenes Geld eingezahlt", alsText(a.eingezahltCent), alsText(a.eingezahltCent)],
      ["Kosten der Holding", "", alsText(h.kostenCent)],
      ["Steuern bis zum Verkauf", alsText(p.steuernCent), alsText(h.steuernCent)],
      ["Nach dem Verkauf, bleibt in der Holding", "", alsText(h.bleibtInHoldingCent)],
      ["Steuer auf die Ausschüttung", "", alsText(h.steuerAusschuettungCent)],
      ["Am Ende privat auf dem Konto", alsText(p.nachVerkaufCent), alsText(h.privatAusgeschuettetCent)],
    ], [1, 2]),
    "",
    abstand === 0 ? "Mit diesen Annahmen kommt privat gleich viel heraus." : `Mit diesen Annahmen bringt ${abstand > 0 ? "die Holding" : "der private Weg"} ${alsText(Math.abs(abstand))} mehr, wenn am Ende alles privat ankommt.`,
    "", "Verlauf, das letzte Jahr mit Verkauf:",
    ...tabelle(["Jahr", "KSt-Satz", "Privat: Steuer", "Wert am Ende", "Holding: Steuern", "Kosten", "Nachgelegt", "Wert am Ende"], a.verlauf.map((v) => [
      String(v.jahr), `${v.koerperschaftsteuersatz} %`, alsText(v.privat.steuerCent), alsText(v.privat.wertEndeCent),
      alsText(v.holding.koerperschaftsteuerCent + v.holding.solidaritaetszuschlagCent + v.holding.gewerbesteuerCent), alsText(v.holding.kostenCent), alsText(v.holding.nachgelegtCent), alsText(v.holding.wertEndeCent),
    ]), [1, 2, 3, 4, 5, 6, 7]),
    ...liste("Annahmen:", a.annahmen),
    ...liste("Hinweise:", a.hinweise),
    ...liste("Quellen:", a.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(a.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
