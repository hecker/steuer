import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ANLAGE_KAP_AUSSCHLUESSE, ANLAGE_KAP_INV_AUSSCHLUESSE, type AnlageKap, type Fondsergebnis, EST_AUSSCHLUESSE, berechneAnlageKap, berechneEinkommensteuer, leseAnlageKap, leseEinkommensteuer, pruefeAbgabe,
} from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const nein = (fragen: object): Felder => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const AUSSCHLUSS = { ...nein(ANLAGE_KAP_AUSSCHLUESSE), fondsImAuslandsdepot: true };
const EUR = { waehrung: "EUR" };

const handel = (datum: string, stueck: string, betrag: string, rest: Felder = {}): Felder => ({ datum, stueck, betrag, gebuehren: "0,00", ...EUR, ...rest });
const ausschuettung = (betrag: string, rest: Felder = {}): Felder => ({ datum: "2025-06-02", betrag, quellensteuer: "0,00", erstattungsanspruch: "0,00", ...EUR, ...rest });
/** Preise des Vorjahres in Euro, dazu höchstens eine Ausschüttung je Anteil */
const preise = (anfang: string, ende: string, jeAnteil: string | null = null, jahr = 2024): Felder => ({
  preisAnfang: { jeAnteil: anfang, ...EUR }, preisEnde: { jeAnteil: ende, ...EUR }, ausschuettungen: jeAnteil === null ? [] : [{ datum: `${jahr}-06-03`, jeAnteil, ...EUR }],
});
const frueher = (jahr: number, betrag: string, versteuert = "erklaert"): Felder => ({ jahr, betrag, versteuert });
const fonds = (rest: Felder = {}): Felder => ({
  name: "ETF (erfunden)", isin: "IE00BEISP001", fondsart: "sonstiger-fonds", nachweisFondsart: "erfunden", kaeufe: [handel("2024-01-10", "100", "10000,00")], verkaeufe: [], ausschuettungen: [],
  vorjahr: preise("100,00", "100,00"), fruehereVorabpauschalen: [], ...rest,
});
const datei = (liste: Felder[], rest: Felder = {}, jahr = 2025): string => JSON.stringify({
  format: "steuern-anlage-kap/1", jahr, name: "Test (erfunden)", veranlagung: "einzeln", kirchensteuer: null, ausschluss: AUSSCHLUSS, fondsAusschluss: nein(ANLAGE_KAP_INV_AUSSCHLUESSE),
  sparerPauschbetragAnderswo: "0,00", verlustvortrag: { aktien: "0,00", sonstige: "0,00" }, steuerbescheinigungen: [],
  auslandsdepots: [{ name: "Depot", wertpapiere: [], ertraege: [], fonds: liste }], ...rest,
});
const rechne = (liste: Felder[], rest: Felder = {}, jahr = 2025): AnlageKap => berechneAnlageKap(leseAnlageKap(datei(liste, rest, jahr)));
const einer = (rest: Felder, jahr = 2025): Fondsergebnis => rechne([fonds(rest)], {}, jahr).fonds!.fonds[0]!;
const scheitert = (rest: Felder, muster: RegExp, jahr = 2025): void => bricht(() => rechne([fonds(rest)], {}, jahr), muster);
const vorab = (rest: Felder, jahr = 2025): number | undefined => einer(rest, jahr).vorabpauschale?.betragCent;

