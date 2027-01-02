import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Einbringung: Text, JSON und Vorlagen", () => {
  const { status, stdout, stderr } = cli("einbringung", beispiel("einbringung-2027.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^Zum Buchwert kostet der Wechsel sofort 1\.811,00 €.*\nMit vollem Wert kostet der Wechsel sofort 55\.359,02 €.*28\.833,04 €.*\nGewerbesteuer ist nicht enthalten\.\nNächster Schritt: .*15\.03\.2027/m);
  // Die kurze Ausgabe soll jemand lesen
  assert.ok(stdout.split("\n").length <= 120);
  assert.match(stdout, /Nachweis, wem .*31\.05\.2028, .*03\.06\.2031/);
  assert.match(stdout, /Anschaffungskosten deiner neuen Anteile dabei: 54\.600,00 €/);
  assert.match(stdout, /Ganzer Betrieb mit vollem Wert +123\.600,00 € +55\.359,02 € +keine Sperrfrist/);
  assert.match(stdout, /nur wenn die GmbH unter dem vollen Wert ansetzt/);
  assert.match(stdout, /bis 31\.12\.2027, versteuerst du rückwirkend für 2026 noch 147\.000,00 €.*68\.182,98 €/);
  assert.match(stdout, /UNTER WERT: 40\.000,00 €/);
  assert.match(stdout, /Vertrag beurkunden \(Notariat\).*Letzter Tag: 31\.08\.2027/);
  assert.match(stdout, /sendet nichts/);
  assert.match(stdout, /Ansatz bei der GmbH 29/);
  // Was Geld kostet, wenn man es übersieht, steht im Text
  assert.match(stdout, /jeder Vertrag muss einzeln übergehen.*Buchwert für den ganzen Betrieb weg/);
  assert.match(stdout, /Verkauft die Holding in der ersten Frist die GmbH oder verkaufst du dann Anteile an der Holding, versteuerst du/);
  assert.match(stdout, /Gewerbeverlust deines Betriebs geht nicht auf die GmbH über/);
  assert.match(stdout, /33\.000,00 €, schon abgezogen\./);
  assert.match(stdout, /mit vollem Wert fällt bei dir als Person keine Gewerbesteuer an/);
  // Was im Text fehlt, steht im JSON
  const json = JSON.parse(cli("einbringung", beispiel("einbringung-2027.json"), "--json").stdout);
  assert.equal(json.einbringung.reservenCent, 14_700_000);
  assert.equal(json.einbringung.jahre.length, 7);
  assert.ok(json.quellen.length > 0 && json.einzelheiten.some((x: string) => /nur einen Teil der Anteile/.test(x)));
  assert.doesNotMatch(stdout, /\nQuellen:|https:|Tabelle oben/);
  assert.match(cli("einbringung", beispiel("einbringung-2027.json"), "--schreiben").stdout, /--- Antrag der GmbH ---/);
});

test("Einbringung: falsche Aufrufe", () => {
  assert.equal(cli("einbringung").status, 2);
  assert.equal(cli("einbringung", beispiel("einbringung-2027.json"), "--jahr", "2027").status, 2);
  assert.equal(cli("einbringung", beispiel("anteilstausch-2026.json")).status, 1);
});
