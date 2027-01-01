import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { bereitePruefungVor } from "@steuern/rechenkern";
import { pruefungText, pruefungsvorlageText } from "../src/ausgabe-pruefung.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/pruefung-2026.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
const ergebnis = bereitePruefungVor(readFileSync(beispiel, "utf8"), "2027-01-04");

test("Prüfung: Text mit den Zahlen aus beispiel/README.md", () => {
  const text = pruefungText(ergebnis);
  assert.match(text, /NACHFRAGE: Antwort bis 08\.01\.2027, noch 4 Tage/);
  assert.match(text, /Einspruch gegen die Prüfungsanordnung: bis 07\.04\.2026, ist vorbei/);
  assert.match(text, /Mitwirkungsverzögerungsgeld bis jetzt: 1\.125,00 €, höchstens 11\.250,00 €/);
  assert.match(text, /Frist des Finanzamts für dieses Jahr: bis 02\.01\.2029/);
  assert.match(text, /Einnahmenüberschussrechnung 2024 .*01\.01\.2036/);
  assert.match(text, /Rechnung der Kamera.*01\.01\.2041/);
});

test("Prüfung: Vorlagen als Text, nicht passende brechen ab", () => {
  assert.match(pruefungsvorlageText(ergebnis, "antwort"), /^Vorlage, nur verwenden[\s\S]*Wofür wurde die Kamera gekauft\?/);
  assert.match(pruefungsvorlageText(ergebnis, "anzeige"), /§ 153 AO/);
  assert.throws(() => pruefungsvorlageText(ergebnis, "verschiebung"));
});

test("Prüfung: Aufrufe", () => {
  const { status, stdout, stderr } = cli("pruefung", beispiel, "--json");
  assert.equal(status, 0, stderr);
  assert.equal(JSON.parse(stdout).aussenpruefung.mitwirkung.verzoegerungsgeldCent, 112_500);
  assert.match(cli("pruefung", beispiel, "--vorlage", "verfahrensdokumentation").stdout, /\[offen: bitte beschreiben\]/);
  const falsch = cli("pruefung", beispiel, "--vorlage", "fristverlaengerung");
  assert.deepEqual([falsch.status, falsch.stdout], [1, ""]);
  assert.match(falsch.stderr, /^Abgebrochen/);
  for (const args of [["--vorlage", "gibtesnicht"], ["--json", "--vorlage", "antwort"], ["--stand", "x"], ["--schreiben"]]) assert.equal(cli("pruefung", beispiel, ...args).status, 2, args.join(" "));
  assert.match(cli("pruefung", join(wurzel, "beispiel/holding-2026.json")).stderr, /steuern-pruefung\/1/);
});
