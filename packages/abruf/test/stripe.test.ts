/** Alle Ergebnisse von Hand gerechnet, alle Zahlen erfunden. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { leseAuszugsdatei } from "@steuern/rechenkern";
import { type B, type R, STRIPE_SCHLUESSEL, json, ordner, qonto, stripe, welt } from "./hilfe.ts";

const DATEI = "stripe-2026-03.json";
/** Februar: 100,00 − 3,15 = 96,85. März: 297,50 − 9,00, − 50,00, − 5,00, − 288,50. Stand 96,85 + 288,50 − 50 − 5 − 288,50 = 41,85. */
const MAERZ: B[] = [
  { am: "2026-02-10T12:00:00Z", typ: "charge", cent: 10_000, gebuehr: 315 },
  { am: "2026-03-03T12:00:00Z", typ: "charge", cent: 29_750, gebuehr: 900, rest: { description: "Rechnung RE-7", fee_details: [{ amount: 756, currency: "eur", type: "stripe_fee" }, { amount: 144, currency: "eur", type: "tax" }] } },
  { am: "2026-03-04T12:00:00Z", typ: "refund", cent: -5_000 },
  { am: "2026-03-05T12:00:00Z", typ: "stripe_fee", cent: -500 },
  { am: "2026-03-06T12:00:00Z", typ: "payout", cent: -28_850 },
  { am: "2026-03-31T22:30:00Z", typ: "payment", cent: 1_000 }, // 00:30 Uhr am 01.04.
];
const auszug = (ziel: string, datei = DATEI) => leseAuszugsdatei(readFileSync(join(ziel, datei), "utf8"), datei);
const maerz = ["stripe", "--von", "2026-03", "--ziel"] as const;

test("Umsatz und Gebühr sind zwei Zeilen: 96,85 + 297,50 − 9,00 − 50,00 − 5,00 − 288,50 = 41,85", async () => {
  const ziel = ordner();
  const { starte, anfragen } = welt([stripe(MAERZ, [], { je: 2 })]);
  const ausgabe = await starte(...maerz, ziel);
  const a = auszug(ziel);
  assert.deepEqual([a.konto, a.anfangCent, a.endeCent], ["Stripe", 9_685, 4_185]);
  assert.deepEqual(a.umsaetze.map((u) => [u.buchungstag, u.betragCent, u.name]), [
    ["2026-03-03", 29_750, "Stripe Zahlung"], ["2026-03-03", -900, "Stripe Gebühr"], ["2026-03-04", -5_000, "Stripe Erstattung"], ["2026-03-05", -500, "Stripe Gebühr"], ["2026-03-06", -28_850, "Stripe Auszahlung"],
  ]);
  assert.match(a.umsaetze[0]!.zweck, /^Rechnung RE-7 \/ ch_2$/);
  assert.match(a.umsaetze[1]!.zweck, /^Gebühr zu ch_2, darin Steuer 1,44 €$/);
  assert.match(ausgabe, /2026-03: Zahlungen 297,50 €, Erstattungen -50,00 €, Gebühren -14,00 €, Auszahlungen -288,50 €/);
  assert.ok(anfragen.every((x) => x.art === "GET" && x.url.host === "api.stripe.com" && x.kopf.get("authorization") === `Bearer ${STRIPE_SCHLUESSEL}` && x.kopf.get("stripe-version") === "2026-12-16.endive"));
});

test("Zwei Monate schließen aneinander an, auch in zwei Abrufen", async () => {
  const ziel = ordner();
  await welt([stripe(MAERZ)]).starte("stripe", "--von", "2026-02", "--ziel", ziel);
  await welt([stripe(MAERZ)]).starte("stripe", "--von", "2026-03", "--bis", "2026-04", "--ziel", ziel);
  assert.equal(auszug(ziel, "stripe-2026-02.json").endeCent, auszug(ziel).anfangCent);
  assert.deepEqual([auszug(ziel, "stripe-2026-04.json").anfangCent, auszug(ziel, "stripe-2026-04.json").endeCent], [4_185, 5_185]);
});

test("Eine Bewegung fehlt: Summe passt nicht zum Guthaben, Abbruch ohne Datei", async () => {
  const ziel = ordner();
  await assert.rejects(welt([stripe(MAERZ, [], { guthaben: 5_285 })]).starte(...maerz, ziel), /ergeben 51,85 €, das Guthaben ist aber 52,85 €\. Unterschied 1,00 €/);
  assert.deepEqual(readdirSync(ziel), []);
});

