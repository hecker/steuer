import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { IMMOBILIENKAUF_AUSSCHLUESSE, type Immobilienkaufergebnis, VERMIETUNG_BEIM_KAUF_AUSSCHLUESSE, berechneAnlageV, berechneImmobilienkauf, leseVermietung, umfang } from "../src/index.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { gebuehrB } from "../src/immobilienkauf/gebuehren.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, any>;
const EURO = 100;
const beispiel = (name: string): Felder => JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../beispiel", name), "utf8"));
const VERMIETET = beispiel("immobilienkauf-2027.json");
const GEMISCHT = beispiel("immobilienkauf-gemischt-2027.json");
const nein = (o: object): Felder => Object.fromEntries(Object.keys(o).map((k) => [k, false]));
const person = (rest: Felder = {}): Felder => ({ name: "Ada", anteil: "1/1", verhaeltnis: "fremd", eigenesGeld: "0,00", geschenktesGeld: "0,00", familiendarlehen: "0,00", ...rest });
const preis = (gesamt: string, davonInventar = "0,00", uebernommeneLeistungen = "0,00"): Felder => ({ gesamt, davonInventar, uebernommeneLeistungen });
const kredit = (rest: Felder = {}): Felder => ({
  name: "Bank", betrag: "120000,00", auszahlung: "2027-10-01", zinssatz: "6", rate: "1600,00", ersteRate: "2027-10-31", zinsbindungBis: "2027-12-31", sondertilgungen: [], ...rest,
});

/** Selbst bewohnte Wohnung ohne Makler und Kredit */
const datei = (rest: Felder = {}): string => JSON.stringify({
  format: "steuern-immobilienkauf/1", objekt: "Test (erfunden)", bundesland: "HE", art: "wohnung", nutzung: "selbst", kaufvertrag: "2027-01-20", uebergang: "2027-03-01",
  ausschluss: nein(IMMOBILIENKAUF_AUSSCHLUESSE), kaufpreis: preis("300000,00"), kaeufer: [person()], steuerbescheid: null,
  notar: { vollzug: "voll", betreuung: true, weitereAuslagen: "0,00" }, grundschuld: null, makler: null, weitereKosten: [], kredite: [],
  selbstnutzung: { handwerker: null, sanierung: null }, ...rest,
});
const rechne = (rest: Felder = {}): Immobilienkaufergebnis => berechneImmobilienkauf(datei(rest));
const mit = (basis: Felder, rest: Felder): string => JSON.stringify({ ...basis, ...rest });
const mitVermietung = (basis: Felder, rest: Felder): string => mit(basis, { vermietung: { ...basis["vermietung"], ...rest } });

test("Grunderwerbsteuer in allen Ländern, auf volle Euro abgerundet", () => {
  // 250.333 € × 3,5 % = 8.761,655 | 5 % = 12.516,65 | 5,5 % = 13.768,315 | 6 % = 15.019,98 | 6,5 % = 16.271,645
  const euro = { 8761: ["BY"], 12516: ["BW", "NI", "RP", "ST", "TH"], 13768: ["HB", "HH", "SN"], 15019: ["BE", "HE", "MV"], 16271: ["BB", "NW", "SL", "SH"] };
  const laender = Object.entries(euro).flatMap(([betrag, liste]) => liste.map((l) => [l, Number(betrag)] as const));
  assert.equal(laender.length, 16);
  for (const [land, betrag] of laender) assert.equal(rechne({ bundesland: land, kaufpreis: preis("250333,00") }).grunderwerbsteuer.summeCent, betrag * EURO, land);
});

test("Jeder Steuersatz hat eine eigene amtliche Quelle und ein Datum", () => {
  const { datei: d } = ladeWissen("immobilienkauf", 2027);
  const saetze = Object.entries(d.werte).filter(([k]) => /^grunderwerbsteuer[A-Z]{2}$/.test(k));
  assert.equal(saetze.length, 16);
  for (const [name, w] of saetze) {
    assert.match(w.text, /gilt seit \d{2}\.\d{2}\.\d{4}$/, name);
    assert.equal(w.quelle, `land${name.slice(-2)}`);
    assert.ok(d.quellen[w.quelle], name);
  }
});

test("Freigrenze von 2.500 € gilt je Käufer und fällt bei einem Cent mehr ganz weg", () => {
  const steuer = (gesamt: string, kaeufer: Felder[]): number => rechne({ kaufpreis: preis(gesamt), kaeufer }).grunderwerbsteuer.summeCent;
  const zwei = [person({ anteil: "1/2" }), person({ name: "Ben", anteil: "1/2" })];
  assert.equal(steuer("2500,00", [person()]), 0);
  assert.equal(steuer("2500,01", [person()]), 150 * EURO);
  // Beispiel 2 im Erlass: 5.000 € an zwei Käufer je zur Hälfte sind frei.
  assert.equal(steuer("5000,00", zwei), 0);
  assert.equal(steuer("5000,02", zwei), 300 * EURO);
});

