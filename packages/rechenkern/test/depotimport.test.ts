import assert from "node:assert/strict";
import { test } from "node:test";
import { type Depotimport, type Tabelle, baueDepotimport, leseDepotangaben } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const tabelle = (datei: string, kopf: string, ...zeilen: string[]): Tabelle => ({ datei, spalten: kopf.split("|"), zeilen: zeilen.map((z, i) => ({ nummer: i + 2, felder: z.split("|") })), ausgelassen: [] });
const rechne = (angaben: Felder, ...tabellen: Tabelle[]): Depotimport => baueDepotimport(leseDepotangaben(JSON.stringify({ format: "depotangaben/1", ...angaben })), tabellen);
const bewegungen = (d: Depotimport): Felder[] => (d.abschnitt as { bewegungen: Felder[] }).bewegungen;

// Portfolio Performance
const PP = "Datum|Typ|Wert|Buchungswährung|Bruttobetrag|Währung Bruttobetrag|Wechselkurs|Gebühren|Steuern|Stück|ISIN|WKN|Ticker-Symbol|Wertpapiername|Notiz";
const pp = (typ: string, wert: string, rest: { tag?: string; w?: string; fremd?: string; geb?: string; st?: string; stueck?: string; isin?: string } = {}): string =>
  `${rest.tag ?? "2026-03-02"}T00:00|${typ}|${wert}|${rest.w ?? "EUR"}|${rest.fremd ?? "||"}|${rest.geb ?? ""}|${rest.st ?? ""}|${rest.stueck ?? ""}|${rest.isin ?? "XX1"}||||`;
const AKTIE: Felder = { kennung: "XX1", name: "Testwerk", art: "aktie", sitz: "ausland", quellensteuerSatz: "15" };
const KAP: Felder = { ziel: "anlage-kap", quelle: "portfolio-performance", jahr: 2026, depot: "Depot", deutscheSteuerEinbehalten: false, wertpapiere: [AKTIE] };
const kap = (zeilen: string[], mehr: Felder = {}): Depotimport => rechne({ ...KAP, ...mehr }, tabelle("pp.csv", PP, ...zeilen));
const ertraege = (d: Depotimport): Felder[] => (d.abschnitt as { ertraege: Felder[] }).ertraege;

// Eigene Zuordnung
const KOPF = "Tag|Art|ISIN|Stück|Kurs|Betrag|Gebühr|Steuer|Währung";
const CSV = {
  zeichensatz: "utf-8", trennzeichen: ";", kopfzeile: 1, datum: "TT.MM.JJJJ", dezimalzeichen: ",", betragIst: "vor-abzug", abzuegeMit: "plus",
  spalten: { datum: "Tag", art: "Art", kennung: "ISIN", stueck: "Stück", preis: "Kurs", betrag: "Betrag", gebuehren: "Gebühr", steuern: "Steuer", waehrung: "Währung" },
  arten: { Kauf: "kauf", Verkauf: "verkauf", Dividende: "dividende", Zinsen: "zinsen", Gebühr: "gebuehr", Steuer: "steuer", Erstattung: "steuererstattung", Geld: "geld" },
};
const HOLDING: Felder = { ziel: "holding", quelle: "spalten", jahr: 2026, depot: "Depot", csv: CSV, steuerbescheinigungVorhanden: true, wertpapiere: [{ kennung: "DE1", name: "Inland AG", art: "aktie", sitz: "inland" }, AKTIE, { kennung: "F1", name: "Korb", art: "fonds" }] };
const holding = (zeilen: string[], mehr: Felder = {}): Depotimport => rechne({ ...HOLDING, ...mehr }, tabelle("b.csv", KOPF, ...zeilen));

// Kraken
const KR = "txid|ordertxid|pair|time|type|order-type|price|cost|fee|vol|margin|misc|ledgers";
const KRAKEN: Felder = { ziel: "krypto", quelle: "kraken-trades", depot: "Kraken", gebuehrInEuroBezahlt: true, paare: [{ paar: "XXBTZEUR", wert: "BTC", gegen: "EUR" }, { paar: "ADAXBT", wert: "ADA", gegen: "BTC" }] };
const kr = (nr: string, zeit: string, type: string, [price, cost, fee, vol]: readonly [string, string, string, string], rest: { pair?: string; margin?: string; misc?: string } = {}): string =>
  `${nr}|o|${rest.pair ?? "XXBTZEUR"}|${zeit}|${type}|limit|${price}|${cost}|${fee}|${vol}|${rest.margin ?? "0.00000"}|${rest.misc ?? ""}|l`;
const kraken = (zeilen: string[], mehr: Felder = {}, kopf = KR): Depotimport => rechne({ ...KRAKEN, ...mehr }, tabelle("t.csv", kopf, ...zeilen));

test("Portfolio Performance: „Wert“ ist nach Gebühren und Steuern, der Abschnitt nennt alles einzeln", () => {
  // Kauf: 1.010,50 - 10,50 = 1.000,00. Verkauf: 1.190,00 + 10,00 = 1.200,00. Dividende: 42,50 + 7,50 = 50,00.
  const d = kap([pp("Kauf", "-1.010,50", { geb: "10,50", stueck: "2,5" }), pp("Dividende", "42,50", { st: "7,50", stueck: "2,5" }), pp("Verkauf", "1.190,00", { geb: "10,00", stueck: "2,5" })]);
  const [w] = (d.abschnitt as { wertpapiere: { kaeufe: Felder[]; verkaeufe: Felder[] }[] }).wertpapiere;
  assert.deepEqual(w?.kaeufe, [{ datum: "2026-03-02", stueck: "2,5", betrag: "1000,00", gebuehren: "10,50", waehrung: "EUR" }]);
  assert.deepEqual(w?.verkaeufe, [{ datum: "2026-03-02", stueck: "2,5", betrag: "1200,00", gebuehren: "10,00", waehrung: "EUR" }]);
  // Genau 15 %: kein Anspruch im anderen Land
  assert.deepEqual(ertraege(d), [{ datum: "2026-03-02", art: "dividende", name: "Testwerk", betrag: "50,00", quellensteuer: "7,50", erstattungsanspruch: "0,00", waehrung: "EUR" }]);
  // Ein Cent mehr als 15 %
  assert.equal(ertraege(kap([pp("Dividende", "42,49", { st: "7,51" })]))[0]?.["erstattungsanspruch"], "0,01");
});

