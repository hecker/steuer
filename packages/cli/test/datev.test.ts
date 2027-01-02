/** `datev`: Vorlage, Vorschau und Datei. Die Buchungen selbst prüft packages/rechenkern/test/datev.test.ts. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { NUR_ORDNER } from "@steuern/umgebung";

const wurzel = resolve(import.meta.dirname, "../../..");
const b = (name: string): string => join(wurzel, "beispiel", name);
const neu = (): string => realpathSync(mkdtempSync(join(tmpdir(), "steuern-datev-")));
const cli = (args: readonly string[], env: Record<string, string> = {}) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), "datev", ...args], { encoding: "utf8", cwd: wurzel, env: { ...process.env, ...env } });
const ATELIER = b("atelier-2026.json");
const KANZLEI = ["--kanzlei", b("datev-angaben-2026.json")];

test("Ohne --kanzlei kommt die Vorlage, die es ausgefüllt wieder liest", () => {
  const { status, stdout, stderr } = cli([ATELIER]);
  assert.equal(status, 0, stderr);
  const beispiel = JSON.parse(readFileSync(b("datev-angaben-2026.json"), "utf8"));
  assert.deepEqual(Object.keys(JSON.parse(stdout).konten).sort(), Object.keys(beispiel.konten).sort());
  assert.match(stderr, /schlägt keine Nummern vor/);
});

test("Vorschau ohne Datei, mit --nach eine neue Datei, nie über eine alte", () => {
  const o = neu();
  const vorschau = cli([ATELIER, ...KANZLEI, "--zeitraum", "2026-Q1"]);
  assert.equal(vorschau.status, 0, vorschau.stderr);
  assert.match(vorschau.stdout, /9 Buchungen, zusammen 8\.069,40 €/);
  assert.match(vorschau.stdout, /steht NICHT im Stapel[^\n]*\n- a01, Design-Software[^\n]*: 117,80 € Steuer, 117,80 € Vorsteuer, zählt am 15\.01\.2026/);
  assert.match(vorschau.stdout, /Import bei DATEV: Wir haben ihn nicht ausprobiert[\s\S]*Das ist die Vorschau/);
  assert.equal(readdirSync(o).length, 0);
  const mit = cli([ATELIER, ...KANZLEI, "--zeitraum", "2026-Q1", "--nach", o, "--json"]);
  assert.equal(mit.status, 0, mit.stderr);
  const pfad = JSON.parse(mit.stdout).geschrieben;
  assert.deepEqual(readdirSync(o), ["EXTF_EUER_Q1_2026.csv"]);
  if (process.platform !== "win32") assert.equal(statSync(pfad).mode & 0o777, 0o600);
  const vorher = readFileSync(pfad);
  // ISO-8859-1: „ü“ ist ein Byte
  assert.ok(vorher.includes(Buffer.from("B\u00fcroplatz", "latin1")));
  const nochmal = cli([ATELIER, ...KANZLEI, "--zeitraum", "2026-Q1", "--nach", o]);
  assert.equal(nochmal.status, 1);
  assert.match(nochmal.stderr, /überschreibt nichts/);
  assert.deepEqual(readFileSync(pfad), vorher);
});

test("Lange Namen behalten ihr Ende, und kein Hinweis steht doppelt da", () => {
  const o = neu();
  const datei = b("eu-kunden-2026.json");
  const v = JSON.parse(cli([datei]).stdout);
  Object.values(v.konten).forEach((k: any, i) => { k.konto = String(9001 + i); k.automatik = false; });
  writeFileSync(join(o, "k.json"), JSON.stringify({ ...v, beraternummer: 1001, mandantennummer: 1, kontenrahmen: "anderer", sachkontenlaenge: 4 }));
  const { status, stdout, stderr } = cli([datei, "--kanzlei", join(o, "k.json")]);
  assert.equal(status, 0, stderr);
  const namen = stdout.split("\n").filter((z) => /^- 9\d{3}: /.test(z)).map((z) => z.replace(/^.*?€\. /, ""));
  assert.equal(new Set(namen).size, namen.length);
  assert.ok(namen.some((n) => n.endsWith("Lieferungen in die EU")) && namen.some((n) => n.endsWith("Leistungen an Firmen in der EU")), namen.join("\n"));
  assert.equal(stdout.match(/Import bei DATEV/g)?.length, 1);
});

test("Geschätztes ist vorläufig, auch im Namen und in der Datei", () => {
  const o = neu();
  const d = JSON.parse(readFileSync(ATELIER, "utf8"));
  d.buchungen.find((x: any) => x.id === "a03").schaetzungen = [{ felder: ["netto"], grund: "Beleg fehlt", grundlage: "Vorjahr", ersetztDurch: "Rechnung" }];
  writeFileSync(join(o, "d.json"), JSON.stringify(d));
  const { status, stdout, stderr } = cli([join(o, "d.json"), ...KANZLEI, "--zeitraum", "2026-Q1", "--nach", o]);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /VORLÄUFIG/);
  assert.match(readFileSync(join(o, "EXTF_EUER_Q1_2026_vorlaeufig.csv"), "latin1"), /"EUER Q1\/2026 vorlaeufig"[\s\S]*"Stand";"vorlaeufig"/);
});

test("Falscher Ordner und falscher Aufruf", () => {
  const o = neu();
  const gmbh = [b("gmbh-2026.json"), "--angaben", b("gmbh-abschluss-2026.json")];
  for (const [args, muster, status] of [
    [[ATELIER, ...KANZLEI, "--nach", join(wurzel, "beispiel")], /gehört zum Programm/, 1],
    [[ATELIER, ...KANZLEI, "--nach", join(o, "fehlt")], /gibt es nicht/, 1],
    [[ATELIER, "--nach", o], /nur die Vorlage/, 2],
    [[ATELIER, ...KANZLEI, "--zeitraum", "2025-Q1"], /sind für 2026/, 1],
    [[ATELIER, ...KANZLEI, "--stand", "2026-03"], /nur für GmbH, UG und Holding/, 1],
    [[ATELIER, ...KANZLEI, "--abschluss", "--zeitraum", "2026-03"], /für das ganze Jahr/, 2],
    [[gmbh[0] as string, ...KANZLEI], /gehört die Abschlussdatei/, 1],
    [[...gmbh, ...KANZLEI], /fehlt das Konto der Kanzlei/, 1],
  ] as const) {
    const r = cli(args);
    assert.equal(r.status, status, `${args.join(" ")}\n${r.stderr}`);
    assert.match(r.stderr, muster);
  }
  writeFileSync(join(o, "b.json"), readFileSync(ATELIER));
  writeFileSync(join(o, "k.json"), readFileSync(b("datev-angaben-2026.json")));
  const nurLesen = cli(["b.json", "--kanzlei", "k.json", "--nach", "."], { [NUR_ORDNER]: o });
  assert.equal(nurLesen.status, 1);
  assert.match(nurLesen.stderr, /nur gelesen/);
  assert.deepEqual(readdirSync(o).sort(), ["b.json", "k.json"]);
});
