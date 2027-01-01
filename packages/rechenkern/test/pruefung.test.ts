import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AUSSENPRUEFUNG_AUSSCHLUESSE, BERICHTIGUNG_AUSSCHLUESSE, PRUEFUNG_AUSSCHLUESSE, SteuernFehler, VERFAHREN_AUSSCHLUESSE, bereitePruefungVor } from "../src/index.ts";

type Daten = Record<string, unknown>;
const HEUTE = "2027-01-04";
const nein = (fragen: object): Daten => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const post = { weg: "post-inland", aufgabeZurPost: null };
const datei = (abschnitte: Daten, ausschluss: Daten = {}): Daten => ({ format: "steuern-pruefung/1", name: "Bo Erfunden", ausschluss: { ...nein(PRUEFUNG_AUSSCHLUESSE), ...ausschluss }, ...abschnitte });
const rechne = (abschnitte: Daten, heute = HEUTE) => bereitePruefungVor(JSON.stringify(datei(abschnitte)), heute);
const bricht = (d: Daten, meldung: RegExp, heute = HEUTE) => assert.throws(() => bereitePruefungVor(JSON.stringify(d), heute), (f) => f instanceof SteuernFehler && meldung.test(f.message));

const unterlage = (rest: Daten): Daten => ({ was: "Ordner", art: "belege", jahr: 2018, steuerjahr: 2018, abgegebenIm: 2019, nochOffen: false, ...rest });
const aufbewahrung = (rest: Daten, heute = HEUTE) => {
  const [a] = rechne({ aufbewahrung: [unterlage(rest)] }, heute).aufbewahrung;
  assert.ok(a);
  return a;
};
const anfrage = (rest: Daten = {}): Daten => ({
  betreff: "Einkommensteuer 2025", aktenzeichen: null, schreibenVom: "2026-12-14", zugang: post, frist: { wochen: 2 },
  fragen: [{ frage: "Wofür war die Reise?", antwort: "Für einen Auftrag.", anlagen: ["Auftrag"] }], verlaengerung: null, ...rest,
});
const aussen = (rest: Daten = {}): Daten => ({
  ausschluss: nein(AUSSENPRUEFUNG_AUSSCHLUESSE), anordnungVom: "2026-01-26", zugang: post, rechtsbehelfsbelehrung: true, aktenzeichen: null, steuern: "Umsatzsteuer", zeitraum: "2022 bis 2024",
  beginn: "2026-03-09", grossbetrieb: false, verschiebung: null, mitwirkungsverlangen: null, ...rest,
});
const berichtigung = (rest: Daten = {}): Daten => ({
  ausschluss: nein(BERICHTIGUNG_AUSSCHLUESSE), steuer: "einkommensteuer", jahr: 2023, abgegebenAm: "2024-08-20", abgabepflicht: true, erkanntAm: "2026-10-01", steuerWar: "zu-niedrig", fehlerVon: "erklaerung",
  falsch: "1.000,00 €", richtig: "1.500,00 €", angezeigtAm: null, ...rest,
});

test("Aufbewahrung je Art, ab Ende des Jahres (§ 147 Abs. 3 und 4 AO, § 41 EStG, § 14b UStG)", () => {
  // Alle aus 2020, abgegeben 2021: Die Festsetzungsfrist endet am 31.12.2025 und verlängert nichts.
  const faelle: [string, string][] = [["buecher", "2031-01-01"], ["belege", "2029-01-01"], ["briefe", "2027-01-01"], ["lohnkonto", "2027-01-01"]];
  for (const [art, ab] of faelle) assert.equal(aufbewahrung({ art, jahr: 2020, steuerjahr: 2020, abgegebenIm: 2021 }).entbehrlichAb, ab, art);
  // Zwei Jahre für private Rechnungen: 2025 + 2
  assert.equal(aufbewahrung({ art: "handwerker-privat", jahr: 2025, steuerjahr: null, abgegebenIm: null }).entbehrlichAb, "2028-01-01");
});

