import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ANLAGE_N_AUSSCHLUESSE, ANLAGE_R_AUSSCHLUESSE, type AnlageN, type AnlageR, EST_AUSSCHLUESSE, type Einkommensteuer, berechneAnlageN, berechneAnlageR, berechneEinkommensteuer, leseAnlageN, leseAnlageR, leseEinkommensteuer,
} from "../src/index.ts";
import { altersentlastung } from "../src/einkommensteuer/altersentlastung.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { KLEIN, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const HEUTE = "2027-01-15";
const nein = (fragen: object): Felder => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");

// --- Anlage R ---

const rente = (rest: Felder = {}): Felder => ({ name: "Altersrente", art: "gesetzlich", beginn: "2015-07-01", rentenbetrag: "24000,00", anpassungsbetrag: "6000,00", vorhergehende: null, ...rest });
const OHNE_VORSORGE = { kranken: "0,00", pflege: "0,00", erstattet: "0,00", zuschuss: "0,00" };
const rDatei = (jahr: number, renten: Felder[], rest: Felder = {}): string =>
  JSON.stringify({ format: "steuern-anlage-r/1", jahr, name: "Ada", ausschluss: nein(ANLAGE_R_AUSSCHLUESSE), renten, werbungskosten: "0,00", vorsorge: OHNE_VORSORGE, ...rest });
const anlageR = (jahr: number, renten: Felder[], rest: Felder = {}): AnlageR => berechneAnlageR(leseAnlageR(rDatei(jahr, renten, rest)));
const teil = (jahr: number, r: Felder): number | undefined => anlageR(jahr, [rente(r)]).renten[0]?.steuerpflichtigCent;

test("Rente: steuerpflichtig ist der Prozentsatz ohne Erhöhungen, dazu jede Erhöhung voll", () => {
  const r = anlageR(2025, [rente()]);
  // 70 %: (24.000 - 6.000) × 70 % + 6.000 = 18.600, minus 102
  assert.deepEqual([r.renten[0]?.anteil, r.steuerpflichtigCent, r.renten[0]?.steuerfreiCent, r.einkuenfteCent], [70, 1860000, 540000, 1849800]);
  // Die Zahlen aus dem Beispiel des BMF (Schreiben vom 19.08.2013, Rz. 234, Beginn Mai 2010, 60 %), in ein Jahr mit Wissen übertragen
  const mai2010 = (rentenbetrag: string, anpassungsbetrag: string) => teil(2025, { beginn: "2010-05-01", rentenbetrag, anpassungsbetrag });
  assert.equal(mai2010("13500,00", "120,00"), 814800);
  assert.equal(mai2010("12070,00", "206,00"), 732440);
});

test("Rente: im Jahr des Beginns und im Jahr danach gibt es noch keinen festen Freibetrag", () => {
  // 2025: 83,5 % von 9.000 = 7.515. 2024: 83 % von 20.000 = 16.600
  assert.equal(teil(2025, { beginn: "2025-12-31", rentenbetrag: "9000,00", anpassungsbetrag: "0,00" }), 751500);
  assert.equal(teil(2025, { beginn: "2024-01-01", rentenbetrag: "20000,00", anpassungsbetrag: "0,00" }), 1660000);
  // 2026: 84 % von 10.000
  assert.equal(teil(2026, { beginn: "2026-01-01", rentenbetrag: "10000,00", anpassungsbetrag: "0,00" }), 840000);
  bricht(() => anlageR(2025, [rente({ beginn: "2024-01-01", anpassungsbetrag: "100,00" })]), /erst ab 2026/);
  bricht(() => anlageR(2026, [rente({ beginn: "2024-01-01", anpassungsbetrag: "0,00" })]), /„anpassungsbetrag“ ist 0,00/);
  bricht(() => anlageR(2025, [rente({ beginn: "2026-01-01" })]), /beginnt erst nach 2025/);
  bricht(() => anlageR(2025, [rente({ anpassungsbetrag: "24000,00" })]), /muss kleiner sein/);
  // Andere Träger erhöhen nicht jedes Jahr. Dann reicht ein Hinweis.
  assert.match(anlageR(2026, [rente({ art: "versorgungswerk", beginn: "2024-01-01", anpassungsbetrag: "0,00" })]).hinweise.join(), /Ist die Rente seit dem Jahr nach dem Beginn gestiegen/);
});

test("Rente: Beginn vor 2005 zählt wie 2005", () => {
  // 50 % von 12.000 + 8.000 = 14.000, wie im Alterseinkünfte-Rechner des Bayerischen Landesamts für Steuern
  assert.equal(teil(2025, { beginn: "1998-03-01", rentenbetrag: "20000,00", anpassungsbetrag: "8000,00" }), 1400000);
  assert.equal(teil(2025, { beginn: "2004-12-31", rentenbetrag: "20000,00", anpassungsbetrag: "8000,00" }), 1400000);
  assert.equal(teil(2025, { beginn: "2006-01-01", rentenbetrag: "20000,00", anpassungsbetrag: "8000,00" }), 1424000); // 52 %
});

