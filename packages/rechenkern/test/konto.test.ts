/** Alle Ergebnisse von Hand gerechnet, alle Zahlen erfunden. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Kontoabgleich, type Kontoauszug, type Umsatzangabe, berechneEuer, gleicheKontoAb, leseBuchhaltung, leseKontoangaben } from "../src/index.ts";
import { rechnungsnummern } from "../src/konto/zahlungen.ts";
import { IST, anlage, ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const ein = (tag: string, brutto: string, rest: Felder = {}): Felder => einnahme("regel-19", tag, { brutto, ...rest });
const aus = (tag: string, brutto: string, rest: Felder = {}): Felder => ausgabe("inland-19", tag, { brutto, ...rest });
const entnahme = (tag: string, betrag: string): Felder => ({ art: "privatentnahme", betrag, zahlungsdatum: tag });

const u = (buchungstag: string, betragCent: number, zweck = "", rest: Partial<Umsatzangabe> = {}): Umsatzangabe =>
  ({ buchungstag, wertstellung: buchungstag, betragCent, name: "", zweck, gegenkonto: null, storno: false, ...rest });
/** Endstand passt immer, außer er wird überschrieben. */
const auszug = (umsaetze: Umsatzangabe[], rest: Partial<Kontoauszug> = {}): Kontoauszug => {
  const anfang = rest.anfangCent === undefined ? 0 : rest.anfangCent;
  return {
    quelle: "auszug.xml", konto: "Konto", nummer: null, von: "2026-01-01", bis: "2026-12-31", zeitraumBekannt: true,
    anfangCent: anfang, endeCent: anfang === null ? null : anfang + umsaetze.reduce((s, x) => s + x.betragCent, 0), zwischenstand: false, umsaetze, hinweise: [], ...rest,
  };
};
const buch = (buchungen: Felder[], jahr = 2026) => leseBuchhaltung(datei(jahr, IST, buchungen)).buchhaltung;
const angaben = (rest: Felder) => leseKontoangaben(JSON.stringify({ format: "kontoangaben/1", ...rest }));
const abgleich = (buchungen: Felder[], umsaetze: Umsatzangabe[], rest: Felder = {}): Kontoabgleich => gleicheKontoAb(buch(buchungen), [auszug(umsaetze)], angaben(rest));
const kennungen = (umsaetze: Umsatzangabe[]): string[] => gleicheKontoAb(buch([]), [auszug(umsaetze)]).umsaetze.map((x) => x.id);

/** Jeder Umsatz und jede Buchung steht in genau einer Liste, und der Unterschied ist genau die Summe des Offenen. */
function pruefeAufteilung(k: Kontoabgleich): void {
  const gruppen = [...k.zuordnungen, ...k.betragWeichtAb, ...k.unklar];
  const us = [...gruppen.flatMap((g) => g.umsaetze), ...k.ohneBuchung.flatMap((o) => o.umsaetze), ...k.fehltInBuchungen.map((p) => p.id), ...k.anderesJahr];
  const zs = [...gruppen.flatMap((g) => g.buchungen), ...k.ohneKonto.flatMap((o) => o.buchungen), ...k.fehltAufKonto.map((p) => p.id), ...k.ausserhalb, ...k.unbezahlt];
  assert.deepEqual(us.sort(), k.umsaetze.map((x) => x.id).sort());
  assert.deepEqual(zs.sort(), k.buchungen.map((x) => x.id).sort());
}

const FALL_1 = [u("2026-03-03", 119_000), u("2026-03-05", -5_950), u("2026-03-20", -70_000), u("2026-03-25", -5_950)];
const BUCHUNGEN_1 = [ein("2026-03-03", "1190,00"), aus("2026-03-05", "59,50"), aus("2026-03-25", "59,50")];

