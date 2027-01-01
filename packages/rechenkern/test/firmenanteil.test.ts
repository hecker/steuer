import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRMENANTEIL_AUSSCHLUESSE, SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";

const HEUTE = "2027-06-30";
const nein = (fragen: object) => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const euro = (n: number): string => n.toFixed(2);
const depot = (betrag: number, unterZweiJahre = false) => ({ art: "wertpapiere", was: "Depot", betrag: euro(betrag), unterZweiJahre });

/** Ein Anteil, dessen Werte schon für den übertragenen Teil gelten, wie in den amtlichen Beispielen */
const firma = (wert: number, rest: object = {}) => ({
  gesellschaft: "Erfunden GmbH", stammkapital: "25000,00", beteiligungVorher: "25000,00", uebertragen: "25000,00", verschonung: "85", hauptzweckBetrieb: true, werteFuer: "anteil",
  wert: euro(wert), toechter: "keine", verwaltungsvermoegen: [], finanzmittel: "0,00", jungeFinanzmittel: "0,00", schulden: "0,00", schuldenDurchschnittDreiJahre: "0,00",
  beschaeftigte: 3, wirtschaftsjahrEnde: "12-31", ausschluss: nein(FIRMENANTEIL_AUSSCHLUESSE), ...rest,
});
const schulden = (n: number) => ({ schulden: euro(n), schuldenDurchschnittDreiJahre: euro(n) });
const datei = (firmenanteil: object, rest: object = {}) => ({
  format: "steuern-schenkung/1", art: "schenkung", von: "Ada Erfunden", an: "Bo Erfunden", am: "2027-01-04", verhaeltnis: "kind", urkunde: "deutscher-notar", auslandsvermoegen: false,
  firmenanteil, positionen: [], abzuege: [], fruehere: [], ausschluss: nein(SCHENKUNG_AUSSCHLUESSE), ...rest,
});
const rechne = (f: object, rest: object = {}, heute = HEUTE) => {
  const e = berechneSchenkung(JSON.stringify(datei(f, rest)), heute);
  assert.ok(e.firmenanteil);
  return { ...e, firma: e.firmenanteil };
};
const bricht = (f: object, meldung: RegExp, rest: object = {}) => assert.throws(() => rechne(f, rest), (x) => x instanceof SteuernFehler && meldung.test(x.message));
const schritt = (e: ReturnType<typeof rechne>, text: RegExp): number | undefined => e.rechnung.flatMap((r) => r.schritte).find((s) => text.test(s.text))?.betragCent;

test("Verwaltungsvermögen: amtliche Beispiele H E 13b.9 und 13b.25", () => {
  const eins = rechne(firma(1_500_000, { verwaltungsvermoegen: [depot(90_000), depot(10_000, true)], finanzmittel: "50000,00", jungeFinanzmittel: "20000,00", ...schulden(400_000) }));
  assert.equal(schritt(eins, /^Anteilige übrige Schulden/), -1_780_800);
  assert.equal(schritt(eins, /^Nicht begünstigt$/), 3_000_000);
  assert.equal(eins.firma.beguenstigtCent, 147_000_000);
  // Seit dem Erlass vom 19.06.2024 mit Schulden gegen das alte Geld: 100.000 + 20.000 von 1.500.000 €
  assert.equal(eins.firma.quoten?.test90, 8);
  const zwei = rechne(firma(1_800_000, { verwaltungsvermoegen: [depot(112_500), depot(12_500, true)], finanzmittel: "85000,00", jungeFinanzmittel: "20000,00", ...schulden(490_000) }));
  assert.equal(schritt(zwei, /^Anteilige übrige Schulden/), -2_148_900);
  assert.equal(zwei.firma.beguenstigtCent, 176_750_000);
  assert.equal(zwei.firma.quoten?.test90, 8.06);
  const drei = rechne(firma(500_000, { verwaltungsvermoegen: [depot(15_000), depot(10_000, true)], ...schulden(30_000) }));
  assert.equal(schritt(drei, /^Anteilige übrige Schulden/), -85_000);
});

test("Abschlag 85 % und Abzugsbetrag: amtliche Beispiele H E 13a.3, 13b.8 und 13a.15, und die Enden der Gleitzone", () => {
  // 1 Mio.: 150.000 € bleiben, ganz frei. 3 Mio.: 450.000 € bleiben, der Abzugsbetrag ist aufgebraucht
  for (const [wert, rest] of [[1_000_000, 0], [1_100_000, 22_500], [2_000_000, 225_000], [3_000_000, 450_000], [4_000_000, 600_000]] as const) assert.equal(rechne(firma(wert)).firma.restCent, rest * 100, String(wert));
  // 600.000 − 400.000 = 200.000 €, 11 %
  assert.equal(rechne(firma(4_000_000)).steuerCent, 2_200_000);
});

