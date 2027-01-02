/** Buchungsstapel der Kanzlei lesen. Die Erwartungen sind von Hand gerechnet, alle Zahlen erfunden. Der Hin- und Rückweg nutzt die eigene Ausgabe. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import {
  type Datevlesung, type Stapelquelle, SteuernFehler, alsEingabe, ausBuechern, ausEuer, berechneBuecher, datevzuordnungVorlage, erstelleDatevstapel, leseBuchhaltung, leseDatevangaben, leseDatevzuordnung, leseJahresdateien, leseKanzleibuchungen, leseKanzleidateien,
} from "../src/index.ts";
import { plusTage } from "../src/gemeinsam/datum.ts";
import { SPALTEN } from "../src/datev/stapel.ts";

const lies = (name: string): string => readFileSync(resolve(import.meta.dirname, "../../../beispiel", name), "utf8");
const bricht = (fn: () => unknown, muster: RegExp): void => assert.throws(fn, (f) => f instanceof SteuernFehler && muster.test(f.message) || assert.fail(`Andere Meldung: ${String(f)}`));

type Felder = Record<number, string>;
const FELDER: Readonly<Record<number, number>> = { 7: 116, 8: 117, 9: 120, 10: 121, 11: 122, 12: 124, 13: 125 };
const kopf = (aendere: Felder = {}): string => {
  const k = ['"DTVF"', "700", "21", '"Buchungsstapel"', "13", "20260410090000000", "", '"RE"', '""', '""', "1001", "1", "20260101", "4", "20260101", "20261231", '"Test"', '""', "1", "0", "1", '"EUR"', "", '""', "", "", '"03"', "", "", '""', '""'];
  for (const [nr, wert] of Object.entries(aendere)) k[Number(nr) - 1] = wert;
  return k.join(";");
};
/** 1 Betrag, 2 S/H, 7 Konto, 8 Gegenkonto, 9 Schlüssel, 10 Tag, sonst nach Feldnummer */
const zeile = (f: Felder, anzahl = 125): string => Array.from({ length: anzahl }, (_, i) => f[i + 1] ?? (i === 9 ? "1503" : "")).join(";");
const datei = (saetze: readonly Felder[], kopfzeile: Felder = {}, version = 13): { name: string; text: string } => ({
  name: "stapel.csv", text: [kopf({ 5: String(version), ...kopfzeile }), SPALTEN.slice(0, FELDER[version]).join(";"), ...saetze.map((s) => zeile(s, FELDER[version]))].map((z) => `${z}\r\n`).join(""),
});
const s = (betrag: string, sh: string, konto: string, gegen: string, mehr: Felder = {}): Felder => ({ 1: betrag, 2: `"${sh}"`, 7: konto, 8: gegen, ...mehr });

const nie = (eigenes: string[] | null = null) => ({ steuer: "nie", eigenes });
const ZUORDNUNG = {
  format: "datevzuordnung/1", jahr: 2026, sachkontenlaenge: 4, fuer: "gmbh", vortragskonten: ["9000"], sammelkonten: { debitoren: "1400", kreditoren: "1600" },
  konten: {
    "0420": { steuer: "schluessel" }, "0800": nie(), "1200": nie(), "1400": nie(), "1600": nie(), "1571": nie(), "1576": nie(), "1771": nie(), "1776": nie(), "4650": { steuer: "schluessel" }, "4900": { steuer: "schluessel" }, "3123": { steuer: "andere" },
    "8300": { steuer: "automatik", satz: 7, steuerkonto: "1771" }, "8400": { steuer: "automatik", satz: 19, steuerkonto: "1776" },
  } as Record<string, object>,
  schluessel: {
    "8": { art: "steuer", satz: 7, steuerkonto: "1571", generalumkehr: false }, "9": { art: "steuer", satz: 19, steuerkonto: "1576", generalumkehr: false }, "29": { art: "steuer", satz: 19, steuerkonto: "1576", generalumkehr: true },
    "40": { art: "aufhebung", generalumkehr: false }, "94": { art: "andere", generalumkehr: false },
  } as Record<string, object>,
  saldenliste: null as object | null,
};
const werte = (saetze: readonly Felder[], z: object = {}, eigene: Stapelquelle | null = null): Datevlesung => leseKanzleibuchungen(leseKanzleidateien([datei(saetze)]), leseDatevzuordnung(JSON.stringify({ ...ZUORDNUNG, ...z })), eigene);
/** Konto: [Anfang, Soll, Haben, Saldo] */
const summen = (l: Datevlesung): Record<string, number[]> => Object.fromEntries(l.konten.map((k) => [k.konto, [k.anfangCent, k.sollCent, k.habenCent, k.saldoCent]]));

test("Steuer aus Automatikkonto und Schlüssel, Anfangswerte, Kundenkonto und Nullen am Anfang", () => {
  const l = werte([
    s("1000,00", "S", "1200", "9000", { 10: "101" }), s("1000,00", "H", "800", "9000", { 10: "0101" }),
    s("119,00", "S", "10001", "8400"), s("119,00", "S", "1200", "10001"),
    s("107,00", "S", "4650", "1200", { 9: '"8"' }), s("595,00", "H", "1200", "420", { 9: '"9"' }),
    s("50,00", "H", "8400", "1200", { 9: '"40"' }), s("23,80", "S", "1200", "4900"),
  ]);
  assert.deepEqual(l.unklar, []);
  assert.deepEqual(summen(l), {
    "0420": [0, 50000, 0, 50000], "0800": [-100000, 0, 0, -100000], "1200": [100000, 11900 + 5000 + 2380, 10700 + 59500, 100000 - 50920], "10001": [0, 11900, 11900, 0],
    "1571": [0, 700, 0, 700], "1576": [0, 9500, 0, 9500], "1776": [0, 0, 1900, -1900], "4650": [0, 10000, 0, 10000], "4900": [0, 0, 2380, -2380], "8400": [0, 0, 15000, -15000], "9000": [0, 0, 0, 0],
  });
});

