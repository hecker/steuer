import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ANLAGE_AV_AUSSCHLUESSE, ANLAGE_KAP_INV_AUSSCHLUESSE, EST_AUSSCHLUESSE, type Einkommensteuer, PAAR_AUSSCHLUESSE, berechneEinkommensteuer, leseEinkommensteuer, solidaritaetszuschlag, steuerMitProgression, tariflicheEinkommensteuer,
} from "../src/index.ts";
import { besonderesKirchgeld, kirchensteuerAnstieg } from "../src/einkommensteuer/kirchensteuer.ts";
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
  // Ohne Lohn bleibt der ganze Verlust übrig
  const verlust = rechne(2025, { personen: [person({ anlagen: { ...ANLAGEN, vermietung: [wohnung.objekt] } })] }, JSON.stringify(wohnung));
  assert.deepEqual([verlust.verluste?.neuerVerlustCent, verlust.zuVersteuernCent, verlust.einkommensteuerCent], [939100, 0, 0]);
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

/** Datei zur Anlage KAP 2026 mit einer Dividende im ausländischen Depot oder einer Bank */
const kapital = (name: string, rest: Felder = {}, betrag: string | null = "5090,00"): string => JSON.stringify({
  ...JSON.parse(lies("anlage-kap-2026.json")), name, kirchensteuer: null, kursquelle: undefined, sparerPauschbetragAnderswo: "0,00", verlustvortrag: { aktien: "0,00", sonstige: "0,00" }, steuerbescheinigungen: [],
  auslandsdepots: betrag === null ? [] : [{ name: "Depot", wertpapiere: [], ertraege: [{ datum: "2026-05-04", art: "dividende", name: "Firma", betrag, quellensteuer: "0,00", erstattungsanspruch: "0,00", waehrung: "EUR" }] }], ...rest,
});
const KIRCHE = { kirchensteuer: { land: "NW", ganzesJahr: true } };
const BANK = (kest: string, soli: string, kirchensteuer: string): Felder => ({ steuerbescheinigungen: [{
  ...JSON.parse(lies("anlage-kap-2026.json")).steuerbescheinigungen[0], kapitalertraege: "5090,00", verlusteAktien: "0,00", sparerPauschbetrag: "1000,00", kapitalertragsteuer: kest, solidaritaetszuschlag: soli, kirchensteuer,
}] });
const MIT_KAPITAL = { ...mitBetrieb, kapital: true };
const kirchlich = (gewinn: string, kap: string, p: Felder = {}, rest: Felder = {}, firma = FREI, ...weitere: string[]): Einkommensteuer =>
  rechne(2026, { personen: [person({ anlagen: MIT_KAPITAL, kirchensteuerpflichtig: true, ...p })], ...rest }, betrieb(2026, gewinn, firma), kap, ...weitere);
/** Ehe und Kirche das ganze Jahr, keine Beiträge an andere Gemeinschaften */
const VOLL = { ganzesJahr: true, beitraegeAndereGemeinschaft: false };
/** Noch kein Altersentlastungsbetrag */
const JUNG = { entlastungOhneCent: 0, entlastungMitCent: 0 };
/** Ada hat die Kapitalerträge (6.090 − 2.000 = 4.090), Bo nicht. `gemeinschaft` gilt für das Kirchenmitglied, null lässt die Angabe weg. */
const ehepaar = (ada: string, bo: string, adaKirche: boolean, boKirche: boolean, kirchensteuer: Felder | null = adaKirche ? KIRCHE.kirchensteuer : null, betrag = "6090,00", gemeinschaft: string | null = "evangelisch", landBo: string | null = null, kinder: Felder[] = [], angaben: Felder = {}): Einkommensteuer => rechne(2026, {
  veranlagung: "zusammen", kinder, personen: [
    person({ anlagen: MIT_KAPITAL, kirchensteuerpflichtig: adaKirche, ...(adaKirche && gemeinschaft ? { kirche: { land: kirchensteuer?.["land"], gemeinschaft, ...VOLL, ...(kirchensteuer?.["badWimpfenKatholisch"] ? { badWimpfenKatholisch: true } : {}), ...angaben } } : {}) }),
    person({ name: "Bo", kirchensteuerpflichtig: boKirche, anlagen: { ...ANLAGEN, betrieb: "Bo (erfunden)" }, ...(boKirche && landBo ? { kirche: { land: landBo, gemeinschaft, ...VOLL, ...angaben } } : {}) }),
  ],
}, betrieb(2026, ada), betrieb(2026, bo, FREI, "Bo (erfunden)"), kapital("Ada", { veranlagung: "zusammen", kirchensteuer }, betrag));

test("Kirchensteuer auf Kapitalerträge mit festem Satz", () => {
  // 4.090 / 4,09 = 1.000, 9 % = 90, Soli 55
  const e = kirchlich("60000,00", kapital("Ada", KIRCHE));
  assert.deepEqual(e.kapital, { besteuerung: "abgeltung", einkuenfteCent: 409000, steuerCent: 100000, ersparnisCent: 0 });
  assert.deepEqual(e.kirchensteuerKapital, { satz: 9, betragCent: 9000, einbehaltenCent: 0, restCent: 9000 });
  // Steuer auf 60.000 - 36 = 59.964: 14.219. Dazu 1.000 + 55 + 90
  assert.equal(e.abschluss.summeCent, 1421900 + 114500);
  // Von der Bank einbehalten: nichts mehr offen, und sie ist keine Sonderausgabe
  const bank = kirchlich("60000,00", kapital("Ada", { ...KIRCHE, ...BANK("1000,00", "55,00", "90,00") }, null));
  assert.deepEqual([bank.kirchensteuerKapital?.restCent, bank.abschluss.summeCent, bank.uebrigeSonderausgaben.kirchensteuerCent], [0, 1421900, 0]);
  // 8 %: 4.090 / 4,08 = 1.002,45, in vollen Euro 1.002. 8 % = 80,16
  assert.deepEqual(kirchlich("60000,00", kapital("Ada", { kirchensteuer: { land: "BY", ganzesJahr: true } })).kirchensteuerKapital, { satz: 8, betragCent: 8016, einbehaltenCent: 0, restCent: 8016 });
});

test("Günstigerprüfung zählt die Kirchensteuer mit: Sie kann das Ergebnis drehen", () => {
  // Gewinn 22.000. Steuer auf 21.964 = 2.063, mit Kapitalerträgen auf 26.054 = 3.131
  // Ohne Kirche: 2.063 + 1.022 + 56,21 = 3.141,21, also 10,21 mehr als 3.131
  const ohne = kirchlich("22000,00", kapital("Ada"), { kirchensteuerpflichtig: false });
  assert.deepEqual([ohne.kapital?.besteuerung, ohne.kapital?.ersparnisCent, ohne.kirchensteuerKapital], ["tarif", 1021, null]);
  // Mit 9 %: 2.063 + 1.000 + 55 + 275,67 = 3.393,67, im Tarif 3.131 + 281,79 = 3.412,79
  const mit = kirchlich("22000,00", kapital("Ada", KIRCHE));
  assert.deepEqual([mit.kapital?.besteuerung, mit.kirchensteuerKapital?.betragCent], ["abgeltung", 9000]);
});

test("Normaler Tarif: Kirchensteuer der Bank ist Sonderausgabe und wird angerechnet", () => {
  const kap = kapital("Ada", { ...KIRCHE, ...BANK("1000,00", "55,00", "90,00") }, null);
  // Ohne: 14.036 - 36 = 14.000, Steuer 256. Mit: 14.036 + 4.090 - 90 = 18.036, Steuer 1.091
  const e = kirchlich("14036,00", kap);
  assert.deepEqual([e.zuVersteuernCent, e.einkommensteuerCent, e.uebrigeSonderausgaben.kirchensteuerCent], [1803600, 109100, 9000]);
  // 256 + 1.000 + 55 + 9 % × 1.256 = 1.424,04; 1.091 × 1,09 = 1.189,19
  assert.deepEqual([e.kapital?.besteuerung, e.kapital?.ersparnisCent], ["tarif", 23485]);
  // 9 % × (1.091 - 256) = 75,15; - 90 = -14,85. 1.091 - 1.000 - 55 - 14,85 = 21,15
  assert.deepEqual(e.kirchensteuerKapital, { satz: 9, betragCent: 7515, einbehaltenCent: 9000, restCent: -1485 });
  assert.equal(e.abschluss.summeCent, 2115);
  // In das Formular kommt die Kirchensteuer der Bank nicht.
  assert.ok(!e.eintragungen.some((x) => x.text === "Gezahlte Kirchensteuer"));
  // Die Anrechnung der Gewerbesteuer senkt die Kirchensteuer nicht (§ 51a Abs. 2 Satz 3 EStG).
  const gewerbe = kirchlich("14036,00", kap, { gewerbesteuer: { messbetrag: "20,00", zuZahlen: "100,00" } }, {}, GEWERBE);
  assert.deepEqual([gewerbe.ermaessigungGewerbesteuerCent, gewerbe.einkommensteuerCent, gewerbe.kirchensteuerKapital?.betragCent], [8000, 101100, 7515]);
  // Unter dem Grundfreibetrag kommt alles zurück: 1.000 + 55 + 90
  assert.equal(kirchlich("5000,00", kap).abschluss.summeCent, -114500);
});

test("Kirchensteuer rechnet immer mit Kinderfreibetrag (§ 51a Abs. 2 EStG)", () => {
  // Freibeträge 9.756. Ohne: 20.000 - 9.756 = 10.244, keine Steuer. Mit: 24.090 - 9.756 = 14.334, Steuer 314. 9 % = 28,26
  const e = kirchlich("20036,00", kapital("Ada", KIRCHE), {}, { kinder: [kind()] });
  assert.deepEqual([e.kinder[0]?.freibetragCent, e.kinder[0]?.freibetragBesser, e.kapital?.besteuerung, e.kirchensteuerKapital?.betragCent], [975600, false, "tarif", 2826]);
  // Mit 100 € ausländischer Steuer: 314 - 100 = 214, 9 % = 19,26
  const ertraege = JSON.parse(kapital("Ada")).auslandsdepots;
  ertraege[0].ertraege[0].quellensteuer = "100,00";
  const ausland = kirchlich("20036,00", kapital("Ada", { ...KIRCHE, auslandsdepots: ertraege }), {}, { kinder: [kind()] });
  assert.deepEqual([ausland.kapital?.besteuerung, ausland.auslaendischeSteuerCent, ausland.kirchensteuerKapital?.betragCent], ["tarif", 10000, 1926]);
});

const inLand = (land: string): Felder => ({ land, ganzesJahr: true });
test("Paare: beide in der Kirche, eine Person oder keine", () => {
  // 18.000 + 18.000 - 72 = 35.928: 2.148. Mit 4.090: 3.146. 2.148 + 1.000 + 55 + 90 - 3.146 = 147. 147 - 9 % × 998 = 57,18
  const beide = ehepaar("18000,00", "18000,00", true, true);
  assert.deepEqual([beide.kapital?.ersparnisCent, beide.kapital?.ersparnisMindestens, beide.kirchensteuerKapital?.betragCent], [5718, undefined, 8982]);
  // Nur Ada: 10.000 und 20.000. 856 + 1.145 - 1.702 = 299. Nach Einkünften: 1.702 × 14.090 / 34.090 - 856 / 3 = 418,13. 9 % = 37,63
  // Nach dem Grundtarif: 1.702 × 271 / (271 + 1.570) - 0 = 250,54. 9 % = 22,55. Ohne Kirchgeld blieben 261,37.
  // Für andere Gemeinschaften in Hamburg sind Aufteilung und Kirchgeld nicht belegt, die älteste Tabelle begann bei 30.000 €: Von 29.928 auf 34.018 kommen höchstens 96 dazu, 299 - 96 = 203.
  const ada = ehepaar("10000,00", "20000,00", true, false, inLand("HH"), "6090,00", "andere");
  assert.deepEqual([ada.kapital?.besteuerung, ada.kapital?.ersparnisMindestens, ada.kirchensteuerKapital], ["tarif", true, { satz: 9, betragCent: null, einbehaltenCent: 0, restCent: null }]);
  assert.equal(ada.kapital?.ersparnisCent, 20300);
  assert.ok(ada.hinweise.some((h) => h.includes("regelt euer Land")));
  // Nordrhein-Westfalen teilt nach dem Grundtarif: 22,55. 299 - 22,55 = 276,45
  const nw = ehepaar("10000,00", "20000,00", true, false);
  assert.deepEqual([nw.kapital?.ersparnisCent, nw.kapital?.ersparnisMindestens, nw.kirchensteuerKapital?.betragCent], [27645, undefined, 2255]);
  // Ebenso in den anderen Ländern außer Bayern. Baden-Württemberg: 856 + 1.002 + 55,11 + 80,16 - 1.702 - 8 % × 250,54 = 271,23
  for (const land of ["BE", "BB", "HB", "HE", "HH", "MV", "NI", "RP", "SH", "SL", "SN", "ST", "TH"]) assert.deepEqual([ehepaar("10000,00", "20000,00", true, false, inLand(land)).kapital?.ersparnisCent, ehepaar("10000,00", "20000,00", true, false, inLand(land)).kirchensteuerKapital?.betragCent], [27645, 2255], land);
  assert.deepEqual([ehepaar("10000,00", "20000,00", true, false, inLand("BW")).kapital?.ersparnisCent, ehepaar("10000,00", "20000,00", true, false, inLand("BW")).kirchensteuerKapital?.betragCent], [27123, 2004]);
  // Bayern teilt nach Einkünften, 8 % × 418,13 = 33,45. 856 + 1.002 + 55,11 + 80,16 - 1.702 - 33,45 = 257,82
  const by = ehepaar("10000,00", "20000,00", true, false, { land: "BY", ganzesJahr: true });
  assert.deepEqual([by.kapital?.ersparnisCent, by.kirchensteuerKapital?.betragCent], [25782, 3345]);
  // Mit festem Satz gehört die Kirchensteuer allein zu Ada, auch im Bereich des Kirchgelds
  const hoch = ehepaar("60000,00", "60000,00", true, false);
  assert.deepEqual([hoch.kapital?.besteuerung, hoch.kirchensteuerKapital?.betragCent], ["abgeltung", 9000]);
  // Ist nur Bo in der Kirche, bleibt der Satz für Adas Kapitalerträge bei 25 %
  const bo = ehepaar("60000,00", "60000,00", false, true);
  assert.deepEqual([bo.kapital?.steuerCent, bo.kirchensteuerKapital], [102200, null]);
  // Römisch-katholisch in Bad Wimpfen: Bo kann dort evangelisch sein und 8 % zahlen
  assert.equal(ehepaar("18000,00", "18000,00", true, true, { land: "BW", ganzesJahr: true, badWimpfenKatholisch: true }, "6090,00", "katholisch").kirchensteuerKapital?.betragCent, null);
});

