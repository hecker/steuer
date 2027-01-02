import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  AUSLAND_AUSSCHLUESSE, EST_AUSSCHLUESSE, type Einkommensteuer, PAAR_AUSSCHLUESSE, berechneAnlageV, berechneEinkommensteuer, leseAusland, leseEinkommensteuer, leseGrundlage, leseVermietung, rechneAn,
} from "../src/index.ts";
import { KLEIN, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const HEUTE = "2027-01-15";
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const nein = (fragen: object): Felder => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const NULL = "0,00";

const person = (name: string, anlagen: Felder = {}, rest: Felder = {}): Felder => ({
  name, kirchensteuerpflichtig: false, anlagen: { betrieb: null, lohn: false, kapital: false, krypto: false, vermietung: [], ...anlagen }, lohnersatz: NULL,
  altersvorsorge: { arbeitnehmeranteil: NULL, arbeitgeberanteil: NULL, gesetzlicheRente: NULL, versorgungswerk: NULL, basisrente: NULL },
  krankenversicherung: { art: "privat", beitraege: NULL, erstattet: NULL, zuschuss: NULL, wahlleistungen: NULL }, pflegeversicherung: { beitraege: NULL, erstattet: NULL, zuschuss: NULL },
  krankheitskostenAnspruch: false, weitereVorsorge: { arbeitslosigkeit: NULL, erwerbsunfaehigkeit: NULL, unfallHaftpflichtRisikoleben: NULL },
  behinderung: null, hinterbliebenenPauschbetrag: false, gewerbesteuer: null, ...rest,
});
const rechne = (jahr: number, personen: Felder[], anlagen: string[], rest: Felder = {}): Einkommensteuer => berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify({
  format: "steuern-einkommensteuer/1", jahr, ausschluss: nein(EST_AUSSCHLUESSE), veranlagung: personen.length > 1 ? "zusammen" : "einzeln", personen, kinder: [],
  spenden: NULL, kirchensteuer: { gezahlt: NULL, erstattet: NULL }, belastungen: [], pflege: [], haushalt: { minijob: NULL, dienste: NULL, handwerker: NULL },
  vorauszahlungen: { einkommensteuer: NULL, solidaritaetszuschlag: NULL }, ...rest,
})), anlagen, HEUTE);
const betrieb = (jahr: number, gewinn: string, rechtsform = "freiberufler"): string =>
  datei(jahr, { ...KLEIN, rechtsform, umsatzsteuer: "ist", voranmeldung: "befreit", name: "Test (erfunden)" }, [einnahme("steuerfrei-ohne-vorsteuer", `${jahr}-05-05`, { netto: gewinn })]);

