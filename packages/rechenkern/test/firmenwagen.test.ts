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
const elektro = (listenpreis: string, erste: string, rest: Felder = {}, vertrag: Felder = {}): Felder =>
  wagen({ antrieb: "elektro", listenpreis, ...rest }, { von: erste, vereinbartAm: erste, ersteUeberlassung: erste, wege: null, ...vertrag });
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

test("Elektroauto: Preisgrenze, Hälfte und Tag der ersten Überlassung", () => {
  const e = (listenpreis: string, kauftag: string, von: string) => rechne([elektro(listenpreis, von)], [kauf(kauftag, { buchwertVorjahr: kauftag < "2026" ? "20000,00" : undefined })]);
  // Genau 100.000 €: ein Viertel, 25.000 × 1 %. Ein Cent mehr: die Hälfte, 50.000,005 → 50.000 × 1 %
  assert.equal(e("100000,00", "2026-02-02", "2026-02-02")[0]!.monate[0]!.lohnCent, 250_00);
  assert.equal(e("100000,01", "2026-02-02", "2026-02-02")[0]!.monate[0]!.lohnCent, 500_00);
  // Die Grenze von 100.000 € verlangt Kauf und Überlassung nach dem 30.06.2025 (Fußnote 124 zum BMF-Schreiben vom 05.11.2021)
  assert.equal(e("80000,00", "2025-06-30", "2025-07-01")[0]!.teiler, 2);
  assert.equal(e("80000,00", "2025-07-01", "2025-07-01")[0]!.teiler, 4);
  // Dasselbe für 70.000 € nach dem 31.12.2023
  assert.equal(e("65000,00", "2023-12-31", "2024-01-01")[0]!.teiler, 2);
  assert.equal(e("65000,00", "2024-01-01", "2024-01-01")[0]!.teiler, 4);
  assert.equal(e("70000,00", "2025-06-30", "2025-07-01")[0]!.teiler, 4);
  assert.equal(e("100000,01", "2025-06-30", "2025-07-01")[0]!.teiler, 2);
  // Kauf 2018, aber erst danach überlassen: Der Kauf ist egal (Rn. 22). Schon 2018 überlassen: Batterieabzug.
  assert.equal(e("60000,00", "2018-12-31", "2019-01-01")[0]!.teiler, 4);
  bricht(() => e("60000,00", "2018-12-31", "2018-12-31"), /Batterie/);
  // Dieselbe Person hat es erst seit 2026, eine andere schon seit 2024: Es bleibt bei der Hälfte.
  assert.equal(rechne([elektro("90000,00", "2024-03-01", {}, { von: "2026-01-01", vereinbartAm: "2026-01-01" })], [kauf("2024-03-01", { buchwertVorjahr: "20000,00" })])[0]!.teiler, 2);
  bricht(() => rechne([elektro("90000,00", "2024-03-01", {}, { ersteUeberlassung: undefined })], [ALT]), /„ersteUeberlassung“ fehlt/);
  bricht(() => rechne([elektro("90000,00", "2026-01-01", {}, { ersteUeberlassung: "2026-01-02" })], [ALT]), /liegt nach „von“/);
  bricht(() => rechne([elektro("90000,00", "2024-03-01", {}, { von: "2026-01-01" })], [ALT]), /erst seit dem 01\.12\.2025\. Hat sie es vorher geleast/);
});

