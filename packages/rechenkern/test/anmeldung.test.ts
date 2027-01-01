import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { jahresumsatz } from "../src/anmeldung/anmeldung.ts";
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
  // 33.000 € in 11 Monaten: 3.000 × 12 = 36.000 €. Nach Tagen 33.000 × 365 ÷ 334 = 36.062,87 €, das ist mehr und zählt nicht.
  assert.equal(e.jahresumsatzCent, 3_600_000);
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

test("Umrechnung auf ein Jahr: der niedrigere Weg zählt", () => {
  // Ab 15.07.: 6 Monate, × 2. Nach Tagen 365 ÷ 170, das ist mehr.
  assert.equal(jahresumsatz(40_000_000, "2026-07-15"), 80_000_000);
  // Ab 01.07.: nach Monaten 802.000 €. Nach Tagen 401.000 × 365 ÷ 184 = 795.461,96 €, das ist weniger.
  assert.equal(jahresumsatz(40_100_000, "2026-07-01"), 79_546_196);
  assert.equal(jahresumsatz(12_345, "2027-01-01"), 12_345);
});

test("Ist-Versteuerung: Grenze von 800.000 €", () => {
  const mit = (jahr: string, mehr: (d: Daten) => void = () => {}) => laden((d) => { d.beginn = "2027-07-15"; d.umsatz.jahr = jahr; mehr(d); });
  assert.equal(mit("400000,00").jahresumsatzCent, 80_000_000);
  bricht(() => mit("400000,01"), /gibt es keine Ist-Versteuerung/);
  assert.equal(eintrag(mit("400000,01", (d) => { d.umsatzsteuer.versteuerung = "soll"; }), "Versteuerung"), "nach vereinbarten Entgelten (Soll)");
  // Freie Berufe mit EÜR: keine Grenze (§ 20 Satz 1 Nr. 3 UStG), mit Bilanz schon
  assert.ok(mit("400000,01", (d) => { d.art = "freiberufler"; }));
  bricht(() => mit("400000,01", (d) => { d.art = "freiberufler"; d.gewinnermittlung = "bilanz"; }), /keine Ist-Versteuerung/);
});

test("Kleinunternehmer: keine Umrechnung, Hinweis über 25.000 €, keine Voranmeldung", () => {
  const klein = (jahr: string, folgejahr = "24000,00") => laden((d) => {
    d.umsatz = { jahr, folgejahr };
    d.umsatzsteuer = { art: "kleinunternehmer", nurSteuerfreieUmsaetze: false, erwarteteSteuer: "0,00" };
  });
  const e = klein("25000,00");
  assert.equal(e.voranmeldung.rhythmus, "keine");
  assert.equal(e.voranmeldung.ersteFrist, null);
  assert.equal(eintrag(e, "Kleinunternehmer-Regelung"), "wird in Anspruch genommen");
  assert.ok(e.felder.every((f) => f.feld !== "Versteuerung"));
  assert.ok(e.hinweise.some((h) => /ohne Umrechnung/.test(h)));
  assert.ok(klein("25000,01").hinweise.some((h) => /endet dann noch 2027/.test(h)));
  assert.ok(klein("20000,00", "100000,01").hinweise.some((h) => /Für 2028 schätzt du mehr als/.test(h)));
  assert.ok(!klein("20000,00", "100000,00").hinweise.some((h) => /Für 2028 schätzt/.test(h)));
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
});

test("USt-IdNr. kommt nicht: das richtige Schreiben je Stand", () => {
  const stand = (s: object) => laden((d) => { d.beginn = "2026-10-01"; Object.assign(d.ustId, { fragebogenAbgeschickt: "2026-10-05", ...s }); });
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