test("100 %: Quote ohne anteilige Schulden und ohne 10 %, bis genau 20 % (H E 13a.21)", () => {
  // Geld 400.000 − 15 % von 2 Mio. = 100.000, dazu 200.000 Wertpapiere: 15 %
  const e = rechne(firma(2_000_000, { verschonung: "100", verwaltungsvermoegen: [depot(200_000)], finanzmittel: "400000,00" }));
  assert.equal(e.firma.quoten?.test20, 15);
  // Nicht begünstigt: 300.000 − 10 % von 1.700.000 = 130.000
  assert.deepEqual([e.firma.abschlag, e.firma.beguenstigtCent, e.firma.restCent, e.wertCent], [100, 187_000_000, 0, 13_000_000]);
  assert.equal(rechne(firma(2_000_000, { verschonung: "100", verwaltungsvermoegen: [depot(400_000)] })).firma.abschlag, 100);
  const zuViel = rechne(firma(2_000_000, { verschonung: "100", verwaltungsvermoegen: [depot(400_000.01)] }));
  assert.equal(zuViel.firma.abschlag, 85);
  assert.match(zuViel.hinweise.join(), /100 % gibt es nicht/);
});

test("Entlastung in Steuerklasse II und III (§ 19a ErbStG)", () => {
  // H E 19a.3, mit der alten Pauschale von 10.300 €: 15,26 %, 39.129 − 24.781 = 14.348, 256.410 − 14.348 = 242.062
  const erbfall = { art: "erbfall", verhaeltnis: "sonstige", urkunde: "keine", bekanntSeit: "2027-01-10", erbfallkosten: { nachgewiesen: "0,00", pauschale: "10300,00" }, positionen: [{ was: "Konto", betrag: "750000,00" }] };
  const e = rechne(firma(1_600_000), erbfall);
  assert.equal(schritt(e, /^Entlastung$/), 1_434_800);
  assert.equal(e.steuerCent, 24_206_200);
  // Nichte, nur der Anteil: 225.000 − 20.000 = 205.000 €. 20 % = 41.000, nach Klasse I 11 % = 22.550
  assert.equal(rechne(firma(2_000_000), { verhaeltnis: "nichte-neffe" }).steuerCent, 2_255_000);
  const fruehere = [{ am: "2024-01-04", wert: "30000,00", steuer: "1500,00", gleichesVerhaeltnis: true, davorNochMehr: false }];
  bricht(firma(2_000_000), /19a ErbStG/, { verhaeltnis: "nichte-neffe", fruehere });
  assert.equal(rechne(firma(900_000), { verhaeltnis: "nichte-neffe", fruehere }).steuerCent, 0);
  // Kind, 100.000 € früher: 600.000 + 100.000 − 400.000 = 300.000, 11 % = 33.000. Allein 22.000
  assert.equal(rechne(firma(4_000_000), { fruehere: [{ ...fruehere[0], wert: "100000,00", steuer: "0,00" }] }).steuerCent, 3_300_000);
});

test("Mehr als 25 %, allein oder mit Poolvertrag (§ 13b Abs. 1 Nr. 3 ErbStG)", () => {
  const klein = { beteiligungVorher: "6250,00", uebertragen: "6250,00" };
  const genau = rechne(firma(2_000_000, klein));
  // 2.000.000 − 400.000 = 1.600.000 €, 19 %
  assert.deepEqual([genau.firma.beguenstigt, genau.firma.ueberwachung, genau.steuerCent], [false, null, 30_400_000]);
  assert.equal(rechne(firma(2_000_000, { beteiligungVorher: "6251,00", uebertragen: "1,00" })).firma.beguenstigt, true);
  const pool = { beteiligung: "6251,00", verfuegung: true, stimmrecht: true, schriftlichAmStichtag: true };
  assert.equal(rechne(firma(2_000_000, { ...klein, pool })).firma.beguenstigt, true);
  for (const fehlt of [{ beteiligung: "6250,00" }, { verfuegung: false }, { stimmrecht: false }]) assert.equal(rechne(firma(2_000_000, { ...klein, pool: { ...pool, ...fehlt } })).firma.beguenstigt, false);
  // Mündlich: strittig, aber nur, wenn es darauf ankommt (BFH II R 25/16 gegen R E 13b.6 Abs. 6)
  const muendlich = { ...pool, schriftlichAmStichtag: false };
  bricht(firma(2_000_000, { ...klein, pool: muendlich }), /II R 25\/16/);
  assert.equal(rechne(firma(2_000_000, { ...klein, pool: { ...muendlich, stimmrecht: false } })).firma.beguenstigt, false);
  assert.equal(rechne(firma(2_000_000, { ...klein, pool: { ...muendlich, beteiligung: "6250,00" } })).firma.beguenstigt, false);
  assert.equal(rechne(firma(2_000_000, { pool: { ...muendlich, beteiligung: "25000,00" } })).firma.beguenstigt, true);
  bricht(firma(2_000_000, { ...klein, pool: { ...pool, beteiligung: "6000,00" } }), /zählt die Anteile aller Mitglieder/);
});

