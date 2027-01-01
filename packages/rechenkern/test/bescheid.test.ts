import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Bescheidvergleich, leseBescheid, vergleicheBescheid } from "../src/index.ts";
import { plusMonate } from "../src/gemeinsam/datum.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const EST = { steuer: "einkommensteuer", erklaert: "1000,00", festgesetzt: "1100,00", bezahlt: "400,00" };
const datei = (bescheiddatum: string, bekanntgabe: Felder, rest: Felder = {}): string => JSON.stringify({
  format: "steuern-bescheid/1", name: "Test (erfunden)", jahr: 2024, bescheiddatum, bekanntgabe, rechtsbehelfsbelehrung: true, steuern: [EST], positionen: [], ...rest,
});
const vergleich = (bescheiddatum: string, bekanntgabe: Felder, rest: Felder = {}, heute = "2027-12-31"): Bescheidvergleich => vergleicheBescheid(leseBescheid(datei(bescheiddatum, bekanntgabe, rest)), heute);
/** [Bekanntgabe, Ende der Einspruchsfrist] */
const tage = (b: Bescheidvergleich): string[] => [b.bekanntgabe.ende, b.einspruch.ende];
const post = (tag: string): Bescheidvergleich => vergleich(tag, { weg: "post-inland", aufgabeZurPost: tag });

test("Monate weiterzählen: fehlt der Tag, gilt der letzte des Monats", () => {
  assert.equal(plusMonate("2026-01-31", 1), "2026-02-28");
  assert.equal(plusMonate("2026-12-15", 1), "2027-01-15");
  assert.equal(plusMonate("2028-02-29", 12), "2029-02-28");
});

test("Beispiel: Spende nicht anerkannt, Fristende am Sonntag", () => {
  const b = vergleicheBescheid(leseBescheid(readFileSync(new URL("../../../beispiel/bescheid-2025.json", import.meta.url), "utf8")), "2026-10-19");
  // Montag 14.09.2026 + 4 = Freitag 18.09. Ein Monat später ist Sonntag, der 18.10., also Montag.
  assert.deepEqual(tage(b), ["2026-09-18", "2026-10-19"]);
  assert.equal(b.einspruch.verschobenWegen, "Sonntag");
  assert.deepEqual([b.einspruch.vorbei, b.einspruch.tageNoch], [false, 0]);
  const [est, soli] = b.steuern;
  // 7.690 - 7.587 = 103 mehr. 7.690 - 6.000 = 1.690
  assert.deepEqual([est?.unterschiedCent, est?.restCent, est?.zahlungBis], [10300, 169000, "2026-10-19"]);
  assert.deepEqual([soli?.restCent, soli?.zahlungBis], [0, null]);
  assert.equal(b.positionen[1]?.unterschiedCent, -30000);
  assert.match(b.hinweise.join(), /verschiebt die Zahlung nicht/);
});

test("Brief im Inland: Wochenende, Feiertag und Monatsende", () => {
  assert.deepEqual(tage(post("2026-03-10")), ["2026-03-16", "2026-04-16"]); // 14.03. ist ein Samstag
  assert.deepEqual(tage(post("2026-03-30")), ["2026-04-07", "2026-05-07"]); // 03.04. Karfreitag, 06.04. Ostermontag
  assert.deepEqual(tage(post("2026-03-28")), ["2026-04-01", "2026-05-04"]); // 01.05. Feiertag am Freitag, dann Wochenende
  assert.deepEqual(tage(post("2026-03-27")), ["2026-03-31", "2026-04-30"]); // Den 31.04. gibt es nicht
  assert.deepEqual(tage(post("2025-01-27")), ["2025-01-31", "2025-02-28"]);
});

test("Brief ins Ausland: ein Monat statt vier Tage", () => {
  // 31.01. + 1 Monat = 28.02.2026, ein Samstag, also 02.03.
  assert.deepEqual(tage(vergleich("2026-01-31", { weg: "post-ausland", aufgabeZurPost: "2026-01-31" })), ["2026-03-02", "2026-04-02"]);
});

test("Elektronisch: 2025 zählt die Benachrichtigung, ab 2026 die Bereitstellung", () => {
  assert.deepEqual(tage(vergleich("2025-12-05", { weg: "elektronisch", benachrichtigt: "2025-12-05" })), ["2025-12-09", "2026-01-09"]);
  assert.deepEqual(tage(vergleich("2026-06-11", { weg: "elektronisch", bereitgestellt: "2026-06-11" })), ["2026-06-15", "2026-07-15"]);
  // 10.02.2027 + 4 = 14.02., ein Sonntag
  assert.deepEqual(tage(vergleich("2027-02-10", { weg: "elektronisch", bereitgestellt: "2027-02-10" })), ["2027-02-15", "2027-03-15"]);
  bricht(() => vergleich("2025-12-05", { weg: "elektronisch", bereitgestellt: "2025-12-05" }), /„benachrichtigt“ fehlt/);
  bricht(() => vergleich("2026-06-11", { weg: "elektronisch", benachrichtigt: "2026-06-11" }), /„bereitgestellt“ fehlt/);
  bricht(() => vergleich("2025-12-30", { weg: "elektronisch", benachrichtigt: "2026-01-02" }), /nicht eindeutig/);
  bricht(() => vergleich("2026-01-02", { weg: "elektronisch", bereitgestellt: "2025-12-30" }), /nicht eindeutig/);
});