test("Beispiel: von Hand gerechnet (beispiel/README.md)", () => {
  const a = berechneAnlageKap(leseAnlageKap(lies("anlage-kap-inv-2025.json")));
  // 2,29 % × 70 % = 1,603 %. ETF: 100 × 1,603 = 160,30; 60 × 1,603 × 6/12 = 48,09
  // Mischfonds: 110 / 1,10 = 100; 1,603 − 0,535 / 1,07 = 1,103; × 50 = 55,15
  const [etf, misch] = a.fonds!.fonds;
  assert.deepEqual(etf!.vorabpauschale!.teile, [{ kaufmonat: null, stueck: 100_000_000, zwoelftel: 12, kuerzung: "0,0000", ergebnis: "1,6030", betragCent: 16030 }, { kaufmonat: 7, stueck: 60_000_000, zwoelftel: 6, kuerzung: "0,8015", ergebnis: "0,8015", betragCent: 4809 }]);
  assert.equal(misch!.vorabpauschale!.betragCent, 5515);
  // Je Anteil in Euro: 112 / 1,04 = 107,6923; 0,535 / 1,07 = 0,50; 107,6923 − 100 + 0,50 = 8,1923; 1,603 − 0,50 = 1,103
  assert.deepEqual(misch!.vorabpauschale!.jeAnteil, { preisAnfang: "100,00", basisertrag: "1,6030", preisEnde: "107,69", ausschuettungen: "0,50", mehrbetrag: "8,1923", niedrigererWert: "1,6030", zwischenergebnis: "1,1030" });
  assert.deepEqual([misch!.vorabpauschale!.teile[0]!.ergebnis, misch!.vorabpauschale!.rechnungszins, misch!.fehlendeVorabjahre, etf!.fehlendeVorabjahre], ["1,1030", "1,603", [2023], []]);
  assert.equal(a.hinweise.filter((h) => h.includes("Mischfonds Ausgewogen (erfunden) 2023")).length, 1);
  assert.equal(a.hinweise.filter((h) => h.includes("Europäischen Zentralbank")).length, 1);
  // 13.000 − 8.010 − 10 − (151,70 + 160,30) = 4.668; 2.600 − 6.306 / 3 − 2 − 48,09 / 3 = 479,97
  assert.deepEqual(etf!.verkaeufe[0]!.teile.map((t) => [t.erloesCent, t.anschaffungCent, t.verkaufskostenCent, t.vorabpauschalenCent, t.gewinnCent]), [[1300000, 801000, 1000, 31200, 466800], [260000, 210200, 200, 1603, 47997]]);
  // 85 % von 200; 70 % von 208,39; 85 % von 55,15; 70 % von 5.147,97
  assert.deepEqual(a.fonds!.ausfuellhilfe.map((z) => [z.zeile, z.kennzahl, z.wertCent, z.steuerpflichtigCent]), [[5, "311", 20000, 17000], [9, "320", 20839, 14587], [10, "321", 5515, 4688], [14, "330", 514797, 360358]]);
  // 3.966,33 − 1.000 = 2.966,33; 25 % = 741,58 − 30 = 711,58; 5,5 % = 39,13(6)
  assert.deepEqual([a.rechnung.sonstigeCent, a.rechnung.einkuenfteCent, a.auslaendischeSteuerCent, a.steuerCent, a.solidaritaetszuschlagCent, a.nachzahlungCent], [396633, 296633, 3000, 71158, 3913, 75071]);
  // Nur Fonds: keine Zeile 19, die ausländische Steuer steht in der Anlage KAP
  assert.deepEqual(a.ausfuellhilfe.map((e) => [e.zeile, e.wertCent]), [[17, 0], [41, 3000]]);
});

test("Amtliches Beispiel Rz. 18.3 und 18.11: Mehrbetrag begrenzt, Kauf im Juli halbiert", () => {
  // 100 → 100,50 mit 0,10 Ausschüttung: Mehrbetrag 0,60 liegt unter dem Basisertrag, minus 0,10 = 0,50 je Anteil
  const vorjahr = preise("100,00", "100,50", "0,10");
  assert.equal(vorab({ vorjahr }), 5000);
  assert.equal(vorab({ vorjahr, kaeufe: [handel("2024-07-10", "100", "10000,00")] }), 2500);
});

test("Vorabpauschale: Grenzen", () => {
  const gestiegen = preise("100,00", "200,00");
  // Basiszins 2024 2,29, 2025 2,53, je × 70 %
  assert.equal(vorab({ vorjahr: gestiegen }), 16030);
  assert.equal(vorab({ vorjahr: gestiegen }, 2026), 17710);
  // Genau am Basisertrag, darunter, gefallen
  assert.deepEqual(["101,603", "101,602", "100,00", "90,00"].map((ende) => vorab({ vorjahr: preise("100,00", ende) })), [16030, 16020, 0, 0]);
  // Ausschüttung so hoch wie der Basisertrag oder höher: nichts bleibt
  assert.deepEqual(["1,60", "1,603", "5,00"].map((a) => vorab({ vorjahr: preise("100,00", "150,00", a) })), [30, 0, 0]);
  // Gerundet wird erst nach der Anzahl: 0,5 × 1,603 = 0,8015 → 0,80; 3 × 33,33 × 1,603 % = 1,6028… → 1,60
  assert.equal(vorab({ vorjahr: gestiegen, kaeufe: [handel("2023-01-10", "0,5", "50,00")] }), 80);
  assert.equal(vorab({ vorjahr: preise("33,33", "50,00"), kaeufe: [handel("2023-01-10", "3", "99,00")] }), 160);
});

