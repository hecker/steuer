import assert from "node:assert/strict";
import { test } from "node:test";
import { type Rechnungspruefung, leseBuchhaltung, pruefeRechnung, pruefeRechnungsformat, unterstuetzteJahre, wissensdateien } from "../src/index.ts";
import { IST, bricht, datei } from "./hilfe.ts";
import { EINFACH, type Probe, cii, ubl } from "./rechnunghilfe.ts";

/** Prüft beide Arten. Bis auf die Art müssen die Ergebnisse gleich sein. */
function pruefe(p: Probe, bildBruttoCent?: number): Rechnungspruefung {
  const angaben = bildBruttoCent === undefined ? {} : { bildBruttoCent };
  const [a, b] = [pruefeRechnung(ubl(p), angaben), pruefeRechnung(cii(p), angaben)];
  const ohneArt = (x: Rechnungspruefung) => ({ ...x, rechnung: { ...x.rechnung, syntax: null, profil: null } });
  assert.deepEqual(ohneArt(a), ohneArt(b));
  return a;
}
const gesperrt = (p: Rechnungspruefung, muster: RegExp, art: "buchung" | "vorsteuer" | null = "buchung") =>
  assert.ok(p.fragen.some((f) => f.sperrt === art && muster.test(f.text)), JSON.stringify(p.fragen));
const fehlt = (p: Rechnungspruefung): string[] => p.fehlendeAngaben.map((f) => f.feld);
const felder = (p: Rechnungspruefung): string[] => p.rechenfehler.map((f) => f.feld);

/** 3 × 120 = 360,00. 10 % Rabatt = 36,00. Netto 324,00. 19 % = 61,56. Brutto 385,56. */
const RABATT: Probe = {
  positionen: [{ menge: "3", preis: "120.00", netto: "360.00" }],
  zuab: [{ zuschlag: false, betrag: "36.00", prozent: "10", grundbetrag: "360.00" }],
  steuern: [{ netto: "324.00", steuer: "61.56" }],
  summen: { positionen: "360.00", nachlass: "36.00", netto: "324.00", steuer: "61.56", brutto: "385.56", zahlbar: "385.56" },
};

test("Rabatt: alles stimmt, ein Vorschlag, Steuerfall und Kategorie bleiben zu bestätigen", () => {
  const p = pruefe(RABATT);
  assert.deepEqual([p.rechenfehler, p.fehlendeAngaben, p.fragen], [[], [], []]);
  assert.equal(p.vorsteuerVorschlagCent, 6156);
  assert.equal(p.buchungsvorschlaege.length, 1);
  assert.deepEqual(p.buchungsvorschlaege[0]?.buchung, {
    art: "ausgabe", text: "Muster Technik GmbH (erfunden), Rechnung R-1001", steuerfall: "inland-19", netto: "324,00", steuer: "61,56",
    rechnungsdatum: "2026-03-05", leistungsdatum: "2026-03-02",
  });
  assert.deepEqual(p.buchungsvorschlaege[0]?.nochOffen, ["steuerfall", "kategorie", "zahlungsdatum"]);
});

test("Der Vorschlag passt in die Buchungsdatei, sobald der Mensch ihn ergänzt", () => {
  const faelle: Probe[] = [RABATT, { ...EINFACH, verkaeufer: { ustId: null } }, { ...EINFACH, art: "381" }, KLEIN("250.00")];
  for (const f of faelle) {
    const buchung = pruefe(f).buchungsvorschlaege[0]?.buchung;
    leseBuchhaltung(datei(2026, IST, [{ leistungsdatum: "2026-03-02", ...buchung, kategorie: "edv", zahlungsdatum: null }]));
  }
});

/** 100 × 19 % = 19,00. 50 × 7 % = 3,50. Brutto 172,50. */
const ZWEI_SAETZE: Probe = {
  positionen: [{ preis: "100.00", netto: "100.00" }, { preis: "50.00", netto: "50.00", satz: "7", name: "Fachbuch" }],
  steuern: [{ netto: "100.00", steuer: "19.00" }, { netto: "50.00", steuer: "3.50", satz: "7" }],
  summen: { positionen: "150.00", netto: "150.00", steuer: "22.50", brutto: "172.50", zahlbar: "172.50" },
};

