import assert from "node:assert/strict";
import { test } from "node:test";
import { SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { alter, fruehesEnde, vervielfaeltiger } from "../src/schenkung/immobilie.ts";

const HEUTE = "2027-06-30";
const AM = "2027-01-04";
const ohne = Object.fromEntries(Object.keys(SCHENKUNG_AUSSCHLUESSE).map((k) => [k, false]));
const euro = (n: number): string => `${n.toFixed(2)}`;
const qm = (gesamt: number, vermietet = 0) => ({ gesamt: euro(gesamt), vermietet: euro(vermietet) });
const immo = (wert: number, rest: object = {}) => ({
  was: "Haus", wert: euro(wert), wertLaut: "bescheid", anteil: "1/1", flaechen: qm(100), familienheim: null, schulden: [], nutzungsrecht: null, gekauftAm: null, weitergabe: false, ...rest,
});
const schuld = (n: number) => [{ was: "Kredit", betrag: euro(n) }];
const frau70 = { geburtstag: "1957-01-04", geschlecht: "frau" };
const mann70 = { geburtstag: "1957-01-04", geschlecht: "mann" };
const recht = (ertrag: number, rest: object = {}) => ({
  art: "niessbrauch", jahresertrag: euro(ertrag), jahreskosten: "0,00", lebenslang: true, zahltSchuldzinsen: false, berechtigte: [mann70], imWertEnthalten: false, ...rest,
});
const schenkung = (immobilien: object[], rest: object = {}) => ({
  format: "steuern-schenkung/1", art: "schenkung", von: "Ada Erfunden", an: "Bo Erfunden", am: AM, verhaeltnis: "nichte-neffe", urkunde: "deutscher-notar", auslandsvermoegen: false,
  positionen: [], immobilien, abzuege: [], fruehere: [], ausschluss: ohne, ...rest,
});
const erbfall = (verhaeltnis: string, immobilien: object[], rest: object = {}) => schenkung(immobilien, {
  art: "erbfall", verhaeltnis, urkunde: "keine", bekanntSeit: AM, erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" },
  ...(verhaeltnis === "kind" ? { geburtstag: "1980-05-01" } : {}), ...(["kind", "ehepartner"].includes(verhaeltnis) ? { versorgungsbezuege: false } : {}), ...rest,
});
const heim = (flaeche: number, rest: object = {}) => ({ flaeche: euro(flaeche), lebensmittelpunkt: true, verstorbenerWohnteDort: "bis-zuletzt", einzugAm: "2027-02-01", ...rest });
const rechne = (d: object, heute = HEUTE) => berechneSchenkung(JSON.stringify(d), heute);
const bricht = (d: object, meldung: RegExp, heute = HEUTE) => assert.throws(() => rechne(d, heute), (f) => f instanceof SteuernFehler && meldung.test(f.message));

test("Vermietet mit Schuld und Nießbrauch: amtliche Beispiele aus H E 7.4, H E 10.7 und H E 13d", () => {
  const vermietet = { flaechen: qm(100, 100) };
  // Mann, 70: 9.946,29 € im Jahr mal 10,054 = 100.000 €
  const hundert = recht(9946.29);
  const haus = immo(750_000, { ...vermietet, schulden: schuld(150_000), nutzungsrecht: hundert });
  // 675.000 − 90 % von 250.000
  assert.equal(rechne(schenkung([haus])).wertCent, 45_000_000);
  assert.equal(rechne(schenkung([haus], { abzuege: [{ was: "Notar", betrag: "7500,00", art: "kosten" }] })).wertCent, 44_250_000);
  // Dazu Aktien für 500.000 mit 120.000 Schulden: 450.000 + 380.000
  assert.equal(rechne(schenkung([haus], { positionen: [{ was: "Aktien", betrag: "500000,00" }], abzuege: [{ was: "Kredit", betrag: "120000,00", art: "position" }] })).wertCent, 83_000_000);
  // Der Nießbrauch steckt schon im Wert: (380.000 − 100.000) × 90 %
  assert.equal(rechne(schenkung([immo(380_000, { ...vermietet, schulden: schuld(100_000), nutzungsrecht: recht(9946.29, { imWertEnthalten: true }) })])).wertCent, 25_200_000);
  assert.equal(rechne(schenkung([immo(750_000, { schulden: schuld(150_000) })])).wertCent, 60_000_000);
  // 400.000 − 40.000 − 6.000
  assert.equal(rechne(schenkung([immo(400_000, vermietet)], { abzuege: [{ was: "Notar", betrag: "6000,00", art: "kosten" }] })).wertCent, 35_400_000);
  // 300 von 400 m² vermietet: 10 % von 900.000
  assert.equal(rechne(schenkung([immo(1_200_000, { flaechen: qm(400, 300) })])).immobilien[0]?.befreitCent, 9_000_000);
  assert.equal(rechne(schenkung([immo(2_000_000, { ...vermietet, schulden: schuld(500_000) })])).wertCent, 135_000_000);
});

test("Familienheim: amtliche Beispiele aus H E 13.4", () => {
  const teile = (d: object) => { const i = rechne(d).immobilien[0]; return [i?.wertCent, i?.befreitCent, i?.abziehbarCent, i?.restCent]; };
  // Kind erbt die Hälfte von 450.000, 300 m²: 150.000 frei, von 45.000 Schulden zählen 15.000
  assert.deepEqual(teile(erbfall("kind", [immo(450_000, { anteil: "1/2", flaechen: qm(300), familienheim: heim(300), schulden: schuld(45_000) })])), [22_500_000, 15_000_000, 1_500_000, 6_000_000]);
  // Ehefrau und Tochter je zur Hälfte, 600.000, 300 m²
  const halb = [immo(600_000, { anteil: "1/2", flaechen: qm(300), familienheim: heim(300) })];
  assert.deepEqual(teile(erbfall("ehepartner", halb)), [30_000_000, 30_000_000, 0, 0]);
  assert.deepEqual(teile(erbfall("kind", halb)), [30_000_000, 20_000_000, 0, 10_000_000]);
  // Wohnung 100 m², Gewerbe 300 m², Hälfte von 800.000 und 150.000 Schulden: nicht abziehbar sind 18.750
  assert.deepEqual(teile(erbfall("kind", [immo(800_000, { anteil: "1/2", flaechen: qm(400), familienheim: heim(100), schulden: schuld(75_000) })])), [40_000_000, 10_000_000, 5_625_000, 24_375_000]);
});

test("Familienheim: Grenze von 200 m² gilt für Kinder, nicht für Ehepartner", () => {
  const frei = (v: string, flaeche: number, gesamt: number, wert: number) => rechne(erbfall(v, [immo(wert, { flaechen: qm(gesamt), familienheim: heim(flaeche) })])).immobilien[0]?.befreitCent;
  assert.equal(frei("kind", 200, 200, 400_000), 40_000_000);
  // 400.020 × 200 / 200,01 = 400.000
  assert.equal(frei("kind", 200.01, 200.01, 400_020), 40_000_000);
  assert.equal(frei("enkel-elternteil-verstorben", 250, 250, 500_000), 40_000_000);
  assert.equal(frei("ehepartner", 250, 250, 500_000), 50_000_000);
});

test("Übrige Schulden zählen nicht, soweit sie auf Steuerfreies entfallen (§ 10 Abs. 6a Satz 3 bis 7 ErbStG)", () => {
  // Haus 400.000 mit Kredit 100.000, ganz frei. Bank 200.000. Pflichtteil 50.000.
  // Netto 300.000 und 200.000: 30.000 entfallen auf das Haus und zählen nicht. 200.000 − 20.000 = 180.000, minus 15.000.
  const d = erbfall("kind", [immo(400_000, { familienheim: heim(100), schulden: schuld(100_000) })], {
    positionen: [{ was: "Konto", betrag: "200000,00" }], abzuege: [{ was: "Pflichtteil", betrag: "50000,00", art: "allgemein" }], erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" },
  });
  const e = rechne(d);
  assert.deepEqual([e.wertCent, e.steuerCent], [16_500_000, 0]);
  // Fällt die Befreiung weg: 300.000 + 200.000 − 50.000 − 15.000 = 435.000, minus 400.000 = 35.000, 7 % = 2.450
  assert.equal(e.ohneFamilienheimCent, 245_000);
  assert.match(e.hinweise.join("\n"), /Fällt sie ganz weg, wäre die Steuer 2\.450,00 €/);
  // Nur vermietet: Haus 500.000, Konto 500.000, Vermächtnis 100.000. 50.000 auf das Haus, davon 10 % = 5.000 zählen nicht.
  // 450.000 + 500.000 − 95.000 = 855.000
  const v = erbfall("sonstige", [immo(500_000, { flaechen: qm(100, 100) })], { positionen: [{ was: "Konto", betrag: "500000,00" }], abzuege: [{ was: "Vermächtnis", betrag: "100000,00", art: "allgemein" }] });
  assert.equal(rechne(v).wertCent, 85_500_000);
});

test("Steuer mit vermietetem Haus, mit Härteausgleich", () => {
  // Kind: 900.000 − 180.000 − 400.000 = 320.000. 15 % = 48.000, höchstens 33.000 + die Hälfte von 20.000 = 43.000
  const e = rechne(schenkung([immo(1_000_000, { flaechen: qm(200, 200), schulden: schuld(200_000) })], { verhaeltnis: "kind" }));
  assert.equal(e.steuerCent, 4_300_000);
  assert.equal(e.ohneFamilienheimCent, null);
  assert.equal(e.anzeige.noetig, false);
});

test("Zwei Wohnungen: eine als Familienheim, eine vermietet", () => {
  // 600.000, 200 m²: 120 m² frei = 360.000, 80 m² vermietet = 10 % von 240.000 = 24.000. Kredit 100.000 × 216/600 = 36.000. Rest 180.000
  const i = rechne(erbfall("kind", [immo(600_000, { flaechen: qm(200, 80), familienheim: heim(120), schulden: schuld(100_000) })])).immobilien[0];
  assert.deepEqual([i?.befreitCent, i?.abziehbarCent, i?.restCent], [38_400_000, 3_600_000, 18_000_000]);
});

test("Vollendetes Alter am Geburtstag, auch am 29. Februar", () => {
  assert.equal(alter("1957-01-05", "2027-01-04"), 69);
  assert.equal(alter("1957-01-04", "2027-01-04"), 70);
  assert.equal(alter("2000-02-29", "2027-02-28"), 26);
  assert.equal(alter("2000-02-29", "2027-03-01"), 27);
});

test("Vervielfältiger aus den amtlichen Tabellen 2025 bis 2027", () => {
  const f = (geschlecht: "mann" | "frau", geburtstag: string, am: string) => vervielfaeltiger({ geburtstag, geschlecht }, am);
  assert.deepEqual(["2025-06-01", "2026-06-01", "2027-06-01"].map((am) => f("mann", `${Number(am.slice(0, 4)) - 70}-06-01`, am)), [9858, 9938, 10054]);
  assert.deepEqual(["2025-06-01", "2026-06-01", "2027-06-01"].map((am) => f("frau", `${Number(am.slice(0, 4)) - 70}-06-01`, am)), [11050, 11107, 11179]);
  assert.equal(f("mann", AM, AM), 18_407);
  assert.equal(f("frau", "1927-01-04", AM), 1906);
  assert.equal(f("frau", "1920-01-04", AM), 1906);
  for (const jahr of [2025, 2026, 2027]) {
    const t = ladeWissen("vervielfaeltiger", jahr).datei.vervielfaeltiger;
    for (const reihe of [t?.mann ?? [], t?.frau ?? []]) {
      assert.equal(reihe.length, 101);
      assert.ok(reihe.every((x, i) => i === 0 || x < (reihe[i - 1] ?? 0)), `${jahr}`);
    }
  }
});

test("Kapitalwert: Grenze 18,6, Anteil, Jahreswechsel und zwei Berechtigte (§§ 14, 16 BewG)", () => {
  const last = (r: object, rest: object = {}, am = AM) => rechne(schenkung([immo(372_000, { nutzungsrecht: r, ...rest })], { am })).immobilien[0]?.lastenCent;
  const frau = { berechtigte: [frau70] };
  // 372.000 / 18,6 = 20.000. 20.000 × 11,179 = 223.580, auch bei 24.000 im Jahr
  assert.equal(last(recht(20_000, frau)), 22_358_000);
  assert.equal(last(recht(25_000, { ...frau, jahreskosten: "1000,00" })), 22_358_000);
  // 19.000 × 11,179 = 212.401
  assert.equal(last(recht(20_000, { ...frau, jahreskosten: "1000,00" })), 21_240_100);
  assert.equal(last(recht(25_000, frau), { anteil: "1/2" }), 11_179_000);
  // Am 31.12.2026 ist sie 69 und es gilt die Tabelle für 2026. Mit 70 in 2026: 20.000 × 11,107 = 222.140
  assert.equal(last(recht(20_000, { berechtigte: [{ geburtstag: "1956-12-31", geschlecht: "frau" }] }), {}, "2026-12-31"), 22_214_000);
  const beide = { berechtigte: [mann70, frau70] };
  assert.equal(last(recht(20_000, { ...beide, endet: "letzter-tod" })), 22_358_000);
  // 20.000 × 10,054 = 201.080
  assert.equal(last(recht(20_000, { ...beide, endet: "erster-tod" })), 20_108_000);
});

test("Wohnrecht an einer Wohnung im Haus", () => {
  // 40 von 100 m²: Grenze 372.000 × 40 % / 18,6 = 8.000. 8.000 × 10,054 = 80.432
  const d = (ertrag: number) => schenkung([immo(372_000, { nutzungsrecht: recht(ertrag, { art: "wohnrecht", flaeche: "40,00" }) })]);
  assert.equal(rechne(d(8000)).immobilien[0]?.lastenCent, 8_043_200);
  bricht(d(8000.01), /nicht amtlich belegt/);
});

test("Früher Tod des Berechtigten: Stufen am Geburtstag und am Tag danach (§ 14 Abs. 2 BewG)", () => {
  const w = ladeWissen("schenkung-immobilie", 2027);
  const ende = (geburtstag: string) => fruehesEnde({ geburtstag, geschlecht: "mann" }, AM, w);
  const faelle: [number, number, number][] = [[30, 10, 9], [50, 9, 8], [60, 8, 7], [65, 7, 6], [70, 6, 5], [75, 5, 4], [80, 4, 3], [85, 3, 2], [90, 2, 1]];
  for (const [a, bis, danach] of faelle) {
    assert.equal(ende(`${2027 - a}-01-04`), `${2027 + bis}-01-04`, `${a}`);
    assert.equal(ende(`${2027 - a}-01-03`), `${2027 + danach}-01-04`, `über ${a}`);
  }
});

test("Einzug in sechs Monaten, auch wenn die Frist auf einen Sonntag fällt", () => {
  const d = (am: string, einzugAm: string | null) => erbfall("kind", [immo(400_000, { familienheim: heim(100, { einzugAm }) })], { am, bekanntSeit: am });
  assert.equal(rechne(d("2026-07-04", "2027-01-04")).steuerCent, 0);
  bricht(d("2026-07-04", "2027-01-05"), /nicht bis 04\.01\.2027/);
  // 31.08.2026 + sechs Monate: 28.02.2027, ein Sonntag. Die Frist verschiebt sich nicht.
  const offen = rechne(d("2026-08-31", null), "2027-02-28");
  assert.deepEqual(offen.termine.map((t) => t.am), ["2027-02-28", "2036-08-31"]);
  bricht(d("2026-08-31", null), /nicht bis 28\.02\.2027/, "2027-03-01");
  bricht(d("2027-01-04", "2027-07-01"), /in der Zukunft/);
  assert.match(rechne(erbfall("kind", [immo(400_000, { familienheim: heim(100, { verstorbenerWohnteDort: "zwingend-verhindert" }) })])).hinweise.join(), /Pflegegrad/);
});

test("Familienheim nur als Hauptwohnung und nur eines (R E 13.3 Abs. 2, R E 13.4 Abs. 3 und 7)", () => {
  const zweitwohnung = immo(600_000, { familienheim: heim(100, { lebensmittelpunkt: false }) });
  for (const v of ["kind", "ehepartner"]) bricht(erbfall(v, [zweitwohnung]), /hauptsächlich lebst.*Ferien- oder Zweitwohnung/);
  const { lebensmittelpunkt: _, ...ohneFrage } = heim(100);
  bricht(erbfall("kind", [immo(600_000, { familienheim: ohneFrage })]), /„lebensmittelpunkt“ fehlt/);
  const frei = immo(600_000, { familienheim: heim(100) });
  const pauschale = { erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" } };
  bricht(erbfall("kind", [frei, frei], pauschale), /Mehr als ein Familienheim/);
  // Zweites Haus steuerpflichtig: 600.000 − 15.000 − 400.000 = 185.000, 11 % = 20.350
  assert.equal(rechne(erbfall("kind", [frei, immo(600_000)], pauschale)).steuerCent, 2_035_000);
  const geschenkt = immo(600_000, { familienheim: { flaeche: "100,00", lebensmittelpunkt: true } });
  bricht(schenkung([geschenkt, geschenkt], { verhaeltnis: "ehepartner" }), /Mehr als ein Familienheim/);
});

test("Quellen nur zu dem, was vorkommt", () => {
  const titel = (d: object) => rechne(d).quellen.map((q) => q.titel).join("\n");
  const vermietet = titel(schenkung([immo(400_000, { flaechen: qm(100, 100) })]));
  assert.match(vermietet, /§ 13d ErbStG/);
  assert.doesNotMatch(vermietet, /Familienheim|Nießbrauch|§ 16 BewG/);
  const geerbt = titel(erbfall("kind", [immo(400_000, { familienheim: heim(100) })]));
  assert.match(geerbt, /§ 13 ErbStG[\s\S]*II R 37\/16/);
  assert.doesNotMatch(geerbt, /§ 13d ErbStG|§ 311b/);
});

test("Familienheim unter Eheleuten geschenkt: ganz frei, ohne Frist", () => {
  const e = rechne(schenkung([immo(900_000, { flaechen: qm(300), familienheim: { flaeche: "300,00", lebensmittelpunkt: true }, schulden: schuld(100_000) })], { verhaeltnis: "ehepartner" }));
  assert.deepEqual([e.wertCent, e.steuerCent, e.freibetragRestCent, e.ohneFamilienheimCent], [0, 0, 50_000_000, null]);
  assert.deepEqual(e.termine, []);
  assert.match(e.hinweise.join(), /ohne Frist steuerfrei/);
});

test("Anzeige: Mit Immobilie gilt sie im Erbfall auch bei eröffnetem Testament (§ 30 Abs. 3 ErbStG)", () => {
  // 04.01.2027 + drei Monate = 04.04.2027, ein Sonntag
  const e = rechne(erbfall("geschwister", [immo(300_000, { anteil: "1/3", schulden: schuld(10_000) })], { urkunde: "testament-eroeffnet" }));
  assert.deepEqual([e.anzeige.noetig, e.anzeige.frist], [true, "2027-04-05"]);
  assert.match(e.anzeige.grund, /auch bei eröffnetem Testament/);
  assert.match(e.brief ?? "", /- Haus, Anteil 1\/3: 100\.000,00 € \(laut Bescheid\)\n.*Grundbuchblatt[\s\S]*Kredit, 10\.000,00 €/);
});

test("Zehn Jahre bei der Einkommensteuer, gezählt ab dem Kauf des Vorgängers (§ 23 EStG)", () => {
  const e = (gekauftAm: string | null, v = "nichte-neffe") => rechne(schenkung([immo(400_000, { schulden: schuld(50_000), gekauftAm })], { verhaeltnis: v }));
  assert.deepEqual(e("2017-01-04").termine.map((t) => t.am), ["2027-01-04"]);
  assert.match(e("2017-01-04").hinweise.join(), /IX R 17\/24/);
  assert.deepEqual(e("2017-01-03").termine, []);
  assert.doesNotMatch(e("2017-01-03").hinweise.join(), /IX R 17\/24/);
  assert.match(e(null).hinweise.join(), /Sein Datum fehlt/);
  // Grunderwerbsteuer: Neffe ja, Kind nein
  assert.match(e(null).hinweise.join(), /Grunderwerbsteuer/);
  assert.doesNotMatch(e(null, "kind").hinweise.join(), /Grunderwerbsteuer/);
});

test("Abbrüche bei Immobilien", () => {
  const eine = (rest: object, kopf: object = {}) => schenkung([immo(400_000, rest)], kopf);
  const erbe = (rest: object, v = "kind") => erbfall(v, [immo(400_000, rest)]);
  bricht(eine({}, { urkunde: "keine" }), /braucht dafür einen Notar/);
  bricht(eine({ weitergabe: true }), /an jemand anderen/);
  bricht(eine({ schulden: schuld(400_000) }), /so hoch wie/);
  bricht(eine({ schulden: schuld(200_000), nutzungsrecht: recht(20_000) }), /so hoch wie der Wert/);
  bricht(eine({ anteil: "3/2" }), /„anteil“/);
  bricht(eine({ anteil: "0,5" }), /„anteil“/);
  bricht(eine({ flaechen: qm(100, 101) }), /größer als die ganze Fläche/);
  bricht(eine({ flaechen: null, familienheim: { flaeche: "100,00", lebensmittelpunkt: true } }, { verhaeltnis: "ehepartner" }), /„flaechen“/);
  bricht(eine({ familienheim: { flaeche: "100,00", lebensmittelpunkt: false } }, { verhaeltnis: "ehepartner" }), /Ferien- oder Zweitwohnung/);
  bricht(eine({ familienheim: { flaeche: "100,00", lebensmittelpunkt: true } }, { verhaeltnis: "kind" }), /nur an den Ehe- oder Lebenspartner/);
  bricht(erbe({ familienheim: heim(100) }, "enkel"), /nur Ehepartner, Kinder und Enkel/);
  bricht(erbe({ familienheim: heim(100, { verstorbenerWohnteDort: "nein" }) }), /wohnte nicht bis zuletzt/);
  bricht(erbe({ familienheim: heim(100), nutzungsrecht: recht(1000) }), /Familienheim, an dem jemand ein Nutzungsrecht hat/);
  bricht(eine({ nutzungsrecht: recht(1000, { lebenslang: false }) }), /Befristete Rechte/);
  bricht(eine({ nutzungsrecht: recht(1000, { zahltSchuldzinsen: true }) }), /zahlt weiter Zinsen/);
  bricht(eine({ nutzungsrecht: recht(1000, { jahreskosten: "1000,00" }) }), /keinen Wert/);
  bricht(eine({ nutzungsrecht: recht(1000, { berechtigte: [] }) }), /eine oder zwei/);
  bricht(eine({ nutzungsrecht: recht(1000, { berechtigte: [mann70, frau70] }) }), /„endet“/);
  bricht(eine({ nutzungsrecht: recht(1000, { flaeche: "40,00" }), flaechen: qm(100, 60) }), /Teil eines vermieteten Hauses/);
  bricht(eine({ nutzungsrecht: recht(1000, { art: "wohnrecht" }), flaechen: qm(100, 60) }), /kein Mieter/);
  bricht(eine({ gekauftAm: "2027-01-05" }), /„gekauftAm“ liegt nach/);
  bricht(eine({}, { abzuege: [{ was: "Notar", betrag: "100,00" }] }), /„art“/);
  bricht(erbfall("kind", [immo(400_000)], { abzuege: [{ was: "Notar", betrag: "100,00", art: "kosten" }] }), /nur bei einer Schenkung/);
  bricht(eine({}, { positionen: [{ was: "Auto", betrag: "1000,00" }], abzuege: [{ was: "Kredit", betrag: "2000,00", art: "position" }] }), /höher als alle „positionen“/);
  bricht(eine({}, { abzuege: [{ was: "Zahlung", betrag: "400000,00", art: "allgemein" }] }), /nichts zu versteuern/);
  bricht(eine({ tippfehler: 1 }), /tippfehler/);
  const { familienheim: _, ...unvollstaendig } = immo(400_000);
  bricht(schenkung([unvollstaendig]), /„familienheim“ fehlt/);
});
