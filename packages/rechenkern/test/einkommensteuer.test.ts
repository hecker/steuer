import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  EST_AUSSCHLUESSE, type Einkommensteuer, berechneEinkommensteuer, leseEinkommensteuer, solidaritaetszuschlag, steuerMitProgression, tariflicheEinkommensteuer,
} from "../src/index.ts";
import { KLEIN, ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const FREI: Felder = { ...KLEIN, rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "befreit" };
const GEWERBE: Felder = { ...FREI, rechtsform: "einzelunternehmen" };
const AUSSCHLUSS = Object.fromEntries(Object.keys(EST_AUSSCHLUESSE).map((k) => [k, false]));
const HEUTE = "2027-01-15";
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");

const VORSORGE = { arbeitnehmeranteil: "0,00", arbeitgeberanteil: "0,00", gesetzlicheRente: "0,00", versorgungswerk: "0,00", basisrente: "0,00" };
const KRANKEN = { art: "privat", beitraege: "0,00", erstattet: "0,00", zuschuss: "0,00", wahlleistungen: "0,00" };
const PFLEGEVERSICHERUNG = { beitraege: "0,00", erstattet: "0,00", zuschuss: "0,00" };
const ANLAGEN = { betrieb: null, lohn: false, kapital: false, krypto: false, vermietung: [] };
const person = (rest: Felder = {}): Felder => ({
  name: "Ada", kirchensteuerpflichtig: false, anlagen: ANLAGEN, lohnersatz: "0,00", altersvorsorge: VORSORGE, krankenversicherung: KRANKEN, pflegeversicherung: PFLEGEVERSICHERUNG,
  krankheitskostenAnspruch: false, weitereVorsorge: { arbeitslosigkeit: "0,00", erwerbsunfaehigkeit: "0,00", unfallHaftpflichtRisikoleben: "0,00" },
  behinderung: null, hinterbliebenenPauschbetrag: false, gewerbesteuer: null, ...rest,
});
const kind = (rest: Felder = {}): Felder => ({
  name: "Lea", geboren: "2015-06-15", monate: 12, grundAb18: null, freibetraege: "voll", monateAlleinerziehend: 0, betreuungskosten: "0,00", schulgeld: "0,00",
  monateAuswaerts: 0, krankenversicherung: { kranken: "0,00", pflege: "0,00" }, behinderung: null, ...rest,
});
const angaben = (jahr: number, rest: Felder = {}): string => JSON.stringify({
  format: "steuern-einkommensteuer/1", jahr, ausschluss: AUSSCHLUSS, veranlagung: "einzeln", personen: [person()], kinder: [],
  spenden: "0,00", kirchensteuer: { gezahlt: "0,00", erstattet: "0,00" }, belastungen: [], pflege: [], haushalt: { minijob: "0,00", dienste: "0,00", handwerker: "0,00" },
  vorauszahlungen: { einkommensteuer: "0,00", solidaritaetszuschlag: "0,00" }, ...rest,
});
const rechne = (jahr: number, rest: Felder, ...anlagen: string[]): Einkommensteuer => berechneEinkommensteuer(leseEinkommensteuer(angaben(jahr, rest)), anlagen, HEUTE);

const betrieb = (jahr: number, gewinn: string, firma = FREI, name = "Test (erfunden)"): string => {
  const tag = `${jahr}-05-05`;
  return datei(jahr, { ...firma, name }, [gewinn.startsWith("-") ? ausgabe("ohne-umsatzsteuer", tag, { netto: gewinn.slice(1) }) : einnahme("steuerfrei-ohne-vorsteuer", tag, { netto: gewinn })]);
};
const mitBetrieb = { ...ANLAGEN, betrieb: "Test (erfunden)" };
/** Eine Person mit einem Betrieb. `p` ändert die Person, `rest` die übrige Datei. */
const est = (jahr: number, gewinn: string, p: Felder = {}, rest: Felder = {}, firma = FREI): Einkommensteuer =>
  rechne(jahr, { personen: [person({ anlagen: mitBetrieb, ...p })], ...rest }, betrieb(jahr, gewinn, firma));

const lohn = (jahr: number, brutto: string, rest: Felder = {}, name = "Ada"): string => JSON.stringify({
  ...JSON.parse(lies("familie-anlage-n-2025.json")), jahr, name, arbeitswege: [], homeoffice: { tageOhneBetrieb: 0, tageOhneAnderenArbeitsplatz: 0 },
  lohnsteuerbescheinigungen: [{ arbeitgeber: "Test", steuerklasse: 1, bruttoarbeitslohn: brutto, lohnsteuer: "0,00", solidaritaetszuschlag: "0,00", kirchensteuer: "0,00", lohnersatz: "0,00", fahrtkostenSteuerfrei: "0,00", fahrtkostenPauschal: "0,00", ...rest }],
});
const MIT_LOHN = { ...ANLAGEN, lohn: true };
/** Nur Lohn, ohne Werbungskosten: Es zählt der Pauschbetrag von 1.230 €. */
const angestellt = (jahr: number, brutto: string, p: Felder = {}, rest: Felder = {}): Einkommensteuer =>
  rechne(jahr, { personen: [person({ anlagen: MIT_LOHN, ...p })], ...rest }, lohn(jahr, brutto));

test("Tarif und Soli wie im Rechner des Bundesfinanzministeriums", () => {
  // Am 01.01.2027 mit erfundenen Einkommen auf bmf-steuerrechner.de abgelesen: [zu versteuern, Einkommensteuer, Soli in Cent]
  const werte: Record<number, [number, number, number][]> = {
    2025: [
      [12096, 0, 0], [12097, 0, 0], [15000, 485, 0], [17443, 1015, 0], [17444, 1015, 0], [30000, 4303, 0], [43210, 8364, 0], [68480, 17849, 0], [68481, 17850, 0],
      [73500, 19958, 95], [80000, 22688, 32582], [100000, 31088, 132542], [277825, 105774, 581757], [277826, 105775, 581762], [300000, 115753, 636641],
    ],
    2026: [
      [12348, 0, 0], [12349, 0, 0], [15000, 435, 0], [17799, 1034, 0], [17800, 1035, 0], [30000, 4217, 0], [43210, 8243, 0], [69878, 18213, 0], [69879, 18213, 0],
      [75000, 20364, 166], [76000, 20784, 5164], [100000, 30864, 125116], [277825, 105550, 580525], [277826, 105551, 580530], [300000, 115529, 635409],
    ],
  };
  for (const [jahr, zeilen] of Object.entries(werte)) {
    for (const [zvE, steuer, soli] of zeilen) {
      assert.equal(tariflicheEinkommensteuer(zvE * 100, Number(jahr)), steuer * 100, `${jahr}: ${zvE}`);
      assert.equal(solidaritaetszuschlag(steuer * 100, Number(jahr)), soli, `Soli ${jahr}: ${zvE}`);
    }
  }
  assert.equal(tariflicheEinkommensteuer(1500099, 2025), 48500); // Cent fallen weg
});

test("Beispiel Versicherungsmaklerin 2025, Gewerbe", () => {
  const e = berechneEinkommensteuer(leseEinkommensteuer(lies("maklerin-einkommensteuer-2025.json")), [lies("maklerin-2025.json")], HEUTE);
  // Einnahmen 21.400 + 19.850 + 22.300 + 24.650,60 = 88.200,60, Kosten 1.480 + 7.200 + 2.380 + 1.428 = 12.488
  assert.equal(e.personen[0]?.betrieb?.gewinnCent, 7571260);
  // Krankenversicherung 8.400 - 4 % (336) = 8.064, Pflege 1.680: 9.744, mehr als 2.800
  assert.equal(e.sonstigeVorsorge.abziehbarCent, 974400);
  // 75.712 - 4.800 - 9.744 - 300
  assert.equal(e.zuVersteuernCent, 6086800);
  // z = (60.868 - 17.443) / 10.000 = 4,3425: (176,64 × 4,3425 + 2.397) × 4,3425 + 1.015,13 = 14.755,0…
  assert.equal(e.tariflicheSteuerCent, 1475500);
  // 75.700 - 24.500 = 51.200 × 3,5 % = 1.792, × 410 % = 7.347,20
  assert.deepEqual(e.gewerbesteuer, [{ name: "Ada Beispiel (erfunden)", messbetragCent: 179200, zuZahlenCent: 734720, geschaetzt: true }]);
  assert.equal(e.ermaessigungGewerbesteuerCent, 716800); // 4 × 1.792 ist kleiner als 7.348
  assert.deepEqual(e.abschluss, { einkommensteuerCent: 158700, solidaritaetszuschlagCent: 0, summeCent: 158700 }); // 14.755 - 7.168 - 6.000
  assert.equal(e.abgabefrist, "2026-07-31");
  const feld = (kennzahl: string) => e.eintragungen.find((x) => x.kennzahl === kennzahl);
  assert.equal(feld("303")?.zeile, 8);
  assert.equal(feld("328")?.eingabe, "8400");
  assert.equal(feld("307")?.eingabe, "2");
});

test("Freiberufler 2026: privat versichert, Kirche, Versorgungswerk, Soli, Erstattung", () => {
  const e = est(2026, "150000,75", {
    kirchensteuerpflichtig: true,
    altersvorsorge: { ...VORSORGE, versorgungswerk: "18000,40" },
    krankenversicherung: { ...KRANKEN, beitraege: "7200,00", erstattet: "450,90", wahlleistungen: "1000,00" },
    pflegeversicherung: { ...PFLEGEVERSICHERUNG, beitraege: "600,00" },
  }, {
    spenden: "1000,00", kirchensteuer: { gezahlt: "2000,00", erstattet: "300,00" },
    vorauszahlungen: { einkommensteuer: "42000,00", solidaritaetszuschlag: "2300,00" },
  });
  // Zu Gunsten gerundet: 150.000 - 18.001 - (7.200 - 450 + 600) - (1.000 + 2.000 - 300) = 121.949
  assert.equal(e.zuVersteuernCent, 12194900);
  // 0,42 × 121.949 - 11.135,63 = 40.082,95
  assert.equal(e.einkommensteuerCent, 4008200);
  // 5,5 % von 40.082 = 2.204,51. Milderung: 11,9 % von 19.732 = 2.348,10, also nicht kleiner.
  assert.equal(e.solidaritaetszuschlagCent, 220451);
  assert.deepEqual(e.abschluss, { einkommensteuerCent: -191800, solidaritaetszuschlagCent: -9549, summeCent: -201349 });
  assert.match(e.hinweise.join(), /zahlt zusätzlich Kirchensteuer/);
  assert.ok(e.eintragungen.every((x) => x.zeile === null)); // Vordrucke 2026 noch nicht geprüft
});

test("Kleiner Basisschutz: andere Versicherungen zählen bis zum Höchstbetrag", () => {
  const rest = {
    krankenversicherung: { ...KRANKEN, art: "gesetzlich", beitraege: "1200,00", krankengeld: false, wahlleistungen: "500,00" },
    pflegeversicherung: { ...PFLEGEVERSICHERUNG, beitraege: "300,00" },
    weitereVorsorge: { arbeitslosigkeit: "0,00", erwerbsunfaehigkeit: "1000,00", unfallHaftpflichtRisikoleben: "500,00" },
  };
  // 1.500 + 2.000 = 3.500, höchstens 2.800. 30.000 - 2.800 - 36 = 27.164
  // z = 0,9721: (176,64 × 0,9721 + 2.397) × 0,9721 + 1.015,13 = 3.512,17
  const e = est(2025, "30000,00", rest);
  assert.deepEqual([e.sonstigeVorsorge.abziehbarCent, e.zuVersteuernCent, e.einkommensteuerCent], [280000, 2716400, 351200]);
  assert.equal(e.uebrigeSonderausgaben.pauschbetrag, true);
  // Mit Anspruch auf Beihilfe höchstens 1.900: 28.064, z = 1,0621: 3.760,24
  const b = est(2025, "30000,00", { ...rest, krankheitskostenAnspruch: true });
  assert.deepEqual([b.sonstigeVorsorge.abziehbarCent, b.zuVersteuernCent, b.einkommensteuerCent], [190000, 2806400, 376000]);
  assert.ok(!b.eintragungen.some((x) => x.kennzahl === "307"));
});

test("Altersvorsorge nur bis zum Höchstbetrag", () => {
  const basis = { altersvorsorge: { ...VORSORGE, gesetzlicheRente: "10000,00", basisrente: "30000,00" } };
  // 118.800 × 24,7 % = 29.343,60 und 124.800 × 24,7 % = 30.825,60, auf volle Euro aufgerundet
  assert.equal(est(2025, "90000,00", basis).altersvorsorge.abziehbarCent, 2934400);
  assert.equal(est(2026, "90000,00", basis).altersvorsorge.abziehbarCent, 3082600);
});

test("Gewerbesteuer: niedriger Hebesatz, Bescheid, und nie mehr als die Einkommensteuer", () => {
  // 50.000 - 24.500 = 25.500 × 3,5 % = 892,50, abgerundet 892. × 300 % = 2.676, weniger als 4 × 892 = 3.568
  const niedrig = est(2025, "50050,00", { gewerbesteuer: { hebesatz: 300, hinzurechnungenOderKuerzungen: false } }, {}, GEWERBE);
  assert.equal(niedrig.ermaessigungGewerbesteuerCent, 267600);
  // 30.000 - 15.000 - 36 = 14.964, y = 0,2868: (932,30 × 0,2868 + 1.400) × 0,2868 = 478,20. 4 × 192 = 768 wären mehr.
  const bescheid = est(2025, "30000,00", {
    altersvorsorge: { ...VORSORGE, gesetzlicheRente: "15000,00" }, gewerbesteuer: { messbetrag: "192,00", zuZahlen: "787,20" },
  }, {}, GEWERBE);
  assert.deepEqual([bescheid.tariflicheSteuerCent, bescheid.ermaessigungGewerbesteuerCent, bescheid.einkommensteuerCent], [47800, 47800, 0]);
  assert.equal(bescheid.gewerbesteuer[0]?.geschaetzt, false);
  // Unter dem Freibetrag keine Gewerbesteuer
  assert.deepEqual(est(2025, "20000,00", { gewerbesteuer: { hebesatz: 410, hinzurechnungenOderKuerzungen: false } }, {}, GEWERBE).gewerbesteuer, [{ name: "Ada", messbetragCent: 0, zuZahlenCent: 0, geschaetzt: true }]);
});

test("Gewerbesteuer bei Paaren: ohne positive gewerbliche Einkünfte zählt der Messbetrag nicht", () => {
  const paar = (...ada: string[]) => {
    const gewinn = ada.map((g, i) => JSON.parse(betrieb(2025, g, GEWERBE, "Laden Ada")).buchungen.map((b: Felder) => ({ ...b, id: `b${i + 1}` }))).flat();
    return rechne(2025, { veranlagung: "zusammen", personen: [
      person({ anlagen: { ...ANLAGEN, betrieb: "Laden Ada" }, gewerbesteuer: { messbetrag: "1671,00", zuZahlen: "6851,10" } }),
      person({ name: "Bert", anlagen: { ...ANLAGEN, betrieb: "Laden Bert" }, gewerbesteuer: { messbetrag: "1000,00", zuZahlen: "4100,00" } }),
    ] }, datei(2025, { ...GEWERBE, name: "Laden Ada" }, gewinn), betrieb(2025, "80000,00", GEWERBE, "Laden Bert"));
  };
  // 80.000 - 20.000 - 72 = 59.928, je Person 29.964: z = 1,2521, 4.293,3… × 2 = 8.586. Nur Bert: 4 × 1.000
  const verlust = paar("-20000,00");
  assert.deepEqual([verlust.tariflicheSteuerCent, verlust.ermaessigungGewerbesteuerCent, verlust.einkommensteuerCent], [858600, 400000, 458600]);
  assert.ok(verlust.rechenweg.some((z) => z.startsWith("Ada: ") && z.includes("Rn. 10")));
  // Genau 0 € ist auch nicht positiv. 79.928, je Person 39.964: z = 2,2521, 7.309,3… × 2
  const genauNull = paar("5000,00", "-5000,00");
  assert.deepEqual([genauNull.tariflicheSteuerCent, genauNull.ermaessigungGewerbesteuerCent], [1461800, 400000]);
  // Ab 1 € zählen beide: 4 × 1.671 + 4 × 1.000
  const knapp = paar("1,00");
  assert.equal(knapp.ermaessigungGewerbesteuerCent, 1068400);
  assert.ok(!knapp.rechenweg.some((z) => z.includes("Rn. 10")));
});

test("Abzüge höher als der Gewinn: keine negative Steuer", () => {
  const e = est(2025, "5000,00", { altersvorsorge: { ...VORSORGE, gesetzlicheRente: "9000,00" } });
  assert.deepEqual([e.zuVersteuernCent, e.einkommensteuerCent], [0, 0]);
});

test("Jede Ausschlussfrage bricht bei ja ab und darf nicht fehlen", () => {
  for (const frage of Object.keys(EST_AUSSCHLUESSE)) {
    bricht(() => leseEinkommensteuer(angaben(2025, { ausschluss: { ...AUSSCHLUSS, [frage]: true } })), new RegExp(`„${frage}“.*wird nicht unterstützt`, "s"));
    bricht(() => leseEinkommensteuer(angaben(2025, { ausschluss: { ...AUSSCHLUSS, [frage]: undefined } })), new RegExp(`„${frage}“ fehlt`));
  }
});

test("Was nicht passt, bricht ab", () => {
  bricht(() => est(2025, "-100,00"), /Verlust/);
  bricht(() => est(2025, "10000,00", {}, { spenden: "2000,01" }), /über 20 %/);
  assert.equal(est(2025, "10000,00", {}, { spenden: "2000,00" }).uebrigeSonderausgaben.abziehbarCent, 200000);
  bricht(() => est(2025, "10000,00", {}, { kirchensteuer: { gezahlt: "10,00", erstattet: "20,00" } }), /mehr erstattet/);
  bricht(() => est(2025, "10000,00", { pflegeversicherung: { ...PFLEGEVERSICHERUNG, beitraege: "10,00", erstattet: "20,00" } }), /mehr erstattet/);
  bricht(() => est(2025, "10000,00", {}, {}, GEWERBE), /fehlt „gewerbesteuer“/);
  bricht(() => est(2025, "10000,00", { gewerbesteuer: { messbetrag: "0,00", zuZahlen: "0,00" } }), /Freiberufler zahlen keine Gewerbesteuer/);
  bricht(() => est(2025, "90000,00", { gewerbesteuer: { hebesatz: 410, hinzurechnungenOderKuerzungen: true } }, {}, GEWERBE), /nicht schätzen/);
  bricht(() => est(2025, "90000,00", { gewerbesteuer: { hebesatz: 150, hinzurechnungenOderKuerzungen: false } }, {}, GEWERBE), /hebesatz/);
  bricht(() => est(2025, "90000,00", { gewerbesteuer: undefined }), /„gewerbesteuer“ fehlt/);
  bricht(() => est(2025, "10000,00", {}, {}, { ...FREI, ende: "2025-11-30" }), /endete/);
  bricht(() => est(2025, "10000,00", { krankenversicherung: { ...KRANKEN, beitraege: "1,00", krankengeld: true } }), /nicht bei „privat“/);
  bricht(() => est(2025, "10000,00", {}, { unbekannt: 1 }), /„unbekannt“/);
  bricht(() => leseEinkommensteuer(angaben(2024)), /2024 wird nicht unterstützt/);
  bricht(() => rechne(2025, { personen: [person({ anlagen: mitBetrieb })] }, betrieb(2026, "10000,00")), /für 2025, die Buchungsdatei .* für 2026/);
  bricht(() => rechne(2025, { personen: [person({ anlagen: mitBetrieb })] }, betrieb(2025, "10000,00", { ...FREI, rechtsform: "gmbh" })), /Dafür gibt es den Befehl „gmbh“/);
});

test("Splittingtarif und Soli wie im Rechner des Bundesfinanzministeriums", () => {
  // Am 01.01.2027 mit erfundenen Einkommen auf bmf-steuerrechner.de abgelesen
  const werte: Record<number, [number, number, number][]> = {
    2025: [[24193, 0, 0], [35001, 2056, 0], [53017, 6666, 0], [90000, 17922, 0], [150001, 41176, 15184], [160000, 45376, 65164], [190328, 58112, 216722], [400000, 146176, 803968]],
    2026: [[24193, 0, 0], [35001, 1928, 0], [53017, 6506, 0], [90000, 17670, 0], [150001, 40728, 333], [160000, 44928, 50313], [190328, 57666, 201895], [400000, 145728, 801504]],
  };
  for (const [jahr, zeilen] of Object.entries(werte)) {
    for (const [zvE, steuer, soli] of zeilen) {
      assert.equal(tariflicheEinkommensteuer(zvE * 100, Number(jahr), true), steuer * 100, `${jahr}: ${zvE}`);
      assert.equal(solidaritaetszuschlag(steuer * 100, Number(jahr), true), soli, `Soli ${jahr}: ${zvE}`);
    }
  }
});

test("Progressionsvorbehalt wie im amtlichen Beispiel (H 32b EStH, Splitting 2025)", () => {
  assert.deepEqual(steuerMitProgression(4_000_000, 1_000_000, 2025, true), { steuerCent: 468300, satz: "11,7080" });
  assert.deepEqual(steuerMitProgression(4_000_000, -300_000, 2025, true), { steuerCent: 274500, satz: "6,8648" });
});

test("Beispiel Familie 2025: Lohn, Betrieb, Vermietung, zwei Kinder", () => {
  const e = berechneEinkommensteuer(leseEinkommensteuer(lies("familie-einkommensteuer-2025.json")), ["familie-anlage-n-2025.json", "atelier-2025.json", "vermietung-2025.json"].map(lies), HEUTE);
  // 56.770 (58.000 - 1.230) + 14.979 + 609
  assert.equal(e.summeEinkuenfteCent, 7235800);
  // 4.959 - 4 % (198,36) + 986 + 4.200 + 600, mehr als 1.900 + 2.800
  assert.equal(e.sonstigeVorsorge.abziehbarCent, 1054664);
  // 72.358 - 5.394 - 10.546,64 - 200 - 80 % von 4.000 = 53.017,36
  assert.equal(e.zuVersteuernCent, 5301700);
  // Hälfte 26.508, z = 0,9065: 3.333,1. Mit Freibetrag 43.417, Hälfte 21.708, z = 0,4265: 2.069,5. Ersparnis 2 × 1.264
  assert.deepEqual(e.kinder.map((k) => [k.name, k.ersparnisCent, k.kindergeldCent, k.freibetragBesser]), [["Lea", 252800, 306000, false], ["Tim", 252800, 306000, false]]);
  assert.deepEqual([e.tariflicheSteuerCent, e.ermaessigungHaushaltCent, e.einkommensteuerCent, e.abschluss.summeCent], [666600, 20000, 646600, -153400]);
  assert.equal(e.freiwilligBis, null);
  const feld = (kennzahl: string) => e.eintragungen.find((x) => x.kennzahl === kennzahl);
  assert.deepEqual([feld("320")?.eingabe, feld("426")?.eingabe, feld("51")?.formular], ["4959", "4200", "Anlage Kind: Tim"]);
});

test("Dieselbe Wohnung zählt nie doppelt: Vermietungsdatei und Feststellungsdatei", () => {
  const [LINDE, HAFEN] = ["Lindenweg 8, Wohnung 1, Beispielstadt", "Hafenstraße 2, Wohnung 5, Beispielstadt"];
  const MUSTER = "Musterweg 9, Wohnung 1, Beispielstadt";
  const familie = (name: string, antwort?: string[], aendern: (v: any, e: any, f: any) => void = () => {}) => {
    const [e, v, f, w] = ["familie-einkommensteuer-2025.json", "vermietungen-2025.json", "vermietung-feststellung-2025.json", "vermietung-gemeinsam-2025.json"].map((d) => JSON.parse(lies(d)));
    e.personen[0].anlagen = { ...e.personen[0].anlagen, vermietung: [LINDE], beteiligungen: [name] };
    e.personen[1].anlagen = { ...e.personen[1].anlagen, vermietung: [LINDE, HAFEN], beteiligungen: [name] };
    if (antwort) e.verschiedeneWohnungen = antwort;
    Object.assign(f, { name, paarZusammen: true, beteiligte: e.personen.map((p: any) => ({ name: p.name, anteil: { zaehler: 1, nenner: 2 }, eigeneKosten: [], kilometer: 0 })) });
    w.objekt = name;
    aendern(v, e, f);
    return berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify(e)), [lies("familie-anlage-n-2025.json"), lies("atelier-2025.json"), ...[v, f, w].map((x) => JSON.stringify(x))], HEUTE);
  };
  // Gleicher Name: immer Abbruch, auch mit Antwort und anderer Schreibweise
  bricht(() => familie(LINDE), /würde doppelt zählen/);
  bricht(() => familie("lindenweg 8 Wohnung 1, Beispielstadt", [LINDE, "lindenweg 8 Wohnung 1, Beispielstadt"]), /würde doppelt zählen/);
  bricht(() => familie(HAFEN), /würde doppelt zählen/);
  bricht(() => familie("Hafenstrasse 2, Wohnung 5, Beispielstadt"), /würde doppelt zählen/);
  // Anderer Name: Das Programm fragt nach. Eine Antwort zu einer anderen Wohnung zählt nicht.
  bricht(() => familie(MUSTER), /Ist das dieselbe Wohnung\?/);
  bricht(() => familie(MUSTER, [HAFEN, MUSTER]), /Ist das dieselbe Wohnung\?/);
  bricht(() => familie(MUSTER, [LINDE]), /Ist das dieselbe Wohnung\?/);
  // Lindenweg je 430, Hafenstraße 3.960 nur Jonas, Musterweg 609,10 / 2 = 304,55, in vollen Euro 304
  const e = familie(MUSTER, [LINDE, MUSTER]);
  assert.deepEqual(e.personen.map((p) => p.vermietungCent), [73400, 469400]);
  // Gehört in der Vermietungsdatei nichts beiden, gibt es nichts zu fragen.
  const allein = familie(MUSTER, undefined, (v, a) => {
    v.objekte = v.objekte.filter((o: any) => o.objekt === HAFEN);
    v.darlehen = [];
    a.personen[0].anlagen.vermietung = [];
    a.personen[1].anlagen.vermietung = [HAFEN];
  });
  assert.equal(allein.personen[0]?.vermietungCent, 30400);
});

