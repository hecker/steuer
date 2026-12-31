import assert from "node:assert/strict";
import { test } from "node:test";
import { pruefeRechnung, pruefeRechnungsformat } from "../src/index.ts";
import { IST, ausgabe, kz, ustva } from "./hilfe.ts";
import { EINFACH, type Probe, cii, fehlt, felder, gesperrt, pruefe } from "./rechnunghilfe.ts";

/** 1.000,00 € zu 19 %: Steuer 190,00, brutto 1.190,00 */
const S = { positionen: "1000.00", netto: "1000.00", steuer: "190.00", brutto: "1190.00", zahlbar: "1190.00" };
const GROSS: Probe = { positionen: [{ preis: "1000.00", netto: "1000.00" }], steuern: [{ netto: "1000.00", steuer: "190.00" }], summen: S };
const NEGATIV: Probe = {
  positionen: [{ menge: "-1", preis: "1000.00", netto: "-1000.00" }], steuern: [{ netto: "-1000.00", steuer: "-190.00" }],
  summen: { positionen: "-1000.00", netto: "-1000.00", steuer: "-190.00", brutto: "-1190.00", zahlbar: "-1190.00" },
};

test("Gutschrift mit fehlender Angabe: Die Vorsteuer aus dem Einkauf sinkt trotzdem, 190,00 − 190,00 = 0,00", () => {
  const luecken: Probe[] = [{}, { lieferung: null }, { kaeufer: { strasse: null } }, { nummer: null }, { verkaeufer: { ustId: null } }];
  for (const luecke of luecken) for (const gutschrift of [{ ...GROSS, art: "381" }, NEGATIV]) {
    const p = pruefe({ ...gutschrift, ...luecke });
    assert.equal(p.vorsteuerVorschlagCent, -19000);
    gesperrt(p, /ursprünglichen Rechnung Vorsteuer abgezogen/, null);
    const [v] = p.buchungsvorschlaege;
    assert.equal(v?.buchung.vorsteuerabzug, undefined);
    assert.deepEqual(v?.nochOffen, ["steuerfall", "kategorie", "zahlungsdatum", "leistungsdatum", "rechnungBezahlt", "vorsteuerabzug"]);
    assert.doesNotMatch(p.hinweise.join(" "), /keinen Vorschlag mit Vorsteuer/);
    // Einkauf am 02.03., Nachlass am 20.03., Geld zurück am 25.03.2026
    for (const rechnungBezahlt of [true, false]) {
      const meldung = ustva("2026-Q1", IST, [
        ausgabe("inland-19", "2026-03-02", { netto: "1000,00", steuer: "190,00" }),
        { ...v?.buchung, kategorie: "uebrige", rechnungsdatum: "2026-03-20", leistungsdatum: "2026-03-20", zahlungsdatum: "2026-03-25", rechnungBezahlt },
      ]);
      assert.equal(kz(meldung)["66"] ?? "0,00", "0,00");
    }
  }
});

test("Gutschrift, bei der unklar ist, ob es deutsche Umsatzsteuer war: Frage statt Vorschlag", () => {
  for (const land of [null, "FR", "US"]) for (const gutschrift of [{ ...GROSS, art: "381" }, NEGATIV]) {
    const p = pruefe({ ...gutschrift, verkaeufer: { land } });
    gesperrt(p, /genauso wie die ursprüngliche Rechnung/);
    assert.deepEqual([p.buchungsvorschlaege, p.vorsteuerVorschlagCent], [[], 0]);
  }
});

test("Fehlende Summe verdeckt keinen Widerspruch: 1.000,00 + 190,00 sind nicht 1.000,00", () => {
  const p = pruefe({ ...GROSS, summen: { ...S, steuer: null, brutto: "1000.00", zahlbar: "1000.00" } });
  assert.deepEqual([felder(p), p.rechenfehler[0]?.unterschiedCent], [["BT-112"], 19000]);
  assert.deepEqual([p.buchungsvorschlaege, p.vorsteuerVorschlagCent], [[], 0]);
  // Brutto 119,00 ist kein Kleinbetrag mit 190,00 Vorsteuer: Es fehlen 1.071,00.
  const klein = pruefe({ ...GROSS, summen: { brutto: "119.00", zahlbar: "119.00" } });
  assert.deepEqual([felder(klein), klein.rechenfehler[0]?.unterschiedCent, klein.vorsteuerVorschlagCent], [["BT-112"], 107100, 0]);
  // Ohne Brutto zählt der Zahlbetrag als Gegenprobe.
  assert.deepEqual(felder(pruefe({ ...GROSS, summen: { ...S, brutto: null, zahlbar: "1000.00" } })), ["BT-115"]);
});