test("Jahreswechsel: Erträge nur aus dem Jahr, Käufe auch von früher, nichts von später", () => {
  const d = kap([
    pp("Kauf", "-10,00", { tag: "2025-12-31", stueck: "1" }), pp("Dividende", "1,00", { tag: "2025-12-31" }), pp("Dividende", "2,00", { tag: "2026-01-01" }),
    pp("Dividende", "3,00", { tag: "2026-12-31" }), pp("Verkauf", "12,00", { tag: "2027-01-01", stueck: "1" }), pp("Dividende", "4,00", { tag: "2027-01-01" }),
  ]);
  assert.deepEqual(d.zeilen.map((z) => z.stand), ["uebernommen", "nicht-noetig", "uebernommen", "uebernommen", "nicht-noetig", "nicht-noetig"]);
  assert.deepEqual(ertraege(d).map((e) => e["betrag"]), ["2,00", "3,00"]);
});

test("Fremde Buchungswährung braucht einen Kurs vom Menschen und die Quelle dazu", () => {
  const zeile = [pp("Dividende", "85,00", { w: "USD", st: "15,00" })];
  bricht(() => kap(zeile), /Für USD am 02\.03\.2026 fehlt ein Wechselkurs/);
  const kurse = [{ waehrung: "USD", datum: "2026-03-02", kurs: "1,25" }];
  bricht(() => kap(zeile, { kurse }), /„kursquelle“ fehlt/);
  assert.deepEqual(ertraege(kap(zeile, { kurse, kursquelle: "Abrechnung" })), [{ datum: "2026-03-02", art: "dividende", name: "Testwerk", betrag: "100,00", quellensteuer: "15,00", erstattungsanspruch: "0,00", waehrung: "USD", kurs: "1,25" }]);
});

test("Portfolio Performance: Kontrolle mit dem Bruttobetrag in fremder Währung", () => {
  // 110,00 USD × 0,9091 = 100,001. Passt zu 100,00, nicht zu 101,00.
  assert.equal(kap([pp("Dividende", "100,00", { fremd: "110,00|USD|0,9091" })]).zaehlung.uebernommen, 1);
  bricht(() => kap([pp("Dividende", "101,00", { fremd: "110,00|USD|0,9091" })]), /Bruttobetrag mal Wechselkurs/);
  bricht(() => kap([pp("Dividende", "100,00", { fremd: "110,00|USD|" })]), /fehlt die Währung oder der Wechselkurs/);
});

test("Was nicht sicher ist, bricht ab und nennt die Zeilen", () => {
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "1" }), pp("Einlieferung", "10,00", { stueck: "1" })]), /pp\.csv, Zeile 3: Einlieferung.*selbst/s);
  bricht(() => kap([pp("Umbuchung (Eingang)", "10,00", { stueck: "1" })]), /Umbuchung von Wertpapieren/);
  bricht(() => kap([pp("Spin-off", "10,00")]), /Den Typ „Spin-off“ kennt das Programm nicht/);
  bricht(() => kap([pp("toString", "10,00")]), /Den Typ „toString“ kennt/);
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "1", isin: "XX9" })]), /„XX9“ fehlt in „wertpapiere“/);
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "1", st: "0,30" })]), /Steuer einbehalten/);
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "0,1234567" })]), /mehr als sechs Nachkommastellen/);
  bricht(() => kap([pp("Kauf", "-10,00")]), /Stückzahl fehlt/);
  bricht(() => kap([pp("Kauf", "•••", { stueck: "1" })]), /Diskret-Modus/);
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "1" }), pp("Kauf", "-10.00", { stueck: "1" })]), /demselben Dezimalzeichen/);
  bricht(() => kap([pp("Steuern", "-10,00", { isin: "" })]), /eigenen Zeile/);
  bricht(() => kap([pp("Dividende", "10,00")], { wertpapiere: [{ ...AKTIE, sitz: "inland" }] }), /Dividende einer deutschen Firma/);
  bricht(() => kap([pp("Dividende", "85,00", { st: "15,00" })], { wertpapiere: [{ kennung: "XX1", name: "Korb", art: "fonds" }] }), /„quellensteuerSatz“ fehlt/);
  bricht(() => holding([], { wertpapiere: [{ kennung: "F1", name: "Korb", art: "fonds", quellensteuerSatz: "15" }] }), /nur bei Aktien und, für die Anlage KAP, bei Fonds/);
  const { quellensteuerSatz: _, ...ohneSatz } = AKTIE;
  bricht(() => kap([pp("Dividende", "85,00", { st: "15,00" })], { wertpapiere: [ohneSatz] }), /„quellensteuerSatz“ fehlt/);
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "1" })], { deutscheSteuerEinbehalten: true }), /Jahressteuerbescheinigung/);
  bricht(() => kap([`${pp("Kauf", "-10,00", { stueck: "1" })}|zu viel`]), /16 statt 15 Spalten/);
});

test("Storno: umgekehrtes Vorzeichen zählt nicht als zweiter Kauf", () => {
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "1" }), pp("Verkauf", "12,00", { stueck: "1" }), pp("Kauf", "10,00", { stueck: "1", tag: "2026-03-03" })]), /Zeilen 2 und 4: Das Vorzeichen des Betrags/);
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "1" }), pp("Dividende", "-2,00")]), /Zeile 3: Das Vorzeichen/);
  // Der Export des Depots hat umgekehrte Vorzeichen. Das ist kein Storno.
  assert.equal(kap([pp("Kauf", "10,00", { stueck: "1" }), pp("Verkauf", "-12,00", { stueck: "1" })]).zaehlung.uebernommen, 2);
});

test("Doppelte Geschäfte: in zwei Dateien Abbruch, in einer ein Hinweis", () => {
  const kauf = pp("Kauf", "-10,00", { stueck: "1" });
  assert.match(kap([kauf, kauf]).hinweise.join(), /Zeilen 2 und 3: gleicher Tag/);
  bricht(() => rechne(KAP, tabelle("konto.csv", PP, kauf), tabelle("depot.csv", PP, pp("Kauf", "10,00", { stueck: "1" }))), /depot\.csv, Zeile 2: Dasselbe Geschäft steht schon in konto\.csv, Zeile 2/);
  bricht(() => rechne(KAP, tabelle("a.csv", PP, kauf), tabelle("a.csv", PP, kauf)), /Zwei CSV-Dateien heißen/);
});

