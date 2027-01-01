import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRMENANTEIL_AUSSCHLUESSE, SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";

const nein = (fragen: object) => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const euro = (n: number): string => n.toFixed(2);

/** Übertragung am 04.01.2027. Jahr 1 endet am 04.01.2028, die Frist am 04.01.2032 */
const rechne = (wert: number, rest: object = {}, fall: object = {}, heute = "2034-06-30") => {
  const e = berechneSchenkung(JSON.stringify({
    format: "steuern-schenkung/1", art: "schenkung", von: "Ada Erfunden", an: "Bo Erfunden", am: "2027-01-04", verhaeltnis: "kind", urkunde: "deutscher-notar", auslandsvermoegen: false,
    firmenanteil: {
      gesellschaft: "Erfunden GmbH", stammkapital: "40000,00", beteiligungVorher: "40000,00", uebertragen: "40000,00", verschonung: "85", hauptzweckBetrieb: true, werteFuer: "anteil",
      wert: euro(wert), toechter: "keine", verwaltungsvermoegen: [], finanzmittel: "0,00", jungeFinanzmittel: "0,00", schulden: "0,00", schuldenDurchschnittDreiJahre: "0,00",
      beschaeftigte: 3, wirtschaftsjahrEnde: "12-31", ausschluss: nein(FIRMENANTEIL_AUSSCHLUESSE), ...rest,
    },
    positionen: [], abzuege: [], fruehere: [], ausschluss: nein(SCHENKUNG_AUSSCHLUESSE), ...fall,
  }), heute);
  const s = (text: RegExp): number | undefined => e.nachsteuer?.rechnung.flatMap((r) => r.schritte).find((x) => text.test(x.text))?.betragCent;
  return { ...e, n: e.nachsteuer, s, frei: (s(/^Steuerfrei bleiben/) ?? 0) / 100 };
};
const bricht = (meldung: RegExp, ...a: Parameters<typeof rechne>) => assert.throws(() => rechne(...a), (x) => x instanceof SteuernFehler && meldung.test(x.message));
const verkauf = (am: string, nennbetrag = 40_000, rest: object = {}) => ({ verkaeufe: [{ am, nennbetrag: euro(nennbetrag), erloesNeuAngelegt: false }], vorherGehalten: "0,00", aufgeloestAm: null, ...rest });
const stand = (bis: string, lohnsumme: number, ausschuettungen = 0) => ({ bis, lohnsumme: euro(lohnsumme), ausschuettungenBis: bis > "2031-12-31" ? "2031-12-31" : bis, ausschuettungen: euro(ausschuettungen), gewinneUndEinlagen: "0,00" });
/** Mindestens 400 % von 100.000 € */
const loehne = { beschaeftigte: 20, ausgangslohnsumme: "100000,00" };

test("Teil verkauft: amtliches Beispiel H E 13a.19, Beispiel 1", () => {
  // 1.200.000 €, im vierten Jahr ein Drittel (400.000 €) verkauft. Zu versteuern 196.000 € statt 45.000 €
  const e = rechne(1_200_000, { stammkapital: "30000,00", beteiligungVorher: "30000,00", uebertragen: "30000,00", verstoss: verkauf("2030-06-03", 10_000) });
  assert.equal(e.firmenanteil?.restCent, 4_500_000);
  assert.equal(1_200_000 - e.frei, 196_000);
  assert.equal(e.s(/^Abzugsbetrag/), 12_000_000);
  // Unter dem Freibetrag von 400.000 €: keine Nachsteuer, aber Anzeige
  assert.deepEqual([e.n?.nachsteuerCent, e.n?.anzeigen], [0, [{ was: "Verkauf vom 03.06.2030", bis: "2030-07-03" }]]);
});

