import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
const GBR = [beispiel("gbr-feststellung-2025.json"), "--anlage", beispiel("gbr-2025.json")];

test("Feststellung: Text und JSON", () => {
  const { status, stdout, stderr } = cli("feststellung", ...GBR);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Gewinn aus Gewerbebetrieb: 61\.001,00 €/);
  assert.match(stdout, /Mia Muster \(erfunden\) +1\/3 .* 30\.333,66 €/);
  assert.match(stdout, /bis 31\.07\.2026/);
  assert.match(stdout, /Anlage FE-G +3 +100 +alle .* 55001,00/);
  assert.match(stdout, /sendet nichts/);
  assert.equal(JSON.parse(cli("feststellung", ...GBR, "--json").stdout).summeCent, 7200100);
});

test("Feststellung: gemeinsame Wohnung, offene Zeilen bleiben sichtbar", () => {
  const { status, stdout, stderr } = cli("feststellung", beispiel("vermietung-feststellung-2025.json"), "--anlage", beispiel("vermietung-gemeinsam-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Mia Muster \(erfunden\) +3\/4 .* -143,17 €/);
  assert.match(stdout, /Anlage FE-V-Objekt +offen/);
});

test("Feststellung: falsche Aufrufe", () => {
  assert.equal(cli("feststellung", GBR[0] ?? "").status, 2);
  assert.equal(cli("feststellung", ...GBR, "--anlage", beispiel("gbr-2025.json")).status, 2);
  assert.equal(cli("feststellung", ...GBR, "--xml").status, 2);
  assert.match(cli("feststellung", GBR[0] ?? "", "--anlage", beispiel("maklerin-2025.json")).stderr, /gbr/);
  assert.match(cli("anlage-v", beispiel("vermietung-gemeinsam-2025.json")).stderr, /feststellung/);
});

test("Einkommensteuer mit Anteilen", () => {
  const anlagen = ["gbr-2025.json", "gbr-feststellung-2025.json", "vermietung-gemeinsam-2025.json", "vermietung-feststellung-2025.json"].flatMap((n) => ["--anlage", beispiel(n)]);
  const { status, stdout, stderr } = cli("est", beispiel("gbr-einkommensteuer-2025.json"), ...anlagen);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Anteil an Webwerk Beispiel GbR \(erfunden\) +30\.333,00 €/);
  assert.match(stdout, /Zu versteuern, in vollen Euro +19\.553,00 €/);
});

test("Einkommensteuer: Die Warnung vor einer doppelten Wohnung steht vor der Rechnung, in JSON und in „abgabe“", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-doppelt-"));
  try {
    const lies = (name: string) => JSON.parse(readFileSync(beispiel(name), "utf8"));
    const schreib = (name: string, daten: unknown): string => {
      writeFileSync(join(ordner, name), JSON.stringify(daten));
      return join(ordner, name);
    };
    const wohnung = lies("vermietung-gemeinsam-2025.json");
    const e = lies("gbr-einkommensteuer-2025.json");
    e.personen[0].anlagen.vermietung = ["Meine Wohnung"];
    const args = [schreib("est.json", e), "--anlage", schreib("allein.json", { ...wohnung, objekt: "Meine Wohnung", ausschluss: { ...wohnung.ausschluss, miteigentum: false } }),
      // Mit den Werten aus den Bescheiden, denn eine geschätzte Gewerbesteuer hält die Abgabe auch auf
      "--anlage", schreib("gbr.json", { ...lies("gbr-feststellung-2025.json"), gewerbesteuer: { messbetrag: "1662,00", zuZahlen: "6814,20" } }),
      ...["gbr-2025.json", "vermietung-gemeinsam-2025.json", "vermietung-feststellung-2025.json"].flatMap((n) => ["--anlage", beispiel(n)])];
    const { status, stdout, stderr } = cli("est", ...args);
    assert.equal(status, 0, stderr);
    const stelle = stdout.search(/ACHTUNG: Sind das wirklich verschiedene Wohnungen\? .*„Meine Wohnung“.*„Musterweg 9, Wohnung 1, Beispielstadt“/);
    assert.ok(stelle > 0 && stelle < stdout.indexOf("So entsteht das zu versteuernde Einkommen"));
    assert.equal(JSON.parse(cli("est", ...args, "--json").stdout).warnungen.length, 1);
    // Alle anderen Dateien sind abgabereif. Nur diese Frage ist offen, bis beide Namen bestätigt sind.
    const pruefe = () => {
      const { status, stdout } = cli("abgabe", ...args, "--ohne-auszug", "Test", "--json");
      return [status, JSON.parse(stdout).offen.map((p: { text: string }) => p.text.slice(0, 41))];
    };
    assert.deepEqual(pruefe(), [3, ["Sind das wirklich verschiedene Wohnungen?"]]);
    schreib("est.json", { ...e, verschiedeneWohnungen: ["Meine Wohnung"] });
    assert.deepEqual(pruefe(), [3, ["Sind das wirklich verschiedene Wohnungen?"]]);
    schreib("est.json", { ...e, verschiedeneWohnungen: ["Meine Wohnung", "Musterweg 9, Wohnung 1, Beispielstadt"] });
    assert.deepEqual(pruefe(), [0, []]);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});
