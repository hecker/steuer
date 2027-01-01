/** Umsatzsteuer: Meldungen gegen die Konten. Alle Zahlen erfunden und von Hand gerechnet. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Buecher, type Buchpruefung, type Umsatzsteuerzeile, berechneBuecher, leseJahresdateien } from "../src/index.ts";
import { FIRMA, SALDEN, angaben } from "./gmbh-hilfe.ts";
import { anlage, ausgabe, bricht, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const NEIN = Object.fromEntries(["einfuhr", "vorsteuerberichtigung", "entnahmen", "wechsel", "geschaeftsveraeusserung", "steuerausweis", "sonderregelungen"].map((k) => [k, false]));

interface Fall { gemeldet?: Felder | null; jahr?: Felder; firma?: Felder; anfang?: Felder; stand?: string; abschluss?: Felder }
/** Der Zwischenstand am 31.12. prüft dasselbe wie das Jahr, braucht aber keinen passenden Kontostand. Das Jahr bekommt ihn aus dem Konto. */
function buecher(buchungen: Felder[], { gemeldet = null, jahr = {}, firma = {}, anfang = {}, stand, abschluss = {} }: Fall = {}): Buecher {
  const datei = JSON.stringify({
    format: "steuern-buchungen/1", jahr: 2026, firma: { ...FIRMA, ...firma }, umsatzsteuerangaben: { sonderfall: "keiner" },
    umsatzsteuerjahr: { ...(gemeldet && { voranmeldungen: gemeldet }), trifftZu: NEIN, ...jahr },
    buchungen: buchungen.map((b, i) => ({ id: `b${i + 1}`, text: "Test", beleg: `b${i + 1}.pdf`, ...b })),
  });
  const mit = (bank: string, rest: Felder = {}) => leseJahresdateien([datei, angaben(bank, { ...rest, ...abschluss }, { salden: { ...SALDEN, ...anfang } })], { laufend: true });
  if (stand) return berechneBuecher(mit("0,00"), { stand });
  const bank = berechneBuecher(mit("0,00"), { stand: "2026-12-31" }).konten.find((k) => k.konto === "1500")?.endeCent ?? 0;
  return berechneBuecher(mit((bank / 100).toFixed(2).replace(".", ",")));
}
const zeile = (b: Buecher, zeitraum: string): Umsatzsteuerzeile => b.umsatzsteuer.find((z) => z.zeitraum === zeitraum) ?? assert.fail(`${zeitraum} fehlt`);
const kurz = (z: Umsatzsteuerzeile): unknown[] => [z.stand, z.kontoCent, z.berechnetCent, z.gemeldetCent, z.ungeklaertCent];
const posten = (liste: Umsatzsteuerzeile["erklaert"]): [string | null, number][] => liste.map((p) => [p.herkunft?.id ?? null, p.betragCent]);
const pruefung = (b: Buecher, was: string): Buchpruefung => b.pruefungen.find((p) => p.was === was) ?? assert.fail(`${was} fehlt: ${b.pruefungen.map((p) => p.was).join(" | ")}`);
/** Konto plus Erklärtes plus Ungeklärtes ergibt immer genau die Meldung. */
function gehtAuf(b: Buecher): Buecher {
  for (const z of b.umsatzsteuer) if (z.berechnetCent !== null) assert.equal(z.kontoCent + z.erklaert.reduce((s, e) => s + e.betragCent, 0) + z.ungeklaertCent, z.gemeldetCent ?? z.berechnetCent, z.zeitraum);
  return b;
}

const verkauf = (tag: string, netto: string, steuer: string, rest: Felder = {}): Felder => einnahme("regel-19", tag, { netto, steuer, ...rest });
const kauf = (tag: string, netto: string, steuer: string, rest: Felder = {}): Felder => ausgabe("inland-19", tag, { netto, steuer, ...rest });
const NULL = { "2026-Q1": "0,00", "2026-Q2": "0,00", "2026-Q3": "0,00", "2026-Q4": "0,00" };

test("Alles gemeldet und gezahlt: Meldungen, Jahreserklärung und Konten sind gleich", () => {
  // Q1: 190 - 38 = 152, gezahlt im April
  const b = gehtAuf(buecher([verkauf("2026-02-10", "1000,00", "190,00"), kauf("2026-03-31", "200,00", "38,00"),
    { art: "umsatzsteuer", richtung: "gezahlt", betrag: "152,00", zahlungsdatum: "2026-04-10", fuer: "2026-Q1" }], { gemeldet: { ...NULL, "2026-Q1": "152,00" } }));
  assert.deepEqual(kurz(zeile(b, "2026-Q1")), ["nur-summe", 152_00, 152_00, 152_00, 0]);
  assert.deepEqual(kurz(zeile(b, "2026-Q2")), ["nur-summe", 0, 0, 0, 0]);
  assert.deepEqual(kurz(zeile(b, "2026-jahr")), ["offen", 152_00, 152_00, null, 0]);
  assert.match(zeile(b, "2026-jahr").text, /abgegebene Jahreserklärung ist damit nicht verglichen/);
  assert.equal(pruefung(b, "Zahlung Umsatzsteuer 1. Quartal 2026").stand, "passt");
  assert.ok(b.pruefungen.every((p) => p.stand !== "passt-nicht"));
});

