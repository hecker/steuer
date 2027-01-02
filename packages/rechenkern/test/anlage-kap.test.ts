import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ANLAGE_KAP_AUSSCHLUESSE, type AnlageKap, BUNDESLAENDER, berechneAnlageKap, leseAnlageKap } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const bank = (rest: Felder): Felder => ({
  bank: "Bank (erfunden)", kapitalertraege: "0,00", aktiengewinne: "0,00", aktiengewinneVorVerrechnung: "0,00", verlusteOhneAktien: "0,00", verlusteAktien: "0,00", sparerPauschbetrag: "0,00",
  kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00", auslaendischeSteuerAngerechnet: "0,00", auslaendischeSteuerNichtAngerechnet: "0,00", ...rest,
});
const handel = (datum: string, stueck: string, betrag: string, rest: Felder = {}): Felder => ({ datum, stueck, betrag, gebuehren: "0,00", waehrung: "EUR", ...rest });
const ertrag = (betrag: string, quellensteuer = "0,00", rest: Felder = {}): Felder => ({ datum: "2026-05-04", art: "dividende", name: "Firma (erfunden)", betrag, quellensteuer, erstattungsanspruch: "0,00", waehrung: "EUR", ...rest });
const aktie = (kaeufe: Felder[], verkaeufe: Felder[], rest: Felder = {}): Felder => ({ name: "Aktie (erfunden)", sitz: "ausland", kaeufe, verkaeufe, ...rest });
const depot = (wertpapiere: Felder[], ertraege: Felder[] = [], name = "Depot"): Felder => ({ name, wertpapiere, ertraege });

const datei = (rest: Felder = {}, jahr = 2026): string => JSON.stringify({
  format: "steuern-anlage-kap/1", jahr, name: "Test (erfunden)", veranlagung: "einzeln", kirchensteuer: null, ausschluss: Object.fromEntries(Object.keys(ANLAGE_KAP_AUSSCHLUESSE).map((k) => [k, false])),
  sparerPauschbetragAnderswo: "0,00", verlustvortrag: { aktien: "0,00", sonstige: "0,00" }, steuerbescheinigungen: [], auslandsdepots: [], ...rest,
});
const rechne = (rest: Felder = {}, jahr = 2026): AnlageKap => berechneAnlageKap(leseAnlageKap(datei(rest, jahr)));
const scheitert = (rest: Felder, muster: RegExp, jahr = 2026): void => bricht(() => leseAnlageKap(datei(rest, jahr)), muster);

test("Beispiel: von Hand gerechnet (beispiel/README.md)", () => {
  const a = berechneAnlageKap(leseAnlageKap(readFileSync(join(resolve(import.meta.dirname, "../../.."), "beispiel/anlage-kap-2026.json"), "utf8")));
  // (3.300 − 6,60) / 1,10 = 2.994,00; (1.000 + 5) / 1,25 = 804,00; (1.250,00 + 4,17) / 2 = 627,085 → 627,09
  assert.deepEqual(a.verkaeufe.map((v) => [v.erloesCent, v.gebuehrenCent, v.anschaffungCent, v.gewinnCent]), [[300000, 600, 143109, 156291]]);
  // Aktien 1.562,91 − 300; sonst 1.400 + 100 + 200 + 50
  assert.deepEqual([a.rechnung.aktienCent, a.rechnung.sonstigeCent, a.rechnung.vortragAktienVerbrauchtCent], [126291, 175000, 50000]);
  // 1.262,91 − 500 + 1.750 = 2.512,91 − 900 = 1.612,91
  assert.deepEqual([a.rechnung.nachVerlustenCent, a.rechnung.sparerPauschbetragCent, a.rechnung.einkuenfteCent], [251291, 90000, 161291]);
  // 403,23 − 45 = 358,23; 5,5 % = 19,70(2); − 211
  assert.deepEqual([a.steuerVorAnrechnungCent, a.angerechnetCent, a.steuerCent, a.solidaritaetszuschlagCent, a.nachzahlungCent], [40323, 4500, 35823, 1970, 16693]);
  assert.ok(a.ausfuellhilfe.every((e) => e.zeile === null), "Für 2026 ist keine Zeile belegt");
});

