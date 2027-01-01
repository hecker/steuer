import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/vermietung-2025.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Anlage V: Text und JSON", () => {
  const { status, stdout, stderr } = cli("anlage-v", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Überschuss: 609,10 €/);
  assert.match(stdout, / +35 +30 +Abschreibung des Gebäudes, linear +3\.200,00 € +3200 €/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anlage-v", beispiel, "--json").stdout);
  assert.equal(a.art, "anlage-v");
  assert.equal(a.ueberschussCent, 60910);
});

test("Anlage V für mehrere Objekte: Text und JSON", () => {
  const mehrere = join(wurzel, "beispiel/vermietungen-2025.json");
  const { status, stdout, stderr } = cli("anlage-v", mehrere);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Zusammen Überschuss: 4\.820,00 €/);
  assert.match(stdout, /Jonas Beispiel \(erfunden\), Überschuss: 4\.390,00 €/);
  assert.match(stdout, / +86 +20 +Anteil Mara Beispiel \(erfunden\) \(1\/2\) +430 €/);
  assert.match(stdout, /aus 2025: 9\.000,00 € auf 3 Jahre, jetzt 3\.000,00 €, danach noch 6\.000,00 € bis 2027/);
  assert.match(stdout, /Umgelegte Kosten +900,00 € +1\.140,00 € +auffällig/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anlage-v", mehrere, "--json").stdout);
  assert.deepEqual([a.art, a.objekte.length, a.summe.ueberschussCent], ["anlagen-v", 2, 482000]);
});

test("Anlage V: falsche Aufrufe", () => {
  assert.match(cli("anlage-v").stderr, /Die Vermietungsdatei fehlt/);
  assert.equal(cli("anlage-v", beispiel, "--zeitraum", "2025-Q1").status, 2);
  const falsch = cli("anlage-v", join(wurzel, "beispiel/atelier-2025.json"));
  assert.equal(falsch.status, 1);
  assert.match(falsch.stderr, /Unbekanntes Format/);
});
