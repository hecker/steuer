import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const laden = join(wurzel, "beispiel/anmeldung-2027.json");
const ug = join(wurzel, "beispiel/anmeldung-ug-2026.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Anmeldung: Text, JSON und Schreiben", () => {
  const { status, stdout, stderr } = cli("anmeldung", laden);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Fragebogen abschicken bis 01\.03\.2027/);
  assert.match(stdout, /jeden Monat, zuerst für Februar 2027 bis 10\.03\.2027/);
  assert.match(stdout, /- Identifikationsnummer: \[selbst eintragen\]/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("anmeldung", ug, "--json").stdout).frist.bis, "2026-12-28");
  assert.match(cli("anmeldung", ug, "--schreiben").stdout, /nur verwenden, wenn jeder Satz stimmt[\s\S]*An das Finanzamt \[eintragen\][\s\S]*sendet nichts/);
});

test("Anmeldung: kein Schreiben ohne Anlass, falsche Aufrufe", () => {
  const ohne = cli("anmeldung", laden, "--schreiben");
  assert.notEqual(ohne.status, 0);
  assert.match(ohne.stderr, /kein Schreiben nötig/);
  assert.equal(cli("anmeldung", laden, "--xml").status, 2);
  assert.match(cli("anmeldung").stderr, /Datei mit deinen Angaben fehlt/);
  assert.match(cli("anmeldung", join(wurzel, "beispiel/auskunft-2027.json")).stderr, /steuern-anmeldung\/1/);
});
