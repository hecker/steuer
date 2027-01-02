import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BETRIEB_AUSSCHLUESSE, type Betriebsvergleich, type Betriebsweg, type Projektwegname, berechneBetriebsvergleich } from "../src/index.ts";

type Felder = Record<string, unknown>;
type Teile = { betrieb?: Felder; person?: Felder; gehalt?: string; firma?: Felder; holding?: Felder | null } & Felder;
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const HEUTE = "2027-01-02";
const GMBH = { rechtsform: "gmbh", stammkapital: "25000,00", hebesatz: 410, gruendungskosten: "0,00" };
const KASSE = { beitragssatzKranken: "16,90", mitKrankengeld: false, beitragssatzPflege: "4,20", grenzeImJahr: "76500,00", ausschuettungenZaehlen: true, andereEinnahmen: "0,00" };

/** Kein anderes Einkommen, 10.000 Abzüge, 50.000 Gehalt, keine Kosten der Firmen, privat versichert */
function datei(gewinne: string[], t: Teile = {}): string {
  const { betrieb, person, gehalt, firma, holding, ...oben } = t;
  return JSON.stringify({
    format: "steuern-betriebsvergleich/1", name: "Test", startjahr: 2027,
    betrieb: { art: "gewerbe", hebesatz: 410, gewinne, gewinnDavor: "110000,00", ...betrieb },
    person: { zusammenveranlagung: false, andereEinkuenfte: "0,00", abzuege: "10000,00", eigenerLohn: false, kinder: [], freierPauschbetrag: "1000,00", teileinkuenfte: false, krankenversicherung: "privat", ...person }, krankenkasse: null,
    bleibtInFirma: "0", gehalt: { imJahr: gehalt ?? "50000,00", ohneSozialversicherung: true }, firma: { ...GMBH, laufendeKosten: "0,00", ...firma },
    holding: holding === null ? null : { ...GMBH, gibtEsSchon: false, mehrkosten: "0,00", ...holding },
    ausschluss: Object.fromEntries(Object.keys(BETRIEB_AUSSCHLUESSE).map((k) => [k, false])), ...oben,
  });
}
/** Prüft bei jedem Fall mit, dass die Posten des Wechsels aufgehen */
function rechne(gewinne: string[], t: Teile = {}, einbringung: string | null = null): Betriebsvergleich {
  const v = berechneBetriebsvergleich(datei(gewinne, t), einbringung, HEUTE);
  const w = v.wechsel;
  if (w) {
    const summe = w.posten.reduce((x, p) => x + p.betragCent, 0);
    assert.deepEqual([summe, summe - w.nurFrueherCent, summe - w.kostenCent], [w.gesamtCent, w.zaehltCent, w.gewerbesteuerCent + w.steuerCent + w.krankenkasseCent]);
  }
  return v;
}
const weg = (v: Betriebsvergleich, name: Projektwegname): Betriebsweg => v.wege.find((w) => w.weg === name)!;
const jahre = (gewinn: string, n: number): string[] => Array.from({ length: n }, () => gewinn);
const bricht = (f: () => unknown, muster: RegExp): void => assert.throws(f, (e: Error) => muster.test(e.message) || assert.fail(e.message));
/** Dieselbe Datei ohne Rest beim Menschen, nur mit diesen offenen Beträgen in Euro. 5.000 € Kosten */
function offen(b: { rechnungen?: number; lager?: number; schulden?: number }): string {
  const d = JSON.parse(lies("einbringung-2027.json")) as { dinge: Felder[] } & Felder;
  const ding = (name: string, art: string, x = 0): Felder[] => (x === 0 ? [] : [{ name, art, buchwert: `${x},00`, wert: `${x},00`, wesentlich: "nein" }]);
  const dinge = [...d.dinge.filter((x) => x["art"] !== "forderung" && x["name"] !== "Altes Lastenrad"), ...ding("Offene Rechnungen", "forderung", b.rechnungen), ...ding("Lager", "ware", b.lager)];
  return wechsel({ bleibt: [], wertBetrieb: "300000,00" }, { dinge, schulden: b.schulden ? [{ name: "Offene Kosten", art: "rechnung", betrag: `${b.schulden},00` }] : [] });
}
/** Die Einbringungsdatei aus dem Beispiel, mit Änderungen im Abschnitt „einbringung“ */
function wechsel(einbringung: Felder = {}, oben: Felder = {}): string {
  const d = JSON.parse(lies("einbringung-2027.json")) as Felder;
  return JSON.stringify({ ...d, ...oben, einbringung: { ...(d["einbringung"] as Felder), ...einbringung } });
}