test("Hängt die Günstigerprüfung vom Kirchensteuerrecht des Landes ab, bricht sie ab", () => {
  // 28.000 und 16.000: nach Einkünften 16,22 günstiger, nach dem Grundtarif 4,43 teurer
  bricht(() => ehepaar("28000,00", "16000,00", true, false, inLand("HH"), "6090,00", "andere"), /Günstigerprüfung.*eurer Kirchensteuer/);
  // Hessen teilt nach dem Grundtarif: Der feste Satz gilt
  assert.equal(ehepaar("28000,00", "16000,00", true, false, { land: "HE", ganzesJahr: true }).kapital?.besteuerung, "abgeltung");
  // Bo in der Kirche mit 30.000, Ada mit 8.000 und 4.000 Kapitalerträgen
  bricht(() => ehepaar("8000,00", "30000,00", false, true, null, "6000,00"), /Günstigerprüfung.*eurer Kirchensteuer[^]*bei Bo unter „kirche“: „land“/);
  // Mit Land und Kirche ist es klar: 2.632 + 1.000 + 55 - 3.620 = 67. Kirche von 236,88 auf 325,80, also 88,92 mehr. Der feste Satz gilt.
  const bo = ehepaar("8000,00", "30000,00", false, true, null, "6000,00", "evangelisch", "NW");
  assert.deepEqual([bo.kapital?.besteuerung, bo.kapital?.steuerCent, bo.kirchensteuerKapital], ["abgeltung", 100000, null]);
});

test("Besonderes Kirchgeld: Tabelle und amtliche Beispiele", () => {
  // Evangelische Kirche im Rheinland, Beispiele für 2025: 57.000 - 19.200 für zwei Kinder = 37.800, 78.000, 136.000
  // Evangelische Kirche von Kurhessen-Waldeck, Beispiele für 2025: 65.750, 65.750 - 19.200 = 46.550, 180.000
  const beispiele: [number, number][] = [[37800, 0], [78000, 276], [136000, 840], [65750, 156], [46550, 0], [180000, 1560], [49999, 0], [50000, 96], [57499, 96], [57500, 156], [319999, 2940], [320000, 3600], [900000, 3600]];
  for (const jahr of [2025, 2026]) for (const [einkommen, betrag] of beispiele) assert.equal(besonderesKirchgeld(einkommen * 100, jahr), betrag * 100, `${jahr}: ${einkommen}`);
  // Vergleich aus denselben Beispielen: 9 % von 9.000 = 810, Kirchgeld 840. 9 % von 13.444 = 1.209,96, Kirchgeld 1.560. Der höhere Betrag zählt.
  const vergleich = (steuer: number, einkommen: number, land: "SN" | "NW", gemeinschaft: "evangelisch" | "katholisch") => kirchensteuerAnstieg({
    jahr: 2025, personen: [{ mitglied: true, ohneCent: 0, mitCent: 5000000, ...JUNG }, { mitglied: false, ohneCent: 0, mitCent: 0, ...JUNG }], basisOhneCent: 0, basisMitCent: steuer * 100, einkommenOhneCent: 0, einkommenMitCent: einkommen * 100,
    kapitalCent: 5000000, festeKirchensteuerCent: 0, kinderfreibetraege: { cent: 0, einseitig: false }, satz: 9, land, gemeinschaft, badWimpfen: false, ganzesJahrInDerKirche: true, vollesKirchgeld: true,
  }).dazu;
  assert.deepEqual(vergleich(9000, 136000, "SN", "evangelisch"), { vonCent: 84000, bisCent: 84000 });
  assert.deepEqual(vergleich(13444, 180000, "NW", "evangelisch"), { vonCent: 156000, bisCent: 156000 });
  // Die katholischen Bistümer in Nordrhein-Westfalen erheben kein Kirchgeld.
  assert.deepEqual(vergleich(13444, 180000, "NW", "katholisch"), { vonCent: 120996, bisCent: 120996 });
});

test("Besonderes Kirchgeld entscheidet bei der Günstigerprüfung mit", () => {
  // 10.000 + 40.000 - 72 = 49.928, mit Kapital 54.018: Steuer 5.682 und 6.778. 5.682 + 1.145 - 6.778 = 49
  // Kirchensteuer 9 % × 6.778 × 271 / (271 + 7.209) = 22,10. Kirchgeld erst 0, dann 96: 49 - 96 ist negativ, der feste Satz gilt.
  for (const land of ["SN", "NW", "NI", "BE", "TH", "HH"]) assert.equal(ehepaar("10000,00", "40000,00", true, false, inLand(land)).kapital?.besteuerung, "abgeltung", land);
  for (const land of ["ST", "HH", "MV", "SH"]) assert.equal(ehepaar("10000,00", "40000,00", true, false, inLand(land), "6090,00", "katholisch").kapital?.besteuerung, "abgeltung", land);
  // Ohne Kirchgeld 49 - 22,10 = 26,90 günstiger
  const katholisch = ehepaar("10000,00", "40000,00", true, false, inLand("NW"), "6090,00", "katholisch");
  assert.deepEqual([katholisch.kapital?.besteuerung, katholisch.kapital?.ersparnisCent, katholisch.kirchensteuerKapital?.betragCent], ["tarif", 2690, 2210]);
  // In Rheinland-Pfalz, im Saarland, in Niedersachsen und Hessen hängt es vom Bistum ab, bei anderen von der Gemeinschaft. In Anhalt ist nur die ältere Tabelle belegt: 156 und 156, also nichts mehr.
  for (const [land, kirche] of [["RP", "katholisch"], ["SL", "katholisch"], ["NI", "katholisch"], ["HE", "katholisch"], ["ST", "evangelisch"], ["NW", "andere"], ["NW", null]] as const) {
    bricht(() => ehepaar("10000,00", "40000,00", true, false, inLand(land), "6090,00", kirche), /Günstigerprüfung.*eurer Kirchensteuer/);
  }
  // Ein Kind: 49.000 + 10.000 - 72 = 58.928, mit Kapital 63.018. Das Kirchgeld zählt nach dem Freibetrag von 9.756: 49.172 und 53.262, also 0 und 96
  const kindPaar = ehepaar("10000,00", "49000,00", true, false, inLand("NW"), "6090,00", "evangelisch", null, [kind()]);
  assert.equal(kindPaar.kapital?.besteuerung, "abgeltung");
});

test("Besonderes Kirchgeld: Kirchensteuer auf die feste Steuer daneben oder angerechnet", () => {
  // Ohne Kapital 9 % Steuer 0 und Kirchgeld 96, mit Kapital Kirchgeld 156. Kirchensteuer auf die feste Steuer: 90
  const anstieg = (land: "SN" | "SL" | "RP") => kirchensteuerAnstieg({
    jahr: 2026, personen: [{ mitglied: true, ohneCent: 0, mitCent: 409000, ...JUNG }, { mitglied: false, ohneCent: 5400000, mitCent: 5400000, ...JUNG }], basisOhneCent: 675400, basisMitCent: 787800, einkommenOhneCent: 5392800, einkommenMitCent: 5801800,
    kapitalCent: 409000, festeKirchensteuerCent: 9000, kinderfreibetraege: { cent: 0, einseitig: false }, satz: 9, land, gemeinschaft: "evangelisch", badWimpfen: false, ganzesJahrInDerKirche: true, vollesKirchgeld: true,
  });
  // Sachsen: 96 + 90 bleiben beim festen Satz, im Tarif 156: 60 mehr
  assert.deepEqual(anstieg("SN").imVergleich, { vonCent: 6000, bisCent: 6000 });
  // Saarland: angerechnet bleiben beim festen Satz nur 96, im Tarif 156: 60 + 90 = 150 mehr. Beides ist möglich.
  assert.deepEqual(anstieg("SL"), { dazu: { vonCent: 6000, bisCent: 6000 }, imVergleich: { vonCent: 6000, bisCent: 15000 } });
  // Rheinland-Pfalz auf Antrag: Kirchgeld auch beim festen Satz aus 58.018, also 156 mit 90 angerechnet: 90 mehr. Liegt dazwischen.
  assert.deepEqual(anstieg("RP").imVergleich, { vonCent: 6000, bisCent: 15000 });
});

test("Kirchgeld nur für einen Teil des Jahres oder mit Beiträgen: Es kann jeder Betrag bis zur Tabelle sein", () => {
  // Wie oben: 49 - 96 mit vollem Kirchgeld, 49 - 22,10 = 26,90 ohne. Dazwischen ist beides möglich.
  const sachsen = (angaben: Felder) => ehepaar("10000,00", "40000,00", true, false, inLand("SN"), "6090,00", "evangelisch", null, [], angaben);
  assert.equal(sachsen({}).kapital?.besteuerung, "abgeltung");
  for (const angaben of [{ ganzesJahr: false }, { beitraegeAndereGemeinschaft: true }]) bricht(() => sachsen(angaben), /Günstigerprüfung.*Mit euren Angaben ist das nicht sicher/);
  // Fehlt etwas, nennt die Meldung genau das.
  bricht(() => sachsen({ ganzesJahr: undefined }), /bei Ada unter „kirche“: „ganzesJahr“ [^„]*\. Trag/);
  bricht(() => sachsen({ beitraegeAndereGemeinschaft: undefined }), /bei Ada unter „kirche“: „beitraegeAndereGemeinschaft“ [^„]*\. Trag/);
  bricht(() => ehepaar("10000,00", "40000,00", true, false, inLand("SN"), "6090,00", null), /„land“.*„gemeinschaft“.*„ganzesJahr“.*„beitraegeAndereGemeinschaft“/);
  bricht(() => sachsen({ ganzesJahr: "ja" }), /ganzesJahr/);
  // Unter 50.000 € gibt es kein Kirchgeld, dann ändern die Antworten nichts.
  for (const ganzesJahr of [false, undefined]) assert.deepEqual(ehepaar("10000,00", "20000,00", true, false, inLand("SN"), "6090,00", "evangelisch", null, [], { ganzesJahr, beitraegeAndereGemeinschaft: undefined }).kirchensteuerKapital?.betragCent, 2255);
  // Bo gehört in die Kirche, aber nicht die Kapitalerträge: War es nicht das ganze Jahr, kommen statt 88,92 vielleicht 0 dazu, und 67 wären gespart.
  bricht(() => ehepaar("8000,00", "30000,00", false, true, null, "6000,00", "evangelisch", "NW", [], { ganzesJahr: false }), /nicht sicher/);
  // Beide in der Kirche, Bo nur einen Teil des Jahres: Der Tarif bleibt günstiger, der Betrag steht nicht fest.
  const beide = (ganzesJahr: boolean) => ehepaar("18000,00", "18000,00", true, true, undefined, "6090,00", "evangelisch", "NW", [], { ganzesJahr }).kirchensteuerKapital?.betragCent;
  assert.deepEqual([beide(true), beide(false)], [8982, null]);
  // Ohne Angabe gilt das ganze Jahr, und das Ergebnis sagt es. Ada hat es in der Datei zur Anlage KAP beantwortet.
  const annahme = (ganzesJahr: boolean | undefined, landBo: string | null) => ehepaar("18000,00", "18000,00", true, true, undefined, "6090,00", "evangelisch", landBo, [], { ganzesJahr }).hinweise.filter((h) => h.startsWith("Annahme:"));
  assert.match(annahme(undefined, null).join(), /^Annahme: Bo war das ganze Jahr in der Kirche\..*bei Bo unter „kirche“ „ganzesJahr“ mit false/);
  assert.equal(annahme(undefined, "NW").length, 1);
  assert.deepEqual([...annahme(true, "NW"), ...annahme(false, "NW")], []);
  assert.deepEqual(ehepaar("10000,00", "20000,00", true, false).hinweise.filter((h) => h.startsWith("Annahme:")), []);
  // Mecklenburg-Vorpommern regelt die Aufteilung für alle Kirchen: 22,55 wie oben. In Hamburg ist sie für andere Gemeinschaften offen.
  const andere = (land: string) => ehepaar("10000,00", "20000,00", true, false, inLand(land), "6090,00", "andere").kirchensteuerKapital?.betragCent;
  assert.deepEqual([andere("MV"), andere("HH")], [2255, null]);
});

