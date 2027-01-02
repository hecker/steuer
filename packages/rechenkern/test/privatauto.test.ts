import assert from "node:assert/strict";
import { test } from "node:test";
import { type Kontoauszug, berechneEuer, berechneJahreserklaerung, berechneVoranmeldung, gleicheKontoAb, leseBuchhaltung, leseKontoangaben } from "../src/index.ts";
import { IST, KLEIN, am, bricht, kz, kzEuer } from "./hilfe.ts";

type Felder = Record<string, unknown>;

/** 3.000 von 12.000 km für den Betrieb: 25 % */
const AUTO: Felder = { id: "auto", text: "Kleinwagen", zuordnung: "privat", kilometer: { gesamt: 12000, privat: 9000 }, wege: null };
const km = (gesamt: number, privat: number): Felder => ({ ...AUTO, kilometer: { gesamt, privat } });
const beleg = (id: string, privatauto: string | undefined, netto: string, steuer: string, rest: Felder = {}): Felder =>
  ({ id, text: "Beleg", art: "ausgabe", kategorie: "fahrtkosten", fahrzeug: "auto", privatauto, steuerfall: "inland-19", netto, steuer, ...am("2026-02-10"), ...rest });
const lies = (autos: Felder[], buchungen: Felder[], firma: Felder = IST, jahr = 2026, rest: Felder = {}) =>
  leseBuchhaltung(JSON.stringify({ format: "steuern-buchungen/1", jahr, firma, fahrzeuge: autos, buchungen, ...rest }));
const kz66 = (autos: Felder[], buchungen: Felder[], zeitraum = "2026-Q1") => kz(berechneVoranmeldung(lies(autos, buchungen, IST, Number(zeitraum.slice(0, 4))).buchhaltung, zeitraum))["66"];

const TANKEN = beleg("tanken", "tanken", "200,00", "38,00");

test("Anteil nach Kilometern für Tanken, Werkstatt, Teile und Leasing", () => {
  // 25 % von 38,00 = 9,50
  assert.equal(kz66([AUTO], [TANKEN]), "9,50");
  // Je Beleg gerundet: 11,41 × 25 % = 2,8525 → 2,85; 19,02 × 25 % = 4,755 → 4,76; zusammen 7,61
  assert.equal(kz66([AUTO], [beleg("a", "werkstatt", "60,05", "11,41"), beleg("b", "teile", "100,11", "19,02")]), "7,61");
  // Leasing 300,00 + 57,00: 25 % = 14,25
  assert.equal(kz66([AUTO], [beleg("rate", "leasing", "300,00", "57,00", { kategorie: "kfzLeasing" })]), "14,25");
  // Wege zum Betrieb zählen mit: 2 × 10 × 100 = 2.000 km stecken in den 3.000 km, der Anteil bleibt 25 %
  assert.equal(kz66([{ ...AUTO, wege: { entfernung: 10, tage: 100 } }], [TANKEN]), "9,50");
  // 1.000 von 3.000 km: 38,00 / 3 = 12,666… → 12,67
  assert.equal(kz66([km(3000, 2000)], [TANKEN]), "12,67");
  // auch 2025 und 2027
  assert.equal(kz66([AUTO], [{ ...TANKEN, ...am("2025-02-10") }], "2025-Q1"), "9,50");
  assert.equal(kz66([AUTO], [{ ...TANKEN, ...am("2027-02-10") }], "2027-Q1"), "9,50");
});

test("Ganz für den Betrieb: volle Vorsteuer, auch unter 10 %", () => {
  const voll = [beleg("t", "tanken-betriebsfahrt", "100,00", "19,00"), beleg("u", "unfall-betriebsfahrt", "1000,00", "190,00")];
  assert.equal(kz66([AUTO], voll), "209,00");
  assert.equal(kz66([km(12000, 11900)], voll), "209,00");
});

test("Grenzen: 10 % bei Teilen, 50 % für das private Auto", () => {
  const teile = beleg("reifen", "teile", "400,00", "76,00");
  // Genau 10 %: 7,60. Ein Kilometer weniger: nichts.
  assert.equal(kz66([km(10000, 9000)], [teile]), "7,60");
  assert.equal(kz66([km(10000, 9001)], [teile]) ?? "0,00", "0,00");
  assert.match(lies([km(10000, 9001)], [teile]).hinweise.join("\n"), /keine Vorsteuer abziehbar: Das Auto fährt zu weniger als 10 %/);
  // Kraftstoff und Werkstatt auch darunter: 999 von 10.000 km, 38,00 × 9,99 % = 3,7962 → 3,80
  assert.equal(kz66([km(10000, 9001)], [TANKEN]), "3,80");
  // Genau 50 %: 19,00. Darüber gehört das Auto zum Betrieb.
  assert.equal(kz66([km(10000, 5000)], [TANKEN]), "19,00");
  bricht(() => lies([km(10000, 4999)], [TANKEN]), /gehört es zum Betrieb/);
});

