import assert from "node:assert/strict";
import { test } from "node:test";
import { leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, bricht, datei, einnahme, euer, kz, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const SOLL = { ...IST, umsatzsteuer: "soll" };
/** 1.000 € netto, Geld am 20.12.2025, Leistung am 10.02.2026 */
const VORHER = { netto: "1000,00", rechnungsdatum: "2025-12-15", zahlungsdatum: "2025-12-20" };
const regel = (rest: Felder = {}): Felder => einnahme("regel-19", "2026-02-10", { ...VORHER, steuer: "190,00", ...rest });
const klein = (rest: Felder = {}): Felder => einnahme("kleinunternehmer", "2026-02-10", { ...VORHER, ...rest });
const hinweise = (jahr: number, firma: Felder, b: Felder): string => leseBuchhaltung(datei(jahr, firma, [b])).hinweise.join("\n");

test("Geld als Kleinunternehmer, Leistung nach dem Wechsel: 1.000 € × 19 % = 190 € fehlen nicht mehr still", () => {
  for (const firma of [IST, SOLL]) {
    bricht(() => ustva("2026-Q1", firma, [regel()]), /„b1“: „zahlungAlsKleinunternehmer“ fehlt: Das Geld kam schon am 20\.12\.2025/);
    bricht(() => ustva("2026-Q1", firma, [regel({ zahlungAlsKleinunternehmer: true })]), /voll steuerpflichtig: 190,00 € Umsatzsteuer/);
    // Kein Wechsel: Die 190 € waren schon 2025 fällig.
    assert.equal(ustva("2026-Q1", firma, [regel({ zahlungAlsKleinunternehmer: false })]).nullmeldung, true);
    assert.equal(ustva("2025-Q4", firma, [regel()]).vorauszahlungCent, 190_00);
    // Andere Zeiträume und die EÜR hängen nicht davon ab. Das Geld zählte 2025.
    assert.equal(ustva("2026-Q2", firma, [regel()]).nullmeldung, true);
    assert.equal(euer(2026, firma, [regel({ zahlungAlsKleinunternehmer: true })]).gewinnCent, 0);
  }
  bricht(() => ustva("2026-Q1", IST, [einnahme("regel-7", "2026-02-10", { ...VORHER, steuer: "70,00", zahlungAlsKleinunternehmer: true })]), /70,00 € Umsatzsteuer/);
  assert.match(hinweise(2026, IST, regel()), /„zahlungAlsKleinunternehmer“ fehlt.*bricht ab/);
  assert.match(hinweise(2026, { ...IST, voranmeldung: "befreit" }, regel()), /betrifft die Jahreserklärung/);
  assert.equal(hinweise(2026, IST, regel({ zahlungAlsKleinunternehmer: false })), "");
});

test("Gegenrichtung: versteuert bezahlt, Leistung als Kleinunternehmer", () => {
  bricht(() => ustva("2026-Q1", KLEIN, [klein()]), /„zahlungAlsKleinunternehmer“ fehlt/);
  bricht(() => ustva("2026-Q1", KLEIN, [klein({ zahlungAlsKleinunternehmer: false })]), /bekommst du die Umsatzsteuer zurück/);
  assert.equal(ustva("2026-Q1", KLEIN, [klein({ zahlungAlsKleinunternehmer: true })]).abgabe.noetig, false);
});

test("Datei für das Jahr der Zahlung: rechnet wie vorher und nennt den möglichen Wechsel", () => {
  assert.match(hinweise(2025, KLEIN, klein()), /kein Kleinunternehmer mehr, fällt doch Umsatzsteuer an.*Datei für 2026/);
  assert.match(hinweise(2025, IST, regel()), /ist die Umsatzsteuer zurückzuholen.*Datei für 2026/);
  bricht(() => ustva("2025-Q4", IST, [regel({ zahlungAlsKleinunternehmer: true })]), /passt nicht zur Firma/);
  bricht(() => ustva("2026-Q1", IST, [regel({ zahlungsdatum: null, zahlungAlsKleinunternehmer: true })]), /passt nur zu einem „zahlungsdatum“/);
});

test("Keine Frage, wenn die Antwort nichts ändert", () => {
  // Zahlung im selben Jahr oder nach der Leistung, keine deutsche Steuer, Gutschrift
  assert.equal(ustva("2026-Q1", IST, [regel({ zahlungsdatum: "2026-01-20" })]).vorauszahlungCent, 190_00);
  assert.equal(ustva("2026-Q1", IST, [regel({ leistungsdatum: "2025-12-10", zahlungsdatum: "2026-01-20" })]).vorauszahlungCent, 190_00);
  assert.equal(kz(ustva("2026-Q1", IST, [einnahme("ausland", "2026-02-10", VORHER)]))["45"], "1000");
  assert.equal(ustva("2026-Q1", SOLL, [regel({ netto: "-1000,00", steuer: "-190,00", korrektur: true, rechnungBezahlt: false })]).vorauszahlungCent, -190_00);
});
