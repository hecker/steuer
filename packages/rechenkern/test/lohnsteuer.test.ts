import assert from "node:assert/strict";
import { test } from "node:test";
import { LOHNSTEUER_AUSSCHLUESSE, type Lohnsteueranmeldung, berechneLohnsteuer } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const NULL: Felder = {
  berichtigt: false, arbeitnehmer: 1, lohnsteuer: "0,00", pauschaleLohnsteuer: "0,00", pauschaleLohnsteuer37b: "0,00", solidaritaetszuschlag: "0,00",
  kirchensteuerEvangelisch: "0,00", kirchensteuerKatholisch: "0,00", kirchensteuerPauschal: "0,00", gesamt: "0,00",
};
const datei = (zeitraum: string, summen: Felder = {}, rest: Felder = {}): Felder => ({
  format: "steuern-lohnsteuer/1", arbeitgeber: "Test (erfunden)", jahr: Number(zeitraum.slice(0, 4)), betriebSeit: "2020-01-01", lohnSeit: rest["betriebSeit"] ?? "2020-01-01",
  lohnsteuerVorjahr: zeitraum.includes("Q") ? "3000,00" : zeitraum.length === 4 ? "500,00" : "9000,00", lohnsteuerErsterVollerMonat: null, rhythmusLautFinanzamt: null,
  anmeldungen: [{ zeitraum, ...NULL, ...summen }], ausschluss: Object.fromEntries(Object.keys(LOHNSTEUER_AUSSCHLUESSE).map((k) => [k, false])), ...rest,
});
const rechne = (zeitraum: string, summen: Felder = {}, rest: Felder = {}, heute = "2027-01-01"): Lohnsteueranmeldung =>
  berechneLohnsteuer(JSON.stringify(datei(zeitraum, summen, rest)), zeitraum, heute);
const kz = (a: Lohnsteueranmeldung): Record<string, string> => Object.fromEntries(a.eintragungen.map((e) => [e.kennzahl, `${e.zeile}: ${e.wert}`]));

test("Anmeldung: Beträge in Zeilen und Kennzahlen, 2026 und 2027", () => {
  const summen = {
    arbeitnehmer: 3, lohnsteuer: "612,48", pauschaleLohnsteuer: "75,00", pauschaleLohnsteuer37b: "30,00", solidaritaetszuschlag: "4,12",
    kirchensteuerEvangelisch: "18,36", kirchensteuerKatholisch: "22,05", kirchensteuerPauschal: "5,25", gesamt: "767,26",
  };
  // Lohnsteuer 612,48 + 75,00 + 30,00 = 717,48. Dazu 4,12 + 5,25 + 18,36 + 22,05 = 49,78. Zusammen 767,26
  const a = rechne("2027-Q1", summen);
  assert.deepEqual(kz(a), {
    "86": "10: 3", "42": "13: 612,48", "41": "14: 75,00", "44": "15: 30,00", "48": "18: 717,48", "49": "19: 4,12", "47": "20: 5,25", "61": "21: 18,36", "62": "22: 22,05", "83": "34: 767,26",
  });
  assert.equal(a.gesamtCent, 76726);
  assert.equal(a.zuZahlenCent, 76726);
  // 2026 stehen dieselben Kennzahlen in anderen Zeilen
  assert.deepEqual(kz(rechne("2026-Q4", summen)), {
    "86": "14: 3", "42": "18: 612,48", "41": "19: 75,00", "44": "20: 30,00", "48": "23: 717,48", "49": "24: 4,12", "47": "25: 5,25", "61": "26: 18,36", "62": "27: 22,05", "83": "33: 767,26",
  });
});