test("Alles erklärt: 4.210,35 + 1.190,00 − 59,50 − 700,00 − 59,50 = 4.581,35, 0 offen", () => {
  const konto = auszug(FALL_1, { anfangCent: 421_035, endeCent: 458_135 });
  const [, , privat] = kennungen(FALL_1);
  const k = gleicheKontoAb(buch(BUCHUNGEN_1), [konto], angaben({ bestaetigt: [{ umsaetze: [privat], erklaerung: "privat" }] }));
  assert.equal(k.ergebnis, "bestaetigen");
  assert.equal(k.konten[0]?.endeCent, 458_135);
  assert.equal(k.vergleich.unterschiedCent, 0);
  assert.equal(k.vergleich.endstandLautBuchungenCent, 458_135);
  assert.equal(k.vollstaendigkeitGeprueft, true);
  assert.match(k.hinweise.join(), /privatentnahme/);
  pruefeAufteilung(k);
  // Vorschläge unverändert als bestätigt eintragen: fertig
  const fertig = gleicheKontoAb(buch(BUCHUNGEN_1), [konto], angaben({ bestaetigt: [...k.vorschlaege, { umsaetze: [privat], erklaerung: "privat" }] }));
  assert.equal(fertig.ergebnis, "alles-erklaert");
  assert.deepEqual(fertig.vorschlaege, []);
});

test("Zweimal dieselbe echte Zahlung, nur eine Buchung: 1 Umsatz offen, −59,50, nicht als doppelt entfernt", () => {
  const k = abgleich([...BUCHUNGEN_1.slice(0, 2), entnahme("2026-03-20", "700,00")], FALL_1);
  assert.equal(k.umsaetze.length, 4);
  assert.deepEqual(k.fehltInBuchungen.map((p) => p.id), [k.umsaetze[3]?.id]);
  assert.match(k.fehltInBuchungen[0]?.hinweis ?? "", /keiner wurde als doppelt entfernt/);
  assert.equal(k.vergleich.unterschiedCent, -5_950);
  assert.equal(k.ergebnis, "offen");
  pruefeAufteilung(k);
});

test("Lücke zwischen Auszügen: 4.521,85 − 4.581,35 = −59,50, Abbruch", () => {
  const maerz = auszug(FALL_1, { quelle: "maerz.xml", von: "2026-03-01", bis: "2026-03-31", anfangCent: 421_035 });
  const april = auszug([u("2026-04-02", 100)], { quelle: "april.xml", von: "2026-04-01", bis: "2026-04-30", anfangCent: 452_185 });
  bricht(() => gleicheKontoAb(buch([]), [maerz, april]), /maerz\.xml[\s\S]*april\.xml[\s\S]*Unterschied -59,50/);
  // Reihenfolge der Dateien ist egal
  const passt = { ...april, anfangCent: 458_135, endeCent: 458_235 };
  const k = gleicheKontoAb(buch([]), [passt, maerz]);
  assert.deepEqual([k.konten[0]?.anfangCent, k.konten[0]?.endeCent, k.umsaetze.length], [421_035, 458_235, 5]);
});

test("Auszug geht nicht auf: Abbruch mit Unterschied", () => {
  // 100,00 + 10,00 = 110,00, Endstand 115,00: 5,00 fehlen
  bricht(() => gleicheKontoAb(buch([]), [auszug([u("2026-01-02", 1_000)], { anfangCent: 10_000, endeCent: 11_500 })]), /ergibt 110,00[\s\S]*Unterschied 5,00/);
});

test("Derselbe Auszug zweimal eingelesen: weiter 4 Umsätze", () => {
  const a = auszug(FALL_1, { anfangCent: 421_035 });
  const k = gleicheKontoAb(buch(BUCHUNGEN_1), [a, { ...a, quelle: "kopie.xml" }]);
  assert.equal(k.umsaetze.length, 4);
  assert.match(k.hinweise.join(), /kopie\.xml[\s\S]*zählt nur einmal/);
});

test("Überschneidung ohne sicheren Schluss: Abbruch", () => {
  const a = auszug([u("2026-03-05", -100)], { von: "2026-03-01", bis: "2026-03-31" });
  const b = auszug([u("2026-03-20", -100)], { von: "2026-03-15", bis: "2026-04-15", anfangCent: -100 });
  bricht(() => gleicheKontoAb(buch([]), [a, b]), /überschneiden sich/);
  // Ohne Stände genügt schon ein gemeinsamer Tag
  const ohne = { anfangCent: null, endeCent: null };
  bricht(() => gleicheKontoAb(buch([]), [{ ...a, ...ohne }, { ...b, ...ohne, von: "2026-03-31" }]), /überschneiden sich/);
});

