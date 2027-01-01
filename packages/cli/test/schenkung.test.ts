import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/schenkung-2026.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Schenkung: Text, JSON und Brief", () => {
  const { status, stdout, stderr } = cli("schenkung", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Voraussichtliche Steuer: 5\.550,00 €/);
  assert.match(stdout, /bis 22\.02\.2027/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("schenkung", beispiel, "--json").stdout).steuerCent, 555000);
  assert.doesNotMatch(stdout, /durch den Schenker/);
  assert.match(cli("schenkung", beispiel, "--schreiben").stdout, /Anzeige einer Schenkung nach § 30 ErbStG[\s\S]*03\.05\.2021/);
});

test("Schenkung einer Immobilie: Rechenweg und Tage", () => {
  const { status, stdout, stderr } = cli("schenkung", join(wurzel, "beispiel/schenkung-immobilie-2027.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Voraussichtliche Steuer: 2\.800,00 €/);
  assert.match(stdout, /mal 11,179 \(Frau, 70 Jahre\)\s+335\.370,00 €/);
  assert.match(stdout, /Diese Tage merken:\n- 20\.05\.2029: [^\n]+\n- 15\.03\.2032: /);
});

test("Ehepartner erbt: Hausrat und Zugewinn", () => {
  const { status, stdout, stderr } = cli("schenkung", join(wurzel, "beispiel/erbfall-ehepartner-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Voraussichtliche Steuer: 1\.778,00 €/);
  assert.match(stdout, /Zugewinnausgleich, höchstens der Erwerb\s+-484\.493,00 €/);
});

test("Ehepartner erbt: Witwenrente und Ferienhaus im Ausland", () => {
  const datei = join(wurzel, "beispiel/erbfall-ausland-2026.json");
  const { status, stdout, stderr } = cli("schenkung", datei);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Voraussichtliche Steuer: 21\.654,00 €/);
  assert.match(stdout, /Spanien: angerechnet\s+-6\.187,00 €/);
  assert.match(cli("schenkung", datei, "--schreiben").stdout, /Spanien: 9\.000,00 €, entstanden am 10\.02\.2026/);
});

test("Erbe nach einer Adoption: Zeilen der Steuererklärung", () => {
  const { status, stdout, stderr } = cli("schenkung", join(wurzel, "beispiel/erbfall-erklaerung-2026.json"));
  assert.equal(status, 0, stderr);
  // 300.000,80 + 310.000 + 3.000 − 2.000,40 − 16.200 − 400.000 = 194.800,40 €, 11 % von 194.800 €
  assert.match(stdout, /Voraussichtliche Steuer: 21\.428,00 €/);
  assert.match(stdout, /Erbschaftsteuererklärung\s+92\s+Steuerschulden des Verstorbenen\s+2\.001,00 €/);
});

test("Ehepartner erbt GmbH-Anteil, Hausrat und Geld, mit Zugewinn", () => {
  const { status, stdout, stderr } = cli("schenkung", join(wurzel, "beispiel/erbfall-firmenanteil-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Voraussichtliche Steuer: 25\.333,00 €/);
  assert.match(stdout, /Zugewinnausgleich, höchstens der Erwerb\s+-732\.677,00 €/);
});

test("Schenkung: falsche Aufrufe", () => {
  assert.equal(cli("schenkung", beispiel, "--xml").status, 2);
  assert.equal(cli("schenkung", beispiel, "--json", "--schreiben").status, 2);
  assert.match(cli("schenkung", join(wurzel, "beispiel/holding-2026.json")).stderr, /steuern-schenkung\/1/);
});

test("Schenkung: GmbH-Anteil mit Steuerbefreiung und Fristen", () => {
  const { status, stdout, stderr } = cli("schenkung", join(wurzel, "beispiel/schenkung-firmenanteil-2026.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Voraussichtliche Steuer: 3\.640,00 €/);
  assert.match(stdout, /Wert 1\.600\.000,00 €, davon steuerfrei 1\.248\.000,00 €/);
  assert.match(stdout, /Danach 5 Jahre aufpassen, bis 01\.09\.2031/);
  assert.match(stdout, /mindestens 1\.440\.000,00 €.*Anzeige bis 01\.03\.2032/);
  assert.match(stdout, /1 BvR 804\/22/);
  assert.doesNotMatch(cli("schenkung", beispiel).stdout, /Quellen:[^]*(§ 13b ErbStG|§ 20\d BewG):/);
});

test("schenkung mit Nachsteuer: Anteil zur Hälfte im zweiten Jahr verkauft", () => {
  const { status, stdout, stderr } = cli("schenkung", join(wurzel, "beispiel/schenkung-nachsteuer-2025.json"));
  assert.equal(status, 0, stderr);
  // 1.200.000 €: 45.000 − 20.000 = 25.000 €, wie Klasse I mit 7 % = 1.750
  assert.match(stdout, /Steuer vor dem Verstoß: 1\.750,00 €/);
  // Verkauft 600.000 €: vom Abschlag 510.000 bleibt ein Fünftel. 498.000 − 20.000 = 478.000 €, 25 % = 119.500
  assert.match(stdout, /Voraussichtliche Nachsteuer: 117\.750,00 €/);
  assert.match(stdout, /bis 07\.01\.2027: Verkauf vom 07\.12\.2026/);
  // Zwei Anzeigen: Die der Schenkung darf nicht wie die des Verkaufs klingen
  assert.match(stdout, /^Anzeige der Schenkung beim Finanzamt: /m);
  assert.doesNotMatch(stdout, /^Anzeige beim Finanzamt/m);
});
