import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, posix, resolve, win32 } from "node:path";
import { test } from "node:test";
import { Lesefehler, NUR_ORDNER, eingabepfad, enthaelt, ermittleStand, fehlerhaftText, liesNachbarn, pluginsOrdner, standText } from "../src/index.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const git = (ordner: string, ...args: string[]): string =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { cwd: ordner, encoding: "utf8" }).trim();

/** Kleines Repo mit den Dateien, aus denen der Stand entsteht */
function repo(): string {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-stand-"));
  mkdirSync(join(ordner, "packages/umgebung"), { recursive: true });
  cpSync(join(wurzel, ".gitattributes"), join(ordner, ".gitattributes"));
  writeFileSync(join(ordner, "packages/umgebung/archiv.txt"), "commit $Format:%H$\nnamen $Format:%D$\n");
  writeFileSync(join(ordner, "package.json"), '{"version":"1.2.3"}\n');
  writeFileSync(join(ordner, "fehlerhafte-versionen.json"), "[]\n");
  git(ordner, "init", "-q");
  git(ordner, "add", ".");
  git(ordner, "commit", "-qm", "eins");
  return ordner;
}

test("Stand mit Git: nicht freigegeben, freigegeben, geändert, danach weiterentwickelt", () => {
  const ordner = repo();
  const commit = git(ordner, "rev-parse", "HEAD");
  assert.deepEqual(ermittleStand(ordner), { version: "1.2.3", commit, freigegeben: false, geaendert: false, fehlerhaft: null });
  assert.equal(standText(ermittleStand(ordner)), `Version 1.2.3, Commit ${commit.slice(0, 12)}, nicht freigegeben`);
  git(ordner, "tag", "v1.2.2");
  assert.equal(ermittleStand(ordner).freigegeben, false);
  git(ordner, "tag", "v1.2.3");
  assert.equal(standText(ermittleStand(ordner)), `Version 1.2.3, Commit ${commit.slice(0, 12)}, freigegeben`);
  writeFileSync(join(ordner, "neu.txt"), "gehört nicht zum Programm");
  assert.equal(ermittleStand(ordner).geaendert, false);
  writeFileSync(join(ordner, "package.json"), '{"version":"1.2.3","x":1}\n');
  assert.equal(standText(ermittleStand(ordner)), `Version 1.2.3, Commit ${commit.slice(0, 12)}, nicht freigegeben, Dateien geändert`);
  git(ordner, "commit", "-qam", "zwei");
  assert.deepEqual([ermittleStand(ordner).freigegeben, ermittleStand(ordner).geaendert], [false, false]);
});

test("Stand ohne Git: Archiv kennt seinen Commit, auch als Kopie in einem fremden Repo", () => {
  const ordner = repo();
  const commit = git(ordner, "rev-parse", "HEAD");
  const packe = (): string => {
    const ziel = join(repo(), "kopie");
    git(ordner, "archive", "--prefix=kopie/", "-o", join(ziel, "../a.tar"), "HEAD");
    execFileSync("tar", ["-xf", "a.tar"], { cwd: resolve(ziel, "..") });
    return ziel;
  };
  assert.deepEqual(ermittleStand(packe()), { version: "1.2.3", commit, freigegeben: false, geaendert: null, fehlerhaft: null });
  git(ordner, "tag", "v1.2.3");
  const s = ermittleStand(packe());
  assert.equal(s.freigegeben, true);
  assert.match(standText(s), /, freigegeben, ohne Git nicht prüfbar, ob Dateien geändert sind$/);
});

test("Stand ohne Git und ohne Archiv: Commit unbekannt, nie freigegeben", () => {
  const ordner = repo();
  git(ordner, "tag", "v1.2.3");
  rmSync(join(ordner, ".git"), { recursive: true, force: true });
  assert.deepEqual(ermittleStand(ordner), { version: "1.2.3", commit: null, freigegeben: false, geaendert: null, fehlerhaft: null });
  assert.match(standText(ermittleStand(ordner)), /Commit unbekannt, nicht freigegeben/);
});

test("Stand im Plugin: Claude nennt den Ordner nach dem Commit", () => {
  const lege = (...teile: string[]): string => {
    const ziel = join(mkdtempSync(join(tmpdir(), "steuern-stand-")), ...teile);
    cpSync(repo(), ziel, { recursive: true, filter: (pfad) => !pfad.endsWith(".git") });
    return ziel;
  };
  const s = ermittleStand(lege("plugins", "cache", "steuer-so", "steuern", "0123456789ab"));
  assert.deepEqual([s.commit, s.freigegeben], ["0123456789ab", false]);
  assert.match(standText(s), /Commit 0123456789ab, nicht freigegeben/);
  for (const fremd of [["0123456789ab"], ["plugins", "cache", "steuer-so", "steuern", "0.2.0"]]) assert.equal(ermittleStand(lege(...fremd)).commit, null);
});

