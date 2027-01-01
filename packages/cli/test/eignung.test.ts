import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { umfang } from "@steuern/rechenkern";

const wurzel = resolve(import.meta.dirname, "../../..");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel, env: { ...process.env, INIT_CWD: wurzel } });
const BEISPIEL = "beispiel/eignung-2025.json";
const ordner = mkdtempSync(join(tmpdir(), "steuern-eignung-"));
after(() => rmSync(ordner, { recursive: true, force: true }));

type Datei = { themen: { thema: string; rechnung?: object }[] };
function mitRechnung(rechnung: object, buchungen?: (text: string) => string) {
  const daten = JSON.parse(readFileSync(join(wurzel, BEISPIEL), "utf8")) as Datei;
  daten.themen = daten.themen.filter((t) => t.thema === "euer").map((t) => ({ ...t, rechnung }));
  writeFileSync(join(ordner, "eignung.json"), JSON.stringify(daten));
  const quelle = join(wurzel, "beispiel/atelier-2025.json");
  if (buchungen) writeFileSync(join(ordner, "atelier-2025.json"), buchungen(readFileSync(quelle, "utf8")));
  else copyFileSync(quelle, join(ordner, "atelier-2025.json"));
  return cli("eignung", join(ordner, "eignung.json"), "--json");
}

test("Eignung: Themen, Fragen und Ergebnis des Beispiels", () => {
  const auswahl = cli("eignung").stdout;
  for (const u of umfang()) assert.equal(auswahl.includes(`\n${u.id}: `), u.id !== "eignung", u.id);
  assert.match(cli("eignung", "--thema", "euer", "--thema", "ustva").stdout, /== ustva:[\s\S]*1\. Einfuhrumsatzsteuer[\s\S]*== euer:[\s\S]*"trifftZu": null/);

  const { status, stdout, stderr } = cli("eignung", BEISPIEL);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Geht mit Vorsicht: EÜR/);
  assert.match(stdout, /Lass es prüfen: Anlage V[\s\S]*geerbt[\s\S]*Lass es prüfen: Einkommensteuer[\s\S]*Anlage V/);
  assert.match(stdout, /mit Auftrag zur Erstellung bis 01\.03\.2027/);
  assert.match(stdout, /sendet nichts/);
});

test("Eignung: Der Rechenweg im Paket ist genau die Ausgabe des Befehls", () => {
  const { stdout, stderr } = cli("eignung", BEISPIEL, "--paket");
  assert.match(stderr, /außerhalb dieses Repos/);
  for (const args of [["ustva", "beispiel/atelier-2025.json", "--zeitraum", "2025-Q1"], ["euer", "beispiel/atelier-2025.json"]]) {
    const einzeln = cli(...args).stdout.replace(/\nVersion [^]*$/, "").trimEnd();
    assert.ok(stdout.includes(einzeln), args[0]);
  }
  // Von Hand gerechnet, siehe beispiel/README.md
  assert.match(stdout, /114,50 €/);
  assert.match(stdout, /- \[ \] EÜR[^\n]*Beleg fehlt: Mietvertrag für den Büroplatz/);
  assert.match(stdout, /### Anlage V[^\n]*\n\nKein Ergebnis/);
  assert.equal(JSON.parse(cli("eignung", BEISPIEL, "--json").stdout).paket, stdout);
});

test("Eignung: Bricht der Befehl ab, steht das im Ergebnis", () => {
  const ok = JSON.parse(mitRechnung({ datei: "atelier-2025.json" }).stdout);
  assert.deepEqual([ok.themen[0].stufe, typeof ok.themen[0].rechenweg], ["vorsicht", "string"]);
  const kaputt = JSON.parse(mitRechnung({ datei: "atelier-2025.json" }, (t) => t.replace('"kategorie": "edv"', '"kategorie": "gibtesnicht"')).stdout);
  assert.deepEqual([kaputt.themen[0].stufe, kaputt.themen[0].rechenweg], ["pruefen", null]);
  assert.match(kaputt.themen[0].gruende[0], /abgebrochen: [^]*kategorie/);
  // Ein Name mit Backticks beendet den Block nicht.
  assert.match(JSON.parse(mitRechnung({ datei: "atelier-2025.json" }, (t) => t.replace("Atelier Beispiel", "```` Atelier")).stdout).paket, /\n`````text\n/);
});

test("Eignung: Eine Auskunft, für die es zu spät ist, geht nicht mit Vorsicht durch", () => {
  const daten = JSON.parse(readFileSync(join(wurzel, BEISPIEL), "utf8"));
  const { stand } = JSON.parse(cli("eignung", "--thema", "auskunft", "--json").stdout).themen[0];
  const mitJahr = (jahr: number, umsetzungAb: string) => {
    writeFileSync(join(ordner, "auskunft.json"), readFileSync(join(wurzel, "beispiel/auskunft-2027.json"), "utf8").replace("2028-01-03", umsetzungAb));
    writeFileSync(join(ordner, "eignung.json"), JSON.stringify({ ...daten, themen: [{ thema: "auskunft", jahr, stand, trifftZu: [], unsicher: [], rechnung: { datei: "auskunft.json" } }] }));
    return cli("eignung", join(ordner, "eignung.json"), "--json");
  };
  // Antrag am 01.02.2027, Schritt einen Monat später: Das Finanzamt hat sechs Monate Zeit.
  const { stufe, gruende } = JSON.parse(mitJahr(2027, "2027-03-01").stdout).themen[0];
  assert.equal(stufe, "pruefen");
  assert.match(gruende[0], /^Das Programm warnt: ACHTUNG/);
  assert.match(mitJahr(2026, "2028-01-03").stderr, /gehört zu 2027, unter „jahr“ steht 2026/);
});

test("Eignung: falsche Aufrufe", () => {
  assert.match(mitRechnung({ datei: "fehlt.json" }).stderr, /fehlt\.json“ zu „euer 2025“ lässt sich nicht lesen/);
  assert.match(mitRechnung({ datei: "atelier-2025.json", zeitraum: "2025-Q1" }).stderr, /„rechnung“ bei „euer 2025“: --zeitraum/);
  assert.match(mitRechnung({ datei: "atelier-2025.json" }, (t) => t.replace('"jahr": 2025', '"jahr": 2026')).stdout, /abgebrochen|gehört zu 2026/);
  for (const args of [["--paket"], [BEISPIEL, "--thema", "euer"], [BEISPIEL, "--json", "--paket"], [BEISPIEL, "--xml"]]) assert.equal(cli("eignung", ...args).status, 2, args.join(" "));
  assert.equal(cli("euer", "beispiel/atelier-2025.json", "--paket").status, 2);
  assert.equal(cli("eignung", "--thema", "lohn").status, 1);
});
