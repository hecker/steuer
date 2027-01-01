import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { IMMOBILIENVERKAUF_AUSSCHLUESSE, type Immobilienverkaufsergebnis, type Verkaufsrechnung, berechneImmobilienverkauf } from "../src/index.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { zehnjahresfrist } from "../src/immobilienverkauf/nutzung.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const HEUTE = "2027-01-01";

const nutzung = (...zeiten: [string, string][]): Felder[] => zeiten.map(([ab, art]) => ({ ab, art }));
const teil = (zeiten: Felder[], rest: Felder = {}): Felder => ({ name: "Wohnung", flaeche: "80,00", abschreibung: "0,00", nutzung: zeiten, ...rest });
/** Gekauft am 10.03.2020, übergeben am 01.05.2020, vermietet. 200.000 € mit Nebenkosten */
const ERWERB: Felder = { art: "kauf", vertragAm: "2020-03-10", uebergangAm: "2020-05-01", preis: "180000,00", nebenkosten: "20000,00", baukosten: "0,00", fertigAm: null };
/** Verkauft am 15.09.2025 für 250.000 €, übergeben und bezahlt am 01.11.2025 */
const VERKAUF: Felder = { vertragAm: "2025-09-15", uebergangAm: "2025-11-01", gezahltAm: "2025-11-01", preis: "250000,00", kosten: [] };
const objekt = (rest: Felder = {}): Felder => ({
  objekt: "Wohnung A", art: "wohnung", anteil: { zaehler: 1, nenner: 1 }, erwerb: ERWERB, unentgeltlich: null,
  teile: [teil(nutzung(["2020-05-01", "vermietet"]))], scheidung: null, verkauf: VERKAUF, ...rest,
});
const datei = (objekte: Felder[], rest: Felder = {}): string => JSON.stringify({
  format: "steuern-immobilienverkauf/1", name: "A (erfunden)", jahr: 2025, andereVeraeusserungen: "0,00", objekteInFuenfJahren: 1, objekte,
  ausschluss: Object.fromEntries(Object.keys(IMMOBILIENVERKAUF_AUSSCHLUESSE).map((k) => [k, false])), ...rest,
});
const rechne = (objekte: Felder[], rest: Felder = {}): Immobilienverkaufsergebnis => berechneImmobilienverkauf(datei(objekte, rest), HEUTE);
const verkauf = (o: Felder, rest: Felder = {}): Verkaufsrechnung => rechne([o], rest).objekte[0]?.verkauf ?? assert.fail("kein Verkauf");
/** Kauf und Verkauf an diesen Tagen, Übergabe am selben Tag */
const gehandelt = (kauf: string, verkauft: string, rest: Felder = {}): Felder => objekt({
  erwerb: { ...ERWERB, vertragAm: kauf, uebergangAm: kauf }, teile: [teil(nutzung([kauf, "vermietet"]))], verkauf: { ...VERKAUF, vertragAm: verkauft, uebergangAm: verkauft, gezahltAm: verkauft }, ...rest,
});