test("Mehrere Auszüge vom selben Tag schließen über die Stände an", () => {
  const tag = { von: "2026-03-02", bis: "2026-03-02" };
  const teile = [auszug([u("2026-03-02", 500)], { ...tag, anfangCent: 700 }), auszug([u("2026-03-02", 300)], { ...tag, anfangCent: 400 }), auszug([u("2026-03-02", 400)], tag)];
  const k = gleicheKontoAb(buch([]), teile);
  assert.deepEqual([k.konten[0]?.anfangCent, k.konten[0]?.endeCent, k.vollstaendigkeitGeprueft], [0, 1_200, true]);
});

test("Ohne Stände: Vollständigkeit ausdrücklich nicht geprüft", () => {
  const k = gleicheKontoAb(buch(BUCHUNGEN_1), [auszug(FALL_1, { anfangCent: null, zeitraumBekannt: false })]);
  assert.equal(k.vollstaendigkeitGeprueft, false);
  assert.equal(k.vergleich.endstandLautAuszugCent, null);
  assert.match(k.hinweise.join(), /nicht geprüft, ob alle Umsätze da sind[\s\S]*Zeitraum steht nicht in der Datei/);
  const teil = gleicheKontoAb(buch([]), [auszug([], { zwischenstand: true })]);
  assert.equal(teil.vollstaendigkeitGeprueft, false);
  assert.match(teil.hinweise.join(), /letzte Teil/);
});

test("Sammelzahlung: 238,00 + 119,00 = 357,00, Rest 0", () => {
  const rechnungen = [ein("2026-03-10", "238,00"), ein("2026-03-10", "119,00")];
  const ohneNummer = abgleich(rechnungen, [u("2026-03-10", 35_700)]);
  assert.deepEqual(ohneNummer.zuordnungen[0]?.buchungen, ["b1", "b2"]);
  assert.match(ohneNummer.zuordnungen[0]?.grund ?? "", /Nur die Summe/);
  assert.equal(ohneNummer.vergleich.unterschiedCent, 0);
  const mitNummer = abgleich([ein("2026-03-10", "238,00", { text: "RE-2026-015" }), ein("2026-03-10", "119,00", { text: "RE-2026-016" })], [u("2026-03-12", 35_700, "RE-2026-015, RE 2026-016")]);
  assert.match(mitNummer.zuordnungen[0]?.grund ?? "", /Rechnungsnummer/);
  // Eine Rechnung mit 19 % und 7 % sind zwei Buchungen mit demselben Beleg, aber eine Zahlung: 119,00 + 107,00 = 226,00
  const zweiSaetze = abgleich([ein("2026-03-10", "119,00", { beleg: "2026-117.pdf" }), einnahme("regel-7", "2026-03-10", { brutto: "107,00", beleg: "2026-117.pdf" })], [u("2026-03-10", 22_600, "Rechnung 2026-117")]);
  assert.deepEqual(zweiSaetze.zuordnungen.map((z) => z.buchungen), [["b1", "b2"]]);
});

test("Sammelzahlung mit zwei möglichen Wegen bleibt offen", () => {
  // 357,00 = 238,00 + 119,00 oder 200,00 + 157,00
  const k = abgleich([ein("2026-03-10", "238,00"), ein("2026-03-10", "119,00"), ein("2026-03-10", "200,00"), ein("2026-03-10", "157,00")], [u("2026-03-10", 35_700)]);
  assert.equal(k.zuordnungen.length, 0);
  assert.equal(k.unklar[0]?.buchungen.length, 4);
  pruefeAufteilung(k);
  // Zwei gleiche Sammelzahlungen, nur ein Paar Buchungen: keine bekommt sie
  const streit = abgleich([ein("2026-03-10", "238,00"), ein("2026-03-10", "119,00")], [u("2026-03-10", 35_700, "A"), u("2026-03-11", 35_700, "B")]);
  assert.equal(streit.zuordnungen.length, 0);
  assert.equal(streit.unklar.length, 2);
  pruefeAufteilung(streit);
});