test("Steuer auf den Cent: 0,03 € haben keine, 0,04 € einen Cent", () => {
  // 3 * 19 / 119 = 0,48 und 4 * 19 / 119 = 0,64; bei 7 %: 7 * 7 / 107 = 0,46 und 8 * 7 / 107 = 0,52
  assert.deepEqual(summen(werte([s("0,03", "S", "1200", "8400")])), { "1200": [0, 3, 0, 3], "8400": [0, 0, 3, -3] });
  assert.deepEqual(summen(werte([s("0,04", "S", "1200", "8400")])), { "1200": [0, 4, 0, 4], "1776": [0, 0, 1, -1], "8400": [0, 0, 3, -3] });
  assert.deepEqual(summen(werte([s("0,07", "S", "1200", "8300")])), { "1200": [0, 7, 0, 7], "8300": [0, 0, 7, -7] });
  assert.deepEqual(summen(werte([s("0,08", "S", "1200", "8300")])), { "1200": [0, 8, 0, 8], "1771": [0, 0, 1, -1], "8300": [0, 0, 7, -7] });
});

test("Generalumkehr und Storno: gleicher Saldo, nur die Umkehr nimmt die Summen zurück", () => {
  const original = s("119,00", "S", "10001", "8400");
  const umkehr = { "1776": [0, 0, 0, 0], "8400": [0, 0, 0, 0], "10001": [0, 0, 0, 0] };
  assert.deepEqual(summen(werte([original, s("119,00", "H", "10001", "8400", { 118: '"1"' })])), umkehr);
  assert.deepEqual(summen(werte([original, s("119,00", "H", "10001", "8400", { 118: '"G"' })])), umkehr);
  assert.deepEqual(summen(werte([original, s("119,00", "H", "10001", "8400", { 118: '"0"' })])), { "1776": [0, 1900, 1900, 0], "8400": [0, 10000, 10000, 0], "10001": [0, 11900, 11900, 0] });
  // Umkehr im Schlüssel statt in Feld 118, auch beides zusammen ist nur eine Umkehr
  const kauf = s("119,00", "S", "4900", "1200", { 9: '"9"' });
  for (const mehr of [{}, { 118: '"1"' }]) assert.deepEqual(summen(werte([kauf, s("119,00", "H", "4900", "1200", { 9: '"29"', ...mehr })])), { "1200": [0, 0, 0, 0], "1576": [0, 0, 0, 0], "4900": [0, 0, 0, 0] });
});

test("Fremde Währung zählt mit dem Eurobetrag", () => {
  assert.deepEqual(summen(werte([s("120,00", "S", "4900", "1200", { 3: '"CHF"', 4: "0,980000", 5: "122,45", 6: '"EUR"' })])), { "1200": [0, 0, 12245, -12245], "4900": [0, 12245, 0, 12245] });
});

test("Unklare Buchungen stehen einzeln da und in keiner Summe", () => {
  const faelle: [Felder, RegExp][] = [
    [s("64083", "S", "4900", "1200"), /ohne Nachkommastellen/], [s("0,00", "S", "4900", "1200"), /ungültig/], [s("-5,00", "S", "4900", "1200"), /ungültig/], [s("1.000,00", "S", "4900", "1200"), /ungültig/], [s("5,0", "S", "4900", "1200"), /ungültig/],
    [s("5,00", "X", "4900", "1200"), /statt S oder H/], [{ ...s("5,00", "", "4900", "1200") }, /statt S oder H/],
    [s("5,00", "S", "4900", "1200", { 3: '"USD"' }), /kein Gegenwert in Euro/], [s("5,00", "S", "4900", "1200", { 3: '"USD"', 5: "4,50", 6: '"CHF"' }), /kein Gegenwert/],
    [s("5,00", "S", "4900", "1200", { 10: "3002" }), /gibt es nicht/], [s("5,00", "S", "4900", "1200", { 10: "2902" }), /gibt es nicht/], [s("5,00", "S", "4900", "1200", { 10: "" }), /gibt es nicht/],
    [s("5,00", "S", "4900", "123456"), /Gegenkonto „123456“/], [s("5,00", "S", "", "1200"), /Konto „“/], [s("5,00", "S", "1200", "1200"), /sind gleich/],
    [s("5,00", "S", "4900", "1200", { 13: "0,10" }), /Skonto/], [s("5,00", "S", "4900", "1200", { 41: "20,00" }), /EU-Landes/], [s("5,00", "S", "4900", "1200", { 124: "20,00" }), /EU-Landes/],
    [s("5,00", "S", "4900", "1200", { 42: '"I"' }), /Versteuerung/], [s("5,00", "S", "4900", "1200", { 43: "7" }), /13b/], [s("5,00", "S", "4900", "1200", { 45: "1" }), /Schlüssel 49/], [s("5,00", "S", "4900", "1200", { 96: '"AA"' }), /Anzahlung/],
    [s("5,00", "S", "4900", "1200", { 118: '"2"' }), /Generalumkehr „2“/], [s("5,00", "S", "4900", "1200", { 119: "19,00" }), /Steuersatz 19,00 % in Feld 119/], [s("5,00", "S", "1200", "8400", { 119: "16,00" }), /nach der Zuordnung 19 %/],
    [s("5,00", "S", "8400", "8300"), /Beide Konten/], [s("5,00", "S", "1200", "8400", { 9: '"9"' }), /auf dem Automatikkonto 8400/], [s("5,00", "S", "1200", "1400", { 9: '"9"' }), /keines der beiden/], [s("5,00", "S", "4900", "4650", { 9: '"9"' }), /beide Konten können/],
    [s("5,00", "S", "4900", "1200", { 9: '"94"' }), /Schlüssel 94 geht hier nicht/], [s("5,00", "S", "3123", "1200"), /Konto 3123 hat eine Steuerfunktion/], [s("5,00", "S", "8400", "9000"), /Anfangswert auf einem Konto/],
  ];
  const l = werte([s("10,00", "S", "4900", "1200"), ...faelle.map(([f]) => f)]);
  assert.equal(l.unklar.length, faelle.length);
  faelle.forEach(([, muster], i) => assert.match(l.unklar[i]?.gruende.join("; ") ?? "", muster));
  assert.equal(l.unklar[0]?.zeile, 4);
  assert.deepEqual(summen(l), { "1200": [0, 0, 1000, -1000], "4900": [0, 1000, 0, 1000] });
  // Passt der Steuersatz in Feld 119, ist die Buchung klar.
  assert.deepEqual(werte([s("119,00", "S", "1200", "8400", { 119: "19,00" })]).unklar, []);
});

