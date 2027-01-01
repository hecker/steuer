import assert from "node:assert/strict";
import { test } from "node:test";
import { type ZusammenfassendeMeldung, berechneZusammenfassendeMeldung, leseBuchhaltung, leseZeitraum, unterstuetzteJahre } from "../src/index.ts";
import { keinWerktag, landesfeiertage, monatsende, tag } from "../src/gemeinsam/datum.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { type Umsatz, vergleicheVoranmeldungen } from "../src/umsatzsteuer/zusammenfassend.ts";
import { abgabefrist } from "../src/umsatzsteuer/zeitraum.ts";
import { IST, KLEIN, bricht, datei, einnahme, kz, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const A = "ATU12345678";
const B = "FR12345678901";
const NULL_VORJAHR = { "2025-Q1": "0,00", "2025-Q2": "0,00", "2025-Q3": "0,00", "2025-Q4": "0,00" };
const VORJAHR = { warenVorjahr: NULL_VORJAHR };

const leistung = (t: string, netto: string, ustIdKunde = A, rest: Felder = {}) => einnahme("eu-leistung", t, { netto, ustIdKunde, ...rest });
const ware = (t: string, netto: string, ustIdKunde = A, rest: Felder = {}) => einnahme("eu-lieferung", t, { netto, ustIdKunde, ...rest });
function zm(zeitraum: string, buchungen: Felder[], angaben?: Felder, firma: Felder = IST): ZusammenfassendeMeldung {
  // Der Fall „falsches Jahr“ braucht eine Datei für 2026.
  const roh = JSON.parse(datei(zeitraum.startsWith("2027") ? 2027 : 2026, firma, buchungen)) as Felder;
  return berechneZusammenfassendeMeldung(leseBuchhaltung(JSON.stringify(angaben ? { ...roh, zusammenfassendeMeldung: angaben } : roh)).buchhaltung, zeitraum);
}
/** [Meldung, Frist, [Kunde, Kennzeichen, Cent]…] */
const kurz = (z: ZusammenfassendeMeldung) => z.meldungen.filter((m) => m.noetig).map((m) => [m.bezeichnung, m.frist.faellig, ...m.zeilen.map((x) => [x.ustId, x.kennzeichen, x.betragCent])]);

test("Leistungen je Kunde und Quartal, gleich Kennzahl 21", () => {
  // A: 1.200 + 800 = 2.000. B: 650. Summe 2.650. Der 25.04.2026 ist ein Samstag, also Montag 27.04.
  const b = [leistung("2026-01-10", "1200,00"), leistung("2026-03-31", "800,00"), leistung("2026-02-10", "650,00", B)];
  const z = zm("2026-Q1", b);
  assert.deepEqual(kurz(z), [["1. Quartal 2026", "2026-04-27", [A, "1", 200_000], [B, "1", 65_000]]]);
  assert.deepEqual(z.meldungen[0]?.zeilen.map((x) => x.eingabe), ["2000", "650"]);
  assert.deepEqual(z.abgleich.map((a) => [a.kennzahl, a.meldungCent, a.voranmeldungCent, a.eingetragenCent, a.stimmt]), [["21", 265_000, 265_000, 265_000, true]]);
  assert.equal(kz(ustva("2026-Q1", IST, b))["21"], "2650");
});

test("Dauerfristverlängerung gilt nur für die Voranmeldung", () => {
  const firma = { ...IST, dauerfristverlaengerung: true };
  const b = [leistung("2026-01-10", "100,00")];
  // Voranmeldung 10.05.2026 ist ein Sonntag, also 11.05.
  assert.equal(ustva("2026-Q1", firma, b).frist?.faellig, "2026-05-11");
  const z = zm("2026-Q1", b, undefined, firma);
  assert.deepEqual([z.meldungen[0]?.frist.faellig, z.meldungen[0]?.frist.dauerfristverlaengerung], ["2026-04-27", false]);
  assert.match(z.hinweise.join(), /Dauerfristverlängerung gilt nur/);
});

test("Waren über der Grenze im zweiten Monat: April und Mai zusammen, Juni einzeln", () => {
  // 20.000 + 35.000 = 55.000. Fristen: 25.06. ist Donnerstag, 25.07. ist Samstag, also 27.07.
  const b = [ware("2026-04-10", "20000,00"), ware("2026-05-10", "35000,00", B), ware("2026-06-10", "10,00"), leistung("2026-04-11", "5,00")];
  const z = zm("2026-Q2", b, VORJAHR);
  assert.equal(z.rhythmusWaren, "gemischt");
  assert.deepEqual(kurz(z), [
    ["April und Mai 2026", "2026-06-25", [A, "", 2_000_000], [B, "", 3_500_000]],
    ["Juni 2026", "2026-07-27", [A, "", 1000], [A, "1", 500]],
  ]);
  // Danach vier Quartale lang je Monat, auch mit wenig Umsatz.
  assert.deepEqual(kurz(zm("2026-Q4", [...b, ware("2026-11-10", "1,00")], VORJAHR)), [["November 2026", "2026-12-28", [A, "", 100]]]);
});

test("Grenze: genau 50.000 € bleibt beim Quartal, ein Cent mehr nicht", () => {
  const mit = (monat: string, betrag: string) => zm("2026-Q3", [ware(`2026-${monat}-10`, betrag)], VORJAHR).rhythmusWaren;
  assert.equal(mit("07", "50000,00"), "quartal");
  assert.deepEqual([mit("07", "50000,01"), mit("08", "50000,01"), mit("09", "50000,01")], ["monat", "gemischt", "quartal"]);
  // Leistungen zählen nicht für die Grenze.
  assert.equal(zm("2026-Q3", [ware("2026-07-10", "1,00"), leistung("2026-07-10", "90000,00")], VORJAHR).rhythmusWaren, "quartal");
});

test("Vier vorige Quartale zählen, das fünfte nicht mehr", () => {
  const mit = (quartal: string, warenVorjahr: Felder) => zm(quartal, [ware(`2026-${quartal === "2026-Q1" ? "02" : "05"}-10`, "1,00")], { warenVorjahr }).rhythmusWaren;
  assert.equal(mit("2026-Q1", { ...NULL_VORJAHR, "2025-Q1": "50000,01" }), "monat");
  assert.equal(mit("2026-Q1", { ...NULL_VORJAHR, "2025-Q1": "50000,00" }), "quartal");
  assert.equal(mit("2026-Q2", { ...NULL_VORJAHR, "2025-Q1": "50000,01" }), "quartal");
  assert.equal(mit("2026-Q2", { ...NULL_VORJAHR, "2025-Q2": "50000,01" }), "monat");
});

test("Fehlt das Vorjahr, wird nur gefragt, wenn es darauf ankommt", () => {
  bricht(() => zm("2026-Q2", [ware("2026-05-10", "1,00")]), /für: 2025-Q2, 2025-Q3, 2025-Q4\./);
  bricht(() => zm("2026-Q3", [ware("2026-07-10", "1,00")], { warenVorjahr: { "2025-Q3": "0,00" } }), /für: 2025-Q4\./);
  assert.equal(zm("2026-Q3", [ware("2026-07-10", "1,00")], { warenVorjahr: { "2025-Q4": "50000,01" } }).rhythmusWaren, "monat");
  assert.equal(zm("2026-Q4", [ware("2026-10-10", "1,00")], { warenVorjahr: { "2025-Q4": "0,00" } }).rhythmusWaren, "quartal");
  // Schon im ersten Monat drüber, freiwillig je Monat, später gegründet oder nur Leistungen: Das Vorjahr ist egal.
  assert.equal(zm("2026-Q1", [ware("2026-01-10", "50000,01")]).rhythmusWaren, "monat");
  assert.equal(zm("2026-Q1", [ware("2026-01-10", "1,00")], { warenMonatlich: { seit: "2025-01" } }).rhythmusWaren, "monat");
  assert.equal(zm("2026-Q1", [ware("2026-01-10", "1,00")], undefined, { ...IST, gruendung: "2026-01-01" }).rhythmusWaren, "quartal");
  bricht(() => zm("2026-Q1", [ware("2026-01-10", "1,00")], undefined, { ...IST, gruendung: "2025-12-31" }), /für: 2025-Q4\./);
  assert.equal(kurz(zm("2026-Q1", [leistung("2026-01-10", "1,00")])).length, 1);
});

test("Leistung zählt bei Ausführung, auch bei Ist-Versteuerung und Vorauszahlung", () => {
  const spaeter = [leistung("2026-03-20", "100,00", A, { rechnungsdatum: "2026-04-02", zahlungsdatum: "2026-04-20" })];
  assert.equal(kurz(zm("2026-Q1", spaeter)).length, 1);
  assert.equal(kz(ustva("2026-Q1", IST, spaeter))["21"], "100");
  const frueher = [leistung("2026-04-20", "100,00", A, { rechnungsdatum: "2026-03-02", zahlungsdatum: "2026-03-05" })];
  assert.deepEqual([kurz(zm("2026-Q1", frueher)).length, kurz(zm("2026-Q2", frueher)).length], [0, 1]);
});

test("Ware: Monat der Rechnung, spätestens der Monat nach der Lieferung", () => {
  const monatlich = { ...VORJAHR, warenMonatlich: { seit: "2026-01" } };
  const mit = (rechnungsdatum: string, leistungsdatum: string) => zm(rechnungsdatum < leistungsdatum ? "2026-Q1" : "2026-Q2", [ware(leistungsdatum, "10,00", A, { rechnungsdatum })], monatlich);
  assert.equal(kurz(mit("2026-04-05", "2026-03-28"))[0]?.[0], "April 2026");
  assert.equal(kurz(mit("2026-05-20", "2026-03-28"))[0]?.[0], "April 2026");
  assert.doesNotMatch(mit("2026-04-05", "2026-03-28").hinweise.join(), /Offen/);
  // Rechnung vor der Lieferung: wie Kennzahl 41 am Tag der Rechnung, aber sichtbar offen.
  const vorher = mit("2026-03-05", "2026-04-28");
  assert.equal(kurz(vorher)[0]?.[0], "März 2026");
  assert.match(vorher.hinweise.join(), /Offen: Rechnung in einem früheren Monat/);
  assert.ok(vorher.abgleich.every((a) => a.stimmt));
  // Auch der Zeitraum der Lieferung zeigt die offene Frage, der Zeitraum danach nicht.
  const lieferung = (z: string) => zm(z, [ware("2026-04-28", "10,00", A, { rechnungsdatum: "2026-03-05" })], monatlich);
  assert.deepEqual([lieferung("2026-Q2").abgabe.noetig, /Offen: Rechnung/.test(lieferung("2026-Q2").hinweise.join())], [false, true]);
  assert.deepEqual(["2026-02", "2026-03", "2026-04", "2026-05"].map((m) => /Offen: Rechnung/.test(lieferung(m).hinweise.join())), [false, true, true, false]);
});

test("Nachlass, Storno auf 0 und negative Summe stehen im Zeitraum der Änderung", () => {
  const minus = (betrag: string) => leistung("2026-05-10", betrag, A, { korrektur: true });
  // 500 − 100 = 400
  assert.deepEqual(kurz(zm("2026-Q2", [leistung("2026-04-10", "500,00"), minus("-100,00")]))[0]?.[2], [A, "1", 40_000]);
  assert.deepEqual(kurz(zm("2026-Q2", [leistung("2026-04-10", "100,00"), minus("-100,00")]))[0]?.[2], [A, "1", 0]);
  const negativ = zm("2026-Q2", [minus("-100,00")]);
  assert.deepEqual([negativ.meldungen[0]?.zeilen[0]?.eingabe, negativ.abgabe.noetig], ["-100", true]);
});

test("Gutschrift zu Waren: Tag der Änderung, bei bezahlter Rechnung Tag der Rückzahlung", () => {
  // Änderung 15.05., Beleg 10.02., Rückzahlung 10.07. Meldung und Kennzahl 41 nehmen denselben Tag.
  const b = (rest: Felder) => [ware("2026-05-15", "-100,00", A, { rechnungsdatum: "2026-02-10", korrektur: true, zahlungsdatum: "2026-07-10", ...rest })];
  const quartale = (rest: Felder) => ["2026-Q1", "2026-Q2", "2026-Q3"].map((q) => zm(q, b(rest), VORJAHR).abgleich.map((a) => [a.meldungCent, a.voranmeldungCent, a.stimmt]));
  assert.deepEqual(quartale({ rechnungBezahlt: false }), [[], [[-10_000, -10_000, true]], []]);
  assert.deepEqual(quartale({ rechnungBezahlt: true }), [[], [], [[-10_000, -10_000, true]]]);
  for (const q of ["2026-Q2", "2026-Q3"]) bricht(() => zm(q, b({}), VORJAHR), /schon bezahlt[\s\S]*„b1“[\s\S]*„rechnungBezahlt“/);
  assert.equal(zm("2026-Q1", b({}), VORJAHR).abgabe.noetig, false);
  const offen = zm("2026-Q2", b({ rechnungBezahlt: true, zahlungsdatum: null }), VORJAHR);
  assert.equal(offen.abgabe.noetig, false);
  assert.match(offen.hinweise.join(), /noch nicht zurückgezahlt[^:]*: „b1“/);
});

test("Rückzahlung vor der Änderung: gleiche Rückfrage wie in der Voranmeldung", () => {
  const b = (aenderung: string, zahlung: string, rest: Felder = {}) => [ware("2026-02-10", "10000,00"), ware(aenderung, "-1000,00", A, { korrektur: true, rechnungBezahlt: true, rechnungsdatum: "2026-07-03", zahlungsdatum: zahlung, ...rest })];
  const FRAGE = /Wann floss das Geld zurück\?[\s\S]*„b2“/;
  // Änderung 25.06., eingetragen ist der 10.03.: Ab Q1 kann der richtige Tag überall liegen.
  for (const q of ["2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4"]) bricht(() => zm(q, b("2026-06-25", "2026-03-10"), VORJAHR), FRAGE);
  assert.deepEqual(kurz(zm("2026-Q1", b("2026-06-25", "2026-05-10"), VORJAHR))[0]?.[2], [A, "", 1_000_000]);
  assert.equal(zm("2026-Q2", b("2026-06-25", "2026-03-10", { rechnungBezahlt: false }), VORJAHR).meldungen[0]?.summeCent, -100_000);
  // Mai und Juni stehen in derselben Quartalsmeldung, bei monatlicher Meldung in zwei. Dann auch in Q3 fragen.
  assert.equal(zm("2026-Q2", b("2026-06-25", "2026-05-10"), VORJAHR).meldungen[0]?.summeCent, -100_000);
  const monatlich = { ...VORJAHR, warenMonatlich: { seit: "2026-01" } };
  for (const q of ["2026-Q2", "2026-Q3"]) bricht(() => zm(q, b("2026-06-25", "2026-05-10"), monatlich), FRAGE);
  // Leistungen genauso
  bricht(() => zm("2026-Q2", [leistung("2026-05-10", "500,00"), leistung("2026-06-25", "-100,00", A, { korrektur: true, rechnungBezahlt: true, zahlungsdatum: "2026-03-10" })]), FRAGE);
});

test("Bricht die Voranmeldung eines Monats ab, ist der Abgleich dort offen", () => {
  // Quartalsmeldung 10.000 − 1.000 = 9.000 stimmt. Ob der Nachlass in den Mai oder Juni gehört, ist für die Voranmeldung offen.
  const b = (rest: Felder) => [ware("2026-04-10", "10000,00"), ware("2026-05-25", "-1000,00", A, { korrektur: true, zahlungsdatum: "2026-06-10", ...rest })];
  const je = (rest: Felder) => zm("2026-Q2", b(rest), VORJAHR, { ...IST, voranmeldung: "monat" });
  const z = je({});
  assert.equal(z.meldungen[0]?.summeCent, 900_000);
  assert.deepEqual(z.abgleich.map((a) => [a.voranmeldung, a.meldungCent, a.voranmeldungCent, a.eingetragenCent, a.stimmt]), [["April 2026", 1_000_000, 1_000_000, 1_000_000, true], ["Mai 2026", -100_000, null, null, null]]);
  assert.match(z.hinweise.join("\n"), /Offen: Die Voranmeldung für Mai 2026, Juni 2026 bricht ab[\s\S]*„rechnungBezahlt“/);
  assert.deepEqual(je({ rechnungBezahlt: false }).abgleich.map((a) => a.stimmt), [true, true]);
});

test("Abgleich je Voranmeldung und Buchung, auch wenn sich Fehler aufheben", () => {
  const umsatz = (id: string, datum: string, betrag: number): Umsatz => ({ id, ustId: A, art: "ware", betrag, datum, leistungsdatum: datum, rechnungVorher: false });
  const vorgang = (id: string, datum: string, betrag: number) => ({ id, kennzahl: "41", betrag, datum });
  const abgleich = (perioden: string[], u: Umsatz[], v: ReturnType<typeof vorgang>[]) =>
    vergleicheVoranmeldungen(v, u, perioden.map(leseZeitraum), 2026).map((a) => [a.voranmeldung, a.meldungCent, a.voranmeldungCent, a.stimmt, a.abweichend]);
  const ware60 = [umsatz("w", "2026-04-10", 6_000_000), umsatz("n", "2026-05-15", -1_000_000)];
  // Zusammen je 50.000, aber der Nachlass steht in zwei verschiedenen Voranmeldungen.
  assert.deepEqual(abgleich(["2026-04", "2026-05"], ware60, [vorgang("w", "2026-04-10", 6_000_000), vorgang("n", "2026-04-20", -1_000_000)]), [
    ["April 2026", 6_000_000, 5_000_000, false, ["n"]], ["Mai 2026", -1_000_000, 0, false, ["n"]],
  ]);
  // 900 und 900, aber mit verschiedenen Nachlässen
  assert.deepEqual(abgleich(["2026-Q2"], [umsatz("w", "2026-05-05", 100_000), umsatz("x", "2026-04-10", -10_000)], [vorgang("w", "2026-05-05", 100_000), vorgang("y", "2026-06-20", -10_000)]), [
    ["2. Quartal 2026", 90_000, 90_000, false, ["x", "y"]],
  ]);
  assert.deepEqual(abgleich(["2026-Q2"], ware60, ware60.map((u) => vorgang(u.id, u.datum, u.betrag))), [["2. Quartal 2026", 5_000_000, 5_000_000, true, []]]);
});

test("Zwischendurch über der Grenze: offen nur im laufenden Quartal, danach zählt die Summe am Ende", () => {
  // 60.000 − 20.000 = 40.000, nicht über 50.000
  const b = [ware("2026-04-10", "60000,00"), ware("2026-05-10", "-20000,00", A, { korrektur: true }), ware("2026-08-10", "1,00")];
  const q2 = zm("2026-Q2", b, VORJAHR);
  assert.equal(q2.rhythmusWaren, "monat");
  assert.match(q2.hinweise.join(), /Offen: Im 2\. Quartal 2026 lag die Summe/);
  const q3 = zm("2026-Q3", b, VORJAHR);
  assert.equal(q3.rhythmusWaren, "quartal");
  assert.doesNotMatch(q3.hinweise.join(), /Offen/);
  // Ein Nachlass von 9.999,99 reicht nicht: 50.000,01 bleibt darüber.
  assert.equal(zm("2026-Q3", [ware("2026-04-10", "60000,00"), ware("2026-05-10", "-9999,99", A, { korrektur: true }), ware("2026-08-10", "1,00")], VORJAHR).rhythmusWaren, "monat");
  // Am selben Tag ausgeglichen: nie darüber.
  assert.equal(zm("2026-Q2", [ware("2026-04-10", "60000,00"), ware("2026-04-10", "-20000,00", A, { korrektur: true })], VORJAHR).rhythmusWaren, "quartal");
});

test("Vorjahr: Die Angabe gilt, ein Widerspruch zur Datei wird gezeigt", () => {
  const alt = (betrag: string) => ware("2025-12-10", betrag, A, { zahlungsdatum: "2026-01-10" });
  const nachlass = ware("2025-12-20", "-20000,00", A, { korrektur: true, rechnungBezahlt: false, zahlungsdatum: "2026-01-10" });
  const mit = (q4: string, ...b: Felder[]) => zm("2026-Q1", [...b, ware("2026-01-15", "100,00")], { warenVorjahr: { ...NULL_VORJAHR, "2025-Q4": q4 } });
  // 60.000 − 20.000 = 40.000 wie angegeben. Frist 25.04.2026 ist Samstag, also 27.04.
  const passt = mit("40000,00", alt("60000,00"), nachlass);
  assert.deepEqual(kurz(passt), [["1. Quartal 2026", "2026-04-27", [A, "", 10_000]]]);
  assert.doesNotMatch(passt.hinweise.join(), /Bitte klären/);
  // Nachlass steht nur in der Datei 2025: rechnen, aber nachfragen.
  const fehlt = mit("40000,00", alt("60000,00"));
  assert.equal(fehlt.rhythmusWaren, "quartal");
  assert.deepEqual(fehlt.offen, fehlt.hinweise.filter((h) => h.startsWith("Bitte klären")));
  assert.match(fehlt.hinweise.join(), /Bitte klären: „warenVorjahr“ nennt für 2025-Q4 40\.000,00 €[^(]*60\.000,00 € \(„b1“\)/);
  assert.match(mit("0,00", alt("30000,00")).hinweise.join(), /Bitte klären: „warenVorjahr“ nennt für 2025-Q4 0,00 €/);
  // Mehr angegeben als in der Datei ist normal: Bezahltes steht nur in der Datei 2025.
  assert.doesNotMatch(mit("45000,00", alt("30000,00")).hinweise.join(), /Bitte klären/);
  // Ohne Angabe entscheidet die Datei nicht, denn Gutschriften können fehlen.
  bricht(() => zm("2026-Q1", [alt("60000,00"), ware("2026-01-15", "100,00")]), /für: 2025-Q1, 2025-Q2, 2025-Q3, 2025-Q4\./);
  bricht(() => zm("2026-Q1", [alt("10,00"), ware("2026-01-15", "100,00")], undefined, { ...IST, gruendung: "2026-01-01" }), /4\. Quartal 2025 liegt vor dem Beginn[\s\S]*„b1“/);
});

test("Zeiträume ohne Buchungen gelten sichtbar als 0", () => {
  const b = [ware("2026-07-10", "1,00")];
  assert.match(zm("2026-Q3", b, VORJAHR).hinweise.join(), /mit 0,00 € gerechnet: 1\. Quartal 2026, 2\. Quartal 2026\./);
  assert.doesNotMatch(zm("2026-Q3", [...b, leistung("2026-02-10", "1,00"), leistung("2026-05-10", "1,00")], VORJAHR).hinweise.join(), /gerechnet:/);
  assert.doesNotMatch(zm("2026-Q3", b, undefined, { ...IST, gruendung: "2026-07-01" }).hinweise.join(), /gerechnet:/);
});

test("Monatlich: Leistungen im letzten Monat oder auf Wunsch im eigenen", () => {
  const b = [ware("2026-01-10", "1,00"), leistung("2026-01-11", "2,00"), leistung("2026-02-11", "3,00")];
  const mit = (rest: Felder) => kurz(zm("2026-Q1", b, { warenMonatlich: { seit: "2025-06" }, ...rest })).map((m) => [m[0], ...m.slice(2).map((x) => x[2])]);
  assert.deepEqual(mit({}), [["Januar 2026", 100], ["März 2026", 500]]);
  assert.deepEqual(mit({ leistungenMonatlich: { seit: "2026-01" } }), [["Januar 2026", 100, 200], ["Februar 2026", 300]]);
  assert.deepEqual(mit({ leistungenMonatlich: { seit: "2026-02" } }), [["Januar 2026", 100], ["Februar 2026", 300], ["März 2026", 200]]);
  // Ohne monatliche Waren wirkt der Wunsch nicht.
  const q = zm("2026-Q1", b, { ...VORJAHR, leistungenMonatlich: { seit: "2026-01" } });
  assert.deepEqual(kurz(q).map((m) => m[0]), ["1. Quartal 2026"]);
  assert.match(q.hinweise.join(), /„leistungenMonatlich“ wirkt hier nicht/);
});

test("Freiwillig monatlich: Anzeige, Bindung und angebrochenes Quartal", () => {
  const b = [ware("2026-04-10", "1,00")];
  const teil = zm("2026-Q2", b, { warenMonatlich: { seit: "2026-05" } });
  assert.deepEqual(kurz(teil).map((m) => m[0]), ["April 2026"]);
  assert.match(teil.hinweise.join(), /mindestens 12 Monate[\s\S]*nur für einen Teil des Quartals/);
  const mitEnde = (bis: string) => zm("2026-Q2", b, { warenMonatlich: { seit: "2025-07", bis } }).hinweise.join();
  assert.doesNotMatch(mitEnde("2026-06"), /Bitte klären/);
  assert.match(mitEnde("2026-05"), /Bitte klären: „warenMonatlich“ endet vor/);
  // Wer ohnehin monatlich melden muss, braucht keine Anzeige.
  assert.doesNotMatch(zm("2026-Q2", b, { warenVorjahr: { "2025-Q4": "60000,00" }, warenMonatlich: { seit: "2025-07" } }).hinweise.join(), /freiwillig/);
});

test("Ein Monat zeigt die Meldung, zu der er gehört", () => {
  const b = [leistung("2026-01-10", "10,00")];
  const z = zm("2026-03", b);
  assert.deepEqual(kurz(z).map((m) => m[0]), ["1. Quartal 2026"]);
  assert.match(z.hinweise.join(), /Für März 2026 allein gibt es keine Meldung/);
  const januar = zm("2026-01", b, { warenMonatlich: { seit: "2026-01" } });
  assert.equal(januar.abgabe.noetig, false);
  assert.match(januar.hinweise.join(), /stehen deshalb in der Meldung für März 2026/);
});

test("Cent: Betrag bleibt sichtbar, die Eintragung ist offen", () => {
  // Zwei Kunden mit je 100,60 €. Die Voranmeldung schneidet die Summe 201,20 auf 201 ab.
  const z = zm("2026-Q1", [leistung("2026-01-10", "100,60"), leistung("2026-01-10", "100,60", B)]);
  assert.deepEqual(z.meldungen[0]?.zeilen.map((x) => [x.betragCent, x.eingabe]), [[10_060, null], [10_060, null]]);
  assert.deepEqual([z.abgleich[0]?.eingetragenCent, z.abgleich[0]?.stimmt], [20_100, true]);
  assert.match(z.hinweise.join(), /Offen: Die Meldung nimmt nur ganze Euro/);
});

test("Keine Umsätze, Kleinunternehmer, befreit, vor der Gründung", () => {
  const leer = zm("2026-Q1", [einnahme("regel-19", "2026-01-10", { netto: "100,00", steuer: "19,00" })]);
  assert.deepEqual([leer.abgabe.noetig, leer.abgleich, leer.hinweise], [false, [], []]);
  assert.match(zm("2026-Q1", [], undefined, KLEIN).abgabe.grund, /Kleinunternehmer/);
  const befreit = zm("2026-Q1", [leistung("2026-01-10", "10,00")], undefined, { ...IST, voranmeldung: "befreit" });
  assert.deepEqual([befreit.abgabe.noetig, befreit.abgleich], [true, []]);
  assert.match(befreit.hinweise.join(), /§ 18a Abs\. 9/);
  bricht(() => zm("2026-Q1", [leistung("2026-01-10", "10,00")], undefined, { ...IST, gruendung: "2026-04-01" }), /vor dem Beginn[\s\S]*„b1“/);
  bricht(() => zm("2025-Q1", []), /gilt für 2026/);
});

test("Voranmeldung je Monat ändert Zeitraum und Frist der Meldung nicht", () => {
  // Kennzahl 21 je Monat abgerundet: 10 + 20 = 30. Meldung: 31,20.
  const z = zm("2026-Q1", [leistung("2026-01-10", "10,60"), leistung("2026-02-10", "20,60")], undefined, { ...IST, voranmeldung: "monat" });
  assert.deepEqual(kurz(z), [["1. Quartal 2026", "2026-04-27", [A, "1", 3120]]]);
  assert.deepEqual(z.abgleich.map((a) => [a.voranmeldung, a.eingetragenCent, a.stimmt]), [["Januar 2026", 1000, true], ["Februar 2026", 2000, true]]);
});

test("Widersprüche und Tippfehler in „zusammenfassendeMeldung“ brechen ab", () => {
  const faelle: [Felder, RegExp][] = [
    [{ warenVorjahr: { "2026-Q1": "0,00" } }, /kein Quartal aus 2025/],
    [{ warenVorjahr: { "2025-01": "0,00" } }, /kein Quartal aus 2025/],
    [{ warenVorjahr: { "2025-Q1": 0 } }, /Betrag in Anführungszeichen/],
    [{ warenVorjahr: "0,00" }, /je Quartal die Summe/],
    [{ warenMonatlich: true }, /braucht den ersten Monat/],
    [{ warenMonatlich: { seit: "2026-13" } }, /Form JJJJ-MM/],
    [{ warenMonatlich: { bis: "2026-01" } }, /„seit“ fehlt/],
    [{ leistungenMonatlich: { seit: "2026-05", bis: "2026-04" } }, /liegt vor „seit“/],
    [{ warenJahr: "0,00" }, /gibt es hier nicht/],
  ];
  for (const [angaben, muster] of faelle) bricht(() => zm("2026-Q1", [], angaben), muster);
  bricht(() => zm("2026-Q1", [], { warenVorjahr: { "2025-Q1": "1,00" } }, { ...IST, gruendung: "2025-06-01" }), /liegt vor „gruendung“/);
  bricht(() => leseBuchhaltung(JSON.stringify({ ...(JSON.parse(datei(2026, IST, [])) as Felder), zusammenfassendeMeldung: null })), /muss ein Objekt sein/);
});

test("Aufbau der USt-IdNr.: nur Hinweis, kein Abbruch", () => {
  const gut = ["ATU12345678", "BE0123456789", "BG123456789", "CY12345678X", "CZ12345678", "DK12345678", "EE123456789", "EL123456789", "ESX1234567X", "FI12345678", "FRXX123456789", "HR12345678901", "HU12345678", "IE1A23456B", "IE1234567WA", "IT12345678901", "LT123456789012", "LU12345678", "LV12345678901", "MT12345678", "NL123456789B01", "PL1234567890", "PT123456789", "RO1234567", "SE123456789001", "SI12345678", "SK1234567890"];
  assert.equal(new Set(gut.map((n) => n.slice(0, 2))).size, 26);
  assert.deepEqual(zm("2026-Q1", gut.map((n) => leistung("2026-01-10", "1,00", n))).meldungen[0]?.zeilen.filter((z) => !z.aufbauPasst), []);
  const falsch = zm("2026-Q1", [leistung("2026-01-10", "1,00", "FR123")]);
  assert.match(falsch.hinweise.join(), /Der Aufbau passt nicht[^:]*: FR123/);
  assert.ok(zm("2026-Q1", [ware("2026-01-10", "1,00", "XI123456789")], VORJAHR).meldungen[0]?.zeilen[0]?.aufbauPasst);
});

test("Fristen: 25. des Folgemonats, verschoben nur durch Wochenende und bundesweite Feiertage", () => {
  const frist = (jahr: number, monat: number) => abgabefrist(monatsende(tag(jahr, monat, 1)), false, ladeWissen("zusammenfassende-meldung", jahr)).faellig;
  // 25.05.2026 ist Pfingstmontag. 25.12.2026 ist Freitag, danach 2. Weihnachtstag und Sonntag.
  assert.deepEqual([frist(2026, 4), frist(2026, 11), frist(2026, 12), frist(2025, 11)], ["2026-05-26", "2026-12-28", "2027-01-25", "2025-12-29"]);
  for (const jahr of unterstuetzteJahre("zusammenfassende-meldung")) {
    for (let m = 1; m <= 12; m++) {
      const f = frist(jahr, m);
      assert.equal(keinWerktag(f), null);
      assert.equal(landesfeiertage(Number(f.slice(0, 4))).get(f), undefined, f);
    }
  }
});

test("Alle Kombinationen: jeder Umsatz genau einmal, Rhythmus wie nach dem Gesetz, Abbruch nur ohne nötige Angabe", () => {
  const G = 5_000_000;
  const text = (cent: number) => `${cent < 0 ? "-" : ""}${Math.trunc(Math.abs(cent) / 100)},${String(Math.abs(cent) % 100).padStart(2, "0")}`;
  const muster = [[0, 0, 0], [1, 0, 0], [G, 0, 0], [G + 1, 0, 0], [G, 1, 0], [1, 0, G], [0, 0, 1], [G + 1, -G, 0]] as const;
  const vorjahre = [undefined, NULL_VORJAHR, { ...NULL_VORJAHR, "2025-Q2": text(G + 1) }, { "2025-Q4": "0,00" }] as const;
  const wahl = [undefined, { seit: "2026-01" }, { seit: "2026-05" }, { seit: "2025-01", bis: "2026-03" }] as const;
  let gerechnet = 0;
  let gefragt = 0;
  for (const q1 of muster) for (const q2 of muster) for (const vorjahr of vorjahre) for (const monatlich of wahl) for (const einzeln of [false, true])
    for (const gruendung of [undefined, "2025-08-01", "2026-01-01"]) {
      if (gruendung && vorjahr?.["2025-Q4"] !== undefined && "2025-Q2" in vorjahr && vorjahr["2025-Q2"] !== "0,00") continue; // schon beim Lesen abgelehnt
      const waren = [...q1, ...q2];
      const buchungen = [
        ...waren.flatMap((c, i) => (c === 0 ? [] : [ware(`2026-0${i + 1}-10`, text(c), A, c < 0 ? { korrektur: true } : {})])),
        ...[1, 2, 3, 4, 5, 6].map((m) => leistung(`2026-0${m}-12`, "1,00", B)),
      ];
      const angaben = { ...(vorjahr && { warenVorjahr: vorjahr }), ...(monatlich && { warenMonatlich: monatlich }), ...(einzeln && { leistungenMonatlich: { seit: "2026-01" } }) };
      for (const q of [1, 2]) {
        // Nachbau des Gesetzes: vorige Quartale mit der Summe am Ende, das laufende mit jedem Zwischenstand
        const vor = [1, 2, 3, 4].map((n): number | null => {
          const angabe = (vorjahr as Record<string, string> | undefined)?.[`2025-Q${n}`];
          if (angabe !== undefined) return angabe === "0,00" ? 0 : G + 1;
          return gruendung && (gruendung.startsWith("2026") || n < 3) ? 0 : null;
        });
        const vorige = q === 1 ? vor : [...vor.slice(1), q1[0] + q1[1] + q1[2]];
        const eigene = q === 1 ? q1 : q2;
        const frei = monatlich !== undefined && (q === 1 ? monatlich.seit <= "2026-03" : !("bis" in monatlich));
        const stelle = [1, 2, 3].find((n) => eigene.slice(0, n).reduce((a, b) => a + b, 0) > G);
        const hatWaren = eigene.some((c) => c !== 0);
        const soll = vorige.some((v) => (v ?? 0) > G) || stelle === 1 || frei ? 3 : hatWaren && vorige.includes(null) ? null : stelle === 2 ? 2 : 1;
        const rechne = (z: string) => zm(z, buchungen, angaben, gruendung ? { ...IST, gruendung } : IST);
        const ort = JSON.stringify([q, q1, q2, angaben, gruendung]);
        if (soll === null) {
          bricht(() => rechne(`2026-Q${q}`), /warenVorjahr/);
          gefragt++;
          continue;
        }
        const z = rechne(`2026-Q${q}`);
        gerechnet++;
        assert.equal(z.meldungen.length, soll, ort);
        const alle = z.meldungen.flatMap((m) => m.zeilen.flatMap((x) => x.buchungen));
        assert.equal(alle.length, eigene.filter((c) => c !== 0).length + 3, ort);
        assert.equal(new Set(alle).size, alle.length, ort);
        assert.equal(z.meldungen.reduce((a, m) => a + m.summeCent, 0), eigene.reduce((a, b) => a + b, 300), ort);
        assert.ok(z.abgleich.every((a) => a.stimmt), ort);
        for (const m of z.meldungen) {
          assert.equal(m.frist.gesetzlich.slice(8), "25", ort);
          assert.equal(m.frist.gesetzlich.slice(0, 7), monatsende(m.bis, 1).slice(0, 7), ort);
        }
        // Leistungen: im eigenen Monat nur auf Wunsch, sonst in der letzten Meldung des Quartals
        const mitLeistung = z.meldungen.filter((m) => m.zeilen.some((x) => x.art === "leistung")).length;
        assert.equal(mitLeistung, einzeln ? soll : 1, ort);
        if (!einzeln) assert.ok(z.meldungen.at(-1)?.zeilen.some((x) => x.art === "leistung"), ort);
      }
    }
  assert.ok(gerechnet > 1500 && gefragt > 200, `${gerechnet} ${gefragt}`);
});

test("2027: Fristen, Grenze und Dauerfristverlängerung nur bei der Voranmeldung", () => {
  const vorjahr = (q4: string) => ({ warenVorjahr: { "2026-Q1": "0,00", "2026-Q2": "0,00", "2026-Q3": "0,00", "2026-Q4": q4 } });
  const firma = { ...IST, dauerfristverlaengerung: true };
  // 25.04.2027 ist ein Sonntag, also Montag 26.04. Voranmeldung mit Dauerfristverlängerung: 10.05.2027, ein Montag.
  const q1 = [leistung("2027-02-10", "100,00")];
  assert.deepEqual(kurz(zm("2027-Q1", q1, undefined, firma)), [["1. Quartal 2027", "2027-04-26", [A, "1", 10_000]]]);
  assert.equal(ustva("2027-Q1", firma, q1).frist?.faellig, "2027-05-10");
  // 20.000 im April, 31.000 im Mai: 51.000. April und Mai bis Freitag 25.06., Juni bis Montag 26.07. (25.07. ist Sonntag).
  const q2 = [ware("2027-04-10", "20000,00"), ware("2027-05-10", "31000,00"), ware("2027-06-10", "10,00")];
  assert.deepEqual(kurz(zm("2027-Q2", q2, vorjahr("0,00"))), [["April und Mai 2027", "2027-06-25", [A, "", 5_100_000]], ["Juni 2027", "2027-07-26", [A, "", 1000]]]);
  assert.equal(zm("2027-Q1", [ware("2027-01-10", "1,00")], vorjahr("50000,01")).rhythmusWaren, "monat");
  bricht(() => zm("2027-Q1", [ware("2027-01-10", "1,00")]), /für: 2026-Q1, 2026-Q2, 2026-Q3, 2026-Q4\./);
  // Gründer melden 2027 Umsatzsteuer je Monat, die Zusammenfassende Meldung bleibt beim Quartal.
  const gruender = { ...IST, voranmeldung: "monat", gruendung: "2027-01-01" };
  const z = zm("2027-Q1", [ware("2027-01-10", "1,00"), ware("2027-03-10", "2,00")], undefined, gruender);
  assert.deepEqual([z.meldungen.length, z.abgleich.map((a) => a.voranmeldung)], [1, ["Januar 2027", "März 2027"]]);
});

test("Alle Kombinationen mit Gutschrift: nie still falsch, gefragt wird nur bei zwei möglichen Tagen", () => {
  const G = 50_000;
  type Umsatzliste = readonly (readonly [monat: number, euro: number])[];
  /** Zweite Fassung der Regel: Meldungen eines Quartals als [letzter Monat, Summe] */
  const teile = (u: Umsatzliste, q: number): { enden: number[]; eigene: Umsatzliste } => {
    const imQuartal = (n: number) => u.filter(([m]) => Math.ceil(m / 3) === n);
    const summe = (l: Umsatzliste) => l.reduce((a, [, e]) => a + e, 0);
    const vorher = Array.from({ length: q - 1 }, (_, i) => summe(imQuartal(i + 1))).some((x) => x > G);
    const eigene = imQuartal(q);
    const [m1, m2, m3] = [q * 3 - 2, q * 3 - 1, q * 3];
    // Im laufenden Quartal zählt jeder Zwischenstand. Im selben Monat kommt die Gutschrift (20.) nach den Waren (10.).
    const erster = vorher ? m1 : [m1, m2, m3].find((m) => summe(eigene.filter(([x, e]) => x < m || (x === m && e > 0))) > G);
    const enden = erster === m1 ? [m1, m2, m3] : erster === m2 ? [m2, m3] : [m3];
    return { enden, eigene };
  };
  const soll = (u: Umsatzliste, q: number): string => {
    const { enden, eigene } = teile(u, q);
    return JSON.stringify(enden.flatMap((ende, i) => {
      const teil = eigene.filter(([m]) => m <= ende && m > (enden[i - 1] ?? 0));
      return teil.length > 0 ? [[ende, teil.reduce((a, [, e]) => a + e, 0)]] : [];
    }));
  };
  const am10 = (m: number) => `2026-0${m}-10`;
  const am20 = (m: number) => `2026-0${m}-20`;
  const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September"];
  let gerechnet = 0, gefragt = 0, unnoetig = 0, offen = 0;
  for (const w1 of [1, 4, 5, 6]) for (const e1 of [30_000, 60_000]) for (const w2 of [2, 4, 6, 8]) for (const e2 of [10, 25_000])
    for (const aenderung of [2, 4, 5, 6, 7]) for (const zahlung of [2, 5, 6, 8, null]) for (const bezahlt of [undefined, true, false]) for (const voranmeldung of ["monat", "quartal"]) {
      const waren = [[w1, e1], [w2, e2]] as const;
      const b = [...waren.map(([m, e]) => ware(am10(m), `${e},00`)),
        ware(am20(aenderung), "-20000,00", A, { korrektur: true, rechnungsdatum: am10(3), zahlungsdatum: zahlung && am20(zahlung), ...(bezahlt !== undefined && { rechnungBezahlt: bezahlt }) })];
      const liste = (m: number | null): Umsatzliste => (m === null ? waren : [...waren, [m, -20_000]]);
      const moeglich = bezahlt === undefined ? [aenderung, zahlung] : [bezahlt ? zahlung : aenderung];
      for (const q of [1, 2, 3]) {
        const ort = JSON.stringify([waren, aenderung, zahlung, bezahlt, voranmeldung, q]);
        const erwartet = new Set(moeglich.map((m) => soll(liste(m), q)));
        // Laut Angabe vor der Änderung zurückgezahlt: gefragt wird ab dem Quartal der Zahlung, wenn beide Tage in verschiedene Meldungen führen.
        const [qa, qz] = [aenderung, zahlung ?? 99].map((m) => Math.ceil(m / 3)) as [number, number];
        const zuFrueh = bezahlt === true && zahlung !== null && zahlung < aenderung;
        const muss = zuFrueh && qz <= q && (qa !== qz || (qz < q ? teile(liste(zahlung), q).enden.length > 1 : soll(liste(zahlung), q) !== soll(liste(aenderung), q)));
        const rechne = () => zm(`2026-Q${q}`, b, VORJAHR, { ...IST, voranmeldung });
        let z: ZusammenfassendeMeldung;
        try {
          z = rechne();
        } catch {
          if (zuFrueh) {
            bricht(rechne, /Wann floss das Geld zurück/);
            assert.ok(muss || qz === q, ort);
            if (!muss) unnoetig++;
            gefragt++;
            continue;
          }
          bricht(rechne, /„rechnungBezahlt“/);
          assert.ok(new Set(moeglich).size > 1, ort);
          if (erwartet.size === 1) unnoetig++;
          gefragt++;
          continue;
        }
        assert.equal(erwartet.size, 1, ort);
        assert.ok(!muss, ort);
        assert.equal(JSON.stringify(z.meldungen.filter((m) => m.noetig).map((m) => [Number(m.bis.slice(5, 7)), m.summeCent / 100])), [...erwartet][0], ort);
        // Offen genau dort, wo die Voranmeldung selbst fragt
        for (const a of z.abgleich) {
          const m = MONATE.indexOf(a.voranmeldung.split(" ")[0] ?? "") + 1;
          const fragt = m > 0 && ((bezahlt === undefined && (m === aenderung) !== (m === zahlung)) || (zuFrueh && m >= (zahlung ?? 99)));
          assert.equal(a.stimmt, fragt ? null : true, ort);
          if (fragt) offen++;
        }
        gerechnet++;
      }
    }
  assert.ok(gerechnet > 15_000 && gefragt > 2000 && unnoetig < gefragt / 10 && offen > 100, `${gerechnet} ${gefragt} ${unnoetig} ${offen}`);
});
