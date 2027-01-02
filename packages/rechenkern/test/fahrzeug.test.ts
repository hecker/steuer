import assert from "node:assert/strict";
import { test } from "node:test";
import { type Euer, berechneEuer, berechneJahreserklaerung, berechneVoranmeldung, leseBuchhaltung } from "../src/index.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { grundwert, teiler } from "../src/fahrzeug/monate.ts";
import { IST, KLEIN, am, bricht, kz, kzEuer } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const IMMER: Felder = { ...IST, umsatzsteuerSeit: "immer" };

const JAHR: Felder = {
  trifftZu: { einfuhr: false, vorsteuerberichtigung: false, entnahmen: false, wechsel: false, geschaeftsveraeusserung: false, steuerausweis: false, sonderregelungen: false },
  voranmeldungen: { "2026-Q1": "0,00", "2026-Q2": "0,00", "2026-Q3": "0,00", "2026-Q4": "0,00" },
};

const AUTO: Felder = {
  id: "auto", text: "Kombi", zuordnung: "betrieb", antrieb: "verbrenner", listenpreis: "42380,00", privatnutzung: "pauschal",
  kilometer: { gesamt: 20000, privat: 5000 }, wege: null, umsatzsteuer: "ganz", umsatzsteuerWert: "pauschal",
};
const KAUF: Felder = { id: "kauf", text: "Kombi", art: "anlage", gruppe: "kfz", abschreibung: "linear", nutzungsdauerJahre: 6, fahrzeug: "auto", steuerfall: "inland-19", netto: "36000,00", steuer: "6840,00", ...am("2026-01-15") };
const kosten = (id: string, kategorie: string, tag: string, rest: Felder): Felder => ({ id, text: "Kosten", art: "ausgabe", kategorie, fahrzeug: "auto", steuerfall: "inland-19", ...am(tag), ...rest });
/** 2.000 € mit und 1.200 € ohne Umsatzsteuer */
const LAUFEND = [
  kosten("tanken", "fahrtkosten", "2026-06-15", { netto: "2000,00", steuer: "380,00" }),
  kosten("versicherung", "kfzSteuernVersicherung", "2026-03-10", { steuerfall: "ohne-umsatzsteuer", netto: "1200,00" }),
];

const lies = (autos: Felder[], buchungen: Felder[], firma: Felder = IST, jahr = 2026, rest: Felder = {}) =>
  leseBuchhaltung(JSON.stringify({ format: "steuern-buchungen/1", jahr, firma, fahrzeuge: autos, buchungen, ...rest }));
const rechne = (autos: Felder[], buchungen: Felder[], firma: Felder = IST, jahr = 2026): Euer => berechneEuer(lies(autos, buchungen, firma, jahr).buchhaltung);
const ustva = (zeitraum: string, autos: Felder[], buchungen: Felder[], firma: Felder = IST) => berechneVoranmeldung(lies(autos, buchungen, firma, Number(zeitraum.slice(0, 4))).buchhaltung, zeitraum);
const hinweise = (e: Euer): string => e.hinweise.join("\n");

test("1-%-Regel mit Wegen: EÜR und Umsatzsteuer", () => {
  const auto = { ...AUTO, wege: { entfernung: 10, tage: 120 } };
  const e = rechne([auto], [KAUF, ...LAUFEND]);
  // 42.380 € → 42.300 €. Privat 423 € × 12 = 5.076 €. Wege 42.300 × 0,03 % = 12,69 € × 10 km × 12 = 1.522,80 €.
  // Pauschale 120 × 10 × 0,38 € = 456 €. Kosten 6.000 + 2.000 + 1.200 = 9.200 €, keine Deckelung.
  // Umsatzsteuer: 423 € × 80 % = 338,40 € im Monat, × 12 = 4.060,80 €, davon 19 % = 771,55 €.
  assert.deepEqual(kzEuer(e), {
    "106": "5076,00", "140": "771,55", "130": "6000,00", "145": "1200,00", "146": "2000,00", "142": "1522,80", "176": "456,00", "185": "7220,00",
    "122": "5847,55", "402": "36000,00", "404": "6000,00", "406": "30000,00", "490": "6000,00",
  });
  // 5.847,55 − (6.000 + 1.200 + 2.000 + 7.220 + 456 − 1.522,80) = 5.847,55 − 15.353,20
  assert.equal(e.gewinnCent, -950565);
  assert.equal(e.summeAusgaben.betragCent, 1535320);
  assert.match(hinweise(e), /Zeile 73 .*ohne Minus/);
  assert.match(hinweise(e), /Zeile 47: Trag „2“/);

  const q1 = ustva("2026-Q1", [auto], [KAUF, ...LAUFEND]);
  // 3 × 338,40 = 1.015,20 €, im Formular volle Euro. Steuer 192,85 €.
  assert.equal(kz(q1)["81"], "1015");
  assert.match(q1.hinweise.join(), /1\.015,20 € für private Fahrten/);
});