test("Ganz verkauft und zu wenig Lohn: H E 13a.19, Beispiel 2, und was daran offen ist", () => {
  const e = rechne(4_000_000, { ...loehne, verstoss: verkauf("2030-06-03"), stand: stand("2030-06-03", 220_000) });
  assert.equal(e.frei, 1_870_000);
  // 2.130.000 − 400.000 = 1.730.000 €, 19 % = 328.700. Bisher 200.000 € zu 11 % = 22.000
  assert.deepEqual([e.steuerCent, e.n?.neueSteuerCent, e.n?.nachsteuerCent], [2_200_000, 32_870_000, 30_670_000]);
  // Ohne die Löhne: 2.040.000 € frei. 1.560.000 €, 19 % = 296.400, minus 22.000 = 274.400
  assert.equal(e.n?.mindestensCent, 27_440_000);
  assert.match(e.n?.offeneRechtsfragen.join() ?? "", /nach dem Verkauf oder der Auflösung noch zahlt/);
  // Genug Lohn: nichts offen
  const genug = rechne(4_000_000, { ...loehne, verstoss: verkauf("2030-06-03"), stand: stand("2030-06-03", 240_000) });
  assert.deepEqual([genug.n?.nachsteuerCent, genug.n?.mindestensCent, genug.n?.offeneRechtsfragen], [27_440_000, null, []]);
  bricht(/bis“ den 03\.06\.2030/, 4_000_000, { ...loehne, verstoss: verkauf("2030-06-03") });
  bricht(/bis“ den 03\.06\.2030/, 4_000_000, { ...loehne, verstoss: verkauf("2030-06-03"), stand: stand("2030-12-31", 220_000) });
});

test("Teil verkauft und zu wenig Lohn: H E 13a.19, Beispiele 3 und 4", () => {
  // 1.500.000 von 4.000.000 € im dritten Jahr
  const drei = rechne(4_000_000, { verstoss: verkauf("2029-06-04", 15_000) });
  assert.equal(4_000_000 - drei.frei, 1_327_500);
  const vier = rechne(4_000_000, { ...loehne, verstoss: verkauf("2029-06-04", 15_000), stand: stand("2032-01-04", 300_000) });
  assert.equal(4_000_000 - vier.frei, 1_412_500);
  // 1.412.500 − 400.000 = 1.012.500 €, 19 % = 192.375, minus 22.000
  assert.deepEqual([vier.n?.nachsteuerCent, vier.n?.mindestensCent], [17_037_500, null]);
  assert.deepEqual(vier.n?.anzeigen.map((a) => a.bis), ["2029-07-04", "2032-07-05"]);
});

test("Zu viel ausgeschüttet: Beispiel H E 13a.15, ohne Kürzung nach Jahren", () => {
  // 350.000 ohne Gewinn: 200.000 € über der Grenze. 770.000 − 400.000 = 370.000 €, 15 % = 55.500, minus 22.000
  const e = rechne(4_000_000, { stand: stand("2031-12-31", 0, 350_000) });
  assert.deepEqual([e.n?.neueSteuerCent, e.n?.nachsteuerCent, e.n?.mindestensCent], [5_550_000, 3_350_000, null]);
  // 31.01.2032 ist ein Samstag
  assert.equal(e.n?.anzeigen[0]?.bis, "2032-02-02");
  assert.equal(rechne(4_000_000, { stand: stand("2031-12-31", 0, 150_000) }).n, null);
  // Vor dem Ende zählen Gewinne noch dagegen: noch keine Nachsteuer
  assert.equal(rechne(4_000_000, { stand: stand("2030-12-31", 0, 350_000) }).n, null);
});

