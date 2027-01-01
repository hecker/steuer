import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Beteiligungswechsel, WECHSEL_AUSSCHLUESSE, berechneBeteiligungswechsel } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const HEUTE = "2027-01-15";
const KEINE = Object.fromEntries(Object.keys(WECHSEL_AUSSCHLUESSE).map((k) => [k, false]));
const g = (name: string, nennbetrag: string): Felder => ({ name, nennbetrag });
const verkauf = (am: string, von: string, an: string, nennbetrag: string): Felder => ({ art: "verkauf", am, von, an, nennbetrag });
const erhoehung = (am: string, ...neueAnteile: Felder[]): Felder => ({ art: "kapitalerhoehung", am, neueAnteile });
/** A hat 70.000, B 30.000 */
const datei = (schritte: Felder[], rest: Felder = {}): string => JSON.stringify({
  format: "steuern-beteiligungswechsel/1", gesellschaft: "Test GmbH (erfunden)", gruendung: "2015-01-02", anfang: { am: "2015-01-02", gesellschafter: [g("A", "70000,00"), g("B", "30000,00")] },
  schritte, kreise: [], weitereAbsprachen: "nein", verluste: null, ausschluss: KEINE, ...rest,
});
const rechne = (schritte: Felder[], rest: Felder = {}): Beteiligungswechsel => berechneBeteiligungswechsel(datei(schritte, rest), HEUTE);
const urteile = (b: Beteiligungswechsel): [string, number][] => b.schritte.map((s) => [s.urteil, s.erworben]);
const GUT: Felder = { nurDieserBetrieb: "ja", pausiert: "nein", andererZweck: "nein", mitunternehmer: "nein", unterWert: "nein", verlusteVorPause: "nein" };
const verluste = (kst: [string, string], rest: Felder = {}): Felder => ({
  endeJahr: 2026, vortrag: { koerperschaftsteuer: kst[0], gewerbesteuer: "0,00" }, bisZumWechsel: { koerperschaftsteuer: kst[1], gewerbesteuer: "0,00" }, reserven: null, fortfuehrung: null, ...rest,
});

test("Beispiel: Investor steigt in drei Schritten auf 60 %", () => {
  const b = berechneBeteiligungswechsel(readFileSync(new URL("../../../beispiel/beteiligungswechsel-2027.json", import.meta.url), "utf8"), HEUTE);
  // 6.250 / 31.250 = 20 %. Dazu 5.000 / 31.250 = 16 %. Dann 30.000 / 50.000 = 60 %, also 24 Punkte mehr
  assert.deepEqual(urteile(b), [["unschaedlich", 2000], ["unschaedlich", 3600], ["schaedlich", 6000]]);
  assert.deepEqual(b.schritte[2]?.anteile.map((a) => [a.anteilVorher, a.anteil]), [[4800, 3000], [1600, 1000], [3600, 6000]]);
  // Reserven 750.000 − 50.000 = 700.000: zuerst 200.000 laufend, dann 500.000 von 900.000
  assert.equal(b.verlust?.stilleReservenCent, 70000000);
  assert.deepEqual([b.verlust?.koerperschaftsteuer.verlorenLaufendCent, b.verlust?.koerperschaftsteuer.verlorenVortragCent], [0, 40000000]);
  // Gewerbe: 195.000 laufend, 505.000 von 870.000
  assert.equal(b.verlust?.gewerbesteuer.verlorenCent, 36500000);
  assert.deepEqual([b.verlust?.fortfuehrung?.ergebnis, b.verlust?.fortfuehrung?.von, b.verlust?.fortfuehrung?.bis], ["moeglich", "2024-01-01", "2027-12-31"]);
});

test("Wie im BMF-Schreiben, Rn. 31, Beispiel 5: 30 %, 40 %, 45 %, 55 %", () => {
  const b = rechne([verkauf("2023-06-30", "A", "C", "30000,00"), verkauf("2024-06-30", "B", "C", "10000,00"), verkauf("2025-06-30", "B", "C", "5000,00"), verkauf("2026-06-30", "B", "C", "10000,00")]);
  assert.deepEqual(urteile(b), [["unschaedlich", 3000], ["unschaedlich", 4000], ["unschaedlich", 4500], ["schaedlich", 5500]]);
});