test("2025: eigene Zeilen und die alte Entfernungspauschale", () => {
  const auto = { ...AUTO, umsatzsteuerWert: "kilometer", wege: { entfernung: 25, tage: 100 } };
  const e = rechne([auto], [{ ...KAUF, ...am("2025-01-02") }], IST, 2025);
  // 100 × (20 × 0,30 + 5 × 0,38) = 790 €. Wege 12,69 × 25 × 12 = 3.807 €, Kosten 6.000 €: privat höchstens 2.193 €.
  const zeile = (s: string) => [...e.einnahmen, ...e.ausgaben].find((p) => p.schluessel === s);
  assert.deepEqual([zeile("entfernungspauschale")?.betragCent, zeile("entfernungspauschale")?.zeile], [79000, 73]);
  assert.deepEqual([zeile("kfzWege")?.zeile, zeile("privatKfz")?.zeile], [72, 20]);
});

test("Deckelung: Wege zuerst, der Rest ist private Nutzung", () => {
  // Beispiel 4 im BMF-Schreiben vom 18.11.2009: Listenpreis 35.600 €, 27 km, Kosten 7.400 €.
  // Wege 35.600 × 0,03 % × 27 × 12 = 3.460,32 €, privat 356 × 12 = 4.272 €, zusammen 7.732,32 €. Privat bleibt 7.400 − 3.460,32 = 3.939,68 €.
  const auto = { ...AUTO, listenpreis: "35600,00", wege: { entfernung: 27, tage: 200 }, umsatzsteuer: "keine", umsatzsteuerWert: undefined };
  const kauf = { ...KAUF, netto: "37000,00", steuer: undefined, steuerfall: "ohne-umsatzsteuer", nutzungsdauerJahre: 5 };
  const e = rechne([auto], [kauf], KLEIN);
  assert.deepEqual([e.fahrzeuge[0]?.kostenCent, e.fahrzeuge[0]?.wegeCent, e.fahrzeuge[0]?.privatCent, e.fahrzeuge[0]?.gedeckelt], [740000, 346032, 393968, true]);
  // 200 × 27 × 0,38 €
  assert.equal(e.fahrzeuge[0]?.pauschaleCent, 205200);
  // 3.939,68 − (7.400 − 3.460,32 + 2.052) = −2.052: Es bleibt genau die Entfernungspauschale.
  assert.equal(e.gewinnCent, -205200);

  // Kosten von 3.000 € liegen schon unter den Wegen allein. Dann gibt es keine private Nutzung mehr.
  const klein = rechne([auto], [{ ...kauf, netto: "15000,00" }], KLEIN).fahrzeuge[0];
  assert.deepEqual([klein?.wegeCent, klein?.privatCent], [300000, 0]);
  // Genau gleich hohe Kosten sind keine Deckelung: privat 4.272 €, ohne Wege.
  const genau = (netto: string) => rechne([{ ...auto, wege: null }], [{ ...kauf, netto }], KLEIN).fahrzeuge[0];
  assert.deepEqual([genau("21360,00")?.gedeckelt, genau("21360,00")?.privatCent], [false, 427200]);
  assert.deepEqual([genau("21355,00")?.gedeckelt, genau("21355,00")?.privatCent], [true, 427100]);
});

