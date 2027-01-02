import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { type Gmbhabschluss, berechneBuecher, berechneGmbh, berechneWandeldarlehen, erstelleGmbhEBilanz, leseAbschlussangaben, leseBuchhaltung, leseJahresdateien } from "../src/index.ts";
import { tag } from "../src/gemeinsam/datum.ts";
import { FIRMA, angaben } from "./gmbh-hilfe.ts";
import { ausgabe, datei, einnahme } from "./hilfe.ts";

type Datei = Record<string, any>;
const EBILANZ = { steuernummer: "9999012345678", strasse: "Weg", hausnummer: "1", plz: "10115", ort: "Berlin", geschaeftstaetigkeit: "Handel", vorjahrBeginn: "2025-01-01" };
const WANDLUNG: Datei = { eintragung: "2026-07-01", stammkapital: "5000,00", zinsen: "3000,00", zuzahlung: { datum: "2026-06-20", betrag: "10000,00" }, vollWerthaltig: true };
/** 3.000 € Zinsen bis 30.06., nie gezahlt */
const zinsen = (bis = "2026-06-30", betrag = "3000,00"): Datei => ausgabe("ohne-umsatzsteuer", bis, { id: `z-${bis}`, text: "Zinsen Wandeldarlehen", kategorie: "schuldzinsenUebrige", netto: betrag, steuer: "0,00", zahlungsdatum: null });

/** Bank 130.000, Wandeldarlehen 100.000, Stammkapital 25.000, Gewinnvortrag 5.000 */
const abschluss = (wandlung: Datei, bank: string, { darlehen = {}, rest = {}, salden = {} }: { darlehen?: Datei; rest?: Datei; salden?: Datei } = {}): string => angaben(bank, {
  geldkonten: [{ name: "Bank", jahresende: bank, art: "bank" }], ebilanz: EBILANZ,
  darlehen: [{ name: "Wandeldarlehen Ada", art: "wandeldarlehen", vorjahr: "100000,00", jahresende: "0,00", bewegungen: [], wandlung, ...darlehen }], ...rest,
}, { salden: { "1500": "130000,00", "2000": "25000,00", "2020": "5000,00", "2320": "100000,00", ...salden } });
const buchhaltung = (buchungen: Datei[], firma: Datei = {}) => leseBuchhaltung(datei(2026, { ...FIRMA, ...firma }, buchungen)).buchhaltung;
const rechne = (buchungen: Datei[], a: string, firma: Datei = {}): Gmbhabschluss => berechneGmbh(buchhaltung(buchungen, firma), leseAbschlussangaben(a));
const haben = (e: Gmbhabschluss, konto: string): number => 0 - (e.saldenliste.find((s) => s.konto === konto)?.saldoCent ?? 0) / 100;
const bricht = (f: () => unknown, muster: RegExp): void => { assert.throws(f, (e: unknown) => { assert.match(String((e as Error).message), muster); return true; }); };

test("Umwandlung mit Zinsen und Zuzahlung: 113.000 €, davon 5.000 € Stammkapital", () => {
  const e = rechne([zinsen()], abschluss(WANDLUNG, "140000,00"));
  // 100.000 + 3.000 + 10.000 − 5.000 = 108.000 Kapitalrücklage. Kein Gewinn, nur 3.000 € Zinsen als Aufwand
  assert.deepEqual(["2000", "2010", "2320", "2200", "2330", "4130", "7000"].map((k) => haben(e, k)), [30_000, 108_000, 0, 0, 0, 0, -3_000]);
  assert.equal(e.jahresergebnisCent, -300_000);
  assert.deepEqual(e.bilanz.passiva.map((p) => [p.posten, p.betragCent]), [["A.I", 3_000_000], ["A.II", 10_800_000], ["A.IV", 500_000], ["A.V", -300_000]]);
  // Nur die Kapitalrücklage geht in das Einlagekonto, nicht das Stammkapital.
  assert.equal(e.steuerlichesEinlagekontoCent, 10_800_000);
  assert.deepEqual([e.folgejahr.vorjahr["stammkapitalLautVertrag"], e.folgejahr.darlehen], ["30000,00", []]);
  // Das Geld deckt zuerst den Nennbetrag.
  assert.deepEqual(e.buchungen.filter((b) => ["2000", "2010"].includes(b.haben)).map((b) => [b.datum, b.soll, b.haben, b.betragCent]), [
    ["2026-07-01", "2330", "2000", 500_000], ["2026-07-01", "2330", "2010", 500_000], ["2026-07-01", "2320", "2010", 10_000_000], ["2026-07-01", "2200", "2010", 300_000],
  ]);
  assert.match(e.anhang.join(" "), /eingetragen am 01\.07\.2026: 5\.000,00 € Stammkapital und 108\.000,00 € Kapitalrücklage/);
  assert.doesNotMatch(e.hinweise.join(" "), /stehen bei den Rechnungen von Lieferanten/);
});