test("29. Februar gilt nur im Schaltjahr, und der Tag muss im Stapel liegen", () => {
  const lese = (jahr: number, tag: string, k: Felder = {}) => leseKanzleibuchungen(leseKanzleidateien([datei([s("5,00", "S", "4900", "1200", { 10: tag })], { 13: `${jahr}0101`, 15: `${jahr}0101`, 16: `${jahr}1231`, ...k })]), leseDatevzuordnung(JSON.stringify({ ...ZUORDNUNG, jahr })), null);
  assert.equal(lese(2024, "2902").unklar.length, 0);
  assert.equal(lese(2025, "2902").unklar.length, 1);
  assert.equal(lese(2026, "3103", { 16: "20260331" }).unklar.length, 0);
  assert.match(lese(2026, "104", { 16: "20260331" }).unklar[0]?.gruende[0] ?? "", /außerhalb des Stapels/);
});

test("Ohne Antwort der Kanzlei gibt es kein Ergebnis, alle Fragen kommen auf einmal", () => {
  const saetze = [s("5,00", "S", "4711", "1200", { 9: '"77"' }), s("5,00", "S", "4712", "1200")];
  assert.throws(() => werte(saetze, { vortragskonten: null }), (f: Error) => /„vortragskonten“/.test(f.message) && /„steuer“ bei 4711, 4712/.test(f.message) && /„schluessel“ 77/.test(f.message));
  bricht(() => werte([s("5,00", "S", "4900", "1200", { 9: '"9"' })], { schluessel: { "9": { art: "steuer", satz: 19, steuerkonto: "1576", generalumkehr: null } } }), /„schluessel“ 9/);
});

test("Die Vorlage nennt alle Konten und Schlüssel, und beantwortet nichts", () => {
  const d = leseKanzleidateien([datei([s("5,00", "S", "420", "10001", { 9: '"9"' }), s("5,00", "S", "1200", "8400", { 9: '"40"' })]), { name: "namen.csv", text: `${kopf({ 3: "20", 4: '"Kontenbeschriftungen"', 5: "3" })}\nKonto;Kontenbeschriftung;Sprach-ID;Kontenbeschriftung lang\n420;"Büro; ""neu""";"de-DE";""\n` }]);
  const v = JSON.parse(datevzuordnungVorlage(d.stapel, d.namen, null));
  assert.deepEqual(Object.keys(v.konten).sort(), ["0420", "1200", "8400"]);
  assert.equal(v.konten["0420"].name, 'Büro; "neu"');
  assert.ok(Object.values(v.konten).every((k: any) => k.steuer === null && k.eigenes === null));
  assert.deepEqual(v.schluessel, { "9": { art: null, satz: null, steuerkonto: null, generalumkehr: null }, "40": { art: "aufhebung", generalumkehr: false } });
  assert.deepEqual(v.sammelkonten, { debitoren: null, kreditoren: null });
  assert.equal(leseDatevzuordnung(JSON.stringify(v)).vortragskonten, null);
});

test("Zuordnung: Fehler brechen ab", () => {
  const mit = (z: object) => () => leseDatevzuordnung(JSON.stringify({ ...ZUORDNUNG, ...z }));
  bricht(mit({ konten: { "8400": { steuer: "automatik" } } }), /„satz“ fehlt[\s\S]*„steuerkonto“ fehlt/);
  bricht(mit({ konten: { "8400": { steuer: "automatik", satz: 19, steuerkonto: "1799" } } }), /Steuerkonto 1799 fehlt unter „konten“/);
  bricht(mit({ konten: { ...ZUORDNUNG.konten, "1776": { steuer: "automatik", satz: 19, steuerkonto: "1771" } } }), /Steuerkonto 1776 nimmt Steuer auf/);
  bricht(mit({ konten: { ...ZUORDNUNG.konten, "420": nie() } }), /kein Konto mit 4 Ziffern/);
  bricht(mit({ konten: { ...ZUORDNUNG.konten, "1200": { steuer: "nie", satz: 19 } } }), /nur, wenn hier Steuer/);
  bricht(mit({ vortragskonten: ["8400"] }), /kann keine Steuer enthalten/);
  bricht(mit({ steuerschluessel: {} }), /gibt es hier nicht/);
  bricht(() => werte([s("5,00", "S", "4900", "1200")], { jahr: 2025 }), /gilt für 2025/);
});