test("Befreiung in der Familie gilt nur für den Anteil der Person", () => {
  const steuer = (verhaeltnis: string): number => rechne({ kaeufer: [person({ verhaeltnis })] }).grunderwerbsteuer.summeCent;
  for (const v of ["ehepartner", "geschieden-aufteilung", "gerade-linie", "stiefkind", "partner-gerade-linie"]) assert.equal(steuer(v), 0, v);
  for (const v of ["fremd", "geschwister"]) assert.equal(steuer(v), 18_000 * EURO, v);
  // Tochter kauft mit ihrem Freund von den Eltern: 1/3 frei, auf 200.000 € fallen 6 % an.
  const e = rechne({ kaeufer: [person({ anteil: "1/3", verhaeltnis: "gerade-linie" }), person({ name: "Ben", anteil: "2/3" })] });
  assert.deepEqual(e.grunderwerbsteuer.kaeufer.map((k) => [k.frei, k.steuerCent]), [["§ 3 Nr. 6 Satz 1 GrEStG", 0], [null, 12_000 * EURO]]);
});

test("Inventar senkt die Grunderwerbsteuer und den Wert im Grundbuch, nicht den beim Notar", () => {
  const e = rechne({ kaufpreis: preis("310000,00", "15000,00", "5000,00") });
  assert.equal(e.grunderwerbsteuer.bemessungCent, 300_000 * EURO);
  assert.equal(e.grunderwerbsteuer.summeCent, 18_000 * EURO);
  // Notar: Wert 315.000 € liegt in derselben Stufe bis 320.000 € wie 300.000 €.
  assert.equal(e.notar.zeilen[0]?.wertCent, 315_000 * EURO);
  assert.equal(e.grundbuch.zeilen[0]?.wertCent, 300_000 * EURO);
  assert.ok(e.hinweise.some((h) => h.includes("Inventar")));
});

test("Grunderwerbsteuer: Zahlungstag mit Wochenende und Ostern", () => {
  const faellig = (steuerbescheid: string): string | null => rechne({ steuerbescheid }).grunderwerbsteuer.faellig;
  // 24.02. + 4 Tage = Sonntag 28.02., also Montag 01.03. Ein Monat danach: 01.04.
  assert.equal(faellig("2027-02-24"), "2027-04-01");
  // 22.02. + 4 Tage = Freitag 26.02. Ein Monat danach ist Karfreitag, 29.03. ist Ostermontag.
  assert.equal(faellig("2027-02-22"), "2027-03-30");
  // 27.01. + 4 Tage = Sonntag 31.01., also 01.02. Ein Monat danach: Montag 01.03.
  assert.equal(faellig("2027-01-27"), "2027-03-01");
  assert.equal(rechne().grunderwerbsteuer.faellig, null);
  assert.ok(rechne({ steuerbescheid: "2027-02-22", kaeufer: [person({ verhaeltnis: "ehepartner" })] }).hinweise.some((h) => h.includes("keine Grunderwerbsteuer an")));
});

test("Gebühren nach Tabelle B an den Grenzen der Stufen", () => {
  const w = ladeWissen("immobilienkauf", 2027);
  const erwartet: [number, number][] = [
    [1, 15], [500, 15], [500.01, 19], [1000, 19], [2000, 27], [2000.01, 33], [10_000, 75], [10_000.01, 83], [25_000, 115], [50_000, 165], [50_000.01, 192],
    [200_000, 435], [200_000.01, 485], [230_000, 485], [260_000, 535], [300_000, 635], [350_000, 685], [500_000, 935], [500_000.01, 1015], [1_000_000, 1735], [3_000_000, 4935], [5_000_000, 8135],
  ];
  for (const [wert, gebuehr] of erwartet) assert.equal(gebuehrB(Math.round(wert * 100), w), gebuehr * EURO, String(wert));
});

test("Notar und Grundbuch für 300.000 € Kaufpreis und 240.000 € Grundschuld", () => {
  const e = rechne({ grundschuld: { betrag: "240000,00", brief: false } });
  // 2 × 635 + 317,50 + 317,50 + 63,50 + 20 = 1.988,50 €, mit 19 % 2.366,32 €
  assert.equal(e.notar.summeCent, 236_632);
  // 635 + 317,50 + 25
  assert.equal(e.grundbuch.summeCent, 97_750);
  // Notar: 535 + 107 + 20 = 662 €, mit 19 % 787,78 €. Grundbuch: 535 €
  assert.equal(e.grundschuld?.notar.summeCent, 78_778);
  assert.equal(e.grundschuld?.grundbuch.summeCent, 53_500);
  assert.equal(e.bedarfCent, 30_000_000 + 1_800_000 + 236_632 + 97_750 + 78_778 + 53_500);
  assert.equal(e.finanzierung.luecke, e.bedarfCent);
  // Mit Brief 1,3 statt 1,0
  assert.equal(rechne({ grundschuld: { betrag: "240000,00", brief: true } }).grundschuld?.grundbuch.summeCent, 69_550);
});

