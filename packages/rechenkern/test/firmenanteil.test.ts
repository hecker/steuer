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
  assert.equal(eins.firma.quoten?.test90, 10);
  const zwei = rechne(firma(1_800_000, { verwaltungsvermoegen: [depot(112_500), depot(12_500, true)], finanzmittel: "85000,00", jungeFinanzmittel: "20000,00", ...schulden(490_000) }));
  assert.equal(schritt(zwei, /^Anteilige übrige Schulden/), -2_148_900);
  assert.equal(zwei.firma.beguenstigtCent, 176_750_000);
  assert.equal(zwei.firma.quoten?.test90, 11.67);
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
  for (const fehlt of [{ beteiligung: "6250,00" }, { verfuegung: false }, { stimmrecht: false }, { schriftlichAmStichtag: false }]) assert.equal(rechne(firma(2_000_000, { ...klein, pool: { ...pool, ...fehlt } })).firma.beguenstigt, false);
  bricht(firma(2_000_000, { ...klein, pool: { ...pool, beteiligung: "6000,00" } }), /zählt die Anteile aller Mitglieder/);
});

test("Ab 90 % Verwaltungsvermögen ist nichts begünstigt, bei strittigen Schulden Abbruch", () => {
  assert.equal(rechne(firma(2_000_000, { verwaltungsvermoegen: [depot(1_799_999)] })).firma.beguenstigt, true);
  const voll = rechne(firma(2_000_000, { verwaltungsvermoegen: [depot(1_800_000)] }));
  assert.deepEqual([voll.firma.beguenstigt, voll.steuerCent], [false, 30_400_000]);
  const handel = { finanzmittel: "1900000,00", ...schulden(1_500_000) };
  bricht(firma(2_000_000, handel), /II R 49\/21/);
  assert.equal(rechne(firma(2_000_000, { ...handel, hauptzweckBetrieb: false })).firma.beguenstigt, false);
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
    firma(2_000_000, { beschaeftigte: 20, ausgangslohnsumme: "100000,00", stand: { bis, lohnsumme: euro(lohnsumme), ausschuettungen: euro(ausschuettungen), gewinneUndEinlagen: "80000,00" } }), {}, heute);
  const unterwegs = stand("2027-12-31", 90_000, 230_000, "2028-02-01");
  assert.deepEqual([unterwegs.firma.ueberwachung?.lohnsumme?.fehltCent, unterwegs.firma.ueberwachung?.ausschuettung.zuVielCent], [31_000_000, 0]);
  assert.doesNotMatch(unterwegs.hinweise.join(), /verfehlt|zu viel ausgeschüttet/);
  const zuViel = stand("2027-12-31", 90_000, 230_000.01, "2028-02-01");
  assert.equal(zuViel.firma.ueberwachung?.ausschuettung.zuVielCent, 1);
  assert.match(zuViel.hinweise.join(), /Bleibt es bis 31\.12\.2031 dabei/);
  assert.match(stand("2032-01-04", 399_999, 0, "2032-02-01").hinweise.join(), /um 1,00 € verfehlt.*bis 05\.07\.2032\./);
  assert.match(stand("2032-01-04", 399_999, 0, "2032-07-06").hinweise.join(), /abgelaufen, hol es sofort nach/);
  assert.doesNotMatch(stand("2032-01-04", 400_000, 0, "2032-02-01").hinweise.join(), /verfehlt/);
  bricht(firma(2_000_000, { stand: { bis: "2028-01-01", lohnsumme: "0,00", ausschuettungen: "0,00", gewinneUndEinlagen: "0,00" } }), /in der Zukunft/);
});

test("Geerbter GmbH-Anteil: Anzeige auch nach eröffnetem Testament (§ 30 Abs. 3 Satz 1 ErbStG)", () => {
  const e = rechne(firma(900_000), { art: "erbfall", verhaeltnis: "geschwister", urkunde: "testament-eroeffnet", bekanntSeit: "2027-01-10", erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" } });
  // 10.04.2027 ist ein Samstag
  assert.deepEqual([e.anzeige.noetig, e.anzeige.frist], [true, "2027-04-12"]);
  assert.match(e.brief ?? "", /Geschäftsanteil an Erfunden GmbH, Nennbetrag 25\.000,00 €: 900\.000,00 €/);
});

test("Was nicht sicher geht, bricht ab", () => {
  for (const [frage, text] of Object.entries(FIRMENANTEIL_AUSSCHLUESSE)) assert.throws(() => rechne(firma(1_000_000, { ausschluss: { ...nein(FIRMENANTEIL_AUSSCHLUESSE), [frage]: true } })), (x) => x instanceof SteuernFehler && x.message.includes(text), frage);
  bricht(firma(1_000_000), /nur mit Notar/, { urkunde: "keine" });
  bricht(firma(1_000_000), /Abs\. 6a/, { abzuege: [{ was: "Darlehen", betrag: "1000,00" }] });
  bricht(firma(1_000_000, { toechter: "fehlt" }), /§ 13b Abs\. 9/);
  bricht(firma(1_000_000, { uebertragen: "25001,00" }), /uebertragen/);
  bricht(firma(1_000_000), /Ein Anteil an genau einer GmbH/, { ausschluss: { ...nein(SCHENKUNG_AUSSCHLUESSE), betrieb: true } });
  assert.match(rechne(firma(1_000_000)).hinweise[0] ?? "", /Bundesverfassungsgericht.*1 BvR 804\/22/);
});
