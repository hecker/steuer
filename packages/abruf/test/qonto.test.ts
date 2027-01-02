/** Alle Ergebnisse von Hand gerechnet, alle Zahlen erfunden. */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { leseAuszugsdatei } from "@steuern/rechenkern";
import { IBAN, PDF, type Q, QONTO_SCHLUESSEL, belegId, json, ordner, qonto, welt } from "./hilfe.ts";

const DATEI = "qonto-013000-2026-01.json";
const JAHRESWECHSEL: Q[] = [
  { am: "2025-12-31T22:30:00.000Z", cent: 5_000, stand: 100_000 }, // 23:30 Uhr am 31.12. in Deutschland
  { am: "2025-12-31T23:30:00.000Z", cent: 11_900, stand: 111_900, reference: "RE-2026-001", belege: [belegId(1)] }, // 00:30 Uhr am 01.01.
  { am: "2026-01-15T09:00:00.000Z", cent: -5_950, stand: 105_950, label: "Hosting erfunden" },
  { am: "2026-01-31T23:10:00.000Z", cent: 20_000, stand: 125_950 }, // 00:10 Uhr am 01.02.
];
const auszug = (ziel: string, datei = DATEI) => leseAuszugsdatei(readFileSync(join(ziel, datei), "utf8"), datei);

test("Jahreswechsel in deutscher Zeit: 1.000,00 + 119,00 − 59,50 = 1.059,50, der Februar schließt an", async () => {
  const ziel = ordner();
  const { starte, anfragen } = welt([qonto(JAHRESWECHSEL)]);
  const ausgabe = await starte("qonto", "--von", "2026-01", "--bis", "2026-02", "--ziel", ziel);
  const januar = auszug(ziel);
  assert.deepEqual([januar.konto, januar.von, januar.bis, januar.anfangCent, januar.endeCent], [IBAN, "2026-01-01", "2026-01-31", 100_000, 105_950]);
  assert.deepEqual(januar.umsaetze.map((u) => [u.buchungstag, u.betragCent, u.name, u.zweck]), [["2026-01-01", 11_900, "Erfundene Firma", "RE-2026-001"], ["2026-01-15", -5_950, "Hosting erfunden", ""]]);
  const februar = auszug(ziel, "qonto-013000-2026-02.json");
  assert.deepEqual([februar.anfangCent, februar.endeCent, februar.umsaetze.length], [105_950, 125_950, 1]);
  assert.match(ausgabe, /Belege: 1, davon neu 1/);
  assert.doesNotMatch(ausgabe, new RegExp(IBAN));
  // Nur lesen, und der Schlüssel geht nur an Qonto
  assert.ok(anfragen.every((a) => a.art === "GET"));
  for (const a of anfragen) assert.equal(a.kopf.get("authorization"), a.url.host === "thirdparty.qonto.com" ? QONTO_SCHLUESSEL : null, a.url.host);
  assert.ok(anfragen.filter((a) => a.url.host === "thirdparty.qonto.com").every((a) => a.weiterleitung === "error"));
});

test("Sommerzeit: 22:10 Uhr Weltzeit am 31.03. ist schon der 01.04.", async () => {
  const ziel = ordner();
  await welt([qonto([{ am: "2026-03-31T21:50:00Z", cent: 100, stand: 100 }, { am: "2026-03-31T22:10:00Z", cent: 200, stand: 300 }])]).starte("qonto", "--von", "2026-03", "--ziel", ziel);
  assert.deepEqual(auszug(ziel, "qonto-013000-2026-03.json").umsaetze.map((u) => u.betragCent), [100]);
});

test("Der Beleg liegt unter eigenem Namen, nicht unter dem aus der Antwort, und steht beim Umsatz", async () => {
  const ziel = ordner();
  await welt([qonto(JAHRESWECHSEL)]).starte("qonto", "--von", "2026-01", "--ziel", ziel);
  const pfad = `belege/qonto/2026-01/2026-01-01_${belegId(1)}.pdf`;
  assert.deepEqual(new Uint8Array(readFileSync(join(ziel, pfad))), PDF);
  assert.deepEqual(JSON.parse(readFileSync(join(ziel, DATEI), "utf8")).umsaetze[0].belege, [pfad]);
  assert.deepEqual(readdirSync(ziel).sort(), ["belege", DATEI]);
  if (process.platform !== "win32") assert.equal(statSync(join(ziel, DATEI)).mode & 0o777, 0o600);
});