test("Die Datei muss so aufgebaut sein wie beschrieben", () => {
  const ok = [s("5,00", "S", "4900", "1200")];
  const lese = (d: { name: string; text: string }) => () => leseKanzleidateien([d]);
  const mit = (k: Felder) => lese(datei(ok, k));
  bricht(lese({ name: "x", text: "Konto;Soll;Haben\n" }), /keine Datei im DATEV-Format/);
  bricht(mit({ 1: "EXTF" }), /Tabellenkalkulation/);
  bricht(mit({ 2: "510" }), /Version 510/);
  bricht(mit({ 5: "6" }), /Formatversion 6\. Lesen geht für 7 bis 13/);
  bricht(mit({ 5: "14" }), /Formatversion 14/);
  bricht(mit({ 5: "12" }), /hat 124 Felder[\s\S]*125/);
  bricht(mit({ 3: "16" }), /Debitoren und Kreditoren/);
  bricht(mit({ 3: "65" }), /Wiederkehrende Buchungen/);
  bricht(mit({ 3: "99" }), /Kategorie 99/);
  bricht(mit({ 13: "20260701", 15: "20260701", 16: "20270630" }), /Es muss am 31\. Dezember enden/);
  bricht(mit({ 13: "20200101", 15: "20200101", 16: "20201231" }), /2020 geht nicht/);
  bricht(mit({ 16: "20270131" }), /passt nicht zum Wirtschaftsjahr/);
  bricht(mit({ 20: "50" }), /nur für einen Zweck/);
  bricht(mit({ 22: '"CHF"' }), /in CHF geführt/);
  bricht(mit({ 14: "9" }), /Länge der Sachkonten/);
  const gut = datei(ok).text;
  bricht(lese({ name: "x", text: gut.replace('"S"', '"S') }), /Anführungszeichen passen nicht/);
  bricht(lese({ name: "x", text: gut.replace(/;\r\n$/, "\r\n") }), /124 Felder statt 125/);
  bricht(lese({ name: "x", text: gut.replace('"S"', '"S\u0081"') }), /Steuerzeichen/);
  bricht(lese({ name: "x", text: gut.replace("Generalumkehr (GU)", "Stück").replace("Generalumkehr", "Stück") }), /Feld 118 heißt „Stück/);
  bricht(lese(datei([])), /keine Buchungen/);
  bricht(() => leseKanzleidateien([datei(ok), datei(ok)]), /denselben Inhalt/);
  bricht(() => leseKanzleidateien([datei(ok), datei(ok, { 12: "2" })]), /verschiedenen Mandanten/);
  bricht(() => leseKanzleidateien([datei(ok), datei(ok, { 13: "20250101", 15: "20250101", 16: "20251231" })]), /Bitte jedes Jahr einzeln/);
  assert.match(leseKanzleidateien([datei(ok), datei(ok, { 15: "20260601" })]).ueberschneidungen.join(), /überschneiden sich/);
  assert.deepEqual(leseKanzleidateien([datei(ok, { 16: "20260531" }), datei(ok, { 15: "20260601" })]).ueberschneidungen, []);
  bricht(() => leseKanzleidateien([datei(ok), datei(ok, { 13: "20260415", 15: "20260415" })]), /an verschiedenen Tagen/);
});

test("Formatversionen 7 bis 13 ergeben dieselben Summen", () => {
  for (const version of Object.keys(FELDER).map(Number)) {
    const l = leseKanzleibuchungen(leseKanzleidateien([datei([s("119,00", "S", "1200", "8400")], {}, version)]), leseDatevzuordnung(JSON.stringify(ZUORDNUNG)), null);
    assert.deepEqual(summen(l), { "1200": [0, 11900, 0, 11900], "1776": [0, 0, 1900, -1900], "8400": [0, 0, 10000, -10000] }, `Version ${version}`);
  }
});

test("Saldenliste: Sammelkonto fasst Kunden zusammen, jede Abweichung steht da", () => {
  const saetze = [s("119,00", "S", "10001", "8400"), s("238,00", "S", "20002", "8400"), s("59,50", "H", "70001", "4900", { 9: '"9"' })];
  const liste = (konten: object, bis = "2026-12-31") => ({ saldenliste: { bis, quelle: "erfunden", konten } });
  const passt = { "1400": { saldo: "357,00", soll: "357,00", haben: "0,00", anfang: "0,00" }, "1600": { saldo: "-59,50" }, "1576": { saldo: "9,50" }, "1776": { saldo: "-57,00" }, "4900": { saldo: "50,00" }, "8400": { saldo: "-300,00" } };
  assert.deepEqual(werte(saetze, liste(passt)).abweichungen, []);
  assert.deepEqual(werte(saetze, liste({ ...passt, "20002": { saldo: "238,00" } })).abweichungen, []);
  const { "1600": _, ...ohne } = passt;
  assert.deepEqual(werte(saetze, liste({ ...ohne, "1400": { saldo: "357,01", haben: "1,00" }, "1000": { name: "Kasse", saldo: "5,00" } })).abweichungen, [
    { konto: "1000", name: "Kasse", was: "Saldo", stapelCent: 0, listeCent: 500 }, { konto: "1400", name: "", was: "Saldo", stapelCent: 35700, listeCent: 35701 }, { konto: "1400", name: "", was: "Haben", stapelCent: 0, listeCent: 100 },
    { konto: "70001", name: "", was: "Saldo", stapelCent: -5950, listeCent: 0 },
  ]);
  bricht(() => werte(saetze, liste(passt, "2026-11-30")), /gilt bis 30\.11\.2026, die Stapel bis 31\.12\.2026/);
});

const ERZEUGT = { erzeugt: "20270102123456789", vorlaeufig: [] };
/** Eigene Ausgabe samt Zuordnung: jedes eigene Konto bekommt ein Konto der Kanzlei, jedes dritte mit Automatik */
function hin(q: Stapelquelle, wahl: { abschluss: boolean }[] = [{ abschluss: false }]) {
  const nummer = (i: number): string => String(4001 + i);
  const angaben = leseDatevangaben(JSON.stringify({ format: "datevangaben/1", beraternummer: 1001, mandantennummer: 1, kontenrahmen: "anderer", sachkontenlaenge: 4, konten: Object.fromEntries(q.konten.map((k, i) => [k.konto, { konto: nummer(i), automatik: i % 3 === 0 }])) }), q.jahr);
  const dateien = wahl.map(({ abschluss }, i) => ({ name: `${i}.csv`, text: Buffer.from(erstelleDatevstapel(q, angaben, { von: `${q.jahr}-01-01`, bis: `${q.jahr}-12-31`, bezeichnung: String(q.jahr), abschluss }, ERZEUGT).inhalt).toString("latin1") }));
  const zuordnung = {
    format: "datevzuordnung/1", jahr: q.jahr, sachkontenlaenge: 4, fuer: q.art, vortragskonten: ["9000"], schluessel: { "40": { art: "aufhebung", generalumkehr: false } }, saldenliste: null as object | null,
    konten: { "1776": nie([]), ...Object.fromEntries(q.konten.map((k, i) => [nummer(i), { ...(i % 3 === 0 ? { steuer: "automatik", satz: 19, steuerkonto: "1776" } : { steuer: "schluessel" }), eigenes: [k.konto] }])) },
  };
  return { dateien, zuordnung, nummer };
}

