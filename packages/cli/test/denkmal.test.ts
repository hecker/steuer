import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const miete = join(wurzel, "beispiel/denkmal-vermietung-2025.json");
const eigen = join(wurzel, "beispiel/denkmal-einkommensteuer-2025.json");
const maklerin = join(wurzel, "beispiel/maklerin-2025.json");
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Vermietetes Denkmal: Zeile, Plan und JSON", () => {
  const { status, stdout, stderr } = cli("anlage-v", miete);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Verlust: 3\.200,00 €/);
  assert.match(stdout, / +41 +31 .*9\.000,00 € +9000 €/);
  assert.match(stdout, /Erhöhte Abschreibung, so geht es weiter/);
  assert.match(stdout, /2034.*5\.200,00 €/);
  const a = JSON.parse(cli("anlage-v", miete, "--json").stdout);
  assert.deepEqual([a.ueberschussCent, a.denkmal[0].betragCent], [-320000, 900000]);
});

test("Eigenes Denkmal in der Einkommensteuer", () => {
  const { status, stdout, stderr } = cli("est", eigen, "--anlage", maklerin);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Eigenes Denkmal oder Haus im Sanierungsgebiet.*7\.830,00 €/);
  assert.match(stdout, /Anlage FW/);
  assert.match(stdout, /1\.383,00 €/);
});

test("Einzug im ersten Jahr: est und abgabe zeigen denselben Hinweis, den Namen des Hauses einmal", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-denkmal-"));
  try {
    const e = JSON.parse(readFileSync(eigen, "utf8"));
    const [haus] = e.denkmal.gebaeude;
    Object.assign(haus, { objekt: "Haus", einzug: "2025-08-01", massnahmen: [haus.massnahmen[1]] });
    const datei = join(ordner, "e.json");
    writeFileSync(datei, JSON.stringify(e));
    const hinweis = (...args: string[]): string => {
      const { stdout, stderr } = cli(...args);
      const zeilen = stdout.split("\n").filter((z) => z.includes("9 K 279/12"));
      assert.equal(zeilen.length, 1, stdout + stderr);
      return (zeilen[0] ?? "").replace(/^- (Nicht amtlich geklärt: )?/, "");
    };
    const est = hinweis("est", datei, "--anlage", maklerin);
    assert.match(est, /^„Haus“: Du hast 2025 .*Viele Fachleute wollen nach Monaten kürzen/);
    assert.equal(hinweis("abgabe", datei, "--anlage", maklerin, "--ohne-auszug", "Beispiel"), est);
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
});

test("Ohne Bescheinigung: kein Ergebnis, sondern was fehlt", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-denkmal-"));
  try {
    const d = JSON.parse(readFileSync(miete, "utf8"));
    d.denkmal[0].bescheinigung = null;
    const e = JSON.parse(readFileSync(eigen, "utf8"));
    delete e.denkmal.gebaeude[0].massnahmen[0].bescheinigung;
    for (const [name, inhalt, ...args] of [["v.json", d, "anlage-v"], ["e.json", e, "est", "--anlage", maklerin]] as const) {
      const datei = join(ordner, name);
      writeFileSync(datei, JSON.stringify(inhalt));
      const [befehl, ...rest] = args;
      const { status, stdout, stderr } = cli(befehl, datei, ...rest);
      assert.deepEqual([status, stdout], [1, ""]);
      assert.match(stderr, /Bescheinigung fehlt/);
    }
  } finally {
    rmSync(ordner, { recursive: true });
  }
});
