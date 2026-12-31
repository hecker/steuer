import assert from "node:assert/strict";
import { test } from "node:test";
import { leseBuchhaltung, pruefeRechnung, pruefeRechnungsformat } from "../src/index.ts";
import { IST, KLEIN, ausgabe, bricht, datei, euer, kz, ustva } from "./hilfe.ts";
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
      const meldung = ustva("2026-Q1", { ...IST, umsatzsteuerSeit: "immer" }, [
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

/** Vorsteuer aus GROSS mit diesem Text: 190,00 oder nichts */
const mitNotiz = (notiz: string, summen: Probe["summen"] = S) => pruefe({ ...GROSS, notiz, summen: summen ?? S });

test("Anzahlung nur im Freitext: kein Vorschlag bis zur Antwort", () => {
  for (const notiz of [
    "Abzüglich Anzahlung 500 EUR vom 01.02.2026", "Abzgl. Anzahlung 500,00 €", "Abzüglich Ihrer Anzahlung vom 1.2.2026 (AR-1)", "Vielen Dank für den Auftrag. abzgl. geleisteter Anzahlung",
    "Unter Berücksichtigung Ihrer Vorauszahlung von 500 EUR", "Ihre Anzahlung von 500 EUR wurde verrechnet.", "Anzahlung 500,00 EUR dankend erhalten", "./. Akonto 500,00 EUR", "Anzahlung: 500,00 EUR, Rest: 690,00 EUR",
    "Der Restbetrag nach Abzug der Anzahlung ist in 14 Tagen fällig.", "Rechnungsbetrag abzüglich Ihrer Anzahlung zahlbar bei Erhalt", "Ohne Abzug der Anzahlung von 500 EUR", "Abzüglich Vorschuss 500 EUR", "Abzüglich geleisteter Abschläge",
    "Akontorechnung", "A-conto-Rechnung Nr. 2", "Vorschussrechnung", "Akonto-Rechnung zum Projekt Nord", "Abschlagsrechnung A 9", "#ADU#Dezember 2025 Abschlagsrechnung A 9", "1. Abschlagsrechnung", "Bau-Abschlags-Rechnung",
    "Schlussrechnung zum Auftrag 7, zahlbar bei Erhalt, es gelten unsere AGB", "Diese Rechnung ist die Schlussrechnung", "Dies ist keine Schlussrechnung, sondern eine Abschlagsrechnung", "Mit dieser Schlussrechnung rechnen wir ab",
    "Bei Teilrechnungen gilt der Zahlungsplan. Abzüglich Anzahlung 500 EUR", "Sie haben bereits 500 EUR angezahlt", "abzügl. Abschlagszahlungen lt. Aufstellung", "Schlussabrechnung Bauvorhaben Nord",
    "Folgende Abschlagsrechnungen wurden gestellt: AR-1, AR-2", "Restzahlung nach Anzahlung", "Ihre Anzahlung wird mit dieser Rechnung verrechnet",
    "Abzüglich 1. Abschlag 500 EUR", "Abzüglich 1. Abschlag 500 EUR vom 01.02.2026", "./. 1. Abschlag 500,00 EUR", "Abschlag vom 01.02.2026 500 EUR", "1. Abschlag 500,00 EUR bezahlt am 01.02.2026", "Abschlag 1 und 2 sind verrechnet", "1. und 2. Abschlag erhalten", "Abschlag für März 500 EUR", "Abschlag für Rohbau 500,00 EUR", "Abschlag auf die Bauleistung 500 EUR",
    // Klingt nach Rabatt, kann aber eine Anzahlung sein. Lieber eine Frage zu viel.
    "Abschlag für Mängelbeseitigung vom 01.02.2026 500 EUR erhalten", "Abzüglich Abschlag für Mängelbeseitigung 500,00 EUR", "Abschlag bei Vorkasse erhalten 500 EUR", "Der gewährte Abschlag vom 01.02.2026 über 500 EUR ist verrechnet", "Abzüglich bezahlter Bonrechnung 500 EUR",
    "Anzahlungsbetrag 500 EUR", "abzgl. Vorauszahlungsbetrag", "Vorschusszahlung 500 EUR erhalten", "Abzüglich Kostenvorschuss", "Vorabzahlung 500 EUR", "Abzüglich bereits gezahlter 500 EUR", "30 % Anzahlung", "Abzüglich An-\nzahlung 500 EUR",
  ]) {
    for (const summen of [S, { ...S, bezahlt: "1190.00", zahlbar: "0.00" }]) {
      const p = mitNotiz(notiz, summen);
      gesperrt(p, /Anzahlung/);
      assert.deepEqual([p.buchungsvorschlaege, p.vorsteuerVorschlagCent], [[], 0], notiz);
    }
    assert.equal(pruefe({ ...GROSS, bedingungen: notiz }).vorsteuerVorschlagCent, 0, notiz);
  }
  for (const name of ["Abzüglich Anzahlung 500 EUR vom 01.02.2026", "abzgl. Akontorechnung AR-1", "Schlussrechnung Umbau", "Abschlagsrechnung 3 Rohbau", "Bereits geleistete Anzahlung", "Anzahlung 500 EUR vom 01.02.2026", "Anzahlung Website 30 %", "Abschlag 2", "2. Abschlag Rohbau", "abzgl. 1. Abschlag 500 EUR"]) {
    assert.equal(pruefe({ ...GROSS, positionen: [{ preis: "1000.00", netto: "1000.00" }, { preis: "0.00", netto: "0.00", name }] }).vorsteuerVorschlagCent, 0, name);
  }
});

test("Eine Anzahlungsrechnung heißt selbst so. Nur ein Abzug früherer Anzahlungen sperrt sie", () => {
  for (const art of ["386", "875"]) {
    assert.equal(pruefe({ ...GROSS, art, notiz: "1. Abschlagsrechnung, Anzahlung 1.190,00 EUR" }).vorsteuerVorschlagCent, 19000);
    assert.equal(pruefe({ ...GROSS, art, notiz: "2. Abschlagsrechnung, abzüglich Abschlagsrechnung 1 über 500 EUR" }).vorsteuerVorschlagCent, 0);
  }
});

test("Sätze aus AGB und Artikelnamen sperren nicht, eine Regel führt höchstens zu einer Frage", () => {
  const offen = (notiz: string) => mitNotiz(notiz).fragen.map((f) => f.sperrt);
  for (const notiz of [
    "Bei Teilrechnungen gilt der Zahlungsplan", "Abschlagsrechnungen sind innerhalb von 14 Tagen zahlbar", "Nach Erhalt der Schlussrechnung ist der Betrag in 14 Tagen fällig", "Wir können jederzeit Abschlagsrechnungen stellen", "Anzahlungsrechnungen und Schlussrechnungen erhalten Sie per E-Mail", "Zahlung ohne Abzug, Teilzahlungen sind nicht zulässig",
    "Anzahlungen werden mit der Schlussrechnung verrechnet", "Bei Rücktritt erstatten wir den Preis abzüglich der Anzahlung",
  ]) {
    assert.equal(mitNotiz(notiz).vorsteuerVorschlagCent, 19000, notiz);
    assert.deepEqual(offen(notiz), [null], notiz);
  }
  for (const notiz of [
    "Dies ist keine Schlussrechnung", "Es ist keine Anzahlung nötig", "Abzüglich 2 % Skonto, keine Anzahlung nötig", "Teilzahlung möglich", "Teilzahlung in 3 Raten zu 400 EUR möglich", "Teillieferung", "Zahlbar ohne Abzug in 14 Tagen",
    "Abschlagszahlungen nach § 632a BGB", "Bei Aufträgen über 5.000 EUR bitten wir um eine Anzahlung von 30 %", "Wir liefern nach Eingang der Anzahlung", "Abzüglich 5 % Abschlag",
    "Abschlag von 5 % bei Abholung", "Abzüglich Abschlag von 3 % für Selbstabholer", "Preis ohne Abschlag", "Ein Abschlag ist bei Sonderanfertigungen nicht möglich", "Ab einem Auftragswert von 5.000 EUR berechnen wir 50 % Anzahlung.",
    "Zahlung per Vorkasse, Betrag dankend erhalten",
  ]) {
    assert.equal(mitNotiz(notiz).vorsteuerVorschlagCent, 19000, notiz);
    assert.deepEqual(offen(notiz), [], notiz);
  }
  for (const name of ["Modul Abschlagsrechnung", "Schlussrechnung-Vorlage", "Software: Anzahlungen verrechnen", "Handbuch Teilrechnungen", "Vorlage Anzahlungsrechnung", "Formularblock Schlussrechnung A4", "Lizenz Rechnungsmodul inkl. Anzahlungsrechnung 2026", "Erstellung Ihrer Schlussrechnung 2025", "Nebenkosten Endabrechnung 2025", "Abschlag Listenpreis 5 %", "Golfkurs Abschlag und Putten"]) {
    assert.deepEqual([pruefe({ ...GROSS, positionen: [{ preis: "1000.00", netto: "1000.00", name }] })].map((p) => [p.vorsteuerVorschlagCent, p.fragen]), [[19000, []]], name);
  }
});

/** 1.000,00 zu 19 % = 190,00 und −200,00 zu 7 % = −14,00: netto 800,00, Steuer 176,00, brutto 976,00 */
const GEMISCHT: Probe = {
  positionen: [{ preis: "1000.00", netto: "1000.00" }, { menge: "-1", preis: "200.00", netto: "-200.00", satz: "7", name: "Pfand zurück" }],
  steuern: [{ netto: "1000.00", steuer: "190.00" }, { netto: "-200.00", steuer: "-14.00", satz: "7" }],
  summen: { positionen: "800.00", netto: "800.00", steuer: "176.00", brutto: "976.00", zahlbar: "976.00" },
};

test("Negativer Teil einer normalen Rechnung: keine Fragen zu einer ursprünglichen Rechnung, 190,00 − 14,00 = 176,00", () => {
  const p = pruefe(GEMISCHT);
  assert.deepEqual([p.fragen, p.vorsteuerVorschlagCent], [[], 17600]);
  assert.doesNotMatch(JSON.stringify([p.fragen, p.hinweise]), /ursprüngliche/);
  const [rest, pfand] = p.buchungsvorschlaege;
  assert.deepEqual([pfand?.buchung.negativerTeil, pfand?.buchung.korrektur, pfand?.buchung.leistungsdatum, pfand?.nochOffen], [true, undefined, rest?.buchung.leistungsdatum, rest?.nochOffen]);
});

/** Bucht alle Teile einer Rechnung, wie der Mensch sie bestätigt: überall dieselben Tage. */
const gebucht = (p: Probe, antwort: Record<string, unknown>) => pruefe(p).buchungsvorschlaege.map((b) => ({ ...b.buchung, kategorie: "uebrige", zahlungsdatum: null, ...antwort }));
/** Eine Kennzahl für Februar, März und April 2026 */
const jeMonat = (kennzahl: string, buchungen: Record<string, unknown>[]) => ["2026-02", "2026-03", "2026-04"].map((m) => kz(ustva(m, { ...IST, voranmeldung: "monat" }, buchungen))[kennzahl] ?? "");

test("Negativer Teil zählt immer im selben Monat wie der Rest der Rechnung", () => {
  // Vorsteuer 190,00 − 14,00 = 176,00
  const vorkasse = { lieferung: "2026-04-10", datum: "2026-03-20" };
  assert.deepEqual(jeMonat("66", gebucht({ ...GEMISCHT, ...vorkasse }, { zahlungsdatum: "2026-03-25" })), ["", "176,00", ""]);
  assert.deepEqual(jeMonat("66", gebucht({ ...GEMISCHT, lieferung: "2026-02-10", datum: "2026-03-05" }, {})), ["", "176,00", ""]);
  assert.deepEqual(jeMonat("66", gebucht({ ...GEMISCHT, lieferung: "2026-04-02", datum: "2026-04-03" }, { zahlungsdatum: "2026-03-25" })), ["", "", "176,00"]);
  // Kleinbetrag ohne Leistungsdatum: 100,00 zu 19 % = 19,00 und −20,00 zu 7 % = −1,40, zusammen 17,60. Der Mensch trägt den 27.02. ein.
  const klein: Probe = {
    lieferung: null, datum: "2026-03-05", positionen: [{ preis: "100.00", netto: "100.00" }, { menge: "-1", preis: "20.00", netto: "-20.00", satz: "7" }],
    steuern: [{ netto: "100.00", steuer: "19.00" }, { netto: "-20.00", steuer: "-1.40", satz: "7" }], summen: { positionen: "80.00", netto: "80.00", steuer: "17.60", brutto: "97.60", zahlbar: "97.60" },
  };
  assert.deepEqual(jeMonat("66", gebucht(klein, { leistungsdatum: "2026-02-27" })), ["", "17,60", ""]);

  // Ohne deutsche Steuer: 1.000 − 100 = 900, 19 % = 171,00
  const ausland = (land: string, kat: string, tage: Probe): Probe => ({
    verkaeufer: { land, ustId: land === "FR" ? "FR12345678901" : null }, ...tage,
    positionen: [{ preis: "1000.00", netto: "1000.00", kat, satz: "0" }, { menge: "-1", preis: "100.00", netto: "-100.00", kat: "Z", satz: "0" }],
    steuern: [{ netto: "1000.00", steuer: "0.00", kat, satz: "0", grund: "Reverse charge" }, { netto: "-100.00", steuer: "0.00", kat: "Z", satz: "0" }],
    summen: { positionen: "900.00", netto: "900.00", steuer: "0.00", brutto: "900.00", zahlbar: "900.00" },
  });
  const spaeteRechnung = { lieferung: "2026-02-10", datum: "2026-04-15" };
  for (const [land, kat, tage, steuerfall, zahlungsdatum, erwartet] of [
    ["FR", "AE", vorkasse, "13b-eu-19", "2026-03-25", { 46: ["", "900", ""], 47: ["", "171,00", ""], 67: ["", "171,00", ""] }],
    ["FR", "AE", { lieferung: "2026-02-10", datum: "2026-03-05" }, "13b-eu-19", null, { 46: ["900", "", ""], 67: ["171,00", "", ""] }],
    ["US", "AE", spaeteRechnung, "13b-drittland-19", null, { 84: ["", "900", ""], 85: ["", "171,00", ""], 67: ["", "171,00", ""] }],
    ["FR", "K", spaeteRechnung, "eu-erwerb-19", null, { 89: ["", "900", ""], 61: ["", "171,00", ""] }],
    ["FR", "K", vorkasse, "eu-erwerb-19", null, { 89: ["", "900", ""], 61: ["", "171,00", ""] }],
  ] as const) {
    const teile = gebucht(ausland(land, kat, tage), { steuerfall, zahlungsdatum });
    assert.equal(teile.length, 2);
    for (const [k, soll] of Object.entries(erwartet)) assert.deepEqual(jeMonat(k, teile), soll, `${steuerfall} ${k}`);
  }
});

test("Negativer Teil mit anderen Tagen als der Rest: Das Programm fragt und rechnet nicht", () => {
  const [rest, pfand] = gebucht(GEMISCHT, { zahlungsdatum: "2026-03-10" });
  for (const anders of [{ zahlungsdatum: null }, { leistungsdatum: "2026-04-10" }, { rechnungsdatum: "2026-04-10" }]) {
    bricht(() => ustva("2026-Q1", IST, [{ ...rest }, { ...pfand, ...anders }]), /dieselben Tage/);
  }
  bricht(() => ustva("2026-Q1", IST, [{ ...pfand }]), /dieselben Tage/);
  bricht(() => ustva("2026-Q1", IST, [{ ...rest }, { ...pfand, netto: "200,00", steuer: "14,00" }]), /negativ/);
  bricht(() => ustva("2026-Q1", IST, [{ ...rest }, { ...pfand, korrektur: true }]), /negativerTeil/);
  // Kein Hinweis auf einen „Tag der Änderung“. EÜR: Kosten 1.000 − 200 = 800,00, Vorsteuer 176,00.
  const gelesen = leseBuchhaltung(datei(2026, IST, [{ ...rest }, { ...pfand }]));
  assert.doesNotMatch(gelesen.hinweise.join(" "), /muss der Tag der Änderung sein/);
  assert.equal(euer(2026, IST, [{ ...rest }, { ...pfand }]).gewinnCent, -97600);
});

/** 1.000,00 zu 19 % und −200,00 zu 7 %, wie `gebucht`, mit ids b1 (Rest) und b2 (negativer Teil) */
const paar = (rest: Record<string, unknown>, teil: Record<string, unknown>, ...weitere: Record<string, unknown>[]) => {
  const [a, b] = gebucht(GEMISCHT, { zahlungsdatum: "2026-03-10" });
  return [{ ...a, ...rest }, { ...b, ...teil }, ...weitere];
};

test("Negativer Teil und Rest werden verschieden behandelt: Das Programm fragt, statt 190,00 oder −14,00 zu rechnen", () => {
  const ohne = { vorsteuerabzug: false };
  const gemischt = { kategorie: "edv", gemischteNutzung: { gegenstand: "vertrag", betrieblichProzent: 60 } };
  const wiederkehrend = { wiederkehrend: { gehoertZuJahr: 2026, faelligkeit: "2026-03-10" } };
  for (const [anders, feld] of [[ohne, /„vorsteuerabzug“/], [gemischt, /„gemischteNutzung“/], [wiederkehrend, /„wiederkehrend“/]] as const) {
    for (const buchungen of [paar(anders, {}), paar({}, anders)]) {
      bricht(() => ustva("2026-Q1", IST, buchungen), feld);
      bricht(() => euer(2026, IST, buchungen), feld);
    }
  }
  assert.equal(kz(ustva("2026-Q1", IST, paar({}, {})))["66"], "176,00");
  assert.equal(kz(ustva("2026-Q1", IST, paar(ohne, ohne)))["66"], undefined);
  // 60 % von 190,00 = 114,00 und 60 % von −14,00 = −8,40, zusammen 105,60
  assert.equal(kz(ustva("2026-Q1", IST, paar(gemischt, gemischt)))["66"], "105,60");
  // Pfand ohne Umsatzsteuer hat keinen Vorsteuerabzug. Das ist kein Unterschied.
  assert.equal(kz(ustva("2026-Q1", IST, paar({}, { steuerfall: "ohne-umsatzsteuer", steuer: undefined })))["66"], "190,00");
  // Kleinunternehmer ziehen nie Vorsteuer ab.
  assert.equal(euer(2026, KLEIN, paar(ohne, {})).gewinnCent, -97600);
});

test("Negativer Teil ist größer als der Rest: Das ist eher eine Gutschrift, das Programm fragt", () => {
  // Rest 1.190,00 brutto. −1.112,15 − 77,85 = −1.190,00 geht gerade noch, ein Cent mehr nicht.
  assert.equal(kz(ustva("2026-Q1", IST, paar({}, { netto: "-1112,15", steuer: "-77,85" })))["66"], "112,15");
  bricht(() => ustva("2026-Q1", IST, paar({}, { netto: "-1112,16", steuer: "-77,85" })), /größer als der Rest.*"korrektur": true/);
  // Zwei Teile zählen zusammen: 2 × 642,00 = 1.284,00
  const halb = { netto: "-600,00", steuer: "-42,00" };
  bricht(() => ustva("2026-Q1", IST, paar({}, halb, paar({}, halb)[1] ?? {})), /größer als der Rest/);
});

test("Negativer Teil mit anderem Stand beim Kauf als der Rest: Frage, auch wenn die Firma heute Kleinunternehmer ist", () => {
  // Leistung und Rechnung im Dezember 2025, bezahlt im März 2026
  const frueher = { rechnungsdatum: "2025-12-05", leistungsdatum: "2025-12-02" };
  const klein = { ...frueher, kaufAlsKleinunternehmer: true };
  const normal = { ...frueher, kaufAlsKleinunternehmer: false };
  for (const buchungen of [paar(klein, normal), paar(normal, klein)]) for (const firma of [IST, KLEIN]) bricht(() => euer(2026, firma, buchungen), /„kaufAlsKleinunternehmer“ ist hier anders/);
  bricht(() => euer(2026, KLEIN, paar(normal, { ...normal, vorsteuerabzug: false })), /„vorsteuerabzug“ ist hier anders/);
  // Kosten 1.190,00 − 214,00 = 976,00
  assert.equal(euer(2026, IST, paar(klein, klein)).gewinnCent, -97600);
});

test("Rabatt auf ein Gerät: Abbruch, denn er mindert den Anschaffungspreis und nicht sofort die Kosten", () => {
  const schreibtisch = { art: "anlage", gruppe: "buero", abschreibung: "linear", nutzungsdauerJahre: 13, kategorie: undefined };
  const gemischt = { ...schreibtisch, gemischteNutzung: { gegenstand: "geraet", betrieblichProzent: 60, einkommensteuer: "betrieb", umsatzsteuer: "anteilig" } };
  for (const rest of [schreibtisch, gemischt]) for (const beleg of [{}, { beleg: "a.xml" }]) {
    bricht(() => euer(2026, IST, paar({ ...rest, ...beleg }, beleg)), /Anlagegut.*nicht unterstützt.*Anschaffungspreis/);
  }
  // Ein Gerät aus einer anderen Rechnung vom selben Tag stört nicht, wenn „beleg“ es sagt.
  const [anderes] = paar({ ...schreibtisch, beleg: "b.xml" }, {});
  assert.equal(kz(ustva("2026-Q1", IST, paar({ beleg: "a.xml" }, { beleg: "a.xml" }, anderes ?? {})))["66"], "366,00"); // 190 − 14 + 190
});

test("Rabatt auf Bewirtung, Geschenke oder nicht abziehbare Kosten braucht dieselbe Kategorie", () => {
  for (const kategorie of [{ kategorie: "bewirtung" }, { kategorie: "geschenke", empfaenger: "Kunde A" }, { kategorie: "nichtAbziehbar" }]) {
    for (const buchungen of [paar(kategorie, {}), paar({}, kategorie)]) bricht(() => euer(2026, IST, buchungen), /„kategorie“ ist hier anders/);
  }
  // Bewirtung: 70 % von (1.000 − 200) = 560,00, dazu 176,00 Vorsteuer
  assert.equal(euer(2026, IST, paar({ kategorie: "bewirtung" }, { kategorie: "bewirtung" })).gewinnCent, -73600);
  // Sonst ändert die Kategorie nur die Zeile, nicht den Gewinn.
  assert.equal(euer(2026, IST, paar({ kategorie: "waren" }, {})).gewinnCent, -97600);
});

test("Mehrere negative Teile zählen zusammen, auch wenn nur einer einen „beleg“ hat", () => {
  // Rest 150,00 + 28,50 = 178,50. Zwei Teile zu je 107,00 sind zusammen 214,00.
  const rest = { netto: "150,00", steuer: "28,50" };
  const teil = { netto: "-100,00", steuer: "-7,00" };
  bricht(() => ustva("2026-Q1", IST, paar(rest, teil, paar({}, { ...teil, beleg: "a.xml" })[1] ?? {})), /214,00 € größer als/);
  // 178,50 reichen für 2 × 53,50 = 107,00: Vorsteuer 28,50 − 7,00 = 21,50
  const klein = { netto: "-50,00", steuer: "-3,50" };
  assert.equal(kz(ustva("2026-Q1", IST, paar(rest, klein, paar({}, { ...klein, beleg: "a.xml" })[1] ?? {})))["66"], "21,50");
});

test("Gleicher „beleg“: Nur was gleich behandelt wird, zählt als Rest für den negativen Teil", () => {
  const beleg = { beleg: "a.xml" };
  const ohne = { ...beleg, vorsteuerabzug: false };
  const mini = (netto: string, steuer: string) => paar({ ...ohne, netto, steuer }, {})[0] ?? {};
  // Rest 1.000,00 mit Abzug und 5,00 ohne, Teil −200,00 ohne: 5,95 reichen nicht für 214,00.
  bricht(() => ustva("2026-Q1", IST, paar(beleg, ohne, mini("5,00", "0,95"))), /214,00 € größer als.*5,95 €.*„vorsteuerabzug“/);
  // Mit 300,00 ohne Abzug passt es: Vorsteuer 190,00 nur aus dem ersten Teil.
  assert.equal(kz(ustva("2026-Q1", IST, paar(beleg, ohne, mini("300,00", "57,00"))))["66"], "190,00");
});

test("„beleg“ sagt, was zu einer Rechnung gehört, auch wenn eine fremde Ausgabe dieselben Tage hat", () => {
  const fremd = ausgabe("inland-19", "2026-03-02", { ...paar({}, {})[0], text: "Andere Firma", beleg: "b.xml", vorsteuerabzug: false });
  // Eigener Rest vorhanden: Die fremde Ausgabe ohne Vorsteuerabzug stört nicht. 190,00 − 14,00 = 176,00
  assert.equal(kz(ustva("2026-Q1", IST, paar({ beleg: "a.xml" }, { beleg: "a.xml" }, fremd)))["66"], "176,00");
  // Ohne „beleg“ ist nicht klar, welche gemeint ist.
  bricht(() => ustva("2026-Q1", IST, paar({}, {}, fremd)), /„vorsteuerabzug“.*„beleg“/);
  // Der eigene Rest fehlt.
  bricht(() => ustva("2026-Q1", IST, [paar({}, { beleg: "a.xml" })[1] ?? {}, { ...fremd, vorsteuerabzug: true }]), /anderen „beleg“/);
});

test("pruefen nennt die Rechnung zum negativen Teil und den Weg für eine spätere Gutschrift", () => {
  const { hinweise } = leseBuchhaltung(datei(2026, IST, paar({}, {})));
  assert.deepEqual(hinweise.filter((h) => h.includes("Negativer Teil")), [
    'Buchung „b2“: Negativer Teil. Er gehört zur Rechnung vom 05.03.2026 und zählt zusammen mit „b1“. Eine spätere Gutschrift braucht stattdessen "korrektur": true und den Tag der Änderung.',
  ]);
  bricht(() => leseBuchhaltung(datei(2026, IST, paar({}, { negativerTeil: undefined }))), /"korrektur": true.*"negativerTeil": true/);
});

test("Negativer Teil einer Rechnung mit fehlender Angabe: beide Teile ohne Vorsteuer, zusammen 0,00", () => {
  const p = pruefe({ ...GEMISCHT, lieferung: null });
  assert.deepEqual(p.buchungsvorschlaege.map((b) => b.buchung.vorsteuerabzug), [false, false]);
  assert.equal(p.vorsteuerVorschlagCent, 0);
  assert.match(p.hinweise.join(" "), /Bis dahin gibt es keinen Vorschlag mit Vorsteuer/);
});

test("Dauerrechnung mit nur einem Beginn oder Ende: Das Programm nennt die Ausnahme", () => {
  for (const zeit of [{ von: "2026-01-01" }, { bis: "2026-12-31" }]) assert.match(pruefe({ ...GROSS, ...zeit }).hinweise.join(" "), /Dauerrechnungen.*14\.5 Abs\. 17/);
});

test("Sehr langer Text mit vielen Treffern ist schnell durchsucht", () => {
  const start = performance.now();
  for (const teil of ["bei ", "kein a ", "abzgl. ", "Anzahlung ", "Schlussrechnung ", "bei x Anzahlung ", "a", "- ", "gewähren ", "Abschlag für ", "abzgl x "]) pruefeRechnung(cii({ ...GROSS, notiz: teil.repeat(Math.floor(900_000 / teil.length)) }));
  assert.ok(performance.now() - start < 8000, `${performance.now() - start} ms`);
});
