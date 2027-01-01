import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/liquidation-2027.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Liquidation: Text und JSON", () => {
  const { status, stdout, stderr } = cli("liquidation", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Verteilen ist erlaubt ab: 02\.02\.2028/);
  assert.match(stdout, /Steuern der GmbH auf die Liquidation: 4\.538,62 €/);
  assert.match(stdout, /Zu verteilen am 28\.04\.2028: 73\.181,38 €/);
  assert.match(stdout, /Überweisung\s+60\.473,54 €/);
  assert.match(stdout, /keine Empfehlung/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("liquidation", beispiel, "--json").stdout).auskehrung.gesamtCent, 7_318_138);
});

test("Liquidation: laufende Sperrfrist steht ganz oben, Abbruch mit Grund", () => {
  const ordner = mkdtempSync(join(tmpdir(), "liquidation-"));
  try {
    const schreibe = (aendere: (d: Record<string, never>) => void): string => {
      const d = JSON.parse(readFileSync(beispiel, "utf8"));
      aendere(d);
      const pfad = join(ordner, "datei.json");
      writeFileSync(pfad, JSON.stringify(d));
      return pfad;
    };
    const warnung = cli("liquidation", schreibe((d: any) => { d.gesellschafter = [{ name: "Erfunden Holding UG", art: "gmbh", nennbetrag: "25000,00", buchwert: "25000,00", eingebrachtAm: "2024-06-03", hebesatz: 410, anteilSeitJahresbeginn: true }]; })).stdout;
    assert.match(warnung.split("\n").slice(0, 3).join("\n"), /Achtung, Erfunden Holding UG: Die Sperrfrist.*bis 03\.06\.2031/);
    const abbruch = cli("liquidation", schreibe((d: any) => { d.verteilung = "2028-02-01"; }));
    assert.notEqual(abbruch.status, 0);
    assert.match(abbruch.stderr, /frühestens am 02\.02\.2028/);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("Liquidation: falsche Aufrufe", () => {
  assert.equal(cli("liquidation", beispiel, "--xml").status, 2);
  assert.equal(cli("liquidation", beispiel, "--schreiben").status, 2);
  assert.match(cli("liquidation").stderr, /Datei mit deinen Angaben fehlt/);
  assert.match(cli("liquidation", join(wurzel, "beispiel/holding-2026.json")).stderr, /steuern-liquidation\/1/);
});
