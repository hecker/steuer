import assert from "node:assert/strict";
import { test } from "node:test";
import { ALTERSVORSORGE_AUSSCHLUESSE, berechneAltersvorsorgedepot, berechneZulage, zusaetzlicherSteuervorteil } from "../src/index.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { EIN_PROZENT } from "../src/holding/format.ts";

type Felder = Record<string, unknown>;
const w = ladeWissen("altersvorsorgedepot", 2027);
const ausschluss = Object.fromEntries(Object.keys(ALTERSVORSORGE_AUSSCHLUESSE).map((k) => [k, false]));
// 64 Jahre zu Beginn 2027, ein Beitrag, Auszahlung 2028 bis 2047: 20 Raten
const datei = (felder: Felder = {}): string => JSON.stringify({
  format: "steuern-altersvorsorgedepot/1", name: "A (erfunden)", geburtstag: "1962-01-02", foerdergruppe: "pflichtversichert", startjahr: 2027,
  auszahlungVon: 2028, auszahlungBis: 2047, beitrag: "1800,00", bonusSchonErhalten: false, kinder: [], steuersatzHeute: "42", steuersatzAuszahlung: "20",
  renditeAnsparen: "0", renditeAuszahlung: "0", kostenVorsorgedepot: "0", kostenNormalesDepot: "0", aktienfonds: true, freierPauschbetrag: "0,00", ausschluss, ...felder,
});
const rechne = (felder: Felder = {}) => berechneAltersvorsorgedepot(datei(felder));
const bricht = (felder: Felder, muster: RegExp): void => assert.throws(() => rechne(felder), (f: Error) => muster.test(f.message) || assert.fail(f.message));

test("Zulage: Stufen, Mindestbeitrag, Kinder und Bonus", () => {
  const zulage = (beitrag: number, kinder = 0, bonus = false) => Object.values(berechneZulage(beitrag, kinder, bonus, w));
  assert.deepEqual(zulage(180_000), [54_000, 0, 0]); // 360 × 50 % + 1.440 × 25 % = 180 + 360
  assert.deepEqual(zulage(36_000), [18_000, 0, 0]);
  assert.deepEqual(zulage(36_100), [18_025, 0, 0]);
  assert.deepEqual(zulage(12_000), [6_000, 0, 0]);
  assert.deepEqual(zulage(11_900, 2, true), [0, 0, 0]); // unter 120 € nichts
  assert.deepEqual(zulage(24_000, 2), [12_000, 0, 48_000]); // je Kind 100 % von 240 €
  assert.deepEqual(zulage(180_000, 2, true), [54_000, 20_000, 60_000]); // je Kind höchstens 300 €
});

test("Steuervorteil: nur der Teil über der Zulage, ohne den Bonus", () => {
  const vorteil = (beitrag: number, kinder: number, bonus: boolean, satz: number) => zusaetzlicherSteuervorteil(beitrag, berechneZulage(beitrag, kinder, bonus, w), satz * EIN_PROZENT);
  assert.equal(vorteil(180_000, 0, false, 42), 44_280); // 2.340 × 42 % = 982,80 − 540
  assert.equal(vorteil(180_000, 0, true, 42), 44_280);
  assert.equal(vorteil(180_000, 0, false, 20), 0); // 468 < 540
  assert.equal(vorteil(180_000, 2, false, 42), 9_480); // 2.940 × 42 % = 1.234,80 − 1.140
});

test("Altersvorsorgedepot: ohne Rendite von Hand gerechnet", () => {
  const a = rechne();
  // 1.800 + 540 = 2.340. 20 × 117, davon 20 % Steuer = 23,40. Erstattung 442,80 ohne Gewinn und Steuer.
  assert.deepEqual([a.vorsorge.kapitalCent, a.vorsorge.depotAusSteuervorteilCent, a.vorsorge.steuernCent], [234_000, 44_280, 46_800]);
  assert.equal(a.vorsorge.nettoCent, 231_480); // 2.340 − 468 + 442,80
  assert.deepEqual([a.normal.kapitalCent, a.normal.steuernCent, a.normal.nettoCent], [180_000, 0, 180_000]);
});