test("Familie mit mehreren Objekten: Jede Person versteuert ihren Anteil", () => {
  const [LINDE, HAFEN] = ["Lindenweg 8, Wohnung 1, Beispielstadt", "Hafenstraße 2, Wohnung 5, Beispielstadt"];
  const familie = (mara: string[], jonas: string[], aendern: (v: any, e: any) => void = () => {}) => {
    const [e, v] = [JSON.parse(lies("familie-einkommensteuer-2025.json")), JSON.parse(lies("vermietungen-2025.json"))];
    e.personen[0].anlagen.vermietung = mara;
    e.personen[1].anlagen.vermietung = jonas;
    aendern(v, e);
    return berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify(e)), [lies("familie-anlage-n-2025.json"), lies("atelier-2025.json"), JSON.stringify(v)], HEUTE);
  };
  const e = familie([LINDE], [LINDE, HAFEN]);
  // Lindenweg 860, je zur Hälfte 430. Hafenstraße 3.960 nur Jonas. 56.770 + 430 + 14.979 + 430 + 3.960 = 76.569
  assert.deepEqual(e.personen.map((p) => p.vermietungCent), [43000, 439000]);
  assert.equal(e.summeEinkuenfteCent, 7656900);
  bricht(() => familie([], [LINDE, HAFEN]), /„Lindenweg 8, Wohnung 1, Beispielstadt, Anteil von Mara Beispiel \(erfunden\)“/);
  bricht(() => familie([LINDE, HAFEN], [LINDE, HAFEN]), /gehört nach der Vermietungsdatei nicht „Mara/);
  bricht(() => familie([LINDE, LINDE], [LINDE, HAFEN]), /doppelt|mehrfach/);
  bricht(() => familie([LINDE], [LINDE, HAFEN], (v) => { v.personen.reverse(); }), /in derselben Reihenfolge/);
  bricht(() => familie([], [HAFEN], (v) => { v.personen.shift(); delete v.paar; v.objekte.shift(); v.darlehen = []; }), /auch wenn nur einer etwas gehört/);
  bricht(() => familie([LINDE], [LINDE, HAFEN], (v) => { v.jahr = 2026; }), /2026|bisherAbgeschrieben/);
});