test("Ausschüttung mit nicht begünstigtem Teil: die Spanne steht im Ergebnis", () => {
  // Wertpapiere 760.000: frei sind 10 % von 3.240.000 = 324.000. Nicht begünstigt 436.000, begünstigt 3.564.000, davon 534.600 zu versteuern
  // Bisher 534.600 + 436.000 − 400.000 = 570.600 €, 15 % = 85.590, höchstens 33.000 + 50 % von 270.600
  const wertpapiere = [{ art: "wertpapiere", was: "Depot", betrag: "760000,00", unterZweiJahre: false }];
  const e = rechne(4_000_000, { verwaltungsvermoegen: wertpapiere, stand: stand("2031-12-31", 0, 350_000) });
  assert.equal(e.steuerCent, 8_559_000);
  // 200.000 € mehr, davon waren 170.000 € frei: 740.600 €, 19 % = 140.714, mit Härteausgleich 90.000 + 50 % von 140.600 = 160.300, also 140.714
  assert.deepEqual([e.n?.nachsteuerCent, e.n?.mindestensCent], [5_512_400, 0]);
  assert.match(e.n?.offeneRechtsfragen.join() ?? "", /436\.000,00 €/);
  // 486.000 € über der Grenze: mindestens 50.000 € schaden. 42.500 € mehr: 613.100 €, 90.000 + 50 % von 13.100 = 96.550, minus 85.590
  assert.equal(rechne(4_000_000, { verwaltungsvermoegen: wertpapiere, stand: stand("2031-12-31", 0, 636_000) }).n?.mindestensCent, 1_096_000);
});

test("Nur zu wenig Lohn: der Abzugsbetrag bleibt (R E 13a.19 Abs. 2)", () => {
  // 10 % fehlen: 1.700.000 → 1.530.000 €, Abzugsbetrag 75.000. Zu versteuern 395.000 €
  const e = rechne(2_000_000, { ...loehne, stand: stand("2032-01-04", 360_000) });
  assert.deepEqual([e.frei, e.n?.nachsteuerCent, e.s(/^Abzugsbetrag/)], [1_605_000, 0, 7_500_000]);
  // 20 % fehlen: 1.360.000 + 75.000 frei. 565.000 − 400.000 = 165.000 €, 11 % = 18.150
  const mehr = rechne(2_000_000, { ...loehne, stand: stand("2032-01-04", 320_000) });
  assert.equal(mehr.n?.nachsteuerCent, 1_815_000);
  assert.match(mehr.n?.gruende.join() ?? "", /das sind 20 %/);
  assert.equal(rechne(2_000_000, { ...loehne, stand: stand("2032-01-04", 400_000) }).n, null);
  assert.equal(rechne(2_000_000, { ...loehne, stand: stand("2031-12-31", 0) }).n, null);
});

test("Entlastung nach § 19a Abs. 5 fällt für den verkauften Teil weg: H E 19a.3", () => {
  // Erbe in Klasse III: 400.000 von 1.600.000 € im vierten Jahr verkauft, dazu 750.000 € Konto, Pauschale damals 10.300 €
  const erbfall = { art: "erbfall", verhaeltnis: "sonstige", urkunde: "keine", bekanntSeit: "2027-01-10", erbfallkosten: { nachgewiesen: "0,00", pauschale: "10300,00" }, positionen: [{ was: "Konto", betrag: "750000,00" }] };
  const e = rechne(1_600_000, { verstoss: verkauf("2030-06-03", 10_000) }, erbfall);
  assert.deepEqual([e.steuerCent, e.n?.neueSteuerCent, e.s(/^Entlastung$/)], [24_206_200, 28_340_100, 480_900]);
  // Nichte, alles im ersten Jahr verkauft: keine Befreiung, keine Entlastung. 2.000.000 − 20.000 = 1.980.000 €, 30 % = 594.000. Bisher 22.550
  const alles = rechne(2_000_000, { verstoss: verkauf("2028-01-04") }, { verhaeltnis: "nichte-neffe" });
  assert.deepEqual([alles.steuerCent, alles.n?.nachsteuerCent], [2_255_000, 57_145_000]);
});

