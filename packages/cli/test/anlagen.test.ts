import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Anlage N: Text und JSON", () => {
  const datei = join(wurzel, "beispiel/anlage-n-2026.json");
  const { status, stdout, stderr } = cli("anlage-n", datei);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Einkünfte +45\.074,85 €/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anlage-n", datei, "--json").stdout);
  assert.deepEqual([a.art, a.einkuenfteCent, a.programm.version !== undefined], ["anlage-n", 4507485, true]);
  assert.equal(cli("anlage-n").status, 2);
  assert.match(cli("anlage-n", join(wurzel, "beispiel/holding-2026.json")).stderr, /Unbekanntes Format/);
});

test("Anlage KAP: Text und JSON", () => {
  const datei = join(wurzel, "beispiel/anlage-kap-2026.json");
  const { status, stdout, stderr } = cli("anlage-kap", datei);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Nachzahlung: 166,93 €\./);
  assert.match(stdout, /5 Stück vom 02\.06\.2025/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anlage-kap", datei, "--json").stdout);
  assert.deepEqual([a.art, a.nachzahlungCent, a.programm.version !== undefined], ["anlage-kap", 16693, true]);
  const fonds = cli("anlage-kap", join(wurzel, "beispiel/anlage-kap-inv-2025.json")).stdout;
  for (const teil of [/Nachzahlung: 750,71 €/, / 14 +330 +Gewinne und Verluste aus Verkäufen, Aktienfonds +5\.147,97 € +3\.603,58 €/, / 33 +Preis am Jahresanfang +100,00 € +110,00 USD \/ 1,10/, / 35 +Preis am Jahresende +107,69 € +112,00 USD \/ 1,04/, / 37 +plus Ausschüttungen +0,50 € +17\.06\.2024: 0,535 USD \/ 1,07/, /gekauft im Juli 2024:\n.*\n +42 .* 0,8015 € +6\/12 .*\n +43 .* 0,8015 €\n +44 +Anteile +60\n +45 +Vorabpauschale +48,09 €/, /Vorabpauschalen 312,00 € \(Zeile 53\) = 4\.668,00 € \(Zeile 54\)/]) assert.match(fonds, teil);
  assert.match(cli("anlage-kap", join(wurzel, "beispiel/anlage-n-2026.json")).stderr, /Unbekanntes Format/);
});

test("Anlage KAP mit Kirchensteuer: Ausgabe zum Lesen", () => {
  const { status, stdout, stderr } = cli("anlage-kap", join(wurzel, "beispiel/anlage-kap-kirche-2026.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Nachzahlung: 356,76 €\. Gerechnet mit 25 % Steuer, Solidaritätszuschlag und 9 % Kirchensteuer/);
  assert.match(stdout, /Kirchensteuer, 9 % der Steuer +90,00 €/);
  assert.match(stdout, /Dazu auswählen:[\s\S]*Überprüfung des Steuereinbehalts.*1 = Ja/);
});

test("Anlage AV: Text, JSON, Abgabe und Anschluss an die Einkommensteuer", () => {
  const datei = join(wurzel, "beispiel/anlage-av-2025.json");
  const { status, stdout, stderr } = cli("anlage-av", datei);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Zulagen: 950,00 €\./);
  assert.match(stdout, /Anlage AV +14 +306/);
  assert.match(stdout, /bis 31\.12\.2027/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anlage-av", datei, "--json").stdout);
  assert.deepEqual([a.art, a.zulageCent, a.abzugCent, a.programm.version !== undefined], ["anlage-av", 95000, 216000, true]);
  assert.match(cli("anlage-av").stderr, /Die Datei mit deinen Angaben fehlt/);
  const neu = join(wurzel, "beispiel/anlage-av-2027.json");
  assert.match(cli("anlage-av", neu).stdout, /Zusätzlich zur Zulage spart er 354,00 €/);
  assert.match(cli("anlage-av", neu).stdout, /Mindestens nötig für eine Zulage +120,00 €/);
  assert.doesNotMatch(cli("anlage-av", neu).stdout, /Nötig für die volle Zulage/);
  assert.match(stdout, /Nötig für die volle Zulage/);
  assert.match(stdout, /zeigt „pnpm steuern est“/);
  assert.doesNotMatch(stdout, /Mehr als zwei Verträge|lohnt/);
  const ordner = mkdtempSync(join(tmpdir(), "anlage-av-"));
  try {
    const beamte = join(ordner, "beamte.json");
    writeFileSync(beamte, readFileSync(datei, "utf8").replace('"pflichtversichert"', '"besoldung"'));
    const ausgabe = cli("anlage-av", beamte);
    assert.equal(ausgabe.status, 0, ausgabe.stderr);
    assert.match(ausgabe.stdout, /wenn du „zuVersteuerndesEinkommen“ einträgst/);
    assert.doesNotMatch(ausgabe.stdout, /pnpm steuern est/);
  } finally {
    rmSync(ordner, { recursive: true });
  }
  assert.equal(cli("abgabe", neu).status, 3); // Vordruck fehlt noch
  const est = cli("est", ...["familie-einkommensteuer-2025.json", "familie-anlage-n-2025.json", "atelier-2025.json", "vermietung-2025.json", "anlage-av-2025.json"].flatMap((d, i) => [...(i > 0 ? ["--anlage"] : []), join(wurzel, "beispiel", d)]));
  assert.match(est.stdout, /^Erstattung: 1\.534,00 €$/m);
  assert.match(est.stdout, /Es bleibt bei der Zulage/);
});