test("Zweiter Abruf: nichts doppelt, nichts neu geladen, spätere Belege kommen dazu", async () => {
  const ziel = ordner();
  await welt([qonto(JAHRESWECHSEL)]).starte("qonto", "--von", "2026-01", "--ziel", ziel);
  const vorher = readFileSync(join(ziel, DATEI), "utf8");
  const zweiter = welt([qonto(JAHRESWECHSEL)]);
  assert.match(await zweiter.starte("qonto", "--von", "2026-01", "--ziel", ziel), /unverändert\): 2 Umsätze[\s\S]*davon neu 0/);
  assert.equal(readFileSync(join(ziel, DATEI), "utf8"), vorher);
  assert.ok(!zweiter.anfragen.some((a) => a.url.host === "belege.example"));
  const mitBeleg = JAHRESWECHSEL.map((u, i) => (i === 2 ? { ...u, belege: [belegId(2)] } : u));
  assert.match(await welt([qonto(mitBeleg)]).starte("qonto", "--von", "2026-01", "--ziel", ziel), /Umsätze unverändert, Belege aktualisiert/);
  assert.equal(JSON.parse(readFileSync(join(ziel, DATEI), "utf8")).umsaetze[1].belege.length, 1);
});

test("Andere Umsätze im selben Monat: Abbruch, die alte Datei bleibt", async () => {
  const ziel = ordner();
  writeFileSync(join(ziel, DATEI), "{\"von Hand\": true}");
  await assert.rejects(welt([qonto(JAHRESWECHSEL)]).starte("qonto", "--von", "2026-01", "--bis", "2026-02", "--ziel", ziel), /gibt es schon, mit anderen Umsätzen/);
  assert.equal(readFileSync(join(ziel, DATEI), "utf8"), "{\"von Hand\": true}");
  assert.deepEqual(readdirSync(ziel), [DATEI]);
});

test("250 Umsätze auf drei Seiten: alle da, 250 × 1,00 = 250,00", async () => {
  const ziel = ordner();
  const viele = Array.from({ length: 250 }, (_, i): Q => ({ am: new Date(Date.UTC(2026, 0, 2) + i * 60_000).toISOString(), cent: 100, stand: 100 * (i + 1) }));
  const { starte, anfragen } = welt([qonto(viele)]);
  await starte("qonto", "--von", "2026-01", "--ziel", ziel);
  const a = auszug(ziel);
  assert.deepEqual([a.umsaetze.length, a.anfangCent, a.endeCent], [250, 0, 25_000]);
  assert.deepEqual(anfragen.map((x) => x.url.searchParams.get("page")), [null, "1", "2", "3", "1"]);
});

test("Ein Umsatz fehlt in der Antwort: 1.000,00 + 119,00 ist nicht 1.059,50, Abbruch ohne Datei", async () => {
  const ziel = ordner();
  const luecke = [JAHRESWECHSEL[0]!, { ...JAHRESWECHSEL[2]! }];
  await assert.rejects(welt([qonto(luecke)]).starte("qonto", "--von", "2026-01", "--ziel", ziel), /1\.000,00 € plus Umsätze -59,50 €[\s\S]*1\.059,50 €/);
  assert.deepEqual(readdirSync(ziel), []);
});

test("Derselbe Zeitpunkt: Der Stand steht trotz offener Reihenfolge fest", async () => {
  const ziel = ordner();
  // 0 + 100 = 100, − 30 = 70, beides in derselben Sekunde, in der Antwort vertauscht
  const am = "2025-12-20T10:00:00Z";
  await welt([qonto([{ am, cent: -3_000, stand: 7_000 }, { am, cent: 10_000, stand: 10_000 }, { am: "2026-01-05T10:00:00Z", cent: 500, stand: 7_500 }])]).starte("qonto", "--von", "2026-01", "--ziel", ziel);
  assert.deepEqual([auszug(ziel).anfangCent, auszug(ziel).endeCent], [7_000, 7_500]);
});

test("Monat ohne Umsätze: eine Datei mit dem Stand davor. Leeres Konto: keine Datei", async () => {
  const ziel = ordner();
  await welt([qonto(JAHRESWECHSEL)]).starte("qonto", "--von", "2026-05", "--ziel", ziel);
  const mai = auszug(ziel, "qonto-013000-2026-05.json");
  assert.deepEqual([mai.anfangCent, mai.endeCent, mai.umsaetze.length], [125_950, 125_950, 0]);
  assert.match(await welt([qonto([])]).starte("qonto", "--von", "2026-04", "--ziel", ziel), /keine Umsätze und Stand 0,00 €, deshalb keine Datei/);
  assert.ok(!existsSync(join(ziel, "qonto-013000-2026-04.json")));
});