test("Immobilienverkauf: Beispiel wie von Hand gerechnet", () => {
  const e = berechneImmobilienverkauf(readFileSync(resolve(import.meta.dirname, "../../../beispiel/immobilienverkauf-2025.json"), "utf8"), HEUTE);
  const [haus, wohnung] = e.objekte;
  // Frei ist das Erdgeschoss. Steuerpflichtig sind 60 von 160 m², also 3/8:
  // Preis 640.000 × 3/8 = 240.000, Kauf (400.000 + 32.000 + 16.000) × 3/8 = 168.000, Kosten 16.000 × 3/8 = 6.000, Abschreibung 19.200 ganz
  assert.deepEqual([haus?.verkauf?.stand, haus?.verkauf?.teile.map((t) => t.frei)], ["teilweise", ["immer-selbst", null]]);
  assert.deepEqual([haus?.verkauf?.preisCent, haus?.verkauf?.anschaffungskostenCent, haus?.verkauf?.abschreibungCent, haus?.verkauf?.werbungskostenCent], [24_000_000, 16_800_000, 1_920_000, 600_000]);
  // 240.000 − 168.000 + 19.200 − 6.000
  assert.equal(haus?.verkauf?.gewinnCent, 8_520_000);
  assert.equal(e.veraeusserungen.zuVersteuernCent, 8_520_000);
  assert.deepEqual(e.formular.map((f) => [f.zeile, f.kennzahl, f.wertCent]), [
    [38, "", 24_000_000], [39, "", 16_800_000], [40, "", 1_920_000], [41, "", 600_000], [42, "", 8_520_000], [43, "110", 8_520_000],
  ]);
  // Geerbt: Der Kauf der Großmutter am 02.10.2017 zählt. Ende 02.10.2027, ein Samstag, nächster Werktag Montag 04.10.
  assert.deepEqual([wohnung?.fristbeginn, wohnung?.frist.endet, wohnung?.frist.freiAb, wohnung?.frist.sicherAb], ["2017-10-02", "2027-10-02", "2027-10-03", "2027-10-05"]);
});

test("Zehn Jahre: Der Jahrestag ist noch steuerpflichtig, der Tag danach frei", () => {
  // 16.05.2025 ist ein Freitag.
  assert.deepEqual(zehnjahresfrist("2015-05-16", 10), { endet: "2025-05-16", freiAb: "2025-05-17", sicherAb: "2025-05-17" });
  assert.equal(verkauf(gehandelt("2015-05-16", "2025-05-15")).stand, "steuerpflichtig");
  assert.equal(verkauf(gehandelt("2015-05-16", "2025-05-16")).stand, "steuerpflichtig");
  assert.equal(verkauf(gehandelt("2015-05-16", "2025-05-17")).stand, "frist-vorbei");
  assert.equal(verkauf(gehandelt("2015-05-16", "2025-05-17", { teile: [] })).gewinnCent, 0);
});

test("Zehn Jahre: Es zählen die Verträge, nicht Übergabe und Zahlung", () => {
  const spaet = (vertragAm: string): Felder => objekt({
    erwerb: { ...ERWERB, vertragAm: "2015-05-16", uebergangAm: "2015-08-01" }, teile: [teil(nutzung(["2015-08-01", "vermietet"]))], verkauf: { ...VERKAUF, vertragAm, uebergangAm: "2025-08-01", gezahltAm: "2025-08-01" },
  });
  assert.equal(verkauf(spaet("2025-05-16")).stand, "steuerpflichtig");
  assert.equal(verkauf(spaet("2025-05-17")).stand, "frist-vorbei");
});

test("Zehn Jahre: Endet die Frist an Wochenende oder Feiertag, bricht ein Verkauf in den offenen Tagen ab", () => {
  // Samstag 17.05.2025, nächster Werktag Montag 19.05.
  assert.deepEqual(zehnjahresfrist("2015-05-17", 10), { endet: "2025-05-17", freiAb: "2025-05-18", sicherAb: "2025-05-20" });
  // Freitag 03.10.2025 ist Feiertag, nächster Werktag Montag 06.10.
  assert.equal(zehnjahresfrist("2015-10-03", 10).sicherAb, "2025-10-07");
  // Fronleichnam, Donnerstag 19.06.2025, gilt nicht überall. Im Zweifel der spätere Tag.
  assert.equal(zehnjahresfrist("2015-06-19", 10).sicherAb, "2025-06-21");
  // Kauf am 29.02.2016: Ende 28.02.2026, ein Samstag, nächster Werktag Montag 02.03.
  assert.deepEqual(zehnjahresfrist("2016-02-29", 10), { endet: "2026-02-28", freiAb: "2026-03-01", sicherAb: "2026-03-03" });
  assert.equal(verkauf(gehandelt("2015-05-17", "2025-05-17")).stand, "steuerpflichtig");
  for (const tag of ["2025-05-18", "2025-05-19"]) bricht(() => verkauf(gehandelt("2015-05-17", tag)), /nicht amtlich belegt.*Ab dem 20\.05\.2025/);
  bricht(() => verkauf(gehandelt("2015-05-17", "2025-05-19", { teile: [] })), /nicht amtlich belegt/);
  assert.equal(verkauf(gehandelt("2015-05-17", "2025-05-20")).stand, "frist-vorbei");
  // Selbst bewohnt ist er in jedem Fall frei.
  assert.equal(verkauf(gehandelt("2015-05-17", "2025-05-19", { teile: [teil(nutzung(["2015-05-17", "eigen"]))] })).stand, "selbst-bewohnt");
});