test("Ab 90 % Verwaltungsvermögen ist nichts begünstigt", () => {
  assert.equal(rechne(firma(2_000_000, { verwaltungsvermoegen: [depot(1_799_999)] })).firma.beguenstigt, true);
  const voll = rechne(firma(2_000_000, { verwaltungsvermoegen: [depot(1_800_000)] }));
  assert.deepEqual([voll.firma.beguenstigt, voll.steuerCent], [false, 30_400_000]);
  // Genau 90 % der Gesellschaft: 90.000,09 von 100.000,10 €. Der Anteil von 36 % wäre gerundet 32.400,03 von 36.000,04 €, also knapp weniger
  assert.equal(rechne(firma(100_000.1, { werteFuer: "gesellschaft", uebertragen: "9000,00", verwaltungsvermoegen: [depot(90_000.09)] })).firma.beguenstigt, false);
  const handel = { finanzmittel: "1900000,00", ...schulden(1_500_000) };
  // Mit Betrieb gehen die Schulden ab: 400.000 von 2 Mio. = 20 %. Ohne: 95 %
  const mitBetrieb = rechne(firma(2_000_000, handel));
  assert.deepEqual([mitBetrieb.firma.beguenstigt, mitBetrieb.firma.quoten?.test90], [true, 20]);
  assert.match(mitBetrieb.hinweise.join(), /II R 49\/21.*§ 42 AO/);
  const ohneBetrieb = rechne(firma(2_000_000, { ...handel, hauptzweckBetrieb: false }));
  assert.deepEqual([ohneBetrieb.firma.beguenstigt, ohneBetrieb.firma.quoten?.test90], [false, 95]);
  // Junges Geld und übriges Verwaltungsvermögen mindern die Schulden nicht, der Sockel zählt nicht: 1.800.000 bleiben, 90 %
  assert.equal(rechne(firma(2_000_000, { verwaltungsvermoegen: [depot(300_000)], finanzmittel: "1600000,00", jungeFinanzmittel: "1500000,00", ...schulden(900_000) })).firma.beguenstigt, false);
});

test("Test auf 90 %: Hinweis, wenn es auf Schulden gegen junges Geld ankommt (BFH II R 49/21, III.3.a)", () => {
  const e = (jung: number, schuld: number, rest: object = {}) => rechne(firma(1_000_000, { finanzmittel: "950000,00", jungeFinanzmittel: euro(jung), ...schulden(schuld), ...rest })).firma;
  // Erlasse: 900.000 + (50.000 − 500.000, mindestens 0) = 90 %. Urteil: 950.000 − 500.000 = 45 %
  const strittig = e(900_000, 500_000);
  assert.deepEqual([strittig.beguenstigt, strittig.quoten?.test90], [false, 90]);
  assert.match(strittig.hinweise.join(), /nur 45 % Verwaltungsvermögen/);
  // Urteil genau 90 %: beide gleich. Ein Cent mehr Schulden: nur das Urteil liegt darunter
  assert.doesNotMatch(e(900_000, 50_000).hinweise.join(), /junge Geld/);
  assert.match(e(900_000, 50_000.01).hinweise.join(), /junge Geld/);
  // Unter 90 % auch nach den Erlassen, und ohne Betrieb gehen gar keine Schulden ab
  assert.doesNotMatch(e(899_999, 500_000).hinweise.join(), /junge Geld/);
  assert.doesNotMatch(e(900_000, 500_000, { hauptzweckBetrieb: false }).hinweise.join(), /junge Geld/);
});

test("Test auf 90 %: Beispiel aus den Erlassen vom 19.06.2024", () => {
  // Geld 150.000 − junges 90.000 = 60.000, − Schulden 70.000 = 0, + 90.000 + 210.000 = 300.000 von 500.000 €
  const e = rechne(firma(500_000, { verwaltungsvermoegen: [depot(110_000), depot(100_000, true)], finanzmittel: "150000,00", jungeFinanzmittel: "90000,00", ...schulden(70_000) }));
  assert.equal(e.firma.quoten?.test90, 60);
});