test("Deckelung und Umsatzsteuer nach der 1-%-Regel schließen sich aus", () => {
  const kauf = { ...KAUF, netto: "12000,00", steuer: "2280,00" };
  // Kosten 2.000 €, privat 5.076 €
  bricht(() => rechne([AUTO], [kauf]), /„umsatzsteuerWert“: „kilometer“/);
  const jahr = (autos: Felder[]) => berechneJahreserklaerung(lies(autos, [kauf], IST).buchhaltung);
  bricht(() => jahr([AUTO]), /„umsatzsteuerWert“: „kilometer“/);
  const e = rechne([{ ...AUTO, umsatzsteuerWert: "kilometer" }], [kauf]);
  // Privat ein Viertel der Kilometer: 12.000 × 25 % = 3.000 €, über 60 Monate je 50 €, 12 Monate = 600 €, davon 19 % = 114 €.
  assert.deepEqual([e.fahrzeuge[0]?.privatCent, e.fahrzeuge[0]?.umsatzsteuerCent], [200000, 11400]);
});

test("Fahrtenbuch: Anteil an den Kosten, Umsatzsteuer nur aus Kosten mit Vorsteuer", () => {
  const auto = { ...AUTO, privatnutzung: "fahrtenbuch", umsatzsteuerWert: "kilometer", kilometer: { gesamt: 20000, privat: 5000, wege: 2400 }, wege: { entfernung: 10, tage: 120 } };
  const e = rechne([auto], [KAUF, ...LAUFEND]);
  // Kosten 9.200 €. Privat 5.000 / 20.000 = 2.300 €, Wege 2.400 / 20.000 = 1.104 €.
  // Umsatzsteuer: 36.000 × 1/4 = 9.000 € auf 60 Monate = 1.800 € im Jahr, Tanken 500 €, zusammen 2.300 € × 19 % = 437 €.
  const f = e.fahrzeuge[0];
  assert.deepEqual([f?.kostenCent, f?.privatCent, f?.wegeCent, f?.pauschaleCent, f?.umsatzsteuerCent], [920000, 230000, 110400, 45600, 43700]);
  // Q1: 3 × 150 €, Q2: 3 × 150 € + 500 €
  assert.equal(kz(ustva("2026-Q1", [auto], [KAUF, ...LAUFEND]))["81"], "450");
  assert.equal(kz(ustva("2026-Q2", [auto], [KAUF, ...LAUFEND]))["81"], "950");
  bricht(() => rechne([{ ...auto, umsatzsteuerWert: "pauschal" }], [KAUF]), /nur zusammen mit der 1-%-Regel/);
  // 120 × 20 km = 2.400 km müssen im Fahrtenbuch stehen.
  bricht(() => rechne([{ ...auto, kilometer: { gesamt: 20000, privat: 5000, wege: 2399 } }], [KAUF]), /2400 km.*nur 2399 km/);
  bricht(() => rechne([{ ...auto, wege: null }], [KAUF]), /„wege“ ist null/);
});

test("Elektroauto: Viertel beim Fahrtenbuch und bei der 1-%-Regel, aber nicht in der Umsatzsteuer", () => {
  // BMF-Schreiben vom 05.11.2021, Rn. 15, Beispiel: AfA 36.000 / 6 = 6.000, ein Viertel 1.500 €, dazu 1.000 + 890 €. 17 % von 3.390 € = 576,30 €.
  const fahrtenbuch = { ...AUTO, antrieb: "elektro", privatnutzung: "fahrtenbuch", umsatzsteuer: "keine", umsatzsteuerWert: undefined, kilometer: { gesamt: 10000, privat: 1700, wege: 0 } };
  const ohne = { steuerfall: "ohne-umsatzsteuer", steuer: undefined };
  const strom = [kosten("strom", "fahrtkosten", "2026-05-05", { ...ohne, netto: "1000,00" }), kosten("vers", "kfzSteuernVersicherung", "2026-05-05", { ...ohne, netto: "890,00" })];
  const e = rechne([fahrtenbuch], [{ ...KAUF, ...ohne }, ...strom], KLEIN);
  assert.deepEqual([e.fahrzeuge[0]?.kostenCent, e.fahrzeuge[0]?.privatCent], [339000, 57630]);
  assert.match(hinweise(e), /Zeile 47: Trag „1“/);

  // Rn. 18: Leasing 5.736 €, ein Viertel 1.434 €, dazu 1.890 €. 17 % von 3.324 € = 565,08 €.
  const leasing = { beginn: "2026-01-01", ende: "2028-12-31", sonderzahlung: null };
  const raten = kosten("rate", "kfzLeasing", "2026-01-05", { ...ohne, netto: "5736,00" });
  assert.equal(rechne([{ ...fahrtenbuch, leasing }], [raten, ...strom], KLEIN).fahrzeuge[0]?.privatCent, 56508);

  // 35.326 €, ein Viertel, abgerundet 8.800 €: 88 € im Monat, 1.056 € im Jahr. Umsatzsteuer vom vollen Preis: 35.300 × 1 % × 80 % × 12 = 3.388,80 € × 19 % = 643,87 €.
  const p = rechne([{ ...AUTO, antrieb: "elektro", listenpreis: "35326,00" }], [KAUF, ...LAUFEND]).fahrzeuge[0];
  assert.deepEqual([p?.teiler, p?.privatCent, p?.umsatzsteuerCent], [4, 105600, 64387]);
});