test("Geschenkt, geerbt, entnommen: Welcher Tag zählt", () => {
  // Kauf 12.03.2012 durch die Mutter, geschenkt 2024: beim Verkauf 2025 vorbei
  const alt = { erwerb: { ...ERWERB, vertragAm: "2012-03-12", uebergangAm: "2012-05-01" }, teile: [] };
  for (const art of ["schenkung", "erbschaft"]) assert.equal(verkauf(objekt({ ...alt, unentgeltlich: { art, am: "2024-06-01" } })).stand, "frist-vorbei");
  // Kauf 2020 durch die Mutter: Ihre Kosten zählen. 250.000 − 200.000
  const geerbt = rechne([objekt({ unentgeltlich: { art: "erbschaft", am: "2024-06-01" } })], { objekteInFuenfJahren: 0 });
  assert.equal(geerbt.veraeusserungen.zuVersteuernCent, 5_000_000);
  assert.match(geerbt.offeneRechtsfragen.join(), /eigenen Kosten/);
  // Entnahme am 01.07.2019 mit 150.000 €: Der Kauf davor zählt nicht mehr. 250.000 − 150.000
  const entnahme = { ...ERWERB, art: "entnahme", vertragAm: "2019-07-01", uebergangAm: "2019-07-01", preis: "150000,00", nebenkosten: "0,00" };
  assert.equal(verkauf(objekt({ erwerb: entnahme, teile: [teil(nutzung(["2019-07-01", "vermietet"]))] })).gewinnCent, 10_000_000);
  bricht(() => rechne([objekt({ erwerb: { ...entnahme, uebergangAm: "2019-08-01" } })]), /nur einen Tag/);
  bricht(() => rechne([objekt({ unentgeltlich: { art: "schenkung", am: "2019-01-01" } })]), /zwischen dem letzten Kauf/);
});

test("Land gekauft und später gebaut: Der Kauf des Grundstücks zählt", () => {
  const bau = (verkauft: string, fertigAm = "2017-06-01"): Felder => objekt({
    art: "haus", erwerb: { ...ERWERB, vertragAm: "2015-05-16", uebergangAm: "2015-07-01", preis: "60000,00", nebenkosten: "5000,00", baukosten: "155000,00", fertigAm },
    teile: [teil(nutzung([fertigAm, "vermietet"]))], verkauf: { ...VERKAUF, vertragAm: verkauft, uebergangAm: "2025-07-01", gezahltAm: "2025-07-01" },
  });
  // 250.000 − 60.000 − 5.000 − 155.000
  assert.equal(verkauf(bau("2025-05-16")).gewinnCent, 3_000_000);
  assert.equal(verkauf(bau("2025-05-17")).stand, "frist-vorbei");
  bricht(() => verkauf(bau("2025-05-16", "2025-08-01")), /vor der Fertigstellung/);
});

const urteil = (zeiten: [string, string][], rest: Felder = {}) => verkauf(objekt({ teile: [teil(nutzung(...zeiten))], ...rest })).teile[0]?.frei;

