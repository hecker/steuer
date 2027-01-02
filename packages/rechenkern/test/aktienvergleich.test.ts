import assert from "node:assert/strict";
import { test } from "node:test";
import { AKTIEN_AUSSCHLUESSE, berechneAktienvergleich } from "../src/index.ts";

type Felder = Record<string, unknown>;
const ausschluss = Object.fromEntries(Object.keys(AKTIEN_AUSSCHLUESSE).map((k) => [k, false]));
const datei = (felder: Felder = {}, holding: Felder = {}): string => JSON.stringify({
  format: "steuern-aktienvergleich/1", name: "A (erfunden)", startjahr: 2027, jahre: 1, anlagebetrag: "100000,00", hoechsteBeteiligung: "0,1",
  dividende: "3", kursentwicklung: "10", holding: { hebesatz: 400, laufendeKosten: "1000,00", gruendungskosten: "0,00", ...holding },
  freierPauschbetrag: "1000,00", ausschluss, ...felder,
});
const bricht = (inhalt: string, muster: RegExp): void => assert.throws(() => berechneAktienvergleich(inhalt), (f: Error) => muster.test(f.message) || assert.fail(f.message));

test("Aktienvergleich: ein Jahr mit Dividende und Gewinn", () => {
  const a = berechneAktienvergleich(datei());
  // Holding: 3.000 + 5 % von 10.000 − 1.000 = 2.500 €. KSt 15 % = 375, Soli 20,625 → 20,62.
  // Gewerbesteuer: 2.500 × 3,5 % = 87,50 → 87 × 400 % = 348
  const h = a.verlauf[0]!.holding;
  assert.deepEqual([h.einkommenCent, h.koerperschaftsteuerCent, h.solidaritaetszuschlagCent, h.gewerbesteuerCent], [250_000, 37_500, 2_062, 34_800]);
  // 110.000 + 3.000 − 1.000 − 743,62 = 111.256,38
  assert.equal(a.holding.bleibtInHoldingCent, 11_125_638);
  // Gewinn 11.256,38 − 1.000 = 10.256,38 × 25 % = 2.564,095 → 2.564,10, Soli 141,0255 → 141,02. 111.256,38 − 2.705,12 = 108.551,26
  assert.deepEqual([a.holding.ausschuettungCent, a.holding.einlagenrueckzahlungCent, a.holding.steuerAusschuettungCent, a.holding.privatAusgeschuettetCent], [1_125_638, 10_000_000, 270_512, 10_855_126]);
  // Privat: 3.000 + 10.000 − 1.000 = 12.000 × 25 % = 3.000, Soli 165. 113.000 − 3.165 = 109.835
  assert.deepEqual([a.privat.steuernCent, a.privat.nachVerkaufCent], [316_500, 10_983_500]);
});

test("Aktienvergleich: Kosten über der Dividende werden nachgelegt, privat ebenso angelegt", () => {
  const a = berechneAktienvergleich(datei({ jahre: 2, anlagebetrag: "10000,00", dividende: "1", kursentwicklung: "0", steuersatzVerlust: "0" }, { laufendeKosten: "500,00" }));
  // Jahr 1: 100 − 500 = −400, Einlage 400, Wert bleibt 10.000. Privat: 10.000 + 100 + 400 = 10.500
  assert.deepEqual([a.verlauf[0]!.holding.nachgelegtCent, a.verlauf[0]!.holding.wertEndeCent, a.verlauf[0]!.privat.wertEndeCent], [40_000, 1_000_000, 1_050_000]);
  // Jahr 2 mit Verkauf: Holding 10.000 − 400 = 9.600. Privat 10.500 + 105 = 10.605, unter dem Pauschbetrag
  assert.deepEqual([a.eingezahltCent, a.holding.privatAusgeschuettetCent, a.privat.nachVerkaufCent, a.holding.steuernCent, a.privat.steuernCent], [1_040_000, 960_000, 1_060_500, 0, 0]);
});

test("Aktienvergleich: Verlustvortrag der Holding mindert den Gewinn im Jahr des Verkaufs", () => {
  const a = berechneAktienvergleich(datei({ jahre: 2, dividende: "0", kursentwicklung: "20" }, { laufendeKosten: "1000,00" }));
  // Jahr 1: Verlust 1.000, Einlage 1.000. Jahr 2: 120.000 → 144.000, Gewinn 44.000 × 5 % = 2.200 − 1.000 = 1.200.
  const [erstes, zweites] = a.verlauf.map((v) => v.holding);
  assert.deepEqual([erstes!.einkommenCent, zweites!.einkommenCent], [-100_000, 120_000]);
  // 1.200 − 1.000 Verlust = 200 × 14 % = 28, Soli 1,54, Gewerbesteuer 200 × 3,5 % = 7 × 400 % = 28
  assert.deepEqual([zweites!.koerperschaftsteuerCent, zweites!.solidaritaetszuschlagCent, zweites!.gewerbesteuerCent], [2_800, 154, 2_800]);
});

