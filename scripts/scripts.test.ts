import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { istIban, istSteuerId, pruefeDateiname, pruefeInhalt } from "./daten.ts";
import { skills } from "./skills.ts";
import { abweichungen, erzeuge } from "./steuerwissen.ts";

const wurzel = resolve(import.meta.dirname, "..");

test("Verweise für Claude Code passen zu .agents/skills", () => {
  assert.deepEqual(skills(wurzel, true), []);
});

test("AGENTS.md nennt jeden Skill", () => {
  const agents = readFileSync(join(wurzel, "AGENTS.md"), "utf8");
  const pfade = [...agents.matchAll(/`(\.agents\/skills\/[^`]+\/SKILL\.md)`/g)].map((m) => m[1] ?? "");
  assert.ok(pfade.length >= 2);
  for (const pfad of pfade) assert.ok(readFileSync(join(wurzel, pfad), "utf8").length > 0);
});

test("Wissensseiten und llms.txt sind aktuell", () => {
  assert.deepEqual(abweichungen(wurzel), [], "Bitte „npm run wissen“ ausführen.");
  for (const [pfad, inhalt] of erzeuge(wurzel)) assert.doesNotMatch(inhalt, /\{\{|undefined|NaN/, pfad);
});

test("Relative Links in Markdown-Dateien führen zu vorhandenen Dateien", () => {
  const dateien = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate", "*.md"], { cwd: wurzel, encoding: "utf8" })
    .split("\0").filter((d) => d && !d.startsWith("packages/rechenkern/wissen/seiten/") && existsSync(join(wurzel, d)));
  assert.ok(dateien.length > 20);
  const kaputt = dateien.flatMap((datei) =>
    [...readFileSync(join(wurzel, datei), "utf8").matchAll(/\]\(<?([^)>\s]+)>?\)/g)]
      .map((m) => (m[1] ?? "").split("#")[0] ?? "")
      .filter((ziel) => ziel && !/^[a-z]+:/.test(ziel) && !ziel.endsWith("/issues/new/choose"))
      // Adressen der Website, keine Dateien im Repo.
      .filter((ziel) => !(datei.startsWith("web/") && ziel.startsWith("/")))
      .filter((ziel) => !existsSync(resolve(wurzel, dirname(datei), decodeURI(ziel))))
      .map((ziel) => `${datei}: ${ziel}`));
  assert.deepEqual(kaputt, []);
});

test("Verweise: anlegen, veraltet und ohne Quelle erkennen", () => {
  const ordner = mkdtempSync(join(tmpdir(), "skills-"));
  const quelle = join(ordner, ".agents/skills/a");
  mkdirSync(quelle, { recursive: true });
  writeFileSync(join(quelle, "SKILL.md"), "---\r\nname: a\r\ndescription: Test\r\n---\r\n\r\nInhalt\r\n");
  assert.equal(skills(ordner, true).length, 1);
  assert.deepEqual(skills(ordner, false), []);
  assert.deepEqual(skills(ordner, true), []);
  mkdirSync(join(ordner, ".claude/skills/b"));
  assert.match(skills(ordner, true).join(), /b hat keine Quelle/);
});

// Die Nummern unten sind öffentliche Beispiele oder erfunden. Zusammengesetzt, damit die Prüfung sie nicht selbst meldet.
test("Datenprüfung: meldet Echtes, ohne den Fund zu zeigen", () => {
  const iban = "DE02120300000000" + "202051";
  const steuerId = "8609574" + "2719";
  assert.ok(istIban(iban));
  assert.ok(!istIban("DE03120300000000" + "202051"));
  assert.ok(istSteuerId(steuerId));
  assert.ok(!istSteuerId("8609574" + "2718"));
  const melde = (zeile: string) => pruefeInhalt("x.md", zeile);
  for (const zeile of [`Konto ${iban}`, `Konto ${iban.replace(/(.{4})/g, "$1 ").trim()}`, `ID ${steuerId}`, "Nr. 21/815/" + "08150", "Steuernummer 28930" + "81508152"]) {
    assert.equal(melde(zeile).length, 1, "nicht erkannt");
    assert.doesNotMatch(melde(zeile).join(), /\d{4}/);
  }
});

test("Datenprüfung: keine Fehlalarme", () => {
  for (const zeile of ["DE89 3704 0044 0532 0130 00", "12/345/67890", "am 01/02/2026", "1798724346943", "BMF IV C 6 - S 2142/00024/010/001", "12345678901", '"betrag": "12345678,90"']) {
    assert.deepEqual(pruefeInhalt("x.md", zeile), [], zeile);
  }
  assert.equal(pruefeDateiname("beispiel/Rechnung 1.PDF").length, 1);
  assert.equal(pruefeDateiname("kontoauszug.csv").length, 1);
  assert.equal(pruefeDateiname("scan.jpg").length, 1);
  assert.deepEqual(["web/public/foto.jpg", "README.md", "packages/x/csv.ts", "holding/beispiel/kontenplan.csv"].flatMap(pruefeDateiname), []);
});