test("Zwei Steuersätze: je Satz ein Vorschlag, Vorsteuer 19,00 + 3,50 = 22,50", () => {
  const p = pruefe(ZWEI_SAETZE);
  assert.deepEqual(p.rechenfehler, []);
  assert.deepEqual(p.buchungsvorschlaege.map((b) => [b.buchung.steuerfall, b.buchung.netto, b.buchung.steuer]), [["inland-19", "100,00", "19,00"], ["inland-7", "50,00", "3,50"]]);
  assert.equal(p.vorsteuerVorschlagCent, 2250);
});

test("Steuer zu hoch: 61,65 statt 61,56, Unterschied 0,09, kein Vorschlag, höchstens 61,56 abziehbar", () => {
  const p = pruefe({ ...RABATT, steuern: [{ netto: "324.00", steuer: "61.65" }], summen: { ...RABATT.summen, steuer: "61.65", brutto: "385.65", zahlbar: "385.65" } });
  assert.equal(p.rechenfehler.length, 1);
  assert.equal(p.rechenfehler[0]?.unterschiedCent, 9);
  assert.match(p.rechenfehler[0]?.text ?? "", /höchstens 61,56 €.*§ 14c Abs\. 1/);
  assert.deepEqual([p.buchungsvorschlaege, p.vorsteuerVorschlagCent, p.fehlendeAngaben], [[], 0, []]);
});

test("Steuer zu niedrig: 61,50 statt 61,56, höchstens die ausgewiesene Steuer zählt", () => {
  const p = pruefe({ ...RABATT, steuern: [{ netto: "324.00", steuer: "61.50" }], summen: { ...RABATT.summen, steuer: "61.50", brutto: "385.50", zahlbar: "385.50" } });
  assert.match(p.rechenfehler[0]?.text ?? "", /höchstens 61,50 €/);
  assert.doesNotMatch(p.rechenfehler[0]?.text ?? "", /14c/);
});

test("Bild 385,56 und Daten 358,56: Unterschied 27,00, die Daten gelten, Vorschlag erst nach Klärung", () => {
  // 358,56 brutto: netto 301,31, 19 % = 57,2489 ≈ 57,25.
  const daten: Probe = { positionen: [{ preis: "301.31", netto: "301.31" }], steuern: [{ netto: "301.31", steuer: "57.25" }], summen: { positionen: "301.31", netto: "301.31", steuer: "57.25", brutto: "358.56", zahlbar: "358.56" } };
  const p = pruefe(daten, 38556);
  gesperrt(p, /Bild stehen 385,56 €, in den Daten 358,56 €, Unterschied 27,00 €.*Maßgeblich sind die Daten/);
  assert.deepEqual([p.buchungsvorschlaege, p.rechenfehler], [[], []]);
  assert.equal(pruefe(daten, 35856).vorsteuerVorschlagCent, 5725);
});

test("Zypern mit 19 % zyprischer Steuer, 200 + 38: keine Vorsteuer, Frage nach dem Steuerfall", () => {
  const p = pruefe({ positionen: [{ preis: "200.00", netto: "200.00" }], steuern: [{ netto: "200.00", steuer: "38.00" }], summen: { positionen: "200.00", netto: "200.00", steuer: "38.00", brutto: "238.00", zahlbar: "238.00" }, verkaeufer: { land: "CY", ort: "Limassol", ustId: "CY12345678X" } });
  assert.equal(p.vorsteuerVorschlagCent, 0);
  assert.equal(p.massstab.art, "ausland");
  gesperrt(p, /nicht in Deutschland \(CY\).*Welcher Steuerfall/, "vorsteuer");
  assert.deepEqual(p.buchungsvorschlaege.map((b) => [b.buchung.steuerfall, b.buchung.netto, b.buchung.steuer]), [["ohne-umsatzsteuer", "238,00", undefined]]);
  assert.ok(p.buchungsvorschlaege[0]?.moeglicheSteuerfaelle.includes("13b-eu-19"));
});