test("Nebenrechnung je Anteil: gefallener Preis, hohe Ausschüttung, Runden", () => {
  const schritte = (vorjahr: Felder, tag = "2024-01-10") => {
    const v = einer({ vorjahr, kaeufe: [handel(tag, "100", "10000,00")] }).vorabpauschale!;
    return [v.jeAnteil.mehrbetrag, v.jeAnteil.niedrigererWert, v.jeAnteil.zwischenergebnis, v.teile[0]!.kuerzung, v.teile[0]!.ergebnis];
  };
  // 90 − 100 = −10: kein Ertrag, auch keine Kürzung
  assert.deepEqual(schritte(preise("100,00", "90,00"), "2024-07-10"), ["-10,0000", "-10,0000", "-10,0000", "0,0000", "0,0000"]);
  // 150 − 100 + 5 = 55; 1,603 − 5 = −3,397
  assert.deepEqual(schritte(preise("100,00", "150,00", "5,00")), ["55,0000", "1,6030", "-3,3970", "0,0000", "0,0000"]);
  // Kauf im Februar: 1,603 / 12 = 0,13358…, bleibt 1,46941…
  assert.deepEqual(schritte(preise("100,00", "200,00"), "2024-02-10").slice(3), ["0,1336", "1,4694"]);
  // 2025: 2,53 % × 70 % = 1,771 %
  assert.equal(einer({ vorjahr: preise("100,00", "200,00") }, 2026).vorabpauschale!.rechnungszins, "1,771");
});

test("Nebenrechnung je Anteil: Zwischenergebnis minus Kürzung geht immer auf", () => {
  const juli = (preis: string) => {
    const v = einer({ vorjahr: preise(preis, "200,00"), kaeufe: [handel("2024-07-10", "100", "10000,00")] }).vorabpauschale!;
    return [v.jeAnteil.zwischenergebnis, v.teile[0]!.kuerzung, v.teile[0]!.ergebnis, v.betragCent];
  };
  // 50 × 1,603 % = 0,8015. Die Hälfte ist 0,40075, gerundet 0,4008. Es bleiben 0,4007. Für 100 Anteile zählt 40,075 → 40,08 €
  assert.deepEqual(juli("50,00"), ["0,8015", "0,4008", "0,4007", 4008]);
  // 10,01 × 1,603 % = 0,16046. Die Hälfte ist 0,08023. 0,1605 − 0,0802 = 0,0803
  assert.deepEqual(juli("10,01"), ["0,1605", "0,0802", "0,0803", 802]);
});

test("Zwölftel am Anfang und Ende der Monate", () => {
  const am = (tag: string) => vorab({ vorjahr: preise("100,00", "200,00"), kaeufe: [handel(tag, "1200", "1,00")] });
  // 1.200 × 1,603 = 1.923,60; je Zwölftel 160,30
  assert.deepEqual(["2023-12-29", "2024-01-31", "2024-02-01", "2024-11-30", "2024-12-31"].map(am), [192360, 192360, 176330, 32060, 16030]);
});

test("Nur Anteile vom 31.12. zählen", () => {
  const kaeufe = [handel("2023-03-01", "60", "6000,00"), handel("2024-10-01", "40", "4000,00")];
  // Verkauft sind die ältesten 60: Es bleiben 40 vom Oktober, 40 × 1,603 × 3/12 = 16,03
  assert.equal(vorab({ vorjahr: preise("100,00", "200,00"), kaeufe, verkaeufe: [handel("2024-12-31", "60", "9000,00")] }), 1603);
  // Am 31.12. leer: keine, auch wenn im neuen Jahr gekauft wird
  const leer = { vorjahr: null, kaeufe: [handel("2024-10-01", "40", "4000,00"), handel("2025-01-02", "10", "1000,00")], verkaeufe: [handel("2024-12-30", "40", "5000,00")] };
  assert.equal(einer(leer).vorabpauschale, null);
  // Verkauf am ersten Werktag ist dann kein Problem
  assert.equal(einer({ vorjahr: null, kaeufe: [handel("2025-01-02", "10", "1000,00")], verkaeufe: [handel("2025-01-02", "10", "1100,00")] }).verkaeufe[0]?.gewinnCent, 10000);
});

