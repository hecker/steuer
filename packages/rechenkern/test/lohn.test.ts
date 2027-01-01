import assert from "node:assert/strict";
import { test } from "node:test";
import { GEHALT_AUSSCHLUESSE, KEIN_MINIJOB_AUSSCHLUESSE, LOHN_AUSSCHLUESSE, type Lohnvorbereitung, bereiteLohnVor } from "../src/index.ts";
import { angaben, rechne as gmbh } from "./gmbh-hilfe.ts";
import { IST, ausgabe, bricht, euer, kzEuer } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const nein = (fragen: object): Felder => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const ANGESTELLT = { ...LOHN_AUSSCHLUESSE, ...KEIN_MINIJOB_AUSSCHLUESSE };
const ALLE = { ...ANGESTELLT, ...GEHALT_AUSSCHLUESSE };
const FRAGEN: Record<string, object> = { minijob: LOHN_AUSSCHLUESSE, angestellt: ANGESTELLT, geschaeftsfuehrung: ALLE };

const bereite = (beschaeftigung: Felder, rest: Felder = {}, heute = "2027-01-01"): Lohnvorbereitung => bereiteLohnVor(JSON.stringify({
  format: "steuern-lohn/1", arbeitgeber: "Test (erfunden)", rechtsform: beschaeftigung["art"] === "geschaeftsfuehrung" ? "gmbh" : "einzelunternehmen", beginn: "2027-03-01",
  bereitsArbeitgeber: false, sofortmeldung: false, beschaeftigung, ausschluss: nein(FRAGEN[String(beschaeftigung["art"])] ?? {}), ...rest,
}), heute);
const minijob = (monatslohn: string, wochenstunden: string, rest: Felder = {}, oben: Felder = {}): Lohnvorbereitung =>
  bereite({ art: "minijob", monatslohn, wochenstunden, gesetzlichKrankenversichert: true, ...rest }, oben);
const angestellt = (monatslohn: string, wochenstunden: string, oben: Felder = {}): Lohnvorbereitung => bereite({ art: "angestellt", monatslohn, wochenstunden }, oben);
const gehalt = (rest: Felder = {}, oben: Felder = {}, heute?: string): Lohnvorbereitung => bereite({
  art: "geschaeftsfuehrung", monatsgehalt: "3000,00", weitereGehaelter: "0,00", beschlussAm: "2027-02-01", vertragAm: "2027-02-02", anteil: "60", sperrminoritaet: "keine", gewinnVorGehalt: "80000,00", ...rest,
}, oben, heute);
const bis = (v: Lohnvorbereitung, text: RegExp): string | null | undefined => v.schritte.find((s) => text.test(s.text))?.bis;

test("Minijob: Grenze und Mindestlohn", () => {
  // 14,60 € × 130 / 3 = 632,67 €, aufgerundet 633 € (§ 8 Abs. 1a SGB IV)
  assert.equal(minijob("633,00", "10,00").minijobGrenzeCent, 63300);
  bricht(() => minijob("633,01", "10,00"), /über der Minijob-Grenze von 633,00 €/);
  // 10 Stunden: 632,666… € → mindestens 632,67 €
  assert.equal(minijob("632,67", "10,00").mindestlohnMonatCent, 63267);
  bricht(() => minijob("632,66", "10,00"), /mindestens 632,67 €/);
  // 10,01 Stunden: 14,60 × 10,01 × 13 / 3 = 633,30 €. Mehr Stunden passen nicht in einen Minijob
  bricht(() => minijob("633,00", "10,01"), /mindestens 633,30 €/);
});