/** Miete 12.000 €, Abschreibung 2.000 €: Überschuss 10.000 € */
const wohnung = (staat: string | undefined, objekt = "Haus", jahr = 2025, mehr: Felder = {}): string => JSON.stringify({
  ...JSON.parse(lies("vermietung-2025.json")), jahr, objekt, ...(staat === undefined ? {} : { staat }), eigentumswohnung: false, wohnflaeche: { gesamt: "100,00", vermietet: "100,00" },
  gebaeude: { erwerb: "kauf", fertigstellungsjahr: 1980, uebergang: "2015-01-01", gebaeudekosten: "100000,00", bodenkosten: "20000,00", abschreibung: "linear", bisherAbgeschrieben: "20000,00", nachtraeglicheKosten: [] },
  wohnungen: [{ name: "Haus", vereinbarteWarmmiete: "1000,00", ortsueblicheWarmmiete: "1000,00", angehoerige: false }],
  einnahmen: [{ text: "Miete", art: "miete", betrag: "1000,00", vonMonat: 1, bisMonat: 12 }],
  ausgaben: [], fahrten: [], erhaltung: [], weitereArbeiten: [], erhaltungFrueher: [], ...mehr,
});
const STEUERN: Record<string, string> = { Spanien: "Einkommensteuer der Auslandsansässigen", Schweiz: "Einkommenssteuer von Bund, Kanton oder Gemeinde", Brasilien: "imposto de renda", Chile: "impuesto a la renta", Kolumbien: "impuesto sobre la renta", Peru: "impuesto a la renta" };
const steuer = (staat: string, gezahlt: string, rest: Felder = {}): Felder => ({ gezahlt, erstattungsanspruch: NULL, art: STEUERN[staat], ...rest });
const miete = (staat: string, gezahlt?: string, rest: Felder = {}): Felder => ({
  art: "vermietung", person: "Ada", staat, objekt: "Haus", besteuert: true, ...(gezahlt === undefined ? {} : { steuer: steuer(staat, gezahlt), behandlung: "anrechnung" }), ...rest,
});
const auftrag = (staat: string, einnahmen: string, kosten: string, gezahlt: string, rest: Felder = {}): Felder => ({
  art: "freiberuflich", person: "Ada", staat, text: `Auftrag ${staat}`, besteuert: true, einnahmen, kosten, dortAusgeuebtOderVerwertet: true, steuer: steuer(staat, gezahlt), behandlung: "anrechnung", ...rest,
});
const ausland = (einkuenfte: Felder[], rest: Felder = {}): string => JSON.stringify({ format: "steuern-ausland/1", jahr: 2025, ausschluss: nein(AUSLAND_AUSSCHLUESSE), einkuenfte, ...rest });

/** Ada, Betrieb und ein Haus mit 10.000 € Überschuss */
const mitHaus = (eintrag: Felder, gewinn = "50000,00"): Einkommensteuer =>
  rechne(2025, [person("Ada", { betrieb: "Test (erfunden)", vermietung: ["Haus"] })], [betrieb(2025, gewinn), wohnung(eintrag["staat"] as string), ausland([eintrag])]);
const mitAuftrag = (eintraege: Felder[], rechtsform = "freiberufler"): Einkommensteuer =>
  rechne(2025, [person("Ada", { betrieb: "Test (erfunden)" })], [betrieb(2025, "50000,00", rechtsform), ausland(eintraege)]);
const zeilen = (e: Einkommensteuer): unknown[] => e.eintragungen.filter((x) => x.formular.startsWith("Anlage AUS")).map((x) => [x.zeile, x.kennzahl, x.eingabe]);

test("Höchstbetrag wie im amtlichen Beispiel H 34c (3) EStH 2025", () => {
  const staat = { staat: "Spanien", folge: "steuerpflichtig", quellen: [], arten: [], einzeln: [], einkuenfteCent: 650000, anrechenbarCent: 200000, abgezogenCent: 0, grundlage: "" } as const;
  // 21.758 × 6.500 / 101.060 = 1.399,4…, aufgerundet 1.400
  assert.deepEqual(rechneAn([{ ...staat, quellen: [], arten: [], einzeln: [] }], 2175800, 10106000).map((s) => [s.hoechstensCent, s.angerechnetCent]), [[140000, 140000]]);
  assert.equal(rechneAn([{ ...staat, quellen: [], arten: [], einzeln: [] }], 0, 0)[0]?.angerechnetCent, 0);
});

test("Riester: Ausländische Steuer kann den Abzug entfallen lassen", () => {
  const riester = JSON.stringify({
    ...JSON.parse(lies("anlage-av-2025.json")), veranlagung: "einzeln", kinder: [],
    personen: [{ name: "Ada", geburtstag: "1985-05-05", berechtigung: "pflichtversichert", vertraege: [{ abgeschlossen: "2015-04-01", beitrag: "1925,00" }], einnahmenVorjahr: { rentenversicherung: "16000,00", besoldung: NULL }, bonusSchonErhalten: true, erklaerungNeuesRecht: false }],
  });
  const e = rechne(2025, [person("Ada", { betrieb: "Test (erfunden)", vermietung: ["Haus"] })], [betrieb(2025, "5000,00"), wohnung("Spanien"), ausland([miete("Spanien", "1900,00")]), riester]);
  // 5.000 + 10.000 - 36 = 14.964 → 478. Angerechnet 478 × 10.000 / 14.964, aufgerundet 320, bleiben 158
  // Mit 2.100 weniger 12.864 → 113, angerechnet 88, bleiben 25. Nach Tarif 365 gespart, am Ende nur 133, weniger als 175
  assert.deepEqual([e.tariflicheSteuerCent, e.auslaendischeSteuerCent, e.einkommensteuerCent], [47800, 32000, 15800]);
  assert.deepEqual([e.anlageAv?.guenstiger, e.anlageAv?.ersparnisCent, e.anlageAv?.ermaessigungEntscheidet], ["zulage", 13300, true]);
  assert.ok(e.hinweise.some((h) => /ausländische Steuer gilt, ist unser eigener Schluss/.test(h)));
});