test("Genau 50 % sind unschädlich, ein Cent mehr nicht", () => {
  assert.deepEqual(urteile(rechne([verkauf("2027-02-01", "A", "C", "50000,00")])), [["unschaedlich", 5000]]);
  assert.equal(rechne([verkauf("2027-02-01", "A", "C", "50000,01")]).schritte[0]?.urteil, "schaedlich");
  // Kapitalerhöhung: 100.000 neu auf 100.000 alt sind 50 % danach, nicht 100 %
  assert.deepEqual(urteile(rechne([erhoehung("2027-02-01", g("C", "100000,00"))])), [["unschaedlich", 5000]]);
  assert.equal(rechne([erhoehung("2027-02-01", g("C", "100000,01"))]).schritte[0]?.urteil, "schaedlich");
});

test("Eine Kapitalerhöhung im gleichen Verhältnis ändert nichts", () => {
  const b = rechne([erhoehung("2027-02-01", g("A", "140000,00"), g("B", "60000,00"))]);
  assert.deepEqual(urteile(b), [["unschaedlich", 0]]);
  assert.deepEqual(b.schritte[0]?.erwerber, []);
});

test("Verwässerung macht einen Erwerb nicht ungeschehen", () => {
  // 45 % gekauft, auf 30 % verwässert, dann 10 von 150 = 6,67 %: zusammen 51,67 %
  const b = rechne([verkauf("2024-01-10", "A", "C", "45000,00"), erhoehung("2025-01-10", g("D", "50000,00")), verkauf("2026-01-10", "B", "C", "10000,00")]);
  assert.deepEqual([b.schritte[2]?.urteil, b.schritte[2]?.erworben], ["schaedlich", 5167]);
});

test("Fünf Jahre: Der Jahrestag zählt noch mit, danach nicht mehr", () => {
  const kauf = (erster: string, zweiter: string) => rechne([verkauf(erster, "A", "C", "30000,00"), verkauf(zweiter, "A", "C", "30000,00")]).schritte[1];
  // 04.03.2026 ist ein Mittwoch
  assert.deepEqual([kauf("2021-03-04", "2026-03-04")?.urteil, kauf("2021-03-04", "2026-03-04")?.erworben], ["schaedlich", 6000]);
  assert.deepEqual([kauf("2021-03-04", "2026-03-05")?.urteil, kauf("2021-03-04", "2026-03-05")?.erworben], ["unschaedlich", 3000]);
  // 29.02.2020: Die fünf Jahre enden am 28.02.2025, einem Freitag
  assert.equal(kauf("2020-02-29", "2025-02-28")?.urteil, "schaedlich");
  assert.equal(kauf("2020-02-29", "2025-03-01")?.urteil, "unschaedlich");
});

test("Fünf Jahre enden am Wochenende oder Feiertag: dazwischen nicht eindeutig", () => {
  const kauf = (erster: string, zweiter: string) => rechne([verkauf(erster, "A", "C", "30000,00"), verkauf(zweiter, "A", "C", "30000,00")]).schritte[1]?.urteil;
  // 06.03.2026 ist ein Freitag, 07.03.2026 ein Samstag, nächster Werktag Montag, 09.03.
  assert.equal(kauf("2021-03-07", "2026-03-07"), "schaedlich");
  bricht(() => kauf("2021-03-07", "2026-03-09"), /Wochenende oder Feiertag/);
  assert.equal(kauf("2021-03-07", "2026-03-10"), "unschaedlich");
  // Karfreitag 03.04.2026 bis Dienstag nach Ostern, 07.04.
  bricht(() => kauf("2021-04-03", "2026-04-07"), /Wochenende oder Feiertag/);
  assert.equal(kauf("2021-04-03", "2026-04-08"), "unschaedlich");
});