test("Ohne Betrieb gibt es keinen freien Sockel für Geld", () => {
  // Geld 300.000 = 15 % von 2 Mio. Mit Betrieb frei. Ohne: 300.000 − 10 % von 1.700.000 = 130.000
  assert.equal(rechne(firma(2_000_000, { finanzmittel: "300000,00" })).firma.beguenstigtCent, 200_000_000);
  assert.equal(rechne(firma(2_000_000, { finanzmittel: "300000,00", hauptzweckBetrieb: false })).firma.beguenstigtCent, 187_000_000);
});

test("Junges Geld zählt voll, höchstens so viel, wie da ist", () => {
  assert.equal(rechne(firma(2_000_000, { finanzmittel: "50000,00", jungeFinanzmittel: "80000,00", ...schulden(500_000) })).firma.beguenstigtCent, 195_000_000);
});

test("Schulden zählen nur bis zum Durchschnitt, außer der Betrieb hat sie verursacht (§ 13b Abs. 8 ErbStG)", () => {
  // Geld 700.000, Sockel 300.000. Schulden 400.000: nichts bleibt. Nur 100.000: 300.000 − 170.000 = 130.000
  const f = { finanzmittel: "700000,00", schulden: "400000,00", schuldenDurchschnittDreiJahre: "100000,00" };
  assert.equal(rechne(firma(2_000_000, { ...f, schuldenanstiegAusBetrieb: true })).firma.beguenstigtCent, 200_000_000);
  const e = rechne(firma(2_000_000, { ...f, schuldenanstiegAusBetrieb: false }));
  assert.equal(e.firma.beguenstigtCent, 187_000_000);
  assert.match(e.hinweise.join(), /Durchschnitt der letzten drei Jahre/);
  bricht(firma(2_000_000, f), /schuldenanstiegAusBetrieb/);
});

test("26 Mio. € sind die Grenze (§ 13a Abs. 1 ErbStG)", () => {
  assert.equal(rechne(firma(26_000_000)).firma.beguenstigtCent, 2_600_000_000);
  bricht(firma(26_000_001), /13c, 28a/);
});

const jahr = (endetAm: string, gewinn: number, hinzu = 0, ab = 0) => ({ endetAm, gewinn: euro(gewinn), hinzu: hinzu ? [{ was: "Steuern", betrag: euro(hinzu) }] : [], ab: ab ? [{ was: "Einmaliger Ertrag", betrag: euro(ab) }] : [] });
const ertrag = (jahre: object[], rest: object = {}) => {
  const { wert: _, ...f } = firma(1, { werteFuer: "gesellschaft", ertragswert: { jahre, verkaufImLetztenJahr: false, verfahrenPasstNicht: false, nichtNotwendig: "0,00", beteiligungen: "0,00", jungeEinlagen: "0,00", substanzwert: "0,00", ...rest } });
  return f;
};

test("Vereinfachtes Ertragswertverfahren (§§ 199 bis 203 BewG)", () => {
  // 100.000 → 70.000. Ein Verlust von 50.000 wird nicht gekürzt. 90.000 : 3 = 30.000, mal 13,75 = 412.500
  const jahre = [jahr("2024-12-31", 90_000, 30_000, 20_000), jahr("2025-12-31", -50_000), jahr("2026-12-31", 100_000)];
  assert.equal(rechne(ertrag(jahre)).firma.wertCent, 41_250_000);
  assert.equal(rechne(ertrag(jahre, { nichtNotwendig: "10000,00", beteiligungen: "20000,00", jungeEinlagen: "5000,00" })).firma.wertCent, 44_750_000);
  assert.equal(rechne(ertrag(jahre, { substanzwert: "500000,00" })).firma.wertCent, 50_000_000);
  // 40 % des Stammkapitals
  assert.equal(rechne({ ...ertrag(jahre), uebertragen: "10000,00" }).firma.wertCent, 16_500_000);
  bricht(ertrag([jahr("2024-12-31", 10_000), jahr("2025-12-31", -50_000), jahr("2026-12-31", 10_000)]), /keinen Gewinn/);
  bricht(ertrag(jahre.slice(1)), /genau die letzten drei/);
  bricht(ertrag([jahr("2023-12-31", 1), jahr("2024-12-31", 1), jahr("2025-12-31", 1)]), /muss das letzte sein/);
  bricht(ertrag([jahr("2024-06-30", 1), ...jahre.slice(1)]), /volle zwölf Monate/);
  bricht(ertrag(jahre, { verkaufImLetztenJahr: true }), /Verkauf von Anteilen unter Fremden/);
  bricht(ertrag(jahre, { verfahrenPasstNicht: true }), /Gutachten/);
  bricht({ ...ertrag(jahre), wert: "1,00" }, /entweder/);
  // Abweichendes Wirtschaftsjahr über ein Schaltjahr
  assert.equal(rechne(ertrag([jahr("2024-02-29", 100_000), jahr("2025-02-28", 100_000), jahr("2026-02-28", 100_000)])).firma.wertCent, 96_250_000);
});