test("Abbruch im Zeitraum: fremde Art, Fremdwährung, einbehaltene Steuer, Testdaten. Außerhalb stört es nicht", async () => {
  const mit = (rest: B): B[] => [...MAERZ, rest];
  const faelle: [B, RegExp][] = [
    [{ am: "2026-03-07T12:00:00Z", typ: "application_fee", cent: 100 }, /Am 07\.03\.2026 [\s\S]*Art „application_fee“/],
    [{ am: "2026-03-07T12:00:00Z", typ: "topup", cent: 100 }, /Art „topup“[\s\S]*Aufladung/],
    [{ am: "2026-03-07T12:00:00Z", typ: "payout_minimum_balance_hold", cent: -100 }, /Mindestguthaben/],
    [{ am: "2026-03-07T12:00:00Z", typ: "contribution", cent: -100 }, /Stripe Climate/],
    [{ am: "2026-03-07T12:00:00Z", typ: "charge", cent: 100, rest: { currency: "usd" } }, /anderen Währung als Euro/],
    [{ am: "2026-03-07T12:00:00Z", typ: "charge", cent: 100, rest: { balance_type: "issuing" } }, /nicht unterstützt wird/],
    [{ am: "2026-03-07T12:00:00Z", typ: "charge", cent: 100, gebuehr: 10, rest: { fee_details: [{ amount: 10, currency: "eur", type: "withheld_tax" }] } }, /keine Gebühr von Stripe/],
    [{ am: "2026-03-07T12:00:00Z", typ: "charge", cent: 100, rest: { net: 99 } }, /amount, fee und net/],
  ];
  for (const [b, muster] of faelle) await assert.rejects(welt([stripe(mit(b), [], { guthaben: 5_185 + (b.rest?.["currency"] || b.rest?.["balance_type"] ? 0 : b.cent - (b.gebuehr ?? 0)) })]).starte(...maerz, ordner()), muster);
  const ziel = ordner();
  await welt([stripe(mit({ am: "2026-05-07T12:00:00Z", typ: "application_fee", cent: 100 }))]).starte(...maerz, ziel);
  assert.equal(auszug(ziel).endeCent, 4_185);
  await assert.rejects(welt([(url) => (url.pathname === "/v1/balance" ? json({ livemode: false, available: [], pending: [] }) : undefined)]).starte(...maerz, ziel), /Testdaten/);
});

test("Mehr Zeilen, als der Abgleich nimmt: 10.001 Zahlungen mit Gebühr sind 20.002 Zeilen, Abbruch", async () => {
  const ziel = ordner();
  const viele = Array.from({ length: 10_001 }, (): B => ({ am: "2026-03-07T12:00:00Z", typ: "charge", cent: 100, gebuehr: 10 }));
  await assert.rejects(welt([stripe(viele, [], { je: 5_000 })]).starte(...maerz, ziel), /20002 Zeilen[\s\S]*höchstens 20000/);
  assert.deepEqual(readdirSync(ziel), []);
});

test("Guthaben ändert sich während des Abrufs: noch einmal, dann Abbruch", async () => {
  let n = 0;
  const unruhig = welt([(url) => (url.pathname === "/v1/balance" ? json({ livemode: true, available: [{ amount: n++, currency: "eur" }], pending: [] }) : undefined), stripe(MAERZ)]);
  await assert.rejects(unruhig.starte(...maerz, ordner()), /ändert sich während des Abrufs/);
  assert.equal(n, 4);
});

const RECHNUNGEN: R[] = [
  { nr: "AB-0001", ausgestellt: "2026-02-27T12:00:00Z", brutto: 11_900, netto: 10_000 },
  { nr: "AB-0002", ausgestellt: "2026-03-03T12:00:00Z", brutto: 29_750, netto: 25_000 }, // 250,00 + 47,50
  { nr: "../AB/3", ausgestellt: "2026-03-20T12:00:00Z", brutto: 1_000, rest: { status: "open", currency: "usd" } },
  { nr: "", ausgestellt: null, brutto: 500 },
];

