import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Darlehen in der Krise: Der Hinweis zur Insolvenz steht ganz oben, in Text und JSON", () => {
  const { status, stdout, stderr } = cli("darlehenskrise", beispiel("darlehenskrise-verzicht-2026.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^!!! ZUERST LESEN: DROHT EINE INSOLVENZ\? !!!\n\n!!! .*sofort rechtlichen Rat/);
  assert.match(stdout, /Gewinn für die Steuer +51\.000,00 €/);
  assert.match(stdout, /Verlust bei den Kapitalerträgen .* 36\.000,00 €/);
  assert.match(stdout, /sendet nichts/);
  const json = JSON.parse(cli("darlehenskrise", beispiel("darlehenskrise-verzicht-2026.json"), "--json").stdout);
  assert.equal(json.firma.gewinnCent, 5_100_000);
  assert.match(json.insolvenz[0], /sofort rechtlichen Rat/);
});

test("Darlehen in der Krise: falsche Aufrufe", () => {
  assert.equal(cli("darlehenskrise").status, 2);
  assert.equal(cli("darlehenskrise", beispiel("darlehenskrise-verzicht-2026.json"), "--jahr", "2026").status, 2);
  assert.equal(cli("darlehenskrise", beispiel("darlehen-2026.json")).status, 1);
});
