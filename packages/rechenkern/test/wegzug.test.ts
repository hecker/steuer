import assert from "node:assert/strict";
import { test } from "node:test";
import { WEGZUG_AUSSCHLUESSE, type Wegzug, berechneWegzug, umfang } from "../src/index.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { ratenplan, rueckkehrfrist } from "../src/wegzug/fristen.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const EURO = 100;
const NEIN = Object.fromEntries(Object.keys(WEGZUG_AUSSCHLUESSE).map((k) => [k, false]));
const EINKOMMEN: Felder = { zuVersteuern: "60000.00", auslandNachUmzug: "0.00", splitting: false, sonderfaelle: false };

const anteil = (rest: Felder = {}): Felder => ({
  gesellschaft: "Beispiel GmbH", sitz: "inland", leitung: "nicht", anteil: "100", hoechsterAnteil: "100", ausEinbringung: false,
  anschaffungskosten: "25000.00", wert: "525000.00", wertGrundlage: "Gutachten (erfunden)", vorbesitzer: [], ...rest,
});
const datei = (rest: Felder = {}): string => JSON.stringify({
  format: "steuern-wegzug/1", name: "Test (erfunden)", umzug: { letzterTag: "2026-06-30", land: "Testland" }, wohnzeiten: [{ von: "1990-01-01", bis: "2026-06-30" }],
  rueckkehrregelGenutzt: false, einkommen: EINKOMMEN, anteile: [anteil()], rueckkehr: null, bescheid: null, ausschluss: NEIN, ...rest,
});
const rechne = (rest: Felder = {}): Wegzug => berechneWegzug(datei(rest));
const erster = (w: Wegzug) => w.anteile[0] ?? assert.fail("keine Anteile");
/** Gewinn ohne Kaufpreis, damit der Wert der Gewinn ist */
const gewinn = (wert: string, rest: Felder = {}): Wegzug => rechne({ anteile: [anteil({ anschaffungskosten: "0.00", wert, ...rest })] });

test("Steuer auf den Gewinn, von Hand gerechnet", () => {
  // Gewinn 500.000, davon 60 % = 300.000, kein Freibetrag. Einkommen 60.000 und 360.000.
  // Tarif 2026: 0,42 × 60.000 liegt in Zone 3, 0,45 × 360.000 − 19.470,38 = 142.529,62, abgerundet 142.529.
  const w = rechne();
  assert.equal(w.ergebnis, "steuer");
  assert.equal(erster(w).gewinnCent, 500_000 * EURO);
  assert.equal(erster(w).freibetragCent, 0);
  assert.equal(w.zuVersteuernCent, 300_000 * EURO);
  assert.equal(w.steuer?.einkommensteuerMitCent, 142_529 * EURO);
  // z = (60.000 − 17.799) / 10.000 = 4,2201: (173,10 × z + 2.397) × z + 1.034,87 = 14.233,2
  assert.equal(w.steuer?.einkommensteuerOhneCent, 14_233 * EURO);
  assert.equal(w.steuer?.einkommensteuerCent, 128_296 * EURO);
  // 5,5 % von 142.529, ohne den Gewinn liegt die Steuer unter der Freigrenze
  assert.equal(w.steuer?.solidaritaetszuschlagCent, 783_909);
});

test("Einkünfte nach dem Umzug erhöhen nur den Steuersatz", () => {
  // Satz aus 380.000: 0,45 × 380.000 − 19.470,38 = 151.529,62 → 151.529 / 380.000 = 39,8760 %, mal 360.000 = 143.553,6
  // ohne: 0,42 × 80.000 − 11.135,63 = 22.464,37 → 22.464 / 80.000 = 28,08 %, mal 60.000 = 16.848
  const w = rechne({ einkommen: { ...EINKOMMEN, auslandNachUmzug: "20000.00" } });
  assert.equal(w.steuer?.einkommensteuerMitCent, 143_553 * EURO);
  assert.equal(w.steuer?.einkommensteuerOhneCent, 16_848 * EURO);
});

test("Zusammenveranlagung", () => {
  // Gewinn 200.000, zu versteuern 120.000. Je Hälfte 100.000: 0,42 × 100.000 − 11.135,63 = 30.864, mal 2 = 61.728
  // ohne 40.000 je Hälfte: z = 2,2201, (173,10 × z + 2.397) × z + 1.034,87 = 7.209,6, mal 2 = 14.418. Soli: 11,9 % von 61.728 − 40.700
  const w = rechne({ einkommen: { ...EINKOMMEN, zuVersteuern: "80000.00", splitting: true }, anteile: [anteil({ anschaffungskosten: "0.00", wert: "200000.00" })] });
  assert.equal(w.steuer?.einkommensteuerCent, (61_728 - 14_418) * EURO);
  assert.equal(w.steuer?.solidaritaetszuschlagCent, 250_233);
});

