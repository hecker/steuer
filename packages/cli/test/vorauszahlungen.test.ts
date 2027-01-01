import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/vorauszahlungen-2027.json");
const atelier = join(wurzel, "beispiel/vorauszahlungen-atelier-2026.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Vorauszahlungen: Text, JSON und Briefe", () => {
  const { status, stdout, stderr } = cli("vorauszahlungen", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Das ist eine Schätzung mit deinen Annahmen, kein Steuerbescheid/);
  assert.match(stdout, /Jeden Monat zurücklegen: 2\.078,00 €, zum ersten Mal jetzt, dann am Monatsanfang bis 12\/2027/);
  assert.match(stdout, /Einkommensteuer: 901,00 € je Termin/);
  assert.match(stdout, /18\.05\.2027\s+Gewerbesteuer, 2\. Rate/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("vorauszahlungen", beispiel, "--json").stdout).ruecklage.jeMonatCent, 207800);
  assert.match(cli("vorauszahlungen", beispiel, "--schreiben").stdout, /^Vorlage, nur verwenden[\s\S]*Finanzamt Beispielstadt[\s\S]*Steueramt/);
});

test("Vorauszahlungen: Gewinn und Umsatzsteuer aus der Buchungsdatei", () => {
  const { stdout } = cli("vorauszahlungen", atelier, "--anlage", join(wurzel, "beispiel/atelier-2026.json"));
  assert.match(stdout, /Erwarteter Gewinn 2026: 32\.820,00 €/);
  assert.match(stdout, /10\.04\.2026\s+Umsatzsteuer 1\. Quartal 2026\s+672,60 €/);
});

test("Vorauszahlungen: falsche Aufrufe", () => {
  assert.match(cli("vorauszahlungen", atelier).stderr, /Buchungsdatei/);
  assert.equal(cli("vorauszahlungen").status, 2);
  assert.equal(cli("vorauszahlungen", beispiel, "--xml").status, 2);
  assert.equal(cli("vorauszahlungen", beispiel, "--json", "--schreiben").status, 2);
  assert.equal(cli("vorauszahlungen", atelier, "--anlage", beispiel, "--anlage", beispiel).status, 2);
  assert.match(cli("vorauszahlungen", join(wurzel, "beispiel/holding-2026.json")).stderr, /steuern-vorauszahlungen\/1/);
});
