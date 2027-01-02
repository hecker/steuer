import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

const wurzel = join(import.meta.dirname, "../../..");
const rufe = async (...args: string[]): Promise<string> => (await promisify(execFile)(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), "betriebsvergleich", ...args], { cwd: wurzel, maxBuffer: 1e8 })).stdout;
const DATEI = "beispiel/betriebsvergleich-2027.json";
const WECHSEL = "beispiel/einbringung-2027.json";

test("Betriebsvergleich: Ausgabe mit den Kosten des Wechsels", async () => {
  const text = await rufe(DATEI, "--anlage", WECHSEL);
  // Zuerst die zwei Sätze, dann wann es wieder drin ist
  assert.match(text.split("\n")[2]!, /^A\. Bleiben jedes Jahr 60 % .*„GmbH unter der Holding“ vorn/);
  assert.match(text.split("\n")[3]!, /^B\. Brauchst du am Ende alles privat, liegt „Selbstständig bleiben“ vorn/);
  assert.match(text, /\nGmbH unter der Holding: Die Kosten des Wechsels sind in A ab Ende 2029 wieder drin, in B in den gerechneten Jahren nicht\./);
  assert.match(text, /\nWechsel, einmal +0,00 € +-3\.320,00 € +-3\.320,00 €/);
  assert.match(text, /\nGewerbesteuer +1\.234,10 €\nEinkommensteuer mit Soli +728,00 €\nZusammen sofort nötig +6\.962,10 €\nDavon nur früher, kommt als Selbstständiger später auch +3\.642,10 €\nZählt im Vergleich +3\.320,00 €/);
  assert.match(text, /„Privat übrig“ ist noch nicht alles für dich/);
  assert.match(text, /\n2027 +13\.702,20 € +17\.856,00 € +12\.655,78 €/);
  assert.match(text, /A\. Teil des Gewinns nach Steuern, der in der Firma bleibt\. Bei dir: 60 %/);
  assert.match(text, /01\.01\.2027 bis 31\.12\.2027 +147\.000,00 €/);
  assert.match(text, /keine Empfehlung/);
  assert.doesNotMatch(text, /Achtung|undefined|NaN/);
});

test("Betriebsvergleich: ohne Einbringungsdatei ein Zwischenstand, als JSON mit Quellen", async () => {
  const [text, json] = await Promise.all([rufe(DATEI), rufe(DATEI, "--json")]);
  assert.match(text, /Achtung: Was der Wechsel selbst kostet, fehlt noch, auch die Steuer darauf\./);
  assert.doesNotMatch(text, /Wechsel, einmal|wieder drin/);
  const v = JSON.parse(json);
  assert.equal(v.wechsel, null);
  assert.ok(v.quellen.every((q: { url: string }) => q.url.startsWith("https://")));
});

test("Betriebsvergleich: fehlende Datei und zu viele Anlagen", async () => {
  await assert.rejects(rufe(), /Die Datei mit deinen Angaben fehlt\./);
  await assert.rejects(rufe(DATEI, "--anlage", WECHSEL, "--anlage", WECHSEL), /nur eine Anlage: die Einbringungsdatei/);
});