test("Zeilen von Hand: mit Grund, und nur wenn Datei, Zeile und Tag passen", () => {
  const zeilen = [pp("Kauf", "-10,00", { stueck: "1" }), pp("Einlieferung", "10,00", { stueck: "1" })];
  const selbst = { datei: "pp.csv", zeile: 3, datum: "2026-03-02", grund: "Aus altem Depot, Kaufdatum steht dort" };
  const d = kap(zeilen, { selbst: [selbst] });
  assert.deepEqual(d.zaehlung, { zeilen: 2, uebernommen: 1, nichtNoetig: 0, vonHand: 1 });
  assert.deepEqual(d.zeilen[1], { datei: "pp.csv", zeile: 3, stand: "von-hand", text: selbst.grund });
  assert.equal(d.offen.length, 1);
  bricht(() => kap(zeilen, { selbst: [{ ...selbst, datum: "2026-03-03" }] }), /Ist es noch dieselbe Datei/);
  bricht(() => kap(zeilen, { selbst: [selbst, { ...selbst, zeile: 9 }] }), /Zeile 9: .*keine Daten/);
  bricht(() => kap(zeilen, { selbst: [{ ...selbst, datei: "alt.csv" }] }), /„alt\.csv“, sie ist hier nicht dabei/);
});

test("Eigene Steuerzeile: nur mit genau einer Dividende am selben Tag", () => {
  // Dividende 100,00 vor Steuer, Steuer 15,00 in eigener Zeile
  const d = kap([pp("Dividende", "100,00"), pp("Steuern", "-15,00")]);
  assert.deepEqual([ertraege(d)[0]?.["betrag"], ertraege(d)[0]?.["quellensteuer"]], ["100,00", "15,00"]);
  assert.deepEqual(d.zaehlung, { zeilen: 2, uebernommen: 2, nichtNoetig: 0, vonHand: 0 });
  bricht(() => kap([pp("Dividende", "100,00"), pp("Steuern", "-15,00", { tag: "2026-03-03" })]), /Zeile 3: Steuer in einer eigenen Zeile/);
  const spaet = kap([pp("Dividende", "100,00", { tag: "2026-12-31" }), pp("Steuern", "-15,00", { tag: "2027-01-02" })]);
  assert.match(spaet.zeilen[1]?.text ?? "", /nicht aus 2026.*von Hand/);
  bricht(() => kap([pp("Dividende", "100,00"), pp("Dividende", "50,00"), pp("Steuern", "-15,00")]), /Zeile 4: Steuer in einer eigenen Zeile/);
  bricht(() => kap([pp("Dividende", "100,00"), pp("Steuerrückerstattung", "15,00")]), /Zeile 3: Steuer in einer eigenen Zeile/);
});

test("Holding: aus einer Summe werden Kapitalertragsteuer und Soli", () => {
  // Von Hand: 158,25 / 1,055 = 150,00, Rest 8,25
  const [b] = bewegungen(holding(["02.06.2026|Dividende|DE1|||600,00||158,25|EUR"]));
  assert.deepEqual([b?.["kapitalertragsteuer"], b?.["solidaritaetszuschlag"], b?.["steuerbescheinigung"]], ["150,00", "8,25", true]);
  bricht(() => holding(["02.06.2026|Dividende|DE1|||600,00||158,25|EUR"], { steuerbescheinigungVorhanden: false }), /§ 36 Abs\. 2 Nr\. 2 EStG/);
  bricht(() => holding(["02.06.2026|Dividende|DE1|||600,00|||EUR"]), /ohne Steuerabzug/);
  // Soli ohne Bruchteile eines Cents: 5,5 % von 2,50 = 0,1375 → 0,13, von 0,18 = 0,0099 → 0,00, von 0,19 = 0,01045 → 0,01, von 100,01 = 5,50055 → 5,50
  for (const [summe, kap, soli] of [["2,63", "2,50", "0,13"], ["0,18", "0,18", "0,00"], ["0,20", "0,19", "0,01"], ["105,50", "100,00", "5,50"], ["105,51", "100,01", "5,50"]]) {
    const [x] = bewegungen(holding([`02.06.2026|Dividende|DE1|||600,00||${summe}|EUR`]));
    assert.deepEqual([x?.["kapitalertragsteuer"], x?.["solidaritaetszuschlag"]], [kap, soli], summe);
  }
  const genau = holding(["02.06.2026|Dividende|DE1|||10,00||2,63|EUR"], { steuerbescheinigung: { kapitalertragsteuer: "2,50", solidaritaetszuschlag: "0,13" } });
  assert.equal(genau.abgleich?.passt, true);
  // Ausland: genau 15 % geht, ein Cent mehr nicht
  assert.equal(bewegungen(holding(["02.06.2026|Dividende|XX1|||300,00||45,00|EUR"]))[0]?.["anrechenbar"], "45,00");
  bricht(() => holding(["02.06.2026|Dividende|XX1|||300,00||45,01|EUR"]), /mehr ausländische Steuer/);
  bricht(() => holding(["02.06.2026|Dividende|XX1|||300,00||45,00|USD"]), /nur Euro/);
  bricht(() => holding(["02.06.2026|Zinsen||||3,00|||EUR"]), /unter „vorgaenge“/);
  assert.equal(holding(["31.12.2025|Kauf|ZZ|1|10,00|10,00|||EUR", "01.01.2026|Kauf|XX1|1|10,00|10,00|||EUR"]).zaehlung.nichtNoetig, 1);
});

test("Eigene Zuordnung: jede Spalte und jede Buchungsart muss beschrieben sein", () => {
  const kauf = "02.06.2026|Kauf|XX1|10|12,50|125,00|1,00||EUR";
  bricht(() => rechne(HOLDING, tabelle("b.csv", `${KOPF}|Depotnummer`, `${kauf}|123456`)), /„Depotnummer“ ist nicht beschrieben/);
  bricht(() => rechne(HOLDING, tabelle("b.csv", KOPF.replace("Gebühr", "Entgelt"), kauf)), /„Gebühr“ gibt es nicht/);
  bricht(() => holding(["02.06.2026|Split|XX1|10|||||EUR"]), /„Split“ fehlt in „arten“.*gehört die Zeile unter „selbst“/);
  bricht(() => holding(["2026-06-02|Kauf|XX1|10|12,50|125,00|||EUR"]), /passt nicht zum Format/);
  bricht(() => holding(["30.02.2026|Kauf|XX1|10|12,50|125,00|||EUR"]), /passt nicht zum Format/);
  bricht(() => holding(["02.06.2026|Kauf|XX1|10|12.50|125,00|||EUR"]), /nicht lesbar/);
  bricht(() => holding(["02.06.2026|Kauf|XX1|10|12,50|125,00|-1,00||EUR"]), /anderes Vorzeichen/);
  bricht(() => holding([kauf], { csv: { ...CSV, spalten: { ...CSV.spalten, quellensteuer: "Steuer" } } }), /zweimal zugeordnet/);
  const { waehrung: _, ...ohneWaehrung } = CSV.spalten;
  bricht(() => holding([kauf], { csv: { ...CSV, spalten: ohneWaehrung } }), /„waehrung“/);
});