test("Eigene Nutzung: von Anfang an, mit Leerstand davor und danach", () => {
  assert.equal(urteil([["2020-05-01", "eigen"]]), "immer-selbst");
  assert.equal(urteil([["2020-05-01", "leer-vor-einzug"], ["2020-09-01", "eigen"], ["2023-02-01", "leer-nach-auszug"]]), "immer-selbst");
  // Kurz vermietet vor dem Einzug oder nach dem Auszug schadet hier.
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2024-02-01", "eigen"]]), null);
  assert.equal(urteil([["2020-05-01", "eigen"], ["2024-12-01", "vermietet"]]), null);
  // Leer ohne Absicht zum Einzug
  assert.equal(urteil([["2020-05-01", "leer"], ["2024-09-01", "eigen"]]), null);
});

test("Eigene Nutzung: 31.12., ganzes Jahr davor und 1.1. reichen", () => {
  // Verkauf 2025: 31.12.2023 bis 01.01.2025
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2023-12-31", "eigen"]]), "drei-jahre");
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2024-01-01", "eigen"]]), null);
  // Auszug im Jahr des Verkaufs, danach vermietet
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2023-12-31", "eigen"], ["2025-01-02", "vermietet"]]), "drei-jahre");
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2023-12-31", "eigen"], ["2025-01-01", "vermietet"]]), null);
  // Unterbrechung im Jahr davor
  assert.equal(urteil([["2020-05-01", "eigen"], ["2024-07-01", "vermietet"], ["2024-08-01", "eigen"]]), null);
  // Leer nach dem Auszug 2024: Es zählen 2024 und die zwei Jahre davor
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2022-12-31", "eigen"], ["2024-01-02", "leer-nach-auszug"]]), "drei-jahre");
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2023-01-01", "eigen"], ["2024-01-02", "leer-nach-auszug"]]), null);
});

test("Eigene Nutzung: Hängt das Ergebnis am Jahr von Vertrag oder Übergabe, bricht es ab", () => {
  const jahreswechsel = { ...VERKAUF, vertragAm: "2024-12-10", uebergangAm: "2025-02-01", gezahltAm: "2025-02-01" };
  // Einzug 01.06.2023: für 2025 reicht es, für 2024 nicht
  bricht(() => urteil([["2020-05-01", "vermietet"], ["2023-06-01", "eigen"]], { verkauf: jahreswechsel }), /in verschiedenen Jahren/);
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2022-06-01", "eigen"]], { verkauf: jahreswechsel }), "drei-jahre");
  assert.equal(urteil([["2020-05-01", "vermietet"], ["2024-06-01", "eigen"]], { verkauf: jahreswechsel }), null);
});

test("Eigene Nutzung: Auszug nach dem Jahreswechsel, Vertrag davor, dann leer", () => {
  const erwerb = { ...ERWERB, vertragAm: "2018-06-01", uebergangAm: "2018-08-01" };
  const jahreswechsel = { ...VERKAUF, vertragAm: "2024-12-10", uebergangAm: "2025-02-15", gezahltAm: "2025-02-15" };
  const fall = (einzug: string, auszug = "2025-01-16") => urteil([["2018-08-01", "vermietet"], [einzug, "eigen"], [auszug, "leer-nach-auszug"]], { erwerb, verkauf: jahreswechsel });
  // 2025 braucht den 31.12.2023, das ist erfüllt. 2024 braucht den 31.12.2022, das fehlt.
  bricht(() => fall("2023-06-01"), /welcher der beiden Tage zählt/);
  // Am 31.12.2022 schon eingezogen: beide Jahre erfüllt
  assert.equal(fall("2022-12-31"), "drei-jahre");
  bricht(() => fall("2023-01-01"), /welcher der beiden Tage zählt/);
  // Auszug vor dem Vertrag: An beiden Tagen zählt das Jahr des Auszugs, 2024.
  assert.equal(fall("2022-12-31", "2024-11-01"), "drei-jahre");
  assert.equal(fall("2023-06-01", "2024-11-01"), null);
  // Erst 2024 eingezogen: an keinem Tag erfüllt
  assert.equal(fall("2024-01-01"), null);
});

