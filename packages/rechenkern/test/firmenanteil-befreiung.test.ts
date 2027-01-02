import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRMENANTEIL_AUSSCHLUESSE, SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";

const nein = (fragen: object) => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const euro = (n: number): string => n.toFixed(2);

/** Anteil für 2.000.000 €, ganz begünstigt: 85 % und 75.000 € Abzugsbetrag frei, 225.000 € zu versteuern (Erlass vom 13.09.2021, Nr. 3, Beispiel 1) */
const rechne = (rest: object, anteil: object = {}) => berechneSchenkung(JSON.stringify({
  format: "steuern-schenkung/1", art: "schenkung", von: "Ada Erfunden", an: "Bo Erfunden", am: "2025-03-10", verhaeltnis: "kind", urkunde: "deutscher-notar", auslandsvermoegen: false,
  firmenanteil: {
    gesellschaft: "Erfunden GmbH", stammkapital: "25000,00", beteiligungVorher: "25000,00", uebertragen: "25000,00", verschonung: "85", hauptzweckBetrieb: true, werteFuer: "anteil",
    wert: "2000000,00", toechter: "keine", verwaltungsvermoegen: [], finanzmittel: "0,00", jungeFinanzmittel: "0,00", schulden: "0,00", schuldenDurchschnittDreiJahre: "0,00",
    beschaeftigte: 3, wirtschaftsjahrEnde: "12-31", ausschluss: nein(FIRMENANTEIL_AUSSCHLUESSE), ...anteil,
  },
  positionen: [], abzuege: [], fruehere: [], ausschluss: nein(SCHENKUNG_AUSSCHLUESSE), ...rest,
}), "2027-06-30");
const bricht = (meldung: RegExp, ...a: Parameters<typeof rechne>) => assert.throws(() => rechne(...a), (x) => x instanceof SteuernFehler && meldung.test(x.message));
const schritt = (bloecke: { schritte: { text: string; betragCent: number }[] }[] | undefined, text: RegExp): number | undefined => bloecke?.flatMap((b) => b.schritte).find((s) => text.test(s.text))?.betragCent;