test("Versicherung 100 + 19 Versicherungsteuer: keine Vorsteuer, Ausgabe 119,00", () => {
  for (const f of [
    { ...EINFACH, notiz: "Enthält 19 % Versicherungsteuer" },
    { ...EINFACH, positionen: [{ preis: "100.00", netto: "100.00", name: "Betriebshaftpflichtversicherung" }] },
    { ...EINFACH, steuern: [{ netto: "100.00", steuer: "19.00", art: "AAE" }] },
  ]) {
    const p = pruefe(f);
    assert.equal(p.vorsteuerVorschlagCent, 0);
    assert.ok(p.fragen.some((x) => x.sperrt === "vorsteuer"));
    assert.deepEqual(p.buchungsvorschlaege.map((b) => [b.buchung.steuerfall, b.buchung.netto]), [["ohne-umsatzsteuer", "119,00"]]);
  }
});

/** Kleinbetrag, der nur Brutto und Steuersatz nennt */
function KLEIN(brutto: string): Probe {
  return { nummer: null, lieferung: null, kaeufer: { name: null, strasse: null, plz: null, ort: null }, verkaeufer: { ustId: null }, positionen: [{ preis: brutto, netto: brutto, name: "Druckerpapier" }], steuern: [{ netto: brutto, steuer: null }], summen: { brutto, zahlbar: brutto } };
}

test("Kleinbetrag 250,00: Der Steuersatz genügt, 250 × 19 / 119 = 39,92. Bei 250,01 gelten alle Pflichtangaben", () => {
  const p = pruefe(KLEIN("250.00"));
  assert.equal(p.massstab.art, "kleinbetrag");
  assert.deepEqual([p.fehlendeAngaben, p.rechenfehler], [[], []]);
  assert.equal(p.buchungsvorschlaege[0]?.buchung.brutto, "250,00");
  assert.equal(p.vorsteuerVorschlagCent, 3992);
  const drueber = pruefe(KLEIN("250.01"));
  assert.equal(drueber.massstab.art, "voll");
  assert.deepEqual(fehlt(drueber), ["BT-44", "BG-8", "BT-31 oder BT-32", "BT-1", "BT-72, BG-14 oder BG-26", "BT-117"]);
  assert.equal(drueber.vorsteuerVorschlagCent, 0);
});

test("PDF ohne Rechnungsdaten: Regeln zum Übergang, keine Entscheidung", () => {
  const f = (rechnungsdatum: string, leistungsdatum: string, bruttoCent?: number) => pruefeRechnungsformat({ rechnungsdatum, leistungsdatum, ...(bruttoCent === undefined ? {} : { bruttoCent }) });
  assert.match(f("2026-12-31", "2026-12-20").ergebnis, /möglich.*31\.12\.2026/);
  assert.match(f("2027-01-15", "2026-12-20").ergebnis, /Nach dem Gesetz endete.*31\.12\.2026.*Bundesfinanzministerium.*30\.06\.2027/);
  assert.match(f("2027-06-30", "2026-12-20").ergebnis, /Bundesfinanzministerium/);
  assert.match(f("2027-07-01", "2026-12-20").ergebnis, /vorbei/);
  const januar = f("2027-01-15", "2027-01-10");
  assert.match(januar.ergebnis, /2026 höchstens 800\.000,00 €/);
  assert.equal(januar.fragen.length, 1);
  assert.match(f("2028-01-01", "2027-12-31").ergebnis, /endete am 31\.12\.2027/);
  assert.match(f("2027-01-15", "2027-01-10", 25000).ergebnis, /immer Papier/);
  assert.doesNotMatch(f("2027-01-15", "2027-01-10", 25001).ergebnis, /immer Papier/);
  for (const e of [januar, f("2027-07-01", "2026-12-20")]) assert.match(e.hinweise.join(" "), /nicht automatisch ausgeschlossen.*keine Entscheidung/s);
  bricht(() => f("15.01.2027", "2027-01-10"), /JJJJ-MM-TT/);
});

