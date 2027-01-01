import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const ORDNER = join(wurzel, "beispiel");
const angaben = join(ORDNER, "maklerin-einkommensteuer-2025.json");
const mit = (...dateien: string[]) => dateien.flatMap((d) => ["--anlage", join(ORDNER, d)]);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Einkommensteuer: Text und JSON", () => {
  const { status, stdout, stderr } = cli("est", angaben, ...mit("maklerin-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^Nachzahlung: 1\.587,00 €$/m);
  assert.match(stdout, /Anlage Vorsorgeaufwand +16 +326 .* 8400$/m);
  assert.match(stdout, /Anlage G +6 +10 +Gewinn als Einzelunternehmer +75712$/m);
  assert.match(stdout, /sendet nichts/);
  const e = JSON.parse(cli("est", angaben, ...mit("maklerin-2025.json"), "--json").stdout);
  assert.equal(e.art, "einkommensteuer");
  assert.equal(e.einkommensteuerCent, 758700);
});

test("Einkommensteuer: Familie mit drei Anlagen", () => {
  const { status, stdout, stderr } = cli("est", join(ORDNER, "familie-einkommensteuer-2025.json"), ...mit("familie-anlage-n-2025.json", "atelier-2025.json", "vermietung-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^Erstattung: 1\.534,00 €$/m);
  assert.match(stdout, /^Nach dem Splittingtarif +6\.666,00 €$/m);
});

test("Einkommensteuer: falsche Aufrufe", () => {
  assert.match(cli("est").stderr, /Die Einkommensteuerdatei fehlt/);
  assert.match(cli("est", angaben).stderr, /Es fehlt die Buchungsdatei/);
  assert.equal(cli("est", angaben, "--saldenliste").status, 2);
  assert.match(cli("euer", join(ORDNER, "atelier-2025.json"), ...mit("maklerin-2025.json")).stderr, /--anlage gibt es nur bei „est“/);
});
