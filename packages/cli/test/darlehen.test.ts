import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/darlehen-2026.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Darlehen: Text und JSON", () => {
  const { status, stdout, stderr } = cli("darlehen", beispiel, "--jahr", "2026");
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Zinsen für dieses Jahr +825,00 €/);
  assert.match(stdout, /Offenes Darlehen am Jahresende +18\.000,00 €/);
  assert.match(stdout, /persönlichen Steuersatz/);
  assert.match(stdout, /legt das Programm nicht fest/);
  assert.match(stdout, /sendet nichts/);
  const e = JSON.parse(cli("darlehen", beispiel, "--jahr", "2026", "--json").stdout);
  assert.deepEqual([e.jahreswerte.zinsenEntstandenCent, e.jahreswerte.kapitalEndeCent, e.plan.zinsenCent], [82500, 1800000, 195000]);
});

test("Darlehen: Familie ohne Zinsen, langer Plan gekürzt", () => {
  const ordner = mkdtempSync(join(tmpdir(), "darlehen-"));
  try {
    const { gesellschaft: _, ...d } = JSON.parse(readFileSync(beispiel, "utf8"));
    const datei = join(ordner, "familie.json");
    writeFileSync(datei, JSON.stringify({
      ...d, fall: "familie", zinssatz: "0", vergleichszins: null, zahlungen: null, nehmerZiehtZinsenAb: false, familie: { unabhaengig: true, fuerAnschaffung: false },
      rueckzahlung: { art: "gleiche-tilgung", rhythmus: "monat", ersteZahlung: "2026-05-01", ende: null, betrag: "500,00" },
    }));
    const { stdout, stderr } = cli("darlehen", datei, "--jahr", "2026");
    assert.match(stdout, /möglicher Wert einer Schenkung/, stderr);
    assert.match(stdout, /48 Zahlungen\. Alle stehen in der Ausgabe mit --json/);
    assert.match(stdout, /\n 12 .*\n *…\n 37 /);
    assert.match(stdout, /\n 48 .* 0,00 €\n/);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("Darlehen: falsche Aufrufe", () => {
  assert.match(cli("darlehen", "--jahr", "2026").stderr, /Die Datei mit deinen Angaben fehlt/);
  assert.equal(cli("darlehen", beispiel).status, 2);
  assert.equal(cli("darlehen", beispiel, "--jahr", "26").status, 2);
  assert.equal(cli("schenkung", beispiel, "--jahr", "2026").status, 2);
  assert.match(cli("darlehen", join(wurzel, "beispiel/holding-2026.json"), "--jahr", "2026").stderr, /steuern-darlehen\/1/);
});