const PAAR = { veranlagung: "zusammen", personen: [person({ anlagen: mitBetrieb }), person({ name: "Bo" })] };
test("Kinder: Freibetrag besser als Kindergeld, Soli immer mit Freibetrag", () => {
  const e = rechne(2025, { ...PAAR, kinder: [kind()] }, betrieb(2025, "200000,00"));
  // 200.000 - 72 = 199.928: 62.144. Minus 9.600 = 190.328: 58.112. Ersparnis 4.032, Kindergeld 12 × 255 = 3.060
  assert.deepEqual(e.kinder, [{ name: "Lea", freibetragCent: 960000, kindergeldCent: 306000, ersparnisCent: 403200, freibetragBesser: true }]);
  assert.deepEqual([e.zuVersteuernCent, e.tariflicheSteuerCent, e.kindergeldCent, e.einkommensteuerCent], [19032800, 5811200, 306000, 6117200]);
  assert.equal(e.solidaritaetszuschlagCent, 216722); // wie der amtliche Rechner für 190.328, ohne Kindergeld
  // Bei weniger Einkommen ist das Kindergeld besser: 12 × 259 = 3.108. Freibetrag 2 × (3.414 + 1.464) = 9.756
  const k = rechne(2026, { ...PAAR, kinder: [kind(), kind({ name: "Tim", geboren: "2018-01-01" })] }, betrieb(2026, "70000,00"));
  assert.ok(k.kinder.every((x) => !x.freibetragBesser && x.freibetragCent === 975600 && x.kindergeldCent === 310800));
});

