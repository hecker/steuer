import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { berechneFirmenwagen, berechneGmbh, berechneJahreserklaerung, berechneVoranmeldung, berechneBuecher, leseAbschlussangaben, leseBuchhaltung, leseJahresdateien, monatsstand } from "../src/index.ts";
import { UEBERLASSUNG_AUSSCHLUESSE } from "../src/fahrzeug/format.ts";
import { ueberlassungsumsaetze } from "../src/fahrzeug/ueberlassung.ts";
import { am, bricht, kz } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const beispiel = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const GMBH: Felder = { name: "Test GmbH", rechtsform: "gmbh", umsatzsteuer: "soll", voranmeldung: "monat", dauerfristverlaengerung: false, umsatzsteuerSeit: "immer" };
const NEIN = Object.fromEntries(Object.keys(UEBERLASSUNG_AUSSCHLUESSE).map((k) => [k, false]));
const VERTRAG: Felder = { person: "A", gesellschafter: true, vereinbartAm: "2025-12-15", von: "2026-01-01", bis: null, imLohn: true, wege: { entfernung: 10 }, ausschluss: NEIN };
const wagen = (rest: Felder = {}, vertrag: Felder = {}): Felder => ({ id: "w", text: "Kombi", zuordnung: "ueberlassen", antrieb: "verbrenner", listenpreis: "30000,00", ...rest, ueberlassung: { ...VERTRAG, ...vertrag } });
const kauf = (tag: string, rest: Felder = {}): Felder => ({ id: `kauf-${String(rest["fahrzeug"] ?? "w")}`, text: "Kombi", art: "anlage", gruppe: "kfz", abschreibung: "linear", nutzungsdauerJahre: 6, fahrzeug: "w", steuerfall: "inland-19", netto: "24000,00", steuer: "4560,00", ...am(tag), ...rest });
const ALT = kauf("2025-12-01", { buchwertVorjahr: "23666,67" });
const lies = (autos: Felder[], buchungen: Felder[], firma: Felder = {}, jahr = 2026) =>
  leseBuchhaltung(JSON.stringify({ format: "steuern-buchungen/1", jahr, firma: { ...GMBH, ...firma }, fahrzeuge: autos, buchungen }));
const rechne = (autos: Felder[], buchungen: Felder[], jahr = 2026) => berechneFirmenwagen(lies(autos, buchungen, {}, jahr).buchhaltung).fahrzeuge;

test("Amtliches Beispiel ohne Heimfahrten: 30.000 €, 10 km", () => {
  // UStAE 15.23 Abs. 11 Beispiel 1: 30.000 × 1 % × 12 = 3.600 € und 30.000 × 0,03 % × 10 × 12 = 1.080 €. Im Monat 300 + 90 = 390 €.
  const [f] = rechne([wagen()], [ALT]);
  assert.equal(f!.monate.length, 12);
  assert.equal(f!.lohnCent, 4_680_00);
  // 390 / 1,19 = 327,731 → 327,73 €, darin 62,27 € Umsatzsteuer
  assert.deepEqual(f!.monate[0], { monat: "2026-01", privatCent: 300_00, wegeCent: 90_00, lohnCent: 390_00, umsatzNettoCent: 327_73, umsatzsteuerCent: 62_27 });
});