test("Rente nach einer früheren Rente: Der Beginn wird um deren Laufzeit vorverlegt", () => {
  // BMF, Rz. 226: erste Rente Oktober 2003 bis Dezember 2006 = 3 Jahre 3 Monate, Altersrente ab Februar 2013, zählt wie November 2009: 58 %
  const folge = { beginn: "2013-02-01", rentenbetrag: "22000,00", anpassungsbetrag: "1,00", vorhergehende: { beginn: "2003-10-01", ende: "2006-12-31" } };
  const r = anlageR(2025, [rente(folge)]).renten[0];
  assert.deepEqual([r?.massgebendesJahr, r?.anteil, r?.steuerpflichtigCent], [2009, 58, 1276042]); // 21.999 × 58 % = 12.759,42 + 1
  // Variante des Schreibens: Die frühere Rente endete vor 2005 und zählt nicht
  assert.equal(anlageR(2025, [rente({ ...folge, vorhergehende: { beginn: "2000-10-01", ende: "2004-12-31" } })]).renten[0]?.anteil, 66);
  // Nicht früher als 2005
  assert.equal(anlageR(2025, [rente({ ...folge, vorhergehende: { beginn: "1999-01-01", ende: "2012-12-31" } })]).renten[0]?.anteil, 50);
  // Genau auf der Grenze: Januar 2013 minus 12 Monate ist Januar 2012, minus 13 Monate ist Dezember 2011
  const ab = (beginn: string) => anlageR(2025, [rente({ ...folge, beginn: "2013-01-01", vorhergehende: { beginn, ende: "2008-12-31" } })]).renten[0]?.massgebendesJahr;
  assert.deepEqual([ab("2008-01-01"), ab("2007-12-01")], [2012, 2011]);
  // Angefangene Monate: gleich, wenn das Jahr dasselbe bleibt, sonst Abbruch
  assert.equal(ab("2007-06-15"), 2011);
  bricht(() => ab("2007-12-15"), /nicht nur volle Monate/);
  bricht(() => anlageR(2025, [rente({ ...folge, vorhergehende: { beginn: "2010-01-01", ende: "2013-02-01" } })]), /muss vor dem Beginn dieser Rente enden/);
});

test("Rente: Werbungskosten, mehrere Renten, Felder der Anlage R", () => {
  // 102 € höchstens bis zum steuerpflichtigen Teil: 50 % von 150 = 75
  const klein = anlageR(2025, [rente({ art: "basisrente", beginn: "2004-01-01", rentenbetrag: "150,00", anpassungsbetrag: "0,00" })]);
  assert.deepEqual([klein.abzugCent, klein.einkuenfteCent], [7500, 0]);
  assert.deepEqual([["102,00", "pauschbetrag"], ["102,01", "werbungskosten"]].map(([k, a]) => anlageR(2025, [rente()], { werbungskosten: k }).abzug === a), [true, true]);
  const drei = anlageR(2025, [rente(), rente({ name: "Witwenrente", beginn: "2020-02-01" }), rente({ name: "Versorgungswerk", art: "versorgungswerk" })], { werbungskosten: "300,00" });
  // 18.600 + (18.000 × 80 % + 6.000 = 20.400) + 18.600 - 300: Der Abzug gilt für alle zusammen nur einmal
  assert.equal(drei.einkuenfteCent, 5730000);
  const felder = drei.ausfuellhilfe.map((e) => `${e.blatt}/${e.zeile}/${e.kennzahl}`);
  assert.deepEqual(felder, ["1/4/101", "1/5/102", "1/6/103", "1/4/151", "1/5/152", "1/6/153", "2/4/101", "2/5/102", "2/6/103", "1/25/800"]);
  assert.ok(anlageR(2026, [rente()]).ausfuellhilfe.every((e) => e.zeile === null));
});

test("Rente: nicht unterstützte Fälle und fehlende Angaben brechen ab", () => {
  for (const frage of Object.keys(ANLAGE_R_AUSSCHLUESSE)) bricht(() => anlageR(2025, [rente()], { ausschluss: { ...nein(ANLAGE_R_AUSSCHLUESSE), [frage]: true } }), new RegExp(`„${frage}“`));
  bricht(() => anlageR(2025, []), /Es fehlt eine Rente/);
  bricht(() => anlageR(2025, [rente(), rente()]), /denselben Namen/);
  bricht(() => anlageR(2025, [rente({ art: "privat" })]), /art/);
  bricht(() => anlageR(2025, [rente({ vorhergehende: undefined })]), /„vorhergehende“ fehlt/);
  bricht(() => anlageR(2027, [rente()]), /2027 wird nicht unterstützt/);
});

// --- Altersentlastungsbetrag ---

test("Altersentlastungsbetrag: Jahr, Satz und Höchstbetrag nach dem Geburtstag", () => {
  const ae = (geboren: string, jahr: number, lohn: number, uebrige: number) => altersentlastung("Ada", geboren, jahr, lohn * 100, uebrige * 100);
  // H 24a EStH: 13,2 % von 8.000 = 1.056, höchstens 627
  assert.equal(ae("1960-06-15", 2025, 8000, 0)?.betragCent, 62700);
  // Am 1. Januar 1961 Geborene vollenden das 64. Lebensjahr am 31.12.2024, am 2. Januar Geborene erst 2025
  assert.equal(ae("1961-01-01", 2025, 1000, 0)?.jahr, 2025);
  assert.equal(ae("1961-01-02", 2025, 1000, 0), null);
  assert.equal(ae("1961-01-02", 2026, 1000, 0)?.jahr, 2026);
  // Merkblatt-Beispiel: geboren am 26.07.1956, also 2021 mit 15,2 % und höchstens 722
  assert.deepEqual([ae("1956-07-26", 2026, 1000, 0)?.satz, ae("1956-07-26", 2026, 100000, 0)?.betragCent], [15.2, 72200]);
  // Vor 2005 zählt wie 2005: 40 %, höchstens 1.900
  assert.deepEqual([ae("1935-01-01", 2025, 4750, 0)?.betragCent, ae("1935-01-01", 2025, 4751, 0)?.betragCent], [190000, 190000]);
  // Auf volle Euro aufgerundet: 13,2 % von 1.001 = 132,132. Genau aufgehend: 13,2 % von 1.000 = 132
  assert.deepEqual([ae("1960-06-15", 2025, 1001, 0)?.betragCent, ae("1960-06-15", 2025, 1000, 0)?.betragCent], [13300, 13200]);
  // Ein Verlust mindert die Grundlage nicht unter den Lohn
  assert.equal(ae("1960-06-15", 2025, 1000, -5000)?.betragCent, 13200);
  assert.equal(ae("1960-06-15", 2025, 1000, 500)?.betragCent, 19800);
  assert.equal(altersentlastung("Ada", null, 2025, 100000, 0), null);
});

