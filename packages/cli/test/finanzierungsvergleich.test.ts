import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/finanzierungsvergleich-2027.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Geld von den Eltern: vier Wege nebeneinander, als Text und JSON", () => {
  const { status, stdout, stderr } = cli("finanzierungsvergleich", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Darlehen an die Holding +Darlehen an das Kind +Schenkung an das Kind +Geld direkt an die Holding/);
  // Vater: 390.000 schon geschenkt, 40.000 dazu, 30.000 über dem Freibetrag × 7 %
  assert.match(stdout, /Schenkungsteuer, gesetzlicher Zins 5,5 % +0,00 € +0,00 € +2\.100,00 € +2\.100,00 €/);
  assert.match(stdout, /Schenkungsteuer, dein Vergleichszins 5 % +0,00 € +0,00 € +2\.100,00 € +2\.100,00 €/);
  assert.match(stdout, /Eltern +\+14\.435,00 € +\+14\.435,00 € +-100\.000,00 € +-100\.000,00 €/);
  // Kein Satz steht zweimal da.
  const saetze = stdout.split("\n").filter((z) => z.startsWith("- "));
  assert.deepEqual(saetze.filter((z, i) => saetze.indexOf(z) !== i), []);
  assert.ok(stdout.split("\n").length < 220);
  assert.match(stdout, /Wenn ein Elternteil stirbt:/);
  assert.match(stdout, /keine Empfehlung/);
  const f = JSON.parse(cli("finanzierungsvergleich", beispiel, "--json").stdout);
  assert.equal(f.wege.length, 4);
  assert.ok(f.programm.version);
});

test("Geld von den Eltern: Text mit Kirchensteuer und mit Verlustrücktrag", () => {
  const ordner = mkdtempSync(join(tmpdir(), "eltern-"));
  try {
    const mit = (aendern: (d: Record<string, any>) => void): string => {
      const d = JSON.parse(readFileSync(beispiel, "utf8"));
      aendern(d);
      const datei = join(ordner, "vergleich.json");
      writeFileSync(datei, JSON.stringify(d));
      const { status, stdout, stderr } = cli("finanzierungsvergleich", datei);
      assert.equal(status, 0, stderr);
      return stdout;
    };
    const kirche = mit((d) => { d["kirchensteuer"] = true; });
    assert.match(kirche, /Nicht gerechnet: Darlehen an die Holding\. Jemand zahlt Kirchensteuer/);
    assert.match(kirche, /\n1\. Schenkung an das Kind\n/);
    assert.doesNotMatch(kirche, /Zinsen an die Eltern|Plan +Zinsen|Zinsvorteil beim Darlehen/);
    const verlust = mit((d) => { d["holding"].gewinn = d["holding"].gewerbeertrag = "3500,00"; });
    // 2027: 500 € Gewinn, 2028: 500 € Verlust
    assert.match(verlust, /Holding +Zinsen +Verlust zurück +Steuer ohne diese Zinsen/);
    assert.match(verlust, /\n2028 +4\.000,00 € +500,00 € /);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("Geld von den Eltern: Aufruffehler und falsche Datei", () => {
  assert.match(cli("finanzierungsvergleich").stderr, /Die Datei mit deinen Angaben fehlt/);
  assert.equal(cli("finanzierungsvergleich", beispiel, "--jahr", "2027").status, 2);
  assert.match(cli("finanzierungsvergleich", join(wurzel, "beispiel/darlehen-2026.json")).stderr, /steuern-finanzierungsvergleich\/1/);
});
