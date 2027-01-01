import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { AKTE_NICHT_UNTERSTUETZT } from "@steuern/rechenkern";
import { alleSeiten, neuerOrdner, starte, wurzel } from "./hilfe.ts";

const BEISPIEL = join(wurzel, "beispiel/fristen");
const ohneTags = (html: string): string => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

test("Startseite und Fristenseite: Überfälliges zuerst, dann was kommt", async (t) => {
  const app = await starte(t, BEISPIEL, "2026-10-05");
  const start = await app.seite("/");
  assert.match(ohneTags(start.text), /1 Frist ist überfällig\. Als Nächstes bis 12\.10\.2026/);
  assert.doesNotMatch(start.text, /anderes Format[^<]*akte\.json/);
  // Nur ein nächster Schritt: Die Voranmeldung am 12.10. liegt vor allem, was aus den einzelnen Dateien kommt.
  assert.doesNotMatch(start.text, /Nächster Schritt/);
  assert.match(start.text, /Aus den einzelnen Dateien/);
  assert.match(start.text, /Fristen aus Bescheid und Schenkung stehen trotzdem unter „Alle Fristen“/);
  const { status, text } = await app.seite("/fristen");
  assert.equal(status, 200);
  const klar = ohneTags(text);
  const stellen = ["Überfällig", "Lohnsteuer-Anmeldung August 2026", "Die nächsten 90 Tage", "Umsatzsteuer-Voranmeldung 3. Quartal 2026", "Später", "Körperschaftsteuererklärung 2025 abgeben"].map((s) => klar.indexOf(s));
  assert.ok(stellen.every((s, i) => s > (stellen[i - 1] ?? -1)), stellen.join(", "));
  assert.match(klar, /seit 25 Tagen vorbei/);
  assert.match(klar, /3 passen auf beiden Seiten/);
  assert.match(klar, /fehlt der Eingang/);
  assert.match(klar, /Sandkorn Beratung \(erfunden\), Nachzahlung laut Umsatzsteuererklärung 2025: abgegeben am 12\.08\.2026, 84,20 €, bezahlt am 09\.09\.2026/);
  assert.match(text, /<details><summary>Jahr läuft noch<\/summary><table>/);
  for (const u of AKTE_NICHT_UNTERSTUETZT) assert.ok(klar.includes(u.replaceAll("&", "&amp;")), u);
  // Alle Verweise führen irgendwohin.
  assert.ok((await alleSeiten(app)).has("/fristen.ics"));
});

test("Kalenderdatei: zum Herunterladen, nur mit Anmeldung", async (t) => {
  const app = await starte(t, BEISPIEL, "2026-10-05");
  const a = await app.seite("/fristen.ics");
  assert.equal(a.status, 200);
  assert.equal(a.kopf["content-type"], "text/calendar; charset=utf-8");
  assert.equal(a.kopf["content-disposition"], 'attachment; filename="steuerfristen.ics"');
  assert.match(a.text, /^BEGIN:VCALENDAR\r\n/);
  assert.equal((await app.seite("/fristen.ics", { cookie: "" })).status, 403);
});

test("Nichts offen: keine Kalenderdatei", async (t) => {
  const ordner = neuerOrdner();
  t.after(() => rmSync(ordner, { recursive: true, force: true }));
  const akte = JSON.parse(readFileSync(join(BEISPIEL, "mira-sandkorn/akte.json"), "utf8"));
  const [jahr] = akte.jahre;
  jahr.stand.einkommensteuer.geprueft = true;
  writeFileSync(join(ordner, "akte.json"), JSON.stringify({ ...akte, jahre: [jahr], zahlungen: [] }));
  const app = await starte(t, ordner, "2026-10-05");
  const { text } = await app.seite("/fristen");
  assert.match(text, /Deshalb gibt es keine Kalenderdatei/);
  assert.doesNotMatch(text, /fristen\.ics/);
  assert.equal((await app.seite("/fristen.ics")).status, 404);
});

test("Kaputte Akte: keine halbe Liste und kein Kalender. Nach der Reparatur ist alles wieder da", async (t) => {
  const ordner = neuerOrdner();
  t.after(() => rmSync(ordner, { recursive: true, force: true }));
  cpSync(BEISPIEL, ordner, { recursive: true });
  const app = await starte(t, ordner, "2026-10-05");
  writeFileSync(join(ordner, "wolkenwerk/akte.json"), '{ "format": "steuern-akte/1", ');
  assert.match((await app.seite("/")).text, /Eine Akte lässt sich nicht auswerten/);
  const { text } = await app.seite("/fristen");
  assert.match(text, /wolkenwerk\/akte\.json/);
  assert.doesNotMatch(text, /Voranmeldung 3\. Quartal/);
  assert.equal((await app.seite("/fristen.ics")).status, 404);
  cpSync(join(BEISPIEL, "wolkenwerk/akte.json"), join(ordner, "wolkenwerk/akte.json"));
  assert.match((await app.seite("/fristen")).text, /Voranmeldung 3\. Quartal/);
});

test("Ordner ohne Akte: Die Seite erklärt, was fehlt", async (t) => {
  const app = await starte(t, join(wurzel, "beispiel/steuerordner"));
  assert.match((await app.seite("/fristen")).text, /noch keine Akte/);
  assert.equal((await app.seite("/fristen.ics")).status, 404);
  assert.doesNotMatch((await app.seite("/")).text, /Alle Fristen ansehen/);
});
