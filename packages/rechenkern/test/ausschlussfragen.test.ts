import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { AUSSCHLUSSFRAGEN } from "../src/index.ts";

const quelle = resolve(import.meta.dirname, "../src");
const docs = resolve(import.meta.dirname, "../../../docs");

test("Jede Ausschlussfrage aus dem Code steht mit Feldname und Text auf einer Seite in docs", async () => {
  const erfasst = new Set<unknown>(Object.values(AUSSCHLUSSFRAGEN).flatMap((tabellen) => tabellen.map((t) => t.fragen)));
  let gefunden = 0;
  for (const datei of readdirSync(quelle, { recursive: true, encoding: "utf8" }).filter((d) => d.endsWith("format.ts"))) {
    const namen = [...readFileSync(join(quelle, datei), "utf8").matchAll(/^export const (\w*AUSSCHLUESSE\w*)\b/gm)].map((m) => m[1] ?? "");
    if (namen.length === 0) continue;
    const modul = await import(pathToFileURL(join(quelle, datei)).href) as Record<string, Record<string, unknown>>;
    for (const name of namen) {
      const fragen = modul[name] ?? {};
      // Manche Formate haben je Art eine eigene Gruppe. Dann zählt jede Gruppe, leere ausgenommen.
      const gruppen = Object.values(fragen).every((f) => typeof f === "object" && !Array.isArray(f)) ? Object.values(fragen).filter((g) => Object.keys(g as object).length > 0) : [fragen];
      for (const gruppe of gruppen) assert.ok(erfasst.has(gruppe), `${datei}: ${name} fehlt in ausschlussfragen.ts`);
      gefunden += gruppen.length;
    }
  }
  assert.ok(gefunden > 50, String(gefunden));
  for (const [seite, tabellen] of Object.entries(AUSSCHLUSSFRAGEN)) {
    const text = readFileSync(join(docs, `${seite}.md`), "utf8");
    for (const { fragen } of tabellen) for (const [feld, frage] of Object.entries(fragen)) assert.ok(text.includes(`| \`${feld}\` | ${[frage].flat().join(" ")} |`), `${seite}: ${feld}`);
  }
});