test("Zahlungsdienst: 297,50 − 9,00 = 288,50, die Einnahme bleibt 250,00 netto", () => {
  const verkauf = ein("2026-03-13", "297,50");
  const ohne = abgleich([verkauf], [u("2026-03-13", 28_850)]);
  assert.equal(ohne.ergebnis, "offen");
  assert.equal(ohne.betragWeichtAb.length, 1);
  assert.equal(ohne.vergleich.unterschiedCent, -900);
  assert.match(ohne.betragWeichtAb[0]?.grund ?? "", /9,00 € weniger[\s\S]*Gebühr ist eine eigene Ausgabe, die Einnahme bleibt voll/);
  const alle = [verkauf, ausgabe("ohne-umsatzsteuer", "2026-03-13", { netto: "9,00" })];
  const mit = abgleich(alle, [u("2026-03-13", 28_850)]);
  assert.deepEqual(mit.zuordnungen[0]?.buchungen, ["b1", "b2"]);
  // Einnahmen 250,00 netto + 47,50 Umsatzsteuer = 297,50
  assert.equal(berechneEuer(buch(alle)).summeEinnahmen.betragCent, 29_750);
});

test("Jahreswechsel: Konto 30.12.2026, Buchung 04.01.2027: Hinweis, keine Korrektur", () => {
  const k = abgleich([ein("2026-12-20", "119,00", { zahlungsdatum: "2027-01-04" })], [u("2026-12-30", 11_900)]);
  assert.equal(k.zuordnungen.length, 1);
  assert.deepEqual([k.datumWeichtAb[0]?.zahlungsdatum, k.datumWeichtAb[0]?.tage], ["2027-01-04", -5]);
  assert.match(k.datumWeichtAb[0]?.folge ?? "", /2026[\s\S]*2027[\s\S]*nichts korrigiert/);
  assert.equal(k.buchungen[0]?.zahlungsdatum, "2027-01-04");
  // Auch nach der Bestätigung bleibt der Widerspruch sichtbar
  const bestaetigt = abgleich([ein("2026-12-20", "119,00", { zahlungsdatum: "2027-01-04" })], [u("2026-12-30", 11_900)], { bestaetigt: k.vorschlaege });
  assert.equal(bestaetigt.ergebnis, "alles-erklaert");
  assert.equal(bestaetigt.datumWeichtAb.length, 1);
});

test("Datum: 5 Tage Vorschlag, 6 Tage nur Möglichkeit, anderes Quartal nennt die Folge", () => {
  assert.equal(abgleich([ein("2026-02-10", "119,00")], [u("2026-02-15", 11_900)]).zuordnungen.length, 1);
  const sechs = abgleich([ein("2026-02-10", "119,00")], [u("2026-02-16", 11_900)]);
  assert.equal(sechs.zuordnungen.length, 0);
  assert.equal(sechs.unklar.length, 1);
  assert.match(abgleich([ein("2026-03-31", "119,00")], [u("2026-04-01", 11_900)]).datumWeichtAb[0]?.folge ?? "", /Voranmeldung/);
  assert.equal(abgleich([ein("2026-02-10", "119,00")], [u("2026-02-11", 11_900)]).datumWeichtAb[0]?.folge, null);
});

test("Gleiche Beträge am selben Tag: verschiedene Kunden bleiben offen, völlig gleiche nicht", () => {
  const zwei = [ein("2026-03-10", "119,00", { text: "Kunde A" }), ein("2026-03-10", "119,00", { text: "Kunde B" })];
  const offen = abgleich(zwei, [u("2026-03-10", 11_900, "eins"), u("2026-03-10", 11_900, "zwei")]);
  assert.equal(offen.zuordnungen.length, 0);
  assert.deepEqual([offen.unklar[0]?.umsaetze.length, offen.unklar[0]?.buchungen.length], [2, 2]);
  assert.equal(offen.vergleich.unterschiedCent, 0);
  pruefeAufteilung(offen);
  const gleich = abgleich(zwei, [u("2026-03-10", 11_900, "eins"), u("2026-03-10", 11_900, "eins")]);
  assert.equal(gleich.zuordnungen.length, 2);
  // Ein Umsatz, zwei verschiedene Buchungen: Welche fehlt, weiß niemand
  const einer = abgleich(zwei, [u("2026-03-10", 11_900, "eins")]);
  assert.match(einer.unklar[0]?.grund ?? "", /nicht eindeutig\. Mindestens 1 Buchung zu viel/);
  // Mit Rechnungsnummer ist es eindeutig
  const nummern = [ein("2026-03-10", "119,00", { text: "RE-1001" }), ein("2026-03-10", "119,00", { text: "RE-1002" })];
  const klar = abgleich(nummern, [u("2026-03-10", 11_900, "RE-1002"), u("2026-03-10", 11_900, "RE-1001")]);
  assert.deepEqual(klar.zuordnungen.map((z) => z.buchungen[0]).sort(), ["b1", "b2"]);
  assert.equal(klar.zuordnungen.find((z) => z.buchungen[0] === "b2")?.umsaetze[0], klar.umsaetze.find((x) => x.zweck === "RE-1002")?.id);
});

