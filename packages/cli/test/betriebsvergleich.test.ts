import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
  // Die Posten gehen auf: 5.000,00 + 3.642,10 − 1.680,00 = 6.962,10
  assert.match(text, /\nKosten, die du trägst +5\.000,00 €\nSteuer auf offene Rechnungen, Lager und offene Schulden +3\.642,10 €\nÜbrige Steuer, Minus heißt gespart +-1\.680,00 €\nZusammen sofort nötig +6\.962,10 €\nZählt im Vergleich, ohne die Steuer auf offene Rechnungen, Lager und offene Schulden +3\.320,00 €\nIn der Steuer zusammen enthalten: Gewerbesteuer: 1\.234,10 €\. Einkommensteuer mit Soli: 728,00 €\.\nMinus bei „Übrige Steuer“: Deine Kosten senken den Gewinn und damit die Steuer\.\nDurch den Wechsel steigt dein Gewinn trotz der Kosten um 4\.600,00 €, auch weil offene Rechnungen oder Lager sofort zählen\./);
  assert.match(text, /„Privat übrig“ ist noch nicht alles für dich/);
  assert.match(text, /\n2027 +13\.702,20 € +17\.856,00 € +12\.655,78 €/);
  assert.match(text, /A\. Teil des Gewinns nach Steuern, der in der Firma bleibt\. Bei dir: 60 %/);
  assert.match(text, /01\.01\.2027 bis 31\.12\.2027 +147\.000,00 €/);
  assert.match(text, /keine Empfehlung/);
  assert.doesNotMatch(text, /Achtung|undefined|NaN/);
});

test("Betriebsvergleich: Spart der Wechsel zusammen Geld, steht es auch so da", async (t) => {
  const ordner = mkdtempSync(join(tmpdir(), "betriebsvergleich-"));
  t.after(() => rmSync(ordner, { recursive: true }));
  const d = JSON.parse(readFileSync(join(wurzel, WECHSEL), "utf8"));
  d.dinge = d.dinge.filter((x: { art: string }) => x.art !== "forderung");
  d.schulden = [{ name: "Offene Kosten", art: "rechnung", betrag: "12000,00" }];
  writeFileSync(join(ordner, "einbringung.json"), JSON.stringify(d));
  const text = await rufe(DATEI, "--anlage", join(ordner, "einbringung.json"));
  // 5.000 − 5.082 − 1.680 = −1.762. Gewinn: 1.000 − 5.000 − 12.000 = −16.000
  assert.match(text, /\nSteuer auf offene Rechnungen, Lager und offene Schulden, Minus heißt gespart +-5\.082,00 €\nÜbrige Steuer, Minus heißt gespart +-1\.680,00 €\nZusammen sofort, Minus heißt gespart +-1\.762,00 €\n/);
  assert.match(text, /\nDurch den Wechsel sinkt dein Gewinn um 16\.000,00 €, mit Kosten\./);
  assert.doesNotMatch(text, /sofort nötig/);
});

test("Betriebsvergleich: Senken die Kosten auch die Krankenkasse, steht es beim Minus", async (t) => {
  const ordner = mkdtempSync(join(tmpdir(), "betriebsvergleich-"));
  t.after(() => rmSync(ordner, { recursive: true }));
  const d = JSON.parse(readFileSync(join(wurzel, DATEI), "utf8"));
  d.betrieb.gewinnDavor = "78000,00";
  writeFileSync(join(ordner, "vergleich.json"), JSON.stringify(d));
  const text = await rufe(join(ordner, "vergleich.json"), "--anlage", WECHSEL);
  assert.match(text, /\nMinus bei „Übrige Steuer und Krankenkasse“: Deine Kosten senken den Gewinn und damit Steuer und Krankenkasse\./);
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
