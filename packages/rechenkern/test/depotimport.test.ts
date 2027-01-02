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
  bricht(() => kap([pp("Kauf", "-10,00", { stueck: "1" })], { wertpapiere: [{ kennung: "XX1", name: "Korb", art: "fonds" }] }), /KAP-INV/);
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
  bricht(() => holding(["02.06.2026|Split|XX1|10|||||EUR"]), /„Split“ fehlt in „arten“/);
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
  assert.match(kraken([z("T1", "2026-03-02 22:00:00.0000", "buy")]).hinweise.join(), /Weltzeit/);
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