test("Fünf Jahre enden an einem Feiertag, den nur manche Länder haben", () => {
  const kauf = (erster: string, zweiter: string) => rechne([verkauf(erster, "A", "C", "30000,00"), verkauf(zweiter, "A", "C", "30000,00")]).schritte[1]?.urteil;
  // Allerheiligen: 01.11.2027 ist ein Montag
  assert.equal(kauf("2022-11-01", "2027-11-01"), "schaedlich");
  bricht(() => kauf("2022-11-01", "2027-11-02"), /manchen Bundesländern/);
  assert.equal(kauf("2022-11-01", "2027-11-03"), "unschaedlich");
  // 31.10.2027 ist ein Sonntag und Reformationstag, danach kommt Allerheiligen
  bricht(() => kauf("2022-10-31", "2027-11-02"), /manchen Bundesländern/);
});

test("Erst offen, dann schädlich im selben Jahr: Hinweis bei der Rechnung", () => {
  const b = rechne([verkauf("2027-02-01", "A", "C", "30000,00"), verkauf("2027-03-01", "A", "D", "25000,00"), verkauf("2027-04-01", "B", "C", "25000,00")], { weitereAbsprachen: "unklar", verluste: verluste(["100,00", "0,00"]) });
  assert.deepEqual([urteile(b).map(([u]) => u), b.verlust?.am], [["unschaedlich", "offen", "schaedlich"], "2027-04-01"]);
  assert.equal(b.hinweise.filter((h) => h.startsWith("Schon der Wechsel am 01.03.2027 kann schädlich sein")).length, 1);
  assert.ok(!b.hinweise.some((h) => h.startsWith("Auch der Wechsel")));
});

test("Kreise zählen zusammen, unklare Absprachen bleiben offen", () => {
  const schritte = [verkauf("2027-02-01", "A", "C", "30000,00"), verkauf("2027-03-01", "A", "D", "25000,00")];
  assert.deepEqual(urteile(rechne(schritte)), [["unschaedlich", 3000], ["unschaedlich", 2500]]);
  const kreis = rechne(schritte, { kreise: [["C", "D"]] });
  assert.deepEqual([urteile(kreis)[1], kreis.schritte[1]?.erwerber], [["schaedlich", 5500], ["C", "D"]]);
  const unklar = rechne(schritte, { weitereAbsprachen: "unklar" });
  assert.deepEqual(urteile(unklar), [["unschaedlich", 3000], ["offen", 5500]]);
  // Zusammen höchstens 50 %: auch unklar kein Problem
  assert.equal(rechne([schritte[0] ?? {}, verkauf("2027-03-01", "A", "D", "20000,00")], { weitereAbsprachen: "unklar" }).schritte[1]?.urteil, "unschaedlich");
  bricht(() => rechne(schritte, { weitereAbsprachen: "ja" }), /Trag diese Personen bei „kreise“ ein/);
});

test("Nach einem schädlichen Erwerb beginnt die Zählung neu", () => {
  const b = rechne([verkauf("2025-02-03", "A", "C", "60000,00"), verkauf("2026-02-03", "B", "C", "30000,00")]);
  assert.deepEqual(urteile(b), [["schaedlich", 6000], ["unschaedlich", 3000]]);
});

test("Dieselben Anteile hin und her oder im selben Kreis: Abbruch", () => {
  bricht(() => rechne([verkauf("2025-02-03", "A", "C", "30000,00"), verkauf("2025-08-04", "C", "A", "30000,00"), verkauf("2026-02-03", "A", "C", "30000,00")]), /nicht eindeutig/);
  bricht(() => rechne([verkauf("2026-02-03", "A", "B", "60000,00")], { kreise: [["A", "B"]] }), /nicht eindeutig/);
});