test("Minijob: Kosten im Monat", () => {
  // 540,00 €: Krankenversicherung 14,6 + 2,9 = 17,5 % = 94,50 €, Rente 15 % = 81,00 €, Pauschsteuer 2 % = 10,80 €. Zusammen 726,30 €
  const { kosten } = minijob("540,00", "8,00");
  assert.deepEqual(kosten?.posten.map((p) => [p.satz, p.cent]), [["17,5 %", 9450], ["15 %", 8100], ["2 %", 1080]]);
  assert.equal(kosten?.summeCent, 72630);
  // ohne gesetzliche Krankenversicherung: 540,00 + 81,00 + 10,80 = 631,80 €
  const privat = minijob("540,00", "8,00", { gesetzlichKrankenversichert: false });
  assert.equal(privat.kosten?.summeCent, 63180);
  assert.match(privat.hinweise.join("\n"), /private Versicherung/);
  assert.match(privat.offeneRechtsfragen.join("\n"), /Umlagen für 2027/);
});

test("Anstellung: Abgrenzung zum Minijob und Übergangsbereich", () => {
  bricht(() => angestellt("633,00", "10,00"), /Das ist ein Minijob/);
  assert.equal(angestellt("633,01", "10,00").kosten, null);
  assert.match(angestellt("2000,00", "20,00").hinweise.join("\n"), /Übergangsbereich/);
  assert.doesNotMatch(angestellt("2000,01", "20,00").hinweise.join("\n"), /Übergangsbereich/);
  // 40 Stunden: 14,60 × 40 × 13 / 3 = 2.530,666… € → 2.530,67 €
  assert.equal(angestellt("2530,67", "40,00").mindestlohnMonatCent, 253067);
  bricht(() => angestellt("2530,66", "40,00"), /mindestens 2\.530,67 €/);
  bricht(() => angestellt("9000,00", "60,01"), /über 60 Stunden/);
});

test("Erste Anstellung: Liste mit Tagen", () => {
  const v = angestellt("2600,00", "40,00", { beginn: "2027-01-31", sofortmeldung: true });
  assert.equal(bis(v, /^Sofortmeldung/), "2027-01-31");
  assert.equal(bis(v, /Teil 1.*auf Papier mit Unterschrift/), "2027-01-31");
  assert.equal(bis(v, /Teil 2/), "2027-02-07");
  // ein Monat nach dem 31.01. ist der letzte Tag im Februar
  assert.equal(bis(v, /Teil 3/), "2027-02-28");
  // vier Wochen und sechs Wochen nach dem 31.01.
  assert.equal(bis(v, /^Berufsgenossenschaft/), "2027-02-28");
  assert.equal(bis(v, /^Anmeldung an die Krankenkasse/), "2027-03-14");
  // § 10 DEÜV: 15. Februar, § 28a Abs. 2a SGB IV: 16. Februar
  assert.equal(bis(v, /^Jahresmeldung zur Sozialversicherung an die Krankenkasse/), "2028-02-15");
  assert.equal(bis(v, /Jahresmeldung zur Unfallversicherung/), "2028-02-16");
  // 29.02.2028 ist ein Dienstag
  assert.equal(bis(v, /^Lohnsteuerbescheinigung/), "2028-02-29");
  assert.notEqual(bis(v, /^Betriebsnummer/), undefined);

  const erfahren = angestellt("2600,00", "40,00", { bereitsArbeitgeber: true });
  for (const schritt of [/^Betriebsnummer/, /^Berufsgenossenschaft/, /^Sofortmeldung/]) assert.equal(bis(erfahren, schritt), undefined);
  const mini = minijob("540,00", "8,00");
  assert.notEqual(bis(mini, /^Anmeldung an die Minijob-Zentrale/), undefined);
  assert.equal(bis(mini, /^Jahresmeldung zur Sozialversicherung an die Minijob-Zentrale/), "2028-02-15");
  assert.equal(bis(mini, /^Lohnsteuerbescheinigung/), undefined);
  // Ohne Versicherungspflicht gibt es nichts zu melden
  assert.equal(bis(gehalt(), /Jahresmeldung/), undefined);
});

