import assert from "node:assert/strict";
import { test } from "node:test";
import { ausVorgaengen, leseZeitraum } from "../src/index.ts";
import { IST, KLEIN, anlage, ausgabe, bricht, einnahme, kz, ustva } from "./hilfe.ts";

const MONAT = { ...IST, voranmeldung: "monat" };
const SOLL = { ...IST, umsatzsteuer: "soll" };

test("19 %, 7 % und Vorsteuer: Grundlage in vollen Euro", () => {
  const v = ustva("2026-Q1", IST, [
    einnahme("regel-19", "2026-01-10", { netto: "1000,60", steuer: "190,11" }),
    einnahme("regel-19", "2026-02-10", { netto: "500,70", steuer: "95,13" }),
    einnahme("regel-7", "2026-03-10", { netto: "200,99", steuer: "14,07" }),
    ausgabe("inland-19", "2026-01-20", { netto: "100,00", steuer: "19,00" }),
    anlage("2026-03-31", { netto: "2000,00", steuer: "380,00", abschreibung: "linear", nutzungsdauerJahre: 13 }),
    ausgabe("inland-19", "2026-01-21", { netto: "100,00", steuer: "19,00", vorsteuerabzug: false }),
  ]);
  // 1501,30 → 1501 × 19 % = 285,19. 200 × 7 % = 14,00. 299,19 − 399,00 = −99,81
  assert.deepEqual(kz(v), { 81: "1501", 86: "200", 66: "399,00", 83: "-99,81" });
  assert.equal(v.umsatzsteuerCent, 29919);
  assert.match(v.abgabe.grund, /Erstattung von 99,81 €/);
});

test("Ist zählt bei Zahlung, Soll bei Leistung", () => {
  const b = { art: "einnahme", steuerfall: "regel-19", netto: "1000,00", steuer: "190,00", rechnungsdatum: "2026-04-02", leistungsdatum: "2026-03-31", zahlungsdatum: "2026-07-01" };
  assert.deepEqual(kz(ustva("2026-Q1", SOLL, [b])), { 81: "1000", 83: "190,00" });
  assert.ok(ustva("2026-Q1", IST, [b]).nullmeldung);
  assert.deepEqual(kz(ustva("2026-Q3", IST, [b])), { 81: "1000", 83: "190,00" });
  // Anzahlung vor der Leistung zählt auch bei Soll schon bei Zahlung.
  assert.equal(kz(ustva("2026-Q1", SOLL, [{ ...b, leistungsdatum: "2026-05-01", zahlungsdatum: "2026-02-01" }]))["81"], "1000");
  assert.match(ustva("2026-Q1", IST, [{ ...b, zahlungsdatum: null }]).hinweise.join(), /b1/);
});

test("Teilzahlungen: je Zahlung eine Buchung, wie in docs/buchungsdatei.md", () => {
  const rechnung = { rechnungsdatum: "2026-02-10", leistungsdatum: "2026-02-09" };
  const raten = [
    einnahme("regel-19", "2026-03-02", { ...rechnung, brutto: "500,00" }),
    einnahme("regel-19", "2026-04-15", { ...rechnung, brutto: "690,00" }),
  ];
  // Rechnung 1.000,00 + 190,00. Ist: 420,17 im 1. und 579,83 im 2. Quartal. Soll: alles im 1. Quartal.
  assert.deepEqual([kz(ustva("2026-Q1", IST, raten))["81"], kz(ustva("2026-Q2", IST, raten))["81"]], ["420", "579"]);
  assert.equal(kz(ustva("2026-Q1", { ...IST, umsatzsteuer: "soll" }, raten))["81"], "1000");
});