test("Kinder: halber Freibetrag, Geburt im Jahr, Betreuung und Schulgeld mit Höchstbetrag", () => {
  const halb = est(2025, "60000,00", {}, { kinder: [kind({ freibetraege: "halb", betreuungskosten: "4000,00", schulgeld: "9000,00" })] });
  assert.deepEqual([halb.kinder[0]?.freibetragCent, halb.kinder[0]?.kindergeldCent], [480000, 153000]);
  // 80 % von 4.000 = 3.200, höchstens 2.400. 30 % von 9.000 = 2.700, höchstens 2.500
  assert.deepEqual([halb.uebrigeSonderausgaben.betreuungCent, halb.uebrigeSonderausgaben.schulgeldCent], [240000, 250000]);
  const neu = est(2025, "60000,00", {}, { kinder: [kind({ geboren: "2025-10-20", monate: 3 })] });
  assert.deepEqual([neu.kinder[0]?.freibetragCent, neu.kinder[0]?.kindergeldCent], [240000, 76500]);
  bricht(() => est(2025, "60000,00", {}, { kinder: [kind({ geboren: "2025-10-20", monate: 4 })] }), /höchstens 3 Monate/);
  bricht(() => est(2025, "60000,00", {}, { kinder: [kind({ geboren: "2007-04-10" })] }), /wurde 18/);
  bricht(() => est(2025, "60000,00", {}, { kinder: [kind({ geboren: "2000-04-10", grundAb18: "ausbildung" })] }), /höchstens 4 Monate/);
  bricht(() => est(2025, "60000,00", {}, { kinder: [kind({ geboren: "2010-01-01", betreuungskosten: "100,00" })] }), /bis das Kind 14/);
});

