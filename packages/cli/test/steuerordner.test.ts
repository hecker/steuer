import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const basis = mkdtempSync(join(tmpdir(), "steuern-ordner-"));
after(() => rmSync(basis, { recursive: true }));
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

let nummer = 0;
/** Kopie des Steuerordners aus dem Beispiel */
function kopie(): { ordner: string; datei: string; aendere: (wie: (d: any) => void) => void } {
  const ordner = join(basis, String(++nummer));
  cpSync(join(wurzel, "beispiel/steuerordner/2026"), ordner, { recursive: true });
  const datei = join(ordner, "buchungen-2026.json");
  return { ordner, datei, aendere: (wie) => {
    const d = JSON.parse(readFileSync(datei, "utf8"));
    wie(d);
    writeFileSync(datei, JSON.stringify(d, null, 2));
  } };
}
const pruefe = (datei: string, ...staende: string[]) => {
  const { stdout, stderr, status } = cli("ordner", datei, ...staende.flatMap((s) => ["--stand", s]), "--json");
  assert.equal(status, 0, stderr + stdout);
  return JSON.parse(stdout);
};
const halteFest = (datei: string, ziel: string, am = "2026-10-08") => {
  const { stdout, stderr, status } = cli("festhalten", datei, "--fuer", "Umsatzsteuer 2026-Q3", "--am", am);
  assert.equal(status, 0, stderr);
  writeFileSync(ziel, stdout);
  return stderr;
};
const ersterBeleg = (ordner: string): string => readdirSync(ordner, { recursive: true, encoding: "utf8" }).filter((p) => /\.(txt|pdf)$/.test(p)).sort()[0] ?? "";

test("Ordner: fehlende, doppelte und übrige Belege", () => {
  const { ordner, datei, aendere } = kopie();
  const vorher = pruefe(datei);
  assert.deepEqual([vorher.ohneBeleg, vorher.nichtGefunden], [["a08"], [{ buchung: "a07", beleg: "speicherkarten.pdf" }]]);
  const text = cli("ordner", datei).stdout;
  assert.match(text, /Buchungen ohne Beleg:\n- a08/);
  assert.match(text, /a07: speicherkarten\.pdf/);

  // Derselbe Beleg unter anderem Namen, und ein Beleg, den niemand nennt
  const beleg = ersterBeleg(ordner);
  cpSync(join(ordner, beleg), join(ordner, "kopie.pdf"));
  writeFileSync(join(ordner, "fremd.pdf"), "nur hier");
  aendere((d) => { d.buchungen[1].beleg = d.buchungen[0].beleg; });
  const danach = pruefe(datei);
  assert.deepEqual(danach.gleicherInhalt.map((p: string[]) => [...p].sort()), [[beleg.replaceAll("\\", "/"), "kopie.pdf"].sort()]);
  assert.ok(danach.nichtZugeordnet.includes("fremd.pdf") && danach.nichtZugeordnet.includes("kopie.pdf"));
  assert.equal(danach.mehrfachGenutzt.length, 1);
});

