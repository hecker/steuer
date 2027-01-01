import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/finanzierungsvergleich-2027.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Geld von den Eltern: vier Wege nebeneinander, als Text und JSON", () => {
  const { status, stdout, stderr } = cli("finanzierungsvergleich", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Darlehen an die Holding +Darlehen an das Kind +Schenkung an das Kind +Geld direkt an die Holding/);
  // Vater: 390.000 schon geschenkt, 40.000 dazu, 30.000 über dem Freibetrag × 7 %
  assert.match(stdout, /Schenkungsteuer +0,00 € +0,00 € +2\.100,00 € +2\.100,00 €/);
  assert.match(stdout, /Eltern +\+14\.435,00 € +\+14\.435,00 € +-100\.000,00 € +-100\.000,00 €/);
  assert.match(stdout, /Rechenweg, Anzeige und Freibetrag wie oben/);
  assert.match(stdout, /Wenn ein Elternteil stirbt:/);
  assert.match(stdout, /keine Empfehlung/);
  const f = JSON.parse(cli("finanzierungsvergleich", beispiel, "--json").stdout);
  assert.equal(f.wege.length, 4);
  assert.ok(f.programm.version);
});

test("Geld von den Eltern: Aufruffehler und falsche Datei", () => {
  assert.match(cli("finanzierungsvergleich").stderr, /Die Datei mit deinen Angaben fehlt/);
  assert.equal(cli("finanzierungsvergleich", beispiel, "--jahr", "2027").status, 2);
  assert.match(cli("finanzierungsvergleich", join(wurzel, "beispiel/darlehen-2026.json")).stderr, /steuern-finanzierungsvergleich\/1/);
});
