import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LIQUIDATION_AUSSCHLUESSE, SteuernFehler, berechneLiquidation, umfang } from "../src/index.ts";

const HEUTE = "2027-01-01";
const ohne = Object.fromEntries(Object.keys(LIQUIDATION_AUSSCHLUESSE).map((k) => [k, false]));
const mensch = (rest: object = {}) => ({ name: "Mia Erfunden", art: "mensch", nennbetrag: "25000,00", anschaffungskosten: "25000,00", eingebrachtAm: null, kirchensteuer: false, verlustZaehlt: true, ...rest });
const firma = (rest: object = {}) => ({ name: "Erfunden Holding UG", art: "gmbh", nennbetrag: "25000,00", buchwert: "25000,00", eingebrachtAm: null, hebesatz: 400, anteilSeitJahresbeginn: true, ...rest });
const bank = (betrag: string) => [{ name: "Konto", art: "bank", buchwert: betrag }];
const ertrag = (datum: string, netto: string, rest: object = {}) => ({ art: "ertrag", datum, was: "Verkauf einer Marke", netto, umsatzsteuer: "0,00", zaehltFuerSteuer: true, ...rest });
const hebesaetze = (von: number, bis: number, satz = 400) => Object.fromEntries(Array.from({ length: bis - von + 1 }, (_, i) => [String(von + i), satz]));

/** Nur Geld auf dem Konto, Ende im Jahr 2027, Hebesatz 400 % */
const datei = (rest: object = {}) => ({
  format: "steuern-liquidation/1", firma: "Erfunden GmbH", rechtsform: "gmbh", stammkapital: "25000,00", einlagekonto: "0,00", sonderausweis: "0,00",
  verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", letzterAbschluss: "2025-12-31", beschluss: "2025-12-20", aufloesung: "2026-01-01",
  glaeubigeraufruf: "2026-01-12", verteilung: "2027-02-01", abschluesse: "kalenderjahr", hebesaetze: hebesaetze(2026, 2027), vermoegen: bank("65000,00"), schulden: [], vorgaenge: [],
  gesellschafter: [mensch()], ausschluss: ohne, ...rest,
});
const ab2027 = (rest: object = {}) => datei({ letzterAbschluss: "2026-12-31", beschluss: "2026-12-20", aufloesung: "2027-01-01", glaeubigeraufruf: "2027-01-12", verteilung: "2028-02-01", hebesaetze: hebesaetze(2027, 2028), ...rest });
const rechne = (d: object, heute = HEUTE) => berechneLiquidation(JSON.stringify(d), heute);
const bricht = (d: object, meldung: RegExp) => assert.throws(() => rechne(d), (f) => f instanceof SteuernFehler && meldung.test(f.message));
const erster = (d: object) => { const g = rechne(d).gesellschafter[0]; assert.ok(g); return g; };