test("Nichts doppelt: In der EÜR zählen nur die Kilometersätze", () => {
  const fahrt = { id: "km", text: "Zum Kunden", art: "kilometer", kilometer: 3000 };
  const unfall = beleg("unfall", "unfall-betriebsfahrt", "1000,00", "190,00");
  const ohne = berechneEuer(lies([AUTO], [fahrt]).buchhaltung);
  const mit = berechneEuer(lies([AUTO], [fahrt, TANKEN, unfall]).buchhaltung);
  // 3.000 × 0,30 = 900 €
  assert.deepEqual(kzEuer(mit), { "147": "900,00", "123": "900,00" });
  assert.equal(mit.gewinnCent, ohne.gewinnCent);
  const text = mit.hinweise.join("\n");
  // 238,00 + 1.190,00 = 1.428,00 brutto, 9,50 + 190,00 = 199,50 Vorsteuer
  assert.match(text, /zusammen 1\.428,00 €\) sind nicht abgezogen/);
  assert.match(text, /Vorsteuer daraus, 199,50 €, steht nicht als Ausgabe.*H 9b EStH.*Der Gewinn ist dadurch eher zu hoch/);
  assert.match(text, /Unfallkosten .* können neben den Kilometersätzen zählen/);
});

test("Jahreserklärung: endgültige Kilometer statt der Schätzung", () => {
  const jahr = (autos: Felder[], gemeldet: string) => berechneJahreserklaerung(lies(autos, [TANKEN], { ...IST, umsatzsteuerSeit: "immer" }, 2026, { umsatzsteuerjahr: {
    trifftZu: { einfuhr: false, vorsteuerberichtigung: false, entnahmen: false, wechsel: false, geschaeftsveraeusserung: false, steuerausweis: false, sonderregelungen: false },
    voranmeldungen: { "2026-Q1": gemeldet, "2026-Q2": "0,00", "2026-Q3": "0,00", "2026-Q4": "0,00" },
  } }).buchhaltung);
  assert.equal(jahr([AUTO], "-9,50").restCent, 0);
  // Am Ende 4.800 von 12.000 km: 40 % von 38,00 = 15,20, noch 5,70 zurück
  const e = jahr([km(12000, 7200)], "-9,50");
  assert.deepEqual([e.jahressteuerCent, e.restCent], [-1520, -570]);
});

test("Pfand oder Rabatt in derselben Rechnung wird gleich geteilt", () => {
  const rabatt = beleg("rabatt", "tanken", "-20,00", "-3,80", { negativerTeil: true });
  // 9,50 − 0,95
  assert.equal(kz66([AUTO], [TANKEN, rabatt]), "8,55");
  bricht(() => lies([AUTO], [TANKEN, { ...rabatt, privatauto: "werkstatt" }]), /„privatauto“ ist hier anders/);
});

test("Was nicht sicher geht, bricht ab", () => {
  const mit = (b: Felder, auto: Felder = AUTO, firma: Felder = IST) => () => lies([auto], [b], firma);
  bricht(mit({ ...TANKEN, privatauto: undefined }), /Für die Vorsteuer fehlt „privatauto“/);
  bricht(mit({ ...TANKEN, privatauto: "waschen" }), /privatauto/);
  bricht(() => lies([AUTO], [TANKEN, beleg("voll", "tanken-betriebsfahrt", "50,00", "9,50")]), /gehen nicht zusammen/);
  bricht(mit({ ...TANKEN, leistungsdatum: "2025-12-30" }), /Die Leistung liegt 2025.*Lass die Buchung weg, dann fehlt nur diese Vorsteuer/);
  bricht(mit({ ...TANKEN, netto: "-200,00", steuer: "-38,00", korrektur: true, rechnungBezahlt: true }), /Gutschriften/);
  bricht(mit({ ...TANKEN, kategorie: "kfzLeasing" }), /Leasingraten brauchen/);
  bricht(mit({ ...TANKEN, privatauto: "leasing" }), /Leasingraten brauchen/);
  bricht(mit({ ...TANKEN, vorsteuerabzug: false }), /Ohne Vorsteuerabzug zählt diese Ausgabe nicht/);
  bricht(mit({ ...TANKEN, steuerfall: "ohne-umsatzsteuer", steuer: undefined }), /Ohne Vorsteuerabzug/);
  bricht(mit(TANKEN, AUTO, KLEIN), /Kleinunternehmer ziehen keine Vorsteuer ab/);
  bricht(mit({ ...TANKEN, gemischteNutzung: { gegenstand: "x", betrieblichProzent: 25 } }), /gemischteNutzung/);
  bricht(mit({ ...TANKEN, fahrzeug: undefined }), /„fahrzeug“ fehlt/);
  bricht(mit(TANKEN, km(12000, 12000)), /keine Fahrt für den Betrieb/);
  bricht(mit({ id: "kauf", text: "Kleinwagen", art: "anlage", gruppe: "kfz", abschreibung: "linear", nutzungsdauerJahre: 6, fahrzeug: "auto", steuerfall: "inland-19", netto: "10000,00", steuer: "1900,00", ...am("2026-01-10") }), /Der Kauf gehört dann nicht in die Datei/);
  const betrieb = { id: "auto", text: "Kombi", zuordnung: "betrieb", antrieb: "verbrenner", listenpreis: "42380,00", privatnutzung: "pauschal", kilometer: { gesamt: 20000, privat: 5000 }, wege: null, umsatzsteuer: "ganz", umsatzsteuerWert: "pauschal" };
  bricht(mit(TANKEN, betrieb), /„privatauto“ gibt es nur bei einem privaten Auto/);
  bricht(mit(TANKEN, AUTO, { ...IST, rechtsform: "gbr" }), /Autos werden bei einer GbR nicht unterstützt/);
});