test("Rechnungen: Monat nach Ausstellung, Steuer 47,50, Fremdwährung ohne Betrag, Entwürfe gezählt", async () => {
  const ziel = ordner();
  const { starte, anfragen } = welt([stripe(MAERZ, RECHNUNGEN)]);
  const ausgabe = await starte(...maerz, ziel);
  const { rechnungen } = JSON.parse(readFileSync(join(ziel, "stripe-rechnungen-2026-03.json"), "utf8"));
  assert.deepEqual(rechnungen[0], {
    nummer: "AB-0002", datum: "2026-03-03", ausgestellt: "2026-03-03", status: "bezahlt", bezahltAm: "2026-03-03", kunde: "Erfundene Kundin", waehrung: "EUR",
    brutto: "297,50", netto: "250,00", steuer: "47,50", gutschriften: "0,00", beleg: "belege/stripe/2026-03/AB-0002_in_2.pdf",
  });
  assert.deepEqual([rechnungen.length, rechnungen[1].status, rechnungen[1].bezahltAm, rechnungen[1].waehrung, rechnungen[1].brutto], [2, "offen", null, "USD", null]);
  assert.deepEqual(readdirSync(join(ziel, "belege/stripe/2026-03")).sort(), ["---AB-3_in_3.pdf", "AB-0002_in_2.pdf"]);
  assert.match(ausgabe, /Entwürfe bei Stripe: 1\.[\s\S]*Rechnungen in Fremdwährung: 1\./);
  for (const a of anfragen.filter((x) => x.url.host !== "api.stripe.com")) assert.equal(a.kopf.get("authorization"), null);
});

test("Rechnung später bezahlt: Die Liste wird aktualisiert, der Auszug bleibt", async () => {
  const ziel = ordner();
  const offen = RECHNUNGEN.map((r, i) => (i === 1 ? { ...r, rest: { status: "open" } } : r));
  await welt([stripe(MAERZ, offen)]).starte(...maerz, ziel);
  assert.match(await welt([stripe(MAERZ, RECHNUNGEN)]).starte(...maerz, ziel), /stripe-2026-03\.json \(unverändert\)[\s\S]*stripe-rechnungen-2026-03\.json \(aktualisiert\)/);
});

test("Von Qonto und Stripe bis zum Abgleich: Die Auszahlung ist auf beiden Konten eine Umbuchung", async () => {
  const ziel = ordner();
  await welt([stripe(MAERZ.slice(1, 2).concat(MAERZ[4]!))]).starte(...maerz, ziel);
  await welt([qonto([{ am: "2026-03-09T08:00:00Z", cent: 28_850, stand: 28_850, label: "Stripe" }])]).starte("qonto", "--von", "2026-03", "--ziel", ziel);
  const beispiel = resolve(import.meta.dirname, "../../cli/beispiel/konto/buchungen-2026.json");
  const buchungen = { ...JSON.parse(readFileSync(beispiel, "utf8")), buchungen: [] };
  writeFileSync(join(ziel, "buchungen.json"), JSON.stringify(buchungen));
  const auszuege = [DATEI, "qonto-013000-2026-03.json"].filter((d) => existsSync(join(ziel, d))).flatMap((d) => ["--auszug", join(ziel, d)]);
  const konto = (...rest: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [resolve(import.meta.dirname, "../../cli/src/main.ts"), "konto", join(ziel, "buchungen.json"), ...auszuege, ...rest, "--json"], { encoding: "utf8" });
    assert.equal(status, 0, stderr + stdout);
    return JSON.parse(stdout);
  };
  const erstes = konto();
  assert.deepEqual(erstes.konten.map((k: { vollstaendig: boolean }) => k.vollstaendig), [true, true]);
  const auszahlung = erstes.umsaetze.filter((u: { betragCent: number }) => Math.abs(u.betragCent) === 28_850).map((u: { id: string }) => u.id);
  assert.equal(auszahlung.length, 2);
  writeFileSync(join(ziel, "angaben.json"), JSON.stringify({ format: "kontoangaben/1", bestaetigt: auszahlung.map((id: string) => ({ umsaetze: [id], erklaerung: "umbuchung" })) }));
  const zweites = konto("--angaben", join(ziel, "angaben.json"));
  // Offen sind nur noch Zahlung und Gebühr: 297,50 − 9,00 = 288,50
  assert.deepEqual(zweites.fehltInBuchungen.length, 2);
  assert.equal(zweites.vergleich.unterschiedCent, 28_850);
});