test("Freibetrag nach § 17 Abs. 3 EStG an seinen Grenzen", () => {
  const frei = (wert: string, rest: Felder = {}) => { const a = erster(gewinn(wert, rest)); return [a.davonSteuerpflichtigCent, a.freibetragCent]; };
  assert.deepEqual(frei("60166.67"), [3_610_000, 906_000]); // genau 36.100 steuerpflichtig: noch voll
  assert.deepEqual(frei("70000.00"), [4_200_000, 316_000]); // 9.060 − (42.000 − 36.100)
  assert.deepEqual(frei("75266.67"), [4_516_000, 0]); // 36.100 + 9.060: aufgebraucht
  assert.deepEqual(frei("10000.00"), [600_000, 600_000]); // höchstens der Gewinn
  assert.deepEqual(frei("3000.00", { anteil: "5", hoechsterAnteil: "5" }), [180_000, 45_300]); // 5 % von 9.060, Grenze 1.805
  assert.equal(gewinn("10000.00").ergebnis, "kein-gewinn");
});

test("Ein Verlust zählt nicht gegen den Gewinn aus einer anderen Firma", () => {
  const w = rechne({ anteile: [anteil(), anteil({ gesellschaft: "Zweite GmbH", anschaffungskosten: "90000.00", wert: "10000.00" })] });
  assert.equal(w.zuVersteuernCent, 300_000 * EURO);
  assert.equal(w.anteile[1]?.gewinnCent, 0);
  assert.ok(w.hinweise.some((h) => h.includes("Ein Verlust aus einer Firma zählt nicht")));
});

test("Ab 1 % in den letzten fünf Jahren", () => {
  assert.equal(gewinn("50000.00", { anteil: "1", hoechsterAnteil: "1" }).ergebnis, "steuer");
  assert.equal(gewinn("50000.00", { anteil: "0.5", hoechsterAnteil: "1" }).ergebnis, "steuer");
  const unter = gewinn("50000.00", { anteil: "0.999999", hoechsterAnteil: "0.999999" });
  assert.equal(unter.ergebnis, "keine-wegzugsteuer");
  assert.deepEqual([unter.pflichten, unter.raten, unter.rueckkehr], [[], [], null]);
  bricht(() => gewinn("50000.00", { anteil: "0.5", hoechsterAnteil: "0.5", ausEinbringung: true }), /§ 17 Abs\. 6 EStG/);
  bricht(() => gewinn("50000.00", { anteil: "5", hoechsterAnteil: "2" }), /kleiner als „anteil“/);
});

test("Sieben der letzten zwölf Jahre", () => {
  const zeit = (...wohnzeiten: [string, string][]) => rechne({ wohnzeiten: wohnzeiten.map(([von, bis]) => ({ von, bis })) });
  assert.equal(zeit(["2019-07-01", "2026-06-30"]).ergebnis, "steuer"); // genau sieben Jahre
  const knapp = zeit(["2019-07-02", "2026-06-30"]);
  assert.equal(knapp.ergebnis, "keine-wegzugsteuer");
  assert.match(erster(knapp).grund, /6 Jahre, 11 Monate, 29 Tage/);
  // Vor dem Zeitraum ab 01.07.2014 zählt nichts: 01.07.2014 bis 31.12.2014 und 01.01.2021 bis 30.06.2026 sind sechs Jahre
  assert.equal(zeit(["1980-01-01", "2014-12-31"], ["2021-01-01", "2026-06-30"]).ergebnis, "keine-wegzugsteuer");
  // 83 Monate und zweimal 15 Tage: nicht sicher zu entscheiden
  bricht(() => zeit(["2015-01-01", "2015-01-15"], ["2019-07-16", "2026-06-30"]), /nicht geregelt/);
  bricht(() => zeit(["2010-01-01", "2026-05-31"]), /muss am Tag des Umzugs enden/);
  bricht(() => zeit(["2010-01-01", "2026-07-01"]), /nach dem Umzug/);
});