test("Fehlte eine Buchung in der Meldung, stehen Betrag, Zeitraum und Beleg da", () => {
  // Gemeldet nur b1: 190. Auf den Konten auch b2: 57
  const b = gehtAuf(buecher([verkauf("2026-02-10", "1000,00", "190,00"), verkauf("2026-03-31", "300,00", "57,00")], { gemeldet: { ...NULL, "2026-Q1": "190,00" } }));
  const z = zeile(b, "2026-Q1");
  assert.deepEqual(kurz(z), ["passt-nicht", 247_00, 247_00, 190_00, -57_00]);
  assert.deepEqual(posten(z.moeglich), [["b2", 57_00]]);
  const p = pruefung(b, "Voranmeldung 1. Quartal 2026");
  assert.deepEqual([p.stand, p.unterschiedCent, p.belege], ["passt-nicht", -57_00, ["b2.pdf"]]);
  assert.match(p.text, /Gemeldet 190,00 €, laut Konten 247,00 €\. Ungeklärt bleiben -57,00 €\. Genau so viel macht aus: „b2“\. Fehlte sie/);
});

test("Im falschen Zeitraum oder doppelt gemeldet: Die passende Buchung wird genannt", () => {
  // b2 gehört in das 2. Quartal, gemeldet ist sie im 1. Dort fehlt sie dann.
  const falsch = gehtAuf(buecher([verkauf("2026-02-10", "1000,00", "190,00"), verkauf("2026-04-01", "300,00", "57,00")], { gemeldet: { ...NULL, "2026-Q1": "247,00" } }));
  assert.deepEqual([kurz(zeile(falsch, "2026-Q1")), posten(zeile(falsch, "2026-Q1").moeglich)], [["passt-nicht", 190_00, 190_00, 247_00, 57_00], [["b2", 57_00]]]);
  assert.match(zeile(falsch, "2026-Q1").text, /Gehört laut Buchung in: 2\. Quartal 2026\. Hier mitgemeldet/);
  assert.deepEqual(kurz(zeile(falsch, "2026-Q2")), ["passt-nicht", 57_00, 57_00, 0, -57_00]);
  const doppelt = gehtAuf(buecher([verkauf("2026-02-10", "1000,00", "190,00"), kauf("2026-02-11", "100,00", "19,00")], { gemeldet: { ...NULL, "2026-Q1": "152,00" } }));
  assert.deepEqual(posten(zeile(doppelt, "2026-Q1").moeglich), [["b2", -19_00]]);
  assert.match(zeile(doppelt, "2026-Q1").text, /Doppelt gemeldet/);
});

test("Erklärt keine einzelne Buchung die Abweichung, kommen alle in Frage, die größte zuerst", () => {
  const z = zeile(gehtAuf(buecher([kauf("2026-02-10", "100,00", "19,00"), verkauf("2026-02-10", "1000,00", "190,00")], { gemeldet: { ...NULL, "2026-Q1": "170,00", "2026-Q3": "5,00" } })), "2026-Q1");
  assert.deepEqual([kurz(z), posten(z.moeglich)], [["passt-nicht", 171_00, 171_00, 170_00, -1_00], [["b2", 190_00], ["b1", -19_00]]]);
  const leer = zeile(buecher([], { gemeldet: { ...NULL, "2026-Q3": "5,00" } }), "2026-Q3");
  assert.deepEqual([kurz(leer), leer.moeglich], [["passt-nicht", 0, 0, 5_00, 5_00], []]);
  assert.match(leer.text, /keine Buchung mit Umsatzsteuer\. Fehlt eine/);
});

test("Runden auf volle Euro ist benannt, nicht unterschlagen", () => {
  // 100,99 und 200,99: Konten 19,19 + 38,19 = 57,38. Meldung: 19 % von 301 = 57,19. Jahr ebenso.
  const b = gehtAuf(buecher([verkauf("2026-02-10", "100,99", "19,19"), verkauf("2026-02-11", "200,99", "38,19")], { gemeldet: { ...NULL, "2026-Q1": "57,19" } }));
  const z = zeile(b, "2026-Q1");
  assert.deepEqual([kurz(z), posten(z.erklaert)], [["nur-summe", 57_38, 57_19, 57_19, 0], [[null, -19]]]);
  assert.match(pruefung(b, "Voranmeldung 1. Quartal 2026").text, /laut Konten 57,38 €\. Erklärt sind -0,19 €: -0,19 € Runden/);
  // Über zwei Quartale: je 19 % von 100 bzw. 200 = 57,00, im Jahr 19 % von 301 = 57,19
  const zwei = gehtAuf(buecher([verkauf("2026-02-10", "100,99", "19,19"), verkauf("2026-05-11", "200,99", "38,19")], { gemeldet: { ...NULL, "2026-Q1": "19,00", "2026-Q2": "38,00" } }));
  assert.deepEqual(["2026-Q1", "2026-Q2", "2026-jahr"].map((q) => posten(zeile(zwei, q).erklaert)), [[[null, -19]], [[null, -19]], [[null, -19]]]);
  // Ein Cent mehr ist kein Runden.
  assert.deepEqual(kurz(zeile(buecher([verkauf("2026-02-10", "100,99", "19,19")], { gemeldet: { ...NULL, "2026-Q1": "19,01" } }), "2026-Q1")), ["passt-nicht", 19_19, 19_00, 19_01, 1]);
});

test("Rechnung nach der Leistung: Vorsteuer steht früher auf dem Konto als in der Meldung", () => {
  const b = gehtAuf(buecher([kauf("2026-03-31", "500,00", "95,00", { rechnungsdatum: "2026-04-01", zahlungsdatum: "2026-04-20" })], { gemeldet: { ...NULL, "2026-Q2": "-95,00" } }));
  assert.deepEqual([kurz(zeile(b, "2026-Q1")), posten(zeile(b, "2026-Q1").erklaert)], [["nur-summe", -95_00, 0, 0, 0], [["b1", 95_00]]]);
  assert.deepEqual([kurz(zeile(b, "2026-Q2")), posten(zeile(b, "2026-Q2").erklaert)], [["nur-summe", 0, -95_00, -95_00, 0], [["b1", -95_00]]]);
  assert.match(zeile(b, "2026-Q1").text, /§ 15 Abs\. 1.*Auf dem Konto: 1\. Quartal 2026\. In der Meldung: 2\. Quartal 2026/);
  assert.deepEqual(zeile(b, "2026-jahr").erklaert, []);
  // Rechnung erst im neuen Jahr: Auch die Jahreserklärung enthält sie nicht.
  const spaeter = gehtAuf(buecher([kauf("2026-12-20", "500,00", "95,00", { rechnungsdatum: "2027-01-05", zahlungsdatum: null })], { gemeldet: NULL }));
  assert.deepEqual([kurz(zeile(spaeter, "2026-jahr")), posten(zeile(spaeter, "2026-jahr").erklaert)], [["offen", -95_00, 0, null, 0], [["b1", 95_00]]]);
  assert.match(zeile(spaeter, "2026-jahr").text, /In der Meldung: nach 2026/);
});

