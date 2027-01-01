import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const abschluss = join(wurzel, "beispiel/vorjahr-gmbh-2025.json");
const euer = join(wurzel, "beispiel/vorjahr-euer-2025.json");
const neu = join(wurzel, "beispiel/abgang-2026.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Vorjahr: Abschluss als Text und JSON", () => {
  const { status, stdout, stderr } = cli("vorjahr", abschluss);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /1500 .*30\.000,00 €.*1600 Kasse.*412,50 €.*abschluss-2025\.pdf, Seite 6/);
  assert.match(stdout, /Noch offen:\n- „stammkapitalLautVertrag“[^\n]*\n- „abgegrenzt“/);
  // Was fehlt, steht vor den Tabellen. Prüfungen und Links stehen nur in der JSON-Ausgabe.
  assert.ok(stdout.indexOf("Noch offen:") < stdout.indexOf("Altes Konto"));
  assert.match(stdout, /15 Prüfungen, alle ohne Unterschied/);
  assert.doesNotMatch(stdout, /gedruckte Summe|https:/);
  assert.match(stdout, /sendet nichts/);
  const json = JSON.parse(cli("vorjahr", abschluss, "--json").stdout) as { vorjahr: unknown; pruefungen: unknown[]; quellen: unknown[] };
  assert.deepEqual([json.pruefungen.length, json.quellen.length], [15, 12]);
  // Der Text zeigt denselben Abschnitt, den der Mensch kopiert.
  assert.deepEqual(JSON.parse(/\n(\{\n[\s\S]*?\n\})\n/.exec(stdout)?.[1] ?? ""), json.vorjahr);
});

test("Vorjahr: Vergleich mit dem neuen Jahr", () => {
  const { status, stdout, stderr } = cli("vorjahr", euer, "--anlage", neu);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Auffällig, 11 von 22 Zeilen:/);
  assert.match(stdout, /Gewinn\/Verlust: 5\.460,00 € → 1\.940,00 €, 64 % weniger/);
  assert.match(stdout, /eigene Wahl des Programms, keine Grenze des Finanzamts/);
  assert.match(stdout, /AVEÜR 61 .*3\.360,00 €/);
  assert.equal(JSON.parse(cli("vorjahr", euer, "--anlage", neu, "--json").stdout).auffaellig.length, 11);
});

test("Vorjahr: falsche Aufrufe und Abbruch ohne Ergebnis", () => {
  assert.equal(cli("vorjahr").status, 2);
  assert.match(cli("vorjahr", euer).stderr, /Datei für 2026 angeben/);
  assert.match(cli("vorjahr", abschluss, "--anlage", neu).stderr, /nur beim Vergleich/);
  assert.match(cli("vorjahr", euer, "--anlage", neu, "--anlage", neu).stderr, /nur eine Datei/);
  assert.match(cli("euer", neu, "--anlage", euer).stderr, /„est“, .*„vorjahr“/);
  const ordner = mkdtempSync(join(tmpdir(), "steuern-vorjahr-"));
  try {
    const falsch = join(ordner, "v.json");
    writeFileSync(falsch, readFileSync(abschluss, "utf8").replace('"29587,50"', '"29587,51"'));
    const { status, stdout, stderr } = cli("vorjahr", falsch);
    assert.equal(status, 1);
    assert.equal(stdout, "");
    assert.match(stderr, /30\.000,01 € gegen 30\.000,00 €, Unterschied 0,01 €/);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});
