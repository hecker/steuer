import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ANMELDUNG_AUSSCHLUESSE, SteuernFehler, berechneAnmeldung } from "../src/index.ts";

const ordner = join(import.meta.dirname, "../../../beispiel");
const HEUTE = "2027-01-01";
type Daten = any;

function rechne(datei: string, aendere: (d: Daten) => void = () => {}, heute = HEUTE) {
  const d = JSON.parse(readFileSync(join(ordner, datei), "utf8"));
  aendere(d);
  return berechneAnmeldung(JSON.stringify(d), heute);
}
const laden = (aendere?: (d: Daten) => void, heute?: string) => rechne("anmeldung-2027.json", aendere, heute);
const ug = (aendere?: (d: Daten) => void, heute?: string) => rechne("anmeldung-ug-2026.json", aendere, heute);

const eintrag = (e: ReturnType<typeof laden>, feld: string): string | null => {
  const treffer = e.felder.filter((f) => f.feld.startsWith(feld));
  assert.equal(treffer.length, 1, feld);
  return treffer[0]?.eintrag ?? null;
};
function bricht(was: () => unknown, muster: RegExp): void {
  assert.throws(was, (f: unknown) => f instanceof SteuernFehler && muster.test(f.message));
}

test("Keramikladen: Frist, Felder, Voranmeldung, USt-IdNr.", () => {
  const e = laden();
  // 01.02.2027 + 1 Monat = 01.03.2027, ein Montag
  assert.equal(e.frist.bis, "2027-03-01");
  assert.equal(e.warnung, null);
  // 2027 meldet jeder Gründer monatlich: Februar bis 10.03.2027, ein Mittwoch
  assert.deepEqual([e.voranmeldung.rhythmus, e.voranmeldung.ersteFrist?.bis], ["monat", "2027-03-10"]);
  assert.equal(eintrag(e, "Voranmeldungszeitraum"), "Monat");
  assert.ok(!e.hinweise.some((h) => /Bitte klären/.test(h)));
  assert.equal(eintrag(e, "Gründungsdatum"), "01.02.2027");
  assert.equal(eintrag(e, "Art der Gewinnermittlung"), "Einnahmenüberschussrechnung");
  assert.equal(eintrag(e, "Kleinunternehmer-Regelung"), "auf die Anwendung wird verzichtet");
  assert.equal(eintrag(e, "Versteuerung"), "nach vereinnahmten Entgelten (Ist)");
  assert.equal(eintrag(e, "Umsatzsteuer-Identifikationsnummer"), "wird benötigt");
  assert.equal(eintrag(e, "Summe der Umsätze")?.replaceAll("\u00a0", " "), "33.000,00 € für 2027, 45.000,00 € für 2028");
  assert.equal(eintrag(e, "Religion"), null);
  assert.equal(e.brief, null);
  assert.match(e.ustId[0] ?? "", /Kreuz im Fragebogen/);
});

test("UG: Frist ab Notartermin über Weihnachten, Lohnsteuer je Quartal, 2027 jeden Monat", () => {
  const e = ug();
  // 25.11. + 1 Monat = 25.12.2026 (Freitag, Feiertag), 26.12. Samstag und Feiertag, 27.12. Sonntag: Montag, 28.12.2026
  assert.deepEqual([e.frist.ab, e.frist.bis], ["2026-11-25", "2026-12-28"]);
  // 2026: erwartete Steuer −120 € ist höchstens 9.000 €: Quartal. 4. Quartal bis 10.01.2027 (Sonntag), also 11.01.2027
  assert.deepEqual([e.voranmeldung.rhythmus, e.voranmeldung.ersteFrist?.bis], ["quartal", "2027-01-11"]);
  assert.ok(e.hinweise.some((h) => /Ab Januar 2027 meldest du jeden Monat/.test(h)));
  // 400 € × 12 = 4.800 €: über 1.080 €, nicht über 5.000 €
  assert.deepEqual(e.lohnsteuer, { jahresbetragCent: 480_000, rhythmus: "Quartal" });
  assert.equal(eintrag(e, "Rechtsform"), "Unternehmergesellschaft (haftungsbeschränkt)");
  assert.equal(eintrag(e, "Jahresüberschuss"), null);
  assert.match(eintrag(e, "Zu versteuerndes Einkommen") ?? "", /^-1\.500,00/);
  assert.equal(eintrag(e, "Eintragung erfolgt"), "noch leer lassen");
  assert.ok(e.felder.every((f) => f.feld !== "Religion"));
  // Abgeschickt, aber keine Steuernummer: Nachfrage beim Finanzamt, nicht beim Bundeszentralamt
  assert.match(e.brief ?? "", /An das Finanzamt[\s\S]*am 10\.12\.2026 haben wir[\s\S]*§ 27a Abs\. 2 UStG/);
});

