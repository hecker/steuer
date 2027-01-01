import assert from "node:assert/strict";
import { test } from "node:test";
import { SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { steuer, zeitraumBeginn } from "../src/schenkung/tarif.ts";

const HEUTE = "2027-06-30";
const ohne = Object.fromEntries(Object.keys(SCHENKUNG_AUSSCHLUESSE).map((k) => [k, false]));
const euro = (n: number): string => `${n},00`;
const datei = (verhaeltnis: string, wert: number, rest: object = {}) => ({
  format: "steuern-schenkung/1", art: "schenkung", von: "Ada Erfunden", an: "Bo Erfunden", am: "2027-01-04", verhaeltnis, urkunde: "keine", auslandsvermoegen: false,
  positionen: [{ was: "Geld", betrag: euro(wert) }], abzuege: [], fruehere: [], ausschluss: ohne, ...rest,
});
const rechne = (d: object, heute = HEUTE) => berechneSchenkung(JSON.stringify(d), heute);
const frueher = (am: string, wert: number, steuerEuro: number, freibetrag?: number) => ({
  am, wert: euro(wert), steuer: euro(steuerEuro), gleichesVerhaeltnis: freibetrag === undefined, davorNochMehr: false, ...(freibetrag === undefined ? {} : { freibetragVerbraucht: euro(freibetrag) }),
});
const erbfall = (verhaeltnis: string, wert: number, rest: object = {}) => datei(verhaeltnis, wert, { art: "erbfall", bekanntSeit: "2027-01-10", erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" }, ...rest });
const bricht = (d: object, meldung: RegExp, heute = HEUTE) => assert.throws(() => rechne(d, heute), (f) => f instanceof SteuernFehler && meldung.test(f.message));

test("Steuerklasse und Freibetrag je Verhältnis (§§ 15, 16, 19 ErbStG)", () => {
  // 100.000 € über dem Freibetrag: 11 % in Klasse I, 20 % in II, 30 % in III
  const faelle: [string, number, number, number][] = [
    ["ehepartner", 1, 500_000, 11_000], ["kind", 1, 400_000, 11_000], ["enkel-elternteil-verstorben", 1, 400_000, 11_000], ["enkel", 1, 200_000, 11_000], ["urenkel", 1, 100_000, 11_000],
    ["eltern-grosseltern", 2, 20_000, 20_000], ["geschwister", 2, 20_000, 20_000], ["nichte-neffe", 2, 20_000, 20_000], ["schwiegerkind", 2, 20_000, 20_000], ["frueherer-ehepartner", 2, 20_000, 20_000],
    ["sonstige", 3, 20_000, 30_000],
  ];
  for (const [v, klasse, frei, steuerEuro] of faelle) {
    const e = rechne(datei(v, frei + 100_000));
    assert.deepEqual([e.steuerklasse, e.freibetragCent, e.steuerCent], [klasse, frei * 100, steuerEuro * 100], v);
  }
  // Eltern erben in Klasse I: 130.000 − 15.000 − 100.000 = 15.000 €, 7 % = 1.050 €
  assert.equal(rechne(erbfall("eltern-grosseltern", 130_000)).steuerCent, 105_000);
});

test("Härteausgleich endet genau an den Grenzen der amtlichen Tabelle (H E 19)", () => {
  const wissen = ladeWissen("schenkung", 2027);
  const tabelle: Record<1 | 2 | 3, number[]> = {
    1: [82_600, 334_200, 677_400, 6_888_800, 15_260_800, 29_899_900], 2: [87_400, 359_900, 749_900, 6_749_900, 14_857_100, 28_437_400], 3: [10_799_900],
  };
  for (const klasse of [1, 2, 3] as const) for (const grenze of tabelle[klasse]) {
    assert.equal(steuer(grenze * 100, klasse, wissen).haerteausgleich, true, `${klasse}: ${grenze}`);
    assert.equal(steuer((grenze + 100) * 100, klasse, wissen).haerteausgleich, false, `${klasse}: ${grenze + 100}`);
  }
  // H E 14.2 Abs. 2: 625.000 € in Klasse I ergeben 102.500 €
  assert.equal(steuer(62_500_000, 1, wissen).steuerCent, 10_250_000);
});

test("Frühere Erwerbe: amtliche Beispiele aus H E 14.1 und 14.3, Tage um neun Jahre verschoben", () => {
  const faelle: [string, string, number, object, number][] = [
    ["Lebensgefährtin, dann Ehefrau: Mindeststeuer", "ehepartner", 800_000, frueher("2021-03-01", 150_000, 39_000, 20_000), 33_000],
    ["§ 25 a. F.", "kind", 450_000, frueher("2017-12-01", 405_000, 22_000, 205_000), 46_250],
    ["keine Erstattung", "kind", 50_000, frueher("2017-10-01", 400_000, 21_450, 205_000), 0],
    ["Kette über mehr als zehn Jahre", "kind", 500_000, frueher("2017-01-05", 300_000, 49_006, 484), 11_000],
    ["Mindeststeuer", "ehepartner", 550_000, frueher("2024-03-01", 120_000, 30_000, 20_000), 3_500],
    ["sehr hoher früherer Erwerb", "kind", 5_000_000, frueher("2026-03-01", 95_000_000, 28_380_000, 400_000), 1_500_000],
  ];
  for (const [name, v, wert, f, soll] of faelle) assert.equal(rechne(datei(v, wert, { fruehere: [f] })).steuerCent, soll * 100, name);
});

test("Verbrauchter Freibetrag wird über mehrere frühere Schenkungen verteilt", () => {
  // Kind: 300.000 (frei), 200.000 (100.000 zu versteuern, 11 % = 11.000), jetzt 100.000.
  // Alles: 600.000 − 400.000 = 200.000, 11 % = 22.000. Abzug 11.000. Allein: 0. Steuer 11.000.
  const e = rechne(datei("kind", 100_000, { fruehere: [frueher("2022-02-01", 200_000, 11_000), frueher("2020-02-01", 300_000, 0)] }));
  assert.equal(e.steuerCent, 1_100_000);
  assert.equal(e.freibetragRestCent, 0);
  assert.deepEqual(e.zaehltNichtMehr.map((z) => z.ab), ["2030-02-01", "2032-02-01", "2037-01-04"]);
});

test("Zehn Jahre rückwärts, der Tag des letzten Erwerbs zählt mit", () => {
  assert.equal(zeitraumBeginn("2027-01-04", ladeWissen("schenkung", 2027)), "2017-01-05");
  // Großneffe: 20.000 + 20.000 − 20.000 = 20.000 €, 30 % = 6.000 €. Einen Tag früher zählt die erste Schenkung nicht.
  assert.equal(rechne(datei("sonstige", 20_000, { fruehere: [frueher("2017-01-05", 20_000, 0)] })).steuerCent, 600_000);
  const alt = rechne(datei("sonstige", 20_000, { fruehere: [frueher("2017-01-04", 20_000, 0)] }));
  assert.equal(alt.steuerCent, 0);
  assert.match(alt.hinweise.join(), /älter als zehn Jahre: Erwerb vom 04\.01\.2017/);
});

test("Steuer höchstens die Hälfte des Erwerbs (§ 14 Abs. 3 ErbStG)", () => {
  // Freund: früher 6.020.000 €, 30 % von 6.000.000 = 1.800.000. Jetzt 100.000.
  // Alles: 6.100.000, 50 % = 3.050.000, mit Härteausgleich 1.800.000 + 75.000 = 1.875.000. Rest 75.000, Obergrenze 50.000.
  assert.equal(rechne(datei("sonstige", 100_000, { fruehere: [frueher("2026-01-04", 6_020_000, 1_800_000)] })).steuerCent, 5_000_000);
});

test("Erbfall: Pauschale, Belege und Versorgungsfreibetrag", () => {
  // Kind, 30 Jahre: 500.000 − 15.000 − 400.000 = 85.000, 11 % = 9.350 (über 82.600, kein Härteausgleich)
  const kind = (geburtstag: string, rest: object = {}) => erbfall("kind", 500_000, { geburtstag, versorgungsbezuege: false, ...rest });
  assert.equal(rechne(kind("1996-05-01")).steuerCent, 935_000);
  // Mit 20.000 € Belegen: 80.000. 5.250 + die Hälfte von 5.000 = 7.750
  assert.equal(rechne(kind("1996-05-01", { erbfallkosten: { nachgewiesen: "20000,00", pauschale: "15000,00" } })).steuerCent, 775_000);
  // 26 Jahre: weitere 10.300 € frei, 74.700, 7 % = 5.229. Am 27. Geburtstag nicht mehr.
  assert.equal(rechne(kind("2000-01-05")).steuerCent, 522_900);
  assert.equal(rechne(kind("2000-01-04")).steuerCent, 935_000);
  // 4 Jahre: 52.000 frei, 33.000, 7 % = 2.310
  assert.equal(rechne(kind("2022-06-01")).steuerCent, 231_000);
  // Ehepartner: 900.000 − 15.000 − 256.000 − 500.000 = 129.000, 11 % = 14.190
  const ehe = rechne(erbfall("ehepartner", 900_000, { versorgungsbezuege: false }));
  assert.equal(ehe.steuerCent, 1_419_000);
  assert.match(ehe.hinweise.join(), /Zugewinnausgleich/);
});

test("Der Versorgungsfreibetrag mindert nie frühere Schenkungen", () => {
  // Ehepartner: früher 1.000.000 (75.000 Steuer), Erbe 115.000 − 15.000 = 100.000, ganz vom Versorgungsfreibetrag gedeckt
  assert.equal(rechne(erbfall("ehepartner", 115_000, { versorgungsbezuege: false, fruehere: [frueher("2024-01-04", 1_000_000, 75_000)] })).steuerCent, 0);
});

test("Abzüge, Rundung und Kleinbetrag", () => {
  // 21.199,99 − 1.000 = 20.199,99, zu versteuern 199,99, abgerundet 100 €, 30 % = 30 €: wird nicht festgesetzt
  const e = rechne(datei("sonstige", 1, { positionen: [{ was: "Geld", betrag: "21199,99" }], abzuege: [{ was: "Notar", betrag: "1000,00" }] }));
  assert.equal(e.wertCent, 2_019_999);
  assert.equal(e.steuerCent, 0);
  assert.match(e.hinweise.join(), /Gerechnet sind 30,00 €/);
});

test("Anzeige: drei Monate, Monatsende, Wochenende und Ausnahmen (§ 30 ErbStG)", () => {
  assert.equal(rechne(datei("kind", 1000)).anzeige.frist, "2027-04-05"); // 04.04.2027 ist ein Sonntag
  // 30.11.2026 + 3 Monate: 28.02.2027, ein Sonntag
  assert.equal(rechne(datei("kind", 1000, { am: "2026-11-30" })).anzeige.frist, "2027-03-01");
  assert.equal(rechne(erbfall("sonstige", 1000, { bekanntSeit: "2027-02-10" })).anzeige.frist, "2027-05-10");
  const notar = rechne(datei("kind", 1000, { urkunde: "deutscher-notar" }));
  assert.deepEqual([notar.anzeige.noetig, notar.brief], [false, null]);
  assert.equal(rechne(datei("kind", 1000, { urkunde: "ausland" })).anzeige.noetig, true);
  const testament = { urkunde: "testament-eroeffnet" };
  assert.equal(rechne(erbfall("sonstige", 1000, testament)).anzeige.noetig, false);
  assert.equal(rechne(erbfall("sonstige", 1000, { ...testament, auslandsvermoegen: true })).anzeige.noetig, true);
  assert.match(rechne(datei("kind", 1000)).hinweise[0] ?? "", /Frist für die Anzeige ist am 05\.04\.2027 abgelaufen/);
});

test("Anzeige: Der Schenker hat seine eigene Frist, wenn der Beschenkte erst später davon erfährt", () => {
  // Schenker: 10.10.2026 + 3 Monate = 10.01.2027, ein Sonntag, also 11.01. Beschenkter: 20.12.2026 + 3 Monate = 20.03.2027, ein Samstag, also 22.03.
  const d = datei("enkel", 1000, { am: "2026-10-10", bekanntSeit: "2026-12-20" });
  const e = rechne(d, "2027-01-01");
  assert.deepEqual([e.anzeige.frist, e.anzeige.beschenkter?.frist], ["2027-01-11", "2027-03-22"]);
  assert.doesNotMatch(e.hinweise.join(), /abgelaufen/);
  assert.match(e.brief ?? "", /Der beschenkten Person bekannt seit: 20\.12\.2026/);
  assert.match(rechne(d, "2027-01-12").hinweise[0] ?? "", /für den Schenker am 11\.01\.2027 abgelaufen\./);
  assert.match(rechne(d, "2027-03-23").hinweise[0] ?? "", /abgelaufen, für den Beschenkten am 22\.03\.2027\./);
  assert.equal(rechne(datei("enkel", 1000)).anzeige.beschenkter, null);
  assert.equal(rechne(erbfall("enkel", 1000)).anzeige.beschenkter, null);
});

test("Anzeige im Erbfall: Ein Notar ohne eröffnetes Testament ersetzt sie nicht (§ 30 Abs. 3 Satz 1 ErbStG)", () => {
  bricht(erbfall("geschwister", 50_000, { urkunde: "deutscher-notar" }), /nur bei einer Schenkung.*Erbschein/);
  bricht(datei("geschwister", 50_000, { urkunde: "testament-eroeffnet" }), /nur im Erbfall/);
  // Gesetzliche Erbfolge, bekannt seit 10.01.2027: drei Monate enden am 10.04.2027, einem Samstag, also 12.04.
  const e = rechne(erbfall("geschwister", 50_000));
  assert.deepEqual([e.anzeige.noetig, e.anzeige.frist], [true, "2027-04-12"]);
  assert.match(e.brief ?? "", /Verhältnis des Erwerbers: \[genau eintragen, zur Auswahl: Bruder oder Schwester\]/);
});

test("Alte Schenkung in der Liste: Der damals verbrauchte Freibetrag wird nicht doppelt vergeben (R E 14.1 Abs. 3 Satz 5)", () => {
  const jetzt = (fruehere: object[]) => datei("kind", 400_000, { am: "2026-10-10", fruehere });
  const alt = frueher("2015-01-01", 400_000, 0);
  bricht(jetzt([alt, frueher("2018-01-01", 300_000, 0)]), /01\.01\.2018 fehlt „freibetragVerbraucht“.*01\.01\.2015/);
  // 2015 hat 400.000 € verbraucht, 2018 blieb nichts. Alles: 700.000 − 400.000 = 300.000, 11 % = 33.000.
  // Abzug für 2018: 300.000 − 0, 11 % = 33.000. Rest 0. Allein: 400.000 − 400.000 = 0.
  assert.equal(rechne(jetzt([alt, frueher("2018-01-01", 300_000, 0, 0)])).steuerCent, 0);
  // Zwischen 01.01.2008 und 02.01.2018 liegen mehr als zehn Jahre: 2018 hatte den vollen Freibetrag. Alles 33.000, Abzug 0, Steuer 33.000.
  assert.equal(rechne(jetzt([frueher("2008-01-01", 400_000, 0), frueher("2018-01-02", 300_000, 0)])).steuerCent, 3_300_000);
});

test("Obergrenze auf volle Euro, zugunsten des Steuerpflichtigen (H E 10.1)", () => {
  // Wie oben, aber 100.001,01 €: Rest 75.000, die Hälfte ist 50.000,505, abgerundet 50.000.
  const d = datei("sonstige", 1, { positionen: [{ was: "Geld", betrag: "100001,01" }], fruehere: [frueher("2026-01-04", 6_020_000, 1_800_000)] });
  assert.equal(rechne(d).steuerCent, 5_000_000);
});

test("Stiefkinder von Kindern und Geschwistern (H E 15.1)", () => {
  // Stiefkind des Bruders: 120.000 − 20.000 = 100.000, 20 % = 20.000. Stiefkind der Tochter: 200.000 − 200.000 = 0.
  const nichte = rechne(datei("nichte-neffe", 120_000));
  const enkel = rechne(datei("enkel", 200_000));
  assert.deepEqual([nichte.steuerCent, enkel.steuerCent], [2_000_000, 0]);
  for (const e of [nichte, enkel]) assert.match(e.verhaeltnis, /Stief- oder Adoptivkind/);
});

test("Versorgungsbezüge und Geburtstag im Erbfall", () => {
  const kind = (geburtstag: string, versorgungsbezuege: boolean) => erbfall("kind", 500_000, { geburtstag, versorgungsbezuege });
  bricht(kind("2000-01-05", true), /Sterbegeld/);
  // Ab 27 gibt es keinen Versorgungsfreibetrag zu kürzen: 500.000 − 15.000 − 400.000 = 85.000, 11 % = 9.350
  assert.equal(rechne(kind("2000-01-04", true)).steuerCent, 935_000);
  // Tod am 04.01.2027, 300 Tage später ist der 31.10.2027. Nach der Geburt: 33.000, 7 % = 2.310
  assert.equal(rechne(kind("2027-10-31", false), "2027-12-31").steuerCent, 231_000);
  bricht(kind("2027-11-01", false), /mehr als 300 Tage/, "2027-12-31");
  bricht(kind("2027-07-01", false), /in der Zukunft/);
});

test("Abbrüche", () => {
  for (const frage of Object.keys(SCHENKUNG_AUSSCHLUESSE)) bricht(datei("kind", 1000, { ausschluss: { ...ohne, [frage]: true } }), /Nicht unterstützt/);
  bricht(datei("kind", 1000, { ausschluss: {} }), /„immobilie“ fehlt/);
  bricht(datei("grossneffe", 1000), /Erlaubt: ehepartner/);
  bricht(datei("kind", 1000, { am: "2024-12-31" }), /2024/);
  bricht(datei("kind", 1000, { tippfehler: 1 }), /tippfehler/);
  bricht(datei("kind", 1000, { abzuege: [{ was: "Gegenleistung", betrag: "1000,00" }] }), /nichts zu versteuern/);
  bricht(datei("kind", 1000, { fruehere: [{ ...frueher("2020-01-01", 1000, 0), gleichesVerhaeltnis: false }] }), /„freibetragVerbraucht“ fehlt/);
  bricht(datei("kind", 1000, { fruehere: [frueher("2027-01-04", 1000, 0)] }), /am selben Tag/);
  bricht(datei("kind", 1000, { fruehere: [frueher("2027-01-05", 1000, 0)] }), /nicht früher/);
  bricht(erbfall("ehepartner", 1000, { versorgungsbezuege: true }), /Beamtenversorgung.*Betriebsrente.*Sterbegeld/);
  bricht(erbfall("sonstige", 1000, { erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,01" } }), /nur einmal je Erbfall/);
  bricht(erbfall("sonstige", 1000), /in der Zukunft/, "2027-01-03");
});
