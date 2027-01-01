import assert from "node:assert/strict";
import { test } from "node:test";
import { SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";

const ohne = Object.fromEntries(Object.keys(SCHENKUNG_AUSSCHLUESSE).map((k) => [k, false]));
const basis = { format: "steuern-schenkung/1", von: "Ada Erfunden", an: "Bo Erfunden", am: "2027-01-04", verhaeltnis: "kind", auslandsvermoegen: false, abzuege: [], fruehere: [], ausschluss: ohne };
const schenkung = (rest: object = {}) => ({ ...basis, art: "schenkung", urkunde: "keine", erklaerung: { erwerbAls: "schenkung" }, positionen: [{ was: "Geld", betrag: "50000,00", formular: "bankguthaben" }], ...rest });
const erbfall = (erwerbAls: string, rest: object = {}) => ({
  ...basis, art: "erbfall", urkunde: "keine", bekanntSeit: "2027-01-10", geburtstag: "1970-01-01", versorgungsbezuege: false, erbfallkosten: { nachgewiesen: "0,00", pauschale: "15000,00" }, erklaerung: { erwerbAls },
  positionen: [{ was: "Konto", betrag: "500000,99", ...(["alleinerbe", "miterbe"].includes(erwerbAls) ? { formular: "bankguthaben" } : {}) }], ...rest,
});
const haus = (rest: object = {}) => ({ was: "Haus", wert: "500000,00", wertLaut: "gutachten", anteil: "1/1", flaechen: { gesamt: "200,00", vermietet: "0,00" }, familienheim: null, schulden: [], nutzungsrecht: null, gekauftAm: null, weitergabe: false, ...rest });
const hilfe = (d: object) => {
  const a = berechneSchenkung(JSON.stringify(d), "2027-06-30").ausfuellhilfe;
  assert.ok(a);
  for (const e of a.eintraege) assert.equal((e.wertCent ?? 0) % 100, 0, `${e.was}: nur volle Euro`);
  return a;
};
/** Vordruck gekürzt, Zeile, Betrag in Euro */
const werte = (d: object) => hilfe(d).eintraege.filter((e) => e.wertCent !== null).map((e) => [e.vordruck.split(" ").at(-1), e.zeile, (e.wertCent ?? 0) / 100]);
const bricht = (d: object, meldung: RegExp) => assert.throws(() => berechneSchenkung(JSON.stringify(d), "2027-06-30"), (f) => f instanceof SteuernFehler && meldung.test(f.message));

test("Ohne den Abschnitt bleibt alles wie bisher", () => {
  const { erklaerung: _, ...d } = schenkung({ positionen: [{ was: "Geld", betrag: "50000,00" }] });
  assert.equal(berechneSchenkung(JSON.stringify(d), "2027-06-30").ausfuellhilfe, null);
  bricht({ ...d, positionen: schenkung().positionen }, /formular/);
});

test("Schenkung: Vermögen ab, Kosten und Schulden auf volle Euro, gleiche Zeilen zusammen", () => {
  assert.deepEqual(werte(schenkung({
    positionen: [{ was: "Konto A", betrag: "1000,60", formular: "bankguthaben" }, { was: "Konto B", betrag: "1000,60", formular: "bankguthaben" }, { was: "Depot", betrag: "900000,99", formular: "wertpapiere" }],
    gegenstaende: { hausrat: "5000,00", andere: "0,00", nichtBefreites: false, frueherBefreit: false },
    abzuege: [{ was: "Notar", betrag: "300,01", formular: "nebenkosten" }, { was: "Beratung", betrag: "200,00", formular: "steuerberatung" }, { was: "Kredit", betrag: "4000,00", formular: "schuld" }, { was: "Rente an Bruder", betrag: "1000,00", formular: "gegenleistung" }],
    fruehere: [{ am: "2020-02-01", wert: "10000,67", steuer: "0,00", gleichesVerhaeltnis: true, davorNochMehr: false }],
  })), [
    ["Schenkungsteuererklärung", 57, 900_000], ["Schenkungsteuererklärung", 62, 2_001], ["Schenkungsteuererklärung", 86, 5_000], ["Schenkungsteuererklärung", 90, 301], ["Schenkungsteuererklärung", 91, 200], ["Schenkungsteuererklärung", 94, 10_000],
    ["Auflagen", 2, 4_000], ["Auflagen", 10, 4_000], ["Auflagen", 12, 1_000], ["Auflagen", 20, 1_000],
  ]);
});

test("Schenkung mit Haus: Schulden und Nießbrauch getrennt, gemischte Nutzung bleibt offen", () => {
  // Frau, 70 Jahre: 11,179. Jahreswert 20.000 − 4.000 = 16.000, Grenze 500.000 / 18,6 = 26.881. 16.000 × 11,179 = 178.864
  const niessbrauch = { art: "niessbrauch", jahresertrag: "20000,00", jahreskosten: "4000,00", lebenslang: true, zahltSchuldzinsen: false, berechtigte: [{ geburtstag: "1956-08-14", geschlecht: "frau" }], imWertEnthalten: false };
  const d = (vermietet: string) => schenkung({ urkunde: "deutscher-notar", positionen: [], immobilien: [haus({ flaechen: { gesamt: "200,00", vermietet }, schulden: [{ was: "Kredit", betrag: "30000,00" }], nutzungsrecht: niessbrauch })] });
  assert.deepEqual(werte(d("200,00")), [["Schenkungsteuererklärung", 37, 500_000], ["Auflagen", 2, 30_000], ["Auflagen", 6, 30_000], ["Auflagen", 44, 178_864], ["Auflagen", 48, 178_864]]);
  assert.deepEqual(werte(d("0,00")).slice(1).map((w) => w[1]), [2, 9, 44, 51]);
  assert.deepEqual(werte(d("80,00")).slice(1), [["Auflagen", 2, 30_000], ["Auflagen", 44, 178_864], ["Auflagen", null, 30_000], ["Auflagen", null, 178_864]]);
  assert.match(hilfe(d("0,00")).eintraege.find((e) => e.zeile === 44)?.eintrag ?? "", /16\.000,00 €/);
  assert.deepEqual(hilfe(d("80,00")).anlagen.map((a) => a.split(".")[0]), ["Anlage Gegenleistungen und Auflagen", "Anlage Angaben zu Bedarfswerten", "Anlage Steuerbefreiung für zu Wohnzwecken vermietete Grundstücke"]);
});

test("Alleinerbe: ganzer Nachlass mit Beträgen, Schulden des Hauses bei den Darlehen", () => {
  assert.deepEqual(werte(erbfall("alleinerbe", {
    immobilien: [haus({ schulden: [{ was: "Kredit", betrag: "20000,50" }] })],
    positionen: [{ was: "Konto", betrag: "10000,99", formular: "bankguthaben" }, { was: "Lebensversicherung", betrag: "30000,00", formular: "vertrag" }],
    abzuege: [{ was: "Steuer", betrag: "500,01", art: "allgemein", formular: "steuerschuld" }, { was: "Pflichtteil", betrag: "9000,00", art: "allgemein", formular: "pflichtteil" }],
  })), [
    ["Erbschaftsteuererklärung", 36, 500_000], ["Erbschaftsteuererklärung", 56, 10_000], ["Erbschaftsteuererklärung", 81, 30_000], ["Erbschaftsteuererklärung", 89, 20_001], ["Erbschaftsteuererklärung", 92, 501], ["Erbschaftsteuererklärung", 114, 9_000],
    ["Erwerber", 34, 30_000],
  ]);
});

test("Miterbe: keine eigenen Beträge dort, wo der ganze Nachlass hingehört", () => {
  const a = hilfe(erbfall("miterbe"));
  const konto = a.eintraege.find((e) => e.zeile === 56);
  assert.deepEqual([konto?.wertCent, konto?.eintrag], [null, "Wert im ganzen Nachlass, nicht nur dein Teil"]);
  // Ein Vorausvermächtnis steht im Mantelbogen und in der Anlage
  const voraus = hilfe(erbfall("miterbe", { positionen: [{ was: "Auto", betrag: "9000,00", formular: "vermaechtnis" }] })).eintraege;
  assert.deepEqual([110, 33].map((z) => voraus.find((e) => e.zeile === z)?.wertCent), [null, 900_000]);
  assert.match(a.hinweise.join(), /Jeder Erbe braucht dazu eine eigene Anlage Erwerber/);
});

test("Vermächtnis, Versicherung, Pflichtteil und anderes: eine Summe in der passenden Zeile", () => {
  for (const [als, zeile] of [["vermaechtnis", 33], ["vertrag", 34], ["pflichtteil", 35], ["sonstiges", 36]] as const) {
    assert.deepEqual(werte(erbfall(als, { abzuege: [{ was: "Schuld", betrag: "100,10", formular: "schuld" }] })), [["Erwerber", zeile, 500_000], ["Erwerber", 38, 101]], als);
  }
});

test("Erbfallkosten nur über dem Pauschbetrag", () => {
  const zeilen = (nachgewiesen: string) => hilfe(erbfall("alleinerbe", { erbfallkosten: { nachgewiesen, pauschale: "15000,00" } })).eintraege.filter((e) => e.zeile === 99).length;
  assert.deepEqual([zeilen("15000,00"), zeilen("15000,01")], [0, 1]);
});

test("Ausland: Drittstaat in eigener Zeile, gezahlte Steuer aufgerundet", () => {
  const ausland = (staat: string) => erbfall("alleinerbe", { auslandsvermoegen: true, ausland: {
    geberWohnte: "deutschland", empfaengerInDeutschland: true, weitererWohnsitz: false,
    vermoegen: [{ was: "Ferienhaus", staat, art: "immobilie", wert: "200000,00", schulden: [], vermietet: "nein", familienheim: false }],
    steuern: [{ staat, betrag: "900,20", entstandenAm: "2027-01-04", erbschaftsteuer: true, endgueltig: true, nurDafuer: true }],
  } });
  assert.deepEqual(werte(ausland("ES")), [["Erbschaftsteuererklärung", 36, 200_000], ["Erbschaftsteuererklärung", 56, 500_000], ["Erwerber", 21, 901]]);
  assert.deepEqual(werte(ausland("TR"))[0], ["Erbschaftsteuererklärung", 38, 200_000]);
});

test("Was nicht zusammenpasst, bricht ab", () => {
  bricht(schenkung({ erklaerung: { erwerbAls: "alleinerbe" } }), /erwerbAls/);
  bricht(erbfall("schenkung"), /erwerbAls/);
  bricht(schenkung({ positionen: [{ was: "Geld", betrag: "50000,00" }] }), /formular/);
  bricht(erbfall("alleinerbe", { positionen: [{ was: "Konto", betrag: "1,00", formular: "vermaechtnis" }] }), /formular/);
  bricht(erbfall("vermaechtnis", { positionen: [{ was: "Konto", betrag: "1,00", formular: "bankguthaben" }] }), /formular/);
});