test("Frist: verpasst, am letzten Tag und Monatsende", () => {
  assert.match(ug((d) => { d.ustId.fragebogenAbgeschickt = null; }).warnung ?? "", /bis zum 28\.12\.2026 fällig/);
  assert.equal(ug((d) => { d.ustId.fragebogenAbgeschickt = null; }, "2026-12-28").warnung, null);
  // 31.01. + 1 Monat = 28.02.2027, ein Sonntag: Montag, 01.03.2027
  assert.equal(laden((d) => { d.beginn = "2027-01-31"; }).frist.bis, "2027-03-01");
  // 26.02. + 1 Monat = 26.03.2027, Karfreitag. Ostermontag ist der 29.03.: Dienstag, 30.03.2027
  assert.equal(laden((d) => { d.beginn = "2027-02-26"; }).frist.bis, "2027-03-30");
});

test("Landesfeiertag an der Frist für den Fragebogen", () => {
  // 06.12.2026 + 1 Monat = 06.01.2027, ein Mittwoch: Heilige Drei Könige, nur in einigen Ländern
  const e = laden((d) => { d.beginn = "2026-12-06"; });
  assert.equal(e.frist.bis, "2027-01-06");
  assert.equal(e.hinweise.filter((h) => /In einigen Bundesländern[\s\S]*06\.01\.2027/.test(h)).length, 1);
  assert.ok(!laden().hinweise.some((h) => /In einigen Bundesländern|Wochenenden und bundesweite/.test(h)));
});

test("Ist-Versteuerung: Grenze von 800.000 € ohne Umrechnung auf ein ganzes Jahr", () => {
  const mit = (jahr: string, mehr: (d: Daten) => void = () => {}) => laden((d) => { d.beginn = "2027-07-15"; d.umsatz.jahr = jahr; mehr(d); });
  // Auf zwölf Monate wären es 800.000,02 €. Seit 2025 zählt nur der geschätzte Umsatz bis 31.12.
  assert.equal(eintrag(mit("400000,01"), "Versteuerung"), "nach vereinnahmten Entgelten (Ist)");
  assert.ok(ug((d) => { d.umsatz.jahr = "400000,01"; d.umsatzsteuer.versteuerung = "ist"; }));
  assert.ok(mit("800000,00").hinweise.some((h) => /zählt dein geschätzter Umsatz bis 31\.12\./.test(h)));
  bricht(() => mit("800000,01"), /gibt es keine Ist-Versteuerung/);
  assert.equal(eintrag(mit("800000,01", (d) => { d.umsatzsteuer.versteuerung = "soll"; }), "Versteuerung"), "nach vereinbarten Entgelten (Soll)");
  // Freie Berufe mit EÜR: keine Grenze (§ 20 Satz 1 Nr. 3 UStG), mit Bilanz schon
  const frei = mit("800000,01", (d) => { d.art = "freiberufler"; });
  assert.ok(!frei.hinweise.some((h) => /geschätzter Umsatz bis 31/.test(h)));
  bricht(() => mit("800000,01", (d) => { d.art = "freiberufler"; d.gewinnermittlung = "bilanz"; }), /keine Ist-Versteuerung/);
});

const klein = (jahr: string, folgejahr = "24000,00", erwarteteSteuer = "0,00") => laden((d) => {
  d.umsatz = { jahr, folgejahr };
  d.umsatzsteuer = { art: "kleinunternehmer", nurSteuerfreieUmsaetze: false, erwarteteSteuer };
});

test("Kleinunternehmer: keine Umrechnung, keine Voranmeldung bis 25.000 €", () => {
  const e = klein("25000,00");
  assert.deepEqual([e.voranmeldung.rhythmus, e.voranmeldung.ersteFrist], ["keine", null]);
  assert.doesNotMatch(e.voranmeldung.grund, /Nach deiner Schätzung|Du erwartest/);
  assert.equal(eintrag(e, "Kleinunternehmer-Regelung"), "wird in Anspruch genommen");
  assert.equal(eintrag(e, "Voranmeldungszeitraum"), "leer lassen");
  assert.ok(e.felder.every((f) => f.feld !== "Versteuerung"));
  assert.ok(e.hinweise.some((h) => /ohne Umrechnung[\s\S]*du gibst Voranmeldungen ab/.test(h)));
});