test("Elektroauto ab Monatsmitte: Kürzung nur beim Lohn, der Monat zählt ganz", () => {
  const { buchhaltung, hinweise } = leseBuchhaltung(beispiel("firmenwagen-2026.json"));
  const [f] = berechneFirmenwagen(buchhaltung).fahrzeuge;
  // 45.990 / 4 = 11.497,50 → 11.400. 114,00 + 11.400 × 0,03 % × 12 = 41,04. Zehn Monate ab März.
  assert.equal(f!.teiler, 4);
  assert.deepEqual(f!.monate.map((m) => m.monat), ["03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((m) => `2026-${m}`));
  assert.equal(f!.monate[0]!.lohnCent, 155_04);
  assert.equal(f!.lohnCent, 1_550_40);
  // 45.900 × 1 % + 45.900 × 0,03 % × 12 = 624,24. / 1,19 = 524,571
  assert.equal(f!.monate[0]!.umsatzNettoCent, 524_57);
  // 10.524 × 19 % = 1.999,56 − 6.650 = −4.650,44
  assert.equal(berechneVoranmeldung(buchhaltung, "2026-Q1").vorauszahlungCent, -4_650_44);
  // 3 × 524,57 = 1.573 × 19 % = 298,87 − 19 = 279,87
  const q2 = berechneVoranmeldung(buchhaltung, "2026-Q2");
  assert.equal(q2.vorauszahlungCent, 279_87);
  assert.match(q2.hinweise.join("\n"), /1\.573,71 € netto für den Firmenwagen/);
  const jahr = berechneJahreserklaerung(buchhaltung);
  // Zeile der Umsätze gegen Entgelt, nicht der unentgeltlichen Wertabgaben: 10.000 + 5.245,70 → 15.245 × 19 % = 2.896,55 − 6.669
  assert.equal(jahr.positionen.find((p) => p.kennzahl === "177")?.betragCent, 15_245_00);
  assert.equal(jahr.jahressteuerCent, -3_772_45);
  assert.equal(jahr.restCent, 38);
  // Der 31.07.2027 ist ein Samstag.
  assert.equal(jahr.frist?.faellig, "2027-08-02");
  assert.equal(hinweise.some((h) => h.includes("unterstützt")), false);
});

test("Letzter Tag des Monats und erster Tag: angefangene Monate", () => {
  const monate = (von: string, bis: string | null) => rechne([wagen({}, { von, bis, vereinbartAm: von })], [ALT])[0]!.monate.map((m) => Number(m.monat.slice(5)));
  assert.deepEqual(monate("2026-01-31", "2026-03-01"), [1, 2, 3]);
  assert.deepEqual(monate("2026-02-01", "2026-02-28"), [2]);
  assert.deepEqual(monate("2027-01-01", null), []);
});

test("Ohne Wege, ohne Vorsteuer aus dem Kauf und geleast", () => {
  const ohne = rechne([wagen({}, { wege: null })], [{ ...ALT, steuerfall: "ohne-umsatzsteuer", steuer: "0,00" }])[0]!;
  // 300 / 1,19 = 252,10. Auch ohne Vorsteuer aus dem Kauf ist die Überlassung ein Umsatz gegen Entgelt.
  assert.deepEqual([ohne.monate[0]!.wegeCent, ohne.monate[0]!.umsatzNettoCent], [0, 252_10]);
  const rate: Felder = { id: "rate", text: "Rate", art: "ausgabe", kategorie: "kfzLeasing", fahrzeug: "w", steuerfall: "inland-19", netto: "300,00", steuer: "57,00", ...am("2026-01-05") };
  const b = lies([wagen({ leasing: { beginn: "2026-01-01", ende: "2028-12-31", sonderzahlung: null } })], [rate]).buchhaltung;
  // 327 × 19 % = 62,13 − 57 = 5,13
  assert.deepEqual(kz(berechneVoranmeldung(b, "2026-01")), { "81": "327", "66": "57,00", "83": "5,13" });
});

test("Elektroauto: Preisgrenze, Hälfte und verschiedene Stichtage", () => {
  const e = (listenpreis: string, kauftag: string, von: string) => rechne([wagen({ antrieb: "elektro", listenpreis }, { von, vereinbartAm: von, wege: null })], [kauf(kauftag, { buchwertVorjahr: kauftag < "2026" ? "20000,00" : undefined })]);
  // Genau 100.000 €: ein Viertel, 25.000 × 1 %. Ein Cent mehr: die Hälfte, 50.000,005 → 50.000 × 1 %
  assert.equal(e("100000,00", "2026-02-02", "2026-02-02")[0]!.monate[0]!.lohnCent, 250_00);
  assert.equal(e("100000,01", "2026-02-02", "2026-02-02")[0]!.monate[0]!.lohnCent, 500_00);
  // Kauf am 30.06.2025 (Grenze 70.000 €), Überlassung ab 01.07.2025 (Grenze 100.000 €)
  bricht(() => e("80000,00", "2025-06-30", "2025-07-01"), /Welcher Tag zählt, ist hier nicht eindeutig/);
  assert.equal(e("70000,00", "2025-06-30", "2025-07-01")[0]!.teiler, 4);
  assert.equal(e("100000,01", "2025-06-30", "2025-07-01")[0]!.teiler, 2);
  bricht(() => rechne([wagen({ antrieb: "elektro" })], [kauf("2018-12-31", { buchwertVorjahr: "0,00" })]), /Batterie/);
});

test("Autowechsel: Der Monat zählt für das Auto mit mehr Tagen", () => {
  const zwei = (ende: string, beginn: string, vertrag: Felder = {}) => [
    wagen({}, { bis: ende }),
    wagen({ id: "neu", listenpreis: "40000,00" }, { von: beginn, ...vertrag }),
  ];
  const kaeufe = [ALT, kauf("2026-01-02", { fahrzeug: "neu" })];
  const monate = (autos: Felder[]) => rechne(autos, kaeufe).map((f) => f.monate.map((m) => Number(m.monat.slice(5))));
  // April: 15 Tage alt, 15 Tage neu. Abbruch. 16 zu 14: das alte zählt.
  bricht(() => monate(zwei("2026-04-15", "2026-04-16")), /gleich viele Tage/);
  assert.deepEqual(monate(zwei("2026-04-16", "2026-04-17")), [[1, 2, 3, 4], [5, 6, 7, 8, 9, 10, 11, 12]]);
  assert.deepEqual(monate(zwei("2026-04-14", "2026-04-15")), [[1, 2, 3], [4, 5, 6, 7, 8, 9, 10, 11, 12]]);
  bricht(() => monate(zwei("2026-04-16", "2026-04-17", { wege: null })), /verschiedene „wege“/);
  bricht(() => monate(zwei("2026-04-16", "2026-04-10")), /zur selben Zeit/);
  // Zwei Personen: beide Autos zählen
  assert.deepEqual(monate(zwei("2026-04-15", "2026-04-16", { person: "B" })), [[1, 2, 3, 4], [4, 5, 6, 7, 8, 9, 10, 11, 12]]);
  assert.deepEqual(ueberlassungsumsaetze(lies(zwei("2026-04-16", "2026-04-17"), kaeufe).buchhaltung).filter((u) => u.datum === "2026-04-30").map((u) => u.id), ["w"]);
});

test("Ohne gelebte Vereinbarung: Abbruch mit verdeckter Gewinnausschüttung", () => {
  const vga = /verdeckte Gewinnausschüttung/;
  for (const falsch of [{ vereinbartAm: null }, { vereinbartAm: "2026-01-02" }, { imLohn: false }, { ausschluss: { ...NEIN, ohneBeschluss: true } }]) bricht(() => lies([wagen({}, falsch)], [ALT]), vga);
  bricht(() => lies([{ ...wagen(), ueberlassung: null }], [ALT]), vga);
  bricht(() => lies([{ ...wagen(), ueberlassung: undefined }], [ALT]), vga);
  bricht(() => lies([], [ALT]), vga);
  bricht(() => lies([{ id: "w", text: "Kombi", zuordnung: "privat", kilometer: { gesamt: 1000, privat: 900 }, wege: null }], [ALT]), vga);
  lies([wagen({}, { vereinbartAm: "2026-01-01" })], [ALT]);
});

test("Jede Ausschlussfrage muss beantwortet sein und bricht bei Ja ab", () => {
  for (const [name, text] of Object.entries(UEBERLASSUNG_AUSSCHLUESSE)) {
    bricht(() => lies([wagen({}, { ausschluss: { ...NEIN, [name]: true } })], [ALT]), new RegExp(text.slice(0, 30)));
    bricht(() => lies([wagen({}, { ausschluss: { ...NEIN, [name]: undefined } })], [ALT]), new RegExp(`„${name}“ fehlt`));
  }
  bricht(() => lies([wagen({}, { ausschluss: undefined })], [ALT]), /„fahrtenbuch“ fehlt/);
  for (const feld of ["gesellschafter", "imLohn", "bis", "wege", "vereinbartAm"]) bricht(() => lies([wagen({}, { [feld]: undefined })], [ALT]), new RegExp(`„${feld}“ fehlt`));
});

test("Was nicht zusammenpasst, bricht ab", () => {
  bricht(() => lies([wagen()], [kauf("2026-01-02")]), /gehört der Gesellschaft aber erst seit dem 02\.01\.2026/);
  bricht(() => lies([wagen()], []), /Es fehlt der Kauf/);
  bricht(() => lies([wagen({ leasing: { beginn: "2026-01-01", ende: "2026-06-30", sonderzahlung: null } })], []), /nur bis zum 30\.06\.2026/);
  bricht(() => lies([wagen()], [ALT], { umsatzsteuer: "kleinunternehmer", gesamtumsatzVorjahr: "1000,00" }), /Kleinunternehmern/);
  bricht(() => lies([wagen()], [ALT], { rechtsform: "einzelunternehmen" }), /nur bei UG und GmbH/);
  bricht(() => lies([wagen()], [ALT], { rechtsform: "gbr" }), /GbR/);
});

test("Der Abschluss rechnet mit Auto nicht still weiter", () => {
  const daten = JSON.parse(beispiel("gmbh-2026.json")) as { firma: Felder; fahrzeuge?: Felder[]; buchungen: Felder[] };
  daten.fahrzeuge = [wagen()];
  daten.buchungen.push(ALT);
  const abschluss = beispiel("gmbh-abschluss-2026.json");
  bricht(() => berechneGmbh(leseBuchhaltung(JSON.stringify(daten)).buchhaltung, leseAbschlussangaben(abschluss)), /Jahresabschluss mit Auto noch nicht/);
  for (const stand of [null, monatsstand("2026-06")]) bricht(() => berechneBuecher(leseJahresdateien([JSON.stringify(daten), abschluss]), { stand }), /Jahresabschluss mit Auto noch nicht/);
});