test("Zufluss am ersten Werktag, auch nach einem Wochenende", () => {
  assert.deepEqual([2025, 2026].map((j) => einer({}, j).vorabpauschale?.zufluss), ["2025-01-02", "2026-01-02"]);
  // 02.01.2027 ist ein Samstag (BMF-Schreiben vom 13.01.2026: 4. Januar 2027)
  assert.ok(rechne([fonds()], {}, 2026).hinweise.some((h) => h.includes("Vorabpauschale für 2026 gilt erst am 04.01.2027")));
  // Am Tag des Zuflusses ist die Zuordnung offen, am Tag danach zählt sie
  const am = (datum: string): Felder => ({ vorjahr: preise("100,00", "200,00"), verkaeufe: [handel(datum, "100", "12000,00")] });
  scheitert(am("2025-01-02"), /nicht nach dem 02\.01\.2025/);
  // 12.000 − 10.000 − 160,30
  assert.equal(einer(am("2025-01-03")).verkaeufe[0]?.gewinnCent, 183970);
});

test("Fremde Währung: jeder Tag mit eigenem Kurs", () => {
  const usd = (kurs: string): Felder => ({ waehrung: "USD", kurs });
  const a = rechne([fonds({
    kaeufe: [handel("2023-05-02", "10", "1100,00", { ...usd("1,10"), gebuehrenEuro: "1,00" })],
    verkaeufe: [handel("2025-05-02", "10", "1440,00", { ...usd("1,20"), gebuehren: "2,40" })],
    ausschuettungen: [ausschuettung("10,50", usd("1,05"))],
    vorjahr: { preisAnfang: { jeAnteil: "110", ...usd("1,10") }, preisEnde: { jeAnteil: "104,5", ...usd("1,00") }, ausschuettungen: [] },
    fruehereVorabpauschalen: [frueher(2023, "0,00")],
  })], { kursquelle: "erfunden" });
  const [f] = a.fonds!.fonds;
  // In Dollar gefallen, in Euro gestiegen: 100 → 104,50; 10 × 1,603 = 16,03
  // 1.200 − 2 − 1.001 − 16,03 = 180,97; 10,50 / 1,05 = 10
  assert.deepEqual([f!.vorabpauschale?.betragCent, f!.verkaeufe[0]?.gewinnCent, f!.ausschuettungenCent], [1603, 18097, 1000]);
});

test("Frühere Vorabpauschalen: auf Käufe verteilt, mit älteren Verkäufen, je nach Nachweis", () => {
  const kaeufe = [handel("2022-03-01", "100", "8000,00"), handel("2023-07-03", "100", "9000,00")];
  const mit = (versteuert: string, betrag = "150,00"): Felder => ({
    kaeufe, verkaeufe: [handel("2024-05-02", "50", "5000,00"), handel("2025-05-02", "100", "12000,00")],
    vorjahr: preise("100,00", "100,00"), fruehereVorabpauschalen: [frueher(2022, "0,00"), frueher(2023, betrag, versteuert)],
  });
  // 2023: Gewichte 100 × 12 und 100 × 6, also 100 und 50. 2024 gehen 50 alte Anteile mit 50 weg.
  // 2025: 50 alte (4.000, 50) und 50 neue (4.500, 25): 12.000 − 8.500 − 75 = 3.425
  for (const art of ["erklaert", "unter-pauschbetrag"]) assert.deepEqual(einer(mit(art)).verkaeufe.map((v) => v.teile.map((t) => [t.vorabpauschalenCent, t.gewinnCent])), [[[5000, 195000], [2500, 147500]]]);
  const nicht = rechne([fonds(mit("nein"))]);
  assert.equal(nicht.fonds!.fonds[0]!.verkaeufe[0]!.gewinnCent, 350000);
  assert.ok(nicht.hinweise.some((h) => h.startsWith("ACHTUNG") && h.includes("ETF (erfunden) 2023")));
  // Centreste gehen nicht verloren: 0,01 auf zwei Käufe
  const alles = { ...mit("erklaert", "0,01"), verkaeufe: [handel("2025-05-02", "200", "20000,00")] };
  assert.equal(einer(alles).verkaeufe[0]!.gewinnCent, 2000000 - 1700000 - 1);
});

