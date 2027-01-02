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

test("GmbH und Holding im Gründungsjahr: Eröffnungsbilanz und kurzes Jahr im Text", () => {
  const gmbh = ["gmbh", join(wurzel, "beispiel/gmbh-gruendung-2026.json"), "--angaben", join(wurzel, "beispiel/gmbh-gruendung-abschluss-2026.json")];
  const text = cli(...gmbh).stdout;
  assert.match(text, /Eröffnungsbilanz am 10\.04\.2026/);
  assert.match(text, /Gezeichnetes Kapital 25\.000,00 €, davon noch nicht eingefordert 12\.500,00 €/);
  assert.match(text, /Gewinn- und Verlustrechnung 10\.04\.2026 bis 31\.12\.2026/);
  assert.match(text, /Kosten vor Beginn der Gewerbesteuer +1\.900,00 €/);
  assert.match(text, /Jahresüberschuss: 12\.086,38 €/);
  const jahr = cli(...gmbh, "--ebilanz", ...OHNE_AUSZUG);
  assert.match(jahr.stdout, /fiscalPreviousYearBegin contextRef="D-AKTJAHR" xsi:nil="true"/);
  for (const args of [gmbh, ["holding", join(wurzel, "beispiel/holding-gruendung-2026.json")]]) {
    const eroeffnung = cli(...args, "--ebilanz", "--eroeffnung");
    assert.equal(eroeffnung.status, 0, eroeffnung.stderr);
    assert.match(eroeffnung.stdout, /^<\?xml[^]*statementType\.EB [^]*<\/xbrli:xbrl>\n$/);
    assert.match(eroeffnung.stderr, /nicht mit ERiC geprüft/);
    assert.match(eroeffnung.stderr, /Tag beim Notar\. Das ist eine Annahme/);
    assert.match(cli(...args).stdout, /Tag beim Notar\. Das ist eine Annahme/);
  }
  assert.equal(cli(...gmbh, "--eroeffnung").status, 2);
  assert.equal(cli(...gmbh, "--ebilanz", "--eroeffnung", ...OHNE_AUSZUG).status, 2);
  assert.match(cli("gmbh", buchungen, ...angaben, "--ebilanz", "--eroeffnung").stderr, /nur im Gründungsjahr/);
  assert.match(cli("holding", join(wurzel, "beispiel/holding-gruendung-2026.json")).stdout, /Eröffnungsbilanz am 03\.08\.2026[\s\S]*Jahresfehlbetrag +-967,00 €/);
  assert.doesNotMatch(cli("gmbh", buchungen, ...angaben).stdout, /Eröffnungsbilanz am|vor Beginn der Gewerbesteuer/);
});
