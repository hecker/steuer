import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Umzug ins Ausland: Text und JSON", () => {
  const { status, stdout, stderr } = cli("wegzug", beispiel("wegzug-2026.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /135\.236,58 € Steuer aus, obwohl du nichts verkaufst/);
  assert.match(stdout, /1 +30\.12\.2027 +18\.186,90 €/);
  assert.match(stdout, /6 +31\.07\.2032 +18\.186,85 € +Samstag, zahl bis 30\.07\.2032/);
  assert.match(stdout, /bis 30\.06\.2033 wieder nach Deutschland/);
  assert.match(stdout, /im letzten Jahr der Frist.*Ausschüttungen dürfen zusammen nicht über 25 % des Werts/);
  assert.match(stdout, /auch wenn über deinen Antrag noch nicht entschieden ist/);
  assert.match(stdout, /Soli auf die Anteile von 7\.928,58 €/);
  assert.match(stdout, /Geschäftsleitung Sandvoss Beteiligungen GmbH: vorher klären/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("wegzug", beispiel("wegzug-2026.json"), "--json").stdout).steuer.einkommensteuerCent, 12_730_800);
});

test("Umzug ins Ausland: falsche Aufrufe", () => {
  assert.equal(cli("wegzug").status, 2);
  assert.equal(cli("wegzug", beispiel("wegzug-2026.json"), "--xml").status, 2);
  assert.equal(cli("wegzug", beispiel("holding-2026.json")).status, 1);
});

test("Holding und Anteilstausch weisen auf den Befehl hin", () => {
  assert.match(cli("holding", beispiel("holding-2026.json")).stdout, /Prüf die Steuer vor dem Umzug mit dem Befehl „wegzug“/);
  assert.match(cli("anteilstausch", beispiel("anteilstausch-2026.json")).stdout, /rechnet der Befehl „wegzug“/);
});