test("Beispiel: Bilanzen, Steuern und Verteilung von Hand gerechnet", () => {
  const e = berechneLiquidation(readFileSync(new URL("../../../beispiel/liquidation-2027.json", import.meta.url), "utf8"), HEUTE);
  // Anfang: 60.000 + 11.900 + 3.000 − 12.780 Schulden = 62.120 €
  // Gewinn: −400 Notar + 2.500 − 3.000 Laptops + 20.000 Software − 2.000 − 1.500 = 15.600 €. Ende: 62.120 + 15.600 = 77.720 €
  assert.deepEqual(e.gewinn, { endvermoegenCent: 7_772_000, anfangsvermoegenCent: 6_212_000, steuerfreieErtraegeCent: 0, nichtAbziehbarCent: 0, gewinnCent: 1_560_000 });
  // 14 % von 15.600 = 2.184,00. Soli 5,5 % = 120,12
  assert.deepEqual([e.steuern.satz, e.steuern.koerperschaftsteuerCent, e.steuern.solidaritaetszuschlagCent], [14, 218_400, 12_012]);
  // 12 und 4 von 16 Monaten: 11.700 und 3.900 €. 3,5 % = 409,50 → 409 und 136,50 → 136 €. Mal 410 % = 1.676,90 und 557,60
  assert.deepEqual(e.steuern.gewerbesteuer.map((g) => [g.jahr, g.monate, g.ertragCent, g.messbetragCent, g.gewerbesteuerCent]), [[2027, 12, 1_170_000, 40_900, 167_690], [2028, 4, 390_000, 13_600, 55_760]]);
  // 77.720 − 2.184 − 120,12 − 1.676,90 − 557,60 = 73.181,38. Über dem Stammkapital: 48.181,38
  assert.deepEqual(e.auskehrung, { gesamtCent: 7_318_138, kapitalertragCent: 4_818_138, ausEinlagekontoCent: 0, ausStammkapitalCent: 2_500_000 });
  // 25 % = 12.045,345 → 12.045,35. Soli 662,494 → 662,49. Überweisung 60.473,54
  const g = e.gesellschafter[0];
  assert.deepEqual([g?.kapitalertragsteuerCent, g?.solidaritaetszuschlagCent, g?.ueberweisungCent, g?.gewinnCent], [1_204_535, 66_249, 6_047_354, 0]);
  // Eröffnung: 60.000 + 11.900 + 2.000 = 73.900. 31.12.2027: Konto 78.840 + 380 Vorsteuer = 79.220. Schluss 77.720
  assert.deepEqual(e.bilanzen.map((b) => [b.art, b.stichtag, b.bilanzsummeCent]), [["eroeffnung", "2027-01-01", 7_390_000], ["abschluss", "2027-12-31", 7_922_000], ["schluss", "2028-04-28", 7_772_000]]);
  // Geschätzt bis 31.12.2027: Gewinn 17.100. 14 % = 2.394,00, Soli 131,67, Messbetrag 598,50 → 598 · 410 % = 2.451,80. Zusammen 4.977,47
  assert.deepEqual(e.bilanzen[1]?.ergebnis, { vorSteuernCent: 1_810_000, steuernCent: 497_747, nachSteuernCent: 1_312_253 });
  assert.match(e.hinweise.join("\n"), /auf volle Euro abgerundet: 12\.045,00 €/);
});

test("65.000 € übrig, 25.000 € Stammkapital: Zahlen aus dem Ratgeber", () => {
  // Mensch: 40.000 · 25 % = 10.000 + 550 Soli
  const m = erster(datei());
  assert.deepEqual([m.kapitalertragCent, m.kapitalertragsteuerCent, m.solidaritaetszuschlagCent, m.ueberweisungCent], [4_000_000, 1_000_000, 55_000, 5_445_000]);
  // Holding: 5 % von 40.000 = 2.000. 2027: 300 + 16,50 + 70 · 400 % = 596,50. 2028 mit 14 %: 280 + 15,40 + 280 = 575,40
  assert.equal(erster(datei({ gesellschafter: [firma()] })).holding?.summeCent, 59_650);
  assert.equal(erster(ab2027({ gesellschafter: [firma()] })).holding?.summeCent, 57_540);
  // Auch bei der Holding wird zuerst einbehalten
  assert.equal(erster(datei({ gesellschafter: [firma()] })).kapitalertragsteuerCent, 1_000_000);
});