test("Tabellen: gleichmäßige Stufen wie im Gesetz", () => {
  for (const jahr of [2025, 2026]) {
    const w = ladeWissen("rente", jahr);
    for (let j = 2006; j <= jahr; j++) {
      const [anteilVorher = 0, anteil = 0] = [j - 1, j].map((x) => w.kohorte("besteuerungsanteil", x)[0]);
      assert.equal(anteil - anteilVorher, j <= 2020 ? 2 : j <= 2022 ? 1 : 0.5, `Anteil ${j}`);
      // Bis 2020 je 1,6, dann 0,8, seit 2023 0,4 Prozentpunkte weniger. Der Höchstbetrag ist immer 47,5-mal, 75-mal und 22,5-mal der Satz.
      const [satz = 0, max] = w.kohorte("altersentlastung", j);
      assert.ok(Math.abs((w.kohorte("altersentlastung", j - 1)[0] ?? 0) - satz - (j <= 2020 ? 1.6 : j <= 2022 ? 0.8 : 0.4)) < 1e-9, `Satz ${j}`);
      assert.equal(max, Math.round(satz * 4750), `Altersentlastung ${j}`);
      assert.deepEqual(w.kohorte("versorgung", j), [satz, Math.round(satz * 7500), Math.round(satz * 2250)], `Versorgung ${j}`);
    }
  }
});

// --- Anlage N mit Pension ---

const lohn = (jahr: number, bescheinigungen: Felder[], rest: Felder = {}): string => JSON.stringify({
  ...JSON.parse(lies("familie-anlage-n-2025.json")), jahr, name: "Ada", ausschluss: nein(ANLAGE_N_AUSSCHLUESSE), arbeitswege: [], homeoffice: { tageOhneBetrieb: 0, tageOhneAnderenArbeitsplatz: 0 },
  lohnsteuerbescheinigungen: bescheinigungen.map((b, i) => ({ arbeitgeber: `Test ${i + 1}`, steuerklasse: i === 0 ? 1 : 6, lohnsteuer: "0,00", solidaritaetszuschlag: "0,00", kirchensteuer: "0,00", lohnersatz: "0,00", fahrtkostenSteuerfrei: "0,00", fahrtkostenPauschal: "0,00", ...b })), ...rest,
});
const pension = (betrag: string, bemessungsgrundlage: string, jahr: number, rest: Felder = {}): Felder => ({ bruttoarbeitslohn: betrag, versorgung: { betrag, bemessungsgrundlage, jahr, ...rest } });
const anlageN = (jahr: number, b: Felder[], rest: Felder = {}): AnlageN => berechneAnlageN(leseAnlageN(lohn(jahr, b, rest)));

test("Pension: Freibetrag, Zuschlag und eigener Pauschbetrag", () => {
  const n = anlageN(2026, [pension("24000,00", "21600,00", 2021)]);
  // 15,2 % von 21.600 = 3.284, höchstens 1.140. Zuschlag 342. 24.000 - 1.140 - 342 - 102
  assert.deepEqual([n.versorgung?.freibetragCent, n.versorgung?.zuschlagCent, n.einkuenfteCent, n.pauschbetragCent, n.aktivlohnCent], [114000, 34200, 2241600, 0, 0]);
  // Mit Lohn daneben gilt dafür der Arbeitnehmer-Pauschbetrag: + 10.000 - 1.230
  assert.equal(anlageN(2026, [{ bruttoarbeitslohn: "10000,00" }, pension("24000,00", "21600,00", 2021)]).einkuenfteCent, 3118600);
  // Aufrunden: 36,8 % von 7.001 = 2.576,37 wird 2.577 (bis 2.760). Zuschlag 828
  assert.equal(anlageN(2025, [pension("9000,00", "7001,00", 2007)]).versorgung?.freibetragCent, 257700);
  // Beginn vor 2005 wie 2005: 40 %, höchstens 3.000, Zuschlag 900
  assert.deepEqual([anlageN(2025, [pension("9000,00", "9000,00", 1999)]).versorgung].map((v) => [v?.freibetragCent, v?.zuschlagCent])[0], [300000, 90000]);
});

test("Pension: kleine Beträge, Teil des Jahres, eigene Werbungskosten", () => {
  // 40 % von 1.000 = 400, Zuschlag höchstens 1.000 - 400 = 600. Es bleibt 0, auch der Pauschbetrag
  const klein = anlageN(2025, [pension("1000,00", "1000,00", 2005)]);
  assert.deepEqual([klein.versorgung?.freibetragCent, klein.versorgung?.zuschlagCent, klein.versorgung?.abzugCent, klein.einkuenfteCent], [40000, 60000, 0, 0]);
  // BMF, Rz. 183: 14.400 × 36,8 % = 5.300, höchstens 2.760, acht Monate: 1.840. Zuschlag 828 × 8/12 = 552
  const acht = anlageN(2025, [pension("9600,00", "14400,00", 2007, { ersterMonat: 5, letzterMonat: 12 })]);
  assert.deepEqual([acht.versorgung?.freibetragCent, acht.versorgung?.zuschlagCent, acht.einkuenfteCent], [184000, 55200, 710600]);
  assert.equal(anlageN(2025, [pension("9600,00", "14400,00", 2007)], { versorgungWerbungskosten: "150,00" }).versorgung?.abzugCent, 15000);
  bricht(() => anlageN(2025, [{ bruttoarbeitslohn: "10000,00" }], { versorgungWerbungskosten: "150,00" }), /nur mit „versorgung“/);
});

