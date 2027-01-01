import assert from "node:assert/strict";
import { test } from "node:test";
import { IST, KLEIN, am, anlage, ausgabe, bricht, einnahme, euer, kzEuer } from "./hilfe.ts";

const ust = (fuer: string, zahlungsdatum: string, rest = {}) => ({ art: "umsatzsteuer", richtung: "gezahlt", betrag: "100,00", fuer, zahlungsdatum, ...rest });

test("Zufluss und Abfluss: die Zahlung zählt, Umsatzsteuer ist Einnahme und Ausgabe", () => {
  const e = euer(2026, IST, [
    einnahme("regel-19", "2026-03-01", { netto: "1000,00", steuer: "190,00" }),
    einnahme("regel-19", "2026-12-15", { netto: "500,00", steuer: "95,00", zahlungsdatum: "2027-01-15" }),
    einnahme("regel-7", "2025-12-15", { netto: "100,00", steuer: "7,00", zahlungsdatum: "2026-01-15" }),
    einnahme("ausland", "2026-03-01", { netto: "300,00" }),
    einnahme("regel-19", "2026-03-01", { netto: "900,00", steuer: "171,00", zahlungsdatum: null }),
    ausgabe("inland-19", "2026-03-01", { netto: "200,00", steuer: "38,00" }),
    ausgabe("inland-19", "2026-03-01", { netto: "10,00", steuer: "1,90", vorsteuerabzug: false }),
    ausgabe("13b-eu-19", "2026-03-01", { netto: "50,00", kategorie: "edv" }),
    ust("2026-Q1", "2026-04-10"),
    ust("2025-jahr", "2026-06-01", { richtung: "erstattet", betrag: "20,00" }),
  ]);
  assert.deepEqual(kzEuer(e), { 112: "1100,00", 103: "300,00", 140: "197,00", 141: "20,00", 183: "211,90", 228: "50,00", 185: "38,00", 186: "100,00" });
  // 1100 + 300 + 197 + 20 = 1617,00. 211,90 + 50 + 38 + 100 = 399,90
  assert.equal(e.summeEinnahmen.eingabe, "1617,00");
  assert.equal(e.summeAusgaben.eingabe, "399,90");
  assert.equal(e.gewinnCent, 121710);
  assert.match(e.hinweise.join(), /nicht enthalten: b5/);
});

test("Verlust ist negativ", () => {
  const e = euer(2026, IST, [ausgabe("ohne-umsatzsteuer", "2026-03-01", { netto: "80,00" })]);
  assert.deepEqual(e.ergebnis.map((p) => p.eingabe), ["-80,00", "-80,00", "-80,00"]);
});

test("Kleinunternehmer: Einnahmen in einer Zeile, Kosten brutto", () => {
  const e = euer(2026, KLEIN, [
    einnahme("kleinunternehmer", "2026-03-01", { netto: "1000,00" }),
    einnahme("kein-umsatz", "2026-03-01", { netto: "50,00" }),
    ausgabe("inland-19", "2026-03-01", { netto: "100,00", steuer: "19,00", kategorie: "arbeitsmittel" }),
  ]);
  assert.equal(kzEuer(e)["111"], "1050,00");
  assert.equal(kzEuer(e)["119"], "50,00");
  assert.equal(kzEuer(e)["185"], undefined);
  assert.equal(e.gewinnCent, 93100); // 1050 − 119
});