test("Ohne Rechtsbehelfsbelehrung ein Jahr, mit Warnung und Feiertag einzelner Länder", () => {
  const b = vergleich("2026-09-14", { weg: "post-inland", aufgabeZurPost: null }, { rechtsbehelfsbelehrung: false });
  // 18.09.2027 ist ein Samstag, also Montag, 20.09., in Thüringen Weltkindertag
  assert.deepEqual(tage(b), ["2026-09-18", "2027-09-20"]);
  assert.equal(b.einspruch.grundlage, "jahr");
  const hinweise = b.hinweise.join("\n");
  assert.match(hinweise, /schon am 19\.10\.2026/);
  assert.match(hinweise, /Poststempel ist nicht angegeben/);
  assert.match(hinweise, /Weltkindertag/);
});

test("Später angekommen: der sichere Tag bleibt, der mögliche steht im Hinweis", () => {
  // Freitag 25.09. + 1 Monat = Sonntag 25.10., also 26.10.
  const b = vergleich("2026-09-14", { weg: "post-inland", aufgabeZurPost: "2026-09-14", angekommen: "2026-09-25" });
  assert.equal(b.einspruch.ende, "2026-10-19");
  assert.match(b.hinweise.join(), /bis 26\.10\.2026/);
  const frueh = vergleich("2026-09-14", { weg: "post-inland", aufgabeZurPost: "2026-09-14", angekommen: "2026-09-15" });
  assert.doesNotMatch(frueh.hinweise.join(), /kam erst/);
});

test("Frist vorbei am Tag danach", () => {
  const b = vergleich("2026-09-14", { weg: "post-inland", aufgabeZurPost: null }, {}, "2026-10-20");
  assert.deepEqual([b.einspruch.vorbei, b.einspruch.tageNoch], [true, -1]);
  assert.match(b.hinweise[0] ?? "", /vorbei/);
});

test("Umsatzsteuer als Erstattung, Messbetrag ohne Zahlung, Abrechnung passt nicht", () => {
  const b = vergleich("2026-09-14", { weg: "post-inland", aufgabeZurPost: null }, { steuern: [
    { steuer: "umsatzsteuer", erklaert: "-37,62", festgesetzt: "-20,00", bezahlt: "5,00", restLautBescheid: "-20,00" },
    { steuer: "gewerbesteuermessbetrag", erklaert: "1792,00", festgesetzt: "1792,00" },
  ] });
  const [ust, mess] = b.steuern;
  assert.deepEqual([ust?.unterschiedCent, ust?.restCent, ust?.zahlungBis], [1762, -2500, null]); // -20,00 - 5,00
  assert.deepEqual([mess?.unterschiedCent, mess?.restCent], [0, null]);
  assert.match(b.hinweise.join(), /nennt -20,00 €.*ergeben sich -25,00 €/);
  assert.doesNotMatch(b.hinweise.join(), /verschiebt die Zahlung/);
});

test("Unklares bricht mit einer Nachfrage ab", () => {
  const brief = { weg: "post-inland", aufgabeZurPost: null };
  bricht(() => vergleich("2026-09-14", { weg: "unklar" }), /Kam der Bescheid mit der Post/);
  bricht(() => vergleich("2026-09-14", { weg: "zustellung" }), /gelben Umschlag/);
  bricht(() => vergleich("2026-09-14", { weg: "post-inland" }), /„aufgabeZurPost“ fehlt/);
  bricht(() => vergleich("2026-09-14", { weg: "post-inland", aufgabeZurPost: "2026-11-14" }), /mehr als 31 Tage/);
  bricht(() => vergleich("2026-09-14", { ...brief, angekommen: "2026-09-01" }), /vor dem Versand/);
  bricht(() => vergleich("2026-09-14", brief, { rechtsbehelfsbelehrung: undefined }), /„rechtsbehelfsbelehrung“ fehlt/);
  bricht(() => vergleich("2026-09-14", brief, { steuern: [] }), /Mindestens eine/);
  bricht(() => vergleich("2026-09-14", brief, { steuern: [EST, EST] }), /doppelt/);
  bricht(() => vergleich("2026-09-14", brief, { steuern: [{ ...EST, steuer: "gewerbesteuer" }] }), /wird nicht unterstützt/);
  bricht(() => vergleich("2026-09-14", brief, { steuern: [{ ...EST, steuer: "gewerbesteuermessbetrag" }] }), /wird nicht bezahlt/);
  bricht(() => vergleich("2026-09-14", brief, {}, "2026-09-01"), /in der Zukunft/);
  bricht(() => vergleich("2024-12-20", brief), /2024 wird nicht unterstützt/);
});
