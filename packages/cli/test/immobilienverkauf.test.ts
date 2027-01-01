import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
  assert.match(stdout, /Nach zehn Jahren, erster steuerfreier Tag für den Kaufvertrag: 05\.10\.2027/);
  assert.match(stdout, /Zeile 43 +110 .* 85\.200,00 €/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("immobilienverkauf", beispiel("immobilienverkauf-2025.json"), "--json").stdout).veraeusserungen.zuVersteuernCent, 8_520_000);
});

test("Immobilienverkauf: Nach dem Auszug steht der freie Verkauf neben den zehn Jahren", (t) => {
  const ordner = mkdtempSync(join(tmpdir(), "immobilienverkauf-"));
  t.after(() => rmSync(ordner, { recursive: true }));
  const d = JSON.parse(readFileSync(beispiel("immobilienverkauf-2025.json"), "utf8"));
  d.objekte = [{ ...d.objekte[0], verkauf: null, teile: [{ name: "Haus", flaeche: "160,00", abschreibung: "0,00", nutzung: [{ ab: "2018-08-01", art: "eigen" }, { ab: "2026-10-01", art: "leer-nach-auszug" }] }] }];
  const pfad = join(ordner, "plan.json");
  writeFileSync(pfad, JSON.stringify(d));
  const { status, stdout, stderr } = cli("immobilienverkauf", pfad);
  assert.equal(status, 0, stderr);
  // Der 15.06.2028 ist Fronleichnam.
  assert.match(stdout, /Nach zehn Jahren, erster steuerfreier Tag für den Kaufvertrag: 17\.06\.2028/);
  assert.match(stdout, /Frei durch eigene Nutzung: schon ab \d\d\.\d\d\.\d{4}, wenn es bis zur Übergabe leer bleibt und du nachweisen kannst/);
});

test("Immobilienverkauf: falsche Aufrufe", () => {
  assert.equal(cli("immobilienverkauf").status, 2);
  assert.equal(cli("immobilienverkauf", beispiel("immobilienverkauf-2025.json"), "--jahr", "2025").status, 2);
  assert.equal(cli("immobilienverkauf", beispiel("krypto-2026.json")).status, 1);
});