test("Stück mal Kurs: falsche Spalte oder Betrag nach Abzug fällt auf", () => {
  const zeile = (betrag: string): string => `02.06.2026|Kauf|XX1|10|12,50|${betrag}|1,00||EUR`;
  assert.equal(bewegungen(holding([zeile("125,00")]))[0]?.["kurswert"], "125,00");
  bricht(() => holding([zeile("126,00")]), /Stück mal Preis/);
  assert.equal(bewegungen(holding([zeile("126,00")], { csv: { ...CSV, betragIst: "nach-abzug" } }))[0]?.["kurswert"], "125,00");
  // Grenze: Kurs auf zwei Stellen gerundet, 10 × 0,005 + 0,01 = 0,06
  assert.equal(holding([zeile("125,06")]).zaehlung.uebernommen, 1);
  bricht(() => holding([zeile("125,07")]), /Stück mal Preis/);
});

test("„1.234“ bleibt unklar, solange keine Zahl das Dezimalzeichen zeigt", () => {
  const csv = { ...CSV, spalten: { datum: "Tag", art: "Art", kennung: "ISIN", stueck: "Stück", betrag: "Betrag", waehrung: "Währung" } };
  const { abzuegeMit: _, ...ohneAbzug } = csv;
  const lauf = (...zeilen: string[]): Depotimport => rechne({ ...HOLDING, csv: ohneAbzug }, tabelle("b.csv", "Tag|Art|ISIN|Stück|Betrag|Währung", ...zeilen));
  bricht(() => lauf("02.06.2026|Kauf|XX1|1.234|5000|EUR"), /kann 1234 oder 1,234 heißen/);
  bricht(() => lauf("02.06.2026|Kauf|XX1|1,234|5000|EUR"), /kann 1234 oder 1,234 heißen/);
  const d = lauf("02.06.2026|Kauf|XX1|1.234|5.000,50|EUR");
  assert.equal(bewegungen(d)[0]?.["menge"], "1234");
  assert.match(d.hinweise.join(), /keine Spalte für Gebühren/);
});

test("Kurs in der CSV: beide Richtungen, Gebühr in Euro", () => {
  const spalten = { ...CSV.spalten, wechselkurs: "FX", gebuehrenWaehrung: "GW" };
  const lauf = (kursrichtung: string, zeile: string): Depotimport => rechne({ ...KAP, quelle: "spalten", kursquelle: "Abrechnung", csv: { ...CSV, spalten, kursrichtung } }, tabelle("b.csv", `${KOPF}|FX|GW`, zeile));
  const kauf = (d: Depotimport): Felder | undefined => (d.abschnitt as { wertpapiere: { kaeufe: Felder[] }[] }).wertpapiere[0]?.kaeufe[0];
  assert.deepEqual(kauf(lauf("fremd-je-euro", "02.06.2026|Kauf|XX1|10|12,50|125,00|2,00||USD|1,25|EUR")), { datum: "2026-06-02", stueck: "10", betrag: "125,00", gebuehren: "0,00", gebuehrenEuro: "2,00", waehrung: "USD", kurs: "1,25" });
  // 125,00 × 0,8 = 100,00 und 2,00 × 0,8 = 1,60
  assert.deepEqual(kauf(lauf("euro-je-fremd", "02.06.2026|Kauf|XX1|10|12,50|125,00|2,00||USD|0,8|USD")), { datum: "2026-06-02", stueck: "10", betrag: "100,00", gebuehren: "1,60", waehrung: "EUR" });
  bricht(() => lauf("fremd-je-euro", "02.06.2026|Kauf|XX1|10|12,50|125,00|2,00||USD|1,25|CHF"), /Die Gebühr ist in „CHF“/);
});

test("Kraken: Menge, Betrag und Gebühr einzeln, Centbeträge kaufmännisch gerundet", () => {
  // 0,12345678 × 50.000,0 = 6.172,839 → 6.172,84. Gebühr 9,87654 → 9,88.
  const [b] = bewegungen(kraken([kr("T1", "2026-03-02 08:00:00.0000", "buy", ["50000.00000", "6172.83900", "9.87654", "0.12345678"])]));
  assert.deepEqual(b, { art: "kauf", am: "2026-03-02", wallet: "Kraken", wert: "BTC", menge: "0,12345678", kaufpreis: "6172,84", gebuehr: "9,88" });
});

test("Kraken: absteigende Datei wird gedreht, auch innerhalb eines Tages", () => {
  const z = (nr: string, zeit: string, type: string): string => kr(nr, zeit, type, ["50000.0", "500.0", "1.0", "0.01"]);
  const d = kraken([z("T3", "2026-03-03 10:00:00.0000", "sell"), z("T2", "2026-03-02 21:59:59.0000", "sell"), z("T1", "2026-03-02 08:00:00.0000", "buy")]);
  assert.deepEqual(bewegungen(d).map((b) => b["art"]), ["kauf", "verkauf", "verkauf"]);
  assert.doesNotMatch(d.hinweise.join(), /Weltzeit/);
});

