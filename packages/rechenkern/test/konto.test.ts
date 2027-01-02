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
  ({ buchungstag, wertstellung: buchungstag, betragCent, name: "", zweck, gegenkonto: null, storno: false, rueckgabe: false, ...rest });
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
  assert.match(mitNummer.zuordnungen[0]?.grund ?? "", /über ihre Nummer/);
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
  assert.equal(bestaetigt.ergebnis, "offen");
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
  assert.match(k.unklar[0]?.grund ?? "", /andere Nummer/);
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
  assert.deepEqual(k.ohneBuchung.map((o) => o.umsaetze.length), [2]);
  // 200,00 − 50,00 + 50,00 − 11,90 = 188,10
  assert.deepEqual([k.vergleich.endstandLautAuszugCent, k.vergleich.unterschiedCent], [18_810, 0]);
});

test("Fehlt auf dem Konto: bar bezahlt lässt sich erklären, unbezahlt und außerhalb zählen nicht", () => {
  const buchungen = [aus("2026-03-10", "11,90"), ein("2026-03-01", "119,00", { zahlungsdatum: null }), aus("2026-06-10", "23,80"), { art: "homeoffice", tage: 3 }];
  const konto = auszug([u("2026-03-02", 0)], { von: "2026-03-01", bis: "2026-03-31" });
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
  assert.equal(k.vergleich.unterschiedCent, -100);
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
  // Eine zweite, gleiche Buchung am selben Abstand: Nur die Nummer macht den Umsatz eindeutig
  const treffer = (zweck: string) => abgleich([ein("2026-03-01", "119,00", { text: "RE-2026-014" }), ein("2026-03-01", "119,00", { text: "Beratung" })], [u("2026-03-04", 11_900, zweck)]).zuordnungen.length;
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

// ---------------------------------------------------------------- „Alles erklärt“ nur, wenn es stimmt

/** Bestätigt alles, was das Programm vorschlägt, wie ein Mensch, der nicht genau hinsieht. */
const allesBestaetigt = (b: Felder[], auszuege: Kontoauszug[], rest: Felder = {}): Kontoabgleich =>
  gleicheKontoAb(buch(b), auszuege, angaben({ ...rest, bestaetigt: gleicheKontoAb(buch(b), auszuege, angaben(rest)).vorschlaege }));

test("Umsatz aus einem anderen Jahr: nicht „alles erklärt“, die −500,00 bleiben im Unterschied", () => {
  const konto = auszug([u("2026-03-03", 11_900), u("2027-01-04", -50_000, "Unbekannt")], { bis: "2027-01-31" });
  const k = allesBestaetigt([ein("2026-03-03", "119,00")], [konto]);
  assert.deepEqual([k.ergebnis, k.vergleich.stimmt, k.vergleich.unterschiedCent, k.vergleich.anderesJahrCent], ["teilweise-geprueft", false, -50_000, -50_000]);
  assert.equal(k.anderesJahr.length, 1);
  // Heben sich zwei auf, stimmen die Summen trotzdem nicht
  const null_ = allesBestaetigt([], [auszug([u("2025-12-30", 500), u("2025-12-31", -500)], { von: "2025-12-01" })]);
  assert.deepEqual([null_.ergebnis, null_.vergleich.unterschiedCent, null_.vergleich.stimmt], ["teilweise-geprueft", 0, false]);
});

test("Ohne einen Umsatz aus dem Jahr ist nie alles erklärt", () => {
  for (const umsaetze of [[], [u("2025-12-31", -50_000)], [u("2099-03-03", 100)]]) {
    assert.equal(allesBestaetigt([], [auszug(umsaetze, { von: "2025-12-01", bis: "2099-12-31" })]).ergebnis, "teilweise-geprueft");
  }
});

test("Bestätigt, aber in der Buchung unbezahlt: offen, 1.190,00 fehlen in den Buchungen", () => {
  const rechnung = (zahlungsdatum: string | null) => ein("2026-03-01", "1190,00", { text: "RE-2026-014", zahlungsdatum });
  const konto = auszug([u("2026-03-03", 119_000, "RE-2026-014")]);
  const k = allesBestaetigt([rechnung(null)], [konto]);
  assert.deepEqual([k.ergebnis, k.vergleich.buchungenCent, k.vergleich.unterschiedCent, k.vergleich.stimmt], ["offen", 0, 119_000, false]);
  // „datumGeprueft“ hilft hier nicht, das Datum muss in die Buchung
  const trotzdem = gleicheKontoAb(buch([rechnung(null)]), [konto], angaben({ bestaetigt: k.zuordnungen.map((z) => ({ umsaetze: z.umsaetze, buchungen: z.buchungen, datumGeprueft: true })) }));
  assert.equal(trotzdem.ergebnis, "offen");
  assert.equal(allesBestaetigt([rechnung("2026-03-03")], [konto]).ergebnis, "alles-erklaert");
});

test("Anderes Jahr oder anderer Zeitraum in der Buchung: offen, bis das Datum stimmt oder geprüft ist", () => {
  for (const [buchungstag, zahlungsdatum] of [["2027-01-02", "2026-12-30"], ["2026-04-01", "2026-03-31"]] as const) {
    const b = [ein("2026-03-03", "11,90"), ein("2026-03-20", "119,00", { zahlungsdatum })];
    const konto = [auszug([u("2026-03-03", 1_190), u(buchungstag, 11_900)], { bis: "2027-01-31" })];
    const k = allesBestaetigt(b, konto);
    assert.equal(k.ergebnis, "offen");
    const geprueft = gleicheKontoAb(buch(b), konto, angaben({ bestaetigt: k.zuordnungen.map((z) => ({ umsaetze: z.umsaetze, buchungen: z.buchungen, datumGeprueft: true })) }));
    assert.deepEqual([geprueft.ergebnis, geprueft.datumWeichtAb.length], ["alles-erklaert", 1]);
  }
  bricht(() => angaben({ bestaetigt: [{ umsaetze: ["x"], erklaerung: "privat", datumGeprueft: true }] }), /datumGeprueft/);
});

test("Kundennummer: gleiche Nummer, aber 184 Tage Abstand und eine Buchung am selben Tag: nicht eindeutig", () => {
  const k = abgleich([ein("2026-03-03", "50,00", { text: "Kunde 4711" }), ein("2026-09-03", "50,00", { text: "Beratung" })], [u("2026-09-03", 5_000, "Kd 4711")]);
  assert.equal(k.zuordnungen.length, 0);
  assert.deepEqual(k.unklar.map((g) => [...g.buchungen].sort()), [["b1", "b2"]]);
  // Auch bei 3 Tagen Abstand geht die Buchung vom selben Tag nicht unter
  assert.equal(abgleich([ein("2026-08-31", "50,00", { text: "Kunde 4711" }), ein("2026-09-03", "50,00", { text: "Beratung" })], [u("2026-09-03", 5_000, "Kd 4711")]).zuordnungen.length, 0);
  pruefeAufteilung(k);
});

test("Vertragsnummer: Der Januar gehört nicht zur Buchung vom März, der Februar auch nicht", () => {
  for (const [tag, tage] of [["2026-01-05", 59], ["2026-02-05", 28]] as const) {
    const k = abgleich([aus("2026-03-05", "40,00", { text: "Telefon, Vertrag 1234567" })], [u(tag, -4_000, "Vertrag 1234567")]);
    assert.equal(k.zuordnungen.length, 0);
    assert.match(k.unklar[0]?.grund ?? "", new RegExp(`Nummer passen, der Tag weicht aber um ${tage} Tage ab`));
  }
  // Nahe Tage: Vorschlag, der Abstand steht im Grund
  const nah = abgleich([aus("2026-03-05", "40,00", { text: "Telefon, Vertrag 1234567" })], [u("2026-03-07", -4_000, "Vertrag 1234567")]);
  assert.match(nah.zuordnungen[0]?.grund ?? "", /Betrag und Nummer stimmen überein, der Tag weicht um 2 Tage ab/);
});

test("Der Umsatz nennt eine Rechnung, die nicht gebucht ist: nicht eindeutig", () => {
  const eine = (text: string, zweck: string) => abgleich([ein("2026-03-05", "500,00", { text })], [u("2026-03-05", 50_000, zweck, { name: "Anderer Kunde" })]);
  for (const [text, zweck] of [["Beratung RE-2026-014", "RE-2026-099"], ["Beratung RE-2026-014", "Rechnung 2026-099"], ["Rechnung 2026/117", "2026/118"], ["Rechnung 10014", "Rg. 10015"]] as const) {
    const k = eine(text, zweck);
    assert.equal(k.zuordnungen.length, 0, zweck);
    assert.match(k.unklar[0]?.grund ?? "", /andere Nummer/);
  }
  // Eine Kundennummer widerspricht der Rechnungsnummer nicht
  assert.equal(eine("Beratung RE-2026-014", "Kd 4711").zuordnungen.length, 1);
  // Ohne Nummer in der Buchung bleibt der Vorschlag, nennt aber die fremde Nummer
  assert.match(eine("Beratung", "RE-2026-099").zuordnungen[0]?.grund ?? "", /RE2026099[\s\S]*in keiner Buchung/);
  // Auch die Summe zweier Buchungen reicht dann nicht: 238,00 + 119,00 = 357,00
  const summe = abgleich([ein("2026-03-10", "238,00", { text: "RE-1001" }), ein("2026-03-10", "119,00", { text: "RE-1002" })], [u("2026-03-10", 35_700, "RE-1099")]);
  assert.equal(summe.zuordnungen.length, 0);
});

const kontoA = (umsaetze: Umsatzangabe[], rest: Partial<Kontoauszug> = {}) => auszug(umsaetze, { konto: "A", quelle: "a.xml", ...rest });
const kontoB = (umsaetze: Umsatzangabe[], rest: Partial<Kontoauszug> = {}) => auszug(umsaetze, { konto: "B", quelle: "b.xml", ...rest });
const nachB = u("2026-03-02", -50_000, "Übertrag", { gegenkonto: "B" });
const vonA = (cent: number, rest: Partial<Umsatzangabe> = {}) => u("2026-03-03", cent, "Übertrag", { gegenkonto: "A", ...rest });

test("Umbuchung: Fehlt der Gegenumsatz im zweiten Auszug oder ist er anders, bleibt sie offen, auch bestätigt", () => {
  for (const b of [[], [vonA(49_000)], [vonA(50_000, { buchungstag: "2026-05-03" })], [vonA(50_000, { gegenkonto: "FREMD" })]]) {
    const auszuege = [kontoA([nachB]), kontoB(b)];
    const k = allesBestaetigt([], auszuege);
    assert.equal(k.ergebnis, "offen");
    assert.match(k.unklar.map((g) => g.grund).join(), /kein Gegenumsatz/);
    const id = k.umsaetze.find((x) => x.betragCent === -50_000)?.id;
    const stur = gleicheKontoAb(buch([]), auszuege, angaben({ bestaetigt: [{ umsaetze: [id], erklaerung: "umbuchung" }] }));
    assert.equal(stur.ergebnis, "offen");
    pruefeAufteilung(stur);
  }
});

test("Umbuchung mit Gegenumsatz: ein Vorschlag für beide Seiten, danach alles erklärt", () => {
  // Der zweite Auszug muss das Gegenkonto nicht nennen
  for (const gegenkonto of ["A", null]) {
    const auszuege = [kontoA([nachB]), kontoB([vonA(50_000, { gegenkonto })])];
    const k = gleicheKontoAb(buch([]), auszuege);
    assert.deepEqual(k.ohneBuchung.map((o) => [o.umsaetze.length, o.erklaerung, o.bestaetigt]), [[2, "umbuchung", false]]);
    assert.equal(allesBestaetigt([], auszuege).ergebnis, "alles-erklaert");
    // Nur eine Seite bestätigt: Die andere bleibt als Vorschlag
    const halb = gleicheKontoAb(buch([]), auszuege, angaben({ bestaetigt: [{ umsaetze: [k.umsaetze[0]?.id], erklaerung: "umbuchung" }] }));
    assert.deepEqual([halb.ergebnis, halb.vorschlaege.length], ["bestaetigen", 1]);
    pruefeAufteilung(halb);
  }
  // Zwei Überweisungen, ein Eingang: eine bleibt offen
  const zwei = allesBestaetigt([], [kontoA([nachB, { ...nachB, zweck: "noch eine" }]), kontoB([vonA(50_000)])]);
  assert.equal(zwei.ergebnis, "offen");
  // Gebühr: −500,00 + 490,00 = −10,00, die Buchung der Gebühr erklärt den Rest
  const gebuehr = [kontoA([nachB]), kontoB([vonA(49_000)])];
  const ids = gleicheKontoAb(buch([]), gebuehr).umsaetze.map((x) => x.id);
  assert.equal(gleicheKontoAb(buch([aus("2026-03-02", "10,00")]), gebuehr, angaben({ bestaetigt: [{ umsaetze: ids, buchungen: ["b1"] }] })).ergebnis, "alles-erklaert");
});

test("Umbuchung: Passt der Eingang ohne Gegenkonto auch zu einer Buchung, ist sie nicht eindeutig", () => {
  const k = gleicheKontoAb(buch([ein("2026-03-03", "500,00")]), [kontoA([nachB]), kontoB([vonA(50_000, { gegenkonto: null })])]);
  assert.equal(k.ergebnis, "offen");
  assert.match(k.unklar.map((g) => g.grund).join(), /mehrere/);
});

test("Umbuchung ohne passenden Auszug: Rückfrage, und nach der Antwort ein Hinweis", () => {
  // Kein Auszug von B, oder er endet, bevor das Geld ankommen muss
  for (const auszuege of [[kontoA([nachB])], [kontoA([nachB]), kontoB([], { bis: "2026-03-03" })], [kontoA([nachB]), kontoB([], { von: "2026-04-01" })]]) {
    const k = gleicheKontoAb(buch([]), auszuege, angaben({ geschaeftskonten: ["B"] }));
    assert.equal(k.ergebnis, "bestaetigen");
    assert.match(k.ohneBuchung[0]?.grund ?? "", /nicht geprüft/);
    const fertig = allesBestaetigt([], auszuege, { geschaeftskonten: ["B"] });
    assert.equal(fertig.ergebnis, "alles-erklaert");
    assert.match(fertig.hinweise.join(), /Gegenbuchung nicht geprüft/);
  }
});

test("Rücklastschrift und neue Zahlung heißen nicht Teilzahlung", () => {
  // 119,00 − 119,00 + 119,00 = 119,00
  const k = abgleich([ein("2026-03-03", "119,00", { text: "RE-1001" })], [u("2026-03-03", 11_900, "RE-1001"), u("2026-03-06", -11_900, "RE-1001", { rueckgabe: true }), u("2026-03-10", 11_900, "RE-1001")]);
  assert.match(k.zuordnungen[0]?.grund ?? "", /Zahlungen und Rückzahlungen/);
  assert.doesNotMatch(k.zuordnungen[0]?.grund ?? "", /Teilzahlung/);
  assert.match(abgleich([], [u("2026-03-06", -11_900, "", { rueckgabe: true })]).fehltInBuchungen[0]?.hinweis ?? "", /Rückgabe/);
});

test("Gleiche Summe, andere Einzelbeträge: kein „0,00 € mehr“", () => {
  // −39,90 − 40,10 = −80,00 = 2 × −40,00
  const k = abgleich([aus("2026-03-05", "40,00", { text: "Vertrag 1234567" }), aus("2026-04-05", "40,00", { text: "Vertrag 1234567" })], [u("2026-03-05", -3_990, "Vertrag 1234567"), u("2026-04-05", -4_010, "Vertrag 1234567")]);
  const gruende = [...k.betragWeichtAb, ...k.unklar].map((g) => g.grund).join();
  assert.doesNotMatch(gruende, /0,00 €/);
  assert.match(gruende, /Summen sind gleich/);
});

test("Nachbuchung mit älterem Tag: Schließen die Stände an, ist das keine Überschneidung", () => {
  const maerz = auszug([u("2026-03-31", 100)], { von: "2026-03-01", bis: "2026-03-31" });
  const april = auszug([u("2026-03-30", 50, "nachgebucht")], { quelle: "april.xml", von: "2026-04-01", bis: "2026-04-30", anfangCent: 100 });
  const k = gleicheKontoAb(buch([]), [maerz, april]);
  assert.deepEqual([k.umsaetze.length, k.konten[0]?.endeCent], [2, 150]);
  // Allein gelesen deckt der Auszug den älteren Tag mit ab
  assert.equal(gleicheKontoAb(buch([aus("2026-03-30", "1,00")]), [april]).fehltAufKonto.length, 1);
});

/**
 * Greift die Zusage „Alles erklärt“ an. Jede Welt ist zuerst vollständig: Zu jedem Umsatz gibt es eine Buchung oder eine Gegenbuchung.
 * Dann kommt genau ein Fehler hinein. Bestätigt wird blind alles, was das Programm vorschlägt.
 * Mit Fehler darf nie „alles erklärt“ stehen, ganz gleich, wie das Programm dorthin kommt.
 */
test("Zufällige Welten mit genau einem Fehler: nie „alles erklärt“", () => {
  let zustand = 11;
  const zufall = (n: number): number => (zustand = (zustand * 48_271) % 2_147_483_647) % n;
  interface Welt { buchungen: Felder[]; a: Umsatzangabe[]; b: Umsatzangabe[] }
  const eins = <T>(liste: T[]): number => zufall(liste.length);
  const ohne = <T>(liste: T[], i: number): T[] => liste.filter((_, k) => k !== i);
  const tausche = <T>(liste: T[], i: number, x: Partial<T>): T[] => liste.map((y, k) => (k === i ? { ...y, ...x } : y));
  const fehler: Record<string, (w: Welt) => Welt> = {
    "Buchung fehlt": (w) => ({ ...w, buchungen: ohne(w.buchungen, eins(w.buchungen)) }),
    "Umsatz fehlt": (w) => ({ ...w, a: ohne(w.a, eins(w.a)) }),
    "Umsatz zu viel": (w) => ({ ...w, a: [...w.a, { ...(w.a[eins(w.a)] as Umsatzangabe) }] }),
    "Buchung doppelt": (w) => ({ ...w, buchungen: [...w.buchungen, { ...w.buchungen[eins(w.buchungen)] }] }),
    "Buchung unbezahlt": (w) => ({ ...w, buchungen: tausche(w.buchungen, eins(w.buchungen), { zahlungsdatum: null }) }),
    "Betrag anders": (w) => { const i = eins(w.a); return { ...w, a: tausche(w.a, i, { betragCent: (w.a[i] as Umsatzangabe).betragCent + 1 + zufall(900) }) }; },
    "Buchung im Folgejahr": (w) => ({ ...w, buchungen: tausche(w.buchungen, eins(w.buchungen), { zahlungsdatum: `2027-01-0${1 + zufall(5)}` }) }),
    "Umsatz aus anderem Jahr": (w) => ({ ...w, a: [...w.a, u(zufall(2) ? "2025-12-31" : "2027-01-04", (1 + zufall(9)) * -500, zufall(2) ? "RE-1001" : "")] }),
    "Umsatz ins andere Jahr verschoben": (w) => ({ ...w, a: tausche(w.a, eins(w.a), { buchungstag: "2027-01-03" }) }),
    "Gegenbuchung fehlt": (w) => ({ ...w, b: ohne(w.b, eins(w.b)) }),
    "Gegenbuchung anders": (w) => { const i = eins(w.b); return { ...w, b: tausche(w.b, i, { betragCent: (w.b[i] as Umsatzangabe).betragCent - 1 - zufall(900) }) }; },
    "Gegenbuchung von fremdem Konto": (w) => ({ ...w, b: tausche(w.b, eins(w.b), { gegenkonto: "FREMD" }) }),
  };
  const ganz = { von: "2025-12-01", bis: "2027-01-31" };
  const pruefe = (w: Welt): Kontoabgleich => allesBestaetigt(w.buchungen, [kontoA(w.a, ganz), kontoB(w.b, ganz)]);
  const tag = (i: number): string => `2026-0${1 + (i % 9)}-${String(1 + zufall(27)).padStart(2, "0")}`;
  let vollstaendig = 0;
  for (let lauf = 0; lauf < 200; lauf++) {
    const w: Welt = { buchungen: [], a: [], b: [] };
    for (let i = 0; i < 2 + zufall(6); i++) {
      const [t, cent, eingang] = [tag(i), (1 + zufall(8)) * 500, zufall(2) === 0];
      const nummer = [`RE-${1001 + i}`, `Vertrag 12345${zufall(2)}7`, ""][zufall(3)] as string;
      w.buchungen.push((eingang ? ein : aus)(t, (cent / 100).toFixed(2), nummer ? { text: nummer } : {}));
      w.a.push(u(t, eingang ? cent : -cent, nummer));
    }
    for (let i = 0; i < 1 + zufall(3); i++) {
      const [t, cent] = [tag(i), (1 + zufall(8)) * 500 * (zufall(2) ? 1 : -1)];
      w.a.push(u(t, cent, "Übertrag", { gegenkonto: "B" }));
      w.b.push(u(t, -cent, "Übertrag", { gegenkonto: "A" }));
    }
    if (pruefe(w).ergebnis === "alles-erklaert") vollstaendig++;
    for (const [name, baue] of Object.entries(fehler)) {
      const kaputt = baue(w);
      const k = pruefe(kaputt);
      assert.notEqual(k.ergebnis, "alles-erklaert", `Lauf ${lauf}, ${name}: ${JSON.stringify(kaputt)}`);
      pruefeAufteilung(k);
    }
  }
  // Sonst wäre die Prüfung oben wertlos
  assert.ok(vollstaendig > 100, `Nur ${vollstaendig} von 200 Welten ohne Fehler sind „alles erklärt“.`);
});

/** Ganz zufällige, auch unsinnige Fälle. Ob „alles erklärt“ stimmen kann, rechnet der Test aus den Eingaben selbst nach. */
test("Zufällige Fälle: „alles erklärt“ hält einer eigenen Nachrechnung stand", () => {
  let zustand = 23;
  const zufall = (n: number): number => (zustand = (zustand * 48_271) % 2_147_483_647) % n;
  let erklaert = 0;
  for (let lauf = 0; lauf < 3_000; lauf++) {
    const tag = (): string => ["2026-03-02", "2026-03-03", "2026-03-06", "2026-04-20", "2025-12-31", "2027-01-02"][zufall(12) % (zufall(4) ? 4 : 6)] as string;
    const text = (): string => ["", "RE-1001", "RE-1002", "Kd 4711"][zufall(4)] as string;
    const cent = (): number => (1 + zufall(3)) * 1_000;
    const b = Array.from({ length: zufall(4) }, () => (zufall(3) ? ein : aus)("2026-03-02", (cent() / 100).toFixed(2), { text: text() || "ohne", zahlungsdatum: zufall(8) ? tag() : null }));
    // Oft passt ein Umsatz zu seiner Buchung oder eine Umbuchung zu ihrer Gegenbuchung, manchmal ist alles Zufall.
    const seiten = { A: [] as Umsatzangabe[], B: [] as Umsatzangabe[] };
    for (const z of gleicheKontoAb(buch(b), [auszug([])]).buchungen) if (zufall(12)) seiten[zufall(2) ? "A" : "B"].push(u(z.zahlungsdatum ?? tag(), z.betragCent, zufall(3) ? z.text : text()));
    for (let i = zufall(3); i > 0; i--) {
      const [t, c] = [tag(), cent()];
      seiten.A.push(u(t, -c, "", { gegenkonto: zufall(5) ? "B" : null }));
      if (zufall(12)) seiten.B.push(u(t, c, "", { gegenkonto: zufall(3) ? "A" : null }));
    }
    if (zufall(5) === 0) seiten.A.push(u(tag(), cent() * (zufall(2) ? 1 : -1), text()));
    const zeit = { von: "2025-12-01", bis: "2027-01-31" };
    const auszuege = [kontoA(seiten.A, zeit), kontoB(seiten.B, zeit)];
    const k = allesBestaetigt(b, auszuege);
    pruefeAufteilung(k);
    if (k.ergebnis !== "alles-erklaert") continue;
    erklaert++;
    const [roh, buchungen] = [auszuege.flatMap((a) => a.umsaetze.map((x) => ({ ...x, konto: a.konto }))), k.buchungen];
    assert.ok(roh.some((x) => x.buchungstag.startsWith("2026")));
    // Jede Buchung ist bezahlt und steht auf dem Konto. Was übrig bleibt, sind Umbuchungen, und die heben sich auf.
    const umgebucht = k.ohneBuchung.flatMap((o) => o.umsaetze).map((id) => k.umsaetze.find((x) => x.id === id) as (typeof k.umsaetze)[number]);
    const summe = (liste: { betragCent: number }[]): number => liste.reduce((s, x) => s + x.betragCent, 0);
    assert.deepEqual(k.zuordnungen.flatMap((z) => z.buchungen).sort(), buchungen.filter((z) => z.zahlungsdatum !== null).map((z) => z.id).sort());
    assert.equal(summe(roh), summe(buchungen.filter((z) => z.zahlungsdatum !== null)));
    assert.equal(summe(umgebucht), 0);
    assert.equal(umgebucht.filter((x) => x.konto === "A").length, umgebucht.filter((x) => x.konto === "B").length);
  }
  assert.ok(erklaert > 50, `Nur ${erklaert} Fälle waren „alles erklärt“.`);
});

test("Monat und Jahr sind keine Rechnungsnummer: 44,99 und 312,00 finden beide ihre Buchung", () => {
  for (const monat of ["04/2026", "04.2026", "2026-04", "4/2026", "04/26"]) {
    const k = abgleich([entnahme("2026-04-15", "312,00"), aus("2026-04-06", "44,99", { text: `Internet ${monat}` })], [u("2026-04-08", -4_499, "Internet"), u("2026-04-15", -31_200, `Beitrag ${monat}`)]);
    assert.deepEqual([k.zuordnungen.length, k.ergebnis], [2, "bestaetigen"], monat);
  }
  assert.deepEqual(rechnungsnummern(["Abo 04/2026", "Abo 2026-04", "USt Q1/2026", "KW12/2026", "vom 05/03/2026", "vom 2026-03-05", "scan_20260305", "20260305", "Fahrt 15/04"]), []);
  // Ein Datum im Zweck ist keine Nummer, auch wenn die Ziffern passen
  const datum = abgleich([ein("2026-10-02", "500,00", { text: "RE-2026-1001" }), ein("2026-10-02", "119,00", { text: "Beratung" })], [u("2026-10-02", 11_900, "Beratung vom 2026-10-01")]);
  assert.deepEqual(datum.zuordnungen.map((z) => z.buchungen), [["b2"]]);
});

test("Rechnungsnummern, deren Ziffern ein Datum ergeben, bleiben Nummern", () => {
  assert.deepEqual(rechnungsnummern(["RE-2026-1001", "2026-1002", "RE20261003", "RG 2026/1231", "RE-04/2026"]), ["re20261001", "20261002", "re20261003", "rg20261231", "re042026"]);
  const k = allesBestaetigt([ein("2026-03-05", "500,00", { text: "RE-2026-1001" })], [auszug([u("2026-03-05", 50_000, "RE-2026-1002", { name: "Anderer Kunde" })])]);
  assert.equal(k.ergebnis, "offen");
  assert.match(k.unklar[0]?.grund ?? "", /andere Nummer/);
});

test("Dieselbe Nummer mit und ohne Kürzel ist dieselbe Rechnung, eine andere bleibt eine andere", () => {
  const eine = (text: string, zweck: string) => abgleich([ein("2026-06-08", "1190,00", { text })], [u("2026-06-08", 119_000, zweck)]);
  for (const [text, zweck] of [["Praxis, RE-2026-019", "Rechnung 2026-019"], ["Rechnung 2026-019", "RE-2026-019"], ["RE-2026-019", "RG 2026-019"], ["RE-2026-019", "zu 2026-019"], ["RE-2026-019", "Nr. 2026-019"]] as const) {
    assert.match(eine(text, zweck).zuordnungen[0]?.grund ?? "", /Betrag, Nummer und Tag/, `${text} ${zweck}`);
  }
  for (const zweck of ["Rechnung 2026-018", "RE-2026-0190", "RG 2026-19"]) assert.equal(eine("Praxis, RE-2026-019", zweck).zuordnungen.length, 0, zweck);
});

test("Eigene Belegnummer bei Ausgaben: kein Widerspruch zur Nummer des Lieferanten, im Text schon", () => {
  const umsatz = [u("2026-03-05", -5_950, "RG 2026-44411")];
  assert.equal(abgleich([aus("2026-03-05", "59,50", { beleg: "2026-042.pdf" })], umsatz).zuordnungen.length, 1);
  assert.equal(abgleich([aus("2026-03-05", "59,50", { text: "Druck, RG 2026-44410", beleg: "2026-042.pdf" })], umsatz).zuordnungen.length, 0);
  // Bei Einnahmen vergibst du die Nummer selbst, auch im Dateinamen
  assert.equal(abgleich([ein("2026-03-05", "59,50", { beleg: "2026-042.pdf" })], [u("2026-03-05", 5_950, "RE 2026-043")]).zuordnungen.length, 0);
  // Der Lieferant hat zufällig dieselbe Nummer wie ein anderer eigener Beleg
  const zufall = abgleich([aus("2026-03-05", "59,50", { beleg: "2026-042.pdf" }), aus("2026-05-20", "20,00", { beleg: "2026-117.pdf" })], [u("2026-03-05", -5_950, "RG 2026-117"), u("2026-05-20", -2_000)]);
  assert.deepEqual(zufall.zuordnungen.map((z) => z.buchungen[0]).sort(), ["b1", "b2"]);
});

test("Umbuchung ohne Kontonummer: Zeigt kein anderer Auszug den Gegenumsatz, bleibt sie offen", () => {
  const ab = u("2026-03-02", -50_000, "Übertrag");
  const mit = (auszuege: Kontoauszug[], rest: Felder = {}) => gleicheKontoAb(buch([]), auszuege, angaben({ ...rest, bestaetigt: [{ umsaetze: kennungen([ab]).map((id) => gleicheKontoAb(buch([]), auszuege).umsaetze.find((x) => x.betragCent === -50_000)?.id ?? id), erklaerung: "umbuchung" }] }));
  const offen = mit([kontoA([ab]), kontoB([])]);
  assert.equal(offen.ergebnis, "offen");
  assert.match(offen.unklar[0]?.grund ?? "", /keinem anderen Auszug[\s\S]*geschaeftskonten/);
  pruefeAufteilung(offen);
  // Steht er dort, verlangt das Programm beide Umsätze in einem Eintrag
  assert.match(mit([kontoA([ab]), kontoB([u("2026-03-03", 50_000)])]).unklar[0]?.grund ?? "", /beide Umsätze in einem Eintrag/);
  // Ein weiteres eigenes Konto ohne Auszug, nur ein Konto oder ein Auszug, der zu früh endet: Die Antwort des Menschen gilt, mit Hinweis
  for (const k of [mit([kontoA([ab]), kontoB([])], { geschaeftskonten: ["C"] }), mit([kontoA([ab])]), mit([kontoA([ab]), kontoB([], { bis: "2026-03-03" })])]) {
    assert.equal(k.ergebnis, "alles-erklaert");
    assert.match(k.hinweise.join(), /Gegenbuchung nicht geprüft/);
  }
});

test("Fremde Nummer mit Leerzeichen, Punkt oder langem Strich: nicht eindeutig, nie blind „alles erklärt“", () => {
  const gebucht = [ein("2026-03-05", "500,00", { text: "Kunde A, RE-2026-014" })];
  const mit = (zweck: string) => allesBestaetigt(gebucht, [auszug([u("2026-03-05", 50_000, zweck)])]);
  for (const zweck of ["RE 2026 099", "Rechnung 2026 099", "RE-2026.099", "RE–2026–099", "RE 2026 - 099", "RE2026 099", "RE 2026\u00a0099.", "Rg. 2026 / 1099", "RE 2026 99"]) {
    const k = mit(zweck);
    assert.equal(k.ergebnis, "offen", zweck);
    assert.match(k.unklar[0]?.grund ?? "", /andere Nummer/, zweck);
  }
  // Die richtige Nummer in denselben Schreibweisen
  for (const zweck of ["RE 2026 014", "Rechnung 2026 014", "RE-2026.014", "RE–2026–014", "RE 2026 - 014"]) {
    assert.match(abgleich(gebucht, [u("2026-03-05", 50_000, zweck)]).zuordnungen[0]?.grund ?? "", /Betrag, Nummer und Tag/, zweck);
  }
  // Jahr und Betrag, Datum und Zahl, zwei Jahre: keine Nummer
  assert.deepEqual(rechnungsnummern(["Beitrag 2026 312,00 EUR", "Beitrag 2026 1.190,00", "vom 05.03.2026 099", "03/2026 099", "Beitrag 2026 – 2027", "Miete 2026 12"]), []);
  for (const zweck of ["Beitrag 2026 500,00 EUR", "vom 05.03.2026 099"]) assert.equal(mit(zweck).ergebnis, "alles-erklaert", zweck);
});

test("Ein Zeitraum mit vollen Tagen ist keine Rechnungsnummer", () => {
  for (const zweck of ["Honorar 01.04.2026-30.04.2026", "Honorar 1.4.2026 - 30.4.2026", "01.04.2026–30.04.2026", "2026-04-01 bis 2026-04-30"]) {
    assert.deepEqual(rechnungsnummern([zweck]), [], zweck);
    assert.equal(abgleich([ein("2026-05-04", "500,00", { text: "Beratung RE-2026-014" })], [u("2026-05-04", 50_000, zweck)]).zuordnungen.length, 1, zweck);
  }
});

test("Nummer nur im Dateinamen des Belegs: Der Vorschlag sagt es dazu", () => {
  const grund = (rest: Felder) => abgleich([aus("2026-03-03", "500,00", rest)], [u("2026-03-05", -50_000, "RG 2026-042")]).zuordnungen[0]?.grund ?? "";
  assert.match(grund({ text: "Papier", beleg: "2026-042.pdf" }), /nur im Beleg oder in der Notiz/);
  assert.doesNotMatch(grund({ text: "Druckerei, RG 2026-042", beleg: "2026-042.pdf" }), /nur im Beleg/);
});

test("Gemischte Nutzung: Die Entnahme für den privaten Teil steckt in der Zahlung des Kaufs", () => {
  // Gerät 1.000 + 190 €, 40 % betrieblich, privat in der Einkommensteuer: Vorsteuer 76 €, Entnahme 1.190 − 76 = 1.114 €.
  const geraet = anlage("2026-03-05", { id: "geraet", netto: "1000,00", steuer: "190,00", abschreibung: "linear", nutzungsdauerJahre: 3, gemischteNutzung: { gegenstand: "geraet", betrieblichProzent: 40, einkommensteuer: "privat", umsatzsteuer: "anteilig" } });
  // Vertrag 100 + 19 €, 50 %: Kosten 50 €, Vorsteuer 9,50 €, privat 59,50 €.
  const vertrag = aus("2026-04-01", "119,00", { id: "vertrag", kategorie: "telekommunikation", gemischteNutzung: { gegenstand: "vertrag", betrieblichProzent: 50 } });
  const konto = [u("2026-03-05", -119_000), u("2026-04-01", -11_900)];
  const k = abgleich([geraet, vertrag, { ...entnahme("2026-03-05", "1114,00"), id: "p1" }, { ...entnahme("2026-04-01", "59,50"), id: "p2" }], konto);
  assert.deepEqual([k.vergleich.unterschiedCent, k.fehltAufKonto, k.zuordnungen.map((z) => z.buchungen)], [0, [], [["geraet"], ["vertrag"]]]);
  assert.match(k.hinweise.join("\n"), /„p1“ ist der private Teil von „geraet“/);
  pruefeAufteilung(k);
  // Die Beträge sind genau die aus der EÜR.
  const h = berechneEuer(buch([geraet, vertrag])).hinweise.join("\n");
  assert.match(h, /1\.114,00 € als „privatentnahme“/);
  assert.match(h, /laufenden Kosten beträgt 59,50 €/);

  // Anderer Betrag oder Tag: eigene Zahlung. Zwei gleiche Entnahmen: nur eine steckt im Kauf.
  const offen = (...e: Felder[]) => abgleich([geraet, ...e], [u("2026-03-05", -119_000)]).vergleich.unterschiedCent;
  assert.equal(offen(entnahme("2026-03-05", "1113,99")), 111_399);
  assert.equal(offen(entnahme("2026-03-06", "1114,00")), 111_400);
  assert.equal(offen(entnahme("2026-03-05", "1114,00"), entnahme("2026-03-05", "1114,00")), 111_400);
  // Gerät im Betrieb: Dort gibt es keine Entnahme für den Kauf.
  const betrieb = anlage("2026-03-05", { id: "geraet", netto: "1000,00", steuer: "190,00", abschreibung: "linear", nutzungsdauerJahre: 3, gemischteNutzung: { gegenstand: "geraet", betrieblichProzent: 60, einkommensteuer: "betrieb", umsatzsteuer: "anteilig" } });
  assert.equal(abgleich([betrieb, entnahme("2026-03-05", "1076,00")], [u("2026-03-05", -119_000)]).vergleich.unterschiedCent, 107_600);
  // Wer die Entnahme schon selbst erklärt hat, behält sein Ergebnis.
  const erklaert = abgleich([geraet, { ...entnahme("2026-03-05", "1114,00"), id: "p1" }], [u("2026-03-05", -119_000)], { bestaetigt: [{ buchungen: ["p1"], erklaerung: "anderes-konto" }] });
  assert.deepEqual([erklaert.vergleich.unterschiedCent, erklaert.ohneKonto.length], [0, 1]);
});