test("Ist-Versteuerung: offene Rechnungen stehen auf dem Konto, gemeldet wird bei Zahlung", () => {
  const b = gehtAuf(buecher([
    verkauf("2026-02-10", "1000,00", "190,00", { zahlungsdatum: "2026-05-02" }), verkauf("2026-11-10", "300,00", "57,00", { zahlungsdatum: null }),
    verkauf("2025-12-10", "200,00", "38,00", { zahlungsdatum: "2026-01-10" }),
  ], { firma: { umsatzsteuer: "ist" }, anfang: { "1200": "238,00", "2410": "38,00", "2020": "5200,00" }, gemeldet: { ...NULL, "2026-Q1": "38,00", "2026-Q2": "190,00" } }));
  assert.deepEqual([kurz(zeile(b, "2026-Q1")), posten(zeile(b, "2026-Q1").erklaert)], [["nur-summe", 190_00, 38_00, 38_00, 0], [["b1", -190_00], ["b3", 38_00]]]);
  assert.deepEqual(kurz(zeile(b, "2026-Q2")), ["nur-summe", 0, 190_00, 190_00, 0]);
  assert.deepEqual([kurz(zeile(b, "2026-Q4")), posten(zeile(b, "2026-Q4").erklaert)], [["nur-summe", 57_00, 0, 0, 0], [["b2", -57_00]]]);
  assert.match(zeile(b, "2026-Q4").text, /erst mit der Zahlung/);
  assert.match(zeile(b, "2026-Q1").text, /schon seit dem Vorjahr/);
  assert.deepEqual(posten(zeile(b, "2026-jahr").erklaert), [["b2", -57_00], ["b3", 38_00]]);
  // Der Anfang von 38,00 ist kein Rest: Er gehört in die Meldung dieses Jahres.
  assert.deepEqual([pruefung(b, "Umsatzsteuer aus der Zeit vor 2026").stand, /Erst ab 2026 zu melden sind davon 38,00/.test(pruefung(b, "Umsatzsteuer aus der Zeit vor 2026").text)], ["nur-summe", true]);
});

test("Anzahlung des Kunden im Vorquartal, und eine Gutschrift", () => {
  const anzahlung = gehtAuf(buecher([verkauf("2026-05-10", "1000,00", "190,00", { zahlungsdatum: "2026-03-31", rechnungsdatum: "2026-03-20" })], { gemeldet: { ...NULL, "2026-Q1": "190,00" } }));
  assert.deepEqual([posten(zeile(anzahlung, "2026-Q1").erklaert), posten(zeile(anzahlung, "2026-Q2").erklaert)], [[["b1", 190_00]], [["b1", -190_00]]]);
  // Nachlass im März, zurückgezahlt im April: gemeldet wird mit der Rückzahlung.
  const gutschrift = gehtAuf(buecher([verkauf("2026-01-10", "1000,00", "190,00"), verkauf("2026-03-20", "-100,00", "-19,00", { zahlungsdatum: "2026-04-05", korrektur: true, rechnungBezahlt: true })], { gemeldet: { ...NULL, "2026-Q1": "190,00", "2026-Q2": "-19,00" } }));
  assert.deepEqual([kurz(zeile(gutschrift, "2026-Q1")), posten(zeile(gutschrift, "2026-Q1").erklaert)], [["nur-summe", 171_00, 190_00, 190_00, 0], [["b2", 19_00]]]);
  assert.match(zeile(gutschrift, "2026-Q1").text, /§ 17 Abs\. 1 UStG/);
});

test("§ 13b: Der abziehbare Teil steht nicht auf dem Konto und nicht in der Zahllast, der andere in beiden", () => {
  const b = gehtAuf(buecher([ausgabe("13b-eu-19", "2026-02-10", { netto: "100,00", steuer: "0,00" }), ausgabe("13b-eu-19", "2026-02-10", { netto: "200,00", steuer: "0,00", vorsteuerabzug: false })], { gemeldet: { ...NULL, "2026-Q1": "38,00" } }));
  assert.deepEqual([kurz(zeile(b, "2026-Q1")), zeile(b, "2026-Q1").erklaert], [["nur-summe", 38_00, 38_00, 38_00, 0], []]);
});

test("Zahlungen: anderer Betrag, falscher Zeitraum, noch nicht gebucht", () => {
  const zahlung = (betrag: string, fuer: string, richtung = "gezahlt"): Felder => ({ art: "umsatzsteuer", richtung, betrag, zahlungsdatum: "2026-04-10", fuer });
  const umsatz = verkauf("2026-02-10", "1000,00", "190,00");
  const gemeldet = { ...NULL, "2026-Q1": "190,00" };
  const was = "Zahlung Umsatzsteuer 1. Quartal 2026";
  const weniger = pruefung(buecher([umsatz, zahlung("109,00", "2026-Q1")], { gemeldet }), was);
  assert.deepEqual([weniger.stand, weniger.unterschiedCent, weniger.belege], ["passt-nicht", 81_00, ["b2.pdf"]]);
  const fehlt = buecher([umsatz, zahlung("190,00", "2026-03")], { gemeldet });
  assert.match(pruefung(fehlt, was).text, /nichts gebucht\. Steht die Zahlung noch aus/);
  assert.match(pruefung(fehlt, "Zahlungen ohne Meldung").text, /190,00 € .*„b2“ für 2026-03/);
  // Fällig am 10.04.: Am 31.03. kann sie noch nicht gebucht sein.
  const maerz = pruefung(buecher([umsatz, zahlung("190,00", "2026-Q1")], { gemeldet, stand: "2026-03-31" }), was);
  assert.match(maerz.text, /Fällig ist sie am 10\.04\.2026/);
});