test("Kraken: Margin, Tausch, unbekannte Paare und Spalten brechen ab", () => {
  const werte = ["50000.0", "500.0", "1.0", "0.01"] as const;
  const z = (rest: object, nr = "T1"): string => kr(nr, "2026-03-02 08:00:00.0000", "buy", werte, rest);
  bricht(() => kraken([z({ margin: "100.00000" })]), /Margin-Handel/);
  bricht(() => kraken([z({ misc: "closing" })]), /Margin-Handel/);
  bricht(() => kraken([z({ pair: "ADAXBT" })]), /Bezahlt wurde mit BTC.*Tausch/);
  bricht(() => kraken([z({ pair: "SOLEUR" })]), /„SOLEUR“ fehlt in „paare“/);
  bricht(() => kraken([z({}), z({})]), /Dasselbe Geschäft/);
  bricht(() => kraken([z({})], { gebuehrInEuroBezahlt: false }), /in Krypto abgezogen/);
  bricht(() => kraken([`${z({})}|x`], {}, `${KR}|neu`), /„neu“ steht nicht in der Anleitung/);
  assert.equal(kraken([`${z({})}|x`], { ignorieren: ["neu"] }, `${KR}|neu`).zaehlung.uebernommen, 1);
  bricht(() => kraken(["r|t"], {}, "txid|refid"), /nicht „Ledgers“/);
  bricht(() => kraken([kr("T1", "2026-03-02 08:00:00.0000", "buy", ["50000.0", "600.0", "1.0", "0.01"])]), /Stück mal Preis/);
  bricht(() => kraken([z({})], { jahr: 2026 }), /„jahr“ gibt es bei Krypto nicht/);
});

test("Bescheinigung mit einzelnen Spalten: jede Steuer für sich, nur aus dem Jahr", () => {
  const spalten = { datum: "Tag", art: "Art", betrag: "Betrag", kapitalertragsteuer: "KapSt", solidaritaetszuschlag: "Soli", waehrung: "Währung" };
  const a = { ziel: "bescheinigung", quelle: "spalten", jahr: 2026, depot: "Bank", csv: { ...CSV, abzuegeMit: "minus", spalten }, steuerbescheinigung: { kapitalertragsteuer: "200,00", solidaritaetszuschlag: "11,00", kirchensteuer: "0,00", auslaendischeSteuer: "0,00" } };
  // 250,00 - 50,00 Erstattung = 200,00 und 13,75 - 2,75 = 11,00. Der 31.12.2025 zählt nicht.
  const d = rechne(a, tabelle("k.csv", "Tag|Art|Betrag|KapSt|Soli|Währung", "31.12.2025|Dividende|10,00|-2,50|-0,13|EUR", "01.01.2026|Dividende|1.000,00|-250,00|-13,75|EUR", "31.12.2026|Verkauf|500,00|50,00|2,75|EUR"));
  assert.deepEqual(d.abgleich?.zeilen.map((z) => [z.was, z.dateiCent, z.unterschiedCent]), [["Kapitalertragsteuer", 20_000, 0], ["Solidaritätszuschlag", 1_100, 0], ["Kirchensteuer", 0, 0], ["Ausländische Steuer", 0, 0]]);
  assert.equal(d.abgleich?.passt, true);
});

test("Angaben: falsches Format, unbekannte Felder und Ziele", () => {
  bricht(() => leseDepotangaben('{"format":"depotangaben/9"}'), /Unbekanntes Format/);
  bricht(() => leseDepotangaben(JSON.stringify({ format: "depotangaben/1", ...KAP, depott: 1 })), /„depott“ gibt es hier nicht/);
  bricht(() => leseDepotangaben(JSON.stringify({ format: "depotangaben/1", ...KAP, ziel: "euer" })), /„ziel“/);
  bricht(() => leseDepotangaben(JSON.stringify({ format: "depotangaben/1", ...KAP, jahr: 2019 })), /2019/);
  bricht(() => leseDepotangaben(JSON.stringify({ format: "depotangaben/1", ...KAP, wertpapiere: [AKTIE, AKTIE] })), /steht mehrfach/);
});

// Zwei verschieden aufgebaute Dateien: b.csv wie oben, c.csv mit Uhrzeit, Betrag nach Abzug und Name statt ISIN
const KOPF_C = "Zeit|Typ|Name|Anzahl|Summe|Kosten|Abzug";
const CSV_C = {
  zeichensatz: "utf-8", trennzeichen: ";", kopfzeile: 1, datum: "JJJJ-MM-TT", dezimalzeichen: ".", betragIst: "nach-abzug", abzuegeMit: "plus", waehrung: "EUR",
  spalten: { datum: "Zeit", art: "Typ", kennung: "Name", stueck: "Anzahl", betrag: "Summe", gebuehren: "Kosten", steuern: "Abzug" }, arten: { buy: "kauf", div: "dividende" },
};
const zwei = (b: string[], c: string[], csvB: Felder = CSV): Depotimport => rechne(
  { ...HOLDING, quelle: "spalten", csv: [{ ...csvB, datei: "b.csv" }, { ...CSV_C, datei: "c.csv" }], wertpapiere: [AKTIE, { kennung: "Korb A", name: "Korb", art: "fonds" }] }, tabelle("b.csv", KOPF, ...b), tabelle("c.csv", KOPF_C, ...c));

test("Dasselbe Geschäft aus verschieden aufgebauten Dateien bricht ab", () => {
  const doppelt = /c\.csv, Zeile 2: Dasselbe Geschäft steht schon in b\.csv, Zeile 2/;
  const kauf = "02.06.2026|Kauf|XX1|10|100,00|1.000,00|5,00||EUR";
  // Uhrzeit nur in einer Datei, 1.000,00 vor und 1.005,00 nach Gebühren
  bricht(() => zwei([kauf], ["2026-06-02T10:15:00|buy|XX1|10|1005.00|5.00|"]), doppelt);
  // Eine Datei nennt keine Gebühr: 1.005,00 oder 1.000,00 ohne weitere Angabe
  bricht(() => zwei([kauf], ["2026-06-02|buy|XX1|10|1005.00||"]), doppelt);
  bricht(() => zwei([kauf], ["2026-06-02|buy|XX1|10|1000.00||"]), doppelt);
  // Dividende 100,00 brutto, 85,00 netto mit und ohne Angabe der Steuer
  bricht(() => zwei(["02.06.2026|Dividende|XX1|||100,00||15,00|EUR"], ["2026-06-02|div|XX1|10|85.00||15.00"]), doppelt);
  bricht(() => zwei(["02.06.2026|Dividende|XX1|||100,00||15,00|EUR"], ["2026-06-02|div|XX1|10|85.00||"]), doppelt);
  // ISIN in der einen, Name in der anderen Datei: erst in „wertpapiere“ dasselbe
  const a = { ...HOLDING, csv: [{ ...CSV, datei: "b.csv" }, { ...CSV_C, datei: "c.csv" }] };
  bricht(() => rechne({ ...a, wertpapiere: [AKTIE] }, tabelle("b.csv", KOPF, kauf), tabelle("c.csv", KOPF_C, "2026-06-02T10:15:00|buy|XX1|10.0000|1005.00|5.00|")), doppelt);
});

