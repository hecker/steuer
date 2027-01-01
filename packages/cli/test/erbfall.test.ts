import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { berechneErbfall } from "@steuern/rechenkern";
import { erbfallText } from "../src/ausgabe-erbfall.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/erbfall-2026.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
const text = (heute: string, rest: Record<string, unknown> = {}): string => erbfallText(berechneErbfall(JSON.stringify({ ...JSON.parse(readFileSync(beispiel, "utf8")), ...rest }), heute));

test("Erbfall: Befehl mit Text und JSON", () => {
  const { status, stdout, stderr } = cli("erbfall", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Testament, Erbvertrag und Pflichtteil gehören zu einem Notariat oder Anwalt/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("erbfall", beispiel, "--json").stdout).schritte.find((s: { id: string }) => s.id === "ausschlagen").frist, "2027-01-29");
});

test("Erbfall: Dringendes oben, verpasste Frist als Warnung", () => {
  const vorher = text("2027-01-29");
  assert.match(vorher, /1\. Entscheiden, ob du das Erbe ausschlägst\n {3}Bis 29\.01\.2027/);
  assert.doesNotMatch(vorher, /WICHTIG/);
  assert.match(text("2027-01-30").split("\n").slice(0, 4).join("\n"), /WICHTIG: Die Frist zum Ausschlagen war/);
  assert.match(text("2027-03-02", { entscheidung: "angenommen" }), /War fällig am 01\.03\.2027[\s\S]*hol es jetzt nach/);
  assert.match(text("2027-01-02", { bekanntgabe: null }), /Die Frist läuft noch nicht/);
  assert.match(text("2027-01-02", { erledigt: ["depot"] }), /Erledigt:\n- Der Bank sagen/);
});

test("Erbfall: falsche Aufrufe", () => {
  assert.equal(cli("erbfall", beispiel, "--xml").status, 2);
  assert.equal(cli("erbfall", beispiel, "--schreiben").status, 2);
  assert.match(cli("erbfall").stderr, /Datei/);
  assert.match(cli("erbfall", join(wurzel, "beispiel/schenkung-2026.json")).stderr, /steuern-erbfall\/1/);
});