test("Amtliches Beispiel Rn. 119: Aktienverluste zwischen zwei Banken, verrechnete Verluste leben wieder auf", () => {
  const a = rechne({ steuerbescheinigungen: [
    bank({ bank: "A", kapitalertraege: "2000,00", aktiengewinne: "2000,00", aktiengewinneVorVerrechnung: "4000,00" }),
    bank({ bank: "B", kapitalertraege: "8000,00", verlusteAktien: "4000,00" }),
  ] });
  // Aktien 4.000 − 4.000 = 0; sonst 8.000 − 2.000 = 6.000; − 1.000 Pauschbetrag
  assert.deepEqual([a.rechnung.aktienCent, a.rechnung.sonstigeCent, a.rechnung.einkuenfteCent, a.rechnung.verlustAktienCent], [0, 600000, 500000, 0]);
});

test("Amtliches Beispiel Rn. 122: ausländische Steuer höchstens bis zur Steuer", () => {
  const a = rechne({ steuerbescheinigungen: [
    // Bank X: −300 Verlust und 100 Dividende, es bleiben 200 Verlust, 15 € Steuer nicht angerechnet
    bank({ bank: "X", verlusteOhneAktien: "200,00", auslaendischeSteuerNichtAngerechnet: "15,00" }),
    bank({ bank: "Y", kapitalertraege: "700,00", sparerPauschbetrag: "700,00", auslaendischeSteuerNichtAngerechnet: "70,00" }),
    bank({ bank: "Z", kapitalertraege: "624,00", kapitalertragsteuer: "156,00" }),
  ] });
  // 1.124 − 1.000 = 124; 25 % = 31; Anrechnung 31 von 85; 156 zurück
  assert.deepEqual([a.rechnung.einkuenfteCent, a.steuerVorAnrechnungCent, a.auslaendischeSteuerCent, a.angerechnetCent, a.steuerCent, a.nachzahlungCent], [12400, 3100, 8500, 3100, 0, -15600]);
});

test("Amtliches Beispiel Rn. 202 Nr. 3: Steuer nach Verlust, ohne Pauschbetrag", () => {
  const a = rechne({ sparerPauschbetragAnderswo: "1000,00", steuerbescheinigungen: [
    bank({ bank: "A", kapitalertraege: "600,00", kapitalertragsteuer: "85,00", auslaendischeSteuerAngerechnet: "65,00" }), bank({ bank: "B", verlusteOhneAktien: "300,00" }),
  ] });
  // 300 × 25 % = 75 − 65 = 10; 5,5 % = 0,55; 10,55 − 85 = −74,45
  assert.deepEqual([a.rechnung.einkuenfteCent, a.steuerCent, a.solidaritaetszuschlagCent, a.nachzahlungCent], [30000, 1000, 55, -7445]);
});

test("Älteste Käufe zuerst, je Depot, jeder Kauf geht auf den Cent auf", () => {
  const kaeufe = [handel("2025-02-03", "3", "100,00"), handel("2024-01-02", "1,5", "30,00")];
  const a = rechne({ auslandsdepots: [
    // 2025 verkauft: 1,5 Stück vom Januar 2024. Das zählt nicht 2026, verbraucht aber den Bestand.
    depot([aktie(kaeufe, [handel("2026-03-02", "1", "50,00"), handel("2026-04-01", "2", "50,00"), handel("2025-06-02", "1,5", "99,00")])], [], "Eins"),
    depot([aktie([handel("2020-01-02", "1", "10,00")], [handel("2026-03-02", "1", "50,00")])], [], "Zwei"),
  ] });
  // 100 / 3 = 33,33, der Rest 66,67. Depot „Zwei“: eigener Kauf für 10.
  assert.deepEqual(a.verkaeufe.map((v) => [v.depot, v.anschaffungCent, v.gewinnCent]), [["Eins", 3333, 1667], ["Eins", 6667, -1667], ["Zwei", 1000, 4000]]);
  assert.deepEqual(a.verkaeufe[0]?.herkunft, [{ datum: "2025-02-03", stueck: 1_000_000, kostenCent: 3333 }]);
});