test("10-Tage-Regel: Umsatzsteuer", () => {
  const in2025 = (firma: Record<string, unknown>, b: Record<string, unknown>) => euer(2025, firma, [b]).summeAusgaben.betragCent === 10000;
  const in2026 = (firma: Record<string, unknown>, b: Record<string, unknown>) => euer(2026, firma, [b]).summeAusgaben.betragCent === 10000;
  const DAUER = { ...IST, dauerfristverlaengerung: true };
  const faelle: [Record<string, unknown>, Record<string, unknown>, 2025 | 2026][] = [
    [IST, ust("2025-Q4", "2026-01-09"), 2025],
    [IST, ust("2025-Q4", "2026-01-10"), 2025], // der 10.01.2026 ist Samstag, die Regel gilt trotzdem
    [IST, ust("2025-Q4", "2026-01-12"), 2026], // rechtzeitig, aber außerhalb der 10 Tage
    [IST, ust("2025-12", "2026-01-05"), 2025],
    [IST, ust("2025-11", "2026-01-05"), 2026], // war schon am 10.12. fällig
    [DAUER, ust("2025-11", "2026-01-05"), 2025], // mit Dauerfrist am 10.01. fällig
    [DAUER, ust("2025-12", "2026-01-05"), 2026], // mit Dauerfrist erst am 10.02. fällig
    [DAUER, ust("2025-Q4", "2026-01-05"), 2026],
    [IST, ust("2025-jahr", "2026-01-05"), 2026],
  ];
  for (const [firma, b, jahr] of faelle) {
    const ort = JSON.stringify(b);
    assert.equal(in2025(firma, b), jahr === 2025, ort);
    assert.equal(in2026(firma, b), jahr === 2026, ort);
  }
});

test("10-Tage-Regel: Lastschrift nach dem 10. Januar", () => {
  // 10.01.2025 ist ein Freitag: Die spätere Abbuchung zählt noch zu 2024, also nicht zu 2025.
  assert.equal(euer(2025, IST, [ust("2024-Q4", "2025-01-14", { lastschrift: true })]).gewinnCent, 0);
  // 10.01.2026 ist ein Samstag: nicht belegt, deshalb Zahlungsjahr und deutlicher Hinweis.
  const e = euer(2026, IST, [ust("2025-Q4", "2026-01-13", { lastschrift: true })]);
  assert.equal(e.gewinnCent, -10000);
  assert.match(e.hinweise.join(), /Bitte klären/);
});

test("10-Tage-Regel: andere wiederkehrende Zahlungen", () => {
  const miete = (zahlung: string, faelligkeit: string) => ausgabe("inland-19", "2025-12-31", {
    netto: "100,00", steuer: "19,00", kategorie: "miete", zahlungsdatum: zahlung, wiederkehrend: { gehoertZuJahr: 2025, faelligkeit },
  });
  assert.equal(euer(2025, IST, [miete("2026-01-10", "2025-12-31")]).summeAusgaben.betragCent, 11900);
  assert.equal(euer(2025, IST, [miete("2026-01-11", "2025-12-31")]).summeAusgaben.betragCent, 0);
  assert.equal(euer(2025, IST, [miete("2026-01-10", "2025-12-21")]).summeAusgaben.betragCent, 0);
  assert.equal(euer(2025, IST, [miete("2026-01-10", "2025-12-22")]).summeAusgaben.betragCent, 11900);
  assert.equal(euer(2026, IST, [miete("2026-01-11", "2025-12-31")]).summeAusgaben.betragCent, 11900);
  bricht(() => euer(2026, IST, [ausgabe("ohne-umsatzsteuer", "2026-01-05", { netto: "1,00", wiederkehrend: { gehoertZuJahr: 2024, faelligkeit: "2026-01-05" } })]), /passt nicht zur Zahlung/);
  const ohne = ausgabe("inland-19", "2026-01-05", { netto: "100,00", steuer: "19,00", kategorie: "miete" });
  assert.match(euer(2026, IST, [ohne]).hinweise.join(), /„wiederkehrend“ ergänzen/);
});

