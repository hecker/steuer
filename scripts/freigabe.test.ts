import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ARCHIVDATEI, type Fehlerhaft, type Stand, ermittleStand } from "@steuern/umgebung";
import { abschnitt, baue, freigabetext, hindernisse, pruefeProtokoll, warnung } from "./freigabe.ts";
import { type Testfall, protokoll } from "./testprotokoll.ts";

const wurzel = resolve(import.meta.dirname, "..");
const lies = (datei: string): string => readFileSync(join(wurzel, datei), "utf8");
const COMMIT = "0123456789".repeat(4);
const CHANGELOG = "# Titel\n\n## 1.2.3 (05.01.2027)\n\n- Neu\n\n## 1.2.2 (04.01.2027)\n\n- Alt\n";
const FEHLER: Fehlerhaft = { version: "1.2.3", gemeldet: "2027-02-01", kurz: "Erfundener Fehler.", fehler: "Erfundener Fehler.", wasTun: "Bitte 1.2.4 verwenden." };

function beispiel(faelle: Partial<Testfall>[], commit = COMMIT): string {
  const stand: Stand = { version: "1.2.3", commit, freigegeben: false, geaendert: false, fehlerhaft: null };
  return protokoll(faelle.map((f) => ({ datei: "a.test.ts", name: "Ein Test", ergebnis: "bestanden", dauerMs: 1, ...f })), { stand, zeit: new Date("2027-01-05T10:00:00Z"), node: "v22.0.0", system: "Erfunden" });
}

test("Fehlerhafte Versionen: vollständig und mit gleicher Warnung im Änderungsprotokoll", () => {
  const liste = JSON.parse(lies("fehlerhafte-versionen.json")) as Fehlerhaft[];
  assert.ok(Array.isArray(liste));
  for (const f of liste) {
    assert.deepEqual(Object.keys(f).filter((k) => k !== "website").sort(), ["fehler", "gemeldet", "kurz", "version", "wasTun"]);
    assert.match(f.gemeldet, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(f.fehler && f.wasTun);
    assert.ok(f.website === undefined || f.website === true);
    // Am Handy soll die Warnung die Startseite nicht beherrschen.
    assert.ok(f.kurz && f.kurz.length <= 300, `${f.version}: „kurz“ hat ${f.kurz?.length} Zeichen, erlaubt sind 1 bis 300.`);
    assert.ok(abschnitt(lies("CHANGELOG.md"), f.version)?.text.startsWith(warnung(f)), `CHANGELOG.md: Unter ${f.version} fehlt: ${warnung(f)}`);
  }
  assert.equal(new Set(liste.map((f) => f.version)).size, liste.length);
  // Ohne Eintrag in der Liste warnen Programm und Freigabetext nicht.
  assert.equal(lies("CHANGELOG.md").split("> **Fehlerhaft, bitte nicht verwenden:**").length - 1, liste.length);
  // Nach einer Freigabe wird die Nummer erhöht, sonst warnt auch der korrigierte Stand vor sich selbst.
  const { version } = JSON.parse(lies("package.json"));
  assert.ok(!liste.some((f) => f.version === version), `package.json: ${version} ist als fehlerhaft gekennzeichnet. Bitte erhöhen, siehe docs/freigabe.md.`);
});

test("Freigabe nur mit gültiger neuer Version, Änderungsprotokoll und ohne lokale Änderungen", () => {
  const gut = { version: "1.2.3", changelog: CHANGELOG, fehlerhafte: [], markeVergeben: false, geaendert: false };
  assert.deepEqual(hindernisse(gut), []);
  for (const anders of [
    { version: "1.2" }, { version: "1.2.3; rm" }, { version: "1.2.4" }, { changelog: CHANGELOG.replace("- Neu\n", "") }, { changelog: CHANGELOG.replace(" (05.01.2027)", "") },
    { changelog: `## Noch nicht freigegeben\n\n${CHANGELOG}` }, { fehlerhafte: [FEHLER] }, { markeVergeben: true }, { geaendert: true }, { geaendert: null },
  ]) assert.equal(hindernisse({ ...gut, ...anders }).length, 1, JSON.stringify(anders));
});

test("Testprotokoll: Fehler, kein einziger Test und fremder Commit verhindern die Freigabe", () => {
  assert.deepEqual(pruefeProtokoll(beispiel([{}, { ergebnis: "übersprungen" }]), COMMIT), []);
  assert.deepEqual(pruefeProtokoll(beispiel([{}, { ergebnis: "fehlgeschlagen" }]), COMMIT), ["nicht bestanden"]);
  assert.deepEqual(pruefeProtokoll(beispiel([]), COMMIT), ["nicht bestanden"]);
  assert.deepEqual(pruefeProtokoll(beispiel([{}]), "f".repeat(40)), ["gehört zu einem anderen Commit"]);
  const text = beispiel([{ name: "a | b" }]);
  for (const s of ["steuern 1.2.3", COMMIT, "2027-01-05 10:00:00 UTC", "v22.0.0", "Erfunden", "| bestanden | a \\| b | 1 ms |"]) assert.ok(text.includes(s), s);
});

test("Testprotokoll: „node --test“ meldet Fehler, übersprungene und innere Tests richtig", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-protokoll-"));
  const datei = join(ordner, "probe.test.mjs");
  writeFileSync(datei, `import { describe, test } from "node:test";
describe("gruppe", () => { test("darin", () => {}); });
test("gut", async (t) => { await t.test("innen", () => {}); });
test("schlecht", () => { throw new Error("Absicht"); });
test("später", { skip: true }, () => {});
test("offen", { todo: true }, () => { throw new Error("Absicht"); });
`);
  // Ohne NODE_TEST_CONTEXT, sonst hält sich der innere Lauf für einen Teil dieses Laufs.
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const { status, stdout } = spawnSync(process.execPath, ["--test", "--test-reporter=./scripts/testprotokoll.ts", datei], { cwd: wurzel, env, encoding: "utf8" });
  assert.equal(status, 1);
  assert.match(stdout, /\*\*nicht bestanden\*\*/);
  assert.match(stdout, /3 bestanden, 1 fehlgeschlagen, 2 übersprungen/);
  for (const zeile of ["| Gruppe | gruppe |", "| bestanden | – darin |", "| bestanden | – innen |", "| fehlgeschlagen | schlecht |", "| übersprungen | später |", "| übersprungen | offen |"]) assert.ok(stdout.includes(zeile), zeile);
});

