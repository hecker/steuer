import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { JAHR_AUSSCHLUESSE, berechneEuer, berechneJahreserklaerung, berechneVoranmeldung, leseBuchhaltung, pruefeAbgabe } from "../src/index.ts";
import { IST, am, ausgabe, bricht, datei, einnahme, euer, kz, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const VERMIETER = { ...IST, rechtsform: "vermieter", weitereTaetigkeit: false };
const KLEIN = { ...VERMIETER, umsatzsteuer: "kleinunternehmer", gesamtumsatzVorjahr: "10000,00" };
const gast = (tag: string, rest: Felder): Felder => ({ art: "uebernachtung", ...am(tag), enthalten: [], ...rest });
const beispiel = (name: string) => leseBuchhaltung(readFileSync(join(import.meta.dirname, "../../../beispiel", name), "utf8")).buchhaltung;

test("Beispiel mit normaler Umsatzsteuer: Übernachtung 7 %, Extras 19 %, Portal nach § 13b", () => {
  const v = berechneVoranmeldung(beispiel("ferienwohnung-buchungen-2026.json"), "2026-Q3");
  // 1.190,00 × 15 % = 178,50, darin 150,00 + 28,50. Rest 1.011,50 / 1,07 = 945,33. Dazu 535,00 / 1,07 = 500,00.
  // 150 × 19 % = 28,50. 1.445 × 7 % = 101,15. Portal 200 × 19 % = 38,00, auch Vorsteuer. Reinigung 19,00 Vorsteuer.
  // 28,50 + 101,15 + 38,00 − 38,00 − 19,00 = 110,65
  assert.deepEqual(kz(v), { 81: "150", 86: "1445", 46: "200", 47: "38,00", 66: "19,00", 67: "38,00", 83: "110,65" });
  assert.equal(v.frist?.faellig, "2026-10-12"); // der 10.10.2026 ist ein Samstag
});

test("Beispiel Kleinunternehmer: Portalgebühr kostet 19 %, ohne Vorsteuer", () => {
  const buch = beispiel("ferienwohnung-buchungen-2025.json");
  const v = berechneVoranmeldung(buch, "2025-Q3");
  // 1.380 × 19 % = 262,20. Die Miete bleibt frei.
  assert.deepEqual([kz(v)["46"], kz(v)["47"], kz(v)["67"], kz(v)["83"]], ["1380", "262,20", undefined, "262,20"]);
  assert.ok(v.abgabe.noetig);
  assert.equal(v.frist?.faellig, "2025-10-10");
  assert.ok(!berechneVoranmeldung(buch, "2025-Q2").abgabe.noetig); // ohne Gebühr keine Meldung
});

test("Frist der Portalgebühr am Sonntag: 4. Quartal 2026", () => {
  const v = ustva("2026-Q4", KLEIN, [ausgabe("13b-eu-19", "2026-12-30", { netto: "100,00" })]);
  assert.deepEqual([kz(v)["83"], v.frist?.gesetzlich, v.frist?.faellig], ["19,00", "2027-01-10", "2027-01-11"]);
});

test("Pauschale: 20 % für Aufenthalte bis 2025, 15 % ab 2026", () => {
  const b = { brutto: "1190,00", enthalten: ["internet"], anteilExtras: "pauschale" };
  // 20 % = 238,00 = 200,00 + 38,00. Rest 952,00 / 1,07 = 889,72
  assert.deepEqual(kz(ustva("2025-Q4", VERMIETER, [gast("2025-12-31", b)])), { 81: "200", 86: "889", 83: "100,23" });
  // Erst 2026 bezahlt: Es zählt der Tag der Leistung.
  assert.equal(kz(ustva("2026-Q1", VERMIETER, [gast("2025-12-31", { ...b, zahlungsdatum: "2026-01-04" })]))["81"], "200");
  assert.equal(kz(ustva("2026-Q1", VERMIETER, [gast("2026-01-01", b)]))["81"], "150");
  // Angezahlt 2025, Aufenthalt 2026
  assert.equal(kz(ustva("2025-Q4", VERMIETER, [gast("2026-02-01", { ...b, rechnungsdatum: "2025-12-01", zahlungsdatum: "2025-12-01" })]))["81"], "150");
});

test("Eigene Schätzung, ohne Extras und Erstattung", () => {
  // 119,00 = 100,00 + 19,00. 1.071,00 / 1,07 = 1.000,93
  assert.deepEqual(kz(ustva("2026-Q1", VERMIETER, [gast("2026-01-10", { brutto: "1190,00", enthalten: ["andere"], anteilExtras: "119,00" })])), { 81: "100", 86: "1000", 83: "89,00" });
  assert.deepEqual(kz(ustva("2026-Q1", VERMIETER, [gast("2026-01-10", { brutto: "107,00" })])), { 86: "100", 83: "7,00" });
  const zurueck = gast("2026-02-10", { brutto: "-1190,00", enthalten: ["internet"], anteilExtras: "pauschale", korrektur: true });
  assert.ok(ustva("2026-Q1", VERMIETER, [gast("2026-01-10", { brutto: "1190,00", enthalten: ["internet"], anteilExtras: "pauschale" }), zurueck]).positionen.every((p) => p.betragCent === 0));
});

test("Fehlende und falsche Angaben brechen ab", () => {
  const falsch = (rest: Felder, muster: RegExp, firma: Felder = VERMIETER): void => bricht(() => ustva("2026-Q1", firma, [gast("2026-01-10", { brutto: "1190,00", ...rest })]), muster);
  falsch({ enthalten: undefined }, /„enthalten“ fehlt/);
  falsch({ enthalten: ["internet"] }, /„anteilExtras“ fehlt/);
  falsch({ enthalten: ["fruehstueck"] }, /sprechen sie für ein Gewerbe/);
  // Nur diese eine Meldung: kein Rat, für Frühstück einen Betrag zu schätzen.
  falsch({ enthalten: ["fruehstueck"], anteilExtras: "pauschale" }, /^(?![\s\S]*Die Pauschale nennt)[\s\S]*sprechen sie für ein Gewerbe/);
  falsch({ enthalten: ["sportgeraete"], anteilExtras: "pauschale" }, /Pauschale nennt „sportgeraete“ nicht/);
  falsch({ enthalten: ["sauna"], anteilExtras: "1190,00" }, /kleiner als „brutto“/);
  falsch({ enthalten: ["sauna"], anteilExtras: "0,00" }, /größer als 0,00/);
  falsch({ anteilExtras: "pauschale" }, /gehört nur zu Extras/);
  falsch({ brutto: "-5,00" }, /größer als 0,00/);
  falsch({ tippfehler: 1 }, /tippfehler/);
  falsch({}, /nur bei normaler Umsatzsteuer/, KLEIN);
  falsch({}, /nur mit „rechtsform“: "vermieter"/, IST);
  bricht(() => ustva("2026-Q1", VERMIETER, [gast("2026-01-10", { id: "x", brutto: "1190,00", enthalten: ["sauna"], anteilExtras: "pauschale" }), einnahme("regel-7", "2026-01-11", { id: "x-extras", brutto: "1,07" })]), /mehrfach/);
});

test("Vermieter: nur Umsatzsteuer, und nur ohne weitere Tätigkeit", () => {
  const miete = [einnahme("regel-7", "2026-01-10", { brutto: "107,00" })];
  bricht(() => ustva("2026-Q1", { ...VERMIETER, weitereTaetigkeit: undefined }, miete), /„weitereTaetigkeit“ fehlt/);
  bricht(() => ustva("2026-Q1", { ...VERMIETER, weitereTaetigkeit: true }, miete), /nur eine Voranmeldung/);
  bricht(() => ustva("2026-Q1", { ...IST, weitereTaetigkeit: false }, miete), /weitereTaetigkeit/);
  bricht(() => euer(2026, VERMIETER, miete), /private Vermietung hat keine EÜR/);
  bricht(() => berechneEuer(beispiel("ferienwohnung-buchungen-2025.json")), /anlage-v/);
  bricht(() => ustva("2026-Q1", VERMIETER, [{ art: "homeoffice", tage: 5 }]), /nur für die Umsatzsteuer/);
});

/** Ein Aufenthalt im 3. Quartal: 150 × 19 % + 945 × 7 % = 28,50 + 66,15 = 94,65 */
const ganzesJahr = (): string => {
  const roh = JSON.parse(datei(2026, VERMIETER, [gast("2026-07-10", { brutto: "1190,00", enthalten: ["internet"], anteilExtras: "pauschale" })])) as Felder;
  const trifftZu = Object.fromEntries(Object.keys(JAHR_AUSSCHLUESSE).map((k) => [k, false]));
  return JSON.stringify({ ...roh, umsatzsteuerjahr: { voranmeldungen: { "2026-Q1": "0,00", "2026-Q2": "0,00", "2026-Q3": "94,65", "2026-Q4": "0,00" }, trifftZu } });
};

test("Jahreserklärung 2026: dieselben Sätze wie in der Voranmeldung", () => {
  const j = berechneJahreserklaerung(leseBuchhaltung(ganzesJahr()).buchhaltung);
  assert.deepEqual([j.jahressteuerCent, j.restCent], [9465, 0]);
});

test("abgabe für das ganze Jahr verlangt von Vermietern keine EÜR", () => {
  const a = pruefeAbgabe({ dateien: [{ name: "b.json", text: ganzesJahr() }], fragen: [], zeitraum: null, jahr: null, konto: { art: "ohne", grund: "Von Hand" }, heute: "2027-03-01" });
  assert.deepEqual(a.offen, []);
  assert.ok(a.hinweise.some((h) => h.includes("nur die Umsatzsteuer")));
});