test("Aufbewahrung: Am letzten Tag muss die Unterlage noch da sein", () => {
  assert.equal(aufbewahrung({}, "2026-12-31").darfWeg, false);
  assert.equal(aufbewahrung({}, "2027-01-01").darfWeg, true);
});

test("Aufbewahrung endet nicht vor der Frist des Finanzamts (§ 147 Abs. 3 Satz 5 AO)", () => {
  // Brief aus 2022: 6 Jahre bis 31.12.2028. Abgegeben 2024, also 2024 + 4: auch 31.12.2028, ein Sonntag, dann Neujahr, also bis Dienstag, 02.01.2029.
  const sonntag = aufbewahrung({ art: "briefe", jahr: 2022, steuerjahr: 2022, abgegebenIm: 2024 });
  assert.deepEqual([sonntag.aufbewahrenBis, sonntag.festsetzungBis, sonntag.entbehrlichAb], ["2028-12-31", "2029-01-02", "2029-01-03"]);
  // Erst 2027 abgegeben: Der Beginn ist spätestens Ende 2022 + 3 = 2025, plus 4 sind der 31.12.2029, ein Montag.
  assert.equal(aufbewahrung({ art: "briefe", jahr: 2022, steuerjahr: 2022, abgegebenIm: 2027 }).entbehrlichAb, "2030-01-01");
  // Noch gar nicht abgegeben: derselbe späteste Beginn
  assert.equal(aufbewahrung({ art: "briefe", jahr: 2022, steuerjahr: 2022, abgegebenIm: null }).entbehrlichAb, "2030-01-01");
  // Kamera aus 2026, abgeschrieben bis 2033: 2033 + 3 + 4 = 31.12.2040, ein Montag. Die acht Jahre wären schon 2034 vorbei.
  assert.equal(aufbewahrung({ jahr: 2026, steuerjahr: 2033, abgegebenIm: null }).entbehrlichAb, "2041-01-01");
  const offen = aufbewahrung({ jahr: 2010, steuerjahr: 2010, abgegebenIm: 2011, nochOffen: true });
  assert.deepEqual([offen.entbehrlichAb, offen.darfWeg], [null, false]);
});

test("Nachfrage: Bekanntgabe und Frist über Weihnachten und Neujahr", () => {
  // 14.12.2026 + 4 = Freitag, 18.12. Zwei Wochen sind der 01.01.2027, Neujahr, dann Wochenende: Montag, 04.01.2027.
  const neujahr = rechne({ anfrage: anfrage() }).anfrage;
  assert.deepEqual([neujahr?.bekanntgabe, neujahr?.frist], ["2026-12-18", { ende: "2027-01-04", tageNoch: 0, vorbei: false }]);
  // 21.12. + 4 = 1. Weihnachtstag, dann Samstag und Sonntag: Montag, 28.12. Zwei Wochen später Montag, 11.01.2027.
  const weihnachten = rechne({ anfrage: anfrage({ schreibenVom: "2026-12-21" }) }).anfrage;
  assert.deepEqual([weihnachten?.bekanntgabe, weihnachten?.frist?.ende], ["2026-12-28", "2027-01-11"]);
  assert.equal(rechne({ anfrage: anfrage() }, "2027-01-05").anfrage?.frist?.vorbei, true);
});

test("Nachfrage: Ein genannter Tag bleibt, auch am Samstag", () => {
  const a = rechne({ anfrage: anfrage({ frist: "2027-01-09" }) }).anfrage;
  assert.equal(a?.frist?.ende, "2027-01-09");
  assert.match(a?.hinweise.join(" ") ?? "", /kein Werktag \(Samstag\)/);
  assert.equal(rechne({ anfrage: anfrage({ frist: null }) }).anfrage?.frist, null);
});