test("Gewerkschaft im Ruhestand: bis 2025 im Pauschbetrag, ab 2026 zusätzlich (§ 9a Satz 3 EStG)", () => {
  const r = (jahr: number, werbungskosten: string, gewerkschaft: string) => anlageR(jahr, [rente()], { werbungskosten, gewerkschaft }).abzugCent;
  const n = (jahr: number, versorgungWerbungskosten: string, versorgungGewerkschaft: string) => anlageN(jahr, [pension("9000,00", "9000,00", 2010)], { versorgungWerbungskosten, versorgungGewerkschaft }).versorgung?.abzugCent;
  for (const abzug of [r, n]) {
    // 2025: 90 < 102. 60 + 90 = 150. 2026: 102 + 90 = 192, auch bei 60 € anderen Kosten. Ab 102,01 € zählen die Kosten
    assert.deepEqual([abzug(2025, "0,00", "90,00"), abzug(2025, "60,00", "90,00")], [10200, 15000]);
    assert.deepEqual([abzug(2026, "0,00", "90,00"), abzug(2026, "60,00", "90,00"), abzug(2026, "102,01", "90,00")], [19200, 19200, 19201]);
  }
  // Ohne Job gibt es keine Kosten für einen Job
  bricht(() => anlageN(2026, [pension("9000,00", "9000,00", 2010)], { gewerkschaft: "90,00" }), /„versorgungGewerkschaft“/);
});

test("Mehrere Pensionen: höchstens der Betrag für den ersten Beginn (BMF, Rz. 179)", () => {
  // 33,6 % von 4.800 = 1.613 und 35,2 % von 3.000 = 1.056, zusammen höchstens 2.640. Zuschlag 756 + 792, höchstens 792
  const v = anlageN(2025, [pension("4800,00", "4800,00", 2009), pension("3000,00", "3000,00", 2008)]);
  assert.deepEqual([v.versorgung?.freibetragCent, v.versorgung?.zuschlagCent, v.einkuenfteCent], [264000, 79200, 426600]); // 7.800 - 2.640 - 792 - 102
  const felder = v.ausfuellhilfe.filter((e) => e.schluessel.startsWith("versorgung")).map((e) => `${e.zeile}/${e.kennzahl}`);
  assert.deepEqual(felder, ["11/200", "12/201", "13/206", "11/210", "12/211", "13/216"]);
});

test("Mehrere Pensionen, nicht alle das ganze Jahr: gekürzt wird nur um Monate ganz ohne Zahlung (BMF, Rz. 176)", () => {
  const zwei = (a: Felder, b: Felder) => anlageN(2025, [pension("4000,00", "4800,00", 2009, a), pension("1500,00", "3000,00", 2008, b)]);
  const werte = (n: AnlageN) => [n.versorgung?.freibetragCent, n.versorgung?.zuschlagCent, n.einkuenfteCent];
  // Eine das ganze Jahr: keine Kürzung. 5.500 - 2.640 - 792 - 102
  assert.deepEqual(werte(zwei({}, { ersterMonat: 7, letzterMonat: 12 })), [264000, 79200, 196600]);
  // März bis August und August bis Dezember: 10 Monate. 2.640 × 10/12 = 2.200, 792 × 10/12 = 660. 5.500 - 2.200 - 660 - 102
  assert.deepEqual(werte(zwei({ ersterMonat: 3, letzterMonat: 8 }, { ersterMonat: 8, letzterMonat: 12 })), [220000, 66000, 253800]);
  // Ohne gemeinsamen Monat kann es dieselbe Pension von einer neuen Zahlstelle sein
  bricht(() => zwei({ ersterMonat: 1, letzterMonat: 7 }, { ersterMonat: 8, letzterMonat: 12 }), /endete, bevor die andere begann/);
  bricht(() => zwei({ ersterMonat: 8, letzterMonat: 12 }, { ersterMonat: 1, letzterMonat: 7 }), /endete, bevor die andere begann/);
});

test("Pension: unpassende Angaben brechen ab", () => {
  bricht(() => anlageN(2025, [{ ...pension("5000,00", "5000,00", 2010), bruttoarbeitslohn: "4000,00" }]), /höher als der Bruttoarbeitslohn/);
  bricht(() => anlageN(2025, [pension("5000,00", "5000,00", 2010, { ersterMonat: 3 })]), /gehören zusammen/);
  bricht(() => anlageN(2025, [pension("5000,00", "5000,00", 2010, { ersterMonat: 5, letzterMonat: 2 })]), /liegt vor/);
  bricht(() => anlageN(2025, [pension("5000,00", "5000,00", 2025)]), /begann erst 2025/);
  bricht(() => anlageN(2025, [pension("5000,00", "5000,00", 2026)]), /jahr/);
  bricht(() => anlageN(2025, [pension("5000,00", "5000,00", 2010)], { ausschluss: { ...nein(ANLAGE_N_AUSSCHLUESSE), versorgungsbezuege: true } }), /Nr. 9 oder 32/);
});

// --- Einkommensteuer ---