test("Fehlt ein Betrag und passt sonst alles, wird gefragt statt Vorsteuer vorgeschlagen", () => {
  for (const feld of ["positionen", "netto", "steuer", "brutto", "zahlbar"]) for (const art of ["380", "381"]) {
    const p = pruefe({ ...GROSS, art, summen: { ...S, [feld]: null } });
    assert.deepEqual(p.rechenfehler, []);
    gesperrt(p, /In den Daten fehlt: .*\(BT-\d+\)/);
    assert.deepEqual([p.buchungsvorschlaege, p.vorsteuerVorschlagCent], [[], 0]);
  }
  gesperrt(pruefe({ ...GROSS, positionen: [{ preis: "1000.00", netto: null }] }), /Betrag einer Position \(BT-131\)/);
  // Ohne Steuer darf die Summe der Steuer fehlen, das Feld ist in der Norm freiwillig.
  const frei = pruefe({ positionen: [{ preis: "100.00", netto: "100.00", kat: "E", satz: "0" }], steuern: [{ netto: "100.00", steuer: "0.00", kat: "E", satz: "0", grund: "steuerfrei" }], summen: { positionen: "100.00", netto: "100.00", brutto: "100.00", zahlbar: "100.00" } });
  assert.equal(frei.buchungsvorschlaege.length, 1);
});

test("Schlussrechnung, die ganz vorausbezahlt ist: kein Vorschlag bis zur Antwort", () => {
  const bezahlt = { ...S, bezahlt: "1190.00", zahlbar: "0.00" };
  for (const notiz of ["Schlussrechnung. Abzüglich Anzahlungsrechnung AR-1 vom 05.01.2026", "Endrechnung", "Schluß-Rechnung", "Abzüglich Abschlagsrechnung 1"]) {
    const p = pruefe({ ...GROSS, notiz, summen: bezahlt });
    gesperrt(p, /Anzahlungsrechnungen/);
    assert.deepEqual([p.buchungsvorschlaege, p.vorsteuerVorschlagCent], [[], 0]);
  }
  for (const art of ["876", "877"]) assert.equal(pruefe({ ...GROSS, art, summen: bezahlt }).vorsteuerVorschlagCent, 0);
  gesperrt(pruefe({ ...GROSS, notiz: "Abzüglich Anzahlungsrechnung AR-1" }), /Anzahlung/);
  // Gleich an der Kasse oder online bezahlt: keine Anzahlung, 190,00 bleiben.
  assert.equal(pruefe({ ...GROSS, notiz: "Bezahlt mit Karte", summen: bezahlt }).vorsteuerVorschlagCent, 19000);
  const erweitert = cii({ ...GROSS, summen: bezahlt }).replace("</ram:ApplicableHeaderTradeSettlement>", "<ram:SpecifiedAdvancePayment><ram:PaidAmount>1190.00</ram:PaidAmount></ram:SpecifiedAdvancePayment></ram:ApplicableHeaderTradeSettlement>");
  assert.equal(pruefeRechnung(erweitert).vorsteuerVorschlagCent, 0);
});

test("Überschriften und reine Infozeilen brauchen keine Menge, Einzelzeilen schon", () => {
  const mit = (detail: string | null) => pruefeRechnung(cii({ ...GROSS, positionen: [
    { menge: null, netto: "1000.00", name: "Bauabschnitt 1", zeilenart: "GROUP" }, { menge: null, netto: null, name: "Hinweis", zeilenart: "INFORMATION" },
    { menge: detail, preis: "1000.00", netto: "1000.00", zeilenart: "DETAIL" },
  ] }));
  const gut = mit("1");
  assert.deepEqual([gut.fehlendeAngaben, gut.vorsteuerVorschlagCent], [[], 19000]);
  assert.deepEqual(fehlt(mit(null)), ["BT-129 und BT-153"]);
  assert.deepEqual(fehlt(pruefeRechnung(cii({ ...GROSS, positionen: [{ menge: null, netto: "1000.00", zeilenart: "GROUP" }] }))), ["BT-129 und BT-153"]);
});