test("Außenprüfung: Einspruch, Vorlauf und frühestes Mitwirkungsverlangen", () => {
  // 26.01.2026 + 4 = Freitag, 30.01. Ein Monat: Den 30.02. gibt es nicht, also 28.02., ein Samstag: Montag, 02.03.2026.
  const u = rechne({ aussenpruefung: aussen() }).aussenpruefung;
  assert.deepEqual([u?.bekanntgabe, u?.einspruch.ende], ["2026-01-30", "2026-03-02"]);
  assert.match(u?.hinweise.join(" ") ?? "", /nicht geprüft wurde.*§ 153 Abs\. 4 AO/);
  // Sechs Monate bis 30.07.2026, danach ab dem 31.07.
  assert.equal(u?.verlangenAb, "2026-07-31");
  // 30.01. bis 13.02. sind 14 Tage
  const kurz = (beginn: string, grossbetrieb = false) => /kürzer als üblich/.test(rechne({ aussenpruefung: aussen({ beginn, grossbetrieb }) }).aussenpruefung?.hinweise.join(" ") ?? "");
  assert.deepEqual([kurz("2026-02-12"), kurz("2026-02-13"), kurz("2026-02-26", true), kurz("2026-02-27", true)], [true, false, true, false]);
  const frueh = (vom: string) => /früher als sechs Monate/.test(rechne({ aussenpruefung: aussen({ mitwirkungsverlangen: { vom, zugang: post, erfuelltAm: null } }) }).aussenpruefung?.hinweise.join(" ") ?? "");
  // 24.07. + 4 = 28.07., zu früh. 27.07. + 4 = 31.07., erlaubt.
  assert.deepEqual([frueh("2026-07-24"), frueh("2026-07-27")], [true, false]);
});

test("Mitwirkungsverzögerungsgeld: 75 € je vollem Tag, höchstens 150 Tage (§ 200a Abs. 2 AO)", () => {
  // 14.09.2026 + 4 = Freitag, 18.09. Ein Monat: 18.10., ein Sonntag, also Montag, 19.10.2026.
  const geld = (erfuelltAm: string | null, heute: string) => {
    const m = rechne({ aussenpruefung: aussen({ mitwirkungsverlangen: { vom: "2026-09-14", zugang: post, erfuelltAm } }) }, heute).aussenpruefung?.mitwirkung;
    assert.equal(m?.ende, "2026-10-19");
    return m?.verzoegerungsgeldCent;
  };
  const schluss = (erfuelltAm: string | null) => /Schlussbesprechung/.test(rechne({ aussenpruefung: aussen({ mitwirkungsverlangen: { vom: "2026-09-14", zugang: post, erfuelltAm } }) }).aussenpruefung?.hinweise.join(" ") ?? "");
  assert.deepEqual([schluss(null), schluss("2026-10-20")], [true, false]);
  assert.equal(geld("2026-10-19", HEUTE), 0);
  assert.equal(geld("2026-10-20", HEUTE), 7_500); // Der Tag der Erfüllung zählt mit.
  assert.equal(geld("2026-11-03", HEUTE), 112_500); // 12 Tage im Oktober und 3 im November: 15 × 75 €
  assert.equal(geld(null, "2026-10-20"), 0); // Der 20.10. ist noch nicht voll.
  assert.equal(geld(null, "2026-10-21"), 7_500);
  // 19.10.2026 + 150 Tage = 18.03.2027, voll am 19.03.: 150 × 75 € = 11.250 €. Danach steigt es nicht mehr.
  assert.equal(geld(null, "2027-03-18"), 1_117_500);
  assert.equal(geld(null, "2027-03-19"), 1_125_000);
  assert.equal(geld(null, "2027-12-01"), 1_125_000);
});

