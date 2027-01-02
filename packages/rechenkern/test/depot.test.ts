import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { DEPOT_AUSSCHLUESSE, type Holdingabschluss, berechneHolding, erstelleEBilanz, leseHolding, umfang } from "../src/index.ts";
import { vorabpauschale } from "../src/holding/depot/vorabpauschale.ts";
import { auslandsanrechnung } from "../src/holding/depot/rechnen.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { tag } from "../src/gemeinsam/datum.ts";
import { DEPOTKONTEN } from "../src/holding/depot/konten.ts";
import { leseMenge } from "../src/krypto/menge.ts";
import { zielkonto } from "../src/vorjahr/abschluss.ts";
import { bricht, nachweise, werte } from "./hilfe.ts";

// Testdaten werden frei verändert, auch zu ungültigen Dateien.
type Datei = any;

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (): Datei => JSON.parse(readFileSync(join(wurzel, "beispiel/holding-depot-2026.json"), "utf8"));
const rechne = (d: Datei): Holdingabschluss => berechneHolding(leseHolding(JSON.stringify(d)));
const posten = (p: { posten: string; betragCent: number }[]) => Object.fromEntries(p.map((x) => [x.posten, x.betragCent]));
const saldo = (a: Holdingabschluss, konto: string): number => a.saldenliste.find((s) => s.konto === konto)?.saldoCent ?? 0;
const m = (text: string): bigint => leseMenge(text) ?? assert.fail(text);
const euro = (cent: number): string => `${Math.trunc(cent / 100)},${String(cent % 100).padStart(2, "0")}`;

/** GmbH mit 100.000 € Bank und einem leeren Depot. Anfangsbestände und Bank am Ende ergeben sich aus den Angaben. */
function leer(wertpapiere: Datei[], bewegungen: Datei[], bank: string, jahr = 2026): Datei {
  const d = beispiel();
  const cent = (x: string | undefined): number => Number((x ?? "0,00").replace(",", ""));
  const konto = (w: Datei): string => (w.art === "krypto" ? (w.zuordnung === "anlage" ? "1710" : "1730") : w.zuordnung === "anlage" ? "1700" : "1720");
  const salden: Record<string, number> = { "1500": 10_000_000, "2000": 2_500_000 };
  for (const w of wertpapiere) if (w.anfang) {
    salden[konto(w)] = (salden[konto(w)] ?? 0) + cent(w.anfang.handelswert);
    if (w.anfang.stueckzinsen) salden["1740"] = (salden["1740"] ?? 0) + cent(w.anfang.stueckzinsen);
  }
  const vermoegen = Object.entries(salden).reduce((a, [k, c]) => a + (k === "2000" ? 0 : c), 0);
  salden["2010"] = vermoegen - 2_500_000;
  d.jahr = jahr;
  d.ebilanz.vorjahrBeginn = `${jahr - 1}-01-01`;
  d.vorjahr = { ...d.vorjahr, feststellung: `${jahr}-06-10`, einlagekonto: euro(salden["2010"]), salden: Object.fromEntries(Object.entries(salden).map(([k, c]) => [k, euro(c)])) };
  d.beteiligungen = [];
  d.vorgaenge = [];
  d.jahresende = { bank, rueckstellungAbschluss: "0,00", wertminderungen: [] };
  d.depot = { ...d.depot, wertpapiere, bewegungen };
  return d;
}

