import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wertgebuehr, zeitgebuehr } from "../src/auskunft/gebuehr.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { AUSKUNFT_AUSSCHLUESSE, type Auskunftsergebnis, berechneAnteilstausch, berechneAuskunft, berechneSchenkung } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const HEUTE = "2027-01-04";
const beispielDatei = (name: string): Felder => JSON.parse(readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8")) as Felder;
const ausschluss = Object.fromEntries(Object.keys(AUSKUNFT_AUSSCHLUESSE).map((k) => [k, false]));
const wert = (...auswirkungen: Felder[]): Felder => ({ art: "steuerunterschied", auswirkungen, erlaeuterung: ["Gerechnet mit erfundenen Zahlen."] });
const est = (eigeneAnsicht: string, gegenansicht: string, rest: Felder = {}): Felder => ({ steuer: "einkommensteuer", eigeneAnsicht, gegenansicht, ...rest });
const GRUND: Felder = {
  format: "steuern-auskunft/1", vorhaben: "Verkauf (erfunden)", eingang: "2027-01-15", umsetzungAb: "2027-10-01", einbringung: false,
  antragsteller: [{ name: "Ada Test (erfunden)", art: "person" }], steuerarten: ["einkommensteuer"], gewerbesteuer: "nicht-betroffen", zeitraum: null,
  sachverhalt: ["Absatz eins.", "Absatz zwei."], interesse: ["Interesse."], rechtsproblem: ["Problem."], rechtsstandpunkt: ["Ansicht."], rechtsfragen: ["Erste?", "Zweite?"],
  gegenstandswert: wert(est("5000,00", "25000,00")), ausschluss,
};
const rechne = (rest: Felder = {}, heute = HEUTE): Auskunftsergebnis => berechneAuskunft(JSON.stringify({ ...GRUND, ...rest }), heute);
const gebuehr = (a: Auskunftsergebnis): number => (a.gebuehr.art === "wert" ? a.gebuehr.gebuehrCent : assert.fail("Zeitgebühr"));

const wissen = ladeWissen("auskunft", 2027);
const ausWert = (euro: number): number => wertgebuehr(Math.round(euro * 100), wissen).gebuehrCent / 100;

test("Gebühr: alle Stufen der amtlichen Tabelle ab 10.000 € (Anlage 2 zu § 34 GKG)", () => {
  // Abgeschrieben aus BGBl. 2025 I Nr. 109, S. 11, nicht gerechnet
  const tabelle: [number, number][] = [
    [10000, 283], [13000, 313.5], [16000, 344], [19000, 374.5], [22000, 405], [25000, 435.5], [30000, 476], [35000, 516.5], [40000, 557], [45000, 597.5], [50000, 638],
    [65000, 778], [80000, 918], [95000, 1058], [110000, 1198], [125000, 1338], [140000, 1478], [155000, 1618], [170000, 1758], [185000, 1898], [200000, 2038],
    [230000, 2248], [260000, 2458], [290000, 2668], [320000, 2878], [350000, 3088], [380000, 3298], [410000, 3508], [440000, 3718], [470000, 3928], [500000, 4138],
  ];
  for (const [i, [bis, betrag]] of tabelle.entries()) {
    assert.equal(ausWert(bis), betrag, `bis ${bis}`);
    // Ein Cent mehr ist schon die nächste Stufe.
    const naechste = tabelle[i + 1];
    if (naechste) assert.equal(ausWert(bis + 0.01), naechste[1], `über ${bis}`);
  }
});

test("Gebühr: Grenzen unten und oben", () => {
  assert.equal(ausWert(9999.99), 0); // § 89 Abs. 5 Satz 3 AO: weniger als 10.000 €
  assert.equal(ausWert(500000.01), 4348); // 4.138 + 210
  assert.equal(ausWert(550000), 4348);
  assert.equal(ausWert(550000.01), 4558); // 4.138 + 2 × 210
  // 30 Mio.: (30.000.000 - 500.000) / 50.000 = 590 Schritte, 590 × 210 = 123.900, + 4.138 = 128.038. So auch AEAO Nr. 4.2.4
  assert.equal(ausWert(30_000_000), 128038);
  assert.equal(ausWert(95_000_000), 128038);
});

test("Zeitgebühr: unter zwei Stunden keine, dann je angefangene halbe Stunde", () => {
  assert.equal(zeitgebuehr(119, wissen), 0);
  assert.equal(zeitgebuehr(120, wissen), 20000); // 4 × 50
  assert.equal(zeitgebuehr(121, wissen), 25000); // 5 × 50
  assert.equal(zeitgebuehr(150, wissen), 25000);
  const a = rechne({ gegenstandswert: { art: "nicht-bestimmbar", erlaeuterung: ["Die Folgen hängen von Kursen ab, die niemand kennt."] } });
  assert.equal(a.gegenstandswert, null);
  assert.deepEqual(a.gebuehr.art === "zeit" && a.gebuehr.beispiele.map((b) => b.gebuehrCent), [20000, 50000, 100000]);
  assert.match(a.brief ?? "", /nicht bestimmen und auch nicht schätzen[\s\S]*Kursen/);
});

test("Beispiel: Durchschnitt aus drei Jahren, Entscheidung am Sonntag", () => {
  const a = berechneAuskunft(JSON.stringify(beispielDatei("auskunft-2027.json")), HEUTE);
  // (11.400 + 13.300 + 15.200) / 3 = 13.300. Gebühr 313,50 bis 13.000 + 30,50 = 344
  assert.deepEqual([a.gegenstandswert?.summeCent, a.gegenstandswert?.jahre, a.gegenstandswert?.wertCent, gebuehr(a)], [3990000, 3, 1330000, 34400]);
  assert.equal(a.entscheidungBis, "2027-08-02"); // 01.08.2027 ist ein Sonntag
  assert.match(a.brief ?? "", /zur Umsatzsteuer für die Jahre 2028 bis 2030/);
  assert.match(a.brief ?? "", /39\.900,00 € in 3 Jahren, im Durchschnitt 13\.300,00 € je Jahr/);
});

test("Gegenstandswert: Unterschied, mehrere Steuern zusammen, unter der Grenze", () => {
  // 25.000 - 5.000 = 20.000: 283 + 4 × 30,50 (13, 16, 19, 22 Tausend) = 405
  assert.equal(gebuehr(rechne()), 40500);
  // 20.000 + 15.000 Gewerbesteuer = 35.000: 435,50 + 2 × 40,50 = 516,50
  const beide = rechne({ steuerarten: ["einkommensteuer", "gewerbesteuer"], gewerbesteuer: "betroffen", gegenstandswert: wert(est("5000,00", "25000,00"), { steuer: "gewerbesteuer", eigeneAnsicht: "0,00", gegenansicht: "15000,00" }) });
  assert.deepEqual([beide.gegenstandswert?.wertCent, gebuehr(beide)], [3500000, 51650]);
  assert.match(beide.brief ?? "", /zur Einkommensteuer und Gewerbesteuer\./);
  const klein = rechne({ gegenstandswert: wert(est("0,00", "9999,99")) });
  assert.equal(gebuehr(klein), 0);
  assert.match(klein.hinweise.join(), /erheblichen steuerlichen Auswirkungen/);
});

test("Entscheidung nach sechs Monaten: Monatsende, Wochenende, Feiertag, Jahreswechsel", () => {
  const bis = (eingang: string): string => rechne({ eingang, umsetzungAb: "2029-01-01" }).entscheidungBis;
  assert.equal(bis("2027-01-15"), "2027-07-15"); // Donnerstag
  assert.equal(bis("2026-08-31"), "2027-03-01"); // 31.02. gibt es nicht, 28.02.2027 ist ein Sonntag
  assert.equal(bis("2026-09-26"), "2027-03-30"); // 26.03.2027 Karfreitag, Wochenende, 29.03. Ostermontag
  assert.equal(bis("2027-07-01"), "2028-01-03"); // 01.01.2028 Neujahr und Samstag
});

test("Schritt vor der Entscheidung geplant: Warnung zuerst", () => {
  assert.match(rechne({ umsetzungAb: "2027-07-15" }).hinweise[0] ?? "", /keine Auskunft mehr/);
  assert.doesNotMatch(rechne({ umsetzungAb: "2027-07-16" }).hinweise.join(), /Plan mehr Zeit ein/);
});

test("Antrag: alle sieben Pflichtangaben, Texte wörtlich", () => {
  const brief = rechne().brief ?? "";
  for (const text of ["Antragsteller: Ada Test (erfunden)", "Absatz eins.\n\nAbsatz zwei.", "Interesse.", "Problem.", "Ansicht.", "Frage 1: Erste?\n\nFrage 2: Zweite?", "20.000,00 €", "bei keinem anderen Finanzamt", "der Wahrheit entsprechen"]) assert.ok(brief.includes(text), text);
  assert.doesNotMatch(brief, /gewerbesteuerliche|undefined|null/);
  assert.match(rechne({ gewerbesteuer: "ausgenommen" }).brief ?? "", /gewerbesteuerliche Beurteilung ist ausdrücklich nicht/);
});

test("Antrag einer GmbH: „wir“, aber nicht gemeinsam", () => {
  const brief = rechne({ antragsteller: [{ name: "Test GmbH (erfunden)", art: "gesellschaft" }] }).brief ?? "";
  assert.match(brief, /\[zuständiges Finanzamt\][\s\S]*Sitz oder Ort der Geschäftsleitung[\s\S]*wir beantragen eine[\s\S]*\[Unterschrift der Geschäftsführung\] Test GmbH/);
  assert.doesNotMatch(brief, /\b(ich|meiner|mir)\b/i);
});

test("Fehlende Texte: Gebühr ja, Vorlage nein", () => {
  const a = rechne({ rechtsstandpunkt: [], gegenstandswert: { ...wert(est("5000,00", "25000,00")), erlaeuterung: [] } });
  assert.equal(a.brief, null);
  assert.equal(a.fehlt.length, 2);
  assert.equal(gebuehr(a), 40500);
  bricht(() => rechne({ interesse: [""] }), /interesse/);
  bricht(() => rechne({ interesse: "Text" }), /Liste mit Texten/);
});

test("Einbringung: gemeinsamer Antrag mit einer übernehmenden Gesellschaft", () => {
  const ada = { name: "Ada Test (erfunden)", art: "person", rolle: "einbringend" };
  const holding = { name: "Test Holding GmbH (erfunden)", art: "gesellschaft", rolle: "uebernehmend" };
  const a = rechne({ einbringung: true, antragsteller: [ada, holding], empfangsbevollmaechtigt: "Ada Test (erfunden)" });
  assert.match(a.brief ?? "", /der übernehmenden Gesellschaft\][\s\S]*wir beantragen gemeinsam[\s\S]*Unser Rechtsstandpunkt[\s\S]*Wir versichern/);
  assert.doesNotMatch(a.brief ?? "", /\b(ich|meiner|mir)\b/i);
  assert.match(a.offeneRechtsfragen.join(), /gemeinsamen Antrag/);
  assert.match(rechne({ einbringung: true, antragsteller: [ada, holding] }).hinweise.join(), /empfangsbevollmaechtigt/);
  bricht(() => rechne({ einbringung: true, antragsteller: [ada] }), /alle Beteiligten/);
  bricht(() => rechne({ einbringung: true, antragsteller: [ada, holding, holding] }), /alle Beteiligten/);
  bricht(() => rechne({ antragsteller: [GRUND["antragsteller"], GRUND["antragsteller"]].flat() }), /genau einen/);
});