test("Berichtigung: Pflicht und Ende der Frist (§§ 153, 169, 170, 171 Abs. 9 AO)", () => {
  // Abgegeben 2024: 2024 + 4 = 31.12.2028, Sonntag, Neujahr, also Dienstag, 02.01.2029.
  const b = (rest: Daten = {}, heute = HEUTE) => {
    const e = rechne({ berichtigung: berichtigung(rest) }, heute).berichtigung;
    return [e?.anzeigen, e?.festsetzungBis, e?.abgelaufen];
  };
  assert.deepEqual(b(), [true, "2029-01-02", false]);
  assert.deepEqual(b({}, "2029-01-02"), [true, "2029-01-02", false]);
  assert.deepEqual(b({}, "2029-01-03"), [false, "2029-01-02", true]);
  // Freiwillige Erklärung für 2022: ab Ende 2022, also bis Donnerstag, 31.12.2026.
  const freiwillig = { jahr: 2022, abgegebenAm: "2024-05-02", abgabepflicht: false };
  assert.deepEqual(b(freiwillig, "2026-12-31"), [true, "2026-12-31", false]);
  assert.deepEqual(b(freiwillig, "2027-01-01"), [false, "2026-12-31", true]);
  // Anzeige am 14.11.2026: ein Jahr später ist Sonntag, 14.11.2027, also Montag, 15.11.2027.
  assert.deepEqual(b({ ...freiwillig, angezeigtAm: "2026-11-14" }), [false, "2027-11-15", false]);
  // Liegt das normale Ende später, bleibt es dabei.
  assert.deepEqual(b({ angezeigtAm: "2026-11-14" }), [false, "2029-01-02", false]);
  assert.equal(b({ steuerWar: "unklar" })[0], true);
  assert.equal(b({ steuerWar: "zu-hoch" })[0], false);
  assert.equal(b({ fehlerVon: "finanzamt" })[0], false);
});

test("Vorlagen: nur wenn sie passen, mit den eigenen Worten", () => {
  const voll = rechne({ anfrage: anfrage({ verlaengerung: { bis: "2027-02-01", grund: "Die Bank schickt den Auszug erst im Januar." } }) }).vorlagen;
  assert.match(voll.antwort.text ?? "", /1\. Wofür war die Reise\?\n {3}Für einen Auftrag\.\n {3}Anlagen: 1/);
  assert.match(voll.fristverlaengerung.text ?? "", /Frist vom 04\.01\.2027 bis zum 01\.02\.2027 zu verlängern[\s\S]*Die Bank schickt/);
  assert.equal(voll.anzeige.text, null);
  const spaet = rechne({ anfrage: anfrage({ verlaengerung: { bis: "2027-02-01", grund: "Krankheit" } }) }, "2027-01-05").vorlagen;
  assert.match(spaet.fristverlaengerung.text ?? "", /rückwirkend bis zum 01\.02\.2027/);
  const offen = rechne({ anfrage: anfrage({ fragen: [{ frage: "Warum?", antwort: null, anlagen: [] }] }) });
  assert.deepEqual([offen.vorlagen.antwort.text, offen.anfrage?.offeneFragen], [null, ["Warum?"]]);
  assert.match(offen.vorlagen.antwort.grund ?? "", /Warum\?/);

  const verschieben = aussen({ verschiebung: { bis: "2026-05-04", grund: "Operation am 10.03.2026" } });
  assert.match(rechne({ aussenpruefung: verschieben }, "2026-02-10").vorlagen.verschiebung.text ?? "", /am 09\.03\.2026 beginnen[\s\S]*auf den 04\.05\.2026[\s\S]*Operation/);
  assert.equal(rechne({ aussenpruefung: verschieben }, "2026-03-09").vorlagen.verschiebung.text, null);

  assert.match(rechne({ berichtigung: berichtigung() }).vorlagen.anzeige.text ?? "", /§ 153 AO[\s\S]*Bisher erklärt: 1\.000,00 €[\s\S]*Richtig ist: 1\.500,00 €/);
  for (const rest of [{ steuerWar: "zu-hoch" }, { fehlerVon: "finanzamt" }, { angezeigtAm: "2026-11-14" }]) assert.equal(rechne({ berichtigung: berichtigung(rest) }).vorlagen.anzeige.text, null);
});

