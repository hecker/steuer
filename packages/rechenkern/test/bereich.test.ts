import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ausEuer, berechneEuer, berechneJahreserklaerung, berechneVoranmeldung, leseBuchhaltung, pruefeAbgabe } from "../src/index.ts";
import { IST, KLEIN, am, anlage, ausgabe, bricht, datei, einnahme, euer, kz, kzEuer, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const BEISPIEL = readFileSync(join(import.meta.dirname, "../../../beispiel/betrieb-ferienwohnung-2026.json"), "utf8");
const lies = (aendere: (d: any) => void = () => undefined) => {
  const d = JSON.parse(BEISPIEL);
  aendere(d);
  return leseBuchhaltung(JSON.stringify(d)).buchhaltung;
};
const wohnung = (b: Felder): Felder => ({ ...b, bereich: "vermietung" });
const gast = (tag: string, brutto: string): Felder => wohnung({ art: "uebernachtung", ...am(tag), enthalten: [], brutto });
const zahlung = (rest: Felder): Felder => ({ art: "umsatzsteuer", richtung: "gezahlt", betrag: "300,00", zahlungsdatum: "2026-04-10", fuer: "2026-Q1", ...rest });

test("Beispiel, 3. Quartal: eine Voranmeldung für Betrieb und Ferienwohnung", () => {
  const v = berechneVoranmeldung(lies(), "2026-Q3");
  // Betrieb: 3.000 × 19 % = 570,00, Vorsteuer 76,00, also 494,00.
  // Wohnung: 1.190 × 15 % = 178,50, netto 150,00. Rest 1.011,50 / 1,07 = 945,33. 28,50 + 66,15 + 38,00 − 38,00 − 19,00 = 75,65.
  assert.deepEqual(kz(v), { 81: "3150", 86: "945", 46: "200", 47: "38,00", 66: "95,00", 67: "38,00", 83: "569,65" });
  assert.deepEqual(v.bereiche, { vermietungCent: 7565, betriebCent: 49400, eintrag: "75,65" });
  assert.equal(v.frist?.faellig, "2026-10-12"); // der 10.10.2026 ist ein Samstag
});

test("Beispiel, 4. Quartal: Erstattung nur aus der Wohnung, Frist am Sonntag", () => {
  const v = berechneVoranmeldung(lies(), "2026-Q4");
  assert.deepEqual([kz(v)["83"], v.bereiche], ["-9,50", { vermietungCent: -950, betriebCent: 0, eintrag: "9,50" }]);
  assert.equal(v.frist?.faellig, "2027-01-11");
  assert.deepEqual(berechneVoranmeldung(lies(), "2026-Q1").bereiche, { vermietungCent: 0, betriebCent: 36100, eintrag: "0,00" });
});

test("Beispiel, EÜR: nur der Betrieb und sein Teil der Umsatzsteuer", () => {
  const e = berechneEuer(lies());
  // Einnahmen 5.000 + 950 = 5.950. Ausgaben 100 + 400 + 95 Vorsteuer + 361 + (569,65 − 75,65) = 1.450
  assert.deepEqual([e.summeEinnahmen.betragCent, e.summeAusgaben.betragCent, e.gewinnCent], [595000, 145000, 450000]);
  const ohne = berechneEuer(lies((d) => {
    d.buchungen = d.buchungen.filter((b: Felder) => b["bereich"] === undefined).map((b: Felder) => (b["id"] === "u2" ? { ...b, betrag: "494,00", davonVermietung: undefined } : b));
  }));
  assert.deepEqual(kzEuer(e), kzEuer(ohne));
});

test("Beispiel, Jahreserklärung: eine Erklärung, Frist am Samstag", () => {
  const j = berechneJahreserklaerung(lies());
  // 5.150 × 19 % = 978,50. 945 × 7 % = 66,15. § 13b 38,00. Vorsteuer 19 + 76 + 19 + 9,50 + 38. Zusammen 921,15.
  assert.deepEqual([j.jahressteuerCent, j.restCent], [92115, 0]);
  // Wohnung: 75,65 − 9,50 = 66,15
  assert.deepEqual([j.bereiche?.jahressteuer.vermietungCent, j.bereiche?.jahressteuer.betriebCent, j.bereiche?.rest], [6615, 85500, { vermietungCent: 0, betriebCent: 0, eintrag: null }]);
  assert.equal(j.frist?.faellig, "2027-08-02"); // der 31.07.2027 ist ein Samstag
  assert.ok(!j.hinweise.some((h) => h.startsWith("Das gilt, wenn")));
});

test("Rest der Jahreserklärung: Runden nur bei der Wohnung", () => {
  const j = berechneJahreserklaerung(lies((d) => {
    // Zweimal 50,60 netto zu 7 %: je Quartal 50 × 7 % = 3,50, im Jahr 101 × 7 % = 7,07. Rest 0,07.
    d.buchungen = [gast("2026-02-10", "54,14"), gast("2026-05-10", "54,14")].map((b, i) => ({ id: `w${i}`, text: "Gäste", ...b }));
    d.umsatzsteuerjahr.voranmeldungen = { "2026-Q1": "3,50", "2026-Q2": "3,50", "2026-Q3": "0,00", "2026-Q4": "0,00" };
  }));
  assert.equal(j.restCent, 7);
  assert.deepEqual(j.bereiche?.rest, { vermietungCent: 7, betriebCent: 0, eintrag: "0,07" });
  assert.ok(j.hinweise.some((h) => h.startsWith("Das gilt, wenn")));
});

test("Jahreserklärung: Passt eine Voranmeldung nicht, wird der Rest nicht geteilt", () => {
  const j = berechneJahreserklaerung(lies((d) => { d.umsatzsteuerjahr.voranmeldungen["2026-Q3"] = "494,00"; }));
  assert.equal(j.restCent, 7565);
  assert.equal(j.bereiche?.rest, null);
  assert.ok(j.hinweise.some((h) => h.includes("lässt sich nicht rechnen")));
});

test("Monatlich mit Sondervorauszahlung: ihr Abzug bleibt beim Betrieb", () => {
  const firma = { ...IST, voranmeldung: "monat", dauerfristverlaengerung: true, sondervorauszahlung: "100,00" };
  const v = ustva("2026-12", firma, [einnahme("regel-19", "2026-12-05", { netto: "1000,00", steuer: "190,00" }), gast("2026-12-20", "107,00")]);
  // 190 + 7 − 100 = 97
  assert.deepEqual([kz(v)["83"], v.bereiche], ["97,00", { vermietungCent: 700, betriebCent: 9000, eintrag: "7,00" }]);
  assert.ok(v.hinweise.some((h) => h.includes("Sondervorauszahlung zählt hier ganz zum Betrieb")));
});

test("Kleinunternehmer: die Grenze gilt für beides zusammen, 100.000,00 € gehen noch", () => {
  const beide = (miete: string): Felder[] => [einnahme("kleinunternehmer", "2026-03-10", { netto: "60000,00" }), wohnung(einnahme("kleinunternehmer", "2026-07-10", { netto: miete }))];
  const e = euer(2026, KLEIN, beide("40000,00"));
  assert.equal(e.gewinnCent, 6000000);
  bricht(() => euer(2026, KLEIN, beide("40000,01")), /überschreiten die Kleinunternehmergrenze/);
  // Im Jahr der Gründung sind es 25.000 €.
  const neu = { ...KLEIN, gesamtumsatzVorjahr: undefined, gruendung: "2026-02-01" };
  const klein = (miete: string): Felder[] => [einnahme("kleinunternehmer", "2026-03-10", { netto: "20000,00" }), wohnung(einnahme("kleinunternehmer", "2026-07-10", { netto: miete }))];
  assert.equal(euer(2026, neu, klein("5000,00")).gewinnCent, 2000000);
  bricht(() => euer(2026, neu, klein("5000,01")), /überschreiten die Kleinunternehmergrenze/);
});

test("Kleinunternehmer: Steuer auf die Portalgebühr gehört ganz zur Wohnung", () => {
  const v = ustva("2026-Q3", KLEIN, [einnahme("kleinunternehmer", "2026-07-02", { netto: "500,00" }), wohnung(ausgabe("13b-eu-19", "2026-07-11", { netto: "200,00" }))]);
  assert.deepEqual([kz(v)["83"], v.bereiche], ["38,00", { vermietungCent: 3800, betriebCent: 0, eintrag: "38,00" }]);
  const buch = leseBuchhaltung(datei(2026, KLEIN, [wohnung(einnahme("kleinunternehmer", "2026-07-02", { netto: "500,00" }))]));
  assert.ok(buch.hinweise.some((h) => h.includes("gesamtumsatzVorjahr") && h.includes("2025")));
});

test("EÜR: Teil der Vermietung größer als die Zahlung, und 10-Tage-Regel", () => {
  const miete = gast("2026-02-10", "107,00");
  // Zahlung 300, davon 350 für die Wohnung: Der Betrieb allein bekäme 50 zurück.
  const e = euer(2026, IST, [miete, zahlung({ davonVermietung: "350,00" })]);
  assert.deepEqual([e.summeEinnahmen.betragCent, e.summeAusgaben.betragCent], [5000, 0]);
  // Erstattung 300, davon −100 für die Wohnung: Der Betrieb bekommt 400.
  assert.equal(euer(2026, IST, [miete, zahlung({ richtung: "erstattet", davonVermietung: "-100,00" })]).gewinnCent, 40000);
  // Für das 4. Quartal 2025, gezahlt am 09.01.2026: zählt zu 2025.
  assert.equal(euer(2026, IST, [miete, zahlung({ davonVermietung: "120,00", zahlungsdatum: "2026-01-09", fuer: "2025-Q4" })]).gewinnCent, 0);
  assert.equal(euer(2026, IST, [miete, zahlung({ davonVermietung: "300,00" })]).gewinnCent, 0);
  // Auch ohne Gäste in diesem Jahr, wenn die Zahlung noch das alte betrifft
  assert.equal(euer(2026, IST, [zahlung({ davonVermietung: "120,00" })]).gewinnCent, -18000);
});

test("Möbel der Wohnung: Vorsteuer ja, Abschreibung in der EÜR nein", () => {
  const sofa = wohnung(anlage("2026-02-10", { gruppe: "andere", abschreibung: "linear", nutzungsdauerJahre: 10, netto: "1000,00", steuer: "190,00" }));
  assert.equal(kz(ustva("2026-Q1", IST, [sofa]))["83"], "-190,00");
  const e = euer(2026, IST, [sofa]);
  assert.deepEqual([e.gewinnCent, e.anlageverzeichnis.length], [0, 0]);
});

test("DATEV-Stapel: Möbel, Kosten und Steuer der Wohnung fehlen, die Vorschau nennt sie", () => {
  const sofa = wohnung({ id: "s1", text: "Sofa", ...anlage("2026-08-10", { gruppe: "andere", abschreibung: "linear", nutzungsdauerJahre: 10, netto: "1000,00", steuer: "190,00" }) });
  const ohne = ausEuer(lies()), mit = ausEuer(lies((d) => d.buchungen.push(sofa)));
  assert.deepEqual([mit.saetze, mit.konten, mit.fehlt], [ohne.saetze, ohne.konten, ohne.fehlt]);
  // Betrieb: 2.380 + 3.570 kommen herein, 119 + 476 + 361 + 494 gehen hinaus.
  const geld = mit.konten.find((k) => k.konto === "geld");
  assert.deepEqual([geld?.sollCent, geld?.habenCent], [595000, 145000]);
  const zeile = mit.hinweise.filter((h) => h.includes("s1"));
  assert.deepEqual(zeile, ["Vermietung, nicht im Stapel des Betriebs: w1, w1-extras, w2, w3, w4, s1. Von diesen Zahlungen der Umsatzsteuer fehlt der Teil der Vermietung: u2 (75,65 €)."]);
  assert.deepEqual(mit.selbstGeschuldet.map((x) => [x.id, x.steuerCent, x.vermietung]), [["w2", 3800, true]]);

  // Beim Kleinunternehmer stand das Sofa mit 1.190 € still im Stapel.
  const buch = leseBuchhaltung(datei(2026, KLEIN, [einnahme("kleinunternehmer", "2026-03-10", { netto: "500,00" }), sofa])).buchhaltung;
  assert.deepEqual(ausEuer(buch).saetze.map((s) => [s.id, s.betragCent]), [["b1", 50000]]);
  // Eine Zahlung nur für die Wohnung, ohne ihre Buchungen in diesem Jahr
  const alt = leseBuchhaltung(datei(2026, IST, [zahlung({ davonVermietung: "300,00" })])).buchhaltung;
  assert.deepEqual([ausEuer(alt).saetze, ausEuer(alt).hinweise.filter((h) => h.includes("b1")).length], [[], 1]);
});

test("Buchungen und Summen der Vermietung stehen in EÜR und Voranmeldung", () => {
  const liste = (h: readonly string[]): string[] => h.filter((x) => x.startsWith("Zur Vermietung"));
  // Ausgaben: 200 + 119 + 59,50 = 378,50
  const erwartet = "Zur Vermietung zählen 5 Buchungen: w1, w1-extras, w2, w3, w4. Fehlt eine, trag dort „bereich“: \"vermietung\" ein, sonst zählt sie zum Betrieb. 2026 bezahlt, mit Umsatzsteuer: Einnahmen 1.190,00 €, Ausgaben 378,50 €. Vergleich das mit der Vermietungsdatei.";
  assert.deepEqual(liste(berechneEuer(lies()).hinweise), [erwartet]);
  assert.deepEqual(liste(berechneVoranmeldung(lies(), "2026-Q3").hinweise), [erwartet]);
  // Vergessen bei w3: 119 weniger, und die Buchung fehlt in der Liste.
  const ohne = liste(berechneEuer(lies((d) => { delete d.buchungen.find((b: Felder) => b["id"] === "w3").bereich; })).hinweise)[0] ?? "";
  assert.ok(ohne.includes("4 Buchungen: w1, w1-extras, w2, w4.") && ohne.includes("Ausgaben 259,50 €"));
  // Viele Gäste: zwölf Kennungen, dann nur die Zahl. Nicht bezahlt und im Jahr danach bezahlt zählt nicht zur Summe.
  const gaeste = Array.from({ length: 14 }, () => gast("2026-05-10", "107,00"));
  const viele = liste(euer(2026, IST, [...gaeste, { ...gast("2026-12-30", "107,00"), zahlungsdatum: "2027-01-20" }, { ...gast("2026-12-30", "107,00"), zahlungsdatum: null }]).hinweise)[0] ?? "";
  assert.ok(viele.includes("b11, b12 und 4 weitere") && viele.includes("Einnahmen 1.498,00 €"), viele);
  assert.deepEqual(liste(euer(2026, IST, [einnahme("regel-19", "2026-03-10", { netto: "100,00", steuer: "19,00" })]).hinweise), []);
});

test("Fahrtkosten der Wohnung lösen keine Frage nach dem Auto aus", () => {
  const tanken = ausgabe("inland-19", "2026-02-11", { kategorie: "fahrtkosten", text: "Tanken", netto: "50,00", steuer: "9,50" });
  const fragen = (b: Felder): number => leseBuchhaltung(datei(2026, IST, [{ art: "kilometer", kilometer: 10 }, b])).hinweise.filter((h) => h.includes("zählen sie neben den Kilometersätzen doppelt")).length;
  assert.deepEqual([fragen(tanken), fragen(wohnung(tanken))], [1, 0]);
});

test("Fehlende und falsche Angaben brechen ab", () => {
  const miete = gast("2026-02-10", "107,00");
  const kosten = (rest: Felder): Felder => wohnung(ausgabe("inland-19", "2026-02-11", { netto: "10,00", steuer: "1,90", ...rest }));
  bricht(() => euer(2026, IST, [miete, zahlung({})]), /„davonVermietung“ fehlt/);
  bricht(() => euer(2026, IST, [miete, zahlung({ bereich: "vermietung" })]), /statt „bereich“/);
  bricht(() => ustva("2026-Q1", IST, [{ art: "homeoffice", tage: 3, bereich: "vermietung" }]), /gibt es nur bei „einnahme“/);
  bricht(() => ustva("2026-Q1", IST, [{ ...miete, bereich: "betrieb" }]), /bereich/);
  for (const rechtsform of ["gbr", "gmbh", "ug"]) bricht(() => ustva("2026-Q1", { ...IST, rechtsform }, [miete]), /ein anderer Unternehmer als du/);
  bricht(() => ustva("2026-Q1", { ...IST, rechtsform: "vermieter", weitereTaetigkeit: false }, [miete]), /gehört schon alles zur Vermietung/);
  bricht(() => ustva("2026-Q1", { ...IST, rechtsform: "gbr" }, [zahlung({ davonVermietung: "1,00" })]), /gibt es nur bei „einzelunternehmen“/);
  bricht(() => ustva("2026-Q1", IST, [kosten({ gemischteNutzung: { gegenstand: "vertrag", betrieblichProzent: 50 } })]), /„gemischteNutzung“ gibt es nicht zusammen/);
  bricht(() => ustva("2026-Q1", IST, [kosten({ kategorie: "arbeitszimmer" })]), /Arbeitszimmer für die Vermietung/);
  // Ein negativer Teil gehört zum selben Bereich wie der Rest der Rechnung.
  const rest = ausgabe("inland-19", "2026-02-11", { netto: "100,00", steuer: "19,00", beleg: "r.pdf" });
  bricht(() => ustva("2026-Q1", IST, [rest, kosten({ netto: "-10,00", steuer: "-1,90", negativerTeil: true, beleg: "r.pdf" })]), /„bereich“/);
});

test("abgabe: Hinweise halten nicht auf", () => {
  const a = pruefeAbgabe({ dateien: [{ name: "b.json", text: BEISPIEL }], fragen: [], zeitraum: null, jahr: null, konto: { art: "ohne", grund: "Beispiel" }, heute: "2027-03-01" });
  assert.deepEqual(a.offen, []);
});
