import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Verluste: Text, JSON, Vergleich und falsche Aufrufe", () => {
  const { status, stdout, stderr } = cli("verluste", beispiel("verluste-2026.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /kommen 6\.071,00 € zurück/);
  assert.match(stdout, /Kommt zurück[\s\S]*So kommt das Geld: Gib die Steuererklärung für 2026[\s\S]*Rücktrag oder Verzicht:/);
  assert.match(stdout, /bringt der VERZICHT mehr/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("verluste", beispiel("verluste-gmbh-2026.json"), "--json").stdout).ruecktrag.mitRuecktrag.erstattungCent, 1107750);
  assert.match(cli("verluste", beispiel("verluste-bescheid-2025.json"), "--anlage", beispiel("holding-2026.json")).stdout, /14\.200,00 €\s+14\.200,00 €\s+stimmt/);
  assert.equal(cli("verluste").status, 2);
  assert.equal(cli("verluste", beispiel("verluste-2026.json"), "--xml").status, 2);
});