test("E-Bilanz: Das Eigenkapital steigt um die ganze Einlage, das Ergebnis bleibt der Zinsaufwand", () => {
  const a = leseAbschlussangaben(abschluss(WANDLUNG, "140000,00"));
  const b = buchhaltung([zinsen()]);
  const xml = erstelleGmbhEBilanz(b, a, berechneGmbh(b, a), tag(2027, 3, 1));
  const w = (position: string): string | undefined => new RegExp(`<de-gaap-ci:${position.replaceAll(".", "\\.")} [^>]*>([^<]*)<`).exec(xml)?.[1];
  // 30.000 + 113.000 − 3.000 = 140.000
  assert.deepEqual([w("BVV.profitLoss.assetsPreviousYear"), w("BVV.profitLoss.assetsCurrentYear"), w("BVV.profitLoss.contribution"), w("BVV.profitLoss")], ["30000.00", "140000.00", "113000.00", "-3000.00"]);
  assert.equal(w("bs.eqLiab.equity.subscribed.corp") ?? w("bs.eqLiab.equity.subscribed"), "30000.00");
});

test("Ohne Zinsen und Zuzahlung, auch beim Darlehen eines Gesellschafters", () => {
  const ohne = { eintragung: "2026-07-01", stammkapital: "5000,00", zinsen: "0,00", vollWerthaltig: true };
  const e = rechne([], abschluss(ohne, "130000,00"));
  assert.deepEqual([haben(e, "2000"), haben(e, "2010"), e.jahresergebnisCent], [30_000, 95_000, 0]);
  const g = rechne([], abschluss(ohne, "130000,00", { darlehen: { art: "gesellschafter", zinsen: "0,00" }, salden: { "2320": "0,00", "2300": "100000,00" } }));
  assert.deepEqual([haben(g, "2000"), haben(g, "2010"), haben(g, "2300")], [30_000, 95_000, 0]);
  // Im Jahr ausgezahlt und teilweise getilgt: 100.000 + 20.000 − 30.000 = 90.000
  const b = rechne([], abschluss(ohne, "120000,00", { darlehen: { bewegungen: [{ datum: "2026-02-01", betrag: "20000,00" }, { datum: "2026-03-01", betrag: "-30000,00" }] } }));
  assert.equal(haben(b, "2010"), 85_000);
});

test("Zinsen nach der Umwandlung oder schon gezahlte Zinsen kann niemand wandeln", () => {
  const a = abschluss(WANDLUNG, "140000,00");
  bricht(() => rechne([zinsen("2026-07-02")], a), /Umwandlung von 3\.000,00 € Zinsen.*nur 0,00 € Zinsen offen/);
  // Zwei Darlehen teilen sich 3.000 € offene Zinsen.
  const d = JSON.parse(a);
  d.darlehen.push({ name: "Zweites", art: "wandeldarlehen", vorjahr: "50000,00", jahresende: "0,00", bewegungen: [], wandlung: { ...WANDLUNG, zinsen: "0,01", zuzahlung: null } });
  d.vorjahr.salden["2320"] = "150000,00";
  d.vorjahr.salden["1500"] = "180000,00";
  d.geldkonten[0].jahresende = "190000,00";
  bricht(() => rechne([zinsen()], JSON.stringify(d)), /Zinsen offen/);
  d.darlehen[1].wandlung.zinsen = "0,00";
  const e = rechne([zinsen()], JSON.stringify(d));
  assert.deepEqual([haben(e, "2000"), haben(e, "2010")], [35_000, 153_000]);
});