test("Fremde Rechnungsnummer im Zweck: gleicher Betrag reicht dann nicht", () => {
  const k = abgleich([ein("2026-03-10", "119,00", { text: "Kunde A, RE-1001" }), ein("2026-03-10", "500,00", { text: "Kunde B, RE-1002" })], [u("2026-03-10", 11_900, "Anzahlung RE-1002")]);
  assert.equal(k.zuordnungen.length, 0);
  assert.match(k.unklar[0]?.grund ?? "", /andere Rechnungsnummer/);
});

test("Teilzahlung: eine Zahlung zu wenig, dann beide Teile", () => {
  const rechnung = anlage("2026-03-10", { netto: "1000,00", steuer: "190,00", abschreibung: "linear", nutzungsdauerJahre: 13, text: "Schreibtisch RE-7001" });
  const erste = abgleich([rechnung], [u("2026-03-10", -50_000, "RE-7001 Rate 1")]);
  // −500,00 − (−1.190,00) = 690,00
  assert.equal(erste.vergleich.unterschiedCent, 69_000);
  assert.match(erste.betragWeichtAb[0]?.grund ?? "", /690,00 € weniger[\s\S]*Teilzahlung/);
  // 500,00 + 690,00 = 1.190,00
  const beide = abgleich([rechnung], [u("2026-03-10", -50_000, "RE-7001 Rate 1"), u("2026-04-15", -69_000, "RE-7001 Rate 2")]);
  assert.equal(beide.zuordnungen[0]?.umsaetze.length, 2);
  assert.match(beide.datumWeichtAb[0]?.folge ?? "", /Voranmeldung/);
  pruefeAufteilung(beide);
});

test("Skonto: 3 % von 1.190,00 = 35,70, Eingang 1.154,30; mit Korrekturbuchung stimmt es", () => {
  const rechnung = ein("2026-03-10", "1190,00");
  const ohne = abgleich([rechnung], [u("2026-03-10", 115_430)]);
  assert.match(ohne.betragWeichtAb[0]?.grund ?? "", /35,70 € weniger[\s\S]*Skonto/);
  const mit = abgleich([rechnung, ein("2026-03-10", "-35,70", { korrektur: true })], [u("2026-03-10", 115_430)]);
  assert.deepEqual(mit.zuordnungen[0]?.buchungen, ["b1", "b2"]);
});

test("Ohne Nummer gelten höchstens 5 % Abweichung, darüber fehlt beides", () => {
  // 5 % von 100,00 = 5,00
  assert.equal(abgleich([aus("2026-03-10", "100,00")], [u("2026-03-10", -9_500)]).betragWeichtAb.length, 1);
  const k = abgleich([aus("2026-03-10", "100,00")], [u("2026-03-10", -9_499)]);
  assert.deepEqual([k.betragWeichtAb.length, k.fehltInBuchungen.length, k.fehltAufKonto.length], [0, 1, 1]);
});

