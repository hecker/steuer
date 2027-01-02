import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Anlage N: Text und JSON", () => {
  const datei = join(wurzel, "beispiel/anlage-n-2026.json");
  const { status, stdout, stderr } = cli("anlage-n", datei);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Einkünfte +45\.074,85 €/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anlage-n", datei, "--json").stdout);
  assert.deepEqual([a.art, a.einkuenfteCent, a.programm.version !== undefined], ["anlage-n", 4507485, true]);
  assert.equal(cli("anlage-n").status, 2);
  assert.match(cli("anlage-n", join(wurzel, "beispiel/holding-2026.json")).stderr, /Unbekanntes Format/);
});

test("Anlage KAP: Text und JSON", () => {
  const datei = join(wurzel, "beispiel/anlage-kap-2026.json");
  const { status, stdout, stderr } = cli("anlage-kap", datei);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Nachzahlung: 166,93 €\./);
  assert.match(stdout, /5 Stück vom 02\.06\.2025/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anlage-kap", datei, "--json").stdout);
  assert.deepEqual([a.art, a.nachzahlungCent, a.programm.version !== undefined], ["anlage-kap", 16693, true]);
  const fonds = cli("anlage-kap", join(wurzel, "beispiel/anlage-kap-inv-2025.json")).stdout;
  for (const teil of [/Nachzahlung: 750,71 €/, / 14 +330 +Gewinne und Verluste aus Verkäufen, Aktienfonds +5\.147,97 € +3\.603,58 €/, /gekauft im Juli 2024, 6\/12: 48,09 € \(Zeile 45\)/, /Vorabpauschalen 312,00 € \(Zeile 53\) = 4\.668,00 € \(Zeile 54\)/]) assert.match(fonds, teil);
  assert.match(cli("anlage-kap", join(wurzel, "beispiel/anlage-n-2026.json")).stderr, /Unbekanntes Format/);
});