test("Hinweise: Vorsteuer möglich, und Tanken neben den Kilometern", () => {
  const fahrt = { id: "km", text: "Zum Kunden", art: "kilometer", kilometer: 100 };
  const text = (buchungen: Felder[], firma: Felder = IST, autos: Felder[] = []) => lies(autos, buchungen, firma).hinweise.join("\n");
  assert.match(text([fahrt]), /kann ein Teil der Vorsteuer abziehbar sein/);
  assert.doesNotMatch(text([fahrt], KLEIN), /Vorsteuer abziehbar sein/);
  assert.doesNotMatch(text([TANKEN], IST, [AUTO]), /kann ein Teil der Vorsteuer/);
  const lose = { ...TANKEN, text: "Volltanken", fahrzeug: undefined, privatauto: undefined };
  assert.match(text([fahrt, lose]), /„tanken“\. Dann zählen sie neben den Kilometersätzen doppelt/);
  assert.doesNotMatch(text([fahrt, { ...lose, text: "Bahn nach Ulm" }]), /doppelt/);
});

test("Kilometer sind vor Jahresende eine Annahme und stehen beim Ergebnis", () => {
  const text = berechneVoranmeldung(lies([AUTO], [TANKEN]).buchhaltung, "2026-Q1").hinweise.join("\n") + lies([AUTO], [TANKEN]).hinweise.join("\n");
  assert.match(text, /3000 von 12000 km/);
  assert.match(text, /Vor Jahresende sind sie eine Annahme.*Trag vor der Jahreserklärung die echten ein/);
});

test("Kontoabgleich: Auf dem Geschäftskonto steht die Entnahme, nicht die Ausgabe für das Auto", () => {
  // 200,00 + 38,00 = 238,00 vom Geschäftskonto
  const entnahme: Felder = { id: "privat", text: "Tanken privates Auto", art: "privatentnahme", betrag: "238,00", zahlungsdatum: "2026-02-10" };
  const auszug: Kontoauszug = { quelle: "auszug.xml", konto: "Konto", nummer: null, von: "2026-01-01", bis: "2026-12-31", zeitraumBekannt: true, anfangCent: 0, endeCent: -23_800, zwischenstand: false, hinweise: [],
    umsaetze: [{ buchungstag: "2026-02-10", wertstellung: "2026-02-10", betragCent: -23_800, name: "Tankstelle", zweck: "", gegenkonto: null, storno: false, rueckgabe: false }] };
  const b = lies([AUTO], [TANKEN, entnahme]).buchhaltung;
  const k = gleicheKontoAb(b, [auszug]);
  assert.deepEqual(k.buchungen.map((x) => x.id), ["privat"]);
  assert.deepEqual([k.fehltAufKonto, k.fehltInBuchungen], [[], []]);
  assert.match(k.hinweise.join("\n"), /privaten Autos sucht der Abgleich nicht auf dem Konto: „tanken“/);
  // Ohne Entnahme bleibt der Umsatz offen
  assert.equal(gleicheKontoAb(lies([AUTO], [TANKEN]).buchhaltung, [auszug]).fehltInBuchungen.length, 1);
  const falsch = leseKontoangaben(JSON.stringify({ format: "kontoangaben/1", bestaetigt: [{ umsaetze: [k.umsaetze[0]?.id], buchungen: ["tanken"] }] }));
  bricht(() => gleicheKontoAb(b, [auszug], falsch), /„tanken“ sind Kosten deines privaten Autos/);
});

test("EÜR um den Jahreswechsel: keine Frage nach „wiederkehrend“, die Rate zählt dort nicht", () => {
  const rate = beleg("rate", "leasing", "300,00", "57,00", { kategorie: "kfzLeasing", ...am("2026-01-05") });
  const text = berechneEuer(lies([AUTO], [rate]).buchhaltung).hinweise.join("\n");
  assert.doesNotMatch(text, /wiederkehrend/);
  // 300,00 + 57,00 = 357,00
  assert.match(text, /zusammen 357,00 €\) sind nicht abgezogen/);
});
