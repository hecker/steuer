/** Die Befehle rechnen mit dem heutigen Tag. Geprüft wird deshalb nur, was nicht von ihm abhängt. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/fristen");
const basis = realpathSync(mkdtempSync(join(tmpdir(), "steuern-uebersicht-")));
after(() => rmSync(basis, { recursive: true, force: true }));
const mit = (env: Record<string, string>, ...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel, env: { ...process.env, ...env } });
const cli = (...args: string[]) => mit({}, ...args);

test("Übersicht: Text und JSON", () => {
  const { status, stdout, stderr } = cli("uebersicht", beispiel);
  assert.equal(status, 0, stderr);
  for (const muster of [/^Alle Fristen, Stand \d\d\.\d\d\.\d{4}\n/, /Lohnsteuer-Anmeldung August 2026/, /3 passen auf beiden Seiten, 2 passen nicht/, /Nach der Frist erledigt/, /sendet nichts/]) assert.match(stdout, muster);
  assert.ok(stdout.indexOf("ÜBERFÄLLIG") < stdout.indexOf("Stand je Jahr"));
  const { fristen } = JSON.parse(cli("uebersicht", beispiel, "--json").stdout);
  // 28.02.2027 ist ein Sonntag
  assert.equal(fristen.find((f: { kennung: string }) => f.kennung === "koerperschaftsteuer-2025").faellig, "2027-03-01");
  assert.equal(fristen[0].stand, "ueberfaellig");
});

test("Übersicht: In der Kalenderdatei steht nur der Kalender, Hinweise kommen getrennt", () => {
  const { status, stdout, stderr } = cli("uebersicht", beispiel, "--ics");
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^BEGIN:VCALENDAR\r\n[^]*END:VCALENDAR\r\n$/);
  assert.match(stderr, /keine Beträge und Steuernummern/);
});

test("Übersicht: falsche Aufrufe und Abbruch", () => {
  assert.equal(cli("uebersicht").status, 2);
  assert.equal(cli("uebersicht", beispiel, "--ics", "--json").status, 2);
  assert.equal(cli("euer", join(wurzel, "beispiel/atelier-2025.json"), "--ics").status, 2);
  assert.match(cli("uebersicht", join(beispiel, "gibt-es-nicht")).stderr, /kein Ordner/);
  const leer = join(basis, "leer");
  mkdirSync(leer);
  assert.match(cli("uebersicht", leer).stderr, /keine Akte/);
  // Eine kaputte Akte ergibt keine halbe Liste, auch nicht im Kalender.
  const kaputt = join(basis, "kaputt");
  cpSync(beispiel, kaputt, { recursive: true });
  writeFileSync(join(kaputt, "wolkenwerk/akte.json"), '{ "format": "steuern-akte/1", ');
  const alsJson = cli("uebersicht", kaputt, "--json");
  assert.equal(alsJson.status, 1);
  assert.deepEqual(Object.keys(JSON.parse(alsJson.stdout)), ["programm", "fehler"]);
  for (const mehr of [[], ["--ics"]]) {
    const { status, stdout, stderr } = cli("uebersicht", kaputt, ...mehr);
    assert.deepEqual([status, stdout], [1, ""]);
    assert.match(stderr, /wolkenwerk\/akte\.json/);
  }
});

test("Übersicht: Was nicht gelesen wurde, steht unter „klären“", { skip: process.platform === "win32" }, () => {
  const ordner = join(basis, "links");
  cpSync(beispiel, ordner, { recursive: true });
  symlinkSync(beispiel, join(ordner, "verweis"));
  assert.match(cli("uebersicht", ordner).stdout, /Bitte klären[^]*Übergangene Verknüpfungen \(symbolische Links\): 1/);
});

test("Übersicht über den MCP-Server: nur im freigegebenen Ordner", () => {
  const frei = join(basis, "frei");
  cpSync(beispiel, join(frei, "fristen"), { recursive: true });
  cpSync(beispiel, join(basis, "draussen"), { recursive: true });
  cpSync(beispiel, join(frei, ".versteckt"), { recursive: true });
  const im = (ordner: string) => mit({ STEUERN_NUR_ORDNER: frei }, "uebersicht", ordner, "--json");
  for (const ordner of ["fristen", "fristen/", "."]) assert.equal(im(ordner).status, 0, ordner);
  for (const ordner of ["../draussen", "fristen/../../draussen", join(basis, "draussen"), join(frei, "fristen"), ".versteckt", "./fristen", "~", "", "fristen/mira-sandkorn/.."]) {
    const { status, stdout, stderr } = im(ordner);
    assert.notEqual(status, 0, ordner);
    assert.doesNotMatch(stdout + stderr, /Sandkorn|fristen":/);
  }
});
