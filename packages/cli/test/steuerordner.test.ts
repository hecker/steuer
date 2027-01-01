import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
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
const text = (...args: string[]) => {
  const { stdout, stderr, status } = cli("ordner", ...args);
  assert.equal(status, 0, stderr);
  return stdout;
};

test("Ordner: prüft Buchungen und Nummern, Belege nur „belege“", () => {
  const { ordner, datei, aendere } = kopie();
  assert.match(text(datei), /Bei Buchungen nichts aufgefallen\./);
  assert.match(text(datei), /Ob Belege fehlen.*prüft „belege“/);

  // Eingang und Ablage im selben Ordner: keine doppelten oder ungebuchten Belege in „ordner“, alle verbunden in „belege“
  const vorher = JSON.parse(cli("belege", datei, "--json").stdout);
  assert.equal(cli("ablage", join(ordner, "belege"), "--nach", join(ordner, "ablage"), "--aufnehmen").status, 0);
  assert.doesNotMatch(text(datei), /Beleg0|\.pdf|\.txt/);
  const nachher = JSON.parse(cli("belege", datei, "--json").stdout);
  assert.deepEqual([nachher.buchungenOhneBeleg, nachher.nichtGefunden, nachher.belegeOhneBuchung, nachher.mehrfach], [vorher.buchungenOhneBeleg, vorher.nichtGefunden, [], vorher.mehrfach]);

  aendere((d) => { d.buchungen.push({ ...d.buchungen[0], id: "doppelt" }); });
  assert.match(text(datei), /Gleicher Betrag am selben Tag/);
  assert.doesNotMatch(text(datei), /nichts aufgefallen/);
});

test("Ordner: keine Entwarnung, wenn ein Stand oder Beleg verändert ist", () => {
  const { ordner, datei } = kopie();
  const stand = join(ordner, "stand.json");
  halteFest(datei, stand);
  assert.match(text(datei, "--stand", stand), /Bei Buchungen und Ständen nichts aufgefallen\./);
  const original = readFileSync(stand, "utf8");
  const [erster] = JSON.parse(original).belege;
  const beleg = join(ordner, erster.pfad);
  const inhalt = readFileSync(beleg);
  writeFileSync(beleg, "anderer Inhalt");
  assert.match(text(datei, "--stand", stand), /hat einen anderen Inhalt/);
  assert.doesNotMatch(text(datei, "--stand", stand), /nichts aufgefallen/i);
  rmSync(beleg);
  assert.match(text(datei, "--stand", stand), /fehlt oder lässt sich nicht lesen/);
  assert.doesNotMatch(text(datei, "--stand", stand), /nichts aufgefallen/i);
  writeFileSync(beleg, inhalt);
  writeFileSync(stand, JSON.stringify({ ...JSON.parse(original), fuer: "anders" }));
  assert.match(text(datei, "--stand", stand), /ACHTUNG/);
  assert.doesNotMatch(text(datei, "--stand", stand), /nichts aufgefallen/i);
});

test("Ordner: gesperrter Ordner mit Belegen eines Stands", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
  const { ordner, datei } = kopie();
  const stand = join(ordner, "stand.json");
  halteFest(datei, stand);
  const zu = join(ordner, dirname(JSON.parse(readFileSync(stand, "utf8")).belege[0].pfad));
  assert.notEqual(zu, ordner);
  chmodSync(zu, 0);
  try {
    assert.match(text(datei, "--stand", stand), /fehlt oder lässt sich nicht lesen/);
    assert.doesNotMatch(text(datei, "--stand", stand), /nichts aufgefallen/i);
  } finally {
    chmodSync(zu, 0o755);
  }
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

test("Ordner: andere Dateien als Buchungen prüfen nur Stände", () => {
  const ordner = join(basis, "andere");
  mkdirSync(ordner);
  cpSync(join(wurzel, "beispiel/holding-2026.json"), join(ordner, "holding-2026.json"));
  const e = pruefe(join(ordner, "holding-2026.json"));
  assert.deepEqual([e.anzahlBuchungen, e.buchungen], [null, null]);
  assert.match(e.hinweise.join(" "), /keine Buchungsdatei/);
  assert.doesNotMatch(text(join(ordner, "holding-2026.json")), /nichts aufgefallen/i);
  writeFileSync(join(ordner, "x.json"), "{}");
  assert.match(cli("ordner", join(ordner, "x.json")).stderr, /keine Datei dieses Programms/);
});

test("Festhalten: Hinweis, wenn sich die Datei nicht rechnen lässt", () => {
  const { ordner, datei, aendere } = kopie();
  assert.doesNotMatch(halteFest(datei, join(ordner, "a.json")), /hat Fehler/);
  aendere((d) => { d.buchungen[0].datum = "2026-02-30"; });
  assert.match(halteFest(datei, join(ordner, "b.json")), /Die Buchungsdatei hat Fehler/);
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

test("Schätzungen: Stand und Export behalten sie, die Warnung steht getrennt", () => {
  const { ordner, datei, aendere } = kopie();
  const schaetzungen = [{ felder: ["netto"], grund: "Beleg fehlt", grundlage: "Vorjahr", ersetztDurch: "Rechnung" }];
  aendere((d) => { d.buchungen.find((b: any) => typeof b.netto === "string").schaetzungen = schaetzungen; });
  const ziel = join(ordner, "stand.json");
  assert.match(halteFest(datei, ziel), /1 Angabe ist geschätzt/);
  assert.equal(JSON.parse(readFileSync(ziel, "utf8")).inhalt, readFileSync(datei, "utf8"));
  assert.deepEqual(pruefe(datei, ziel).staende[0].aenderungen, []);
  const { stdout, stderr } = cli("export", datei);
  assert.match(stdout, /^"id";/);
  assert.match(stdout, /"Beleg fehlt"/);
  assert.match(stderr, /1 Angabe ist geschätzt/);
  aendere((d) => { for (const b of d.buchungen) delete b.schaetzungen; });
  assert.match(JSON.stringify(pruefe(datei, ziel).staende[0].aenderungen), /schaetzungen/);
});
