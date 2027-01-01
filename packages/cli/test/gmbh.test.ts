import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const buchungen = join(wurzel, "beispiel/gmbh-2026.json");
const angaben = ["--angaben", join(wurzel, "beispiel/gmbh-abschluss-2026.json")];
const OHNE_AUSZUG = ["--ohne-auszug", "Konto von Hand verglichen"];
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
  assert.match(cli("gmbh", buchungen, ...angaben, "--saldenliste", ...OHNE_AUSZUG).stdout, /^1020;3150,00;Geräte, Möbel und andere Anlagen\n/);
});

test("GmbH: E-Bilanz-Datei auf der Ausgabe, Hinweise daneben", () => {
  const { status, stdout, stderr } = cli("gmbh", buchungen, ...angaben, "--ebilanz", ...OHNE_AUSZUG);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^<\?xml /);
  assert.match(stdout, /<\/xbrli:xbrl>\n$/);
  assert.match(stderr, /Entwurf/);
  assert.match(stderr, /Anlagenspiegel kennt nur Anlagen aus der Buchungsdatei/);
});

test("GmbH: falsche Aufrufe", () => {
  assert.match(cli("gmbh", buchungen).stderr, /Bitte die Abschlussdatei angeben/);
  assert.match(cli("euer", buchungen, "--ebilanz").stderr, /nur bei „holding“ und „gmbh“/);
  assert.match(cli("gmbh", buchungen, ...angaben, "--ebilanz", "--json").stderr, /Bitte nur eines angeben/);
  assert.equal(cli("euer", buchungen, ...angaben).status, 2);
  assert.match(cli("euer", buchungen).stderr, /Befehl „gmbh“/);
  const vertauscht = cli("gmbh", buchungen, "--angaben", buchungen);
  assert.equal(vertauscht.status, 1);
  assert.match(vertauscht.stderr, /Unbekanntes Format/);
});

test("GmbH und Holding: Hinweise zum Abschluss auch neben der Saldenliste, nie darin", () => {
  for (const args of [["gmbh", buchungen, ...angaben], ["holding", join(wurzel, "beispiel/holding-2026.json")]]) {
    const { hinweise } = JSON.parse(cli(...args, "--json").stdout);
    const { stdout, stderr } = cli(...args, "--saldenliste", ...OHNE_AUSZUG);
    assert.ok(hinweise.length > 0);
    for (const hinweis of hinweise) assert.ok(stderr.includes(`Hinweis: ${hinweis}`), hinweis);
    assert.doesNotMatch(stdout, /Hinweis/);
  }
});