test("Sperrjahr: letzter Tag, Schaltjahr, Wochenende und Feiertage", () => {
  const sperre = (aufruf: string, rest: object = {}) => rechne(ab2027({ glaeubigeraufruf: aufruf, verteilung: "2029-06-01", hebesaetze: hebesaetze(2027, 2029), ...rest })).sperrjahr;
  // 01.02.2027 (Montag) → 01.02.2028 (Dienstag)
  assert.deepEqual(sperre("2027-02-01"), { ende: "2028-02-01", fruehestens: "2028-02-02", keinWerktag: null, sicherAb: "2028-02-02" });
  // 29. Februar gibt es ein Jahr später nicht, es zählt der 28. (§ 188 Abs. 3 BGB)
  assert.deepEqual(sperre("2028-02-29"), { ende: "2029-02-28", fruehestens: "2029-03-01", keinWerktag: null, sicherAb: "2029-03-01" });
  assert.equal(sperre("2027-02-28").ende, "2028-02-28");
  // 29.01.2028 ist ein Samstag, nächster Werktag Montag, der 31.
  assert.deepEqual(sperre("2027-01-29"), { ende: "2028-01-29", fruehestens: "2028-01-30", keinWerktag: "Samstag", sicherAb: "2028-02-01" });
  // 01.05.2028 ist Montag und Feiertag
  assert.deepEqual(sperre("2027-05-01"), { ende: "2028-05-01", fruehestens: "2028-05-02", keinWerktag: "Tag der Arbeit", sicherAb: "2028-05-03" });
  // Nur in einzelnen Ländern frei: Donnerstag, 06.01.2028
  assert.deepEqual(sperre("2027-01-06"), { ende: "2028-01-06", fruehestens: "2028-01-07", keinWerktag: "Heilige Drei Könige", sicherAb: "2028-01-08" });
  bricht(ab2027({ glaeubigeraufruf: "2027-02-01", verteilung: "2028-02-01" }), /frühestens am 02\.02\.2028/);
  assert.equal(rechne(ab2027({ glaeubigeraufruf: "2027-02-01", verteilung: "2028-02-02" })).verteilung, "2028-02-02");
  assert.match(rechne(ab2027({ glaeubigeraufruf: "2027-01-29", verteilung: "2028-01-31" })).hinweise.join("\n"), /Sicher ist die Verteilung ab 01\.02\.2028/);
  assert.doesNotMatch(rechne(ab2027({ glaeubigeraufruf: "2027-01-29", verteilung: "2028-02-01" })).hinweise.join("\n"), /freien Tag/);
});

test("Dauer: genau drei Jahre gehen, ein Tag mehr bricht ab", () => {
  const bis = (verteilung: string) => ab2027({ verteilung, hebesaetze: hebesaetze(2027, Number(verteilung.slice(0, 4))), vorgaenge: [ertrag("2027-05-03", "10000,00")] });
  // 13 % von 10.000 €, der Satz des letzten Jahres gilt für alles
  const e = rechne(bis("2029-12-31"));
  assert.deepEqual([e.steuern.satz, e.steuern.koerperschaftsteuerCent, e.bilanzen.length], [13, 130_000, 4]);
  bricht(bis("2030-01-01"), /länger als drei Jahre, also über den 31\.12\.2029/);
});

test("Steuersatz: Ende im Dezember oder Januar", () => {
  const d = (verteilung: string, bisJahr: number) => datei({ verteilung, hebesaetze: hebesaetze(2026, bisJahr), vorgaenge: [ertrag("2026-05-04", "10000,00")] });
  assert.equal(rechne(d("2027-12-31", 2027)).steuern.koerperschaftsteuerCent, 150_000);
  assert.equal(rechne(d("2028-01-03", 2028)).steuern.koerperschaftsteuerCent, 140_000);
  assert.match(rechne(d("2028-01-03", 2028)).hinweise.join("\n"), /14 % statt 15 %/);
  assert.doesNotMatch(rechne(d("2027-12-31", 2027)).hinweise.join("\n"), /statt 15 %/);
});

test("Gewerbesteuer: angefangene Monate zählen voll", () => {
  const d = ab2027({ letzterAbschluss: "2027-06-14", beschluss: "2027-06-14", aufloesung: "2027-06-15", glaeubigeraufruf: "2027-06-20", verteilung: "2028-06-30", vorgaenge: [ertrag("2027-07-01", "9000,00")] });
  // 15.06.2027 bis 30.06.2028: 7 + 6 = 13 Monate. 9.000 · 7/13 = 4.846,15 und 4.153,85. Abgerundet 4.800 und 4.100 → 168 und 143,50 → 143
  assert.deepEqual(rechne(d).steuern.gewerbesteuer.map((g) => [g.monate, g.ertragCent, g.ertragAbgerundetCent, g.messbetragCent, g.gewerbesteuerCent]), [[7, 484_615, 480_000, 16_800, 67_200], [6, 415_385, 410_000, 14_300, 57_200]]);
  // Zwölf Monate ab der Auflösung statt Kalenderjahr: ein Abschluss zum 14.06.2028
  const e = rechne({ ...d, abschluesse: "zwoelf-monate" });
  assert.deepEqual(e.bilanzen.map((b) => b.stichtag), ["2027-06-15", "2028-06-14", "2028-06-30"]);
  // Sechs Monate nach dem 14.06.
  assert.ok(e.termine.some((t) => t.am === "2028-12-14" && t.text.includes("14.06.2028")));
});

