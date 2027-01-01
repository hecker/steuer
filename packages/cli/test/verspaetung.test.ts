import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/verspaetet-2024.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Verpasste Frist: Text, JSON und Vorlagen", () => {
  const { status, stdout, stderr } = cli("verspaetet", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Verspätungszuschlag: 425,00 €/);
  assert.match(stdout, /Zinsen: 63,00 €/);
  assert.match(stdout, /Säumniszuschlag: 36,00 €/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("verspaetet", beispiel, "--json").stdout).zahlungen[0].betragCent, 3600);
  assert.match(cli("verspaetet", beispiel, "--vorlage", "erlass").stdout, /verspricht keinen Erfolg[\s\S]*36,00 €/);
  assert.match(stdout, /0,25 % von 7\.080,00 €[\s\S]*zu 0,15 %[\s\S]* 1 % von 1\.200,00 €/);
  assert.match(cli("verspaetet", beispiel, "--vorlage", "einspruch").stdout, /eckigen Klammern/);
});

test("Verpasste Frist: falsche Aufrufe", () => {
  assert.equal(cli("verspaetet", beispiel, "--xml").status, 2);
  assert.equal(cli("verspaetet", beispiel, "--vorlage", "brief").status, 2);
  assert.equal(cli("verspaetet", beispiel, "--json", "--vorlage", "erlass").status, 2);
  assert.equal(cli("euer", beispiel, "--vorlage", "erlass").status, 2);
  const unpassend = cli("verspaetet", beispiel, "--vorlage", "stundung");
  assert.equal(unpassend.status, 1);
  assert.match(unpassend.stderr, /schon gezahlt/);
  assert.match(unpassend.stderr, /unter „zahlungen“ ein/);
  assert.match(cli("verspaetet", join(wurzel, "beispiel/holding-2026.json")).stderr, /steuern-verspaetet\/1/);
});