test("Betriebsvergleich: ein Jahr auf allen drei Wegen, alles ausgeschüttet", () => {
  const v = rechne(["110000,00"]);
  // Gewerbesteuer: 85.500 × 3,5 % = 2.992 × 410 % = 12.267,20. ESt auf 100.000: 30.864 − 4 × 2.992 = 18.896, unter der Freigrenze für den Soli.
  const e = weg(v, "einzelunternehmen");
  assert.deepEqual([e.summe.betriebssteuernCent, e.summe.privateSteuerCent, e.bleibtCent, e.allesPrivatCent], [1_226_720, 1_889_600, 7_883_680, 7_883_680]);
  // GmbH: 110.000 − 50.000 = 60.000. 9.000 + 495 + 2.100 × 410 % (8.610) = 18.105. Ausschüttung 41.895.
  // Gehalt: 50.000 − 1.230 − 10.000 = 38.770, z = 2,0971 → 6.822. Ausschüttung: 40.895 × 25 % = 10.223,75, Soli 562,30.
  const g = weg(v, "eigene-firma");
  assert.deepEqual([g.summe.betriebssteuernCent, g.summe.privateSteuerCent, g.bleibtCent, g.allesPrivatCent], [1_810_500, 1_760_805, 7_428_695, 7_428_695]);
  assert.deepEqual(g.jahre.map((j) => [j.gehaltCent, j.ausschuettungCent]), [[5_000_000, 4_189_500]]);
  // Holding: 5 % von 41.895 = 2.094,75. 314 + 17,27 + 70 × 410 % (287) = 618,27. Es bleiben 41.276,73, darauf 10.069,18 + 553,80.
  const t = weg(v, "tochter");
  assert.deepEqual([t.summe.betriebssteuernCent, t.summe.privateSteuerCent, t.bleibtCent], [1_872_327, 1_744_498, 7_383_175]);
  assert.match(v.ergebnis.join("\n"), /Was der Wechsel selbst kostet, fehlt noch/);
  assert.equal(v.wechsel, null);
});

test("Betriebsvergleich: Was in der Firma bleibt, kostet erst am Ende", () => {
  // A: 50.000 − 6.822 + 41.895 = 85.073, 6.236,20 mehr als selbstständig. B wie mit voller Ausschüttung.
  const v = rechne(["110000,00"], { bleibtInFirma: "100", holding: null });
  const g = weg(v, "eigene-firma");
  assert.deepEqual([g.bleibtCent, g.allesPrivatCent, g.spaetereSteuerCent], [8_507_300, 7_428_695, 1_078_605]);
  assert.equal(v.wege.length, 2);
  assert.match(v.ergebnis[0]!, /„GmbH“ vorn: 85\.073,00 €, 6\.236,20 € mehr als „Selbstständig bleiben“/);
  assert.match(v.ergebnis[1]!, /„Selbstständig bleiben“ vorn: 78\.836,80 €, 4\.549,85 € mehr als „GmbH“/);
});