test("Frist nach einem Monatsende endet am Monatsende", () => {
  const d = ab2027({ letzterAbschluss: "2027-06-30", beschluss: "2027-06-30", aufloesung: "2027-07-01", glaeubigeraufruf: "2027-07-01", verteilung: "2028-09-01" });
  assert.ok(rechne(d).termine.some((t) => t.am === "2027-12-31" && /^Eröffnungsbilanz.*aufstellen/.test(t.text)));
});

test("Verlustvorträge, steuerfreie Erträge, nicht abziehbare Kosten und Vorauszahlung", () => {
  const vorgaenge = [
    ertrag("2026-03-02", "9000,00"), ertrag("2026-03-03", "700,00", { was: "Erstattung Körperschaftsteuer 2024", zaehltFuerSteuer: false }),
    { art: "kosten", datum: "2026-03-04", was: "Nachzahlung Gewerbesteuer 2024", netto: "300,00", umsatzsteuer: "0,00", zaehltFuerSteuer: false },
    { art: "steuer-vorauszahlung", datum: "2026-06-10", betrag: "200,00" },
  ];
  const e = rechne(datei({ verlustvortragKoerperschaftsteuer: "5000,00", verlustvortragGewerbesteuer: "10000,00", vorgaenge }));
  // 65.000 + 9.000 + 700 − 300 = 74.400. Gewinn 9.000. Zu versteuern 4.000: 600 + 33 Soli. Gewerbesteuer 0
  assert.deepEqual(e.gewinn, { endvermoegenCent: 7_440_000, anfangsvermoegenCent: 6_500_000, steuerfreieErtraegeCent: 70_000, nichtAbziehbarCent: 30_000, gewinnCent: 900_000 });
  assert.deepEqual([e.steuern.koerperschaftsteuerCent, e.steuern.solidaritaetszuschlagCent, e.steuern.summeCent, e.steuern.nochZuZahlenCent], [60_000, 3_300, 63_300, 43_300]);
  assert.equal(e.auskehrung.gesamtCent, 7_376_700);
  assert.match(e.hinweise.join("\n"), /Rest geht mit der GmbH unter/);
  bricht(datei({ vorgaenge: [{ art: "steuer-vorauszahlung", datum: "2026-06-10", betrag: "200,00" }] }), /Vorauszahlungen sind um 200,00 € höher/);
  bricht(datei({ verlustvortragGewerbesteuer: "1000000,01", vorgaenge: [ertrag("2026-03-02", "1000000,01")] }), /beide über 1\.000\.000 €/);
  assert.equal(rechne(datei({ verlustvortragKoerperschaftsteuer: "1000000,00", verlustvortragGewerbesteuer: "1000000,00", vorgaenge: [ertrag("2026-03-02", "1000000,00")] })).steuern.summeCent, 0);
});

test("Weniger als das Stammkapital: Verlust privat zu 60 %, in der Holding gar nicht", () => {
  const m = erster(datei({ vermoegen: bank("10000,00") }));
  assert.deepEqual([m.kapitalertragCent, m.rueckzahlungCent, m.gewinnCent, m.persoenlichZuVersteuernCent], [0, 1_000_000, -1_500_000, -900_000]);
  const h = erster(datei({ vermoegen: bank("10000,00"), gesellschafter: [firma()] }));
  assert.deepEqual([h.gewinnCent, h.holding?.summeCent], [-1_500_000, 0]);
  assert.equal(erster(datei({ vermoegen: bank("10000,00"), gesellschafter: [mensch({ verlustZaehlt: false })] })).persoenlichZuVersteuernCent, null);
  // Nichts übrig geht auch
  assert.equal(erster(datei({ vermoegen: bank("0,00") })).persoenlichZuVersteuernCent, -1_500_000);
});