test("Notar: Mindestgebühr, Höchstbeträge und weniger Tätigkeiten", () => {
  const notar = (gesamt: string, vollzug: string, betreuung: boolean, weitereAuslagen = "0,00"): number[] =>
    rechne({ kaufpreis: preis(gesamt), notar: { vollzug, betreuung, weitereAuslagen } }).notar.zeilen.map((z) => z.betragCent);
  // 2.000 €: 2 × 27 wären 54 €, mindestens 120 €. Daten 0,2 × 27 = 5,40 €. Post höchstens 20 €. 19 % von 145,40 € = 27,63 €
  assert.deepEqual(notar("2000,00", "keiner", false), [12_000, 540, 2_000, 2_763]);
  // 300.000 €: Vollzug nur bei Behörden höchstens 50 €
  assert.deepEqual(notar("300000,00", "nur-behoerden", false).slice(0, 3), [127_000, 5_000, 6_350]);
  // 1 Mio. €: 0,1 × 1.735 = 173,50 €, höchstens 125 €
  assert.equal(notar("1000000,00", "voll", true)[3], 12_500);
  assert.deepEqual(notar("2000,00", "keiner", false, "10,00"), [12_000, 540, 2_000, 1_000, 2_953]);
});

test("Kreditplan: Zinsen, Tilgung und Rest von Hand", () => {
  const plan = (rest: Felder = {}) => rechne({ kredite: [kredit(rest)] }).kredite[0] ?? assert.fail("kein Plan");
  // 600 + 595 + 589,975 = 1.784,975 €, gerundet 1.784,98 €. Drei Raten sind 4.800 €.
  assert.deepEqual(plan().jahre, [{ jahr: 2027, zinsenCent: 178_498, tilgungCent: 301_502, sondertilgungCent: 0, restCent: 11_698_498 }]);
  // Am 30.11. nach der Rate: Dezember 107.995 × 0,5 % = 539,975 €
  const amTagDerRate = plan({ sondertilgungen: [{ datum: "2027-11-30", betrag: "10000,00" }] });
  assert.deepEqual([amTagDerRate.zinsenCent, amTagDerRate.restschuldCent], [173_498, 10_693_498]);
  // Am 15.12.: halb 117.995, halb 107.995 = 564,975 €
  assert.equal(plan({ sondertilgungen: [{ datum: "2027-12-15", betrag: "10000,00" }] }).zinsenCent, 175_998);
  // 120.000 × (6 % + 2 %) : 12 = 800 €
  assert.equal(plan({ rate: undefined, anfangstilgung: "2" }).rateCent, 800 * EURO);
});

test("Kreditplan: Rate am 1. Januar zählt zum alten Jahr", () => {
  const k = kredit({ auszahlung: "2027-12-01", ersteRate: "2028-01-01", zinsbindungBis: "2028-02-01" });
  assert.deepEqual(rechne({ kredite: [k] }).kredite[0]?.jahre.map((j) => [j.jahr, j.zinsenCent]), [[2027, 60_000], [2028, 59_500]]);
});

test("Kreditplan: abbezahlt vor dem Ende, auch mit Sondertilgung", () => {
  // 1.000 € zu 12 %: 10 € Zinsen, Rate 600 €. Rest 410 €, Zinsen 4,10 €, letzte Zahlung 414,10 €
  const klein = kredit({ betrag: "1000,00", zinssatz: "12", rate: "600,00" });
  const p = rechne({ kredite: [klein] }).kredite[0];
  assert.deepEqual([p?.abbezahltAm, p?.zinsenCent, p?.tilgungCent, p?.restschuldCent], ["2027-11-30", 1_410, 100_000, 0]);
  // Rest am 15.11. ganz getilgt: 15 Tage auf 410 € = 2,05 € Zinsen mit der nächsten Rate
  const s = rechne({ kredite: [{ ...klein, sondertilgungen: [{ datum: "2027-11-15", betrag: "410,00" }] }] }).kredite[0];
  assert.deepEqual([s?.abbezahltAm, s?.zinsenCent], ["2027-11-30", 1_205]);
  bricht(() => rechne({ kredite: [{ ...klein, sondertilgungen: [{ datum: "2027-11-15", betrag: "410,01" }] }] }), /höher als die Restschuld von 410,00 €/);
});