test("Elektroauto erst geleast, dann gekauft: Die erste Überlassung zählt weiter", () => {
  const leasing = { beginn: "2024-01-01", ende: "2026-07-31", sonderzahlung: null };
  const auto = elektro("90000,00", "2024-01-01", { leasing }, { wege: { entfernung: 12 } });
  const [f] = rechne([auto], [kauf("2026-08-01")]);
  // 90.000 / 2 = 45.000. 450,00 + 45.000 × 0,03 % × 12 = 162,00. Alle zwölf Monate gleich: 612 × 12 = 7.344 €
  assert.deepEqual([f!.teiler, f!.monate.length, f!.lohnCent], [2, 12, 7_344_00]);
  assert.deepEqual(f!.monate.map((m) => m.lohnCent), Array<number>(12).fill(612_00));
  // Umsatzsteuer vom vollen Preis: 900 + 324 = 1.224 / 1,19 = 1.028,571
  assert.equal(f!.monate[11]!.umsatzNettoCent, 1_028_57);
  // Im Jahr danach bleibt es dabei.
  assert.equal(rechne([auto], [kauf("2026-08-01", { buchwertVorjahr: "22000,00" })], 2027)[0]!.teiler, 2);
  bricht(() => rechne([auto], [kauf("2026-08-02")]), /aneinander anschließen/);
  bricht(() => rechne([auto], [kauf("2026-07-30")]), /aneinander anschließen/);
  // Leasing vor, Überlassung und Kauf nach dem 01.07.2025: nicht geregelt. Bis 70.000 € ist es egal.
  const spaet = (preis: string) => rechne([elektro(preis, "2025-07-01", { leasing: { ...leasing, beginn: "2025-06-15" } })], [kauf("2026-08-01")]);
  bricht(() => spaet("90000,00"), /nicht geregelt/);
  assert.equal(spaet("70000,00")[0]!.teiler, 4);
});

test("Hybrid: Nur die erste Überlassung zählt", () => {
  const h = (reichweite: number, kauftag: string, erste: string) => rechne([elektro("50000,00", erste, { antrieb: "hybrid", hybrid: { co2: 60, reichweite } })], [kauf(kauftag, { buchwertVorjahr: "20000,00" })])[0]!.teiler;
  // Überlassen ab 2025 sind 80 km nötig, auch bei Kauf 2024 (dann wären es 60 km)
  assert.deepEqual([h(70, "2024-12-15", "2024-12-31"), h(70, "2024-12-15", "2025-01-01"), h(80, "2024-12-15", "2025-01-01")], [2, 1, 2]);
  bricht(() => h(50, "2021-12-15", "2023-01-01"), /Batterie/);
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

test("Autowechsel im Dezember und zweiter Wechsel im selben Monat", () => {
  const zwei = (ende: string, von: string, bis: string | null = null) =>
    rechne([wagen({}, { bis: ende }), wagen({ id: "neu" }, { von, bis })], [ALT, kauf("2026-01-02", { fahrzeug: "neu" })]).map((f) => f.monate.length);
  // Dezember: 9 Tage alt, 22 Tage neu. 20 zu 11: das alte zählt.
  assert.deepEqual(zwei("2026-12-09", "2026-12-10"), [11, 1]);
  assert.deepEqual(zwei("2026-12-20", "2026-12-21"), [12, 0]);
  // April: 10 Tage alt, 15 Tage neu, danach keins
  assert.deepEqual(zwei("2026-04-10", "2026-04-11", "2026-04-25"), [3, 1]);
  const drei = [wagen({}, { bis: "2026-12-05" }), wagen({ id: "b" }, { von: "2026-12-06", bis: "2026-12-10" }), wagen({ id: "c" }, { von: "2026-12-11" })];
  bricht(() => rechne(drei, [ALT, kauf("2026-01-02", { fahrzeug: "b" }), kauf("2026-01-02", { fahrzeug: "c" })]), /mehr als zwei Autos/);
});

test("Hinweise: nur Autos mit Überlassung im Jahr, und Zeit ohne Überlassung", () => {
  const { buchhaltung } = leseBuchhaltung(beispiel("firmenwagen-2026.json"));
  const satz = (b: typeof buchhaltung) => berechneJahreserklaerung(b).hinweise.some((h) => h.includes("ist als Umsatz zu 19 % enthalten"));
  assert.equal(satz(buchhaltung), true);
  const [f] = buchhaltung.fahrzeuge!;
  assert.ok(f?.zuordnung === "ueberlassen");
  const vorbei = { ...buchhaltung, fahrzeuge: [{ ...f, ueberlassung: { ...f.ueberlassung, von: "2025-01-01", bis: "2025-12-31" } }] };
  assert.equal(satz(vorbei), false);
  const frei = (vertrag: Felder) => lies([wagen({}, vertrag)], [ALT]).hinweise.find((h) => h.includes("niemandem überlassen"));
  assert.equal(frei({}), undefined);
  assert.match(frei({ von: "2026-02-01", bis: "2026-06-30" })!, /vom 01\.01\.2026 bis zum 31\.01\.2026 und vom 01\.07\.2026 bis zum 31\.12\.2026/);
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