const ALTER = { arbeitnehmeranteil: "0,00", arbeitgeberanteil: "0,00", gesetzlicheRente: "0,00", versorgungswerk: "0,00", basisrente: "0,00" };
const GESETZLICH = { art: "gesetzlich", beitraege: "0,00", erstattet: "0,00", zuschuss: "0,00", krankengeld: false, wahlleistungen: "0,00" };
const person = (name: string, geboren: string | null, anlagen: Felder, rest: Felder = {}): Felder => ({
  name, ...(geboren === null ? {} : { geboren }), kirchensteuerpflichtig: false, anlagen: { betrieb: null, lohn: false, kapital: false, krypto: false, vermietung: [], ...anlagen }, lohnersatz: "0,00",
  altersvorsorge: ALTER, krankenversicherung: GESETZLICH, pflegeversicherung: { beitraege: "0,00", erstattet: "0,00", zuschuss: "0,00" }, krankheitskostenAnspruch: true,
  weitereVorsorge: { arbeitslosigkeit: "0,00", erwerbsunfaehigkeit: "0,00", unfallHaftpflichtRisikoleben: "0,00" }, behinderung: null, hinterbliebenenPauschbetrag: false, gewerbesteuer: null, ...rest,
});
const est = (jahr: number, personen: Felder[], anlagen: string[], rest: Felder = {}): Einkommensteuer => berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify({
  format: "steuern-einkommensteuer/1", jahr, ausschluss: nein(EST_AUSSCHLUESSE), veranlagung: personen.length === 2 ? "zusammen" : "einzeln", personen, kinder: [],
  spenden: "0,00", kirchensteuer: { gezahlt: "0,00", erstattet: "0,00" }, belastungen: [], pflege: [], haushalt: { minijob: "0,00", dienste: "0,00", handwerker: "0,00" },
  vorauszahlungen: { einkommensteuer: "0,00", solidaritaetszuschlag: "0,00" }, ...rest,
})), anlagen, HEUTE);
const praxis = (jahr: number, gewinn: string, name = "Praxis (erfunden)"): string =>
  datei(jahr, { ...KLEIN, name, rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "befreit" }, [einnahme("steuerfrei-ohne-vorsteuer", `${jahr}-05-05`, { netto: gewinn })]);
const PRAXIS = { betrieb: "Praxis (erfunden)" };
const fuer = (name: string, text: string): string => JSON.stringify({ ...JSON.parse(text), name });
const kasse = (kranken: string, pflege = "0,00"): Felder => ({ vorsorge: { ...OHNE_VORSORGE, kranken, pflege } });

test("Einkommensteuer mit Rente wie im amtlichen Alterseinkünfte-Rechner", () => {
  // Am 01. und 02.01.2027 mit erfundenen Zahlen auf steuerberechnung.bayern.de (Bayerisches Landesamt für Steuern) gerechnet.
  // 2025: Rente 18.498, Praxis 4.000, Altersentlastung 24 % davon = 960, Vorsorge 2.900, Pauschbetrag 36
  const eine = est(2025, [person("Ada", "1950-03-10", { ...PRAXIS, rente: true })], [rDatei(2025, [rente()], kasse("2400,00", "500,00")), praxis(2025, "4000,00")]);
  assert.deepEqual([eine.summeEinkuenfteCent, eine.altersentlastungCent, eine.gesamtbetragCent, eine.zuVersteuernCent, eine.einkommensteuerCent], [2249800, 96000, 2153800, 1860200, 129500]);

  // Paar, nur eine Rente: (27.000 × 80 % + 3.000) - 102 = 24.498, Lohn 40.000 - 1.230 = 38.770, Vorsorge 9.000, 72
  const arbeitnehmerin = person("Bo", "1970-01-01", { lohn: true }, { krankenversicherung: { ...GESETZLICH, art: "arbeitnehmer", beitraege: "5000,00" }, pflegeversicherung: { beitraege: "1000,00", erstattet: "0,00", zuschuss: "0,00" } });
  const paar = est(2025, [person("Ada", "1954-05-05", { rente: true }), arbeitnehmerin], [
    rDatei(2025, [rente({ beginn: "2020-09-01", rentenbetrag: "30000,00", anpassungsbetrag: "3000,00" })], kasse("2500,00", "500,00")), fuer("Bo", lohn(2025, [{ bruttoarbeitslohn: "40000,00" }])),
  ]);
  assert.deepEqual([paar.personen.map((p) => p.renteCent), paar.altersentlastungCent, paar.zuVersteuernCent, paar.einkommensteuerCent], [[2449800, null], 0, 5419600, 698800]);

  // 2026: Rente (13.800 × 82 % + 1.200) - 102 = 12.414, Pension 22.416, Lohn 8.770, Altersentlastung 722, Vorsorge 4.000, 36
  const alles = est(2026, [person("Ada", "1956-04-04", { rente: true, lohn: true }, { aktivrente: false })], [
    rDatei(2026, [rente({ beginn: "2022-01-01", rentenbetrag: "15000,00", anpassungsbetrag: "1200,00" })], kasse("3500,00", "500,00")), lohn(2026, [{ bruttoarbeitslohn: "10000,00" }, pension("24000,00", "21600,00", 2021)]),
  ]);
  assert.deepEqual([alles.altersentlastungCent, alles.gesamtbetragCent, alles.zuVersteuernCent, alles.einkommensteuerCent], [72200, 4287800, 3884200, 684500]);

  // 2026, beide über 64, mit verschiedenen Sätzen: 12,8 % von 6.000, höchstens 608, und 32 % von 3.000 = 960
  const beide = est(2026, [person("Ada", "1961-02-02", { ...PRAXIS, rente: true }), person("Bo", "1945-06-06", { betrieb: "Zweite (erfunden)", lohn: true }, { aktivrente: false })], [
    rDatei(2026, [rente({ beginn: "2026-01-01", rentenbetrag: "18000,00", anpassungsbetrag: "0,00" })], kasse("4500,00", "500,00")), praxis(2026, "6000,00"), praxis(2026, "3000,00", "Zweite (erfunden)"),
    fuer("Bo", lohn(2026, [pension("30000,00", "24000,00", 2010)])),
  ]);
  assert.deepEqual([beide.summeEinkuenfteCent, beide.altersentlastung.map((x) => x.betragCent), beide.zuVersteuernCent, beide.einkommensteuerCent], [5079600, [60800, 96000], 4415600, 418400]);

  // Rente seit vor 2005: 14.000 - 102 - 2.000 - 36 = 11.862, unter dem Grundfreibetrag
  const alt = est(2025, [person("Ada", "1936-02-02", { rente: true })], [rDatei(2025, [rente({ beginn: "1998-03-01", rentenbetrag: "20000,00", anpassungsbetrag: "8000,00" })], kasse("1700,00", "300,00"))]);
  assert.deepEqual([alt.zuVersteuernCent, alt.einkommensteuerCent], [1186200, 0]);

  // 2025, Pension nur acht Monate: 14.000 - 660 - 198 - 102 = 13.040, dazu 5.000, Altersentlastung 627
  const monate = est(2025, [person("Ada", "1960-04-04", { ...PRAXIS, lohn: true })], [praxis(2025, "5000,00"), lohn(2025, [pension("14000,00", "21000,00", 2025, { ersterMonat: 5, letzterMonat: 12 })])]);
  assert.deepEqual([monate.zuVersteuernCent, monate.einkommensteuerCent], [1737700, 99900]);
});