test("Spanien: Anrechnung unter und über dem Höchstbetrag, Abzug", () => {
  // 50.000 + 10.000 - 36 = 59.964. z = 4,2521: (176,64 × 4,2521 + 2.397) × 4,2521 + 1.015,13 = 14.401,1
  const voll = mitHaus(miete("Spanien", "1900,00"));
  assert.deepEqual([voll.zuVersteuernCent, voll.tariflicheSteuerCent, voll.auslaendischeSteuerCent, voll.einkommensteuerCent], [5996400, 1440100, 190000, 1250100]);
  // 14.401 × 10.000 / 59.964 = 2.401,6, also 2.402
  assert.deepEqual(voll.anrechnungen, [{ staat: "Spanien", einkuenfteCent: 1000000, steuerCent: 190000, hoechstensCent: 240200, angerechnetCent: 190000 }]);
  assert.deepEqual(zeilen(voll).slice(0, 1).concat(zeilen(voll).slice(3)), [[4, "", "Spanien"], [7, "107", "10000"], [12, "109", "1900"]]);

  const zuViel = mitHaus(miete("Spanien", "3000,00"));
  assert.deepEqual([zuViel.auslaendischeSteuerCent, zuViel.einkommensteuerCent], [240200, 1199900]);
  assert.ok(zuViel.hinweise.some((h) => /598,00 € verloren/.test(h)));

  // Der Anspruch auf Erstattung zählt nicht: 3.000 - 1.100 = 1.900
  assert.equal(mitHaus(miete("Spanien", "3000,00", { steuer: steuer("Spanien", "3000,00", { erstattungsanspruch: "1100,00" }) })).auslaendischeSteuerCent, 190000);

  // 50.000 + 8.100 - 36 = 58.064. z = 4,0621: 13.666,66
  const abzug = mitHaus(miete("Spanien", "1900,00", { behandlung: "abzug" }));
  assert.deepEqual([abzug.zuVersteuernCent, abzug.einkommensteuerCent, abzug.anrechnungen], [5806400, 1366600, []]);
  assert.deepEqual(zeilen(abzug).slice(3), [[7, "107", "8100"], [10, "113", "1900"]]);
});

test("Die Anrechnung mindert auch den Soli", () => {
  // 109.964: 0,42 × 109.964 - 10.911,92 = 35.272,96. Minus 1.900 = 33.372
  const e = mitHaus(miete("Schweiz", "1900,00"), "100000,00");
  assert.equal(e.einkommensteuerCent, 3337200);
  // 11,9 % von 33.372 - 19.950 = 1.597,21, weniger als 5,5 % von 33.372 = 1.835,46
  assert.equal(e.solidaritaetszuschlagCent, 159721);
});