test("Liefertag je Position (Erweiterungsfeld): nicht „fehlt“, aber eine Frage und keine Vorsteuer", () => {
  const je = (...tage: (string | undefined)[]): Probe => ({
    ...GROSS, lieferung: null, positionen: tage.map((lieferung) => ({ preis: "500.00", netto: "500.00", ...(lieferung ? { lieferung } : {}) })),
  });
  const p = pruefe(je("2026-02-10", "2026-02-20"));
  assert.deepEqual([p.fehlendeAngaben, p.rechenfehler], [[], []]);
  assert.deepEqual(p.rechnung.leistung, { von: "2026-02-10", bis: "2026-02-20" });
  gesperrt(p, /Tag der Lieferung steht nur bei den Positionen.*unklar/, "vorsteuer");
  assert.equal(p.vorsteuerVorschlagCent, 0);
  assert.deepEqual([p.buchungsvorschlaege[0]?.buchung.steuerfall, p.buchungsvorschlaege[0]?.buchung.vorsteuerabzug, p.buchungsvorschlaege[0]?.buchung.leistungsdatum], ["inland-19", false, "2026-02-20"]);
  assert.deepEqual(fehlt(pruefe(je("2026-02-10", undefined))), ["BT-72, BG-14 oder BG-26"]);
  assert.equal(pruefe({ ...GROSS, positionen: [{ preis: "1000.00", netto: "1000.00", lieferung: "2026-03-02" }] }).vorsteuerVorschlagCent, 19000);
});

test("Zeitraum braucht Beginn und Ende (UStAE 14.5 Abs. 16)", () => {
  for (const p of [{ bis: "2026-02-28" }, { von: "2026-02-01" }]) {
    assert.deepEqual(fehlt(pruefe({ ...GROSS, ...p })), ["BG-14 oder BG-26"]);
    assert.equal(pruefe({ ...GROSS, ...p }).vorsteuerVorschlagCent, 0);
  }
  // Der Liefertag ergänzt, was fehlt.
  assert.deepEqual(pruefe({ ...GROSS, bis: "2026-02-28", lieferung: "2026-02-28" }).fehlendeAngaben, []);
  assert.deepEqual(fehlt(pruefe({ ...GROSS, lieferung: null, positionen: [{ preis: "500.00", netto: "500.00", von: "2026-01-01", bis: "2026-01-31" }, { preis: "500.00", netto: "500.00", bis: "2026-02-28" }] })), ["BG-14 oder BG-26"]);
});

test("Fehlt der Zeitpunkt der Leistung, nennt das Programm die Ausnahmen", () => {
  assert.match(pruefe({ ...GROSS, lieferung: null }).hinweise.join(" "), /Dauerrechnungen.*14\.5 Abs\. 17.*15\.2a Abs\. 1a Satz 8/);
  assert.doesNotMatch(pruefe(GROSS).hinweise.join(" "), /Dauerrechnungen/);
});

test("Das Programm sagt, welche Pflichtangaben es nicht prüft", () => {
  const { massstab } = pruefe(GROSS);
  assert.doesNotMatch(massstab.text, /allen Pflichtangaben/);
  assert.match(massstab.text, /Nicht geprüft.*Dreiecksgeschäft.*Aufbewahrung.*Nachlässe/);
});

test("Differenzbesteuerung und Reisen: Die vorgeschriebene Angabe fehlt oder steht da (§ 14a Abs. 6 UStG)", () => {
  const frei = (grund: string): Probe => ({
    positionen: [{ preis: "500.00", netto: "500.00", kat: "E", satz: "0", name: "Kamera" }], steuern: [{ netto: "500.00", steuer: "0.00", kat: "E", satz: "0", grund }],
    summen: { positionen: "500.00", netto: "500.00", steuer: "0.00", brutto: "500.00", zahlbar: "500.00" },
  });
  for (const grund of ["Differenzbesteuerung § 25a UStG", "nach § 25a UStG", "Margenbesteuerung nach § 25 UStG"]) assert.deepEqual(fehlt(pruefe(frei(grund))), ["BT-120"], grund);
  for (const grund of ["Differenzbesteuerung: Gebrauchtgegenstände/Sonderregelung", "§ 25a UStG, Kunstgegenstände / Sonderregelung", "Sonderregelung für Reisebüros, § 25 UStG", "§ 4 Nr. 11 UStG", "§ 25b UStG"]) assert.deepEqual(fehlt(pruefe(frei(grund))), [], grund);
  gesperrt(pruefe({ ...GROSS, notiz: "Differenzbesteuerung nach § 25a UStG" }), /Differenzbesteuerung/, "vorsteuer");
});