test("Verfahrensdokumentation: Was fehlt, steht als offen da", () => {
  const beispiel = JSON.parse(readFileSync(join(resolve(import.meta.dirname, "../../.."), "beispiel/pruefung-2026.json"), "utf8"));
  const e = rechne({ verfahren: beispiel.verfahren });
  assert.equal(e.verfahrenOffen?.length, 2);
  assert.equal(e.vorlagen.verfahrensdokumentation.text?.split("[offen: bitte beschreiben]").length, 3);
  assert.match(e.vorlagen.verfahrensdokumentation.text ?? "", /01\.01\.2026: Erste Fassung/);
  bricht(datei({ verfahren: { ...beispiel.verfahren, ausschluss: { kasse: true } } }), /Registrierkasse/);
});

test("Jede Ausschlussfrage bricht ab, auch ohne Antwort", () => {
  const basis = { aufbewahrung: [unterlage({})] };
  const faelle: [object, (a: Daten) => Daten][] = [
    [PRUEFUNG_AUSSCHLUESSE, (a) => datei(basis, a)],
    [AUSSENPRUEFUNG_AUSSCHLUESSE, (a) => datei({ aussenpruefung: aussen({ ausschluss: { ...nein(AUSSENPRUEFUNG_AUSSCHLUESSE), ...a } }) })],
    [BERICHTIGUNG_AUSSCHLUESSE, (a) => datei({ berichtigung: berichtigung({ ausschluss: { ...nein(BERICHTIGUNG_AUSSCHLUESSE), ...a } }) })],
    [VERFAHREN_AUSSCHLUESSE, (a) => datei({ verfahren: { ausschluss: { ...nein(VERFAHREN_AUSSCHLUESSE), ...a } } })],
  ];
  for (const [fragen, baue] of faelle) for (const frage of Object.keys(fragen)) {
    bricht(baue({ [frage]: true }), /Nicht unterstützt: /);
    bricht(baue({ [frage]: undefined }), new RegExp(`„${frage}“ fehlt`));
  }
});

test("Widersprüche und Lücken brechen ab", () => {
  bricht(datei({}), /Es fehlt ein Abschnitt/);
  bricht(datei({ aufbewarung: [] , aufbewahrung: [] }), /gibt es hier nicht/);
  bricht(datei({ aufbewahrung: [unterlage({ jahr: 2028 })] }), /jahr/);
  bricht(datei({ aufbewahrung: [unterlage({ steuerjahr: null, abgegebenIm: null })] }), /handwerker-privat/);
  bricht(datei({ aufbewahrung: [unterlage({ abgegebenIm: 2017 })] }), /liegt vor dem „steuerjahr“/);
  bricht(datei({ aufbewahrung: [unterlage({ abgegebenIm: undefined })] }), /„abgegebenIm“ fehlt/);
  bricht(datei({ anfrage: anfrage({ schreibenVom: "2027-02-01" }) }), /Zukunft/);
  bricht(datei({ anfrage: anfrage({ zugang: { weg: "zustellung" } }) }), /förmlichen Zustellung/);
  bricht(datei({ anfrage: anfrage({ frist: "2026-12-01" }) }), /vor dem Tag des Schreibens/);
  bricht(datei({ anfrage: anfrage({ fragen: [] }) }), /leer/);
  // Vor 2025 gab es andere Regeln (Art. 97 § 37 EGAO).
  bricht(datei({ aussenpruefung: aussen({ anordnungVom: "2024-12-30" }) }), /vor 2025/);
  bricht(datei({ aussenpruefung: aussen({ beginn: "2026-01-20" }) }), /vor der Prüfungsanordnung/);
  // Wer den Fehler schon bei der Abgabe kannte, braucht Hilfe und keine Vorlage.
  bricht(datei({ berichtigung: berichtigung({ erkanntAm: "2024-08-19" }) }), /Selbstanzeige/);
  bricht(datei({ berichtigung: berichtigung({ steuer: "voranmeldung" }) }), /nicht unterstützt/);
});

test("Ab 2028 warnt das Programm vor alten Regeln", () => {
  assert.match(rechne({ aufbewahrung: [unterlage({})] }, "2028-01-03").hinweise.join(" "), /Stand 01\.01\.2027/);
  assert.doesNotMatch(rechne({ aufbewahrung: [unterlage({})] }).hinweise.join(" "), /Stand 01\.01\.2027/);
});