test("Zu wenig Lohn in Steuerklasse II: Höhe der Entlastung ist offen", () => {
  // 20 % fehlen: 565.000 − 20.000 = 545.000 €. Klasse II 25 % = 136.250, Härteausgleich 60.000 + 50 % von 245.000 = 182.500, also 136.250
  // Klasse I 15 % = 81.750. Nur der Anteil: Entlastung 54.500. Bleibt sie wie bisher (41.000 − 22.550 = 18.450): 117.800
  const e = rechne(2_000_000, { ...loehne, stand: stand("2032-01-04", 320_000) }, { verhaeltnis: "nichte-neffe" });
  assert.deepEqual([e.steuerCent, e.n?.neueSteuerCent, e.n?.nachsteuerCent, e.n?.mindestensCent], [2_255_000, 11_780_000, 9_525_000, 5_920_000]);
  bricht(/§ 19a ErbStG/, 4_000_000, { ...loehne, verstoss: verkauf("2029-06-04", 15_000), stand: stand("2032-01-04", 300_000) }, { verhaeltnis: "nichte-neffe" });
});

test("Jahre zählen ab dem Tag der Übertragung, der Jahrestag gehört noch zum alten Jahr", () => {
  const teile = (am: string, rest: object = {}) => /bleiben (\d) von (\d)/.exec(rechne(4_000_000, { verstoss: verkauf(am), ...rest }).n?.gruende.join() ?? "")?.slice(1).join("/");
  assert.deepEqual(["2027-01-05", "2028-01-04", "2028-01-05", "2032-01-04"].map((am) => teile(am)), ["0/5", "0/5", "1/5", "4/5"]);
  assert.equal(teile("2034-01-04", { verschonung: "100" }), "6/7");
  const danach = rechne(4_000_000, { verstoss: verkauf("2032-01-05") });
  assert.equal(danach.n, null);
  assert.match(danach.hinweise.join(), /nach der Behaltensfrist und ist kein Verstoß/);
  // 100 %: 1/7 von 4.000.000 fällt weg, aufgerundet bleiben 3.428.572 €. 571.428 − 400.000 = 171.400 €, 11 % = 18.854
  assert.equal(rechne(4_000_000, { verschonung: "100", verstoss: verkauf("2034-01-04") }).n?.nachsteuerCent, 1_885_400);
});

test("Eigene alte Anteile gelten zuerst als verkauft (R E 13a.16 Abs. 1 Satz 3, H E 13a.16)", () => {
  // Wie im Beispiel: 30 % vorher, 30 % dazu, 40 % verkauft: 10 % betroffen
  const f = { stammkapital: "100000,00", beteiligungVorher: "30000,00", uebertragen: "30000,00" };
  const e = rechne(3_000_000, { ...f, verstoss: verkauf("2030-06-03", 40_000, { vorherGehalten: "30000,00" }) });
  assert.equal(e.s(/betroffener Wert/), -100_000_000);
  const nurEigene = rechne(3_000_000, { ...f, verstoss: verkauf("2030-06-03", 30_000, { vorherGehalten: "30000,00" }) });
  assert.equal(nurEigene.n, null);
  assert.match(nurEigene.hinweise.join(), /30\.000,00 € Nennbetrag gelten als Anteile, die dir schon vorher gehörten/);
  bricht(/Verkauft ist mehr/, 3_000_000, { ...f, verstoss: verkauf("2030-06-03", 60_000.01, { vorherGehalten: "30000,00" }) });
});

test("Auflösung der Gesellschaft, auch nach einem Verkauf in Teilen", () => {
  const allein = rechne(4_000_000, { verstoss: { verkaeufe: [], aufgeloestAm: "2030-06-03" } });
  assert.deepEqual([allein.frei, allein.n?.ganzWeg], [2_040_000, true]);
  // Ein Viertel im ersten Jahr: nichts bleibt. Der Rest im vierten: 2.550.000 · 3/5 = 1.530.000
  const beides = rechne(4_000_000, { verstoss: { ...verkauf("2027-06-01", 10_000), aufgeloestAm: "2030-06-03" } });
  assert.equal(beides.frei, 1_530_000);
  assert.deepEqual(beides.n?.anzeigen.map((a) => a.bis), ["2027-07-01", "2030-07-03"]);
});