test("Kürzung: Preisgrenzen, Kauftage und Hybride", () => {
  const w = ladeWissen("fahrzeug", 2026);
  const t = (antrieb: string, listenpreis: number, kauf: string, hybrid: unknown = null) => {
    const r = teiler({ antrieb, listenpreis, hybrid } as never, kauf, w);
    return typeof r === "string" ? "Abbruch" : r;
  };
  for (const [preis, kauf, soll] of [
    [6000000, "2023-12-31", 4], [6000001, "2023-12-31", 2], [7000000, "2024-01-01", 4], [7000001, "2024-01-01", 2],
    [7000001, "2025-06-30", 2], [7000001, "2025-07-01", 4], [10000000, "2025-07-01", 4], [10000001, "2025-07-01", 2],
    [5000000, "2018-12-31", "Abbruch"], [5000000, "2019-01-01", 4], [5000000, "2030-12-31", 4], [5000000, "2031-01-01", "Abbruch"],
  ] as const) assert.equal(t("elektro", preis, kauf), soll, `${preis} am ${kauf}`);
  for (const [co2, reichweite, kauf, soll] of [
    [51, 40, "2021-12-31", 2], [51, 39, "2021-12-31", "Abbruch"], [50, 0, "2021-12-31", 2], [51, 59, "2022-01-01", "Abbruch"], [51, 60, "2022-01-01", 2],
    [51, 59, "2022-12-31", "Abbruch"], [51, 59, "2023-01-01", 1], [51, 60, "2024-12-31", 2], [51, 79, "2025-01-01", 1], [51, 80, "2025-01-01", 2], [50, 10, "2026-05-05", 2],
  ] as const) assert.equal(t("hybrid", 5000000, kauf, { co2, reichweite }), soll, `${co2} g, ${reichweite} km am ${kauf}`);
  assert.equal(t("verbrenner", 5000000, "2010-01-01"), 1);
  // 35.326 € halbiert sind 17.663 €, abgerundet 17.600 €.
  assert.equal(grundwert(3532600, 2, w), 1760000);
  assert.equal(grundwert(4230000, 1, w), 4230000);
  assert.equal(grundwert(4229999, 1, w), 4220000);
});

test("10 bis 50 %: nur Anteil oder Fahrtenbuch, darunter und darüber nicht", () => {
  const mit = (privatnutzung: string, privat: number) => () => rechne([{ ...AUTO, privatnutzung, umsatzsteuerWert: privatnutzung === "pauschal" ? "pauschal" : "kilometer", kilometer: { gesamt: 10000, privat, ...(privatnutzung === "pauschal" ? {} : { wege: 0 }) } }], [KAUF, ...LAUFEND]);
  bricht(mit("pauschal", 5000), /nur bei mehr als 50 %/);
  assert.equal(mit("pauschal", 4999)().fahrzeuge[0]?.privatCent, 507600);
  // Genau 50 %: 9.200 € × 50 % = 4.600 €
  assert.equal(mit("anteil", 5000)().fahrzeuge[0]?.privatCent, 460000);
  bricht(mit("anteil", 4999), /geht nur bis 50 %/);
  assert.equal(mit("anteil", 9000)().fahrzeuge[0]?.privatCent, 828000);
  bricht(mit("anteil", 9001), /weniger als 10 %/);
});

