import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ANLAGE_N_AUSSCHLUESSE, type AnlageN, berechneAnlageN, leseAnlageN } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const LOHN: Felder = { arbeitgeber: "Test GmbH (erfunden)", steuerklasse: 1, bruttoarbeitslohn: "40000,00", lohnsteuer: "5000,00", solidaritaetszuschlag: "0,00", kirchensteuer: "0,00", lohnersatz: "0,00", fahrtkostenSteuerfrei: "0,00", fahrtkostenPauschal: "0,00" };
const weg = (rest: Felder): Felder => ({ name: "Büro", tage: 200, kilometer: 10, davonAuto: 0, kostenOeffentliche: "0,00", ...rest });
const mittel = (rest: Felder): Felder => ({ name: "Gerät", datum: "2026-07-01", preis: "1200,00", beruflich: 100, abzug: "digital", ...rest });
const reise = (rest: Felder): Felder => ({ name: "Reise", fahrzeug: "keines", kilometer: 0, fahrkarten: "0,00", uebernachtung: "0,00", nebenkosten: "0,00", tage: [], ersetztReisekosten: "0,00", ersetztVerpflegung: "0,00", ...rest });

const datei = (rest: Felder = {}, jahr = 2026): string => JSON.stringify({
  format: "steuern-anlage-n/1", jahr, name: "Test (erfunden)", ausschluss: Object.fromEntries(Object.keys(ANLAGE_N_AUSSCHLUESSE).map((k) => [k, false])),
  lohnsteuerbescheinigungen: [LOHN], arbeitswege: [], homeoffice: { tageOhneBetrieb: 0, tageOhneAnderenArbeitsplatz: 0 }, arbeitsmittel: [], telefon: [], fortbildungen: [],
  gewerkschaft: "0,00", berufsverbaende: [], reisen: [], weitere: [], ...rest,
});
const rechne = (rest: Felder = {}, jahr = 2026): AnlageN => berechneAnlageN(leseAnlageN(datei(rest, jahr)));
const zeilen = (a: AnlageN): Record<string, number> => Object.fromEntries(a.ausfuellhilfe.map((e) => [`${e.zeile}/${e.kennzahl}`, e.wert]));

test("Beispiel: von Hand gerechnet (beispiel/README.md)", () => {
  const a = berechneAnlageN(leseAnlageN(readFileSync(join(resolve(import.meta.dirname, "../../.."), "beispiel/anlage-n-2026.json"), "utf8")));
  assert.deepEqual(Object.fromEntries(a.posten.map((p) => [p.text, p.betragCent])), {
    // 130 × 24 × 0,38 = 1.185,60 − 240,00 Zuschuss
    "Wege zur Arbeit (Entfernungspauschale)": 94560,
    "Homeoffice (Tagespauschale)": 51000, // 85 × 6
    Arbeitsmittel: 42565, // 1.190 / 156 Monate × 9 = 68,65, dazu 297,50 × 80 % = 238 und 119
    "Telefon und Internet": 10800, // 12 × 9
    Fortbildung: 38000,
    Dienstreisen: 21940, // 320 × 0,30 + 89 + 12 + 14 + (14 − 5,60)
    "Weitere Werbungskosten": 2450,
    Gewerkschaft: 31200,
  });
  assert.deepEqual([a.werbungskostenCent, a.abzug, a.einkuenfteCent, a.lohnsteuerCent], [292515, "werbungskosten", 4507485, 631200]);
  assert.ok(a.ausfuellhilfe.every((e) => e.zeile === null), "Für 2026 ist keine Zeile belegt");
});

test("Entfernungspauschale: Satz je Jahr", () => {
  // 2025: 200 × (20 × 0,30 + 10 × 0,38) = 200 × 9,80. 2026: 200 × 30 × 0,38
  const w = { arbeitswege: [weg({ kilometer: 30, davonAuto: 30 })] };
  assert.equal(rechne(w, 2025).werbungskostenCent, 196000);
  assert.equal(rechne(w, 2026).werbungskostenCent, 228000);
  // 2025 bis 20 km nur der niedrige Satz: 200 × 20 × 0,30
  assert.equal(rechne({ arbeitswege: [weg({ kilometer: 20 })] }, 2025).werbungskostenCent, 120000);
});