test("Ähnliche Geschäfte aus zwei Dateien: Hinweis, kein Abbruch. Zwei gleiche in einer Datei zählen beide", () => {
  const kauf = "02.06.2026|Kauf|XX1|10|100,00|1.000,00|5,00||EUR";
  // Anderer Betrag, obwohl beide Dateien ihre Gebühr nennen
  const d = zwei([kauf], ["2026-06-02|buy|XX1|10|1010.00|5.00|"]);
  assert.equal(d.zaehlung.uebernommen, 2);
  assert.match(d.offen.join(), /Vielleicht dasselbe Geschäft in zwei Dateien: c\.csv, Zeile 2 und b\.csv, Zeile 2/);
  // Dividende netto ohne jede Angabe der Steuer
  assert.match(zwei(["02.06.2026|Dividende|XX1|||100,00|||EUR"], ["2026-06-02|div|XX1||85.00||"]).offen.join(), /Vielleicht dasselbe/);
  // Andere Stückzahl, auch am Tag danach: nichts
  assert.deepEqual(zwei([kauf], ["2026-06-02|buy|XX1|11|1105.00|5.00|", "2026-06-03|buy|XX1|11|1005.00|5.00|"]).offen, []);
  const beide = holding([kauf, kauf]);
  assert.equal(beide.zaehlung.uebernommen, 2);
  assert.match(beide.hinweise.join(), /Zeilen 2 und 3: gleicher Tag/);
});

test("Dasselbe Geschäft mit verschiedenen Tagen in zwei Dateien steht unter „Noch offen“", () => {
  const dividende = (tag: string, steuer = ""): string => `${tag}|Dividende|XX1|||100,00||${steuer}|EUR`;
  const kauf = (tag: string): string => `${tag}|Kauf|XX1|10|100,00|1.000,00|5,00||EUR`;
  const nah = (b: string[], c: string[]): string => zwei(b, c).offen.join();
  // Zahltag und Buchungstag, in beiden Richtungen
  const d = zwei([dividende("02.03.2026")], ["2026-03-03|div|XX1||100.00||"]);
  assert.equal(d.zaehlung.uebernommen, 2);
  assert.match(d.offen.join(), /c\.csv, Zeile 2 \(03\.03\.2026\) und b\.csv, Zeile 2 \(02\.03\.2026\)\. Art, Wertpapier und Betrag sind gleich/);
  assert.doesNotMatch(d.hinweise.join(), /Vielleicht dasselbe/);
  assert.match(nah([dividende("03.03.2026")], ["2026-03-02|div|XX1||100.00||"]), /Vielleicht dasselbe/);
  // 100,00 brutto und 85,00 netto, mit und ohne Angabe der Steuer
  assert.match(nah([dividende("02.03.2026", "15,00")], ["2026-03-03|div|XX1||85.00||15.00"]), /Vielleicht dasselbe/);
  assert.match(nah([dividende("02.03.2026", "15,00")], ["2026-03-03|div|XX1||85.00||"]), /Vielleicht dasselbe/);
  // Nur der Betrag nach Abzügen ist gleich: 100,00 - 15,00 = 85,00 und 95,00 - 10,00 = 85,00
  assert.match(nah([dividende("02.03.2026", "15,00")], ["2026-03-03|div|XX1||85.00||10.00"]), /Vielleicht dasselbe/);
  // 23:30 ohne Zeitzone und 00:30 am Tag danach
  assert.match(nah([dividende("03.03.2026")], ["2026-03-02T23:30:00|div|XX1||100.00||"]), /Vielleicht dasselbe/);
  // Handelstag und Valuta. Ostern 2026: Donnerstag 02.04. bis Mittwoch 08.04. sind sechs Tage
  assert.match(nah([kauf("02.03.2026")], ["2026-03-04|buy|XX1|10|1005.00|5.00|"]), /Vielleicht dasselbe/);
  assert.match(nah([kauf("02.04.2026")], ["2026-04-08|buy|XX1|10|1005.00|5.00|"]), /Vielleicht dasselbe/);
  assert.equal(nah([kauf("02.04.2026")], ["2026-04-09|buy|XX1|10|1005.00|5.00|"]), "");
  // Anderer Betrag oder andere Art am Tag danach, oder beide Zeilen in derselben Datei: nichts
  assert.equal(nah([dividende("02.03.2026")], ["2026-03-03|div|XX1||99.00||", "2026-03-03|buy|XX1|1|100.00||"]), "");
  assert.deepEqual(holding([dividende("02.03.2026"), dividende("03.03.2026")]).offen, []);
});

test("Verschiedene Tage über den Jahreswechsel: auch wenn nur eine der beiden Zeilen zählt", () => {
  const b = (tag: string): string => `${tag}|Dividende|XX1|||100,00|||EUR`;
  const ende = zwei([b("31.12.2026")], ["2027-01-02|div|XX1||100.00||"]);
  assert.equal(ende.zaehlung.nichtNoetig, 1);
  assert.match(ende.offen.join(), /c\.csv, Zeile 2 \(02\.01\.2027\) und b\.csv, Zeile 2 \(31\.12\.2026\)/);
  const anfang = zwei([b("30.12.2025")], ["2026-01-02|div|XX1||100.00||"]);
  assert.equal(anfang.zaehlung.nichtNoetig, 1);
  assert.match(anfang.offen.join(), /Vielleicht dasselbe/);
  // Beide außerhalb des Jahres: nichts zu prüfen
  assert.deepEqual(zwei([b("29.12.2025")], ["2025-12-30|div|XX1||100.00||"]).offen, []);
});

test("Sparrate und Ausschüttung jeden Monat, Sparplan jede Woche: kein Fehlalarm", () => {
  const monate = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
  const b = monate.slice(0, 6).flatMap((m) => [`02.${m}.2026|Kauf|XX1|1|50,00|50,00|||EUR`, `15.${m}.2026|Dividende|XX1|||10,00|||EUR`]);
  const c = monate.slice(6).flatMap((m) => [`2026-${m}-02|buy|XX1|1|50.00||`, `2026-${m}-15|div|XX1||10.00||`]);
  assert.deepEqual(zwei(b, c).offen, []);
  // Zwei Depots mit derselben Rate am 2. und am 15.: der kürzeste Abstand sind 13 Tage
  assert.deepEqual(zwei(monate.map((m) => `02.${m}.2026|Kauf|XX1|1|50,00|50,00|||EUR`), monate.map((m) => `2026-${m}-15|buy|XX1|1|50.00||`)).offen, []);
  // Jede Woche, die Datei wechselt mittendrin
  assert.deepEqual(zwei(["02.03.2026|Kauf|XX1|1|50,00|50,00|||EUR", "09.03.2026|Kauf|XX1|1|50,00|50,00|||EUR"], ["2026-03-16|buy|XX1|1|50.00||", "2026-03-23|buy|XX1|1|50.00||"]).offen, []);
});