test("Kündigung nach zehn Jahren nur bei längerer Zinsbindung", () => {
  const zum = (zinsbindungBis: string) => rechne({ kredite: [kredit({ auszahlung: "2027-04-01", ersteRate: "2027-04-30", rate: "700,00", zinsbindungBis })] }).kredite[0]?.kuendbarZum;
  assert.equal(zum("2042-03-31"), "2037-10-01");
  assert.equal(zum("2037-10-01"), null);
  assert.equal(zum("2037-03-31"), null);
});

test("Kredit: unklare oder unmögliche Angaben brechen ab", () => {
  const mitKredit = (rest: Felder, text: RegExp) => bricht(() => rechne({ kredite: [kredit(rest)] }), text);
  mitKredit({ rate: "600,00" }, /deckt am 31\.10\.2027 nur die Zinsen/);
  mitKredit({ anfangstilgung: "2" }, /genau eines angeben/);
  mitKredit({ ersteRate: "2027-11-05" }, /Monatsende, am Monatsersten oder vom 11\. bis zum 28\./);
  mitKredit({ zweck: "vermietet" }, /nur bei „nutzung“: „gemischt“/);
  mitKredit({ sondertilgungen: [{ datum: "2028-01-01", betrag: "1,00" }] }, /zwischen Auszahlung und Ende/);
});

test("Selbst bewohnt: Handwerker und energetische Sanierung mit Höchstbeträgen", () => {
  const sanierung = { ...GEMISCHT["selbstnutzung"].sanierung };
  const s = (handwerker: string, kosten: string, rest: Felder = {}) =>
    rechne({ selbstnutzung: { handwerker: { ...GEMISCHT["selbstnutzung"].handwerker, arbeitskosten: handwerker }, sanierung: { ...sanierung, kosten, ...rest } } }).selbstnutzung;
  // 20 % von 6.000 € = 1.200 €. 5 % von 200.000 € = 10.000 €
  assert.equal(s("5999,00", "1000,00")?.handwerker?.ermaessigungCent, 119_980);
  assert.equal(s("6000,01", "1000,00")?.handwerker?.ermaessigungCent, 120_000);
  assert.deepEqual(s("1,00", "18000,00")?.sanierung?.jahre, [2028, 2029, 2030].map((jahr) => ({ jahr, ermaessigungCent: 90_000 })));
  assert.equal(s("1,00", "200001,00")?.sanierung?.summeCent, 30_000 * EURO);
  // Älter als zehn Jahre: Beginn der Herstellung 01.03.2018 reicht bei Beginn am 01.03.2028 noch nicht.
  bricht(() => s("1,00", "1000,00", { herstellungBegonnen: "2018-03-01" }), /erst nach dem 01\.03\.2028/);
  assert.ok(s("1,00", "1000,00", { herstellungBegonnen: "2018-02-28" })?.sanierung);
  bricht(() => s("1,00", "1000,00", { abschluss: "2030-01-01" }), /vor dem 01\.01\.2030 fertig/);
  assert.ok(s("1,00", "1000,00", { abschluss: "2029-12-31" })?.sanierung);
  bricht(() => s("1,00", "1000,00", { beginn: "2027-02-28" }), /vor dem Übergang/);
  bricht(() => s("1,00", "1000,00", { gefoerdert: true }), /geförderte Arbeiten/);
  bricht(() => s("1,00", "1000,00", { nurSelbstBewohnt: false }), /ausschließlich selbst bewohnen/);
  bricht(() => s("1,00", "1000,00", { auchAlsHandwerker: true }), /nur § 35a oder § 35c/);
  // Sanierung noch 2026 fertig: alte Sätze
  bricht(() => berechneImmobilienkauf(datei({ kaufvertrag: "2026-02-01", uebergang: "2026-03-01", selbstnutzung: { handwerker: null, sanierung: { ...sanierung, beginn: "2026-04-01", abschluss: "2026-12-31" } } })), /vor 2027 fertig wurden/);
});