test("Alleinerziehend, Kind in auswärtiger Ausbildung", () => {
  const kinder = [kind({ freibetraege: "halb", monateAlleinerziehend: 6 }), kind({ name: "Tim", freibetraege: "halb", monateAlleinerziehend: 12 })];
  // 12 × 355 für das erste, 6 × 20 für das weitere Kind
  assert.equal(angestellt(2025, "40000,00", {}, { kinder }).alleinerziehendCent, 438000);
  // Ab August 18: 5 Monate × 100, bei halbem Freibetrag 250
  const gross = { geboren: "2007-07-20", grundAb18: "ausbildung", monateAuswaerts: 5 };
  assert.equal(est(2025, "40000,00", {}, { kinder: [kind(gross)] }).belastungen.pauschbetraegeCent, 50000);
  assert.equal(est(2025, "40000,00", {}, { kinder: [kind({ ...gross, freibetraege: "halb" })] }).belastungen.pauschbetraegeCent, 25000);
  bricht(() => est(2025, "40000,00", {}, { kinder: [kind({ ...gross, monateAuswaerts: 6 })] }), /monateAuswaerts/);
  bricht(() => rechne(2025, { ...PAAR, kinder: [kind({ monateAlleinerziehend: 1 })] }, betrieb(2025, "1,00")), /nicht bei einer gemeinsamen Erklärung/);
});

test("Außergewöhnliche Belastungen und Pauschbeträge", () => {
  const krank = [{ art: "krankheit", aufwendungen: "6000,00", erstattet: "1000,00" }];
  // 60.000, ohne Kind: 15.340 × 5 % + 35.790 × 6 % + 8.870 × 7 % = 767 + 2.147,40 + 620,90 = 3.535,30. 5.000 - 3.535,30 = 1.464,70
  const e = est(2025, "60000,00", {}, { belastungen: krank });
  assert.deepEqual([e.belastungen.zumutbarCent, e.belastungen.abziehbarCent], [353530, 146500]);
  // Ein Kind: 2 %, 3 %, 4 %: 306,80 + 1.073,70 + 354,80 = 1.735,30
  assert.equal(est(2025, "60000,00", {}, { belastungen: krank, kinder: [kind()] }).belastungen.zumutbarCent, 173530);
  const b = (grad: number, merkzeichen = "nein", hilflosOderBlind = false) => ({ grad, merkzeichen, hilflosOderBlind });
  const pausch = (behinderung: Felder) => { const x = est(2025, "60000,00", { behinderung }).belastungen; return [x.pauschbetraegeCent / 100, x.aufwendungenCent / 100]; };
  assert.deepEqual([pausch(b(50)), pausch(b(70)), pausch(b(70, "G")), pausch(b(80)), pausch(b(100, "aG")), pausch(b(0, "nein", true))], [[1140, 0], [1780, 0], [1780, 900], [2120, 900], [2840, 4500], [7400, 4500]]);
  // Pflegegrad 3 zu zweit 1.100 / 2, Grad 5 allein 1.800, Hinterbliebene 370
  const p = est(2025, "60000,00", { hinterbliebenenPauschbetrag: true }, { pflege: [{ pflegegrad: 3, hilflos: false, pflegende: 2 }, { pflegegrad: 5, hilflos: false, pflegende: 1 }] });
  assert.equal(p.belastungen.pauschbetraegeCent, 55000 + 180000 + 37000);
});

test("Lohnersatz: der Pauschbetrag geht nur ab, soweit ihn der Lohn nicht verbraucht", () => {
  // Ohne Lohn 12.000 - 1.230, mit Lohn volle 12.000
  assert.equal(est(2025, "40000,00", { lohnersatz: "12000,00" }).progression?.lohnersatzCent, 1077000);
  const e = angestellt(2025, "40000,00", { lohnersatz: "12000,00" });
  // 38.770 - 36 = 38.734. Satz auf 50.734: z = 3,3291, (176,64 z + 2.397) z + 1.015,13 = 10.952,6. 10.952 / 50.734 = 21,5871 %. × 38.734 = 8.361,5
  assert.deepEqual([e.progression, e.tariflicheSteuerCent], [{ lohnersatzCent: 1200000, auslandCent: 0, satz: "21,5871" }, 836100]);
});

test("Nur Lohn: freiwillig bis vier Jahre, Lohnsteuer wird angerechnet", () => {
  const e = rechne(2025, { personen: [person({ anlagen: MIT_LOHN })] }, lohn(2025, "40000,00", { lohnsteuer: "5200,10", kirchensteuer: "100,00" }));
  assert.equal(e.freiwilligBis, "2029-12-31");
  // 38.734: z = 2,1291, (176,64 z + 2.397) z + 1.015,13 = 6.919,3
  assert.deepEqual([e.einkommensteuerCent, e.angerechnet.lohnsteuerCent, e.abschluss.summeCent], [691900, 520100, 171800]);
  assert.match(e.hinweise.join(), /100,00 € Kirchensteuer einbehalten/);
});