test("Erstattung und Rückbuchung: Gutschrift passt zur Korrektur, sonst offen mit Hinweis", () => {
  const gutschrift = abgleich([aus("2026-03-10", "119,00"), aus("2026-03-20", "-119,00", { korrektur: true })], [u("2026-03-10", -11_900), u("2026-03-20", 11_900)]);
  assert.equal(gutschrift.zuordnungen.length, 2);
  const umsaetze = [u("2026-03-10", -11_900, "Lastschrift"), u("2026-03-20", 11_900, "Rückgabe")];
  const offen = abgleich([], umsaetze);
  assert.equal(offen.fehltInBuchungen.length, 2);
  assert.match(offen.fehltInBuchungen[0]?.hinweis ?? "", /20\.03\.2026[\s\S]*Gegenrichtung/);
  const ids = offen.umsaetze.map((x) => x.id);
  assert.equal(abgleich([], umsaetze, { bestaetigt: [{ umsaetze: ids, erklaerung: "hebt-sich-auf" }] }).ergebnis, "alles-erklaert");
  bricht(() => abgleich([], umsaetze, { bestaetigt: [{ umsaetze: [ids[0]], erklaerung: "hebt-sich-auf" }] }), /zusammen 0,00/);
});

test("Eigene Umbuchung: nur bei bekanntem Gegenkonto, und sie nimmt keiner Buchung den Betrag weg", () => {
  const umbuchung = u("2026-03-10", -11_900, "Übertrag", { gegenkonto: "XX00 1111" });
  const kauf = aus("2026-03-10", "119,00");
  const k = abgleich([kauf], [umbuchung, u("2026-03-10", -11_900, "Kauf")], { geschaeftskonten: ["xx001111"] });
  assert.deepEqual(k.ohneBuchung.map((o) => [o.erklaerung, o.bestaetigt]), [["umbuchung", false]]);
  assert.equal(k.zuordnungen.length, 1);
  assert.equal(k.ergebnis, "bestaetigen");
  assert.equal(abgleich([], [umbuchung]).fehltInBuchungen.length, 1);
});

test("Zwei Konten: Umbuchung dazwischen, Buchungen auf beiden, Stände zusammen", () => {
  const a = auszug([u("2026-03-01", 20_000), u("2026-03-02", -5_000, "", { gegenkonto: "B" })], { konto: "A", quelle: "a.xml" });
  const b = auszug([u("2026-03-02", 5_000, "", { gegenkonto: "A" }), u("2026-03-09", -1_190)], { konto: "B", quelle: "b.xml" });
  const k = gleicheKontoAb(buch([ein("2026-03-01", "200,00"), aus("2026-03-09", "11,90")]), [a, b]);
  assert.equal(k.ohneBuchung.length, 2);
  // 200,00 − 50,00 + 50,00 − 11,90 = 188,10
  assert.deepEqual([k.vergleich.endstandLautAuszugCent, k.vergleich.unterschiedCent], [18_810, 0]);
});

test("Fehlt auf dem Konto: bar bezahlt lässt sich erklären, unbezahlt und außerhalb zählen nicht", () => {
  const buchungen = [aus("2026-03-10", "11,90"), ein("2026-03-01", "119,00", { zahlungsdatum: null }), aus("2026-06-10", "23,80"), { art: "homeoffice", tage: 3 }];
  const konto = auszug([], { von: "2026-03-01", bis: "2026-03-31" });
  const k = gleicheKontoAb(buch(buchungen), [konto]);
  assert.deepEqual([k.fehltAufKonto.map((p) => p.id), k.unbezahlt, k.ausserhalb], [["b1"], ["b2"], ["b3"]]);
  // 0,00 − (−11,90) = 11,90
  assert.equal(k.vergleich.unterschiedCent, 1_190);
  const bar = gleicheKontoAb(buch(buchungen), [konto], angaben({ bestaetigt: [{ buchungen: ["b1"], erklaerung: "bar" }] }));
  assert.deepEqual([bar.ergebnis, bar.vergleich.unterschiedCent], ["alles-erklaert", 0]);
});

test("Unbezahlt eingetragene Rechnung: mit Nummer Vorschlag, ohne nur Möglichkeit", () => {
  const offen = (text: string) => ein("2026-03-01", "119,00", { text, zahlungsdatum: null });
  const mit = abgleich([offen("RE-3001")], [u("2026-03-20", 11_900, "RE-3001")]);
  assert.equal(mit.zuordnungen.length, 1);
  assert.match(mit.datumWeichtAb[0]?.folge ?? "", /noch keine Zahlung/);
  const ohne = abgleich([offen("Kunde")], [u("2026-03-20", 11_900)]);
  assert.match(ohne.unklar[0]?.grund ?? "", /noch nicht bezahlt/);
  // Der Betrag zählt erst, wenn die Buchung ein Zahlungsdatum hat
  assert.equal(ohne.vergleich.unterschiedCent, 11_900);
});