test("Vermietet: Anschaffungskosten, Abschreibung und Ergebnis je Jahr von Hand", () => {
  const e = berechneImmobilienkauf(JSON.stringify(VERMIETET));
  const v = e.vermietung ?? assert.fail("keine Vermietung");
  // 11.000 + 1.628,52 + 677,50 + 6.000 = 19.306,02 €. Die 948,87 € für die Grundschuld gehören nicht dazu.
  assert.equal(e.kaufnebenkostenCent, 1_930_602);
  assert.deepEqual(v.anschaffungskosten, { gesamtCent: 21_930_602, bodenCent: 5_482_650, gebaeudeCent: 16_447_952, davonNebenkostenCent: 1_930_602 });
  // Miete 8 × 750. Abschreibung 2 % × 9/12. Andere: 1.080 × 9/12 + 948,87
  const [erstes, zweites] = v.jahre;
  assert.deepEqual(erstes, { jahr: 2027, mieteCent: 600_000, zinsenCent: 455_919, abschreibungCent: 246_719, andereKostenCent: 175_887, ueberschussCent: -278_525, steuerCent: -96_500 });
  assert.deepEqual([zweites?.abschreibungCent, zweites?.andereKostenCent], [328_959, 108_000]);
  // 2037 ist die Zinsbindung nur bis März fest, deshalb endet die Tabelle 2036.
  assert.equal(v.jahre.at(-1)?.jahr, 2036);
  // 15 % von 164.479,52 €
  assert.deepEqual(v.kaufnah, { bis: "2030-04-01", grenzeCent: 2_467_193 });
  assert.equal(e.selbstnutzung, null);
  assert.ok(e.hinweise.some((h) => h.includes("„anlage-v“ kennt das Jahr 2027 noch nicht")));
});

test("Werte gehen direkt in die Vermietungsdatei und ergeben dort dieselbe Anlage V", () => {
  const e = berechneImmobilienkauf(mit(VERMIETET, {
    kaufvertrag: "2026-01-20", uebergang: "2026-04-01", steuerbescheid: null, kredite: [{ ...VERMIETET["kredite"][0], auszahlung: "2026-04-01", ersteRate: "2026-04-30", zinsbindungBis: "2036-03-31", sondertilgungen: [] }],
    vermietung: { ...VERMIETET["vermietung"], mietbeginn: "2026-05-01", nichtUmgelegtImJahr: "0,00", reparaturenImJahr: "0,00" },
  }));
  assert.ok(!e.hinweise.some((h) => h.includes("noch nicht. Bewahr")));
  const v = e.vermietung ?? assert.fail("keine Vermietung");
  const { jahr, gebaeude, ausgaben } = v.fuerVermietungsdatei;
  const anlage = berechneAnlageV(leseVermietung(mit(beispiel("vermietung-2025.json"), {
    jahr, gebaeude, ausgaben, einnahmen: [{ text: "Miete", art: "miete", betrag: "750,00", vonMonat: 5, bisMonat: 12 }], fahrten: [], erhaltung: [], weitereArbeiten: [], erhaltungFrueher: [],
  })));
  assert.equal(anlage.abschreibung.abziehbarCent, v.jahre[0]?.abschreibungCent);
  assert.equal(anlage.ueberschussCent, v.jahre[0]?.ueberschussCent);
  assert.equal(anlage.kaufnah?.grenzeCent, v.kaufnah.grenzeCent);
});

test("Abschreibung: Satz nach Baujahr und degressiv vom Restwert", () => {
  const v = (rest: Felder) => berechneImmobilienkauf(mitVermietung(VERMIETET, rest)).vermietung;
  assert.deepEqual([1924, 1925, 2022, 2023].map((fertigstellungsjahr) => v({ fertigstellungsjahr })?.abschreibung.satzProzent), [2.5, 2, 2, 3]);
  // 5 % × 9/12 von 164.479,52 = 6.167,98. Dann 5 % von 158.311,54 = 7.915,58
  assert.deepEqual(v({ fertigstellungsjahr: 2027, abschreibung: "degressiv" })?.jahre.slice(0, 2).map((j) => j.abschreibungCent), [616_798, 791_558]);
  bricht(() => v({ fertigstellungsjahr: 2026, abschreibung: "degressiv" }), /bis zum Ende des Jahres der Fertigstellung/);
  bricht(() => v({ fertigstellungsjahr: 2028 }), /erst nach dem Übergang fertig/);
});

test("Aufteilung auf Boden und Gebäude: Vertrag muss aufgehen, § 6f EStG erst nach dem 22.12.2026", () => {
  const mitGrundlage = (grundlage: string, rest: Felder = {}) => berechneImmobilienkauf(JSON.stringify({ ...VERMIETET, steuerbescheid: null, ...rest, vermietung: { ...VERMIETET["vermietung"], aufteilung: { grundlage, boden: "50000,00", gebaeude: "150000,00" } } })).hinweise.join("\n");
  bricht(() => berechneImmobilienkauf(mitVermietung(VERMIETET, { aufteilung: { grundlage: "kaufvertrag", boden: "50000,00", gebaeude: "149999,99" } })), /müssen es 200\.000,00 € sein/);
  assert.match(mitGrundlage("kaufvertrag", { kaufvertrag: "2026-12-22" }), /gilt erst für Verträge nach dem 22\.12\.2026/);
  assert.match(mitGrundlage("kaufvertrag", { kaufvertrag: "2026-12-23" }), /§ 6f Abs\. 1 EStG/);
  assert.match(mitGrundlage("annahme"), /nur deine Annahme für die Planung/);
});

