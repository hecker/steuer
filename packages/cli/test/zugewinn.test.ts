import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Zugewinn: Text und JSON", () => {
  const { status, stdout, stderr } = cli("zugewinn", beispiel("zugewinn-2027.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Lena Sommer schuldet Jonas Sommer 320\.000,00 €/);
  assert.match(stdout, /Das ist genau der gesetzliche Anspruch/);
  assert.match(stdout, /Noch offen: 20\.000,00 €/);
  assert.match(stdout, /Gewinn \(§ 23 EStG\) +53\.000,00 €/);
  assert.match(stdout, /davon steuerpflichtig, vor dem Freibetrag +28\.200,00 €/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("zugewinn", beispiel("zugewinn-2027.json"), "--json").stdout).forderungCent, 32_000_000);
});

test("Zugewinn: falsche Aufrufe", () => {
  assert.equal(cli("zugewinn").status, 2);
  assert.equal(cli("zugewinn", beispiel("zugewinn-2027.json"), "--jahr", "2027").status, 2);
  assert.equal(cli("zugewinn", beispiel("schenkung-2026.json")).status, 1);
});
