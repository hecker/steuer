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
const rechne = (gewinne: string[], t: Teile = {}, einbringung: string | null = null): Betriebsvergleich => berechneBetriebsvergleich(datei(gewinne, t), einbringung, HEUTE);
const weg = (v: Betriebsvergleich, name: Projektwegname): Betriebsweg => v.wege.find((w) => w.weg === name)!;
const jahre = (gewinn: string, n: number): string[] => Array.from({ length: n }, () => gewinn);
const bricht = (f: () => unknown, muster: RegExp): void => assert.throws(f, (e: Error) => muster.test(e.message) || assert.fail(e.message));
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
  assert.deepEqual(v.wege.map((x) => x.wechselCent), [0, 696_210, 696_210]);
  assert.deepEqual([weg(v, "eigene-firma").bleibtCent, weg(v, "eigene-firma").allesPrivatCent], [7_428_695 - 696_210, 7_428_695 - 696_210]);
  assert.match(v.raenge[0]!.saetze.join(" "), /Wechsel 6\.962,10 € höher/);
  // Freier Beruf: keine Gewerbesteuer und keine Anrechnung. 1.932 ESt, Soli 11,9 % × 12.446 − 11,9 % × 10.514 = 1.481,07 − 1.251,16 = 229,91.
  const frei = rechne(["110000,00"], { betrieb: { art: "freier-beruf", hebesatz: null } }, wechsel()).wechsel!;
  assert.deepEqual([frei.gewerbesteuerCent, frei.steuerCent, frei.gesamtCent], [0, 216_191, 716_191]);
});

test("Betriebsvergleich: ab wann der Wechsel wieder drin ist", () => {
  // Vorteil der GmbH 2027: 6.236,20, weniger als 6.962,10. 2028 kommen 14 % statt 15 % Körperschaftsteuer dazu: noch einmal 6.236,20 + 633.
  const t = { bleibtInFirma: "100", holding: null };
  assert.deepEqual(weg(rechne(["110000,00"], t, wechsel()), "eigene-firma").wiederDrin, { bleibtCent: null, allesPrivatCent: null });
  const v = rechne(jahre("110000,00", 3), t, wechsel());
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

test("Betriebsvergleich: Jede Ausschlussfrage bricht ab", () => {
  const basis = JSON.parse(datei(["110000,00"])) as { ausschluss: Felder };
  for (const [frage, text] of Object.entries(BETRIEB_AUSSCHLUESSE)) {
    bricht(() => berechneBetriebsvergleich(JSON.stringify({ ...basis, ausschluss: { ...basis.ausschluss, [frage]: true } }), null, HEUTE), new RegExp(text.slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("Betriebsvergleich: Was nicht sicher geht, bricht ab", () => {
  bricht(() => rechne(["-1,00"]), /gewinne/);
  bricht(() => rechne(["49999,99"]), /deckt der Gewinn von 49\.999,99 € nicht Gehalt und Kosten/);
  assert.ok(rechne(["50000,00"]));
  bricht(() => rechne(["110000,00"], { holding: { mehrkosten: "80000,00" } }), /Kosten der Holding/);
  bricht(() => rechne(["110000,00"], { startjahr: 2026 }), /2026/);
  bricht(() => rechne(["110000,00"], { person: { abzuege: "110000,01" } }), /„abzuege“ ist höher/);
  bricht(() => berechneBetriebsvergleich(datei(["110000,00"]).replace('"ohneSozialversicherung":true', '"ohneSozialversicherung":false'), null, HEUTE), /Sozialversicherung/);
  // Die Einbringungsdatei muss passen.
  const mit = (e: string, t: Teile = {}) => () => rechne(["110000,00"], t, e);
  bricht(mit(wechsel({ stichtag: "2027-01-31" })), /Stichtag ist der 31\.01\.2027/);
  bricht(mit(wechsel(), { firma: { rechtsform: "ug", stammkapital: "1000,00" } }), /„rechtsform“ ist dort anders/);
  bricht(mit(JSON.stringify({ ...JSON.parse(wechsel()), einbringung: null, holding: null })), /Abschnitt „einbringung“/);
});