test("Halb selbst bewohnt: Kredit getrennt zugeordnet oder nach Fläche", () => {
  const e = berechneImmobilienkauf(JSON.stringify(GEMISCHT));
  const z = e.vermietung?.zuordnung;
  const [vermietet, eigen] = e.kredite;
  // Getrennt: alle Zinsen des ersten Kredits. Nach Fläche: 40 % von beiden, 27.187,59 + 23.962,86
  assert.equal(z?.gerechnetCent, vermietet?.zinsenCent);
  assert.deepEqual([vermietet?.zinsenCent, eigen?.zinsenCent, z?.nachFlaecheCent], [6_796_898, 5_990_716, 5_115_045]);
  // 40 % von 534.403,69 €
  assert.equal(z?.hoechsterKreditVermietetCent, 21_376_148);
  // Kosten der Grundschuld 1.891,70 €, die Hälfte der Kredite ist für die vermietete Wohnung.
  assert.equal(e.vermietung?.finanzierungskostenCent, 94_585);
  // 374.082,58 × 2 % × 6/12 = 3.740,83, davon 40 %
  assert.equal(e.vermietung?.jahre[0]?.abschreibungCent, 149_633);

  const gemeinsam = GEMISCHT["kredite"].map((k: Felder) => ({ ...k, zweck: "gemeinsam" }));
  const einKonto = berechneImmobilienkauf(mit(GEMISCHT, { kredite: gemeinsam, vermietung: { ...GEMISCHT["vermietung"], getrenntBezahlt: false } })).vermietung;
  assert.equal(einKonto?.zuordnung?.gerechnetCent, 5_115_045);
  bricht(() => berechneImmobilienkauf(mitVermietung(GEMISCHT, { getrenntBezahlt: false })), /Ohne getrennte Zahlung werden die Zinsen nach Fläche verteilt/);
  bricht(() => berechneImmobilienkauf(mit(GEMISCHT, { kredite: [{ ...GEMISCHT["kredite"][0], betrag: "213761,49" }] })), /213\.761,49 € Kredit zugeordnet\. Seine Kosten betragen nur 213\.761,48 €/);
  bricht(() => berechneImmobilienkauf(mitVermietung(GEMISCHT, { flaecheVermietet: "200,00" })), /kleiner als „flaecheGesamt“/);
  bricht(() => berechneImmobilienkauf(mit(GEMISCHT, { art: "wohnung" })), /nicht für einzelne Zimmer/);
});

test("Kauf zu zweit und Geld der Eltern verweisen auf Schenkung und Darlehen", () => {
  const h = berechneImmobilienkauf(JSON.stringify(GEMISCHT)).hinweise.join("\n");
  // Zusammen 160.000 €, je Hälfte 80.000 €. Jonte gibt 100.000 €.
  assert.match(h, /Jonte Albers zahlt 20\.000,00 € mehr eigenes Geld/);
  assert.match(h, /innerhalb von drei Monaten anzeigen/);
  assert.match(h, /Befehl „darlehen“/);
  assert.match(h, /Befehl „feststellung“/);
  bricht(() => rechne({ kaeufer: [person({ anteil: "1/2" }), person({ anteil: "1/3" })] }), /nicht das ganze Haus/);
  assert.equal(rechne({ kaeufer: ["A", "B", "C"].map((name) => person({ name, anteil: "1/3" })) }).grunderwerbsteuer.summeCent, 18_000 * EURO);
  bricht(() => berechneImmobilienkauf(mitVermietung(GEMISCHT, { steuer: { zuVersteuerndesEinkommen: "1,00", zusammenveranlagung: false } })), /ohne gemeinsame Steuererklärung/);
});

test("Makler: Hinweis, wenn der Käufer einer Wohnung mehr zahlt als der Verkäufer", () => {
  const h = (rest: Felder) => rechne(rest).hinweise.filter((x) => x.startsWith("Makler")).join();
  assert.match(h({ makler: { betrag: "9000,00", verkaeuferZahlt: "8999,99" } }), /höchstens so viel zahlen wie der Verkäufer/);
  assert.equal(h({ makler: { betrag: "9000,00", verkaeuferZahlt: "9000,00" } }), "");
  assert.match(h({ makler: { betrag: "9000,00", verkaeuferZahlt: null } }), /Frag nach/);
  assert.equal(h({ art: "mehrfamilienhaus", makler: { betrag: "9000,00", verkaeuferZahlt: "0,00" } }), "");
});

