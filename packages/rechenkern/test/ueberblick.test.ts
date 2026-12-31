import assert from "node:assert/strict";
import { test } from "node:test";
import { fristSteuererklaerungen, leseBuchhaltung, offeneZahlungen, voranmeldungsstaende } from "../src/index.ts";
import { IST, KLEIN, anlage, ausgabe, datei, einnahme, euer, ustva } from "./hilfe.ts";

const lies = (firma: Record<string, unknown>, buchungen: Record<string, unknown>[]) => leseBuchhaltung(datei(2026, firma, buchungen)).buchhaltung;
const zahlung = (fuer: string, richtung: string, betrag: string, zahlungsdatum: string) => ({ art: "umsatzsteuer", fuer, richtung, betrag, zahlungsdatum });
const staende = (b: ReturnType<typeof lies>, heute: string) => voranmeldungsstaende(b, heute).map((s) => s.stand);

test("Stand je Quartal: 1.000 € × 19 % = 190 €", () => {
  const umsatz = einnahme("regel-19", "2026-02-10", { netto: "1000,00", steuer: "190,00" });
  const ohne = lies(IST, [umsatz]);
  assert.deepEqual(staende(ohne, "2026-03-31"), ["laeuft", "kommt", "kommt", "kommt"]);
  // Der 10.04.2026 ist ein Freitag: An diesem Tag geht es noch.
  assert.deepEqual(staende(ohne, "2026-04-10").slice(0, 2), ["zu-tun", "laeuft"]);
  assert.equal(staende(ohne, "2026-04-11")[0], "frist-vorbei");

  assert.equal(staende(lies(IST, [umsatz, zahlung("2026-Q1", "gezahlt", "190,00", "2026-04-09")]), "2026-05-01")[0], "gebucht");
  // 200 € gezahlt, 20 € zurück: 180 € statt 190 €.
  const falsch = voranmeldungsstaende(lies(IST, [umsatz, zahlung("2026-Q1", "gezahlt", "200,00", "2026-04-09"), zahlung("2026-Q1", "erstattet", "20,00", "2026-04-20")]), "2026-05-01")[0];
  assert.equal(falsch?.stand, "weicht-ab");
  assert.equal(falsch?.gebuchtCent, 18000);
});

test("Nullmeldung: Nach der Frist kann keine Zahlung fehlen", () => {
  assert.deepEqual(staende(lies(IST, []), "2026-04-10").slice(0, 1), ["zu-tun"]);
  assert.deepEqual(staende(lies(IST, []), "2026-05-01").slice(0, 1), ["ohne-zahlung"]);
});

test("Erstattung: 100 € × 19 % = 19 € zurück", () => {
  const b = lies(IST, [ausgabe("inland-19", "2026-02-10", { netto: "100,00", steuer: "19,00" }), zahlung("2026-Q1", "erstattet", "19,00", "2026-04-20")]);
  const s = voranmeldungsstaende(b, "2026-05-01")[0];
  assert.equal(s?.stand, "gebucht");
  assert.equal(s?.gebuchtCent, -1900);
});

test("Kleinunternehmer, befreite Firma, Gründung", () => {
  assert.equal(staende(lies(KLEIN, []), "2026-05-01")[0], "nicht-noetig");
  assert.deepEqual(staende(lies({ ...IST, voranmeldung: "befreit" }, []), "2026-05-01"), []);
  assert.equal(staende(lies({ ...IST, voranmeldung: "monat", gruendung: "2026-05-15" }, []), "2026-05-01").length, 8);
});

test("Ein Zeitraum ohne Ergebnis hält die anderen nicht auf", () => {
  const s = voranmeldungsstaende(lies({ ...IST, voranmeldung: "monat", dauerfristverlaengerung: true }, []), "2026-02-01");
  assert.equal(s.length, 12);
  assert.equal(s[11]?.stand, "fehler");
  assert.match(s[11]?.fehler.join() ?? "", /sondervorauszahlung/);
  assert.equal(s[0]?.stand, "zu-tun");
});

test("Steuererklärungen: 31.07.2026 ist ein Freitag, 31.07.2027 ein Samstag", () => {
  assert.equal(fristSteuererklaerungen(2025), "2026-07-31");
  assert.equal(fristSteuererklaerungen(2026), "2027-08-02");
});

test("Offene Zahlungen: brutto, bei Fremdwährung der Zahlbetrag", () => {
  const offen = { zahlungsdatum: null };
  const b = lies(IST, [
    einnahme("regel-19", "2026-02-10", { netto: "100,00", steuer: "19,00", ...offen }),
    ausgabe("13b-drittland-19", "2026-02-10", { netto: "100,00", zahlbetrag: "101,20", ...offen }),
    ausgabe("inland-7", "2026-02-10", { netto: "10,00", steuer: "0,70" }),
    einnahme("regel-19", "2026-02-10", { netto: "-200,00", steuer: "-38,00", korrektur: true, ...offen }),
  ]);
  assert.deepEqual(offeneZahlungen(b).map((o) => [o.id, o.richtung, o.betragCent]), [["b1", "eingang", 11900], ["b2", "ausgang", 10120], ["b4", "ausgang", 23800]]);
});

test("Anteile: Beitrag je Buchung vor dem Abrunden und vor der Begrenzung", () => {
  const p = ustva("2026-Q1", IST, [
    einnahme("regel-19", "2026-02-10", { netto: "100,60", steuer: "19,11" }),
    einnahme("regel-19", "2026-02-11", { netto: "50,30", steuer: "9,56" }),
  ]).positionen.find((x) => x.kennzahl === "81");
  assert.deepEqual(p?.anteile, [{ id: "b1", betragCent: 10060 }, { id: "b2", betragCent: 5030 }]);
  assert.equal(p?.summeAnteileCent, 15090);
  assert.equal(p?.betragCent, 15000);

  // 250 Tage × 6 € = 1.500 €, höchstens 1.260 €.
  const h = euer(2026, IST, [{ art: "homeoffice", tage: 250 }]).ausgaben.find((x) => x.schluessel === "homeoffice");
  assert.equal(h?.summeAnteileCent, 150000);
  assert.equal(h?.betragCent, 126000);
});

test("Beleg und Notiz bleiben erhalten", () => {
  const b = lies(IST, [anlage("2026-02-10", { abschreibung: "gwg", netto: "100,00", steuer: "19,00", beleg: "stuhl.pdf", notiz: "für das Büro" })]);
  assert.equal(b.buchungen[0]?.beleg, "stuhl.pdf");
  assert.equal(b.buchungen[0]?.notiz, "für das Büro");
});