test("Gekürztes Kirchgeld: Die Enden liegen auch zwischen 0 und der Tabelle", () => {
  // Kirchensteuer 9 % von 500 = 45 und von 1.300 = 117, Kirchgeld 96 und 156
  const anstieg = (vollesKirchgeld: boolean, land: "SN" | "BY" | "HE" = "SN", gemeinschaft: "evangelisch" | "katholisch" | "andere" = "evangelisch", minus = 0) => kirchensteuerAnstieg({
    jahr: 2026, personen: [{ mitglied: true, ohneCent: 5400000, mitCent: 5809000, ...JUNG }, { mitglied: false, ohneCent: 0, mitCent: 0, ...JUNG }], basisOhneCent: 50000, basisMitCent: 130000, einkommenOhneCent: 5392800 - minus, einkommenMitCent: 5801800 - minus,
    kapitalCent: 0, festeKirchensteuerCent: 0, kinderfreibetraege: { cent: 0, einseitig: false }, satz: 9, land, gemeinschaft, badWimpfen: false, ganzesJahrInDerKirche: true, vollesKirchgeld,
  }).dazu;
  assert.deepEqual(anstieg(true), { vonCent: 6000, bisCent: 6000 });
  // Ohne Kirchgeld 117 - 45 = 72. Bei 3/4 des Jahres bleiben 72 und 117, dann kommen nur 117 - 72 = 45 dazu.
  assert.deepEqual(anstieg(false), { vonCent: 4500, bisCent: 7200 });
  // Unbekannte Tabelle in Bayern, höchstens die alte Tabelle mit 73.928 und 78.018, beide 276: von 0 (beide gleich hoch) bis 276 - 45
  assert.deepEqual(anstieg(true, "BY", "andere"), { vonCent: 0, bisCent: 23100 });
  // 10.000 € weniger, römisch-katholisch in Hessen: keins 72, Mainz bei 43.928 und 48.018 auch 72, Limburg mit der älteren Tabelle 156 - 96 = 60
  assert.deepEqual(anstieg(true, "HE", "katholisch", 1000000), { vonCent: 6000, bisCent: 7200 });
});

test("Kinderfreibeträge bei der Aufteilung: Wo das Gesetz offen ist, gelten beide Lesarten", () => {
  const anstieg = (land: "NW" | "NI") => kirchensteuerAnstieg({
    jahr: 2026, personen: [{ mitglied: true, ohneCent: 2000000, mitCent: 2409000, ...JUNG }, { mitglied: false, ohneCent: 2000000, mitCent: 2000000, ...JUNG }], basisOhneCent: 88400, basisMitCent: 173600, einkommenOhneCent: 3017200, einkommenMitCent: 3426200,
    kapitalCent: 409000, festeKirchensteuerCent: 9000, kinderfreibetraege: { cent: 975600, einseitig: false }, satz: 9, land, gemeinschaft: "evangelisch", badWimpfen: false, ganzesJahrInDerKirche: true, vollesKirchgeld: true,
  }).dazu;
  // Grundtarif auf 20.000 = 1.570, auf 24.090 = 2.611. 1.736 × 2.611 / 4.181 = 1.084,12, minus 884 / 2 = 442: 642,12, 9 % = 57,79
  assert.ok(Math.abs(anstieg("NW").vonCent - 5779) <= 1);
  assert.equal(anstieg("NW").vonCent, anstieg("NW").bisCent);
  // Mit halbem Freibetrag von 4.878: 15.122 = 458 und 19.212 = 1.377. 1.736 × 1.377 / 1.835 - 442 = 860,71, 9 % = 77,46
  assert.ok(Math.abs(anstieg("NI").bisCent - 7746) <= 1);
  assert.equal(anstieg("NI").vonCent, anstieg("NW").vonCent);
});

test("Land und Kirche müssen zu den anderen Angaben passen", () => {
  const mit = (p: Felder, kirchensteuer: Felder | null) => () => rechne(2026, { personen: [person({ anlagen: MIT_KAPITAL, ...p })] }, betrieb(2026, "20000,00"), kapital("Ada", { kirchensteuer }));
  bricht(mit({ kirche: { land: "NW", gemeinschaft: "evangelisch" } }, null), /„kirche“ ist ausgefüllt/);
  bricht(mit({ kirchensteuerpflichtig: true, kirche: { land: "HE", gemeinschaft: "evangelisch" } }, KIRCHE.kirchensteuer), /steht als Bundesland NW/);
  bricht(mit({ kirchensteuerpflichtig: true, kirche: { land: "BW", gemeinschaft: "evangelisch" } }, { ...inLand("BW"), badWimpfenKatholisch: true }), /„badWimpfenKatholisch“ ist in der Datei zur Anlage KAP true/);
  bricht(mit({ kirchensteuerpflichtig: true, kirche: { land: "BW", gemeinschaft: "evangelisch", badWimpfenKatholisch: true } }, inLand("BW")), /gilt nur für das Land BW/);
  bricht(mit({ kirchensteuerpflichtig: true, kirche: { land: "NW", gemeinschaft: "irgendwas" } }, KIRCHE.kirchensteuer), /gemeinschaft/);
});

test("Beide in der Kirche, aber verschiedene Länder: Der Satz bleibt offen", () => {
  // Ohne Angabe für Bo gilt der Satz von Ada, mit Bayern (8 %) statt 9 % steht kein Betrag da.
  const paar = (landBo: string | null) => ehepaar("18000,00", "18000,00", true, true, { land: "NW", ganzesJahr: true }, "6090,00", "evangelisch", landBo).kirchensteuerKapital?.betragCent;
  assert.equal(paar("NW"), paar(null));
  assert.notEqual(paar("NW"), null);
  assert.equal(paar("BY"), null);
});

test("Der Hinweis auf das Kirchgeld steht nur bei einem Kirchenmitglied ab 50.000 €", () => {
  const hinweis = (bo: string, boKirche: boolean) => ehepaar("10000,00", bo, true, boKirche, inLand("SN")).hinweise.some((h) => h.includes("besondere Kirchgeld"));
  assert.deepEqual([hinweis("60000,00", false), hinweis("20000,00", false), hinweis("60000,00", true)], [true, false, false]);
  // Römisch-katholisch in Nordrhein-Westfalen gibt es keins, in Hamburg ist es für andere Gemeinschaften ab 30.000 € nicht ausgeschlossen.
  const je = (land: string, kirche: string, bo: string) => ehepaar("10000,00", bo, true, false, inLand(land), "6090,00", kirche).hinweise.some((h) => h.includes("besondere Kirchgeld"));
  assert.deepEqual([je("NW", "katholisch", "60000,00"), je("HH", "andere", "20000,00"), je("HH", "evangelisch", "20000,00")], [false, true, false]);
});

const EUR = { waehrung: "EUR" };
// Vorabpauschale für 2025: 1.000 × 100 × 2,53 % × 70 % = 1.771,00. Aktienfonds, 70 %: 1.239,70 + 4.850,30 = 6.090, minus 2.000 = 4.090
const fonds = {
  name: "ETF (erfunden)", isin: "IE00BEISP001", fondsart: "aktienfonds", nachweisFondsart: "erfunden", kaeufe: [{ datum: "2024-01-10", stueck: "1000", betrag: "100000,00", gebuehren: "0,00", ...EUR }], verkaeufe: [],
  ausschuettungen: [{ datum: "2026-06-02", betrag: "6929,00", quellensteuer: "100,00", erstattungsanspruch: "0,00", ...EUR }],
  vorjahr: { preisAnfang: { jeAnteil: "100,00", ...EUR }, preisEnde: { jeAnteil: "150,00", ...EUR }, ausschuettungen: [] }, fruehereVorabpauschalen: [],
};
const fondskapital = (rest: Felder): string => kapital("Ada", {
  veranlagung: "zusammen", ...rest, auslandsdepots: [{ name: "Depot", wertpapiere: [], ertraege: [], fonds: [fonds] }],
  ausschluss: { ...JSON.parse(lies("anlage-kap-2026.json")).ausschluss, fondsImAuslandsdepot: true }, fondsAusschluss: Object.fromEntries(Object.keys(ANLAGE_KAP_INV_AUSSCHLUESSE).map((k) => [k, false])),
});
const OHNE: Felder = {};
/** `gemeinschaft` in `rest` gilt für Ada, null lässt die Angabe weg. */
const fondspaar = (ada: string, bo: string, { gemeinschaft = "evangelisch", ...rest }: Felder = KIRCHE, mehr: Felder = {}, ...weitere: string[]): Einkommensteuer => rechne(2026, {
  veranlagung: "zusammen", personen: [person({ anlagen: MIT_KAPITAL, kirchensteuerpflichtig: "kirchensteuer" in rest, kirche: "kirchensteuer" in rest && gemeinschaft ? { land: (rest["kirchensteuer"] as Felder)["land"], gemeinschaft, ...VOLL } : null }), person({ name: "Bo", anlagen: { ...ANLAGEN, betrieb: "Bo (erfunden)" } })], ...mehr,
}, betrieb(2026, ada), betrieb(2026, bo, FREI, "Bo (erfunden)"), fondskapital(rest), ...weitere);
test("Fonds im ausländischen Depot und Kirchensteuer, Paar mit einem Kirchenmitglied", () => {
  // Fester Satz: (4.090 - 400) / 4,09 = 902,20, in vollen Euro 902. 9 % = 81,18, Soli 49,61
  const fest = fondspaar("60000,00", "60000,00");
  assert.deepEqual([fest.kapital?.besteuerung, fest.kapital?.einkuenfteCent, fest.kapital?.steuerCent, fest.kirchensteuerKapital?.betragCent], ["abgeltung", 409000, 90200, 8118]);
  // 8 %: 3.690 / 4,08 = 904,41, also 904. 8 % = 72,32
  const acht = fondspaar("60000,00", "60000,00", { kirchensteuer: { land: "BY", ganzesJahr: true } });
  assert.deepEqual([acht.kapital?.steuerCent, acht.kirchensteuerKapital?.betragCent], [90400, 7232]);
  // Ohne Kirche: 1.022,50 - 100 = 922,50, also 922
  assert.deepEqual([fondspaar("60000,00", "60000,00", OHNE).kapital?.steuerCent, fondspaar("60000,00", "60000,00", OHNE).kirchensteuerKapital], [92200, null]);
  // Normaler Tarif: 1.702 - 100 = 1.602. Anteil 271 / (271 + 1.570) = 235,82, 9 % = 21,22
  // 856 + 902 + 49,61 + 81,18 - 1.602 - 21,22 = 265,57
  const tarif = fondspaar("10000,00", "20000,00");
  assert.deepEqual([tarif.kapital?.besteuerung, tarif.kapital?.ersparnisCent, tarif.auslaendischeSteuerCent, tarif.kirchensteuerKapital?.betragCent], ["tarif", 26557, 10000, 2122]);
});

