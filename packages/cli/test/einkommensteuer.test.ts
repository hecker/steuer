import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const buchungen = join(wurzel, "beispiel/maklerin-2025.json");
const angaben = ["--angaben", join(wurzel, "beispiel/maklerin-einkommensteuer-2025.json")];
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Einkommensteuer: Text und JSON", () => {
  const { status, stdout, stderr } = cli("est", buchungen, ...angaben);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^Nachzahlung: 1\.587,00 €$/m);
  assert.match(stdout, /Anlage Vorsorgeaufwand +16 +326 .* 8400$/m);
  assert.match(stdout, /Anlage G +offen +offen +Gewinn als Einzelunternehmer +75712$/m);
  assert.match(stdout, /sendet nichts/);
  const e = JSON.parse(cli("est", buchungen, ...angaben, "--json").stdout);
  assert.equal(e.art, "einkommensteuer");
  assert.equal(e.einkommensteuerCent, 758700);
});

test("Einkommensteuer: falsche Aufrufe", () => {
  assert.match(cli("est", buchungen).stderr, /Bitte die Einkommensteuerdatei angeben/);
  assert.equal(cli("est", buchungen, ...angaben, "--saldenliste").status, 2);
  const gmbh = cli("est", join(wurzel, "beispiel/gmbh-2026.json"), ...angaben);
  assert.equal(gmbh.status, 1);
  assert.match(gmbh.stderr, /Körperschaftsteuer/);
});
