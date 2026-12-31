/** Angaben, die sich widersprechen, dürfen nie still ein Ergebnis liefern. Alle Zahlen erfunden. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { berechneSondervorauszahlung, berechneVoranmeldung, bestimmeVoranmeldungspflicht, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const NEU: Felder = { ...IST, gruendung: "2026-10-01" };
const ALT: Felder = { ...IST, gruendung: "2019-04-01" };
const FREI: Felder = { nurSteuerfreieUmsaetze: true, steuerVorjahr: "0,00" };
const heilbehandlung = einnahme("steuerfrei-ohne-vorsteuer", "2027-01-15", { netto: "1000,00" });

const lies = (firma: Felder, angaben: Felder | null, buchungen: Felder[] = [], jahr = 2027) =>
  leseBuchhaltung(JSON.stringify({ ...JSON.parse(datei(jahr, firma, buchungen)), ...(angaben ? { umsatzsteuerangaben: angaben } : {}) }));
const fristen = (firma: Felder, angaben: Felder | null, jahr = 2027) => bestimmeVoranmeldungspflicht(lies(firma, angaben, [], jahr).buchhaltung);
const svz = (firma: Felder, angaben: Felder) => berechneSondervorauszahlung(lies(firma, angaben).buchhaltung);
const jeMonat = (betrag: string): Felder => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2026-${String(i + 1).padStart(2, "0")}`, betrag]));
const jeQuartal = (betrag: string): Felder => Object.fromEntries([1, 2, 3, 4].map((q) => [`2026-Q${q}`, betrag]));

test("Nur steuerfreie Umsätze: Einnahme mit Umsatzsteuer oder abgezogene Vorsteuer bricht ab", () => {
  bricht(() => lies(NEU, FREI, [einnahme("regel-19", "2027-01-15", { netto: "1000,00", steuer: "190,00" })]), /„nurSteuerfreieUmsaetze“ steht auf true, aber es gibt Einnahmen mit Umsatzsteuer: „b1“/);
  bricht(() => lies(NEU, FREI, [heilbehandlung, ausgabe("inland-19", "2027-01-15", { netto: "100,00", steuer: "19,00" })]), /hier wird Vorsteuer abgezogen: „b2“/);
  bricht(() => lies(NEU, FREI, [ausgabe("13b-eu-19", "2027-01-15", { netto: "100,00" })]), /hier wird Vorsteuer abgezogen: „b1“/);
  assert.match(lies(NEU, FREI, [einnahme("ausland", "2027-01-15", { netto: "100,00" })]).klaeren.join(), /passen vielleicht nicht dazu[^,]*[\s\S]*„b1“/);
  const ohne = lies(NEU, FREI, [heilbehandlung, ausgabe("inland-19", "2027-01-15", { netto: "100,00", steuer: "19,00", vorsteuerabzug: false })]);
  assert.deepEqual(ohne.klaeren, []);
  assert.equal(bestimmeVoranmeldungspflicht(ohne.buchhaltung).rhythmus, "quartal");
});

test("Nur steuerfreie Umsätze, aber Steuer angegeben: fristen bricht ab, sonst Rückfrage", () => {
  for (const [firma, angaben, betrag] of [
    [{ ...NEU, gruendung: "2027-01-05" }, { nurSteuerfreieUmsaetze: true, erwarteteSteuer: "12000,00" }, "12.000,00 €"],
    [NEU, { ...FREI, steuerVorjahr: "500,00" }, "500,00 €"],
    [NEU, { ...FREI, voranmeldungenVorjahr: { "2026-Q4": "300,00" } }, "300,00 €"],
  ] as [Felder, Felder, string][]) {
    const { klaeren, hinweise } = lies(firma, angaben);
    assert.ok(klaeren.some((k) => k.startsWith("Bitte klären: ") && k.includes(betrag)), betrag);
    assert.ok(hinweise.includes(klaeren[0] ?? ""), betrag);
    bricht(() => fristen(firma, angaben), /Ohne steuerpflichtige Umsätze und Vorsteuer müssten es 0,00 € sein/);
  }
});

test("Nur steuerfreie Umsätze mit § 13b-Steuer: offen statt still", () => {
  const { buchhaltung, hinweise } = lies(NEU, FREI, [heilbehandlung, ausgabe("13b-eu-19", "2027-01-15", { netto: "100,00", vorsteuerabzug: false })]);
  assert.match(hinweise.join(), /Offen: [^,]*nur steuerfreie Umsätze, schuldest aber Steuer aus „b2“/);
  assert.match(bestimmeVoranmeldungspflicht(buchhaltung).hinweise.join(), /schuldest aber Steuer aus „b2“/);
});

test("Gründer mit „befreit“: Rückfrage in jeder Auswertung, nie „nur die Jahreserklärung“", () => {
  const firma = { ...IST, gruendung: "2026-10-12", voranmeldung: "befreit" };
  for (const angaben of [{ nurSteuerfreieUmsaetze: false }, null]) {
    const { buchhaltung, klaeren } = lies(firma, angaben);
    assert.match(klaeren.join(), /2027 meldest du jeden Monat[^]*Eine Befreiung gibt es für Gründer nicht/);
    assert.throws(() => berechneVoranmeldung(buchhaltung, "2027-01"), (f: Error) => /Eine Befreiung gibt es für Gründer nicht/.test(f.message) && !/Jahreserklärung/.test(f.message));
  }
  // 2021 bis 2026 kommt eine Befreiung für Gründer auch nicht in Betracht (UStAE 18.7 Abs. 5 Satz 3).
  assert.match(lies({ ...firma, gruendung: "2025-10-12" }, null, [], 2026).klaeren.join(), /keine Befreiung/);
  // Ausnahme und echter Bescheid: Es bleibt bei der alten Meldung.
  for (const [f, a] of [[firma, FREI], [{ ...ALT, voranmeldung: "befreit" }, { steuerVorjahr: "2000,00" }]] as const) {
    bricht(() => berechneVoranmeldung(lies(f, a).buchhaltung, "2027-Q1"), /nur die Jahreserklärung/);
  }
  assert.match(lies({ ...ALT, voranmeldung: "befreit" }, { steuerVorjahr: "2000,01" }).klaeren.join(), /Befreiung gibt es in der Regel nur bis 2\.000,00 €/);
});

test("Steuer des Vorjahres und Voranmeldungen widersprechen sich", () => {
  // 12 × 1.200 = 14.400 € liegt über 9.000 €, 3.000 € darunter.
  const angaben = { steuerVorjahr: "3000,00", voranmeldungenVorjahr: jeMonat("1200,00"), sondervorauszahlungVorjahr: "0,00" };
  const muster = /„steuerVorjahr“ ist 3\.000,00 €, die Voranmeldungen 2026 ergeben zusammen 14\.400,00 €\. Davon hängt ab/;
  assert.match(lies(ALT, angaben).klaeren.join(), muster);
  assert.match(fristen(ALT, angaben).hinweise.join(), muster);
  assert.match(svz(ALT, angaben).hinweise.join(), muster);
  // 12 × 250 = 3.000 €: kein Unterschied. 12 × 260 = 3.120 €: anderer Betrag, gleicher Rhythmus.
  assert.deepEqual(lies(ALT, { ...angaben, voranmeldungenVorjahr: jeMonat("250,00") }).hinweise, []);
  const klein = lies(ALT, { ...angaben, voranmeldungenVorjahr: jeMonat("260,00") });
  assert.deepEqual(klein.klaeren, []);
  assert.match(klein.hinweise.join(), /3\.120,00 €[^]*ändert nicht, wie oft du meldest/);
  // Die abgezogene Sondervorauszahlung zählt mit: 12 × 700 = 8.400. + 1.000 = 9.400 € liegt über 9.000 €.
  assert.match(lies(ALT, { steuerVorjahr: "8400,00", voranmeldungenVorjahr: jeMonat("700,00"), sondervorauszahlungVorjahr: "1000,00" }).klaeren.join(), /9\.400,00 €/);
  // Fehlt „steuerVorjahr“, zählt die Summe: 4 × 3.000 = 12.000 €.
  assert.match(lies(ALT, { voranmeldungenVorjahr: jeQuartal("3000,00") }).klaeren.join(), /12\.000,00 €[^]*je Monat, nicht je Quartal/);
});

test("Sondervorauszahlung sagt, wenn nach den Angaben das Quartal gilt", () => {
  // 4 × 750 = 3.000. ÷ 11 = 272,73
  const angaben = { steuerVorjahr: "3000,00", voranmeldungenVorjahr: jeQuartal("750,00"), sondervorauszahlungVorjahr: "0,00" };
  const s = svz({ ...ALT, voranmeldung: "monat" }, angaben);
  assert.equal(s.betragCent, 27_273);
  assert.match(s.hinweise.join(), /Bitte klären: Bei Meldung je Quartal gibt es keine Sondervorauszahlung/);
  assert.match(s.hinweise.join(), /Danach meldest du je Quartal/);
  // Ohne „steuerVorjahr“ zählt die Summe der Voranmeldungen.
  const { steuerVorjahr: _, ...ohne } = angaben;
  assert.match(svz({ ...ALT, voranmeldung: "monat" }, ohne).hinweise.join(), /Bitte klären: Bei Meldung je Quartal/);
  // 4 × 2.750 = 11.000 € liegt über 9.000 €: Monat stimmt.
  assert.doesNotMatch(svz({ ...ALT, voranmeldung: "monat" }, { ...angaben, steuerVorjahr: "11000,00", voranmeldungenVorjahr: jeQuartal("2750,00") }).hinweise.join(), /Bitte klären/);
});

test("Sondervorauszahlung in der Datei weicht vom gerechneten Betrag ab", () => {
  // 12 × 1.100 = 13.200. ÷ 11 = 1.200
  const mit = (betrag: string) => svz({ ...ALT, voranmeldung: "monat", dauerfristverlaengerung: true, sondervorauszahlung: betrag }, { steuerVorjahr: "13200,00", voranmeldungenVorjahr: jeMonat("1100,00"), sondervorauszahlungVorjahr: "0,00" }).hinweise.join();
  assert.match(mit("500,00"), /stehen 500,00 €, gerechnet sind 1\.200,00 €/);
  assert.doesNotMatch(mit("1200,00"), /gerechnet sind/);
});

test("Sonderfall: Voranmeldung warnt, Organschaft bricht ab", () => {
  const gmbh = { ...ALT, rechtsform: "gmbh", gruendung: "2020-10-01" };
  for (const sonderfall of ["vorratsgesellschaft", "firmenmantel", "umwandlung"]) {
    const { klaeren, buchhaltung } = lies(gmbh, { sonderfall });
    assert.match(klaeren.join(), new RegExp(`Sonderfall „${sonderfall}“[^]*Meldung je Monat`));
    assert.equal(berechneVoranmeldung(buchhaltung, "2027-Q1").frist.faellig, "2027-04-12");
  }
  bricht(() => berechneVoranmeldung(lies(gmbh, { sonderfall: "organschaft" }).buchhaltung, "2027-Q1"), /organschaft/);
  assert.deepEqual(lies(gmbh, { sonderfall: "keiner" }).klaeren, []);
});

test("Beginn passt nicht zu Vorjahr oder Einnahmen", () => {
  const firma = { ...IST, voranmeldung: "monat", gruendung: "2027-03-01" };
  assert.match(lies(firma, { steuerVorjahr: "500,00" }).klaeren.join(), /erst 2027 angefangen, für 2026 ist aber Umsatzsteuer angegeben/);
  assert.deepEqual(lies(firma, { steuerVorjahr: "0,00" }).klaeren, []);
  assert.match(lies(firma, null, [einnahme("regel-19", "2027-02-10", { netto: "100,00", steuer: "19,00" })]).klaeren.join(), /vor dem Beginn der Tätigkeit am 01\.03\.2027: „b1“/);
  assert.match(lies(ALT, { steuerVorjahr: "0,00", erwarteteSteuer: "10,00" }).hinweise.join(), /„erwarteteSteuer“ zählt nur bei Beginn in 2027/);
});

test("Überschuss im Jahr des Beginns: Meldung je Monat ist wählbar", () => {
  const h = (erwarteteSteuer: string) => fristen({ ...IST, gruendung: "2026-02-01" }, { erwarteteSteuer, nurSteuerfreieUmsaetze: false }, 2026).hinweise.join();
  assert.match(h("-9500,00"), /erwartete Überschuss für 2026[^]*18\.7 Abs\. 5 Satz 7/);
  assert.doesNotMatch(h("-9000,00"), /§ 18 Abs\. 2a/);
  const alt = fristen(ALT, { steuerVorjahr: "-9500,00" }).hinweise.join();
  assert.match(alt, /10\.02\.2027[^]*Dauerfristverlängerung für die Abgabe bleibt möglich/);
});

test("„voranmeldung“ fehlt: Die Meldung sagt, wie es weitergeht", () => {
  const { voranmeldung: _, ...ohne } = ALT;
  bricht(() => lies(ohne, null), /„voranmeldung“ fehlt[^]*vorläufig „quartal“ ein und ruf „pnpm steuern fristen“ auf/);
});

test("2025 und 2026 ohne „umsatzsteuerangaben“ und Kleinunternehmer: keine neuen Rückfragen", () => {
  for (const jahr of [2025, 2026]) for (const voranmeldung of ["monat", "quartal"]) {
    assert.deepEqual(lies({ ...IST, voranmeldung, gruendung: `${jahr}-02-01` }, null, [], jahr).hinweise, []);
  }
  assert.deepEqual(lies({ ...KLEIN, gruendung: "2026-10-01" }, null).hinweise, []);
});

test("Weicht die Datei vom ermittelten Zeitraum ab, steht es immer in den Hinweisen", () => {
  let verglichen = 0;
  for (const jahr of [2025, 2026, 2027]) for (const beginn of [jahr - 5, jahr - 1, jahr]) for (const frei of [true, false]) {
    for (const steuer of ["-9500,00", "0,00", "2000,00", "2000,01", "9000,00", "9000,01", "30000,00"]) for (const voranmeldung of ["monat", "quartal", "befreit"]) {
      const angaben = { nurSteuerfreieUmsaetze: frei, ...(beginn === jahr ? { erwarteteSteuer: steuer } : { steuerVorjahr: steuer }) };
      if (frei && steuer !== "0,00") continue;
      const { buchhaltung, hinweise } = lies({ ...IST, voranmeldung, gruendung: `${beginn}-01-01` }, angaben, [], jahr);
      const p = bestimmeVoranmeldungspflicht(buchhaltung);
      const passt = voranmeldung === "befreit" ? p.befreiungMoeglich : p.rhythmus === voranmeldung;
      assert.equal(hinweise.length === 0, passt, JSON.stringify([jahr, beginn, angaben, voranmeldung, hinweise]));
      assert.ok(hinweise.every((h) => p.hinweise.includes(h)));
      verglichen++;
    }
  }
  assert.equal(verglichen, 3 * 3 * 3 * 8);
});