test("Kleinunternehmer über der Grenze: ab dann Voranmeldungen, im nächsten Jahr gar nicht mehr", () => {
  for (const jahr of ["25000,01", "60000,00"]) {
    const e = klein(jahr);
    assert.match(e.voranmeldung.grund, /bis du 2027 über 25\.000,00\s€ kommst\. Ab dann gibst du Voranmeldungen ab/);
    assert.ok(e.hinweise.some((h) => /endet dann noch 2027[\s\S]*du gibst Voranmeldungen ab[\s\S]*2028 bist du dann das ganze Jahr kein Kleinunternehmer/.test(h)));
  }
  // Zweites Jahr: Grenze 100.000 €
  assert.ok(klein("20000,00", "100000,01").hinweise.some((h) => /Für 2028 schätzt du mehr als[\s\S]*du gibst Voranmeldungen ab[\s\S]*2029/.test(h)));
  assert.ok(!klein("20000,00", "100000,00").hinweise.some((h) => /Für 2028 schätzt/.test(h)));
});

test("Kleinunternehmer mit Einkauf im Ausland: meldet diese Zeiträume doch", () => {
  const e = klein("20000,00", "24000,00", "500,00");
  assert.match(e.voranmeldung.grund, /500,00\s€ Umsatzsteuer[\s\S]*trotzdem Voranmeldungen ab \(§ 18 Abs\. 4a UStG\)/);
  assert.ok(e.hinweise.some((h) => /^Ausnahme: [\s\S]*§ 13b UStG/.test(h)));
});

test("Hoher Überschuss 2026: Der Monat darf gewählt werden, 2027 ist er Pflicht", () => {
  const mit = (steuer: string, beginn = "2026-10-01") => laden((d) => { d.beginn = beginn; d.umsatzsteuer.erwarteteSteuer = steuer; });
  const wahl = (e: ReturnType<typeof laden>) => e.hinweise.some((h) => /Du darfst deshalb auch jeden Monat melden/.test(h));
  const hoch = mit("-20000,00");
  assert.deepEqual([hoch.voranmeldung.rhythmus, eintrag(hoch, "Voranmeldungszeitraum"), wahl(hoch)], ["quartal", null, true]);
  // Genau 9.000 € Überschuss sind nicht mehr als 9.000 €
  const genau = mit("-9000,00");
  assert.deepEqual([eintrag(genau, "Voranmeldungszeitraum"), wahl(genau)], ["Quartal", false]);
  assert.deepEqual([eintrag(mit("-9000,01"), "Voranmeldungszeitraum"), wahl(mit("-9000,01"))], [null, true]);
  const spaeter = mit("-20000,00", "2027-02-01");
  assert.deepEqual([eintrag(spaeter, "Voranmeldungszeitraum"), wahl(spaeter)], ["Monat", false]);
});

test("Nur steuerfreie Umsätze: kein Kreuz vorgeben, je Quartal", () => {
  const e = laden((d) => { d.art = "freiberufler"; d.umsatzsteuer.nurSteuerfreieUmsaetze = true; d.umsatzsteuer.erwarteteSteuer = "0,00"; });
  assert.equal(eintrag(e, "Kleinunternehmer-Regelung"), null);
  assert.equal(e.voranmeldung.rhythmus, "quartal");
  assert.ok(!e.hinweise.some((h) => /Gewerbe meldest du/.test(h)));
});

test("Lohnsteuer: Stufen", () => {
  const rhythmus = (monat: string) => ug((d) => { d.beschaeftigte.lohnsteuerErsterMonat = monat; }).lohnsteuer?.rhythmus;
  // 90 × 12 = 1.080 €, 90,01 × 12 = 1.080,12 €, 416,66 × 12 = 4.999,92 €, 416,67 × 12 = 5.000,04 €
  assert.deepEqual(["90,00", "90,01", "416,66", "416,67"].map(rhythmus), ["Jahr", "Quartal", "Quartal", "Monat"]);
  assert.equal(eintrag(laden(), "Zahl der Arbeitnehmer"), "0");
  // Nur Minijobs mit 2 %: nichts an das Finanzamt. Minijobs mit Lohnsteuer oder daneben anderes Personal: schon.
  const minijobs = (davonMinijobs: number, monat: string) => ug((d) => { Object.assign(d.beschaeftigte, { anzahl: 2, davonMinijobs, lohnsteuerErsterMonat: monat }); });
  assert.equal(minijobs(2, "0,00").lohnsteuer?.rhythmus, "keine");
  assert.doesNotMatch(eintrag(minijobs(2, "0,00"), "Voraussichtliche Lohnsteuer") ?? "", /Jahr|keine/);
  assert.equal(minijobs(2, "10,00").lohnsteuer?.rhythmus, "Jahr");
  assert.equal(minijobs(1, "0,00").lohnsteuer?.rhythmus, "Jahr");
});

