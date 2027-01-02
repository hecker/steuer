import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), "buecher", ...args], { encoding: "utf8", cwd: wurzel, maxBuffer: 2 ** 24 });
const gmbh = (...args: string[]) => cli(beispiel("gmbh-2026.json"), "--angaben", beispiel("gmbh-abschluss-2026.json"), ...args);
const VORJAHR = ["--vorjahr", beispiel("gmbh-2025.json"), "--vorjahr", beispiel("gmbh-abschluss-2025.json")];

// Von Hand gerechnet, siehe beispiel/README.md
test("Bücher: Übersicht mit Vorjahr", () => {
  const { status, stdout, stderr } = gmbh(...VORJAHR);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Summe +58\.865,00 € +43\.080,00 €/);
  assert.match(stdout, /Jahresüberschuss +10\.919,15 € +5\.070,00 €/);
  assert.match(stdout, /passt: Anfang 2026 gleich Schluss 2025/);
  assert.doesNotMatch(stdout, /PASST NICHT|nicht bekannt/);
  assert.match(gmbh().stdout, /Jahresüberschuss +10\.919,15 € +nicht bekannt/);
});

test("Bücher: Kontoblatt mit laufendem Saldo, Journal, Saldenliste und Belege", () => {
  const konto = gmbh("--konto", "1500", "--stand", "2026-09").stdout;
  assert.match(konto, /01\.01\.2026 +30\.000,00 € +Anfang/);
  assert.match(konto, /10\.01\.2026 +2200 +1\.190,00 € +28\.810,00 € .* a01 +belege\/a01\.pdf/);
  assert.match(konto, /30\.09\.2026 +73\.799,00 € +55\.529,00 € +48\.270,00 € +Ende/);
  // Die Hinweise stehen nur in der Übersicht, die anderen Ansichten verweisen darauf.
  assert.match(konto, /Hinweise dazu stehen in der Übersicht/);
  assert.doesNotMatch(konto, /Noch nicht enthalten:|^Hinweise:/m);
  assert.match(gmbh("--zeige", "journal").stdout, /A +31\.12\.2026/);
  assert.match(gmbh("--zeige", "saldenliste").stdout, /Summe +0,00 € +([\d.,]+ €) +\1 +0,00 €/);
  assert.match(gmbh("--zeige", "belege").stdout, /a08 .* fehlt/);
});

test("Bücher: Zwischenstand nennt sich nicht Bilanz, auch für die Holding", () => {
  const { stdout } = gmbh("--stand", "2026-09");
  assert.match(stdout, /^Zwischenstand am 30\.09\.2026/);
  assert.match(stdout, /keine Bilanz im Sinne des Gesetzes/);
  assert.match(stdout, /Vorläufiges Ergebnis +21\.257,00 €/);
  assert.match(stdout, /passt: Geld am 30\.09\.2026\. .* Beleg: belege\/auszug-09\.pdf, belege\/kassenbuch\.pdf\./);
  const mai = gmbh("--stand", "2026-05").stdout;
  assert.doesNotMatch(mai, /ACHTUNG|PASST NICHT/);
  assert.match(mai, /im Minus: -/);
  assert.match(cli(beispiel("holding-2026.json"), "--stand", "2026-06").stdout, /Vorläufiges Ergebnis +118\.972,00 €/);
});

test("Bücher: JSON nur mit dem gewünschten Teil", () => {
  const alles = JSON.parse(gmbh("--json").stdout);
  assert.deepEqual([alles.art, alles.summeCent, alles.ergebnisCent], ["buecher", 5886500, 1091915]);
  const konto = JSON.parse(gmbh("--json", "--konto", "1500").stdout);
  assert.deepEqual([konto.konto.endeCent, konto.journal], [4046500, undefined]);
  const journal = JSON.parse(gmbh("--json", "--zeige", "journal").stdout);
  assert.deepEqual([journal.journal.length, journal.konten], [alles.journal.length, undefined]);
});

test("Bücher: falsche Aufrufe und Abbrüche", () => {
  assert.match(cli(beispiel("gmbh-2026.json")).stderr, /Die Dateien passen nicht zusammen.*--angaben/);
  assert.match(cli(beispiel("atelier-2025.json"), "--angaben", beispiel("gmbh-abschluss-2025.json")).stderr, /^Abgebrochen/);
  assert.match(gmbh("--zeige", "umsatzsteuer").stdout, /Voranmeldung 2\. Quartal 2026: passt\n- Laut Konten: 6\.213,00 €\n- Nach den Buchungen zu melden: 6\.213,00 € \(Steuer 11\.400,00 €, Vorsteuer 5\.187,00 €\)\n- Gemeldet: 6\.213,00 € \(Steuer 11\.400,00 €, Vorsteuer 5\.187,00 €\)/);
  assert.match(gmbh("--zeige", "umsatzsteuer").stdout, /Jahreserklärung 2026: offen\n(- .*\n)*- .*abgegebene Jahreserklärung ist damit nicht verglichen/);
  const ust = JSON.parse(gmbh("--json", "--zeige", "umsatzsteuer").stdout);
  assert.deepEqual([ust.umsatzsteuer.length, "journal" in ust, "aktiva" in ust], [5, false, false]);
  assert.equal(gmbh("--zeige", "alles").status, 2);
  assert.equal(gmbh("--zeige", "journal", "--konto", "1500").status, 2);
  assert.match(gmbh("--konto", "9999").stderr, /Konto 9999 hat in 2026 weder/);
  assert.match(gmbh("--stand", "2026-13").stderr, /kein Monat/);
  assert.match(gmbh("--stand", "2025-09").stderr, /muss in 2026 liegen/);
  assert.match(gmbh("--vorjahr", beispiel("gmbh-2025.json")).stderr, /Die Dateien passen nicht zusammen/);
  assert.match(spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), "euer", beispiel("atelier-2025.json"), "--stand", "2025-09"], { encoding: "utf8" }).stderr, /nur bei „ordner“, „buecher“ und „datev“/);
});

test("Bücher: Passt die Bank nicht, hilft der Stand im Dezember beim Suchen", () => {
  const ordner = mkdtempSync(join(tmpdir(), "buecher-"));
  try {
    const angaben = JSON.parse(readFileSync(beispiel("gmbh-abschluss-2026.json"), "utf8"));
    angaben.geldkonten[0].jahresende = "40266,00"; // ein Euro zu viel
    writeFileSync(join(ordner, "a.json"), JSON.stringify(angaben));
    const mit = (...args: string[]) => cli(beispiel("gmbh-2026.json"), "--angaben", join(ordner, "a.json"), ...args);
    assert.equal(mit().status, 1);
    const { status, stdout } = mit("--stand", "2026-12");
    assert.equal(status, 0);
    assert.match(stdout, /ACHTUNG: Eine Prüfung passt nicht/);
    assert.match(stdout, /PASST NICHT: Geld am 31\.12\.2026\. .* Unterschied 1,00 €/);
    assert.match(stdout, /passt: Geld am 30\.09\.2026/);
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
});