test("Freistellung: Großbritannien erhöht den Steuersatz, Österreich nicht", () => {
  const gb = mitHaus(miete("Vereinigtes Königreich"));
  // Satz für 49.964 + 10.000: 14.401 / 59.964 = 24,0160 %. 49.964 × 24,0160 % = 11.999,3
  assert.deepEqual([gb.zuVersteuernCent, gb.progression, gb.einkommensteuerCent], [4996400, { lohnersatzCent: 0, auslandCent: 1000000, satz: "24,0160" }, 1199900]);
  assert.deepEqual(zeilen(gb), [[36, "810", "10000"]]);
  assert.equal(gb.personen[0]?.vermietungCent, null);

  const at = mitHaus(miete("Österreich"));
  // 49.964: z = 3,2521: 10.678,58
  assert.deepEqual([at.zuVersteuernCent, at.progression, at.einkommensteuerCent, zeilen(at)], [4996400, null, 1067800, []]);
  assert.ok(at.hinweise.some((h) => h.includes("„Österreich“ ist in Deutschland steuerfrei")));
});

test("Steuerfreie Einkünfte über 410 € machen die Erklärung zur Pflicht, genau 410 € nicht", () => {
  const lohn = JSON.stringify({
    ...JSON.parse(lies("familie-anlage-n-2025.json")), jahr: 2025, name: "Ada", arbeitswege: [], homeoffice: { tageOhneBetrieb: 0, tageOhneAnderenArbeitsplatz: 0 },
    lohnsteuerbescheinigungen: [{ arbeitgeber: "Test", steuerklasse: 1, bruttoarbeitslohn: "40000,00", lohnsteuer: NULL, solidaritaetszuschlag: NULL, kirchensteuer: NULL, lohnersatz: NULL, fahrtkostenSteuerfrei: NULL, fahrtkostenPauschal: NULL }],
  });
  const pflicht = (kosten: string): string[] => rechne(2025, [person("Ada", { lohn: true, vermietung: ["Haus"] })], [
    lohn, wohnung("USA", "Haus", 2025, { ausgaben: [{ text: "Anzeige", art: "sonstige", betrag: kosten, datum: "2025-05-05" }] }), ausland([miete("USA")]),
  ]).pflichtgruende;
  assert.deepEqual(pflicht("9590,00"), []); // 10.000 - 9.590 = 410
  assert.match(pflicht("9589,00").join(), /steuerfreie Einkünfte aus dem Ausland über 410,00 €/);
});

test("Freiberuflich ohne Abkommen: nur der Teil aus dem Ausland zählt", () => {
  // 10.678 × 15.000 / 49.964 = 3.205,7, also 3.206
  const e = mitAuftrag([auftrag("Brasilien", "20000,00", "5000,00", "4000,00")]);
  assert.deepEqual([e.zuVersteuernCent, e.anrechnungen[0]?.einkuenfteCent, e.auslaendischeSteuerCent, e.einkommensteuerCent], [4996400, 1500000, 320600, 747200]);
  // Kein Ausgleich zwischen Staaten: je 10.678 × 5.000 / 49.964 = 1.068,6, also 1.069
  const zwei = mitAuftrag([auftrag("Brasilien", "5000,00", NULL, "2000,00"), auftrag("Chile", "5000,00", NULL, "100,00")]);
  assert.deepEqual(zwei.anrechnungen.map((s) => [s.hoechstensCent, s.angerechnetCent]), [[106900, 106900], [106900, 10000]]);
  // Verlust aus dem Auftrag: kein Höchstbetrag
  assert.equal(mitAuftrag([auftrag("Peru", "1000,00", "2000,00", "150,00")]).auslaendischeSteuerCent, 0);
  // Der vierte Staat braucht eine zweite Anlage
  const vier = mitAuftrag(["Brasilien", "Chile", "Kolumbien", "Peru"].map((s) => auftrag(s, "1000,00", NULL, "10,00")));
  assert.deepEqual(vier.eintragungen.filter((x) => x.eingabe === "1000").map((x) => [x.formular, x.kennzahl]), [["Anlage AUS", "107"], ["Anlage AUS", "127"], ["Anlage AUS", "147"], ["Anlage AUS (2. Anlage)", "107"]]);
});