test("Kauf und Verkauf mit eigenem Tageskurs, Gebühren in beiden Währungen", () => {
  const a = rechne({ kursquelle: "erfunden", auslandsdepots: [depot([aktie(
    [handel("2025-01-02", "10", "1000,00", { waehrung: "USD", kurs: "1,25", gebuehrenEuro: "2,00" })],
    [handel("2026-01-05", "10", "1000,00", { waehrung: "USD", kurs: "1,00", gebuehren: "3,00", gebuehrenEuro: "1,00" })],
  )])] });
  // 1.000 − 3 − 1 − (800 + 2) = 194, allein aus der Währung
  assert.equal(a.verkaeufe[0]?.gewinnCent, 19400);
});

test("Reihenfolge der Verluste (Rn. 118)", () => {
  const mit = (gewinn: string, verlusteOhneAktien: string, aktien: string, sonstige: string) => rechne({ verlustvortrag: { aktien, sonstige }, steuerbescheinigungen: [
    bank({ kapitalertraege: gewinn, aktiengewinne: gewinn, aktiengewinneVorVerrechnung: gewinn }), bank({ verlusteOhneAktien }),
  ] }).rechnung;
  // 5.000 − 1.000 = 4.000; Aktienvortrag 3.000; übriger Vortrag 500; 500 − Pauschbetrag 500
  const a = mit("5000,00", "1000,00", "3000,00", "500,00");
  assert.deepEqual([a.vortragAktienVerbrauchtCent, a.vortragSonstigeVerbrauchtCent, a.nachVerlustenCent, a.sparerPauschbetragCent, a.einkuenfteCent, a.verlustAktienCent, a.verlustSonstigeCent], [300000, 50000, 50000, 50000, 0, 0, 0]);
  // 1.000 − 1.500: nichts übrig, 500 neue Verluste, Vorträge bleiben
  const b = mit("1000,00", "1500,00", "700,00", "200,00");
  assert.deepEqual([b.nachVerlustenCent, b.sparerPauschbetragCent, b.verlustAktienCent, b.verlustSonstigeCent], [0, 0, 70000, 70000]);
});

test("Aktienverluste zählen nicht gegen Dividenden", () => {
  const a = rechne({ verlustvortrag: { aktien: "100,00", sonstige: "0,00" }, auslandsdepots: [depot([aktie([handel("2025-01-02", "1", "500,00")], [handel("2026-01-05", "1", "200,00")])], [ertrag("1500,00")])] });
  // 1.500 − 1.000 = 500; 125 + 6,87(5); Aktienverluste 100 + 300
  assert.deepEqual([a.rechnung.einkuenfteCent, a.steuerCent, a.solidaritaetszuschlagCent, a.nachzahlungCent, a.rechnung.verlustAktienCent], [50000, 12500, 687, 13187, 40000]);
  assert.ok(a.hinweise.some((h) => h.includes("2 BvL 3/21")));
});

test("Ausländische Steuer je Ertrag höchstens 25 %, ohne Erstattungsanspruch", () => {
  const a = rechne({ auslandsdepots: [depot([], [ertrag("1000,00", "300,00"), ertrag("1000,00", "350,00", { erstattungsanspruch: "200,00" }), ertrag("1000,00")])] });
  // 250 + 150 = 400; (3.000 − 1.000) × 25 % = 500 − 400 = 100
  assert.deepEqual([a.auslaendischeSteuerCent, a.steuerCent, a.solidaritaetszuschlagCent], [40000, 10000, 550]);
  assert.ok(a.hinweise.some((h) => h.includes("höher als 25 %")));
});

test("Pauschbetrag: gemeinsam 2.000 €, anderswo Verbrauchtes zählt ab", () => {
  const zinsen = { auslandsdepots: [depot([], [ertrag("2500,00", "0,00", { art: "zinsen" })])] };
  assert.equal(rechne({ ...zinsen, veranlagung: "zusammen" }).rechnung.einkuenfteCent, 50000);
  assert.equal(rechne({ ...zinsen, sparerPauschbetragAnderswo: "801,00" }).rechnung.einkuenfteCent, 230100);
});