test("Privates Auto: nur die Entfernungspauschale, höchstens 50 % betrieblich", () => {
  const auto = { id: "auto", text: "Kleinwagen", zuordnung: "privat", kilometer: { gesamt: 10000, privat: 5000 }, wege: { entfernung: 12, tage: 100 } };
  const e = rechne([auto], [{ id: "km", text: "Zum Kunden", art: "kilometer", kilometer: 1000 }]);
  // 100 × 12 × 0,38 = 456 €, 1.000 km × 0,30 = 300 €, beides auch Einlage
  assert.deepEqual(kzEuer(e), { "147": "300,00", "176": "456,00", "123": "756,00" });
  bricht(() => rechne([{ ...auto, kilometer: { gesamt: 10000, privat: 4999 } }], []), /gehört es zum Betrieb/);
  bricht(() => rechne([auto], LAUFEND), /„tanken“: Das Auto ist privat. Für die Vorsteuer fehlt „privatauto“/);
  bricht(() => rechne([auto], LAUFEND), /„kfzSteuernVersicherung“ passt nicht zu einem privaten Auto/);
});

test("Privates Auto: nicht mehr Kilometer gebucht als für den Betrieb gefahren", () => {
  const auto = { id: "auto", text: "Kleinwagen", zuordnung: "privat", kilometer: { gesamt: 10000, privat: 5000 }, wege: { entfernung: 12, tage: 100 } };
  const km = (...kilometer: number[]) => kilometer.map((k, i) => ({ id: `km${i}`, text: "Zum Kunden", art: "kilometer", kilometer: k }));
  // 5.000 km für den Betrieb − 2 × 12 × 100 = 2.400 km Wege = 2.600 km, × 0,30 € = 780 €
  assert.equal(kzEuer(rechne([auto], km(1600, 1000)))["147"], "780,00");
  bricht(() => rechne([auto], km(1600, 1001)), /Gebucht sind 2601 „kilometer“, möglich sind höchstens 2600: 5000 km .* minus 2400 km Wege/);
  bricht(() => rechne([auto], km(1600, 1001)), /Einzeln aufgerundete Fahrten können zusammen zu viel sein/);
  // Die Umsatzsteuer hängt nicht daran: Voranmeldung und Jahreserklärung rechnen, gelesen wird ein Hinweis.
  const zuViel = lies([auto], km(1600, 1001), IMMER, 2026, { umsatzsteuerjahr: JAHR });
  assert.match(zuViel.hinweise.join("\n"), /Gebucht sind 2601 .*die EÜR bricht damit ab/);
  assert.equal(berechneVoranmeldung(zuViel.buchhaltung, "2026-Q3").vorauszahlungCent, 0);
  assert.equal(berechneJahreserklaerung(zuViel.buchhaltung).jahr, 2026);
  assert.ok(!lies([auto], km(1600, 1000)).hinweise.some((h) => h.startsWith("Gebucht sind")));
  // 12.000 − 9.000 = 3.000 km, ohne Wege
  const ohneWege = { ...auto, kilometer: { gesamt: 12000, privat: 9000 }, wege: null };
  assert.equal(kzEuer(rechne([ohneWege], km(3000)))["147"], "900,00");
  bricht(() => rechne([ohneWege], km(20000)), /Gebucht sind 20000 „kilometer“, möglich sind höchstens 3000/);
  // Zwei private Autos zählen zusammen: 2.600 + 3.000 = 5.600 km
  const zwei = [auto, { ...ohneWege, id: "zwei" }];
  assert.equal(kzEuer(rechne(zwei, km(5600)))["147"], "1680,00");
  bricht(() => rechne(zwei, km(5601)), /höchstens 5600/);
});