test("Vorsteuer: Leistung und Rechnung müssen da sein, bei Anzahlung auch die Zahlung", () => {
  const b = { art: "ausgabe", kategorie: "uebrige", steuerfall: "inland-19", netto: "100,00", steuer: "19,00", rechnungsdatum: "2026-04-01", leistungsdatum: "2026-03-20", zahlungsdatum: null };
  assert.equal(kz(ustva("2026-Q2", IST, [b]))["66"], "19,00");
  assert.equal(kz(ustva("2026-Q1", IST, [{ ...b, rechnungsdatum: "2026-03-20", leistungsdatum: "2026-09-01", zahlungsdatum: "2026-03-25" }]))["66"], "19,00");
  assert.equal(kz(ustva("2026-Q3", IST, [{ ...b, rechnungsdatum: "2026-03-20", leistungsdatum: "2026-09-01" }]))["66"], "19,00");
});

test("§ 13b EU und Drittland: Steuer und Vorsteuer heben sich auf", () => {
  const v = ustva("2026-Q1", IST, [
    ausgabe("13b-eu-19", "2026-01-10", { netto: "99,99" }),
    ausgabe("13b-drittland-19", "2026-02-10", { netto: "250,50" }),
    ausgabe("13b-drittland-7", "2026-02-11", { netto: "100,00", vorsteuerabzug: false }),
  ]);
  // 99,99 × 19 % = 18,9981 → 19,00. 250,50 × 19 % = 47,595 → 47,60. 100 × 7 % = 7,00 ohne Vorsteuer.
  assert.deepEqual(kz(v), { 46: "99", 47: "19,00", 84: "350", 85: "54,60", 67: "66,60", 83: "7,00" });
});

test("§ 13b: Zeitpunkt EU nach Leistung, Drittland nach Rechnung, spätestens Folgemonat", () => {
  const b = { art: "ausgabe", kategorie: "edv", netto: "100,00", leistungsdatum: "2026-01-31", rechnungsdatum: "2026-03-05", zahlungsdatum: "2026-03-10" };
  assert.equal(kz(ustva("2026-01", MONAT, [{ ...b, steuerfall: "13b-eu-19" }]))["47"], "19,00");
  assert.equal(kz(ustva("2026-02", MONAT, [{ ...b, steuerfall: "13b-drittland-19" }]))["85"], "19,00");
  assert.equal(kz(ustva("2026-02", MONAT, [{ ...b, steuerfall: "13b-drittland-19", rechnungsdatum: "2026-02-01" }]))["85"], "19,00");
});

test("Umsätze ohne deutsche Steuer und EU-Erwerb", () => {
  const v = ustva("2026-Q1", IST, [
    einnahme("eu-lieferung", "2026-01-01", { netto: "10,00", ustIdKunde: "ATU12345678" }),
    einnahme("steuerfrei-mit-vorsteuer", "2026-01-01", { netto: "20,00" }),
    einnahme("steuerfrei-ohne-vorsteuer", "2026-01-01", { netto: "30,00" }),
    einnahme("13b-kunde-schuldet", "2026-01-01", { netto: "40,00" }),
    einnahme("eu-leistung", "2026-01-01", { netto: "50,00", ustIdKunde: "FR12345678901" }),
    einnahme("ausland", "2026-01-01", { netto: "60,00" }),
    einnahme("kein-umsatz", "2026-01-01", { netto: "70,00" }),
    ausgabe("eu-erwerb-19", "2026-01-01", { netto: "100,50" }),
  ]);
  // Erwerb: Formular rechnet 100 × 19 % = 19,00, Vorsteuer 100,50 × 19 % = 19,095 → 19,10
  assert.deepEqual(kz(v), { 41: "10", 43: "20", 48: "30", 60: "40", 21: "50", 45: "60", 89: "100", 61: "19,10", 83: "-0,10" });
  assert.match(v.hinweise.join(), /Zusammenfassende Meldung/);
  assert.match(v.hinweise.join(), /steuerfreie Umsätze ohne Vorsteuerabzug/);
});

test("Korrektur mindert Umsatz im Zeitraum der Änderung", () => {
  const v = ustva("2026-Q2", IST, [einnahme("regel-19", "2026-05-01", { netto: "-100,99", steuer: "-19,19", korrektur: true })]);
  assert.deepEqual(kz(v), { 81: "-100", 83: "-19,00" });
});

