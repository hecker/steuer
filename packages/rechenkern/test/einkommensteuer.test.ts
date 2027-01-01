import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  EST_AUSSCHLUESSE, type Einkommensteuer, berechneEinkommensteuer, leseBuchhaltung, leseEinkommensteuer, solidaritaetszuschlag, tariflicheEinkommensteuer,
} from "../src/index.ts";
import { KLEIN, ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const FREI: Felder = { ...KLEIN, rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "befreit" };
const GEWERBE: Felder = { ...FREI, rechtsform: "einzelunternehmen" };
const AUSSCHLUSS = Object.fromEntries(Object.keys(EST_AUSSCHLUESSE).map((k) => [k, false]));

const angaben = (jahr: number, rest: Felder = {}): string => JSON.stringify({
  format: "steuern-einkommensteuer/1", jahr, ausschluss: AUSSCHLUSS, kirchensteuerpflichtig: false,
  altersvorsorge: { gesetzlicheRente: "0,00", versorgungswerk: "0,00", basisrente: "0,00" },
  krankenversicherung: { art: "privat", beitraege: "0,00", erstattet: "0,00", wahlleistungen: "0,00" },
  pflegeversicherung: { beitraege: "0,00", erstattet: "0,00" },
  krankheitskostenAnspruch: false,
  weitereVorsorge: { arbeitslosigkeit: "0,00", erwerbsunfaehigkeit: "0,00", unfallHaftpflichtRisikoleben: "0,00" },
  spenden: "0,00", kirchensteuer: { gezahlt: "0,00", erstattet: "0,00" }, gewerbesteuer: null,
  vorauszahlungen: { einkommensteuer: "0,00", solidaritaetszuschlag: "0,00" },
  ...rest,
});
const est = (jahr: number, gewinn: string, rest: Felder = {}, firma = FREI): Einkommensteuer => {
  const tag = `${jahr}-05-05`;
  const buchung = gewinn.startsWith("-")
    ? ausgabe("ohne-umsatzsteuer", tag, { netto: gewinn.slice(1) })
    : einnahme("steuerfrei-ohne-vorsteuer", tag, { netto: gewinn });
  return berechneEinkommensteuer(leseBuchhaltung(datei(jahr, firma, [buchung])).buchhaltung, leseEinkommensteuer(angaben(jahr, rest)));
};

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
  const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
  const e = berechneEinkommensteuer(leseBuchhaltung(lies("maklerin-2025.json")).buchhaltung, leseEinkommensteuer(lies("maklerin-einkommensteuer-2025.json")));
  // Einnahmen 21.400 + 19.850 + 22.300 + 24.650,60 = 88.200,60, Kosten 1.480 + 7.200 + 2.380 + 1.428 = 12.488
  assert.equal(e.gewinnCent, 7571260);
  // Krankenversicherung 8.400 - 4 % (336) = 8.064, Pflege 1.680: 9.744, mehr als 2.800
  assert.equal(e.sonstigeVorsorge.abziehbarCent, 974400);
  // 75.712 - 4.800 - 9.744 - 300
  assert.equal(e.zuVersteuernCent, 6086800);
  // z = (60.868 - 17.443) / 10.000 = 4,3425: (176,64 × 4,3425 + 2.397) × 4,3425 + 1.015,13 = 14.755,0…
  assert.equal(e.tariflicheSteuerCent, 1475500);
  // 75.700 - 24.500 = 51.200 × 3,5 % = 1.792, × 410 % = 7.347,20
  assert.deepEqual(e.gewerbesteuer, { messbetragCent: 179200, zuZahlenCent: 734720, geschaetzt: true });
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
    altersvorsorge: { gesetzlicheRente: "0,00", versorgungswerk: "18000,40", basisrente: "0,00" },
    krankenversicherung: { art: "privat", beitraege: "7200,00", erstattet: "450,90", wahlleistungen: "1000,00" },
    pflegeversicherung: { beitraege: "600,00", erstattet: "0,00" },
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
  assert.match(e.hinweise.join(), /Kirchensteuer fest/);
  assert.ok(e.eintragungen.every((x) => x.zeile === null)); // Vordrucke 2026 noch nicht geprüft
});