test("Text der Freigabe: Änderungen und genau eine Warnung ganz oben", () => {
  assert.equal(abschnitt(CHANGELOG, "1.2.3")?.text, "- Neu");
  assert.match(freigabetext("1.2.3", CHANGELOG, null), /^- Neu\n[\s\S]*umfang\.md/);
  const gewarnt = `${warnung(FEHLER)}\n\n- Neu\n`;
  assert.ok(freigabetext("1.2.3", CHANGELOG, FEHLER).startsWith(gewarnt));
  const imProtokoll = freigabetext("1.2.3", CHANGELOG.replace("- Neu", gewarnt.trim()), FEHLER);
  assert.ok(imProtokoll.startsWith(gewarnt));
  assert.equal(imProtokoll.split("Erfundener Fehler").length, 2);
});

test("Freigabe bauen: Archive, Protokoll, Umfang und Prüfsummen, bei falschem Protokoll nichts", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-freigabe-"));
  const repo = join(ordner, "repo");
  mkdirSync(join(repo, "packages/umgebung"), { recursive: true });
  for (const d of ["package.json", "fehlerhafte-versionen.json", ARCHIVDATEI, ".gitattributes"]) cpSync(join(wurzel, d), join(repo, d));
  writeFileSync(join(repo, "CHANGELOG.md"), CHANGELOG);
  const git = (...args: string[]): string => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" }).trim();
  git("init", "-q");
  git("add", ".");
  git("commit", "-qm", "eins");
  const protokolle = join(ordner, "protokolle");
  mkdirSync(join(protokolle, "testprotokoll-linux"), { recursive: true });
  const lege = (text: string): void => writeFileSync(join(protokolle, "testprotokoll-linux/testprotokoll.md"), text);
  lege(beispiel([{}]));
  assert.throws(() => baue(repo, protokolle, join(ordner, "falsch")), /anderen Commit/);
  lege(beispiel([{ ergebnis: "fehlgeschlagen" }], git("rev-parse", "HEAD")));
  assert.throws(() => baue(repo, protokolle, join(ordner, "rot")), /nicht bestanden/);
  lege(beispiel([{}], git("rev-parse", "HEAD")));
  baue(repo, protokolle, join(ordner, "ziel"));
  const { version } = JSON.parse(lies("package.json"));
  assert.deepEqual(readdirSync(join(ordner, "ziel/dateien")).sort(), ["SHA256SUMS", `steuern-${version}.tar.gz`, `steuern-${version}.zip`, "testprotokoll-linux.md", "umfang.md"]);
  assert.equal(readFileSync(join(ordner, "ziel/dateien/SHA256SUMS"), "utf8").trim().split("\n").length, 4);
  // Wer das Archiv entpackt, hat kein Git. Der Commit steht trotzdem da, und jede Datei genau einmal.
  const archiv = `steuern-${version}.tar.gz`;
  const inhalt = execFileSync("tar", ["-tzf", archiv], { cwd: join(ordner, "ziel/dateien"), encoding: "utf8" }).split(/\r?\n/).filter((d) => d.endsWith("archiv.txt"));
  assert.deepEqual(inhalt, [`steuern-${version}/${ARCHIVDATEI}`]);
  execFileSync("tar", ["-xzf", archiv], { cwd: join(ordner, "ziel/dateien") });
  assert.equal(ermittleStand(join(ordner, `ziel/dateien/steuern-${version}`)).commit, git("rev-parse", "HEAD"));
});

test("Workflows: Actions auf festen Commit, Schreibrecht nur für das Veröffentlichen", () => {
  const ordner = ".github/workflows";
  let schreibend = 0;
  for (const datei of readdirSync(join(wurzel, ordner))) {
    const text = lies(`${ordner}/${datei}`);
    for (const [, ziel = ""] of text.matchAll(/uses: (\S+)/g)) assert.match(ziel, /^(\.\/|[\w-]+\/[\w-]+@[0-9a-f]{40}$)/, datei);
    assert.match(text, /^permissions:/m, datei);
    assert.doesNotMatch(text, /^\s+pull_request_target:|write-all|secrets\./m, datei);
    schreibend += text.match(/: write$/gm)?.length ?? 0;
  }
  assert.equal(schreibend, 1);
  assert.match(lies(`${ordner}/freigabe.yml`), /^on:\n  workflow_dispatch:\n    inputs:\n/m);
});