test("Entfernungspauschale: Höchstbetrag gilt nur ohne Auto", () => {
  // 220 × 70 × 0,38 = 5.852
  const ganz = (davonAuto: number): number => rechne({ arbeitswege: [weg({ tage: 220, kilometer: 70, davonAuto })] }).werbungskostenCent;
  assert.equal(ganz(70), 585200);
  assert.equal(ganz(0), 450000);
  // Zwei Arbeitsstätten: der Höchstbetrag gilt für beide zusammen (BMF-Schreiben, Beispiel 10)
  assert.equal(rechne({ arbeitswege: [weg({ tage: 220, kilometer: 30 }), weg({ name: "Zweitjob", tage: 220, kilometer: 40 })] }).werbungskostenCent, 450000);
});

test("Entfernungspauschale: Auto und Bahn gemischt, nach Beispiel 6 und 7 des BMF-Schreibens mit dem Satz für 2025", () => {
  // Bahn 220 × (20 × 0,30 + 50 × 0,38) = 5.500, höchstens 4.500. Auto 220 × 30 × 0,38 = 2.508
  assert.equal(rechne({ arbeitswege: [weg({ tage: 220, kilometer: 100, davonAuto: 30 })] }, 2025).werbungskostenCent, 700800);
  // Bahn 220 × (20 × 0,30 + 2 × 0,38) = 1.487,20. Auto 220 × 3 × 0,38 = 250,80
  assert.equal(rechne({ arbeitswege: [weg({ tage: 220, kilometer: 25, davonAuto: 3 })] }, 2025).werbungskostenCent, 173800);
  // Bahn nur 5 km, der Rest der ersten 20 km entfällt auf das Auto: 100 × (20 × 0,30 + 10 × 0,38) = 980
  assert.equal(rechne({ arbeitswege: [weg({ tage: 100, kilometer: 30, davonAuto: 25 })] }, 2025).werbungskostenCent, 98000);
});

test("Entfernungspauschale: teure Fahrkarten und Zuschuss des Arbeitgebers", () => {
  // Pauschale 200 × 10 × 0,38 = 760, Fahrkarten 900
  assert.equal(rechne({ arbeitswege: [weg({ kostenOeffentliche: "900,00" })] }).werbungskostenCent, 90000);
  assert.equal(rechne({ arbeitswege: [weg({ kostenOeffentliche: "759,99" })] }).werbungskostenCent, 76000);
  const mitZuschuss = (steuerfrei: string, pauschal: string): number => rechne({ lohnsteuerbescheinigungen: [{ ...LOHN, fahrtkostenSteuerfrei: steuerfrei, fahrtkostenPauschal: pauschal }], arbeitswege: [weg({})] }).werbungskostenCent;
  assert.equal(mitZuschuss("100,00", "60,00"), 60000);
  assert.equal(mitZuschuss("800,00", "0,00"), 0); // nie unter null
});

test("Homeoffice: 6 € je Tag, höchstens 1.260 €", () => {
  const h = (tageOhneBetrieb: number, tageOhneAnderenArbeitsplatz = 0): number => rechne({ homeoffice: { tageOhneBetrieb, tageOhneAnderenArbeitsplatz } }).werbungskostenCent;
  assert.deepEqual([h(100), h(210), h(211), h(150, 100)], [60000, 126000, 126000, 126000]);
});

