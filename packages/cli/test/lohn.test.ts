import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Lohn: Minijob und Geschäftsführung als Text und JSON", () => {
  const { status, stdout, stderr } = cli("lohn", beispiel("lohn-minijob-2027.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Grenze von 633,00 €[\s\S]*mindestens 506,14 €/);
  assert.match(stdout, /Zusammen, ohne Umlagen und Berufsgenossenschaft +726,30 €/);
  assert.match(stdout, /bis 12\.04\.2027: Anmeldung an die Minijob-Zentrale/);
  assert.match(stdout, /sendet nichts/);
  const gehalt = cli("lohn", beispiel("lohn-geschaeftsfuehrung-2027.json")).stdout;
  assert.match(gehalt, /ACHTUNG, zahl noch kein Gehalt[\s\S]*Anstellungsvertrag[\s\S]*Ergebnis:/);
  assert.equal(JSON.parse(cli("lohn", beispiel("lohn-geschaeftsfuehrung-2027.json"), "--json").stdout).gehalt.gewinnDanachCent, 4400000);
});

test("Lohnsteuer: Text und JSON", () => {
  const { status, stdout, stderr } = cli("lohnsteuer", beispiel("lohnsteuer-2027.json"), "--zeitraum", "2027-Q1");
  assert.equal(status, 0, stderr);
  assert.match(stdout, /737,26 €/);
  assert.match(stdout, /12\.04\.2027/);
  assert.equal(JSON.parse(cli("lohnsteuer", beispiel("lohnsteuer-2027.json"), "--zeitraum", "2027-Q1", "--json").stdout).gesamtCent, 73726);
});

test("Lohn: falsche Aufrufe", () => {
  assert.equal(cli("lohnsteuer", beispiel("lohnsteuer-2027.json")).status, 2);
  assert.equal(cli("lohn", beispiel("lohn-minijob-2027.json"), "--zeitraum", "2027-Q1").status, 2);
  assert.equal(cli("lohn", beispiel("lohn-minijob-2027.json"), "--xml").status, 2);
  assert.match(cli("lohn", beispiel("lohnsteuer-2027.json")).stderr, /steuern-lohn\/1/);
  assert.match(cli("lohnsteuer", beispiel("lohnsteuer-2027.json"), "--zeitraum", "2027-01").stderr, /jedes Quartal/);
});