test("Monate: Kauf und Verkauf im Jahr, Wechsel des Autos", () => {
  // Kauf am 31.10.: Oktober zählt ganz, 3 × 423 €.
  const spaet = rechne([AUTO], [{ ...KAUF, ...am("2026-10-31") }, ...LAUFEND]);
  assert.deepEqual([spaet.fahrzeuge[0]?.monate, spaet.fahrzeuge[0]?.privatCent], [3, 126900]);

  const verkauf = (datum: string) => ({ ...KAUF, ...am("2024-01-10"), abgang: { art: "verkauf", datum, steuerfall: "regel-19", netto: "20000,00", steuer: "3800,00", zahlungsdatum: datum } });
  const neu = { ...KAUF, id: "kauf2", fahrzeug: "neu", netto: "60000,00", steuer: "11400,00" };
  const autos = [AUTO, { ...AUTO, id: "neu", listenpreis: "60000,00" }];
  const monate = (weg: string, da: string) => rechne(autos, [verkauf(weg), { ...neu, ...am(da) }, ...LAUFEND], IMMER).fahrzeuge.map((f) => f.monate);
  // Juni hat 30 Tage. Altes Auto bis 15.06. sind 15 Tage, neues ab 16.06. auch 15: Es zählt der höhere Listenpreis.
  assert.deepEqual(monate("2026-06-16", "2026-06-16"), [6, 6]);
  assert.deepEqual(monate("2026-06-15", "2026-06-16"), [5, 7]);
  assert.deepEqual(monate("2026-06-14", "2026-06-15"), [5, 7]);
  // Beide zugleich: Juni zählt für beide.
  assert.deepEqual(monate("2026-06-20", "2026-06-10"), [6, 7]);
  // Dezember: 9 Tage alt, 22 Tage neu. Am 31.12. gekauft, das alte bleibt: beide zählen.
  assert.deepEqual(monate("2026-12-09", "2026-12-10"), [11, 1]);
  assert.deepEqual(monate("2027-01-05", "2026-12-31"), [12, 1]);
  // Das andere gab es schon 2025, am 1. Januar waren beide da.
  const schon = rechne(autos, [verkauf("2026-01-01"), { ...neu, ...am("2025-06-01") }, ...LAUFEND.map((x) => ({ ...x, fahrzeug: "neu" }))], IMMER).fahrzeuge.map((f) => f.monate);
  assert.deepEqual(schon, [1, 12]);
});

test("Verkauf: Erlös, Restbuchwert und Umsatzsteuer", () => {
  const e = rechne([AUTO], [{ ...KAUF, ...am("2024-01-10"), abgang: { art: "verkauf", datum: "2026-06-30", steuerfall: "regel-19", netto: "20000,00", steuer: "3800,00", zahlungsdatum: "2026-06-30" } }, ...LAUFEND], IMMER);
  // 500 € im Monat: bis Ende 2025 12.000 €, 2026 noch 3.000 €, Restbuchwert 21.000 €. Privat 6 × 423 = 2.538 €.
  // Umsatzsteuer 3.800 + 338,40 × 6 × 19 % = 385,78 €
  const k = kzEuer(e);
  assert.deepEqual([k["102"], k["135"], k["130"], k["106"], k["140"], k["405"]], ["20000,00", "21000,00", "3000,00", "2538,00", "4185,78", "21000,00"]);
});