test("Mindestlohnsumme an jeder Stufe (§ 13a Abs. 3 und 10 ErbStG)", () => {
  const prozent = (beschaeftigte: number, verschonung: string) => rechne(firma(2_000_000, { beschaeftigte, ausgangslohnsumme: "100000,00", verschonung })).firma.ueberwachung?.lohnsumme?.prozent;
  assert.deepEqual([5, 6, 10, 11, 15, 16].map((n) => prozent(n, "85")), [undefined, 250, 250, 300, 300, 400]);
  assert.deepEqual([5, 6, 10, 11, 15, 16].map((n) => prozent(n, "100")), [undefined, 500, 500, 565, 565, 700]);
  assert.equal(rechne(firma(2_000_000, { beschaeftigte: 20, ausgangslohnsumme: "0,00" })).firma.ueberwachung?.lohnsumme, null);
  bricht(firma(2_000_000, { beschaeftigte: 6 }), /ausgangslohnsumme/);
});

test("Fristen nach der Übertragung, mit Wochenende und Feiertagen", () => {
  const u = (am: string, rest: object = {}) => {
    const e = rechne(firma(2_000_000, { beschaeftigte: 6, ausgangslohnsumme: "100000,00", ...rest }), { am }, "2027-12-31");
    return { ...e.firma.ueberwachung, hinweise: e.hinweise.join() };
  };
  // Ende 04.01.2032, sechs Monate später ist der 04.07.2032, ein Sonntag
  const a = u("2027-01-04");
  assert.deepEqual([a.ende, a.lohnsumme?.anzeigeBis, a.ausschuettung?.bis], ["2032-01-04", "2032-07-05", "2031-12-31"]);
  assert.deepEqual(a.zeitraeume?.[3], { von: "2030-01-05", bis: "2031-01-04", bleibt: 3 }); // viertes Jahr: 3/5, H E 13a.19
  // 25.12.2032 ist ein Samstag, der 26. ein Sonntag
  assert.equal(u("2027-06-25").lohnsumme?.anzeigeBis, "2032-12-27");
  // 31.08.2031 + sechs Monate: 29.02.2032, ein Sonntag
  assert.equal(u("2026-08-31").lohnsumme?.anzeigeBis, "2032-03-01");
  const drei = u("2026-07-06");
  assert.equal(drei.lohnsumme?.anzeigeBis, "2032-01-06");
  assert.match(drei.hinweise, /06\.01\.2032 ist in manchen Bundesländern ein Feiertag/);
  assert.equal(u("2027-01-04", { verschonung: "100" }).ende, "2034-01-04");
  assert.equal(u("2027-01-04", { wirtschaftsjahrEnde: "06-30" }).ausschuettung?.bis, "2031-06-30");
  assert.equal(u("2027-03-15", { wirtschaftsjahrEnde: "02-28" }).ausschuettung?.bis, "2032-02-29");
  bricht(firma(2_000_000, { wirtschaftsjahrEnde: "02-30" }), /wirtschaftsjahrEnde/);
});

test("Jährliche Prüfung: Löhne und Ausschüttungen", () => {
  const stand = (bis: string, lohnsumme: number, ausschuettungen: number, heute: string) => rechne(
    firma(2_000_000, { beschaeftigte: 20, ausgangslohnsumme: "100000,00", stand: { bis, lohnsumme: euro(lohnsumme), ausschuettungenBis: bis < "2031-12-31" ? bis : "2031-12-31", ausschuettungen: euro(ausschuettungen), gewinneUndEinlagen: "80000,00" } }), {}, heute);
  const unterwegs = stand("2027-12-31", 90_000, 230_000, "2028-02-01");
  assert.deepEqual([unterwegs.firma.ueberwachung?.lohnsumme?.fehltCent, unterwegs.firma.ueberwachung?.ausschuettung.zuVielCent], [31_000_000, 0]);
  assert.doesNotMatch(unterwegs.hinweise.join(), /verfehlt|über der Grenze/);
  const zuViel = stand("2027-12-31", 90_000, 230_000.01, "2028-02-01");
  assert.equal(zuViel.firma.ueberwachung?.ausschuettung.zuVielCent, 1);
  assert.match(zuViel.hinweise.join(), /bis 31\.12\.2031 zählen noch dagegen\. Bleibt es dabei, ist das ein Verstoß/);
  assert.match(stand("2032-01-04", 399_999, 0, "2032-02-01").hinweise.join(), /um 1,00 € verfehlt.*bis 05\.07\.2032\./);
  assert.match(stand("2032-01-04", 399_999, 0, "2032-07-06").hinweise.join(), /abgelaufen, hol es sofort nach/);
  assert.doesNotMatch(stand("2032-01-04", 400_000, 0, "2032-02-01").hinweise.join(), /verfehlt/);
  bricht(firma(2_000_000, { stand: { bis: "2028-01-01", lohnsumme: "0,00", ausschuettungenBis: "2027-02-01", ausschuettungen: "0,00", gewinneUndEinlagen: "0,00" } }), /„bis“ liegt in der Zukunft/);
});

