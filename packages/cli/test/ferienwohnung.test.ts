import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Ferienwohnung: Überschuss, Aufteilung und Anlage V-FeWo", () => {
  const { status, stdout, stderr } = cli("anlage-v", beispiel("ferienwohnung-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /3\.531,30 €/);
  assert.match(stdout, /75,00 %/);
  assert.match(stdout, /Dazu zur Ferienwohnung eintragen/);
  assert.match(stdout, /50 \/ 150 \/ 165/);
});

test("Gewerbe: Abbruch ohne Zahlen", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-ferienwohnung-"));
  try {
    const d = JSON.parse(readFileSync(beispiel("ferienwohnung-2025.json"), "utf8"));
    d.ferienwohnung.einordnung.verpflegung = "ja";
    const datei = join(ordner, "f.json");
    writeFileSync(datei, JSON.stringify(d));
    const { status, stdout, stderr } = cli("anlage-v", datei);
    assert.equal(status, 1);
    assert.match(stdout + stderr, /spricht für ein Gewerbe/);
    assert.doesNotMatch(stdout, /Überschuss:/);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("Einkommensteuer übernimmt die Ferienwohnung in vollen Euro", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-ferienwohnung-"));
  try {
    const e = JSON.parse(readFileSync(beispiel("maklerin-einkommensteuer-2025.json"), "utf8"));
    const wohnung = JSON.parse(readFileSync(beispiel("ferienwohnung-2025.json"), "utf8")).objekt;
    e.personen[0].anlagen.vermietung = [wohnung];
    const datei = join(ordner, "e.json");
    writeFileSync(datei, JSON.stringify(e));
    const { status, stdout, stderr } = cli("est", datei, "--anlage", beispiel("maklerin-2025.json"), "--anlage", beispiel("ferienwohnung-2025.json"), "--json");
    assert.equal(status, 0, stderr);
    // 3.531,30 in vollen Euro, wie bei jeder Anlage V
    assert.equal(JSON.parse(stdout).personen[0].vermietungCent, 353100);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("Umsatzsteuer: Portalgebühr und Verweis statt EÜR", () => {
  assert.match(cli("ustva", beispiel("ferienwohnung-buchungen-2025.json"), "--zeitraum", "2025-Q3").stdout, /262,20 €/);
  assert.match(cli("ustva", beispiel("ferienwohnung-buchungen-2026.json"), "--zeitraum", "2026-Q3").stdout, /110,65 €/);
  const euer = cli("euer", beispiel("ferienwohnung-buchungen-2025.json"));
  assert.equal(euer.status, 1);
  assert.match(euer.stdout + euer.stderr, /keine EÜR/);
});