test("Anmeldung: Zeiträume nach der Lohnsteuer des Vorjahres, an den Grenzen", () => {
  // § 41a Abs. 2 EStG: bis 1.080 € Jahr, bis 5.000 € Quartal, darüber Monat
  for (const [vorjahr, rhythmus, zeitraum] of [
    ["0,00", "jahr", "2027"], ["1080,00", "jahr", "2027"], ["1080,01", "quartal", "2027-Q1"], ["5000,00", "quartal", "2027-Q1"], ["5000,01", "monat", "2027-01"],
  ] as const) {
    assert.equal(rechne(zeitraum, {}, { lohnsteuerVorjahr: vorjahr }).rhythmus, rhythmus, vorjahr);
  }
  bricht(() => rechne("2027-Q1", {}, { lohnsteuerVorjahr: "5000,01" }), /2027-Q1 passt nicht\. Anzumelden ist jeden Monat: 2027-01/);
  bricht(() => rechne("2027-01", {}, { lohnsteuerVorjahr: "5000,00" }), /Anzumelden ist jedes Quartal/);
});

test("Anmeldung: Betrieb seit dem Vorjahr, auf ein Jahr umgerechnet", () => {
  // Seit 01.07.2026, 540,00 €: 6 Monate → × 12 / 6 = 1.080,00 €. Nach Tagen: 540 × 365 / 184 = 1.071,20 €. Beides einmal im Jahr
  assert.equal(rechne("2027", {}, { betriebSeit: "2026-07-01", lohnsteuerVorjahr: "540,00" }).rhythmus, "jahr");
  // 542,00 €: nach Monaten 1.084,00 € (Quartal), nach Tagen 1.075,16 € (Jahr). Nicht sicher
  bricht(() => rechne("2027", {}, { betriebSeit: "2026-07-01", lohnsteuerVorjahr: "542,00" }), /1\.075,16 € bis 1\.084,00 €.*rhythmusLautFinanzamt/);
  assert.equal(rechne("2027-Q1", {}, { betriebSeit: "2026-07-01", lohnsteuerVorjahr: "542,00", rhythmusLautFinanzamt: "quartal" }).rhythmus, "quartal");
  // 545,00 €: nach Tagen 1.081,11 €, nach Monaten 1.090,00 €. Beides Quartal
  assert.equal(rechne("2027-Q1", {}, { betriebSeit: "2026-07-01", lohnsteuerVorjahr: "545,00" }).rhythmus, "quartal");
  // Seit 15.12.2026, 100,00 €: ein angefangener Monat × 12 = 1.200,00 €, nach Tagen 100 × 365 / 17 = 2.147,06 €. Ein voller Monat fehlt
  assert.match(rechne("2027-Q1", {}, { betriebSeit: "2026-12-15", lohnsteuerVorjahr: "100,00" }).rhythmusGrund, /1\.200,00 € bis 2\.147,06 €/);
  // Seit dem 01.01.2026 wird nichts umgerechnet
  assert.equal(rechne("2027", {}, { betriebSeit: "2026-01-01", lohnsteuerVorjahr: "1080,00" }).rhythmus, "jahr");
});

test("Anmeldung: neuer Betrieb nach dem ersten vollen Monat", () => {
  const neu = (monat: string | null, rest: Felder = {}): Felder => ({ betriebSeit: "2027-02-10", lohnsteuerVorjahr: null, lohnsteuerErsterVollerMonat: monat, ...rest });
  // 90,00 € × 12 = 1.080,00 €. 416,66 € × 12 = 4.999,92 €, 416,67 € × 12 = 5.000,04 €
  assert.equal(rechne("2027", {}, neu("90,00")).rhythmus, "jahr");
  assert.equal(rechne("2027-Q1", {}, neu("90,01")).rhythmus, "quartal");
  assert.equal(rechne("2027-Q1", {}, neu("416,66")).rhythmus, "quartal");
  const monat = rechne("2027-02", {}, neu("416,67"));
  assert.equal(monat.rhythmus, "monat");
  assert.equal(monat.fristen[0]?.zeitraum.schluessel, "2027-02");
  assert.equal(monat.fristen.length, 11);
  bricht(() => rechne("2027-01", {}, neu("416,67")), /2027-01 passt nicht/);
  bricht(() => rechne("2027-02", {}, neu(null)), /ersten vollen Kalendermonats.*Frag das Finanzamt/);
  assert.equal(rechne("2027-02", {}, neu(null, { rhythmusLautFinanzamt: "monat" })).rhythmus, "monat");
  bricht(() => rechne("2027-02", {}, neu("90,00", { lohnsteuerVorjahr: "10,00" })), /„lohnsteuerVorjahr“ muss dann null sein/);
  bricht(() => rechne("2027-02", {}, { lohnsteuerVorjahr: null }), /„lohnsteuerVorjahr“ fehlt/);
  bricht(() => rechne("2027-02", {}, { lohnsteuerErsterVollerMonat: "90,00" }), /zählt nur, wenn es in diesem Jahr den ersten Lohn gab/);
});

