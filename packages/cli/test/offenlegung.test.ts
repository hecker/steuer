import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const ordner = mkdtempSync(join(tmpdir(), "steuern-offenlegung-"));
after(() => rmSync(ordner, { recursive: true, force: true }));
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
const datei = beispiel("offenlegung-holding-2026.json");
const anlage = ["--anlage", beispiel("holding-2026.json")];

test("Offenlegung: Text, JSON und Protokoll", () => {
  const { status, stdout, stderr } = cli("offenlegung", datei, ...anlage);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /31\.12\.2027/);
  assert.match(stdout, /Eingereicht wird: Bilanz und Anhang/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("offenlegung", datei, ...anlage, "--json").stdout).frist.tag, "2027-12-31");
  // 80.528,37 − 14.500 − 20.000
  assert.match(cli("offenlegung", datei, ...anlage, "--protokoll").stdout, /Vortrag auf neue Rechnung: 46\.028,37 €/);
});

test("Offenlegung: RTF erst nach Feststellung und Unterschrift, Hinweise getrennt", () => {
  const vorher = cli("offenlegung", datei, ...anlage, "--rtf");
  assert.equal(vorher.status, 1);
  assert.equal(vorher.stdout, "");
  assert.match(vorher.stderr, /noch nicht festgestellt/);
  // Der erste Tag nach dem Stichtag liegt für jeden Testlauf in der Vergangenheit oder ist heute.
  const fertig = join(ordner, "fertig.json");
  writeFileSync(fertig, JSON.stringify({ ...JSON.parse(readFileSync(datei, "utf8")), festgestelltAm: "2027-01-01", unterzeichnetAm: "2027-01-01" }));
  const { status, stdout, stderr } = cli("offenlegung", fertig, ...anlage, "--rtf", "--ohne-auszug", "Konto von Hand verglichen");
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^\{\\rtf1[^]*\}\n$/);
  assert.match(stderr, /lädt nichts hoch/);
});

test("Offenlegung: falsche Aufrufe", () => {
  assert.equal(cli("offenlegung", datei).status, 2);
  assert.equal(cli("offenlegung", datei, ...anlage, "--rtf", "--json").status, 2);
  assert.equal(cli("holding", beispiel("holding-2026.json"), "--rtf").status, 2);
  assert.match(cli("offenlegung", beispiel("holding-2026.json"), ...anlage).stderr, /steuern-offenlegung\/1/);
});
