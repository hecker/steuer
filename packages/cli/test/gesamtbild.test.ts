/** Der Befehl rechnet mit dem heutigen Tag. Geprüft wird deshalb nur, was nicht von ihm abhängt. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/gesamtbild");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Gesamtbild: Text und JSON", () => {
  const { status, stdout, stderr } = cli("gesamtbild", beispiel, "--jahr", "2026");
  assert.equal(status, 0, stderr);
  for (const muster of [/^Gesamtbild 2026 für Jonna Felsenmeer/, /100 % an Felsenmeer Holding UG/, /02\.08\.2027 +Einkommensteuererklärung 2026 abgeben/, /Wo sich zwei Dinge berühren/, /Noch keine gerechnet/, /Die Holdingdatei 2026 fehlt im Ordner/, /sendet nichts/]) assert.match(stdout, muster);
  const g = JSON.parse(cli("gesamtbild", beispiel, "--jahr", "2026", "--json").stdout);
  assert.deepEqual(g.steuerpflichtige.map((s: { art: string }) => s.art), ["person", "gesellschaft", "gesellschaft"]);
});

test("Gesamtbild mit allen Dateien: Geldflüsse und Summe der Steuern", () => {
  const ordner = join(wurzel, "beispiel/gesamtbild-steuern");
  const { status, stdout, stderr } = cli("gesamtbild", ordner, "--jahr", "2026");
  assert.equal(status, 0, stderr);
  for (const muster of [/Entnahme +18\.000,00 € +du selbst, keine Steuer/, /Tilda Kranichfeld \(erfunden\) zusammen +Summe +16\.670,00 €/, /Firmen zusammen +Summe +12\.049,30 €/, /Alles zusammen +Summe +28\.719,30 €/]) assert.match(stdout, muster);
  assert.doesNotMatch(stdout, /Noch offen, deshalb/);
  // Ein anderes Jahr: keine Datei passt, also keine Summe und keine 0.
  const ohne = cli("gesamtbild", ordner, "--jahr", "2025").stdout;
  assert.match(ohne, /Noch offen, deshalb gibt es keine Summe/);
  assert.doesNotMatch(ohne, / 0,00 €/);
});

test("Gesamtbild: falsche Aufrufe und Abbruch", () => {
  assert.equal(cli("gesamtbild", beispiel).status, 2);
  assert.equal(cli("gesamtbild", "--jahr", "2026").status, 2);
  const { status, stderr } = cli("gesamtbild", join(wurzel, "beispiel/fristen"), "--jahr", "2026");
  assert.equal(status, 1);
  assert.match(stderr, /In keiner Akte steht „gesamtbild“/);
});