test("Eigene Nutzung: Was nach dem 1.1. im Jahr des Verkaufs kommt, schadet nicht", () => {
  const verkaufImMai = { ...VERKAUF, vertragAm: "2025-05-20", uebergangAm: "2025-05-20", gezahltAm: "2025-05-20" };
  const fall = (...zeiten: [string, string][]) => urteil(zeiten, { verkauf: verkaufImMai });
  // 31.12.2023, ganz 2024 und 01.01.2025 selbst bewohnt, im Februar vermietet, ab März wieder selbst
  assert.equal(fall(["2020-05-01", "eigen"], ["2025-02-01", "vermietet"], ["2025-03-01", "eigen"]), "drei-jahre");
  assert.equal(fall(["2020-05-01", "vermietet"], ["2023-12-31", "eigen"], ["2025-01-02", "vermietet"], ["2025-03-01", "eigen"], ["2025-04-01", "leer"]), "drei-jahre");
  // Schon am 01.01.2025 vermietet
  assert.equal(fall(["2020-05-01", "eigen"], ["2025-01-01", "vermietet"], ["2025-03-01", "eigen"]), null);
  // Dezember 2024 vermietet: Das Vorjahr ist unterbrochen.
  assert.equal(fall(["2020-05-01", "eigen"], ["2024-12-01", "vermietet"], ["2024-12-31", "eigen"]), null);
});

test("Eigene Nutzung: Arbeitszimmer, Kinder, Angehörige", () => {
  assert.equal(urteil([["2020-05-01", "arbeitszimmer"]]), "immer-selbst");
  assert.equal(urteil([["2020-05-01", "kind"]]), "immer-selbst");
  assert.equal(urteil([["2020-05-01", "eigen"], ["2022-01-01", "kind"]]), "immer-selbst");
  // Kein Kindergeld mehr, Eltern, früherer Partner
  assert.equal(urteil([["2020-05-01", "kind"], ["2024-10-01", "angehoerige"]]), null);
  bricht(() => urteil([["2020-05-01", "arbeitszimmer-selbstaendig"]]), /Arbeitszimmer von Selbständigen/);
});

test("Trennung und Scheidung", () => {
  // Auszug am 10.08.2023, der andere bleibt wohnen. Ohne Scheidungsvereinbarung steuerpflichtig.
  const zeiten: [string, string][] = [["2020-05-01", "eigen"], ["2023-08-10", "angehoerige"]];
  assert.equal(urteil(zeiten), null);
  assert.equal(urteil(zeiten, { scheidung: { trennungAm: "2023-08-10" } }), "scheidung");
  // Erst vermietet, dann selbst bewohnt: 31.12.2021, ganz 2022 und 01.01.2023
  const spaeter = (einzug: string): [string, string][] => [["2020-05-01", "vermietet"], [einzug, "eigen"], ["2023-08-10", "angehoerige"]];
  assert.equal(urteil(spaeter("2021-12-31"), { scheidung: { trennungAm: "2023-08-10" } }), "scheidung");
  assert.equal(urteil(spaeter("2022-01-01"), { scheidung: { trennungAm: "2023-08-10" } }), null);
  // Im Jahr der Trennung schon vorher vermietet: 31.12.2021, ganz 2022 und 01.01.2023 reichen. Seit 2022 vermietet reicht nicht.
  assert.equal(urteil([["2020-05-01", "eigen"], ["2023-03-01", "vermietet"]], { scheidung: { trennungAm: "2023-08-10" } }), "scheidung");
  assert.equal(urteil([["2020-05-01", "eigen"], ["2022-12-31", "vermietet"]], { scheidung: { trennungAm: "2023-08-10" } }), null);
  assert.match(rechne([objekt({ teile: [teil(nutzung(...zeiten))], scheidung: { trennungAm: "2023-08-10" } })]).offeneRechtsfragen.join(), /noch nicht veröffentlicht/);
});