test("Betriebsvergleich: Steuer auf den Wechsel, nur der Übergang zählt für die Gewerbesteuer", () => {
  // Übergang 11.900 − 1.900 − 1.400 = 8.600, Lastenrad 1.000, Kosten −5.000: zusammen 4.600.
  // Messbetrag 94.100 × 3,5 % = 3.293 statt 2.992: 301 × 410 % = 1.234,10. ESt 4.600 × 42 % = 1.932 − 4 × 301 = 728.
  const v = rechne(["110000,00"], {}, wechsel());
  const w = v.wechsel!;
  assert.deepEqual([w.jahr, w.gewinnCent, w.gewerbegewinnCent, w.kostenCent, w.gewerbesteuerCent, w.steuerCent, w.krankenkasseCent, w.gesamtCent], [2026, 460_000, 860_000, 500_000, 123_410, 72_800, 0, 696_210]);
  // Ohne den Übergang: 1.000 − 5.000 = −4.000, × 42 % = 1.680 weniger Steuer. Es zählen 5.000 − 1.680 = 3.320, nur früher kommen 1.234,10 + 728 + 1.680.
  assert.deepEqual([w.zaehltCent, w.nurFrueherCent], [332_000, 364_210]);
  assert.deepEqual(w.posten.map((p) => [p.text, p.betragCent]), [["Kosten, die du trägst", 500_000], ["Steuer auf offene Rechnungen, Lager und offene Schulden", 364_210], ["Übrige Steuer, Minus heißt gespart", -168_000]]);
  assert.deepEqual(v.wege.map((x) => x.wechselCent), [0, 332_000, 332_000]);
  assert.deepEqual([weg(v, "eigene-firma").bleibtCent, weg(v, "eigene-firma").allesPrivatCent], [7_428_695 - 332_000, 7_428_695 - 332_000]);
  assert.match(v.raenge[0]!.saetze.join(" "), /Wechsel 3\.320,00 € höher/);
  assert.match(v.ergebnis.join("\n"), /Für den Wechsel brauchst du sofort 6\.962,10 €\. Im Vergleich sind davon 3\.320,00 € abgezogen\. Die übrigen 3\.642,10 € sind Steuer, die du als Selbstständiger später auch zahlen würdest\./);
  // Freier Beruf: keine Gewerbesteuer und keine Anrechnung. 1.932 ESt, Soli 11,9 % × 12.446 − 11,9 % × 10.514 = 1.481,07 − 1.251,16 = 229,91.
  const frei = rechne(["110000,00"], { betrieb: { art: "freier-beruf", hebesatz: null } }, wechsel()).wechsel!;
  assert.deepEqual([frei.gewerbesteuerCent, frei.steuerCent, frei.gesamtCent], [0, 216_191, 716_191]);
});

test("Betriebsvergleich: Krankenkasse im Betrag, der nur früher kommt", () => {
  // Grenze 76.500. Mit dem Wechsel 78.000 + 4.600, ohne ihn 78.000: beide darüber, kein Unterschied. Ohne den Übergang 78.000 − 4.000 = 74.000: 2.500 × 21,1 % = 527,50 weniger.
  const v = rechne(["78000,00"], { betrieb: { gewinnDavor: "78000,00" }, person: { krankenversicherung: "freiwillig" }, krankenkasse: KASSE }, wechsel());
  assert.deepEqual([v.wechsel!.krankenkasseCent, v.wechsel!.nurFrueherKrankenkasseCent], [0, 52_750]);
  assert.deepEqual(v.wechsel!.posten.slice(1).map((p) => p.text), ["Steuer und Krankenkasse auf offene Rechnungen, Lager und offene Schulden", "Übrige Steuer und Krankenkasse, Minus heißt gespart"]);
  assert.match(v.ergebnis.join("\n"), /sind Steuer und Krankenkasse, die du als Selbstständiger später auch zahlen würdest/);
  assert.match(v.annahmen.join("\n"), /Steuer und Krankenkasse auf offene Rechnungen.*beides dann gleich hoch/);
});

test("Betriebsvergleich: Offene Beträge behandeln beide Seiten gleich", () => {
  const t = { bleibtInFirma: "60" };
  const mit = (b: Parameters<typeof offen>[0]): Betriebsvergleich => rechne(jahre("110000,00", 3), t, offen(b));
  const kern = (v: Betriebsvergleich): unknown => [v.wege, v.raenge, v.kippgrenzen];
  const ohne = mit({});
  // 5.000 − 42 % × 5.000
  assert.deepEqual([ohne.wechsel!.nurFrueherCent, ohne.wechsel!.zaehltCent, ohne.wechsel!.gesamtCent], [0, 290_000, 290_000]);
  assert.deepEqual(ohne.wechsel!.posten.map((p) => [p.text, p.betragCent]), [["Kosten, die du trägst", 500_000], ["Steuer, Minus heißt gespart", -210_000]]);
  assert.doesNotMatch(ohne.ergebnis.join("\n"), /später auch/);
  for (const b of [{ rechnungen: 10_000 }, { lager: 20_000 }, { schulden: 12_000 }, { rechnungen: 30_000, lager: 5_000, schulden: 7_000 }]) assert.deepEqual(kern(mit(b)), kern(ohne));
  // Mehr Schulden als Forderungen. Gewerbesteuer 73.500 × 3,5 % = 2.572 statt 2.992: −420 × 410 % = −1.722. ESt 12.000 × 42 % = 5.040, Anrechnung 1.680 weniger.
  const schulden = mit({ schulden: 12_000 });
  assert.deepEqual([schulden.wechsel!.nurFrueherCent, schulden.wechsel!.gesamtCent], [-508_200, -218_200]);
  assert.match(schulden.ergebnis.join("\n"), /kostet einmal 2\.900,00 €.*\nDafür sparst du beim Wechsel 5\.082,00 € Steuer, weil offene Schulden sofort zählen\. Zusammen zahlst du für 2026 sogar 2\.182,00 € weniger\. Als Selbstständiger sparst du diese 5\.082,00 € später auch/);
});