test("Fehlende Vorgeschichte bricht ab", () => {
  const anfang = (am: string) => ({ anfang: { am, gesellschafter: [g("A", "70000,00"), g("B", "30000,00")] } });
  const schritt = [verkauf("2027-03-01", "A", "C", "20000,00")];
  bricht(() => rechne(schritt, anfang("2022-03-02")), /fehlt die Vorgeschichte.*01\.03\.2022/);
  assert.equal(rechne(schritt, anfang("2022-03-01")).schritte[0]?.urteil, "unschaedlich");
  assert.equal(rechne(schritt, { ...anfang("2024-05-02"), gruendung: "2024-05-02" }).schritte[0]?.urteil, "unschaedlich");
  // Ältere Schritte dürfen unvollständig sein, sie zählen aber mit.
  assert.deepEqual(urteile(rechne([verkauf("2023-01-09", "A", "C", "40000,00"), verkauf("2027-03-01", "A", "C", "20000,00")], anfang("2022-01-03"))), [["vorgeschichte", 4000], ["schaedlich", 6000]]);
});

const ALLES = [verkauf("2027-07-01", "A", "C", "60000,00")];
test("Verlust: Gewinn und stille Reserven retten einen Teil", () => {
  const verloren = (kst: [string, string], reserven: Felder | null = null) => {
    const k = rechne(ALLES, { verluste: verluste(kst, { reserven }) }).verlust?.koerperschaftsteuer;
    return [k?.durchGewinnErhaltenCent, k?.durchReservenErhaltenCent, k?.verlorenLaufendCent, k?.verlorenVortragCent];
  };
  const reserven = (wert: string, eigenkapital: string): Felder => ({ wertAllerAnteile: wert, eigenkapital, ohneBeteiligungenUndAusland: true });
  // BMF-Schreiben Rn. 34, Beispiel 6: 10 Mio. Vortrag, 1,5 Mio. Gewinn, dann 6 Mio. Gewinn
  assert.deepEqual(verloren(["10000000,00", "1500000,00"]), [150000000, 0, 0, 850000000]);
  assert.deepEqual(verloren(["10000000,00", "6000000,00"]), [600000000, 0, 0, 400000000]);
  assert.deepEqual(verloren(["100000,00", "150000,00"]), [10000000, 0, 0, 0]);
  assert.deepEqual(verloren(["100000,00", "-50000,00"]), [0, 0, 5000000, 10000000]);
  assert.deepEqual(verloren(["100000,00", "-50000,00"], reserven("80000,00", "50000,00")), [0, 3000000, 2000000, 10000000]);
  // BMF-Schreiben zu § 8d, Beispiel 1: 300.000 Vortrag, 200.000 Reserven, 100.000 gehen unter
  assert.deepEqual(verloren(["300000,00", "0,00"], reserven("200000,00", "0,00")), [0, 20000000, 0, 10000000]);
  // Wert unter dem Eigenkapital: keine Reserven
  assert.deepEqual(verloren(["100000,00", "0,00"], reserven("40000,00", "50000,00")), [0, 0, 0, 10000000]);
  bricht(() => verloren(["100000,00", "0,00"], reserven("40000,00", "-1,00")), /negativem Eigenkapital/);
  bricht(() => verloren(["100000,00", "0,00"], { ...reserven("40000,00", "1,00"), ohneBeteiligungenUndAusland: false }), /Rn\. 51 und 52/);
});

test("Verlust: nur beim Wechsel im Jahr nach der Feststellung", () => {
  assert.equal(rechne([verkauf("2027-07-01", "A", "C", "50000,00")], { verluste: verluste(["100,00", "0,00"]) }).verlust, null);
  const frueher = rechne([verkauf("2026-07-01", "A", "C", "60000,00"), verkauf("2027-07-01", "B", "C", "10000,00")], { verluste: verluste(["100,00", "0,00"]) });
  assert.equal(frueher.verlust, null);
  assert.ok(frueher.hinweise.some((h) => h.startsWith("Schon der Wechsel am 01.07.2026 war schädlich")));
  const offen = rechne([verkauf("2027-02-01", "A", "C", "30000,00"), verkauf("2027-03-01", "A", "D", "25000,00")], { weitereAbsprachen: "unklar", verluste: verluste(["100,00", "0,00"]) });
  assert.deepEqual([offen.verlust?.urteil, offen.verlust?.am], ["offen", "2027-03-01"]);
  bricht(() => rechne([verkauf("2027-01-01", "A", "C", "60000,00")], { verluste: verluste(["100,00", "1,00"]) }), /1\. Januar/);
  bricht(() => rechne([verkauf("2027-12-31", "A", "C", "60000,00")], { verluste: verluste(["100,00", "1000000,01"]) }), /31\.12\./);
  bricht(() => rechne([verkauf("2028-01-03", "A", "C", "60000,00")]), /2028 wird nicht unterstützt/);
});

