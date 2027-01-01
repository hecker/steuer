import assert from "node:assert/strict";
import { test } from "node:test";
import { mitTarifquellen, tarifjahr, weitergeltenderTarif } from "../src/einkommensteuer/tarif.ts";
import { freibetragAnteile } from "../src/einkommensteuer/freibetrag.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import {
  LIQUIDATION_AUSSCHLUESSE, VERKAUF_AUSSCHLUESSE, VERKAUF_AUSSCHLUESSE_PRIVAT, WEGZUG_AUSSCHLUESSE, berechneFirmenverkauf, berechneLiquidation, berechneWegzug,
} from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const nein = (fragen: object): Felder => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));

/** Stammkapital 120.000 €, Rückzahlung zum Nennbetrag an zwei Gesellschafter. Der Gewinn ist Nennbetrag minus Anschaffungskosten. */
const aufloesung = (nennbetrag: string, rest: string, anschaffungskosten: string) => berechneLiquidation(JSON.stringify({
  format: "steuern-liquidation/1", firma: "Erfunden GmbH", rechtsform: "gmbh", stammkapital: "120000,00", einlagekonto: "0,00", sonderausweis: "0,00",
  verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", letzterAbschluss: "2025-12-31", beschluss: "2025-12-20", aufloesung: "2026-01-01",
  glaeubigeraufruf: "2026-01-12", verteilung: "2027-02-01", abschluesse: "kalenderjahr", hebesaetze: { 2026: 400, 2027: 400 }, vermoegen: [{ name: "Konto", art: "bank", buchwert: "120000,00" }], schulden: [], vorgaenge: [],
  gesellschafter: [[nennbetrag, anschaffungskosten], [rest, rest]].map(([n, a], i) => ({ name: `Person ${i}`, art: "mensch", nennbetrag: n, anschaffungskosten: a, eingebrachtAm: null, kirchensteuer: false, verlustZaehlt: true })),
  ausschluss: nein(LIQUIDATION_AUSSCHLUESSE),
}), "2027-01-01").gesellschafter[0]?.freibetragCent;

const verkauf = (nennbetrag: string, gewinn: string) => berechneFirmenverkauf(JSON.stringify({
  format: "steuern-firmenverkauf/1", gesellschaft: "Erfunden GmbH", stammkapital: "120000,00", nennbetrag, uebergang: "2026-06-30", kaufpreis: gewinn, verkaufskosten: "0,00", anschaffungskosten: "0,00",
  verkaeufer: "privat", privat: { hoechsterAnteil: "50", zusammen: false, zuVersteuern: "80000,00" }, ausschluss: { ...nein(VERKAUF_AUSSCHLUESSE), ...nein(VERKAUF_AUSSCHLUESSE_PRIVAT) },
}), null, "2027-01-15").privat?.freibetragCent;

const umzug = (anteil: Felder, gewinn = "210,00") => berechneWegzug(JSON.stringify({
  format: "steuern-wegzug/1", name: "Test (erfunden)", umzug: { letzterTag: "2026-06-30", land: "Testland" }, wohnzeiten: [{ von: "1990-01-01", bis: "2026-06-30" }], rueckkehrregelGenutzt: false, einkommen: null,
  anteile: [{ gesellschaft: "Erfunden GmbH", sitz: "inland", leitung: "nicht", hoechsterAnteil: "50", ausEinbringung: false, anschaffungskosten: "0,00", wert: gewinn, wertGrundlage: "Gutachten (erfunden)", vorbesitzer: [], ...anteil }],
  rueckkehr: null, bescheid: null, ausschluss: nein(WEGZUG_AUSSCHLUESSE),
}));
const beimUmzug = (...werte: Parameters<typeof umzug>) => umzug(...werte).anteile[0]?.freibetragCent;
const GERUNDET = /als Prozentzahl in der Datei/;

test("Freibetrag nach § 17 Abs. 3 EStG, von Hand gerechnet", () => {
  const zehntel = { teil: 2_500_00, ganzes: 25_000_00 };
  // Zehn Prozent: 906 Freibetrag, Grenze 3.610
  assert.deepEqual(freibetragAnteile(361_000, zehntel, 2026), { anteil: 90_600, bleibt: 90_600 });
  assert.deepEqual(freibetragAnteile(361_001, zehntel, 2026), { anteil: 90_600, bleibt: 90_599 });
  assert.deepEqual(freibetragAnteile(451_600, zehntel, 2026), { anteil: 90_600, bleibt: 0 });
  assert.deepEqual(freibetragAnteile(500, zehntel, 2025), { anteil: 90_600, bleibt: 500 });
  assert.deepEqual(freibetragAnteile(0, zehntel, 2027), { anteil: 90_600, bleibt: 0 });
  bricht(() => freibetragAnteile(0, zehntel, 2028), /2028 wird nicht unterstützt/);
});

