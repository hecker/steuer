import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string) => join(wurzel, "beispiel", name);

function cli(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
  return { status, stdout, stderr };
}

/** Alle Werte von Hand aus beispiel/atelier-2025.json nachgerechnet, siehe beispiel/README.md. */
test("Beispielfirma 2025: vier Voranmeldungen", () => {
  const erwartet = { "2025-Q1": "114,50", "2025-Q2": "906,11", "2025-Q3": "66,50", "2025-Q4": "1274,90" };
  for (const [zeitraum, betrag] of Object.entries(erwartet)) {
    const { status, stdout } = cli("ustva", beispiel("atelier-2025.json"), "--zeitraum", zeitraum, "--json");
    assert.equal(status, 0);
    const v = JSON.parse(stdout);
    assert.equal(v.positionen.at(-1).kennzahl, "83");
    assert.equal(v.positionen.at(-1).eingabe, betrag, zeitraum);
  }
});

test("Beispielfirma 2025: EÜR", () => {
  const { status, stdout } = cli("euer", beispiel("atelier-2025.json"), "--json");
  assert.equal(status, 0);
  const e = JSON.parse(stdout);
  assert.equal(e.summeEinnahmen.eingabe, "26134,65");
  assert.equal(e.summeAusgaben.eingabe, "11155,31");
  assert.equal(e.gewinnCent, 1497934);
  assert.match(cli("euer", beispiel("atelier-2025.json")).stdout, /Gewinn: 14\.979,34 €/);
});

test("Beispiele 2026 und Kleinunternehmer", () => {
  assert.match(cli("ustva", beispiel("atelier-2026.json"), "--zeitraum", "2026-Q1").stdout, /Vorauszahlung von 672,60 €[\s\S]*10\.04\.2026/);
  assert.match(cli("ustva", beispiel("kleinunternehmer-2026.json"), "--zeitraum", "2026-Q1").stdout, /Auch Kleinunternehmer[\s\S]*28,50/);
  // 2700 + 480 − 238 − 150 − 28,50 = 2763,50
  assert.match(cli("euer", beispiel("kleinunternehmer-2026.json")).stdout, /Gewinn: 2\.763,50 €/);
  assert.equal(cli("pruefen", beispiel("kleinunternehmer-2026.json")).status, 0);
});

test("Fehler in der Datei: Abbruch mit Code 1 und ohne Ergebnis", () => {
  const datei = join(mkdtempSync(join(tmpdir(), "steuern-")), "kaputt.json");
  writeFileSync(datei, '{"format":"steuern-buchungen/1","jahr":2026,"firma":{},"buchungen":[]}');
  const text = cli("euer", datei);
  assert.equal(text.status, 1);
  assert.equal(text.stdout, "");
  assert.match(text.stderr, /Abgebrochen, kein Ergebnis/);
  const json = cli("euer", datei, "--json");
  assert.equal(json.status, 1);
  assert.ok(JSON.parse(json.stdout).fehler.length > 0);
  assert.equal(cli("euer", join(wurzel, "gibt-es-nicht.json")).status, 1);
});

test("Ein „--“ vor dem Befehl stört nicht", () => {
  const { status, stdout } = cli("--", "ustva", beispiel("atelier-2025.json"), "--zeitraum", "2025-Q1");
  assert.equal(status, 0);
  assert.match(stdout, /114,50/);
});

test("Falscher Aufruf: Code 2", () => {
  for (const args of [["quatsch", "x"], ["ustva", beispiel("atelier-2025.json")], ["euer"], ["euer", "x", "--zeitraum", "2026-Q1"], ["euer", "--falsch"]]) {
    assert.equal(cli(...args).status, 2, args.join(" "));
  }
  assert.equal(cli("--hilfe").status, 0);
});