test("Gewinn: Abschreibung erhöht, Kosten mindern, Anteil am Ende", () => {
  const o = objekt({
    anteil: { zaehler: 1, nenner: 2 }, teile: [teil(nutzung(["2020-05-01", "vermietet"]), { abschreibung: "15000,01" })],
    verkauf: { ...VERKAUF, kosten: [{ was: "Makler", betrag: "7500,00", teil: null }, { was: "Anzeige", betrag: "99,99", teil: "Wohnung" }] },
  });
  const v = verkauf(o);
  // Hälfte von 250.000, 200.000, 15.000,01 (7.500,005 → 7.500,01), 7.500 und 99,99 (49,995 → 50,00)
  assert.deepEqual([v.preisCent, v.anschaffungskostenCent, v.abschreibungCent, v.werbungskostenCent], [12_500_000, 10_000_000, 750_001, 380_000]);
  assert.equal(v.gewinnCent, 2_870_001);
  assert.deepEqual(rechne([o]).formular.map((f) => f.wertCent), [12_500_000, 10_000_000, 750_000, 380_000, 2_870_000, 2_870_000]);
});

test("Gemischt genutzt: Kosten eines freien Teils zählen nicht", () => {
  const teile = [teil(nutzung(["2020-05-01", "eigen"]), { name: "unten", flaeche: "90,00" }), teil(nutzung(["2020-05-01", "vermietet"]), { name: "oben", flaeche: "30,00", abschreibung: "1000,00" })];
  const v = verkauf(objekt({ teile, verkauf: { ...VERKAUF, kosten: [{ was: "a", betrag: "400,00", teil: null }, { was: "b", betrag: "70,00", teil: "oben" }, { was: "c", betrag: "9000,00", teil: "unten" }] } }));
  // Ein Viertel: 62.500 − 50.000 + 1.000 − 100 − 70
  assert.deepEqual([v.stand, v.gewinnCent], ["teilweise", 1_333_000]);
});

test("Freigrenze: 999,99 € frei, 1.000 € ganz steuerpflichtig, mit anderen Verkäufen zusammen", () => {
  const topf = (preis: string, andere = "0,00") => rechne([objekt({ verkauf: { ...VERKAUF, preis } })], { andereVeraeusserungen: andere }).veraeusserungen;
  assert.equal(topf("200999,99").zuVersteuernCent, 0);
  assert.equal(topf("201000,00").zuVersteuernCent, 100_000);
  assert.equal(topf("200999,99", "0,01").zuVersteuernCent, 100_000);
  assert.equal(topf("203000,00", "-2000,01").zuVersteuernCent, 0);
  const verlust = topf("190000,00");
  assert.deepEqual([verlust.zuVersteuernCent, verlust.verlustCent], [0, 1_000_000]);
});

test("Grundstück ohne Haus: immer steuerpflichtig, ohne eigene Nutzung", () => {
  const land = objekt({ art: "grundstueck", teile: [] });
  assert.equal(verkauf(land).gewinnCent, 5_000_000);
  bricht(() => rechne([{ ...land, teile: [teil(nutzung(["2020-05-01", "eigen"]))] }]), /unbebautes Grundstück/);
});

test("Gewerbe: ab vier Objekten Abbruch, darunter Warnung", () => {
  bricht(() => rechne([objekt()], { objekteInFuenfJahren: 4 }), /gewerblicher Grundstückshandel/);
  assert.match(rechne([objekt()], { objekteInFuenfJahren: 3 }).hinweise.join(), /Achtung, Gewerbe/);
  // Weniger als fünf Jahre gehalten
  assert.match(rechne([gehandelt("2021-01-11", "2025-09-15")]).hinweise.join(), /Achtung, Gewerbe/);
  assert.doesNotMatch(rechne([objekt()]).hinweise.join(), /Achtung, Gewerbe/);
  bricht(() => rechne([objekt(), objekt({ objekt: "Wohnung B" })]), /stehen aber schon 2 Verkäufe/);
  // Zwei Objekte: Das zweite steht in Zeile 44.
  const zwei = rechne([objekt(), objekt({ objekt: "Wohnung B" })], { objekteInFuenfJahren: 2 });
  assert.deepEqual(zwei.formular.slice(-2).map((f) => [f.objekt, f.zeile, f.kennzahl, f.wertCent]), [["Wohnung A", 43, "110", 5_000_000], ["Wohnung B", 44, "112", 5_000_000]]);
});