test("Kleine Nebeneinkünfte neben Lohn", () => {
  const beide = (gewinn: string) => rechne(2025, { personen: [person({ anlagen: { ...mitBetrieb, lohn: true } })] }, lohn(2025, "40000,00"), betrieb(2025, gewinn)).haerteausgleichCent / 100;
  assert.deepEqual(["400,00", "410,00", "600,00", "819,00", "820,00", "5000,00"].map(beide), [400, 410, 220, 1, 0, 0]);
});

test("Arbeitgeberanteile und Zuschüsse", () => {
  const e = rechne(2025, {
    ...PAAR,
    personen: [person({
      anlagen: MIT_LOHN, krankheitskostenAnspruch: true, altersvorsorge: { ...VORSORGE, arbeitnehmeranteil: "9000,00", arbeitgeberanteil: "9000,00", basisrente: "50000,00" },
      // Beispiel im BMF-Schreiben zur Vorsorge: 4.500 Basisschutz - 3.000 Zuschuss = 1.500
      krankenversicherung: { ...KRANKEN, beitraege: "4500,00", zuschuss: "3000,00" },
    }), person({ name: "Bo" })],
  }, lohn(2025, "100000,00"));
  // 68.000, höchstens 2 × 29.344 = 58.688, minus 9.000
  assert.equal(e.altersvorsorge.abziehbarCent, 4968800);
  assert.deepEqual([e.sonstigeVorsorge.basisCent, e.sonstigeVorsorge.hoechstensCent], [150000, 470000]);
});

test("Hilfe im Haushalt, und Gewerbesteuer nur auf den gewerblichen Teil", () => {
  const e = est(2025, "60000,00", {}, { haushalt: { minijob: "3000,00", dienste: "30000,00", handwerker: "7000,00" } });
  assert.equal(e.ermaessigungHaushaltCent, 51000 + 400000 + 120000);
  // Gewerbe 50.000, Lohn 48.770: Steuer auf 98.734 = 30.556. Davon 50.000 / 98.770 = 15.468,3. Messbetrag 892 × 4 = 3.568, Bescheid höher: 5.000 × 4 = 20.000
  const zwei = rechne(2025, { personen: [person({ anlagen: { ...mitBetrieb, lohn: true }, gewerbesteuer: { messbetrag: "5000,00", zuZahlen: "20500,00" } })] }, lohn(2025, "50000,00"), betrieb(2025, "50000,00", GEWERBE));
  assert.deepEqual([zwei.tariflicheSteuerCent, zwei.ermaessigungGewerbesteuerCent], [3055600, 1546900]);
});

test("Kapitalerträge: fester Satz oder normaler Tarif", () => {
  const kim = (gewinn: string) => rechne(2026, { personen: [person({ name: "Kim Beispiel (erfunden)", anlagen: { ...mitBetrieb, kapital: true } })] }, betrieb(2026, gewinn), lies("anlage-kap-2026.json"));
  // Die Anlage KAP ergibt 358,23 Steuer. 5,5 % von 358 = 19,69
  const hoch = kim("60000,00");
  assert.deepEqual(hoch.kapital, { besteuerung: "abgeltung", einkuenfteCent: 161291, steuerCent: 35800, ersparnisCent: 0 });
  assert.deepEqual([hoch.solidaritaetszuschlagCent, hoch.angerechnet.kapitalertragsteuerCent, hoch.angerechnet.soliKapitalCent], [1969, 20000, 1100]);
  // Unter dem Grundfreibetrag fällt nichts an, die 211 € der Bank kommen zurück
  const tief = kim("5000,00");
  assert.deepEqual([tief.kapital?.besteuerung, tief.kapital?.ersparnisCent, tief.summeEinkuenfteCent, tief.einkommensteuerCent, tief.abschluss.summeCent], ["tarif", 37769, 661200, 0, -21100]);
  assert.ok(tief.eintragungen.some((x) => x.formular === "Anlage KAP" && x.eingabe === "1"));
});

test("Verlust aus Vermietung mindert den Lohn, Krypto zählt nach den Freigrenzen", () => {
  const wohnung = JSON.parse(lies("vermietung-2025.json"));
  wohnung.ausgaben.push({ text: "Hausverwaltung", art: "nicht-umgelegt", betrag: "10000,00", datum: "2025-03-03" });
  // 609,10 - 10.000 = -9.390,90, aufgerundet
  const e = rechne(2025, { personen: [person({ anlagen: { ...MIT_LOHN, vermietung: [wohnung.objekt] } })] }, lohn(2025, "40000,00"), JSON.stringify(wohnung));
  assert.deepEqual([e.personen[0]?.vermietungCent, e.summeEinkuenfteCent], [-939100, 3877000 - 939100]);
  bricht(() => rechne(2025, { personen: [person({ anlagen: { ...ANLAGEN, vermietung: [wohnung.objekt] } })] }, JSON.stringify(wohnung)), /zusammen einen Verlust/);
  // 1.306 + 270, beides über den Freigrenzen
  const k = rechne(2026, { personen: [person({ name: "Mara Beispiel (erfunden)", anlagen: { ...ANLAGEN, krypto: true } })] }, lies("krypto-2026.json"));
  assert.equal(k.summeEinkuenfteCent, 157600);
});

test("Anlagen: keine darf fehlen, übrig bleiben oder zum falschen Jahr gehören", () => {
  const nur = { personen: [person({ anlagen: MIT_LOHN })] };
  bricht(() => rechne(2025, nur), /Es fehlt die Datei zur Anlage N für „Ada“/);
  bricht(() => rechne(2025, nur, lohn(2026, "40000,00")), /für 2025, die Datei zur Anlage N für „Ada“ für 2026/);
  bricht(() => rechne(2025, nur, lohn(2025, "40000,00"), lohn(2025, "40000,00")), /gehören zu keiner Person.*„Ada“/);
  bricht(() => rechne(2025, { personen: [person()] }, betrieb(2025, "100,00")), /gehören zu keiner Person/);
  bricht(() => rechne(2025, { personen: [person()] }, "{}"), /Eine Anlage hat das Format/);
  bricht(() => rechne(2026, { ...PAAR, personen: [person({ name: "Kim Beispiel (erfunden)", anlagen: { ...ANLAGEN, kapital: true } }), person()] }, lies("anlage-kap-2026.json")), /„veranlagung“/);
  bricht(() => rechne(2025, { personen: [person(), person({ name: "Bo" })] }), /genau eine Person/);
  bricht(() => rechne(2025, { ...PAAR, personen: [person(), person()] }), /denselben Namen/);
  bricht(() => rechne(2025, { personen: [person({ gewerbesteuer: { messbetrag: "1,00", zuZahlen: "1,00" } })] }), /Ohne Betrieb/);
});