test("Nicht besteuerte Einkünfte erhöhen den Höchstbetrag nicht", () => {
  const e = mitHaus(miete("Spanien", NULL, { besteuert: false }));
  assert.deepEqual([e.einkommensteuerCent, e.anrechnungen, zeilen(e)], [1440100, [], []]);
  bricht(() => mitHaus(miete("Spanien", "5,00", { besteuert: false })), /es wurde aber Steuer gezahlt/);
  bricht(() => mitHaus(miete("USA", undefined, { besteuert: false })), /§ 50d Abs. 9/);
});

const haelften = (a: Felder, b: Felder): Einkommensteuer => {
  const v = JSON.parse(lies("vermietungen-2025.json"));
  const { miteigentum: _, ...ausschluss } = v.objekte[1].ausschluss;
  const { format: _f, jahr: _j, ausschluss: _a, ...haus } = JSON.parse(wohnung("Spanien"));
  const beide = { format: v.format, jahr: 2025, personen: ["Ada", "Bo"], paar: nein(PAAR_AUSSCHLUESSE), darlehen: [], objekte: [{ ...haus, vorjahr: null, ausschluss, eigentuemer: [{ name: "Ada", anteil: "1/2" }, { name: "Bo", anteil: "1/2" }] }] };
  return rechne(2025, [person("Ada", { betrieb: "Test (erfunden)", vermietung: ["Haus"] }), person("Bo", { vermietung: ["Haus"] })], [betrieb(2025, "80000,00"), JSON.stringify(beide), ausland([a, b])]);
};
test("Paar: Einkünfte und Steuern aus einem Staat zählen zusammen", () => {
  const e = haelften(miete("Spanien", "600,00"), miete("Spanien", "1400,00", { person: "Bo" }));
  // 90.000 - 72 = 89.928, je Hälfte 44.964: z = 2,7521: 8.949,79. Zweimal 8.949 = 17.898
  assert.deepEqual([e.zuVersteuernCent, e.tariflicheSteuerCent], [8992800, 1789800]);
  // 17.898 × 10.000 / 89.928 = 1.990,3, also 1.991 von 2.000
  assert.deepEqual(e.anrechnungen, [{ staat: "Spanien", einkuenfteCent: 1000000, steuerCent: 200000, hoechstensCent: 199100, angerechnetCent: 199100 }]);
  assert.deepEqual(e.eintragungen.filter((x) => x.kennzahl === "109" && x.formular.startsWith("Anlage AUS")).map((x) => [x.formular, x.eingabe]), [["Anlage AUS: Ada", "600"], ["Anlage AUS: Bo", "1400"]]);
  bricht(() => haelften(miete("Spanien", "600,00"), miete("Spanien", "1400,00", { person: "Bo", behandlung: "abzug" })), /verschieden gewählt/);
  bricht(() => haelften(miete("Spanien", "600,00"), miete("Spanien", "1400,00")), /doppelt/);
});

test("Kapitalerträge im normalen Tarif zählen nicht für den Höchstbetrag", () => {
  const name = "Kim Beispiel (erfunden)";
  const kim = (kapital: boolean) => rechne(2026, [person(name, { betrieb: "Test (erfunden)", vermietung: ["Haus"], kapital })], [
    betrieb(2026, "5000,00"), wohnung("Spanien", "Haus", 2026, { gebaeude: { ...JSON.parse(wohnung("Spanien")).gebaeude, bisherAbgeschrieben: "22000,00" } }),
    ausland([miete("Spanien", "1000,00", { person: name })], { jahr: 2026 }), ...(kapital ? [lies("anlage-kap-2026.json")] : []),
  ]);
  const e = kim(true);
  assert.equal(e.kapital?.besteuerung, "tarif");
  // Ohne Kapital 14.964: y = 0,2616: (914,51 × 0,2616 + 1.400) × 0,2616 = 428,8. 428 × 10.000 / 14.964 = 286,02, also 287
  assert.equal(e.anrechnungen[0]?.hoechstensCent, 28700);
  assert.deepEqual(kim(false).anrechnungen, e.anrechnungen);
  // Die Anlage AUS 2026 ist noch nicht veröffentlicht: Werte ja, Zeilen nein
  assert.deepEqual(zeilen(e).slice(3), [[null, null, "10000"], [null, null, "1000"]]);
});