test("Formularzeilen 2025", () => {
  const am = { datum: "2025-05-05" };
  const a = rechne({
    steuerbescheinigungen: [bank({ kapitalertraege: "900,00", aktiengewinne: "400,00", aktiengewinneVorVerrechnung: "400,00", sparerPauschbetrag: "900,00" })],
    auslandsdepots: [depot([
      aktie([handel("2024-01-02", "2", "200,00")], [handel("2025-01-03", "1", "150,00"), handel("2025-02-03", "1", "70,00")]),
      aktie([handel("2024-01-02", "1", "100,00")], [handel("2025-01-03", "1", "120,00")], { name: "Deutsche Aktie (erfunden)", sitz: "inland" }),
    ], [ertrag("80,00", "12,00", am)])],
  }, 2025);
  assert.deepEqual(a.ausfuellhilfe.map((e) => [e.zeile, e.kennzahl, e.wertCent]), [
    [7, "210", 90000], [8, "212", 40000], [16, "217", 90000], [17, "218", 0],
    [19, "234", 10000], // 80 + 50 − 30
    [null, null, 2000], // deutsche Aktie: Zeile 18 oder 19 ist offen
    [20, "232", 7000], [23, "236", 3000], [41, "284", 1200],
  ]);
});

test("Abbruch statt falscher Zahl", () => {
  const mit = (w: Felder): Felder => ({ auslandsdepots: [depot([w])] });
  const kauf = handel("2025-01-02", "1", "10,00");
  for (const feld of Object.keys(ANLAGE_KAP_AUSSCHLUESSE)) {
    scheitert({ steuerbescheinigungen: [bank({})], ausschluss: { ...Object.fromEntries(Object.keys(ANLAGE_KAP_AUSSCHLUESSE).map((k) => [k, false])), [feld]: true } }, new RegExp(feld));
  }
  scheitert({}, /fehlt eine Steuerbescheinigung/);
  scheitert({ steuerbescheinigungen: [bank({})] }, /2024/, 2024);
  scheitert(mit(aktie([kauf], [handel("2026-01-02", "1,000001", "10,00")])), /mehr Stück verkauft als gekauft/);
  scheitert(mit(aktie([handel("2026-02-02", "1", "10,00")], [handel("2026-01-02", "1", "10,00")])), /mehr Stück verkauft als gekauft/);
  scheitert(mit(aktie([handel("2008-12-30", "1", "10,00")], [])), /vor 2009/);
  scheitert(mit(aktie([handel("2027-01-04", "1", "10,00")], [])), /liegt nach 2026/);
  scheitert(mit(aktie([handel("2025-01-02", "1", "10,00", { waehrung: "USD" })], [])), /„kurs“ muss/);
  scheitert(mit(aktie([handel("2025-01-02", "1", "10,00", { waehrung: "USD", kurs: "1,10" })], [])), /kursquelle/);
  scheitert(mit(aktie([handel("2025-01-02", "1", "10,00", { kurs: "1,10" })], [])), /nur bei fremder Währung/);
  scheitert({ auslandsdepots: [depot([aktie([kauf], []), aktie([kauf], [])])] }, /steht mehrfach/);
  scheitert({ auslandsdepots: [depot([]), depot([])] }, /denselben Namen/);
  scheitert({ auslandsdepots: [depot([], [ertrag("10,00", "0,00", { datum: "2025-12-31" })])] }, /nicht in 2026/);
  scheitert({ auslandsdepots: [depot([], [ertrag("10,00", "11,00")])] }, /höher als „betrag“/);
  scheitert({ auslandsdepots: [depot([], [ertrag("10,00", "1,00", { erstattungsanspruch: "2,00" })])] }, /höher als „quellensteuer“/);
  scheitert({ steuerbescheinigungen: [bank({ aktiengewinne: "1,00", aktiengewinneVorVerrechnung: "1,00" })] }, /Teil von Zeile 7/);
  scheitert({ steuerbescheinigungen: [bank({ kapitalertraege: "5,00", aktiengewinne: "5,00" })] }, /vor Verrechnung/);
});