test("Zwölfjahreszeitraum wie im Beispiel des BMF-Schreibens, Tz. 6.2.1", () => {
  const w = rechne({ umzug: { letzterTag: "2026-01-31", land: "D" }, wohnzeiten: [{ von: "1999-01-01", bis: "2016-12-31" }, { von: "2020-01-01", bis: "2026-01-31" }] });
  assert.deepEqual(erster(w).wohndauer, { ab: "2014-02-01", monate: 9 * 12, tage: 0, genug: true }); // 2 Jahre 11 Monate und 6 Jahre 1 Monat
});

test("Vorbesitzer und frühere Rückkehr", () => {
  const kurz = [{ von: "2022-07-01", bis: "2026-06-30" }]; // vier Jahre
  const mit = (von: string, bis: string, rueckkehrregelGenutzt = false) => rechne({ wohnzeiten: kurz, anteile: [anteil({ vorbesitzer: [{ name: "Tante", wohnzeiten: [{ von, bis }], rueckkehrregelGenutzt }] })] }).ergebnis;
  assert.equal(mit("2019-07-01", "2022-06-30"), "steuer"); // drei Jahre dazu
  assert.equal(mit("2020-07-01", "2024-06-30"), "keine-wegzugsteuer"); // zwei der vier Jahre überschneiden sich, zusammen sechs
  assert.equal(mit("2020-07-01", "2024-06-30", true), "steuer");
  assert.equal(rechne({ wohnzeiten: kurz }).ergebnis, "keine-wegzugsteuer");
  assert.equal(rechne({ wohnzeiten: kurz, rueckkehrregelGenutzt: true }).ergebnis, "steuer");
});

test("Raten wie in den Beispielen des BMF-Schreibens, mit Wochenende und Feiertag", () => {
  const w = ladeWissen("wegzug", 2026);
  const plan = (bescheid: string) => ratenplan(bescheid, 140_000 * EURO, w);
  const tage = (bescheid: string) => plan(bescheid).map((r) => r.faellig);
  assert.deepEqual(plan("2025-12-30").map((r) => r.betragCent), Array(7).fill(20_000 * EURO));
  assert.deepEqual(tage("2025-12-30"), ["2026-01-30", "2027-07-31", "2028-07-31", "2029-07-31", "2030-07-31", "2031-07-31", "2032-07-31"]);
  assert.deepEqual(tage("2026-06-02").slice(0, 2), ["2026-07-02", "2027-07-31"]);
  // 31.07.2027 ist ein Samstag
  assert.deepEqual(plan("2026-06-02")[1], { nummer: 2, faellig: "2027-07-31", sicherBis: "2027-07-30", keinWerktag: "Samstag", betragCent: 20_000 * EURO });
  assert.equal(tage("2028-01-31")[0], "2028-02-29"); // kürzerer Monat
  assert.deepEqual([tage("2026-04-14")[0], plan("2026-04-14")[0]?.keinWerktag], ["2026-05-15", "Christi Himmelfahrt"]);
  // 30.12.2028 ist ein Samstag, dann Sonntag und Neujahr. Die weiteren Raten bleiben beim früheren Jahr.
  assert.deepEqual(tage("2028-11-30").slice(0, 2), ["2029-01-02", "2029-07-31"]);
  assert.ok(rechne({ bescheid: "2028-11-30" }).offeneRechtsfragen.some((o) => o.includes("rutscht ins neue Jahr")));
  assert.ok(!rechne({ bescheid: "2027-11-30" }).offeneRechtsfragen.some((o) => o.includes("rutscht ins neue Jahr")));
});

