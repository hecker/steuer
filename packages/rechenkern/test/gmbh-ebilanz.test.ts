import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { tag } from "../src/gemeinsam/datum.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { GMBH_KONTEN } from "../src/gmbh/konten.ts";
import { berechneGmbh, erstelleGmbhEBilanz, leseAbschlussangaben, leseBuchhaltung } from "../src/index.ts";
import { FIRMA, SALDEN, angaben } from "./gmbh-hilfe.ts";
import { anlage, ausgabe, bricht, datei, einnahme, nachweise, verschoben, werte } from "./hilfe.ts";

// Testdaten werden frei verändert, auch zu ungültigen Dateien.
type Datei = any;

const lies = (name: string): Datei => JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../beispiel", name), "utf8"));
const beispiel = (): [Datei, Datei] => [lies("gmbh-2026.json"), lies("gmbh-abschluss-2026.json")];
const EBILANZ = { steuernummer: "9999012345678", strasse: "Weg", hausnummer: "1", plz: "10115", ort: "Berlin", geschaeftstaetigkeit: "Handel", vorjahrBeginn: "2025-01-01" };

function erstelle(buchungen: Datei, abschluss: Datei, erstellt = tag(abschluss.jahr + 1, 3, 1)): string {
  const { buchhaltung } = leseBuchhaltung(JSON.stringify(buchungen));
  const a = leseAbschlussangaben(JSON.stringify(abschluss));
  return erstelleGmbhEBilanz(buchhaltung, a, berechneGmbh(buchhaltung, a), erstellt);
}

/** `bank`: Stand am 31.12. */
function kurz(buchungen: Datei[], bank: string, vorjahr: Datei = {}, firma: Datei = {}): string {
  const a = JSON.parse(angaben(bank, { ebilanz: EBILANZ, geldkonten: [{ name: "Bank", jahresende: bank, art: "bank" }] }, vorjahr));
  return erstelle(JSON.parse(datei(2026, { ...FIRMA, ...firma }, buchungen)), a);
}

function gleich(text: string, erwartet: Record<string, string | null | undefined>): void {
  const w = werte(text);
  for (const [position, betrag] of Object.entries(erwartet)) assert.equal(w(position), betrag, position);
}

const TC = "is.netIncome.regular.operatingTC";
const UMSATZ = `${TC}.grossTradingProfit.totalOutput.netSales.grossSales`;
const LEISTUNG = `${TC}.grossTradingProfit.materialServices.services`;

/** Von Hand gerechnet, siehe auch beispiel/README.md */
const BEISPIEL: Record<string, string | null> = {
  "bs.ass": "58865.00", "bs.eqLiab": "58865.00", "bs.ass.fixAss.tan": "3150.00", "bs.ass.fixAss.intan": null,
  "bs.ass.currAss.cashEquiv.bank": "40265.00", "bs.ass.currAss.cashEquiv.cash": "200.00", "bs.ass.currAss.cashEquiv": "40465.00",
  // 60.000 + 5.000 + 3 von 12 Monaten aus 1.200
  [`${UMSATZ}.generalRateVAT`]: "65300.00", [UMSATZ]: "65300.00",
  // Werkbank 3.600 / 6 = 600, Laptop 1.800 / 3 × 9 / 12 = 450, dazu die Bohrmaschine
  [`${TC}.deprAmort.fixAss.tan.other`]: "1050.00", [`${TC}.deprAmort.fixAss.tan.lowValueAs`]: "300.00", [`${TC}.deprAmort`]: "1350.00",
  // Bewirtung 100, davon 70 %
  [`${TC}.otherCost.limitedDeductible.entertainment.deductible`]: "70.00", [`${TC}.otherCost.limitedDeductible.entertainment.nonDeductible`]: "30.00",
  // Gewerbesteuer 2025: 500 gezahlt, 497 zurückgestellt
  "is.netIncome.tax.prevPeriodPaid": "3.00", "is.netIncome.tax.gewst": "2238.60", "is.netIncome": "10919.15",
  // 25.000 + 3.000 + 5.070
  "BVV.profitLoss.assetsPreviousYear": "33070.00", "BVV.profitLoss.assetsCurrentYear": "43989.15", "BVV.profitLoss": "10919.15",
  // Werkbank 3.600. Laptop und Bohrmaschine kommen dazu, die Bohrmaschine geht als GWG gleich wieder ab.
  "grossCost.beginning": "3600.00", "gross.addition": "2100.00", "gross.release": "300.00", gross: "5400.00",
  "accDepr.beginning": "1200.00", "accDepr.DeprPeriod.regular": "1350.00", "accDepr.release": "300.00", accDepr: "2250.00", all: "3150.00",
};