const bestand = (wert: string, rest: Datei = {}) => ({ menge: "100", anschaffungskosten: wert, nebenkosten: "0,00", handelswert: wert, steuerwert: wert, ...rest });
const aktie = (rest: Datei = {}) => ({ name: "Probe AG", art: "aktie", land: "DE", zuordnung: "umlauf", anfang: bestand("10000,00"), ende: { menge: "100", kurswert: "10000,00" }, ...rest });
const fonds = (rest: Datei = {}) => ({
  name: "Probefonds", art: "fonds", fondsart: "aktienfonds", nachweisFondsart: "bedingungen.pdf", zuordnung: "anlage", anfang: bestand("10000,00", { vorabpauschalen: "0,00" }),
  vorjahr: { preisAnfang: "100", preisEnde: "100", ausschuettungJeAnteil: "0", zukaeufe: [], kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00" },
  ende: { menge: "100", kurswert: "10000,00" }, ...rest,
});
const b = (art: string, wertpapier: string, rest: Datei = {}) => ({ art, datum: "2026-05-04", wertpapier, beleg: "abrechnung.pdf", ...rest });
const verkauf = (wertpapier: string, kurswert: string, menge = "100", rest: Datei = {}) => b("verkauf", wertpapier, { menge, kurswert, gebuehren: "0,00", ...rest });

test("Beispiel: von der ersten Buchung bis zu Bilanz und Steuern, von Hand gerechnet", () => {
  const a = rechne(beispiel());
  // Bitcoin: (40.100 + 9.020) × 0,2 ÷ 0,6 = 16.373,33 verkauft, Rest 32.746,67. Gewinn 19.950 − 16.373,33 = 3.576,67.
  assert.equal(saldo(a, "3445"), -357_667);
  // Aktien: 6.990 − 5.000 = 1.990. Fonds: 23.980 − 20.000 = 3.980.
  assert.equal(saldo(a, "3430"), -597_000);
  // Anleihe: −149,59 + 300 + 74,79
  assert.equal(saldo(a, "3425"), -22_520);
  assert.deepEqual(posten(a.bilanz.aktiva), { "A.III.3": 1_000_000, "A.III.5": 4_500_000, "B.II.4": 3_007_479, "B.III.2": 1_890_500, "B.IV": 5_207_572 });
  assert.deepEqual(posten(a.bilanz.passiva), { "A.I": 2_500_000, "A.II": 12_000_000, "A.IV": 450_000, "A.V": 475_303, "B.2": 130_248, "B.3": 50_000 });
  assert.deepEqual(posten(a.guv), { "4": 954_667, "8": -354_067, "10": 95_000, "11": 52_520, "12": -101_500, "14": -171_317 });
  assert.deepEqual(a.depot?.korrekturen, {
    andereBewertung: 376_167, // 1.015,00 Bluebird und 2.746,67 Bitcoin, nur in der Handelsbilanz abgeschrieben
    vorabpauschalen: 55_883, // 52 × 70 % × 2,53 % − 0,30 = 0,62092 je Anteil, für 800 + 200 × 6/12 = 900
    verrechneteVorabpauschalen: -38_353, // (400 + 558,83) × 400/1000
    steuerfreierAktiengewinn: -199_000, nichtAbziehbarAktiengewinn: 9_950, nichtAbziehbarerAktienverlust: 0,
    teilfreistellung: -358_504, // 80 % von 558,83 + 350 + 3.596,47 − 24
  });
  const { koerperschaftsteuer: k, gewerbesteuer: g } = a;
  assert.equal(k.ergebnisVorSteuern, 646_620);
  assert.equal(k.einkommenVorVerlustabzug, 492_763);
  // Tariflich 739 €. USA höchstens 739 × 300 ÷ 4.927,63 = 44,99 statt 45,00. Rest 694,01, abgerundet 694.
  assert.deepEqual([k.anrechnungAusland, k.koerperschaftsteuer, k.solidaritaetszuschlag], [4_499, 69_400, 3_817]);
  assert.deepEqual([k.anrechenbareKapitalertragsteuer, k.anrechenbarerSolidaritaetszuschlag, k.erstattungKoerperschaftsteuer, k.erstattungSolidaritaetszuschlag], [34_665, 1_904, -34_735, -1_913]);
  assert.deepEqual([g.teilfreistellungFonds, g.ertragVorVerlustabzug, g.gewerbeertragAbgerundet, g.messbetrag, g.gewerbesteuer], [179_252, 672_015, 670_000, 23_400, 93_600]);
  assert.equal(a.jahresergebnisCent, 475_303);
  assert.ok(a.buchungen.some((s) => s.datum === "2026-01-02" && s.soll === "1400" && s.betragCent === 9_780));
});

test("Vorabpauschale: Grenzen, Monate und Basiszins je Jahr", () => {
  const v = (preisEnde: string, ausschuettung: string | null, zukaeufe: { monat: number; menge: bigint }[] = []) => ({ preisAnfang: m("100"), preisEnde: m(preisEnde), ausschuettung: ausschuettung === null ? 0n : m(ausschuettung), zukaeufe });
  // 100 × 70 % × 2,29 % = 1,603, × 2,53 % = 1,771, × 3,2 % = 2,24 je Anteil
  assert.deepEqual([2025, 2026, 2027].map((jahr) => vorabpauschale(m("1000"), v("110", null), jahr)), [160_300, 177_100, 224_000]);
  // Begrenzt auf den Mehrbetrag: 0,50 + 0,10 − 0,10 (Zahlen wie BMF-Schreiben Rz. 18.3)
  assert.equal(vorabpauschale(m("100"), v("100,50", "0,10"), 2026), 5_000);
  assert.equal(vorabpauschale(m("100"), v("100", null), 2026), 0);
  assert.equal(vorabpauschale(m("100"), v("80", null), 2026), 0);
  assert.equal(vorabpauschale(m("100"), v("110", "1,771"), 2026), 0);
  assert.equal(vorabpauschale(m("100"), v("110", "1,77"), 2026), 10);
  // Kauf im Januar zählt ganz, im Dezember zu einem Zwölftel: 177,10 ÷ 12 = 14,758…
  assert.equal(vorabpauschale(m("100"), v("110", null, [{ monat: 1, menge: m("100") }]), 2026), 17_710);
  assert.equal(vorabpauschale(m("100"), v("110", null, [{ monat: 12, menge: m("100") }]), 2026), 1_476);
  assert.equal(vorabpauschale(m("0,5"), v("110", null), 2026), 89); // 0,8855
});

test("Vorabpauschale: Zufluss am ersten Werktag, Steuer wie bei der Bank", () => {
  for (const [jahr, tag, betrag, kest, soli, bank] of [[2025, "2025-01-02", 16_030, "28,05", "1,54", "99970,41"], [2026, "2026-01-02", 17_710, "30,99", "1,70", "99967,31"], [2027, "2027-01-04", 22_400, "39,20", "2,15", "99958,65"]] as const) {
    const f = fonds({ vorjahr: { ...fonds().vorjahr, preisEnde: "110", kapitalertragsteuer: kest, solidaritaetszuschlag: soli, steuerbescheinigung: true } });
    const a = rechne(leer([f], [], bank, jahr));
    assert.deepEqual(a.depot?.vorabpauschalen.map((v) => [v.zufluss, v.betragCent]), [[tag, betrag]]);
    // 20 % sind zu versteuern, bei der Gewerbesteuer 60 %.
    assert.equal(a.koerperschaftsteuer.einkommenVorVerlustabzug, betrag / 5);
    assert.equal(a.gewerbesteuer.ertragVorVerlustabzug, betrag * 3 / 5);
    assert.equal(a.depot?.positionen[0]?.vorabpauschalenCent, betrag);
  }
  const falsch = fonds({ vorjahr: { ...fonds().vorjahr, preisEnde: "110", kapitalertragsteuer: "44,28", solidaritaetszuschlag: "2,43", steuerbescheinigung: true } });
  bricht(() => rechne(leer([falsch], [], "99953,29")), /177,10 €.*30,99 €.*44,28 €/);
});

test("Fonds: Teilfreistellung je Art, bei Gewinn und Verlust, zur Hälfte bei der Gewerbesteuer", () => {
  const faelle = [["aktienfonds", 20_000, 60_000], ["mischfonds", 60_000, 80_000], ["immobilienfonds", 40_000, 70_000], ["auslands-immobilienfonds", 20_000, 60_000], ["sonstiger-fonds", 100_000, 100_000]] as const;
  for (const [fondsart, kst, gewst] of faelle) for (const [kurs, bank, zeichen] of [["11000,00", "111000,00", 1], ["9000,00", "109000,00", -1]] as const) {
    const a = rechne(leer([fonds({ fondsart, ende: null })], [verkauf("Probefonds", kurs)], bank));
    assert.equal(a.koerperschaftsteuer.einkommenVorVerlustabzug, zeichen * kst, fondsart);
    assert.equal(a.gewerbesteuer.ertragVorVerlustabzug, zeichen * gewst, fondsart);
  }
});

test("Aktien: Gewinn zu 95 % frei, Verlust zählt nicht, beides wird nicht verrechnet", () => {
  const zwei = [aktie({ ende: null }), aktie({ name: "Andere AG", ende: null })];
  const a = rechne(leer(zwei, [verkauf("Probe AG", "13000,00"), verkauf("Andere AG", "8000,00")], "121000,00"));
  assert.equal(a.koerperschaftsteuer.ergebnisVorSteuern, 100_000);
  assert.equal(a.koerperschaftsteuer.einkommenVorVerlustabzug, 15_000); // 5 % von 3.000
});

test("Aktien: Durchschnitt aus mehreren Käufen, Gebühren beim Kauf und Verkauf", () => {
  const kauf = b("kauf", "Probe AG", { datum: "2026-03-02", menge: "50", kurswert: "8000,00", gebuehren: "30,00" });
  const a = rechne(leer([aktie({ ende: { menge: "90", kurswert: "20000,00" } })], [kauf, verkauf("Probe AG", "9000,00", "60", { gebuehren: "20,00" })], "100950,00"));
  // (10.000 + 8.030) × 60/150 = 7.212, Gewinn 8.980 − 7.212
  assert.equal(saldo(a, "3435"), -176_800);
  assert.equal(saldo(a, "1720"), 1_081_800);
});

test("Umlaufvermögen: Handelsbilanz auf den Kurs, steuerlich erst bei mehr als 5 % und nur auf Wunsch", () => {
  const mit = (kurswert: string, rest: Datei = {}) => rechne(leer([aktie({ ende: { menge: "100", kurswert, ...rest } })], [], "100000,00"));
  const genau = mit("9500,00");
  assert.deepEqual([genau.depot?.positionen[0]?.handelsbilanzCent, genau.depot?.positionen[0]?.steuerbilanzCent], [950_000, 1_000_000]);
  assert.equal(genau.koerperschaftsteuer.einkommenVorVerlustabzug, 0);
  bricht(() => mit("9499,99"), /mehr als 5 %.*bewusst wählen/);
  bricht(() => mit("9500,00", { steuerlicheAbschreibung: true, nebenkosten: "0,00" }), /nicht mehr als 5 %/);
  const ja = mit("9499,99", { steuerlicheAbschreibung: true, nebenkosten: "10,00" });
  assert.deepEqual([ja.depot?.positionen[0]?.handelsbilanzCent, ja.depot?.positionen[0]?.steuerbilanzCent], [949_999, 950_999]);
  assert.equal(ja.koerperschaftsteuer.einkommenVorVerlustabzug, 0); // § 8b Abs. 3 Satz 3 KStG
  bricht(() => mit("9000,00", { steuerlicheAbschreibung: true }), /fehlt „nebenkosten“/);
});

test("Anlagevermögen: Abschreibung nur bei dauernder Wertminderung, die Antwort ist Pflicht", () => {
  const mit = (ende: Datei) => rechne(leer([aktie({ zuordnung: "anlage", ende: { menge: "100", kurswert: "9700,00", ...ende } })], [], "100000,00"));
  bricht(() => mit({}), /Bleibt das voraussichtlich so/);
  assert.equal(saldo(mit({ dauerhaft: true }), "1700"), 970_000);
  const nein = mit({ dauerhaft: false });
  assert.equal(saldo(nein, "1700"), 1_000_000);
  assert.ok(nein.hinweise.some((h) => /300,00 € unter dem Buchwert/.test(h)));
  bricht(() => mit({ kurswert: "10000,00", dauerhaft: true }), /nichts abzuschreiben/);
  bricht(() => mit({ kurswert: "9000,00", dauerhaft: false, steuerlicheAbschreibung: true, nebenkosten: "0,00" }), /passt nicht zusammen/);
});

test("Zuschreibung: in beiden Bilanzen bis höchstens zu den Anschaffungskosten", () => {
  const anfang = bestand("10000,00", { handelswert: "8000,00", steuerwert: "8050,00" });
  const mit = (kurswert: string, nebenkosten?: string) => rechne(leer([aktie({ anfang, ende: { menge: "100", kurswert, steuerlicheAbschreibung: false, ...(nebenkosten ? { nebenkosten } : {}) } })], [], "100000,00"));
  const teil = mit("9000,00", "10,00");
  assert.deepEqual([saldo(teil, "1720"), teil.depot?.positionen[0]?.steuerbilanzCent], [900_000, 901_000]);
  assert.equal(teil.koerperschaftsteuer.einkommenVorVerlustabzug, 4_800); // 5 % von 960
  const ganz = mit("12000,00", "10,00");
  assert.deepEqual([saldo(ganz, "1720"), ganz.depot?.positionen[0]?.steuerbilanzCent], [1_000_000, 1_000_000]);
  assert.equal(ganz.koerperschaftsteuer.einkommenVorVerlustabzug, 9_750); // 5 % von 1.950
  // Knapp unter dem alten Steuerwert: Nebenkosten können den Ausschlag geben, deshalb nie still weiterrechnen.
  bricht(() => mit("8045,00"), /fehlt „nebenkosten“/);
  assert.equal(mit("8045,00", "10,00").depot?.positionen[0]?.steuerbilanzCent, 805_500);
});

test("Aktienfonds im Anlagevermögen: steuerliche Abschreibung wirkt zu 20 %, bei der Gewerbesteuer zu 60 %", () => {
  const mit = (ende: Datei, rest: Datei = {}) => rechne(leer([fonds({ ende: { menge: "100", kurswert: "8000,00", dauerhaft: true, ...ende }, ...rest })], [], "100000,00"));
  const a = mit({ steuerlicheAbschreibung: true, nebenkosten: "20,00", mehrAlsHaelfteAktien: true });
  assert.deepEqual([a.depot?.positionen[0]?.handelsbilanzCent, a.depot?.positionen[0]?.steuerbilanzCent], [800_000, 802_000]);
  assert.equal(a.koerperschaftsteuer.einkommenVorVerlustabzug, -39_600); // 20 % von 1.980
  assert.equal(a.gewerbesteuer.ertragVorVerlustabzug, -118_800);
  bricht(() => mit({}), /bewusst wählen/);
  bricht(() => mit({ steuerlicheAbschreibung: true, nebenkosten: "20,00" }), /mehr als die Hälfte/);
  bricht(() => mit({ kurswert: "9490,00", steuerlicheAbschreibung: true, nebenkosten: "10,00", mehrAlsHaelfteAktien: true }), /nicht mehr als 5 %/);
  const ende = { menge: "100", kurswert: "8000,00", steuerlicheAbschreibung: true, nebenkosten: "0,00", mehrAlsHaelfteAktien: true };
  bricht(() => mit(ende, { zuordnung: "umlauf", ende }), /nur für Aktien und für Aktienfonds im Anlagevermögen/);
});

test("Kryptowerte: voll steuerpflichtig, Durchschnitt nur ohne Zuordnung", () => {
  const btc = (rest: Datei = {}) => ({ name: "Bitcoin", art: "krypto", kaeufeZuordenbar: false, zuordnung: "anlage", anfang: bestand("10000,00", { menge: "1" }), ende: null, ...rest });
  const a = rechne(leer([btc()], [verkauf("Bitcoin", "15000,00", "1")], "115000,00"));
  assert.deepEqual([a.koerperschaftsteuer.einkommenVorVerlustabzug, a.koerperschaftsteuer.koerperschaftsteuer, a.gewerbesteuer.ertragVorVerlustabzug], [500_000, 75_000, 500_000]);
  const kauf = b("kauf", "Bitcoin", { datum: "2026-02-02", menge: "1", kurswert: "20000,00", gebuehren: "0,00" });
  bricht(() => rechne(leer([btc({ kaeufeZuordenbar: true, ende: { menge: "1", kurswert: "30000,00" } })], [kauf, verkauf("Bitcoin", "15000,00", "1")], "95000,00")), /jeden Kauf als eigenes Wertpapier/);
  const ende = { menge: "1", kurswert: "6000,00", dauerhaft: true };
  const ab = rechne(leer([btc({ ende })], [], "100000,00"));
  assert.deepEqual([posten(ab.bilanz.aktiva)["A.III.7"], ab.koerperschaftsteuer.einkommenVorVerlustabzug], [600_000, 0]);
  bricht(() => rechne(leer([btc({ ende: { ...ende, steuerlicheAbschreibung: true, nebenkosten: "0,00" } })], [], "100000,00")), /wird sie nicht unterstützt/);
});

test("Anleihe: Zinsen gehören in das Jahr, für das sie laufen", () => {
  const anleihe = { name: "Probeanleihe", art: "anleihe", zuordnung: "anlage", anfang: bestand("10000,00", { stueckzinsen: "150,00" }), ende: { menge: "100", kurswert: "10000,00", stueckzinsen: "160,00" } };
  const zinsen = b("zinsen", "Probeanleihe", { betrag: "300,00", kapitalertragsteuer: "75,00", solidaritaetszuschlag: "4,12", steuerbescheinigung: true });
  const a = rechne(leer([anleihe], [zinsen], "100220,88"));
  assert.equal(a.koerperschaftsteuer.einkommenVorVerlustabzug, 31_000); // −150 + 300 + 160
  assert.equal(saldo(a, "1740"), 16_000);
  const d = leer([anleihe], [zinsen], "100220,88");
  d.vorjahr.salden["1740"] = "140,00";
  d.vorjahr.salden["2010"] = "85140,00";
  bricht(() => rechne(d), /Konto 1740 hat 140,00 €.*150,00 €/);
});

test("Ausländische Quellensteuer: je Land höchstens die deutsche Steuer darauf", () => {
  const land = (name: string, einkuenfteCent: number, anrechenbarCent: number) => ({ land: name, einkuenfteCent, einbehaltenCent: anrechenbarCent, anrechenbarCent });
  const je = (...x: Parameters<typeof auslandsanrechnung>) => auslandsanrechnung(...x).map((a) => a.angerechnetCent);
  // Zwei Länder gleichen sich nicht aus: 15 % von 1.000 und von 2.000
  assert.deepEqual(je([land("US", 100_000, 15_000), land("NL", 200_000, 35_000)], 150_000, 1_000_000), [15_000, 30_000]);
  assert.deepEqual(je([land("US", 100_000, 15_000)], 0, 1_000_000), [0]);
  assert.deepEqual(je([land("US", 100_000, 15_000)], 0, -5_000), [0]);
  // Höhere Einkünfte als die Summe aller Einkünfte zählen nur bis zu dieser.
  assert.deepEqual(je([land("US", 100_000, 15_000)], 6_000, 40_000), [6_000]);
  assert.deepEqual(je([land("US", -100, 15_000)], 6_000, 40_000), [0]);
});

/** Je eine Aktie aus zwei Ländern, je 1.000 € Dividende mit 150 € anrechenbarer Steuer, dazu allgemeine Kosten */
function zweiLaender(kosten: number): Datei {
  const aktien = [aktie({ name: "Lakeview Inc", land: "US" }), aktie({ name: "Grachten NV", land: "NL" })];
  const dividende = { betrag: "1000,00", quellensteuer: "150,00", anrechenbar: "150,00", erstattungsanspruch: "0,00", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00" };
  const d = leer(aktien, aktien.map((a) => b("dividende", a.name, dividende)), euro(10_170_000 - kosten));
  if (kosten > 0) d.vorgaenge = [{ art: "kosten", datum: "2026-06-01", text: "Kontoführung", kategorie: "kontofuehrung", betrag: euro(kosten), zahlungsdatum: "2026-06-01" }];
  return d;
}

test("Dividenden aus zwei Ländern und allgemeine Kosten: zusammen höchstens die Körperschaftsteuer", () => {
  // Einkommen 2.000 − Kosten, davon 15 %, auf volle Euro abgerundet. Je Land höchstens Steuer × 1.000 ÷ Einkommen und höchstens 150 €.
  // Bei 50 € Kosten: 292 × 1.000 ÷ 1.950 = 149,74 für das erste Land, für das zweite bleiben 292 − 149,74 = 142,26.
  const faelle = [[0, 30_000, [15_000, 15_000]], [5_000, 29_200, [14_974, 14_226]], [20_000, 27_000, [15_000, 12_000]], [50_000, 22_500, [15_000, 7_500]], [100_000, 15_000, [15_000, 0]], [160_000, 6_000, [6_000, 0]], [199_900, 0, [0, 0]], [250_000, 0, [0, 0]]] as const;
  for (const [kosten, steuer, jeLand] of faelle) {
    const a = rechne(zweiLaender(kosten));
    const { koerperschaftsteuer: k } = a;
    assert.equal(k.einkommenVorVerlustabzug, 200_000 - kosten);
    assert.equal(k.anrechnungAusland, steuer, String(kosten));
    assert.deepEqual([k.koerperschaftsteuer, k.solidaritaetszuschlag], [0, 0]);
    assert.equal(a.depot?.ausland.reduce((s, x) => s + x.angerechnetCent, 0), steuer);
    assert.deepEqual(a.depot?.ausland.map((x) => x.angerechnetCent), jeLand);
  }
});

test("Ausländische Quellensteuer, gewürfelt: nie ein Absturz, nie mehr als je Land und insgesamt erlaubt", () => {
  // Fester Startwert, damit ein Fehler wieder auftritt.
  let z = 171;
  const wuerfel = (bis: number): number => (z = (z * 48_271) % 2_147_483_647) % bis;
  let begrenzt = 0;
  for (let i = 0; i < 1_500; i++) {
    const aktien = ["US", "NL", "CH", "FR"].slice(0, 2 + wuerfel(3)).map((land) => aktie({ name: `Probe ${land}`, land }));
    let bank = 10_000_000;
    const bewegungen = aktien.flatMap((a) => {
      const betrag = 100 + wuerfel(300_000);
      const steuer = Math.floor((betrag * wuerfel(16)) / 100);
      const gebuehr = wuerfel(3) === 0 ? 1 + wuerfel(betrag) : 0;
      bank += betrag - steuer - gebuehr;
      const dividende = { betrag: euro(betrag), quellensteuer: euro(steuer), anrechenbar: euro(steuer), erstattungsanspruch: "0,00", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00" };
      return [b("dividende", a.name, dividende), ...(gebuehr ? [b("gebuehr", a.name, { betrag: euro(gebuehr) })] : [])];
    });
    const kosten = wuerfel(400_000);
    const vortrag = wuerfel(4) === 0 ? wuerfel(300_000) : 0;
    const d = leer(aktien, bewegungen, euro(bank - kosten));
    if (kosten > 0) d.vorgaenge = [{ art: "kosten", datum: "2026-06-01", text: "Kontoführung", kategorie: "kontofuehrung", betrag: euro(kosten), zahlungsdatum: "2026-06-01" }];
    d.vorjahr.verlustvortragKoerperschaftsteuer = euro(vortrag);
    const a = rechne(d);
    const k = a.koerperschaftsteuer;
    const tariflich = Math.floor((Math.max(k.zuVersteuerndesEinkommen, 0) * 15) / 10_000) * 100;
    const angerechnet = a.depot?.ausland ?? [];
    const gesamt = angerechnet.reduce((s, x) => s + x.angerechnetCent, 0);
    assert.ok(gesamt <= tariflich && k.koerperschaftsteuer === Math.floor((tariflich - gesamt) / 100) * 100, `Fall ${i}`);
    for (const x of angerechnet) {
      assert.ok(x.angerechnetCent >= 0 && x.angerechnetCent <= x.anrechenbarCent, `Fall ${i}`);
      if (x.angerechnetCent > 0) assert.ok(x.angerechnetCent <= (tariflich * Math.min(x.einkuenfteCent, k.einkommenVorVerlustabzug)) / k.einkommenVorVerlustabzug + 1e-6, `Fall ${i}`);
    }
    if (gesamt === tariflich && tariflich > 0) begrenzt++;
  }
  assert.ok(begrenzt > 50, `nur ${begrenzt} Fälle an der Grenze`);
});

test("Ausländische Dividende: Erstattungsanspruch wird Forderung, der Rest Aufwand, der nicht abziehbar ist", () => {
  const ch = aktie({ name: "Bergsee AG", land: "CH" });
  const dividende = { betrag: "1000,00", quellensteuer: "350,00", anrechenbar: "150,00", erstattungsanspruch: "200,00", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00" };
  const a = rechne(leer([ch], [b("dividende", "Bergsee AG", dividende), b("gebuehr", "Bergsee AG", { betrag: "100,00" })], "100550,00"));
  assert.deepEqual([saldo(a, "1440"), saldo(a, "4440")], [20_000, 15_000]);
  // Einkommen 900, Steuer 135, Einkünfte aus der Schweiz 1.000 − 100: höchstens 135 von 150
  assert.deepEqual([a.koerperschaftsteuer.einkommenVorVerlustabzug, a.koerperschaftsteuer.anrechnungAusland, a.koerperschaftsteuer.koerperschaftsteuer], [90_000, 13_500, 0]);
  const erstattet = [b("dividende", "Bergsee AG", dividende), b("quellensteuer-erstattung", "Bergsee AG", { datum: "2026-11-30", betrag: "200,00" })];
  assert.equal(saldo(rechne(leer([ch], erstattet, "100850,00")), "1440"), 0);
  bricht(() => rechne(leer([ch], [b("dividende", "Bergsee AG", { ...dividende, anrechenbar: "150,01", erstattungsanspruch: "199,99" })], "100650,00")), /mehr als 15 %/);
  bricht(() => rechne(leer([ch], [b("dividende", "Bergsee AG", { ...dividende, erstattungsanspruch: "200,01" })], "100650,00")), /zusammen höher/);
});

test("Deutsche Dividenden über 20.000 €: ohne ein Jahr Haltedauer keine Rechnung (§ 36a EStG)", () => {
  const mit = (betrag: string, kest: string, soli: string, bank: string, rest: Datei = {}) =>
    rechne(leer([aktie()], [b("dividende", "Probe AG", { betrag, kapitalertragsteuer: kest, solidaritaetszuschlag: soli, steuerbescheinigung: true, ...rest })], bank));
  assert.equal(mit("20000,00", "5000,00", "275,00", "114725,00").koerperschaftsteuer.einkommenVorVerlustabzug, 2_000_000);
  const mehr = ["20000,01", "5000,00", "275,00", "114725,01"] as const;
  bricht(() => mit(...mehr), /seitEinemJahr/);
  bricht(() => mit(...mehr, { seitEinemJahr: false }), /noch kein Jahr/);
  assert.equal(mit(...mehr, { seitEinemJahr: true }).koerperschaftsteuer.anrechenbareKapitalertragsteuer, 500_000);
  bricht(() => mit("1000,00", "250,00", "13,75", "100736,25", { steuerbescheinigung: false }), /Ohne Steuerbescheinigung/);
  bricht(() => mit("1000,00", "200,00", "11,00", "100789,00"), /erwartet werden 250,00 €/);
});

test("Deutsche Dividende ohne Kapitalertragsteuer: nur mit ausdrücklicher Bestätigung", () => {
  const mit = (rest: Datei) => rechne(leer([aktie()], [b("dividende", "Probe AG", { betrag: "736,25", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00", ...rest })], "100736,25"));
  bricht(() => mit({}), /ohne Kapitalertragsteuer.*vor Steuern.*Einlagekonto.*ohneSteuerabzug/);
  bricht(() => mit({ ohneSteuerabzug: false }), /ohne Kapitalertragsteuer/);
  assert.equal(mit({ ohneSteuerabzug: true }).koerperschaftsteuer.einkommenVorVerlustabzug, 73_625);
});

test("Dividende im Januar und Ausschüttung ohne Steuerabzug: Hinweis", () => {
  const dividende = (datum: string) => rechne(leer([aktie()], [b("dividende", "Probe AG", { datum, betrag: "1000,00", kapitalertragsteuer: "250,00", solidaritaetszuschlag: "13,75", steuerbescheinigung: true })], "100736,25"));
  const hat = (a: Holdingabschluss, text: RegExp) => a.hinweise.some((h) => text.test(h));
  assert.ok(hat(dividende("2026-01-31"), /Probe AG: Im Januar/));
  assert.ok(!hat(dividende("2026-02-01"), /Im Januar/));
  const a = rechne(leer([fonds()], [b("ausschuettung", "Probefonds", { betrag: "100,00", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00" })], "100100,00"));
  assert.ok(hat(a, /Probefonds: Laut Datei wurde .* keine Kapitalertragsteuer/));
});

test("Gerade gekauft im Anlagevermögen: Kaufgebühren allein sind keine Wertminderung", () => {
  const mit = (kurswert: string, rest: Datei = {}) => {
    const kauf = b("kauf", "Probe AG", { menge: "100", kurswert: "10000,00", gebuehren: "10,00" });
    return rechne(leer([aktie({ zuordnung: "anlage", anfang: null, ende: { menge: "100", kurswert, ...rest } })], [kauf], "89990,00"));
  };
  for (const kurs of ["10000,00", "10009,99", "10010,00", "12000,00"]) assert.equal(saldo(mit(kurs), "1700"), 1_001_000, kurs);
  assert.equal(saldo(mit("10000,00", { dauerhaft: false }), "1700"), 1_001_000);
  bricht(() => mit("10000,00", { dauerhaft: true }), /nichts abzuschreiben.*Kaufgebühren allein/);
  bricht(() => mit("9999,99"), /Bleibt das voraussichtlich so/);
  assert.equal(saldo(mit("9999,99", { dauerhaft: true }), "1700"), 999_999);
});

test("Nicht unterstützt: Die Zeilen zum Depot stehen nur mit Depot da, im Umfang immer", () => {
  const ohne = beispiel();
  const zeilen = (x: readonly string[]) => x.filter((t) => t.startsWith("Depot: ")).length;
  assert.equal(zeilen(rechne(ohne).nichtUnterstuetzt), 4);
  const holding = JSON.parse(readFileSync(join(wurzel, "beispiel/holding-2026.json"), "utf8"));
  assert.equal(zeilen(rechne(holding).nichtUnterstuetzt), 0);
  assert.ok(umfang().some((u) => zeilen(u.nichtUnterstuetzt) === 4));
});

test("Jede Frage im Depot muss mit false beantwortet sein", () => {
  for (const [feld, text] of Object.entries(DEPOT_AUSSCHLUESSE)) {
    const ja = beispiel();
    ja.depot.angaben[feld] = true;
    bricht(() => rechne(ja), new RegExp(text.slice(0, 40).replace(/[.*+?()[\]]/g, "\\$&")));
    const fehlt = beispiel();
    delete fehlt.depot.angaben[feld];
    bricht(() => rechne(fehlt), new RegExp(`„${feld}“ fehlt`));
  }
});

test("Was nicht zusammenpasst, bricht ab", () => {
  const mit = (aendern: (d: Datei) => void) => () => { const d = beispiel(); aendern(d); return rechne(d); };
  bricht(mit((d) => { d.depot.wertpapiere[0].ende.menge = "151"; }), /sind am 31\.12\. 150 Stück da, „ende“ nennt 151/);
  bricht(mit((d) => { d.depot.wertpapiere[0].ende = null; }), /„ende“ nennt keinen Bestand/);
  bricht(mit((d) => { delete d.depot.wertpapiere[0].ende; }), /„ende“ fehlt/);
  bricht(mit((d) => { d.depot.bewegungen[4].menge = "201"; }), /im Bestand sind nur 200/);
  bricht(mit((d) => { d.depot.bewegungen[1].kurswert = "10000,01"; }), /Die Bank geht nicht auf/);
  bricht(mit((d) => { d.depot.bewegungen[1].datum = "2025-12-30"; }), /im Jahr 2026/);
  bricht(mit((d) => { delete d.depot.bewegungen[1].beleg; }), /„beleg“ fehlt/);
  bricht(mit((d) => { d.depot.bewegungen[1].wertpapier = "Unbekannt"; }), /„Unbekannt“ fehlt in der Liste/);
  bricht(mit((d) => { d.depot.bewegungen[5].wertpapier = "Weltkorb Aktien ETF"; }), /gibt es nur bei Wertpapieren der Art „aktie“/);
  bricht(mit((d) => { d.depot.bewegungen[7].datum = "2026-01-20"; }), /nichts davon im Depot/);
  bricht(mit((d) => { d.depot.wertpapiere[0].anfang.handelswert = "19000,00"; }), /Konto 1700 hat 70\.000,00 €.*69\.000,00 €/);
  bricht(mit((d) => { d.depot.wertpapiere[0].anfang.steuerwert = "19000,00"; }), /nur in der Steuerbilanz wird nicht unterstützt/);
  bricht(mit((d) => { d.depot.wertpapiere[2].vorjahr.zukaeufe[0].menge = "1001"; }), /mehr Anteile, als am 1\. Januar/);
  bricht(mit((d) => { d.depot.wertpapiere[0].name = "Bitcoin"; }), /steht mehrfach/);
  bricht(mit((d) => { delete d.depot; }), /Konto 1700 ist als Anfangssaldo nicht möglich/);
});

test("Nächstes Jahr: Die Ausgabe ist der Anfang der neuen Datei", () => {
  const a = rechne(beispiel());
  const d = beispiel();
  d.jahr = 2027;
  d.ebilanz.vorjahrBeginn = "2026-01-01";
  d.vorjahr = { ...a.folgejahr.vorjahr, feststellung: "2027-06-15" };
  d.vorgaenge = [];
  d.depot = { ...JSON.parse(JSON.stringify(a.folgejahr.depot)), angaben: d.depot.angaben, bewegungen: [] };
  for (const w of d.depot.wertpapiere) w.ende = { menge: w.anfang.menge, kurswert: w.anfang.anschaffungskosten, ...(w.art === "anleihe" ? { stueckzinsen: "74,79" } : {}) };
  const etf = d.depot.wertpapiere[2];
  etf.nachweisFondsart = "anlagebedingungen-weltkorb.pdf";
  Object.assign(etf.vorjahr, { preisAnfang: "56", preisEnde: "55", ausschuettungJeAnteil: "0,35", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00" });
  delete etf.vorjahr.steuerbescheinigung;
  const n = rechne({ ...d, jahresende: { ...d.jahresende, bank: a.folgejahr.vorjahr.salden ? (a.folgejahr.vorjahr.salden as Record<string, string>)["1500"] : "" } });
  // Die Kurse sind zurück: Zuschreibung 1.015 und 2.746,67 nur in der Handelsbilanz, steuerlich war nichts abgeschrieben. Es bleiben 500 € Rückstellung.
  assert.equal(saldo(n, "3455"), -376_167);
  assert.equal(n.koerperschaftsteuer.einkommenVorVerlustabzug, -50_000);
  assert.equal(n.depot?.positionen.find((p) => p.art === "fonds")?.vorabpauschalenCent, 57_530);
});

test("Ausschüttung: Steuerbilanz des Vorjahres zählt, mit Vorabpauschalen und höheren Steuerwerten (§ 27 KStG)", () => {
  const f = fonds({ anfang: bestand("10000,00", { handelswert: "9000,00", vorabpauschalen: "300,00" }), ende: { menge: "100", kurswert: "9000,00", steuerlicheAbschreibung: false } });
  const d = leer([f], [], "99263,75"); // 1.000 − 263,75 Steuer, die erst später an das Finanzamt geht
  // Vortrag 1.000, im Handelsrecht verfügbar. Steuerlich kommen 1.000 und 300 dazu, das Einlagekonto wird nicht berührt.
  d.vorjahr.salden = { "1500": "100000,00", "1700": "9000,00", "2000": "25000,00", "2010": "83000,00", "2020": "1000,00" };
  d.vorjahr.einlagekonto = "84300,00";
  d.vorgaenge = [{ art: "ausschuettung", datum: "2026-07-01", text: "Ausschüttung", betrag: "1000,00" }];
  const a = rechne(d);
  assert.equal(a.steuerlichesEinlagekontoCent, 8_430_000);
  assert.equal(saldo(a, "2400"), -26_375);
});

test("Gründungsjahr: Käufe erst ab dem Beginn der Gewerbesteuer", () => {
  const d = JSON.parse(readFileSync(join(wurzel, "beispiel/holding-gruendung-2026.json"), "utf8"));
  const { angaben } = beispiel().depot;
  const kauf = (datum: string) => ({ ...d, depot: { angaben, wertpapiere: [aktie({ anfang: null })], bewegungen: [b("kauf", "Probe AG", { datum, menge: "100", kurswert: "1000,00", gebuehren: "0,00" })] } });
  bricht(() => rechne(kauf(d.gruendung.vertrag)), /schon nach außen tätig/);
});

test("Zielkonten für die Übernahme gibt es auch für das Depot", () => {
  assert.deepEqual(zielkonto("holding", "1720"), { seite: "aktiva", posten: "B.III", name: "Wertpapiere im Umlaufvermögen" });
});

/** Jede Summe im Depot muss sich aus den Schritten ergeben, und diese aus den Konten. */
function pruefeSchritte(a: Holdingabschluss): void {
  const d = a.depot ?? assert.fail("kein Depot");
  const plus = (werte: number[]): number => werte.reduce((x, y) => x + y, 0);
  const alle = d.wertpapiere.flatMap((w) => w.schritte);
  for (const w of d.wertpapiere) {
    for (const feld of ["anschaffungskosten", "handelsbilanz", "steuerbilanz", "ausgleichsposten"] as const) assert.equal((w.anfang?.[feld] ?? 0) + plus(w.schritte.map((s) => s.wirkung[feld])), w.ende[feld], `${w.name} ${feld}`);
    const menge = (text: string): bigint => (text === "0" ? 0n : text.startsWith("-") ? -m(text.slice(1)) : m(text));
    assert.equal(w.schritte.reduce((x, s) => x + (s.menge === null ? 0n : menge(s.menge)), w.anfang ? m(w.anfang.menge) : 0n), menge(w.ende.menge), w.name);
    const p = d.positionen.find((x) => x.name === w.name);
    assert.deepEqual([w.ende.anschaffungskosten, w.ende.handelsbilanz, w.ende.steuerbilanz, w.ende.ausgleichsposten, w.kurswertCent], p ? [p.anschaffungskostenCent, p.handelsbilanzCent, p.steuerbilanzCent, p.vorabpauschalenCent, p.kurswertCent] : [0, 0, 0, 0, null]);
    for (const s of w.schritte) {
      if (s.rechenweg.length > 0) assert.equal(plus(s.rechenweg.map((z) => z.betragCent)), s.ergebnis.betragCent, `${w.name} ${s.art}`);
      for (const b of s.buchungen) assert.ok(a.buchungen.includes(b));
    }
  }
  for (const feld of Object.keys(d.summe) as (keyof typeof d.summe)[]) assert.equal(plus(alle.map((s) => s.wirkung[feld])), d.summe[feld], feld);
  const { nichtAbziehbarAktiengewinn: _, teilfreistellung, ...k } = d.korrekturen;
  for (const [feld, wert] of Object.entries(k)) assert.equal(d.summe[feld as keyof typeof k], wert, feld);
  assert.equal(plus(d.wertpapiere.map((w) => w.teilfreistellung?.betragCent ?? 0)), teilfreistellung);
  const konten = (...nummern: string[]): number => plus(nummern.map((n) => saldo(a, n)));
  assert.equal(d.summe.ergebnis, 0 - konten(...DEPOTKONTEN.filter((k) => k.art === "ertrag" || k.art === "aufwand").map((k) => k.nummer)));
  assert.equal(d.endbestand.handelsbilanz, konten("1700", "1710", "1720", "1730"));
}

test("#180 Schritte im Beispiel: von Hand gerechnet, jede Summe geht auf", () => {
  const a = rechne(beispiel());
  pruefeSchritte(a);
  const w = Object.fromEntries((a.depot?.wertpapiere ?? []).map((x) => [x.name, x]));
  // Ergebnis: Nordlicht 1.990 + 600. Bluebird 300 − 45 − 1.015. ETF 3.980 + 350 − 24. Anleihe 300 − 149,59 + 74,79. Bitcoin 3.576,67 − 2.746,67.
  assert.deepEqual((a.depot?.wertpapiere ?? []).map((x) => x.summe.ergebnis), [259_000, -76_000, 430_600, 22_520, 83_000]);
  assert.equal(a.depot?.summe.ergebnis, 719_120);
  // 15.000 + 10.015 + 30.000 + 9.905 + 32.746,67, im Buchwert 1.015 und 2.746,67 weniger. Vorabpauschalen 400 + 558,83 − 383,53
  assert.deepEqual(a.depot?.endbestand, { anschaffungskosten: 9_766_667, handelsbilanz: 9_390_500, steuerbilanz: 9_766_667, ausgleichsposten: 57_530 });
  // Zweimal Kauf, einmal Verkauf, dann der Kurs am 31.12.
  assert.deepEqual(w["Bitcoin"]?.schritte.map((s) => [s.art, s.menge, s.ergebnis.betragCent, s.herkunft.beleg]), [
    ["kauf", "0,5", 4_010_000, "2026-01-15-kauf.pdf"], ["kauf", "0,1", 902_000, "2026-07-01-kauf.pdf"], ["verkauf", "-0,2", 357_667, "2026-11-02-verkauf.pdf"], ["jahresende", null, 3_000_000, null],
  ]);
  const verkauf = w["Weltkorb Aktien ETF"]?.schritte.find((s) => s.art === "verkauf");
  // 24.000 − 20 − 50.000 × 400/1000 = 3.980. Steuerlich nach 383,53 verrechneter Vorabpauschale 3.596,47.
  assert.deepEqual(verkauf?.rechenweg.map((z) => z.betragCent), [2_400_000, -2_000, -2_000_000]);
  assert.deepEqual([verkauf?.ergebnis, verkauf?.wirkung.verrechneteVorabpauschalen, verkauf?.wirkung.fondsertrag], [{ text: "Gewinn", betragCent: 398_000 }, -38_353, 359_647]);
  // 80 % von 558,83 + 350 + 3.596,47 − 24 = 4.481,30
  assert.deepEqual([w["Weltkorb Aktien ETF"]?.summe.fondsertrag, w["Weltkorb Aktien ETF"]?.teilfreistellung], [448_130, { satzProzent: 80, betragCent: -358_504 }]);
  // Einbehalten: 97,80 + 61,25 + 150 + 37,60 und 5,37 + 3,36 + 8,25 + 2,06
  assert.deepEqual([a.depot?.summe.kapitalertragsteuer, a.depot?.summe.solidaritaetszuschlag, a.depot?.summe.auslandEinbehalten, a.depot?.summe.auslandAnrechenbar], [34_665, 1_904, 4_500, 4_500]);
});

test("#180 Schritte: ganz verkauft mit Verlust, steuerliche Abschreibung, Zinsen aus dem Vorjahr, Erstattung", () => {
  const a = rechne(leer([
    aktie({ ende: null }),
    aktie({ name: "Fallend AG", ende: { menge: "100", kurswert: "8000,00", steuerlicheAbschreibung: true, nebenkosten: "10,00" } }),
    { name: "Anleihe", art: "anleihe", zuordnung: "umlauf", anfang: bestand("1000,00", { stueckzinsen: "20,00" }), ende: { menge: "100", kurswert: "1000,00", stueckzinsen: "5,00" } },
    aktie({ name: "Fern Inc.", land: "US" }),
  ], [
    verkauf("Probe AG", "9000,00", "100", { gebuehren: "10,00" }),
    b("zinsen", "Anleihe", { betrag: "30,00", kapitalertragsteuer: "7,50", solidaritaetszuschlag: "0,41", steuerbescheinigung: true }),
    b("dividende", "Fern Inc.", { betrag: "100,00", quellensteuer: "30,00", anrechenbar: "15,00", erstattungsanspruch: "15,00", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00" }),
    b("quellensteuer-erstattung", "Fern Inc.", { datum: "2026-08-03", betrag: "15,00" }),
  ], "109097,09")); // 100.000 + 8.990 + 30 − 7,91 + 70 + 15 = 109.097,09
  pruefeSchritte(a);
  const [probe, fallend, anleihe, fern] = a.depot?.wertpapiere ?? [];
  assert.deepEqual([probe?.ende.menge, probe?.kurswertCent, probe?.schritte.map((s) => s.ergebnis)], ["0", null, [{ text: "Verlust", betragCent: -101_000 }]]);
  assert.equal(probe?.summe.nichtAbziehbarerAktienverlust, 101_000);
  // Handelsbilanz 8.000, Steuerbilanz 8.010: 10 € Unterschied, der steuerliche Verlust von 1.990 zählt nicht
  assert.deepEqual([fallend?.summe.bewertung, fallend?.summe.andereBewertung, fallend?.summe.nichtAbziehbarerAktienverlust, fallend?.ende.steuerbilanz], [-200_000, 1_000, 199_000, 801_000]);
  // −20 schon erfasst + 30 + 5 bis zum 31.12.
  assert.deepEqual([anleihe?.summe.ertraege, anleihe?.schritte.map((s) => [s.art, s.wirkung.ertraege])], [1_500, [["jahresanfang", -2_000], ["zinsen", 3_000], ["jahresende", 500]]]);
  // 30 einbehalten, 15 kommen zurück. Die Erstattung selbst ändert das Ergebnis nicht.
  assert.deepEqual([fern?.summe.ergebnis, fern?.summe.quellensteuer, fern?.summe.auslandEinbehalten, fern?.summe.auslandAnrechenbar], [8_500, -1_500, 3_000, 1_500]);
  assert.deepEqual(fern?.schritte.map((s) => [s.art, s.ergebnis.betragCent, s.wirkung.ergebnis]), [["dividende", 7_000, 8_500], ["quellensteuer-erstattung", 1_500, 0], ["jahresende", 1_000_000, 0]]);
});

test("#180 Schritte: Zuschreibung im Umlaufvermögen und nicht anrechenbare Quellensteuer zählen mit", () => {
  const a = rechne(leer([
    bitcoin(),
    aktie({ name: "Fern Inc.", land: "US", zuordnung: "anlage", anfang: bestand("10000,00", { handelswert: "8000,00" }), ende: { menge: "100", kurswert: "9000,00", steuerlicheAbschreibung: false } }),
  ], [
    b("dividende", "Fern Inc.", { betrag: "1000,00", quellensteuer: "300,00", anrechenbar: "150,00", erstattungsanspruch: "0,00", kapitalertragsteuer: "0,00", solidaritaetszuschlag: "0,00" }),
  ], "100700,00"));
  pruefeSchritte(a);
  const [btc, fern] = a.depot?.wertpapiere ?? [];
  // Bitcoin im Umlaufvermögen 6.000 → 9.000, Aktie im Anlagevermögen 8.000 → 9.000
  assert.deepEqual([saldo(a, "3455"), saldo(a, "3450")], [-300_000, -100_000]);
  assert.deepEqual([btc?.summe.bewertung, btc?.summe.ergebnis, fern?.summe.bewertung], [300_000, 300_000, 100_000]);
  // 300 einbehalten, nur 150 davon anrechenbar, beides ist Aufwand: 1.000 + 1.000 − 300
  assert.deepEqual([saldo(a, "4440"), saldo(a, "4445")], [15_000, 15_000]);
  assert.deepEqual([fern?.summe.quellensteuer, fern?.summe.auslandEinbehalten, fern?.summe.auslandAnrechenbar, fern?.summe.ergebnis], [-30_000, 30_000, 15_000, 170_000]);
  assert.equal(a.depot?.summe.ergebnis, 470_000);
});

const ebilanz = (d: Datei): string => erstelleEBilanz(leseHolding(JSON.stringify(d)), rechne(d), tag(d.jahr + 1, 3, 1));
/** Überleitung: Position zu [dieses Jahr, Vorjahre], ohne die Oberpositionen */
function ueberleitung(datei: string): Record<string, string[]> {
  const alle = [...datei.matchAll(/transfer\.\w+\.name [^>]*>de-gaap-ci:([^<]+)<[^\n]*\n\s*<[^>]*changeValueActualPeriod [^>]*>([^<]+)<[^\n]*\n(?:\s*<[^>]*changeValuePreviousPeriod [^>]*>([^<]+)<)?/g)];
  const ober = new Set(Object.values(ladeWissen("ebilanz", 2027).datei.ebilanz?.summen ?? {}).map(([name]) => name));
  return Object.fromEntries(alle.filter(([, name = ""]) => !ober.has(name)).map(([, name = "", jahr = "", vorjahre]) => [name, [jahr, ...(vorjahre ? [vorjahre] : [])]]));
}
function stimmt(datei: string, erwartet: Record<string, string | null | undefined>): void {
  const w = werte(datei);
  for (const [position, betrag] of Object.entries(erwartet)) assert.equal(w(position), betrag, position);
}
const TC = "is.netIncome.regular.operatingTC";
const FIN = "is.netIncome.regular.fin";
const STB = "bs.eqLiab.equity.netIncome.taxBalanceGenerally";
const bitcoin = (rest: Datei = {}) => ({ name: "Bitcoin", art: "krypto", zuordnung: "umlauf", kaeufeZuordenbar: false, anfang: bestand("10000,00", { menge: "1", handelswert: "6000,00" }), ende: { menge: "1", kurswert: "9000,00" }, ...rest });

test("E-Bilanz: Beispiel vom Depot bis zur Überleitung, von Hand gerechnet", () => {
  const datei = ebilanz(beispiel());
  stimmt(datei, {
    // Handelsbilanz. 10.000 Beteiligung, 45.000 Wertpapiere, 30.000 Bitcoin im Umlaufvermögen mit 74,79 Zinsforderung
    "bs.ass.fixAss.fin.securities": "45000.00", "bs.ass.fixAss": "55000.00", "bs.ass.currAss.receiv.other.other": "30074.79", "bs.ass.currAss.securities.other": "18905.00",
    "bs.ass": "156055.51", "bs.eqLiab": "156055.51", "is.netIncome": "4753.03",
    // Aktien 1.990 und Fonds 3.980 im Anlagevermögen, Bitcoin 3.576,67 im Umlaufvermögen
    [`${TC}.otherOpRevenue.disposFixAss`]: "5970.00", [`${TC}.otherOpRevenue.disposCurrAss`]: "3576.67",
    [`${FIN}.netParticipation.amortFinanc.secCurrAss`]: "1015.00", [`${TC}.otherCost.miscellaneous`]: "2746.67",
    "is.netIncome.tax.deductableForeignIncomeTaxes": "45.00",
    // Steuerbilanz: 149.500 Eigenkapital und 400 Ausgleichsposten, 4.753,03 + 3.761,67 + 558,83 − 383,53 = 8.690,00
    "BVV.profitLoss.assetsPreviousYear": "149900.00", "BVV.profitLoss.assetsCurrentYear": "158590.00", "BVV.profitLoss": "8690.00",
    // 10.000 + 70.000, verkauft 5.000 Aktien und 20.000 Fonds
    "grossCost.beginning": "80000.00", "gross.release": "25000.00", all: "55000.00",
  });
  assert.deepEqual(ueberleitung(datei), {
    "bs.ass.currAss.receiv.other.other": ["2746.67", "0.00"], "bs.ass.currAss.securities.other": ["1015.00", "0.00"],
    "bs.ass.InvStG": ["175.30", "400.00"], // + 558,83 − 383,53
    [`${STB}.finalPrev`]: ["0.00", "400.00"], [`${STB}.transferDiffTaxAccounts`]: ["3936.97", "0.00"],
    [`${FIN}.netParticipation.earningSecurities.investmentShares`]: ["558.83"], [`${FIN}.netParticipation.amortFinanc.secCurrAss`]: ["-1015.00"],
    [`${TC}.otherCost.miscellaneous`]: ["-2746.67"], [`${TC}.otherCost.investmentShares`]: ["383.53"],
  });
  assert.match(datei, /accountingStandard\.HGBM /);
  assert.match(datei, /reportElements\.STU contextRef="D-AKTJAHR">/);
  assert.deepEqual(nachweise(datei).map((x) => x.split(" ")[0]), rechne(beispiel()).saldenliste.map((x) => x.konto));
  // § 8b KStG und Teilfreistellung ändern die Bilanz nicht: kein Eintrag mit 1.990 oder 3.585,04
  assert.doesNotMatch(datei, />-?(1990\.00|1890\.50|3585\.04)</);
});

test("E-Bilanz: Zuschreibung nur in der Handelsbilanz, in allen drei Jahren", () => {
  for (const [jahr, stand] of [[2025, "2025-04-01"], [2026, "2025-04-01"], [2027, "2026-04-01"]] as const) {
    const datei = ebilanz(leer([bitcoin()], [], "100000,00", jahr));
    // Handelsbilanz 6.000, jetzt 9.000. Steuerbilanz immer 10.000: aus den Vorjahren + 4.000, in diesem Jahr − 3.000
    stimmt(datei, { "is.netIncome": "3000.00", [`${TC}.otherOpRevenue.revalCurrAss`]: "3000.00", "bs.ass": "109000.00", "BVV.profitLoss.assetsPreviousYear": "110000.00", "BVV.profitLoss.assetsCurrentYear": "110000.00", "BVV.profitLoss": "0.00" });
    assert.deepEqual(ueberleitung(datei), {
      "bs.ass.currAss.receiv.other.other": ["-3000.00", "4000.00"], [`${STB}.finalPrev`]: ["0.00", "4000.00"], [`${STB}.transferDiffTaxAccounts`]: ["-3000.00", "0.00"],
      [`${TC}.otherOpRevenue.revalCurrAss`]: ["-3000.00"],
    });
    assert.ok(datei.includes(`de-gaap-ci-${stand}-shell-fiscal.xsd`));
  }
});

test("E-Bilanz: Gewinn in der Handelsbilanz, Verlust in der Steuerbilanz", () => {
  const datei = ebilanz(leer([bitcoin({ ende: null })], [verkauf("Bitcoin", "8000,00", "1")], "108000,00"));
  // 8.000 − 6.000 = 2.000 Gewinn, steuerlich 8.000 − 10.000 = 2.000 Verlust
  stimmt(datei, { "is.netIncome": "2000.00", [`${TC}.otherOpRevenue.disposCurrAss`]: "2000.00", "BVV.profitLoss": "-2000.00" });
  assert.deepEqual(ueberleitung(datei), {
    "bs.ass.currAss.receiv.other.other": ["-4000.00", "4000.00"], [`${STB}.finalPrev`]: ["0.00", "4000.00"], [`${STB}.transferDiffTaxAccounts`]: ["-4000.00", "0.00"],
    [`${TC}.otherOpRevenue.disposCurrAss`]: ["-2000.00"], [`${TC}.otherCost.disposCurrAss`]: ["2000.00"],
  });
});

test("E-Bilanz: Teilverkauf nach Abschreibung, Rest wird zugeschrieben, ohne Unterschied keine Überleitung", () => {
  const a = aktie({ zuordnung: "anlage", anfang: bestand("10000,00", { handelswert: "8000,00", steuerwert: "8000,00" }), ende: { menge: "50", kurswert: "5500,00", nebenkosten: "0,00" } });
  const datei = ebilanz(leer([a], [verkauf("Probe AG", "5000,00", "50")], "105000,00"));
  stimmt(datei, {
    // Halber Buchwert 4.000, verkauft für 5.000. Der Rest steigt von 4.000 auf höchstens 5.000, obwohl der Kurs höher ist.
    [`${TC}.otherOpRevenue.disposFixAss`]: "1000.00", [`${TC}.otherOpRevenue.revalFixAss`]: "1000.00", "bs.ass.fixAss.fin.securities": "5000.00",
    "grossCost.beginning": "10000.00", "gross.release": "5000.00", "accDepr.beginning": "2000.00", "accDepr.release": "1000.00", all: "5000.00",
  });
  assert.deepEqual(ueberleitung(datei), {});
  assert.match(datei, /accountingStandard\.HAOE /);
  assert.match(datei, /reportElements\.STU contextRef="D-AKTJAHR" xsi:nil="true"/);
  assert.doesNotMatch(datei, /hbst\.transfer/);
});

test("E-Bilanz: UG mit Rücklage und Depot", () => {
  const d = leer([bitcoin()], [], "100000,00");
  d.gesellschaft.rechtsform = "ug";
  Object.assign(d.vorjahr.salden, { "2000": "1000,00", "2010": "105000,00" });
  Object.assign(d.vorjahr, { stammkapitalLautVertrag: "1000,00", einlagekonto: "105000,00" });
  const datei = ebilanz(d);
  // Ein Viertel von 3.000 geht in die Rücklage. Die Steuerbilanz ändert daran nichts.
  stimmt(datei, { "incomeUse.gainLoss.netIncome": "3000.00", "bs.eqLiab.equity.revenueRes.legal": "750.00", "bs.eqLiab.equity.profitLoss": "2250.00", "BVV.profitLoss": "0.00" });
  assert.deepEqual(ueberleitung(datei)[`${STB}.transferDiffTaxAccounts`], ["-3000.00", "0.00"]);
});

test("E-Bilanz: jede Position des Depots hat eine Fundstelle, Offenes steht als offen da", () => {
  for (const jahr of [2025, 2026, 2027]) {
    const { ebilanz: w = assert.fail(), quellen } = ladeWissen("ebilanz", jahr).datei;
    assert.deepEqual(Object.keys(w.belege).sort(), [...DEPOTKONTEN.map((k) => k.nummer), ...Object.keys(w.ueberleitung)].sort());
    for (const [name, beleg] of Object.entries(w.belege)) {
      assert.ok((w.konten[name] ?? w.ueberleitung[name as keyof typeof w.ueberleitung])?.[0], name);
      assert.ok(quellen[beleg.quelle] && beleg.text && beleg.stelle, name);
    }
    assert.deepEqual(Object.entries(w.belege).filter(([, x]) => x.status !== "belegt").map(([name, x]) => [name, x.status]), [["4240", "offen"]]);
  }
  const offen = (d: Datei): boolean => rechne(d).hinweise.some((x) => /^Offen: .*Konto 4240/.test(x));
  assert.equal(offen(beispiel()), true);
  assert.equal(offen(leer([bitcoin()], [], "100000,00")), false);
});

test("E-Bilanz mit Depot: ohne Angaben und bei anderer Abgrenzung Abbruch", () => {
  const ohne = beispiel();
  delete ohne.ebilanz;
  bricht(() => ebilanz(ohne), /fehlt der Abschnitt „ebilanz“/);
  const h = leseHolding(JSON.stringify(beispiel()));
  const a = berechneHolding(h);
  bricht(() => erstelleEBilanz(h, { ...a, steuerbilanz: { ...a.steuerbilanz, abgrenzungHandelsbilanzCent: 100 } }, tag(2027, 3, 1)), /bei der Abgrenzung/);
  const falsch = { ...a, depot: a.depot && { ...a.depot, korrekturen: { ...a.depot.korrekturen, andereBewertung: 0 } } };
  bricht(() => erstelleEBilanz(h, falsch, tag(2027, 3, 1)), /Interner Fehler: E-Bilanz/);
});
