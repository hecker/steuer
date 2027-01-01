import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/vermietung-2025.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Anlage V: Text und JSON", () => {
  const { status, stdout, stderr } = cli("anlage-v", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Überschuss: 609,10 €/);
  assert.match(stdout, / +35 +30 +Abschreibung des Gebäudes, linear +3\.200,00 € +3200 €/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anlage-v", beispiel, "--json").stdout);
  assert.equal(a.art, "anlage-v");
  assert.equal(a.ueberschussCent, 60910);
});

test("Anlage V: falsche Aufrufe", () => {
  assert.match(cli("anlage-v").stderr, /Die Vermietungsdatei fehlt/);
  assert.equal(cli("anlage-v", beispiel, "--zeitraum", "2025-Q1").status, 2);
  const falsch = cli("anlage-v", join(wurzel, "beispiel/atelier-2025.json"));
  assert.equal(falsch.status, 1);
  assert.match(falsch.stderr, /Unbekanntes Format/);
});