test("GmbH-E-Bilanz: Beispiel von Hand nachgerechnet", () => {
  const text = erstelle(...beispiel());
  gleich(text, BEISPIEL);
  assert.match(text, /legalStatus\.GMBH /);
  const n = nachweise(text);
  for (const zeile of ["1501 bs.ass.currAss.cashEquiv.bank 40265.00", "1502 bs.ass.currAss.cashEquiv.cash 200.00", `4000 ${UMSATZ}.generalRateVAT 65300.00`]) assert.ok(n.includes(zeile), zeile);
  assert.ok(!n.some((zeile) => zeile.startsWith("1500 ")));
  const w = werte(text);
  const { ergebnisverwendung, ...immer } = ladeWissen("ebilanz", 2026).datei.ebilanz?.pflicht ?? assert.fail();
  for (const position of Object.values(immer).flat()) assert.notEqual(w(position), undefined, position);
  assert.equal(w(ergebnisverwendung[0] ?? ""), undefined);
});

test("GmbH-E-Bilanz: 2025 mit Taxonomie 6.9, 2027 mit 6.10, gleiche Zahlen", () => {
  const spaeter = beispiel().map((d) => verschoben(d, 1)) as [Datei, Datei];
  const text = erstelle(...spaeter);
  // Kein Steuersatz dieses Beispiels ändert sich 2027. Der Hebesatz 410 liegt über dem neuen Mindestsatz.
  gleich(text, BEISPIEL);
  assert.match(text, /de-gaap-ci-2026-04-01-shell-fiscal\.xsd/);
  assert.match(text, /fiscalYearBegin contextRef="D-AKTJAHR">2027-01-01</);
  bricht(() => erstelle(...spaeter, tag(2027, 12, 31)), /noch nicht vorbei/);
  const [b, a] = beispiel().map((d) => verschoben(d, -1)) as [Datei, Datei];
  const frueher = erstelle(b, a);
  gleich(frueher, BEISPIEL);
  assert.match(frueher, /de-gaap-ci-2025-04-01-shell-fiscal\.xsd/);
});

test("GmbH 2027: Mindesthebesatz 280, Grenzen für GWG und Bewirtung ohne EÜR-Wissen", () => {
  const [b, a] = beispiel().map((d) => verschoben(d, 1)) as [Datei, Datei];
  a.hebesatz = 279;
  bricht(() => erstelle(b, a), /hebesatz/);
  a.hebesatz = 280;
  // Messbetrag 546 (15.600 × 3,5 %), mal 280 %
  gleich(erstelle(b, a), { "is.netIncome.tax.gewst": "1528.80" });
  b.buchungen.find((x: Datei) => x.id === "g03").netto = "801,00";
  b.buchungen.find((x: Datei) => x.id === "g03").steuer = "152,19";
  bricht(() => erstelle(b, a), /GWG-Grenze von 800,00/);
});

test("GmbH-E-Bilanz: jedes Konto hat eine Position, jede Position eine Oberposition", () => {
  for (const jahr of [2025, 2026, 2027]) {
    const w = ladeWissen("ebilanz", jahr).datei.ebilanz ?? assert.fail();
    // 1350 gibt es nur im Gründungsjahr, dafür gibt es keine Datei. 1500 wird nach Geldkonten geteilt, 2030 ist am Jahresende leer, 2040 gehört zur Ergebnisverwendung, 7630 hängt vom Vorzeichen ab.
    assert.deepEqual([...GMBH_KONTEN.keys()].filter((k) => !w.kontenGmbh[k]), ["1350", "1500", "2030", "2040", "7630"]);
    for (const [position = ""] of Object.values(w.kontenGmbh)) {
      let oben = position;
      while (w.summen[oben]) oben = String(w.summen[oben]?.[0]);
      assert.ok(["bs.ass", "bs.eqLiab", "is.netIncome"].includes(oben), position);
    }
  }
});

