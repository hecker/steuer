import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/erbfall-2026.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Erbfall: Text und JSON", () => {
  const { status, stdout, stderr } = cli("erbfall", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Es muss nicht alles heute sein/);
  for (const tag of ["25.01.2027", "12.01.2027", "15.03.2027", "31.07.2026", "02.08.2027"]) assert.ok(stdout.includes(tag), tag);
  assert.match(stdout, /2023 +Ende 2028 +Ende 2029 +Ende 2034/);
  assert.match(stdout, /gehören zu Notariat oder Anwalt/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("erbfall", beispiel, "--json").stdout).aufgaben[0].id, "ausschlagung");
});

test("Erbfall: falsche Aufrufe", () => {
  assert.equal(cli("erbfall").status, 2);
  assert.equal(cli("erbfall", beispiel, "--schreiben").status, 2);
  assert.match(cli("erbfall", join(wurzel, "beispiel/schenkung-2026.json")).stderr, /steuern-erbfall\/1/);
});