test("Betriebsvergleich: Fälle mit offenen Beträgen, mit dem Jahr, ab dem es wieder drin ist", () => {
  // Je Fall: nur früher, zählt, A der GmbH gegen selbstständig nach fünf Jahren, wieder drin bei zehn Jahren.
  // Die ersten beiden von Hand. A und das Jahr hat bei Gewerbe und freiem Beruf auch ein zweites, getrenntes Modell ergeben.
  const pruefe = (gewinn: string, t: Teile, e: string, soll: number[]): void => {
    const oben = { bleibtInFirma: "60", holding: null, gehalt: "48000,00", ...t, betrieb: { gewinnDavor: gewinn, ...t.betrieb }, firma: { laufendeKosten: "4000,00", ...t.firma } };
    const [v5, v10] = [rechne(jahre(gewinn, 5), oben, e), rechne(jahre(gewinn, 10), oben, e)];
    assert.deepEqual([v5.wechsel!.nurFrueherCent, v5.wechsel!.zaehltCent, weg(v5, "eigene-firma").bleibtCent - weg(v5, "einzelunternehmen").bleibtCent, weg(v10, "eigene-firma").wiederDrin.bleibtCent], soll);
  };
  const frei = { art: "freier-beruf", hebesatz: null };
  // Gewerbe, ein Monat offen. Früher: 10.000 × 42 % + 350 × 410 % − 350 × 4 = 4.235, Soli 11,9 % × (22.396 − 20.350) = 243,47. Zählt: 5.000 − 2.100 − Soli 11,9 % × (21.696 − 20.350) = 160,17.
  pruefe("120000,00", {}, offen({ rechnungen: 10_000 }), [447_847, 273_983, 412_171, 2030]);
  // Freier Beruf, zwei Monate offen. Früher: 20.000 × 42 % = 8.400, Soli 5,5 % × 41.364 = 2.275,02 statt 11,9 % × 12.614 = 1.501,06. Zählt: 5.000 − 2.100 − 249,90.
  pruefe("120000,00", { betrieb: frei }, offen({ rechnungen: 20_000 }), [917_396, 265_010, 1_049_439, 2028]);
  // Onlineshop mit Lager und offenen Rechnungen. Früher: 30.744 × 42 % = 12.913, 1.075 × 410 % = 4.407,50, − 4 × 1.075. Kein Soli. Zählt: 5.000 − 2.100.
  pruefe("95000,00", { gehalt: "40000,00", person: { abzuege: "0,00", krankenversicherung: "freiwillig" }, krankenkasse: KASSE }, offen({ lager: 20_000, rechnungen: 10_744 }), [1_302_050, 290_000, 446_965, 2029]);
  // Paar, freier Beruf. Zu versteuern 131.000, 136.000 und 151.000: 32.814, 34.860 und 41.148. Früher: 8.334 + Soli 11,9 % × 448 = 53,31. Zählt: 5.000 − 2.046.
  pruefe("140000,00", { betrieb: frei, gehalt: "24000,00", firma: { laufendeKosten: "3000,00" }, person: { abzuege: "4000,00", zusammenveranlagung: true }, bleibtInFirma: "100" }, offen({ rechnungen: 20_000 }), [838_731, 295_400, -222_125, 2032]);
});

