import { type Immobilienfirmenweg, type Immobilienvergleich, KUERZUNGEN, type Kuerzung, alsText, tagAlsText } from "@steuern/rechenkern";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const KUERZUNG_TEXT: Record<Kuerzung, string> = { immer: "Kürzung jedes Jahr", "ohne-verkaufsjahr": "Kürzung, aber nicht im Verkaufsjahr", keine: "Keine Kürzung" };

export function immobilienvergleichText(v: Immobilienvergleich): string {
  const { privat: p, holding: h, eigeneGmbh: g, kauf: k, eigennutzung: e } = v;
  const zeile = (titel: string, privat: string, wert: (w: Immobilienfirmenweg) => string): string[] => [titel, privat, wert(h), wert(g)];
  const steuern = (j: { koerperschaftsteuerCent: number; solidaritaetszuschlagCent: number; gewerbesteuerCent: number }): string => alsText(j.koerperschaftsteuerCent + j.solidaritaetszuschlagCent + j.gewerbesteuerCent);
  return [
    `Vermietete Immobilie privat oder in einer Firma, ${v.von} bis ${v.bis}: ${v.name}`,
    "", "Rechnung mit Annahmen, keine Empfehlung und keine Prognose.", "",
    "Kauf, auf allen Wegen gleich:",
    ...tabelle(["", "Betrag"], [
      ["Kaufpreis", alsText(k.kaufpreisCent)], ["Notar, Grundbuch, Makler", alsText(k.nebenkostenCent)], ["Grunderwerbsteuer", alsText(k.grunderwerbsteuerCent)],
      ["Kredit", alsText(k.kreditCent)], ["Eigenes Geld zu Beginn", alsText(k.eigenesGeldCent)],
      [`Abschreibung: ${String(k.abschreibungssatz).replace(".", ",")} % im Jahr auf das Gebäude von`, alsText(k.gebaeudeCent)],
      [`Angenommener Verkaufspreis ${v.bis}`, alsText(v.verkauf.preisCent)], ["Kosten des Verkaufs", alsText(v.verkauf.kostenCent)],
    ], [1]),
    "", "Die drei Wege:",
    ...tabelle(["", "Privat", "Holding", "Eigene GmbH unter der Holding"], [
      zeile("Eigenes Geld eingezahlt", alsText(p.eingezahltCent), (w) => alsText(w.eingezahltCent)),
      zeile("Kosten der Firmen", "", (w) => alsText(w.firmenkostenCent)),
      zeile("Steuern vor dem Verkaufsjahr*", alsText(p.steuernLaufendCent - v.verlauf.at(-1)!.privat.steuerCent), (w) => alsText(w.steuernLaufendCent)),
      zeile("Steuern im Verkaufsjahr*", alsText(v.verlauf.at(-1)!.privat.steuerCent + p.steuerVerkaufCent), (w) => alsText(w.steuernVerkaufsjahrCent)),
      zeile("  Gewinn aus dem Verkauf", alsText(p.verkaufsgewinnCent), (w) => alsText(w.verkaufsgewinnCent)),
      zeile("  davon steuerpflichtig", p.verkaufSteuerpflichtig ? "ja, unter zehn Jahren" : "nein, über zehn Jahre", () => "immer"),
      zeile("Steuer der Holding auf die Ausschüttung der GmbH", "", (w) => (w === g ? alsText(w.steuerHoldingCent) : "")),
      zeile("Bleibt in der Firma", "", (w) => alsText(w.bleibtInFirmaCent)),
      zeile("Steuer auf die Ausschüttung an dich", "", (w) => alsText(w.steuerAusschuettungCent)),
      zeile("Am Ende privat auf dem Konto", alsText(p.amEndePrivatCent), (w) => alsText(w.amEndePrivatCent)),
      zeile("Plus gegenüber dem eingezahlten Geld", alsText(p.plusCent), (w) => alsText(w.plusCent)),
    ], [1, 2, 3]),
    "* Mit Minus: Die Vermietung spart Steuern auf deine anderen Einkünfte.",
    `Privat ist ein Verkauf sicher steuerfrei, wenn der Verkaufsvertrag ab dem ${tagAlsText(p.steuerfreiAb)} geschlossen wird.`,
    "", "Gewerbesteuer der Firma, je nachdem ob die erweiterte Kürzung gilt (§ 9 Nr. 1 Satz 2 GewStG):",
    ...tabelle(["", "Holding: Gewerbesteuer", "Am Ende privat", "GmbH: Gewerbesteuer", "Am Ende privat"], KUERZUNGEN.map((x) => [
      `${KUERZUNG_TEXT[x]}${h.kuerzung === x ? " (oben: Holding)" : ""}${g.kuerzung === x ? " (oben: GmbH)" : ""}`,
      alsText(h.jeKuerzung[x].gewerbesteuerCent), alsText(h.jeKuerzung[x].amEndePrivatCent), alsText(g.jeKuerzung[x].gewerbesteuerCent), alsText(g.jeKuerzung[x].amEndePrivatCent),
    ]), [1, 2, 3, 4]),
    ...liste("Die erweiterte Kürzung gibt es nur, wenn alles davon stimmt:", v.kuerzungBedingungen),
    "", "Später übertragen, Grunderwerbsteuer nach geltendem Recht:",
    ...tabelle(["Fall", "Steuer", "Gerechnet auf"], v.uebertragungen.map((u) => [u.fall, u.grunderwerbsteuerCent === null ? "offen" : alsText(u.grunderwerbsteuerCent), u.grundlage]), [1]),
    "Gehen weniger als 90 % der GmbH-Anteile über, fällt dafür allein keine an. Alle Übertragungen innerhalb von zehn Jahren zählen aber zusammen.",
    ...(e === null ? [] : [
      "", `Du wohnst selbst in der Wohnung deiner Firma, Folge je Jahr mit den Sätzen von ${v.von}:`,
      ...tabelle(["", "Betrag"], [
        ["Angemessene Miete, deine Angabe", alsText(e.angemesseneMieteCent)], ["Gezahlte Miete", alsText(e.gezahlteMieteCent)], ["Verdeckte Gewinnausschüttung", alsText(e.verdeckteAusschuettungCent)],
        ["Firma: Körperschaftsteuer und Solidaritätszuschlag", alsText(e.koerperschaftsteuerCent + e.solidaritaetszuschlagCent)],
        ["Firma: Gewerbesteuer", e.gewerbesteuerCent === null ? "offen" : alsText(e.gewerbesteuerCent)],
        ["Du: Steuer mit 25 % und Solidaritätszuschlag", alsText(e.steuerPrivatCent)],
      ], [1]),
      "Gerechnet für die Holding als Vermieterin, wenn sie Gewinn macht. Nicht in den drei Wegen oben enthalten.",
    ]),
    "", "Verlauf, das letzte Jahr mit Verkauf:",
    ...tabelle(["Jahr", "Miete", "Kosten", "Abschreibung", "Zinsen privat", "Steuer privat", "Zinsen Firma", "KSt-Satz", "Steuern Holding", "Steuern GmbH"], v.verlauf.map((j, i) => [
      String(j.jahr), alsText(j.mieteCent), alsText(j.kostenCent), alsText(j.abschreibungCent), alsText(j.privat.zinsenCent), alsText(j.privat.steuerCent + (i === v.verlauf.length - 1 ? p.steuerVerkaufCent : 0)),
      alsText(j.holding.zinsenCent), `${j.koerperschaftsteuersatz} %`, steuern(j.holding), steuern(j.eigeneGmbh),
    ]), [1, 2, 3, 4, 5, 6, 7, 8, 9]),
    ...liste("Annahmen:", v.annahmen),
    ...liste("Hinweise:", v.hinweise),
    ...liste("Geplante Gesetze, nicht eingerechnet:", v.geplant),
    ...liste("Offen:", v.offen),
    ...liste("Quellen:", v.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(v.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