test("Erste Rate auch ohne Antwort auf den Antrag, mit dem Rest aus dem Bescheid", () => {
  // BMF-Schreiben vom 15.12.2026, Tz. 6.4.1: ohne ein Siebtel binnen eines Monats keine Stundung. Im Beispiel dort kommt zur ersten Rate der übrige Betrag aus dem Bescheid.
  const text = (w: Wegzug) => w.pflichten.join("\n");
  for (const w of [rechne(), rechne({ bescheid: "2027-11-30" }), rechne({ einkommen: null }), rechne({ anteile: [anteil({ wert: null, wertGrundlage: null })] })]) {
    assert.match(text(w), /erste Rate innerhalb von 1 Monat nach dem Bescheid, auch wenn über deinen Antrag noch nicht entschieden ist.*ein Siebtel.*keine Raten/);
  }
  assert.match(text(rechne()), /Soli auf die Anteile von 7\.839,09 €/);
  assert.match(text(rechne({ einkommen: null })), /für den Soli\. Er steckt nicht/);
  // 10.000 Einkommen und 30.000 zu versteuern: Die Steuer liegt unter der Freigrenze von 20.350, also kein Soli.
  const ohneSoli = rechne({ einkommen: { ...EINKOMMEN, zuVersteuern: "10000.00" }, anteile: [anteil({ anteil: "1", hoechsterAnteil: "1", anschaffungskosten: "0.00", wert: "50000.00" })] });
  assert.equal(ohneSoli.steuer?.solidaritaetszuschlagCent, 0);
  assert.match(text(ohneSoli), /Rest aus dem Bescheid bereit\. Er/);
  assert.ok(!text(rechne({ wohnzeiten: [{ von: "2025-01-01", bis: "2026-06-30" }] })).includes("Rate"));
  const zurueck = rechne({ rueckkehr: "2030-01-01" });
  assert.ok(zurueck.hinweise.some((h) => h.includes("Stell den Antrag früh, am besten mit der Steuererklärung. Kommst")));
  assert.ok(zurueck.offeneRechtsfragen.some((h) => h.includes("sagt das BMF-Schreiben nicht ausdrücklich")));
  assert.ok(!rechne().offeneRechtsfragen.some((h) => h.includes("wegen der Rückkehr")));
});

test("Zahlen in den Fragen stimmen mit dem Wissen überein", () => {
  const euro = (ladeWissen("wegzug", 2026).wert("fondsKosten") / EURO).toLocaleString("de-DE");
  assert.ok(WEGZUG_AUSSCHLUESSE.fonds.includes(`mindestens ${euro} €`));
});

test("Die Raten ergeben zusammen genau die Steuer", () => {
  const raten = ratenplan("2027-03-01", 100_000 * EURO, ladeWissen("wegzug", 2026)).map((r) => r.betragCent ?? 0);
  assert.deepEqual(raten, [1_428_574, 1_428_571, 1_428_571, 1_428_571, 1_428_571, 1_428_571, 1_428_571]);
  assert.equal(raten.reduce((a, b) => a + b, 0), 100_000 * EURO);
});

test("Frist für die Rückkehr", () => {
  const w = ladeWissen("wegzug", 2026);
  const frist = (geplant: string) => rueckkehrfrist("2026-04-30", geplant, w);
  assert.deepEqual(frist("2033-04-30"), { bis: "2033-04-30", hoechstensBis: "2038-04-30", geplant: "2033-04-30", ausschuettungProzent: 25, urteil: "rechtzeitig" });
  assert.equal(frist("2033-05-01").urteil, "nur-mit-verlaengerung");
  assert.equal(frist("2038-04-30").urteil, "nur-mit-verlaengerung");
  assert.equal(frist("2038-05-01").urteil, "zu-spaet");
  assert.equal(rueckkehrfrist("2028-02-29", null, w).bis, "2035-02-28");
  bricht(() => rechne({ rueckkehr: "2026-06-30" }), /muss nach dem Umzug liegen/);
});

test("Ausschüttungen sind bis zu einem Viertel des Werts ohne Nachteil", () => {
  assert.equal(erster(rechne()).ausschuettungsgrenzeCent, 131_250 * EURO);
});

test("Ohne Wert oder Einkommen gibt es keine Steuer, aber die Warnung", () => {
  const ohneWert = rechne({ anteile: [anteil(), anteil({ gesellschaft: "Zweite GmbH", wert: null, wertGrundlage: null })], bescheid: "2027-11-30" });
  assert.deepEqual([ohneWert.ergebnis, ohneWert.zuVersteuernCent, ohneWert.steuer, ohneWert.raten[0]?.betragCent], ["wert-fehlt", null, null, null]);
  assert.match(ohneWert.kurz, /^ACHTUNG/);
  assert.match(rechne({ einkommen: null }).steuerFehlt ?? "", /„einkommen“ fehlt/);
  bricht(() => rechne({ anteile: [anteil({ wertGrundlage: null })] }), /Woher kommt der Wert/);
});