test("Noch nicht verkauft: erster freier Tag nach zehn Jahren und durch eigene Nutzung", () => {
  const plan = (zeiten: [string, string][]) => rechne([objekt({ teile: [teil(nutzung(...zeiten))], verkauf: null })], { jahr: 2027 }).objekte[0];
  // 10.03.2030 ist ein Sonntag, Werktag ist der 11.03.
  assert.deepEqual([plan([["2020-05-01", "vermietet"]])?.frist.freiAb, plan([["2020-05-01", "vermietet"]])?.frist.sicherAb], ["2030-03-11", "2030-03-12"]);
  assert.equal(plan([["2020-05-01", "vermietet"]])?.freiDurchNutzung, null);
  assert.deepEqual(plan([["2020-05-01", "eigen"]])?.freiDurchNutzung, { ab: HEUTE, bis: null, bedingungen: ["bewohnt"] });
  assert.equal(plan([["2020-05-01", "vermietet"], ["2026-12-31", "eigen"]])?.freiDurchNutzung?.ab, "2028-01-01");
  assert.equal(plan([["2020-05-01", "vermietet"], ["2027-01-01", "eigen"]])?.freiDurchNutzung?.ab, "2029-01-01");
  // Geplanter Verkauf
  const geplant = rechne([objekt({ verkauf: { ...VERKAUF, vertragAm: "2027-02-01", uebergangAm: "2027-03-01", gezahltAm: "2027-03-01" } })], { jahr: 2027 });
  assert.equal(geplant.objekte[0]?.verkauf?.geplant, true);
  assert.deepEqual([geplant.formular, /nicht am amtlichen Vordruck/.test(geplant.offeneRechtsfragen.join())], [[], true]);
});

test("Noch nicht verkauft und schon ausgezogen: leer, vermietet, getrennt", () => {
  const erwerb = { ...ERWERB, vertragAm: "2018-06-16", uebergangAm: "2018-08-01" };
  const plan = (teile: [string, string][][], rest: Felder = {}) =>
    rechne([objekt({ erwerb, teile: teile.map((z, i) => teil(nutzung(...z), { name: `Teil ${i}` })), verkauf: null, ...rest })], { jahr: 2027 }).objekte[0];
  const frei = (...zeiten: [string, string][]) => plan([zeiten])?.freiDurchNutzung;
  const leer = { ab: HEUTE, bis: null, bedingungen: ["leer"] };
  // Immer selbst bewohnt, Auszug am 01.10.2026, leer: heute schon frei. Die zehn Jahre enden erst am 16.06.2028, einem Freitag.
  const o = plan([[["2018-08-01", "eigen"], ["2026-10-01", "leer-nach-auszug"]]]);
  assert.deepEqual([o?.freiDurchNutzung, o?.frist.sicherAb], [leer, "2028-06-17"]);
  // Erst vermietet: Im Jahr des Auszugs 2026 zählen 31.12.2024, ganz 2025 und 01.01.2026.
  assert.deepEqual(frei(["2018-08-01", "vermietet"], ["2024-12-31", "eigen"], ["2026-10-01", "leer-nach-auszug"]), leer);
  assert.equal(frei(["2018-08-01", "vermietet"], ["2025-01-01", "eigen"], ["2026-10-01", "leer-nach-auszug"]), null);
  // Nach dem Auszug vermietet oder ohne Absicht zu verkaufen leer
  assert.equal(frei(["2018-08-01", "eigen"], ["2026-10-01", "vermietet"]), null);
  assert.equal(frei(["2018-08-01", "eigen"], ["2026-10-01", "leer"]), null);

  // Am 15.05.2027: Anfang 2027 noch selbst bewohnt, dann vermietet. Frei nur, wenn 2027 verkauft wird.
  const imMai = (...zeiten: [string, string][]) =>
    berechneImmobilienverkauf(datei([objekt({ erwerb, teile: [teil(nutzung(...zeiten))], verkauf: null })], { jahr: 2027 }), "2027-05-15").objekte[0]?.freiDurchNutzung;
  assert.deepEqual(imMai(["2018-08-01", "eigen"], ["2027-02-01", "vermietet"]), { ab: "2027-05-15", bis: "2027-12-31", bedingungen: ["jahr"] });
  assert.equal(imMai(["2018-08-01", "eigen"], ["2027-01-01", "vermietet"]), null);

  // Trennung am 10.08.2025, der andere bleibt wohnen
  const getrennt: [string, string][] = [["2018-08-01", "eigen"], ["2025-08-10", "angehoerige"]];
  assert.equal(frei(...getrennt), null);
  const scheidung = { scheidung: { trennungAm: "2025-08-10" } };
  assert.deepEqual(plan([getrennt], scheidung)?.freiDurchNutzung, { ab: HEUTE, bis: null, bedingungen: ["scheidung"] });
  assert.match(rechne([objekt({ erwerb, teile: [teil(nutzung(...getrennt))], verkauf: null, ...scheidung })], { jahr: 2027 }).offeneRechtsfragen.join(), /noch nicht veröffentlicht/);

  // Zwei Teile: Der spätere zählt, und alle Bedingungen gelten zusammen.
  const zwei = plan([[["2018-08-01", "eigen"], ["2026-10-01", "leer-nach-auszug"]], [["2018-08-01", "vermietet"], ["2026-03-01", "eigen"]]]);
  assert.deepEqual(zwei?.freiDurchNutzung, { ab: "2028-01-01", bis: null, bedingungen: ["leer", "bewohnt"] });
  assert.equal(plan([[["2018-08-01", "eigen"]], [["2018-08-01", "vermietet"]]])?.freiDurchNutzung, null);
});

