import assert from "node:assert/strict";
import { test } from "node:test";
import { berechneZusammenfassendeMeldung, erstelleZmCsv, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const A = "ATU12345678";
const B = "FR12345678901";
const KOPF = "#v3.0\n#ve3.2.1\nUmsatzsteuer-Identifikationsnummer (USt-IdNr.),Summe (Euro),Art der Leistung\n";
const leistung = (t: string, netto: string, ustIdKunde = A, rest: Felder = {}) => einnahme("eu-leistung", t, { netto, ustIdKunde, ...rest });
const ware = (t: string, netto: string, ustIdKunde = A) => einnahme("eu-lieferung", t, { netto, ustIdKunde });

function csv(zeitraum: string, buchungen: Felder[], firma: Felder = IST): string {
  const warenVorjahr = { "2025-Q1": "0,00", "2025-Q2": "0,00", "2025-Q3": "0,00", "2025-Q4": "0,00" };
  const roh = JSON.parse(datei(2026, firma, buchungen)) as Felder;
  return erstelleZmCsv(berechneZusammenfassendeMeldung(leseBuchhaltung(JSON.stringify(firma === KLEIN ? roh : { ...roh, zusammenfassendeMeldung: { warenVorjahr } })).buchhaltung, zeitraum));
}

test("CSV: Aufbau laut ELSTER-Hilfe, je Kunde und Art eine Zeile, ohne leere Zeile am Ende", () => {
  // A: Leistungen 1.200,50 + 799,50 = 2.000, Waren 300. B: 50 − 150 = −100.
  const text = csv("2026-Q1", [
    leistung("2026-01-10", "1200,50"), leistung("2026-03-31", "799,50"), ware("2026-02-10", "300,00"),
    leistung("2026-02-10", "50,00", B), leistung("2026-03-10", "-150,00", B, { korrektur: true }),
  ]);
  assert.equal(text, `${KOPF}${A},300,L\n${A},2000,S\n${B},-100,S`);
});

test("CSV: mehrere Meldungen im Quartal brauchen je eine Datei", () => {
  // 20.000 + 35.000 = 55.000 im Mai, also April und Mai zusammen und Juni einzeln.
  const b = [ware("2026-04-10", "20000,00"), ware("2026-05-10", "35000,00", B), ware("2026-06-10", "10,00")];
  bricht(() => csv("2026-Q2", b), /April und Mai 2026 \(--zeitraum 2026-05\), Juni 2026 \(--zeitraum 2026-06\)/);
  assert.equal(csv("2026-05", b), `${KOPF}${A},20000,L\n${B},35000,L`);
  assert.equal(csv("2026-06", b), `${KOPF}${A},10,L`);
});

test("CSV: Abbruch bei Cent, falschem Aufbau, zu kurzer Nummer und ohne Meldung", () => {
  bricht(() => csv("2026-Q1", [leistung("2026-01-10", "100,40"), leistung("2026-01-10", "5,00", B)]), /hat Cent[^:]*: ATU12345678\. Ob du abschneidest/);
  bricht(() => csv("2026-Q1", [leistung("2026-01-10", "100,00", "FR123")]), /passen nicht[^]*FR123/);
  // In Rumänien gibt es auch kurze Nummern. Die Importfunktion nimmt erst ab 7 Zeichen an.
  bricht(() => csv("2026-Q1", [leistung("2026-01-10", "100,00", "RO1234")]), /7 bis 14 Zeichen\): RO1234/);
  bricht(() => csv("2026-Q1", []), /Keine CSV-Datei: Dafür gibt es keine Umsätze/);
  bricht(() => csv("2026-Q1", [], KLEIN), /Keine CSV-Datei: Kleinunternehmer/);
});