test("Jede fehlende Pflichtangabe wird genannt und sperrt nur die Vorsteuer", () => {
  const gross: Probe = { positionen: [{ menge: "2", preis: "500.00", netto: "1000.00" }], steuern: [{ netto: "1000.00", steuer: "190.00" }], summen: { positionen: "1000.00", netto: "1000.00", steuer: "190.00", brutto: "1190.00", zahlbar: "1190.00" } };
  assert.deepEqual(pruefe(gross).fehlendeAngaben, []);
  const faelle: [Probe, string][] = [
    [{ verkaeufer: { name: null } }, "BT-27"], [{ verkaeufer: { strasse: null } }, "BG-5"], [{ verkaeufer: { plz: null } }, "BG-5"], [{ verkaeufer: { ort: " - " } }, "BG-5"],
    [{ kaeufer: { name: null } }, "BT-44"], [{ kaeufer: { ort: null } }, "BG-8"], [{ verkaeufer: { ustId: null } }, "BT-31 oder BT-32"],
    [{ verkaeufer: { ustId: "DE12345" } }, "BT-31 oder BT-32"], [{ verkaeufer: { ustId: null, steuernummer: "HRB 1234" } }, "BT-31 oder BT-32"],
    [{ nummer: null }, "BT-1"], [{ lieferung: null }, "BT-72, BG-14 oder BG-26"], [{ lieferung: null, notiz: "Leistungsdatum entspricht Rechnungsdatum" }, "BT-72, BG-14 oder BG-26"],
    [{ positionen: [{ menge: null, preis: "1000.00", netto: "1000.00" }] }, "BT-129 und BT-153"], [{ positionen: [{ menge: "2", preis: "500.00", netto: "1000.00", name: null }] }, "BT-129 und BT-153"],
  ];
  for (const [aenderung, feld] of faelle) {
    const p = pruefe({ ...gross, ...aenderung });
    assert.deepEqual(fehlt(p), [feld]);
    assert.deepEqual(p.rechenfehler, []);
    assert.equal(p.vorsteuerVorschlagCent, 0);
    assert.equal(p.buchungsvorschlaege[0]?.buchung.vorsteuerabzug, false);
  }
  for (const v of [{ ustId: null, steuernummer: "12/345/67890" }, { ustId: "DE/12/345/67890" }, { ustId: "DE 123 456 789" }]) assert.deepEqual(fehlt(pruefe({ ...gross, verkaeufer: v })), []);
  const ohneDatum = pruefe({ ...gross, datum: null });
  assert.deepEqual(fehlt(ohneDatum), ["BT-2"]);
  assert.deepEqual(ohneDatum.buchungsvorschlaege, []);
  const garKeins = pruefe({ ...gross, datum: null, lieferung: null });
  assert.equal(garKeins.jahr, null);
  assert.deepEqual(fehlt(garKeins), ["BT-2", "BT-72, BG-14 oder BG-26"]);
});

test("Zeitpunkt der Leistung: Zeitraum, je Position, nur Beginn, Widerspruch", () => {
  const datum = (p: Probe) => pruefe({ ...EINFACH, ...p }).buchungsvorschlaege[0];
  assert.equal(datum({ von: "2026-02-01", bis: "2026-02-28" })?.buchung.leistungsdatum, "2026-02-28");
  assert.equal(datum({ lieferung: null, positionen: [{ preis: "100.00", netto: "100.00", von: "2026-01-01", bis: "2026-01-31" }] })?.buchung.leistungsdatum, "2026-01-31");
  assert.ok(datum({ von: "2026-02-01" })?.nochOffen.includes("leistungsdatum"));
  for (const p of [{ von: "2026-02-28", bis: "2026-02-01" }, { von: "2026-02-01", bis: "2026-02-28", lieferung: "2026-03-01" }]) {
    gesperrt(pruefe({ ...EINFACH, ...p }), /widersprechen sich/, null);
    assert.ok(datum(p)?.nochOffen.includes("leistungsdatum"));
  }
});

