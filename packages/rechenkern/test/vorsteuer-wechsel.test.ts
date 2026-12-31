import assert from "node:assert/strict";
import { test } from "node:test";
import { leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, am, anlage, ausgabe, bricht, datei, einnahme, euer, kz, kzEuer, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const NEU = { umsatzsteuerSeit: "2026-01-01" };
const NIE = { umsatzsteuerSeit: "immer" };
const SOLL = { ...IST, umsatzsteuer: "soll" };
/** 1.000 € netto, geleistet am 20.12.2025, Rechnung und Zahlung am 05.01.2026 */
const dezember = (rest: Felder = {}, fall = "inland-19"): Felder =>
  ausgabe(fall, "2026-01-05", { netto: "1000,00", ...(fall === "inland-19" ? { steuer: "190,00" } : {}), leistungsdatum: "2025-12-20", ...rest });
/** Am 10.02.2026 geleistet, am 10.12.2025 bezahlt */
const voraus = (netto: string, steuer: string, rest: Felder = {}): Felder => ausgabe("inland-19", "2026-02-10", { netto, steuer, zahlungsdatum: "2025-12-10", ...rest });
const hinweise = (jahr: number, firma: Felder, b: Felder[]): string => leseBuchhaltung(datei(jahr, firma, b)).hinweise.join("\n");

test("Leistung als Kleinunternehmer, Rechnung nach dem Wechsel: Die 190 € sind keine Vorsteuer", () => {
  for (const firma of [IST, SOLL]) {
    bricht(() => ustva("2026-Q1", firma, [dezember()]), /Seit wann gilt für dich die normale Besteuerung.*„b1“.*umsatzsteuerSeit/);
    assert.equal(ustva("2026-Q1", { ...firma, ...NIE }, [dezember()]).vorauszahlungCent, -190_00);
    assert.equal(ustva("2026-Q1", { ...firma, ...NEU }, [dezember()]).vorauszahlungCent, 0);
    assert.equal(ustva("2026-Q1", firma, [dezember({ kaufAlsKleinunternehmer: true })]).vorauszahlungCent, 0);
    // Andere Zeiträume hängen nicht davon ab.
    assert.equal(ustva("2026-Q2", firma, [dezember()]).nullmeldung, true);
  }
  // EÜR: Als Kleinunternehmer zählen 1.190 € Kosten. Ohne Angabe wie bisher, mit Hinweis.
  const e = euer(2026, { ...IST, ...NEU }, [dezember()]);
  assert.deepEqual([e.gewinnCent, e.ausgaben.map((p) => p.betragCent)], [-1190_00, [1190_00]]);
  assert.deepEqual(euer(2026, IST, [dezember()]).ausgaben.map((p) => p.betragCent).sort(), [1000_00, 190_00].sort());
  assert.match(hinweise(2026, IST, [dezember()]), /damals kein Kleinunternehmer\. Die Voranmeldung für den betroffenen Zeitraum bricht ab/);
});

test("Eine Antwort bei der Firma reicht für alle Buchungen", () => {
  const alle = [dezember(), dezember({}, "13b-drittland-19"), dezember({}, "eu-erwerb-19"), dezember({ korrektur: true, rechnungBezahlt: false, netto: "-100,00", steuer: "-19,00", leistungsdatum: "2026-01-05" }),
    ausgabe("eu-erwerb-19", "2026-02-10", { netto: "100,00", rechnungsdatum: "2025-12-30" }),
    einnahme("regel-19", "2026-02-10", { netto: "1000,00", steuer: "190,00", zahlungsdatum: "2025-12-20" })];
  assert.throws(() => ustva("2026-Q1", IST, alle), (f: Error) => (f.message.match(/Seit wann/g) ?? []).length === 1);
  // 66: 190 − 19 = 171. § 13b und EU-Erwerb gleichen sich aus.
  const { 66: vorsteuer, 83: rest } = kz(ustva("2026-Q1", { ...IST, ...NIE }, alle));
  assert.deepEqual([vorsteuer, rest], ["171,00", "-171,00"]);
  assert.equal(hinweise(2026, { ...IST, ...NIE }, alle.slice(0, 3)), "");
});

test("§ 13b: Die Steuer bleibt, der Abzug fällt weg", () => {
  assert.deepEqual(kz(ustva("2026-Q1", { ...IST, ...NEU }, [dezember({}, "13b-drittland-19")])), { 83: "190,00", 84: "1000", 85: "190,00" });
  // Als normaler Unternehmer bezogen, Rechnung erst als Kleinunternehmer: Vorsteuer wäre noch abziehbar.
  bricht(() => ustva("2026-Q1", { ...KLEIN, ...NEU }, [dezember({}, "13b-drittland-19")]), /Kauf vor der Kleinunternehmerregelung/);
  assert.equal(ustva("2026-Q1", { ...KLEIN, ...NIE }, [dezember({}, "13b-drittland-19")]).vorauszahlungCent, 190_00);
});

test("EU-Ware: als Kleinunternehmer geliefert oder berechnet bricht ab", () => {
  bricht(() => ustva("2026-Q1", { ...IST, ...NEU }, [dezember({}, "eu-erwerb-19")]), /Erwerbsschwelle/);
  const spaetGeliefert = ausgabe("eu-erwerb-19", "2026-02-10", { netto: "1000,00", rechnungsdatum: "2025-12-30" });
  bricht(() => ustva("2026-Q1", { ...IST, ...NEU }, [spaetGeliefert]), /als du Kleinunternehmer warst, die Ware erst nach dem Wechsel/);
  bricht(() => ustva("2026-Q1", IST, [spaetGeliefert]), /Warst du an dem Tag Kleinunternehmer/);
  assert.equal(ustva("2026-Q1", { ...IST, ...NIE }, [spaetGeliefert]).nullmeldung, true);
  // Gegenrichtung: Die Datei wird jetzt gelesen, nur der Zeitraum bricht ab.
  bricht(() => ustva("2026-Q1", { ...KLEIN, ...NEU }, [dezember({}, "eu-erwerb-19")]), /Kauf vor der Kleinunternehmerregelung/);
  assert.equal(euer(2026, { ...KLEIN, ...NEU }, [dezember({}, "eu-erwerb-19")]).gewinnCent, -1000_00);
});

test("Gegenrichtung: Leistung als normaler Unternehmer, Rechnung als Kleinunternehmer", () => {
  bricht(() => ustva("2026-Q1", KLEIN, [dezember()]), /Seit wann gilt für dich die Kleinunternehmerregelung/);
  bricht(() => ustva("2026-Q1", { ...KLEIN, ...NEU }, [dezember()]), /noch abziehbar/);
  assert.equal(ustva("2026-Q1", { ...KLEIN, ...NIE }, [dezember()]).abgabe.noetig, false);
  // Rabatt in derselben Rechnung ist keine Gutschrift.
  const rabatt = dezember({ netto: "-100,00", steuer: "-7,00", steuerfall: "inland-7", negativerTeil: true });
  assert.throws(() => ustva("2026-Q1", { ...KLEIN, ...NEU }, [dezember(), rabatt]), (f: Error) => /„b1“, „b2“\. Die Vorsteuer daraus/.test(f.message) && !/Gutschrift/.test(f.message));
  assert.equal(ustva("2026-Q1", { ...IST, ...NEU }, [dezember(), rabatt]).vorauszahlungCent, 0);
  // 1.000 € Kosten und 190 € gezahlte Vorsteuer statt 1.190 € Kosten
  assert.deepEqual(euer(2026, { ...KLEIN, ...NEU }, [dezember()]).ausgaben.map((p) => p.betragCent).sort(), [1000_00, 190_00].sort());
});

test("Gutschrift: Es zählt der Stand beim ursprünglichen Kauf", () => {
  const gutschrift = (rest: Felder = {}): Felder => ausgabe("inland-19", "2026-02-10", { netto: "-1000,00", steuer: "-190,00", korrektur: true, rechnungBezahlt: false, ...rest });
  bricht(() => ustva("2026-Q1", { ...IST, ...NEU }, [gutschrift()]), /Warst du damals Kleinunternehmer.*ursprüngliche Kauf/);
  assert.equal(ustva("2026-Q1", { ...IST, ...NEU }, [gutschrift({ kaufAlsKleinunternehmer: true })]).vorauszahlungCent, 0);
  assert.equal(ustva("2026-Q1", { ...IST, ...NEU }, [gutschrift({ kaufAlsKleinunternehmer: false })]).vorauszahlungCent, 190_00);
  bricht(() => ustva("2026-Q1", { ...KLEIN, ...NEU }, [gutschrift({ kaufAlsKleinunternehmer: false })]), /geht zu diesem Teil an das Finanzamt zurück/);
  // Zurückgezahlt erst im zweiten Quartal, und ob die Rechnung bezahlt war, fehlt: Beide Zeiträume brechen ab.
  const offen = gutschrift({ kaufAlsKleinunternehmer: false, rechnungBezahlt: undefined, zahlungsdatum: "2026-04-10" });
  for (const q of ["2026-Q1", "2026-Q2"]) bricht(() => ustva(q, { ...KLEIN, ...NEU }, [offen]), /geht zu diesem Teil/);
});

test("Vorauszahlung vor dem Wechsel: kein Abzug, über 6.000 € Abbruch, darunter Hinweis auf § 15a UStG", () => {
  const neu = { ...IST, ...NEU };
  // Bezahlt als Kleinunternehmer, geliefert und berechnet danach: 190 € sind trotzdem keine Vorsteuer (UStAE 15.3 Abs. 2).
  assert.equal(ustva("2026-Q1", neu, [voraus("1000,00", "190,00")]).vorauszahlungCent, 0);
  // 1.000 € Vorsteuer sind noch ohne Berichtigung, darüber kommt der Hinweis.
  assert.doesNotMatch(hinweise(2026, neu, [voraus("5263,16", "1000,00")]), /§ 15a/);
  assert.match(hinweise(2026, neu, [voraus("5300,00", "1007,00")]), /Als Kleinunternehmer gekauft: „b1“.*§ 15a UStG/);
  assert.equal(ustva("2026-Q1", neu, [voraus("31578,95", "6000,00")]).vorauszahlungCent, 0);
  bricht(() => ustva("2026-Q1", neu, [voraus("40000,00", "7600,00")]), /7\.600,00 € Vorsteuer zu berichtigen/);
  assert.equal(ustva("2026-Q2", neu, [voraus("40000,00", "7600,00")]).nullmeldung, true);
  // Bezahlt und berechnet als normaler Unternehmer, geliefert als Kleinunternehmer: Der alte Abzug geht zurück.
  const alt = (netto: string, steuer: string): Felder => voraus(netto, steuer, { rechnungsdatum: "2025-12-05" });
  assert.match(hinweise(2026, { ...KLEIN, ...NEU }, [alt("5300,00", "1007,00")]), /Bis 1\.000,00 € Vorsteuer je Lieferung ist nichts zu berichtigen.*kann die damals abgezogene Vorsteuer zurückgehen/);
  bricht(() => ustva("2026-Q1", { ...KLEIN, ...NEU }, [alt("40000,00", "7600,00")]), /7\.600,00 € Vorsteuer zu berichtigen/);
  assert.match(hinweise(2025, IST, [alt("5300,00", "1007,00")]), /Bist du dann Kleinunternehmer, kann die Vorsteuer zurückgehen/);
});

test("„umsatzsteuerSeit“: Widersprüche brechen ab, der Beginn der Tätigkeit ist kein Wechsel", () => {
  bricht(() => ustva("2026-Q1", { ...IST, umsatzsteuerSeit: "2026-07-01" }, []), /während des Jahres wird nicht unterstützt/);
  bricht(() => ustva("2026-Q1", { ...IST, umsatzsteuerSeit: "2026" }, []), /„immer“ oder der erste Tag/);
  assert.equal(ustva("2026-Q2", { ...IST, gruendung: "2026-03-01", umsatzsteuerSeit: "2026-03-01" }, []).nullmeldung, true);
  bricht(() => ustva("2026-Q1", { ...IST, ...NIE }, [dezember({ kaufAlsKleinunternehmer: true })]), /passt nicht zu „umsatzsteuerSeit“.*warst du damals kein Kleinunternehmer/);
  bricht(() => ustva("2026-Q1", { ...IST, ...NEU }, [einnahme("regel-19", "2026-02-10", { netto: "100,00", steuer: "19,00", zahlungsdatum: "2025-12-20", zahlungAlsKleinunternehmer: false })]), /„zahlungAlsKleinunternehmer“ passt nicht zu/);
  bricht(() => ustva("2026-Q1", IST, [ausgabe("inland-19", "2026-01-05", { netto: "100,00", steuer: "19,00", kaufAlsKleinunternehmer: true })]), /passt nicht zur Firma/);
  // Wechsel mitten im Vorjahr: Ab dem 01.12. gilt die normale Besteuerung.
  const mitte = { ...IST, umsatzsteuerSeit: "2025-12-01" };
  assert.equal(ustva("2026-Q1", mitte, [dezember()]).vorauszahlungCent, -190_00);
  assert.equal(ustva("2026-Q1", mitte, [dezember({ leistungsdatum: "2025-12-01" })]).vorauszahlungCent, -190_00);
  assert.equal(ustva("2026-Q1", mitte, [dezember({ leistungsdatum: "2025-11-30" })]).vorauszahlungCent, 0);
  // Was vor dem Jahr des letzten Wechsels galt, weiß das Programm nicht.
  bricht(() => ustva("2026-Q1", mitte, [dezember({ leistungsdatum: "2024-12-20" })]), /Warst du damals Kleinunternehmer/);
});

test("Keine Frage ohne Belege aus dem Vorjahr und ohne Umsatzsteuer", () => {
  const b = [ausgabe("inland-19", "2026-01-05", { netto: "1000,00", steuer: "190,00" }), dezember({}, "ohne-umsatzsteuer"), dezember({ vorsteuerabzug: false }),
    dezember({ ...am("2025-12-20"), zahlungsdatum: "2025-12-20" })];
  assert.equal(ustva("2026-Q1", IST, b).vorauszahlungCent, -190_00);
  assert.equal(kzEuer(euer(2026, IST, b))["185"], "190,00");
  assert.doesNotMatch(hinweise(2026, IST, b), /Seit wann/);
});

test("Gründungstag statt „immer“: einmal erklärt, mit „gruendung“ gar nicht gefragt", () => {
  const gutschrift = ausgabe("inland-19", "2026-02-10", { netto: "-1000,00", steuer: "-190,00", korrektur: true, rechnungBezahlt: false });
  const tag = { ...IST, umsatzsteuerSeit: "2021-05-01" };
  bricht(() => ustva("2026-Q1", tag, [gutschrift]), /im 1\. Quartal 2026.*erst selbstständig gemacht und nie gewechselt, trag dort stattdessen „immer“ ein/);
  for (const firma of [{ ...tag, gruendung: "2021-05-01" }, { ...IST, ...NIE }]) assert.equal(ustva("2026-Q1", firma, [gutschrift]).vorauszahlungCent, 190_00);
  // Vor dem Tag gab es die Firma schon: Dann war es ein Wechsel.
  bricht(() => ustva("2026-Q1", { ...tag, gruendung: "2020-05-01" }, [gutschrift]), /Warst du damals Kleinunternehmer/);
});

test("Jede Frage nennt zuerst die Antwort, die alle klärt", () => {
  const geld = einnahme("regel-19", "2026-02-10", { netto: "1000,00", steuer: "190,00", zahlungsdatum: "2025-12-20" });
  const gut = anlage("2024-07-10", { netto: "7000,00", steuer: "1330,00", abschreibung: "linear", nutzungsdauerJahre: 5, abgang: { art: "verkauf", datum: "2026-02-10", steuerfall: "regel-19", netto: "1000,00", steuer: "190,00", zahlungsdatum: "2026-02-10" } });
  for (const b of [geld, gut, dezember()]) bricht(() => ustva("2026-Q1", IST, [b]), /„umsatzsteuerSeit“ ein: „immer“, wenn du nie .* egal wann du angefangen hast/);
  // 1.190 − 1.000 = 190 € aus dem Verkauf, 190 € Vorsteuer aus der Dezemberrechnung. Das Kundengeld war 2025 zu versteuern.
  assert.equal(ustva("2026-Q1", { ...IST, ...NIE }, [geld, gut, dezember()]).vorauszahlungCent, 0);
  // Steht die Antwort schon da und reicht nicht, wird nur noch nach der Buchung gefragt.
  assert.throws(() => ustva("2026-Q1", { ...IST, ...NEU }, [gut]), (f: Error) => /„kaufAlsKleinunternehmer“ fehlt/.test(f.message) && !/umsatzsteuerSeit/.test(f.message));
  bricht(() => ustva("2026-Q1", KLEIN, [ausgabe("eu-erwerb-19", "2026-02-10", { netto: "-100,00", korrektur: true, rechnungBezahlt: false })]), /beim Kauf noch keiner, trag „kaufAlsKleinunternehmer“: false/);
});

test("Anzahlungen für dieselbe Lieferung zählen beim Hinweis zusammen: 900 € + 900 € = 1.800 €", () => {
  const teil = (rest: Felder = {}): Felder => voraus("4736,84", "900,00", rest);
  const alt = { rechnungsdatum: "2025-12-05" };
  assert.match(hinweise(2026, { ...IST, ...NEU }, [teil(), teil()]), /Als Kleinunternehmer gekauft: „b1“, „b2“.*Restzahlungen für dieselbe Lieferung/);
  assert.match(hinweise(2026, { ...KLEIN, ...NEU }, [teil(alt), teil(alt)]), /Bis 1\.000,00 € Vorsteuer je Lieferung ist nichts zu berichtigen.*kann die damals abgezogene Vorsteuer zurückgehen/);
  assert.match(hinweise(2025, IST, [teil(alt), teil(alt)]), /erst später geliefert: „b1“, „b2“/);
  assert.match(hinweise(2026, IST, [teil(alt), teil(alt)]), /Seit wann gilt für dich/);
  // Einzeln oder an verschiedenen Tagen geliefert bleibt es unter 1.000 €.
  for (const b of [[teil()], [teil(), teil({ leistungsdatum: "2026-02-11" })]]) assert.doesNotMatch(hinweise(2026, { ...IST, ...NEU }, b), /§ 15a/);
  // Ein Rabatt in derselben Rechnung mindert: 1.007 − 19 = 988 €.
  assert.doesNotMatch(hinweise(2026, { ...IST, ...NEU }, [voraus("5300,00", "1007,00"), voraus("-100,00", "-19,00", { negativerTeil: true })]), /§ 15a/);
});

test("Zwei fremde Käufe am selben Tag mit je 600 €: Der Hinweis nennt zuerst die Grenze von 1.000 € und behauptet nichts", () => {
  const kauf = voraus("3157,89", "600,00", { rechnungsdatum: "2025-12-05" });
  for (const [jahr, firma] of [[2026, { ...KLEIN, ...NEU }], [2026, { ...IST, ...NEU }], [2025, IST]] as const) {
    const text = hinweise(jahr, firma, [kauf, kauf]);
    assert.match(text, /Bis 1\.000,00 € Vorsteuer je Lieferung ist nichts zu berichtigen \(§ 44 Abs\. 1 UStDV\)\..*verschiedene Käufe nicht\. Ist es mehr.*kann/);
    assert.doesNotMatch(text, /geht zurück|geht die Vorsteuer zurück/);
  }
});

test("Zwei Wechsel, Rechnung erst nach der Leistung: Es zählt auch der Tag der Leistung", () => {
  // 1.000 € netto, 190 € Umsatzsteuer. Bezahlt 20.12.2024, geleistet 10.12.2025, Rechnung 05.01.2026.
  const lang = (rest: Felder = {}): Felder => ausgabe("inland-19", "2026-01-05", { netto: "1000,00", steuer: "190,00", leistungsdatum: "2025-12-10", zahlungsdatum: "2024-12-20", ...rest });
  const neu = { ...IST, ...NEU };
  const klein = { ...KLEIN, ...NEU };
  const [normalBezahlt, kleinBezahlt] = [{ kaufAlsKleinunternehmer: false }, { kaufAlsKleinunternehmer: true }];
  // normal, Kleinunternehmer, normal: Vor der Leistung fehlte die Rechnung, die Leistung kam als Kleinunternehmer. 0 € statt 190 €.
  assert.equal(ustva("2026-Q1", neu, [lang(normalBezahlt)]).vorauszahlungCent, 0);
  // Rechnung schon am Tag der Leistung ist nicht vor der Leistung. Beides liegt 2025, 2026 ist nichts zu melden.
  assert.equal(ustva("2026-Q1", neu, [lang({ ...normalBezahlt, rechnungsdatum: "2025-12-10" })]).vorauszahlungCent, 0);
  // Der Kauf zählt danach wie beim Kleinunternehmer gekauft: 1.007 € liegen über 1.000 €.
  assert.match(hinweise(2026, neu, [lang({ ...normalBezahlt, netto: "5300,00", steuer: "1007,00" })]), /Als Kleinunternehmer gekauft: „b1“/);
  // Kleinunternehmer, normal, Kleinunternehmer: nicht geregelt, deshalb Abbruch statt still 0 €.
  bricht(() => ustva("2026-Q1", klein, [lang(kleinBezahlt)]), /bei der Leistung warst du normal besteuert.*nicht eindeutig geregelt/);
  assert.match(hinweise(2026, klein, [lang(kleinBezahlt)]), /nicht eindeutig geregelt/);
  assert.equal(ustva("2026-Q2", klein, [lang(kleinBezahlt)]).abgabe.noetig, false);
  // Nur ein Wechsel oder keiner: normal bezahlt und geleistet bleibt abziehbar.
  bricht(() => ustva("2026-Q1", klein, [lang(normalBezahlt)]), /noch abziehbar/);
  assert.equal(ustva("2026-Q1", { ...IST, ...NIE }, [lang()]).vorauszahlungCent, -190_00);
  // Ohne „umsatzsteuerSeit“ ist der Stand bei der Leistung offen. Früher waren es still 190 €.
  bricht(() => ustva("2026-Q1", IST, [lang(normalBezahlt)]), /auch der 10\.12\.2025.*Warst du an dem Tag Kleinunternehmer\? Trag bei „firma“ einmal „umsatzsteuerSeit“ ein/);
  bricht(() => ustva("2026-Q1", KLEIN, [lang(normalBezahlt)]), /Warst du an dem Tag Kleinunternehmer/);
  assert.equal(ustva("2026-Q1", IST, [lang(kleinBezahlt)]).vorauszahlungCent, 0);
  // Reicht die Antwort nicht so weit zurück, bricht es ab.
  bricht(() => ustva("2026-Q1", neu, [lang({ ...normalBezahlt, leistungsdatum: "2024-12-10", zahlungsdatum: "2023-12-20" })]), /geht das nicht hervor.*nicht unterstützt/);
});

test("Zwei Wechsel, Rechnung vor der Leistung: Es zählt auch der Tag der Rechnung", () => {
  // Bezahlt 2024 normal besteuert, Rechnung 2025 als Kleinunternehmer, geleistet 2026 wieder normal besteuert.
  const b = (netto: string, steuer: string): Felder => ausgabe("inland-19", "2026-02-10", { netto, steuer, rechnungsdatum: "2025-06-10", zahlungsdatum: "2024-12-20", kaufAlsKleinunternehmer: false });
  assert.match(hinweise(2026, { ...IST, ...NEU }, [b("5300,00", "1007,00")]), /Als Kleinunternehmer gekauft: „b1“/);
  bricht(() => ustva("2026-Q1", { ...IST, ...NEU }, [b("40000,00", "7600,00")]), /7\.600,00 € Vorsteuer zu berichtigen/);
  bricht(() => ustva("2026-Q1", IST, [b("40000,00", "7600,00")]), /auch der 10\.06\.2025.*Warst du an dem Tag/);
  assert.equal(ustva("2026-Q1", { ...IST, ...NIE }, [b("40000,00", "7600,00")]).vorauszahlungCent, 0);
});

test("Anlagegut mit zwei Wechseln: Kosten mit Umsatzsteuer", () => {
  const gut = anlage("2025-12-10", { netto: "700,00", steuer: "133,00", abschreibung: "gwg", rechnungsdatum: "2026-01-05", zahlungsdatum: "2024-12-20", kaufAlsKleinunternehmer: false });
  assert.equal(ustva("2026-Q1", { ...IST, ...NEU }, [gut]).vorauszahlungCent, 0);
  bricht(() => ustva("2026-Q1", IST, [gut]), /Warst du an dem Tag Kleinunternehmer/);
});

test("Als Kleinunternehmer bezahlt, nach dem Wechsel geliefert und berechnet: 0 € Vorsteuer, aber nicht mehr still", () => {
  const offen = /Als Kleinunternehmer bezahlt, Rechnung und Lieferung erst nach dem Wechsel: „b1“\. 190,00 € Umsatzsteuer sind nicht abgezogen.*nicht eindeutig geregelt.*Finanzamt/;
  const neu = { ...IST, ...NEU };
  const b = voraus("1000,00", "190,00");
  assert.equal(ustva("2026-Q1", neu, [b]).vorauszahlungCent, 0);
  assert.match(hinweise(2026, neu, [b]), offen);
  // Rechnung vor dem Wechsel: 15.3 Abs. 2 gilt eindeutig. Nie gewechselt: Die 190 € sind abgezogen. Kleinunternehmer: kein Abzug.
  assert.doesNotMatch(hinweise(2026, neu, [{ ...b, rechnungsdatum: "2025-12-05" }]), /nicht eindeutig geregelt/);
  assert.equal(hinweise(2026, { ...IST, ...NIE }, [b]), "");
  assert.equal(hinweise(2026, { ...KLEIN, ...NIE }, [b]), "");
  // Erst nach dem Wechsel bezahlt: abziehbar, nichts offen.
  assert.equal(hinweise(2026, neu, [{ ...b, zahlungsdatum: "2026-01-10" }]), "");
});
