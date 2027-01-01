import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { tag } from "../src/gemeinsam/datum.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { kontenplan } from "../src/holding/konten.ts";
import { berechneHolding, erstelleEBilanz, leseHolding } from "../src/index.ts";
import { bricht, nachweise, verschoben, werte } from "./hilfe.ts";

// Testdaten werden frei verändert, auch zu ungültigen Dateien.
type Datei = any;

const beispiel = (): Datei => JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../beispiel/holding-2026.json"), "utf8"));
const wissen = ladeWissen("ebilanz", 2026).datei.ebilanz ?? assert.fail();

/** Kleine GmbH mit 100.000 € auf der Bank und sonst nichts */
function leer(aendern: (d: Datei) => void = () => {}): Datei {
  const d = beispiel();
  delete d.annahmen;
  d.vorjahr = {
    ...d.vorjahr, salden: { "1500": "100000,00", "2000": "25000,00", "2010": "75000,00" },
    verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", einlagekonto: "75000,00",
  };
  d.beteiligungen = [];
  d.darlehen = [];
  d.vorgaenge = [];
  d.jahresende = { bank: "100000,00", rueckstellungAbschluss: "0,00", wertminderungen: [] };
  aendern(d);
  return d;
}

const beteiligung = (rest: Datei = {}) => ({ konto: "1010", name: "Probe GmbH", anteilJahresbeginn: "20", ausstehendeEinlage: "0,00", anzeichenWertminderung: false, ...rest });
const verkauf = (rest: Datei = {}) => ({
  art: "anteilsverkauf", datum: "2026-05-04", text: "Verkauf", beteiligung: "Probe GmbH", verkaufteAnteile: 100, anteileVorher: 100, preis: "12000,00",
  vollstaendigBezahlt: true, eingebracht: false, frueherSteuerwirksamAbgeschrieben: false, ...rest,
});

function erstelle(d: Datei, erstellt = tag(d.jahr + 1, 3, 1)): string {
  const h = leseHolding(JSON.stringify(d));
  return erstelleEBilanz(h, berechneHolding(h), erstellt);
}

const TC = "is.netIncome.regular.operatingTC";
const FIN = "is.netIncome.regular.fin";

test("E-Bilanz: Beispiel von Hand nachgerechnet", () => {
  const w = werte(erstelle(beispiel()));
  const erwartet: Record<string, string> = {
    // Beteiligungen 30.000 + 48.000 + 40.000 + 5.000 + 53.000, Ausleihungen 30.000 + 10.000
    "bs.ass.fixAss.fin.particip.corporations": "176000.00", "bs.ass.fixAss.fin.otherLoans": "40000.00", "bs.ass.fixAss": "216000.00",
    // Darlehen 12.000 und 6 Monate Zinsen zu 5 %: 300
    "bs.ass.currAss.receiv.shareholders.gmbh": "12300.00",
    "bs.ass.currAss.cashEquiv": "94579.50", "bs.ass.prepaidExp": "240.00",
    "bs.ass": "337259.37", "bs.eqLiab": "337259.37",
    // Verluste aus Vorjahren 6.000 + 8.500
    "bs.eqLiab.equity.retainedEarnings": "-14500.00", "bs.eqLiab.equity.netIncome": "80528.37", "bs.eqLiab.liab.shareholders.gmbh": "40000.00",
    // Verkauf 80.000 − 20.000 mit Gewinn, 6.000 − 15.000 mit Verlust
    [`${TC}.otherOpRevenue.disposFixAss`]: "60000.00", [`${TC}.otherCost.disposFixAss`]: "9000.00", [`${TC}.otherCost.disposalCorp`]: "2000.00",
    // Rechtsberatung 1.190 + 595, Abschluss 500
    [`${TC}.otherCost.legalConsulting`]: "2285.00",
    [`${FIN}.netParticipation.earnings.corporations`]: "62000.00", [`${FIN}.netParticipation.amortFinanc.financialsExcept.participCorp`]: "20000.00",
    "is.netIncome": "80528.37",
    // Eigenkapital vorher 25.000 + 200.000 − 14.500, ohne Einlagen und Ausschüttungen
    "BVV.profitLoss.assetsPreviousYear": "210500.00", "BVV.profitLoss.assetsCurrentYear": "291028.37", "BVV.profitLoss": "80528.37",
    // Beteiligungen 178.000 + Darlehen 50.000
    "grossCost.beginning": "228000.00",
    // Auszahlungen 30.000 + 10.000, gewandelte Zinsen 1.500 + 1.500. Das gewandelte Darlehen selbst bleibt eine Finanzanlage.
    "gross.addition": "43000.00",
    "gross.release": "35000.00", "accDepr.DeprPeriod.extraordinary": "20000.00", all: "216000.00",
  };
  for (const [position, betrag] of Object.entries(erwartet)) assert.equal(w(position), betrag, position);
  for (const ohneWert of ["bs.ass.fixAss.tan", "BVV.profitLoss.contribution", "accDepr.beginning", "accDepr.release", "bs.eqLiab.equity.profitLoss"]) assert.equal(w(ohneWert), null, ohneWert);
  assert.equal(w("incomeUse.gainLoss"), undefined);
});