test("§ 8d KStG: Bedingungen und Zeitraum, nie eine Entscheidung", () => {
  const f = (antworten: Felder, rest: Felder = {}) => rechne(ALLES, { verluste: verluste(["100,00", "0,00"], { fortfuehrung: { ...GUT, ...antworten } }), ...rest }).verlust?.fortfuehrung;
  assert.equal(f({})?.ergebnis, "moeglich");
  assert.equal(f({ pausiert: "unklar" })?.ergebnis, "offen");
  assert.equal(f({ pausiert: "unklar", nurDieserBetrieb: "nein" })?.ergebnis, "nicht-moeglich");
  for (const frage of ["pausiert", "andererZweck", "mitunternehmer", "unterWert"]) assert.equal(f({ [frage]: "ja" })?.ergebnis, "nicht-moeglich", frage);
  // BMF-Schreiben Rn. 46: Nur die Verluste von vor der Pause fallen weg.
  assert.equal(f({ verlusteVorPause: "ja" })?.ergebnis, "nur-teil");
  assert.equal(f({ verlusteVorPause: "ja", pausiert: "ja" })?.ergebnis, "nicht-moeglich");
  assert.equal(f({ verlusteVorPause: "ja", pausiert: "unklar" })?.ergebnis, "offen");
  assert.equal(f({}, { gruendung: "2025-05-05", anfang: { am: "2025-05-05", gesellschafter: [g("A", "70000,00"), g("B", "30000,00")] } })?.von, "2025-05-05");
});

test("Anteil fällt unter 15, 10 oder 1 %", () => {
  const hinweise = (am: string, neu: string) => rechne([erhoehung(am, g("C", neu))]).hinweise.filter((h) => h.startsWith("B fällt"));
  assert.equal(hinweise("2027-02-01", "100000,00").length, 0); // genau 15 %
  assert.deepEqual(hinweise("2027-02-01", "150000,00").length, 1); // 12 %
  assert.deepEqual(hinweise("2027-02-01", "400000,00").length, 2); // 6 %
  assert.deepEqual(hinweise("2027-02-01", "9900000,00").length, 3); // 0,3 %
});

test("Widersprüche und Ausschlüsse brechen ab", () => {
  for (const frage of Object.keys(WECHSEL_AUSSCHLUESSE)) bricht(() => rechne(ALLES, { ausschluss: { ...KEINE, [frage]: true } }), /Nicht unterstützt/);
  bricht(() => rechne([verkauf("2027-02-01", "A", "C", "70000,01")]), /nicht so viele Anteile/);
  bricht(() => rechne([verkauf("2027-02-01", "X", "C", "1,00")]), /nicht so viele Anteile/);
  bricht(() => rechne([verkauf("2027-02-01", "A", "C", "1,00"), verkauf("2027-01-01", "A", "C", "1,00")]), /nach Datum sortiert/);
  bricht(() => rechne(ALLES, { kreise: [["C", "E"]] }), /„E“ kommt sonst nicht vor/);
  bricht(() => rechne(ALLES, { kreise: [["A", "B"], ["B", "C"]] }), /mehreren Kreisen/);
  bricht(() => rechne([]), /„schritte“ ist leer/);
  bricht(() => rechne(ALLES, { verluste: undefined }), /„verluste“ fehlt/);
});