test("Jeder Ausschluss bricht ab und steht im Umfang", () => {
  const eintrag = umfang().find((u) => u.titel.startsWith("Haus oder Wohnung kaufen"));
  for (const [frage, text] of Object.entries(IMMOBILIENKAUF_AUSSCHLUESSE)) {
    bricht(() => rechne({ ausschluss: { ...nein(IMMOBILIENKAUF_AUSSCHLUESSE), [frage]: true } }), new RegExp(text.slice(0, 30).replace(/[()]/g, "\\$&")));
    assert.ok(eintrag?.ausschluesse.includes(text), frage);
  }
  for (const [frage, text] of Object.entries(VERMIETUNG_BEIM_KAUF_AUSSCHLUESSE)) {
    bricht(() => berechneImmobilienkauf(mitVermietung(VERMIETET, { ausschluss: { ...nein(VERMIETUNG_BEIM_KAUF_AUSSCHLUESSE), [frage]: true } })), new RegExp(text.slice(0, 30)));
    assert.ok(eintrag?.ausschluesse.includes(text), frage);
  }
  bricht(() => rechne({ ausschluss: {} }), /„unfertig“ fehlt/);
});

test("Nicht unterstützte Jahre, Beträge und Felder brechen ab", () => {
  bricht(() => rechne({ kaufvertrag: "2025-12-31" }), /Steuerjahr 2025 wird nicht unterstützt/);
  assert.ok(rechne({ kaufvertrag: "2026-01-01", uebergang: "2026-02-01" }));
  bricht(() => rechne({ kaufvertrag: "2028-01-01" }), /Steuerjahr 2028 wird nicht unterstützt/);
  bricht(() => rechne({ kaufpreis: preis("5000000,01") }), /Mehr als 5\.000\.000,00 €/);
  bricht(() => rechne({ bundesland: "XX" }), /wird nicht unterstützt/);
  bricht(() => rechne({ tippfehler: 1 }), /tippfehler/);
  bricht(() => berechneImmobilienkauf(mit(VERMIETET, { kaufpreis: preis("200000,00", "5000,00") })), /Inventar in einer vermieteten Wohnung/);
});

test("Zu hohe Kredite und Reparaturen über 15 % brechen ab, statt falsch abzuziehen", () => {
  const mitBetrag = (betrag: string) => berechneImmobilienkauf(mit(VERMIETET, { kredite: [{ ...VERMIETET["kredite"][0], betrag }] }));
  // Alle Kosten: 220.254,89 €
  assert.equal(mitBetrag("220254,89").finanzierung.krediteCent, 22_025_489);
  bricht(() => mitBetrag("220254,90"), /höher als die Kosten des Kaufs von 220\.254,89 €/);
  // 15 % von 164.479,52 € sind 24.671,93 €, in drei Jahren also höchstens 8.223,97 € im Jahr.
  assert.ok(berechneImmobilienkauf(mitVermietung(VERMIETET, { reparaturenImJahr: "8223,97" })));
  bricht(() => berechneImmobilienkauf(mitVermietung(VERMIETET, { reparaturenImJahr: "8223,98" })), /über der Grenze von 24\.671,93 €/);
});

test("Halb und halb: Auch gemeinsame Kredite zählen nach Fläche für die Höchstgrenze", () => {
  const [erster, zweiter] = GEMISCHT["kredite"] as [Felder, Felder];
  const mitGemeinsam = (betrag: string) => berechneImmobilienkauf(mit(GEMISCHT, { kredite: [erster, { ...zweiter, zweck: "gemeinsam", betrag }] }));
  // 200.000 + 40 % von 200.000 = 280.000 €, der vermietete Teil kostet 213.761,48 €.
  bricht(() => mitGemeinsam("200000,00"), /280\.000,00 € Kredit zugeordnet, gemeinsame Kredite nach Fläche mitgezählt\. Seine Kosten betragen nur 213\.761,48 €/);
  // 40 % von 34.403,70 = 13.761,48 €: genau an der Grenze. 2 Cent mehr sind gerundet 1 Cent mehr.
  assert.equal(mitGemeinsam("34403,70").vermietung?.zuordnung?.zugeordneteKrediteCent, 21_376_148);
  bricht(() => mitGemeinsam("34403,72"), /213\.761,49 €/);
});

test("Kredit für Umzug oder Auto: keine Zinsen als Werbungskosten, und kein Rat zum Umgehen", () => {
  const auto = (betrag: string) => berechneImmobilienkauf(mit(VERMIETET, { weitereKosten: [{ text: "Auto", betrag: "50000,00" }], kredite: [{ ...VERMIETET["kredite"][0], betrag }] }));
  bricht(() => auto("270000,00"), /270\.000,00 € höher als die Kosten des Kaufs von 220\.254,89 €, „weitereKosten“ nicht mitgezählt/);
  bricht(() => auto("220254,90"), /nicht abziehbar/);
  assert.throws(() => auto("270000,00"), (f: Error) => !/ergänz/i.test(f.message));
  assert.ok(auto("220254,89").hinweise.some((h) => h.startsWith("Weitere Kosten: Gerechnet ist")));
  // Halb und halb: Kosten des Kaufs 548.295,39 − 12.000 Umzug = 536.295,39 €. Nur der eigene Kredit darf auch Privates bezahlen.
  const zweiter = (betrag: string, zweck: string) => berechneImmobilienkauf(mit(GEMISCHT, { kredite: [{ ...GEMISCHT["kredite"][0], zweck: zweck === "selbst" ? "vermietet" : "gemeinsam" }, { ...GEMISCHT["kredite"][1], zweck, betrag }] }));
  assert.ok(zweiter("336295,39", "gemeinsam"));
  bricht(() => zweiter("336295,40", "gemeinsam"), /höher als die Kosten des Kaufs von 536\.295,39 €/);
  assert.equal(zweiter("348295,39", "selbst").vermietung?.zuordnung?.gerechnetCent, 6_796_898);
});