test("Leasing: Sonderzahlung wird nur für die Deckelung verteilt", () => {
  const leasing = { beginn: "2026-07-01", ende: "2029-06-30", sonderzahlung: { kosten: "9000,00", bezahltAm: "2026-07-01" } };
  const rate = (id: string, netto: string, steuer: string) => kosten(id, "kfzLeasing", "2026-07-01", { netto, steuer });
  const auto = { ...AUTO, leasing };
  const e = rechne([auto], [rate("sonder", "9000,00", "1710,00"), rate("raten", "2400,00", "456,00"), ...LAUFEND]);
  // Kosten: 2.400 + 9.000 × 6/36 = 1.500 + 3.200 = 7.100 €. Privat 6 × 423 = 2.538 €.
  assert.deepEqual([e.fahrzeuge[0]?.kostenCent, e.fahrzeuge[0]?.privatCent, kzEuer(e)["144"]], [710000, 253800, "11400,00"]);
  bricht(() => rechne([auto], [rate("raten", "2400,00", "456,00"), ...LAUFEND]), /Sonderzahlung von 9\.000,00 € .* fehlt/);
  bricht(() => rechne([{ ...auto, privatnutzung: "fahrtenbuch", umsatzsteuerWert: "kilometer", kilometer: { gesamt: 100, privat: 10, wege: 0 } }], []), /Sonderzahlung beim Leasing wird nur mit der 1-%-Regel/);
  bricht(() => rechne([auto], [KAUF]), /zugleich geleast und gekauft/);

  // Nur 9.000 × 6/36 = 1.500 € Kosten, privat 2.538 €: Deckelung. „kilometer“ geht mit Sonderzahlung nicht, also rät die Meldung auch nicht dazu.
  const nurSonder = [rate("sonder", "9000,00", "1710,00")];
  const ohneSackgasse = (muster: RegExp) => (f: unknown) => f instanceof Error && muster.test(f.message) && !f.message.includes("„kilometer“");
  assert.throws(() => rechne([auto], nurSonder), ohneSackgasse(/echten Kosten von 1\.500,00.*Fehlen welche, trag sie nach.*nicht unterstützt/));
  assert.throws(() => berechneJahreserklaerung(lies([auto], nurSonder).buchhaltung), ohneSackgasse(/nicht unterstützt/));
  const ohneSteuer = kosten("sonder", "kfzLeasing", "2026-07-01", { netto: "9000,00", steuerfall: "ohne-umsatzsteuer" });
  assert.throws(() => rechne([auto], [ohneSteuer, ...LAUFEND]), ohneSackgasse(/Beim Leasing gab es keine Vorsteuer.*nicht unterstützt/));

  // Elektroauto: 60.000 € / 4 = 15.000 €, 150 € × 12 = 1.800 €. Raten 2.400 € ganz: keine Deckelung. Mit einem Viertel wären es 600 €.
  const elektro = { ...AUTO, antrieb: "elektro", listenpreis: "60000,00", leasing: { beginn: "2026-01-01", ende: "2028-12-31", sonderzahlung: null } };
  const x = rechne([elektro], [rate("raten", "2400,00", "456,00")]);
  assert.equal(x.fahrzeuge[0]?.privatCent, 180000);
  assert.match(hinweise(x), /höchstens 600,00 € statt 1\.800,00 €/);
});

test("Gekauft ohne Vorsteuer: nur laufende Kosten zählen für die Umsatzsteuer", () => {
  const kauf = { ...KAUF, steuerfall: "ohne-umsatzsteuer", steuer: undefined };
  bricht(() => rechne([AUTO], [kauf]), /Beim Kauf oder Leasing gab es keine Vorsteuer/);
  // 2.000 € × 25 % = 500 €, davon 19 % = 95 €
  assert.equal(rechne([{ ...AUTO, umsatzsteuerWert: "kilometer" }], [kauf, ...LAUFEND]).fahrzeuge[0]?.umsatzsteuerCent, 9500);
});

test("Zahlung um den Jahreswechsel zählt bei den Kosten wie in der EÜR", () => {
  // Fällig am 01.01.2027, bezahlt am 30.12.2026, gehört zu 2027: 10-Tage-Regel, 2026 zählt es nicht.
  const rate = kosten("steuer", "kfzSteuernVersicherung", "2026-12-30", { steuerfall: "ohne-umsatzsteuer", netto: "1200,00", wiederkehrend: { gehoertZuJahr: 2027, faelligkeit: "2027-01-01" } });
  const e = rechne([AUTO], [KAUF, rate]);
  assert.equal(e.fahrzeuge[0]?.kostenCent, 600000);
  assert.equal(kzEuer(e)["145"], undefined);
});

test("2027: Voranmeldung geht, auch ohne EÜR", () => {
  const v = ustva("2027-Q1", [AUTO], [KAUF]);
  assert.equal(kz(v)["81"], "1015");
  bricht(() => rechne([AUTO], [KAUF], IST, 2027), /EÜR: Das Steuerjahr 2027/);
});