test("E-Bilanz: alle Mussfelder dabei, jedes Konto mit Saldo nachgewiesen", () => {
  const datei = erstelle(beispiel());
  const w = werte(datei);
  const { ergebnisverwendung, ...immer } = wissen.pflicht;
  for (const position of Object.values(immer).flat()) assert.notEqual(w(position), undefined, position);
  const h = leseHolding(JSON.stringify(beispiel()));
  const n = nachweise(datei);
  assert.deepEqual(n.map((x) => x.split(" ")[0]), berechneHolding(h).saldenliste.map((s) => s.konto));
  for (const zeile of ["1500 bs.ass.currAss.cashEquiv.bank 94579.50", "2020 bs.eqLiab.equity.retainedEarnings -14500.00", `4200 ${FIN}.netParticipation.amortFinanc.financialsExcept.participCorp 20000.00`]) assert.ok(n.includes(zeile), zeile);
  assert.ok(ergebnisverwendung.length > 0);
});

test("E-Bilanz: jedes feste Konto hat eine Position, jede Position eine Oberposition", () => {
  const ohne = [...kontenplan({ beteiligungen: [], darlehen: [], vorgaenge: [] }).keys()].filter((k) => !wissen.konten[k]);
  // 1350 gibt es nur im Gründungsjahr, dafür gibt es keine Datei. 2030 ist am Jahresende leer, 2040 gibt es nur mit Ergebnisverwendung, 4430 hängt vom Vorzeichen ab.
  assert.deepEqual(ohne, ["1350", "2030", "2040", "4430"]);
  for (const [position = ""] of [...Object.values(wissen.konten), ...Object.values(wissen.ergebnisverwendung)]) {
    let oben = position;
    while (wissen.summen[oben]) oben = String(wissen.summen[oben]?.[0]);
    assert.ok(["bs.ass", "bs.eqLiab", "is.netIncome", "incomeUse.gainLoss"].includes(oben), position);
  }
});

test("E-Bilanz: UG zeigt Bilanzgewinn und Ergebnisverwendung", () => {
  // Erstattung 4.000 für Vorjahre, kein anderes Ergebnis. Rücklage: 25 % von 4.000 − 1.000 Verlustvortrag = 750
  const d = leer((x) => {
    x.gesellschaft.rechtsform = "ug";
    x.vorjahr.salden = { "1500": "100000,00", "2000": "1000,00", "2010": "100000,00", "2030": "-1000,00" };
    x.vorjahr.einlagekonto = "76000,00";
    x.vorgaenge = [{ art: "steuerzahlung", datum: "2026-04-01", text: "Erstattung", steuer: "koerperschaftsteuer", fuerJahr: 2024, betrag: "-4000,00", erledigt: true }];
    x.jahresende.bank = "104000,00";
  });
  const datei = erstelle(d);
  const w = werte(datei);
  const erwartet: Record<string, string | null> = {
    "is.netIncome.tax.prevPeriodReceived": "4000.00", "is.netIncome.tax": "-4000.00", "is.netIncome": "4000.00",
    "incomeUse.gainLoss.netIncome": "4000.00", "incomeUse.gainLoss.accumLossPrevYear": "1000.00", "incomeUse.gainLoss.additionRevenReserves.legalRes": "750.00", "incomeUse.gainLoss": "2250.00",
    "bs.eqLiab.equity.profitLoss": "2250.00", "bs.eqLiab.equity.revenueRes.legal": "750.00", "bs.eqLiab.equity.netIncome": null, "bs.eqLiab.equity.retainedEarnings": null,
    "bs.eqLiab.equity": "104000.00",
  };
  for (const [position, betrag] of Object.entries(erwartet)) assert.equal(w(position), betrag, position);
  for (const position of wissen.pflicht.ergebnisverwendung) assert.notEqual(w(position), undefined, position);
  assert.match(datei, /incomeStatementendswithBalProfit contextRef="D-AKTJAHR">true</);
  assert.match(datei, /legalStatus\.UG /);
  assert.match(datei, /reportElements\.EV contextRef="D-AKTJAHR">Ergebnisverwendung</);
});

