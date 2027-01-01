import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
const PRIVAT = beispiel("firmenverkauf-2026.json");
const HOLDING = beispiel("firmenverkauf-holding-2027.json");
const TAUSCH = ["--anlage", beispiel("anteilstausch-2026.json")];
const WECHSEL = beispiel("beteiligungswechsel-2027.json");

test("Firmenverkauf privat: Text und JSON", () => {
  const { status, stdout, stderr } = cli("firmenverkauf", PRIVAT);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /362\.822,22 €/);
  assert.match(stdout, /127\.177,78 €/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("firmenverkauf", PRIVAT, "--json").stdout).bleibtCent, 36282222);
});

test("Firmenverkauf über die Holding: Sperrfrist steht im Text", () => {
  const { status, stdout, stderr } = cli("firmenverkauf", HOLDING, ...TAUSCH);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Bleibt in der Holding: 1\.016\.538,79 €, ohne die Steuer des Gründers unten/);
  assert.match(stdout, /ACHTUNG: Der Verkauf verletzt die Sperrfrist/);
  assert.match(stdout, /420\.000,00 €/);
});

test("Firmenverkauf: falsche Aufrufe", () => {
  assert.match(cli("firmenverkauf", HOLDING).stderr, /Häng die Anteilstauschdatei an/);
  assert.equal(cli("firmenverkauf").status, 2);
  assert.equal(cli("firmenverkauf", HOLDING, ...TAUSCH, ...TAUSCH).status, 2);
  assert.equal(cli("firmenverkauf", PRIVAT, "--xml").status, 2);
});

test("Beteiligungswechsel: Text, JSON und falsche Aufrufe", () => {
  const { status, stdout, stderr } = cli("beteiligungswechsel", WECHSEL);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Seit 01\.07\.2022 erworben: Nordlicht Kapital GmbH \(erfunden\), zusammen 60,00 %/);
  assert.match(stdout, /FÄLLT ZUSAMMEN WEG +400\.000,00 € +365\.000,00 €/);
  assert.match(stdout, /- erfüllt: Der Betrieb lief ohne Pause/);
  assert.doesNotMatch(stdout, /erfüllt: Der Betrieb wurde eingestellt/);
  assert.equal(JSON.parse(cli("beteiligungswechsel", WECHSEL, "--json").stdout).schritte.length, 3);
  assert.equal(cli("beteiligungswechsel", WECHSEL, ...TAUSCH).status, 2);
  assert.match(cli("beteiligungswechsel", PRIVAT).stderr, /„format“ muss/);
});
