import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Einbringung: Text, JSON und Vorlagen", () => {
  const { status, stdout, stderr } = cli("einbringung", beispiel("einbringung-2027.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Ansatz bei der GmbH +29\.600,00 €/);
  assert.match(stdout, /Gewinn aus der Einbringung +148\.000,00 €/);
  assert.match(stdout, /Anschaffungskosten deiner neuen Anteile +54\.600,00 €/);
  assert.match(stdout, /Einkommensteuer und Soli darauf, ohne Gewerbesteuer +1\.811,00 €/);
  assert.match(stdout, /nur wenn die GmbH unter dem vollen Wert ansetzt/);
  assert.match(stdout, /01\.01\.2028 bis 31\.12\.2028 +6 +126\.000,00 €/);
  assert.match(stdout, /UNTER WERT: 40\.000,00 €/);
  assert.match(stdout, /Wer: Notariat/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("einbringung", beispiel("einbringung-2027.json"), "--json").stdout).einbringung.reservenCent, 14_700_000);
  assert.match(cli("einbringung", beispiel("einbringung-2027.json"), "--schreiben").stdout, /--- Antrag der GmbH ---/);
});

test("Einbringung: falsche Aufrufe", () => {
  assert.equal(cli("einbringung").status, 2);
  assert.equal(cli("einbringung", beispiel("einbringung-2027.json"), "--jahr", "2027").status, 2);
  assert.equal(cli("einbringung", beispiel("anteilstausch-2026.json")).status, 1);
});