/** Selbst bewohntes Denkmal: 80.000 - 5.000 Zuschuss = 75.000, davon 9 % = 6.750 im Jahr */
const HAUS = ((): Felder => {
  const { denkmal } = JSON.parse(lies("denkmal-einkommensteuer-2025.json")) as { denkmal: { gebaeude: { massnahmen: unknown[] }[] } };
  return { denkmal: { ...denkmal, gebaeude: denkmal.gebaeude.map((g) => ({ ...g, massnahmen: g.massnahmen.slice(0, 1) })) } };
})();
test("Eigenes Denkmal, Kirche und Kapitalerträge zusammen", () => {
  const kap = kapital("Ada", { ...KIRCHE, ...BANK("1000,00", "55,00", "90,00") }, null);
  // Fester Satz: Das Haus senkt nur die übrige Steuer. 66.750 - 36 - 6.750 = 59.964, Steuer 14.219. Kapital bleibt 1.000 + 55 + 90
  const fest = kirchlich("66750,00", kapital("Ada", KIRCHE), {}, HAUS);
  assert.deepEqual([fest.denkmal[0]?.abzugCent, fest.zuVersteuernCent, fest.kapital?.besteuerung, fest.kirchensteuerKapital?.betragCent, fest.abschluss.summeCent], [675000, 5996400, "abgeltung", 9000, 1421900 + 114500]);
  // Normaler Tarif: 20.786 - 36 - 6.750 = 14.000, Steuer 256. Mit Kapital 18.036, Steuer 1.091. Kirchensteuer 9 % × (1.091 - 256) = 75,15
  const tarif = kirchlich("20786,00", kap, {}, HAUS);
  assert.deepEqual([tarif.zuVersteuernCent, tarif.kapital?.besteuerung, tarif.kapital?.ersparnisCent, tarif.kirchensteuerKapital?.betragCent, tarif.abschluss.summeCent], [1803600, "tarif", 23485, 7515, 2115]);
  // Ohne das Haus: 20.750 = 1.757, mit Kapital 24.786 = 2.794. 1.757 + 1.055 + 9 % × 2.757 - 1,09 × 2.794 = 14,67
  assert.equal(kirchlich("20786,00", kap).kapital?.ersparnisCent, 1467);
});

test("Eigenes Denkmal, Kirche und Fonds im ausländischen Depot, Paar mit einem Kirchenmitglied", () => {
  // Zu versteuern 10.000 + 26.750 - 72 - 6.750 = 29.928, mit Kapital 34.018: Steuer 856 und 1.702, minus 100 ausländische Steuer = 1.602
  // Aufteilung nach den Einkünften ohne das Haus: Grundtarif Ada 14.090 = 271, Bo 26.750 = 3.319. 1.602 × 271 / 3.590 = 120,93, 9 % = 10,88
  const tarif = fondspaar("10000,00", "26750,00", KIRCHE, HAUS);
  assert.deepEqual([tarif.zuVersteuernCent, tarif.kapital?.besteuerung, tarif.auslaendischeSteuerCent, tarif.kirchensteuerKapital?.betragCent], [3401800, "tarif", 10000, 1088]);
  // 856 + 902 + 49,61 + 81,18 - 1.602 - 10,88 = 275,91
  assert.equal(tarif.kapital?.ersparnisCent, 27591);
  // Kirchgeld ab 50.000 €: 50.000 - 72 + 4.090 = 54.018 liegt darüber, mit dem Haus sind es 47.268.
  // Ohne Haus: 5.682 + 902 + 49,61 + 81,18 - 6.678 = 36,79, minus 96 Kirchgeld: Der feste Satz gilt. Ist die Kirche nicht bekannt, bleibt es offen.
  // Mit Haus: Steuer auf 43.178 = 3.936 und auf 47.268 = 4.984, minus 100. Kirche 9 % × 4.884 × 271 / (271 + 7.209) = 15,93. 3.936 + 902 + 49,61 + 81,18 - 4.884 - 15,93 = 68,86
  assert.equal(fondspaar("10000,00", "40000,00").kapital?.besteuerung, "abgeltung");
  bricht(() => fondspaar("10000,00", "40000,00", { ...KIRCHE, gemeinschaft: null }), /Günstigerprüfung.*eurer Kirchensteuer/);
  assert.deepEqual([fondspaar("10000,00", "40000,00", KIRCHE, HAUS).zuVersteuernCent, fondspaar("10000,00", "40000,00", KIRCHE, HAUS).kapital?.ersparnisCent], [4726800, 6886]);
  // Fester Satz: Steuer, Soli und Kirchensteuer der Fonds bleiben gleich.
  const [mit, ohne] = [fondspaar("60000,00", "60000,00", KIRCHE, HAUS), fondspaar("60000,00", "60000,00")];
  assert.deepEqual([mit.kapital?.steuerCent, mit.kirchensteuerKapital?.betragCent, ohne.zuVersteuernCent - mit.zuVersteuernCent], [90200, 8118, 675000]);
});

/** Riester: 1.925 € Beitrag und 175 € Zulage, abziehbar 2.100 € */
const riester = (jahr: number, beitrag = "1925,00", partner: string | null = "Bo", einnahmen = "53000,00", kinder: Felder[] = []): string => {
  const wer = (name: string, rest: Felder): Felder => ({ name, geburtstag: "1985-05-05", berechtigung: "keine", vertraege: [], einnahmenVorjahr: null, bonusSchonErhalten: true, erklaerungNeuesRecht: false, ...rest });
  return JSON.stringify({
    format: "steuern-anlage-av/1", jahr, ausschluss: Object.fromEntries(Object.keys(ANLAGE_AV_AUSSCHLUESSE).map((k) => [k, false])), veranlagung: partner ? "zusammen" : "einzeln", zuVersteuerndesEinkommen: null, kinder: kinder.map((k) => ({ name: k["name"], geboren: k["geboren"], zulage: "Ada" })),
    personen: [wer("Ada", { berechtigung: "pflichtversichert", vertraege: [{ abgeschlossen: "2015-04-01", beitrag }], einnahmenVorjahr: { rentenversicherung: einnahmen, besoldung: "0,00" } }), ...(partner ? [wer(partner, {})] : [])],
  });
};
test("Kirche, Kapital im Tarif und Abzug für Riester zusammen: Die Zulage gehört in die Basis der Kirchensteuer", () => {
  // 29.928 - 2.100 = 27.828, mit Kapital 31.918: Steuer 482 und 1.248, minus 100 ausländische Steuer, plus 175 Zulage = 1.323
  // Kirche: (1.248 - 100 + 175) × 271 / (271 + 1.570) = 194,75, 9 % = 17,53. Ohne die Zulage wären es 15,21.
  // 482 + 175 + 902 + 49,61 + 81,18 - 1.323 - 17,53 = 349,26
  const e = fondspaar("10000,00", "20000,00", KIRCHE, {}, riester(2026));
  assert.deepEqual([e.zuVersteuernCent, e.kapital?.besteuerung, e.kapital?.ersparnisCent, e.einkommensteuerCent, e.kirchensteuerKapital?.betragCent], [3191800, "tarif", 34926, 132300, 1753]);
  // Verglichen wird nur die Einkommensteuer: 1.602 - 1.148 = 454, minus 175 Zulage
  assert.deepEqual([e.anlageAv?.guenstiger, e.anlageAv?.ersparnisCent, e.anlageAv?.zusaetzlichCent], ["abzug", 45400, 27900]);
  assert.match(e.hinweise.join(), /Zulage zählt hier auch bei der Kirchensteuer/);
  // Mit Denkmal: Bo 26.750 statt 20.000, davon 6.750 ab. Steuer gleich, Aufteilung 1.323 × 271 / (271 + 3.319) = 99,87, 9 % = 8,99
  const haus = fondspaar("10000,00", "26750,00", KIRCHE, HAUS, riester(2026));
  assert.deepEqual([haus.denkmal[0]?.abzugCent, haus.anlageAv?.abzugCent, haus.zuVersteuernCent, haus.kapital?.ersparnisCent, haus.einkommensteuerCent, haus.kirchensteuerKapital?.betragCent], [675000, 210000, 3191800, 35780, 132300, 899]);
  // Allein: 16.136 - 36 - 2.100 = 14.000 und 18.036: 256 und 1.091. Die Zulage steht auf beiden Seiten, Kirche wie ohne sie 9 % × 835 = 75,15
  // Ohne Abzug 20.136 = 1.604. Erspart 1.604 - 1.091 = 513
  const allein = kirchlich("16136,00", kapital("Ada", { ...KIRCHE, ...BANK("1000,00", "55,00", "90,00") }, null), {}, {}, FREI, riester(2026, "1925,00", null));
  assert.deepEqual([allein.kapital?.besteuerung, allein.einkommensteuerCent, allein.kirchensteuerKapital?.betragCent, allein.anlageAv?.ersparnisCent], ["tarif", 126600, 7515, 51300]);
  assert.doesNotMatch(allein.hinweise.join(), /Zulage zählt hier auch/);
});

/** Bo, geboren 1950, hat Rente, Pension, eine kleine Praxis und die Kapitalerträge (6.090 − 2.000 = 4.090). Ada arbeitet und zahlt in Riester ein. */
const ruhestand = (ada: string, { kirche = { land: "NW", gemeinschaft: "evangelisch", ...VOLL }, ...mehr }: Felder, adaKirche: boolean, ...weitere: string[]): Einkommensteuer => {
  const rente = { ...JSON.parse(lies("anlage-r-2025.json")), jahr: 2026, name: "Bo", renten: [{ name: "Altersrente", art: "gesetzlich", beginn: "2015-07-01", rentenbetrag: "12000,00", anpassungsbetrag: "3000,00", vorhergehende: null }], vorsorge: { kranken: "900,00", pflege: "300,00", erstattet: "0,00", zuschuss: "0,00" } };
  const pension = lohn(2026, "4800,00", { versorgung: { betrag: "4800,00", bemessungsgrundlage: "4800,00", jahr: 2015 } }, "Bo");
  return rechne(2026, {
    veranlagung: "zusammen", personen: [person({ anlagen: mitBetrieb, kirchensteuerpflichtig: adaKirche }), person({
      name: "Bo", geboren: "1950-03-10", kirchensteuerpflichtig: true, kirche: adaKirche ? null : kirche, krankheitskostenAnspruch: true, krankenversicherung: { ...KRANKEN, art: "gesetzlich", krankengeld: false },
      anlagen: { ...ANLAGEN, betrieb: "Bo (erfunden)", lohn: true, rente: true, kapital: true },
    })], ...mehr,
  }, betrieb(2026, ada), betrieb(2026, "1000,00", FREI, "Bo (erfunden)"), JSON.stringify(rente), pension, kapital("Bo", { ...KIRCHE, veranlagung: "zusammen" }, "6090,00"), ...weitere);
};
test("Rente, Pension, Altersentlastung, Riester, Kapital, Kirche und Denkmal zusammen", () => {
  // Rente: 9.000 × 70 % + 3.000 - 102 = 9.198. Pension: 4.800 - 24 % (1.152) - 540 - 102 = 3.006. Einkünfte: 24.000 + 1.000 + 9.198 + 3.006 = 37.204
  // Altersentlastung (§ 24a EStG), nur für Bo: 24 % von 1.000 = 240. Im Tarif 24 % von 5.090 = 1.222, höchstens 1.140. Rente und Pension zählen nicht.
  // Fest: 37.204 - 240 - 1.200 Vorsorge - 72 - 6.750 Haus = 28.942, Steuer 676. Mit Riester 26.842: 320 + 175 = 495
  // Tarif: 41.294 - 1.140 - 1.200 - 72 - 6.750 = 32.132, Steuer 1.292. Mit Riester 30.032: 876 + 175 = 1.051
  const e = ruhestand("24000,00", HAUS, false, riester(2026));
  assert.deepEqual([e.personen[1]?.renteCent, e.personen[1]?.versorgungCent, e.summeEinkuenfteCent, e.altersentlastung.map((x) => [x.name, x.grundlageCent, x.betragCent]), e.gesamtbetragCent], [919800, 300600, 4129400, [["Bo", 509000, 114000]], 4015400]);
  assert.deepEqual([e.zuVersteuernCent, e.tariflicheSteuerCent, e.einkommensteuerCent, e.solidaritaetszuschlagCent], [3003200, 87600, 105100, 0]);
  // Riester: 1.292 - 876 = 416 gespart, 175 Zulage
  assert.deepEqual([e.anlageAv?.guenstiger, e.anlageAv?.ersparnisCent, e.anlageAv?.zusaetzlichCent], ["abzug", 41600, 24100]);
  // Kirche in Nordrhein-Westfalen nach der Summe der Einkünfte, ohne Altersentlastung: Ada 24.000, Bo 13.204 und 17.294
  // 1.051 × 916 / (916 + 2.587) = 274,83 und 495 × 126 / (126 + 2.587) = 22,99. Davon 9 %: 24,73 - 2,07 = 22,66
  // Fest kostet das Kapital 1.000 + 55 + 90. 495 + 1.145 - 1.051 - 22,66 = 566,34
  assert.deepEqual([e.kapital?.besteuerung, e.kapital?.ersparnisCent, e.kirchensteuerKapital?.betragCent], ["tarif", 56634, 2266]);
  // Ohne Riester: 676 + 1.145 - 1.292 - 9 % × (1.292 × 916 / 3.503 - 676 × 126 / 2.713) = 501,42
  const ohne = ruhestand("24000,00", HAUS, false);
  assert.deepEqual([ohne.zuVersteuernCent, ohne.einkommensteuerCent, ohne.kapital?.ersparnisCent, ohne.kirchensteuerKapital?.betragCent], [3213200, 129200, 50142, 2758]);
  // Beide in der Kirche: 9 % × (1.051 - 495) = 50,04. 589 - 50,04 = 538,96
  const beide = ruhestand("24000,00", HAUS, true, riester(2026));
  assert.deepEqual([beide.kapital?.ersparnisCent, beide.kirchensteuerKapital?.betragCent], [53896, 5004]);
});