test("Rechenfehler: jede Summe wird geprüft und sperrt den Vorschlag", () => {
  const s = EINFACH.summen;
  const faelle: [Probe, string[]][] = [
    [{ positionen: [{ menge: "2", preis: "60.00", netto: "100.00" }] }, ["BT-131"]],
    [{ summen: { ...s, positionen: "90.00" } }, ["BT-106", "BT-109"]],
    [{ summen: { ...s, nachlass: "5.00" } }, ["BT-107", "BT-109"]],
    [{ summen: { ...s, zuschlag: "5.00" } }, ["BT-108", "BT-109"]],
    [{ summen: { ...s, steuer: "18.00", brutto: "118.00", zahlbar: "118.00" } }, ["BT-110"]],
    [{ summen: { ...s, brutto: "120.00", zahlbar: "120.00" } }, ["BT-112"]],
    [{ summen: { ...s, zahlbar: "109.00" } }, ["BT-115"]],
    [{ steuern: [{ netto: "100.00", steuer: "7.00", satz: "7" }], summen: { ...s, steuer: "7.00", brutto: "107.00", zahlbar: "107.00" } }, ["BT-116", "BT-116"]],
    [{ steuern: [{ netto: "100.00", steuer: "19.00", satz: "0" }] }, ["BT-116", "BT-116", "BT-119", "BT-117"]],
    [{ steuern: [{ netto: "100.00", steuer: "19.00", satz: "-19" }] }, ["BT-116", "BT-116", "BT-119"]],
    [{ positionen: [{ preis: "100.00", netto: "100.00", kat: "E" }], steuern: [{ netto: "100.00", steuer: "19.00", kat: "E", grund: "steuerfrei" }] }, ["BT-117"]],
    [{ positionen: [{ preis: "100.005", netto: "100.005" }] }, ["BT-131", "BT-106", "BT-116"]], // zählt gerundet als 100,01
  ];
  for (const [aenderung, erwartet] of faelle) {
    const p = pruefe({ ...EINFACH, ...aenderung });
    assert.deepEqual(felder(p), erwartet, JSON.stringify(aenderung));
    assert.deepEqual([p.buchungsvorschlaege, p.vorsteuerVorschlagCent], [[], 0]);
  }
});

test("Gerundeter Einzelpreis ist nur ein Hinweis: 3 × 33,33 = 99,99 statt 100,00", () => {
  const p = pruefe({ ...EINFACH, positionen: [{ menge: "3", preis: "33.33", netto: "100.00" }] });
  assert.deepEqual(p.rechenfehler, []);
  assert.match(p.hinweise.join(" "), /weicht um 1 Cent/);
  assert.equal(p.vorsteuerVorschlagCent, 1900);
});

test("Gerundeter Einzelpreis bei großer Menge: 1000 × 0,12 = 120,00 statt 123,00 ist ein Rechenfehler mit Erklärung", () => {
  const p = pruefe({ positionen: [{ menge: "1000", preis: "0.12", netto: "123.00" }], steuern: [{ netto: "123.00", steuer: "23.37" }], summen: { positionen: "123.00", netto: "123.00", steuer: "23.37", brutto: "146.37", zahlbar: "146.37" } });
  assert.deepEqual(p.rechenfehler.map((f) => [f.feld, f.unterschiedCent]), [["BT-131", 300]]);
  assert.match(p.rechenfehler[0]?.text ?? "", /Einzelpreis gerundet/);
});

test("Zuschlag: 100 + 5,90 Versand = 105,90, 19 % = 20,121 ≈ 20,12", () => {
  const p = pruefe({ ...EINFACH, zuab: [{ zuschlag: true, betrag: "5.90", grund: "Versand" }], steuern: [{ netto: "105.90", steuer: "20.12" }], summen: { positionen: "100.00", zuschlag: "5.90", netto: "105.90", steuer: "20.12", brutto: "126.02", zahlbar: "126.02" } });
  assert.deepEqual(p.rechenfehler, []);
  assert.equal(p.vorsteuerVorschlagCent, 2012);
});

/** Ohne Steuer, 100,00 € */
const ohne = (kat: string, land: string, rest: Probe = {}): Probe => ({ positionen: [{ preis: "100.00", netto: "100.00", kat, satz: "0" }], steuern: [{ netto: "100.00", steuer: "0.00", kat, satz: "0", grund: "Reverse charge" }], summen: { positionen: "100.00", netto: "100.00", steuer: "0.00", brutto: "100.00", zahlbar: "100.00" }, ...rest, verkaeufer: { land, ustId: land === "DE" ? "DE123456789" : null, ...rest.verkaeufer } });