test("Kleiner Basisschutz: andere Versicherungen zählen bis zum Höchstbetrag", () => {
  const rest = {
    krankenversicherung: { art: "gesetzlich", beitraege: "1200,00", erstattet: "0,00", krankengeld: false, wahlleistungen: "500,00" },
    pflegeversicherung: { beitraege: "300,00", erstattet: "0,00" },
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
  const basis = { altersvorsorge: { gesetzlicheRente: "10000,00", versorgungswerk: "0,00", basisrente: "30000,00" } };
  // 118.800 × 24,7 % = 29.343,60 und 124.800 × 24,7 % = 30.825,60, auf volle Euro aufgerundet
  assert.equal(est(2025, "90000,00", basis).altersvorsorge.abziehbarCent, 2934400);
  assert.equal(est(2026, "90000,00", basis).altersvorsorge.abziehbarCent, 3082600);
});

test("Gewerbesteuer: niedriger Hebesatz, Bescheid, und nie mehr als die Einkommensteuer", () => {
  // 50.000 - 24.500 = 25.500 × 3,5 % = 892,50, abgerundet 892. × 300 % = 2.676, weniger als 4 × 892 = 3.568
  const niedrig = est(2025, "50050,00", { gewerbesteuer: { hebesatz: 300, hinzurechnungenOderKuerzungen: false } }, GEWERBE);
  assert.equal(niedrig.ermaessigungGewerbesteuerCent, 267600);
  // 30.000 - 15.000 - 36 = 14.964, y = 0,2868: (932,30 × 0,2868 + 1.400) × 0,2868 = 478,20. 4 × 192 = 768 wären mehr.
  const bescheid = est(2025, "30000,00", {
    altersvorsorge: { gesetzlicheRente: "15000,00", versorgungswerk: "0,00", basisrente: "0,00" }, gewerbesteuer: { messbetrag: "192,00", zuZahlen: "787,20" },
  }, GEWERBE);
  assert.deepEqual([bescheid.tariflicheSteuerCent, bescheid.ermaessigungGewerbesteuerCent, bescheid.einkommensteuerCent], [47800, 47800, 0]);
  assert.equal(bescheid.gewerbesteuer?.geschaetzt, false);
  // Unter dem Freibetrag keine Gewerbesteuer
  assert.deepEqual(est(2025, "20000,00", { gewerbesteuer: { hebesatz: 410, hinzurechnungenOderKuerzungen: false } }, GEWERBE).gewerbesteuer, { messbetragCent: 0, zuZahlenCent: 0, geschaetzt: true });
});

test("Abzüge höher als der Gewinn: keine negative Steuer", () => {
  const e = est(2025, "5000,00", { altersvorsorge: { gesetzlicheRente: "9000,00", versorgungswerk: "0,00", basisrente: "0,00" } });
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
  bricht(() => est(2025, "10000,00", { spenden: "2000,01" }), /über 20 %/);
  assert.equal(est(2025, "10000,00", { spenden: "2000,00" }).uebrigeSonderausgaben.abziehbarCent, 200000);
  bricht(() => est(2025, "10000,00", { kirchensteuer: { gezahlt: "10,00", erstattet: "20,00" } }), /mehr erstattet/);
  bricht(() => est(2025, "10000,00", { pflegeversicherung: { beitraege: "10,00", erstattet: "20,00" } }), /mehr erstattet/);
  bricht(() => est(2025, "10000,00", {}, GEWERBE), /fehlt „gewerbesteuer“/);
  bricht(() => est(2025, "10000,00", { gewerbesteuer: { messbetrag: "0,00", zuZahlen: "0,00" } }), /Freiberufler zahlen keine Gewerbesteuer/);
  bricht(() => est(2025, "90000,00", { gewerbesteuer: { hebesatz: 410, hinzurechnungenOderKuerzungen: true } }, GEWERBE), /nicht schätzen/);
  bricht(() => est(2025, "90000,00", { gewerbesteuer: { hebesatz: 150, hinzurechnungenOderKuerzungen: false } }, GEWERBE), /hebesatz/);
  bricht(() => est(2025, "90000,00", { gewerbesteuer: undefined }), /„gewerbesteuer“ fehlt/);
  bricht(() => est(2025, "10000,00", {}, { ...FREI, ende: "2025-11-30" }), /endete/);
  bricht(() => est(2025, "10000,00", { krankenversicherung: { art: "privat", beitraege: "1,00", erstattet: "0,00", krankengeld: true, wahlleistungen: "0,00" } }), /nur bei „gesetzlich“/);
  bricht(() => est(2025, "10000,00", { unbekannt: 1 }), /„unbekannt“/);
  bricht(() => leseEinkommensteuer(angaben(2024)), /2024 wird nicht unterstützt/);
  const buchhaltung = leseBuchhaltung(datei(2026, FREI, [])).buchhaltung;
  bricht(() => berechneEinkommensteuer(buchhaltung, leseEinkommensteuer(angaben(2025))), /für 2025, die Buchungsdatei für 2026/);
});