test("Zwei Uhrzeiten: gleiche Minute ohne Sekunden ist dasselbe, eine andere Minute nur ein Hinweis", () => {
  const spalten = { ...CSV, datum: "TT.MM.JJJJ" };
  const kauf = (zeit: string): string => `02.06.2026 ${zeit}|Kauf|XX1|10|100,00|1.000,00|5,00||EUR`;
  const c = ["2026-06-02T10:15:42|buy|XX1|10|1005.00|5.00|"];
  bricht(() => zwei([kauf("10:15")], c, spalten), /Dasselbe Geschäft/);
  bricht(() => zwei([kauf("00:00:00")], c, spalten), /Dasselbe Geschäft/);
  assert.match(zwei([kauf("10:16")], c, spalten).offen.join(), /Vielleicht dasselbe/);
});

test("Weltzeit wird deutsche Zeit, auch in der Sommerzeit und am Jahreswechsel", () => {
  const tag = (zeit: string): unknown => bewegungen(kraken([kr("T1", zeit, "buy", ["50000.0", "500.0", "1.0", "0.01"])]))[0]?.["am"];
  // Winter: eine Stunde mehr
  assert.equal(tag("2026-03-02 22:59:59.9999"), "2026-03-02");
  assert.equal(tag("2026-03-02 23:00:00.0000"), "2026-03-03");
  // Sommer: zwei Stunden mehr. Beginn am 29.03.2026, Ende am 25.10.2026, jeweils um 1 Uhr Weltzeit
  assert.equal(tag("2026-07-01 21:59:59"), "2026-07-01");
  assert.equal(tag("2026-07-01 22:00:00"), "2026-07-02");
  assert.equal(tag("2026-03-28 22:30:00"), "2026-03-28");
  assert.equal(tag("2026-03-29 22:30:00"), "2026-03-30");
  assert.equal(tag("2026-10-24 22:30:00"), "2026-10-25");
  assert.equal(tag("2026-10-25 22:30:00"), "2026-10-25");
  assert.equal(tag("2026-03-02 00:00:00"), "2026-03-02");
  const d = kraken([kr("T1", "2025-12-31 23:30:00", "buy", ["50000.0", "500.0", "1.0", "0.01"])]);
  assert.deepEqual([d.vorschau[0]?.datum, d.vorschau[0]?.datumInDatei], ["2026-01-01", "2025-12-31"]);
  assert.match(d.hinweise.join(), /t\.csv, Zeile 2.*Das folgern wir aus § 1 Abs\. 2 und § 4 EinhZeitG/);
});

test("Weltzeit: Dividende an Silvester zählt im neuen Jahr, und die Zeile nennt beide Tage", () => {
  const c = (...zeilen: string[]): Depotimport => rechne({ ...HOLDING, wertpapiere: [AKTIE], csv: CSV_C }, tabelle("c.csv", KOPF_C, ...zeilen));
  const d = c("2025-12-31T23:10:00Z|div|XX1||85.00||15.00", "2026-12-31T23:10:00Z|div|XX1||85.00||15.00", "2026-12-31T22:59:00Z|div|XX1||8.50||1.50");
  assert.deepEqual(d.zeilen.map((z) => z.stand), ["uebernommen", "nicht-noetig", "uebernommen"]);
  assert.deepEqual(bewegungen(d).map((b) => b["datum"]), ["2026-01-01", "2026-12-31"]);
  assert.match(d.zeilen[1]?.text ?? "", /Liegt nicht in 2026.*In der CSV steht der 31\.12\.2026, in deutscher Zeit war es der 01\.01\.2027/);
  // Von Hand: Der Tag aus der CSV genügt, der deutsche steht im Ergebnis.
  const hand = rechne({ ...HOLDING, wertpapiere: [AKTIE], csv: CSV_C, selbst: [{ datei: "c.csv", zeile: 2, datum: "2025-12-31", grund: "Trage ich ein" }] }, tabelle("c.csv", KOPF_C, "2025-12-31T23:10:00Z|div|XX1||85.00||15.00"));
  assert.match(hand.zeilen[0]?.text ?? "", /Trage ich ein\. .*war es der 01\.01\.2026/);
});

test("Zeitzone in der Uhrzeit, im eigenen Feld oder gar nicht", () => {
  const lauf = (zeit: string, mehr: Felder = {}): Depotimport => rechne({ ...HOLDING, wertpapiere: [AKTIE], csv: { ...CSV_C, ...mehr } }, tabelle("c.csv", KOPF_C, `${zeit}|buy|XX1|1|10.00||`));
  const tag = (d: Depotimport): unknown => bewegungen(d)[0]?.["datum"];
  assert.equal(tag(lauf("2026-03-01T23:30:00+01:00")), "2026-03-01");
  assert.equal(tag(lauf("2026-03-01T23:30:00 UTC")), "2026-03-02");
  // 20:00 in New York (-05:00) ist 01:00 Weltzeit und 02:00 in Deutschland
  assert.equal(tag(lauf("2026-03-01T20:00:00-05:00")), "2026-03-02");
  assert.equal(tag(lauf("2026-03-01 23:30:00", { zeitzone: "utc" })), "2026-03-02");
  assert.doesNotMatch(lauf("2026-03-01 23:30:00", { zeitzone: "deutsch" }).hinweise.join(), /Zeitzone/);
  const ohne = lauf("2026-03-01 23:30:00");
  assert.equal(tag(ohne), "2026-03-01");
  assert.match(ohne.hinweise.join(), /nennen keine Zeitzone und zählen als deutsche Zeit/);
  assert.doesNotMatch(lauf("2026-03-01").hinweise.join(), /Zeitzone/);
  bricht(() => lauf("2026-03-01T23:30:00+25:00"), /passt nicht zum Format/);
});