const geld = (n: number) => ({ positionen: [{ was: "Geld", betrag: euro(n) }] });
const hausrat = (n: number) => ({ gegenstaende: { hausrat: euro(n), andere: "0,00", nichtBefreites: false, frueherBefreit: false } });
const pflege = { pflege: { wert: "20000,00", erhalten: "0,00", geleistet: true, vertrag: false, frueherBefreit: false } };
const erbfall = (verhaeltnis: string) => ({ art: "erbfall", verhaeltnis, urkunde: "keine", bekanntSeit: "2025-03-10", erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" } });
/** Ehepartner erbt alles. Der Verstorbene hatte am Anfang nichts, der Überlebende hat nichts */
const witwe = (nachlass: number, rest: object = {}) => ({
  ...erbfall("ehepartner"), versorgungsbezuege: false,
  zugewinn: {
    zugewinngemeinschaft: true, erbeOderVermaechtnis: true, geschenkeUntereinander: false, vermoegenVermindert: false, beginn: "1995-06-01",
    verstorbener: { anfang: "0,00", dazu: [], ende: euro(nachlass) }, ueberlebender: { anfang: "0,00", dazu: [], ende: "0,00" }, vertraege: "0,00", steuerwert: euro(nachlass),
  }, ...rest,
});
const verkauft = { verstoss: { verkaeufe: [{ am: "2025-06-02", nennbetrag: "25000,00", erloesNeuAngelegt: false }], vorherGehalten: "0,00", aufgeloestAm: null } };

test("Zugewinn: Steuerfreies Firmenvermögen kürzt den Ausgleich (§ 5 Abs. 1 Satz 6 ErbStG)", () => {
  // 2.000.000 mal (4.000.000 − 1.775.000) / 4.000.000 = 1.112.500. Es bleiben 2.225.000 − 1.112.500 = 1.112.500
  const e = rechne(witwe(4_000_000, geld(2_000_000)));
  assert.equal(schritt(e.rechnung, /^Zugewinnausgleich/), -111_250_000);
  // Minus 756.000 Freibeträge: 356.500, 15 %
  assert.deepEqual([e.wertCent, e.steuerCent], [111_250_000, 5_347_500]);
  // Der Anteil zählt beim Erwerb mit seinem vollen Wert mit
  bricht(/passen nicht zusammen.*4\.000\.000,00/, witwe(3_999_999, geld(2_000_000)));
  assert.doesNotMatch(e.hinweise.join("\n"), /rechnet das Programm ihn nicht/);
});

test("Zugewinn nach einem Verstoß: Der Ausgleich wird neu gerechnet (Erlass vom 13.09.2021, Nr. 1)", () => {
  // Nichts mehr frei: 4.000.000 − 2.000.000 − 756.000 = 1.244.000, 19 % = 236.360. Bisher 53.475
  const e = rechne(witwe(4_000_000, geld(2_000_000)), verkauft);
  assert.equal(schritt(e.nachsteuer?.rechnung, /^Zugewinnausgleich/), -200_000_000);
  assert.deepEqual([e.steuerCent, e.nachsteuer?.neueSteuerCent, e.nachsteuer?.nachsteuerCent], [5_347_500, 23_636_000, 18_288_500]);
  assert.doesNotMatch(e.nachsteuer?.hinweise.join("\n") ?? "", /Steht im Bescheid weniger/);
  assert.match(rechne(witwe(4_000_000, { ...geld(1_959_000), ...hausrat(41_000) }), verkauft).nachsteuer?.hinweise.join("\n") ?? "", /Steht im Bescheid weniger, ist die Nachsteuer höher/);
});

test("Bisher keine Steuer, aber Nachsteuer: Der Hinweis zur Rente steht da, und 0 € ist keine Obergrenze", () => {
  // Frau, 65: 12 × 900 × 12,534 = 135.367,20. Vom Versorgungsfreibetrag bleiben 256.000 − 135.367 = 120.633
  const rente = { ...erbfall("ehepartner"), versorgungsbezuege: true, versorgung: { geburtstag: "1960-03-01", geschlecht: "frau", renten: [{ was: "Rente", monatlich: "900,00", zusatzImJahr: "0,00", dauer: "lebenslang" }], einmalig: [], steuerpflichtig: false, aenderungSicher: false } };
  // Vorher 225.000, unter dem Freibetrag. Nachher 2.000.000 − 500.000 − 120.633 = 1.379.367, abgerundet 1.379.300, 19 % = 262.067
  const r = rechne(rente, verkauft);
  assert.deepEqual([r.steuerCent, r.nachsteuer?.nachsteuerCent], [0, 26_206_700]);
  assert.match(r.hinweise.join("\n"), /nicht abgezinst/);
  assert.doesNotMatch(rechne(rente).hinweise.join("\n"), /nicht abgezinst/);

  const z = rechne(witwe(2_041_000, hausrat(41_000)), verkauft);
  assert.equal(z.steuerCent, 0);
  assert.ok((z.nachsteuer?.nachsteuerCent ?? 0) > 0);
  assert.match(z.nachsteuer?.hinweise.join("\n") ?? "", /Zugewinnausgleich ist neu gerechnet/);
  assert.doesNotMatch(z.nachsteuer?.hinweise.join("\n") ?? "", /Obergrenze|Steht im Bescheid weniger/);
});

test("Zugewinn mit Hausrat und Firmenanteil: beides kürzt, der Hausrat bleibt als offen genannt", () => {
  // Frei 1.775.000 + 41.000. 2.000.000 mal 2.184.000 / 4.000.000 = 1.092.000
  const e = rechne(witwe(4_000_000, { ...geld(1_959_000), ...hausrat(41_000) }));
  assert.equal(e.wertCent, 109_200_000);
  assert.match(e.hinweise.join("\n"), /von 1\.112\.500,00 € auf 1\.092\.000,00 €\. Ob das so sein muss, ist rechtlich offen/);
});

test("Übrige Schulden: Hausrat nimmt an der Verteilung teil, nur der Anteil kürzt sie (§ 10 Abs. 6a ErbStG)", () => {
  // 400.000 auf 4.000.000: 200.000 auf den Anteil, davon 1.775 / 2.000 = 177.500 nicht abziehbar
  const e = rechne({ ...erbfall("kind"), geburtstag: "1980-01-01", versorgungsbezuege: false, ...geld(1_959_000), ...hausrat(41_000), abzuege: [{ was: "Steuerschulden", betrag: "400000,00", art: "allgemein" }] });
  assert.equal(schritt(e.rechnung, /^Nicht abziehbar/), 17_750_000);
  // 225.000 + 1.959.000 − 400.000 + 177.500
  assert.equal(e.wertCent, 196_150_000);
});

test("Entlastung § 19a: Steuerfreier Hausrat und übliche Geschenke zählen nicht im Vermögensanfall (R E 19a.2 Abs. 1 Satz 3)", () => {
  // Anfall 225.000 + 8.000 = 233.000, Anteil 96,57 %. 213.000 zu 20 % = 42.600, zu 11 % = 23.430. 41.139 − 22.626 = 18.513
  const e = rechne({ verhaeltnis: "nichte-neffe", ...hausrat(20_000) });
  assert.deepEqual([e.entlastungCent, e.steuerCent], [1_851_300, 2_408_700]);
  const g = rechne({ verhaeltnis: "nichte-neffe", positionen: [{ was: "Geld", betrag: "8000,00" }, { was: "Hochzeit", betrag: "5000,00", steuerfrei: "gelegenheitsgeschenk" }] });
  assert.equal(g.steuerCent, 2_408_700);
  // Ohne die Befreiung: Anfall 238.000, 94,54 %. 43.600 − (41.220 − 22.670)
  assert.equal(g.ohneGeschenkbefreiungCent, 2_505_000);
  // Nur ein steuerfreies Geschenk neben dem Anteil: 205.000 nach Klasse I
  assert.equal(rechne({ verhaeltnis: "nichte-neffe", positionen: [{ was: "Hochzeit", betrag: "5000,00", steuerfrei: "gelegenheitsgeschenk" }] }).steuerCent, 2_255_000);
});

test("Pflege: in Klasse I eindeutig, in Klasse II und III eine Obergrenze mit dem günstigeren Betrag", () => {
  // Kind: 225.000 + 300.000 − 20.000 − 400.000 = 105.000, 11 %
  const kind = rechne({ ...pflege, ...geld(300_000) });
  assert.equal(kind.steuerCent, 1_155_000);
  assert.doesNotMatch(kind.hinweise.join("\n"), /Günstiger gerechnet/);
  // Nichte: 260.000 zu 20 % = 52.000, zu 11 % = 28.600. Anteil 75 %: 39.000 − 21.450 = 17.550. Mit 280.000 im Nenner 80,36 %: 41.788 − 22.982 = 18.806
  const nichte = rechne({ verhaeltnis: "nichte-neffe", ...pflege, ...geld(75_000) });
  assert.equal(nichte.steuerCent, 3_445_000);
  assert.match(nichte.hinweise.join("\n"), /Freibetrag für Pflege bei der Entlastung.*Obergrenze\. Günstiger gerechnet wären es 33\.194,00 €/);
  // Nur der Anteil: nie mehr als 100 %, also kein Unterschied. 185.000 zu 11 %
  const nur = rechne({ verhaeltnis: "nichte-neffe", ...pflege });
  assert.equal(nur.steuerCent, 2_035_000);
  assert.doesNotMatch(nur.hinweise.join("\n"), /Günstiger gerechnet/);
});

test("Übernommene Steuer: in Klasse I eindeutig, in Klasse II und III eine Obergrenze", () => {
  // Kind: 225.000 + 375.000 = 600.000. 200.000 zu 11 % = 22.000, dann 222.000 zu 11 %
  const kind = rechne({ steuerUebernahme: true, ...geld(375_000) });
  assert.equal(kind.steuerCent, 2_442_000);
  assert.doesNotMatch(kind.hinweise.join("\n"), /Günstiger gerechnet/);
  // Freund, hoch: 61.500 dazu, 266.500 zu 30 % = 79.950, zu 11 % = 29.315. Anteil 78,54 %: 62.793 − 23.024 = 39.769
  // niedrig: 61.500 − 38.950 = 22.550 dazu, 227.500 nach Klasse I = 25.025
  const freund = rechne({ verhaeltnis: "sonstige", steuerUebernahme: true });
  assert.equal(freund.steuerCent, 4_018_100);
  assert.match(freund.hinweise.join("\n"), /die übernommene Steuer bei der Entlastung.*25\.025,00 €/);
});

test("Nachsteuer, die nicht sicher geht, bricht ab", () => {
  bricht(/Steuer hat jemand anderes übernommen.*nur ein Monat/, { steuerUebernahme: true }, verkauft);
  bricht(/Freibetrag für Pflege in Steuerklasse II oder III/, { verhaeltnis: "nichte-neffe", ...pflege }, verkauft);
  // Kind, alles verkauft: 2.000.000 − 20.000 − 400.000 = 1.580.000, 19 %
  assert.equal(rechne(pflege, verkauft).nachsteuer?.nachsteuerCent, 30_020_000);
  // Bisher ganz frei, nach dem Verkauf eines Teils nicht mehr: auch dann offen
  bricht(/Freibetrag für Pflege/, { verhaeltnis: "nichte-neffe", ...pflege }, { wert: "1100000,00", verstoss: { ...verkauft.verstoss, verkaeufe: [{ am: "2025-06-02", nennbetrag: "100,00", erloesNeuAngelegt: false }] } });
});

test("Zugewinn eingetragen: kein Hinweis, dass er fehlt, auch wenn erst die Nachsteuer Steuer bringt", () => {
  // Bisher 425.000 − 212.500, unter den Freibeträgen. Danach 2.200.000 − 1.100.000 − 756.000 = 344.000, 15 %
  const mit = rechne(witwe(2_200_000, geld(200_000)), verkauft);
  assert.deepEqual([mit.steuerCent, mit.nachsteuer?.nachsteuerCent], [0, 5_160_000]);
  assert.doesNotMatch(mit.hinweise.join("\n"), /Ohne Ehevertrag/);
  // Ohne den Abschnitt: 1.444.000, 19 %
  const ohne = rechne(witwe(2_200_000, { ...geld(200_000), zugewinn: undefined }), verkauft);
  assert.deepEqual([ohne.steuerCent, ohne.nachsteuer?.nachsteuerCent], [0, 27_436_000]);
  assert.match(ohne.hinweise.join("\n"), /Nachsteuer kann deshalb viel niedriger sein, auch null\. Mit dem Abschnitt „zugewinn“/);
});

test("Firmenanteil, Witwenrente und Zugewinn zusammen, auch mit Mietshaus und nach einem Verstoß", () => {
  const rente = {
    versorgungsbezuege: true,
    versorgung: { geburtstag: "1960-03-01", geschlecht: "frau", renten: [{ was: "Kleine Witwenrente", monatlich: "1000,00", zusatzImJahr: "0,00", dauer: "befristet", von: "2025-04-01", bis: "2027-03-31" }], einmalig: [], steuerpflichtig: false, aenderungSicher: false },
  };
  // Zwei Jahre: 12.000 × 1,897 = 22.764. Vom Versorgungsfreibetrag bleiben 256.000 − 22.764 = 233.236
  // Ausgleich wie oben 1.112.500, Erwerb 1.112.500. Minus 233.236 und 500.000: 379.264, abgerundet 379.200, 15 %
  const e = rechne(witwe(4_000_000, { ...geld(2_000_000), ...rente }));
  assert.equal(schritt(e.rechnung, /^Bleibt vom Versorgungsfreibetrag/), 23_323_600);
  assert.equal(schritt(e.rechnung, /^Zugewinnausgleich/), -111_250_000);
  assert.deepEqual([e.wertCent, e.steuerCent], [111_250_000, 5_688_000]);
  // Nach dem Verkauf: 4.000.000 − 2.000.000 − 733.236 = 1.266.764, abgerundet 1.266.700, 19 % = 240.673. Minus 56.880
  const n = rechne(witwe(4_000_000, { ...geld(2_000_000), ...rente }), verkauft).nachsteuer;
  assert.deepEqual([n?.neueSteuerCent, n?.nachsteuerCent], [24_067_300, 18_379_300]);
  // Statt 1.000.000 Geld ein Mietshaus, davon 10 % frei: zusammen frei 1.775.000 + 100.000. 2.000.000 mal 2.125.000 / 4.000.000 = 1.062.500
  // 225.000 + 900.000 + 1.000.000 − 1.062.500 = 1.062.500. Minus 733.236: 329.264, abgerundet 329.200
  // 15 % wären 49.380. Härteausgleich: 11 % von 300.000 und die Hälfte von 29.200 = 47.600
  const haus = { was: "Mietshaus", wert: "1000000,00", wertLaut: "bescheid", anteil: "1/1", flaechen: { gesamt: "100,00", vermietet: "100,00" }, familienheim: null, schulden: [], nutzungsrecht: null, gekauftAm: null, weitergabe: false };
  const h = rechne(witwe(4_000_000, { ...geld(1_000_000), ...rente, immobilien: [haus] }));
  assert.equal(schritt(h.rechnung, /^Zugewinnausgleich/), -106_250_000);
  assert.deepEqual([h.wertCent, h.steuerCent], [106_250_000, 4_760_000]);
  // Auch beim Erwerb zählen Anteil und Haus mit ihrem vollen Wert
  bricht(/passen nicht zusammen.*4\.000\.000,00/, witwe(3_999_999, { ...geld(1_000_000), ...rente, immobilien: [haus] }));
});

test("Zugewinn mit Hausrat: Bringt erst die Nachsteuer Steuer, steht trotzdem da, was offen ist", () => {
  // Bisher unter den Freibeträgen. Danach 2.200.000 − 2.200.000 / 2 mal 2.159.000 / 2.200.000 = 1.079.500 Ausgleich, minus 41.000 Hausrat und 756.000: 323.500. Härteausgleich 33.000 + 11.750
  const e = rechne(witwe(2_200_000, { ...geld(159_000), ...hausrat(41_000) }), verkauft);
  assert.deepEqual([e.steuerCent, e.nachsteuer?.nachsteuerCent], [0, 4_475_000]);
  assert.match(e.hinweise.join("\n"), /Ob das so sein muss, ist rechtlich offen/);
});