test("Homeoffice neben einer anderen Tätigkeit: ein Höchstbetrag für beides", () => {
  const h = (tageOhneBetrieb: number, tageAndereTaetigkeit: number, tageOhneAnderenArbeitsplatz = 0) => {
    const n = rechne({ homeoffice: { tageOhneBetrieb, tageOhneAnderenArbeitsplatz, tageAndereTaetigkeit } });
    const tage = (s: string) => n.ausfuellhilfe.find((e) => e.schluessel === s)?.wert ?? 0;
    return [n.werbungskostenCent, tage("homeofficeAndererPlatz"), tage("homeofficeKeinPlatz")];
  };
  // 210 Tage sind der Höchstbetrag. 150 zählen schon woanders, hier bleiben 60 × 6 = 360
  assert.deepEqual(h(100, 150), [36000, 60, 0]);
  assert.deepEqual(h(60, 150), [36000, 60, 0]);
  assert.deepEqual(h(59, 150), [35400, 59, 0]);
  assert.deepEqual(h(40, 150, 60), [36000, 40, 20]);
  assert.deepEqual(h(1, 209), [600, 1, 0]);
  assert.deepEqual([h(50, 210), h(50, 300)], [[0, 0, 0], [0, 0, 0]]);
  bricht(() => h(166, 200), /mehr, als das Jahr hat/);
  const mitZeit = (tage: number, von: string, bis: string) => () => rechne({ homeoffice: { tageOhneBetrieb: tage, tageOhneAnderenArbeitsplatz: 0, zeitraum: { von, bis } } });
  assert.doesNotThrow(mitZeit(31, "2026-01-01", "2026-01-31"));
  bricht(mitZeit(32, "2026-01-01", "2026-01-31"), /passen nicht in „zeitraum“/);
  bricht(mitZeit(5, "2025-12-01", "2026-01-31"), /muss in 2026 liegen/);
});

test("Homeoffice: derselbe Tag nicht im Betrieb, außer ohne anderen Arbeitsplatz", () => {
  const arbeitswege = [weg({ tage: 200 })];
  bricht(() => rechne({ arbeitswege, homeoffice: { tageOhneBetrieb: 166, tageOhneAnderenArbeitsplatz: 0 } }), /mehr, als das Jahr hat/);
  // Lehrerin: 200 Tage Schule, an denselben Tagen zu Hause vorbereitet. 200 × 10 × 0,38 + 200 × 6
  assert.equal(rechne({ arbeitswege, homeoffice: { tageOhneBetrieb: 0, tageOhneAnderenArbeitsplatz: 200 } }).werbungskostenCent, 196000);
});

test("Arbeitsmittel: sofort, digital, verteilt", () => {
  const m = (rest: Felder, jahr = 2026): number => rechne({ arbeitsmittel: [mittel(rest)] }, jahr).werbungskostenCent;
  assert.equal(m({}), 120000);
  assert.equal(m({ beruflich: 50 }), 60000);
  assert.equal(m({ preis: "952,00", preisNetto: "800,00", abzug: "sofort" }), 95200);
  // 1.200 / 5 Jahre, ab Juli 6 Monate = 120. Im Jahr danach 240, nach Ablauf nichts mehr
  assert.equal(m({ abzug: "verteilen", nutzungsdauer: 5 }), 12000);
  assert.equal(m({ abzug: "verteilen", nutzungsdauer: 5, datum: "2025-07-01" }), 24000);
  assert.equal(m({ abzug: "verteilen", nutzungsdauer: 5, datum: "2020-07-01" }), 0);
  bricht(() => m({ preis: "952,01", preisNetto: "800,01", abzug: "sofort" }), /über 800,00 €/);
  // Ohne „preisNetto“: Ist schon der Preis mit Umsatzsteuer höchstens 800 €, liegt der ohne nie darüber. Ab 800,01 € wird gefragt.
  assert.equal(m({ preis: "240,00", abzug: "sofort" }), 24000);
  assert.equal(m({ preis: "800,00", abzug: "sofort" }), 80000);
  bricht(() => m({ preis: "800,01", abzug: "sofort" }), /preisNetto“ fehlt.*über 800,00 €/);
  // Zu niedrig: 700 × 1,19 = 833. 800 × 1,19 = 952, dazu 5 Cent für gerundete Posten
  bricht(() => m({ preis: "1190,00", preisNetto: "700,00", abzug: "sofort" }), /preisNetto“ ist zu niedrig.*833,00 €.*1\.190,00 €/);
  bricht(() => m({ preis: "1190,00", preisNetto: "0,00", abzug: "sofort" }), /zu niedrig/);
  bricht(() => m({ preis: "1190,00", preisNetto: "100,00", abzug: "verteilen", nutzungsdauer: 5 }), /zu niedrig/);
  assert.equal(m({ preis: "952,05", preisNetto: "800,00", abzug: "sofort" }), 95205);
  bricht(() => m({ preis: "952,06", preisNetto: "800,00", abzug: "sofort" }), /zu niedrig/);
  assert.equal(m({ preis: "856,00", preisNetto: "800,00", abzug: "sofort" }), 85600);
  bricht(() => m({ datum: "2025-12-31" }), /nur im Jahr des Kaufs/);
  bricht(() => m({ datum: "2027-01-01" }), /nach 2026/);
  bricht(() => m({ abzug: "verteilen" }), /nutzungsdauer/);
  bricht(() => m({ beruflich: 9 }), /offen/);
});