test("UG: unter 25.000 € nur mit Geld für das ganze neue Stammkapital, ab 25.000 € auch ohne und ohne Rücklage", () => {
  const ug = (stammkapital: string, zuzahlung: string | null, bank: string): (() => Gmbhabschluss) => () => rechne(
    [einnahme("steuerfrei-ohne-vorsteuer", "2026-05-05", { netto: "1000,00", steuer: "0,00" })],
    abschluss({ ...WANDLUNG, stammkapital, zinsen: "0,00", zuzahlung: zuzahlung === null ? null : { datum: "2026-06-20", betrag: zuzahlung } }, bank, { salden: { "2000": "1000,00", "2020": "29000,00" } }), { rechtsform: "ug" });
  bricht(ug("500,00", null, "131000,00"), /§ 5a Abs\. 2 GmbHG, BGH/);
  bricht(ug("500,00", "499,99", "131499,99"), /§ 5a Abs\. 2/);
  const klein = ug("500,00", "500,00", "131500,00")();
  // 1.000 − 150 − 8,25 − 140 = 701,75, ein Viertel aufgerundet
  assert.deepEqual([haben(klein, "2000"), haben(klein, "2010"), klein.einstellungRuecklageCent], [1_500, 100_000, 17_544]);
  bricht(ug("23999,00", null, "131000,00"), /danach 24\.999,00/);
  const gross = ug("24000,00", null, "131000,00")();
  assert.deepEqual([haben(gross, "2000"), haben(gross, "2010"), gross.einstellungRuecklageCent], [25_000, 76_000, 0]);
  assert.match(gross.hinweise.join(" "), /keine gesetzliche Rücklage mehr bilden/);
});

test("UG: Jede Eintragung zählt für sich, am selben Tag zusammen", () => {
  const ohneGeld = { zinsen: "0,00", zuzahlung: null, vollWerthaltig: true };
  const zwei = (erste: Datei, zweite: Datei, bank = "130000,00") => (): Gmbhabschluss => {
    const d = JSON.parse(abschluss({ ...ohneGeld, ...erste }, bank, { salden: { "1500": "130000,00", "2000": "1000,00", "2020": "29000,00", "2320": "100000,00" } }));
    d.darlehen[0].vorjahr = "40000,00";
    // Die spätere Eintragung steht in der Datei zuerst.
    d.darlehen.unshift({ name: "Zweites", art: "wandeldarlehen", vorjahr: "60000,00", jahresende: "0,00", bewegungen: [], wandlung: { ...ohneGeld, ...zweite } });
    return rechne([], JSON.stringify(d), { rechtsform: "ug" });
  };
  const spaeter = { eintragung: "2026-10-01", stammkapital: "14000,00" };
  // 1.000 + 10.000 = 11.000 aus einem Darlehen, erst im Oktober 25.000
  bricht(zwei({ eintragung: "2026-03-01", stammkapital: "10000,00" }, spaeter), /01\.03\.2026.*danach 11\.000,00 €.*§ 5a Abs\. 2 GmbHG/);
  // Am selben Tag: 1.000 + 10.000 + 14.000 = 25.000
  const e = zwei({ eintragung: "2026-10-01", stammkapital: "10000,00" }, spaeter)();
  assert.deepEqual([haben(e, "2000"), haben(e, "2010")], [25_000, 76_000]);
  // Die erste ganz in Geld: 10.000 dazu, Rücklage 110.000 − 24.000
  const g = zwei({ eintragung: "2026-03-01", stammkapital: "10000,00", zuzahlung: { datum: "2026-02-20", betrag: "10000,00" } }, spaeter, "140000,00")();
  assert.deepEqual([haben(g, "2000"), haben(g, "2010")], [25_000, 86_000]);
});

test("Der offene Punkt zum niedrigen Zins steht auch ohne Umwandlung da, aber nicht bei anderen Darlehen", () => {
  const hinweise = (art: string, konto: string): string => rechne([], abschluss({}, "130000,00", {
    darlehen: { art, jahresende: "100000,00", wandlung: undefined, ...(art === "gesellschafter" ? { zinsen: "0,00" } : {}) }, salden: { "2320": "0,00", [konto]: "100000,00" },
  })).hinweise.join("\n");
  assert.match(hinweise("wandeldarlehen", "2320"), /Offen bei „Wandeldarlehen Ada“: War der Zins niedrig.*§ 272 Abs\. 2 Nr\. 2 HGB/);
  assert.doesNotMatch(hinweise("gesellschafter", "2300"), /War der Zins niedrig/);
  // Im Jahr der Umwandlung genau einmal
  assert.equal(rechne([zinsen()], abschluss(WANDLUNG, "140000,00")).hinweise.filter((h) => h.includes("War der Zins niedrig")).length, 1);
});

