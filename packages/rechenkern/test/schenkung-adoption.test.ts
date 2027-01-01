import assert from "node:assert/strict";
import { test } from "node:test";
import { SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";

const ohne = Object.fromEntries(Object.keys(SCHENKUNG_AUSSCHLUESSE).map((k) => [k, false]));
const datei = (verhaeltnis: string, adoption: object, rest: object = {}) => ({
  format: "steuern-schenkung/1", art: "schenkung", von: "Ada Erfunden", an: "Bo Erfunden", am: "2027-01-04", verhaeltnis, urkunde: "keine", auslandsvermoegen: false,
  positionen: [{ was: "Geld", betrag: "500000,00" }], abzuege: [], fruehere: [], ausschluss: ohne,
  adoption: { wer: "empfaenger", wirkung: "kind", familie: "bisherige", am: "1990-05-01", deutschesGericht: true, aufgehoben: false, weitereAdoption: false, nurStiefkind: false, ...adoption }, ...rest,
});
const rechne = (d: object) => berechneSchenkung(JSON.stringify(d), "2027-06-30");
const bricht = (d: object, meldung: RegExp) => assert.throws(() => rechne(d), (f) => f instanceof SteuernFehler && meldung.test(f.message));

test("Als Kind adoptiert: In der bisherigen Familie bleiben Steuerklasse und Freibetrag (§ 15 Abs. 1a ErbStG)", () => {
  // 500.000 − 400.000 = 100.000, 11 % = 11.000. Geschwister: 500.000 − 20.000 = 480.000, 25 % = 120.000
  for (const wirkung of ["kind", "erwachsen-stark"]) {
    const e = rechne(datei("kind", { wirkung }));
    assert.deepEqual([e.steuerklasse, e.steuerCent], [1, 1_100_000]);
    assert.match(e.hinweise.join("\n"), /erloschen[^\n]*§ 15 Abs\. 1a/);
    assert.equal(rechne(datei("geschwister", { wirkung })).steuerCent, 12_000_000);
    for (const v of ["enkel", "enkel-elternteil-verstorben", "urenkel", "eltern-grosseltern", "nichte-neffe", "sonstige"]) rechne(datei(v, { wirkung }));
    for (const v of ["stiefelternteil", "schwiegerkind", "schwiegereltern"]) bricht(datei(v, { wirkung }), /§ 1755 BGB[\s\S]*entscheidet das Programm nicht/);
  }
});

test("Nur über ein Stiefkind: Abbruch, wo die Adoption die Verbindung löst oder nicht herstellt", () => {
  for (const v of ["kind", "enkel", "enkel-elternteil-verstorben", "urenkel", "nichte-neffe"]) {
    for (const wirkung of ["kind", "erwachsen-stark"]) {
      bricht(datei(v, { wirkung, nurStiefkind: true }), /nur verschwägert, nicht verwandt[\s\S]*Obergrenze/);
      bricht(datei(v, { wirkung, nurStiefkind: undefined }), /„nurStiefkind“ fehlt/);
    }
    // Bei der Adoption eines Erwachsenen bleibt die bisherige Familie, wie sie war. In der neuen zählt ein Stiefkind nach der Adoption eines Kindes.
    rechne(datei(v, { wirkung: "erwachsen", nurStiefkind: true }));
    rechne(datei(v, { familie: "neue", nurStiefkind: undefined }));
  }
  bricht(datei("geschwister", { nurStiefkind: true }), /nur verschwägert/);
  const neu = { wer: "dazwischen", wirkung: "erwachsen", familie: "neue", mitAdoptierendem: true };
  for (const v of ["enkel", "enkel-elternteil-verstorben", "urenkel"]) {
    bricht(datei(v, { ...neu, nurStiefkind: true }), /Stiefkind des adoptierten Erwachsenen/);
    bricht(datei(v, { ...neu, nurStiefkind: undefined }), /„nurStiefkind“ fehlt/);
  }
  rechne(datei("eltern-grosseltern", { ...neu, nurStiefkind: undefined }));
  bricht(datei("eltern-grosseltern", { ...neu, nurStiefkind: true }), /Stiefkind des adoptierten Erwachsenen/);
  for (const [v, wer] of [["kind", "empfaenger"], ["eltern-grosseltern", "geber"]] as const) {
    bricht(datei(v, { ...neu, wer, nurStiefkind: true }), /„nurStiefkind“ passt nicht/);
    rechne(datei(v, { ...neu, wer, nurStiefkind: undefined }));
  }
  // Obergrenze: 500.000 − 20.000 = 480.000, 30 % = 144.000
  assert.equal(rechne(datei("sonstige", { nurStiefkind: true })).steuerCent, 14_400_000);
});

test("Als Kind adoptiert: In der neuen Familie zählt jedes Verhältnis", () => {
  for (const v of ["kind", "geschwister", "nichte-neffe", "schwiegerkind", "stiefelternteil"]) assert.match(rechne(datei(v, { familie: "neue" })).hinweise.join(), /§ 1754 BGB/);
});

test("Als Erwachsener adoptiert: bisherige Familie unverändert, neue nur mit dem Adoptierenden", () => {
  const neu = (wer: string, mitAdoptierendem: boolean) => ({ wer, wirkung: "erwachsen", familie: "neue", mitAdoptierendem });
  for (const v of ["kind", "schwiegerkind", "geschwister"]) assert.match(rechne(datei(v, { wirkung: "erwachsen" })).hinweise.join(), /§ 1770 Abs\. 2/);
  for (const [v, wer] of [["kind", "empfaenger"], ["eltern-grosseltern", "geber"], ["enkel", "dazwischen"], ["eltern-grosseltern", "dazwischen"]] as const) rechne(datei(v, neu(wer, true)));
  bricht(datei("geschwister", neu("empfaenger", false)), /gilt hier „sonstige“/);
  bricht(datei("enkel", neu("empfaenger", true)), /gilt hier „sonstige“/);
  bricht(datei("kind", neu("geber", true)), /gilt hier „sonstige“/);
  bricht(datei("kind", neu("empfaenger", false)), /nicht verschwägert[\s\S]*nicht amtlich belegt/);
  bricht(datei("kind", { wirkung: "erwachsen", familie: "neue" }), /mitAdoptierendem/);
  // 500.000 − 20.000 = 480.000, 30 % = 144.000
  assert.equal(rechne(datei("sonstige", { wirkung: "erwachsen", familie: "neue" })).steuerCent, 14_400_000);
});

test("Adoption: Tage und Fälle, die abbrechen", () => {
  rechne(datei("kind", { am: "1977-01-01" }));
  bricht(datei("kind", { am: "1976-12-31" }), /Übergangsregeln/);
  rechne(datei("kind", { am: "2027-01-04" }));
  bricht(datei("kind", { am: "2027-01-05" }), /wirkt erst ab dem 05\.01\.2027/);
  bricht(datei("kind", { deutschesGericht: false }), /Ausland oder in der DDR/);
  bricht(datei("kind", { aufgehoben: true }), /II R 46\/08/);
  bricht(datei("kind", { weitereAdoption: true }), /Mehrere Adoptionen/);
  bricht(datei("ehepartner", {}), /ändert eine Adoption nichts/);
});

test("Die allgemeine Frage nach einer Adoption fällt mit dem Abschnitt weg", () => {
  const d = datei("geschwister", {});
  assert.doesNotMatch(rechne(d).hinweise.join(), /Gab es in der Familie eine Adoption/);
  const { adoption: _, ...rest } = d;
  assert.match(rechne(rest).hinweise.join(), /Gab es in der Familie eine Adoption/);
});

test("Kind unter 27 erbt von der bisherigen Familie: offener Punkt zum Versorgungsfreibetrag", () => {
  const erbe = (geburtstag: string) => rechne(datei("kind", { am: "2010-05-01" }, { art: "erbfall", bekanntSeit: "2027-01-04", geburtstag, versorgungsbezuege: false, erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" } })).hinweise.join();
  assert.match(erbe("2005-01-01"), /Ausdrücklich bestätigt ist das für uns nicht/);
  assert.doesNotMatch(erbe("1990-01-01"), /Ausdrücklich bestätigt/);
});
