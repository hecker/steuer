import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  EST_AUSSCHLUESSE, GEWST_AUSSCHLUESSE, type Gewerbesteuererklaerung, berechneEinkommensteuer, berechneGewerbesteuererklaerung, leseBuchhaltung, leseEinkommensteuer, leseGewerbesteuerangaben,
} from "../src/index.ts";
import { IST, ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const FIRMA: Felder = { ...IST, voranmeldung: "befreit" };
const AUSSCHLUSS = Object.fromEntries(Object.keys(GEWST_AUSSCHLUESSE).map((k) => [k, false]));
const FINANZIERUNG = { schuldzinsen: null, mieteGeraete: null, mieteRaeume: null, lizenzen: "0,00", mietfahrzeuge: "0,00" };
const HEUTE = "2027-01-15";
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");

const angaben = (rest: Felder = {}): string => JSON.stringify({
  format: "steuern-gewerbesteuer/1", jahr: 2025, betrieb: "Test (erfunden)", gemeinde: "Beispielstadt", hebesatz: 400, finanzierung: FINANZIERUNG,
  spenden: [], verlustvortrag: "0,00", vomFinanzamtVerlangt: false, vorauszahlungen: "0,00", ausschluss: AUSSCHLUSS, ...rest,
});
const buchungen = (gewinn: string, jahr = 2025, firma: Felder = {}, weitere: Felder[] = []): string => {
  const tag = `${jahr}-05-05`;
  const b = gewinn.startsWith("-") ? ausgabe("ohne-umsatzsteuer", tag, { netto: gewinn.slice(1) }) : einnahme("steuerfrei-ohne-vorsteuer", tag, { netto: gewinn });
  return datei(jahr, { ...FIRMA, ...firma }, [b, ...weitere]);
};
const rechne = (gewinn: string, rest: Felder = {}, firma: Felder = {}, weitere: Felder[] = []): Gewerbesteuererklaerung => {
  const jahr = typeof rest["jahr"] === "number" ? rest["jahr"] : 2025;
  return berechneGewerbesteuererklaerung(leseBuchhaltung(buchungen(gewinn, jahr, firma, weitere)).buchhaltung, leseGewerbesteuerangaben(angaben(rest)));
};
const euro = (n: number): number => Math.round(n * 100);

test("Beispiel Versicherungsmaklerin 2025", () => {
  const g = berechneGewerbesteuererklaerung(leseBuchhaltung(lies("maklerin-2025.json")).buchhaltung, leseGewerbesteuerangaben(lies("gewerbesteuer-2025.json")));
  // Gewinn 75.712,60 → 75.712 → 75.700. Minus 24.500 = 51.200, × 3,5 % = 1.792, × 410 % = 7.347,20
  assert.deepEqual([g.gewinnCent, g.gewerbeertragCent, g.messbetragCent, g.gewerbesteuerCent], [7571200, 7570000, 179200, 734720]);
  assert.equal(g.abschlussCent, 134720); // schon 6.000 gezahlt
  // Miete 4 × 1.800 = 7.200, die Hälfte zählt, weit unter 200.000
  assert.deepEqual(g.finanzierung.posten.map((p) => [p.betragCent, p.zaehltCent]), [[720000, 360000]]);
  assert.equal(g.hinzurechnungCent, 0);
  assert.deepEqual([g.abgabe.pflicht, g.abgabe.frist], [true, "2026-07-31"]);
  // Nur Zeile 39 ist amtlich belegt.
  assert.deepEqual(g.eintragungen.map((e) => [e.zeile, e.betragCent]), [["39", 7571200], [null, 720000]]);
});

test("Freibetrag, Abrunden und Pflicht zur Erklärung an der Grenze von 24.500 €", () => {
  // [Gewinn, Gewerbeertrag, Messbetrag, Steuer bei 400 %, Pflicht]
  const faelle: [string, number, number, number, boolean][] = [
    ["100,00", 100, 0, 0, false],
    ["24500,00", 24500, 0, 0, false],
    ["24500,01", 24500, 0, 0, true], // § 25 Abs. 1 Nr. 1 GewStDV: „überstiegen“
    ["24599,99", 24500, 0, 0, true],
    ["24600,00", 24600, 3, 12, true], // 100 × 3,5 % = 3,50 → 3
    ["30000,00", 30000, 192, 768, true], // 5.500 × 3,5 % = 192,50 → 192
  ];
  for (const [gewinn, ertrag, mess, steuer, pflicht] of faelle) {
    const g = rechne(gewinn);
    assert.deepEqual([g.gewerbeertragCent, g.messbetragCent, g.gewerbesteuerCent, g.abgabe.pflicht], [euro(ertrag), euro(mess), euro(steuer), pflicht], gewinn);
  }
  assert.equal(rechne("100,00").freibetragCent, 10000); // höchstens der Gewerbeertrag
});

test("Pflicht auch ohne Steuer: auf Verlangen und nach festgestelltem Verlust", () => {
  assert.match(rechne("1000,00", { vomFinanzamtVerlangt: true }).abgabe.gruende.join(), /Nr\. 7/);
  assert.match(rechne("1000,00", { verlustvortrag: "1,00" }).abgabe.gruende.join(), /Nr\. 6/);
  assert.match(rechne("1000,00").hinweise.join(), /keine Pflicht/);
});

test("Abgabefrist: 31.07.2027 ist ein Samstag, also Montag, 02.08.2027", () => {
  assert.equal(rechne("50000,00", { jahr: 2026 }).abgabe.frist, "2027-08-02");
  assert.equal(rechne("50000,00", { jahr: 2026 }).eintragungen[0]?.zeile, null); // 2026 ist keine Zeile belegt
});

test("Hinzurechnung: Anteile je Art und Grenze von 200.000 €", () => {
  const mit = (f: Felder) => rechne("100000,00", { finanzierung: { ...FINANZIERUNG, ...f } });
  assert.equal(mit({ lizenzen: "800000,00" }).hinzurechnungCent, 0); // ein Viertel: genau 200.000
  assert.equal(mit({ lizenzen: "800016,00" }).hinzurechnungCent, 100); // 200.004 − 200.000 = 4, davon ein Viertel = 1
  // 10.000 + 20 % von 100.000 + 50 % von 500.000 + 25 % von 40.000 = 10.000 + 20.000 + 250.000 + 10.000 = 290.000
  const g = mit({ schuldzinsen: "10000,00", mieteGeraete: "100000,00", mieteRaeume: "500000,00", lizenzen: "40000,00" });
  assert.equal(g.finanzierung.summeCent, euro(290000));
  assert.equal(g.hinzurechnungCent, euro(22500)); // 90.000 / 4
  // 122.500 − 24.500 = 98.000 × 3,5 % = 3.430 × 400 % = 13.720
  assert.deepEqual([g.messbetragCent, g.gewerbesteuerCent], [euro(3430), euro(13720)]);
});

test("Hinzurechnung: Beträge aus der Buchungsdatei, Abweichung nach unten braucht einen Grund", () => {
  const kosten = [
    ausgabe("ohne-umsatzsteuer", "2025-03-03", { netto: "500000,00", kategorie: "miete" }),
    ausgabe("ohne-umsatzsteuer", "2025-03-03", { netto: "40000,00", kategorie: "mieteBeweglich" }),
    ausgabe("ohne-umsatzsteuer", "2025-03-03", { netto: "1000,00", kategorie: "schuldzinsenAnlage" }),
    ausgabe("ohne-umsatzsteuer", "2025-03-03", { netto: "1000,00", kategorie: "schuldzinsenUebrige" }),
  ];
  const mit = (f: Felder = {}) => rechne("642000,00", { finanzierung: { ...FINANZIERUNG, ...f } }, {}, kosten);
  // 250.000 + 8.000 + 2.000 = 260.000, davon 60.000 / 4 = 15.000. Gewinn 642.000 − 542.000 = 100.000
  assert.deepEqual([mit().gewinnCent, mit().hinzurechnungCent], [euro(100000), euro(15000)]);
  bricht(() => mit({ mieteRaeume: "440000,00" }), /begruendung/);
  // 220.000 + 10.000 = 230.000, davon 30.000 / 4 = 7.500
  const g = mit({ mieteRaeume: "440000,00", begruendung: "Nebenkosten laut Vertrag" });
  assert.equal(g.hinzurechnungCent, euro(7500));
  assert.match(g.hinweise.join(), /Nebenkosten laut Vertrag/);
  // Ein Grund ohne Abweichung ist keine Abweichung, auch wenn der gebuchte Betrag noch einmal dasteht.
  assert.doesNotMatch(mit({ mieteRaeume: "500000,00", begruendung: "Nebenkosten laut Vertrag" }).hinweise.join(), /weichst du/);
  assert.match(mit({ mieteRaeume: "500000,01" , begruendung: "Nachtrag" }).hinweise.join(), /weichst du/);
});

test("Hinzurechnung: offene Rundung steht in der Ausgabe", () => {
  const mit = (lizenzen: string, hebesatz = 400) => rechne("100000,00", { hebesatz, finanzierung: { ...FINANZIERUNG, lizenzen } }).hinweise.join("\n");
  // Eine Stufe: 100 × 3,5 % = 3,50, bei 410 % sind das 14,35
  assert.match(mit("900000,00", 410), /Offen: .*100,00 €.*3,50 €.*14,35 €/);
  assert.match(mit("799999,00"), /Offen:/); // 199.999,75: knapp darunter kann das Runden noch entscheiden
  assert.doesNotMatch(mit("799992,00"), /Offen:/); // 199.998
});

test("Mietwagen: kein Abbruch, solange er im Freibetrag nichts ändern kann", () => {
  const mit = (mietfahrzeuge: string, lizenzen = "0,00") => rechne("100000,00", { finanzierung: { ...FINANZIERUNG, lizenzen, mietfahrzeuge } });
  const wagen = mit("90,00");
  assert.match(wagen.hinweise.join(), /Miete und Leasing für Fahrzeuge \(90,00 €\) ändert die Steuer nicht/);
  const { hinweise: _a, ...mitWagen } = wagen;
  const { hinweise: _b, ...ohneWagen } = mit("0,00");
  assert.deepEqual(mitWagen, ohneWagen);
  // 25 % von 799.928 = 199.982, dazu 20 % von 90 = 18: genau 200.000
  assert.equal(mit("90,00", "799928,00").hinzurechnungCent, 0);
  bricht(() => mit("90,05", "799928,00"), /mietfahrzeuge.*200\.000,00 €/); // 18,01
  bricht(() => mit("1000000,05"), /mietfahrzeuge/); // 20 % davon: 200.000,01
});

test("Versteckte Lizenzen: Hinweis, wenn andere Kosten die Grenze reißen können", () => {
  const edv = (netto: string) => rechne("400000,00", {}, {}, [ausgabe("ohne-umsatzsteuer", "2025-03-03", { netto, kategorie: "edv" })]).hinweise.join();
  assert.doesNotMatch(edv("200000,00"), /In anderen Kosten/);
  assert.match(edv("200000,01"), /In anderen Kosten/);
});

test("Spenden: Kürzung bis 20 % des Gewinns, darüber Abbruch", () => {
  const mit = (betrag: string, gewinn = "50000,00") => rechne(gewinn, { spenden: [{ an: "Tierheim (erfunden)", betrag }] });
  // 50.000 − 10.000 = 40.000 − 24.500 = 15.500 × 3,5 % = 542,50 → 542 × 400 % = 2.168
  assert.match(mit("10000,00").hinweise.join(), /auch in der Einkommensteuerdatei/);
  assert.deepEqual([mit("10000,00").messbetragCent, mit("10000,00").gewerbesteuerCent], [euro(542), euro(2168)]);
  bricht(() => mit("10000,01"), /über 20 %/);
  bricht(() => mit("1,00", "-100,00"), /über 20 %/);
});

test("Verlust aus Vorjahren: vor dem Freibetrag, über 1 Mio. € nur zu 60 %", () => {
  const mit = (gewinn: string, verlustvortrag: string) => rechne(gewinn, { verlustvortrag });
  const klein = mit("20000,00", "50000,00"); // verbraucht, obwohl der Freibetrag gereicht hätte
  assert.deepEqual([klein.verlustabzugCent, klein.verlustvortragJahresendeCent, klein.gewerbesteuerCent], [euro(20000), euro(30000), 0]);
  // 90.000 − 50.000 = 40.000 − 24.500 = 15.500 → 542 → 2.168
  assert.equal(mit("90000,00", "50000,00").gewerbesteuerCent, euro(2168));
  const million = mit("1000000,00", "2000000,00");
  assert.deepEqual([million.gewerbeertragCent, million.verlustvortragJahresendeCent], [0, euro(1000000)]);
  // 1.000.000 + 60 % von 500.000 = 1.300.000. Rest 200.000 − 24.500 = 175.500 × 3,5 % = 6.142,50 → 6.142 × 400 % = 24.568
  const gross = mit("1500000,00", "2000000,00");
  assert.deepEqual([gross.verlustabzugCent, gross.gewerbesteuerCent, gross.verlustvortragJahresendeCent], [euro(1300000), euro(24568), euro(700000)]);
});

test("Verlustjahr: keine Steuer, neuer Vortrag, Vorauszahlung zurück", () => {
  const g = rechne("-5000,50", { verlustvortrag: "1000,00", vorauszahlungen: "500,00" });
  assert.deepEqual([g.gewinnCent, g.gewerbesteuerCent, g.abschlussCent, g.verlustvortragJahresendeCent], [euro(-5001), 0, euro(-500), euro(6001)]);
  assert.match(g.hinweise.join(), /feststellen/);
});

test("Beginn im Jahr: voller Freibetrag", () => {
  const g = rechne("30000,00", {}, { gruendung: "2025-04-01" });
  assert.equal(g.freibetragCent, euro(24500));
  assert.match(g.hinweise.join(), /begann in diesem Jahr/);
  bricht(() => rechne("30000,00", { verlustvortrag: "10,00" }, { gruendung: "2025-04-01" }), /verlustvortrag/);
});

test("Nicht unterstützte Fälle brechen ab", () => {
  for (const frage of Object.keys(GEWST_AUSSCHLUESSE)) {
    bricht(() => rechne("50000,00", { ausschluss: { ...AUSSCHLUSS, [frage]: true } }), /Nicht unterstützt/);
    const { [frage]: _, ...ohne } = AUSSCHLUSS;
    bricht(() => rechne("50000,00", { ausschluss: ohne }), new RegExp(frage));
  }
  bricht(() => rechne("50000,00", {}, { rechtsform: "freiberufler" }), /entscheidet das Finanzamt/);
  bricht(() => rechne("50000,00", {}, { rechtsform: "ug" }), /gmbh/);
  bricht(() => rechne("50000,00", {}, { ende: "2025-10-31" }), /endete/);
  bricht(() => rechne("50000,00", { betrieb: "Anders" }), /genau gleich/);
  bricht(() => rechne("50000,00", { hebesatz: 199 }), /hebesatz/);
  assert.equal(rechne("50000,00", { hebesatz: 200 }).hebesatz, 200);
  bricht(() => leseGewerbesteuerangaben(angaben({ jahr: 2027 })), /2027/);
  bricht(() => berechneGewerbesteuererklaerung(leseBuchhaltung(buchungen("50000,00")).buchhaltung, leseGewerbesteuerangaben(angaben({ jahr: 2026 }))), /dasselbe Jahr/);
  bricht(() => rechne("50000,00", { finanzierung: { lizenzen: "0,00" } }), /null eintragen/);
  bricht(() => rechne("50000,00", { tippfehler: 1 }), /tippfehler/);
});

const est = (gewerbesteuer: unknown, ...anlagen: string[]) => {
  const d = JSON.parse(lies("maklerin-einkommensteuer-2025.json"));
  d.personen[0].gewerbesteuer = gewerbesteuer;
  d.ausschluss = Object.fromEntries(Object.keys(EST_AUSSCHLUESSE).map((k) => [k, false]));
  return berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify(d)), anlagen, HEUTE);
};

