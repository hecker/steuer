import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
const BUCHUNGEN = beispiel("maklerin-2025.json");
const ANGABEN = ["--angaben", beispiel("gewerbesteuer-2025.json")];

test("Gewerbesteuer: Text und JSON", () => {
  const { status, stdout, stderr } = cli("gewerbesteuer", BUCHUNGEN, ...ANGABEN);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Voraussichtliche Gewerbesteuer: 7\.347,20 €/);
  assert.match(stdout, /Noch zu zahlen: 1\.347,20 €/);
  assert.match(stdout, /bis 31\.07\.2026/);
  assert.match(stdout, /GewSt 1 A +39 /);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("gewerbesteuer", BUCHUNGEN, ...ANGABEN, "--json").stdout).messbetragCent, 179200);
});

test("Gewerbesteuer einer GbR: mit Feststellungsdatei", () => {
  const gbr = [beispiel("gbr-2025.json"), "--angaben", beispiel("gbr-gewerbesteuer-2025.json")];
  const { status, stdout, stderr } = cli("gewerbesteuer", ...gbr, "--anlage", beispiel("gbr-feststellung-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Vergütungen an Beteiligte +12\.000,00 €/);
  assert.match(stdout, /Voraussichtliche Gewerbesteuer: 6\.814,20 €/);
  assert.match(cli("gewerbesteuer", ...gbr).stderr, /fehlt die Feststellungsdatei/);
  assert.equal(cli("gewerbesteuer", ...gbr, "--anlage", "a.json", "--anlage", "b.json").status, 2);
});

test("Gewerbesteuer: falsche Aufrufe", () => {
  assert.equal(cli("gewerbesteuer", BUCHUNGEN).status, 2);
  assert.equal(cli("gewerbesteuer", BUCHUNGEN, ...ANGABEN, "--xml").status, 2);
  assert.match(cli("gewerbesteuer", beispiel("atelier-2025.json"), ...ANGABEN).stderr, /entscheidet das Finanzamt/);
});