test("Einlagekonto und Sonderausweis", () => {
  // 65.000 − 25.000 = 40.000, davon 30.000 Einlagen
  const e = rechne(datei({ einlagekonto: "30000,00", gesellschafter: [mensch({ anschaffungskosten: "55000,00" })] }));
  assert.deepEqual(e.auskehrung, { gesamtCent: 6_500_000, kapitalertragCent: 1_000_000, ausEinlagekontoCent: 3_000_000, ausStammkapitalCent: 2_500_000 });
  assert.equal(e.gesellschafter[0]?.gewinnCent, 0);
  // Mehr Einlagen als übrig: 50.000 festgestellt, 40.000 kommen an
  assert.equal(rechne(datei({ einlagekonto: "50000,00" })).auskehrung.ausEinlagekontoCent, 4_000_000);
  // Sonderausweis 5.000 gilt als Gewinn, auch wenn das Stammkapital nicht ganz zurückkommt
  assert.deepEqual(rechne(datei({ sonderausweis: "5000,00" })).auskehrung, { gesamtCent: 6_500_000, kapitalertragCent: 4_500_000, ausEinlagekontoCent: 0, ausStammkapitalCent: 2_000_000 });
  assert.equal(rechne(datei({ sonderausweis: "5000,00", vermoegen: bank("10000,00") })).auskehrung.kapitalertragCent, 500_000);
  bricht(datei({ sonderausweis: "1,00", einlagekonto: "1,00" }), /nicht beide/);
});

test("Freibetrag nach § 17 Abs. 3 EStG", () => {
  // Gekauft für 5.000, zurück 25.000: Gewinn 20.000 · 60 % = 12.000 − 9.060 = 2.940
  const a = erster(datei({ gesellschafter: [mensch({ anschaffungskosten: "5000,00" })] }));
  assert.deepEqual([a.freibetragCent, a.persoenlichZuVersteuernCent], [906_000, 294_000]);
  // Gewinn 70.000 · 60 % = 42.000, 5.900 über 36.100. Freibetrag 9.060 − 5.900 = 3.160, bleibt 38.840
  const gross = { stammkapital: "100000,00", vermoegen: bank("100000,00") };
  const b = erster(datei({ ...gross, gesellschafter: [mensch({ nennbetrag: "100000,00", anschaffungskosten: "30000,00" })] }));
  assert.deepEqual([b.freibetragCent, b.persoenlichZuVersteuernCent], [316_000, 3_884_000]);
  // Zwei zu je 50 %: alles halbiert, 21.000 − (4.530 − 2.950) = 19.420
  const halb = (name: string) => mensch({ name, nennbetrag: "50000,00", anschaffungskosten: "15000,00" });
  assert.deepEqual(rechne(datei({ ...gross, gesellschafter: [halb("A"), halb("B")] })).gesellschafter.map((g) => g.persoenlichZuVersteuernCent), [1_942_000, 1_942_000]);
});

test("Mehrere Gesellschafter: kein Cent geht verloren", () => {
  const drittel = (name: string) => mensch({ name, nennbetrag: "9000,00", anschaffungskosten: "9000,00" });
  const e = rechne(datei({ stammkapital: "27000,00", vermoegen: bank("65000,01"), gesellschafter: [drittel("A"), drittel("B"), firma({ nennbetrag: "9000,00", buchwert: "9000,00" })] }));
  // 65.000,01 / 3 = 21.666,67 und der Rest gleicht aus
  assert.deepEqual(e.gesellschafter.map((g) => g.bekommtCent), [2_166_667, 2_166_667, 2_166_667]);
  assert.equal(e.gesellschafter.reduce((s, g) => s + g.kapitalertragCent, 0), 3_800_001);
  assert.match(e.wege[1]?.folgen.join("\n") ?? "", /nur möglich, wenn einer alle Anteile hält/);
});

