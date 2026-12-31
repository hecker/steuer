import assert from "node:assert/strict";
import { test } from "node:test";
import { leseBuchhaltung } from "../src/index.ts";
import { IST as IST_OHNE, KLEIN as KLEIN_OHNE, ausgabe, bricht, datei, einnahme, euer, kz, kzEuer, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;
/** Nie gewechselt, sonst fragt das Programm bei Gutschriften nach dem Stand beim ursprünglichen Kauf. */
const IST: Felder = { ...IST_OHNE, umsatzsteuerSeit: "immer" };
const KLEIN: Felder = { ...KLEIN_OHNE, umsatzsteuerSeit: "immer" };
const SOLL = { ...IST, umsatzsteuer: "soll" };
/** Nachlass 1.000 € netto, vereinbart 25.06., Beleg 03.07. */
const nachlass = (rest: Felder): Felder => ({ netto: "-1000,00", korrektur: true, leistungsdatum: "2026-06-25", rechnungsdatum: "2026-07-03", ...rest });
const OFFEN = { rechnungBezahlt: false, zahlungsdatum: "2026-07-10" };
const BEZAHLT = { rechnungBezahlt: true, zahlungsdatum: "2026-07-10" };
/** [Q2, Q3] ohne Kennzahl 83 */
const q23 = (firma: Felder, b: Felder[]) => ["2026-Q2", "2026-Q3"].map((q) => {
  const { 83: _, ...rest } = kz(ustva(q, firma, b));
  return rest;
});

test("Vorsteuer: Nachlass auf offene Rechnung zählt am Tag der Änderung, nicht des Belegs", () => {
  // Rechnung 10.000 € netto vom April: 1.900 Vorsteuer. Nachlass 1.000: 190 weniger, also Q2 1.710, Q3 nichts.
  const rechnung = ausgabe("inland-19", "2026-04-10", { netto: "10000,00", steuer: "1900,00", zahlungsdatum: "2026-07-10" });
  const minus = (rest: Felder) => ausgabe("inland-19", "2026-06-25", nachlass({ steuer: "-190,00", ...rest }));
  assert.deepEqual(q23(SOLL, [rechnung, minus(OFFEN)]), [{ 66: "1710,00" }, {}]);
  // War sie bezahlt, sinkt die Vorsteuer erst mit der Rückzahlung im Juli.
  assert.deepEqual(q23(SOLL, [rechnung, minus(BEZAHLT)]), [{ 66: "1900,00" }, { 66: "-190,00" }]);
  assert.deepEqual(q23(IST, [rechnung, minus(OFFEN)]), [{ 66: "1710,00" }, {}]);
});

test("Teilzahlung: offener Teil bei Vereinbarung, gezahlter Teil bei Rückzahlung", () => {
  // Rechnung 1.000, davon 700 bezahlt, 300 offen. Nachlass 500: 300 senken den Rest, 200 fließen im Juli zurück.
  const b = [
    einnahme("regel-19", "2026-04-10", { netto: "700,00", steuer: "133,00" }),
    einnahme("regel-19", "2026-04-10", { netto: "300,00", steuer: "57,00", zahlungsdatum: null }),
    einnahme("regel-19", "2026-06-25", nachlass({ netto: "-300,00", steuer: "-57,00", rechnungBezahlt: false, zahlungsdatum: null })),
    einnahme("regel-19", "2026-06-25", nachlass({ netto: "-200,00", steuer: "-38,00", ...BEZAHLT })),
  ];
  assert.deepEqual(q23(SOLL, b), [{ 81: "700" }, { 81: "-200" }]);
});

test("Jahreswechsel: Änderung im Januar zählt, auch wenn Rechnung und Beleg aus dem Vorjahr sind", () => {
  const b = (rest: Felder) => [ausgabe("inland-19", "2026-01-15", { netto: "-1000,00", steuer: "-190,00", korrektur: true, rechnungsdatum: "2025-11-10", ...rest })];
  assert.equal(kz(ustva("2026-Q1", SOLL, b({ rechnungBezahlt: false })))["66"], "-190,00");
  const lieferung = [einnahme("eu-lieferung", "2026-01-15", { netto: "-1000,00", korrektur: true, rechnungBezahlt: false, ustIdKunde: "ATU12345678", rechnungsdatum: "2025-11-10" })];
  assert.equal(kz(ustva("2026-Q1", SOLL, lieferung))["41"], "-1000");
  // Im Dezember vereinbart, im Januar zurückgezahlt: nur 2026.
  const spaet = b({ leistungsdatum: "2025-12-20", rechnungsdatum: "2025-12-20", zahlungsdatum: "2026-01-10", rechnungBezahlt: true });
  assert.equal(kz(ustva("2025-Q4", SOLL, spaet))["66"], undefined);
  assert.equal(kz(ustva("2026-Q1", SOLL, spaet))["66"], "-190,00");
});

test("Fehlt „rechnungBezahlt“, wird nur gefragt, wenn der Zeitraum davon abhängt", () => {
  const b = (zahlungsdatum: string | null, rest: Felder = {}) => [einnahme("regel-19", "2026-06-25", nachlass({ steuer: "-190,00", zahlungsdatum, ...rest }))];
  for (const q of ["2026-Q2", "2026-Q3"]) bricht(() => ustva(q, SOLL, b("2026-07-10")), /schon bezahlt[\s\S]*„b1“[\s\S]*„rechnungBezahlt“/);
  assert.equal(ustva("2026-Q1", SOLL, b("2026-07-10")).nullmeldung, true);
  assert.equal(kz(ustva("2026-Q2", SOLL, b("2026-06-30")))["81"], "-1000");
  bricht(() => ustva("2026-06", { ...SOLL, voranmeldung: "monat" }, b("2026-07-01")), /„rechnungBezahlt“/);
  // Noch nicht zurückgezahlt: Q2 hängt davon ab, Q3 nicht.
  bricht(() => ustva("2026-Q2", SOLL, b(null)), /„rechnungBezahlt“/);
  assert.equal(ustva("2026-Q3", SOLL, b(null)).nullmeldung, true);
  assert.match(ustva("2026-Q2", SOLL, b(null, { rechnungBezahlt: true })).hinweise.join(), /Gutschriften, noch nicht zurückgezahlt[^:]*: b1\./);
  // Ist-Versteuerung zählt Einnahmen mit Steuer immer bei Zahlung.
  assert.deepEqual(q23(IST, b("2026-07-10")), [{}, { 81: "-1000" }]);
  // Kleinunternehmer melden nichts, also ist die Antwort egal.
  assert.equal(ustva("2026-Q2", KLEIN, [einnahme("kleinunternehmer", "2026-06-25", nachlass({ zahlungsdatum: "2026-07-10" }))]).abgabe.noetig, false);
  bricht(() => ustva("2026-Q2", KLEIN, [ausgabe("13b-eu-19", "2026-06-25", nachlass({ zahlungsdatum: "2026-07-10" }))]), /„rechnungBezahlt“/);
  bricht(() => leseBuchhaltung(datei(2026, SOLL, [einnahme("regel-19", "2026-06-25", { netto: "1,00", steuer: "0,19", rechnungBezahlt: true })])), /„rechnungBezahlt“ gibt es nur/);
});

test("Rückzahlung vor der Änderung: nachfragen, sobald es auf den Zeitraum ankommt", () => {
  const b = (rest: Felder) => [ausgabe("inland-19", "2026-06-25", nachlass({ steuer: "-190,00", rechnungBezahlt: true, ...rest }))];
  // 10.03. ist der Tag, an dem die Rechnung bezahlt wurde. Richtig wäre der Tag der Rückzahlung, auch Q3 oder Q4 sind möglich.
  const falsch = b({ zahlungsdatum: "2026-03-10" });
  for (const q of ["2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4"]) bricht(() => ustva(q, SOLL, falsch), /Wann floss das Geld zurück\?[\s\S]*„b1“[\s\S]*verrechnet/);
  assert.equal(ustva("2026-Q1", SOLL, b({ zahlungsdatum: "2026-05-10" })).nullmeldung, true);
  // Die Auswege aus der Meldung: richtiger Tag, noch offen, wirklich früher zurückgezahlt
  assert.deepEqual(q23(SOLL, b({ zahlungsdatum: "2026-07-10" })), [{}, { 66: "-190,00" }]);
  assert.deepEqual(q23(SOLL, b({ zahlungsdatum: null })), [{}, {}]);
  assert.equal(kz(ustva("2026-Q1", SOLL, b({ zahlungsdatum: "2026-03-10", leistungsdatum: "2026-03-10" })))["66"], "-190,00");
  // Im selben Quartal ist die Reihenfolge egal, je Monat nicht. Der Hinweis zum Prüfen kommt immer.
  const nah = b({ zahlungsdatum: "2026-05-10" });
  assert.deepEqual(q23(SOLL, nah), [{ 66: "-190,00" }, {}]);
  bricht(() => ustva("2026-05", { ...SOLL, voranmeldung: "monat" }, nah), /Wann floss das Geld zurück/);
  assert.match(leseBuchhaltung(datei(2026, SOLL, nah)).hinweise.join(), /„b1“: Bitte prüfen: Das Geld floss/);
  // Rechnung gekürzt bezahlt, Nachlass später vereinbart: stimmt so.
  const gekuerzt = b({ zahlungsdatum: "2026-03-10", rechnungBezahlt: false });
  assert.deepEqual(q23(SOLL, gekuerzt), [{ 66: "-190,00" }, {}]);
  assert.doesNotMatch(leseBuchhaltung(datei(2026, SOLL, gekuerzt)).hinweise.join(), /Bitte prüfen: Das Geld/);
  // Auch bei Ist-Versteuerung und über den Jahreswechsel
  bricht(() => ustva("2026-Q1", IST, [einnahme("regel-19", "2026-06-25", nachlass({ steuer: "-190,00", rechnungBezahlt: true, zahlungsdatum: "2026-03-10" }))]), /Wann floss/);
  bricht(() => ustva("2026-Q1", SOLL, b({ leistungsdatum: "2026-01-15", rechnungsdatum: "2026-01-15", zahlungsdatum: "2025-12-10" })), /Wann floss/);
});

test("Rückfrage nennt Teilzahlung und Verrechnung", () => {
  bricht(() => ustva("2026-Q2", SOLL, [ausgabe("inland-19", "2026-06-25", nachlass({ steuer: "-190,00", zahlungsdatum: "2026-07-10" }))]), /verrechnet wird[\s\S]*zum Teil bezahlt[\s\S]*zwei Buchungen/);
});

test("Nachlass vor Eingang der Rechnung: gleich in der Rechnung abgezogen", () => {
  // Leistung 10.04. für 10.000, Nachlass 1.000 am 25.06., Rechnung 05.07.: Q2 nichts, Q3 19 % von 9.000 = 1.710
  assert.deepEqual(q23(SOLL, [ausgabe("inland-19", "2026-04-10", { netto: "9000,00", steuer: "1710,00", rechnungsdatum: "2026-07-05", zahlungsdatum: "2026-07-20" })]), [{}, { 66: "1710,00" }]);
});

test("EÜR zählt weiter nach Zahlung", () => {
  // 10.000 − 1.000 = 9.000 netto, 1.900 − 190 = 1.710 Steuer, alles im Juli bezahlt
  const b = [einnahme("regel-19", "2026-04-10", { netto: "10000,00", steuer: "1900,00", zahlungsdatum: "2026-07-10" }), einnahme("regel-19", "2026-06-25", nachlass({ steuer: "-190,00", ...OFFEN }))];
  const e = kzEuer(euer(2026, SOLL, b));
  assert.deepEqual([e["112"], e["140"]], ["9000,00", "1710,00"]);
});

test("Alle Steuerfälle, Reihenfolgen und Angaben gegen eine zweite Fassung der Regel", () => {
  // Kennzahl und Betrag je Steuerfall, von Hand: 1.000 netto, 190 oder 70 Steuer
  const faelle: Record<string, Record<string, string>> = {
    "regel-19": { 81: "-1000" }, "regel-7": { 86: "-1000" }, "eu-lieferung": { 41: "-1000" }, "eu-leistung": { 21: "-1000" },
    "steuerfrei-mit-vorsteuer": { 43: "-1000" }, "steuerfrei-ohne-vorsteuer": { 48: "-1000" }, "13b-kunde-schuldet": { 60: "-1000" }, "ausland": { 45: "-1000" }, "kein-umsatz": {},
    "inland-19": { 66: "-190,00" }, "inland-7": { 66: "-70,00" }, "ohne-umsatzsteuer": {},
    "eu-erwerb-19": { 89: "-1000", 61: "-190,00" }, "eu-erwerb-7": { 93: "-1000", 61: "-70,00" },
    "13b-eu-19": { 46: "-1000", 47: "-190,00", 67: "-190,00" }, "13b-eu-7": { 46: "-1000", 47: "-70,00", 67: "-70,00" },
    "13b-drittland-19": { 84: "-1000", 85: "-190,00", 67: "-190,00" }, "13b-drittland-7": { 84: "-1000", 85: "-70,00", 67: "-70,00" },
  };
  const tage = ["2026-02-10", "2026-05-10", "2026-08-10"];
  let geprueft = 0;
  let gefragt = 0;
  for (const [fall, felder] of Object.entries(faelle)) for (const firma of [SOLL, IST]) for (const beleg of tage) for (const aenderung of tage)
    for (const zahlung of [...tage, null]) for (const bezahlt of [undefined, true, false]) {
      const steuer = { "regel-19": "-190,00", "inland-19": "-190,00", "regel-7": "-70,00", "inland-7": "-70,00" }[fall];
      const rest = {
        netto: "-1000,00", korrektur: true, rechnungsdatum: beleg, leistungsdatum: aenderung, zahlungsdatum: zahlung,
        ...(steuer && { steuer }), ...(bezahlt !== undefined && { rechnungBezahlt: bezahlt }), ...(fall.startsWith("eu-l") && { ustIdKunde: "ATU12345678" }),
      };
      const b = [/^(regel|eu-l|steuerfrei|13b-kunde|ausland|kein)/.test(fall) ? einnahme(fall, aenderung, rest) : ausgabe(fall, aenderung, rest)];
      const quartal = (t: string | null) => (t === null ? 0 : tage.indexOf(t) + 1);
      const nurZahlung = firma === IST && fall.startsWith("regel");
      const moeglich = nurZahlung || bezahlt === true ? [quartal(zahlung)] : bezahlt === false ? [quartal(aenderung)] : [quartal(aenderung), quartal(zahlung)];
      for (const q of [1, 2, 3]) {
        const ort = JSON.stringify([fall, firma.umsatzsteuer, beleg, aenderung, zahlung, bezahlt, q]);
        // Zurückgezahlt vor der Änderung: ab dem Quartal der Zahlung wird gefragt.
        const zuFrueh = bezahlt === true && zahlung !== null && zahlung < aenderung;
        if (Object.keys(felder).length > 0 && zuFrueh && q >= quartal(zahlung)) {
          bricht(() => ustva(`2026-Q${q}`, firma, b), /Wann floss das Geld zurück/);
          gefragt++;
          continue;
        }
        const drin = moeglich.map((m) => m === q);
        if (Object.keys(felder).length > 0 && new Set(drin).size > 1) {
          bricht(() => ustva(`2026-Q${q}`, firma, b), /„rechnungBezahlt“/);
          gefragt++;
        } else {
          const { 83: _, ...ist } = kz(ustva(`2026-Q${q}`, firma, b));
          assert.deepEqual(ist, drin[0] ? felder : {}, ort);
          geprueft++;
        }
      }
    }
  assert.ok(geprueft > 9000 && gefragt > 1000, `${geprueft} ${gefragt}`);
});