test("Geschäftsführung: Faustregel zum Gewinn", () => {
  // 3.000 × 12 = 36.000 €. 80.000 − 36.000 = 44.000 €
  const v = gehalt();
  assert.deepEqual(v.gehalt, { gehaelterJahrCent: 3600000, gewinnDanachCent: 4400000, faustregelErfuellt: true, sozialabgabenHoechstensCent: null, beherrschend: "ja", sozialversicherung: "in-der-regel-nicht" });
  assert.deepEqual(v.fehlt, []);
  // Genau gleich viel reicht: 72.000 − 36.000 = 36.000 €
  assert.equal(gehalt({ gewinnVorGehalt: "72000,00" }).gehalt?.faustregelErfuellt, true);
  const knapp = gehalt({ gewinnVorGehalt: "71999,99" });
  assert.equal(knapp.gehalt?.faustregelErfuellt, false);
  assert.match(knapp.ergebnis.join("\n"), /hilft dir dann nicht/);
  // Mit Versicherungspflicht kommt der Anteil der Firma an den Sozialabgaben dazu. 72.000 − 36.000 − 36.000 = 0 €: Dafür bleibt nichts
  const pflicht = gehalt({ anteil: "10", gewinnVorGehalt: "72000,00" });
  assert.deepEqual([pflicht.gehalt?.faustregelErfuellt, pflicht.gehalt?.sozialabgabenHoechstensCent], [null, 0]);
  assert.match(pflicht.ergebnis.join("\n"), /Nur wenn er höchstens 0,00 € im Jahr beträgt/);
  // 80.000 − 36.000 − 36.000 = 8.000 €
  assert.equal(gehalt({ anteil: "10" }).gehalt?.sozialabgabenHoechstensCent, 800000);
  // Schon ohne diesen Anteil zu wenig: nicht erfüllt
  assert.equal(gehalt({ anteil: "10", gewinnVorGehalt: "71999,99" }).gehalt?.faustregelErfuellt, false);
  // Selbst frei, aber ein zweites Gehalt kann pflichtig sein: (3.000 + 100) × 12 = 37.200 €. 80.000 − 2 × 37.200 = 5.600 €
  const zwei = gehalt({ weitereGehaelter: "100,00" });
  assert.deepEqual([zwei.gehalt?.faustregelErfuellt, zwei.gehalt?.sozialabgabenHoechstensCent], [null, 560000]);
  // Zwei Gehälter: (3.000 + 1.000) × 12 = 48.000 €, es bleiben 32.000 €
  assert.equal(gehalt({ weitereGehaelter: "1000,00" }).gehalt?.faustregelErfuellt, false);
  assert.equal(gehalt({ gewinnVorGehalt: "-5000,00" }).gehalt?.gewinnDanachCent, -4100000);
  assert.equal(gehalt({ gewinnVorGehalt: null }).gehalt?.faustregelErfuellt, null);
});

test("Geschäftsführung: Anteil, Sperrminorität und Sozialversicherung", () => {
  const status = (anteil: string, sperrminoritaet: string): unknown[] => {
    const g = gehalt({ anteil, sperrminoritaet }).gehalt;
    return [g?.beherrschend, g?.sozialversicherung];
  };
  assert.deepEqual(status("50,01", "keine"), ["ja", "in-der-regel-nicht"]);
  assert.deepEqual(status("50", "keine"), ["moeglich", "in-der-regel-nicht"]);
  assert.deepEqual(status("49,99", "keine"), ["moeglich", "in-der-regel-ja"]);
  assert.deepEqual(status("49,99", "teilweise"), ["moeglich", "in-der-regel-ja"]);
  assert.deepEqual(status("20", "umfassend"), ["moeglich", "in-der-regel-nicht"]);
  // Mit Pflicht kommen Betriebsnummer und Krankenkasse dazu
  assert.equal(bis(gehalt(), /^Betriebsnummer/), undefined);
  assert.notEqual(bis(gehalt({ anteil: "40" }), /^Betriebsnummer/), undefined);
  bricht(() => gehalt({ anteil: "40", monatsgehalt: "633,00" }), /Minijob in der Geschäftsführung/);
  assert.equal(gehalt({ anteil: "40", monatsgehalt: "633,01" }).gehalt?.sozialversicherung, "in-der-regel-ja");
});