test("Altersentlastung und Kapitalerträge: Jeder Weg hat seinen eigenen Betrag, das kann die Günstigerprüfung drehen", () => {
  // Beide in der Kirche, 70.000: fest 83.204 - 240 - 1.272 = 81.692, Steuer 14.956. Tarif 87.294 - 1.140 - 1.272 = 84.882, Steuer 15.984
  // 14.956 + 1.145 - 15.984 - 9 % × 1.028 = 24,48. Mit nur 240 € Altersentlastung im Tarif wäre der feste Satz um 295,98 günstiger.
  const tarif = ruhestand("70000,00", {}, true);
  assert.deepEqual([tarif.altersentlastungCent, tarif.zuVersteuernCent, tarif.kapital?.besteuerung, tarif.kapital?.ersparnisCent], [114000, 8488200, "tarif", 2448]);
  // 78.000: 17.568 + 1.145 - 18.640 - 96,48 ist unter null. Der feste Satz gilt, und die Altersentlastung zählt nur die Praxis (§ 2 Abs. 5b EStG).
  const fest = ruhestand("78000,00", {}, true);
  assert.deepEqual([fest.altersentlastungCent, fest.zuVersteuernCent, fest.kapital?.besteuerung, fest.einkommensteuerCent, fest.kirchensteuerKapital?.betragCent], [24000, 8969200, "abgeltung", 1756800 + 100000, 9000]);
});

test("Altersentlastung, Kapitalerträge und Ausgleich für kleine Nebeneinkünfte: über 410 € zählt nur der Teil auf die Nebeneinkünfte", () => {
  // Pension seit 2015: 20.000 - 1.800 - 540 - 102 = 17.558. Kapital 5.000 - 1.000 = 4.000, im Tarif. Pauschbetrag 36
  const mit = (gewinn: string): Einkommensteuer => rechne(2026, { personen: [person({ geboren: "1950-06-15", anlagen: { ...mitBetrieb, lohn: true, kapital: true } })] },
    betrieb(2026, gewinn), lohn(2026, "20000,00", { versorgung: { betrag: "20000,00", bemessungsgrundlage: "20000,00", jahr: 2015 } }), kapital("Ada", {}, "5000,00"));
  const werte = (gewinn: string) => { const e = mit(gewinn); return [e.kapital?.besteuerung, e.altersentlastungCent, e.haerteausgleichCent, e.zuVersteuernCent, e.einkommensteuerCent]; };
  // 700: Entlastung 24 % von 4.700 = 1.128, davon auf die 700 € 168 (§ 70 EStDV). 700 - 168 = 532, 820 - 532 = 288. 22.258 - 1.128 - 36 - 288 = 20.806
  assert.deepEqual(werte("700,00"), ["tarif", 112800, 28800, 2080600, 177100]);
  // 1.200: höchstens 1.140, davon 288. 1.200 - 288 = 912, mehr als 820, also nichts. 22.758 - 1.140 - 36 = 21.582
  assert.deepEqual(werte("1200,00"), ["tarif", 114000, 0, 2158200, 196600]);
  // 400: Hier mindert nach dem Wortlaut der ganze Betrag (§ 46 Abs. 3 Satz 2 EStG), 24 % von 4.400 = 1.056. 21.958 - 1.056 - 36 = 20.866
  assert.deepEqual(werte("400,00"), ["tarif", 105600, 0, 2086600, 178600]);
});

test("Rente ohne Lohn: Kapitalerträge im Tarif machen keine Pflicht zur Erklärung", () => {
  const mit = (rentenbetrag: string): Einkommensteuer => rechne(2026, { personen: [person({ geboren: "1950-06-15", anlagen: { ...ANLAGEN, rente: true, kapital: true } })] }, JSON.stringify({
    ...JSON.parse(lies("anlage-r-2025.json")), jahr: 2026, name: "Ada", renten: [{ name: "Altersrente", art: "gesetzlich", beginn: "2015-07-01", rentenbetrag, anpassungsbetrag: "2000,00", vorhergehende: null }],
    vorsorge: { kranken: "0,00", pflege: "0,00", erstattet: "0,00", zuschuss: "0,00" },
  }), kapital("Ada", {}, "7000,00"));
  // 13.000 × 70 % + 2.000 - 102 = 10.998, unter 12.348. Mit 6.000 € Kapital und 1.140 € Altersentlastung wären es 15.858.
  const keine = mit("15000,00");
  assert.deepEqual([keine.kapital?.besteuerung, keine.gesamtbetragCent], ["tarif", 1585800]);
  assert.match(keine.hinweise[0] ?? "", /^Der Gesamtbetrag der Einkünfte ohne Kapitalerträge liegt mit 10\.998,00 € nicht über 12\.348,00 €.*keine Pflicht/);
  // 15.000 × 70 % + 2.000 - 102 = 12.398
  const pflicht = mit("17000,00");
  assert.equal(pflicht.kapital?.besteuerung, "tarif");
  assert.match(pflicht.hinweise[0] ?? "", /^Die Erklärung ist Pflicht: .* ohne Kapitalerträge liegt mit 12\.398,00 € über 12\.348,00 €/);
});

test("Altersentlastung, Kirchgeld und Aufteilung der Kirchensteuer", () => {
  // Kirchgeld ab 50.000 € zu versteuern: 59.094 - 1.140 - 1.200 - 72 - 6.750 = 49.932. Mit 100 € mehr sind es 50.032.
  const unter = ruhestand("41800,00", HAUS, false);
  assert.deepEqual([unter.zuVersteuernCent, unter.kapital?.besteuerung, unter.kapital?.ersparnisCent], [4993200, "tarif", 26411]);
  // 96 Kirchgeld statt 4.874 × 126 / (126 + 7.817) = 77,32, davon 9 % = 6,96: 89,04 mehr. 4.874 + 1.145 - 5.708 - 89,04 = 221,96. Ohne „kirche“ ist es mindestens so viel.
  const ueber = [ruhestand("41900,00", HAUS, false), ruhestand("41900,00", { ...HAUS, kirche: null }, false)];
  assert.deepEqual(ueber.map((e) => [e.zuVersteuernCent, e.kapital?.ersparnisCent, e.kapital?.ersparnisMindestens, e.kirchensteuerKapital?.betragCent]), [[5003200, 22196, undefined, 8904], [5003200, 22196, true, null]]);
  // 70.000: 81.692 und 84.882, dazwischen steigt das Kirchgeld um 120. 14.956 + 1.145 - 15.984 = 117 ist weniger, der feste Satz gilt. Ohne „kirche“ ist es offen.
  assert.equal(ruhestand("70000,00", {}, false).kapital?.besteuerung, "abgeltung");
  bricht(() => ruhestand("70000,00", { kirche: null }, false), /Günstigerprüfung.*eurer Kirchensteuer/);
  // Ada ist in der Kirche und hat das Kapital, Bo ist 76. Einkünfte 20.000 und 16.090, Bo 24 %, höchstens 1.140. Steuer 1.878 und 2.864
  const paar = (land: string): Einkommensteuer => rechne(2026, {
    veranlagung: "zusammen", personen: [person({ anlagen: MIT_KAPITAL, kirchensteuerpflichtig: true }), person({ name: "Bo", geboren: "1950-03-10", anlagen: { ...ANLAGEN, betrieb: "Bo (erfunden)" } })],
  }, betrieb(2026, "20000,00"), betrieb(2026, "16000,00", FREI, "Bo (erfunden)"), kapital("Ada", { veranlagung: "zusammen", kirchensteuer: { land, ganzesJahr: true } }, "6090,00"));
  // Nach der Summe der Einkünfte (Nordrhein-Westfalen, Sachsen): 87,01. 1.878 + 1.145 - 2.864 - 87,01 = 71,99
  for (const land of ["NW", "SN", "HE", "RP"]) assert.deepEqual([paar(land).kapital?.ersparnisCent, paar(land).kirchensteuerKapital?.betragCent], [7199, 8701], land);
  // Im Saarland zählt der Gesamtbetrag der Einkünfte, also nach der Altersentlastung: 88,76. 1.878 + 1.145 - 2.864 - 88,76 = 70,24
  assert.deepEqual([paar("SL").kapital?.ersparnisCent, paar("SL").kirchensteuerKapital?.betragCent], [7024, 8876]);
  // In Bremen ist offen, was zählt. Dann spart es mindestens 70,24.
  assert.deepEqual([paar("HB").kapital?.ersparnisCent, paar("HB").kapital?.ersparnisMindestens, paar("HB").kirchensteuerKapital?.betragCent], [7024, true, null]);
});

test("Zwei in Rente, eine Person in der Kirche, Kapitalerträge: Altersentlastung, Aufteilung und Kirchgeld passen zusammen", () => {
  const rente = (name: string, rentenbetrag: string): string => JSON.stringify({
    ...JSON.parse(lies("anlage-r-2025.json")), jahr: 2026, name, renten: [{ name: "Altersrente", art: "gesetzlich", beginn: "2015-07-01", rentenbetrag, anpassungsbetrag: "3000,00", vorhergehende: null }],
    vorsorge: { kranken: "0,00", pflege: "0,00", erstattet: "0,00", zuschuss: "0,00" },
  });
  // Beide 1950 geboren. Ada ist in der Kirche und hat die Kapitalerträge (4.090), Bo hat noch eine kleine Praxis.
  const paar = (adaRente: string, boRente: string, praxis: string, land: string): Einkommensteuer => rechne(2026, { veranlagung: "zusammen", personen: [
    person({ geboren: "1950-06-15", kirchensteuerpflichtig: true, kirche: { land, gemeinschaft: "evangelisch", ...VOLL }, anlagen: { ...ANLAGEN, rente: true, kapital: true } }),
    person({ name: "Bo", geboren: "1950-03-10", anlagen: { ...ANLAGEN, betrieb: "Bo (erfunden)", rente: true } }),
  ] }, rente("Ada", adaRente), rente("Bo", boRente), betrieb(2026, praxis, FREI, "Bo (erfunden)"), kapital("Ada", { veranlagung: "zusammen", kirchensteuer: { land, ganzesJahr: true } }, "6090,00"));
  const werte = (e: Einkommensteuer) => [e.zuVersteuernCent, e.altersentlastungCent, e.kapital?.besteuerung, e.kapital?.ersparnisCent, e.kirchensteuerKapital?.betragCent];

  // Ada: 20.000 × 70 % + 3.000 - 102 = 16.898, mit Kapital 20.988. Bo: 9.000 × 70 % + 3.000 - 102 = 9.198, mit Praxis 17.198
  // Altersentlastung: Bo 24 % von 8.000, höchstens 1.140. Ada 0 mit festem Satz, im Tarif 24 % von 4.090 = 982
  // Zu versteuern 34.096 - 1.140 - 72 = 32.884 und + 4.090 - 982 = 35.992. Steuer 1.452 und 2.164
  // Nach der Summe der Einkünfte: 2.164 × 1.816 / (1.816 + 894) = 1.450,11 und 1.452 × 826 / (826 + 894) = 697,30. 9 %: 130,51 - 62,76 = 67,75
  // 1.452 + 1.145 - 2.164 - 67,75 = 365,25
  const wenig = (land: string): Einkommensteuer => paar("23000,00", "12000,00", "8000,00", land);
  assert.deepEqual(werte(wenig("NW")), [3599200, 212200, "tarif", 36525, 6775]);
  // Saarland nach dem Gesamtbetrag: Ada 16.898 und 20.006, Bo 16.058. 2.164 × 1.572 / (1.572 + 645) = 1.534,42 und 1.452 × 826 / (826 + 645) = 815,32. 9 %: 138,10 - 73,38 = 64,72
  assert.deepEqual(werte(wenig("SL")), [3599200, 212200, "tarif", 36828, 6472]);
  // Bremen: eines von beiden
  assert.deepEqual([...werte(wenig("HB")), wenig("HB").kapital?.ersparnisMindestens], [3599200, 212200, "tarif", 36525, null, true]);

  // Kirchgeld ab 50.000 €, jeder Weg mit seiner eigenen Altersentlastung. Renten getauscht: Ada 9.198, Bo 16.898 und die Praxis
  const viel = (praxis: string): Einkommensteuer => paar("12000,00", "23000,00", praxis, "NW");
  // 22.000: fest 46.884, im Tarif 49.992, mit der kleinen Altersentlastung wären es 50.974. Kein Kirchgeld. 4.884 + 1.145 - 5.698 - 10,18 = 320,82
  assert.deepEqual(werte(viel("22000,00")), [4999200, 212200, "tarif", 32082, 1018]);
  // 22.100: fest 46.984, im Tarif 50.092, also 96 Kirchgeld. Ada hat ohne Kapital keine Steuer. 4.910 + 1.145 - 5.724 - 96 = 235
  assert.deepEqual(werte(viel("22100,00")), [5009200, 212200, "tarif", 23500, 9600]);
  // 25.200: fest 50.084, mit der großen Altersentlastung wären es 49.102. Im Tarif 53.192. Kirchgeld auf beiden Wegen: 5.722 + 1.145 - 6.554 = 313
  assert.deepEqual(werte(viel("25200,00")), [5319200, 212200, "tarif", 31300, 0]);
});