test("Löhne und Ausschüttungen haben eigene Enden (§ 13a Abs. 3 und Abs. 6 Satz 1 Nr. 3 ErbStG)", () => {
  // Übertragung 04.01.2027: Löhne bis 04.01.2032, Ausschüttungen bis 31.12.2031
  const stand = (rest: object) => firma(2_000_000, { stand: { bis: "2032-01-04", lohnsumme: "0,00", ausschuettungenBis: "2031-12-31", ausschuettungen: "200000,00", gewinneUndEinlagen: "0,00", ...rest } });
  const spaeter = (f: object) => rechne(f, {}, "2032-02-01");
  const e = spaeter(stand({}));
  assert.equal(e.firma.ueberwachung?.ausschuettung.zuVielCent, 5_000_000);
  assert.match(e.hinweise.join(), /50\.000,00 € über der Grenze\. Das ist ein Verstoß/);
  assert.equal(spaeter(stand({ ausschuettungen: "150000,00" })).firma.ueberwachung?.ausschuettung.zuVielCent, 0);
  // Gewinn aus 2032 könnte den Verstoß verdecken, eine Ausschüttung aus 2032 ihn vortäuschen
  assert.throws(() => spaeter(stand({ ausschuettungenBis: "2032-01-01", gewinneUndEinlagen: "100000,00" })), /nur bis 31\.12\.2031/);
  assert.throws(() => spaeter(stand({ bis: "2032-01-05" })), /Löhne zählen nur bis 04\.01\.2032/);
});

test("Ausschüttung bis zur Höhe des nicht begünstigten Teils: offen, kein behaupteter Verstoß (R E 13a.15)", () => {
  // Nicht begünstigt: 300.000 − 10 % von 1.700.000 = 130.000. Offen zwischen 150.000 und 280.000 €
  const mit = (ausschuettungen: number) => rechne(firma(2_000_000, { verwaltungsvermoegen: [depot(300_000)], stand: { bis: "2031-12-31", lohnsumme: "0,00", ausschuettungenBis: "2031-12-31", ausschuettungen: euro(ausschuettungen), gewinneUndEinlagen: "0,00" } }), {}, "2032-02-01");
  assert.equal(mit(280_000).firma.ueberwachung?.ausschuettung.offenCent, 13_000_000);
  assert.match(mit(280_000).hinweise.join(), /Ob das schadet, ist offen/);
  assert.doesNotMatch(mit(280_000).hinweise.join(), /Das ist ein Verstoß/);
  assert.match(mit(280_000.01).hinweise.join(), /Das ist ein Verstoß/);
  assert.doesNotMatch(mit(150_000).hinweise.join(), /über der Grenze/);
});