test("Fehlende frühere Vorabpauschalen brechen beim Verkauf ab, Jahre mit negativem Basiszins nicht", () => {
  const alt = (jahr: string, rest: Felder = {}): Felder => ({ kaeufe: [handel(`${jahr}-03-02`, "10", "1000,00")], verkaeufe: [handel("2025-05-02", "10", "1500,00")], ...rest });
  scheitert(alt("2019"), /Jahr 2019, 2020, 2023/);
  scheitert(alt("2021"), /fehlen frühere Vorabpauschalen, Jahr 2023/);
  assert.equal(einer(alt("2021", { fruehereVorabpauschalen: [frueher(2021, "0,00"), frueher(2022, "0,00"), frueher(2023, "7,00")] })).verkaeufe[0]!.gewinnCent, 49300);
  scheitert(alt("2021", { fruehereVorabpauschalen: [frueher(2022, "1,00"), frueher(2023, "0,00")] }), /Für 2022 gab es keine Vorabpauschale/);
  scheitert(alt("2023", { fruehereVorabpauschalen: [frueher(2020, "0,00"), frueher(2023, "0,00")] }), /Am 31\.12\.2020 waren keine Anteile/);
  // Ohne Verkauf nur ein Hinweis, ohne die Jahre mit negativem Basiszins
  assert.deepEqual(einer({ kaeufe: [handel("2019-03-01", "10", "1000,00")] }).fehlendeVorabjahre, [2019, 2020, 2023]);
  assert.deepEqual(einer({ kaeufe: [handel("2023-03-01", "10", "1000,00")], fruehereVorabpauschalen: [frueher(2023, "0,00")] }).fehlendeVorabjahre, []);
  // Der Verkauf trifft nur Anteile aus 2024: Lücken für 2019 stören nicht mehr, wenn die alten schon weg sind
  assert.equal(einer({ kaeufe: [handel("2019-03-01", "10", "1000,00"), handel("2024-02-01", "10", "1000,00")], verkaeufe: [handel("2024-05-02", "10", "1,00"), handel("2025-05-02", "10", "1100,00")] }).verkaeufe[0]!.gewinnCent, 10000);
});

test("Teilfreistellung je Fondsart und alle Formularzeilen 2025", () => {
  const arten = ["aktienfonds", "mischfonds", "immobilienfonds", "auslands-immobilienfonds", "sonstiger-fonds"];
  const liste = arten.map((fondsart, i) => fonds({
    fondsart, isin: `IE00BEISP00${i}`, name: fondsart, ausschuettungen: [ausschuettung("1000,00")], vorjahr: preise("100,00", "200,00"), verkaeufe: [handel("2025-07-01", "100", "11160,30")],
  }));
  const r = rechne(liste).fonds!;
  // Ausschüttung 1.000, Vorabpauschale 160,30, Gewinn 11.160,30 − 10.000 − 160,30 = 1.000
  const frei = [[70000, 11221], [85000, 13625], [40000, 6412], [20000, 3206], [100000, 16030]];
  assert.deepEqual(r.ausfuellhilfe.map((z) => [z.zeile, z.kennzahl, z.wertCent, z.steuerpflichtigCent]), [
    ...frei.map(([a], i) => [4 + i, String(310 + i), 100000, a]), ...frei.map(([, v], i) => [9 + i, String(320 + i), 16030, v]), ...frei.map(([a], i) => [14 + 3 * i, String(330 + 10 * i), 100000, a]),
  ]);
  assert.deepEqual([r.nebenrechnung["vorabPreisAnfang"], r.nebenrechnung["vorabBetrag"], r.nebenrechnung["verkaufAnteile"], r.nebenrechnung["verkaufGewinn"]], [33, 45, 49, 54]);
  assert.deepEqual(["vorabBasisertrag", "vorabPreisEnde", "vorabAbzugPreisAnfang", "vorabAusschuettungen", "vorabMehrbetrag", "vorabNiedrigererWert", "vorabAbzugAusschuettungen", "vorabZwischenergebnis", "vorabKuerzung", "vorabErgebnis", "vorabAnteile"].map((s) => r.nebenrechnung[s]), [34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44]);
  // 2026 ist kein Vordruck gelesen
  const neu = rechne([fonds({ vorjahr: preise("100,00", "200,00") })], {}, 2026).fonds!;
  assert.deepEqual([neu.ausfuellhilfe.map((z) => [z.zeile, z.kennzahl, z.wertCent]), Object.values(neu.nebenrechnung).every((z) => z === null)], [[[null, null, 17710]], true]);
});