test("GWG: 800,00 € netto geht, 800,01 € nicht", () => {
  const gwg = (netto: string, steuer: string, rest = {}) => anlage("2026-12-20", { netto, steuer, abschreibung: "gwg", zahlungsdatum: "2027-01-20", ...rest });
  const e = euer(2026, IST, [gwg("800,00", "152,00")]);
  // Abzug im Jahr der Anschaffung, Vorsteuer erst bei Zahlung 2027
  assert.deepEqual(kzEuer(e), { 132: "800,00" });
  assert.equal(e.gwgVerzeichnis.length, 1);
  const offen = euer(2026, IST, [gwg("800,00", "152,00", { zahlungsdatum: null })]);
  assert.deepEqual(kzEuer(offen), { 132: "800,00" });
  assert.match(offen.hinweise.join(), /Vorsteuer erst bei Zahlung/);
  assert.equal(euer(2026, IST, [gwg("250,00", "47,50")]).gwgVerzeichnis.length, 0);
  bricht(() => euer(2026, IST, [gwg("800,01", "152,00")]), /GWG-Grenze/);
  // Auch bei Kleinunternehmern zählt netto, abgezogen wird brutto.
  assert.deepEqual(kzEuer(euer(2026, KLEIN, [gwg("800,00", "152,00")])), { 132: "952,00" });
});

test("Lineare AfA: ab dem Monat der Anschaffung, Summe ergibt den Kaufpreis", () => {
  const maschine = anlage("2025-03-31", { gruppe: "andere", netto: "1000,00", steuer: "190,00", abschreibung: "linear", nutzungsdauerJahre: 3 });
  // 36 Monate. 2025: 10 Monate = 277,78. 2026: bis Monat 22 = 611,11, also 333,33.
  const e25 = euer(2025, IST, [maschine]);
  assert.equal(kzEuer(e25)["130"], "277,78");
  assert.equal(kzEuer(e25)["185"], "190,00");
  const e26 = euer(2026, IST, [maschine]);
  assert.equal(kzEuer(e26)["130"], "333,33");
  assert.equal(kzEuer(e26)["185"], undefined);
  assert.deepEqual(e26.anlageverzeichnis.map((a) => [a.buchwertAnfangCent, a.zugangCent, a.afaCent, a.buchwertEndeCent]), [[72222, 0, 33333, 38889]]);
});

test("Lineare AfA: letztes Jahr, danach nichts mehr", () => {
  const alt = (tag: string) => anlage(tag, { netto: "1200,00", steuer: "228,00", abschreibung: "linear", nutzungsdauerJahre: 3 });
  assert.equal(kzEuer(euer(2026, IST, [alt("2023-07-01")]))["130"], "200,00"); // 6 von 36 Monaten
  assert.equal(kzEuer(euer(2026, IST, [alt("2022-07-01")]))["130"], undefined);
});

test("Lineare AfA: Buchwert aus altem Verzeichnis", () => {
  const b = (buchwertVorjahr: string, tag = "2024-01-10") => anlage(tag, { netto: "3000,00", steuer: "570,00", abschreibung: "linear", nutzungsdauerJahre: 3, buchwertVorjahr });
  assert.equal(kzEuer(euer(2026, IST, [b("999,00")]))["130"], "999,00"); // letztes Jahr nimmt den Rest
  bricht(() => euer(2026, IST, [b("3000,01")]), /höher als/);
  bricht(() => euer(2026, IST, [b("1,01", "2020-01-10")]), /abgelaufen.*1,01 €.*Erinnerungswert von höchstens 1,00 €/);
});