test("Was nicht sicher ist, bricht ab", () => {
  const mit = (w: Datei, mehr: Parameters<typeof abschluss>[2] = {}) => () => rechne([zinsen()], abschluss({ ...WANDLUNG, ...w }, "140000,00", mehr));
  bricht(mit({ eintragung: "2027-01-15" }), /liegt nicht in 2026.*§ 54 Abs\. 3 GmbHG/);
  bricht(mit({ vollWerthaltig: false }), /nicht voll werthaltig/);
  bricht(mit({ vollWerthaltig: undefined }), /vollWerthaltig/);
  bricht(mit({ stammkapital: "5000,50" }), /volle Euro/);
  bricht(mit({ stammkapital: "113001,00" }), /kleiner als das neue Stammkapital/);
  bricht(mit({ zuzahlung: { datum: "2026-07-02", betrag: "10000,00" } }), /vor der Eintragung/);
  bricht(mit({}, { darlehen: { jahresende: "20000,00" } }), /nur ein Teil/);
  bricht(mit({}, { darlehen: { bewegungen: undefined } }), /bewegungen/);
  bricht(mit({}, { darlehen: { bewegungen: [{ datum: "2026-08-01", betrag: "-10,00" }] } }), /Nach der Umwandlung/);
  bricht(mit({}, { darlehen: { art: "gesellschafter", zinsverzicht: { datum: "2026-06-30", betrag: "1,00", werthaltig: "0,00" } } }), /beim selben Darlehen/);
  bricht(mit({}, { darlehen: { art: "bank" } }), /wandlung/);
  const ausschuettung = { beschlossenAm: "2026-03-01", ausgezahltAm: "2026-03-01", betrag: "1000,00", kapitalertragsteuer: "250,00", solidaritaetszuschlag: "13,75", kirchensteuer: "0,00", steuerGezahlt: "263,75", steuerGezahltAm: "2026-03-01" };
  bricht(mit({}, { rest: { ausschuettungen: [ausschuettung] } }), /Ausschüttung im selben Jahr/);
  bricht(mit({}, { salden: { "1350": "1000,00", "1500": "129000,00" }, rest: { einlagen: { eingefordert: "0,00", einzahlungen: [] } } }), /Stammkapital offen|einlagen/);
});

test("Der Abschluss nimmt den Eintrag aus „wandeldarlehen“ unverändert", () => {
  const datei = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../beispiel/wandeldarlehen-2026.json"), "utf8"));
  const wandlung = berechneWandeldarlehen(JSON.stringify(datei), tag(2027, 1, 15)).firma?.wandlung;
  const a = abschluss({ ...wandlung, vollWerthaltig: true }, "80625,00", { darlehen: { vorjahr: "50000,00" }, salden: { "1500": "80000,00", "2320": "50000,00" } });
  const e = rechne([zinsen("2026-06-30", "4500,00")], a);
  assert.deepEqual([haben(e, "2000"), haben(e, "2010"), haben(e, "2320"), haben(e, "2200")], [25_625, 54_500, 0, 0]);
});

test("Zwischenstand: Vor der Eintragung ist die Zuzahlung eine Schuld, danach Eigenkapital", () => {
  const dateien = leseJahresdateien([datei(2026, FIRMA, [zinsen()]), abschluss(WANDLUNG, "140000,00")], { laufend: true });
  const ende = (stand: string, konto: string): number | undefined => berechneBuecher(dateien, { stand }).konten.find((k) => k.konto === konto)?.endeCent;
  // Haben steht mit Minus.
  assert.deepEqual([ende("2026-06-30", "2330"), ende("2026-06-30", "2320"), ende("2026-06-30", "2000")], [-1_000_000, -10_000_000, -2_500_000]);
  assert.deepEqual([ende("2026-07-31", "2000"), ende("2026-07-31", "2010")], [-3_000_000, -10_800_000]);
});