test("Ohne deutsche Steuer: Das Programm nennt mögliche Steuerfälle und entscheidet nicht", () => {
  const faelle = (p: Probe) => pruefe(p).buchungsvorschlaege.map((b) => b.moeglicheSteuerfaelle);
  assert.deepEqual(faelle(ohne("AE", "IE")), [["13b-eu-19", "13b-eu-7"]]);
  assert.deepEqual(faelle(ohne("AE", "US")), [["13b-drittland-19", "13b-drittland-7"]]);
  assert.deepEqual(faelle(ohne("K", "FR")), [["eu-erwerb-19", "eu-erwerb-7"]]);
  assert.deepEqual(faelle(ohne("E", "DE")), [["ohne-umsatzsteuer"]]);
  assert.equal(faelle(ohne("O", "US"))[0]?.length, 3);
  assert.equal(pruefe(ohne("AE", "IE")).buchungsvorschlaege[0]?.buchung.steuerfall, undefined);
  gesperrt(pruefe(ohne("AE", "DE")), /nicht erkennbar im Ausland/);
  assert.deepEqual(pruefe(ohne("AE", "DE")).fehlendeAngaben, []);
  assert.deepEqual(fehlt(pruefe({ ...ohne("AE", "DE"), steuern: [{ netto: "100.00", steuer: "0.00", kat: "AE", satz: "0", grund: "siehe Vertrag" }] })), ["BT-120"]);
  gesperrt(pruefe(ohne("K", "US")), /nicht erkennbar in der EU/);
  gesperrt(pruefe(ohne("L", "ES")), /keine deutsche Umsatzsteuer/);
  gesperrt(pruefe(ohne("XX", "DE")), /Steuerkategorie ist unbekannt/);
});

test("Kleinunternehmer: andere Pflichtangaben, und ausgewiesene Steuer zählt nicht", () => {
  const gross = ohne("E", "DE", { nummer: null, lieferung: null, notiz: "Kein Steuerausweis nach § 19 UStG", positionen: [{ preis: "500.00", netto: "500.00", kat: "E", satz: "0" }], steuern: [{ netto: "500.00", steuer: "0.00", kat: "E", satz: "0" }], summen: { positionen: "500.00", netto: "500.00", steuer: "0.00", brutto: "500.00", zahlbar: "500.00" } });
  const p = pruefe(gross);
  assert.equal(p.massstab.art, "kleinunternehmer");
  assert.deepEqual(p.fehlendeAngaben, []);
  assert.deepEqual(p.buchungsvorschlaege.map((b) => [b.buchung.steuerfall, b.buchung.netto]), [["ohne-umsatzsteuer", "500,00"]]);
  const mitSteuer = pruefe({ ...EINFACH, notiz: "Als Kleinunternehmer nach § 19 UStG" });
  gesperrt(mitSteuer, /§ 14c Abs\. 2/, "vorsteuer");
  assert.equal(mitSteuer.vorsteuerVorschlagCent, 0);
});

test("Gutschriften, Korrekturen, Anzahlungen", () => {
  const rueck = pruefe({ ...EINFACH, art: "381" });
  assert.deepEqual([rueck.buchungsvorschlaege[0]?.buchung.netto, rueck.buchungsvorschlaege[0]?.buchung.steuer, rueck.buchungsvorschlaege[0]?.buchung.korrektur], ["-100,00", "-19,00", true]);
  assert.equal(rueck.vorsteuerVorschlagCent, -1900);
  assert.ok(rueck.buchungsvorschlaege[0]?.nochOffen.includes("leistungsdatum"));
  const negativ: Probe = { positionen: [{ menge: "-1", preis: "100.00", netto: "-100.00" }], steuern: [{ netto: "-100.00", steuer: "-19.00" }], summen: { positionen: "-100.00", netto: "-100.00", steuer: "-19.00", brutto: "-119.00", zahlbar: "-119.00" } };
  assert.equal(pruefe(negativ).vorsteuerVorschlagCent, -1900);
  gesperrt(pruefe({ ...negativ, art: "381" }), /negativem Betrag/);
  gesperrt(pruefe({ ...EINFACH, art: "384" }), /berichtigte Rechnung/);
  gesperrt(pruefe({ ...EINFACH, art: "389" }), /für dich eine Einnahme/);
  gesperrt(pruefe({ ...EINFACH, art: "999" }), /Art der Rechnung/);
  const anzahlung = pruefe({ ...EINFACH, art: "386", lieferung: null });
  assert.deepEqual(anzahlung.fehlendeAngaben, []);
  gesperrt(anzahlung, /schon bezahlt/, null);
  // Schlussrechnung: brutto 119,00, davon 50,00 angezahlt, zu zahlen 69,00
  gesperrt(pruefe({ ...EINFACH, summen: { ...EINFACH.summen, bezahlt: "50.00", zahlbar: "69.00" } }), /50,00 € schon bezahlt/);
  gesperrt(pruefe({ ...EINFACH, notiz: "Schlussrechnung zum Projekt" }), /Schlussrechnung/);
  const sofort = pruefe({ ...EINFACH, summen: { ...EINFACH.summen, bezahlt: "119.00", zahlbar: "0.00" } });
  gesperrt(sofort, /119,00 € schon bezahlt/, null);
  assert.equal(sofort.vorsteuerVorschlagCent, 1900);
  gesperrt(pruefe({ ...EINFACH, frueher: "A-1", summen: { ...EINFACH.summen, bezahlt: "119.00", zahlbar: "0.00" } }), /schon bezahlt/);
});

