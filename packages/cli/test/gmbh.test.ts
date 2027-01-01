import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const buchungen = join(wurzel, "beispiel/gmbh-2026.json");
const angaben = ["--angaben", join(wurzel, "beispiel/gmbh-abschluss-2026.json")];
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("GmbH: Text, JSON und Saldenliste", () => {
  const { status, stdout, stderr } = cli("gmbh", buchungen, ...angaben);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Jahresüberschuss: 10\.919,15 €/);
  assert.match(stdout, /Gewerbesteuer bei Hebesatz 410 % +2\.238,60 €/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("gmbh", buchungen, ...angaben, "--json").stdout);
  assert.equal(a.art, "gmbh");
  assert.equal(a.bilanz.summeCent, 5886500);
  assert.match(cli("gmbh", buchungen, ...angaben, "--saldenliste").stdout, /^1020;3150,00;Geräte, Möbel und andere Anlagen\n/);
});

test("GmbH: falsche Aufrufe", () => {
  assert.match(cli("gmbh", buchungen).stderr, /Bitte die Abschlussdatei angeben/);
  assert.equal(cli("gmbh", buchungen, ...angaben, "--ebilanz").status, 2);
  assert.equal(cli("euer", buchungen, ...angaben).status, 2);
  assert.match(cli("euer", buchungen).stderr, /Befehl „gmbh“/);
  const vertauscht = cli("gmbh", buchungen, "--angaben", buchungen);
  assert.equal(vertauscht.status, 1);
  assert.match(vertauscht.stderr, /Unbekanntes Format/);
});