test("GmbH-E-Bilanz: Umsatz und Fremdleistungen nach Umsatzsteuer getrennt", () => {
  const frei = (netto: string, rest: Datei = {}) => ({ netto, steuer: "0,00", ...rest });
  const fremd = (fall: string, netto: string, steuer = "0,00") => ausgabe(fall, "2026-05-05", { kategorie: "fremdleistungen", netto, steuer });
  const text = kurz([
    einnahme("regel-19", "2026-05-05", { netto: "10000,00", steuer: "1900,00" }),
    einnahme("regel-7", "2026-05-05", { netto: "100,00", steuer: "7,00" }),
    einnahme("eu-lieferung", "2026-05-05", frei("200,00", { ustIdKunde: "ATU12345678" })),
    einnahme("eu-leistung", "2026-05-05", frei("300,00", { ustIdKunde: "ATU12345678" })),
    einnahme("ausland", "2026-05-05", frei("400,00")),
    einnahme("13b-kunde-schuldet", "2026-05-05", frei("500,00")),
    einnahme("steuerfrei-ohne-vorsteuer", "2026-05-05", frei("600,00", { vorschrift: "§ 4 Nr. 21" })),
    einnahme("steuerfrei-ohne-vorsteuer", "2026-05-05", frei("700,00", { vorschrift: "§ 4 Nr. 12" })),
    einnahme("steuerfrei-mit-vorsteuer", "2026-05-05", frei("800,00", { vorschrift: "ausfuhr" })),
    einnahme("steuerfrei-mit-vorsteuer", "2026-05-05", frei("900,00", { vorschrift: "§ 4 Nr. 3" })),
    einnahme("steuerfrei-mit-vorsteuer", "2026-05-05", frei("1000,00", { vorschrift: "§ 4 Nr. 11" })),
    einnahme("steuerfrei-mit-vorsteuer", "2026-05-05", frei("1100,00")),
    fremd("inland-19", "2000,00", "380,00"), fremd("ohne-umsatzsteuer", "50,00"), fremd("13b-eu-19", "60,00"),
    // 30.000 + 16.600 + 1.907 Umsatzsteuer − 2.490 − 2.110
  ], "46017,00");
  gleich(text, {
    [`${UMSATZ}.generalRateVAT`]: "10000.00", [`${UMSATZ}.reducedRateVAT`]: "100.00", [`${UMSATZ}.taxExemptUStG4_1b`]: "200.00", [`${UMSATZ}.untaxable`]: "700.00",
    [`${UMSATZ}.UStG13b`]: "500.00", [`${UMSATZ}.taxExemptUStG4_8.UStG4_12`]: "700.00", [`${UMSATZ}.taxExemptUStG4_8.other`]: "1600.00", [`${UMSATZ}.taxExemptUStG4_8`]: "2300.00",
    [`${UMSATZ}.taxExemptUStG4_1a`]: "800.00", [`${UMSATZ}.taxExemptUStG4_2til7`]: "900.00", [`${UMSATZ}.unknownVAT`]: "1100.00", [`${UMSATZ}.taxExemptUStG19_1`]: null, [UMSATZ]: "16600.00",
    [`${LEISTUNG}.OtherDedInputTax`]: "2000.00", [`${LEISTUNG}.OtherNonDedInputTax`]: "50.00", [`${LEISTUNG}.UStG13bDedInputTax`]: "60.00", [LEISTUNG]: "2110.00",
  });
  // Kleinunternehmer: 60 + 19 % eigene Steuer sind Kosten
  const klein = kurz([einnahme("kleinunternehmer", "2026-05-05", frei("1000,00")), fremd("13b-eu-19", "60,00"), fremd("inland-19", "100,00", "19,00")], "30821,00", {}, { umsatzsteuer: "kleinunternehmer", gesamtumsatzVorjahr: "10000,00" });
  gleich(klein, { [`${UMSATZ}.taxExemptUStG19_1`]: "1000.00", [`${LEISTUNG}.UStG13bNonDedInputTax`]: "71.40", [`${LEISTUNG}.OtherNonDedInputTax`]: "119.00" });
});

