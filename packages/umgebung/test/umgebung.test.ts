import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { eingabepfad, ermittleStand, fehlerhaftText, standText } from "../src/index.ts";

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

test("Als fehlerhaft gekennzeichnete Version", () => {
  const ordner = repo();
  const eintrag = { version: "1.2.3", gemeldet: "2027-02-01", fehler: "Erfundener Fehler.", wasTun: "Bitte 1.2.4 verwenden." };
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