test("Betriebsvergleich: ab wann der Wechsel wieder drin ist", () => {
  // Kosten 12.000, ohne den Übergang 11.000 Minus: Es zählen 12.000 − 42 % × 11.000 = 7.380. Vorteil der GmbH 2027: 6.236,20. 2028 kommen 14 % statt 15 % Körperschaftsteuer dazu: noch einmal 6.236,20 + 633.
  const t = { bleibtInFirma: "100", holding: null };
  const teuer = wechsel({ kosten: "12000,00" });
  assert.equal(rechne(["110000,00"], t, teuer).wechsel!.zaehltCent, 738_000);
  assert.deepEqual(weg(rechne(["110000,00"], t, teuer), "eigene-firma").wiederDrin, { bleibtCent: null, allesPrivatCent: null });
  const v = rechne(jahre("110000,00", 3), t, teuer);
  assert.deepEqual(weg(v, "eigene-firma").wiederDrin, { bleibtCent: 2028, allesPrivatCent: null });
  assert.match(v.ergebnis.join("\n"), /GmbH: Die Kosten des Wechsels sind in A ab Ende 2028 wieder drin, in B in den gerechneten Jahren nicht\./);
  // Ohne Kosten des Wechsels gleich im ersten Jahr
  assert.equal(weg(rechne(jahre("110000,00", 3), t), "eigene-firma").wiederDrin.bleibtCent, 2027);
  // Ein Vorteil, der wieder verloren geht, zählt nicht: 2028 sind die Kosten der Firma höher als das, was sie spart.
  const mitKosten = { ...t, firma: { laufendeKosten: "10000,00" } };
  const nach = (gewinne: string[]): number => { const r = rechne(gewinne, mitKosten); return weg(r, "eigene-firma").bleibtCent - weg(r, "einzelunternehmen").bleibtCent; };
  assert.ok(nach(["120000,00"]) > 0 && nach(["120000,00", "60000,00"]) < 0, `${nach(["120000,00"])} ${nach(["120000,00", "60000,00"])}`);
  assert.equal(weg(rechne(["120000,00"], mitKosten), "eigene-firma").wiederDrin.bleibtCent, 2027);
  assert.equal(weg(rechne(["120000,00", "60000,00"], mitKosten), "eigene-firma").wiederDrin.bleibtCent, null);
});

test("Betriebsvergleich: Die Grenzen stimmen mit einzelnen Rechnungen daneben überein", () => {
  const t = { bleibtInFirma: "60", holding: null };
  const v = rechne(jahre("110000,00", 2), t, wechsel());
  const vorn = (gewinn: string, bleibt = "60"): string => rechne(jahre(gewinn, 2), { ...t, bleibtInFirma: bleibt }, wechsel()).raenge[0]!.vorn;
  const k = v.kippgrenzen.find((x) => x.was === "gewinn" && x.mass === "bleibtCent")!;
  assert.equal(k.bereich.von, 5_000_000);
  assert.ok(k.abschnitte.length > 1);
  for (const a of k.abschnitte.slice(1)) {
    const genau = (cent: number): string => `${cent / 100},00`;
    assert.equal(vorn(genau(a.ab)), a.vorn);
    assert.notEqual(vorn(genau(a.ab - 10_000)), a.vorn);
  }
  const b = v.kippgrenzen.find((x) => x.was === "bleibt-in-firma")!;
  assert.ok(b.abschnitte.length > 1);
  for (const a of b.abschnitte.slice(1)) {
    assert.equal(vorn("110000,00", String(a.ab)), a.vorn);
    assert.notEqual(vorn("110000,00", String(a.ab - 1)), a.vorn);
  }
});

test("Betriebsvergleich: Gehalt genau an der Hälfte des Gewinns", () => {
  const ueber = (gehalt: string, laufendeKosten = "0,00"): number[] => rechne(["110000,00", "120000,00"], { gehalt, firma: { laufendeKosten } }).gehaltUeberHaelfte;
  assert.deepEqual(ueber("55000,00"), []);
  assert.deepEqual(ueber("55000,01"), [2027]);
  assert.deepEqual(ueber("50000,00", "10000,00"), []);
  assert.deepEqual(ueber("60000,01"), [2027, 2028]);
  assert.match(rechne(["110000,00", "120000,00"], { gehalt: "55000,01" }).ergebnis.join("\n"), /Achtung: 2027 bleibt der Firma nach dem Gehalt weniger Gewinn/);
  assert.doesNotMatch(rechne(["110000,00"], { gehalt: "0,00" }).ergebnis.join("\n"), /nach dem Gehalt/);
});