test("Fristen: Wochenende, Feiertag, abgelaufen, neu anlegen", () => {
  const n = (am: string, heute = "2034-06-30") => rechne(4_000_000, { verstoss: verkauf(am) }, {}, heute).n;
  // 30.11.2030 ein Samstag, 01.12. Sonntag. 01.04.2029 ist Ostersonntag, 02.04. Ostermontag
  assert.equal(n("2030-10-30")?.anzeigen[0]?.bis, "2030-12-02");
  assert.equal(n("2029-03-01")?.anzeigen[0]?.bis, "2029-04-03");
  assert.match(n("2030-10-30")?.hinweise[0] ?? "", /am 02\.12\.2030 abgelaufen/);
  const frisch = n("2030-10-30", "2030-11-15")?.hinweise.join() ?? "";
  assert.doesNotMatch(frisch, /abgelaufen/);
  assert.match(frisch, /bis 30\.04\.2031 wieder in begünstigtes Vermögen/);
  assert.match(n("2027-12-06")?.hinweise.join() ?? "", /06\.01\.2028 ist in manchen Bundesländern ein Feiertag/);
});

test("Schulden im Erbfall: mehr steuerpflichtig heißt mehr Abzug (§ 10 Abs. 6a ErbStG)", () => {
  const e = rechne(2_000_000, { verstoss: verkauf("2027-06-01") }, {
    art: "erbfall", urkunde: "keine", bekanntSeit: "2027-01-10", geburtstag: "1980-01-01", versorgungsbezuege: false, erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" },
    positionen: [{ was: "Konto", betrag: "500000,00" }], abzuege: [{ was: "Steuerschulden", betrag: "100000,00", art: "allgemein" }],
  });
  // Nichts mehr frei, also alle Schulden ab: 2.500.000 − 100.000 − 15.000 − 400.000 = 1.985.000 €, 19 % = 377.150. Bisher 30.910
  assert.deepEqual([e.steuerCent, e.n?.nachsteuerCent], [3_091_000, 34_624_000]);
});

test("Was nicht sicher geht, bricht ab", () => {
  bricht(/verkauft oder die Firma aufgelöst, und die Ausschüttungen/, 4_000_000, { verstoss: verkauf("2030-06-03"), stand: stand("2030-06-03", 0, 200_000) });
  const pool = { beteiligung: "40000,00", verfuegung: true, stimmrecht: true, schriftlichAmStichtag: true };
  const klein = { beteiligungVorher: "8000,00", uebertragen: "8000,00", pool };
  bricht(/Poolvertrag/, 4_000_000, { ...klein, verstoss: verkauf("2030-06-03", 4_000) });
  assert.equal(rechne(4_000_000, { ...klein, verstoss: verkauf("2030-06-03", 8_000) }).frei, 2_040_000);
  bricht(/neu angelegt/, 4_000_000, { verstoss: { verkaeufe: [{ am: "2030-06-03", nennbetrag: "1,00", erloesNeuAngelegt: true }], vorherGehalten: "0,00", aufgeloestAm: null } });
  bricht(/in der Zukunft/, 4_000_000, { verstoss: verkauf("2034-07-01") });
  bricht(/nach der Übertragung/, 4_000_000, { verstoss: verkauf("2027-01-04") });
  bricht(/braucht einen Verkauf/, 4_000_000, { verstoss: { verkaeufe: [], aufgeloestAm: null } });
  bricht(/Verkauf nach der Auflösung/, 4_000_000, { verstoss: { ...verkauf("2030-06-03", 1), aufgeloestAm: "2029-01-01" } });
  // Nie begünstigt: keine Nachsteuer
  const ohne = rechne(2_000_000, { beteiligungVorher: "10000,00", uebertragen: "10000,00", verstoss: verkauf("2030-06-03", 10_000) });
  assert.equal(ohne.n, null);
  assert.match(ohne.hinweise.join(), /löst deshalb keine Nachsteuer aus/);
});

