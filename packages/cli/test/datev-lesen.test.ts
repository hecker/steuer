/** `datev-lesen`: Vorlage, Ausgabe, Zeichensatz. Die Summen prüft packages/rechenkern/test/datev-lesen.test.ts. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { alsDatevText } from "../src/datev-lesen.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const b = (name: string): string => join(wurzel, "beispiel", name);
const neu = (): string => realpathSync(mkdtempSync(join(tmpdir(), "steuern-datev-lesen-")));
const cli = (befehl: string, args: readonly string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), befehl, ...args], { encoding: "utf8", cwd: wurzel });
const STAPEL = b("datev/kanzlei-2026-q1.csv");
const ZUORDNUNG = ["--kanzlei", b("datev/zuordnung-2026.json")];
const EIGENE = ["--eigene", b("atelier-2026.json")];

test("Ohne --kanzlei kommt die Vorlage mit allen Konten und ohne Antworten", () => {
  const { status, stdout, stderr } = cli("datev-lesen", [STAPEL, ...EIGENE]);
  assert.equal(status, 0, stderr);
  const v = JSON.parse(stdout);
  assert.deepEqual(Object.keys(v.konten), ["1200", "3100", "4210", "4910", "8400"]);
  assert.deepEqual([v.fuer, v.vortragskonten, v.schluessel["9"].art, v.konten["8400"].steuer], ["euer", null, null, null]);
  assert.equal(v.eigeneKonten.geld, "Geldkonto, Bank und Kasse zusammen");
  assert.match(stderr, /Rate nichts/);
});

test("Ergebnis: Unklares zuerst, dann Summen, Saldenliste und Vergleich", () => {
  const { status, stdout, stderr } = cli("datev-lesen", [STAPEL, ...ZUORDNUNG, ...EIGENE]);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /UNVOLLSTÄNDIG: 1 von 6 Buchungen ist unklar und fehlt[\s\S]*Zeile 5[^\n]*Skonto[\s\S]*1200 {8}0,00 € {2}5\.771,00 € {2}1\.663,40 € {3}4\.107,60 € {2}Bank/);
  assert.match(stdout, /passen nicht:\n- 1200 Bank, Saldo: im Stapel 4\.107,60 €, in der Liste 4\.224,22 €, Unterschied -116,62 €/);
  assert.match(stdout, /Fehlt bei dir:\n- 20\.03\.2026 „Porto“/);
  assert.match(stdout, /Fehlt bei der Kanzlei:\n- 15\.01\.2026 „Design-Software/);
  assert.match(stdout, /haben wir es nicht ausprobiert/);
  // Derselbe Export mit anderem Zeitstempel: Die doppelten Buchungen stehen vor den Summen.
  const zweite = join(neu(), "zweite.csv");
  writeFileSync(zweite, readFileSync(STAPEL, "utf8").replace(/;20\d{15};/, ";20260411090000000;"));
  const doppelt = cli("datev-lesen", [STAPEL, "--anlage", zweite, ...ZUORDNUNG]);
  assert.equal(doppelt.status, 0, doppelt.stderr);
  assert.match(doppelt.stdout, /VIELLEICHT DOPPELT: 6 Buchungen stehen[\s\S]*- zweite\.csv, Zeile 3, wie kanzlei-2026-q1\.csv, Zeile 3:[\s\S]*überschneiden sich[\s\S]*Summen je Konto/);
  const ohne = cli("datev-lesen", [STAPEL, ...ZUORDNUNG, "--json"]);
  assert.equal(ohne.status, 0, ohne.stderr);
  assert.equal(JSON.parse(ohne.stdout).vergleich, null);
});

test("Falsche Aufrufe und fremde Dateien brechen ab", () => {
  for (const [befehl, args, muster] of [
    ["datev-lesen", [STAPEL, "--json"], /--json braucht --kanzlei/], ["datev-lesen", [STAPEL, "--angaben", "x"], /gehört hier zu --eigene/], ["euer", [b("atelier-2026.json"), ...EIGENE], /--eigene gibt es nur bei/],
    ["datev-lesen", [], /Buchungsstapel der Kanzlei fehlt/], ["datev-lesen", [b("atelier-2026.json")], /keine Datei im DATEV-Format/], ["datev-lesen", [STAPEL, "--anlage", STAPEL], /denselben Inhalt/],
    ["abgabe", [b("datev/zuordnung-2026.json")], /nichts abzugeben/],
  ] as const) {
    const { status, stderr } = cli(befehl, args);
    assert.notEqual(status, 0);
    assert.match(stderr, muster);
  }
});

test("Zeichensatz: Codepage 1252, Unicode mit Kennung und UTF-8 ohne Kennung", () => {
  const text = "Büro 5 €";
  const puffer = (...b: number[]) => Uint8Array.from(b);
  assert.deepEqual(alsDatevText(puffer(0x42, 0xfc, 0x72, 0x6f, 0x20, 0x35, 0x20, 0x80), "x"), { text, hinweis: null });
  assert.deepEqual(alsDatevText(Buffer.from(`\uFEFF${text}`, "utf8"), "x"), { text, hinweis: null });
  assert.deepEqual(alsDatevText(Buffer.from(`\uFEFF${text}`, "utf16le"), "x"), { text, hinweis: null });
  assert.deepEqual(alsDatevText(Buffer.from(`\uFEFF${text}`, "utf16le").swap16(), "x"), { text, hinweis: null });
  const ohne = alsDatevText(Buffer.from(text, "utf8"), "x");
  assert.equal(ohne.text, text);
  assert.match(ohne.hinweis ?? "", /ohne die Kennung/);
  assert.throws(() => alsDatevText(puffer(0xff, 0xfe, 0, 0, 1, 0, 0, 0), "x"), /UTF-32/);
  assert.throws(() => alsDatevText(puffer(0xef, 0xbb, 0xbf, 0xff), "x"), /passt nicht zur Kennung/);
});

test("Die eigene Datei lässt sich von der Festplatte wieder einlesen", () => {
  const o = neu();
  const mit = cli("datev", [b("atelier-2026.json"), "--kanzlei", b("datev-angaben-2026.json"), "--zeitraum", "2026-Q1", "--nach", o, "--json"]);
  assert.equal(mit.status, 0, mit.stderr);
  const { geschrieben, konten } = JSON.parse(mit.stdout);
  const z = JSON.parse(readFileSync(b("datev/zuordnung-2026.json"), "utf8"));
  Object.assign(z, { saldenliste: null, schluessel: { "40": { art: "aufhebung", generalumkehr: false } } });
  z.konten["4806"] = { steuer: "schluessel", eigenes: ["edv"] };
  writeFileSync(join(o, "z.json"), JSON.stringify(z));
  const { status, stdout, stderr } = cli("datev-lesen", [geschrieben, "--kanzlei", join(o, "z.json"), ...EIGENE, "--json"]);
  assert.equal(status, 0, stderr);
  const l = JSON.parse(stdout);
  assert.deepEqual(l.konten.map((k: any) => [k.konto, k.sollCent, k.habenCent]), konten.map((k: any) => [k.ziel, k.sollCent, k.habenCent]));
  assert.deepEqual([l.unklar.length, l.vergleich.gleich, l.vergleich.fehltEigene.length, l.vergleich.fehltKanzlei.length], [0, 9, 0, 0]);
});