test("Krankengeld: Die 4 % zählen bis zum Höchstbetrag als weitere Vorsorge", () => {
  const p = (kranken: string, pflege: string, rest: Felder = {}): Felder => ({
    krankheitskostenAnspruch: true, krankenversicherung: { ...KRANKEN, art: "arbeitnehmer", beitraege: kranken, krankengeld: true }, pflegeversicherung: { ...PFLEGEVERSICHERUNG, beitraege: pflege }, ...rest,
  });
  const werte = (e: Einkommensteuer) => [e.sonstigeVorsorge.basisCent, e.sonstigeVorsorge.weitereCent, e.sonstigeVorsorge.abziehbarCent, e.zuVersteuernCent, e.einkommensteuerCent].map((c) => c / 100);
  // 1.400 × 4 % = 56. Basis 1.344 + 250 = 1.594, zusammen 1.650. 18.000 - 1.230 - 1.650 - 36 = 15.084
  // y = 0,2988: (932,30 × 0,2988 + 1.400) × 0,2988 = 501,56
  assert.deepEqual(werte(angestellt(2025, "18000,00", p("1400,00", "250,00"))), [1594, 56, 1650, 15084, 501]);
  // Basis 1.632 + 240 = 1.872, dazu 68: 1.940, höchstens 1.900. 18.000 - 1.230 - 1.900 - 36 = 14.834
  // y = 0,2738: (932,30 × 0,2738 + 1.400) × 0,2738 = 453,21
  assert.deepEqual(werte(angestellt(2025, "18000,00", p("1700,00", "240,00"))), [1872, 68, 1900, 14834, 453]);
  // Basis 1.920 + 300 = 2.220 liegt schon darüber, die 80 zählen nicht. 14.514, y = 0,2418: 393,03
  assert.deepEqual(werte(angestellt(2025, "18000,00", p("2000,00", "300,00"))), [2220, 80, 2220, 14514, 393]);
});

test("Zeigen die Eingaben eine Pflicht, gilt nur die frühere Frist", () => {
  const frist = (e: Einkommensteuer) => [e.abgabefrist, e.freiwilligBis];
  const pflicht = (e: Einkommensteuer, grund: RegExp, abgabe = "2026-07-31") => {
    assert.deepEqual(frist(e), [abgabe, null]);
    assert.match(e.hinweise[0] ?? "", grund);
  };
  // Grenze 410 €, auch aus Einkommensteuerdatei und Lohnsteuerbescheinigung zusammen
  assert.deepEqual(frist(angestellt(2025, "40000,00", { lohnersatz: "410,00" })), ["2026-07-31", "2029-12-31"]);
  pflicht(angestellt(2025, "40000,00", { lohnersatz: "410,01" }), /Pflicht.*Lohnersatz über 410,00 €/);
  const einer = (p: Felder, rest: Felder, brutto = "40000,00") => rechne(2025, { personen: [person({ anlagen: MIT_LOHN, ...p })] }, lohn(2025, brutto, rest));
  pflicht(einer({ lohnersatz: "300,00" }, { lohnersatz: "200,00" }), /Lohnersatz/);
  const klasse6 = einer({}, { steuerklasse: 6 });
  pflicht(klasse6, /^Sehr wahrscheinlich musst du.*Steuerklasse 6.*am 31\.07\.2026 fällig.*Auch nach diesem Tag musst du sie noch abgeben/);
  assert.doesNotMatch(klasse6.hinweise[0] ?? "", /ist Pflicht/);
  pflicht(einer({ lohnersatz: "500,00" }, { steuerklasse: 6 }), /^Die Erklärung ist Pflicht: Lohnersatz.*Steuerklasse 6.*noch abgeben/);
  // Erstattung über 410 € nur bei Lohn über 12.096 + 1.230 + 36 = 13.362 €
  const erstattet = { krankenversicherung: { ...KRANKEN, beitraege: "2000,00", erstattet: "410,01" } };
  pflicht(einer(erstattet, {}, "13362,01"), /erstattete Beiträge/);
  assert.equal(einer(erstattet, {}, "13362,00").freiwilligBis, "2029-12-31");

  const paar = (a: number, b: number) => rechne(2025, { veranlagung: "zusammen", personen: [person({ anlagen: MIT_LOHN }), person({ name: "Bo", anlagen: MIT_LOHN })] }, lohn(2025, "40000,00", { steuerklasse: a }), lohn(2025, "20000,00", { steuerklasse: b }, "Bo"));
  pflicht(paar(3, 5), /Steuerklasse 5/);
  assert.equal(paar(4, 4).freiwilligBis, "2029-12-31");
  // Nur eine Person mit Lohn: Steuerklasse 5 allein macht keine Pflicht
  const allein = rechne(2025, { veranlagung: "zusammen", personen: [person({ anlagen: MIT_LOHN }), person({ name: "Bo" })] }, lohn(2025, "40000,00", { steuerklasse: 5 }));
  assert.equal(allein.freiwilligBis, "2029-12-31");

  const kim = { personen: [person({ name: "Kim Beispiel (erfunden)", anlagen: { ...MIT_LOHN, kapital: true } })] };
  const kap = JSON.parse(lies("anlage-kap-2026.json"));
  const kimLohn = lohn(2026, "40000,00", {}, "Kim Beispiel (erfunden)");
  pflicht(rechne(2026, kim, kimLohn, JSON.stringify(kap)), /ohne deutschen Steuerabzug/, "2027-08-02");
  assert.equal(rechne(2026, kim, kimLohn, JSON.stringify({ ...kap, kursquelle: undefined, auslandsdepots: [] })).freiwilligBis, "2030-12-31");
});

test("Kirchensteuer und Kapitalerträge derselben Person brechen ab", () => {
  const name = "Kim Beispiel (erfunden)";
  const kap = (veranlagung = "einzeln") => JSON.stringify({ ...JSON.parse(lies("anlage-kap-2026.json")), veranlagung });
  const kim = (rest: Felder = {}) => person({ name, anlagen: { ...MIT_LOHN, kapital: true }, ...rest });
  const verdient = (kirchensteuer: string) => lohn(2026, "40000,00", { kirchensteuer }, name);
  bricht(() => rechne(2026, { personen: [kim({ kirchensteuerpflichtig: true })] }, verdient("0,00"), kap()), /„kirchensteuerpflichtig“ ist true.*anderer Steuersatz/);
  bricht(() => rechne(2026, { personen: [kim()] }, verdient("0,01"), kap()), /Vom Lohn wurde Kirchensteuer einbehalten.*anderer Steuersatz/);
  // Ist nur der Partner ohne Kapitalerträge in der Kirche, bleibt der Satz gleich.
  assert.ok(rechne(2026, { veranlagung: "zusammen", personen: [kim(), person({ name: "Bo", kirchensteuerpflichtig: true })] }, verdient("0,00"), kap("zusammen")).kapital);
});

test("Widersprüche zwischen den Dateien einer Person brechen ab", () => {
  const mitTagen = JSON.stringify({ ...JSON.parse(lohn(2025, "40000,00")), homeoffice: { tageOhneBetrieb: 200, tageOhneAnderenArbeitsplatz: 0 } });
  const eigener = (tage: number) => datei(2025, { ...FREI, name: "Test (erfunden)" }, [einnahme("steuerfrei-ohne-vorsteuer", "2025-05-05", { netto: "9000,00" }), ...(tage > 0 ? [{ id: "H1", art: "homeoffice", text: "Homeoffice", tage }] : [])]);
  const beide = { personen: [person({ anlagen: { ...mitBetrieb, lohn: true } })] };
  bricht(() => rechne(2025, beide, mitTagen, eigener(200)), /Homeoffice.*alle Tätigkeiten zusammen/);
  assert.ok(rechne(2025, beide, mitTagen, eigener(0)));
  assert.ok(rechne(2025, beide, lohn(2025, "40000,00"), eigener(200)));
  // Bei zwei Personen hat jede ihren eigenen Höchstbetrag.
  assert.ok(rechne(2025, { veranlagung: "zusammen", personen: [person({ anlagen: MIT_LOHN }), person({ name: "Bo", anlagen: mitBetrieb })] }, mitTagen, eigener(200)));

  const grad = (g: number, merkzeichen = "nein") => angestellt(2025, "40000,00", { behinderung: { grad: g, merkzeichen, hilflosOderBlind: false } });
  for (const [g, m] of [[70, "nein"], [80, "nein"], [50, "G"], [60, "aG"]] as const) bricht(() => grad(g, m), /Grad der Behinderung von \d+.*tatsächlichen Kosten/);
  assert.ok(grad(60));
  assert.ok(grad(40, "G"));
});