test("Insolvenz: der Verkauf wichtiger Teile zählt schon vor der Aufgabe des Betriebs (§ 13a Abs. 6 Satz 1 Nr. 4 ErbStG)", () => {
  bricht(/wichtige Teile des Betriebs in einer Insolvenz verkauft/, 4_000_000, { verstoss: { verkaeufe: [], aufgeloestAm: "2030-06-03" }, ausschluss: { ...nein(FIRMENANTEIL_AUSSCHLUESSE), andererVerstoss: true } });
});

test("Ganzer Anteil weg und zu wenig Lohn: auch die Löhne gehören angezeigt (§ 13a Abs. 7 Satz 1 ErbStG)", () => {
  const n = (lohn: number) => rechne(4_000_000, { ...loehne, verstoss: verkauf("2030-06-03"), stand: stand("2030-06-03", lohn) }, {}, "2030-06-10").n;
  // Die Lohnsummenfrist endet am 04.01.2032. Sechs Monate später ist Sonntag, der 04.07.2032
  assert.deepEqual(n(220_000)?.anzeigen, [{ was: "Verkauf vom 03.06.2030", bis: "2030-07-03" }, { was: "Zu niedrige Löhne", bis: "2032-07-05" }]);
  assert.match(n(220_000)?.hinweise.join() ?? "", /zusammen mit dem Verkauf oder der Auflösung/);
  // 400.000 € sind die Mindestlohnsumme
  assert.deepEqual(n(400_000)?.anzeigen.map((a) => a.was), ["Verkauf vom 03.06.2030"]);
  assert.doesNotMatch(n(400_000)?.hinweise.join() ?? "", /niedrige Löhne/);
});

test("Ausschüttungen nicht bis zum Ende angegeben: das Ergebnis sagt es", () => {
  const ungeprueft = (verstoss: object | null, bis: string, ausschuettungenBis: string, lohn = 400_000) =>
    /Ausschüttungen sind nur bis (\S+) geprüft\. Sie zählen aber bis (\S+)\./.exec(rechne(4_000_000, { ...loehne, ...(verstoss ? { verstoss } : {}), stand: { ...stand(bis, lohn), ausschuettungenBis } }).n?.hinweise.join(" ") ?? "kein Verstoß")?.slice(1);
  // Ganz verkauft: bis zum Verkauf, höchstens bis zum Ende des letzten Wirtschaftsjahrs in der Frist
  const ganz = verkauf("2030-06-03");
  assert.deepEqual(ungeprueft(ganz, "2030-06-03", "2028-12-31"), ["31.12.2028", "03.06.2030"]);
  assert.deepEqual(ungeprueft(ganz, "2030-06-03", "2030-06-02"), ["02.06.2030", "03.06.2030"]);
  assert.equal(ungeprueft(ganz, "2030-06-03", "2030-06-03"), undefined);
  assert.equal(ungeprueft(verkauf("2032-01-02"), "2032-01-02", "2031-12-31"), undefined);
  // Zum Teil verkauft oder nur zu wenig Lohn: bis zum 31.12.2031
  const teil = verkauf("2030-06-03", 10_000);
  assert.deepEqual(ungeprueft(teil, "2032-01-04", "2030-06-03"), ["03.06.2030", "31.12.2031"]);
  assert.equal(ungeprueft(teil, "2032-01-04", "2031-12-31"), undefined);
  assert.deepEqual(ungeprueft(null, "2032-01-04", "2031-12-30", 320_000), ["30.12.2031", "31.12.2031"]);
  // Die Rechnung selbst bleibt: 274.400 €
  assert.equal(rechne(4_000_000, { ...loehne, verstoss: ganz, stand: { ...stand("2030-06-03", 400_000), ausschuettungenBis: "2028-12-31" } }).n?.nachsteuerCent, 27_440_000);
});

