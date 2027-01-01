import { type Ausnahme, type Bedingung, type Immobilienverkaufsergebnis, type Objektergebnis, type Verkaufsrechnung, alsText, tagAlsText } from "@steuern/rechenkern";
import { rechnung } from "./ausgabe-holding.ts";
import { SCHLUSS, liste, nichtUnterstuetzt, tabelle } from "./ausgabe.ts";

const GRUND: Record<Ausnahme, string> = {
  "immer-selbst": "frei, immer selbst bewohnt",
  "drei-jahre": "frei, im Jahr des Verkaufs oder Auszugs und in den zwei Jahren davor selbst bewohnt",
  scheidung: "frei, bis zur Trennung selbst bewohnt und wegen Scheidung verkauft",
};
const BEDINGUNG: Record<Exclude<Bedingung, "jahr">, string> = {
  bewohnt: "du bis zur Übergabe dort wohnst",
  leer: "es bis zur Übergabe leer bleibt und du nachweisen kannst, dass du verkaufen willst",
  scheidung: "der Verkauf Teil oder Folge der Scheidungsvereinbarung oder des Scheidungsverfahrens ist",
};
const STAND: Record<Verkaufsrechnung["stand"], string> = {
  "frist-vorbei": "steuerfrei, die zehn Jahre sind vorbei",
  "selbst-bewohnt": "steuerfrei wegen eigener Nutzung",
  steuerpflichtig: "zählt zu den privaten Verkäufen",
  teilweise: "zum Teil steuerfrei, zum Teil nicht",
};
const flaeche = (hundertstel: number): string => `${Math.trunc(hundertstel / 100)},${String(hundertstel % 100).padStart(2, "0")} m²`;

function objekt(o: Objektergebnis): string[] {
  const { frist: f, freiDurchNutzung: n, verkauf: v } = o;
  const geteilt = o.anteil.zaehler < o.anteil.nenner;
  const zeilen = [
    "", `${o.objekt}${geteilt ? `, dein Anteil ${o.anteil.zaehler}/${o.anteil.nenner}` : ""}`,
    `Die zehn Jahre laufen seit ${tagAlsText(o.fristbeginn)} und enden am ${tagAlsText(f.endet)}.`,
    `Nach zehn Jahren, erster steuerfreier Tag für den Kaufvertrag: ${tagAlsText(f.sicherAb)}${f.sicherAb === f.freiAb ? "" : `. Das Ende fällt auf ein Wochenende oder einen Feiertag. Nach dem Kalender wäre es der ${tagAlsText(f.freiAb)}, das ist aber nicht amtlich belegt`}.`,
    ...(n === null ? [] : [`Frei durch eigene Nutzung: schon ab ${tagAlsText(n.ab)}, wenn ${n.bedingungen.filter((b) => b !== "jahr").map((b) => BEDINGUNG[b]).concat(n.bis === null ? [] : [`Vertrag und Übergabe spätestens am ${tagAlsText(n.bis)} sind`]).join(" und ")}.`]),
  ];
  if (v === null) return [...zeilen, "Noch kein Verkauf eingetragen."];
  zeilen.push(`Verkauf am ${tagAlsText(v.vertragAm)}${v.geplant ? " (geplant)" : ""}: ${STAND[v.stand]}.`);
  if (v.teile.length > 0) zeilen.push(...tabelle(["Teil", "Fläche", ""], v.teile.map((t) => [t.name, flaeche(t.flaeche), t.frei === null ? "nicht frei" : GRUND[t.frei]]), [1]));
  if (v.stand !== "steuerpflichtig" && v.stand !== "teilweise") return zeilen;
  const zusatz = [...(v.stand === "teilweise" ? [`nur der Teil, der nicht frei ist: ${flaeche(v.flaeche.zaehler)} von ${flaeche(v.flaeche.nenner)}`] : []), ...(geteilt ? ["nur dein Anteil"] : [])];
  return [...zeilen, ...rechnung(`Gewinn oder Verlust${zusatz.length > 0 ? ` (${zusatz.join(", ")})` : ""}`, [
    ["Verkaufspreis", v.preisCent], ["Kauf, Nebenkosten und Bau", -v.anschaffungskostenCent], ["Abschreibung, schon abgezogen", v.abschreibungCent], ["Kosten des Verkaufs", -v.werbungskostenCent],
  ], [[v.gewinnCent < 0 ? "Verlust" : "Gewinn", v.gewinnCent]])];
}

function zusammen({ veraeusserungen: t, objekte }: Immobilienverkaufsergebnis): string[] {
  if (!objekte.some((o) => o.verkauf?.stand === "steuerpflichtig" || o.verkauf?.stand === "teilweise")) return objekte.some((o) => o.verkauf) ? ["", "Aus diesen Verkäufen ist nichts zu versteuern."] : [];
  const ergebnis = t.verlustCent > 0 ? `Nichts zu versteuern, Verlust ${alsText(t.verlustCent)}.`
    : t.zuVersteuernCent > 0 ? `Zu versteuern: ${alsText(t.zuVersteuernCent)}. Die Freigrenze von ${alsText(t.freigrenzeCent)} ist erreicht, deshalb zählt alles.`
    : `Steuerfrei: Der Betrag liegt unter der Freigrenze von ${alsText(t.freigrenzeCent)}.`;
  return ["", "Alle privaten Verkäufe des Jahres (§ 23 EStG)", ...tabelle(["", ""], [["aus dieser Datei", alsText(t.ausDateiCent)], ["andere, laut Angabe", alsText(t.andereCent)], ["zusammen", alsText(t.gesamtCent)]], [1]).slice(1), ergebnis];
}

export function immobilienverkaufText(e: Immobilienverkaufsergebnis): string {
  return [
    `Immobilienverkauf privat ${e.jahr}: ${e.name}`,
    ...e.objekte.flatMap(objekt),
    ...zusammen(e),
    ...(e.formular.length === 0 ? [] : ["", ...tabelle([`Anlage SO ${e.jahr}`, "Kennzahl", "Objekt", "", "Euro"], e.formular.map((f) => [`Zeile ${f.zeile}`, f.kennzahl, f.objekt, f.text, alsText(f.wertCent)]), [4]),
      "Dazu in den Zeilen 34 bis 37: Lage, Tage der Verträge und wer wann wie viel m² genutzt hat."]),
    ...liste("Offen:", e.offeneRechtsfragen),
    ...liste("Hinweise:", e.hinweise),
    ...liste("Quellen:", e.quellen.map((q) => `${q.titel}: ${q.url}`)),
    ...nichtUnterstuetzt(e.nichtUnterstuetzt),
    ...SCHLUSS,
    "",
  ].join("\n");
}