test("Doppelt gebucht: ein Umsatz, zwei gleiche Buchungen", () => {
  const k = abgleich([aus("2026-03-10", "59,50", { beleg: "a.pdf" }), aus("2026-03-10", "59,50", { beleg: "a.pdf" })], [u("2026-03-10", -5_950)]);
  assert.equal(k.zuordnungen.length, 1);
  assert.equal(k.fehltAufKonto.length, 1);
  assert.deepEqual(k.doppelt.map((g) => g.buchungen.sort()), [["b1", "b2"]]);
  assert.equal(k.vergleich.unterschiedCent, 5_950);
  // Zwei echte Zahlungen sind kein Doppel, auch mit gleichem Text
  assert.equal(abgleich([aus("2026-03-10", "59,50"), aus("2026-03-11", "59,50")], [u("2026-03-10", -5_950), u("2026-03-11", -5_950)]).doppelt.length, 0);
});

test("Beträge je Buchungsart: Vorzeichen, § 13b, Fremdwährung, Umsatzsteuer", () => {
  const buchungen = [
    ausgabe("13b-eu-19", "2026-03-01", { netto: "100,00" }),
    ausgabe("13b-drittland-19", "2026-03-02", { netto: "90,00", zahlbetrag: "92,35" }),
    { art: "umsatzsteuer", richtung: "gezahlt", betrag: "300,00", zahlungsdatum: "2026-03-03", fuer: "2026-Q1" },
    { art: "umsatzsteuer", richtung: "erstattet", betrag: "40,00", zahlungsdatum: "2026-03-04", fuer: "2026-Q1" },
    { art: "privateinlage", betrag: "500,00", zahlungsdatum: "2026-03-05" },
  ];
  assert.deepEqual(abgleich(buchungen, []).buchungen.map((z) => z.betragCent), [-10_000, -9_235, -30_000, 4_000, 50_000]);
});

test("Umsätze aus dem Folgejahr fehlen nicht, sondern sind nicht geprüft", () => {
  const k = gleicheKontoAb(buch([]), [auszug([u("2027-01-05", -100), u("2026-12-30", 0)], { bis: "2027-01-10" })]);
  assert.deepEqual([k.anderesJahr.length, k.fehltInBuchungen.length, k.ohneBuchung[0]?.erklaerung], [1, 0, "ohne-betrag"]);
  assert.equal(k.vergleich.unterschiedCent, 0);
  pruefeAufteilung(k);
});

test("Bestätigungen: falsche Summe, unbekannte Namen, doppelte Einträge", () => {
  const umsaetze = [u("2026-03-10", 28_850)];
  const [id] = kennungen(umsaetze);
  const buchungen = [ein("2026-03-13", "297,50")];
  const falsch = abgleich(buchungen, umsaetze, { bestaetigt: [{ umsaetze: [id], buchungen: ["b1"] }] });
  assert.equal(falsch.ergebnis, "offen");
  assert.match(falsch.betragWeichtAb[0]?.grund ?? "", /passen aber nicht/);
  bricht(() => abgleich(buchungen, umsaetze, { bestaetigt: [{ umsaetze: [id], buchungen: ["b9"] }] }), /„b9“ gibt es nicht/);
  assert.match(abgleich(buchungen, umsaetze, { bestaetigt: [{ umsaetze: ["weg"], buchungen: ["b1"] }] }).hinweise.join(), /nicht stehen/);
  bricht(() => angaben({ bestaetigt: [{ umsaetze: ["x"], buchungen: ["b1"] }, { umsaetze: ["y"], buchungen: ["b1"] }] }), /mehrfach/);
  bricht(() => angaben({ bestaetigt: [{ umsaetze: ["x"], buchungen: ["b1"], erklaerung: "privat" }] }), /nur eines davon/);
  bricht(() => angaben({ bestaetigt: [{ umsaetze: ["x"], erklaerung: "bar" }] }), /privat, umbuchung/);
  bricht(() => angaben({ unbekannt: 1 }), /gibt es hier nicht/);
  bricht(() => leseKontoangaben('{"format":"kontoangaben/9"}'), /Unbekanntes Format/);
});