test("Erinnerungswert: bleibt bis zum Abgang stehen, dann ist er Restbuchwert", () => {
  const b = (rest: object = {}, tag = "2020-01-10") => anlage(tag, { gruppe: "andere", netto: "3000,00", steuer: "570,00", abschreibung: "linear", nutzungsdauerJahre: 3, buchwertVorjahr: "1,00", kaufAlsKleinunternehmer: false, ...rest });
  const werte = (e: ReturnType<typeof euer>) => e.anlageverzeichnis.map((a) => [a.buchwertAnfangCent, a.zugangCent, a.afaCent, a.abgangCent, a.buchwertEndeCent]);

  // Weiter genutzt: 1,00 am Anfang und am Ende, kein Abzug. In jedem Jahr gleich.
  for (const jahr of [2025, 2026]) {
    const e = euer(jahr, IST, [b()]);
    assert.deepEqual(werte(e), [[100, 0, 0, 0, 100]]);
    assert.deepEqual([kzEuer(e)["130"], kzEuer(e)["135"], e.summeAusgaben.betragCent], [undefined, undefined, 0]);
    assert.match(e.hinweise.join(), /Erinnerungswert.*nächste Jahr/);
  }
  // Auf den Monat gerechnet liefen noch 12 Monate. Mit 1,00 ist trotzdem fertig abgeschrieben.
  assert.deepEqual(werte(euer(2026, IST, [b({}, "2024-01-10")])), [[100, 0, 0, 0, 100]]);
  // Alte DM-Werte: 1 DM = 0,51 €
  assert.deepEqual(werte(euer(2026, IST, [b({ buchwertVorjahr: "0,51" })])), [[51, 0, 0, 0, 51]]);
  // 0,00 bleibt 0,00, ohne Hinweis
  const null0 = euer(2026, IST, [b({ buchwertVorjahr: "0,00" })]);
  assert.deepEqual(werte(null0), [[0, 0, 0, 0, 0]]);
  assert.doesNotMatch(null0.hinweise.join(), /Erinnerungswert/);

  // Verschrottet: 1,00 Ausgabe, nichts bleibt
  const weg = euer(2026, IST, [b({ abgang: { art: "verschrottung", datum: "2026-05-31" } })]);
  assert.deepEqual([werte(weg), kzEuer(weg)["135"], weg.summeAusgaben.betragCent], [[[100, 0, 0, 100, 0]], "1,00", 100]);
  assert.doesNotMatch(weg.hinweise.join(), /Erinnerungswert/);
  // Verkauft für 50,00 + 9,50 Umsatzsteuer: Einnahmen 59,50, Ausgabe 1,00
  const verkauft = euer(2026, IST, [b({ abgang: { art: "verkauf", datum: "2026-05-15", steuerfall: "regel-19", netto: "50,00", steuer: "9,50", zahlungsdatum: "2026-05-15" } })]);
  assert.deepEqual([verkauft.summeEinnahmen.betragCent, verkauft.summeAusgaben.betragCent, kzEuer(verkauft)["135"]], [5950, 100, "1,00"]);
  // Entnommen, Teilwert und heutiger Einkaufspreis 20,00: Einnahme 20,00, Umsatzsteuer 20,00 × 19 % = 3,80, Ausgabe 1,00
  const entnommen = euer(2026, IST, [b({ abgang: { art: "entnahme", datum: "2026-05-31", teilwert: "20,00", einkaufspreis: "20,00" } })]);
  assert.deepEqual([kzEuer(entnommen)["102"], kzEuer(entnommen)["140"], kzEuer(entnommen)["135"], entnommen.gewinnCent], ["20,00", "3,80", "1,00", 2280]);
  // Abgang erst im nächsten Jahr: Der Wert bleibt in diesem noch stehen.
  assert.deepEqual(werte(euer(2025, IST, [b({ abgang: { art: "verschrottung", datum: "2026-05-31" } })])), [[100, 0, 0, 0, 100]]);
});

test("Erinnerungswert: auch bei Computern mit einem Jahr Nutzungsdauer, nicht bei GWG", () => {
  const pc = (buchwertVorjahr: string, rest: object = {}) => anlage("2024-05-02", { netto: "1500,00", steuer: "285,00", abschreibung: "digital-1-jahr", buchwertVorjahr, ...rest });
  const e = euer(2026, IST, [pc("1,00")]);
  assert.deepEqual(e.anlageverzeichnis.map((a) => [a.buchwertAnfangCent, a.afaCent, a.buchwertEndeCent]), [[100, 0, 100]]);
  assert.equal(kzEuer(euer(2026, IST, [pc("1,00", { abgang: { art: "verschrottung", datum: "2026-03-10" } })]))["135"], "1,00");
  bricht(() => euer(2026, IST, [pc("1,01")]), /Mehr als 1,00 €/);
  bricht(() => euer(2026, IST, [anlage("2026-05-02", { netto: "1500,00", steuer: "285,00", abschreibung: "digital-1-jahr", buchwertVorjahr: "1,00" })]), /aus früheren Jahren/);
  bricht(() => euer(2026, IST, [anlage("2024-05-02", { netto: "500,00", steuer: "95,00", abschreibung: "gwg", buchwertVorjahr: "1,00" })]), /nicht bei „gwg“/);
  bricht(() => euer(2026, IST, [anlage("2020-05-02", { netto: "0,50", steuer: "0,00", steuerfall: "ohne-umsatzsteuer", abschreibung: "linear", nutzungsdauerJahre: 3, buchwertVorjahr: "1,00" })]), /höher als/);
});