test("Zufallsfälle: Abgezogene Zinsen passen nie zu mehr Kredit, als der vermietete Teil kostet", () => {
  let x = 148;
  const zufall = (n: number): number => (x = (x * 48_271) % 2_147_483_647) % n;
  const zaehler = { gerechnet: 0, abgebrochen: 0 };
  const text = (cent: number): string => `${Math.floor(cent / 100)},${String(cent % 100).padStart(2, "0")}`;
  for (let i = 0; i < 1500; i++) {
    const gemischt = zufall(3) > 0;
    const basis = gemischt ? GEMISCHT : VERMIETET;
    const vermietet = 2000 + zufall(16_000);
    const saetze: number[] = [];
    const kredite = Array.from({ length: 1 + zufall(3) }, (_, n) => {
      const zins = 5 + zufall(60);
      saetze.push(zins);
      return {
        ...basis["kredite"][0], name: `K${n}`, betrag: text(100_000 + zufall(40_000_000)), zinssatz: `${Math.floor(zins / 10)},${zins % 10}`, rate: undefined, anfangstilgung: String(1 + zufall(4)), sondertilgungen: [],
        ...(gemischt ? { zweck: ["vermietet", "selbst", "gemeinsam"][zufall(3)] } : {}),
      };
    });
    const weitere = zufall(8_000_000) + 1;
    const inhalt = mit(basis, {
      kredite, weitereKosten: [{ text: "Umzug", betrag: text(weitere) }],
      vermietung: { ...basis["vermietung"], ...(gemischt ? { flaecheVermietet: text(vermietet) } : {}), reparaturenImJahr: "0,00" },
    });
    let e: Immobilienkaufergebnis;
    try { e = berechneImmobilienkauf(inhalt); } catch (f) {
      assert.match((f as Error).message, /höher als die Kosten des Kaufs|Kredit zugeordnet/);
      zaehler.abgebrochen++;
      continue;
    }
    zaehler.gerechnet++;
    // Eigene Grenze: Kaufkosten ohne Umzug mal Anteil der Fläche, verzinst mit dem höchsten Zins. Ein Cent je Kredit für Rundung.
    const teil = gemischt ? vermietet / 20_000 : 1;
    const grenze = (e.bedarfCent - weitere) * teil * Math.max(...saetze) / 1000;
    for (const j of e.vermietung?.jahre ?? []) assert.ok(j.zinsenCent <= grenze + kredite.length, `Fall ${i}, ${j.jahr}: ${j.zinsenCent} > ${grenze}`);
  }
  assert.ok(zaehler.gerechnet > 300 && zaehler.abgebrochen > 300, JSON.stringify(zaehler));
});

test("Übernommener Mieter: Die Meldung nennt den Tag des Übergangs", () => {
  bricht(() => berechneImmobilienkauf(mitVermietung(VERMIETET, { mietbeginn: "2020-01-01" })), /Wohnt schon jemand dort, trag den Tag des Übergangs ein/);
  assert.ok(berechneImmobilienkauf(mitVermietung(VERMIETET, { mietbeginn: VERMIETET["uebergang"] })));
});

test("Nur Quellen zum Fall, jede Seite einmal", () => {
  const urls = (e: Immobilienkaufergebnis): string => e.quellen.map((q) => q.url).join(" ");
  const vermietet = urls(berechneImmobilienkauf(JSON.stringify(VERMIETET)));
  assert.match(vermietet, /estg\/__7\.html/);
  assert.doesNotMatch(vermietet, /__35a|__35c|Anhang-30/);
  const selbst = urls(rechne());
  assert.doesNotMatch(selbst, /estg\/|bgb\/|erbstg/);
  assert.match(urls(berechneImmobilienkauf(JSON.stringify(GEMISCHT))), /__35a.*__35c.*Anhang-30/);
  const bayern = rechne({ bundesland: "BY" }).quellen.map((q) => q.url);
  assert.equal(new Set(bayern).size, bayern.length);
});
