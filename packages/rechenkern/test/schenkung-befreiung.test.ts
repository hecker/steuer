import assert from "node:assert/strict";
import { test } from "node:test";
import { SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";

const HEUTE = "2027-06-30";
const ohne = Object.fromEntries(Object.keys(SCHENKUNG_AUSSCHLUESSE).map((k) => [k, false]));
const euro = (n: number): string => `${n},00`;
const datei = (verhaeltnis: string, wert: number, rest: object = {}) => ({
  format: "steuern-schenkung/1", art: "schenkung", von: "Ada Erfunden", an: "Bo Erfunden", am: "2027-01-04", verhaeltnis, urkunde: "keine", auslandsvermoegen: false,
  positionen: wert > 0 ? [{ was: "Geld", betrag: euro(wert) }] : [], abzuege: [], fruehere: [], ausschluss: ohne, ...rest,
});
const erbfall = (verhaeltnis: string, wert: number, rest: object = {}) => datei(verhaeltnis, wert, {
  art: "erbfall", am: "2025-03-10", bekanntSeit: "2025-03-10", erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" }, ...(verhaeltnis === "ehepartner" ? { versorgungsbezuege: false } : {}), ...rest,
});
const rechne = (d: object) => berechneSchenkung(JSON.stringify(d), HEUTE);
const bricht = (d: object, meldung: RegExp) => assert.throws(() => rechne(d), (f) => f instanceof SteuernFehler && meldung.test(f.message));
const zeile = (d: object, text: RegExp) => rechne(d).rechnung.flatMap((r) => r.schritte).find((s) => text.test(s.text))?.betragCent;

const dinge = (hausrat: number, andere: number, rest: object = {}) => ({ gegenstaende: { hausrat: euro(hausrat), andere: euro(andere), nichtBefreites: false, frueherBefreit: false, ...rest } });
const pflege = (leistung: object, erhalten = 0, rest: object = {}) => ({ pflege: { ...leistung, erhalten: euro(erhalten), geleistet: true, vertrag: false, frueherBefreit: false, ...rest } });
const stand = (anfang: number, ende: number, dazu: object[] = []) => ({ anfang: euro(anfang), dazu, ende: euro(ende) });
const zugewinn = (verstorbener: object, ueberlebender: object, steuerwert: number, rest: object = {}) => ({
  zugewinn: { zugewinngemeinschaft: true, erbeOderVermaechtnis: true, geschenkeUntereinander: false, vermoegenVermindert: false, beginn: "1995-06-01", verstorbener, ueberlebender, vertraege: "0,00", steuerwert: euro(steuerwert), ...rest },
});
const familienheim = (wert: number, schuld = 0) => ({ immobilien: [{
  was: "Haus", wert: euro(wert), wertLaut: "bescheid", anteil: "1/1", flaechen: { gesamt: "150,00", vermietet: "0,00" },
  familienheim: { flaeche: "150,00", lebensmittelpunkt: true, verstorbenerWohnteDort: "bis-zuletzt", einzugAm: "2000-01-01" },
  schulden: schuld > 0 ? [{ was: "Kredit", betrag: euro(schuld) }] : [], nutzungsrecht: null, gekauftAm: null, weitergabe: false,
}] });

test("Hausrat und andere Gegenstände: Grenzen je Steuerklasse (§ 13 Abs. 1 Nr. 1 ErbStG)", () => {
  // Klasse I: 41.000 und 12.000 getrennt. Klasse II und III: zusammen 12.000.
  assert.equal(rechne(datei("kind", 0, dinge(41_000, 12_000))).wertCent, 0);
  assert.equal(rechne(datei("kind", 0, dinge(41_001, 12_000))).wertCent, 100);
  assert.equal(rechne(datei("kind", 0, dinge(0, 13_000))).wertCent, 100_000); // Hausratbetrag hilft hier nicht
  assert.equal(rechne(datei("geschwister", 0, dinge(8_000, 4_000))).wertCent, 0);
  assert.equal(rechne(datei("sonstige", 0, dinge(8_000, 5_000))).wertCent, 100_000);
  // Eltern: geschenkt Klasse II, geerbt Klasse I
  assert.equal(rechne(datei("eltern-grosseltern", 0, dinge(41_000, 0))).wertCent, 2_900_000);
  assert.equal(rechne(erbfall("eltern-grosseltern", 0, dinge(41_000, 0))).wertCent, 0);
  // Freund erbt 50.000 Geld und 20.000 Hausrat: 50.000 + 8.000 − 20.000 = 38.000, davon 30 % = 11.400
  assert.equal(rechne(erbfall("sonstige", 50_000, dinge(20_000, 0))).steuerCent, 1_140_000);
});

test("Hausrat kürzt keine Schulden (R E 10.10 Abs. 2 Satz 2), nimmt aber an ihrer Verteilung teil", () => {
  assert.equal(rechne(erbfall("kind", 100_000, { ...dinge(41_000, 0), geburtstag: "1980-01-01", versorgungsbezuege: false, abzuege: [{ was: "Steuerschulden", betrag: euro(30_000) }] })).wertCent, 7_000_000);
  // Haus 600.000 frei, Geld 159.000, Hausrat 41.000: von 80.000 Schulden entfallen 6/8 = 60.000 auf das Haus. 159.000 − 20.000 = 139.000
  const r = rechne(erbfall("kind", 159_000, { ...dinge(41_000, 0), ...familienheim(600_000), geburtstag: "1980-01-01", versorgungsbezuege: false, abzuege: [{ was: "Steuerschulden", betrag: euro(80_000), art: "allgemein" }] }));
  assert.equal(r.wertCent, 13_900_000);
});

test("Pflege: Wert, Stundensatz und Grenze von 20.000 € (§ 13 Abs. 1 Nr. 9 ErbStG, H E 7.4)", () => {
  const frei = (p: object, wert = 100_000) => rechne(erbfall("sonstige", wert, p)).wertCent;
  assert.equal(frei(pflege({ wert: "20000,00" })), 8_000_000);
  assert.equal(frei(pflege({ wert: "35000,00" })), 8_000_000);
  assert.equal(frei(pflege({ stunden: 1_000 })), 8_900_000); // 11.000
  assert.equal(frei(pflege({ stunden: 1_818 })), 8_000_200); // 19.998
  assert.equal(frei(pflege({ stunden: 1_819 })), 8_000_000); // 20.009
  assert.equal(frei(pflege({ stunden: 1_500 }, 10_000)), 9_350_000); // 16.500 − 10.000
  assert.equal(frei(pflege({ wert: "20000,00" }), 15_000), 0); // nie mehr als der Erwerb
  // 100.000 − 20.000 − 20.000 = 60.000, davon 30 %
  assert.equal(rechne(erbfall("sonstige", 100_000, pflege({ wert: "20000,00" }))).steuerCent, 1_800_000);
});

test("Übliche Geschenke: steuerfrei, mit der Steuer ohne die Befreiung", () => {
  const d = datei("sonstige", 30_000, { positionen: [{ was: "Geld", betrag: "30000,00" }, { was: "Hochzeit", betrag: "1000,00", steuerfrei: "gelegenheitsgeschenk" }] });
  const r = rechne(d);
  assert.equal(r.wertCent, 3_000_000);
  assert.equal(r.steuerCent, 300_000); // 10.000 mal 30 %
  assert.equal(r.ohneGeschenkbefreiungCent, 330_000);
  assert.match(r.hinweise.join("\n"), /keinen festen Betrag/);
  assert.match(r.brief ?? "", /Hochzeit: 1\.000,00 €, übliches Gelegenheitsgeschenk/);
  assert.equal(rechne(datei("sonstige", 30_000)).ohneGeschenkbefreiungCent, null);
});

test("Übernommene Steuer: amtliches Beispiel aus H E 10.5", () => {
  const r = rechne(datei("sonstige", 205_736, { steuerUebernahme: true }));
  assert.equal(r.wertCent, 26_144_600);
  assert.equal(r.steuerCent, 7_242_000);
  assert.match(r.brief ?? "", /Die Schenkungsteuer übernimmt/);
});

test("Übernommene Steuer: über eine Stufe, mit Härteausgleich und ohne Steuer", () => {
  // Kind, 474.000: 74.000 mal 7 % = 5.180. Zusammen 79.180, abgerundet 79.100.
  // 11 % wären 8.701. Härteausgleich: 5.250 + die Hälfte von 4.100 = 7.300
  assert.equal(rechne(datei("kind", 474_000, { steuerUebernahme: true })).steuerCent, 730_000);
  const frei = rechne(datei("kind", 400_000, { steuerUebernahme: true }));
  assert.deepEqual([frei.steuerCent, frei.wertCent], [0, 40_000_000]);
  // Erbfall: Der Verstorbene hat die Steuer jemand anderem auferlegt. 80.000 mal 30 % = 24.000, dann 104.000 mal 30 %
  assert.equal(rechne(erbfall("sonstige", 100_000, { steuerUebernahme: true })).steuerCent, 3_120_000);
  assert.equal(rechne(datei("sonstige", 100_000, { steuerUebernahme: false })).steuerCent, 2_400_000);
});

test("Zugewinn: amtliche Beispiele 1 bis 3 aus dem Erlass vom 13.09.2021", () => {
  // Beispiel 1: Ausgleich 500.000, mal 900.000 / 1.300.000 = 346.154
  const eins = erbfall("ehepartner", 900_000, { ...familienheim(600_000, 200_000), ...zugewinn(stand(0, 1_300_000, [{ am: "2025-01-15", betrag: "100000,00" }]), stand(0, 200_000), 1_300_000) });
  const r = rechne(eins);
  assert.equal(zeile(eins, /^Zugewinnausgleich/), -34_615_400);
  assert.equal(r.wertCent, 55_384_600);
  // Beispiel 3: Ohne Familienheim zählt der ganze Ausgleich. 1.300.000 − 500.000 − 756.000 Freibeträge = 44.000, davon 7 %
  assert.equal(r.ohneFamilienheimCent, 308_000);
  // Beispiel 2: 580.000 mal 1.400.000 / 2.000.000 = 406.000, es bleiben 94.000
  const zwei = erbfall("ehepartner", 500_000, { ...familienheim(600_000), ...zugewinn(stand(0, 2_000_000), stand(0, 840_000), 2_000_000) });
  assert.equal(rechne(zwei).wertCent, 9_400_000);
});

test("Zugewinn: amtliches Beispiel aus H E 5.1 (5) und Lebensversicherung", () => {
  // Anfang am selben Jahr, damit kein Index rechnet: 4.310.000 + 390.000 − 2.500.000 = 2.200.000 gegen 700.000
  const d = (steuerwert: number) => erbfall("ehepartner", 390_000, zugewinn(stand(2_500_000, 4_310_000), stand(150_000, 850_000), steuerwert, { beginn: "2025-01-02", vertraege: "390000,00" }));
  assert.equal(zeile(d(4_310_000), /^Zählt nicht als Erbe/), 75_000_000);
  // Steuerwert 3.370.000 + 390.000 = 3.760.000, das sind 80 % von 4.700.000
  assert.equal(zeile(d(3_370_000), /^Zählt nicht als Erbe/), 60_000_000);
  // Ein höherer Steuerwert erhöht nichts
  assert.equal(zeile(d(5_000_000), /^Zählt nicht als Erbe/), 75_000_000);
});

test("Zugewinn: Kaufkraft, auch bei Schulden am Anfang, und Erbe während der Ehe", () => {
  // 1995: 71,0. 2010: 88,1. 2025: 121,9. 71.000 werden 121.900, 88.100 werden 121.900
  const v = stand(71_000, 643_800, [{ am: "2010-05-05", betrag: "88100,00" }]);
  const d = erbfall("ehepartner", 100_000, zugewinn(v, stand(-71_000, -21_900), 643_800));
  assert.equal(zeile(d, /^Verstorbener: Zugewinn/), 40_000_000);
  // −121.900 bis −21.900 sind 100.000 Zugewinn, obwohl noch Schulden da sind
  assert.equal(zeile(d, /^Überlebender: Zugewinn/), 10_000_000);
  assert.equal(zeile(d, /^Zählt nicht als Erbe/), 15_000_000);
});

test("Zugewinn: nie unter null, nie mehr als das Vermögen am Ende", () => {
  const frei = (v: object, u: object, steuerwert = 500_000) => zeile(erbfall("ehepartner", 50_000, zugewinn(v, u, steuerwert, { beginn: "2025-01-02" })), /^Gedachter Ausgleich/);
  assert.equal(frei(stand(0, 500_000), stand(300_000, 100_000)), 25_000_000); // Verlust des anderen zählt als null
  assert.equal(frei(stand(0, 500_000), stand(0, 500_000)), 0);
  assert.equal(frei(stand(0, 500_000), stand(0, 700_000)), 0);
  // −300.000 bis 100.000 sind 400.000, die Hälfte wäre 200.000. Da sind nur 100.000 (§ 1378 Abs. 2 BGB)
  assert.equal(frei(stand(-300_000, 100_000), stand(0, 0), 100_000), 10_000_000);
});

test("Zugewinn: Preisindex für 2026 trägt der Mensch ein, nur wenn er gebraucht wird", () => {
  const d = (rest: object, v = stand(71_000, 325_000)) => erbfall("ehepartner", 100_000, { am: "2026-08-01", bekanntSeit: "2026-08-01", ...zugewinn(v, stand(0, 0), 325_000, rest) });
  bricht(d({}), /„indexTodesjahr“ fehlt/);
  // 71.000 mal 125,0 / 71,0 = 125.000, Zugewinn 200.000
  assert.equal(zeile(d({ indexTodesjahr: "125,0" }), /^Zählt nicht als Erbe/), 10_000_000);
  assert.equal(zeile(d({}, stand(0, 325_000)), /^Zählt nicht als Erbe/), 16_250_000);
  bricht(d({ indexTodesjahr: "150,0" }), /2020 = 100/);
  bricht(d({ indexTodesjahr: "2,6" }), /Jahresdurchschnitt/);
  bricht(erbfall("ehepartner", 100_000, zugewinn(stand(0, 325_000), stand(0, 0), 325_000, { indexTodesjahr: "121,9" })), /weglassen/);
  // Erbe von 2026, Tod 2027: Der Wert für 2026 fehlt
  bricht(erbfall("ehepartner", 1_000, { am: "2027-02-01", bekanntSeit: "2027-02-01", ...zugewinn(stand(0, 9_000, [{ am: "2026-03-01", betrag: "100,00" }]), stand(0, 0), 9_000, { indexTodesjahr: "127,0" }) }), /Jahreswert der Verbraucherpreise für 2026/);
});

test("Quellen nur zu dem, was vorkommt", () => {
  const titel = (d: object) => rechne(d).quellen.map((q) => q.titel).join("\n");
  assert.doesNotMatch(titel(datei("kind", 1_000)), /§ 13 ErbStG|Zugewinn|übernommene|Pflege/);
  assert.match(titel(datei("kind", 1_000, { steuerUebernahme: true })), /übernommene Steuer/);
  assert.match(titel(erbfall("ehepartner", 1_000, zugewinn(stand(0, 9_000), stand(0, 0), 9_000))), /Verbraucherpreisindex/);
});

test("Zugewinn: Hausrat kürzt den Ausgleich, und das Ergebnis nennt das offen", () => {
  // Die Hälfte von 2.041.000 sind 1.020.500, mal 2.000.000 / 2.041.000 = 1.000.000
  const d = erbfall("ehepartner", 2_000_000, { ...dinge(41_000, 0), ...zugewinn(stand(0, 2_041_000), stand(0, 0), 2_041_000) });
  assert.equal(zeile(d, /^Zugewinnausgleich/), -100_000_000);
  assert.match(rechne(d).hinweise.join("\n"), /von 1\.020\.500,00 € auf 1\.000\.000,00 €\. Ob das so sein muss, ist rechtlich offen.*Obergrenze/);
  // Die Hälfte von 541.000 sind 270.500, mal 500.000 / 541.000 = 250.000. Ohne Steuer ist nichts offen
  const ohneSteuer = erbfall("ehepartner", 500_000, { ...dinge(41_000, 0), ...zugewinn(stand(0, 541_000), stand(0, 0), 541_000) });
  assert.equal(zeile(ohneSteuer, /^Zugewinnausgleich/), -25_000_000);
  assert.equal(rechne(ohneSteuer).steuerCent, 0);
  assert.doesNotMatch(rechne(ohneSteuer).hinweise.join("\n"), /Obergrenze/);
  const ohneHausrat = erbfall("ehepartner", 500_000, zugewinn(stand(0, 500_000), stand(0, 0), 500_000));
  assert.doesNotMatch(rechne(ohneHausrat).hinweise.join("\n"), /rechtlich offen/);
});

test("Zugewinn: mehr Steuerfreies als Nachlass ergibt keinen Ausgleich, aber keinen Abbruch", () => {
  // Haus 600.000 frei, Geld 100.000, Schulden 400.000: Davon zählt 1/7 = 57.142,86. Bleiben 42.857,14
  const d = erbfall("ehepartner", 100_000, { ...familienheim(600_000), ...zugewinn(stand(0, 300_000), stand(0, 0), 300_000), abzuege: [{ was: "Steuerschulden", betrag: euro(400_000), art: "allgemein" }] });
  const r = rechne(d);
  assert.equal(r.wertCent, 4_285_714);
  assert.equal(r.steuerCent, 0);
  assert.ok(!r.hinweise.some((h) => h.includes("Obergrenze")));
  // Geld 2.100.000, Schulden 400.000: gesamt 2.700.000, davon Haus 600.000 = 2/9, nicht abziehbar 88.888,89. Gleicher Zugewinn, also kein Ausgleich
  const mitSteuer = erbfall("ehepartner", 2_100_000, { ...familienheim(600_000), ...zugewinn(stand(0, 2_300_000), stand(0, 2_300_000), 2_300_000), abzuege: [{ was: "Steuerschulden", betrag: euro(400_000), art: "allgemein" }] });
  assert.equal(rechne(mitSteuer).wertCent, 178_888_889);
  assert.match(rechne(mitSteuer).hinweise.join("\n"), /auf Steuerfreies entfällt.*Obergrenze/);
});

test("Zugewinn: ein früheres Geschenk aus der Ehe bricht ab (§ 1380 BGB)", () => {
  const mit = (am: string) => erbfall("ehepartner", 1_000, { ...zugewinn(stand(0, 9_000), stand(0, 0), 9_000), fruehere: [{ am, wert: "300000,00", steuer: "0,00", gleichesVerhaeltnis: true, davorNochMehr: false }] });
  bricht(mit("2020-01-01"), /01\.01\.2020.*§ 1380 BGB/);
  bricht(mit("2001-01-01"), /§ 1380 BGB/); // auch älter als zehn Jahre
  bricht(mit("1995-06-01"), /§ 1380 BGB/);
  assert.doesNotThrow(() => rechne(mit("1995-05-31")));
});

test("Abbrüche bei Befreiungen und Zugewinn", () => {
  bricht(datei("kind", 1, dinge(0, 0)), /weglassen/);
  bricht(datei("kind", 1, dinge(1, 0, { nichtBefreites: true })), /Münzen/);
  bricht(datei("kind", 1, dinge(1, 0, { frueherBefreit: true })), /nicht amtlich belegt/);
  bricht(datei("kind", 1, pflege({ stunden: 5, wert: "1,00" })), /entweder/);
  bricht(datei("kind", 1, pflege({})), /entweder/);
  bricht(datei("kind", 1, pflege({ stunden: 5 }, 0, { geleistet: false })), /später versprochene/);
  bricht(datei("kind", 1, pflege({ stunden: 5 }, 0, { vertrag: true })), /Vertrag/);
  bricht(datei("kind", 1, pflege({ stunden: 5 }, 55)), /keinen Freibetrag/);
  const geschenk = { positionen: [{ was: "Uhr", betrag: "500,00", steuerfrei: "gelegenheitsgeschenk" }] };
  bricht(datei("kind", 0, geschenk), /nichts zu rechnen/);
  bricht(erbfall("sonstige", 0, geschenk), /nicht im Erbfall/);
  bricht(datei("kind", 0, { positionen: [...geschenk.positionen, { was: "Geld", betrag: "9000,00" }], abzuege: [{ was: "Kredit", betrag: "1,00" }] }), /nicht zusammen mit „abzuege“/);
  bricht(datei("kind", 1_000, { steuerUebernahme: true, fruehere: [{ am: "2020-01-01", wert: "1,00", steuer: "0,00", gleichesVerhaeltnis: true, davorNochMehr: false }] }), /früheren Erwerben/);
  assert.equal(rechne(datei("kind", 1_000, { steuerUebernahme: true, fruehere: [{ am: "2015-01-01", wert: "1,00", steuer: "0,00", gleichesVerhaeltnis: true, davorNochMehr: false }] })).steuerCent, 0);
  bricht(datei("kind", 1_000, { ausschluss: { ...ohne, steuerUebernommen: true } }), /steuerUebernahme/);
  const z = (rest: object, steuerwert = 9_000) => erbfall("ehepartner", 1_000, zugewinn(stand(0, 9_000), stand(0, 0), steuerwert, rest));
  bricht(z({ zugewinngemeinschaft: false }), /Gütertrennung/);
  bricht(z({ erbeOderVermaechtnis: false }), /§ 1371 Abs\. 2/);
  bricht(z({ geschenkeUntereinander: true }), /§ 1380 BGB/);
  bricht(z({ vermoegenVermindert: true }), /§ 1375 Abs\. 2/);
  bricht(z({ beginn: "1958-06-30" }), /01\.07\.1958/);
  bricht(z({ beginn: "2025-03-11" }), /nach dem Todestag/);
  bricht(z({}, 999), /passen nicht zusammen/);
  bricht({ ...z({}), ...pflege({ stunden: 5 }) }, /Obergrenze/);
  bricht(datei("ehepartner", 1_000, zugewinn(stand(0, 9_000), stand(0, 0), 9_000)), /nur im Erbfall/);
  bricht(erbfall("geschwister", 1_000, zugewinn(stand(0, 9_000), stand(0, 0), 9_000)), /nur im Erbfall für den Ehe/);
});