test("Abbruch: jede Ausschlussfrage, mit Grund", () => {
  for (const [frage, [text, grund]] of Object.entries(AUSKUNFT_AUSSCHLUESSE)) {
    assert.throws(() => rechne({ ausschluss: { ...ausschluss, [frage]: true } }), (f: Error) => f.message.includes(text) && f.message.includes(grund), frage);
    bricht(() => rechne({ ausschluss: { ...ausschluss, [frage]: undefined } }), new RegExp(frage));
  }
});

test("Abbruch: zu spät, falsche Jahre, unklare Beträge", () => {
  bricht(() => rechne({ umsetzungAb: "2027-01-15" }), /nicht nach „eingang“/);
  bricht(() => rechne({ eingang: "2025-12-31" }), /2025 wird nicht unterstützt/);
  bricht(() => rechne({ eingang: "2028-01-03", umsetzungAb: "2029-01-01" }), /2028 wird nicht unterstützt/);
  bricht(() => rechne({ gegenstandswert: wert(est("25000,00", "5000,00")) }), /vertauscht/);
  bricht(() => rechne({ gegenstandswert: wert(est("5000,00", "5000,00")) }), /auf beiden Wegen gleich/);
  bricht(() => rechne({ gewerbesteuer: "betroffen" }), /passen nicht zusammen/);
  bricht(() => rechne({ steuerarten: ["einkommensteuer", "gewerbesteuer"], gewerbesteuer: "ausgenommen" }), /passen nicht zusammen/);
  bricht(() => rechne({ steuerarten: ["solidaritaetszuschlag"] }), /Soli und Kirchensteuer/);
  bricht(() => rechne({ tippfehler: true }), /tippfehler/);
});