test("Hin und zurück: Die eigene Ausgabe ergibt dieselben Summen, auch mit Zufallsdaten", () => {
  let x = 20260238;
  const zufall = (n: number): number => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return Math.floor((x / 2 ** 32) * n); };
  const texte = ['Müller; "Söhne" GmbH', "=1+1", "Kauf – 5 €", "", "Łódź", 'a"b'];
  for (let lauf = 0; lauf < 150; lauf++) {
    const konten = Array.from({ length: 2 + zufall(9) }, (_, i) => ({ konto: `k${i}`, name: `Konto ${i}`, sollCent: 0, habenCent: 0 }));
    const saetze = Array.from({ length: 1 + zufall(40) }, (_, i) => {
      const a = zufall(konten.length);
      const b = (a + 1 + zufall(konten.length - 1)) % konten.length;
      const [soll, haben] = [konten[a], konten[b]];
      const betragCent = 1 + zufall(lauf % 5 === 0 ? 99_999_999 : 50_000);
      if (!soll || !haben) throw new Error("Konto fehlt");
      soll.sollCent += betragCent;
      haben.habenCent += betragCent;
      return { datum: `2026-${String(1 + zufall(12)).padStart(2, "0")}-${String(1 + zufall(28)).padStart(2, "0")}`, soll: soll.konto, haben: haben.konto, betragCent, text: texte[zufall(texte.length)] ?? "", id: zufall(4) === 0 ? "" : `b${i % 17}`, beleg: null, abschluss: false };
    });
    const q: Stapelquelle = { art: "gmbh", jahr: 2026, firma: "Zufall GmbH", stand: "2026-12-31", zwischenstand: false, konten, saetze, fehlt: [], selbstGeschuldet: [], hinweise: [], offen: [] };
    const { dateien, zuordnung, nummer } = hin(q);
    const l = leseKanzleibuchungen(leseKanzleidateien(dateien), leseDatevzuordnung(JSON.stringify(zuordnung)), q);
    assert.deepEqual(l.unklar, []);
    assert.deepEqual(summen(l), Object.fromEntries(konten.flatMap((k, i) => (k.sollCent || k.habenCent ? [[nummer(i), [0, k.sollCent, k.habenCent, k.sollCent - k.habenCent]]] : []))), `Lauf ${lauf}`);
    assert.equal(l.vergleich?.gleich, saetze.length);
    assert.deepEqual([l.vergleich?.fehltEigene, l.vergleich?.fehltKanzlei, l.vergleich?.anders, l.vergleich?.andererTag], [[], [], [], []]);
    assert.ok(l.vergleich?.gruppen.every((g) => g.kanzleiCent === g.eigeneCent));
  }
});

test("GmbH: Hin und zurück mit Abschluss, Saldenliste und Anfangswerten", () => {
  const d = leseJahresdateien([lies("gmbh-2026.json"), lies("gmbh-abschluss-2026.json")], { laufend: false });
  const b = berechneBuecher(d, { stand: null });
  const q = ausBuechern(b, d);
  const { dateien, zuordnung, nummer } = hin(q, [{ abschluss: false }, { abschluss: true }]);
  const an = new Map(q.konten.map((k, i) => [k.konto, nummer(i)]));
  // Die Anfangswerte stehen nicht in unserem Stapel, die Kanzlei hätte sie. Jedes Konto der Saldenliste bekommt hier ein Konto.
  const kanzleikonto = (konto: string): string => an.get(konto) ?? [...an].find(([k]) => k.startsWith(`${konto}-`))?.[1] ?? "";
  const mitAnfang = b.konten.filter((k) => k.anfangCent !== 0);
  mitAnfang.filter((k) => kanzleikonto(k.konto) === "").forEach((k, i) => {
    an.set(k.konto, String(7001 + i));
    Object.assign(zuordnung.konten, { [String(7001 + i)]: nie([k.konto]) });
  });
  const vortrag = { ...datei(mitAnfang.map((k) => s(alsEingabe(Math.abs(k.anfangCent)), k.anfangCent > 0 ? "S" : "H", kanzleikonto(k.konto), "9000", { 10: "0101", ...(Object.keys(zuordnung.konten).includes(kanzleikonto(k.konto)) ? { 9: '"40"' } : {}) })), { 16: "20260131" }), name: "vortrag.csv" };
  const ende = new Map<string, number>();
  for (const k of q.konten) ende.set(kanzleikonto(k.konto), k.sollCent - k.habenCent);
  for (const k of mitAnfang) ende.set(kanzleikonto(k.konto), (ende.get(kanzleikonto(k.konto)) ?? 0) + k.anfangCent);
  const salden = { bis: "2026-12-31", quelle: "erfunden", konten: Object.fromEntries([...ende].map(([k, cent]) => [k, { saldo: alsEingabe(cent) }])) };
  const lese = (mehr: object = {}) => leseKanzleibuchungen(leseKanzleidateien([vortrag, ...dateien]), leseDatevzuordnung(JSON.stringify({ ...zuordnung, saldenliste: salden, ...mehr })), null);
  const l = lese();
  assert.deepEqual([l.unklar, l.abweichungen, l.anfangswerteFehlen], [[], [], []]);
  const jeZiel: Record<string, number> = {};
  for (const k of l.anfangswerte?.konten ?? []) jeZiel[k.ziel] = (jeZiel[k.ziel] ?? 0) + (k.seite === "aktiva" ? k.betragCent : -k.betragCent);
  // Gegen den eigenen Abschluss: jeder Endbestand der Bilanz und das Ergebnis der GuV
  const bilanz = b.konten.filter((k) => (k.art === "aktiv" || k.art === "passiv") && k.endeCent !== 0);
  for (const [ziel, cent] of Object.entries(jeZiel)) if (cent === 0) delete jeZiel[ziel];
  assert.deepEqual(jeZiel, Object.fromEntries(bilanz.map((k) => [k.konto, k.endeCent])));
  assert.equal(l.anfangswerte?.ergebnisCent, b.ergebnisCent);

  assert.match(lese({ saldenliste: null }).anfangswerteFehlen.join(), /Saldenliste der Kanzlei fehlt/);
  const [erstes = ""] = Object.keys(salden.konten);
  assert.match(lese({ saldenliste: { ...salden, konten: { ...salden.konten, [erstes]: { saldo: "0,01" } } } }).anfangswerteFehlen.join(), /passen nicht zur Saldenliste/);
  assert.match(leseKanzleibuchungen(leseKanzleidateien([vortrag]), leseDatevzuordnung(JSON.stringify(zuordnung)), null).anfangswerteFehlen.join(), /decken 2026 nicht ganz ab/);
});