test("Abbrüche mit klarer Meldung", () => {
  const gbr = { ...IST, rechtsform: "gbr" };
  for (const [autos, buchungen, muster, firma] of [
    [[AUTO], [KAUF], /GbR/, gbr],
    [[AUTO], [KAUF], /UG und GmbH/, { ...IST, rechtsform: "gmbh", umsatzsteuer: "soll" }],
    [[], [KAUF], /steht nicht im Abschnitt „fahrzeuge“/, IST],
    [[AUTO], [], /Es fehlt der Kauf/, IST],
    [[AUTO], [KAUF, { ...KAUF, id: "k2" }], /mehrere Anlagen/, IST],
    [[AUTO], [{ ...KAUF, fahrzeug: undefined }], /„fahrzeug“ fehlt/, IST],
    [[AUTO], [{ ...KAUF, gruppe: "andere" }], /„gruppe“: „kfz“/, IST],
    [[AUTO], [{ ...KAUF, steuerfall: "eu-erwerb-19", steuer: undefined }], /EU-Ausland/, IST],
    [[AUTO], [KAUF, kosten("x", "telekommunikation", "2026-02-02", { netto: "10,00", steuer: "1,90" })], /passt nicht zur Kategorie/, IST],
    [[{ ...AUTO, umsatzsteuer: "keine", umsatzsteuerWert: undefined }], [KAUF], /darf es keine Vorsteuer geben/, IST],
    [[AUTO], [KAUF], /Kleinunternehmer zahlen/, KLEIN],
    [[AUTO], [KAUF], /Einlegen|einlegen/, { ...IST, gruendung: "2026-02-01" }],
    [[AUTO], [KAUF], /gehört danach noch zum Betrieb/, { ...IST, ende: "2026-09-30" }],
    [[{ ...AUTO, wege: { entfernung: 10, tage: 200, monate: 12 } }], [{ ...KAUF, ...am("2026-07-01") }], /12 Monate sind mehr als die 6/, IST],
    [[{ ...AUTO, kilometer: null }], [KAUF], /„kilometer“ fehlt/, IST],
    [[{ ...AUTO, id: "kauf" }], [KAUF], /gibt es mehrfach/, IST],
    [[{ ...AUTO, wege: { entfernung: 10, tage: 100 } }, { ...AUTO, id: "zwei", wege: { entfernung: 10, tage: 100 } }], [KAUF, { ...KAUF, id: "k2", fahrzeug: "zwei" }], /zur selben Zeit Wege/, IST],
  ] as [Felder[], Felder[], RegExp, Felder][]) bricht(() => lies(autos, buchungen, firma), muster);
});

test("Nachfrage: Fahrtkosten ohne Auto", () => {
  const { hinweise: h } = lies([AUTO], [KAUF, kosten("bahn", "fahrtkosten", "2026-02-02", { netto: "100,00", steuer: "7,00", steuerfall: "inland-7", fahrzeug: undefined })]);
  assert.match(h.join("\n"), /Gehören diese Fahrtkosten zu einem Auto.*„bahn“/);
});

test("Jahreserklärung: private Fahrten stehen bei den Wertabgaben zu 19 %", () => {
  const j = berechneJahreserklaerung(lies([AUTO], [KAUF, ...LAUFEND], IMMER, 2026, { umsatzsteuerjahr: JAHR }).buchhaltung);
  const p = j.positionen.find((x) => x.anteile.some((a) => a.id === "auto"));
  // 338,40 € × 12 = 4.060,80 €, volle Euro 4.060 €, davon 19 % = 771,40 €
  assert.deepEqual([p?.kennzahl, p?.betragCent, p?.steuerCent], ["179", 406000, 77140]);
});

test("Jahreserklärung: erinnert beim Auto des Betriebs an die echten Kilometer", () => {
  const hinweise = (auto: Felder): string => berechneJahreserklaerung(lies([auto], [KAUF, ...LAUFEND], IMMER, 2026, { umsatzsteuerjahr: JAHR }).buchhaltung).hinweise.join("\n");
  assert.match(hinweise({ ...AUTO, umsatzsteuerWert: "kilometer" }), /5000 von 20000 km privat\. Sind das noch angenommene Kilometer, trag vor der Abgabe die echten für 2026 ein/);
  assert.doesNotMatch(hinweise(AUTO), /angenommene Kilometer/);
  assert.doesNotMatch(hinweise({ ...AUTO, umsatzsteuerWert: "kilometer", kilometer: { gesamt: 20000, privat: 0 } }), /angenommene Kilometer/);
});