test("Verlust mit Aktienfonds: nur zu 70 %, zählt gegen Zinsen und nicht als Aktienverlust", () => {
  const verlust = fonds({ fondsart: "aktienfonds", verkaeufe: [handel("2025-07-01", "100", "8000,00")] });
  const zinsen = { datum: "2025-12-30", art: "zinsen", name: "Guthaben", betrag: "3000,00", quellensteuer: "0,00", erstattungsanspruch: "0,00", ...EUR };
  const a = rechne([], { auslandsdepots: [{ name: "Depot", wertpapiere: [], ertraege: [zinsen], fonds: [verlust] }] });
  // −2.000 × 70 % = −1.400; 3.000 − 1.400 − 1.000 = 600
  assert.deepEqual([a.fonds!.steuerpflichtigCent, a.rechnung.aktienCent, a.rechnung.sonstigeCent, a.rechnung.einkuenfteCent], [-140000, 0, 160000, 60000]);
  // Die Vorabpauschale macht aus einem kleinen Gewinn einen Verlust (Rz. 19.4): 10.100 − 10.000 − 160,30
  assert.equal(einer({ vorjahr: preise("100,00", "200,00"), verkaeufe: [handel("2025-07-01", "100", "10100,00")] }).verkaeufe[0]!.gewinnCent, -6030);
  // Gewinn und Verlust heben sich auf: Die Zeile steht trotzdem da
  const null0 = rechne([fonds({ verkaeufe: [handel("2025-07-01", "50", "5100,00"), handel("2025-07-02", "50", "4900,00")] })]).fonds!;
  assert.deepEqual([null0.ausfuellhilfe.map((z) => [z.zeile, z.wertCent]), null0.mitErtrag], [[[26, 0]], true]);
});

test("Amtliche Beispiele Rn. 148: ausländische Steuer höchstens 25 % nach der Teilfreistellung", () => {
  const steuer = (fondsart: string, quellensteuer: string, erstattungsanspruch: string): AnlageKap => rechne([fonds({ fondsart, ausschuettungen: [ausschuettung("10000,00", { quellensteuer, erstattungsanspruch })] })]);
  // Auslands-Immobilienfonds: steuerpflichtig 2.000, höchstens 500 von 1.500
  const immo = steuer("auslands-immobilienfonds", "3000,00", "1500,00");
  assert.deepEqual([immo.fonds!.steuerpflichtigCent, immo.auslaendischeSteuerCent], [200000, 50000]);
  assert.ok(immo.hinweise.some((h) => h.includes("höher als 25 % des steuerpflichtigen Teils")));
  // Aktienfonds: steuerpflichtig 7.000, höchstens 1.750, also volle 1.500
  const aktien = steuer("aktienfonds", "1500,00", "0,00");
  assert.deepEqual([aktien.fonds!.steuerpflichtigCent, aktien.auslaendischeSteuerCent], [700000, 150000]);
});

test("Kirchensteuer auf Fonds: nach Teilfreistellung, Vorabpauschale und ausländischer Steuer", () => {
  const werte = (a: AnlageKap) => [a.steuerCent, a.solidaritaetszuschlagCent, a.kirchensteuer?.kirchensteuerCent, a.nachzahlungCent];
  const KIRCHE = (land: string): Felder => ({ kirchensteuer: { land, ganzesJahr: true } });
  const beispiel = (land: string) => werte(berechneAnlageKap(leseAnlageKap(JSON.stringify({ ...JSON.parse(lies("anlage-kap-inv-2025.json")), ...KIRCHE(land) }))));
  // Beispiel mit 2.966,33 zu versteuern und 30 ausländischer Steuer: 2.846,33 / 4,08 = 697,63; Soli 38,36(9); 8 % = 55,81
  assert.deepEqual(beispiel("BY"), [69763, 3836, 5581, 79180]);
  // 2.846,33 / 4,09 = 695,92; Soli 38,27(5); 9 % = 62,63
  assert.deepEqual(beispiel("NW"), [69592, 3827, 6263, 79682]);
  // Nur Vorabpauschale: 1.000 × 1,603 = 1.603, minus 1.000 = 603. 603 / 4,09 = 147,43; Soli 8,10(8); 9 % = 13,27
  const vorjahr = preise("100,00", "200,00");
  const kaeufe = [handel("2024-01-10", "1000", "100000,00")];
  assert.deepEqual(werte(rechne([fonds({ vorjahr, kaeufe })], KIRCHE("NW"))), [14743, 810, 1327, 16880]);
  // Aktienfonds: 70 % von 10.000 - 1.000 = 6.000. Mit 1.000 ausländischer Steuer: 2.000 / 4,09 = 489,00; Soli 26,89(5); 9 % = 44,01
  const aktien = (erstattungsanspruch: string) => werte(rechne([fonds({ fondsart: "aktienfonds", ausschuettungen: [ausschuettung("10000,00", { quellensteuer: "1500,00", erstattungsanspruch })] })], KIRCHE("NW")));
  assert.deepEqual(aktien("500,00"), [48900, 2689, 4401, 55990]);
  // Grenze: 4 × 1.500 = 6.000, es bleibt nichts
  assert.deepEqual(aktien("0,00"), [0, 0, 0, 0]);
});

