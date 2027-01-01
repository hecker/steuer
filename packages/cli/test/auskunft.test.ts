import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { berechneAuskunft } from "@steuern/rechenkern";
import { antragText, auskunftText } from "../src/ausgabe-auskunft.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/auskunft-2027.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

// Die Vorlage gibt es nur vor dem geplanten Tag. Die Kopie liegt deshalb 60 Jahre später.
function mitKopie(aendere: (d: Record<string, unknown>) => void, pruefe: (pfad: string) => void): void {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-auskunft-"));
  try {
    const d = JSON.parse(readFileSync(beispiel, "utf8").replace(/20(28|29|30)/g, (jahr) => String(Number(jahr) + 60))) as Record<string, unknown>;
    aendere(d);
    writeFileSync(join(ordner, "a.json"), JSON.stringify(d));
    pruefe(join(ordner, "a.json"));
  } finally {
    rmSync(ordner, { recursive: true });
  }
}

test("Auskunft: Text, JSON und Antrag", () => {
  const { status, stdout, stderr } = cli("auskunft", beispiel);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Voraussichtliche Gebühr: 344,00 €/);
  assert.match(stdout, /bis 02\.08\.2027/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("auskunft", beispiel, "--json").stdout).gebuehr.gebuehrCent, 34400);
  mitKopie(() => undefined, (pfad) => assert.match(cli("auskunft", pfad, "--schreiben").stdout, /Antrag auf verbindliche Auskunft nach § 89 Abs\. 2 AO[\s\S]*Geigenunterricht/));
});

test("Auskunft: zu knapp geplant, Warnung oben und über der Vorlage", () => {
  const rechne = (umsetzungAb: string) => berechneAuskunft(JSON.stringify({ ...JSON.parse(readFileSync(beispiel, "utf8")), umsetzungAb }), "2027-01-04");
  const kopf = (umsetzungAb: string): string => auskunftText(rechne(umsetzungAb)).split("\n").slice(0, 4).join("\n");
  // Eingang 01.02.2027, Entscheidung bis 02.08.2027
  for (const tag of ["2027-02-02", "2027-08-02"]) {
    assert.match(kopf(tag), /ACHTUNG: Die Zeit ist zu knapp/);
    assert.doesNotMatch(auskunftText(rechne(tag)), /spricht nichts gegen/);
    assert.match(antragText(rechne(tag)), /^ACHTUNG: Die Zeit ist zu knapp[\s\S]*Antrag auf verbindliche Auskunft/);
  }
  assert.match(kopf("2027-08-03"), /spricht nichts gegen einen Antrag/);
  assert.match(antragText(rechne("2027-08-03")), /^Vorlage, nur verwenden/);
});

test("Auskunft: unvollständig und falsche Aufrufe", () => {
  mitKopie((d) => { d["rechtsfragen"] = []; }, (pfad) => {
    assert.match(cli("auskunft", pfad).stdout, /Das fehlt noch im Antrag:/);
    const { status, stderr } = cli("auskunft", pfad, "--schreiben");
    assert.notEqual(status, 0);
    assert.match(stderr, /rechtsfragen/);
  });
  assert.equal(cli("auskunft", beispiel, "--xml").status, 2);
  assert.match(cli("auskunft", join(wurzel, "beispiel/holding-2026.json")).stderr, /steuern-auskunft\/1/);
});