test("Aktienvergleich: fallende Kurse mindern die Steuer der Holding nicht, der Verlust mit der Holding aber die eigene", () => {
  const felder = { kursentwicklung: "-10", freierPauschbetrag: "0,00" };
  const a = berechneAktienvergleich(datei({ ...felder, steuersatzVerlust: "42" }));
  // Privat: nur die Dividende, 3.000 × 25 % = 750, Soli 41,25. 90.000 + 3.000 − 791,25 = 92.208,75
  assert.deepEqual([a.privat.nachVerkaufCent, a.privat.verlustCent], [9_220_875, 1_000_000]);
  // Holding: 3.000 − 1.000 = 2.000. KSt 300, Soli 16,50, Gewerbesteuer 70 × 4 = 280. 92.000 − 596,50 = 91.403,50
  assert.deepEqual([a.holding.bleibtInHoldingCent, a.holding.steuerAusschuettungCent], [9_140_350, 0]);
  // 100.000 − 91.403,50 = 8.596,50 × 60 % = 5.157,90 × 42 % = 2.166,318. 91.403,50 + 2.166,32
  assert.deepEqual([a.holding.anteilsverlust, a.holding.privatAusgeschuettetCent], [{ verlustCent: 859_650, gespartCent: 216_632 }, 9_356_982]);
  assert.ok(a.hinweise.some((h) => /8\.596,50 €.*60 %.*2\.166,32 €.*auflöst/.test(h)));
  assert.ok(a.quellen.some((q) => q.url.endsWith("/estg/__3c.html")));
  // Ohne Satz wird gefragt, statt still 0 € zu rechnen. Mit "0" gibt es keine Ersparnis
  bricht(datei(felder), /8\.596,50 € Verlust.*steuersatzVerlust.*bestehen bleibt/);
  const ohneSatz = berechneAktienvergleich(datei({ ...felder, steuersatzVerlust: "0" }));
  assert.equal(ohneSatz.holding.privatAusgeschuettetCent, 9_140_350);
  assert.ok(ohneSatz.hinweise.some((h) => /keine Ersparnis gerechnet, weil „steuersatzVerlust“ 0 ist/.test(h)));
  assert.ok(a.hinweise.some((h) => /kann deinen Steuersatz senken/.test(h)));
  bricht(datei({ steuersatzVerlust: "50,01" }), /steuersatzVerlust/);
  // Mit Gewinn ändert der Satz nichts
  const ohne = berechneAktienvergleich(datei());
  assert.equal(ohne.holding.anteilsverlust, null);
  assert.deepEqual(berechneAktienvergleich(datei({ steuersatzVerlust: "42" })), ohne);
});

test("Aktienvergleich: Die Grenze zwischen Gewinn und Verlust liegt genau bei den Einlagen", () => {
  // Ohne Dividende und Gewinn: 100.000 − Gründung 1.500, keine laufenden Kosten: 1.500 × 60 % × 42 % = 378
  const mit = (gruendungskosten: string, steuersatzVerlust?: string) => berechneAktienvergleich(datei({ dividende: "0", kursentwicklung: "0", ...(steuersatzVerlust ? { steuersatzVerlust } : {}) }, { laufendeKosten: "0,00", gruendungskosten })).holding;
  assert.deepEqual([mit("1500,00", "42").anteilsverlust?.gespartCent, mit("1500,00", "42").privatAusgeschuettetCent], [37_800, 9_887_800]);
  assert.deepEqual([mit("0,00").anteilsverlust, mit("0,00").privatAusgeschuettetCent], [null, 10_000_000]);
});

test("Aktienvergleich: Körperschaftsteuer sinkt ab 2028 und bleibt ab 2032 bei 10 %", () => {
  assert.deepEqual(berechneAktienvergleich(datei({ jahre: 7 })).verlauf.map((v) => v.koerperschaftsteuersatz), [15, 14, 13, 12, 11, 10, 10]);
});

test("Aktienvergleich: Abbrüche", () => {
  for (const [frage, text] of Object.entries(AKTIEN_AUSSCHLUESSE)) bricht(datei({ ausschluss: { ...ausschluss, [frage]: true } }), new RegExp(text.slice(0, 20).replace(/[()]/g, "\\$&")));
  bricht(datei({ hoechsteBeteiligung: "1" }), /§ 17/);
  bricht(datei({ startjahr: 2026 }), /2026/);
  bricht(datei({}, { hebesatz: 279 }), /hebesatz/);
  bricht(datei({ freierPauschbetrag: "1000,01" }), /freierPauschbetrag/);
  bricht(datei({ kursentwicklung: "21" }), /kursentwicklung/);
  bricht(datei({ kursentwicklung: 5 }), /kursentwicklung/);
  bricht(datei({ anlagebetrag: "10000000,01" }), /höchstens/);
  bricht(datei({ rendite: "5" }), /rendite/);
  // Sechs Jahre Verlust, dann 5 % von 25,8 Mio. € Gewinn: mehr als 1 Mio. € und ein Verlustvortrag
  bricht(datei({ jahre: 7, anlagebetrag: "10000000,00", dividende: "0", kursentwicklung: "20" }), /über 1 Million/);
});