test("Hinweis, wenn Steuer und Erträge der Bescheinigung nicht zusammenpassen", () => {
  const passt = (kapitalertragsteuer: string): boolean => !rechne({ steuerbescheinigungen: [bank({ kapitalertraege: "2000,00", sparerPauschbetrag: "1000,00", kapitalertragsteuer })] }).hinweise.some((h) => h.includes("abgeschrieben"));
  assert.deepEqual([passt("250,00"), passt("520,00")], [true, false]);
});

const kirche = (land: string, rest: Felder = {}): Felder => ({ land, ganzesJahr: true, ...rest });
const steuern = (a: AnlageKap) => [a.steuerCent, a.solidaritaetszuschlagCent, a.kirchensteuer?.kirchensteuerCent, a.nachzahlungCent];

test("Kirchensteuer, amtliches Beispiel Rn. 183a: 9 %, von der Bank einbehalten", () => {
  const a = rechne({ kirchensteuer: kirche("NW"), sparerPauschbetragAnderswo: "1000,00", steuerbescheinigungen: [
    bank({ kapitalertraege: "138879,46", kapitalertragsteuer: "33955,86", solidaritaetszuschlag: "1867,57", kirchensteuer: "3056,03" }),
  ] });
  // 138.879,46 / 4,09 = 33.955,858; 5,5 % = 1.867,572; 9 % = 3.056,027
  assert.deepEqual(steuern(a), [3395586, 186757, 305603, 0]);
  assert.deepEqual([a.kirchensteuer?.fehltBeiBank, a.auswahl, a.hinweise.some((h) => h.includes("abgeschrieben"))], [false, [], false]);
  assert.ok(a.hinweise.some((h) => h.includes("nicht als Sonderausgabe")));
});

test("Kirchensteuer 8 %: mit Einbehalt geht es auf, mit Sperrvermerk wird nachgezahlt", () => {
  const bayern = (rest: Felder) => rechne({ kirchensteuer: kirche("BY"), steuerbescheinigungen: [bank({ kapitalertraege: "5080,00", sparerPauschbetrag: "1000,00", ...rest })] });
  // 5.080 − 1.000 = 4.080; / 4,08 = 1.000; Soli 55; Kirchensteuer 80
  const mit = bayern({ kapitalertragsteuer: "1000,00", solidaritaetszuschlag: "55,00", kirchensteuer: "80,00" });
  assert.deepEqual(steuern(mit), [100000, 5500, 8000, 0]);
  assert.ok(mit.hinweise.some((h) => h.includes("meist freiwillig")));
  // Ohne Kirchensteuer hat die Bank 25 % von 4.080 = 1.020 und 56,10 Soli einbehalten. 1.135 − 1.076,10 = 58,90
  const ohne = bayern({ kapitalertragsteuer: "1020,00", solidaritaetszuschlag: "56,10", kirchensteuer: "0,00" });
  assert.deepEqual(steuern(ohne), [100000, 5500, 8000, 5890]);
  assert.equal(ohne.kirchensteuer?.ermaessigungCent, 2000);
  assert.ok(ohne.hinweise.some((h) => h.includes("Sperrvermerk")) && ohne.hinweise.some((h) => h.includes("Kirchensteueramt")));
  assert.ok(!ohne.hinweise.some((h) => h.includes("meist freiwillig") || h.includes("abgeschrieben")));
});