test("Geschäftsführung: alles muss vor dem Beginn vereinbart sein", () => {
  assert.match(gehalt({ vertragAm: null, beschlussAm: null }).fehlt.join("\n"), /Beschluss[\s\S]*Anstellungsvertrag/);
  assert.deepEqual(gehalt({ vertragAm: "2027-02-28" }).fehlt, []);
  for (const feld of ["vertragAm", "beschlussAm"]) bricht(() => gehalt({ [feld]: "2027-03-01" }), new RegExp(`„${feld}“ \\(01\\.03\\.2027\\) liegt nicht vor „beginn“.*verdeckte Gewinnausschüttung`));
  assert.match(gehalt({ vertragAm: null }, {}, "2027-03-01").hinweise.join("\n"), /nicht rückwirkend nachholen/);
  assert.match(gehalt({ anteil: "100", befreiung181: false }).fehlt.join("\n"), /§ 181 BGB/);
  assert.deepEqual(gehalt({ anteil: "100", befreiung181: true }).fehlt, []);
  bricht(() => gehalt({ anteil: "100" }), /befreiung181/);
  bricht(() => gehalt({ befreiung181: true }), /nur bei einem Anteil von 100 %/);
  bricht(() => gehalt({}, { rechtsform: "freiberufler" }), /Geschäftsführergehalt gibt es nur bei GmbH und UG/);
  bricht(() => gehalt({ anteil: "0" }), /größer als 0/);
});

test("Lohn: nicht unterstützte Fälle und Tippfehler brechen ab", () => {
  for (const k of Object.keys(LOHN_AUSSCHLUESSE)) bricht(() => minijob("540,00", "8,00", {}, { ausschluss: { ...nein(LOHN_AUSSCHLUESSE), [k]: true } }), new RegExp(`„${k}“.*nicht unterstützt`));
  for (const k of Object.keys(ALLE)) bricht(() => gehalt({}, { ausschluss: { ...nein(ALLE), [k]: true } }), new RegExp(`„${k}“.*nicht unterstützt`));
  for (const k of Object.keys(LOHN_AUSSCHLUESSE)) bricht(() => minijob("540,00", "8,00", {}, { ausschluss: { ...nein(LOHN_AUSSCHLUESSE), [k]: undefined } }), new RegExp(k));
  // Studium und Rente gehen im Minijob, sonst nicht
  bricht(() => minijob("540,00", "8,00", {}, { ausschluss: nein(ANGESTELLT) }), /studiumOderRente/);
  bricht(() => angestellt("2600,00", "40,00", { ausschluss: { ...nein(ANGESTELLT), studiumOderRente: true } }), /„studiumOderRente“.*nicht unterstützt/);
  bricht(() => angestellt("2600,00", "40,00", { ausschluss: nein(LOHN_AUSSCHLUESSE) }), /studiumOderRente/);
  bricht(() => minijob("540,00", "8,00", { monatslon: "1,00" }), /monatslon/);
  bricht(() => minijob("540,00", "8,00", {}, { beginn: "2026-12-01" }), /2026/);
  bricht(() => minijob("540,00", "8,00", {}, { beginn: "2028-01-01" }), /2028/);
});

// Die vier Zahlungen, die aus einer fremden Lohnabrechnung entstehen. Brutto 2.600,00 €:
// netto 1.800,00 €, Lohnsteuer 250,00 €, Krankenkasse 1.096,00 € (550,00 € Abzug, 546,00 € Anteil der Firma). Zusammen 3.146,00 € = 2.600,00 + 546,00
const ABRECHNUNG: [string, string, string][] = [
  ["Lohn Juni, netto", "2026-06-30", "1800,00"],
  ["Krankenkasse, Sozialabgaben Juni", "2026-06-26", "1096,00"],
  ["Finanzamt, Lohnsteuer 2. Quartal", "2026-07-10", "250,00"],
];
const personal = ([text, tag, netto]: [string, string, string], rest: Felder = {}): Felder => ausgabe("ohne-umsatzsteuer", tag, { kategorie: "personal", text, netto, ...rest });

