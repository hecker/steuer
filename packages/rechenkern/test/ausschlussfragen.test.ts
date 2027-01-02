import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { AUSSCHLUSSFRAGEN } from "../src/index.ts";

const quelle = resolve(import.meta.dirname, "../src");
const docs = resolve(import.meta.dirname, "../../../docs");
const schluessel = (fragen: Record<string, unknown>): string[] => Object.entries(fragen).map(([feld, text]) => `${feld}: ${[text].flat().join(" ")}`);
const alle = new Set(Object.values(AUSSCHLUSSFRAGEN).flat().flatMap((t) => schluessel(t.fragen)));
const istErfasst = (fragen: Record<string, unknown>): boolean => schluessel(fragen).every((s) => alle.has(s));
const dateien = readdirSync(quelle, { recursive: true, encoding: "utf8" }).filter((d) => d.endsWith(".ts"));

/** Sehen aus wie Fragen mit Ja oder Nein, sind aber keine. */
const KEINE_FRAGEN: readonly string[] = ["AUSKUNFT_TEXTE", "BILANZPOSTEN", "EINKUNFTSARTEN", "EINZELWERTE", "FORTFUEHRUNG", "GEWERBE_MERKMALE", "KAEUFER_VERHAELTNISSE", "NICHT_TEILBAR", "VERFAHREN_FRAGEN", "VERWALTUNGSVERMOEGEN", "VORJAHR_FELDER"];

const istObjekt = (w: unknown): w is Record<string, unknown> => typeof w === "object" && w !== null && !Array.isArray(w);
/** Manche Formate haben je Art eine eigene Gruppe. Dann zählt jede Gruppe, leere ausgenommen. */
const gruppen = (w: Record<string, unknown>): Record<string, unknown>[] => (Object.values(w).every(istObjekt) ? Object.values(w).filter(istObjekt) : [w]).filter((g) => Object.keys(g).length > 0);
const istText = (w: unknown): boolean => [w].flat().every((t) => typeof t === "string");
/** Feldnamen mit Sätzen dahinter. Reine Bezeichnungen wie „Gewerbesteuer“ haben weniger als vier Wörter. */
const wieFragen = (g: Record<string, unknown>): boolean =>
  Object.entries(g).every(([feld, text]) => /^[a-z][a-zA-Z0-9]*$/.test(feld) && istText(text)) && Object.values(g).some((text) => [text].flat().join(" ").split(" ").length >= 4);

test("Jede Ausschlussfrage aus dem Code ist für die Seiten in docs erfasst, egal wie die Liste heißt", async () => {
  const listen = new Map<string, Set<Record<string, unknown>>>();
  for (const datei of dateien) {
    for (const [name, wert] of Object.entries(await import(pathToFileURL(join(quelle, datei)).href) as Record<string, unknown>)) {
      if (istObjekt(wert)) listen.set(name, (listen.get(name) ?? new Set()).add(wert));
    }
  }
  const fehlt = new Set<string>();
  for (const [name, werte] of listen) if (/AUSSCHLUESSE/.test(name)) for (const g of [...werte].flatMap(gruppen)) if (!istErfasst(g)) fehlt.add(name);
  // Wer Antworten zu einer ganzen Liste liest, nennt sie in derselben Datei.
  for (const datei of dateien) {
    const text = readFileSync(join(quelle, datei), "utf8");
    if (!/\.(antwort|jaNein)\((?!")/.test(text)) continue;
    for (const name of new Set(text.match(/\b[A-Z][A-Z0-9_]{2,}\b/g))) {
      for (const g of [...listen.get(name) ?? []].flatMap(gruppen)) if (wieFragen(g) && !istErfasst(g) && !KEINE_FRAGEN.includes(name)) fehlt.add(name);
    }
  }
  assert.deepEqual([...fehlt], [], "Fragen mit Ja oder Nein gehören in ausschlussfragen.ts, alles andere in KEINE_FRAGEN in diesem Test");
  assert.ok(alle.size > 300, String(alle.size));
});

test("Jede erfasste Frage steht mit Feldname und Text auf ihrer Seite in docs", () => {
  for (const [seite, tabellen] of Object.entries(AUSSCHLUSSFRAGEN)) {
    const text = readFileSync(join(docs, `${seite}.md`), "utf8");
    for (const { fragen } of tabellen) for (const [feld, frage] of Object.entries(fragen)) assert.ok(text.includes(`| \`${feld}\` | ${[frage].flat().join(" ")} |`), `${seite}: ${feld}`);
  }
});