test("Kirchensteuer 9 %: zwei Banken, nur eine hat sie einbehalten", () => {
  const a = rechne({ kirchensteuer: kirche("SN"), sparerPauschbetragAnderswo: "1000,00", steuerbescheinigungen: [
    bank({ bank: "A", kapitalertraege: "4090,00", kapitalertragsteuer: "1000,00", solidaritaetszuschlag: "55,00", kirchensteuer: "90,00" }),
    bank({ bank: "B", kapitalertraege: "4090,00", kapitalertragsteuer: "1022,50", solidaritaetszuschlag: "56,23", kirchensteuer: "0,00" }),
  ] });
  // 8.180 / 4,09 = 2.000; 110; 180. Einbehalten 2.022,50 + 111,23 + 90 = 2.223,73. 2.290 − 2.223,73 = 66,27
  assert.deepEqual(steuern(a), [200000, 11000, 18000, 6627]);
  assert.deepEqual(a.hinweise.filter((h) => h.includes("Sperrvermerk")).map((h) => h.slice(0, 2)), ["B:"]);
  assert.ok(!a.hinweise.some((h) => h.includes("abgeschrieben")));
});

test("Kirchensteuer im ausländischen Depot, ausländische Steuer zählt vierfach in der Formel", () => {
  const depotMit = (betrag: string, quellensteuer: string, land = "HE") => rechne({ kirchensteuer: kirche(land), auslandsdepots: [depot([], [ertrag(betrag, quellensteuer)])] });
  // (4.090 − 4 × 100) / 4,09 = 902,20; 5,5 % = 49,62(1); 9 % = 81,19(8) → 81,20
  const a = depotMit("5090,00", "100,00");
  assert.deepEqual(steuern(a), [90220, 4962, 8120, 103302]);
  // 1.022,50 − 100 − 902,20
  assert.deepEqual([a.steuerVorAnrechnungCent, a.angerechnetCent, a.kirchensteuer?.ermaessigungCent, a.auswahl], [102250, 10000, 2030, []]);
  // Mit 8 %: 3.690 / 4,08 = 904,41(2); 49,74(3); 72,35(3)
  assert.deepEqual(steuern(depotMit("5090,00", "100,00", "BW")).slice(0, 3), [90441, 4974, 7235]);
  // Grenze: 100 € zu versteuern, 25 € ausländische Steuer verbrauchen alles, der Rest verfällt
  assert.deepEqual(steuern(depotMit("1100,00", "25,00")), [0, 0, 0, 0]);
  const zuViel = depotMit("1100,00", "200,00");
  assert.deepEqual([...steuern(zuViel), zuViel.angerechnetCent], [0, 0, 0, 0, 2500]);
  // (100 − 4 × 24) / 4,09 = 0,97(8) → 0,98; 0,05(39); 0,08(8) → 0,09
  assert.deepEqual(steuern(depotMit("1100,00", "24,00")), [98, 5, 9, 112]);
  // Alles im Pauschbetrag
  assert.deepEqual(steuern(depotMit("1000,00", "0,00")), [0, 0, 0, 0]);
});

test("Pauschbetrag von 2.000 €, wenn nur die Person mit den Kapitalerträgen in der Kirche ist", () => {
  // 6.090 − 2.000 = 4.090
  assert.deepEqual(steuern(rechne({ veranlagung: "zusammen", kirchensteuer: kirche("HH"), auslandsdepots: [depot([], [ertrag("6090,00")])] })), [100000, 5500, 9000, 114500]);
});

test("Kirchensteuersatz je Land, Ausnahme Bad Wimpfen", () => {
  for (const jahr of [2025, 2026]) {
    const satz = (k: Felder) => rechne({ kirchensteuer: k, steuerbescheinigungen: [bank({ kirchensteuer: "0,00" })] }, jahr).kirchensteuer?.satz;
    for (const land of Object.keys(BUNDESLAENDER)) assert.equal(satz(kirche(land)), land === "BW" || land === "BY" ? 8 : 9, land);
    assert.equal(satz(kirche("BW", { badWimpfenKatholisch: true })), 9);
  }
});