test("Kirche und Riester: Ein Weg, dessen Kirchensteuer offen ist, hält nur auf, wenn er zählt", () => {
  const unklar = /Günstigerprüfung.*eurer Kirchensteuer/;
  // Katholisch in Rheinland-Pfalz: Kirchgeld je nach Bistum
  const RP = { kirchensteuer: { land: "RP", ganzesJahr: true }, gemeinschaft: "katholisch" };
  // Ohne Abzug im Tarif 51.018 €, also Kirchgeld möglich: 4.896 + 902 + 49,61 + 81,18 - 5.870 = 58,79, minus 21,87 oder minus 96.
  bricht(() => fondspaar("10000,00", "37000,00", RP), unklar);
  // Mit Abzug 48.918, kein Kirchgeld: 4.354 + 902 + 49,61 + 81,18 - 5.316 = 70,79, minus 9 % × (5.316 + 175) × 271 / 6.547 = 20,46. Der Tarif gilt: 5.316 + 175 = 5.491. Erspart 5.870 - 5.316 = 554
  const e = fondspaar("10000,00", "37000,00", RP, {}, riester(2026));
  assert.deepEqual([e.anlageAv?.guenstiger, e.anlageAv?.ersparnisCent, e.kapital?.besteuerung, e.einkommensteuerCent, e.kirchensteuerKapital?.betragCent], ["abzug", 55400, "tarif", 549100, 2046]);
  assert.match(e.hinweise.join(), /steht fest\. Wie viel der Abzug genau spart/);
  // Mit bekannter Kirche: 20.000 und 26.000, ohne Abzug 50.018: 4.638 + 902 + 49,61 + 81,18 - 5.606 - 90,16 ist negativ. Mit Abzug 47.918 auch. Erspart 4.638 - 4.100 = 538
  assert.equal(fondspaar("20000,00", "26000,00").kapital?.besteuerung, "abgeltung");
  const klar = fondspaar("20000,00", "26000,00", KIRCHE, {}, riester(2026));
  assert.deepEqual([klar.anlageAv?.guenstiger, klar.anlageAv?.ersparnisCent, klar.kapital?.besteuerung, klar.einkommensteuerCent], ["abzug", 53800, "abgeltung", 517700]);
  // Umgekehrt: Der Weg mit Abzug ist offen, 6.726 + 1.032,79 - 7.750 = 8,79, minus 0 oder minus 60 Kirchgeld. Zählt er, bricht es ab.
  assert.equal(fondspaar("8000,00", "48000,00", RP).kapital?.besteuerung, "abgeltung");
  bricht(() => fondspaar("8000,00", "48000,00", RP, {}, riester(2026)), unklar);
  // Mit zwei Kindern ist die Zulage von 775 € besser als 574 € Ersparnis (7.300 - 6.726), dann zählt er nicht.
  const kinder = ["Lea", "Tim"].map((name) => kind({ name }));
  const zulage = fondspaar("8000,00", "48000,00", { kirchensteuer: inLand("SL"), gemeinschaft: "andere" }, { kinder }, riester(2026, "1345,00", "Bo", "53000,00", kinder));
  assert.deepEqual([zulage.anlageAv?.guenstiger, zulage.anlageAv?.ersparnisCent, zulage.kapital?.besteuerung], ["zulage", 57400, "abgeltung"]);
});

test("Kirche, Kinder und Riester: Liegt es an der offenen Kirchensteuer, nennt der Abbruch sie und nicht die Kinderfreibeträge", () => {
  // Nur Bo ist in der Kirche, das Land ist unbekannt. Mit festem Satz liegt das Einkommen bei 19.000 €, im Tarif bei 114.000 €. Dort wechseln Kinder zwischen Kindergeld und Freibetrag, aber nur auf einem Weg, der vielleicht nicht eintritt.
  const kinder = ["Lea", "Tim", "Mia"].map((name) => kind({ name }));
  const paar = (): Einkommensteuer => rechne(2026, {
    veranlagung: "zusammen", kinder, personen: [person({ anlagen: MIT_KAPITAL }), person({ name: "Bo", kirchensteuerpflichtig: true, anlagen: { ...ANLAGEN, betrieb: "Bo (erfunden)" } })],
  }, betrieb(2026, "8000,00"), betrieb(2026, "11000,00", FREI, "Bo (erfunden)"), kapital("Ada", { veranlagung: "zusammen" }, "97000,00"), riester(2026, "1925,00", "Bo", "53000,00", kinder));
  bricht(paar, /^Günstigerprüfung: Nur eine Person ist in der Kirche/);
});

test("Riester: Der Abzug entfällt auch wegen der Gewerbesteuer allein (§ 35 EStG)", () => {
  // Paar 2025: 26.186 - 72 = 26.114, Steuer 286. Mit 1.561 + 175 = 1.736 weniger: 24.378, Steuer 26. Nach Tarif 260 gespart, mehr als 175.
  // Gewerbesteuer 112 € wird angerechnet: 286 - 112 = 174. Mit Abzug 0 + 175 = 175. Der Abzug entfällt wegen 1 €.
  const e = rechne(2025, { veranlagung: "zusammen", personen: [person({ anlagen: mitBetrieb, gewerbesteuer: { messbetrag: "56,00", zuZahlen: "112,00" } }), person({ name: "Bo" })] }, betrieb(2025, "26186,00", GEWERBE), riester(2025, "1561,00", "Bo", "30000,00"));
  assert.deepEqual([e.tariflicheSteuerCent, e.ermaessigungGewerbesteuerCent, e.einkommensteuerCent], [28600, 11200, 17400]);
  assert.deepEqual([e.anlageAv?.guenstiger, e.anlageAv?.ersparnisCent, e.anlageAv?.ermaessigungEntscheidet], ["zulage", 17400, true]);
  assert.match(e.hinweise.join(), /eigener Schluss/);
});

test("Kirchensteuer: Beide Dateien müssen dasselbe sagen", () => {
  const mitKirche = kapital("Ada", KIRCHE);
  bricht(() => kirchlich("20000,00", kapital("Ada")), /„kirchensteuerpflichtig“ ist true.*anderer Steuersatz/);
  bricht(() => kirchlich("20000,00", mitKirche, { kirchensteuerpflichtig: false }), /Was stimmt/);
  const mitLohn = (kirchensteuerpflichtig: boolean, kap: string) => rechne(2026, { personen: [person({ anlagen: { ...MIT_LOHN, kapital: true }, kirchensteuerpflichtig })] }, lohn(2026, "40000,00", { kirchensteuer: "0,01" }), kap);
  bricht(() => mitLohn(false, kapital("Ada")), /Vom Lohn wurde Kirchensteuer einbehalten.*anderer Steuersatz/);
  assert.equal(mitLohn(true, mitKirche).kirchensteuerKapital?.satz, 9);
});

test("Hat die Bank keine Kirchensteuer einbehalten, ist die Erklärung Pflicht", () => {
  const mit = (kest: string, soli: string, kirche: string) => rechne(2026, { personen: [person({ anlagen: { ...MIT_LOHN, kapital: true }, kirchensteuerpflichtig: true })] }, lohn(2026, "60000,00"), kapital("Ada", { ...KIRCHE, ...BANK(kest, soli, kirche) }, null));
  const gesperrt = mit("1022,50", "56,23", "0,00");
  assert.deepEqual([gesperrt.freiwilligBis, gesperrt.pflichtgruende.length], [null, 1]);
  assert.match(gesperrt.hinweise[0] ?? "", /keine Kirchensteuer einbehalten/);
  assert.equal(mit("1000,00", "55,00", "90,00").freiwilligBis, "2030-12-31");
});

test("Widersprüche zwischen den Dateien einer Person brechen ab", () => {
  const mitTagen = JSON.stringify({ ...JSON.parse(lohn(2025, "40000,00")), homeoffice: { tageOhneBetrieb: 200, tageOhneAnderenArbeitsplatz: 0 } });
  const eigener = (tage: number) => datei(2025, { ...FREI, name: "Test (erfunden)" }, [einnahme("steuerfrei-ohne-vorsteuer", "2025-05-05", { netto: "9000,00" }), ...(tage > 0 ? [{ id: "H1", art: "homeoffice", text: "Homeoffice", tage }] : [])]);
  const beide = { personen: [person({ anlagen: { ...mitBetrieb, lohn: true } })] };
  bricht(() => rechne(2025, beide, mitTagen, eigener(200)), /Tagespauschale.*alle Tätigkeiten zusammen.*200 Tage.*tageAndereTaetigkeit/);
  assert.ok(rechne(2025, beide, mitTagen, eigener(0)));
  assert.ok(rechne(2025, beide, lohn(2025, "40000,00"), eigener(200)));
  // Bei zwei Personen hat jede ihren eigenen Höchstbetrag.
  assert.ok(rechne(2025, { veranlagung: "zusammen", personen: [person({ anlagen: MIT_LOHN }), person({ name: "Bo", anlagen: mitBetrieb })] }, mitTagen, eigener(200)));

  const grad = (g: number, merkzeichen = "nein") => angestellt(2025, "40000,00", { behinderung: { grad: g, merkzeichen, hilflosOderBlind: false } });
  for (const [g, m] of [[70, "nein"], [80, "nein"], [50, "G"], [60, "aG"]] as const) bricht(() => grad(g, m), /Grad der Behinderung von \d+.*tatsächlichen Kosten/);
  assert.ok(grad(60));
  assert.ok(grad(40, "G"));
});