test("Abbruch statt falscher Zahl", () => {
  for (const feld of Object.keys(ANLAGE_KAP_INV_AUSSCHLUESSE)) bricht(() => rechne([fonds()], { fondsAusschluss: { ...nein(ANLAGE_KAP_INV_AUSSCHLUESSE), [feld]: true } }), new RegExp(feld));
  bricht(() => rechne([fonds()], { fondsAusschluss: undefined }), /„fondsAusschluss“ fehlt/);
  bricht(() => rechne([fonds()], { ausschluss: { ...AUSSCHLUSS, fondsImAuslandsdepot: false }, fondsAusschluss: undefined }), /muss „fondsImAuslandsdepot“ true sein/);
  bricht(() => rechne([], {}), /in keinem Depot steht ein Eintrag/);
  bricht(() => rechne([fonds(), fonds()]), /Fonds steht mehrfach/);
  bricht(() => rechne([fonds({ kaeufe: [handel("2023-05-02", "10", "1100,00", { waehrung: "USD", kurs: "1,10" })] })]), /kursquelle/);
  scheitert({ kaeufe: [handel("2017-12-29", "1", "1,00")] }, /Gekauft vor 2018/);
  assert.equal(einer({ kaeufe: [handel("2018-01-02", "1", "1,00")] }).verkaeufe.length, 0);
  scheitert({ kaeufe: [] }, /„kaeufe“ ist leer/);
  scheitert({ kaeufe: [handel("2023-01-02", "1,1234567", "1,00")] }, /mehr Stellen, runde auf sechs/);
  scheitert({ verkaeufe: [handel("2025-05-02", "101", "1,00")] }, /mehr Stück verkauft als gekauft/);
  scheitert({ vorjahr: null }, /braucht „vorjahr“ die Preise/);
  scheitert({ vorjahr: undefined }, /„vorjahr“ fehlt/);
  scheitert({ kaeufe: [handel("2025-02-03", "1", "1,00")] }, /Am 31\.12\.2024 waren keine Anteile/);
  scheitert({ vorjahr: preise("100,00", "100,00", "1,00", 2025) }, /nicht in 2024/);
  scheitert({ vorjahr: preise("0", "100,00") }, /„jeAnteil“ muss/);
  scheitert({ ausschuettungen: [ausschuettung("1,00", { datum: "2024-12-31" })] }, /nicht in 2025/);
  scheitert({ ausschuettungen: [ausschuettung("1,00", { quellensteuer: "2,00" })] }, /höher als „betrag“/);
  scheitert({ isin: "ABC" }, /„isin“/);
  scheitert({ fondsart: "etf" }, /„fondsart“/);
  scheitert({ nachweisFondsart: "" }, /nachweisFondsart/);
  scheitert({ fruehereVorabpauschalen: [frueher(2024, "1,00")] }, /von 2018 bis 2023/);
  scheitert({ kaeufe: [handel("2023-01-02", "1", "1,00")], fruehereVorabpauschalen: [frueher(2023, "1,00"), frueher(2023, "1,00")] }, /Jahr doppelt/);
});

