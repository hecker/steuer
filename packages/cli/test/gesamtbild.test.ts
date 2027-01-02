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
  for (const muster of [/^Gesamtbild 2026 für Jonna Felsenmeer/, /100 % an Felsenmeer Holding UG/, /02\.08\.2027 +Einkommensteuererklärung 2026 abgeben/, /Wo sich zwei Dinge berühren/, /Summe aller Steuern/, /sendet nichts/]) assert.match(stdout, muster);
  const g = JSON.parse(cli("gesamtbild", beispiel, "--jahr", "2026", "--json").stdout);
  assert.deepEqual(g.steuerpflichtige.map((s: { art: string }) => s.art), ["person", "gesellschaft", "gesellschaft"]);
});

test("Gesamtbild: falsche Aufrufe und Abbruch", () => {
  assert.equal(cli("gesamtbild", beispiel).status, 2);
  assert.equal(cli("gesamtbild", "--jahr", "2026").status, 2);
  const { status, stderr } = cli("gesamtbild", join(wurzel, "beispiel/fristen"), "--jahr", "2026");
  assert.equal(status, 1);
  assert.match(stderr, /In keiner Akte steht „gesamtbild“/);
});