test("Kennungen bleiben gleich, wenn der Auszug anders zugeschnitten ist", () => {
  const [a, b, c] = [u("2026-03-01", 100, "a"), u("2026-03-01", 100, "b"), u("2026-03-01", 100, "b")];
  const ids = kennungen([a, b, c]);
  assert.equal(new Set(ids).size, 3);
  assert.deepEqual(kennungen([c, b, a]).sort(), [...ids].sort());
  assert.deepEqual(kennungen([b]), [ids[1]]);
});

test("Rechnungsnummern: Jahre, Monate und Tage sind keine", () => {
  assert.deepEqual(rechnungsnummern(["RE-2026-014 vom 05.03.2026", "Miete 2026", "Umsatzsteuer 2026-03", "2026/117", "scan-2026-03-05", null]), ["re2026014", "2026117"]);
  const treffer = (zweck: string) => abgleich([ein("2026-03-01", "119,00", { text: "RE-2026-014" })], [u("2026-06-01", 11_900, zweck)]).zuordnungen.length;
  assert.equal(treffer("Rg. RE-20 26-014 Danke"), 1);
  assert.equal(treffer("RE-2026-0145"), 0);
  assert.equal(treffer("RE-2026-14"), 0);
});

test("Zufällige Fälle: nichts geht verloren, der Unterschied ist die Summe des Offenen", () => {
  let zustand = 7;
  const zufall = (n: number): number => (zustand = (zustand * 48_271) % 2_147_483_647) % n;
  for (let lauf = 0; lauf < 300; lauf++) {
    const tag = (): string => `2026-03-${String(1 + zufall(28)).padStart(2, "0")}`;
    const cent = (): number => 1_000 + zufall(6) * 500;
    const buchungen = Array.from({ length: zufall(14) }, () => (zufall(2) ? ein : aus)(tag(), (cent() / 100).toFixed(2), zufall(4) ? { text: `RE-${1000 + zufall(6)}` } : { zahlungsdatum: null }));
    const umsaetze = Array.from({ length: zufall(14) }, () => u(tag(), cent() * (zufall(2) ? 1 : -1), zufall(2) ? `RE-${1000 + zufall(6)}` : ""));
    const k = abgleich(buchungen, umsaetze);
    pruefeAufteilung(k);
    const datiert = new Set(k.buchungen.filter((z) => z.zahlungsdatum !== null).map((z) => z.id));
    const betrag = new Map(k.buchungen.map((z) => [z.id, z.betragCent]));
    const offen = [...k.betragWeichtAb, ...k.unklar];
    const summeU = [...offen.map((g) => g.umsaetzeCent), ...k.fehltInBuchungen.map((p) => k.umsaetze.find((x) => x.id === p.id)?.betragCent ?? 0)].reduce((a, b) => a + b, 0);
    const summeZ = [...offen.flatMap((g) => g.buchungen), ...k.fehltAufKonto.map((p) => p.id)].filter((id) => datiert.has(id)).reduce((s, id) => s + (betrag.get(id) ?? 0), 0);
    assert.equal(k.vergleich.unterschiedCent, summeU - summeZ);
    for (const z of k.zuordnungen) assert.equal(z.umsaetzeCent, z.buchungenCent);
  }
});

test("Viele Umsätze und Buchungen zur selben Rechnungsnummer: Ergebnis in Sekunden, nichts geht verloren", () => {
  const tag = (i: number): string => `2026-0${1 + (i % 9)}-15`;
  const buchungen = Array.from({ length: 1_000 }, (_, i) => ein(tag(i), ((10_000 + i * 3) / 100).toFixed(2), { text: "RE-1001" }));
  const start = Date.now();
  const k = abgleich(buchungen, Array.from({ length: 2_500 }, (_, i) => u(tag(i), 50 + i, "RE-1001")));
  assert.ok(Date.now() - start < 30_000);
  assert.deepEqual([k.umsaetze.length, k.buchungen.length], [2_500, 1_000]);
  pruefeAufteilung(k);
});
