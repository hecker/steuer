import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const datei = join(wurzel, "beispiel/ausschuettung-2026.json");
const ordner = mkdtempSync(join(tmpdir(), "steuern-ausschuettung-"));
after(() => rmSync(ordner, { recursive: true, force: true }));
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Ausschüttung: Text, JSON, Beschluss und Bescheinigung", () => {
  const { status, stdout, stderr } = cli("ausschuettung", datei);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /5\.468,42 €, anzumelden und zu zahlen bis 15\.06\.2026/);
  assert.match(stdout, /Nicht amtlich belegt:\n- Ob die Ausschüttung in Zeile 22 oder 23/);
  assert.match(stdout, /Dieses Programm sendet nichts/);
  const json = JSON.parse(cli("ausschuettung", datei, "--json").stdout);
  assert.equal(json.anmeldung.zuZahlenCent, 546842);
  assert.equal(json.fuerAbschluss.steuerGezahlt, "5468,42");
  assert.match(cli("ausschuettung", datei, "--protokoll").stdout, /Niederschrift über die Gesellschafterversammlung/);
  assert.match(cli("ausschuettung", datei, "--bescheinigung").stdout, /Steuerbescheinigung\neiner leistenden Körperschaft/);
});

test("Ausschüttung: Bescheinigung erst nach der Auszahlung", () => {
  const offen = join(ordner, "offen.json");
  writeFileSync(offen, JSON.stringify({ ...JSON.parse(readFileSync(datei, "utf8")), ausgezahltAm: null }));
  const { status, stdout, stderr } = cli("ausschuettung", offen, "--bescheinigung");
  assert.equal(status, 1);
  assert.equal(stdout, "");
  assert.match(stderr, /noch nicht ausgezahlt/);
});

test("Ausschüttung: falsche Aufrufe", () => {
  assert.equal(cli("ausschuettung").status, 2);
  assert.equal(cli("ausschuettung", datei, "--protokoll", "--json").status, 2);
  assert.equal(cli("ausschuettung", datei, "--rtf").status, 2);
  assert.equal(cli("holding", join(wurzel, "beispiel/holding-2026.json"), "--bescheinigung").status, 2);
  assert.match(cli("ausschuettung", join(wurzel, "beispiel/holding-2026.json")).stderr, /steuern-ausschuettung\/1/);
});