test("Festhalten: unverändert, geändert, Beleg vertauscht, Stand gefälscht", () => {
  const { ordner, datei, aendere } = kopie();
  const stand = join(ordner, "stand-2026-Q3.json");
  const hinweise = halteFest(datei, stand);
  assert.match(hinweise, /Prüfsumme: [0-9a-f]{64}/);
  assert.match(hinweise, /Tage nach der Abgabe/);
  const gleich = pruefe(datei, stand).staende[0];
  assert.deepEqual([gleich.unversehrt, gleich.aenderungen, gleich.belegeGeaendert, gleich.belegeFehlen], [true, [], [], []]);
  assert.match(cli("ordner", datei, "--stand", stand).stdout, /Unverändert seit Umsatzsteuer 2026-Q3, abgegeben 08\.10\.2026/);

  const [erster] = JSON.parse(readFileSync(stand, "utf8")).belege;
  writeFileSync(join(ordner, erster.pfad), "anderer Inhalt");
  aendere((d) => { d.buchungen[0].text = "anders"; });
  const neu = pruefe(datei, stand);
  assert.deepEqual(neu.staende[0].aenderungen.map((a: { wo: string; nachher: string }) => [a.wo.split(", ").at(-1), a.nachher]), [["text", "anders"]]);
  assert.deepEqual(neu.staende[0].belegeGeaendert, [erster.pfad]);
  assert.match(neu.hinweise.join(" "), /muss sie berichtigt werden/);
  rmSync(join(ordner, erster.pfad));
  assert.deepEqual(pruefe(datei, stand).staende[0].belegeFehlen, [erster.pfad]);

  // Jedes Feld des Stands ist durch die Prüfsumme geschützt.
  const original = JSON.parse(readFileSync(stand, "utf8"));
  for (const feld of Object.keys(original).filter((f) => f !== "format")) {
    writeFileSync(stand, JSON.stringify({ ...original, [feld]: feld === "belege" ? [] : feld === "abgegebenAm" ? "2026-10-09" : `${original[feld]} ` }));
    assert.equal(pruefe(datei, stand).staende[0].unversehrt, false, feld);
  }
  assert.match(cli("ordner", datei, "--stand", stand).stdout, /ACHTUNG.*Dieser Stand wurde verändert/);
});

test("Festhalten: schreibt selbst keine Datei und bricht bei falschen Angaben ab", () => {
  const { ordner, datei } = kopie();
  const vorher = readdirSync(ordner, { recursive: true }).length;
  const stand = cli("festhalten", datei, "--fuer", "x", "--am", "2026-10-08").stdout;
  assert.equal(readdirSync(ordner, { recursive: true }).length, vorher);
  assert.equal(JSON.parse(stand).inhalt, readFileSync(datei, "utf8"));
  assert.match(cli("festhalten", datei, "--fuer", "x", "--am", "2999-01-01").stderr, /Zukunft/);
  assert.match(cli("festhalten", datei, "--fuer", "x", "--am", "2026-02-30").stderr, /gültiges Datum/);
  for (const args of [["--fuer", "x"], ["--am", "2026-10-08"], ["--fuer", " ", "--am", "2026-10-08"], ["--fuer", "x", "--am", "2026-10-08", "--json"]]) assert.equal(cli("festhalten", datei, ...args).status, 2);
  // Ein Stand aus einem anderen Jahr wird nicht verglichen.
  const anderes = join(ordner, "stand-2025.json");
  halteFest(join(wurzel, "beispiel/atelier-2025.json"), anderes);
  assert.match(cli("ordner", datei, "--stand", anderes).stderr, /gehört zu einer anderen Datei/);
  assert.match(cli("ordner", datei, "--stand", datei).stderr, /kein festgehaltener Stand/);
});

test("Ordner: andere Dateien als Buchungen prüfen nur Belege und Stände", () => {
  const ordner = join(basis, "andere");
  mkdirSync(ordner);
  cpSync(join(wurzel, "beispiel/holding-2026.json"), join(ordner, "holding-2026.json"));
  const e = pruefe(join(ordner, "holding-2026.json"));
  assert.deepEqual([e.anzahlBuchungen, e.buchungen], [null, null]);
  assert.match(e.hinweise.join(" "), /keine Buchungsdatei/);
  writeFileSync(join(ordner, "x.json"), "{}");
  assert.match(cli("ordner", join(ordner, "x.json")).stderr, /keine Datei dieses Programms/);
});

test("Export: CSV in der Ausgabe, Hinweise daneben", () => {
  const datei = join(wurzel, "beispiel/steuerordner/2026/buchungen-2026.json");
  const { stdout, stderr, status } = cli("export", datei);
  assert.equal(status, 0, stderr);
  assert.equal(stdout.split("\r\n").length, 1 + 21 + 1);
  assert.match(stderr, /^21 Zeilen und eine Kopfzeile/);
  assert.match(cli("export", datei, "--teil", "felder").stdout, /^"datei";"nummer"/);
  for (const args of [["--teil", "x"], ["--json"]]) assert.equal(cli("export", datei, ...args).status, 2);
});