test("Beispiel Maklerin mit Wohnungen in Spanien und Großbritannien", () => {
  const e = berechneEinkommensteuer(leseEinkommensteuer(lies("ausland-einkommensteuer-2025.json")), ["maklerin-2025.json", "ausland-vermietungen-2025.json", "ausland-2025.json"].map(lies), HEUTE);
  // 60.868 + 6.000 = 66.868. Satz: 19.272 / 71.868 = 26,8158 %, also 17.931
  assert.deepEqual([e.zuVersteuernCent, e.progression?.satz, e.tariflicheSteuerCent], [6686800, "26,8158", 1793100]);
  // 17.931 × 6.000 / 66.868 = 1.608,9, also 1.609. Danach erst die Gewerbesteuer: 17.931 - 1.140 - 7.168 = 9.623
  assert.deepEqual([e.anrechnungen[0]?.hoechstensCent, e.ermaessigungGewerbesteuerCent, e.einkommensteuerCent, e.abschluss.summeCent], [160900, 716800, 962300, 362300]);
});

test("Abbruch: nicht geprüfte Staaten, Verluste außerhalb der EU, falsche Steuern", () => {
  bricht(() => mitHaus(miete("Spanien", "1,00", { staat: "Frankreich" })), /„Frankreich“.*nicht geprüft/);
  bricht(() => berechneAnlageV(leseVermietung(wohnung("Frankreich"))), /„Frankreich“.*nicht geprüft/);
  bricht(() => mitAuftrag([auftrag("Schweiz", "1000,00", NULL, "10,00")]), /freiberufliche Arbeit mit „Schweiz“/);
  bricht(() => mitHaus(miete("USA", "10,00")), /weder angerechnet noch abgezogen/);
  bricht(() => mitHaus(miete("Spanien", "10,00", { steuer: steuer("Spanien", "10,00", { art: "Grundsteuer" }) })), /art/);
  bricht(() => mitAuftrag([auftrag("Peru", "1000,00", NULL, "10,00", { dortAusgeuebtOderVerwertet: false })]), /§ 34d Nr. 3/);
  bricht(() => mitAuftrag([auftrag("Peru", "1000,00", NULL, "10,00", { behandlung: "abzug" })]), /nur bei Vermietung/);
  bricht(() => mitAuftrag([auftrag("Peru", "1000,00", NULL, "10,00")], "einzelunternehmen"), /Rechtsform „freiberufler“/);
  const verlust = (staat: string, eintrag: Felder) => rechne(2025, [person("Ada", { betrieb: "Test (erfunden)", vermietung: ["Haus"] })], [
    betrieb(2025, "50000,00"), wohnung(staat, "Haus", 2025, { ausgaben: [{ text: "Anzeige", art: "sonstige", betrag: "11000,00", datum: "2025-05-05" }] }), ausland([eintrag]),
  ]);
  for (const [staat, gezahlt] of [["Schweiz", "1,00"], ["USA", undefined]] as const) bricht(() => verlust(staat, miete(staat, gezahlt)), /§ 2a EStG/);
  // In der EU zählt der Verlust von 1.000 €: 50.000 - 1.000 - 36
  assert.equal(verlust("Spanien", miete("Spanien", "1,00")).zuVersteuernCent, 4896400);
  assert.equal(verlust("Italien", miete("Italien")).zuVersteuernCent, 4996400);
});

