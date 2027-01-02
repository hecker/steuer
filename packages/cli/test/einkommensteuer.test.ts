import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const ORDNER = join(wurzel, "beispiel");
const angaben = join(ORDNER, "maklerin-einkommensteuer-2025.json");
const mit = (...dateien: string[]) => dateien.flatMap((d) => ["--anlage", join(ORDNER, d)]);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Einkommensteuer: Text und JSON", () => {
  const { status, stdout, stderr } = cli("est", angaben, ...mit("maklerin-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^Nachzahlung: 1\.587,00 €$/m);
  assert.match(stdout, /Anlage Vorsorgeaufwand +16 +326 .* 8400$/m);
  assert.match(stdout, /Anlage G +6 +10 +Gewinn als Einzelunternehmer +75712$/m);
  assert.match(stdout, /sendet nichts/);
  const e = JSON.parse(cli("est", angaben, ...mit("maklerin-2025.json"), "--json").stdout);
  assert.equal(e.art, "einkommensteuer");
  assert.equal(e.einkommensteuerCent, 758700);
});

test("Einkommensteuer: Familie mit drei Anlagen", () => {
  const { status, stdout, stderr } = cli("est", join(ORDNER, "familie-einkommensteuer-2025.json"), ...mit("familie-anlage-n-2025.json", "atelier-2025.json", "vermietung-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^Erstattung: 1\.534,00 €$/m);
  assert.match(stdout, /^Nach dem Splittingtarif +6\.666,00 €$/m);
});

test("Rente und Betriebsrente: eigene Befehle und Einkommensteuer", () => {
  const r = cli("anlage-r", join(ORDNER, "anlage-r-2025.json"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^Altersrente +19\.200,00 € +76 % +3\.744,00 € +15\.456,00 €$/m);
  assert.match(r.stdout, /^ +1 +5 +102 +Altersrente: Rentenanpassungsbetrag +3\.600,00 €$/m);
  assert.equal(JSON.parse(cli("anlage-r", join(ORDNER, "anlage-r-2025.json"), "--json").stdout).einkuenfteCent, 1535400);
  const n = cli("anlage-n", join(ORDNER, "rente-betriebsrente-2025.json")).stdout;
  assert.match(n, /^Versorgungsfreibetrag +-922,00 €$/m);
  assert.doesNotMatch(n, /Arbeitnehmer-Pauschbetrag/);
  const e = cli("est", join(ORDNER, "rente-einkommensteuer-2025.json"), ...mit("anlage-r-2025.json", "rente-betriebsrente-2025.json", "rente-lohn-2025.json", "vermietung-2025.json"));
  assert.equal(e.status, 0, e.stderr);
  assert.match(e.stdout, /^Helga Beispiel \(erfunden\): Rente +15\.354,00 €$/m);
  assert.match(e.stdout, /^Altersentlastungsbetrag +-117,00 €$/m);
  assert.doesNotMatch(e.stdout, /^Kapitalerträge/m);
  assert.match(e.stdout, /^Nachzahlung: 634,00 €$/m);
});

test("Einkommensteuer: falsche Aufrufe", () => {
  assert.match(cli("est").stderr, /Die Einkommensteuerdatei fehlt/);
  assert.match(cli("est", angaben).stderr, /Es fehlt die Buchungsdatei/);
  assert.equal(cli("est", angaben, "--saldenliste").status, 2);
  assert.match(cli("euer", join(ORDNER, "atelier-2025.json"), ...mit("maklerin-2025.json")).stderr, /--anlage gibt es nur bei „est“/);
});