test("Abbruch: verdeckte IBAN, Fremdwährung, fehlender Stand, unbekannte Antwort", async () => {
  const faelle: [ReturnType<typeof qonto>, RegExp][] = [
    [qonto([], { iban: "DEXXXXXXXXXXXXXXXXXXXX" }), /IBAN eines Kontos nicht vollständig/],
    [qonto([], { currency: "USD" }), /nicht in Euro/],
    [qonto([{ am: "2026-01-05T10:00:00Z", cent: 100, stand: null }]), /keinen Kontostand/],
    [qonto([{ am: "2026-01-05T10:00:00Z", cent: 100, stand: 100, rest: { side: "both" } }]), /anders als in der öffentlichen Beschreibung \(side\)/],
    [qonto([{ am: "2026-01-05T10:00:00Z", cent: 100, stand: 100, belege: ["../../x"] }]), /attachment_ids/],
    [(url) => (url.pathname === "/v2/transactions" ? json({ transactions: [], meta: { next_page: null, total_count: 10_001 } }) : undefined), /mehr als 10000 Umsätze/],
    [(url) => (url.pathname === "/v2/transactions" ? json({ transactions: [], meta: { next_page: null, total_count: 1 } }) : undefined), /fehlt ein Teil/],
  ];
  for (const [antwort, muster] of faelle) {
    const ziel = ordner();
    await assert.rejects(welt([antwort, qonto([])]).starte("qonto", "--von", "2026-01", "--ziel", ziel), muster);
    assert.deepEqual(readdirSync(ziel), []);
  }
});

test("Externe Konten, die Qonto nur anzeigt, bleiben weg", async () => {
  await assert.rejects(welt([qonto([], { is_external_account: true })]).starte("qonto", "--von", "2026-01", "--ziel", ordner()), /nennt kein Konto/);
});

test("Beleg nicht ladbar oder keine Belegdatei: Umsätze kommen, der fehlende Beleg steht in der Ausgabe", async () => {
  for (const [antwort, muster] of [[new Response("weg", { status: 404 }), /Status 404/], [new Response("<html>"), /weder PDF noch PNG noch JPEG/], [new Response(null, { status: 302, headers: { Location: "http://unsicher.example/" } }), /keine sichere Adresse/]] as const) {
    const ziel = ordner();
    const ausgabe = await welt([(url) => (url.host === "belege.example" ? antwort : undefined), qonto(JAHRESWECHSEL)]).starte("qonto", "--von", "2026-01", "--ziel", ziel);
    assert.match(ausgabe, /Es fehlt etwas:[\s\S]*Umsatz vom 01\.01\.2026 über 119,00 €/);
    assert.match(ausgabe, muster);
    assert.equal(auszug(ziel).umsaetze.length, 2);
  }
});

test("Qonto kennt einen Beleg nicht mehr oder nennt keinen Link: Umsätze und der andere Beleg kommen, auch beim nächsten Mal", async () => {
  const zwei = JAHRESWECHSEL.map((u, i) => (i === 2 ? { ...u, belege: [belegId(2)] } : u));
  for (const [antwort, muster] of [[() => json({}, 404), /Umsatz vom 15\.01\.2026 über -59,50 €: Der Beleg fehlt, Status 404/], [() => json({}, 500), /Status 500/], [() => json({ attachment: { id: belegId(2) } }), /nennt keinen Link/]] as const) {
    const ziel = ordner();
    const fehlt = (url: URL) => (url.pathname === `/v2/attachments/${belegId(2)}` ? antwort() : undefined);
    assert.match(await welt([fehlt, qonto(zwei)]).starte("qonto", "--von", "2026-01", "--ziel", ziel), muster);
    assert.deepEqual(JSON.parse(readFileSync(join(ziel, DATEI), "utf8")).umsaetze.map((u: { belege?: string[] }) => u.belege?.length ?? 0), [1, 0]);
    assert.match(await welt([fehlt, qonto(zwei)]).starte("qonto", "--von", "2026-01", "--ziel", ziel), /unverändert\): 2 Umsätze/);
    assert.match(await welt([qonto(zwei)]).starte("qonto", "--von", "2026-01", "--ziel", ziel), /Belege aktualisiert[\s\S]*Belege: 2, davon neu 1/);
  }
  for (const [status, muster] of [[401, /nimmt den Schlüssel nicht an/], [403, /erlaubt mit diesem Schlüssel/], [429, /keine weiteren Anfragen/]] as const) {
    const ziel = ordner();
    await assert.rejects(welt([(url) => (url.pathname.startsWith("/v2/attachments/") ? json({}, status) : undefined), qonto(zwei)]).starte("qonto", "--von", "2026-01", "--ziel", ziel), muster);
    assert.ok(!existsSync(join(ziel, DATEI)));
  }
});

