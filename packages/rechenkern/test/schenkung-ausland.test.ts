import assert from "node:assert/strict";
import { test } from "node:test";
import { SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";

const ohne = Object.fromEntries(Object.keys(SCHENKUNG_AUSSCHLUESSE).map((k) => [k, false]));
const euro = (n: number): string => `${n},00`;
const haus = (staat: string, wert: number, schuld = 0, rest: object = {}) => ({ was: "Haus", staat, art: "immobilie", wert: euro(wert), schulden: schuld > 0 ? [{ was: "Kredit", betrag: euro(schuld) }] : [], vermietet: "nein", familienheim: false, ...rest });
const geld = (staat: string, wert: number) => ({ was: "Konto", staat, art: "anderes", wert: euro(wert), schulden: [] });
const steuer = (staat: string, betrag: number, rest: object = {}) => ({ staat, betrag: euro(betrag), entstandenAm: "2025-03-10", erbschaftsteuer: true, endgueltig: true, nurDafuer: true, ...rest });
const ausland = (vermoegen: object[], steuern: object[] = [], rest: object = {}) => ({ geberWohnte: "deutschland", empfaengerInDeutschland: true, weitererWohnsitz: false, vermoegen, steuern, ...rest });
const erbfall = (verhaeltnis: string, geldwert: number, a: object, rest: object = {}) => ({
  format: "steuern-schenkung/1", art: "erbfall", von: "Ada Erfunden", an: "Bo Erfunden", am: "2025-03-10", bekanntSeit: "2025-03-10", verhaeltnis, urkunde: "keine", auslandsvermoegen: true,
  positionen: geldwert > 0 ? [{ was: "Geld", betrag: euro(geldwert) }] : [], abzuege: [], erbfallkosten: { nachgewiesen: "10300,00", pauschale: "0,00" }, ausland: a, fruehere: [], ausschluss: ohne,
  ...(verhaeltnis === "kind" ? { geburtstag: "1980-01-01", versorgungsbezuege: false } : {}), ...rest,
});
const schenkung = (verhaeltnis: string, geldwert: number, a: object, rest: object = {}) => {
  const { erbfallkosten: _, ...d } = erbfall(verhaeltnis, geldwert, a, rest);
  return { ...d, art: "schenkung", geburtstag: undefined, versorgungsbezuege: undefined };
};
const frueher = (am: string, wert: number, s: number) => ({ am, wert: euro(wert), steuer: euro(s), gleichesVerhaeltnis: true, davorNochMehr: false });
const rechne = (d: object) => berechneSchenkung(JSON.stringify(d), "2027-06-30");
const bricht = (d: object, meldung: RegExp) => assert.throws(() => rechne(d), (f) => f instanceof SteuernFehler && meldung.test(f.message), String(meldung));
const ergebnis = (d: object) => { const r = rechne(d); return [r.steuerCent, ...r.anrechnung.map((a) => a.angerechnetCent)]; };

test("Anrechnung: amtliche Beispiele 1 und 2 aus H E 21", () => {
  // 1: 20.867 × 100.000 / 600.000 = 3.477,83, also 3.478. Das steuerfreie Haus im Inland zählt nicht mit
  const inland = { immobilien: [{ was: "Haus", wert: "300000,00", wertLaut: "bescheid", anteil: "1/1", flaechen: { gesamt: "150,00", vermietet: "0,00" }, familienheim: { flaeche: "150,00", lebensmittelpunkt: true, verstorbenerWohnteDort: "bis-zuletzt", einzugAm: "2025-04-01" }, schulden: [], nutzungsrecht: null, gekauftAm: null, weitergabe: false }] };
  assert.deepEqual(ergebnis(erbfall("kind", 500_000, ausland([haus("ES", 150_000, 50_000)], [steuer("ES", 20_000)]), inland)), [1_738_900, 347_800]);
  // 2: 20.867 × 300.000 / 800.000 = 7.825,13, also 7.826. Der Pflichtteil ändert das Verhältnis nicht
  const pflichtteil = { abzuege: [{ was: "Pflichtteil", betrag: "200000,00", art: "allgemein" }] };
  assert.deepEqual(ergebnis(erbfall("kind", 500_000, ausland([haus("ES", 300_000)], [steuer("ES", 60_000)]), pflichtteil)), [1_304_100, 782_600]);
});

test("Anrechnung mit früheren Schenkungen: amtliche Beispiele aus H E 21, um sieben Jahre verschoben", () => {
  // 1: 45.000 − 23.000
  const eins = erbfall("sonstige", 0, ausland([haus("ES", 150_000)], [steuer("ES", 23_000)]), { erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" }, fruehere: [frueher("2017-03-10", 500_000, 144_000)] });
  assert.deepEqual(ergebnis(eins), [2_200_000, 2_300_000]);
  // 2: 42.250 − 35.000. Die Schenkerin wohnt in den Niederlanden, deshalb zählt auch Geld
  const zwei = schenkung("nichte-neffe", 0, ausland([geld("NL", 200_000)], [steuer("NL", 35_000)], { geberWohnte: "ausland" }), { fruehere: [frueher("2019-03-10", 100_000, 13_750)] });
  assert.deepEqual(ergebnis(zwei), [725_000, 3_500_000]);
  assert.match(rechne(zwei).hinweise.join("\n"), /vor einer Anrechnung/);
  // Nur ein Teil im Ausland: offen
  bricht({ ...zwei, positionen: [{ was: "Geld", betrag: "1000,00" }] }, /Höchstbetrag/);
  // 12.990.000 + 20.000 überschreiten 13 Mio.: 10.000 × 35 % + 10.000 × 75 % = 11.000, mehr als die Hälfte von 20.000
  bricht(schenkung("nichte-neffe", 0, ausland([haus("ES", 20_000)], [steuer("ES", 100)]), { fruehere: [frueher("2019-03-10", 13_010_000, 4_546_500)] }), /Hälfte des Erwerbs/);
});

test("Höchstbetrag je Staat, nie mehr als die deutsche Steuer", () => {
  // 100.000 + 200.000 + 200.000 = 500.000 − 20.000 = 480.000 × 30 % = 144.000. Spanien höchstens 28.800, Italien 57.600
  const d = (es: number, it: number) => schenkung("sonstige", 100_000, ausland([haus("ES", 100_000), { ...haus("ES", 100_000), was: "Garten" }, haus("IT", 200_000)], [steuer("ES", es), steuer("IT", it)]), { positionen: [{ was: "Geld", betrag: "100000,00" }] });
  assert.deepEqual(ergebnis(d(10_000, 90_000)), [14_400_000 - 1_000_000 - 5_760_000, 1_000_000, 5_760_000]);
  const allein = schenkung("sonstige", 0, ausland([haus("ES", 120_000)], [steuer("ES", 50_000)]));
  const r = rechne(allein);
  assert.deepEqual([r.steuerCent, r.anrechnung[0]?.angerechnetCent], [0, 3_000_000]);
  assert.match(r.hinweise.join("\n"), /erstattet Deutschland nicht/);
  assert.match(r.brief ?? "", /Haus, Spanien: 120\.000,00 €[^]*Anrechnung nach § 21 ErbStG[^]*Spanien: 50\.000,00 €/);
  // Ohne deutsche Steuer bleibt es bei null
  assert.deepEqual(ergebnis(erbfall("kind", 0, ausland([haus("ES", 120_000)], [steuer("ES", 5_000)]))), [0, 0]);
});

test("Fünf Jahre in beide Richtungen, der letzte Tag zählt mit (§ 21 Abs. 1 Satz 4 ErbStG, R E 21 Abs. 2)", () => {
  const d = (entstandenAm: string, rest: object = {}) => schenkung("sonstige", 0, ausland([haus("ES", 120_000)], [steuer("ES", 5_000, { entstandenAm })]), rest);
  assert.deepEqual(ergebnis(d("2020-03-10")), [2_500_000, 500_000]);
  assert.deepEqual(ergebnis(d("2020-03-09")), [3_000_000]);
  assert.match(rechne(d("2020-03-09")).hinweise.join("\n"), /mehr als 5 Jahre/);
  assert.deepEqual(ergebnis(d("2027-06-30")), [2_500_000, 500_000]);
  bricht(d("2027-07-01"), /Zukunft/);
  // Ab dem 29.02.2020 enden fünf Jahre am 28.02.2025 (§ 188 Abs. 3 BGB)
  assert.deepEqual(ergebnis(d("2020-02-29", { am: "2025-02-28", bekanntSeit: undefined })), [2_500_000, 500_000]);
  assert.deepEqual(ergebnis(d("2020-02-29", { am: "2025-03-01", bekanntSeit: undefined })), [3_000_000]);
});

test("Vermietet: 10 % weniger nur in EU und EWR, Schulden zählen dann nur zum Teil (§ 13d, § 10 Abs. 6a ErbStG)", () => {
  const wert = (staat: string) => rechne(schenkung("sonstige", 0, ausland([haus(staat, 200_000, 50_000, { vermietet: "ganz" })])));
  assert.equal(wert("ES").wertCent, 13_500_000); // 200.000 − 20.000 − 45.000
  assert.equal(wert("NO").wertCent, 13_500_000);
  assert.equal(wert("GB").wertCent, 15_000_000);
  assert.match(wert("GB").hinweise.join("\n"), /Liste des Bundesfinanzministeriums.*Obergrenze/);
  assert.doesNotMatch(wert("ES").hinweise.join("\n"), /Liste des Bundesfinanzministeriums/);
});

test("Abkommen: Frankreich, Dänemark und Schweiz mit Anrechnung, USA nur im Erbfall", () => {
  // 480.000 × 30 % = 144.000, davon 2/5 höchstens
  const d = (staat: string, rest: object = {}) => erbfall("sonstige", 300_000, ausland([haus(staat, 200_000)], [steuer(staat, 20_000)], rest), { erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" } });
  for (const s of ["FR", "DK"]) {
    assert.deepEqual(ergebnis(d(s)), [12_400_000, 2_000_000]);
    assert.match(rechne(d(s)).hinweise.join("\n"), /Abkommen zur Erbschaftsteuer/);
  }
  assert.deepEqual(ergebnis(d("CH", { schweizerBuerger: false })), [12_400_000, 2_000_000]);
  bricht(d("CH", { schweizerBuerger: true }), /Schweizer Staatsangehörigkeit/);
  bricht(d("CH"), /„schweizerBuerger“ fehlt/);
  // Schenkungen erfasst das Abkommen mit der Schweiz nicht. § 21 gilt dann direkt
  const geschenkt = schenkung("sonstige", 300_000, ausland([haus("CH", 200_000)], [steuer("CH", 20_000)]));
  assert.deepEqual(ergebnis(geschenkt), [12_400_000, 2_000_000]);
  assert.doesNotMatch(rechne(geschenkt).hinweise.join("\n"), /gilt ein Abkommen/);
  assert.deepEqual(ergebnis(d("US", { usBuerger: false })), [12_400_000, 2_000_000]);
  assert.match(rechne(d("US", { usBuerger: false })).hinweise.join("\n"), /innerhalb eines Jahres/);
  bricht(d("US", { usBuerger: true }), /Bürger der USA/);
  bricht(d("US", { usBuerger: false, geberWohnte: "ausland" }), /in Deutschland wohnte/);
  bricht({ ...d("US", { usBuerger: false }), fruehere: [frueher("2020-01-01", 1_000, 0)] }, /Art\. 11 Abs\. 5/);
  bricht(schenkung("sonstige", 0, ausland([haus("US", 200_000)], [steuer("US", 1)], { usBuerger: false })), /Schenkungsteuer der USA/);
  // Griechenland: Das Abkommen gilt nur für bewegliches Vermögen
  assert.deepEqual(ergebnis(d("GR")), [12_400_000, 2_000_000]);
  bricht(erbfall("sonstige", 0, ausland([geld("GR", 5_000)], [], { geberWohnte: "ausland", schweizerBuerger: false })), /1910/);
});

test("Frankreich: Steuer auf Gegenstände und Immobiliengesellschaften kann anrechenbar sein, wird aber nicht gerechnet", () => {
  bricht(schenkung("sonstige", 1_000, ausland([geld("FR", 1)])), /Möbel, Autos und Kunst.*Art\. 5, 8 und 11.*rechnet das nicht/);
  const hinweise = (staat: string) => rechne(schenkung("sonstige", 1_000, ausland([haus(staat, 50_000)]))).hinweise.join("\n");
  assert.match(hinweise("FR"), /Möbel, Autos und Kunst/);
  assert.doesNotMatch(hinweise("ES"), /Möbel/);
  bricht(schenkung("sonstige", 1_000, ausland([geld("ES", 1)])), /in der Regel nicht an.*ohne Abkommen/);
});

test("Schweizer, der im Ausland wohnte: Frage auch ohne Vermögen in der Schweiz (Art. 8 Abs. 2)", () => {
  const d = (rest: object) => erbfall("sonstige", 0, ausland([haus("ES", 120_000)], [], { geberWohnte: "ausland", ...rest }));
  bricht(d({}), /„schweizerBuerger“ fehlt/);
  bricht(d({ schweizerBuerger: true }), /nicht das ganze Erbe besteuern/);
  assert.doesNotThrow(() => rechne(d({ schweizerBuerger: false })));
});

test("Offenes steht im Ergebnis: Stand der Abkommen, Schenkungsteuer der USA, Obergrenze nur mit Steuer", () => {
  const stand = (am: string) => rechne(schenkung("sonstige", 300_000, ausland([haus("FR", 200_000)], [steuer("FR", 20_000)]), { am, bekanntSeit: undefined })).hinweise.join("\n");
  assert.match(stand("2026-03-10"), /Stand der Abkommen vom 01\.01\.2026\./);
  assert.match(stand("2027-03-10"), /01\.01\.2026, der vom 01\.01\.2027 war noch nicht veröffentlicht/);
  const usa = (d: object) => rechne(d).hinweise.join("\n");
  assert.match(usa(schenkung("sonstige", 0, ausland([haus("US", 50_000)]))), /Schenkungsteuer der USA.*nicht amtlich belegt/);
  assert.doesNotMatch(usa(schenkung("sonstige", 0, ausland([haus("US", 50_000)]))), /auch später anrechnen/);
  assert.match(usa(erbfall("sonstige", 0, ausland([haus("US", 50_000)]))), /auch später anrechnen/);
  const gb = (wert: number) => usa(schenkung("sonstige", 0, ausland([haus("GB", wert, 0, { vermietet: "ganz" })])));
  assert.match(gb(50_000), /Obergrenze/);
  assert.doesNotMatch(gb(20_000), /Obergrenze/);
});

test("Quellen nur zu dem, was vorkommt", () => {
  const titel = (d: object) => rechne(d).quellen.map((q) => q.titel).join("\n");
  const es = titel(schenkung("sonstige", 0, ausland([haus("ES", 1_000)])));
  assert.match(es, /§ 21 ErbStG/);
  assert.doesNotMatch(es, /Abkommen mit|§ 13d|§ 121/);
  assert.match(titel(schenkung("sonstige", 0, ausland([haus("FR", 1_000)]))), /Abkommen mit Frankreich/);
});

test("Abbrüche bei Auslandsvermögen", () => {
  const d = (a: object, rest: object = {}) => schenkung("sonstige", 1_000, a, rest);
  const v = [haus("ES", 50_000)];
  bricht(d(ausland([])), /vermoegen“ ist leer/);
  bricht(d(ausland(v, [], { empfaengerInDeutschland: false })), /nicht in Deutschland/);
  bricht(d(ausland(v, [], { weitererWohnsitz: true })), /letzten zehn Jahren/);
  bricht(d(ausland([geld("ES", 1)])), /II R 10\/12/);
  for (const s of ["es", "XX", "EU", "ESP"]) bricht(d(ausland([haus(s, 1)])), /Länderkürzel/);
  bricht(d(ausland([haus("DE", 1)])), /in Deutschland liegt/);
  bricht(d(ausland([haus("PR", 1)])), /Puerto Rico/);
  bricht(d(ausland([haus("ES", 1, 0, { vermietet: "teilweise" })])), /zum Teil/);
  bricht(d(ausland([haus("ES", 1, 0, { familienheim: true })])), /Familienheim im Ausland/);
  bricht(d(ausland([haus("ES", 1_000, 1_000)])), /so hoch wie der Wert/);
  bricht(d(ausland(v, [steuer("IT", 1)])), /nichts von dort/);
  bricht(d(ausland(v, [steuer("ES", 1), steuer("ES", 2)])), /mehrmals/);
  bricht(d(ausland(v, [steuer("ES", 1, { erbschaftsteuer: false })])), /Katastersteuer/);
  bricht(d(ausland(v, [steuer("ES", 1, { endgueltig: false })])), /festgesetzt und bezahlt/);
  bricht(d(ausland(v, [steuer("ES", 1, { nurDafuer: false })])), /andere Personen/);
  bricht(d(ausland([geld("NL", 1), haus("ES", 1)], [steuer("NL", 1)], { geberWohnte: "ausland" })), /mehreren Staaten/);
  bricht(d(ausland(v), { auslandsvermoegen: false }), /auslandsvermoegen/);
  bricht(d(ausland(v, [steuer("ES", 1)]), { steuerUebernahme: true }), /steuerUebernahme/);
  assert.doesNotThrow(() => rechne(d(ausland(v), { steuerUebernahme: true })));
  bricht(d(ausland(v), { abzuege: [{ was: "Notar", betrag: "1,00" }] }), /art/);
});