test("Kosten und Schulden neben dem Firmenanteil (§ 10 Abs. 6a ErbStG, R E 7.4 Abs. 4)", () => {
  // Notar voll: 600.000 − 10.000 − 400.000 = 190.000 €, 11 % = 20.900
  assert.equal(rechne(firma(4_000_000), { abzuege: [{ was: "Notar", betrag: "10000,00", art: "kosten" }] }).steuerCent, 2_090_000);
  const erbe = (abzuege: object[], rest: object = {}) => rechne(firma(2_000_000), {
    art: "erbfall", urkunde: "keine", bekanntSeit: "2027-01-10", geburtstag: "1980-01-01", versorgungsbezuege: false, erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" }, positionen: [{ was: "Konto", betrag: "500000,00" }], abzuege, ...rest,
  });
  // 2.000.000 von 2.500.000 € sind begünstigt: 80.000 von 100.000 €. Davon frei 1.775.000/2.000.000 = 71.000, es zählen 29.000
  // 225.000 + 500.000 − 29.000 − 15.000 − 400.000 = 281.000 €, 11 % = 30.910
  const schuld = [{ was: "Steuerschulden", betrag: "100000,00", art: "allgemein" }];
  const e = erbe(schuld);
  assert.equal(schritt(e, /^Nicht abziehbar/), 7_100_000);
  assert.equal(e.steuerCent, 3_091_000);
  // Autokredit 100.000 zuerst ab: 2.000.000 von 2.400.000 €. 48.000 → 40.000, davon 35.500 nicht abziehbar
  assert.equal(schritt(erbe([{ was: "Autokredit", betrag: "100000,00", art: "position" }, { was: "Steuerschulden", betrag: "48000,00", art: "allgemein" }]), /^Nicht abziehbar/), 3_550_000);
  // Bruder: 681.000 − 20.000 = 661.000 €. Klasse II 150.000 + 30.500 = 180.500, Klasse I 90.000 + 30.500 = 120.500 (Härteausgleich)
  // Anteil 225.000 : 725.000 = 31,04 %, ohne Abzug der Steuerschulden. 56.028 − 37.403 = 18.625
  assert.equal(erbe(schuld, { verhaeltnis: "geschwister", geburtstag: undefined, versorgungsbezuege: undefined }).steuerCent, 16_187_500);
  // Dazu ein vermietetes Haus: 600.000, 60.000 frei, vom Kredit 100.000 zählen 90.000, bleiben 450.000. Nach eigenem Kredit ist es 500.000 wert
  // 300.000 Steuerschulden auf 2.000.000 + 500.000 + 500.000: Firma 200.000, davon 177.500 nicht. Haus 50.000, davon 5.000 nicht. Konto 50.000 voll
  const haus = { was: "Haus", wert: "600000,00", wertLaut: "bescheid", anteil: "1/1", flaechen: { gesamt: "100,00", vermietet: "100,00" }, familienheim: null, schulden: [{ was: "Kredit", betrag: "100000,00" }], nutzungsrecht: null, gekauftAm: null, weitergabe: false };
  const viel = [{ was: "Steuerschulden", betrag: "300000,00", art: "allgemein" }];
  const alles = erbe(viel, { immobilien: [haus], urkunde: "testament-eroeffnet" });
  assert.equal(schritt(alles, /^Nicht abziehbar/), 18_250_000);
  // 225.000 + 450.000 + 500.000 − 117.500 − 15.000 = 1.042.500. Minus 400.000 = 642.500 €: 90.000 + die Hälfte von 42.500 = 111.250 (Härteausgleich)
  assert.deepEqual([alles.wertCent, alles.steuerCent, alles.anzeige.noetig], [104_250_000, 11_125_000, true]);
  // Bruder: 1.022.500 €. 30 % = 306.750, Klasse I 19 % = 194.275. Anteil 225.000 : 1.175.000 = 19,15 %: 58.743 − 37.203 = 21.540
  assert.equal(erbe(viel, { immobilien: [haus], verhaeltnis: "geschwister", geburtstag: undefined, versorgungsbezuege: undefined }).steuerCent, 28_521_000);
  bricht(firma(1_000_000), /art/, { abzuege: [{ was: "Notar", betrag: "1000,00" }] });
  bricht(firma(1_000_000), /nur „kosten“ und „position“/, { abzuege: [{ was: "Abfindung", betrag: "1000,00", art: "allgemein" }] });
  assert.throws(() => erbe([{ was: "Notar", betrag: "1000,00", art: "kosten" }]), /gehören zu „erbfallkosten“/);
  assert.throws(() => erbe([{ was: "Kredit", betrag: "500000,01", art: "position" }]), /höher als alle „positionen“/);
  assert.throws(() => erbe([{ was: "Schulden", betrag: "2500000,01", art: "allgemein" }]), /höher als alles/);
});