test("E-Bilanz der Holding: Zinsen und Zuschläge des Finanzamts in eigenen Feldern", () => {
  const INT = "is.netIncome.regular.fin.netInterest.expenses.regularInterest";
  const kosten = (betrag: string, steuer: string, art: string) => ({ art: "kosten", datum: "2026-05-01", text: "Finanzamt", kategorie: "sonstige", betrag, zahlungsdatum: "2026-05-01", nebenleistung: { steuer, art } });
  const w = werte(erstelle(leer((x) => {
    x.vorgaenge = [kosten("100,00", "koerperschaftsteuer", "nachzahlungszinsen"), kosten("25,00", "umsatzsteuer", "zuschlag")];
    x.jahresende.bank = "99875,00";
  })));
  for (const [feld, betrag] of Object.entries({ "AO233a.nondeductible": "100.00", AO233a: "100.00", "relatedPayments.deduct": "25.00" })) assert.equal(w(`${INT}.${feld}`), betrag, feld);
});

test("E-Bilanz: frühere Abschreibung geht mit dem Verkauf ab", () => {
  const d = leer((x) => {
    x.beteiligungen = [beteiligung()];
    x.vorjahr.salden = { "1010": "10000,00", "1500": "90000,00", "2000": "25000,00", "2010": "75000,00" };
    x.vorgaenge = [verkauf()];
    x.jahresende.bank = "102000,00";
    x.ebilanz.fruehereAbschreibungen = [{ beteiligung: "Probe GmbH", betrag: "3000,00" }];
  });
  const w = werte(erstelle(d));
  // Angeschafft für 13.000, davon 3.000 abgeschrieben, alles verkauft
  for (const [position, betrag] of Object.entries({ "grossCost.beginning": "13000.00", "accDepr.beginning": "3000.00", "gross.release": "13000.00", "accDepr.release": "3000.00", gross: "0.00", accDepr: "0.00", all: "0.00" })) assert.equal(w(position), betrag, position);
  d.vorgaenge = [verkauf({ verkaufteAnteile: 50 })];
  bricht(() => erstelle(d), /nur teilweise verkauft/);
});

test("E-Bilanz: eingeforderte Einlage zählt nur einmal als Zugang", () => {
  const d = leer((x) => {
    x.beteiligungen = [beteiligung()];
    x.vorjahr.salden = { "1010": "10000,00", "2510": "4000,00", "1500": "94000,00", "2000": "25000,00", "2010": "75000,00" };
    // Im Vorjahr eingefordert und aktiviert, jetzt gezahlt
    x.vorgaenge = [{ art: "anteilskauf", datum: "2026-02-02", text: "Einlage gezahlt", beteiligung: "Probe GmbH", anteil: "0", betrag: "4000,00" }];
    x.jahresende.bank = "90000,00";
  });
  const w = werte(erstelle(d));
  for (const [position, betrag] of Object.entries({ "grossCost.beginning": "10000.00", "gross.addition": "0.00", all: "10000.00", "bs.ass.fixAss": "10000.00" })) assert.equal(w(position), betrag, position);
  assert.equal(w("gross.release"), undefined);
});

test("E-Bilanz: Einlage und Ausschüttung im Betriebsvermögensvergleich", () => {
  const d = leer((x) => {
    x.vorjahr.salden = { "1500": "100000,00", "2000": "25000,00", "2010": "55000,00", "2020": "20000,00" };
    x.vorjahr.einlagekonto = "55000,00";
    x.vorgaenge = [
      { art: "einlage", datum: "2026-02-02", text: "Einlage", betrag: "5000,00" },
      { art: "ausschuettung", datum: "2026-07-01", text: "Ausschüttung", betrag: "8000,00" },
      // 25 % von 8.000 = 2.000, dazu 5,5 % Soli = 110
      { art: "steuerzahlung", datum: "2026-07-01", text: "Kapitalertragsteuer", steuer: "kapitalertragsteuer", fuerJahr: 2026, betrag: "2110,00" },
    ];
    x.jahresende.bank = "97000,00";
  });
  const w = werte(erstelle(d));
  for (const [position, betrag] of Object.entries({
    "BVV.profitLoss.assetsPreviousYear.assets": "100000.00", "BVV.profitLoss.assetsCurrentYear": "97000.00", "BVV.profitLoss.contribution": "5000.00", "BVV.profitLoss.withdrawalDistrib": "8000.00", "BVV.profitLoss": "0.00",
  })) assert.equal(w(position), betrag, position);
});