test("Beispiel: fehlende, andere und verschobene Buchungen, von Hand nachgerechnet", () => {
  const q = ausEuer(leseBuchhaltung(lies("atelier-2026.json")).buchhaltung);
  const d = { name: "kanzlei.csv", text: lies("datev/kanzlei-2026-q1.csv").replace(/^\uFEFF/, "") };
  const l = leseKanzleibuchungen(leseKanzleidateien([d]), leseDatevzuordnung(lies("datev/zuordnung-2026.json")), q);
  // 4.700 € brutto: 750,42 € Steuer. 892,50 € und 725,90 €: 142,50 € und 115,90 € Vorsteuer.
  assert.deepEqual(summen(l), {
    "1200": [0, 577100, 166340, 410760], "1576": [0, 25840, 0, 25840], "1776": [0, 0, 92142, -92142], "3100": [0, 61000, 0, 61000], "4210": [0, 75000, 0, 75000], "4910": [0, 4500, 0, 4500], "8400": [0, 0, 484958, -484958],
  });
  assert.equal(l.unklar.length, 1);
  assert.deepEqual(l.abweichungen?.map((a) => [a.konto, a.stapelCent - a.listeCent]), [["1200", -11662], ["1400", 11900], ["1776", -38], ["8736", -200]]);
  const v = l.vergleich;
  assert.ok(v);
  assert.equal(v.gleich, 2);
  assert.deepEqual([v.fehltEigene.map((b) => b.beleg), v.fehltKanzlei.map((b) => b.beleg), v.anders.map((p) => p.eigene.beleg), v.andererTag.map((p) => [p.kanzlei.datum, p.eigene.datum])], [["P-7"], ["a01"], ["e08"], [["2026-03-03", "2026-03-02"]]]);
  // Ein falscher Name fällt doppelt auf: als Hinweis und als Summe ohne Gegenstück
  const falsch = leseKanzleibuchungen(leseKanzleidateien([d]), leseDatevzuordnung(lies("datev/zuordnung-2026.json").replace('"geld"', '"gelt"')), q).vergleich;
  assert.match(falsch?.hinweise.join() ?? "", /kommen in deiner Datei nicht vor: gelt\./);
  assert.ok(falsch?.gleich === 0 && falsch.gruppen.some((g) => g.kanzlei.length === 0 && g.eigene[0] === "geld"));
  bricht(() => leseKanzleibuchungen(leseKanzleidateien([d]), leseDatevzuordnung(lies("datev/zuordnung-2026.json").replace('["miete"]', "null")), q), /„eigenes“ ist offen bei: 4210/);
  bricht(() => leseKanzleibuchungen(leseKanzleidateien([d]), leseDatevzuordnung(lies("datev/zuordnung-2026.json").replace('"fuer": "euer"', '"fuer": "gmbh"')), q), /deine Datei ist „euer“/);
});

/** Miete vom Bankkonto: eigene Bücher nur mit diesen Tagen, Betrag in Cent */
const mieten = (tage: readonly string[], betragCent = 50000): Stapelquelle => ({
  art: "gmbh", jahr: 2026, firma: "Test GmbH", stand: "2026-12-31", zwischenstand: false, fehlt: [], selbstGeschuldet: [], hinweise: [], offen: [],
  konten: [{ konto: "bank", name: "Bank", sollCent: 0, habenCent: betragCent * tage.length }, { konto: "miete", name: "Miete", sollCent: betragCent * tage.length, habenCent: 0 }],
  saetze: tage.map((datum, i) => ({ datum, soll: "miete", haben: "bank", betragCent, text: "Miete", id: `m${i}`, beleg: null, abschluss: false })),
});
const MIETKONTEN = { konten: { "1200": nie(["bank"]), "4900": nie(["miete"]) }, schluessel: {} };
const kurzTag = (t: string): string => `${t.slice(8)}${t.slice(5, 7)}`;
const vergleicheMieten = (kanzlei: readonly string[], eigene: readonly string[]) => {
  const v = werte(kanzlei.map((t) => s("500,00", "S", "4900", "1200", { 10: kurzTag(t) })), MIETKONTEN, mieten(eigene)).vergleich;
  assert.ok(v);
  return { v, fehltEigene: v.fehltEigene.map((b) => b.datum), fehltKanzlei: v.fehltKanzlei.map((b) => b.datum), paare: v.andererTag.map((p) => [p.kanzlei.datum, p.eigene.datum]) };
};