test("Telefon: 20 %, höchstens 20 € je Monat, nur mit Rechnung", () => {
  // 40 × 20 % = 8, 150 × 20 % = 30 wird 20, 50 × 20 % = 10 − 4 ersetzt = 6
  const telefon = [{ monat: 1, betrag: "40,00", ersetzt: "0,00" }, { monat: 2, betrag: "150,00", ersetzt: "0,00" }, { monat: 3, betrag: "50,00", ersetzt: "4,00" }];
  assert.equal(rechne({ telefon }).werbungskostenCent, 3400);
  bricht(() => rechne({ telefon: [telefon[0], telefon[0]] }), /mehrfach/);
});

test("Dienstreisen: Kilometer, Verpflegung, Kürzung, Ersatz", () => {
  const r = (rest: Felder): number => rechne({ reisen: [reise(rest)] }).werbungskostenCent;
  assert.equal(r({ fahrzeug: "auto", kilometer: 100 }), 3000);
  assert.equal(r({ fahrzeug: "anderes-motorfahrzeug", kilometer: 100 }), 2000);
  const tag = (art: string, ...mahlzeiten: string[]): Felder => ({ art, mahlzeiten });
  // 14 + 28 + 14 = 56
  assert.equal(r({ tage: [tag("an-oder-abreise"), tag("24-stunden"), tag("an-oder-abreise")] }), 5600);
  // 28 − 5,60 − 11,20 = 11,20. Kurzer Tag mit Mittag- und Abendessen: 14 − 22,40 wird 0
  assert.equal(r({ tage: [tag("24-stunden", "fruehstueck", "mittagessen"), tag("ueber-8-stunden", "mittagessen", "abendessen")] }), 1120);
  // Ersatz über den Kosten mindert nur diese Kosten: 50 − 80 wird 0, 14 bleibt
  assert.equal(r({ fahrkarten: "50,00", ersetztReisekosten: "80,00", tage: [tag("ueber-8-stunden")] }), 1400);
  bricht(() => r({ kilometer: 10 }), /eigenem Fahrzeug/);
  bricht(() => r({ tage: [tag("24-stunden", "brunch")] }), /mahlzeiten/);
});