test("Umzug 2027: Steuer mit dem Tarif von 2026, der nach dem Gesetz weiter gilt", () => {
  const w = rechne({ umzug: { letzterTag: "2027-06-30", land: "X" }, wohnzeiten: [{ von: "1990-01-01", bis: "2027-06-30" }], bescheid: "2028-11-30" });
  // Wie im ersten Test: 142.529 − 14.233 = 128.296, Soli 7.839,09. Ein Siebtel von 128.296 sind 18.328
  assert.deepEqual([w.ergebnis, w.zuVersteuernCent, w.steuer?.einkommensteuerCent, w.steuer?.solidaritaetszuschlagCent, w.steuerFehlt], ["steuer", 300_000 * EURO, 128_296 * EURO, 783_909, null]);
  assert.equal(w.raten[1]?.betragCent, 18_328 * EURO);
  assert.ok(w.hinweise.some((h) => h.includes("Steuertarif von 2026")));
  assert.ok(w.quellen.some((q) => q.titel === "§ 32a EStG"));
  assert.ok(!rechne().hinweise.some((h) => h.includes("Steuertarif von")));
});

test("Steuererklärung und Formularzeilen", () => {
  assert.equal(rechne().steuererklaerungBis, "2027-08-02"); // 31.07.2027 ist ein Samstag
  const w = rechne({ umzug: { letzterTag: "2025-12-31", land: "X" }, wohnzeiten: [{ von: "1990-01-01", bis: "2025-12-31" }] });
  assert.equal(w.steuererklaerungBis, "2026-07-31");
  assert.ok(w.hinweise.some((h) => h.includes("Jahreswechsel")));
  assert.match(w.eintragen.join(), /Anlage WA-ESt, Zeile 8.*Anlage G, Zeilen 82 bis 95/);
  assert.ok(!w.eintragen.join().includes("Zeile 6"));
  const ausland = (einkommen: Felder | null) => rechne({ umzug: { letzterTag: "2025-06-30", land: "X" }, wohnzeiten: [{ von: "1990-01-01", bis: "2025-06-30" }], einkommen }).eintragen[0] ?? "";
  assert.match(ausland({ ...EINKOMMEN, auslandNachUmzug: "20000.00" }), /^Anlage WA-ESt, Zeile 6: /);
  assert.match(ausland(null), /Zeile 6: /);
  assert.match(rechne().eintragen.join(), /2026 sind offen/);
});

test("Ort der Geschäftsleitung wird nie entschieden", () => {
  const leitung = (rest: Felder) => rechne({ anteile: [anteil(rest)] }).leitung[0] ?? assert.fail();
  assert.equal(leitung({ leitung: "allein" }).urteil, "vorher-klaeren");
  assert.equal(leitung({ leitung: "mit-anderen" }).urteil, "vorher-klaeren");
  assert.equal(leitung({ leitung: "nicht" }).urteil, "bleibt-voraussichtlich");
  assert.match(leitung({ leitung: "allein", sitz: "ausland" }).folgen[0] ?? "", /volle Steuerpflicht hier enden/);
});

test("Nicht unterstützte Fälle und falsche Angaben brechen ab", () => {
  for (const frage of Object.keys(NEIN)) {
    bricht(() => rechne({ ausschluss: { ...NEIN, [frage]: true } }), /Nicht unterstützt/);
    bricht(() => rechne({ ausschluss: { ...NEIN, [frage]: undefined } }), new RegExp(`„${frage}“ fehlt`));
  }
  bricht(() => rechne({ einkommen: { ...EINKOMMEN, sonderfaelle: true } }), /rechnet das Programm nur den Gewinn/);
  bricht(() => rechne({ einkommen: { ...EINKOMMEN, zuVersteuern: "-1.00" } }), /nicht negativ/);
  bricht(() => rechne({ umzug: { letzterTag: "2021-12-31", land: "X" } }), /2021 wird nicht unterstützt/);
  bricht(() => rechne({ anteile: [] }), /keine Wegzugsteuer/);
  bricht(() => rechne({ anteile: [anteil(), anteil({ gesellschaft: "beispiel gmbh" })] }), /nur einmal/);
  bricht(() => rechne({ bescheid: "2026-12-01" }), /nach dem Ende des Umzugsjahres/);
  bricht(() => rechne({ rueckkehr: undefined }), /„rueckkehr“ fehlt/);
  bricht(() => rechne({ tippfehler: 1 }), /„tippfehler“ gibt es hier nicht/);
  bricht(() => berechneWegzug(JSON.stringify({ format: "steuern-wegzug/2" })), /„format“ muss/);
  assert.deepEqual(umfang().find((u) => u.titel.startsWith("Umzug ins Ausland"))?.jahre, [2025, 2026, 2027]);
});
