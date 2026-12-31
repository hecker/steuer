import assert from "node:assert/strict";
import { test } from "node:test";
import { SteuernFehler, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, am, anlage, ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

const lies = (firma: Record<string, unknown>, ...b: Record<string, unknown>[]) => leseBuchhaltung(datei(2026, firma, b));
const gut = einnahme("regel-19", "2026-02-01", { netto: "100,00", steuer: "19,00" });

test("Brutto allein: Steuer wird herausgerechnet", () => {
  // 119,99 / 1,19: Steuer 19,158 → 19,16, netto 100,83
  const [b] = lies(IST, einnahme("regel-19", "2026-02-01", { brutto: "119,99" })).buchhaltung.buchungen;
  assert.ok(b?.art === "einnahme");
  assert.deepEqual([b.netto, b.steuer], [10083, 1916]);
});

test("Ungültige Dateien brechen ab", () => {
  bricht(() => leseBuchhaltung("{"), /./);
  bricht(() => leseBuchhaltung("[]"), /Objekt/);
  bricht(() => leseBuchhaltung('{"format":"x"}'), /Unbekanntes Format/);
  bricht(() => leseBuchhaltung('{"format":"steuern-buchungen/1","jahr":2026,"jahr":2025}'), /jahr/);
  bricht(() => leseBuchhaltung(datei(2024, IST, [gut])), /2024/);
  bricht(() => leseBuchhaltung(datei(2028, IST, [gut])), /2028/);
});

test("Ungültige Buchungen brechen ab", () => {
  const faelle: [Record<string, unknown>, RegExp][] = [
    [{ ...gut, netto: 100 }, /Anführungszeichen/],
    [{ ...gut, netto: "1.100,00" }, /Tausenderpunkt/],
    [{ ...gut, steuer: "19,03" }, /passt nicht zu 19 %/],
    [{ ...gut, steuer: undefined }, /„steuer“/],
    [{ ...gut, steuersatz: 19 }, /„steuersatz“ gibt es hier nicht/],
    [{ ...gut, steuerfall: "regel-16" }, /nicht unterstützt/],
    [{ ...gut, zahlungsdatum: undefined }, /offene Rechnungen null/],
    [{ ...gut, leistungsdatum: "2026-02-30" }, /gültiges Datum/],
    [{ ...gut, netto: "-100,00", steuer: "-19,00" }, /korrektur/],
    [{ ...gut, art: "spende" }, /nicht unterstützt/],
    [{ ...gut, steuerfall: "eu-leistung", steuer: undefined }, /USt-IdNr/],
    [{ ...gut, steuerfall: "eu-leistung", steuer: undefined, ustIdKunde: "DE123456789" }, /aus dem EU-Ausland/],
    [{ ...gut, steuerfall: "kleinunternehmer", steuer: undefined }, /passt nicht zur Firma/],
    [ausgabe("13b-eu-19", "2026-02-01", { netto: "100,00", steuer: "19,00" }), /keine Umsatzsteuer auf der Rechnung/],
    [ausgabe("ohne-umsatzsteuer", "2026-02-01", { netto: "60,00", kategorie: "geschenke" }), /empfaenger/],
    [ausgabe("ohne-umsatzsteuer", "2026-02-01", { netto: "50,01", kategorie: "geschenke", empfaenger: "Kundin" }), /Geschenke/],
    [anlage("2026-02-01", { netto: "2000,00", steuer: "380,00", abschreibung: "degressiv" }), /nicht unterstützt/],
    [anlage("2026-02-01", { netto: "2000,00", steuer: "380,00", abschreibung: "linear" }), /nutzungsdauerJahre/],
  ];
  for (const [b, muster] of faelle) bricht(() => lies(IST, b), muster);
  bricht(() => lies(IST, { ...gut, id: "x" }, { ...gut, id: "x" }), /mehrfach/);
});

test("Alle Fehler werden auf einmal gemeldet", () => {
  assert.throws(() => lies(IST, { ...gut, netto: "1" }, { ...gut, rechnungsdatum: "gestern" }), (f) => f instanceof SteuernFehler && f.meldungen.length === 2);
});

test("Rundung auf der Rechnung: bis 2 Cent gelten", () => {
  assert.doesNotThrow(() => lies(IST, { ...gut, steuer: "19,02" }));
});

test("Kleinunternehmer: Grenzen 2026", () => {
  const umsatz = (netto: string) => einnahme("kleinunternehmer", "2026-02-01", { netto });
  assert.deepEqual(lies(KLEIN, umsatz("25000,00")).hinweise, []);
  assert.match(lies(KLEIN, umsatz("25000,01")).hinweise.join(), /Ab 2027/);
  assert.doesNotThrow(() => lies(KLEIN, umsatz("100000,00")));
  bricht(() => lies(KLEIN, umsatz("100000,01")), /überschreiten/);
  assert.doesNotThrow(() => lies({ ...KLEIN, gesamtumsatzVorjahr: "25000,00" }, umsatz("1,00")));
  bricht(() => lies({ ...KLEIN, gesamtumsatzVorjahr: "25000,01" }, umsatz("1,00")), /gilt 2026 nicht/);
  bricht(() => lies({ ...KLEIN, gesamtumsatzVorjahr: undefined }, umsatz("1,00")), /gesamtumsatzVorjahr/);
  // Im Gründungsjahr gilt die Grenze von 25.000 € schon laufend.
  const neu = { ...KLEIN, gesamtumsatzVorjahr: undefined, gruendung: "2026-01-15" };
  assert.doesNotThrow(() => lies(neu, umsatz("25000,00")));
  bricht(() => lies(neu, umsatz("25000,01")), /überschreiten/);
  bricht(() => lies(KLEIN, gut), /Kleinunternehmer nicht unterstützt/);
  bricht(() => lies({ ...KLEIN, voranmeldung: "befreit" }, umsatz("1,00")), /quartal/);
});

test("Datum weit außerhalb des Jahres", () => {
  bricht(() => lies(IST, { ...gut, ...am("2036-02-01") }), /nach 2027/);
  assert.match(lies(IST, { ...gut, ...am("2025-02-01") }).hinweise.join(), /Kein Datum liegt in 2026/);
});

test("Anlagegut: unplausibles Anschaffungsjahr gibt einen Hinweis", () => {
  const hinweise = (tag: string, rest: Record<string, unknown>) =>
    lies(IST, anlage(tag, { netto: "1300,00", steuer: "247,00", abschreibung: "linear", nutzungsdauerJahre: 13, kaufAlsKleinunternehmer: false, ...rest })).hinweise.join("\n");
  // Tippfehler 2006 statt 2026, einmal nur beim Leistungsdatum, einmal überall
  assert.match(hinweise("2026-03-01", { leistungsdatum: "2006-03-01" }), /Anschaffungsjahr 2006[\s\S]*voll abgeschrieben/);
  assert.match(hinweise("2006-03-01", {}), /^[^\n]*Angeschafft 2006 und vor 2026 schon voll abgeschrieben[^\n]*$/);
  assert.match(hinweise("2026-03-01", { leistungsdatum: "2024-03-01" }), /^[^\n]*Anschaffungsjahr 2024[^\n]*$/);
  assert.match(hinweise("2025-03-01", { abschreibung: "digital-1-jahr", nutzungsdauerJahre: undefined }), /voll abgeschrieben/);
  // 13 Jahre ab Januar 2013 enden im Dezember 2025, ab Februar 2013 im Januar 2026
  assert.match(hinweise("2013-01-15", {}), /voll abgeschrieben/);
  assert.equal(hinweise("2013-02-15", {}), "");
  assert.equal(hinweise("2026-01-05", { leistungsdatum: "2025-12-20" }), "");
});

test("USt-IdNr. des Kunden: nur EU-Ausland, Nordirland nur bei Waren", () => {
  const an = (steuerfall: string, ustIdKunde: string) => () => lies(IST, einnahme(steuerfall, "2026-02-01", { netto: "100,00", ustIdKunde }));
  for (const nummer of ["CHE123456789", "GB123456789", "GR123456789", "XI123456789"]) bricht(an("eu-leistung", nummer), /aus dem EU-Ausland/);
  bricht(an("eu-lieferung", "GB123456789"), /aus dem EU-Ausland/);
  an("eu-leistung", "EL123456789")();
  an("eu-lieferung", "XI123456789")();
});

test("Zahlbetrag: größer als null, bei Korrektur negativ", () => {
  const us = (rest: Record<string, unknown>) => () => lies(IST, ausgabe("13b-drittland-19", "2026-03-01", { netto: "100,00", ...rest }));
  bricht(us({ zahlbetrag: "0,00" }), /größer als 0,00/);
  bricht(us({ zahlbetrag: "-90,00" }), /größer als 0,00/);
  bricht(us({ netto: "-100,00", korrektur: true, zahlbetrag: "90,00" }), /negativ/);
});

test("Anlagegut mit selbst berechneter Steuer ohne Vorsteuerabzug bricht ab", () => {
  for (const steuerfall of ["eu-erwerb-19", "13b-drittland-19"]) {
    const rest = { steuerfall, netto: "1000,00", abschreibung: "digital-1-jahr" };
    lies(IST, anlage("2026-02-01", rest));
    bricht(() => lies(IST, anlage("2026-02-01", { ...rest, vorsteuerabzug: false })), /Anschaffungskosten fehlen/);
  }
});