test("Frankreich, 1.000,00 mit § 13b und 100,00 mit 20 % Steuer: zwei Vorschläge, 1.000,00 und 120,00", () => {
  const p = pruefe({
    verkaeufer: { land: "FR", ustId: "FR12345678901" }, positionen: [{ preis: "1000.00", netto: "1000.00", kat: "AE", satz: "0" }, { preis: "100.00", netto: "100.00", satz: "20" }],
    steuern: [{ netto: "1000.00", steuer: "0.00", kat: "AE", satz: "0", grund: "Reverse charge" }, { netto: "100.00", steuer: "20.00", satz: "20" }],
    summen: { positionen: "1100.00", netto: "1100.00", steuer: "20.00", brutto: "1120.00", zahlbar: "1120.00" },
  });
  assert.deepEqual(p.buchungsvorschlaege.map((b) => [b.buchung.netto, b.buchung.steuerfall]), [["1000,00", undefined], ["120,00", "ohne-umsatzsteuer"]]);
  assert.deepEqual(p.buchungsvorschlaege[0]?.moeglicheSteuerfaelle, ["13b-eu-19", "13b-eu-7"]);
  assert.equal(p.vorsteuerVorschlagCent, 0);
});

test("Rechenfehler: oben und unten steht derselbe Rat", () => {
  // 7 × 14,29 = 100,03 statt 100,00: 3 Cent aus dem gerundeten Einzelpreis
  const p = pruefe({ ...EINFACH, positionen: [{ menge: "7", preis: "14.29", netto: "100.00" }] });
  assert.deepEqual(p.rechenfehler.map((f) => [f.feld, f.unterschiedCent]), [["BT-131", 3]]);
  assert.match(p.rechenfehler[0]?.text ?? "", /nur der Einzelpreis gerundet/);
  assert.match(p.hinweise.join(" "), /Lass sie dir vom Aussteller erklären.*Stimmt die Rechnung wirklich nicht/);
  assert.equal(p.vorsteuerVorschlagCent, 0);
});

test("Profil MINIMUM kennt keine Vorauszahlung: kein Rechenfehler beim Zahlbetrag, aber auch kein Vorschlag", () => {
  const p = (profil: string) => pruefeRechnung(cii({ steuern: [], profil, summen: { netto: "100.00", steuer: "19.00", brutto: "119.00", zahlbar: "50.00" } }));
  assert.deepEqual(felder(p("urn:factur-x.eu:1p0:minimum")), []);
  assert.deepEqual(p("urn:factur-x.eu:1p0:minimum").buchungsvorschlaege, []);
  assert.deepEqual(felder(p("urn:cen.eu:en16931:2017")), ["BT-115"]);
});

test("Weitere XML-Anhänge neben den Rechnungsdaten werden genannt", () => {
  assert.match(pruefeRechnung(cii(EINFACH), { weitereXmlAnhaenge: 1 }).hinweise.join(" "), /noch eine XML-Datei/);
  assert.doesNotMatch(pruefeRechnung(cii(EINFACH)).hinweise.join(" "), /noch eine XML-Datei/);
});

test("Einfache PDF: Zustimmung, und Leistungen ab 2028 brechen nicht ab", () => {
  const f = (rechnungsdatum: string, leistungsdatum: string, bruttoCent?: number) => pruefeRechnungsformat({ rechnungsdatum, leistungsdatum, ...(bruttoCent === undefined ? {} : { bruttoCent }) });
  assert.match(f("2026-12-31", "2026-12-20").hinweise.join(" "), /Zustimmung des Empfängers/);
  assert.match(f("2028-02-01", "2028-01-10", 25000).ergebnis, /kennt das Programm noch keine Regeln.*250,00 €/);
  assert.match(f("2028-02-01", "2028-01-10", 25001).ergebnis, /31\.12\.2027.*E-Rechnung nötig/);
});

test("20.000 verschiedene Steuersätze sind in wenigen Sekunden geprüft", () => {
  const saetze = Array.from({ length: 20_000 }, (_, i) => `${1 + (i % 50)}.${String(i).padStart(5, "0")}`);
  const xml = cii({ positionen: [{ preis: "1.00", netto: "1.00" }], steuern: saetze.map((satz) => ({ netto: "1.00", steuer: "0.19", satz })), summen: { netto: "1.00", brutto: "1.00" } });
  const start = performance.now();
  assert.equal(pruefeRechnung(xml).vorsteuerVorschlagCent, 0);
  assert.ok(performance.now() - start < 5000);
});