test("Homeoffice und Arbeitszimmer in Betrieb und Lohn: ein Höchstbetrag, nichts doppelt", () => {
  const mitLohn = (homeoffice: Felder): string => JSON.stringify({ ...JSON.parse(lohn(2025, "40000,00")), homeoffice: { tageOhneBetrieb: 0, tageOhneAnderenArbeitsplatz: 0, ...homeoffice } });
  const einkuenfte = [einnahme("steuerfrei-ohne-vorsteuer", "2025-05-05", { netto: "9000,00" })];
  const firma = { ...FREI, name: "Test (erfunden)" };
  const tage = (n: number) => datei(2025, firma, [...einkuenfte, { id: "H1", art: "homeoffice", text: "Homeoffice", tage: n }]);
  const zimmer = (von: string) => JSON.stringify({ ...JSON.parse(datei(2025, firma, einkuenfte)), arbeitszimmer: {
    abzug: "jahrespauschale", auchAndereTaetigkeit: false, ausschluss: { auchPrivat: false, mittelpunktWoanders: false, keinBuero: false, zweitwohnung: false, ersatz: false },
    raeume: [{ id: "zimmer", text: "Zimmer", von, bis: null, wohnen: "miete" }],
  } });
  const est = (n: Felder, b: string) => rechne(2025, { personen: [person({ anlagen: { ...mitBetrieb, lohn: true } })] }, mitLohn(n), b);
  const ohne = est({}, datei(2025, firma, einkuenfte)).summeEinkuenfteCent;
  // Betrieb 150 × 6 = 900. Lohn nur noch 360, weniger als der Pauschbetrag von 1.230: Es wirkt allein der Betrieb.
  assert.equal(est({ tageOhneBetrieb: 100, tageAndereTaetigkeit: 150 }, tage(150)).summeEinkuenfteCent, ohne - 90000);
  bricht(() => est({ tageOhneBetrieb: 100, tageAndereTaetigkeit: 149 }, tage(150)), /stehen 150 Tage.*dort steht 149/);
  bricht(() => est({ tageAndereTaetigkeit: 20 }, datei(2025, firma, einkuenfte)), /keine Tage im Homeoffice/);
  // Jahrespauschale ab 15. Juni: 7 × 105 = 735
  assert.equal(est({}, zimmer("2025-06-15")).summeEinkuenfteCent, ohne - 73500);
  bricht(() => est({ tageOhneBetrieb: 50 }, zimmer("2025-06-15")), /„zeitraum“ ohne Arbeitszimmer/);
  assert.ok(est({ tageOhneBetrieb: 50, zeitraum: { von: "2025-01-01", bis: "2025-05-31" } }, zimmer("2025-06-15")));
  bricht(() => est({ tageOhneBetrieb: 50, zeitraum: { von: "2025-01-01", bis: "2025-06-01" } }, zimmer("2025-06-15")), /überschneidet sich mit dem Arbeitszimmer.*01\.06\.2025/);
  // Zimmer ab April: Januar bis März haben 90 Tage für Betrieb und Anstellung zusammen
  const ersteDrei = { von: "2025-01-01", bis: "2025-03-31" };
  const beides = (n: number) => est({ tageOhneBetrieb: n, tageAndereTaetigkeit: 60, zeitraum: ersteDrei },
    JSON.stringify({ ...JSON.parse(zimmer("2025-04-01")), buchungen: [...JSON.parse(zimmer("2025-04-01")).buchungen, { id: "H1", art: "homeoffice", text: "Homeoffice", tage: 60, zeitraum: ersteDrei }] }));
  // 9 × 105 + 60 × 6 = 1.305
  assert.equal(beides(30).summeEinkuenfteCent, ohne - 130500);
  bricht(() => beides(31), /zusammen 91 Tage im Homeoffice, möglich sind neben dem Arbeitszimmer nur 90/);
  // Beide nur im Januar: 31 Tage, auch wenn bis März noch Platz wäre
  bricht(() => est({ tageOhneBetrieb: 20, tageAndereTaetigkeit: 20, zeitraum: { von: "2025-01-01", bis: "2025-01-31" } },
    JSON.stringify({ ...JSON.parse(zimmer("2025-04-01")), buchungen: [...JSON.parse(zimmer("2025-04-01")).buchungen, { id: "H1", art: "homeoffice", text: "Homeoffice", tage: 20, zeitraum: { von: "2025-01-01", bis: "2025-01-31" } }] })), /zusammen 40 Tage.*nur 31/);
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

/** Abschnitt für Parteien und Wählervereinigungen */
const partei = (parteien: string, waehlervereinigungen = "0,00", rest: Felder = {}): Felder => ({ parteispenden: { parteien, waehlervereinigungen, nachweise: true, ausgeschlosseneParteien: false, ...rest } });
const alsErmaessigung = (e: Einkommensteuer): number[] => [e.ermaessigungParteispendenCent, e.parteispenden?.sonderausgabenCent ?? -1, e.parteispenden?.ohneWirkungCent ?? -1];

test("Parteispende: 50 € senken die Steuer um 25 €, aufgerundet auf volle Euro", () => {
  // 30.036 - 36 = 30.000: 4.217
  const ohne = est(2026, "30036,00");
  const mit = est(2026, "30036,00", {}, partei("50,00"));
  assert.deepEqual([ohne.einkommensteuerCent, mit.einkommensteuerCent, mit.zuVersteuernCent], [421700, 419200, 3000000]);
  assert.equal(ohne.parteispenden, null);
  // 50,01 → 51, die Hälfte 25,50 → 26
  assert.deepEqual(alsErmaessigung(est(2026, "30036,00", {}, partei("50,01"))), [2600, 0, 0]);
  assert.match(mit.hinweise.join(), /§ 50 Abs\. 8 EStDV/);
  assert.match(mit.hinweise.join(), /keine Betriebsausgaben/);
  assert.equal(est(2026, "30036,00", {}, { parteispenden: null }).parteispenden, null);
});

test("Parteispende: Höchstbeträge je Jahr, allein und als Paar, auf den Euro genau", () => {
  const faelle: [number, boolean, string, number, number, number][] = [
    // Jahr, Paar, gezahlt, Ermäßigung, Sonderausgabe, ohne Wirkung
    [2025, false, "1648,00", 824, 0, 0], [2025, false, "1650,00", 825, 0, 0], [2025, false, "1651,00", 825, 1, 0], [2025, false, "3300,00", 825, 1650, 0], [2025, false, "3301,00", 825, 1650, 1],
    [2025, true, "3300,00", 1650, 0, 0], [2025, true, "3301,00", 1650, 1, 0], [2025, true, "6600,00", 1650, 3300, 0], [2025, true, "6601,00", 1650, 3300, 1],
    [2026, false, "3300,00", 1650, 0, 0], [2026, false, "3301,00", 1650, 1, 0], [2026, false, "6600,00", 1650, 3300, 0], [2026, false, "6601,00", 1650, 3300, 1],
    [2026, true, "6600,00", 3300, 0, 0], [2026, true, "6601,00", 3300, 1, 0], [2026, true, "13200,00", 3300, 6600, 0], [2026, true, "13201,00", 3300, 6600, 1],
  ];
  for (const [jahr, paar, betrag, ...soll] of faelle) {
    const e = rechne(jahr, { ...(paar ? PAAR : { personen: [person({ anlagen: mitBetrieb })] }), ...partei(betrag) }, betrieb(jahr, "100000,00"));
    assert.deepEqual(alsErmaessigung(e), soll.map((x) => x * 100), `${jahr} ${paar ? "Paar" : "allein"} ${betrag}`);
  }
});

test("Parteien und Wählervereinigungen haben je einen eigenen Höchstbetrag, Sonderausgabe nur bei Parteien", () => {
  // Parteien 3.000: 825, darüber 1.350. Wählervereinigung 2.000: 825, darüber 350 ohne Wirkung
  const e = est(2025, "60000,00", {}, partei("3000,00", "2000,00"));
  assert.deepEqual(alsErmaessigung(e), [165000, 135000, 35000]);
  // 60.000 - 1.350 = 58.650, der Pauschbetrag von 36 entfällt. z = 4,1207: (176,64 × 4,1207 + 2.397) × 4,1207 + 1.015,13 = 13.891,8
  assert.deepEqual([e.zuVersteuernCent, e.tariflicheSteuerCent, e.einkommensteuerCent], [5865000, 1389100, 1224100]);
  assert.match(e.hinweise.join(), /350,00 €.*nicht in andere Jahre/);
  assert.match(e.hinweise.join(), /immer ihre Bestätigung/);
  // 20 € über der Grenze sind weniger als der Pauschbetrag
  const klein = est(2025, "60000,00", {}, partei("1670,00"));
  assert.deepEqual([klein.uebrigeSonderausgaben.parteispendenCent, klein.uebrigeSonderausgaben.pauschbetrag, klein.zuVersteuernCent], [2000, true, 5996400]);
  // Die 20 % für andere Spenden bleiben davon frei: 2.000 + 1.650 von 10.000 mehr
  assert.deepEqual(est(2025, "60000,00", {}, { spenden: "12000,00", ...partei("3300,00") }).uebrigeSonderausgaben.abziehbarCent, 1365000);
});

test("Parteispende: nach der Gewerbesteuer, vor der Hilfe im Haushalt", () => {
  // Gewinn 30.036, Versorgungswerk 12.000: 18.000, z = 0,0557: 1.149. Messbetrag 5.500 × 3,5 % = 192, mal vier 768. Übrig 381
  // Partei 400: 200. Handwerker 20 % von 1.000 = 200, es bleiben 181
  const e = est(2025, "30036,00", { altersvorsorge: { ...VORSORGE, versorgungswerk: "12000,00" }, gewerbesteuer: { hebesatz: 400, hinzurechnungenOderKuerzungen: false } }, { haushalt: { minijob: "0,00", dienste: "0,00", handwerker: "1000,00" }, ...partei("400,00") }, GEWERBE);
  assert.deepEqual([e.tariflicheSteuerCent, e.ermaessigungGewerbesteuerCent, e.ermaessigungParteispendenCent, e.ermaessigungHaushaltCent, e.einkommensteuerCent], [114900, 76800, 20000, 18100, 0]);
  // Ausländische Steuer zuerst, sie ändert sich nicht
  const ausland = (rest: Felder) => berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify({ ...JSON.parse(lies("ausland-einkommensteuer-2025.json")), ...rest })), ["maklerin-2025.json", "ausland-vermietungen-2025.json", "ausland-2025.json"].map(lies), HEUTE);
  const [a, b] = [ausland({}), ausland(partei("50,00"))];
  assert.ok(a.auslaendischeSteuerCent > 0);
  assert.deepEqual([b.auslaendischeSteuerCent, b.ermaessigungGewerbesteuerCent, b.einkommensteuerCent], [a.auslaendischeSteuerCent, a.ermaessigungGewerbesteuerCent, a.einkommensteuerCent - 2500]);
});

test("Parteispende senkt Soli und Kirchensteuer, aber nicht die feste Steuer auf Kapitalerträge", () => {
  // 75.000: 20.364, 11,9 % von 14 = 1,66. Mit 14 € Ermäßigung genau die Freigrenze 20.350
  assert.deepEqual([est(2026, "75036,00"), est(2026, "75036,00", {}, partei("28,00"))].map((e) => e.solidaritaetszuschlagCent), [166, 0]);
  // 14.219 - 25, dazu unverändert 1.000 + 55 + 90
  const fest = kirchlich("60000,00", kapital("Ada", KIRCHE), {}, partei("50,00"));
  assert.deepEqual([fest.kapital?.steuerCent, fest.abschluss.summeCent], [100000, 1419400 + 114500]);
});

test("§ 34g EStG mindert auch die Basis der Kirchensteuer auf Kapitalerträge im normalen Tarif", () => {
  // Steuer ohne Kapitalerträge 256, mit ihnen 1.091. Wählervereinigung 600: 300 Ermäßigung
  const e = kirchlich("14036,00", kapital("Ada", { ...KIRCHE, ...BANK("1000,00", "55,00", "90,00") }, null), {}, partei("0,00", "600,00"));
  assert.deepEqual([e.kapital?.besteuerung, e.einkommensteuerCent], ["tarif", 79100]);
  // Basis ohne 0, mit 791: 9 % = 71,19. Ohne § 34g in der Basis wären es 9 % × 835 = 75,15
  assert.deepEqual(e.kirchensteuerKapital, { satz: 9, betragCent: 7119, einbehaltenCent: 9000, restCent: -1881 });
  assert.equal(e.abschluss.summeCent, 79100 - 100000 - 5500 - 1881);
});

test("Parteispende kann die Günstigerprüfung für Kapitalerträge drehen", () => {
  // 22.964: 2.319, mit Kapitalerträgen 27.054: 3.401. Dazu 1.082, mehr als 1.022 + 56,21
  const handwerker = { haushalt: { minijob: "0,00", dienste: "0,00", handwerker: "6000,00" } };
  const ohne = kirchlich("23000,00", kapital("Ada"), { kirchensteuerpflichtig: false }, handwerker);
  assert.deepEqual([ohne.kapital?.besteuerung, ohne.einkommensteuerCent], ["abgeltung", 231900 - 120000 + 102200]);
  // Wählervereinigung 1.650: Mit festem Satz bleiben nur 669 für Handwerker, im Tarif alle 1.200: 3.401 - 1.650 - 1.200 = 551
  const mit = kirchlich("23000,00", kapital("Ada"), { kirchensteuerpflichtig: false }, { ...handwerker, ...partei("0,00", "3300,00") });
  assert.deepEqual([mit.kapital?.besteuerung, mit.einkommensteuerCent], ["tarif", 55100]);
});

test("Parteispende mit Kindern: nach dem Freibetrag, das Kindergeld kommt danach dazu", () => {
  // 58.112 - 1.650 + 3.060. Soli: 11,9 % von 56.462 - 39.900 = 1.970,87
  const e = rechne(2025, { ...PAAR, kinder: [kind()], ...partei("3300,00") }, betrieb(2025, "200000,00"));
  assert.deepEqual([e.kinder[0]?.freibetragBesser, e.einkommensteuerCent, e.solidaritaetszuschlagCent], [true, 5952200, 197087]);
});

