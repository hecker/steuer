/** Die Beispiele in den Ratgebern der Website zeigen, was die genannten Befehle ausgeben. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const cli = (befehl: string) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...befehl.split(" ")], { encoding: "utf8", cwd: wurzel });
  assert.equal(status, 0, stderr);
  return stdout;
};

/** Ratgeber, Befehle und Werte, die im Text und in der Ausgabe stehen müssen. */
const faelle: [string, string[], string[]][] = [
  ["bitcoin-verkaufen-steuer", ["krypto beispiel/krypto-2026.json --jahr 2026"], ["10.02.2025", "01.09.2025", "1.480", "196", "990", "1.306", "270"]],
  ["aktien-privat-oder-holding", ["aktienvergleich beispiel/aktienvergleich-2027.json"], ["47.387,71", "9.819,77", "21.500,00", "342.281,48", "350.357,31", "39.392,99", "310.964,32", "31.317,16"]],
  [
    "darlehen-in-der-familie",
    ["darlehen beispiel/darlehen-zinslos-2027.json --jahr 2027", "darlehen beispiel/darlehen-familie-2027.json --jahr 2027", "schenkung beispiel/schenkung-zinsvorteil-2027.json"],
    ["3.300", "25.558,50", "1.800", "1.500", "11.617,50", "825"],
  ],
  ["gewinn-aus-gmbh-ausschuetten", ["ausschuettung beispiel/ausschuettung-2026.json"], ["2.933,99", "161,36", "264,06", "8.640,59", "2.000,00", "110,00", "5.890,00", "5.468,42", "263,75", "807,00"]],
  ["erbfall-finanzamt-fristen", ["erbfall beispiel/erbfall-einfach-2026.json"], ["21.01.2027", "10.03.2027", "10.06.2027", "02.08.2027"]],
];

for (const [name, befehle, werte] of faelle)
  test(`Ratgeber ${name}: Beispiel passt zur Ausgabe`, () => {
    const text = readFileSync(join(wurzel, `web/src/content/ratgeber/${name}.md`), "utf8");
    const ausgabe = befehle.map(cli).join("\n");
    for (const wert of werte) {
      assert.ok(text.includes(wert), `${wert} fehlt im Ratgeber`);
      assert.ok(ausgabe.includes(wert), `${wert} fehlt in der Ausgabe`);
    }
  });
