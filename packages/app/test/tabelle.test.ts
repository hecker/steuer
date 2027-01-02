import assert from "node:assert/strict";
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { leseZip } from "@steuern/umgebung";
import { type App, neuerOrdner, starte, wurzel } from "./hilfe.ts";

const ordnerMit = (dateien: Record<string, string>): string => {
  const o = neuerOrdner();
  for (const [ziel, von] of Object.entries(dateien)) copyFileSync(join(wurzel, "beispiel", von), join(o, ziel));
  return o;
};
/** Folgt dem Verweis auf der Seite und liest das erste Blatt. */
async function lade(app: App, seite: string): Promise<{ name: string; text: string; html: string }> {
  const { status, text: html } = await app.seite(seite);
  assert.equal(status, 200);
  const ziel = /href="\.(\/tabelle\?[^"]*)" download="([^"]*)"/.exec(html);
  assert.ok(ziel, "Der Verweis fehlt.");
  const pfad = (ziel[1] ?? "").replaceAll("&amp;", "&");
  const a = await fetch(`http://127.0.0.1:${app.port}${app.pfad}${pfad}`, { headers: { cookie: app.cookie } });
  assert.equal(a.status, 200);
  assert.equal(a.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(a.headers.get("content-disposition"), `attachment; filename="${ziel[2]}"`);
  assert.equal((await app.seite(pfad, { cookie: "" })).status, 403);
  const z = leseZip(new Uint8Array(await a.arrayBuffer()), 1e8);
  return { name: ziel[2] ?? "", html, text: z.lies("xl/worksheets/sheet1.xml")?.toString() ?? "" };
}
const grosserBetrag = (html: string): string => (Number(/<p class="gross"><data value="(-?\d+)"/.exec(html)?.[1]) / 100).toFixed(2);

test("Gewinn und Umsatzsteuer: dieselbe Zahl wie auf der Seite, Vorläufiges steht auch auf dem Ausdruck", async (t) => {
  const app = await starte(t, ordnerMit({ "buchungen-2026.json": "atelier-2026.json" }), "2026-05-05");
  const e = await lade(app, "/gewinn?datei=buchungen-2026.json");
  assert.equal(e.name, "euer-2026.xlsx");
  assert.ok(e.text.includes(`<v>${grosserBetrag(e.html)}</v>`), grosserBetrag(e.html));
  assert.match(e.text, /VORLÄUFIG, NICHT ABGEBEN: Der Zeitraum ist noch nicht vorbei/);
  assert.match(e.html, /<p class="nur-drucken"><strong>Vorläufig\.<\/strong> Der Zeitraum ist noch nicht vorbei/);
  const u = await lade(app, "/umsatzsteuer?datei=buchungen-2026.json&zeitraum=2026-Q1");
  assert.equal(u.name, "voranmeldung-2026-q1.xlsx");
  assert.ok(u.text.includes(`<v>${grosserBetrag(u.html)}</v>`), grosserBetrag(u.html));
});

test("Holding und Bücher", async (t) => {
  const app = await starte(t, ordnerMit({ "holding-2026.json": "holding-2026.json" }), "2027-02-01");
  assert.equal((await lade(app, "/datei?datei=holding-2026.json")).name, "abschluss-2026.xlsx");
  const stand = await lade(app, "/buecher?datei=holding-2026.json&stand=2026-09");
  assert.equal(stand.name, "buecher-2026-09.xlsx");
  assert.match(stand.html, /<strong>Vorläufig\.<\/strong>[^<]*Zwischenstand/);
  for (const falsch of ["art=euer", "art=x", "art=buecher&teil=2025", "art=voranmeldung&teil=2026-Q1", ""]) assert.equal((await app.seite(`/tabelle?datei=holding-2026.json&${falsch}`)).status, 404, falsch);
});
