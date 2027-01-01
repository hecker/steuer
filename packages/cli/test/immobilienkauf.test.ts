import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Immobilienkauf: vermietete Wohnung als Text und JSON", () => {
  const { status, stdout, stderr } = cli("immobilienkauf", beispiel("immobilienkauf-2027.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /keine Empfehlung für Kauf, Bank oder Kredit/);
  assert.match(stdout, /Grunderwerbsteuer Sachsen, 5,5 % +11\.000,00 €/);
  assert.match(stdout, /Grunderwerbsteuer zahlen bis: 01\.04\.2027/);
  assert.match(stdout, /Restschuld am Ende der Zinsbindung \(31\.03\.2037\): 122\.888,36 €/);
  assert.match(stdout, /"gebaeudekosten": "164479,52"/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("immobilienkauf", beispiel("immobilienkauf-2027.json"), "--json").stdout).bedarfCent, 22_025_489);
});

test("Immobilienkauf: Haus halb selbst bewohnt, halb vermietet", () => {
  const { status, stdout, stderr } = cli("immobilienkauf", beispiel("immobilienkauf-gemischt-2027.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /So wie in der Datei bezahlt +67\.968,98 €/);
  assert.match(stdout, /nach Fläche verteilt +51\.150,45 €/);
  assert.match(stdout, /Selbst bewohnt, das lässt sich nicht absetzen/);
  assert.match(stdout, /Handwerker 2027: bis zu 900,00 €/);
});

test("Immobilienkauf: falsche Aufrufe", () => {
  assert.equal(cli("immobilienkauf").status, 2);
  assert.equal(cli("immobilienkauf", beispiel("immobilienkauf-2027.json"), "--xml").status, 2);
  assert.equal(cli("immobilienkauf", beispiel("holding-2026.json")).status, 1);
});