test("E-Bilanz: Stammdaten, Sonderzeichen und Jahr 2025", () => {
  const d = leer((x) => { x.gesellschaft.name = "Muster & <Söhne> GmbH"; });
  const datei = erstelle(d);
  assert.match(datei, /company\.id\.name contextRef="D-AKTJAHR">Muster &amp; &lt;Söhne&gt; GmbH</);
  // Ohne Vorgänge und Finanzanlagen: Ergebnis und Summe der Anlagen sind 0, der Rest bleibt leer.
  const w = werte(datei);
  assert.deepEqual(["is.netIncome", "all", "gross", "is.netIncome.tax"].map(w), ["0.00", "0.00", null, null]);
  assert.match(datei, /companyId\.BF4 contextRef="D-AKTJAHR">9999</);
  assert.match(datei, /fiscalPreviousYearBegin contextRef="D-AKTJAHR">2025-01-01</);
  assert.match(datei, /de-gaap-ci-2025-04-01-shell-fiscal\.xsd/);
  d.jahr = 2025;
  d.vorjahr.feststellung = "2025-06-15";
  d.ebilanz.vorjahrBeginn = "2024-03-01";
  const vorjahr = erstelle(d);
  assert.match(vorjahr, /<xbrli:instant>2025-12-31</);
  assert.match(vorjahr, /fiscalPreviousYearBegin contextRef="D-AKTJAHR">2024-03-01</);
});

test("E-Bilanz: 2027 mit Taxonomie 6.10, sonst gleiche Zahlen", () => {
  // Alle Daten ein Jahr später. Für diese Werte ändert sich 2027 kein Steuersatz.
  const d = verschoben(beispiel(), 1);
  const datei = erstelle(d);
  const [neu, alt] = [werte(datei), werte(erstelle(beispiel()))];
  for (const position of ["bs.ass", "is.netIncome", "is.netIncome.tax", "all", "BVV.profitLoss"]) assert.equal(neu(position), alt(position), position);
  assert.match(datei, /de-gaap-ci-2026-04-01-shell-fiscal\.xsd/);
  assert.match(datei, /<xbrli:instant>2027-12-31</);
  assert.doesNotMatch(datei, /2025-04-01|transmissionNotYetPossible/);
  assert.match(erstelle(beispiel()), /transmissionNotYetPossible/);
  const anzahl = (text: string, muster: RegExp): number => [...text.matchAll(muster)].length;
  assert.equal(anzahl(datei, /accountbalances\.notPossible contextRef="D-AKTJAHR" xsi:nil="true"/g), nachweise(datei).length);
  assert.equal(anzahl(erstelle(beispiel()), /notPossible/g), 0);
  // Neues Mussfeld, in 6.9 unzulässig
  assert.deepEqual([neu("is.netIncome.otherTaxes.GrSt"), alt("is.netIncome.otherTaxes.GrSt")], [null, undefined]);
  const pflicht = ladeWissen("ebilanz", 2027).datei.ebilanz?.pflicht ?? assert.fail();
  for (const position of [...pflicht.bilanz, ...pflicht.guv]) assert.notEqual(neu(position), undefined, position);
  bricht(() => erstelle(d, tag(2027, 12, 31)), /noch nicht vorbei/);
});

test("E-Bilanz: unklare und nicht unterstützte Fälle brechen ab", () => {
  bricht(() => erstelle(leer((x) => { delete x.ebilanz; })), /fehlt der Abschnitt „ebilanz“/);
  bricht(() => erstelle(leer(), tag(2026, 12, 31)), /noch nicht vorbei/);
  bricht(() => erstelle(leer((x) => { x.ebilanz.steuernummer = "9999112345678"; })), /13-stellige Nummer/);
  bricht(() => erstelle(leer((x) => { x.ebilanz.plz = "1234"; })), /fünf Ziffern/);
  bricht(() => erstelle(leer((x) => { x.ebilanz.vorjahrBeginn = "2026-01-01"; })), /im Jahr 2025 liegen/);
  bricht(() => erstelle(leer((x) => { delete x.ebilanz.fruehereAbschreibungen; })), /fruehereAbschreibungen/);
  bricht(() => erstelle(leer((x) => { x.ebilanz.fruehereAbschreibungen = [{ beteiligung: "Probe GmbH", betrag: "1,00" }]; })), /nicht in der Liste/);
  bricht(() => erstelle(leer((x) => { x.ebilanz.unbekannt = true; })), /unbekannt/);
  const d = beispiel();
  d.wahlrechte.kleineAbgrenzung = "sofort-abziehen";
  bricht(() => erstelle(d), /Überleitungsrechnung/);
});