test("Geplanter Tag erreicht: keine Vorlage mehr", () => {
  assert.deepEqual([rechne({}, "2027-09-30").zuSpaet, rechne({}, "2027-10-01").zuSpaet], [false, true]);
  const a = rechne({}, "2027-10-01");
  assert.equal(a.brief, null);
  assert.match(a.fehlt.join(), /01\.10\.2027[\s\S]*ausgeschlossen/);
});

test("Mehrere Jahre: ein Loch oder ein doppeltes Jahr bricht ab, sonst wäre der Durchschnitt falsch", () => {
  const zeitraum = { von: 2027, bis: 2028 };
  const jahr = (j: number): Felder => est("0,00", "20000,00", { jahr: j });
  assert.equal(rechne({ zeitraum, gegenstandswert: wert(jahr(2027), jahr(2028)) }).gegenstandswert?.wertCent, 2000000);
  bricht(() => rechne({ zeitraum, gegenstandswert: wert(jahr(2027)) }), /Einkommensteuer 2028 fehlt/);
  bricht(() => rechne({ zeitraum, gegenstandswert: wert(jahr(2027), jahr(2027), jahr(2028)) }), /mehrmals/);
  bricht(() => rechne({ zeitraum, gegenstandswert: wert(jahr(2027), jahr(2028), jahr(2029)) }), /nicht im „zeitraum“/);
  bricht(() => rechne({ gegenstandswert: wert(jahr(2027)) }), /nur mit „zeitraum“/);
  bricht(() => rechne({ zeitraum: undefined }), /„zeitraum“ fehlt/);
});

test("Verweis aus Schenkung und Anteilstausch, nur vor dem Schritt", () => {
  const schenkung = JSON.stringify(beispielDatei("schenkung-2026.json"));
  assert.match(berechneSchenkung(schenkung, "2026-11-19").hinweise.join(), /pnpm steuern auskunft/);
  assert.doesNotMatch(berechneSchenkung(schenkung, "2026-11-20").hinweise.join(), /pnpm steuern auskunft/);
  const tausch = beispielDatei("anteilstausch-2026.json");
  const mit = (am: string): string => berechneAnteilstausch(JSON.stringify({ ...tausch, schritte: [{ art: "anderer-schritt", am, text: "Erfunden" }] }), "2027-06-01").hinweise.join();
  assert.match(mit("2027-09-01"), /Bei „vorher klären“: [\s\S]*pnpm steuern auskunft/);
  assert.doesNotMatch(mit("2027-05-03"), /pnpm steuern auskunft/);
});