test("Einkommensteuer: Fonds zählen mit und machen die Erklärung zur Pflicht", () => {
  const null0 = "0,00";
  const person = (kirchensteuerpflichtig: boolean, lohn: boolean): Felder => ({
    name: "Robin Beispiel (erfunden)", kirchensteuerpflichtig, anlagen: { betrieb: null, lohn, kapital: true, krypto: false, vermietung: [] }, lohnersatz: null0,
    altersvorsorge: { arbeitnehmeranteil: null0, arbeitgeberanteil: null0, gesetzlicheRente: null0, versorgungswerk: null0, basisrente: null0 },
    krankenversicherung: { art: "privat", beitraege: null0, erstattet: null0, zuschuss: null0, wahlleistungen: null0 }, pflegeversicherung: { beitraege: null0, erstattet: null0, zuschuss: null0 }, krankheitskostenAnspruch: false,
    weitereVorsorge: { arbeitslosigkeit: null0, erwerbsunfaehigkeit: null0, unfallHaftpflichtRisikoleben: null0 }, behinderung: null, hinterbliebenenPauschbetrag: false, gewerbesteuer: null,
  });
  const lohn = JSON.stringify({
    ...JSON.parse(lies("familie-anlage-n-2025.json")), name: "Robin Beispiel (erfunden)", arbeitswege: [], homeoffice: { tageOhneBetrieb: 0, tageOhneAnderenArbeitsplatz: 0 },
    lohnsteuerbescheinigungen: [{ arbeitgeber: "Test", steuerklasse: 1, bruttoarbeitslohn: "60000,00", lohnsteuer: null0, solidaritaetszuschlag: null0, kirchensteuer: null0, lohnersatz: null0, fahrtkostenSteuerfrei: null0, fahrtkostenPauschal: null0 }],
  });
  const est = (kirche: boolean, kap: string, mitLohn = false) => berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify({
    format: "steuern-einkommensteuer/1", jahr: 2025, ausschluss: nein(EST_AUSSCHLUESSE), veranlagung: "einzeln", personen: [person(kirche, mitLohn)], kinder: [], spenden: null0, kirchensteuer: { gezahlt: null0, erstattet: null0 }, belastungen: [], pflege: [],
    haushalt: { minijob: null0, dienste: null0, handwerker: null0 }, vorauszahlungen: { einkommensteuer: null0, solidaritaetszuschlag: null0 },
  })), mitLohn ? [kap, lohn] : [kap], "2027-01-02");
  const beispiel = lies("anlage-kap-inv-2025.json");
  const e = est(false, beispiel);
  // 2.966,33 liegen unter dem Grundfreibetrag: normaler Tarif, keine Steuer
  assert.deepEqual([e.kapital?.besteuerung, e.kapital?.einkuenfteCent, e.einkommensteuerCent], ["tarif", 296633, 0]);
  // Mit Lohn lohnt sich der feste Satz: 2.966,33 × 25 % = 741,58 − 30 = 711,58. Die Erklärung wird Pflicht.
  const viel = est(false, beispiel, true);
  assert.deepEqual([viel.kapital?.besteuerung, viel.kapital?.steuerCent], ["abgeltung", 71100]);
  assert.ok(viel.pflichtgruende.some((g) => g.includes("ohne deutschen Steuerabzug")));
  // Nur Verlust: kein Pflichtgrund aus Fonds
  const verlust = { ...JSON.parse(datei([fonds({ verkaeufe: [handel("2025-07-01", "100", "8000,00")] })])), name: "Robin Beispiel (erfunden)" };
  assert.deepEqual(est(false, JSON.stringify(verlust), true).pflichtgruende, []);
  // Mit Kirchensteuer: 2.846,33 / 4,09 = 695,92, in vollen Euro 695. 9 % = 62,55
  const kirche = est(true, JSON.stringify({ ...JSON.parse(beispiel), kirchensteuer: { land: "NW", ganzesJahr: true } }), true);
  assert.deepEqual([kirche.kapital?.besteuerung, kirche.kapital?.steuerCent, kirche.kirchensteuerKapital?.betragCent], ["abgeltung", 69500, 6255]);
  // Die Dateien widersprechen sich
  bricht(() => est(true, beispiel), /anderer Steuersatz/);
});

test("Abgabe: das Beispiel hat nichts Offenes und zeigt die Hinweise zu Fonds", () => {
  const a = pruefeAbgabe({ dateien: [{ name: "anlage-kap-inv-2025.json", text: lies("anlage-kap-inv-2025.json") }], fragen: [], zeitraum: null, jahr: null, konto: null, heute: "2027-01-02" });
  assert.deepEqual([a.bereit, a.hinweise.some((h) => h.includes("Anlage KAP-INV"))], [true, true]);
});