test("GmbH-E-Bilanz: Anlagenspiegel mit Software, Verkauf, Anzahlungen und GWG", () => {
  const linear = (jahre: number) => ({ abschreibung: "linear", nutzungsdauerJahre: jahre });
  const text = kurz([
    anlage("2025-01-10", { gruppe: "immateriell", netto: "1200,00", steuer: "228,00", ...linear(3) }),
    anlage("2024-01-09", { netto: "3600,00", steuer: "684,00", ...linear(6), abgang: { art: "verkauf", datum: "2026-06-30", steuerfall: "regel-19", netto: "2500,00", steuer: "475,00", rechnungsdatum: "2026-06-30", zahlungsdatum: "2026-07-02" } }),
    // Im Vorjahr angezahlt, in diesem Jahr geliefert
    anlage("2026-07-01", { netto: "6000,00", steuer: "1140,00", zahlungsdatum: "2025-12-01", rechnungsdatum: "2025-12-01", ...linear(5) }),
    // In diesem Jahr angezahlt, noch nicht geliefert
    anlage("2027-02-01", { netto: "1000,00", steuer: "190,00", zahlungsdatum: "2026-12-01", rechnungsdatum: "2026-12-01", ...linear(5) }),
    anlage("2026-08-08", { netto: "200,00", steuer: "38,00", abschreibung: "gwg" }),
    // 30.000 + 2.975 − 1.190 − 238
  ], "31547,00", { salden: { ...SALDEN, "1010": "800,00", "1020": "2400,00", "1030": "6000,00", "2020": "14200,00" } });
  gleich(text, {
    "bs.ass.fixAss.intan": "400.00", "bs.ass.fixAss.tan.otherEquipm": "5400.00", "bs.ass.fixAss.tan.inConstrAdvPaym": "1000.00", "bs.ass.fixAss": "6800.00",
    // Werkbank 6 × 50, Maschine 6 × 100
    [`${TC}.deprAmort.fixAss.otherIntan`]: "400.00", [`${TC}.deprAmort.fixAss.tan.other`]: "900.00", [`${TC}.deprAmort.fixAss.tan.lowValueAs`]: "200.00",
    // 2.500 − Restbuchwert 2.100
    [`${TC}.otherOpRevenue.disposFixAss`]: "400.00", "is.netIncome": "-1100.00",
    "grossCost.beginning": "10800.00", "gross.addition": "1200.00", "gross.release": "3800.00",
    // Software 400, Werkbank 1.200. Mit dem Verkauf fallen 1.200 + 300 weg, dazu das GWG.
    "accDepr.beginning": "1600.00", "accDepr.DeprPeriod.regular": "1500.00", "accDepr.release": "1700.00", all: "6800.00",
  });
});

test("GmbH-E-Bilanz: UG mit Rücklage, Steuer für Vorjahre als Ertrag", () => {
  const [b, a] = beispiel();
  b.firma.rechtsform = "ug";
  a.vorjahr.salden["2000"] = "1000,00";
  a.vorjahr.salden["2010"] = "24000,00";
  // 300 mehr zurückgestellt als gezahlt: 797 − 500 = 297 Ertrag statt 3 Aufwand, das Ergebnis steigt auf 11.219,15
  a.vorjahr.salden["2100"] = "797,00";
  a.vorjahr.salden["2030"] = "4770,00";
  // Ein Viertel: 2.804,7875, aufgerundet. Bilanzgewinn: 3.000 + 4.770 + 11.219,15 − 2.804,79
  gleich(erstelle(b, a), {
    "is.netIncome.tax.prevPeriodReceived": "297.00", "is.netIncome.tax.prevPeriodPaid": undefined, "is.netIncome": "11219.15",
    "incomeUse.gainLoss.additionRevenReserves.legalRes": "2804.79", "incomeUse.gainLoss": "16184.36", "bs.eqLiab.equity.profitLoss": "16184.36", "bs.eqLiab.equity.netIncome": null,
  });
});

test("GmbH-E-Bilanz: Anzahlungen auf Software und auf Geräte getrennt", () => {
  const spaeter = { zahlungsdatum: "2026-12-01", rechnungsdatum: "2026-12-01", abschreibung: "linear", nutzungsdauerJahre: 3 };
  const text = kurz([
    anlage("2027-01-10", { gruppe: "immateriell", netto: "1000,00", steuer: "190,00", ...spaeter }),
    anlage("2027-01-10", { netto: "500,00", steuer: "95,00", ...spaeter }),
    // 30.000 − 1.190 − 595
  ], "28215,00");
  gleich(text, { "bs.ass.fixAss.intan.advPaym": "1000.00", "bs.ass.fixAss.intan": "1000.00", "bs.ass.fixAss.tan.inConstrAdvPaym": "500.00", "bs.ass.fixAss": "1500.00", "gross.addition": "1500.00" });
  assert.ok(nachweise(text).includes("1015 bs.ass.fixAss.intan.advPaym 1000.00"));
});