test("Anmeldung: erster Lohn in einem älteren Betrieb", () => {
  const alt = (lohnSeit: string, lohnsteuerVorjahr: string, lohnsteuerErsterVollerMonat: string | null, rest: Felder = {}): Felder => ({ betriebSeit: "2015-01-01", lohnSeit, lohnsteuerVorjahr, lohnsteuerErsterVollerMonat, ...rest });
  // Erster Lohn 01.02.2027: ab dem Betrieb 0,00 € im Vorjahr (Jahr), ab dem Lohn 900,00 € × 12 = 10.800,00 € (Monat). Nicht sicher
  bricht(() => rechne("2027", {}, alt("2027-02-01", "0,00", "900,00")), /Ab dem Betrieb: einmal im Jahr\. Ab dem ersten Lohn: jeden Monat\..*10\.800,00 €.*rhythmusLautFinanzamt/);
  bricht(() => rechne("2027", {}, alt("2027-02-01", "0,00", null)), /Ab dem ersten Lohn: noch nicht sicher.*rhythmusLautFinanzamt/);
  const monat = rechne("2027-02", {}, alt("2027-02-01", "0,00", "900,00", { rhythmusLautFinanzamt: "monat" }));
  assert.equal(monat.rhythmus, "monat");
  // Vor dem ersten Lohn ist nichts anzumelden
  assert.equal(monat.fristen[0]?.zeitraum.schluessel, "2027-02");
  // 90,00 € × 12 = 1.080,00 €: nach beidem einmal im Jahr. Ein Cent mehr, und es kommt darauf an
  assert.equal(rechne("2027", {}, alt("2027-02-01", "0,00", "90,00")).rhythmus, "jahr");
  bricht(() => rechne("2027", {}, alt("2027-02-01", "0,00", "90,01")), /Ab dem ersten Lohn: jedes Quartal/);

  // Lohn seit 01.10.2026, 1.500,00 € bis Dezember: ohne Umrechnung Quartal, × 12 / 3 = 6.000,00 € und × 365 / 92 = 5.951,09 € Monat
  bricht(() => rechne("2027-Q1", {}, alt("2026-10-01", "1500,00", null)), /Ab dem Betrieb: jedes Quartal\. Ab dem ersten Lohn: jeden Monat/);
  // 1.200,00 €: × 12 / 3 = 4.800,00 €, × 365 / 92 = 4.760,87 €. Überall Quartal
  assert.equal(rechne("2027-Q1", {}, alt("2026-10-01", "1200,00", null)).rhythmus, "quartal");

  // Eröffnet am 10.01.2027, erster Lohn am 01.06.: Im Februar, dem ersten vollen Monat, gab es keine Lohnsteuer
  const spaeter = (monatslohnsteuer: string): Felder => ({ betriebSeit: "2027-01-10", lohnSeit: "2027-06-01", lohnsteuerVorjahr: null, lohnsteuerErsterVollerMonat: monatslohnsteuer });
  bricht(() => rechne("2027", {}, spaeter("100,00")), /Ab dem Betrieb: einmal im Jahr\. Ab dem ersten Lohn: jedes Quartal/);
  assert.equal(rechne("2027", {}, spaeter("50,00")).rhythmus, "jahr");
  // Eröffnet am 01.03., erster Lohn am 15.03.: Der März ist der erste volle Monat des Betriebs, aber nicht des Lohns
  bricht(() => rechne("2027", {}, { ...spaeter("50,00"), betriebSeit: "2027-03-01", lohnSeit: "2027-03-15" }), /Ab dem Betrieb: noch nicht sicher/);

  bricht(() => rechne("2027", {}, alt("2027-02-01", "10,00", null)), /„lohnsteuerVorjahr“ ist aber nicht 0,00/);
  bricht(() => rechne("2027", {}, alt("2014-12-31", "0,00", null)), /„lohnSeit“ liegt vor „betriebSeit“/);
  bricht(() => rechne("2027", {}, alt("2028-01-01", "0,00", null)), /„lohnSeit“ liegt nach 2027/);
  bricht(() => rechne("2027", {}, { lohnSeit: undefined }), /lohnSeit/);
});

