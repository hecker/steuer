/** Der Befehl rechnet mit dem heutigen Tag. Geprüft wird deshalb nur, was nicht von ihm abhängt. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/gesamtbild");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Gesamtbild: Text und JSON", () => {
  const { status, stdout, stderr } = cli("gesamtbild", beispiel, "--jahr", "2026");
  assert.equal(status, 0, stderr);
  for (const muster of [/^Gesamtbild 2026 für Jonna Felsenmeer/, /100 % an Felsenmeer Holding UG/, /02\.08\.2027 +Einkommensteuererklärung 2026 abgeben/, /Wo sich zwei Dinge berühren/, /Noch keine gerechnet/, /Die Holdingdatei 2026 fehlt im Ordner/, /sendet nichts/]) assert.match(stdout, muster);
  const g = JSON.parse(cli("gesamtbild", beispiel, "--jahr", "2026", "--json").stdout);
  assert.deepEqual(g.steuerpflichtige.map((s: { art: string }) => s.art), ["person", "gesellschaft", "gesellschaft"]);
});

test("Gesamtbild mit allen Dateien: Geldflüsse und Summe der Steuern", () => {
  const ordner = join(wurzel, "beispiel/gesamtbild-steuern");
  const { status, stdout, stderr } = cli("gesamtbild", ordner, "--jahr", "2026");
  assert.equal(status, 0, stderr);
  for (const muster of [/Entnahme +18\.000,00 € +du selbst, keine Steuer/, /Tilda Kranichfeld \(erfunden\) zusammen +Summe +16\.670,00 €/, /Firmen zusammen +Summe +12\.049,30 €/, /Alles zusammen +Summe +28\.719,30 €/]) assert.match(stdout, muster);
  assert.doesNotMatch(stdout, /Noch offen, deshalb/);
  // Ein anderes Jahr: keine Datei passt, also keine Summe und keine 0.
  const ohne = cli("gesamtbild", ordner, "--jahr", "2025").stdout;
  assert.match(ohne, /Noch offen, deshalb gibt es keine Summe/);
  assert.doesNotMatch(ohne, / 0,00 €/);
});

test("Ein Unterschied steht einmal da, und die Erklärung des Menschen steht in der Ausgabe", () => {
  const ordner = mkdtempSync(join(tmpdir(), "gesamtbild-"));
  try {
    cpSync(join(wurzel, "beispiel/gesamtbild-steuern"), ordner, { recursive: true });
    const aendere = (pfad: string, wie: (d: any) => void): void => {
      const d = JSON.parse(readFileSync(join(ordner, pfad), "utf8"));
      wie(d);
      writeFileSync(join(ordner, pfad), JSON.stringify(d));
    };
    for (const pfad of ["moebelbau/akte.json", "moorlicht/akte.json"]) aendere(pfad, (d) => { d.zahlungen = d.zahlungen.filter((z: { art: string }) => z.art !== "rechnung"); });
    const ohne = cli("gesamtbild", ordner, "--jahr", "2026").stdout;
    assert.equal(ohne.match(/0,00 € laut Akten/g)?.length, 1);
    assert.match(ohne, /unter „erklaerungen“/);
    assert.doesNotMatch(ohne, /Alles zusammen +Summe/);
    aendere("tilda/akte.json", (d) => { d.gesamtbild.erklaerungen = [{ jahr: 2026, von: "Moorlicht Werkstatt GmbH (erfunden)", an: "Kranichfeld Möbelbau (erfunden)", art: "rechnung", wo: "akten", betrag: "-2380,00", grund: "Bar bezahlt" }]; });
    const mit = cli("gesamtbild", ordner, "--jahr", "2026").stdout;
    assert.match(mit, /Alles zusammen +Summe +28\.719,30 €\nFehlt eine Zahlung zwischen dir und deinen Firmen in den Akten/);
    assert.match(mit.replace(/\s+/g, " "), /Von dir erklärt\. Den Grund prüft das Programm nicht: .* 2\.380,00 € fehlen in den Akten\. Grund: Bar bezahlt/);
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
});

test("Gesamtbild: falsche Aufrufe und Abbruch", () => {
  assert.equal(cli("gesamtbild", beispiel).status, 2);
  assert.equal(cli("gesamtbild", "--jahr", "2026").status, 2);
  const { status, stderr } = cli("gesamtbild", join(wurzel, "beispiel/fristen"), "--jahr", "2026");
  assert.equal(status, 1);
  assert.match(stderr, /In keiner Akte steht „gesamtbild“/);
});
