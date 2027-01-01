import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Immobilienverkauf: Text und JSON", () => {
  const { status, stdout, stderr } = cli("immobilienverkauf", beispiel("immobilienverkauf-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Zu versteuern: 85\.200,00 €/);
  assert.match(stdout, /Erdgeschoss +100,00 m² +frei, immer selbst bewohnt/);
  assert.match(stdout, /Erster steuerfreier Tag für den Kaufvertrag: 05\.10\.2027/);
  assert.match(stdout, /Zeile 43 +110 .* 85\.200,00 €/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("immobilienverkauf", beispiel("immobilienverkauf-2025.json"), "--json").stdout).veraeusserungen.zuVersteuernCent, 8_520_000);
});

test("Immobilienverkauf: falsche Aufrufe", () => {
  assert.equal(cli("immobilienverkauf").status, 2);
  assert.equal(cli("immobilienverkauf", beispiel("immobilienverkauf-2025.json"), "--jahr", "2025").status, 2);
  assert.equal(cli("immobilienverkauf", beispiel("krypto-2026.json")).status, 1);
});