test("Betriebsvergleich: Krankenkasse, der Mindestbeitrag senkt das Einkommen auf jedem Weg", () => {
  const v = rechne(["120000,00"], { person: { abzuege: "3000,00", krankenversicherung: "freiwillig" }, krankenkasse: KASSE, gehalt: "48000,00" });
  // 21,1 % × (76.500 − 16.520) = 12.655,78. Zu versteuern 120.000 − 3.000 − 21,1 % × 76.500 (16.141,50) = 100.858 → 31.224 − 4 × 3.342 = 17.856.
  const e = weg(v, "einzelunternehmen");
  assert.deepEqual([e.summe.krankenkasseCent, e.summe.privateSteuerCent], [1_265_578, 1_785_600]);
  const ohne = rechne(["120000,00"], { person: { krankenversicherung: "freiwillig" } });
  assert.match(ohne.ergebnis.join("\n"), /Achtung: Ohne Krankenkasse gerechnet/);
  assert.equal(ohne.offen.length, 2);
});

test("Betriebsvergleich: Sperrfrist aus der Einbringungsdatei", () => {
  const s = rechne(["110000,00"], {}, wechsel()).wechsel!.sperrfrist;
  assert.deepEqual([s.ende, s.jahre.length, s.jahre[0]!.gewinnCent, s.jahre[6]!.gewinnCent], ["2033-12-31", 7, 14_700_000, 2_100_000]);
  const ohneWert = rechne(["110000,00"], {}, wechsel({ wertBetrieb: null }));
  assert.ok(ohneWert.wechsel!.sperrfrist.jahre.every((j) => j.gewinnCent === null));
  assert.match(ohneWert.sperrfrist.join("\n"), /fehlt der Wert des Betriebs/);
});

test("Betriebsvergleich: Bei der UG fehlt der Wechsel, und der Grund steht dabei", () => {
  const ug = { firma: { rechtsform: "ug", stammkapital: "1000,00" } };
  const v = rechne(["110000,00"], ug);
  assert.match(v.ergebnis.join("\n"), /Achtung: Was der Wechsel in eine UG kostet.*lässt sich hier nicht rechnen\. Bei der Gründung einer UG.*§ 5a Abs\. 2 Satz 2 GmbHG.*Zwischenstand/);
  assert.doesNotMatch([...v.ergebnis, ...v.offen].join("\n"), /--anlage|Einbringungsdatei/);
  assert.match(v.offen.join("\n"), /Wechsels in eine UG/);
  assert.ok(v.nichtUnterstuetzt.some((x) => x.startsWith("Kosten und Steuer des Wechsels in eine UG")));
  bricht(() => rechne(["110000,00"], ug, wechsel()), /Nicht unterstützt: Kosten und Steuer des Wechsels in eine UG.*Ohne --anlage/);
});

test("Betriebsvergleich: Jede Ausschlussfrage bricht ab", () => {
  const basis = JSON.parse(datei(["110000,00"])) as { ausschluss: Felder };
  for (const [frage, text] of Object.entries(BETRIEB_AUSSCHLUESSE)) {
    bricht(() => berechneBetriebsvergleich(JSON.stringify({ ...basis, ausschluss: { ...basis.ausschluss, [frage]: true } }), null, HEUTE), new RegExp(text.slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("Betriebsvergleich: Was nicht sicher geht, bricht ab", () => {
  bricht(() => rechne(["-1,00"]), /gewinne/);
  bricht(() => rechne(["49999,99"]), /deckt der Gewinn von 49\.999,99 € nicht Gehalt und Kosten/);
  bricht(() => rechne(["49999,99", "60000,00", "40000,00", "12000,00"]), /^[^\n]*2027 deckt der Gewinn[^\n]*Dasselbe gilt für 2029, 2030\.[^\n]*$/);
  assert.ok(rechne(["50000,00"]));
  bricht(() => rechne(["110000,00"], { holding: { mehrkosten: "80000,00" } }), /Kosten der Holding/);
  bricht(() => rechne(["110000,00"], { startjahr: 2026 }), /2026/);
  bricht(() => rechne(["110000,00"], { person: { abzuege: "110000,01" } }), /„abzuege“ ist höher/);
  bricht(() => berechneBetriebsvergleich(datei(["110000,00"]).replace('"ohneSozialversicherung":true', '"ohneSozialversicherung":false'), null, HEUTE), /Sozialversicherung/);
  // Die Einbringungsdatei muss passen.
  const mit = (e: string, t: Teile = {}) => () => rechne(["110000,00"], t, e);
  bricht(mit(wechsel({ stichtag: "2027-01-31" })), /Stichtag ist der 31\.01\.2027/);
  bricht(mit(JSON.stringify({ ...JSON.parse(wechsel()), einbringung: null, holding: null })), /Abschnitt „einbringung“/);
});