test("Personal genau ein Jahr später: der maßgebende Monat bleibt offen", () => {
  const offen = (beginn: string) => ug((d) => { d.beschaeftigte.beginn = beginn; }).offeneRechtsfragen.some((h) => /ersten vollen Monat nach der Eröffnung/.test(h));
  assert.equal(offen("2026-12-15"), false);
  assert.equal(offen("2027-12-01"), true);
});

test("USt-IdNr. kommt nicht: das richtige Schreiben je Stand", () => {
  const stand = (s: object) => laden((d) => { d.beginn = "2026-10-01"; Object.assign(d.ustId, { fragebogenAbgeschickt: "2026-10-05", ...s }); });
  // Im Schreiben steht der Mensch, nicht nur der Name des Betriebs. Bei Gesellschaften reicht die Firma.
  assert.match(stand({}).brief ?? "", /\nName: \[Vor- und Nachname eintragen\]\nBetrieb: /);
  assert.match(ug().brief ?? "", /\nFirma: (?![\s\S]*Betrieb: )/);
  assert.match(stand({}).brief ?? "", /^An das Finanzamt[\s\S]*Steuernummer liegt mir noch nicht vor/);
  assert.match(stand({ steuernummerErhalten: true }).brief ?? "", /^An das\nBundeszentralamt für Steuern[\s\S]*ich beantrage eine Umsatzsteuer-Identifikationsnummer/);
  const nachfrage = stand({ steuernummerErhalten: true, antragBzst: "2026-11-02" });
  assert.match(nachfrage.brief ?? "", /^An das Finanzamt[\s\S]*am 02\.11\.2026 habe ich beim Bundeszentralamt/);
  assert.equal(stand({ brauche: false, steuernummerErhalten: true }).brief, null);
  // Ohne USt-IdNr. bleibt die Frage nach der Steuernummer
  assert.doesNotMatch(stand({ brauche: false }).brief ?? "", /Identifikationsnummer nach|27a/);
  bricht(() => stand({ antragBzst: "2027-01-02", steuernummerErhalten: true }), /Zukunft/);
});

test("Eintragung nach dem Fragebogen: eigene Frist", () => {
  // 15.12.2026 + 1 Monat = 15.01.2027, ein Freitag
  const e = ug((d) => { d.gesellschaft.eintragung = "2026-12-15"; });
  assert.ok(e.hinweise.some((h) => /bis zum 15\.01\.2027/.test(h)));
  assert.match(eintrag(e, "Eintragung erfolgt") ?? "", /^15\.12\.2026/);
});

test("Abbruch statt falscher Angaben", () => {
  for (const [frage, [text]] of Object.entries(ANMELDUNG_AUSSCHLUESSE)) {
    assert.throws(() => laden((d) => { d.ausschluss[frage] = true; }), (f: unknown) => f instanceof SteuernFehler && f.message.includes(text));
    bricht(() => laden((d) => { delete d.ausschluss[frage]; }), new RegExp(frage));
  }
  // Wer schon vermietet, muss die neue Tätigkeit trotzdem melden.
  bricht(() => laden((d) => { d.ausschluss.weitererBetrieb = true; }), /trotzdem innerhalb eines Monats.*§ 138/);
  bricht(() => ug((d) => { d.beginn = "2026-11-24"; }), /vor dem Notartermin/);
  bricht(() => ug((d) => { d.gesellschaft.eintragung = "2026-11-24"; }), /„eintragung“ liegt vor/);
  bricht(() => ug((d) => { d.gewinnermittlung = "euer"; }), /machen immer eine Bilanz/);
  bricht(() => laden((d) => { d.gesellschaft = { notartermin: "2027-01-04", eintragung: null }; }), /nur bei GmbH und UG/);
  bricht(() => laden((d) => { d.beginn = "2025-12-31"; }), /2025 wird nicht unterstützt/);
  bricht(() => laden((d) => { delete d.beschaeftigte; }), /„beschaeftigte“ fehlt/);
  bricht(() => laden((d) => { d.ustId.steuernummerErhalten = true; }), /Ohne abgeschickten Fragebogen/);
  bricht(() => laden((d) => { d.umsatzsteuer.art = "kleinunternehmer"; }), /„versteuerung“ gibt es bei Kleinunternehmern nicht/);
  bricht(() => laden((d) => { d.umsatzsteuer.nurSteuerfreieUmsaetze = true; }), /erwarteteSteuer/);
  bricht(() => ug((d) => { d.beschaeftigte.davonMinijobs = 3; }), /davonMinijobs/);
  bricht(() => laden((d) => { d.unbekannt = 1; }), /unbekannt/);
});
