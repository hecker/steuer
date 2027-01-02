/** Hinweise und offene Angaben auf den Seiten. Ob sie dieselben sind wie bei den Befehlen, prüft abgleich.test.ts. */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ausApp, neuerOrdner, starte, wurzel } from "./hilfe.ts";

const BEISPIELE = join(wurzel, "beispiel");

test("Ungeklärte Verteilung der Privatnutzung steht bei Voranmeldung und Gewinn", async (t) => {
  const app = await starte(t, BEISPIELE);
  for (const seite of ["/gewinn?datei=gemischt-2026.json", ...[1, 2, 3, 4].map((q) => `/umsatzsteuer?datei=gemischt-2026.json&zeitraum=2026-Q${q}`)]) {
    assert.ok(ausApp((await app.seite(seite)).text).some((h) => h.startsWith("[a01]: Ob sich die Privatnutzung") && h.includes("amtlich nicht ausdrücklich geregelt")), seite);
  }
});

test("„Bitte klären“ steht über Betrag und Kennzahlen und nicht noch einmal bei den Hinweisen", async (t) => {
  const ordner = neuerOrdner();
  // Beginn am 01.10.2026 und trotzdem „quartal“: 2027 gilt der Monat.
  const firma = { name: "Test (erfunden)", rechtsform: "einzelunternehmen", umsatzsteuer: "ist", voranmeldung: "quartal", gruendung: "2026-10-01" };
  const buchungen = [{ id: "e1", art: "einnahme", text: "Test", steuerfall: "regel-19", netto: "100,00", steuer: "19,00", rechnungsdatum: "2027-01-05", leistungsdatum: "2027-01-05", zahlungsdatum: "2027-01-05" }];
  writeFileSync(join(ordner, "b.json"), JSON.stringify({ format: "steuern-buchungen/1", jahr: 2027, firma, buchungen }));
  const app = await starte(t, ordner, "2027-04-02");
  const { text } = await app.seite("/umsatzsteuer?datei=b.json&zeitraum=2027-Q1");
  const [klaeren, betrag, kennzahlen] = ["<h2>Bitte klären</h2>", "<h2>Zu zahlen</h2>", "<h2>Kennzahlen für ELSTER</h2>"].map((h) => text.indexOf(h));
  assert.ok(klaeren !== undefined && betrag !== undefined && kennzahlen !== undefined && klaeren > 0 && klaeren < betrag && betrag < kennzahlen, String([klaeren, betrag, kennzahlen]));
  const einmal = (seite: string): void => assert.equal(seite.split("2027 meldest du jeden Monat, nicht je Quartal").length, 2);
  einmal(text);
  assert.match(text, /<h2>Vor dem Absenden klären<\/h2>[^]*<a href="#angaben">1 Angabe<\/a> zu Zeitraum und Frist/);
  // Auch beim Eintippen steht es vor den Werten.
  const eintippen = (await app.seite("/elster?datei=b.json&zeitraum=2027-Q1")).text;
  einmal(eintippen);
  assert.ok(eintippen.indexOf("<h2>Bitte klären</h2>") > 0 && eintippen.indexOf("<h2>Bitte klären</h2>") < eintippen.indexOf("<h2>1. Formular öffnen</h2>"));
  const uebersicht = (await app.seite("/datei?datei=b.json")).text;
  assert.match(uebersicht, /<div class="schritt"><h3><a href="[^"]*offen[^"]*#angaben"><span data-fremd>Umsatzsteuer 2027: Angaben klären/);
  assert.match(uebersicht, /<ol class="wege"><li><a href="[^"]*#angaben">Angaben klären<\/a>/);
  assert.match(uebersicht, /#angaben">1 Angabe zur Umsatzsteuer klären/);
  assert.doesNotMatch(uebersicht, /Hinweis vom Programm/);
  const offen = (await app.seite("/offen?datei=b.json")).text;
  assert.match(offen, /<section id="angaben"><h2>Bitte klären<\/h2>[^]*Klär mit mir die Angaben zur Umsatzsteuer/);
  assert.doesNotMatch(offen, /<h2>Alles da<\/h2>|<h2>Hinweise<\/h2>/);
});

test("Laufender Zeitraum heißt vorläufig, ein vergangener nicht", async (t) => {
  const app = await starte(t, BEISPIELE, "2026-10-05");
  const zeigt = async (seite: string) => /<h1>[\s\S]*?<\/h1><p class="leise">[^\n]*vorläufig/i.test((await app.seite(seite)).text);
  assert.equal(await zeigt("/umsatzsteuer?datei=gemischt-2026.json&zeitraum=2026-Q4"), true);
  assert.equal(await zeigt("/umsatzsteuer?datei=gemischt-2026.json&zeitraum=2026-Q3"), false);
  assert.equal(await zeigt("/gewinn?datei=gemischt-2026.json"), true);
  assert.equal(await zeigt("/gewinn?datei=atelier-2025.json"), false);
});