test("Ausgleich für kleine Nebeneinkünfte: Altersentlastung mindert ihn (§ 46 Abs. 3 EStG, § 70 EStDV)", () => {
  const mit = (geboren: string | null, gewinn: string, brutto: string) => est(2025, [person("Ada", geboren, { ...PRAXIS, lohn: true })], [praxis(2025, gewinn), lohn(2025, [{ bruttoarbeitslohn: brutto }])]).haerteausgleichCent;
  assert.deepEqual([mit(null, "400,00", "3000,00"), mit(null, "500,00", "3000,00")], [40000, 32000]);
  // 13,2 % von 3.400 = 449, davon auf den Lohn 396: 53 mindern. 400 - 53 = 347
  assert.equal(mit("1960-06-15", "400,00", "3000,00"), 34700);
  // 13,2 % von 3.500 = 462, minus 396 = 66. 500 - 66 = 434, 820 - 434 = 386
  assert.equal(mit("1960-06-15", "500,00", "3000,00"), 38600);
  // Der Höchstbetrag ist schon mit dem Lohn erreicht: nichts mindert
  assert.equal(mit("1960-06-15", "400,00", "30000,00"), 40000);
  // Eine Rente neben dem Lohn zählt als Nebeneinkunft
  const r = est(2025, [person("Ada", "1970-01-01", { rente: true, lohn: true })], [rDatei(2025, [rente({ art: "basisrente", beginn: "2025-01-01", rentenbetrag: "600,00", anpassungsbetrag: "0,00" })]), lohn(2025, [{ bruttoarbeitslohn: "30000,00" }])]);
  assert.deepEqual([r.personen[0]?.renteCent, r.haerteausgleichCent, r.freiwilligBis], [39900, 39900, null]); // 501 - 102
});

test("Kranken- und Pflegeversicherung aus der Rente", () => {
  const pflege = { beitraege: "0,00", erstattet: "0,00", zuschuss: "0,00" };
  const mit = (vorsorge: Felder, p: Felder = {}) => est(2025, [person("Ada", "1950-03-10", { rente: true }, p)], [rDatei(2025, [rente()], { vorsorge: { ...OHNE_VORSORGE, ...vorsorge } })]);
  const felder = (e: Einkommensteuer): Record<string, string> => Object.fromEntries(e.eintragungen.filter((x) => x.formular === "Anlage Vorsorgeaufwand").map((x) => [`${x.zeile}/${x.kennzahl}`, x.eingabe]));
  // Einbehalten: voll abziehbar, keine Kürzung um 4 %. 2.040,50 wird 2.041, 860,10 wird 861, Erstattung 99,90 wird 99
  const pflichtversichert = mit({ kranken: "2040,50", pflege: "860,10", erstattet: "99,90" });
  assert.equal(pflichtversichert.sonstigeVorsorge.basisCent, 280300);
  assert.deepEqual(felder(pflichtversichert), { "16/326": "2041", "18/329": "861", "19/330": "99" });
  // Freiwillig gesetzlich: zahlt selbst 4.000 + 900, Zuschuss der Rentenversicherung 1.900,70
  const freiwillig = mit({ zuschuss: "1900,70" }, { krankenversicherung: { ...GESETZLICH, beitraege: "4000,00" }, pflegeversicherung: { ...pflege, beitraege: "900,00" } });
  assert.equal(freiwillig.sonstigeVorsorge.abziehbarCent, 300000);
  assert.deepEqual(felder(freiwillig), { "16/326": "4000", "18/329": "900", "21/332": "1900" });
  const privat = mit({ zuschuss: "1900,00" }, { krankenversicherung: { art: "privat", beitraege: "5000,00", erstattet: "0,00", zuschuss: "0,00", wahlleistungen: "0,00" } });
  assert.deepEqual(felder(privat), { "23/350": "5000", "26/353": "1900" });

  bricht(() => mit({ kranken: "100,00" }, { krankheitskostenAnspruch: false }), /„krankheitskostenAnspruch“ true/);
  bricht(() => mit({ zuschuss: "100,00" }), /höher als die Beiträge/);
  bricht(() => mit({ kranken: "100,00", erstattet: "200,00" }), /höher als die Beiträge/);
  bricht(() => mit({ kranken: "100,00" }, { krankenversicherung: { art: "privat", beitraege: "5000,00", erstattet: "0,00", zuschuss: "0,00", wahlleistungen: "0,00" } }), /steht aber auf „privat“/);
  bricht(() => mit({ zuschuss: "100,00" }, { krankenversicherung: { ...GESETZLICH, beitraege: "4000,00", krankengeld: true } }), /keinen Anspruch auf Krankengeld/);
});