test("Dieselbe Miete in einem anderen Monat gilt nicht als verschoben", () => {
  const { v, fehltEigene, fehltKanzlei } = vergleicheMieten(["2026-01-01", "2026-03-01"], ["2026-01-01", "2026-05-01"]);
  assert.deepEqual([v.gleich, v.andererTag.length, fehltEigene, fehltKanzlei], [1, 0, ["2026-03-01"], ["2026-05-01"]]);
});

test("Miete am 3. und am 1.: Genannt wird der Monat, der fehlt", () => {
  const monate = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
  for (const fehlt of ["2026-01", "2026-06", "2026-12"]) {
    const rest = monate.filter((m) => m !== fehlt);
    const paare = rest.map((m) => [`${m}-03`, `${m}-01`]);
    const beiDir = vergleicheMieten(monate.map((m) => `${m}-03`), rest.map((m) => `${m}-01`));
    assert.deepEqual([beiDir.fehltEigene, beiDir.fehltKanzlei, beiDir.paare], [[`${fehlt}-03`], [], paare]);
    const beiKanzlei = vergleicheMieten(rest.map((m) => `${m}-03`), monate.map((m) => `${m}-01`));
    assert.deepEqual([beiKanzlei.fehltEigene, beiKanzlei.fehltKanzlei, beiKanzlei.paare], [[], [`${fehlt}-01`], paare]);
  }
  // Juni fehlt bei dir, Juli bei der Kanzlei: 28 Tage auseinander, aber nicht dieselbe Miete
  const beide = vergleicheMieten(monate.filter((m) => m !== "2026-07").map((m) => `${m}-03`), monate.filter((m) => m !== "2026-06").map((m) => `${m}-01`));
  assert.deepEqual([beide.fehltEigene, beide.fehltKanzlei, beide.paare.length], [["2026-06-03"], ["2026-07-01"], 10]);
});

test("Dichte Folgen mit Zufallsdaten: Was fehlt, steht immer da", () => {
  let x = 248;
  const zufall = (n: number): number => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return Math.floor((x / 2 ** 32) * n); };
  // Versatz höchstens so groß, dass er unter dem halben Abstand bleibt. Darüber ist es aus den Daten nicht entscheidbar.
  for (const [abstand, versatz] of [[5, 2], [7, 3], [14, 6], [30, 6]] as const) for (let lauf = 0; lauf < 40; lauf++) {
    const fest = 1 + zufall(versatz);
    const tage = Array.from({ length: 11 }, (_, i) => [plusTage("2026-01-02", i * abstand + fest), plusTage("2026-01-02", i * abstand)] as const);
    const a = zufall(11);
    const b = (a + zufall(11)) % 11;
    const { fehltEigene, fehltKanzlei } = vergleicheMieten(tage.filter((_, i) => i !== b || a === b).map(([k]) => k), tage.filter((_, i) => i !== a).map(([, e]) => e));
    assert.deepEqual([fehltEigene, fehltKanzlei], [[tage[a]?.[0]], a === b ? [] : [tage[b]?.[1]]], `alle ${abstand} Tage, ${fest} versetzt, Lauf ${lauf}`);
  }
  const woche = vergleicheMieten(["2026-01-05", "2026-01-12", "2026-01-19"], ["2026-01-05", "2026-01-19"]);
  assert.match(woche.v.hinweise.join(), /Vergleich dort alle Tage/);
  assert.doesNotMatch(vergleicheMieten(["2026-01-05", "2026-02-05"], ["2026-01-05"]).v.hinweise.join(), /alle Tage/);
});

test("Zwei gleiche Beträge nah beieinander: Der Hinweis steht da, auch wenn die übrigen weit auseinander liegen", () => {
  // 01.04. bei dir kann zum 02.04. oder zum 04.04. der Kanzlei gehören. Genannt wird der 04.04.
  const kanzlei = ["2026-01-06", "2026-02-04", "2026-04-02", "2026-04-04", "2026-05-11", "2026-08-30"];
  const eigene = ["2026-01-06", "2026-02-02", "2026-04-01", "2026-05-11", "2026-08-27"];
  const tanken = vergleicheMieten(kanzlei, eigene);
  assert.deepEqual([tanken.fehltEigene, tanken.fehltKanzlei], [["2026-04-04"], []]);
  assert.match(tanken.v.hinweise.join(), /Vergleich dort alle Tage/);
  const umgekehrt = vergleicheMieten(eigene, kanzlei);
  assert.deepEqual([umgekehrt.fehltEigene, umgekehrt.fehltKanzlei], [[], ["2026-04-04"]]);
  assert.match(umgekehrt.v.hinweise.join(), /Vergleich dort alle Tage/);
  // Miete am 3. und am 1., Januar fehlt bei dir: Die nächste gleiche Miete ist 29 Tage entfernt
  const monate = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
  const miete = vergleicheMieten(monate.map((m) => `${m}-03`), monate.slice(1).map((m) => `${m}-01`));
  assert.deepEqual(miete.fehltEigene, ["2026-01-03"]);
  assert.doesNotMatch(miete.v.hinweise.join(), /alle Tage/);
});