test("Notiz und geglätteter Name ändern sich, ein Beleg kommt dazu: derselbe Umsatz, der Beleg kommt an", async () => {
  const ziel = ordner();
  await welt([qonto(JAHRESWECHSEL)]).starte("qonto", "--von", "2026-01", "--ziel", ziel);
  const vorher = auszug(ziel).umsaetze;
  const danach = JAHRESWECHSEL.map((u, i) => (i === 2 ? { ...u, belege: [belegId(2)], rest: { note: "Beleg nachgetragen", clean_counterparty_name: "Hosting" } } : u));
  assert.match(await welt([qonto(danach)]).starte("qonto", "--von", "2026-01", "--ziel", ziel), /Umsätze unverändert, Belege aktualisiert[\s\S]*davon neu 1/);
  assert.deepEqual(auszug(ziel).umsaetze, vorher);
});

test("Derselbe Zeitpunkt über eine Seitengrenze, danach ein leerer Monat: 101 × 1,00 = 101,00", async () => {
  const ziel = ordner();
  const am = "2025-12-20T10:00:00Z";
  // In der Antwort stehen die 100 ersten vorn, der letzte mit dem Endstand erst auf Seite 2.
  const gleich = Array.from({ length: 101 }, (_, i): Q => ({ am, cent: 100, stand: 100 * (i + 1) })).reverse();
  await welt([qonto(gleich)]).starte("qonto", "--von", "2026-01", "--ziel", ziel);
  assert.deepEqual([auszug(ziel).anfangCent, auszug(ziel).endeCent], [10_100, 10_100]);
});

test("Zu viele Anfragen: Pause und noch einmal. Dauerhaft oder falscher Schlüssel: klare Meldung ohne Text des Anbieters", async () => {
  const ziel = ordner();
  let n = 0;
  const gebremst = welt([(url) => (url.pathname === "/v2/organization" && n++ < 2 ? json({}, 429, n === 1 ? {} : { "Retry-After": "7" }) : undefined), qonto(JAHRESWECHSEL)]);
  await gebremst.starte("qonto", "--von", "2026-01", "--ziel", ziel);
  assert.deepEqual(gebremst.pausen.map((p) => Math.floor(p / 1000)), [1, 7]);
  for (const [status, muster] of [[401, /nimmt den Schlüssel nicht an/], [403, /erlaubt mit diesem Schlüssel/], [429, /keine weiteren Anfragen/], [503, /gerade gestört/]] as const) {
    await assert.rejects(welt([() => json({ errors: [{ detail: `Schlüssel ${QONTO_SCHLUESSEL}` }] }, status)]).starte("qonto", "--von", "2026-01", "--ziel", ziel),
      (f: Error) => muster.test(f.message) && !f.message.includes(QONTO_SCHLUESSEL));
  }
  await assert.rejects(welt([], { hole: async () => { throw new TypeError("fetch failed"); } }).starte("qonto", "--von", "2026-01", "--ziel", ziel), /Keine Verbindung zu Qonto/);
});

test("Zielordner: muss da sein, nicht im Programm, kein Verweis nach außen", async () => {
  const { starte, anfragen } = welt([qonto(JAHRESWECHSEL)]);
  await assert.rejects(starte("qonto", "--von", "2026-01", "--ziel", join(ordner(), "fehlt")), /ist kein Ordner/);
  await assert.rejects(starte("qonto", "--von", "2026-01", "--ziel", resolve(import.meta.dirname, "..")), /im Programm selbst/);
  const programm = resolve(import.meta.dirname, "../../..");
  const umweg = join(ordner(), "umweg");
  symlinkSync(programm, umweg, process.platform === "win32" ? "junction" : "dir");
  for (const ziel of [join(umweg, "docs"), join(dirname(programm), basename(programm).toUpperCase(), "docs")].filter((p) => existsSync(p))) {
    await assert.rejects(starte("qonto", "--von", "2026-01", "--ziel", ziel), /im Programm selbst/, ziel);
  }
  assert.equal(anfragen.length, 0);
  if (process.platform === "win32") return;
  const [ziel, fremd] = [ordner(), ordner()];
  mkdirSync(join(ziel, "belege"));
  symlinkSync(fremd, join(ziel, "belege", "qonto"));
  await assert.rejects(starte("qonto", "--von", "2026-01", "--ziel", ziel), /kein Ordner, sondern etwas anderes/);
  assert.deepEqual(readdirSync(fremd), []);
});