test("Einkommensteuer: Messbetrag aus der Gewerbesteuerdatei", () => {
  const buch = lies("maklerin-2025.json");
  const gewst = lies("gewerbesteuer-2025.json");
  const mitDatei = est({ ausDatei: true }, buch, gewst);
  const geschaetzt = est({ hebesatz: 410, hinzurechnungenOderKuerzungen: false }, buch);
  assert.deepEqual(mitDatei.gewerbesteuer, geschaetzt.gewerbesteuer);
  assert.deepEqual(mitDatei.abschluss, geschaetzt.abschluss);
  assert.match(mitDatei.rechenweg.join(), /aus der Gewerbesteuerdatei/);
  // Mit 40.000 Verlust: 75.712 − 40.000 = 35.712 → 35.700 − 24.500 = 11.200 × 3,5 % = 392 × 300 % = 1.176. Angerechnet: kleiner als 4 × 392 = 1.568
  const mitVerlust = est({ ausDatei: true }, buch, JSON.stringify({ ...JSON.parse(gewst), hebesatz: 300, verlustvortrag: "40000,00" }));
  assert.equal(mitVerlust.ermaessigungGewerbesteuerCent, euro(1176));
  bricht(() => est({ ausDatei: true }, buch), /Gewerbesteuerdatei/);
  bricht(() => est({ hebesatz: 410, hinzurechnungenOderKuerzungen: false }, buch, gewst), /gehören zu keiner Person/);
  bricht(() => est({ ausDatei: false }, buch, gewst), /ausDatei/);
  bricht(() => est({ ausDatei: true }, buch, JSON.stringify({ ...JSON.parse(gewst), jahr: 2026 })), /2026/);
});