test("Geerbter GmbH-Anteil: Anzeige auch nach eröffnetem Testament (§ 30 Abs. 3 Satz 1 ErbStG)", () => {
  const e = rechne(firma(900_000), { art: "erbfall", verhaeltnis: "geschwister", urkunde: "testament-eroeffnet", bekanntSeit: "2027-01-10", erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" } });
  // 10.04.2027 ist ein Samstag
  assert.deepEqual([e.anzeige.noetig, e.anzeige.frist], [true, "2027-04-12"]);
  assert.match(e.brief ?? "", /Geschäftsanteil an Erfunden GmbH, Nennbetrag 25\.000,00 €: 900\.000,00 €/);
});

test("Firmenanteil und Witwenrente: Die Rente kürzt nur den Versorgungsfreibetrag (§ 17 ErbStG)", () => {
  const witwe = {
    art: "erbfall", verhaeltnis: "ehepartner", urkunde: "keine", bekanntSeit: "2027-01-10", erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" }, positionen: [{ was: "Konto", betrag: "300000,00" }], versorgungsbezuege: true,
    versorgung: { geburtstag: "1960-03-01", geschlecht: "frau", renten: [{ was: "Rente", monatlich: "1000,00", zusatzImJahr: "0,00", dauer: "befristet", von: "2027-02-01", bis: "2037-01-31" }], einmalig: [], steuerpflichtig: false, aenderungSicher: false },
  };
  // Zehn Jahre: 12.000 × 7,745 = 92.940. Frei bleiben 256.000 − 92.940 = 163.060
  // Firma 600.000 + Konto 300.000 − 163.060 − 500.000 = 236.940, abgerundet 236.900, 11 %
  const e = rechne(firma(4_000_000), witwe);
  assert.deepEqual([e.firma.restCent, schritt(e, /^Bleibt vom Versorgungsfreibetrag/), e.steuerCent], [60_000_000, 16_306_000, 2_605_900]);
});

test("Firmenanteil zusammen mit Immobilien oder Steuer im Ausland bricht ab", () => {
  const haus = { was: "Ferienhaus", staat: "ES", art: "immobilie", wert: "200000,00", befreiung: null, schulden: [] };
  bricht(firma(2_000_000), /zusammen mit „ausland“ wird nicht unterstützt.*Weglassen darfst du/, { auslandsvermoegen: true, ausland: { vermoegen: [haus], steuern: [] } });
});

test("Firmenanteil: Die Zeilen der Steuererklärung brechen ab, eine Adoption ändert nur das Verhältnis", () => {
  bricht(firma(2_000_000), /„erklaerung“ zusammen mit „firmenanteil“ wird nicht unterstützt/, { erklaerung: { erwerbAls: "schenkung" } });
  const adoption = { wer: "empfaenger", wirkung: "kind", familie: "neue", am: "2010-05-03", deutschesGericht: true, aufgehoben: false, weitereAdoption: false };
  // Wie jedes Kind: 600.000 − 400.000 = 200.000 €, 11 %
  assert.equal(rechne(firma(4_000_000), { adoption }).steuerCent, 2_200_000);
});

test("Was nicht sicher geht, bricht ab", () => {
  for (const [frage, text] of Object.entries(FIRMENANTEIL_AUSSCHLUESSE)) assert.throws(() => rechne(firma(1_000_000, { ausschluss: { ...nein(FIRMENANTEIL_AUSSCHLUESSE), [frage]: true } })), (x) => x instanceof SteuernFehler && x.message.includes(text), frage);
  bricht(firma(1_000_000), /nur mit Notar/, { urkunde: "keine" });
  bricht(firma(1_000_000, { toechter: "fehlt" }), /§ 13b Abs\. 9/);
  bricht(firma(1_000_000, { uebertragen: "25001,00" }), /uebertragen/);
  bricht(firma(1_000_000), /Ein Anteil an genau einer GmbH/, { ausschluss: { ...nein(SCHENKUNG_AUSSCHLUESSE), betrieb: true } });
  assert.match(rechne(firma(1_000_000)).hinweise[0] ?? "", /Bundesverfassungsgericht.*1 BvR 804\/22/);
});

test("Firmenanteil zusammen mit Hausrat, Pflege, Zugewinn, üblichem Geschenk oder übernommener Steuer bricht ab", () => {
  const gegenstaende = { hausrat: "1000,00", andere: "0,00", nichtBefreites: false, frueherBefreit: false };
  const pflege = { stunden: 100, erhalten: "0,00", geleistet: true, vertrag: false, frueherBefreit: false };
  bricht(firma(2_000_000), /zusammen mit „gegenstaende“ wird noch nicht unterstützt.*unter „positionen“ ein/, { gegenstaende });
  bricht(firma(2_000_000), /zusammen mit „pflege“, „steuerUebernahme“ wird noch nicht unterstützt.*Steuerberatung sicher/, { pflege, steuerUebernahme: true });
  bricht(firma(2_000_000), /zusammen mit „steuerfrei“ wird noch nicht unterstützt/, { positionen: [{ was: "Uhr", betrag: "500,00", steuerfrei: "gelegenheitsgeschenk" }, { was: "Geld", betrag: "500,00" }] });
  const stand = { anfang: "0,00", dazu: [], ende: "2000000,00" };
  const zugewinn = { zugewinngemeinschaft: true, erbeOderVermaechtnis: true, geschenkeUntereinander: false, vermoegenVermindert: false, beginn: "1995-06-01", verstorbener: stand, ueberlebender: stand, vertraege: "0,00", steuerwert: "2000000,00", indexTodesjahr: "123,0" };
  bricht(firma(2_000_000), /zusammen mit „zugewinn“ wird noch nicht unterstützt/, { art: "erbfall", verhaeltnis: "ehepartner", urkunde: "keine", bekanntSeit: "2027-01-10", versorgungsbezuege: false, erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" }, zugewinn });
});
