import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Firmenverkauf, VERKAUF_AUSSCHLUESSE, VERKAUF_AUSSCHLUESSE_HOLDING, VERKAUF_AUSSCHLUESSE_PRIVAT, berechneFirmenverkauf } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const HEUTE = "2027-01-15";
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const nein = (fragen: object): Felder => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const KOPF: Felder = { format: "steuern-firmenverkauf/1", gesellschaft: "Wolkenwerk GmbH (erfunden)", stammkapital: "25000,00", nennbetrag: "25000,00", uebergang: "2026-06-30", kaufpreis: "100000,00", verkaufskosten: "0,00", anschaffungskosten: "0,00" };
const PRIVAT: Felder = { hoechsterAnteil: "100", zusammen: false, zuVersteuern: "80000,00" };
const HOLDING: Felder = { name: "Sandkorn Holding GmbH (erfunden)", hebesatz: 400, ergebnisKoerperschaftsteuer: "0,00", ergebnisGewerbesteuer: "0,00", verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", eingebracht: "nein" };
const privatDatei = (rest: Felder = {}, p: Felder = {}, ausschluss: Felder = {}): string =>
  JSON.stringify({ ...KOPF, verkaeufer: "privat", privat: { ...PRIVAT, ...p }, ausschluss: { ...nein(VERKAUF_AUSSCHLUESSE), ...nein(VERKAUF_AUSSCHLUESSE_PRIVAT), ...ausschluss }, ...rest });
const holdingDatei = (rest: Felder = {}, h: Felder = {}, ausschluss: Felder = {}): string =>
  JSON.stringify({ ...KOPF, verkaeufer: "holding", holding: { ...HOLDING, ...h }, ausschluss: { ...nein(VERKAUF_AUSSCHLUESSE), ...nein(VERKAUF_AUSSCHLUESSE_HOLDING), ...ausschluss }, ...rest });
const privat = (rest: Felder = {}, p: Felder = {}): Firmenverkauf => berechneFirmenverkauf(privatDatei(rest, p), null, HEUTE);
const holding = (rest: Felder = {}, h: Felder = {}): Firmenverkauf => berechneFirmenverkauf(holdingDatei(rest, h), null, HEUTE);

test("Beispiel: ganze GmbH privat verkauft", () => {
  const v = berechneFirmenverkauf(lies("firmenverkauf-2026.json"), null, HEUTE);
  // 500.000 − 10.000 − 25.000 = 465.000, davon 60 % = 279.000. Über 36.100 + 9.060, also kein Freibetrag.
  assert.deepEqual([v.gewinnCent, v.privat?.steuerpflichtigerTeilCent, v.privat?.freibetragCent, v.privat?.einkuenfteCent], [46500000, 27900000, 0, 27900000]);
  // Steuer 2026: 42 % × 80.000 − 11.135,63 = 22.464. 45 % × 359.000 − 19.470,38 = 142.079. Unterschied 119.615
  assert.equal(v.privat?.einkommensteuerCent, 11961500);
  // Soli: 5,5 % × 142.079 = 7.814,34. Ohne Verkauf 11,9 % × (22.464 − 20.350) = 251,56. Unterschied 7.562,78
  assert.equal(v.privat?.solidaritaetszuschlagCent, 756278);
  assert.equal(v.bleibtCent, 36282222); // 490.000 − 127.177,78
  assert.equal(v.frist, "2027-08-02"); // 31.07.2027 ist ein Samstag
  assert.equal(v.geplant, false);
});

test("Privat: Freibetrag für 10 % der GmbH, an den Stufen", () => {
  // Teil für 10 %: 906 € Freibetrag, Grenze 3.610 €. [Gewinn, 60 %, Freibetrag, Einkünfte]
  const faelle: [string, number, number, number][] = [
    ["1000,00", 60000, 60000, 0], // Freibetrag nie höher als der Gewinn
    ["1510,00", 90600, 90600, 0],
    ["1511,67", 90700, 90600, 100],
    ["6016,67", 361000, 90600, 270400], // genau an der Grenze
    ["7000,00", 420000, 31600, 388400], // 590 über der Grenze: 906 − 590 = 316
    ["7526,67", 451600, 0, 451600], // 906 über der Grenze: nichts bleibt
    ["9000,00", 540000, 0, 540000],
  ];
  for (const [kaufpreis, teil, frei, einkuenfte] of faelle) {
    const p = privat({ nennbetrag: "2500,00", kaufpreis }, { hoechsterAnteil: "10" }).privat;
    assert.deepEqual([p?.steuerpflichtigerTeilCent, p?.freibetragCent, p?.einkuenfteCent], [teil, frei, einkuenfte], kaufpreis);
  }
});

test("Privat: das Jahr des Übergangs zählt, 2027 mit dem Tarif von 2026", () => {
  const [v2026, v2027] = [privat({ uebergang: "2026-12-31" }), privat({ uebergang: "2027-01-01" })];
  assert.deepEqual([v2026.jahr, v2026.privat?.tarifjahr, v2027.jahr, v2027.privat?.tarifjahr], [2026, 2026, 2027, 2026]);
  assert.equal(v2026.steuerCent, v2027.steuerCent);
  assert.ok(v2027.hinweise.some((h) => h.includes("Steuertarif von 2026")));
  assert.ok(!v2026.hinweise.some((h) => h.includes("Steuertarif von")));
  const titel = (v: typeof v2027) => v.quellen.map((q) => q.titel);
  assert.deepEqual(titel(v2027).slice(titel(v2026).length), ["§ 52 EStG", "§ 3 SolzG 1995", "§ 6 SolzG 1995", "Entwurf eines Einkommensteuerreformgesetzes 2027 (Bundestagsdrucksache 21/8235)"]);
  assert.equal(v2027.frist, "2028-07-31");
  // 2025 gilt der eigene Tarif: 42 % × 80.000 − 10.911,92 = 22.688, 42 % × 140.000 − 10.911,92 = 47.888
  assert.equal(privat({ uebergang: "2025-06-30" }).privat?.einkommensteuerCent, 2520000);
  bricht(() => privat({ uebergang: "2028-01-01" }), /2028 wird nicht unterstützt/);
  bricht(() => privat({ uebergang: "2024-12-31" }), /2024 wird nicht unterstützt/);
});

test("Privat: gemeinsame Steuer mit Splitting", () => {
  // 2 × (42 % × 70.000 − 11.135,63 = 18.264) = 36.528. Ohne Verkauf 80.000: je 40.000 in Zone 3.
  // z = (40.000 − 17.799) / 10.000 = 2,2201: (173,1 × 2,2201 + 2.397) × 2,2201 + 1.034,87 = 7.209 → 14.418
  const v = privat({}, { zusammen: true });
  assert.equal(v.privat?.einkommensteuerCent, 3652800 - 1441800);
  assert.equal(v.privat?.solidaritaetszuschlagCent, 0); // unter 40.700
});

test("Privat: ab 1 % in fünf Jahren, sonst Abbruch", () => {
  assert.equal(privat({ nennbetrag: "125,00" }, { hoechsterAnteil: "1" }).gewinnCent, 10000000);
  bricht(() => privat({ nennbetrag: "125,00" }, { hoechsterAnteil: "0,999999" }), /nie mindestens 1 %/);
  bricht(() => privat({}, { hoechsterAnteil: "99" }), /kleiner als der verkaufte Anteil/);
  // Ein Drittel lässt sich nur gerundet angeben.
  assert.equal(privat({ stammkapital: "30000,00", nennbetrag: "10000,00" }, { hoechsterAnteil: "33,333333" }).jahr, 2026);
});

test("Privat: Gewinn null geht, Verlust bricht ab", () => {
  assert.equal(privat({ anschaffungskosten: "100000,00" }).steuerCent, 0);
  bricht(() => privat({ anschaffungskosten: "100000,01" }), /Verlust von 0,01 €/);
});

test("Holding: 5 % des Gewinns, mit Gewerbesteuer", () => {
  const v = holding({ kaufpreis: "1000000,00", verkaufskosten: "20000,00", anschaffungskosten: "25000,00" });
  // 955.000 × 5 % = 47.750. KSt 15 % = 7.162,50 → 7.162, Soli 393,91. GewSt: 47.700 × 3,5 % = 1.669,50 → 1.669 × 400 % = 6.676
  assert.deepEqual([v.holding?.nichtAbziehbarCent, v.holding?.koerperschaftsteuerCent, v.holding?.solidaritaetszuschlagCent, v.holding?.gewerbesteuerCent], [4775000, 716200, 39391, 667600]);
  assert.equal(v.steuerCent, 1423191);
  assert.equal(v.bleibtCent, 96576809); // 980.000 − 14.231,91
  // Ausschüttung: 955.000 − 14.231,91 = 940.768,09. 25 % = 235.192,02, Soli 12.935,56
  assert.deepEqual(v.holding?.ausschuettung, { betragCent: 94076809, kapitalertragsteuerCent: 23519202, solidaritaetszuschlagCent: 1293556, auszahlungCent: 69264051 });
});

test("Holding: Verluste werden verrechnet, auch über 1 Mio. €", () => {
  const klein = holding({ kaufpreis: "1000000,00" }, { ergebnisKoerperschaftsteuer: "-10000,00", verlustvortragKoerperschaftsteuer: "100000,00", ergebnisGewerbesteuer: "20000,00" });
  // 50.000 − 10.000 = 40.000, ganz mit dem Vortrag verrechnet. Verbraucht: 10.000 + 40.000
  assert.deepEqual([klein.holding?.koerperschaftsteuerCent, klein.holding?.verbrauchterVerlustKoerperschaftsteuerCent], [0, 5000000]);
  // GewSt: 70.000 × 3,5 % = 2.450 × 4 = 9.800, ohne Verkauf 20.000 × 3,5 % = 700 × 4 = 2.800
  assert.equal(klein.holding?.gewerbesteuerCent, 700000);
  const gross = holding({ kaufpreis: "40000000,00" }, { verlustvortragKoerperschaftsteuer: "5000000,00", verlustvortragGewerbesteuer: "5000000,00" });
  // 5 % = 2.000.000. KSt: 1 Mio. + 70 % von 1 Mio. = 1,7 Mio. ab, 300.000 × 15 % = 45.000
  assert.equal(gross.holding?.koerperschaftsteuerCent, 4500000);
  // GewSt: 1 Mio. + 60 % = 1,6 Mio. ab, 400.000 × 3,5 % = 14.000 × 4 = 56.000
  assert.equal(gross.holding?.gewerbesteuerCent, 5600000);
});

test("Holding: Ein Verlust aus dem Verkauf ändert die Steuer nicht", () => {
  const v = holding({ anschaffungskosten: "150000,00" }, { ergebnisKoerperschaftsteuer: "50000,00", ergebnisGewerbesteuer: "50000,00" });
  assert.deepEqual([v.gewinnCent, v.steuerCent, v.bleibtCent, v.holding?.ausschuettung], [-5000000, 0, 10000000, null]);
});

test("Holding: Hebesatz ab 2027 mindestens 280 %", () => {
  assert.equal(holding({}, { hebesatz: 200 }).holding?.hebesatz, 200);
  bricht(() => holding({ uebergang: "2027-01-01" }, { hebesatz: 279 }), /280/);
});

const TAUSCH = JSON.parse(lies("anteilstausch-2026.json")) as Felder & { einbringung: Felder };
const tausch = (rest: Felder = {}): string => JSON.stringify({ ...TAUSCH, schritte: [], ...rest });
const AUS_TAUSCH: Felder = { eingebracht: "ja", davonEingebracht: "17500,00" };
const gesperrt = (uebergang: string, datei = tausch(), heute = HEUTE, h: Felder = {}): Firmenverkauf =>
  berechneFirmenverkauf(holdingDatei({ uebergang, nennbetrag: "17500,00" }, { ...AUS_TAUSCH, ...h }), datei, heute);

test("Sperrfrist: je volles Jahr ein Siebtel weniger, der Jahrestag zählt noch zum alten Jahr", () => {
  // Übergang 02.03.2026. 720.000 − 2.500 − 17.500 = 700.000
  const erster = gesperrt("2027-03-02").sperrfrist;
  assert.deepEqual([erster?.verletzt, erster?.abgelaufeneJahre, erster?.einbringungsgewinnCent, erster?.steuerpflichtigCent], [true, 0, 70000000, 42000000]);
  const zweiter = gesperrt("2027-03-03").sperrfrist;
  assert.deepEqual([zweiter?.abgelaufeneJahre, zweiter?.einbringungsgewinnCent, zweiter?.steuerpflichtigCent, zweiter?.jahr], [1, 60000000, 36000000, 2026]);
  // Beispiel: 45 % von 360.000 = 162.000, Soli 8.910
  assert.equal(zweiter?.beispielsteuerCent, 17091000);
});

test("Sperrfrist: nur der eingebrachte Teil, und die Steuer der Holding bleibt getrennt", () => {
  const v = gesperrt("2027-03-03", tausch(), HEUTE, { davonEingebracht: "3500,00" });
  assert.equal(v.sperrfrist?.einbringungsgewinnCent, 12000000); // ein Fünftel von 600.000
  assert.ok(v.sperrfrist?.hinweise.some((h) => h.includes("läuft die Sperrfrist weiter")));
  assert.equal(v.bleibtCent, v.kaufpreisCent - v.steuerCent);
});

test("Sperrfrist: Einbringung 2027, der Hinweis zum Tarif gilt dem Gründer", () => {
  const tarif = (v: Firmenverkauf) => [v.sperrfrist?.hinweise.filter((h) => h.includes("Steuertarif von 2026")).length, v.quellen.filter((q) => q.titel.includes("21/8235")).length];
  const neu = tausch({ einbringung: { ...TAUSCH.einbringung, vertrag: "2027-01-04", uebergang: "2027-01-04", antragGestellt: null, schlussbilanzAbgegeben: null } });
  assert.deepEqual(tarif(gesperrt("2027-03-03", neu)), [1, 1]);
  assert.deepEqual(tarif(gesperrt("2027-03-03")), [0, 0]); // Einbringung 2026
});

test("Sperrfrist vorbei: keine Steuer beim Gründer", () => {
  const alt = tausch({ einbringung: { ...TAUSCH.einbringung, vertrag: "2019-02-01", uebergang: "2019-03-01", antragGestellt: "2020-05-01", schlussbilanzAbgegeben: "2020-06-01" }, nachweise: [2020, 2021, 2022, 2023, 2024, 2025, 2026].map((j) => ({ stichtag: `${j}-03-01`, eingegangen: `${j}-04-01`, beleg: null })) });
  const s = gesperrt("2026-06-30", alt).sperrfrist;
  assert.deepEqual([s?.verletzt, s?.ende, s?.einbringungsgewinnCent], [false, "2026-03-01", 0]);
});

test("Sperrfrist: Unklares bricht ab", () => {
  const datei = (h: Felder) => holdingDatei({ uebergang: "2027-03-03", nennbetrag: "17500,00" }, h);
  bricht(() => berechneFirmenverkauf(datei({ eingebracht: "unklar" }), null, HEUTE), /Klär zuerst/);
  bricht(() => berechneFirmenverkauf(datei(AUS_TAUSCH), null, HEUTE), /Häng die Anteilstauschdatei an/);
  bricht(() => berechneFirmenverkauf(datei({}), tausch(), HEUTE), /passt nur/);
  bricht(() => berechneFirmenverkauf(datei({ ...AUS_TAUSCH, davonEingebracht: "17500,01" }), tausch(), HEUTE), /höher als die verkauften/);
  bricht(() => gesperrt("2027-03-03", tausch({ einbringung: { ...TAUSCH.einbringung, gemeinerWert: null } })), /gemeinerWert/);
  bricht(() => gesperrt("2027-03-03", tausch({ gesellschaft: "Andere GmbH (erfunden)" })), /Beide Namen müssen gleich sein/);
  bricht(() => gesperrt("2027-03-03", tausch({ schritte: [{ art: "verkauf-gesellschaft", am: "2027-03-03", nennbetrag: "3500,00" }] })), /anderen Nennbetrag/);
  bricht(() => gesperrt("2027-07-01", tausch(), "2027-06-15"), /Nachweis fehlt/); // Frist 31.05.2027 verpasst
  bricht(() => gesperrt("2027-03-03", privatDatei()), /muss die Anteilstauschdatei sein/);
  // Derselbe Verkauf darf schon drinstehen, spätere Schritte stören nicht.
  assert.equal(gesperrt("2027-03-03", tausch({ schritte: [{ art: "verkauf-gesellschaft", am: "2027-03-03", nennbetrag: "17500,00" }, { art: "verkauf-gesellschaft", am: "2029-01-01", nennbetrag: "3500,00" }] })).sperrfrist?.abgelaufeneJahre, 1);
});

test("Holding: Anteile aus der Einbringung des eigenen Betriebs brechen ab (§ 22 Abs. 1 UmwStG)", () => {
  bricht(() => berechneFirmenverkauf(holdingDatei({}, {}, { ausBetriebseinbringung: true }), null, HEUTE), /einen Betrieb.*eingebracht oder ausgegliedert.*§ 22 Abs\. 1/);
  bricht(() => berechneFirmenverkauf(holdingDatei({}, {}, { ausBetriebseinbringung: undefined }), null, HEUTE), /ausBetriebseinbringung/);
});

test("Negatives Einkommen bricht mit Grund ab, null geht", () => {
  bricht(() => privat({}, { zuVersteuern: "-0,01" }), /negativ.*Trag auch nicht "0,00" ein/);
  assert.equal(privat({}, { zuVersteuern: "0,00" }).jahr, 2026);
});

test("Nicht unterstützt: nur, was zum Verkäufer passt", () => {
  assert.ok(!holding().nichtUnterstuetzt.some((t) => /Privatvermögen|Kinderfreibeträge/.test(t)));
  assert.ok(!privat().nichtUnterstuetzt.some((t) => t.includes("Gründers")));
});

test("Jeder Ausschluss bricht ab, jede Frage ist Pflicht", () => {
  for (const frage of Object.keys({ ...VERKAUF_AUSSCHLUESSE, ...VERKAUF_AUSSCHLUESSE_PRIVAT })) bricht(() => berechneFirmenverkauf(privatDatei({}, {}, { [frage]: true }), null, HEUTE), /Nicht unterstützt/);
  for (const frage of Object.keys({ ...VERKAUF_AUSSCHLUESSE, ...VERKAUF_AUSSCHLUESSE_HOLDING })) bricht(() => berechneFirmenverkauf(holdingDatei({}, {}, { [frage]: true }), null, HEUTE), /Nicht unterstützt/);
  bricht(() => berechneFirmenverkauf(privatDatei({}, {}, { raten: undefined }), null, HEUTE), /raten/);
  bricht(() => privat({ raten: true }), /gibt es hier nicht/);
  bricht(() => privat({ nennbetrag: "25000,01" }), /höher als das Stammkapital/);
});