test("Kirchensteuer: Beträge bleiben offen", () => {
  const e = rechne(datei({ gesellschafter: [mensch({ kirchensteuer: true })] }));
  assert.deepEqual([e.gesellschafter[0]?.kapitalertragCent, e.gesellschafter[0]?.kapitalertragsteuerCent, e.gesellschafter[0]?.ueberweisungCent], [4_000_000, null, null]);
  assert.match(e.hinweise.join("\n"), /Kirchensteuer/);
});

test("Sperrfrist aus einem Anteilstausch: Warnung bis zum letzten Tag", () => {
  const mit = (eingebrachtAm: string) => rechne(ab2027({ gesellschafter: [firma({ eingebrachtAm })] }));
  // Verteilung am 01.02.2028. Sieben Jahre nach dem 01.02.2021 enden genau dann
  const e = mit("2021-02-01");
  assert.equal(e.gesellschafter[0]?.sperrfrist?.ende, "2028-02-01");
  assert.match(e.hinweise[0] ?? "", /Sperrfrist.*rückwirkend/);
  assert.equal(mit("2021-01-31").gesellschafter[0]?.sperrfrist, null);
});

test("Gesellschafterdarlehen und offene Posten brechen ab", () => {
  const darlehen = { name: "Darlehen Mia", art: "gesellschafterdarlehen", betrag: "5000,00" };
  const zahlung = (betrag: string) => ({ art: "zahlung", datum: "2026-04-01", posten: "Darlehen Mia", betrag });
  assert.equal(rechne(datei({ schulden: [darlehen], vorgaenge: [zahlung("5000,00")] })).auskehrung.gesamtCent, 6_000_000);
  bricht(datei({ schulden: [darlehen], vorgaenge: [zahlung("4999,99")] }), /Gesellschafterdarlehen „Darlehen Mia“ ist nicht ganz zurückgezahlt/);
  bricht(datei({ schulden: [darlehen], vorgaenge: [{ art: "aufloesung-rueckstellung", datum: "2026-04-01", posten: "Darlehen Mia", betrag: "5000,00", zaehltFuerSteuer: true }] }), /passt nicht zu/);
  bricht(datei({ schulden: [darlehen], vorgaenge: [zahlung("5000,01")] }), /nur noch mit 5\.000,00 €/);
  bricht(datei({ schulden: [{ name: "Miete", art: "verbindlichkeit", betrag: "10,00" }] }), /„Miete“ ist mit 10,00 € noch offen/);
  bricht(datei({ vermoegen: [...bank("100,00"), { name: "Auto", art: "gegenstand", buchwert: "1,00" }] }), /„Auto“ steht mit 1,00 € noch in den Büchern/);
  bricht(datei({ vorgaenge: [ertrag("2026-05-04", "100,00", { umsatzsteuer: "19,00" })] }), /19,00 € an das Finanzamt zu zahlen/);
  const auto = { name: "Auto", art: "gegenstand", buchwert: "0,00" };
  const verkauf = (datum: string) => ({ art: "verkauf", datum, posten: "Auto", netto: "100,00", umsatzsteuer: "0,00" });
  assert.equal(rechne(datei({ vermoegen: [...bank("100,00"), auto], vorgaenge: [verkauf("2026-05-04")] })).gewinn.gewinnCent, 10_000);
  bricht(datei({ vermoegen: [...bank("100,00"), auto], vorgaenge: [verkauf("2026-05-04"), verkauf("2026-05-05")] }), /schon verkauft/);
});

