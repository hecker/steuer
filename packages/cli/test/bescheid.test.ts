import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/bescheid-2025.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Bescheid: Text und JSON", () => {
  const { status, stdout, stderr } = cli("bescheid", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Die Einspruchsfrist endete am 19\.10\.2026\./);
  assert.match(stdout, /Einkommensteuer +7\.587,00 € +7\.690,00 € +\+103,00 €/);
  assert.match(stdout, /1\.690,00 € zu zahlen bis 19\.10\.2026/);
  assert.match(stdout, /Ob sich ein Einspruch lohnt, sagt dieses Programm nicht/);
  const b = JSON.parse(cli("bescheid", beispiel, "--json").stdout);
  assert.equal(b.art, "bescheid");
  assert.equal(b.einspruch.ende, "2026-10-19");
});

test("Bescheid: falsche Aufrufe", () => {
  assert.equal(cli("bescheid", beispiel, "--xml").status, 2);
  assert.match(cli("bescheid", join(wurzel, "beispiel/atelier-2025.json")).stderr, /Unbekanntes Format/);
});