test("Pauschbetrag: gilt, wenn er höher ist, höchstens bis zum Lohn", () => {
  const a = rechne({ weitere: [{ name: "Bewerbung", betrag: "1230,00" }] });
  assert.deepEqual([a.abzug, a.abzugCent, a.einkuenfteCent], ["pauschbetrag", 123000, 3877000]);
  assert.equal(rechne({ weitere: [{ name: "Bewerbung", betrag: "1230,01" }] }).abzug, "werbungskosten");
  const klein = rechne({ lohnsteuerbescheinigungen: [{ ...LOHN, bruttoarbeitslohn: "1000,00" }] });
  assert.deepEqual([klein.pauschbetragCent, klein.einkuenfteCent], [100000, 0]);
  // Echte Kosten dürfen höher sein als der Lohn: 1.000 − 1.500
  assert.equal(rechne({ lohnsteuerbescheinigungen: [{ ...LOHN, bruttoarbeitslohn: "1000,00" }], fortbildungen: [{ name: "Kurs", betrag: "1500,00" }] }).einkuenfteCent, -50000);
});

test("Gewerkschaft: ab 2026 neben dem Pauschbetrag, 2025 nicht", () => {
  const g = { gewerkschaft: "300,00", fortbildungen: [{ name: "Kurs", betrag: "500,00" }] };
  // 800 € Kosten liegen unter 1.230 €
  assert.equal(rechne(g, 2025).abzugCent, 123000);
  assert.equal(rechne(g, 2026).abzugCent, 153000);
  // 1.300 + 300: 2025 zählen 1.600, 2026 auch, nicht 1.530
  const viel = { ...g, fortbildungen: [{ name: "Kurs", betrag: "1300,00" }] };
  assert.deepEqual([rechne(viel, 2025).abzugCent, rechne(viel, 2026).abzugCent], [160000, 160000]);
  // 1.000 + 300 liegen 2025 über, 2026 unter Pauschbetrag + Beitrag
  const knapp = { ...g, fortbildungen: [{ name: "Kurs", betrag: "1000,00" }] };
  assert.deepEqual([rechne(knapp, 2025).abzugCent, rechne(knapp, 2026).abzugCent], [130000, 153000]);
});

test("Ausfüllhilfe 2025: Zeilen des Vordrucks, zweiter Job in Steuerklasse 6", () => {
  const a = rechne({
    lohnsteuerbescheinigungen: [{ ...LOHN, lohnersatz: "700,00" }, { ...LOHN, steuerklasse: 6, bruttoarbeitslohn: "6000,00", lohnsteuer: "900,00" }],
    arbeitswege: [weg({ kilometer: 30, davonAuto: 10 })], gewerkschaft: "120,00", homeoffice: { tageOhneBetrieb: 20, tageOhneAnderenArbeitsplatz: 5 },
    telefon: [{ monat: 1, betrag: "40,00", ersetzt: "0,00" }], weitere: [{ name: "Bewerbung", betrag: "12,00" }],
  }, 2025);
  assert.deepEqual(zeilen(a), {
    "4/168": 1, "5/110": 4000000, "6/140": 500000, "5/111": 600000, "6/141": 90000, "20/119": 70000,
    "29/110": 200, "30/111": 30, "31/112": 10, "33/null": 20, "53/310": 12000, "58/335": 20, "59/336": 5, "64/380": 2000,
  });
});

test("Ausschlüsse, fehlende Antworten und unbekannte Felder brechen ab", () => {
  const alle = Object.fromEntries(Object.keys(ANLAGE_N_AUSSCHLUESSE).map((k) => [k, false]));
  for (const k of Object.keys(ANLAGE_N_AUSSCHLUESSE)) {
    bricht(() => rechne({ ausschluss: { ...alle, [k]: true } }), new RegExp(`„${k}“`));
    const { [k]: _, ...ohne } = alle;
    bricht(() => rechne({ ausschluss: ohne }), /fehlt/);
  }
  bricht(() => rechne({ gehalt: "1,00" }), /gehalt/);
  bricht(() => rechne({ lohnsteuerbescheinigungen: [] }), /Lohnsteuerbescheinigung/);
  bricht(() => rechne({}, 2027), /2027 wird nicht unterstützt/);
  bricht(() => leseAnlageN('{"format":"steuern-buchungen/1"}'), /Unbekanntes Format/);
});
