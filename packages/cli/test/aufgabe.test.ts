import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
const AUFRUF = ["aufgabe", "beispiel/fotostudio-2026.json", "--angaben", "beispiel/aufgabe-2026.json"];

test("Aufgabe: Beispiel wie in beispiel/README.md gerechnet, als Text und JSON", () => {
  const { status, stdout, stderr } = cli(...AUFRUF);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Laufender Gewinn 2026, mit offenen Rechnungen: 15\.500,00 €/);
  assert.match(stdout, /Gewinn aus der Aufgabe: 650,00 €/);
  assert.match(stdout, /Finanzamt Bescheid geben, bis 30\.11\.2026/);
  assert.match(stdout, /sendet nichts/);
  const e = JSON.parse(cli(...AUFRUF, "--json").stdout);
  assert.deepEqual([e.euer.gewinnCent, e.uebergang.gewinnCent, e.uebergang.offeneUmsatzsteuerCent, e.freibetrag.betragCent], [1298000, 312000, 104500, 65000]);
  assert.match(e.brief, /endet am 31\.10\.2026/);
});

test("Aufgabe: Brief und falsche Aufrufe", () => {
  const brief = cli(...AUFRUF, "--schreiben");
  assert.equal(brief.status, 0, brief.stderr);
  assert.match(brief.stdout, /\[Steuernummer\]/);
  assert.match(brief.stdout, /Vorauszahlungen zur Gewerbesteuer/);
  assert.equal(cli(...AUFRUF.slice(0, 2)).status, 2);
  assert.equal(cli(...AUFRUF, "--xml").status, 2);
  assert.equal(cli(...AUFRUF, "--json", "--schreiben").status, 2);
});