test("Geänderte Buchung ohne gleichen Beleg: nur, wenn sie am Tag eindeutig ist", () => {
  const z = { ...ZUORDNUNG, konten: { ...ZUORDNUNG.konten, "1200": nie(["bank"]), "1576": nie(["vorsteuer"]), "4900": { steuer: "schluessel", eigenes: ["miete"] }, "4650": { steuer: "schluessel", eigenes: [] } } };
  const q = (saetze: [string, string, number, string][]): Stapelquelle => ({ ...mieten([]), konten: [...mieten([]).konten, { konto: "vorsteuer", name: "Vorsteuer", sollCent: 0, habenCent: 0 }], saetze: saetze.map(([datum, soll, betragCent, id]) => ({ datum, soll, haben: "bank", betragCent, text: "", id, beleg: null, abschluss: false })) });
  const vergleiche = (kanzlei: Felder[], eigene: [string, string, number, string][]) => {
    const v = werte(kanzlei, z, q(eigene)).vergleich;
    return [v?.vielleicht.map((p) => [p.kanzlei.beleg, p.eigene.beleg]), v?.fehltEigene.map((b) => b.beleg), v?.fehltKanzlei.map((b) => b.beleg)];
  };
  const kauf = (betrag: string, beleg: string, mehr: Felder = {}) => s(betrag, "S", "4900", "1200", { 11: `"${beleg}"`, ...mehr });
  // 119,00 €: 19,00 € Steuer bei der Kanzlei, 19,01 € bei dir
  assert.deepEqual(vergleiche([kauf("119,00", "R1", { 9: '"9"' })], [["2026-03-15", "miete", 9999, "e1"], ["2026-03-15", "vorsteuer", 1901, "e1"]]), [[["R1", "e1"]], [], []]);
  // Zahlendreher, und anderes Konto mit demselben Betrag auf der Bank
  assert.deepEqual(vergleiche([kauf("54,00", "R1")], [["2026-03-15", "miete", 4500, "e1"]]), [[["R1", "e1"]], [], []]);
  assert.deepEqual(vergleiche([s("54,00", "S", "4650", "1200", { 11: '"R1"' })], [["2026-03-15", "miete", 5400, "e1"]]), [[["R1", "e1"]], [], []]);
  // Zwei mögliche Partner, anderer Tag, andere Seite: alles bleibt einzeln stehen
  assert.deepEqual(vergleiche([kauf("54,00", "R1")], [["2026-03-15", "miete", 4500, "e1"], ["2026-03-15", "miete", 7000, "e2"]]), [[], ["R1"], ["e1", "e2"]]);
  assert.deepEqual(vergleiche([kauf("54,00", "R1")], [["2026-03-16", "miete", 4500, "e1"]]), [[], ["R1"], ["e1"]]);
  assert.deepEqual(vergleiche([s("54,00", "H", "4900", "1200", { 11: '"R1"' })], [["2026-03-15", "miete", 5400, "e1"]]), [[], ["R1"], ["e1"]]);
});

test("Gleiche Zeilen in zwei Dateien stehen mit Datei und Zeile da, in einer Datei nicht", () => {
  const a = s("5,00", "S", "4900", "1200", { 11: '"P1"' });
  const b = s("7,00", "S", "4900", "1200");
  const lese = (...d: { name: string; text: string }[]) => leseKanzleidateien(d).doppelt.map((x) => [x.datei, x.zeile, x.wieDatei, x.wieZeile]);
  const als = (name: string, saetze: Felder[], k: Felder = {}) => ({ ...datei(saetze, k), name });
  assert.deepEqual(lese(als("eins", [a, a, b])), []);
  // Zweiter Export, als Abschluss gekennzeichnet, mit Festschreibung und einer Null mehr am Konto: dieselben Buchungen
  assert.deepEqual(lese(als("eins", [a, a, b]), als("zwei", [{ ...a, 114: "1" }, { ...b, 7: "04900" }, a, a], { 19: "2" })), [["zwei", 3, "eins", 3], ["zwei", 4, "eins", 5], ["zwei", 5, "eins", 4]]);
  assert.deepEqual(lese(als("eins", [a]), als("zwei", [a, a]), als("drei", [a, a], { 6: "20260411090000000" })), [["zwei", 3, "eins", 3], ["drei", 3, "zwei", 3], ["drei", 4, "zwei", 4]]);
  // Sie zählen trotzdem mit: Ob es zwei echte Buchungen sind, weiß nur die Kanzlei.
  const l = leseKanzleibuchungen(leseKanzleidateien([als("eins", [a]), als("zwei", [a, b])]), leseDatevzuordnung(JSON.stringify(ZUORDNUNG)), null);
  assert.deepEqual([l.doppelt.length, summen(l)], [1, { "1200": [0, 0, 1700, -1700], "4900": [0, 1700, 0, 1700] }]);
});

test("Jahr der Gründung: geht nur, wenn die Zuordnung den ersten Tag bestätigt", () => {
  const d = leseKanzleidateien([datei([s("5,00", "S", "4900", "1200")], { 13: "20260310", 15: "20260310" })]);
  const lese = (z: object) => leseKanzleibuchungen(d, leseDatevzuordnung(JSON.stringify({ ...ZUORDNUNG, ...z })), null);
  assert.equal(JSON.parse(datevzuordnungVorlage(d.stapel, d.namen, null)).wirtschaftsjahrAb, null);
  bricht(() => lese({}), /beginnt im Stapel am 10\.03\.2026[\s\S]*"wirtschaftsjahrAb": "2026-03-10"/);
  bricht(() => lese({ wirtschaftsjahrAb: "2026-04-15" }), /Frag die Kanzlei, was stimmt/);
  bricht(() => lese({ wirtschaftsjahrAb: "2025-03-10" }), /muss in 2026 liegen/);
  bricht(() => werte([s("5,00", "S", "4900", "1200")], { wirtschaftsjahrAb: "2026-03-10" }), /im Stapel am 01\.01\.2026/);
  const l = lese({ wirtschaftsjahrAb: "2026-03-10" });
  assert.deepEqual(summen(l), { "1200": [0, 0, 500, -500], "4900": [0, 500, 0, 500] });
  assert.doesNotMatch(l.anfangswerteFehlen.join(), /nicht ganz ab/);
  assert.deepEqual(l.hinweise, []);
  const spaeter = leseKanzleidateien([datei([s("5,00", "S", "4900", "1200")], { 13: "20260310", 15: "20260311" })]);
  assert.match(leseKanzleibuchungen(spaeter, leseDatevzuordnung(JSON.stringify({ ...ZUORDNUNG, wirtschaftsjahrAb: "2026-03-10" })), null).anfangswerteFehlen.join(), /nicht ganz ab/);
});
