/** Depot in der App: von der Summe bis zur einzelnen Buchung. Die Zahlen sind in packages/rechenkern/test/depot.test.ts von Hand gerechnet. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { berechneHolding, leseHolding } from "@steuern/rechenkern";
import { type App, alleSeiten, neuerOrdner, starte, wurzel } from "./hilfe.ts";

// Testdaten werden frei verändert, auch zu ungültigen Dateien.
type Datei = any;

const beispiel = (): Datei => JSON.parse(readFileSync(join(wurzel, "beispiel/holding-depot-2026.json"), "utf8"));
const glatt = (text: string): string => text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replaceAll(" ,", ",");
const ordnerMit = (inhalt: Datei): string => {
  const o = neuerOrdner();
  writeFileSync(join(o, "h.json"), JSON.stringify(inhalt));
  return o;
};
const zeigt = async (app: App, pfad: string, ...muster: RegExp[]): Promise<string> => {
  const { status, text } = await app.seite(`/depot?datei=h.json${pfad}`);
  assert.equal(status, 200, pfad);
  for (const m of muster) assert.match(glatt(text), m, pfad);
  return text;
};

test("#180 Von der Übersicht über Wertpapier und Summe bis zu Buchung, Beleg und Konto", async (t) => {
  const o = ordnerMit(beispiel());
  mkdirSync(join(o, "belege"));
  writeFileSync(join(o, "belege/2026-10-01-verkauf.pdf"), "Erfundener Beleg");
  const app = await starte(t, o, "2027-01-10");
  assert.match((await app.seite("/datei?datei=h.json")).text, /<a href="\.\/depot\?datei=h\.json">Depot öffnen<\/a>/);
  await zeigt(app, "", /Gewinn oder Verlust 7\.191,20 €/, /Nordlicht Werke AG Aktie, Anlagevermögen Stück 150 Anschaffungskosten 15\.000,00 € Buchwert 15\.000,00 € Gewinn oder Verlust 2\.590,00 €/,
    /Bluebird Tools Inc\. .*? Buchwert 9\.000,00 € Gewinn oder Verlust -760,00 €/, /Teilfreistellung der Fonds -3\.585,04 €/, /Zusammen -1\.538,57 €/, /Angerechnet für US .*? 44,99 €/);
  await zeigt(app, "&wertpapier=Weltkorb+Aktien+ETF", /Stück 1\. Januar: 1000 600/, /Buchwert 1\. Januar: 50\.000,00 € 30\.000,00 €/, /Teilfreistellung 80 % von 4\.481,30 € -3\.585,04 €/, /Kurswert Aus der Datei 36\.600,00 €/);
  await zeigt(app, "&wertpapier=Bitcoin&summe=anschaffungskosten", /Kauf 15\.01\.2026, 0,5 Stück 40\.100,00 € Kauf 01\.07\.2026, 0,1 Stück 9\.020,00 € Verkauf 02\.11\.2026, -0,2 Stück -16\.373,33 € Bestand am 31\.12\. 32\.746,67 €/);
  await zeigt(app, "&wertpapier=Bitcoin&summe=menge", /0,5 Kauf 01\.07\.2026 0,1 Verkauf 02\.11\.2026 -0,2 Bestand am 31\.12\. 0,4/);
  const verkaeufe = await zeigt(app, "&summe=verkauf", /Nordlicht Werke AG 05\.05\.2026, -50 Stück 1\.990,00 €/, /Zusammen 9\.546,67 €/);
  const schritt = /href="\.\/depot\?datei=h\.json(&amp;wertpapier=Weltkorb\+Aktien\+ETF&amp;schritt=\d+)"/.exec(verkaeufe)?.[1]?.replaceAll("&amp;", "&");
  const buchung = await zeigt(app, schritt ?? assert.fail("kein Verweis"), /Kurswert 24\.000,00 € Gebühren -20,00 € Buchwert des verkauften Teils -20\.000,00 € Gewinn 3\.980,00 €/, /In der Datei: depot\.bewegungen Nr\. 9/, /Beim Verkauf verrechnete Vorabpauschalen -383,53 €/, /1500 an 1700/);
  assert.match(buchung, /href="\.\/beleg\?pfad=belege%2F2026-10-01-verkauf\.pdf/);
  const konto = /href="\.(\/konto\?[^"]*konto=1700)"/.exec(buchung)?.[1]?.replaceAll("&amp;", "&");
  assert.equal((await app.seite(konto ?? "")).status, 200);
});

test("#180 Jede Buchung und jede Summe im Depot ist über Verweise erreichbar", async (t) => {
  const d = beispiel();
  const seiten = [...(await alleSeiten(await starte(t, ordnerMit(d), "2027-01-10"))).keys()].filter((p) => p.startsWith("/depot?")).map((p) => new URL(p, "http://x").searchParams);
  const { depot } = berechneHolding(leseHolding(JSON.stringify(d)));
  for (const w of depot?.wertpapiere ?? []) {
    const hier = seiten.filter((s) => s.get("wertpapier") === w.name);
    assert.equal(new Set(hier.flatMap((s) => s.get("schritt") ?? [])).size, w.schritte.length, w.name);
    for (const [summe, wert] of Object.entries(w.summe)) if (wert !== 0) assert.ok(hier.some((s) => s.get("summe") === summe), `${w.name} ${summe}`);
  }
  for (const [summe, wert] of Object.entries(depot?.summe ?? {})) if (wert !== 0 && !["ergebnis", "fondsertrag"].includes(summe)) assert.ok(seiten.some((s) => s.get("summe") === summe && !s.has("wertpapier")), summe);
});

test("#180 Was es nicht gibt, ist nicht gefunden. Namen aus der Datei bleiben Text", async (t) => {
  const d = beispiel();
  const boese = '<script>alert("x")</script> & Söhne';
  for (const w of d.depot.wertpapiere) if (w.name === "Bitcoin") w.name = boese;
  for (const b of d.depot.bewegungen) if (b.wertpapier === "Bitcoin") b.wertpapier = boese;
  const o = ordnerMit(d);
  writeFileSync(join(o, "ohne.json"), readFileSync(join(wurzel, "beispiel/holding-2026.json")));
  const app = await starte(t, o, "2027-01-10");
  for (const p of ["h.json&wertpapier=Gibtesnicht", "h.json&summe=constructor", "h.json&summe=menge", "h.json&wertpapier=Nordlicht+Werke+AG&schritt=0", "h.json&wertpapier=Nordlicht+Werke+AG&schritt=99", "h.json&schritt=1", "ohne.json"]) assert.equal((await app.seite(`/depot?datei=${p}`)).status, 404, p);
  assert.doesNotMatch((await app.seite("/datei?datei=ohne.json")).text, /\/depot\?/);
  for (const [pfad, text] of await alleSeiten(app)) assert.doesNotMatch(text, /<script|<form (?![^>]*buchungen)/, pfad);
  assert.match(glatt(await zeigt(app, `&wertpapier=${encodeURIComponent(boese)}`)), /&lt;script&gt;/);
});

test("#180 Viele Käufe: Die Liste ist geteilt, die Summe steht auf der letzten Seite", async (t) => {
  const d = beispiel();
  // 150 Käufe zu 10 € ohne Gebühren, am Jahresende zum Kaufpreis
  d.depot.wertpapiere.push({ name: "Sparplan AG", art: "aktie", land: "DE", zuordnung: "umlauf", anfang: null, ende: { menge: "150", kurswert: "1500,00" } });
  for (let i = 0; i < 150; i++) d.depot.bewegungen.push({ art: "kauf", datum: "2026-03-02", wertpapier: "Sparplan AG", menge: "1", kurswert: "10,00", gebuehren: "0,00", beleg: "sparplan.pdf" });
  d.jahresende.bank = "50575,72"; // 52.075,72 − 1.500
  const app = await starte(t, ordnerMit(d), "2027-01-10");
  const eins = await zeigt(app, "&wertpapier=Sparplan+AG&summe=anschaffungskosten", /Seite 1 von 2/);
  assert.doesNotMatch(eins, /Bestand am 31\.12\./);
  await zeigt(app, "&wertpapier=Sparplan+AG&summe=anschaffungskosten&blatt=2", /Bestand am 31\.12\. 1\.500,00 €/);
});

test("#180 Schätzung, laufendes Jahr und fehlende Werte: Die App sagt es", async (t) => {
  const app = await starte(t, ordnerMit(beispiel()), "2026-11-10");
  await zeigt(app, "", /Vorläufig, das Jahr läuft noch/);
  const geschaetzt = beispiel();
  geschaetzt.depot.wertpapiere[0].ende.schaetzungen = [{ felder: ["kurswert"], grund: "Der Depotauszug fehlt noch", grundlage: "Kurs vom 30.12.2026", ersetztDurch: "Depotauszug zum 31.12.2026" }];
  const mitSchaetzung = await zeigt(await starte(t, ordnerMit(geschaetzt), "2027-01-10"), "", /Vorläufig: In dieser Datei ist 1 Angabe geschätzt/, /Der Depotauszug fehlt noch/);
  assert.match(mitSchaetzung, /id="schaetzungen"/);
  const offen = beispiel();
  delete offen.depot.wertpapiere[0].ende;
  const { text } = await (await starte(t, ordnerMit(offen), "2026-11-10")).seite("/depot?datei=h.json");
  assert.match(glatt(text), /lässt sich nicht auswerten/);
});