test("GmbH-E-Bilanz: Zinsen an Gesellschafter und zu Steuern in eigenen Feldern", () => {
  const INT = "is.netIncome.regular.fin.netInterest.expenses.regularInterest";
  const zins = (netto: string, rest: Datei = {}) => ausgabe("ohne-umsatzsteuer", "2026-05-05", { kategorie: "schuldzinsenUebrige", netto, steuer: "0,00", ...rest });
  const buchungen = [zins("1700,00"), ...["100,00", "20,00", "3,00", "4,00", "5,00", "6,00"].map((netto) => zins(netto, { text: "Finanzamt" }))];
  const neben = [["umsatzsteuer", "nachzahlungszinsen"], ["gewerbesteuer", "nachzahlungszinsen"], ["lohnsteuer", "andere-zinsen"], ["umsatzsteuer", "hinterziehungszinsen"], ["umsatzsteuer", "zuschlag"], ["koerperschaftsteuer", "zuschlag"]];
  const ids: string[] = JSON.parse(datei(2026, FIRMA, buchungen)).buchungen.map((b: Datei) => b.id);
  const mit = (a: Datei = {}, b: Datei = {}) => {
    const d = { art: "gesellschafter", vorjahr: "0,00", jahresende: "0,00" };
    return erstelle(JSON.parse(datei(2026, FIRMA, buchungen)), JSON.parse(angaben("28162,00", {
      ebilanz: EBILANZ, geldkonten: [{ name: "Bank", jahresende: "28162,00", art: "bank" }],
      darlehen: [{ name: "A", ...d, ...a }, { name: "B", ...d, ...b }],
      nebenleistungen: neben.map(([steuer, art], i) => ({ buchung: ids[i + 1], steuer, art })),
    })));
  };
  // 1.700 Zinsen: 1.000 an A mit über 25 %, 500 an B, 200 an die Bank. Zusammen mit 138 zu Steuern 1.838.
  gleich(mit({ zinsen: "1000,00", ueber25Prozent: true }, { zinsen: "500,00", ueber25Prozent: false }), {
    [`${INT}.PartnersLoans.participationOver25pt`]: "1000.00", [`${INT}.PartnersLoans.other`]: "500.00", [`${INT}.PartnersLoans`]: "1500.00", [`${INT}.misc`]: "200.00",
    [`${INT}.AO233a.deductible`]: "100.00", [`${INT}.AO233a.nondeductible`]: "20.00", [`${INT}.AO233a`]: "120.00",
    [`${INT}.AO234to237.deductible`]: "3.00", [`${INT}.AO234to237.nonDeductible`]: "4.00", [`${INT}.relatedPayments.deduct`]: "5.00", [`${INT}.relatedPayments.nondeduct`]: "6.00", [INT]: "1838.00",
  });
  bricht(() => mit({ zinsen: "1000,00", ueber25Prozent: true }), /Beim Darlehen „B“ fehlt „zinsen“/);
  bricht(() => mit({ zinsen: "1000,00" }, { zinsen: "0,00" }), /„ueber25Prozent“ fehlt/);
  bricht(() => mit({ zinsen: "1700,01", ueber25Prozent: true }, { zinsen: "0,00" }), /nur 1\.700,00 € Zinsen/);
});

test("GmbH-E-Bilanz: fehlende Angaben brechen ab", () => {
  const mit = (aendern: (b: Datei, a: Datei) => void) => () => {
    const [b, a] = beispiel();
    aendern(b, a);
    return erstelle(b, a);
  };
  bricht(mit((_, a) => { delete a.ebilanz; }), /fehlt der Abschnitt „ebilanz“ in der Abschlussdatei/);
  bricht(mit((_, a) => { delete a.geldkonten[1].art; }), /Bei „Kasse“ in „geldkonten“ fehlt „art“/);
  bricht(mit((_, a) => { a.geldkonten[1].art = "tresor"; }), /art/);
  bricht(mit((_, a) => { a.ebilanz.fruehereAbschreibungen = []; }), /fruehereAbschreibungen/);
  bricht(mit((b, a) => { b.firma.steuernummer = a.ebilanz.steuernummer.replace(/8$/, "9"); }), /Steuernummer/);
});