test("Fremdwährung, Profil, Jahr, Steuersatz, Steuervertreter, fehlendes Land", () => {
  gesperrt(pruefe({ ...EINFACH, waehrung: "USD" }), /Monatskurs/);
  for (const profil of ["urn:factur-x.eu:1p0:minimum", "urn:factur-x.eu:1p0:basicwl"]) gesperrt(pruefeRechnung(cii({ ...EINFACH, profil })), /MINIMUM oder BASIC WL/);
  const alt = pruefe({ ...EINFACH, datum: "2020-03-05", lieferung: "2020-03-02" });
  gesperrt(alt, /keine Regeln/);
  assert.equal(alt.massstab.art, "keiner");
  gesperrt(pruefe({ ...EINFACH, positionen: [{ preis: "100.00", netto: "100.00", satz: "7.8" }], steuern: [{ netto: "100.00", steuer: "7.80", satz: "7.8" }], summen: { ...EINFACH.summen, steuer: "7.80", brutto: "107.80", zahlbar: "107.80" } }), /§ 24 UStG/);
  gesperrt(pruefe({ ...EINFACH, vertreter: "Vertretung (erfunden)" }), /vertreten/, "vorsteuer");
  gesperrt(pruefe({ ...EINFACH, verkaeufer: { land: null } }), /in welchem Land/, "vorsteuer");
  gesperrt(pruefe({ ...EINFACH, verkaeufer: { ustId: "ATU12345678" } }), /keine deutsche USt-IdNr/, "vorsteuer");
  // Ausländische Firma mit deutscher USt-IdNr.: Die deutschen Angaben sind geprüft, die Frage bleibt.
  const lux = pruefe({ ...EINFACH, verkaeufer: { land: "LU" } });
  assert.equal(lux.massstab.art, "kleinbetrag");
  assert.equal(lux.vorsteuerVorschlagCent, 0);
  assert.ok(lux.buchungsvorschlaege[0]?.moeglicheSteuerfaelle.includes("inland-19"));
});

test("Nie „ungültig“ oder „Vorsteuer verloren“", () => {
  const texte = JSON.stringify([pruefe({ ...EINFACH, verkaeufer: { ustId: null, land: "CY" }, summen: { ...EINFACH.summen, brutto: "1000.00" } }), pruefeRechnungsformat({ rechnungsdatum: "2028-02-01", leistungsdatum: "2027-01-10" })]);
  assert.doesNotMatch(texte, /ungültig|verloren/i);
});

test("Wissen: Sätze stimmen mit der Umsatzsteuer überein, Werte sind belegt", () => {
  for (const jahr of unterstuetzteJahre("rechnung")) {
    const r = wissensdateien.find((d) => d.thema === "rechnung" && d.jahr === jahr)?.werte;
    const u = wissensdateien.find((d) => d.thema === "umsatzsteuer" && d.jahr === jahr)?.werte;
    for (const name of ["steuersatzRegel", "steuersatzErmaessigt"]) if (u?.[name]) assert.equal(r?.[name]?.wert, u[name].wert);
    assert.equal(r?.["kleinbetragBrutto"]?.wert, 25000);
  }
});