test("Kapitalerträge zählen nur im normalen Tarif zur Altersentlastung", () => {
  const kap = { ...JSON.parse(lies("anlage-kap-2026.json")), name: "Ada" };
  const e = est(2026, [person("Ada", "1950-03-10", { rente: true, kapital: true })], [rDatei(2026, [rente({ rentenbetrag: "12000,00", anpassungsbetrag: "3000,00" })]), JSON.stringify(kap)]);
  // Nur Rente und Kapital: im Tarif 24 % der Erträge, höchstens 1.140
  const ertraege = e.summeEinkuenfteCent - (e.personen[0]?.renteCent ?? 0);
  assert.equal(e.kapital?.besteuerung, "tarif");
  assert.ok(ertraege > 0);
  assert.equal(e.altersentlastungCent, Math.min(Math.ceil((ertraege * 24) / 10000) * 100, 114000));
  const viel = est(2026, [person("Ada", "1950-03-10", { ...PRAXIS, rente: true, kapital: true })], [rDatei(2026, [rente()]), praxis(2026, "90000,00"), JSON.stringify(kap)]);
  assert.deepEqual([viel.kapital?.besteuerung, viel.altersentlastung[0]?.grundlageCent], ["abgeltung", 9000000]);
});

test("Beispiel: Paar mit einer Rente, Betriebsrente, Lohn und Miete", () => {
  const e = berechneEinkommensteuer(leseEinkommensteuer(lies("rente-einkommensteuer-2025.json")), ["anlage-r-2025.json", "rente-betriebsrente-2025.json", "rente-lohn-2025.json", "vermietung-2025.json"].map(lies), HEUTE);
  // Von Hand gerechnet in beispiel/README.md. Der amtliche Alterseinkünfte-Rechner nennt dieselben Werte.
  assert.deepEqual([e.summeEinkuenfteCent, e.altersentlastungCent, e.zuVersteuernCent, e.einkommensteuerCent], [6007700, 11700, 4879300, 553400]);
});

test("Einkommensteuer: Hinweis zur Pflicht, fehlende Angaben und Aktivrente", () => {
  const nurRente = (rentenbetrag: string) => est(2025, [person("Ada", "1950-03-10", { rente: true })], [rDatei(2025, [rente({ beginn: "2025-01-01", rentenbetrag, anpassungsbetrag: "0,00" })])]).hinweise[0] ?? "";
  // Grundfreibetrag 12.096: 83,5 % von 14.608,39 = 12.198,01 - 102 = 12.096,01, abgerundet 12.096. 14.610 × 83,5 % - 102 = 12.097,35
  assert.match(nurRente("14608,39"), /folgt keine Pflicht/);
  assert.match(nurRente("14610,00"), /Die Erklärung ist Pflicht: Der Gesamtbetrag der Einkünfte liegt mit 12\.097,00/);

  const ada = (geboren: string | null, anlagen: Felder, rest: Felder = {}) => [person("Ada", geboren, anlagen, rest)];
  bricht(() => est(2025, ada(null, { rente: true }), [rDatei(2025, [rente()])]), /fehlt „geboren“/);
  bricht(() => est(2025, ada(null, { lohn: true }), [lohn(2025, [pension("5000,00", "5000,00", 2010)])]), /fehlt „geboren“/);
  bricht(() => est(2025, ada("1950-03-10", { rente: true }), []), /Es fehlt die Datei zur Anlage R/);
  bricht(() => est(2025, ada("1950-03-10", {}), [rDatei(2025, [rente()])]), /gehören zu keiner Person/);
  bricht(() => est(2026, ada("1950-03-10", { rente: true }), [rDatei(2025, [rente()])]), /für 2025/);
  // Aktivrente: ab 2026 für alle, die in dem Jahr mindestens 66 werden und Lohn haben
  const arbeitet = (jahr: number, geboren: string, rest: Felder = {}) => est(jahr, ada(geboren, { lohn: true }, rest), [lohn(jahr, [{ bruttoarbeitslohn: "20000,00" }])]);
  bricht(() => arbeitet(2026, "1960-12-31"), /„aktivrente“/);
  bricht(() => arbeitet(2026, "1960-12-31", { aktivrente: true }), /§ 3 Nr\. 21 EStG/);
  assert.equal(arbeitet(2026, "1960-12-31", { aktivrente: false }).personen[0]?.lohnCent, 1877000);
  // Nur Pension: keine Frage. Mit Job daneben oder Beiträgen zur Rentenversicherung schon
  const pensioniert = (rest: Felder, mehr: Felder[] = []) => est(2026, ada("1950-03-10", { lohn: true }, rest), [lohn(2026, [pension("20000,00", "20000,00", 2015), ...mehr])]);
  assert.equal(pensioniert({}).personen[0]?.lohnCent, pensioniert({ aktivrente: false }).personen[0]?.lohnCent);
  bricht(() => pensioniert({}, [{ bruttoarbeitslohn: "5000,00" }]), /„aktivrente“ fehlt/);
  bricht(() => pensioniert({}, [{ bruttoarbeitslohn: "0,00" }]), /„aktivrente“ fehlt/);
  bricht(() => pensioniert({ altersvorsorge: { ...ALTER, arbeitgeberanteil: "465,00" } }), /„aktivrente“ fehlt/);
  // Am 01.01.1961 Geborene werden erst 2027 66. 64 wurden sie am 31.12.2024, also Stufe 2025: höchstens 627
  assert.equal(arbeitet(2026, "1961-01-01").altersentlastungCent, 62700);
  assert.equal(arbeitet(2025, "1950-01-01").personen[0]?.lohnCent, 1877000);
});