test("Löhne aus fremder Abrechnung in der EÜR: alle Zahlungen zählen, am Tag der Zahlung", () => {
  const e = euer(2026, IST, ABRECHNUNG.map((z) => personal(z)));
  assert.equal(kzEuer(e)["120"], "3146,00");
  assert.doesNotMatch(JSON.stringify(e.hinweise), /privat|Nebenleistung|Einkommensteuer/);
  // Minijob 540,00 € und 186,30 € an die Minijob-Zentrale (94,50 + 81,00 + 10,80)
  const mini = euer(2026, IST, [personal(["Lohn März", "2026-03-31", "540,00"]), personal(["Minijob-Zentrale, Beiträge und Pauschsteuer", "2026-03-27", "186,30"])]);
  assert.equal(kzEuer(mini)["120"], "726,30");
});

test("Löhne in der EÜR: Jahreswechsel", () => {
  const dezember = { rechnungsdatum: "2025-12-31", leistungsdatum: "2025-12-31" };
  // Lohnsteuer für das 4. Quartal 2025, fällig und gezahlt am 12.01.2026, weil der 10. ein Samstag ist: mehr als zehn Tage, zählt 2026
  const spaet = personal(["Finanzamt, Lohnsteuer 4. Quartal", "2026-01-12", "250,00"], dezember);
  assert.equal(kzEuer(euer(2026, IST, [spaet]))["120"], "250,00");
  // Lohn für Dezember, fällig und gezahlt am 05.01.2026: zählt mit „wiederkehrend“ noch 2025
  const lohn = personal(["Lohn Dezember", "2026-01-05", "1800,00"], { ...dezember, wiederkehrend: { gehoertZuJahr: 2025, faelligkeit: "2026-01-05" } });
  assert.equal(kzEuer(euer(2025, IST, [lohn]))["120"], "1800,00");
  assert.equal(kzEuer(euer(2026, IST, [lohn]))["120"], undefined);
  // Ohne die Angabe fragt das Programm nach
  assert.match(euer(2026, IST, [personal(["Lohn Dezember", "2026-01-05", "1800,00"], dezember)]).hinweise.join("\n"), /regelmäßig wiederkehrende Zahlung/);
});

test("Löhne aus fremder Abrechnung im Jahresabschluss: offene Lohnsteuer und Anteil der Firma", () => {
  const dezember = ABRECHNUNG.map(([text, , netto]) => personal([text.replace("Juni", "Dezember").replace("2.", "4."), "2026-12-28", netto]));
  // Die Lohnsteuer 250,00 € ist erst am 11.01.2027 fällig: keine Zahlung, am 31.12. offen. Bank 30.000 − 1.800 − 1.096 = 27.104 €
  const offen = dezember.map((b, i) => (i === 2 ? { ...b, zahlungsdatum: null } : b));
  const a = gmbh(offen, angaben("27104,00", { sozialabgaben: "546,00", arbeitnehmer: 1 }));
  const saldo = (konto: string): number | undefined => a.saldenliste.find((s) => s.konto === konto)?.saldoCent;
  // Löhne 3.146,00 − 546,00 = 2.600,00 €, das Brutto
  assert.deepEqual([saldo("6000"), saldo("6010"), saldo("2430")].map((x) => Math.abs(x ?? 0)), [260000, 54600, 25000]);
  assert.doesNotMatch(a.hinweise.join("\n"), /„sozialabgaben“ ist 0,00/);
  // Ohne den Anteil der Firma weist das Programm darauf hin. Mehr als alle Personalkosten bricht ab
  assert.match(gmbh(offen, angaben("27104,00")).hinweise.join("\n"), /„sozialabgaben“ ist 0,00/);
  bricht(() => gmbh(offen, angaben("27104,00", { sozialabgaben: "3146,01" })), /höher als alle Personalkosten/);
});