test("Zu wenig Geld: Hinweis auf die Insolvenz", () => {
  bricht(datei({ schulden: [{ name: "Bank", art: "verbindlichkeit", betrag: "65000,01" }] }), /Schulden um 0,01 € höher.*§ 15a InsO/);
  const kosten = (datum: string) => ({ art: "kosten", datum, was: "Miete", netto: "66000,00", umsatzsteuer: "0,00", zaehltFuerSteuer: true });
  bricht(datei({ vorgaenge: [kosten("2026-04-01"), ertrag("2026-04-02", "5000,00")] }), /Am 01\.04\.2026 fehlen 1\.000,00 €.*§ 15a InsO/);
  // Am selben Tag zählt der Stand am Abend
  assert.equal(rechne(datei({ vorgaenge: [kosten("2026-04-01"), ertrag("2026-04-01", "5000,00")] })).auskehrung.gesamtCent, 400_000);
  // Gewinn 10.000 kostet rund 3.000 € Steuer, das Konto hat durch steuerlich nicht abziehbare Kosten nichts mehr
  bricht(datei({ vermoegen: bank("1,00"), vorgaenge: [ertrag("2026-04-01", "10000,00"), { ...kosten("2026-04-02"), netto: "10000,00", zaehltFuerSteuer: false }] }), /Für die Steuern.*fehlen/);
});

test("Tage und Angaben, die nicht passen, brechen ab", () => {
  bricht(datei({ letzterAbschluss: "2024-12-31" }), /kurzes Geschäftsjahr/);
  bricht(datei({ beschluss: "2026-01-02" }), /wirkt nicht rückwirkend/);
  bricht(datei({ glaeubigeraufruf: "2025-12-31" }), /vor der Auflösung/);
  bricht(datei({ aufloesung: "2025-01-01", letzterAbschluss: "2024-12-31" }), /Liquidation: Das Steuerjahr 2025/);
  bricht(datei({ vorgaenge: [ertrag("2025-12-31", "1,00")] }), /liegt vor der Auflösung/);
  bricht(datei({ vorgaenge: [ertrag("2027-02-01", "1,00", { bezahltAm: "2027-02-02" })] }), /erst nach der Schlussverteilung/);
  bricht(datei({ stammkapital: "24000,00", gesellschafter: [mensch({ nennbetrag: "24000,00" })] }), /mindestens 25\.000,00 €/);
  assert.equal(rechne(datei({ rechtsform: "ug", stammkapital: "1000,00", gesellschafter: [mensch({ nennbetrag: "1000,00", anschaffungskosten: "1000,00" })] })).auskehrung.kapitalertragCent, 6_400_000);
  bricht(datei({ gesellschafter: [mensch({ nennbetrag: "24000,00" })] }), /Nennbeträge der Gesellschafter ergeben/);
  bricht(datei({ hebesaetze: { 2026: 200, 2027: 279 } }), /„2027“ muss eine ganze Zahl von 280/);
  bricht(datei({ vermoegen: [{ name: "Konto", art: "bank", buchwert: "1,00", tippfehler: 1 }] }), /tippfehler/);
  // Genau 1 % und 15 % gehen, darunter nicht
  const paar = (klein: object, nenn: string) => datei({ gesellschafter: [{ ...klein, name: "Klein", nennbetrag: nenn }, mensch({ nennbetrag: `${25_000 - Number(nenn.replace(",00", ""))},00` })] });
  assert.ok(rechne(paar(mensch(), "250,00")));
  bricht(paar(mensch(), "249,00"), /Klein hält weniger als 1 %/);
  assert.ok(rechne(paar(firma(), "3750,00")));
  bricht(paar(firma(), "3749,00"), /Klein hält weniger als 15 %/);
});

test("Jede Frage muss beantwortet sein, und jedes Ja bricht ab", () => {
  for (const frage of Object.keys(LIQUIDATION_AUSSCHLUESSE)) {
    bricht(datei({ ausschluss: { ...ohne, [frage]: true } }), /Nicht unterstützt:/);
    bricht(datei({ ausschluss: Object.fromEntries(Object.entries(ohne).filter(([k]) => k !== frage)) }), new RegExp(frage));
  }
  const u = umfang().find((x) => x.titel.startsWith("Auflösung einer GmbH"));
  assert.deepEqual([u?.jahre, u?.ausschluesse.length], [[2026, 2027], Object.keys(ohne).length]);
  assert.match(u?.nichtUnterstuetzt.join("\n") ?? "", /Gesellschafterdarlehen/);
});