test("Pension und eigene Altersvorsorge: Abbruch nur mit einem Job ohne Rentenversicherung (§ 10 Abs. 3 Satz 3 EStG)", () => {
  const mit = (altersvorsorge: Felder, job: boolean) => est(2025, [person("Ada", "1963-03-10", { lohn: true }, { altersvorsorge: { ...ALTER, ...altersvorsorge } })], [lohn(2025, [pension("20000,00", "20000,00", 2020), ...(job ? [{ bruttoarbeitslohn: "30000,00" }] : [])])]).altersvorsorge.abziehbarCent;
  assert.equal(mit({ basisrente: "1000,00" }, false), 100000);
  // Versicherter Job: 2.790 + 2.790 + 1.000 - 2.790 vom Arbeitgeber
  assert.equal(mit({ arbeitnehmeranteil: "2790,00", arbeitgeberanteil: "2790,00", basisrente: "1000,00" }, true), 379000);
  // Nur der Anteil des Arbeitgebers, z. B. bei voller Altersrente: nichts abziehbar
  assert.equal(mit({ arbeitgeberanteil: "2790,00" }, true), 0);
  bricht(() => mit({ basisrente: "1000,00" }, true), /ohne eigenen Anteil zur Rentenversicherung/);
});

test("Krankengeld neben Rente oder Pension: Hinweis bei true (BMF zu Vorsorgeaufwendungen, Rz. 108)", () => {
  const rechne = (krankengeld: boolean, anlagen: Felder, dateien: string[], beitraege = "3000,00") =>
    est(2025, [person("Ada", "1957-03-10", { lohn: true, ...anlagen }, { krankenversicherung: { ...GESETZLICH, art: "arbeitnehmer", beitraege, krankengeld } })], dateien);
  const hinweis = (e: Einkommensteuer): boolean => e.hinweise.some((h) => /^Ada: Prüf „krankengeld“/.test(h));
  const job = lohn(2025, [{ bruttoarbeitslohn: "40000,00" }]);
  const [falsch, richtig] = [true, false].map((k) => rechne(k, { rente: true }, [job, rDatei(2025, [rente()])])) as [Einkommensteuer, Einkommensteuer];
  // 4 % von 3.000 = 120 zählen sonst nicht zum Basisschutz
  assert.equal(richtig.sonstigeVorsorge.abziehbarCent - falsch.sonstigeVorsorge.abziehbarCent, 12000);
  assert.deepEqual([hinweis(falsch), hinweis(richtig)], [true, false]);
  assert.ok(hinweis(rechne(true, {}, [lohn(2025, [{ bruttoarbeitslohn: "40000,00" }, pension("9000,00", "9000,00", 2020)])])));
  assert.ok(falsch.hinweise.some((h) => /Für Beiträge aus einem Job vor dem Beginn bleibt es true/.test(h)));
  // Im Jahr des Beginns bei true und false, denn Beiträge aus dem Job davor werden gekürzt (Rz. 103 und 104)
  const trennen = (e: Einkommensteuer): boolean => hinweis(e) && e.hinweise.some((h) => /kann das Programm die Beiträge nicht trennen/.test(h));
  const neu = rDatei(2025, [rente({ beginn: "2025-07-01", rentenbetrag: "9000,00", anpassungsbetrag: "0,00" })]);
  const neuePension = pension("9000,00", "18000,00", 2025, { ersterMonat: 7, letzterMonat: 12 });
  for (const k of [true, false]) {
    assert.ok(trennen(rechne(k, { rente: true }, [job, neu])));
    assert.ok(trennen(rechne(k, {}, [lohn(2025, [{ bruttoarbeitslohn: "20000,00" }, neuePension])])));
  }
  assert.ok(!trennen(falsch));
  assert.ok(!hinweis(rechne(false, {}, [lohn(2025, [neuePension])]))); // kein Job
  // Ohne Rente, nur mit Basisrente oder ohne Beitrag gibt es nichts zu prüfen
  assert.ok(!hinweis(rechne(true, {}, [job])));
  assert.ok(!hinweis(rechne(true, { rente: true }, [job, rDatei(2025, [rente({ art: "basisrente" })])])));
  assert.ok(!hinweis(rechne(true, { rente: true }, [job, rDatei(2025, [rente()])], "0,00")));
});

test("Lohnersatz neben einer Pension: Der Arbeitnehmer-Pauschbetrag ist noch frei (§ 32b Abs. 2 Nr. 1 EStG)", () => {
  const e = est(2025, [person("Ada", "1963-03-10", { lohn: true }, { lohnersatz: "5000,00" })], [lohn(2025, [pension("20000,00", "20000,00", 2024)])]);
  assert.equal(e.personen[0]?.lohnersatzCent, 377000); // 5.000 - 1.230
});