test("Anmeldung: Mitteilung des Finanzamts geht vor, mit Hinweis", () => {
  const a = rechne("2027-01", {}, { lohnsteuerVorjahr: "3000,00", rhythmusLautFinanzamt: "monat" });
  assert.equal(a.rhythmus, "monat");
  assert.match(a.hinweise.join("\n"), /Nach dem Gesetz wäre jedes Quartal anzumelden/);
});

test("Anmeldung: Fristen mit Wochenende und Feiertag", () => {
  const faellig = (zeitraum: string): [string, string | null] => {
    const { frist } = rechne(zeitraum);
    return [frist.faellig, frist.verschobenWegen];
  };
  assert.deepEqual(faellig("2027-01"), ["2027-02-10", null]);
  // 10.01.2027 ist ein Sonntag
  for (const z of ["2026-12", "2026-Q4", "2026"]) assert.deepEqual(faellig(z), ["2027-01-11", "Sonntag"], z);
  // 10.10.2026, 10.04.2027 und 10.07.2027 sind Samstage, 10.10.2027 ist ein Sonntag
  assert.deepEqual(faellig("2026-Q3"), ["2026-10-12", "Samstag"]);
  assert.deepEqual(faellig("2027-Q1"), ["2027-04-12", "Samstag"]);
  assert.deepEqual(faellig("2027-Q2"), ["2027-07-12", "Samstag"]);
  assert.deepEqual(faellig("2027-Q3"), ["2027-10-11", "Sonntag"]);
  assert.deepEqual(faellig("2027-Q4"), ["2028-01-10", null]);
  assert.deepEqual(rechne("2027-Q1").fristen.map((f) => f.faellig), ["2027-04-12", "2027-07-12", "2027-10-11", "2028-01-10"]);
});

test("Anmeldung: Hinweise nach dem Tag der Rechnung", () => {
  const text = (heute: string): string => rechne("2027-Q1", { lohnsteuer: "50,00", gesamt: "50,00" }, {}, heute).hinweise.join("\n");
  assert.match(text("2027-03-31"), /noch nicht vorbei/);
  assert.doesNotMatch(text("2027-04-12"), /noch nicht vorbei|Säumniszuschlag/);
  assert.match(text("2027-04-13"), /12\.04\.2027 ist vorbei.*1 % Säumniszuschlag/);
});

test("Anmeldung: nichts zu zahlen und Kleinbetrag", () => {
  const leer = rechne("2027-Q1");
  assert.deepEqual(kz(leer), { "86": "10: 1", "42": "13: 0,00", "48": "18: 0,00", "83": "34: 0,00" });
  assert.match(leer.hinweise.join("\n"), /Auch ohne Lohnsteuer ist anzumelden/);
  const klein = rechne("2027-Q1", { lohnsteuer: "0,99", gesamt: "0,99" });
  assert.deepEqual([klein.gesamtCent, klein.zuZahlenCent], [99, 0]);
  assert.equal(rechne("2027-Q1", { lohnsteuer: "1,00", gesamt: "1,00" }).zuZahlenCent, 100);
  bricht(() => rechne("2027-Q1", {}, { anmeldungen: [] }), /Für 2027-Q1 steht nichts/);
});