test("Computer und Software: volle Abschreibung im Jahr der Anschaffung", () => {
  const e = euer(2026, IST, [
    anlage("2026-11-01", { netto: "2000,00", steuer: "380,00", abschreibung: "digital-1-jahr" }),
    anlage("2026-11-01", { gruppe: "immateriell", netto: "900,00", steuer: "171,00", abschreibung: "digital-1-jahr" }),
  ]);
  assert.equal(kzEuer(e)["130"], "2000,00");
  assert.equal(kzEuer(e)["131"], "900,00");
  assert.equal(kzEuer(e)["490"], "2000,00");
});

test("Bewirtung 70/30, Homeoffice, Kilometer, nicht abziehbare Ausgaben", () => {
  const e = euer(2026, IST, [
    ausgabe("inland-19", "2026-03-01", { netto: "55,55", steuer: "10,55", kategorie: "bewirtung" }),
    { art: "homeoffice", tage: 211 },
    { art: "kilometer", kilometer: 100 },
    ausgabe("ohne-umsatzsteuer", "2026-03-01", { netto: "400,00", kategorie: "nichtAbziehbar" }),
    { art: "privatentnahme", betrag: "70,00", zahlungsdatum: "2026-03-01" },
  ]);
  // 55,55 × 70 % = 38,885 → 38,89, Rest 16,66. 211 Tage × 6 € = 1266 €, höchstens 1260 €
  assert.deepEqual(kzEuer(e), { 175: "38,89", 165: "16,66", 185: "10,55", 163: "1260,00", 147: "30,00", 168: "400,00", 122: "70,00", 123: "30,00" });
  assert.equal(e.summeAusgaben.eingabe, "1339,44");
});

test("Was nicht geht, bricht ab", () => {
  bricht(() => euer(2026, { ...IST, rechtsform: "gmbh" }, []), /Bilanz/);
  bricht(() => euer(2026, { ...IST, rechtsform: "ug" }, []), /Bilanz/);
  bricht(() => euer(2026, IST, [ausgabe("ohne-umsatzsteuer", "2026-03-01", { netto: "2050,01", kategorie: "schuldzinsenUebrige" })]), /Anlage SZ/);
  assert.ok(euer(2026, IST, []).nichtUnterstuetzt.length > 5);
});

test("Fremdwährung: Abzug nach tatsächlicher Abbuchung", () => {
  const e = euer(2026, IST, [ausgabe("13b-drittland-19", "2026-03-01", { ...am("2026-03-01"), netto: "100,00", zahlbetrag: "101,20", kategorie: "edv" })]);
  assert.equal(kzEuer(e)["228"], "101,20");
  // Erstattung über 40,00, zurückgebucht wurden 39,50: 101,20 - 39,50 = 61,70
  const mitErstattung = euer(2026, IST, [
    ausgabe("13b-drittland-19", "2026-03-01", { netto: "100,00", zahlbetrag: "101,20", kategorie: "edv" }),
    ausgabe("13b-drittland-19", "2026-04-01", { netto: "-40,00", korrektur: true, zahlbetrag: "-39,50", kategorie: "edv" }),
  ]);
  assert.equal(kzEuer(mitErstattung)["228"], "61,70");
});