test("Abgabefrist: Wochenende, Feiertag, Dauerfristverlängerung", () => {
  const frist = (zeitraum: string, dauer = false) => {
    const firma = { ...IST, voranmeldung: zeitraum.includes("Q") ? "quartal" : "monat", dauerfristverlaengerung: dauer, ...(dauer && zeitraum.endsWith("-12") ? { sondervorauszahlung: "0,00" } : {}) };
    return ustva(zeitraum, firma, []).frist?.faellig;
  };
  assert.equal(frist("2026-01"), "2026-02-10"); // Dienstag
  assert.equal(frist("2025-12"), "2026-01-12"); // 10.01.2026 ist Samstag
  assert.equal(frist("2026-04"), "2026-05-11"); // 10.05.2026 ist Sonntag
  assert.equal(frist("2026-Q1"), "2026-04-10");
  assert.equal(frist("2026-Q1", true), "2026-05-11");
  assert.equal(frist("2026-12"), "2027-01-11"); // 10.01.2027 ist Sonntag
  assert.equal(frist("2026-12", true), "2027-02-10");
  assert.equal(frist("2025-01", true), "2025-03-10");
});

test("Sondervorauszahlung wird nur im Dezember abgezogen", () => {
  const firma = { ...MONAT, dauerfristverlaengerung: true, sondervorauszahlung: "150,00" };
  const b = (tag: string) => [einnahme("regel-19", tag, { netto: "1000,00", steuer: "190,00" })];
  assert.deepEqual(kz(ustva("2026-12", firma, b("2026-12-01"))), { 81: "1000", 39: "150,00", 83: "40,00" });
  assert.deepEqual(kz(ustva("2026-11", firma, b("2026-11-01"))), { 81: "1000", 83: "190,00" });
  bricht(() => ustva("2026-12", { ...firma, sondervorauszahlung: undefined }, []), /sondervorauszahlung/);
});

test("Nullmeldung", () => {
  const v = ustva("2026-Q1", IST, []);
  assert.deepEqual(kz(v), { 83: "0,00" });
  assert.equal(v.nullmeldung, true);
  assert.equal(v.abgabe.noetig, true);
});

test("Kleinunternehmer: nur § 13b-Steuer wird gemeldet, ohne Vorsteuer", () => {
  const umsatz = einnahme("kleinunternehmer", "2026-02-01", { netto: "1000,00" });
  assert.equal(ustva("2026-Q1", KLEIN, [umsatz]).abgabe.noetig, false);
  const v = ustva("2026-Q1", KLEIN, [ausgabe("13b-eu-19", "2026-02-01", { netto: "150,00" }), ausgabe("inland-19", "2026-02-01", { netto: "100,00", steuer: "19,00" })]);
  assert.equal(v.abgabe.noetig, true);
  assert.deepEqual(kz(v), { 46: "150", 47: "28,50", 83: "28,50" });
});

test("Falscher Zeitraum bricht ab", () => {
  bricht(() => ustva("2026-01", IST, []), /je Quartal/);
  bricht(() => ustva("2026-Q1", { ...IST, voranmeldung: "befreit" }, []), /befreit/);
  for (const falsch of ["2026-13", "2026-Q5", "2026", "Q1"]) bricht(() => leseZeitraum(falsch), /kein Voranmeldungszeitraum/);
});

test("Vorgänge aus einer anderen Buchführung reichen für die Voranmeldung", () => {
  const firma = { name: "GmbH (erfunden)", rechtsform: "gmbh", umsatzsteuer: "soll", voranmeldung: "quartal", dauerfristverlaengerung: false, sondervorauszahlung: null, gruendung: null, gesamtumsatzVorjahr: null, umsatzsteuerSeit: null } as const;
  const v = ausVorgaengen(firma, leseZeitraum("2026-Q1"), [{ id: "J1", kennzahl: "81", betrag: 10000, datum: "2026-01-05" }]);
  assert.deepEqual(kz(v), { 81: "100", 83: "19,00" });
});