test("Abbruch: Auslandsdatei und Vermietungsdatei passen nicht zusammen", () => {
  const ada = [person("Ada", { betrieb: "Test (erfunden)", vermietung: ["Haus"] })];
  const b = betrieb(2025, "50000,00");
  bricht(() => rechne(2025, ada, [b, wohnung("Spanien")]), /fehlt bei „Ada“ ein Eintrag/);
  bricht(() => rechne(2025, ada, [b, wohnung(undefined), ausland([miete("Spanien", "1,00")])]), /in der Vermietungsdatei kein „staat“/);
  bricht(() => rechne(2025, ada, [b, wohnung("Schweiz"), ausland([miete("Spanien", "1,00")])]), /„Spanien“, in der Vermietungsdatei „Schweiz“/);
  bricht(() => rechne(2025, ada, [b, wohnung("Spanien"), ausland([miete("Spanien", "1,00"), miete("Spanien", "1,00", { objekt: "Turm" })])]), /„Turm“ gehört zu keiner Person/);
  bricht(() => rechne(2025, ada, [b, wohnung("Spanien"), ausland([miete("Spanien", "1,00")], { jahr: 2026 })]), /ist für 2025, die Auslandsdatei für 2026/);
  const a = ausland([miete("Spanien", "1,00")]);
  bricht(() => rechne(2025, ada, [b, wohnung("Spanien"), a, a]), /nur eine Auslandsdatei/);
});

test("Auslandsdatei: jede Frage bricht bei true ab, gemischte Wahl je Staat auch", () => {
  for (const frage of Object.keys(AUSLAND_AUSSCHLUESSE)) bricht(() => leseAusland(ausland([miete("USA")], { ausschluss: { ...nein(AUSLAND_AUSSCHLUESSE), [frage]: true } })), new RegExp(`„${frage}“`));
  bricht(() => leseAusland(ausland([])), /leer/);
  bricht(() => leseAusland(ausland([miete("Spanien", "1,00"), miete("Spanien", "1,00", { objekt: "Turm", behandlung: "abzug" })])), /dasselbe wählen/);
  bricht(() => leseAusland(ausland([miete("Spanien", "1,00", { steuer: steuer("Spanien", "1,00", { erstattungsanspruch: "2,00" }) })])), /höher als „gezahlt“/);
});

test("Anlage V: steuerfreies Objekt hat keine Zeilen, degressive Abschreibung nur in der EU", () => {
  const a = berechneAnlageV(leseVermietung(wohnung("Italien")));
  assert.deepEqual(a.ausland, { staat: "Italien", folge: "ohneWirkung" });
  assert.ok(a.positionen.every((p) => p.zeile === null && p.kennzahl === null));
  assert.ok(berechneAnlageV(leseVermietung(wohnung("Spanien"))).positionen.some((p) => p.zeile !== null));
  const neu = { erwerb: "herstellung", fertigstellungsjahr: 2024, uebergang: "2024-02-01", gebaeudekosten: "100000,00", bodenkosten: "20000,00", abschreibung: "degressiv", bisherAbgeschrieben: "4583,33", nachtraeglicheKosten: [] };
  bricht(() => leseVermietung(wohnung("Schweiz", "Haus", 2025, { gebaeude: neu })), /degressiv/i);
});

test("Gemeinsame Vermietung im Ausland bricht in der Feststellung ab", () => {
  const roh = JSON.parse(lies("vermietung-gemeinsam-2025.json")) as Felder;
  assert.ok(leseGrundlage(JSON.stringify(roh)));
  for (const staat of ["Spanien", "USA", "Italien"]) bricht(() => leseGrundlage(JSON.stringify({ ...roh, staat })), /gemeinsame Vermietung im Ausland/);
});