test("Ordner der Plugins von Claude Code: aus dem Ort des Programms, auch unter Windows und verlegt", () => {
  const liste = (...da: string[]) => (pfad: string): boolean => da.includes(pfad);
  const mac = "/Users/erfunden/.claude/plugins";
  for (const unten of ["cache/steuer-so/steuern/0123456789ab", "marketplaces/steuer-so"]) {
    assert.equal(pluginsOrdner(`${mac}/${unten}`, liste(), posix), mac);
    assert.equal(pluginsOrdner(`/daten/claude/${unten}`, liste("/daten/claude/known_marketplaces.json"), posix), "/daten/claude");
    const windows = unten.replaceAll("/", "\\");
    assert.equal(pluginsOrdner(`C:\\Users\\Erfunden\\.claude\\plugins\\${windows}`, liste(), win32), "C:\\Users\\Erfunden\\.claude\\plugins");
    assert.equal(pluginsOrdner(`D:\\Claude\\${windows}`, liste("D:\\Claude\\known_marketplaces.json"), win32), "D:\\Claude");
  }
  // Ein normaler Klon, der zufällig in einem Ordner mit diesem Namen liegt
  for (const klon of ["/Users/erfunden/plugins/steuern", "/Users/erfunden/plugins/marketplaces/steuern"]) assert.equal(pluginsOrdner(klon, liste(), posix), null);
  assert.equal(pluginsOrdner("C:\\Users\\Erfunden\\plugins\\steuern", liste(), win32), null);
  assert.equal(pluginsOrdner("\\\\server\\plugins\\steuern", liste(), win32), null);
});

test("Als fehlerhaft gekennzeichnete Version", () => {
  const ordner = repo();
  const eintrag = { version: "1.2.3", gemeldet: "2027-02-01", kurz: "Erfunden.", fehler: "Erfundener Fehler.", wasTun: "Bitte 1.2.4 verwenden." };
  writeFileSync(join(ordner, "fehlerhafte-versionen.json"), JSON.stringify([{ ...eintrag, version: "1.2.2" }, eintrag]));
  const { fehlerhaft } = ermittleStand(ordner);
  assert.ok(fehlerhaft);
  assert.equal(fehlerhaftText(fehlerhaft), "Version 1.2.3 ist fehlerhaft: Erfundener Fehler. Bitte 1.2.4 verwenden.");
});

test("Pfade: „~“ steht für den eigenen Ordner, auch mit Rückstrich", () => {
  assert.equal(eingabepfad("~"), homedir());
  assert.equal(eingabepfad("~/Steuern"), join(homedir(), "Steuern"));
  if (process.platform === "win32") assert.equal(eingabepfad("~\\Steuern"), join(homedir(), "Steuern"));
  assert.equal(eingabepfad("~x"), resolve(process.env["INIT_CWD"] ?? process.cwd(), "~x"));
});

test("Ordner enthält einen anderen, unabhängig von Schreibweise und Umweg", () => {
  const basis = mkdtempSync(join(tmpdir(), "steuern-enthaelt-"));
  try {
    const [nutzer, ich, steuern] = [join(basis, "Nutzer"), join(basis, "Nutzer/Ich"), join(basis, "Nutzer/Ich/Steuern")];
    mkdirSync(steuern, { recursive: true });
    mkdirSync(join(basis, "Nutzer/Ichbin"));
    for (const aussen of [resolve(basis, "/"), basis, nutzer, ich]) assert.equal(enthaelt(aussen, ich), true, aussen);
    for (const aussen of [steuern, join(basis, "Nutzer/Ichbin")]) assert.equal(enthaelt(aussen, ich), false, aussen);
    // Mac und Windows: dieselben Ordner, anders geschrieben
    for (const anders of [join(basis, "nutzer"), join(basis, "NUTZER/iCH")]) if (existsSync(anders)) assert.equal(enthaelt(anders, ich), true, anders);
    symlinkSync(nutzer, join(basis, "umweg"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(enthaelt(join(basis, "umweg"), ich), true);
    assert.equal(enthaelt(ich, join(basis, "umweg/Ich")), true);
  } finally {
    rmSync(basis, { recursive: true, force: true });
  }
});

test("Nachbardateien: nur aus demselben Ordner, Links brechen ab, auch im freigegebenen Ordner", { skip: process.platform === "win32" }, () => {
  const o = realpathSync(mkdtempSync(join(tmpdir(), "steuern-nachbarn-")));
  mkdirSync(join(o, "2026/offene-punkte-ordner.md"), { recursive: true });
  writeFileSync(join(o, "offene-punkte.md"), "oben");
  writeFileSync(join(o, "2026/offene-punkte-2026.md"), "richtig");
  writeFileSync(join(o, "2026/andere.md"), "anders");
  writeFileSync(join(o, "2026/a.json"), "{}");
  const muster = /^offene-punkte.*\.md$/i;
  const texte = (datei: string): string[] => liesNachbarn(datei, muster).map((n) => n.text);
  assert.deepEqual(texte(join(o, "2026/a.json")), ["richtig"]);
  process.env[NUR_ORDNER] = o;
  try {
    assert.deepEqual(texte("2026/a.json"), ["richtig"]);
    assert.throws(() => texte("../a.json"), Lesefehler);
  } finally {
    delete process.env[NUR_ORDNER];
  }
  assert.throws(() => texte(join(o, "fehlt/a.json")), Lesefehler);
  // Ein Link wird nicht still übergangen, sonst fehlten seine Fragen.
  symlinkSync(join(o, "offene-punkte.md"), join(o, "2026/offene-punkte-link.md"));
  assert.throws(() => texte(join(o, "2026/a.json")), /„offene-punkte-link\.md“: Symbolische Links/);
});