test("Keine Nachsteuer unter null durch die Rundung nach § 19a ErbStG", () => {
  // Abschlag 1.279.045, es bleiben 225.713, Abzugsbetrag 150.000 − 37.856 = 112.144, also 113.569 €. Mit 1 € Konto und minus 20.000: 93.500 €
  // 20 % = 18.700, nach Klasse I 11 % = 10.285. Nach dem Verkauf von 1 € Nennbetrag dieselben 93.500 €, aber der Anteil ist 99,99 %: 10.284 €
  const e = rechne(1_504_758, { verstoss: verkauf("2030-06-03", 1) }, { verhaeltnis: "nichte-neffe", positionen: [{ was: "Konto", betrag: "1,00" }] });
  assert.deepEqual([e.steuerCent, e.n?.neueSteuerCent, e.n?.nachsteuerCent, e.n?.mindestensCent], [1_028_500, 1_028_400, 0, null]);
  const schritte = e.n?.rechnung.at(-1)?.schritte.map((x) => x.betragCent) ?? [];
  assert.deepEqual(schritte, [1_028_400, -1_028_500, 100, 0]);
});

test("Mehrere Verkäufe am selben Tag sind eine Zeile und eine Anzeige", () => {
  const am = "2030-06-03";
  const teil = (nennbetrag: string) => ({ am, nennbetrag, erloesNeuAngelegt: false });
  const zwei = rechne(4_000_000, { verstoss: { verkaeufe: [teil("15000,00"), teil("5000,00")], aufgeloestAm: null, vorherGehalten: "0,00" } }, {}, "2030-06-10");
  const eins = rechne(4_000_000, { verstoss: verkauf(am, 20_000) }, {}, "2030-06-10");
  assert.deepEqual(zwei.n, eins.n);
  assert.equal(zwei.n?.anzeigen.length, 1);
  assert.equal(new Set(zwei.n?.hinweise).size, zwei.n?.hinweise.length);
});

test("Ehepartner erbt: Hinweis auf den Zugewinnausgleich auch, wenn erst die Nachsteuer Steuer bringt", () => {
  const witwe = { art: "erbfall", verhaeltnis: "ehepartner", urkunde: "keine", bekanntSeit: "2027-01-04", versorgungsbezuege: false, erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" }, positionen: [{ was: "Geld", betrag: "200000,00" }] };
  const hinweis = (e: ReturnType<typeof rechne>) => e.hinweise.find((h) => h.includes("Zugewinnausgleich"));
  // Bisher 225.000 + 200.000 − 15.000 = 410.000, unter den Freibeträgen von 756.000
  // Ganz verkauft: 2.200.000 − 15.000 − 756.000 = 1.429.000, 19 %
  const e = rechne(2_000_000, { verstoss: verkauf("2027-07-05") }, witwe);
  assert.deepEqual([e.steuerCent, e.n?.nachsteuerCent], [0, 27_151_000]);
  assert.match(hinweis(e) ?? "", /Obergrenze.*Nachsteuer kann deshalb viel niedriger sein/);
  // Keine Steuer und keine Nachsteuer: kein Hinweis. Steuer ohne Verstoß: nichts zur Nachsteuer
  assert.equal(hinweis(rechne(2_000_000, {}, witwe)), undefined);
  assert.equal(hinweis(rechne(500_000, { verstoss: verkauf("2027-07-05") }, witwe)), undefined);
  assert.doesNotMatch(hinweis(rechne(2_000_000, {}, { ...witwe, positionen: [{ was: "Geld", betrag: "900000,00" }] })) ?? "fehlt", /Nachsteuer|fehlt/);
});