test("Verkauf, Auflösung und Umzug rechnen denselben Freibetrag", () => {
  // 1.210 von 120.000: 9.060 × 121 / 12.000 = 91,355, gerundet 91,36. Gewinn 210, davon 60 % = 126
  assert.deepEqual([aufloesung("1210,00", "118790,00", "1000,00"), verkauf("1210,00", "210,00"), beimUmzug({ nennbetrag: "1210,00", stammkapital: "120000,00" })], [9_136, 9_136, 9_136]);
  // Ein Drittel: Freibetrag 3.020, Grenze 12.033,33. Gewinn 22.000, davon 60 % = 13.200, also 1.166,67 darüber. Es bleiben 1.853,33
  assert.deepEqual([aufloesung("40000,00", "80000,00", "18000,00"), verkauf("40000,00", "22000,00"), beimUmzug({ nennbetrag: "40000,00", stammkapital: "120000,00" }, "22000,00")], [185_333, 185_333, 185_333]);
});

test("Umzug: gerundete Prozentzahl geht weiter, mit Hinweis auf den Nennbetrag", () => {
  // 1,008333 % von 9.060 = 91,35497: einen Cent weniger als mit dem Nennbetrag
  const gerundet = umzug({ anteil: "1,008333" });
  assert.equal(gerundet.anteile[0]?.freibetragCent, 9_135);
  assert.ok(gerundet.hinweise.some((h) => GERUNDET.test(h)));
  // "33" kann ein Drittel sein: 2.989,80 statt 3.020 Freibetrag. Nur 100 % sind sicher genau.
  const volle = umzug({ anteil: "33" }, "10000,00");
  assert.equal(volle.anteile[0]?.freibetragCent, 298_980);
  assert.ok(volle.hinweise.some((h) => GERUNDET.test(h)));
  assert.ok(!umzug({ anteil: "100", hoechsterAnteil: "100" }).hinweise.some((h) => GERUNDET.test(h)));
  // Auch bei 1 Mio. € Stammkapital ist der Nennbetrag keine Prozentzahl
  assert.ok(!umzug({ nennbetrag: "12345,00", stammkapital: "1000000,00" }).hinweise.some((h) => GERUNDET.test(h)));
});

test("Umzug: Nennbetrag oder Prozent, nie beides", () => {
  const nennbetrag = { nennbetrag: "40000,00", stammkapital: "120000,00" };
  bricht(() => umzug({ ...nennbetrag, anteil: "33,33" }), /nicht beides/);
  bricht(() => umzug({ nennbetrag: "40000,00" }), /stammkapital/);
  bricht(() => umzug({ stammkapital: "40000,00" }), /nennbetrag/);
  bricht(() => umzug({ nennbetrag: "0,00", stammkapital: "120000,00" }), /größer als 0,00/);
  bricht(() => umzug({ nennbetrag: "120000,01", stammkapital: "120000,00", hoechsterAnteil: "100" }), /höher als „stammkapital“/);
  bricht(() => umzug({}), /anteil/);
  // Der höchste Anteil darf gerundet sein, aber nicht kleiner
  assert.equal(umzug({ ...nennbetrag, hoechsterAnteil: "33,33" }).anteile[0]?.anteil, 33_333_333);
  bricht(() => umzug({ ...nennbetrag, hoechsterAnteil: "33,32" }), /hoechsterAnteil/);
});

test("Umzug: knapp unter 1 % bleibt unter 1 %", () => {
  // 999.999,99 von 100 Mio. sind 0,99999999 %, abgerundet 0,999999 %
  const a = (nennbetrag: string) => umzug({ nennbetrag, stammkapital: "99999999,00", hoechsterAnteil: "0,999999" }).anteile[0]?.betroffen;
  assert.equal(a("999999,98"), false);
  assert.equal(a("999999,99"), true); // genau 1 %
});

test("Tarif 2027: nach dem Gesetz der von 2026", () => {
  assert.deepEqual([2025, 2026, 2027].map(tarifjahr), [2025, 2026, 2026]);
  assert.deepEqual(weitergeltenderTarif(2026), { hinweise: [], quellen: [] });
  const { hinweise, quellen } = weitergeltenderTarif(2027);
  const { werte } = ladeWissen("steuertarif", 2027).datei;
  assert.equal(hinweise.length, 1);
  assert.match(hinweise[0] ?? "", /^Gerechnet nach geltendem Recht, Stand 01\.01\.2027: Der Steuertarif von 2026 gilt auch für 2027\. Im Bundestag liegt ein Entwurf .*21\/8235/);
  assert.ok(hinweise[0]?.endsWith(werte["entwurf"]?.text ?? "fehlt"));
  assert.ok(quellen.some((q) => q.titel.includes("21/8235")));
  // Ein Entwurf ist kein Recht: Mit ihm lässt sich nicht rechnen.
  bricht(() => ladeWissen("steuertarif", 2027).wert("entwurf"), /nicht belegt/);
  const eigene = { titel: "§ 32a EStG", url: quellen[0]?.url ?? "" };
  assert.deepEqual(mitTarifquellen([eigene], 2027), [eigene, ...quellen.slice(1)]);
  assert.deepEqual(mitTarifquellen([eigene], 2026), [eigene]);
  assert.equal(ladeWissen("vorauszahlungen", 2027).wert("tarifjahr"), tarifjahr(2027));
  bricht(() => tarifjahr(2028), /2028 wird nicht unterstützt/);
});