test("Formularzeilen für Kirchensteuer 2025, 2026 offen", () => {
  const zeilen = (jahr: number, kirchensteuer: string) => {
    const a = rechne({ kirchensteuer: kirche("NI"), sparerPauschbetragAnderswo: "1000,00", steuerbescheinigungen: [
      bank({ kapitalertraege: "4090,00", kapitalertragsteuer: "1000,00", solidaritaetszuschlag: "55,00", kirchensteuer }),
      bank({ kapitalertraege: "4,00", kapitalertragsteuer: "1,00", kirchensteuer: "0,00" }),
    ] }, jahr);
    return [a.ausfuellhilfe.filter((e) => e.schluessel === "kirchensteuer").map((e) => [e.zeile, e.kennzahl, e.wertCent]), a.auswahl.map((e) => [e.zeile, e.kennzahl, e.eingabe])];
  };
  assert.deepEqual(zeilen(2025, "90,00"), [[[39, "282", 9000]], [[5, "202", "1 = Ja"], [6, "203", "1 = Ja"]]]);
  assert.deepEqual(zeilen(2026, "90,00"), [[[null, null, 9000]], [[null, null, "1 = Ja"], [null, null, "1 = Ja"]]]);
});

test("Kirchensteuer: frühere Dateien gelten weiter, Widersprüche brechen ab", () => {
  const ausschluss = (kirchensteuer?: boolean): Felder => ({ ...Object.fromEntries(Object.keys(ANLAGE_KAP_AUSSCHLUESSE).map((k) => [k, false])), ...(kirchensteuer === undefined ? {} : { kirchensteuer }) });
  const b = { steuerbescheinigungen: [bank({})] };
  assert.equal(rechne({ ...b, kirchensteuer: undefined, ausschluss: ausschluss(false) }).kirchensteuer, null);
  scheitert({ ...b, kirchensteuer: undefined, ausschluss: ausschluss(true) }, /„kirchensteuer“ fehlt.*Bundesland/);
  scheitert({ ...b, kirchensteuer: undefined }, /„kirchensteuer“ fehlt/);
  scheitert({ ...b, ausschluss: ausschluss(true) }, /oben in der Datei steht aber null/);
  scheitert({ steuerbescheinigungen: [bank({ kirchensteuer: "0,00" })], kirchensteuer: kirche("NW"), ausschluss: ausschluss(false) }, /oben in der Datei steht aber ein Bundesland/);
  scheitert({ ...b, kirchensteuer: kirche("NW") }, /„kirchensteuer“/);
  scheitert({ ...b, kirchensteuer: kirche("XX") }, /„land“/);
  scheitert({ ...b, kirchensteuer: { land: "NW" } }, /„ganzesJahr“ fehlt/);
  scheitert({ ...b, kirchensteuer: kirche("NW", { ganzesJahr: false }) }, /nur nach Monaten.*nicht unterstützt/);
  scheitert({ ...b, kirchensteuer: kirche("NW", { badWimpfenKatholisch: true }) }, /nur mit „land“ BW/);
  scheitert({ steuerbescheinigungen: [bank({ kapitalertragsteuer: "10,00", kirchensteuer: "0,01" })] }, /Bank hat Kirchensteuer einbehalten/);
  scheitert({ kirchensteuer: kirche("NW"), steuerbescheinigungen: [bank({ kapitalertragsteuer: "1,00", kirchensteuer: "2,00" })] }, /vertauscht/);
});

test("Kirchensteuer, die nicht zum Land passt, fällt auf", () => {
  // 9 % von 1.000 sind 90, für Bayern wären es 80
  const a = rechne({ kirchensteuer: kirche("BY"), sparerPauschbetragAnderswo: "1000,00", steuerbescheinigungen: [bank({ kapitalertraege: "4090,00", kapitalertragsteuer: "1000,00", solidaritaetszuschlag: "55,00", kirchensteuer: "90,00" })] });
  assert.ok(a.hinweise.some((h) => h.includes("80,00 € Kirchensteuer") && h.includes("Bundesland")));
});

test("Beispiel mit Kirchensteuer: von Hand gerechnet (beispiel/README.md)", () => {
  const a = berechneAnlageKap(leseAnlageKap(readFileSync(join(resolve(import.meta.dirname, "../../.."), "beispiel/anlage-kap-kirche-2026.json"), "utf8")));
  // (4.490 − 400) / 4,09 = 1.000; 55; 90; − 743,24 − 45
  assert.deepEqual([a.rechnung.einkuenfteCent, ...steuern(a)], [449000, 100000, 5500, 9000, 35676]);
});