test("Parteispende: Die Steuer reicht nicht für die Ermäßigung", () => {
  // 14.000: 256. Ermäßigung 500, also verfallen 244. Ob der Rest Sonderausgabe wäre, ändert an null nichts.
  const e = est(2026, "14036,00", {}, partei("1000,00"));
  assert.deepEqual([e.ermaessigungParteispendenCent, e.einkommensteuerCent], [25600, 0]);
  assert.match(e.hinweise.join(), /244,00 € verfallen/);
  assert.equal(est(2026, "14036,00", {}, partei("512,00")).einkommensteuerCent, 0);
  assert.doesNotMatch(est(2026, "14036,00", {}, partei("512,00")).hinweise.join(), /verfallen/);
});

test("Parteispende: Abbruch, wenn offen ist, ob der Rest als Sonderausgabe zählt, und das Ergebnis davon abhängt", () => {
  // Ohne Kapitalerträge brauchen Gewerbesteuer und Ermäßigung die Steuer auf. In der Basis der Kirchensteuer auf Kapitalerträge zählt § 35 EStG aber nicht, dort wirkt jeder Euro Sonderausgabe.
  const p = { altersvorsorge: { ...VORSORGE, versorgungswerk: "12000,00" }, gewerbesteuer: { hebesatz: 400, hinzurechnungenOderKuerzungen: false } };
  const mit = (rest: Felder) => () => kirchlich("28000,00", kapital("Ada", KIRCHE), p, rest, GEWERBE);
  bricht(mit(partei("1000,00")), /Steuer ist zu niedrig für die ganze Ermäßigung.*wird nicht unterstützt/);
  // Für Wählervereinigungen gibt es keine Sonderausgabe, also auch keine offene Frage
  assert.equal(mit(partei("0,00", "1000,00"))().ermaessigungParteispendenCent, 50000);
});

test("Parteispenden: Nachweis, ausgeschlossene Partei, unbekannte Felder, Zeilen", () => {
  const mit = (rest: Felder, betrag = "50,00") => () => est(2025, "30036,00", {}, partei(betrag, "20,00", rest));
  bricht(mit({ nachweise: false }), /Ohne Bestätigung oder Beleg/);
  bricht(mit({ ausgeschlosseneParteien: true }), /staatlichen Finanzierung ausgeschlossen/);
  bricht(mit({ nachweise: undefined }), /nachweise/);
  bricht(mit({ stiftung: "1,00" }), /stiftung/);
  bricht(mit({}, "-50,00"), /parteien/);
  bricht(() => est(2025, "30036,00", {}, { ausschluss: { ...AUSSCHLUSS, parteispenden: true } }), /Abschnitt „parteispenden“/);
  const zeilen = (jahr: number) => est(jahr, "60000,00", {}, partei("9000,00", "20,00")).eintragungen.filter((x) => /Parteien|Wählervereinigungen/.test(x.text)).map((x) => [x.zeile, x.kennzahl, x.eingabe]);
  // Immer der volle Betrag
  assert.deepEqual(zeilen(2025), [[7, "127", "9000"], [8, "129", "20"]]);
  assert.deepEqual(zeilen(2026), [[null, null, "9000"], [null, null, "20"]]);
});

test("Untervermietung steht bei der Anlage V-Sonstige, nicht bei der Anlage V", () => {
  const [zimmer, wohnung] = ["zimmer-untermiete-2025.json", "vermietung-2025.json"].map((d) => JSON.parse(lies(d)) as { objekt: string });
  const mit = (...objekte: { objekt: string }[]) => rechne(2025, { personen: [person({ anlagen: { ...ANLAGEN, vermietung: objekte.map((o) => o.objekt) } })] }, ...objekte.map((o) => JSON.stringify(o)));
  const text = (e: Einkommensteuer): string => [...e.rechenweg, ...e.hinweise].join("\n");
  assert.ok(zimmer && wohnung);
  const e = mit(zimmer);
  assert.equal(e.personen[0]?.vermietungCent, 41400);
  assert.match(text(e), /Vermietung 414,00 € \(Anlage V-Sonstige\)/);
  assert.match(text(e), /V, V-Sonstige und SO/);
  assert.match(text(mit(zimmer, wohnung)), /\(Anlage V und Anlage V-Sonstige\)/);
  assert.doesNotMatch(text(mit(wohnung)), /V-Sonstige/);
  // Ein Paar im selben Mietvertrag: 414 € je zur Hälfte
  const { format: _f, jahr: _j, ...objekt } = zimmer as Felder;
  const paar = JSON.stringify({
    format: "steuern-vermietungen/1", jahr: 2025, personen: ["Ada", "Ben"], paar: Object.fromEntries(Object.keys(PAAR_AUSSCHLUESSE).map((k) => [k, false])), darlehen: [],
    objekte: [{ ...objekt, eigentuemer: ["Ada", "Ben"].map((name) => ({ name, anteil: "1/2" })), vorjahr: null }],
  });
  const anlagen = { ...ANLAGEN, vermietung: [zimmer.objekt] };
  const z = rechne(2025, { veranlagung: "zusammen", personen: [person({ anlagen }), person({ name: "Ben", anlagen })] }, paar);
  assert.deepEqual(z.personen.map((p) => [p.vermietungCent, p.vermietungFormulare]), [[20700, ["Anlage V-Sonstige"]], [20700, ["Anlage V-Sonstige"]]]);
});

const vortrag = (name: string, festgestellt: string, bescheidVom: string | null = "2025-06-02"): Felder => ({ name, festgestellt, bescheidVom });
const verlustabzug = (vortraege: Felder[], ruecktrag: Felder | null = null): Felder => ({ verlustabzug: { vortrag: vortraege, ruecktrag } });

test("Verlustvortrag: voll bis 1 Mio. €, darüber 70 %, vor den Sonderausgaben", () => {
  // 50.000 - 20.000 - 36 Pauschbetrag = 29.964. z = 1,2521: (176,64 z + 2.397) z + 1.015,13 = 4.293,34
  const e = est(2025, "50000,00", {}, verlustabzug([vortrag("Ada", "20000,00")]));
  assert.deepEqual([e.verluste?.vortragAbzugCent, e.zuVersteuernCent, e.tariflicheSteuerCent], [2000000, 2996400, 429300]);
  assert.equal(e.verluste?.personen[0]?.vortragJahresendeCent, 0);
  assert.ok(e.hinweise.some((h) => h.includes("§ 56 Satz 2 EStDV")));
  assert.ok(e.eintragungen.some((x) => x.formular === "Anlage Sonstiges" && x.zeile === 17));
  const mit = (gewinn: string) => est(2025, gewinn, {}, verlustabzug([vortrag("Ada", "2000000,00")])).verluste;
  assert.equal(mit("1000000,00")?.vortragAbzugCent, 100000000);
  // 1.000.000 + 70 % von 500.000, übrig 650.000
  assert.deepEqual([mit("1500000,00")?.vortragAbzugCent, mit("1500000,00")?.personen[0]?.vortragJahresendeCent], [135000000, 65000000]);
});

test("Paar: amtliches Beispiel in H 10d EStH", () => {
  const e = rechne(2025, {
    veranlagung: "zusammen", personen: [person({ anlagen: { ...ANLAGEN, betrieb: "A" } }), person({ name: "Ben", anlagen: { ...ANLAGEN, betrieb: "B" } })],
    ...verlustabzug([vortrag("Ada", "6000000,00"), vortrag("Ben", "2000000,00")]),
  }, betrieb(2025, "2400000,00", FREI, "A"), betrieb(2025, "900000,00", FREI, "B"));
  // 2.000.000 + 70 % von 1.300.000 = 2.910.000, geteilt 6 zu 2
  assert.equal(e.verluste?.vortragAbzugCent, 291000000);
  assert.deepEqual(e.verluste?.personen.map((p) => [p.abgezogenCent, p.vortragJahresendeCent]), [[218250000, 381750000], [72750000, 127250000]]);
});

test("Verlustjahr: Steuer 0, der Verlust geht ohne Abzug von Sonderausgaben weiter", () => {
  const e = est(2025, "-8000,00", {}, { spenden: "0,00", ...verlustabzug([vortrag("Ada", "500,00")]) });
  assert.deepEqual([e.verluste?.neuerVerlustCent, e.zuVersteuernCent, e.einkommensteuerCent, e.verluste?.personen[0]?.vortragJahresendeCent], [800000, 0, 0, 850000]);
  assert.ok(e.hinweise.some((h) => h.includes("Anlage Sonstiges 2025, Zeile 18, Kennzahl 802")));
});

test("Verlustvortrag macht die Erklärung auch nur mit Lohn zur Pflicht", () => {
  const ohne = angestellt(2025, "40000,00");
  assert.equal(ohne.freiwilligBis, "2029-12-31");
  assert.ok(ohne.hinweise.some((h) => h.includes("Bescheid zum 31.12.2024 einen Verlustvortrag fest, trag ihn")));
  const mit = angestellt(2025, "40000,00", {}, verlustabzug([vortrag("Ada", "8000,00")]));
  assert.equal(mit.freiwilligBis, null);
  assert.deepEqual(mit.pflichtgruende, ["ein festgestellter Verlustvortrag zum 31.12.2024 (§ 56 Satz 2 EStDV)"]);
  assert.equal(mit.hinweise.filter((h) => h.includes("§ 56 Satz 2 EStDV")).length, 1);
  assert.ok(!mit.hinweise.some((h) => h.includes("zeigt nichts eine Pflicht") || h.includes("trag ihn unter")));
});

test("Spenden, für die nach dem Verlust kein Platz ist, gehen in spätere Jahre", () => {
  const spenden = (gewinn: string, v: string, betrag = "300,00") => {
    const e = est(2025, gewinn, {}, { spenden: betrag, ...verlustabzug([vortrag("Ada", v)]) });
    return [e.uebrigeSonderausgaben.spendenCent, e.uebrigeSonderausgaben.spendenVortragCent, e.hinweise.filter((h) => h.includes("§ 10b Abs. 1 Satz 9")).length, e.einkommensteuerCent];
  };
  assert.deepEqual(spenden("50000,00", "500000,00"), [0, 30000, 1, 0]);
  // 50.000 - 49.800 - 36 Pauschbetrag lassen Platz für 164
  assert.deepEqual(spenden("50000,00", "49800,00"), [16400, 13600, 1, 0]);
  assert.deepEqual(spenden("50000,00", "49664,00"), [30000, 0, 0, 0]);
  // Im Verlustjahr zählt nichts davon
  assert.deepEqual(spenden("-8000,00", "500,00"), [0, 30000, 1, 0]);
  // Ohne Verlust gilt die Grenze von 20 % weiter
  bricht(() => est(2025, "50000,00", {}, { spenden: "10000,01" }), /über 20 %/);
});

test("Verlustrücktrag aus einem späteren Jahr", () => {
  // 50.000 - 20.000 wie beim Vortrag
  const e = est(2025, "50000,00", {}, verlustabzug([], { betrag: "20000,00", ausJahr: 2027 }));
  assert.deepEqual([e.verluste?.ruecktragAbzugCent, e.tariflicheSteuerCent], [2000000, 429300]);
  const ab = (gewinn: string, betrag: string, v: Felder[] = [], ausJahr = 2026) => () => est(2025, gewinn, {}, verlustabzug(v, { betrag, ausJahr }));
  bricht(ab("50000,00", "50000,01"), /mehr, als 2025 abgezogen werden kann/);
  bricht(ab("2000000,00", "1000000,01"), /Höchstens 1\.000\.000,00/);
  bricht(ab("50000,00", "20000,00", [], 2028), /ausJahr/);
  // Beide passen genau, ein Cent mehr nicht
  assert.equal(ab("50000,00", "20000,00", [vortrag("Ada", "30000,00")])().zuVersteuernCent, 0);
  bricht(ab("50000,00", "20000,00", [vortrag("Ada", "30000,01")]), /zusammen nicht Platz/);
});

test("Verlust ohne Bescheid bleibt offen, mit Kapitalerträgen bricht er ab", () => {
  const offen = (vom: string | null) => est(2025, "50000,00", {}, verlustabzug([vortrag("Ada", "100,00", vom)])).offen.filter((o) => o.includes("Verlustvortrag"));
  assert.equal(offen(null).length, 1);
  assert.equal(offen("2025-01-01").length, 0);
  bricht(() => offen("2024-12-31"), /kann nicht den Verlust zum 31\.12\.2024 feststellen/);
  bricht(() => rechne(2026, { personen: [person({ name: "Kim Beispiel (erfunden)", anlagen: { ...mitBetrieb, kapital: true } })], ...verlustabzug([vortrag("Kim Beispiel (erfunden)", "100,00", "2026-05-05")]) }, betrieb(2026, "60000,00"), lies("anlage-kap-2026.json")), /Verlust/);
  bricht(() => est(2025, "50000,00", {}, verlustabzug([vortrag("Adda", "100,00")])), /Adda/);
});
