import assert from "node:assert/strict";
import { test } from "node:test";
import { type Sondervorauszahlung, type Voranmeldungspflicht, berechneEuer, berechneSondervorauszahlung, bestimmeVoranmeldungspflicht, leseBuchhaltung, leseHolding } from "../src/index.ts";
import { feiertagshinweise } from "../src/umsatzsteuer/pflicht.ts";
import { IST, KLEIN, anlage, ausgabe, bricht, datei, einnahme, kz, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const ALT = "2019-04-01";
const MONAT: Felder = { ...IST, voranmeldung: "monat", gruendung: ALT, dauerfristverlaengerung: true };
const QUARTAL: Felder = { ...IST, gruendung: ALT };

const lies = (firma: Felder, angaben: Felder | null, jahr = 2027) =>
  leseBuchhaltung(JSON.stringify({ ...JSON.parse(datei(jahr, firma, [])), ...(angaben ? { umsatzsteuerangaben: angaben } : {}) })).buchhaltung;
const pflicht = (firma: Felder, angaben: Felder | null, jahr = 2027): Voranmeldungspflicht => bestimmeVoranmeldungspflicht(lies(firma, angaben, jahr));
const svz = (firma: Felder, angaben: Felder | null): Sondervorauszahlung => berechneSondervorauszahlung(lies(firma, angaben));
/** Gleicher Betrag für die Monate von bis bis 2026 */
const monate = (von: number, bis: number, betrag: string): Felder =>
  Object.fromEntries(Array.from({ length: bis - von + 1 }, (_, i) => [`2026-${String(von + i).padStart(2, "0")}`, betrag]));
const eintrag = (s: Sondervorauszahlung) => s.positionen.map((p) => [p.zeile, p.kennzahl, p.betragCent, p.eingabe]);

test("Voranmeldung Januar 2027", () => {
  // Grundlage 2.000,50 → volle 2.000 €. 19 % = 380,00. 380,00 − 57,00 = 323,00
  const v = ustva("2027-01", { ...IST, voranmeldung: "monat" }, [
    einnahme("regel-19", "2027-01-15", { netto: "2000,50", steuer: "380,10" }),
    ausgabe("inland-19", "2027-01-08", { netto: "300,00", steuer: "57,00" }),
  ]);
  assert.deepEqual(kz(v), { 81: "2000", 66: "57,00", 83: "323,00" });
  assert.deepEqual(v.positionen.map((p) => p.zeile), [13, 38, 50]);
  assert.equal(v.umsatzsteuerCent, 38_000);
});

test("Dezember 2027: Die Sondervorauszahlung wird abgezogen, ein Überschuss braucht Zustimmung", () => {
  // Netto 6.500 × 19 % = 1.235,00. Vorsteuer 85,00. 1.235,00 − 85,00 = 1.150,00. Minus 1.300,00 = −150,00
  const v = ustva("2027-12", { ...MONAT, sondervorauszahlung: "1300,00" }, [
    einnahme("regel-19", "2027-12-10", { netto: "6500,00", steuer: "1235,00" }),
    ausgabe("inland-19", "2027-12-08", { netto: "447,37", steuer: "85,00" }),
  ]);
  assert.equal(kz(v)["39"], "1300,00");
  assert.equal(kz(v)["83"], "-150,00");
  assert.match(v.abgabe.grund, /150,00 €, sobald das Finanzamt zustimmt/);
  assert.equal(v.frist?.faellig, "2028-02-10");
});

test("Sondervorauszahlung: Der Abzug vom Dezember wird wieder dazugezählt", () => {
  // 11 × 1.200 = 13.200. + 100 = 13.300. + 1.000 = 14.300. ÷ 11 = 1.300. Ohne den Abzug wären es falsche 1.209,09.
  const s = svz(MONAT, { voranmeldungenVorjahr: { ...monate(1, 11, "1200,00"), "2026-12": "100,00" }, sondervorauszahlungVorjahr: "1000,00" });
  assert.deepEqual(eintrag(s), [[8, "", 1_430_000, "14300"], [9, "38", 130_000, "1300"]]);
  assert.equal(s.frist?.faellig, "2027-02-10");
  assert.doesNotMatch(s.hinweise.join(), /Offen/);
});

test("Sondervorauszahlung: Teiljahr wird hochgerechnet, angefangene Monate zählen voll", () => {
  // Beginn 15.09.: September bis Dezember = 4 Monate. 4 × 550 = 2.200. ÷ 4 × 12 = 6.600. ÷ 11 = 600
  const s = svz({ ...MONAT, gruendung: "2026-09-15" }, { voranmeldungenVorjahr: monate(9, 12, "550,00"), sondervorauszahlungVorjahr: "0,00" });
  assert.deepEqual(eintrag(s), [[8, "", 660_000, "6600"], [9, "38", 60_000, "600"]]);
});

test("Sondervorauszahlung: krummer Betrag bleibt ungerundet und offen, ohne doppelte Rundung", () => {
  // 12 × 100 = 1.200. ÷ 11 = 109,0909… → 109,09
  const s = svz(MONAT, { voranmeldungenVorjahr: monate(1, 12, "100,00"), sondervorauszahlungVorjahr: "0,00" });
  assert.deepEqual(eintrag(s), [[8, "", 120_000, "1200"], [9, "38", 10_909, null]]);
  assert.match(s.hinweise.join(), /Offen: Das Formular nimmt nur volle Euro/);
  // Beginn im Juni, 7 Monate, zusammen 1,00. 1,00 × 12 ÷ 7 = 1,7142… → 1,71. 12 ÷ 77 = 0,1558… → 0,16
  const klein = svz({ ...MONAT, gruendung: "2026-06-30" }, { voranmeldungenVorjahr: { ...monate(6, 11, "0,00"), "2026-12": "1,00" }, sondervorauszahlungVorjahr: "0,00" });
  assert.deepEqual(eintrag(klein), [[8, "", 171, null], [9, "38", 16, null]]);
});

test("Sondervorauszahlung: Überschuss ergibt 0", () => {
  // 11 × 0 − 500 = −500
  const s = svz(MONAT, { voranmeldungenVorjahr: { ...monate(1, 11, "0,00"), "2026-12": "-500,00" }, sondervorauszahlungVorjahr: "0,00" });
  assert.deepEqual(eintrag(s), [[8, "", -50_000, "-500"], [9, "38", 0, "0"]]);
});

test("Sondervorauszahlung: Beginn 2027 nimmt den Durchschnitt der erwarteten Monate", () => {
  // März bis Dezember = 10 Monate. 5.500 ÷ 10 = 550. Ein Elftel wäre falsch (500).
  const s = svz({ ...MONAT, gruendung: "2027-03-20" }, { erwarteteSteuer: "5500,00" });
  assert.deepEqual(eintrag(s), [[9, "38", 55_000, "550"]]);
  // Erster Zeitraum ist März: 10.04.2027 ist ein Samstag
  assert.equal(s.frist?.faellig, "2027-04-12");
  assert.match(s.hinweise.join(), /Erläuterung[\s\S]*Zeile 8/);
  assert.equal(svz({ ...MONAT, gruendung: "2027-03-20" }, { erwarteteSteuer: "-100,00" }).betragCent, 0);
  bricht(() => svz({ ...MONAT, gruendung: "2027-03-20" }, null), /„erwarteteSteuer“ fehlt/);
});

test("Sondervorauszahlung: Quartal, Kleinunternehmer und Wechsel vom Quartal", () => {
  const q = svz({ ...QUARTAL, dauerfristverlaengerung: true }, { steuerVorjahr: "9000,00" });
  assert.deepEqual([q.noetig, q.positionen.length, q.frist], [false, 0, null]);
  assert.equal(svz(KLEIN, null).noetig, false);
  // „quartal“ in der Datei, aber über 9.000 €
  bricht(() => svz(QUARTAL, { steuerVorjahr: "9000,01" }), /ist je Monat zu melden/);
  // 4 × 2.750 = 11.000. ÷ 11 = 1.000
  const quartale = Object.fromEntries([1, 2, 3, 4].map((n) => [`2026-Q${n}`, "2750,00"]));
  const wechsel = svz(MONAT, { voranmeldungenVorjahr: quartale, sondervorauszahlungVorjahr: "0,00" });
  assert.equal(wechsel.betragCent, 100_000);
  assert.match(wechsel.hinweise.join(), /zum ersten Mal/);
  bricht(() => svz(MONAT, { voranmeldungenVorjahr: quartale, sondervorauszahlungVorjahr: "10,00" }), /Bei Meldung je Quartal gibt es keine/);
});

test("Sondervorauszahlung: Fehlende oder doppelte Angaben brechen ab", () => {
  const voll = { voranmeldungenVorjahr: monate(1, 12, "100,00"), sondervorauszahlungVorjahr: "0,00" };
  bricht(() => svz(MONAT, null), /„voranmeldungenVorjahr“ fehlt[\s\S]*„sondervorauszahlungVorjahr“ fehlt/);
  bricht(() => svz(MONAT, { ...voll, voranmeldungenVorjahr: monate(1, 10, "100,00") }), /2026-11, 2026-12/);
  bricht(() => svz(MONAT, { ...voll, voranmeldungenVorjahr: { ...monate(1, 12, "100,00"), "2026-Q1": "300,00" } }), /überschneiden/);
  bricht(() => svz(MONAT, { ...voll, voranmeldungenVorjahr: { "2025-12": "100,00" } }), /kein Zeitraum aus 2026/);
  bricht(() => svz({ ...MONAT, gruendung: "2026-09-15" }, voll), /vor dem Beginn/);
  bricht(() => svz({ ...IST, voranmeldung: "monat" }, voll), /„gruendung“ fehlt/);
  bricht(() => svz({ ...MONAT, rechtsform: "gmbh" }, voll), /„sonderfall“ fehlt/);
  bricht(() => svz({ ...MONAT, rechtsform: "gmbh" }, { ...voll, sonderfall: "umwandlung" }), /nicht unterstützt/);
  bricht(() => lies(MONAT, { steuerVorjar: "1,00" }), /steuerVorjar/);
  bricht(() => berechneSondervorauszahlung(lies({ ...MONAT }, null, 2026)), /Sondervorauszahlung: Das Steuerjahr 2026/);
});

test("Zeitraum 2027: Grenze genau 9.000 € und Befreiung bis 2.000 €", () => {
  const r = (steuerVorjahr: string) => pflicht(QUARTAL, { steuerVorjahr });
  assert.deepEqual([r("9000,00").rhythmus, r("9000,00").befreiungMoeglich], ["quartal", false]);
  assert.equal(r("9000,01").rhythmus, "monat");
  assert.deepEqual([r("2000,00").befreiungMoeglich, r("2000,01").befreiungMoeglich], [true, false]);
  // Überschuss über 9.000 €: Quartal bleibt, Monat ist wählbar
  assert.match(r("-9000,01").hinweise.join(), /Frist dafür lässt sich nicht verlängern[^,]*Dauerfristverlängerung[^,]*möglich/);
  assert.equal(r("-9000,01").rhythmus, "quartal");
  assert.doesNotMatch(r("-9000,00").hinweise.join(), /§ 18 Abs\. 2a/);
});

test("Zeitraum 2027: Gründer melden jeden Monat, ohne Befreiung", () => {
  const angaben = { steuerVorjahr: "400,00", nurSteuerfreieUmsaetze: false };
  for (const gruendung of ["2026-01-01", "2026-09-15", "2027-03-20"]) {
    const p = pflicht({ ...QUARTAL, gruendung }, angaben);
    assert.deepEqual([p.rhythmus, p.befreiungMoeglich], ["monat", false], gruendung);
    assert.match(p.hinweise.join(), /Bitte klären: Beginn am [\d.]+: 2027 meldest du jeden Monat/);
  }
  // Fristen erst ab dem Monat des Beginns: März bis Dezember
  assert.equal(pflicht({ ...QUARTAL, gruendung: "2027-03-20" }, angaben).fristen.length, 10);
  // Beginn am 31.12.2025: 2026 war das Folgejahr, 2027 gilt der Normalfall
  assert.equal(pflicht({ ...QUARTAL, gruendung: "2025-12-31" }, angaben).rhythmus, "quartal");
  // Ausnahmen: Kleinunternehmer und nur steuerfreie Umsätze
  const klein = pflicht({ ...KLEIN, gruendung: "2026-09-15" }, null);
  assert.deepEqual([klein.rhythmus, klein.fristen.length], ["keine", 0]);
  assert.match(klein.hinweise.join(), /§ 18 Abs\. 4a/);
  const frei = pflicht({ ...QUARTAL, gruendung: "2026-09-15" }, { steuerVorjahr: "0,00", nurSteuerfreieUmsaetze: true });
  assert.deepEqual([frei.rhythmus, frei.befreiungMoeglich], ["quartal", true]);
});

test("Zeitraum 2025 und 2026: Für Gründer zählt die umgerechnete oder erwartete Steuer", () => {
  const folgejahr = (steuerVorjahr: string) => pflicht({ ...QUARTAL, gruendung: "2025-10-01" }, { steuerVorjahr, nurSteuerfreieUmsaetze: false }, 2026);
  // 3 Monate: 2.000 × 4 = 8.000 → Quartal. 2.500 × 4 = 10.000 → Monat
  assert.deepEqual([folgejahr("2000,00").rhythmus, folgejahr("2500,00").rhythmus], ["quartal", "monat"]);
  assert.equal(folgejahr("100,00").befreiungMoeglich, false);
  // 2.260 × 4 = 9.040, nach Tagen 2.260 × 365 ÷ 92 = 8.966,30
  bricht(() => folgejahr("2260,00"), /nach Monaten 9\.040,00 €, nach Tagen 8\.966,30 €/);
  const imJahr = (erwarteteSteuer: string) => pflicht({ ...QUARTAL, gruendung: "2026-07-01" }, { erwarteteSteuer, nurSteuerfreieUmsaetze: false }, 2026).rhythmus;
  assert.deepEqual([imJahr("9000,00"), imJahr("9000,01")], ["quartal", "monat"]);
});

test("Zeitraum: Fehlende Angaben und Sonderfälle brechen ab", () => {
  bricht(() => pflicht(IST, null), /„gruendung“ fehlt/);
  bricht(() => pflicht(QUARTAL, null), /„steuerVorjahr“ fehlt/);
  bricht(() => pflicht({ ...QUARTAL, gruendung: "2026-09-15" }, null), /„nurSteuerfreieUmsaetze“ fehlt/);
  bricht(() => pflicht({ ...QUARTAL, gruendung: "2028-01-01" }, null), /liegt nach 2027/);
  bricht(() => pflicht({ ...QUARTAL, rechtsform: "ug" }, { steuerVorjahr: "0,00" }), /„sonderfall“ fehlt/);
  for (const sonderfall of ["vorratsgesellschaft", "firmenmantel", "umwandlung", "organschaft"]) {
    bricht(() => pflicht({ ...QUARTAL, rechtsform: "ug" }, { steuerVorjahr: "0,00", sonderfall }), /wird nicht unterstützt/);
  }
});

test("Fristen 2027: Wochenende, Dauerfrist und Jahreswechsel", () => {
  const tage = (firma: Felder, steuerVorjahr: string) => Object.fromEntries(pflicht(firma, { steuerVorjahr }).fristen.map((f) => [f.zeitraum.schluessel, [f.ohneDauerfrist.faellig, f.mitDauerfrist.faellig]]));
  const monat = tage(MONAT, "10000,00");
  assert.deepEqual(monat["2027-01"], ["2027-02-10", "2027-03-10"]); // beides Mittwoch
  assert.deepEqual(monat["2027-03"], ["2027-04-12", "2027-05-10"]); // 10.04. ist Samstag
  assert.deepEqual(monat["2027-09"], ["2027-10-11", "2027-11-10"]); // 10.10. ist Sonntag
  assert.deepEqual(monat["2027-12"], ["2028-01-10", "2028-02-10"]);
  const quartal = tage(QUARTAL, "0,00");
  assert.deepEqual([quartal["2027-Q1"], quartal["2027-Q4"]], [["2027-04-12", "2027-05-10"], ["2028-01-10", "2028-02-10"]]);
});

test("Trifft ein Landesfeiertag die Frist, steht es im Hinweis", () => {
  const frist = { faellig: "2027-11-01", gesetzlich: "2027-11-01", dauerfristverlaengerung: false, verschobenWegen: null };
  assert.match(feiertagshinweise([frist]).join(), /01\.11\.2027 \(Allerheiligen\)/);
});

test("Voranmeldung 2027 je Quartal warnt Gründer, 2026 nicht", () => {
  const hinweise = (jahr: number, firma: Felder): string => leseBuchhaltung(datei(jahr, firma, [])).hinweise.join();
  assert.match(hinweise(2027, { ...IST, gruendung: "2026-09-15" }), /2027 meldest du jeden Monat/);
  assert.match(hinweise(2027, IST), /Hast du 2026 oder 2027 angefangen/);
  assert.doesNotMatch(hinweise(2027, QUARTAL), /jeden Monat/);
  assert.doesNotMatch(hinweise(2026, { ...IST, gruendung: "2026-01-15" }), /jeden Monat/);
});

test("2027 ohne EÜR, 2028 ohne Jahresabschluss: klare Meldung, die Vorsteuer stimmt trotzdem", () => {
  bricht(() => berechneEuer(lies(IST, null)), /EÜR: Das Steuerjahr 2027 wird nicht unterstützt/);
  bricht(() => leseHolding(JSON.stringify({ format: "steuern-holding/1", jahr: 2028 })), /Jahresabschluss: Das Steuerjahr 2028 wird nicht unterstützt/);
  // Laptop 1.000 netto, 60 % betrieblich, anteilig: 60 % von 190,00 = 114,00. Vertrag 50 % von 19,00 = 9,50. Zusammen 123,50
  const nutzung = { gegenstand: "geraet", betrieblichProzent: 60, umsatzsteuer: "anteilig", einkommensteuer: "betrieb" };
  const buchungen = [
    anlage("2027-02-01", { abschreibung: "digital-1-jahr", netto: "1000,00", steuer: "190,00", gemischteNutzung: nutzung }),
    ausgabe("inland-19", "2027-02-02", { kategorie: "telekommunikation", netto: "100,00", steuer: "19,00", gemischteNutzung: { gegenstand: "vertrag", betrieblichProzent: 50 } }),
  ];
  assert.equal(kz(ustva("2027-Q1", QUARTAL, buchungen))["83"], "-123,50");
  assert.match(leseBuchhaltung(datei(2027, QUARTAL, buchungen)).hinweise.join(), /„einkommensteuer“ nicht geprüft/);
});