test("Wissen: Jede Regel zur eigenen Nutzung und zum Gewinn ist für jedes Jahr mit Quelle belegt", () => {
  for (const jahr of [2025, 2026, 2027]) {
    const { werte, quellen } = ladeWissen("immobilienverkauf", jahr).datei;
    for (const regel of ["eigenImmer", "eigenVorjahre", "leerNachAuszug", "eigenVorgaenger", "kind", "arbeitszimmer", "zimmerVermietet", "scheidung", "entnahme", "unentgeltlich", "abschreibung", "aufteilung", "vorfaelligkeit", "ehepaar", "vermietungLang", "eigenLang"]) {
      const w = werte[regel];
      assert.equal(w?.status, "belegt", `${jahr} ${regel}`);
      assert.ok(w.stelle !== "" && quellen[w.quelle]?.url.startsWith("https://"), `${jahr} ${regel}`);
    }
  }
});

test("Abbrüche: Jahr der Zahlung, Lücken und jeder ausgeschlossene Fall", () => {
  bricht(() => rechne([objekt({ verkauf: { ...VERKAUF, gezahltAm: "2026-01-05" } })]), /Setz „jahr“ auf 2026/);
  bricht(() => rechne([objekt({ teile: [] })]), /noch nicht vorbei/);
  bricht(() => rechne([objekt({ teile: [teil(nutzung(["2020-06-01", "vermietet"]))] })]), /muss am 01\.05\.2020 beginnen/);
  bricht(() => rechne([objekt()], { jahr: 2024 }), /2024 wird nicht unterstützt/);
  bricht(() => rechne([objekt({ unentgeltlich: undefined })]), /„unentgeltlich“ fehlt/);
  for (const frage of Object.keys(IMMOBILIENVERKAUF_AUSSCHLUESSE)) {
    const ausschluss = Object.fromEntries(Object.keys(IMMOBILIENVERKAUF_AUSSCHLUESSE).map((k) => [k, k === frage]));
    bricht(() => rechne([objekt()], { ausschluss }), /Nicht unterstützt/);
  }
});