test("Vorjahr: Ein Rest aus dem Anfangswert bleibt sichtbar", () => {
  const b = buecher([{ art: "umsatzsteuer", richtung: "gezahlt", betrag: "190,00", zahlungsdatum: "2026-01-10", fuer: "2025-Q4" }], { gemeldet: NULL, anfang: { "2410": "190,07", "1500": "30190,07" } });
  const p = pruefung(b, "Umsatzsteuer aus der Zeit vor 2026");
  assert.equal(p.stand, "offen");
  assert.match(p.text, /Es bleiben 0,07 €.*vom Runden/);
});

test("Sondervorauszahlung: im Dezember abgezogen und als Zahlung geprüft", () => {
  const monate = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2026-${String(i + 1).padStart(2, "0")}`, "0,00"]));
  const firma = { voranmeldung: "monat", dauerfristverlaengerung: true, sondervorauszahlung: "100,00" };
  const sonder = { art: "umsatzsteuer", richtung: "gezahlt", betrag: "100,00", zahlungsdatum: "2026-02-10", fuer: "2026-sondervorauszahlung" };
  const b = gehtAuf(buecher([verkauf("2026-12-10", "1000,00", "190,00"), sonder], { firma, gemeldet: { ...monate, "2026-12": "90,00" } }));
  assert.deepEqual([kurz(zeile(b, "2026-12")), posten(zeile(b, "2026-12").erklaert)], [["nur-summe", 190_00, 90_00, 90_00, 0], [[null, -100_00]]]);
  assert.equal(pruefung(b, "Zahlung Sondervorauszahlung 2026").stand, "passt");
  const ohne = zeile(gehtAuf(buecher([verkauf("2026-12-10", "1000,00", "190,00"), sonder], { firma, gemeldet: { ...monate, "2026-12": "190,00" } })), "2026-12");
  assert.deepEqual([ohne.stand, ohne.ungeklaertCent], ["passt-nicht", 100_00]);
  assert.match(ohne.text, /genau die Sondervorauszahlung/);
});

test("Zwei Fehler heben sich auf: Die Kennzahlen zeigen es", () => {
  const b = gehtAuf(buecher([verkauf("2026-02-10", "1000,00", "190,00"), kauf("2026-02-10", "100,00", "19,00")], { gemeldet: { ...NULL, "2026-Q1": { betrag: "171,00", kennzahlen: { "81": "1100", "66": "38,00" } } } }));
  const z = zeile(b, "2026-Q1");
  assert.deepEqual([z.stand, z.ungeklaertCent, pruefung(b, z.bezeichnung).unterschiedCent], ["passt-nicht", 0, null]);
  assert.match(z.text, /Die Summe stimmt, einzelne Kennzahlen aber nicht\. Kennzahl 66: gemeldet 38,00 €, nach den Buchungen 19,00 €\. Kennzahl 81: gemeldet 1\.100,00 €/);
});

test("Festgesetzte Jahressteuer gegen die Konten", () => {
  const buchungen = [verkauf("2026-02-10", "1000,00", "190,00"), kauf("2026-05-10", "100,00", "19,00")];
  const gleich = zeile(gehtAuf(buecher(buchungen, { gemeldet: null, jahr: { festgesetzt: "171,00" } })), "2026-jahr");
  assert.deepEqual(kurz(gleich), ["nur-summe", 171_00, 171_00, 171_00, 0]);
  assert.doesNotMatch(gleich.text, /nicht verglichen/);
  const z = zeile(gehtAuf(buecher(buchungen, { gemeldet: null, jahr: { festgesetzt: "190,00" } })), "2026-jahr");
  assert.deepEqual([kurz(z), posten(z.moeglich)], [["passt-nicht", 171_00, 171_00, 190_00, 19_00], [["b2", -19_00]]]);
});

test("Fehlt etwas, steht es als offen da und nichts bricht ab", () => {
  const b = gehtAuf(buecher([verkauf("2026-02-10", "1000,00", "190,00")]));
  assert.deepEqual(kurz(zeile(b, "2026-Q1")), ["offen", 190_00, 190_00, null, 0]);
  assert.match(pruefung(b, "Umsatzsteuer-Voranmeldungen").text, /nennt nicht, was gemeldet ist/);
  assert.equal(pruefung(b, "Jahreserklärung 2026").stand, "offen");
  // Eine fehlt: null heißt weder gemeldet noch festgesetzt
  const eine = buecher([verkauf("2026-02-10", "1000,00", "190,00")], { gemeldet: { ...NULL, "2026-Q1": null } });
  assert.equal(pruefung(eine, "Voranmeldung 1. Quartal 2026").stand, "offen");
  // Unklare Gutschrift: nur der betroffene Zeitraum bleibt offen
  const unklar = buecher([verkauf("2026-03-20", "-100,00", "-19,00", { zahlungsdatum: "2026-04-05", korrektur: true }), verkauf("2026-07-20", "100,00", "19,00")], { gemeldet: { ...NULL, "2026-Q3": "19,00" } });
  assert.deepEqual(["2026-Q1", "2026-Q2", "2026-Q3"].map((z) => zeile(unklar, z).stand), ["offen", "offen", "nur-summe"]);
  assert.match(zeile(unklar, "2026-Q1").text, /rechnungBezahlt/);
});

test("Zwischenstand: nur ganze Zeiträume, ohne Jahreserklärung", () => {
  const buchungen = [verkauf("2026-02-10", "1000,00", "190,00", { zahlungsdatum: "2026-05-20" }), kauf("2026-04-10", "100,00", "19,00")];
  const mai = gehtAuf(buecher(buchungen, { gemeldet: { ...NULL, "2026-Q1": "190,00" }, stand: "2026-05-31" }));
  assert.deepEqual(mai.umsatzsteuer.map((z) => [z.zeitraum, z.stand]), [["2026-Q1", "nur-summe"]]);
  const januar = buecher(buchungen, { stand: "2026-01-31" });
  assert.deepEqual(januar.umsatzsteuer, []);
  assert.match(pruefung(januar, "Umsatzsteuer").text, /noch kein Zeitraum/);
  // Anzahlung im März, Leistung im Mai: Am 31.03. steht die Steuer schon auf dem Konto.
  const anzahlung = gehtAuf(buecher([verkauf("2026-05-10", "1000,00", "190,00", { zahlungsdatum: "2026-03-20" })], { gemeldet: { ...NULL, "2026-Q1": "190,00" }, stand: "2026-03-31" }));
  assert.deepEqual([kurz(zeile(anzahlung, "2026-Q1")), zeile(anzahlung, "2026-Q1").erklaert], [["nur-summe", 190_00, 190_00, 190_00, 0], []]);
});

test("Von Voranmeldungen befreit und Kleinunternehmer", () => {
  const befreit = gehtAuf(buecher([verkauf("2026-02-10", "1000,00", "190,00")], { firma: { voranmeldung: "befreit" }, jahr: { festgesetzt: "190,00" } }));
  assert.deepEqual(befreit.umsatzsteuer.map((z) => [z.zeitraum, ...kurz(z)]), [["2026-jahr", "nur-summe", 190_00, 190_00, 190_00, 0]]);
  const klein = buecher([einnahme("kleinunternehmer", "2026-02-10", { netto: "1000,00" })], { firma: { umsatzsteuer: "kleinunternehmer", gesamtumsatzVorjahr: "5000,00" } });
  assert.deepEqual(klein.umsatzsteuer, []);
  assert.equal(pruefung(klein, "Umsatzsteuer").stand, "passt");
});

test("Beispiele: Die Rechnung geht an jedem Monatsende auf", () => {
  const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
  for (const dateien of [["gmbh-2026.json", "gmbh-abschluss-2026.json"], ["gmbh-2025.json", "gmbh-abschluss-2025.json"], ["holding-2026.json"]]) {
    const gelesen = leseJahresdateien(dateien.map(lies), { laufend: true });
    const jahr = dateien[0]?.slice(-9, -5);
    for (const stand of [null, "01-31", "03-31", "06-30", "08-31", "09-30", "12-31"]) {
      const b = gehtAuf(berechneBuecher(gelesen, { stand: stand && `${jahr}-${stand}` }));
      assert.ok(b.pruefungen.some((p) => p.thema === "umsatzsteuer") && b.pruefungen.every((p) => p.stand !== "passt-nicht"), `${dateien[0]} ${stand}`);
    }
  }
});

// ---------- Aus der Nachprüfung ----------

test("Zwei Fehler im selben Zeitraum heben sich auf: ohne Kennzahlen nie „passt“, mit Kennzahlen nie still", () => {
  // Verkauf und Einkauf mit je 190 € Steuer fehlen beide in der Meldung: 190 - 190 = 0
  const buchungen = [verkauf("2026-02-10", "1000,00", "190,00"), kauf("2026-03-10", "1000,00", "190,00")];
  const summe = gehtAuf(buecher(buchungen, { gemeldet: NULL, jahr: { festgesetzt: "0,00" } }));
  for (const [zeitraum, was] of [["2026-Q1", "Voranmeldung 1. Quartal 2026"], ["2026-jahr", "Jahreserklärung 2026"]] as const) {
    const z = zeile(summe, zeitraum);
    assert.deepEqual([kurz(z), z.getrennt], [["nur-summe", 0, 0, 0, 0], { steuer: { berechnetCent: 190_00, gemeldetCent: null }, vorsteuer: { berechnetCent: 190_00, gemeldetCent: null } }]);
    assert.equal(pruefung(summe, was).stand, "nur-summe");
    assert.match(pruefung(summe, was).text, /Genau aufheben würden sich „b1“ und „b2“\. Standen sie in der Meldung\?/);
  }
  // Was „Summe stimmt“ heißt, steht einmal oben und unter keinem Zeitraum.
  const satz = "Bei „Summe stimmt“ ist nur die Summe geprüft, nicht Steuer und Vorsteuer einzeln. Zwei Fehler können sich aufheben.";
  const mitKz = { betrag: "0,00", kennzahlen: {} };
  const nurJahr = buecher(buchungen, { gemeldet: { "2026-Q1": { betrag: "0,00", kennzahlen: { "81": "1000", "66": "190,00" } }, "2026-Q2": mitKz, "2026-Q3": mitKz, "2026-Q4": mitKz }, jahr: { festgesetzt: "0,00" } });
  assert.deepEqual([summe.umsatzsteuerHinweis, nurJahr.umsatzsteuerHinweis], [`${satz} Für die volle Prüfung trag die „kennzahlen“ der Voranmeldung ein.`, satz]);
  assert.ok([...summe.umsatzsteuer, ...summe.pruefungen].every((x) => !/Zwei Fehler|volle Prüfung/.test(x.text)));
  const genau = gehtAuf(buecher(buchungen, { gemeldet: { ...NULL, "2026-Q1": { betrag: "0,00", kennzahlen: {} } } }));
  const z = zeile(genau, "2026-Q1");
  assert.deepEqual([kurz(z), z.getrennt, posten(z.moeglich)], [["passt-nicht", 0, 0, 0, 0],
    { steuer: { berechnetCent: 190_00, gemeldetCent: 0 }, vorsteuer: { berechnetCent: 190_00, gemeldetCent: 0 } }, [["b2", -190_00], ["b1", 190_00]]]);
  const p = pruefung(genau, "Voranmeldung 1. Quartal 2026");
  assert.deepEqual([p.stand, p.belege], ["passt-nicht", ["b2.pdf", "b1.pdf"]]);
  assert.match(p.text, /„b2“\. Fehlte sie in Kennzahl 66\?; „b1“\. Fehlte sie in Kennzahl 81\?/);
  // Alles richtig mit Kennzahlen: erst dann „passt“
  const gut = zeile(gehtAuf(buecher(buchungen, { gemeldet: { ...NULL, "2026-Q1": { betrag: "0,00", kennzahlen: { "81": "1000", "66": "190,00" } } } })), "2026-Q1");
  assert.equal(buecher([], { gemeldet: { "2026-Q1": mitKz, "2026-Q2": mitKz, "2026-Q3": mitKz, "2026-Q4": mitKz } }).umsatzsteuerHinweis, null);
  assert.deepEqual([gut.stand, gut.getrennt?.steuer, gut.getrennt?.vorsteuer], ["passt", { berechnetCent: 190_00, gemeldetCent: 190_00 }, { berechnetCent: 190_00, gemeldetCent: 190_00 }]);
});

test("Kennzahlen grenzen die Suche ein und zeigen auch § 13b ohne Wirkung auf die Summe", () => {
  // Gemeldet ist nur b1: Kennzahl 81 mit 1.000 statt 1.500, es fehlen 95 €
  const z = zeile(gehtAuf(buecher([verkauf("2026-02-10", "1000,00", "190,00"), verkauf("2026-02-11", "500,00", "95,00")], { gemeldet: { ...NULL, "2026-Q1": { betrag: "190,00", kennzahlen: { "81": "1000" } } } })), "2026-Q1");
  assert.deepEqual([kurz(z), posten(z.moeglich)], [["passt-nicht", 285_00, 285_00, 190_00, -95_00], [["b2", 95_00]]]);
  // § 13b mit vollem Abzug: 38 € Steuer und 38 € Vorsteuer fehlen, die Summe zeigt nichts.
  const b13 = [ausgabe("13b-eu-19", "2026-02-10", { netto: "200,00", steuer: "0,00" })];
  assert.equal(zeile(buecher(b13, { gemeldet: NULL }), "2026-Q1").stand, "nur-summe");
  const mit = zeile(gehtAuf(buecher(b13, { gemeldet: { ...NULL, "2026-Q1": { betrag: "0,00", kennzahlen: {} } } })), "2026-Q1");
  assert.deepEqual([mit.stand, mit.getrennt?.steuer, posten(mit.moeglich)], ["passt-nicht", { berechnetCent: 38_00, gemeldetCent: 0 }, [["b1", 0]]]);
  assert.match(mit.text, /„b1“\. Fehlte sie in Kennzahl 46, 47, 67\?/);
});

test("§ 13b über den Jahreswechsel: kein Fehlalarm, auch nicht beim Vorjahr", () => {
  // Rechnung 30.12.2025, Leistung 02.01.2026: Steuer 190 gehört in 2025, Vorsteuer 190 in 2026
  const abo = ausgabe("13b-drittland-19", "2026-01-02", { netto: "1000,00", steuer: "0,00", rechnungsdatum: "2025-12-30", zahlungsdatum: "2026-01-05" });
  const b = gehtAuf(buecher([abo, { art: "umsatzsteuer", richtung: "gezahlt", betrag: "190,00", zahlungsdatum: "2026-01-10", fuer: "2025-Q4" },
    { art: "umsatzsteuer", richtung: "erstattet", betrag: "190,00", zahlungsdatum: "2026-04-20", fuer: "2026-Q1" }], { gemeldet: { ...NULL, "2026-Q1": "-190,00" } }));
  for (const zeitraum of ["2026-Q1", "2026-jahr"]) {
    const z = zeile(b, zeitraum);
    assert.deepEqual([z.stand === "passt-nicht", z.kontoCent, z.berechnetCent, z.ungeklaertCent, posten(z.erklaert)], [false, 0, -190_00, 0, [["b1", -190_00]]]);
    assert.match(z.text, /Auf dem Konto heben sie sich auf, sie gehören aber in verschiedene Meldungen: vor 2026 und/);
  }
  assert.equal(pruefung(b, "Umsatzsteuer aus der Zeit vor 2026").stand, "nur-summe");
  assert.ok(b.pruefungen.every((p) => p.stand !== "passt-nicht"));
});

test("Anlage: Der Grund gehört zu dem Teil, der wirklich verschoben ist", () => {
  // Kauf im Februar, Rechnung und Zahlung im Mai: Vorsteuer 570 zählt erst im 2. Quartal. Verkauf im September: 380
  const verkaufen = { art: "verkauf", datum: "2026-09-10", steuerfall: "regel-19", netto: "2000,00", steuer: "380,00", rechnungsdatum: "2026-09-10", zahlungsdatum: "2026-09-10" };
  const gekauft = (rest: Felder): Felder => anlage("2026-02-10", { netto: "3000,00", steuer: "570,00", rechnungsdatum: "2026-05-04", zahlungsdatum: "2026-05-04", abschreibung: "linear", nutzungsdauerJahre: 5, abgang: verkaufen, ...rest });
  for (const umsatzsteuer of ["soll", "ist"]) {
    const b = gehtAuf(buecher([gekauft({})], { firma: { umsatzsteuer }, gemeldet: { ...NULL, "2026-Q2": "-570,00", "2026-Q3": "380,00" } }));
    assert.deepEqual(["2026-Q1", "2026-Q2", "2026-Q3"].map((q) => [zeile(b, q).ungeklaertCent, posten(zeile(b, q).erklaert)]), [[0, [["b1", 570_00]]], [0, [["b1", -570_00]]], [0, []]]);
    for (const q of ["2026-Q1", "2026-Q2"]) assert.equal(zeile(b, q).erklaert[0]?.text, "Vorsteuer: Es zählen Rechnung und Leistung, bei einer Anzahlung Rechnung und Zahlung (§ 15 Abs. 1 Satz 1 Nr. 1 UStG). Auf dem Konto: 1. Quartal 2026. In der Meldung: 2. Quartal 2026");
  }
  // Umgekehrt ist nur der Verkauf verschoben: Anzahlung im Juni, Übergabe im September
  const frueh = gehtAuf(buecher([gekauft({ rechnungsdatum: "2026-02-10", zahlungsdatum: "2026-02-10", abgang: { ...verkaufen, zahlungsdatum: "2026-06-10" } })], { gemeldet: { ...NULL, "2026-Q1": "-570,00", "2026-Q2": "380,00" } }));
  assert.match(zeile(frueh, "2026-Q2").erklaert[0]?.text ?? "", /^Anzahlung: .*Auf dem Konto: 3\. Quartal 2026\. In der Meldung: 2\. Quartal 2026$/);
});

test("Anlage aus dem Vorjahr mit Rechnung in diesem Jahr, dann verkauft", () => {
  // Kauf im Dezember 2025, Rechnung im Januar: Die Vorsteuer 570 steht schon im Anfangswert, gemeldet wird sie jetzt. Verkauf im September: 380
  const abgang = { art: "verkauf", datum: "2026-09-10", steuerfall: "regel-19", netto: "2000,00", steuer: "380,00", rechnungsdatum: "2026-09-10", zahlungsdatum: "2026-09-10" };
  const b = gehtAuf(buecher([anlage("2025-12-10", { netto: "3000,00", steuer: "570,00", rechnungsdatum: "2026-01-05", zahlungsdatum: "2026-01-20", abschreibung: "linear", nutzungsdauerJahre: 5, abgang })],
    { gemeldet: { ...NULL, "2026-Q1": "-570,00", "2026-Q3": "380,00" }, stand: "2026-12-31", anfang: { "1430": "570,00", "1020": "2950,00", "2200": "3570,00", "1500": "30050,00" } }));
  assert.deepEqual([kurz(zeile(b, "2026-Q1")), posten(zeile(b, "2026-Q1").erklaert).map(([, c]) => c)], [["nur-summe", 0, -570_00, -570_00, 0], [-570_00]]);
  assert.match(zeile(b, "2026-Q1").text, /schon seit dem Vorjahr/);
  assert.deepEqual([kurz(zeile(b, "2026-Q3")), zeile(b, "2026-Q3").erklaert], [["nur-summe", 380_00, 380_00, 380_00, 0], []]);
  assert.equal(pruefung(b, "Umsatzsteuer aus der Zeit vor 2026").stand, "nur-summe");
});

test("200 Zufallsfälle mit zwei Fehlern, die sich aufheben: keiner bleibt als „passt“ stehen", () => {
  let zufall = 7;
  const bis = (n: number): number => (zufall = (zufall * 48271) % 2147483647) % n;
  const euro = (cent: number): string => (cent / 100).toFixed(2).replace(".", ",");
  for (let fall = 0; fall < 200; fall++) {
    // Nettobeträge in vollen Euro: 19 % davon sind ganze Cent, ohne Runden
    const paar = 100 + bis(900);
    const betraege = [[true, paar], [false, paar], ...Array.from({ length: bis(6) }, () => [bis(2) === 0, 100 + bis(900)])] as [boolean, number][];
    const buchungen = betraege.map(([ein, netto]) => (ein ? verkauf : kauf)(`2026-0${1 + bis(3)}-15`, `${netto},00`, euro(netto * 19)));
    const melde = (liste: [boolean, number][], mit: boolean): Umsatzsteuerzeile => {
      const netto = (ein: boolean): number => liste.filter(([e]) => e === ein).reduce((s, [, n]) => s + n, 0);
      const betrag = euro((netto(true) - netto(false)) * 19);
      return zeile(gehtAuf(buecher(buchungen, { stand: "2026-03-31", gemeldet: { ...NULL, "2026-Q1": mit ? { betrag, kennzahlen: { "81": String(netto(true)), "66": euro(netto(false) * 19) } } : betrag } })), "2026-Q1");
    };
    // Vergessen oder doppelt: beides hebt sich auf.
    const falsch = bis(2) === 0 ? betraege.slice(2) : [...betraege, ...betraege.slice(0, 2)];
    assert.deepEqual([melde(betraege, true), melde(betraege, false), melde(falsch, true), melde(falsch, false)].map((z) => [z.stand, z.ungeklaertCent]),
      [["passt", 0], ["nur-summe", 0], ["passt-nicht", 0], ["nur-summe", 0]], `Fall ${fall}`);
  }
});

test("Fehler in der Datei: doppelt gebucht, Rechnung fehlt, Zahlendreher", () => {
  const umsatz = verkauf("2026-02-10", "1000,00", "190,00");
  const doppelt = zeile(gehtAuf(buecher([umsatz, umsatz], { gemeldet: { ...NULL, "2026-Q1": "190,00" } })), "2026-Q1");
  assert.deepEqual(doppelt.moeglich.map((m) => m.text), Array(2).fill("Fehlte sie in der Meldung, oder ist sie doppelt gebucht?"));
  // Mit Kennzahlen gilt derselbe Hinweis.
  assert.match(zeile(buecher([umsatz, umsatz], { gemeldet: { ...NULL, "2026-Q1": { betrag: "190,00", kennzahlen: { "81": "1000" } } } }), "2026-Q1").text, /Fehlte sie in Kennzahl 81, oder ist sie doppelt gebucht\?/);
  // Gemeldet 190 + 57, gebucht nur 190
  assert.match(zeile(gehtAuf(buecher([umsatz], { gemeldet: { ...NULL, "2026-Q1": "247,00" } })), "2026-Q1").text, /Fehlt eine in der Datei, oder ist ein Betrag falsch\? Zu diesem Zeitraum gehören: „b1“\.$/);
  // Zwei gleiche Rechnungen gemeldet, eine gebucht
  assert.match(zeile(buecher([umsatz], { gemeldet: { ...NULL, "2026-Q1": "380,00" } }), "2026-Q1").text, /Doppelt gemeldet, oder fehlt in der Datei eine zweite Buchung/);
  assert.match(zeile(buecher([umsatz], { gemeldet: { ...NULL, "2026-Q1": "109,00" } }), "2026-Q1").text, /Zahlendreher\?/);
  assert.doesNotMatch(zeile(buecher([umsatz], { gemeldet: { ...NULL, "2026-Q1": "181,00" } }), "2026-Q1").text, /Zahlendreher/);
});

test("Zahlungen: doppelt gezahlt, Erstattung offen, Vorjahr nur als Summe", () => {
  const zahlung = (betrag: string, fuer: string, richtung = "gezahlt"): Felder => ({ art: "umsatzsteuer", richtung, betrag, zahlungsdatum: "2026-04-10", fuer });
  const was = "Zahlung Umsatzsteuer 1. Quartal 2026";
  const gemeldet = { ...NULL, "2026-Q1": "190,00" };
  assert.match(pruefung(buecher([verkauf("2026-02-10", "1000,00", "190,00"), zahlung("190,00", "2026-Q1"), zahlung("190,00", "2026-Q1")], { gemeldet }), was).text, /Ist eine Zahlung doppelt gebucht/);
  assert.match(pruefung(buecher([kauf("2026-02-10", "1000,00", "190,00")], { gemeldet: { ...NULL, "2026-Q1": "-190,00" } }), was).text, /Steht die Erstattung noch aus/);
  // 350 gezahlt, 50 erstattet, Anfang 300: Die Summe passt, mehr weiß das Programm nicht.
  const alt = pruefung(buecher([zahlung("350,00", "2025-Q4"), zahlung("50,00", "2025-Q3", "erstattet")], { gemeldet: NULL, anfang: { "2410": "300,00", "1500": "30300,00" } }), "Umsatzsteuer aus der Zeit vor 2026");
  assert.equal(alt.stand, "nur-summe");
  assert.match(alt.text, /nur als Summe verglichen/);
});

// ---------- Holding ----------

const holding = (ust: Felder, kosten: Felder[], stand: string | null = "2026-12-31"): Buecher => {
  const roh = JSON.parse(readFileSync(new URL("../../../beispiel/holding-2026.json", import.meta.url), "utf8")) as Felder & { vorgaenge: Felder[] };
  roh.umsatzsteuer = { status: "vorsteuerabzug", ustIdNr: true, voranmeldung: "quartal", auslandsrechnungen: true, ...ust };
  if (roh.umsatzsteuer && (roh.umsatzsteuer as Felder).status === "vorsteuerabzug") for (const v of roh.vorgaenge) if (v.art === "kosten") v.anbieter = "inland";
  roh.vorgaenge.push(...kosten);
  return gehtAuf(berechneBuecher(leseJahresdateien([JSON.stringify(roh)], { laufend: true }), { stand }));
};
const rechnung = (datum: string, zahlungsdatum: string | null, rest: Felder = {}): Felder => ({ art: "kosten", datum, text: "Gutachten", kategorie: "rechtsberatung", betrag: "119,00", vorsteuer: "19,00", zahlungsdatum, anbieter: "inland", leistungsdatum: datum, beleg: "g.pdf", ...rest });

test("Holding: Die Bücher nehmen die Vorsteuer mit der Zahlung, die Meldung mit Rechnung und Leistung", () => {
  const b = holding({ voranmeldungen: { ...NULL, "2026-Q1": "-19,00" } }, [rechnung("2026-03-20", "2026-04-10")]);
  assert.deepEqual([kurz(zeile(b, "2026-Q1")), zeile(b, "2026-Q1").erklaert.map((e) => e.betragCent)], [["nur-summe", 0, -19_00, -19_00, 0], [-19_00]]);
  assert.deepEqual([kurz(zeile(b, "2026-Q2")), zeile(b, "2026-Q2").erklaert[0]?.herkunft?.beleg], [["nur-summe", -19_00, 0, 0, 0], "g.pdf"]);
  const falsch = holding({ voranmeldungen: NULL }, [rechnung("2026-03-20", "2026-03-20")]);
  assert.deepEqual([kurz(zeile(falsch, "2026-Q1")), pruefung(falsch, "Voranmeldung 1. Quartal 2026").belege], [["passt-nicht", -19_00, -19_00, 0, 19_00], ["g.pdf"]]);
});

test("Holding ohne Umsatzsteuer: nichts zu vergleichen. Falsche Angaben brechen ab", () => {
  const b = holding({ status: "nicht-unternehmer", ustIdNr: false, auslandsrechnungen: false }, []);
  assert.deepEqual(b.umsatzsteuer, []);
  assert.equal(pruefung(b, "Umsatzsteuer").stand, "passt");
  bricht(() => holding({ voranmeldungen: { "2025-Q1": "0,00" } }, []), /kein Zeitraum aus 2026/);
});
