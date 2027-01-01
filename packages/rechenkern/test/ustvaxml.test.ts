import assert from "node:assert/strict";
import { test } from "node:test";
import { berechneVoranmeldung, erstelleVoranmeldungXml, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

const MIT = { ...IST, steuernummer: "9999012345678" };
type Felder = Record<string, unknown>;

function xml(zeitraum: string, firma: Felder, buchungen: Felder[]): string {
  const { buchhaltung } = leseBuchhaltung(datei(Number(zeitraum.slice(0, 4)), firma, buchungen));
  return erstelleVoranmeldungXml(berechneVoranmeldung(buchhaltung, zeitraum), buchhaltung.firma);
}
const felder = (text: string): string[] => [...text.matchAll(/<(Kz\d+|Zeitraum|Jahr|Steuernummer)>([^<]*)</g)].map((m) => `${m[1]}=${m[2]}`);

test("XML: volle Euro ohne Cent, Steuer mit Punkt, Reihenfolge nach Kennzahl", () => {
  const text = xml("2026-Q1", MIT, [
    einnahme("regel-19", "2026-01-10", { netto: "1000,60", steuer: "190,11" }),
    einnahme("regel-7", "2026-03-10", { netto: "200,99", steuer: "14,07" }),
    ausgabe("inland-19", "2026-01-20", { netto: "2000,00", steuer: "380,00" }),
    ausgabe("13b-eu-19", "2026-02-02", { netto: "100,50", steuer: "0,00" }),
  ]);
  // 1000 × 19 % + 200 × 7 % = 204,00. § 13b: 100,50 × 19 % = 19,10, auch als Vorsteuer. 204,00 − 380,00 = −176,00
  assert.deepEqual(felder(text), ["Jahr=2026", "Zeitraum=41", "Steuernummer=9999012345678", "Kz46=100", "Kz47=19.10", "Kz66=380.00", "Kz67=19.10", "Kz81=1000", "Kz83=-176.00", "Kz86=200"]);
  assert.ok(text.startsWith('<?xml version="1.0" encoding="ISO-8859-15" standalone="no"?>\n<Anmeldungssteuern xmlns="http://finkonsens.de/elster/elsteranmeldung/ustva/v2026" version="2026">'));
  assert.match(text, /^[\x00-\x7f]*$/); // gilt so auch als ISO-8859-15
});

test("XML: Monat, Nullmeldung nur mit Kennzahl 83, Grundlage 0 nur neben ihrer Steuer", () => {
  assert.deepEqual(felder(xml("2025-12", { ...MIT, voranmeldung: "monat" }, [])), ["Jahr=2025", "Zeitraum=12", "Steuernummer=9999012345678", "Kz83=0.00"]);
  // 0,90 € sind 0 volle Euro. Die Steuer von 0,17 € steht trotzdem da, deshalb auch die 0.
  const klein = felder(xml("2026-Q2", MIT, [ausgabe("13b-eu-19", "2026-04-02", { netto: "0,90", steuer: "0,00" }), einnahme("regel-19", "2026-04-02", { netto: "0,50", steuer: "0,10" })]));
  assert.deepEqual(klein.slice(3), ["Kz46=0", "Kz47=0.17", "Kz67=0.17", "Kz83=0.00"]);
});

test("XML: Abbruch ohne Steuernummer, ohne Pflicht zur Abgabe und ohne belegtes Schema", () => {
  bricht(() => xml("2026-Q1", IST, []), /fehlt „steuernummer“/);
  bricht(() => xml("2026-Q1", { ...MIT, steuernummer: "12/345/67890" }, []), /13-stellige/);
  bricht(() => xml("2026-Q1", { ...KLEIN, steuernummer: "9999012345678" }, []), /Keine XML-Datei/);
  bricht(() => xml("2027-Q1", MIT, []), /2027 ist das amtliche Format/);
});