test("Doppelte Stunde am Ende der Sommerzeit: Die Reihenfolge bleibt richtig", () => {
  // 00:50 Weltzeit ist 02:50 Sommerzeit, 01:10 Weltzeit ist 02:10 Winterzeit. Der Kauf war zuerst.
  const werte = ["50000.0", "500.0", "1.0", "0.01"] as const;
  const d = kraken([kr("T1", "2026-10-25 00:50:00", "buy", werte), kr("T2", "2026-10-25 01:10:00", "sell", werte)]);
  assert.deepEqual(bewegungen(d).map((b) => b["art"]), ["kauf", "verkauf"]);
});

test("Status: Nur ausgeführte Zeilen zählen, der Rest steht mit Grund da", () => {
  const spalten = { ...CSV.spalten, status: "Status" };
  const lauf = (csv: Felder, ...zeilen: string[]): Depotimport => rechne({ ...HOLDING, csv: { ...CSV, ...csv } }, tabelle("b.csv", `${KOPF}|Status`, ...zeilen));
  const kauf = "02.06.2026|Kauf|XX1|10|12,50|125,00|1,00||EUR";
  const d = lauf({ spalten, ausgefuehrt: ["Executed"] }, `${kauf}|Executed`, `${kauf}|Cancelled`, "||||||||EUR|");
  assert.deepEqual(d.zaehlung, { zeilen: 3, uebernommen: 1, nichtNoetig: 2, vonHand: 0 });
  assert.match(d.zeilen[1]?.text ?? "", /Status „Cancelled“/);
  assert.match(d.zeilen[2]?.text ?? "", /Status leer/);
  assert.match(d.hinweise.join(), /2 Zeilen zählen wegen des Status nicht/);
  bricht(() => lauf({ spalten, ausgefuehrt: ["executed"] }, `${kauf}|Executed`), /Keinen Text aus „ausgefuehrt“.*„Executed“/);
  bricht(() => lauf({ spalten }, `${kauf}|Executed`), /„ausgefuehrt“ fehlt/);
  bricht(() => lauf({ ausgefuehrt: ["Executed"], ignorieren: ["Status"] }, `${kauf}|Executed`), /nur mit der Spalte „status“/);
  // Ignoriert: zählt, aber nicht still. Auch wenn die Spalte anders heißt.
  const ignoriert = lauf({ ignorieren: ["Status"] }, `${kauf}|Cancelled`);
  assert.equal(ignoriert.zaehlung.uebernommen, 1);
  assert.match(ignoriert.hinweise.join(), /„Status“ steht unter „ignorieren“.*„Cancelled“/);
  const info = (wert: string): string => rechne({ ...HOLDING, csv: { ...CSV, ignorieren: ["Info"] } }, tabelle("b.csv", `${KOPF}|Info`, `${kauf}|${wert}`)).hinweise.join();
  assert.match(info("storniert"), /sieht aber nach einem Status aus/);
  assert.doesNotMatch(info("Sparplan"), /nach einem Status/);
});

test("Zahlen mit Eurozeichen, Minus am Ende und Strich für leer", () => {
  const betraege = (zeile: string): unknown[] => { const [b] = bewegungen(holding([zeile])); return [b?.["menge"], b?.["kurswert"], b?.["gebuehren"]]; };
  assert.deepEqual(betraege("02.06.2026|Kauf|XX1|10|€100,00|1.000,00 €|-|–|EUR"), ["10", "1000,00", "0,00"]);
  assert.deepEqual(betraege("02.06.2026|Kauf|XX1|10|100,00|1.000,00-|5,00€|-|EUR"), ["10", "1000,00", "5,00"]);
  assert.deepEqual(betraege("02.06.2026|Kauf|XX1|10|100,00|-€1.000,00|5,00||EUR"), ["10", "1000,00", "5,00"]);
  // Das Minus am Ende zählt als Vorzeichen: Ein Storno bleibt ein Storno.
  bricht(() => holding(["02.06.2026|Kauf|XX1|10|100,00|1.000,00|||EUR", "03.06.2026|Kauf|XX1|10|100,00|1.000,00-|||EUR"]), /Vorzeichen/);
  bricht(() => holding(["02.06.2026|Kauf|XX1|10|100,00|1.000,00 €|||USD"]), /Eurozeichen, die Währung ist aber „USD“/);
  bricht(() => holding(["02.06.2026|Kauf|XX1|10|100,00|-|||EUR"]), /„Betrag“ ist leer/);
  bricht(() => holding(["02.06.2026|Kauf|XX1|10|100,00|$1.000,00|||EUR"]), /nicht lesbar/);
});

test("Tag und Monat vertauschbar: Hinweis, solange kein Tag nach dem 12. vorkommt", () => {
  const lauf = (...tage: string[]): string => holding(tage.map((t) => `${t}|Kauf|XX1|1|10,00|10,00|||EUR`), { csv: { ...CSV, datum: "TT/MM/JJJJ" } }).hinweise.join();
  assert.match(lauf("03/04/2026", "12/05/2026"), /Kein Tag liegt nach dem 12\./);
  assert.doesNotMatch(lauf("03/04/2026", "13/05/2026"), /Kein Tag liegt/);
  assert.doesNotMatch(holding(["03.04.2026|Kauf|XX1|1|10,00|10,00|||EUR"]).hinweise.join(), /Kein Tag liegt/);
});

test("Betrag nicht nachgerechnet: ohne Preis oder mit einer Gebühr unter dem Spielraum", () => {
  const hinweis = (zeile: string): boolean => /Zeile 2: Betrag nicht nachgerechnet/.test(holding([zeile]).hinweise.join());
  assert.equal(hinweis("02.06.2026|Kauf|XX1|10||1.102,50|5,00||EUR"), true);
  assert.equal(hinweis("02.06.2026|Kauf|XX1|10|110,25|1.102,50|5,00||EUR"), false);
  // 300 Stück: Spielraum 300 × 0,005 + 0,01 = 1,51. Eine Gebühr von 1,51 fiele nicht auf, 1,52 schon.
  assert.equal(hinweis("02.06.2026|Kauf|XX1|300|10,00|3.000,00|1,51||EUR"), true);
  assert.equal(hinweis("02.06.2026|Kauf|XX1|300|10,00|3.000,00|1,52||EUR"), false);
  assert.equal(hinweis("02.06.2026|Kauf|XX1|300|10,00|3.000,00|||EUR"), false);
  assert.equal(hinweis("02.06.2026|Dividende|XX1|||300,00||45,00|EUR"), false);
});
