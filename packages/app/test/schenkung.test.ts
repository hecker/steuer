import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { berechneSchenkung } from "@steuern/rechenkern";
import { aufgaben } from "../src/aufgaben.ts";
import { ladeBestand } from "../src/daten.ts";
import { neuerOrdner, starte, wurzel } from "./hilfe.ts";

const beispiel = (name: string): string => readFileSync(join(wurzel, "beispiel", name), "utf8");
const ordner = (dateien: Record<string, string>): string => {
  const o = neuerOrdner();
  for (const [name, inhalt] of Object.entries(dateien)) writeFileSync(join(o, name), inhalt);
  return o;
};
const liste = (inhalt: string, heute: string) => { const a = aufgaben(ladeBestand(ordner({ "schenkung.json": inhalt }), heute).dateien, heute); return [...a.jetzt, ...a.frueher].map((x) => [x.dringlichkeit, x.titel, x.bis]); };

test("Schenkung: Die Anzeige steht mit Frist bei den Aufgaben, ohne Pflicht nicht", () => {
  const geld = beispiel("schenkung-2026.json");
  const frist = berechneSchenkung(geld, "2027-01-01").anzeige.frist;
  assert.equal(frist, "2027-02-22");
  assert.deepEqual(liste(geld, "2027-02-22"), [["offen", "Schenkung beim Finanzamt anzeigen", frist]]);
  assert.deepEqual(liste(geld, "2027-02-23"), [["vorbei", "Schenkung beim Finanzamt anzeigen", frist]]);
  assert.deepEqual(liste(beispiel("erbfall-erklaerung-2026.json"), "2027-01-01"), []);
});

test("Schenkung: Seite zeigt dieselben Zahlen, Zeilen und Hinweise wie der Rechenkern", async (t) => {
  const inhalt = beispiel("erbfall-erklaerung-2026.json");
  const s = berechneSchenkung(inhalt, "2027-01-01");
  const app = await starte(t, ordner({ "erbe.json": inhalt, "offene-punkte-schenkung.md": "- [ ] Liegt der Beschluss vor?\n", "vertrag.pdf": "x" }), "2027-01-01");
  const { text } = await app.seite("/");
  const feld = (name: string): string | undefined => new RegExp(`value="(-?\\d+)" data-feld="${name.replaceAll(".", "\\.")}"`).exec(text)?.[1];
  assert.equal(feld("schenkung.steuerCent"), "2142800");
  s.rechnung.forEach((r, i) => r.schritte.forEach((z, j) => assert.equal(feld(`schenkung.rechnung.${i}.${j}`), String(z.betragCent))));
  assert.match(text, /value="2\.001"[^>]*data-cent="200100"/);
  for (const h of [...s.hinweise, ...(s.ausfuellhilfe?.hinweise ?? [])]) assert.ok(text.includes(h), h);
  assert.match(text, /Liegt der Beschluss vor\?/);
  assert.doesNotMatch(text, /<nav|keine Buchung/);
});

test("Schenkung: neben anderen Dateien, mit Namen aus der Datei nur als Text", async (t) => {
  const boese = JSON.stringify({ ...JSON.parse(beispiel("schenkung-2026.json")), an: "<b>Bo</b>" });
  const app = await starte(t, ordner({ "a.json": boese, "b.json": beispiel("erbfall-ehepartner-2025.json"), "kaputt.json": '{"format":"steuern-schenkung/1","art":"x"}' }), "2027-01-10");
  const { text } = await app.seite("/");
  assert.match(text, /an &lt;b&gt;Bo&lt;\/b&gt;/);
  assert.match(text, /Steuer und Frist für die Anzeige/);
  assert.match(text, /nicht lesbar/);
  assert.doesNotMatch(text, /Für 2027 liegt noch keine Datei|mehrere Dateien/);
});