test("Steuerfreie Miete: jede Wohnung ist ein eigener Eintrag, der sechste kommt in eine zweite Anlage", () => {
  const mit = (objekte: [string, string, string][]): Einkommensteuer => rechne(2025, [person("Ada", { betrieb: "Test (erfunden)", vermietung: objekte.map(([o]) => o) })], [
    betrieb(2025, "50000,00"), ausland(objekte.map(([objekt, staat]) => miete(staat, undefined, { objekt }))),
    ...objekte.map(([objekt, staat, garage]) => wohnung(staat, objekt, 2025, { einnahmen: [{ text: "Miete", art: "miete", betrag: "1000,00", vonMonat: 1, bisMonat: 12 }, { text: "Garage", art: "garage", betrag: garage, datum: "2025-05-05" }] })),
  ]);
  const uk = "Vereinigtes Königreich";
  const zwei = mit([["Haus", uk, "0,50"], ["Turm", uk, "0,60"]]);
  assert.deepEqual(zeilen(zwei), [[36, "810", "10000"], [37, "811", "10000"]]);
  // Satz wie im Formular: 49.964 + 20.000 = 69.964, Steuer 0,42 × 69.964 - 10.911,92 = 18.472, also 26,4021 %. 49.964 × 26,4021 % = 13.191,5
  assert.deepEqual([zwei.progression, zwei.einkommensteuerCent], [{ lohnersatzCent: 0, auslandCent: 2000000, satz: "26,4021" }, 1319100]);
  const sechs = mit(["A", "B", "C", "D", "E", "F"].map((o, i) => [o, i < 3 ? uk : "USA", "1,00"]));
  const aus = sechs.eintragungen.filter((x) => x.formular.startsWith("Anlage AUS"));
  assert.deepEqual(aus.map((x) => [x.formular, x.zeile]), [...[36, 37, 38, 39, 40].map((z) => ["Anlage AUS", z]), ["Anlage AUS (2. Anlage)", 36]]);
});

test("Anlage AUS Zeile 6 nennt Anlage und Zeile, 2026 nur die Anlage", () => {
  const sechs = (e: Einkommensteuer): string | undefined => e.eintragungen.find((x) => x.text.includes("Enthalten in"))?.eingabe;
  assert.equal(sechs(mitHaus(miete("Spanien", "1900,00"))), "Anlage V, Zeile 86");
  assert.equal(sechs(mitAuftrag([auftrag("Brasilien", "20000,00", "5000,00", "4000,00")])), "Anlage S, Zeile 6");
});

test("Der Stand des Verzeichnisses steht nur 2026 und nur ohne Abkommen im Ergebnis", () => {
  const hinweis = (jahr: number, staat: string): boolean => {
    const e = rechne(jahr, [person("Ada", { vermietung: ["Haus"] })], [wohnung(staat, "Haus", jahr, jahr === 2026 ? { gebaeude: { erwerb: "kauf", fertigstellungsjahr: 1980, uebergang: "2015-01-01", gebaeudekosten: "100000,00", bodenkosten: "20000,00", abschreibung: "linear", bisherAbgeschrieben: "22000,00", nachtraeglicheKosten: [] } } : {}), ausland([miete(staat, "1,00")], { jahr })]);
    if (jahr === 2026) assert.equal(e.eintragungen.find((x) => x.text.includes("Enthalten in"))?.eingabe, "Anlage V");
    return e.hinweise.some((h) => h.includes(`„${staat}“`) && h.includes("Stand 01.01.2025"));
  };
  assert.deepEqual([hinweis(2026, "Peru"), hinweis(2025, "Peru"), hinweis(2026, "Spanien")], [true, false, false]);
});

test("Anlage V warnt selbst bei Verlust außerhalb der EU", () => {
  // 12.000 - 2.000 - 10.000 = 0, mit einem Cent mehr Kosten ein Verlust
  const hinweise = (staat: string, kosten: string): string => berechneAnlageV(leseVermietung(wohnung(staat, "Haus", 2025, { ausgaben: [{ text: "Dach", art: "sonstige", betrag: kosten, datum: "2025-05-05" }] }))).hinweise.join("\n");
  for (const staat of ["USA", "Schweiz"]) {
    assert.match(hinweise(staat, "10000,01"), /§ 2a EStG/);
    assert.doesNotMatch(hinweise(staat, "10000,00"), /§ 2a EStG/);
  }
  assert.doesNotMatch(hinweise("USA", "10000,01"), /erhöht aber deinen Steuersatz/);
  assert.match(hinweise("USA", "10000,00"), /erhöht aber deinen Steuersatz/);
  assert.doesNotMatch(hinweise("Spanien", "10000,01"), /§ 2a EStG/);
});