test("§ 35a: Hinweis auf den gemeinsamen Haushalt nur bei Alleinstehenden", () => {
  const haushalt = { minijob: "0,00", dienste: "100,00", handwerker: "0,00" };
  const text = /anderen alleinstehenden Person/;
  assert.match(angestellt(2025, "40000,00", {}, { haushalt }).hinweise.join(), text);
  assert.doesNotMatch(angestellt(2025, "40000,00").hinweise.join(), text);
  assert.doesNotMatch(rechne(2025, { ...PAAR, haushalt }, betrieb(2025, "40000,00")).hinweise.join(), text);
});

test("2027 bricht ab: Der Tarif steht nicht fest", () => {
  bricht(() => leseEinkommensteuer(angaben(2027)), /2027 wird nicht unterstützt/);
  bricht(() => tariflicheEinkommensteuer(3_000_000, 2027), /2027 wird nicht unterstützt/);
  bricht(() => solidaritaetszuschlag(3_000_000, 2027), /2027 wird nicht unterstützt/);
});

/** Wohnung von Ada oder Bo, 2020 für 200.000 € gekauft, vermietet, 2025 verkauft */
const immobilie = (preis: string, rest: Felder = {}): string => {
  const d = JSON.parse(lies("immobilienverkauf-2025.json"));
  const [haus] = d.objekte;
  return JSON.stringify({ ...d, name: "Ada", ...rest, objekte: [{
    ...haus, erwerb: { ...haus.erwerb, preis: "200000,00", nebenkosten: "0,00", baukosten: "0,00" }, teile: [{ name: "Wohnung", flaeche: "70,00", abschreibung: "0,00", nutzung: [{ ab: "2018-08-01", art: "vermietet" }] }],
    verkauf: { ...haus.verkauf, preis, kosten: [] },
  }] });
};
const krypto = (erloes: string, andereVeraeusserungen: string, name = "Ada"): string => JSON.stringify({
  ...JSON.parse(lies("krypto-2026.json")), name, jahre: [{ jahr: 2025, andereVeraeusserungen, andereLeistungen: "300,50", werbungskostenZufluesse: "0,00" }],
  bewegungen: [{ art: "kauf", am: "2025-02-03", wallet: "W", wert: "BTC", menge: "1", kaufpreis: "1000,00", gebuehr: "0,00" }, { art: "verkauf", am: "2025-04-04", wallet: "W", wert: "BTC", menge: "1", erloes, gebuehr: "0,00" }],
});
const MIT_IMMOBILIE = { ...ANLAGEN, immobilienverkauf: true };

test("Immobilienverkauf: Der Gewinn kommt aus seiner Datei", () => {
  // 230.036 − 200.000 = 30.036, minus Pauschbetrag 36 = 30.000. Steuer laut amtlichem Rechner 4.303 €
  const e = rechne(2025, { personen: [person({ anlagen: MIT_IMMOBILIE })] }, immobilie("230036,00"));
  assert.deepEqual([e.personen[0]?.privateVerkaeufeCent, e.zuVersteuernCent, e.einkommensteuerCent], [3_003_600, 3_000_000, 430_300]);
  assert.match(e.rechenweg.join(), /Private Verkäufe nach der Freigrenze 30\.036,00 €/);
  // Unter der Freigrenze und im Verlust zählt nichts.
  for (const preis of ["200999,99", "150000,00"]) assert.equal(rechne(2025, { personen: [person({ anlagen: MIT_IMMOBILIE })] }, immobilie(preis)).summeEinkuenfteCent, 0);
  // Neben Lohn ist die Erklärung Pflicht, nicht freiwillig.
  assert.equal(rechne(2025, { personen: [person({ anlagen: { ...MIT_LOHN, immobilienverkauf: true } })] }, lohn(2025, "40000,00"), immobilie("230036,00")).freiwilligBis, null);
  bricht(() => rechne(2025, { personen: [person({ anlagen: MIT_IMMOBILIE })] }), /fehlt die Immobilienverkaufsdatei/);
  bricht(() => rechne(2025, { personen: [person()] }, immobilie("230036,00")), /gehören zu keiner Person/);
  bricht(() => rechne(2026, { personen: [person({ anlagen: MIT_IMMOBILIE })] }, immobilie("230036,00")), /für 2025/);
});

test("Immobilienverkauf und Krypto: eine Freigrenze, nichts doppelt", () => {
  const beide = { personen: [person({ anlagen: { ...MIT_IMMOBILIE, krypto: true } })] };
  // 600 € aus Krypto und 500,60 € aus der Wohnung sind zusammen 1.100,60 €, dazu 300,50 € aus Leistungen: 1.401,10 €
  const e = rechne(2025, beide, krypto("1600,00", "500,60"), immobilie("200500,60", { andereVeraeusserungen: "600,00" }));
  assert.deepEqual([e.personen[0]?.privateVerkaeufeCent, e.personen[0]?.kryptoCent, e.summeEinkuenfteCent], [110_000, 30_100, 140_100]);
  bricht(() => rechne(2025, beide, krypto("1600,00", "0,00"), immobilie("200500,60", { andereVeraeusserungen: "600,00" })), /dann stimmen beide überein/);
});

test("Private Verkäufe bei Paaren: Verlust der einen mindert den steuerpflichtigen Gewinn der anderen Person", () => {
  const paar = (a: string, b: string) => rechne(2025, { veranlagung: "zusammen", personen: [person({ anlagen: MIT_IMMOBILIE }), person({ name: "Bo", anlagen: MIT_IMMOBILIE })] }, immobilie(a), immobilie(b, { name: "Bo" }));
  // 50.000 − 20.000
  assert.equal(paar("250000,00", "180000,00").summeEinkuenfteCent, 3_000_000);
  assert.match(paar("250000,00", "180000,00").rechenweg.join(), /Ada: Gewinn aus privaten Verkäufen um den Verlust der anderen Person gemindert: 20\.000,00 €/);
  // Mehr Verlust als Gewinn, und jede Person hat ihre eigene Freigrenze.
  assert.equal(paar("205000,00", "180000,00").summeEinkuenfteCent, 0);
  assert.equal(paar("200999,99", "200999,99").summeEinkuenfteCent, 0);
  assert.equal(paar("201000,00", "200999,99").summeEinkuenfteCent, 100_000);
  // Auch ein Verlust aus Krypto: 5.000 − 400
  const mitKrypto = rechne(2025, { veranlagung: "zusammen", personen: [person({ anlagen: MIT_IMMOBILIE }), person({ name: "Bo", anlagen: { ...ANLAGEN, krypto: true } })] }, immobilie("205000,00"), krypto("600,00", "0,00", "Bo"));
  assert.deepEqual(mitKrypto.personen.map((p) => [p.privateVerkaeufeCent, p.kryptoCent]), [[460_000, null], [null, 30_000]]);
});