test("Anmeldung: Berichtigung zeigt alle Zeilen und den Unterschied", () => {
  // neu 200,00 statt 150,00 €: noch 50,00 €
  const mehr = rechne("2027-Q1", { berichtigt: true, lohnsteuer: "200,00", gesamt: "200,00", bisherGesamt: "150,00" });
  assert.deepEqual([mehr.unterschiedCent, mehr.zuZahlenCent], [5000, 5000]);
  assert.equal(mehr.eintragungen.length, 11);
  assert.equal(kz(mehr)["10"], "9: 1");
  assert.equal(kz(mehr)["61"], "21: 0,00");
  const weniger = rechne("2027-Q1", { berichtigt: true, lohnsteuer: "120,00", gesamt: "120,00", bisherGesamt: "150,00" });
  assert.deepEqual([weniger.unterschiedCent, weniger.zuZahlenCent], [-3000, 0]);
  assert.match(weniger.hinweise.join("\n"), /30,00 € weniger/);
  bricht(() => rechne("2027-Q1", { berichtigt: true }), /bisherGesamt/);
  bricht(() => rechne("2027-Q1", { bisherGesamt: "1,00" }), /gibt es nur mit „berichtigt“/);
});

test("Anmeldung: Beträge, die nicht stimmen können, brechen ab", () => {
  bricht(() => rechne("2027-Q1", { lohnsteuer: "100,00", gesamt: "102,00" }), /ergeben zusammen 100,00 €, „gesamt“ aus dem Lohnprogramm ist 102,00 €/);
  // 5,5 % von 100,00 € = 5,50 €, mit 1 Cent Rundung 5,51 €
  assert.equal(rechne("2027-Q1", { lohnsteuer: "100,00", solidaritaetszuschlag: "5,51", gesamt: "105,51" }).gesamtCent, 10551);
  bricht(() => rechne("2027-Q1", { lohnsteuer: "100,00", solidaritaetszuschlag: "5,52", gesamt: "105,52" }), /Soli 5,52 € ist zu hoch/);
  bricht(() => rechne("2027-Q1", { lohnsteuer: "10,00", kirchensteuerEvangelisch: "10,01", gesamt: "20,01" }), /Kirchensteuer ist höher/);
  bricht(() => rechne("2027-Q1", { arbeitnehmer: 0, lohnsteuer: "10,00", gesamt: "10,00" }), /„arbeitnehmer“ ist 0/);
  bricht(() => rechne("2027-Q1", { lohnsteuer: "-10,00", gesamt: "-10,00" }), /lohnsteuer/);
});

test("Anmeldung: nicht unterstützte Fälle und Tippfehler brechen ab", () => {
  const nein = Object.fromEntries(Object.keys(LOHNSTEUER_AUSSCHLUESSE).map((k) => [k, false]));
  for (const k of Object.keys(LOHNSTEUER_AUSSCHLUESSE)) {
    bricht(() => rechne("2027-Q1", {}, { ausschluss: { ...nein, [k]: true } }), new RegExp(`„${k}“.*nicht unterstützt`));
    bricht(() => rechne("2027-Q1", {}, { ausschluss: { ...nein, [k]: undefined } }), new RegExp(k));
  }
  bricht(() => rechne("2027-Q1", {}, { lohnsteur: "1,00" }), /lohnsteur/);
  bricht(() => rechne("2025-Q1"), /2025/);
  bricht(() => rechne("2028-Q1"), /2028/);
  bricht(() => rechne("2027-Q5"), /kein Zeitraum/);
  bricht(() => rechne("2027-Q1", {}, { anmeldungen: [{ zeitraum: "2027-Q1", ...NULL }, { zeitraum: "2027-Q1", ...NULL }] }), /Mehrere Einträge für 2027-Q1/);
  bricht(() => rechne("2027-Q1", {}, { betriebSeit: "2028-01-01" }), /liegt nach 2027/);
});