test("Altersvorsorgedepot: Rendite, Kosten und Teilfreistellung", () => {
  const a = rechne({ renditeAnsparen: "10" });
  // 1.980 + 540 = 2.520. Rate 126, Steuer 25,20
  assert.deepEqual([a.vorsorge.kapitalCent, a.auszahlung[0]!.vorsorge.auszahlungCent], [252_000, 12_600]);
  assert.equal(a.vorsorge.nettoCent, 245_880); // 2.016 + 442,80
  // 1.980 / 20 = 99, Kosten 90, Gewinn 9, davon 70 % = 6,30 × 25 % = 1,575 → 1,58, Soli 0,08
  assert.deepEqual(a.auszahlung.map((j) => j.normal.steuerCent), Array(20).fill(166));
  assert.equal(a.normal.nettoCent, 194_680);
  // Ohne Aktienfonds: 9 × 25 % = 2,25, Soli 0,12
  assert.equal(rechne({ renditeAnsparen: "10", aktienfonds: false }).auszahlung[0]!.normal.steuerCent, 237);
  // 9 € Gewinn liegen unter dem Pauschbetrag
  assert.equal(rechne({ renditeAnsparen: "10", freierPauschbetrag: "1000,00" }).normal.steuernCent, 0);
  // 10 % − 1,5 % Kosten: 1.800 × 1,085 = 1.953, dazu 540
  assert.equal(rechne({ renditeAnsparen: "10", kostenVorsorgedepot: "1,5" }).vorsorge.kapitalCent, 249_300);
});

test("Normales Depot: zuerst gekaufte Anteile gelten als zuerst verkauft", () => {
  const a = rechne({ geburtstag: "1961-01-02", auszahlungVon: 2029, auszahlungBis: 2047, beitrag: "1000,00", renditeAnsparen: "20", aktienfonds: false });
  assert.equal(a.normal.kapitalCent, 264_000); // 1.000 × 1,44 + 1.000 × 1,2
  // 2.640 / 19 = 138,95 aus dem ersten Kauf: Kosten 1.000 × 138,95 / 1.440 = 96,49, Gewinn 42,46. 25 % = 10,62, Soli 0,58
  assert.deepEqual([a.auszahlung[0]!.normal.auszahlungCent, a.auszahlung[0]!.normal.steuerCent], [13_895, 1_120]);
  // Über alle Jahre ist genau der Kapitalstand ausgezahlt
  assert.equal(a.auszahlung.reduce((s, j) => s + j.normal.auszahlungCent, 0), 264_000);
});

test("Bonus: einmalig und nur unter 25 zu Beginn des Jahres", () => {
  const bonus = (geburtstag: string, rest: Felder = {}) => rechne({ geburtstag, auszahlungVon: Number(geburtstag.slice(0, 4)) + 66, auszahlungBis: Number(geburtstag.slice(0, 4)) + 85, ...rest }).ansparen.map((j) => j.bonusCent).filter((c) => c > 0);
  assert.deepEqual(bonus("2002-01-02"), [20_000]);
  assert.deepEqual(bonus("2002-01-01"), []); // mit Ablauf des 31.12.2026 ist das 25. Lebensjahr vollendet
  assert.deepEqual(bonus("2005-06-30", { bonusSchonErhalten: true }), []);
});

test("Kinderzulage nur in Jahren mit Kindergeld", () => {
  const a = rechne({ geburtstag: "1960-01-02", auszahlungVon: 2030, auszahlungBis: 2045, kinder: [{ kindergeldVon: 2020, kindergeldBis: 2028 }, { kindergeldVon: 2028, kindergeldBis: 2028 }] });
  assert.deepEqual(a.ansparen.map((j) => j.kinderzulageCent), [30_000, 60_000, 0]);
});

test("Altersvorsorgedepot: Abbrüche", () => {
  for (const [frage, text] of Object.entries(ALTERSVORSORGE_AUSSCHLUESSE)) bricht({ ausschluss: { ...ausschluss, [frage]: true } }, new RegExp(text.slice(0, 25)));
  bricht({ startjahr: 2026 }, /2026/);
  bricht({ beitrag: "1801,00" }, /1\.800,00 €/);
  bricht({ beitrag: "100,50" }, /vollen Euro/);
  bricht({ geburtstag: "1963-01-02" }, /auszahlungVon/); // zu Beginn 2028 erst 64
  bricht({ geburtstag: "1958-01-01", auszahlungBis: 2045 }, /auszahlungVon/); // mit Ablauf des 31.12.2027 schon 70
  bricht({ auszahlungBis: 2046 }, /85\. Geburtstag/);
  bricht({ foerdergruppe: "keine" }, /foerdergruppe/);
  bricht({ geburtstag: "1961-01-01", foerdergruppe: "selbststaendig" }, /67\. Geburtstag/);
  assert.ok(rechne({ foerdergruppe: "selbststaendig" }));
  bricht({ kinder: [{ kindergeldVon: 2030, kindergeldBis: 2029 }] }, /kindergeldBis/);
  bricht({ garantie: true }, /garantie/);
});
