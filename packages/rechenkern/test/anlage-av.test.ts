import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { teileVorteilAuf } from "../src/anlage-av/anlage-av.ts";
import { pruefeGuenstiger } from "../src/anlage-av/guenstiger.ts";
import { ANLAGE_AV_AUSSCHLUESSE, type AnlageAv, EST_AUSSCHLUESSE, type Einkommensteuer, berechneAnlageAv, berechneEinkommensteuer, leseAnlageAv, leseEinkommensteuer, umfang } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const AUSSCHLUSS = Object.fromEntries(Object.keys(ANLAGE_AV_AUSSCHLUESSE).map((k) => [k, false]));
const vertraege = (...beitraege: string[]): Felder[] => beitraege.map((beitrag) => ({ abgeschlossen: "2015-04-01", beitrag }));
const vorjahr = (rentenversicherung: string, besoldung = "0,00"): Felder => ({ rentenversicherung, besoldung });
const person = (rest: Felder = {}): Felder => ({ name: "Ada", geburtstag: "1985-05-05", berechtigung: "pflichtversichert", vertraege: vertraege("1925,00"), einnahmenVorjahr: vorjahr("53000,00"), bonusSchonErhalten: true, erklaerungNeuesRecht: false, ...rest });
const mittelbar = (beitrag: string, rest: Felder = {}): Felder => person({ name: "Ben", berechtigung: "mittelbar", vertraege: vertraege(beitrag), einnahmenVorjahr: null, ...rest });
const kind = (name: string, geboren = "2015-06-15", zulage = "Ada"): Felder => ({ name, geboren, zulage });
const text = (jahr: number, personen: Felder[], kinder: Felder[] = [], rest: Felder = {}): string =>
  JSON.stringify({ format: "steuern-anlage-av/1", jahr, ausschluss: AUSSCHLUSS, veranlagung: personen.length > 1 ? "zusammen" : "einzeln", zuVersteuerndesEinkommen: null, personen, kinder, ...rest });
const av = (...a: Parameters<typeof text>): AnlageAv => berechneAnlageAv(leseAnlageAv(text(...a)));
const neu = (beitrag: string, rest: Felder = {}): Felder => person({ vertraege: [{ abgeschlossen: "2027-01-01", beitrag }], einnahmenVorjahr: null, ...rest });
const eins = (a: AnlageAv) => a.personen[0]!;

test("Mindesteigenbeitrag wie im BMF-Schreiben vom 05.10.2023", () => {
  // Rn. 66: 4 % von 53.000 = 2.120, höchstens 2.100, minus 175 = 1.925
  const ledig = av(2025, [person()]);
  assert.deepEqual([eins(ledig).mindesteigenbeitragCent, eins(ledig).fehltCent, ledig.zulageCent, ledig.abzugCent], [192500, 0, 17500, 210000]);
  // Rn. 67: zwei Kinder, geboren vor 2008: 2.100 - 175 - 2 × 185 = 1.555
  assert.equal(eins(av(2025, [person()], [kind("Lea", "2005-01-01"), kind("Tim", "2007-12-31")])).mindesteigenbeitragCent, 155500);
  // Rn. 68: 4 % von 4.800 = 192, minus 775 ist unter dem Sockel von 60. Gezahlt 30, also die Hälfte: 87,50 + 2 × 150 = 387,50
  const sockel = av(2025, [person({ vertraege: vertraege("30,00"), einnahmenVorjahr: vorjahr("4800,00") })], [kind("Lea"), kind("Tim")]);
  assert.deepEqual([eins(sockel).mindesteigenbeitragCent, eins(sockel).fehltCent, eins(sockel).grundzulageCent, sockel.zulageCent], [6000, 3000, 8750, 38750]);
  // Genau der Sockel reicht
  assert.equal(av(2025, [person({ vertraege: vertraege("60,00"), einnahmenVorjahr: vorjahr("4800,00") })], [kind("Lea"), kind("Tim")]).zulageCent, 77500);
});

test("Kinderzulage: Grenze ist der 1. Januar 2008", () => {
  assert.deepEqual(eins(av(2026, [person()], [kind("Lea", "2007-12-31"), kind("Tim", "2008-01-01")])).kinderzulagen, [{ kind: "Lea", betragCent: 18500 }, { kind: "Tim", betragCent: 30000 }]);
  const ohne = av(2026, [person()], [kind("Lea", "2015-01-01", "andere"), kind("Tim", "2015-01-01", "keine")]);
  assert.deepEqual([ohne.zulageCent, ohne.ausfuellhilfe.filter((e) => e.formular.startsWith("Anlage Kind")).map((e) => e.eingabe)], [17500, ["3", "4"]]);
});

test("Einnahmen: jede für sich auf volle Euro, dann noch einmal nach 4 %", () => {
  // 20.000 + 10.024 = 30.024, 4 % = 1.200,96, also 1.200. Minus 175 = 1.025. Ungerundet wären es 1.201 und 1.026.
  assert.equal(eins(av(2025, [person({ einnahmenVorjahr: vorjahr("20000,99", "10024,99") })])).mindesteigenbeitragCent, 102500);
});

test("Mittelbar gefördert und gekürzt, Rn. 88 und 90", () => {
  const kinder = [kind("Lea", "2010-01-01", "Ben"), kind("Tim", "2012-01-01", "Ben"), kind("Mia", "2014-01-01", "Ben")];
  // 2.100 - 2 × 175 - 3 × 300 = 850
  const voll = av(2025, [person({ vertraege: vertraege("850,00"), einnahmenVorjahr: vorjahr("60000,00") }), mittelbar("60,00")], kinder);
  assert.deepEqual([eins(voll).mindesteigenbeitragCent, voll.personen[1]?.mindesteigenbeitragCent, voll.zulageCent, voll.abzugCent], [85000, null, 125000, 216000]);
  // 800 / 850 = 94,117647059 %: 164,71 je Grundzulage, 282,35 je Kind, zusammen 1.176,47. Mit 800 + 150 sind 2.126,47 abziehbar.
  const kurz = av(2025, [person({ vertraege: vertraege("800,00"), einnahmenVorjahr: vorjahr("60000,00") }), mittelbar("150,00")], kinder);
  assert.deepEqual(kurz.personen.map((p) => p.grundzulageCent), [16471, 16471]);
  assert.deepEqual(kurz.personen[1]?.kinderzulagen.map((k) => k.betragCent), [28235, 28235, 28235]);
  assert.deepEqual([kurz.zulageCent, kurz.abzugCent], [117647, 212647]);
  assert.match(kurz.rechenweg.join(), /94,1176471 %|94,117647/);
});

test("Sonderausgaben bei Paaren und Zuordnung des Vorteils, Rn. 112 bis 120", () => {
  // Beide selbst gefördert: 2.300 + 175 höchstens 2.100, 900 + 175 = 1.075
  const beide = av(2025, [person({ vertraege: vertraege("2300,00") }), person({ name: "Ben", vertraege: vertraege("900,00"), einnahmenVorjahr: vorjahr("20000,00") })]);
  assert.deepEqual([beide.abzugCent, ...beide.personen.map((p) => p.gefoerdertCent)], [317500, 192500, 90000]);
  // 1.925 von 2.825 = 68,14 %. 68,14 % von 984 = 670,50
  assert.deepEqual(teileVorteilAuf(98400, beide.personen)?.map((x) => x.betragCent), [67050, 31350]);
  // Einer nur mittelbar: 1.700 + 250 + 350 höchstens 2.160. Erst 1.700, dann 2.100 - 350 - 1.700 + 60 = 110
  const einer = av(2025, [person({ vertraege: vertraege("1700,00"), einnahmenVorjahr: vorjahr("40000,00") }), mittelbar("250,00")]);
  assert.deepEqual([einer.abzugCent, ...einer.personen.map((p) => p.gefoerdertCent)], [216000, 170000, 11000]);
  // 1.700 von 1.810 = 93,92 %. 93,92 % von 558 = 524,07
  assert.deepEqual(teileVorteilAuf(55800, einer.personen)?.map((x) => x.betragCent), [52407, 3393]);
  assert.equal(teileVorteilAuf(0, einer.personen), null);
});

test("Mehrere Verträge: Zulage für die zwei höchsten, Abzug für alle, Rn. 123 und 124", () => {
  const mit = (...b: string[]) => av(2025, [person({ vertraege: vertraege(...b), einnahmenVorjahr: vorjahr("40900,00") })]);
  // 4 % von 40.900 = 1.636, minus 175 = 1.461. 800 + 800 reichen.
  const genug = mit("325,00", "800,00", "800,00");
  assert.deepEqual([eins(genug).mindesteigenbeitragCent, genug.zulageCent, genug.abzugCent], [146100, 17500, 210000]);
  // 1.300 / 1.461 × 175 = 155,715…, abziehbar 650 + 650 + 325 + 155,72
  const wenig = mit("650,00", "325,00", "650,00");
  assert.deepEqual([eins(wenig).beitragMitZulageCent, wenig.zulageCent, wenig.abzugCent], [130000, 15572, 178072]);
  assert.match(wenig.hinweise.join(), /nur für zwei Verträge/);
});

test("Bonus unter 25: einmal, zählt beim nötigen Beitrag, nicht beim Abzug", () => {
  const jung = (geburtstag: string, rest: Felder = {}) => av(2025, [person({ geburtstag, bonusSchonErhalten: false, einnahmenVorjahr: vorjahr("30000,00"), vertraege: vertraege("825,00"), ...rest })]);
  // Am 2. Januar 2000 geboren: am 1. Januar 2025 noch 24. 1.200 - 175 - 200 = 825
  const ja = jung("2000-01-02");
  assert.deepEqual([eins(ja).mindesteigenbeitragCent, ja.bonusCent, ja.zulageCent, ja.abzugCent], [82500, 20000, 17500, 100000]);
  // Am 1. Januar 2000 geboren: Das 25. Jahr ist mit dem 31.12.2024 vollendet. 1.200 - 175 = 1.025, 825 / 1.025 × 175 = 140,85
  const nein = jung("2000-01-01");
  assert.deepEqual([eins(nein).mindesteigenbeitragCent, nein.bonusCent, nein.zulageCent], [102500, 0, 14085]);
  assert.equal(jung("2000-01-02", { bonusSchonErhalten: true }).bonusCent, 0);
  // Auch der Bonus wird gekürzt: 412,50 von 825 ist die Hälfte
  const halb = jung("2000-01-02", { vertraege: vertraege("412,50") });
  assert.deepEqual([halb.bonusCent, halb.zulageCent], [10000, 8750]);
});

test("Zulageantrag: zwei Jahre, auch wenn das Ende auf einen Sonntag fällt", () => {
  const frei = (a: AnlageAv) => a.hinweise.some((h) => h.includes("Gib ihn vorher ab"));
  const [a25, a26, a27] = [av(2025, [person()]), av(2026, [person()]), av(2027, [neu("1800,00")])];
  assert.deepEqual([a25, a26, a27].map((a) => [a.antragBis, frei(a)]), [["2027-12-31", false], ["2028-12-31", true], ["2029-12-31", false]]);
  assert.match(a26.hinweise.join(), /31\.12\.2028.*Sonntag/);
});

test("Neues Recht: Stufen der Zulage ab 2027", () => {
  // 50 % bis 360 €, 25 % bis 1.800 €, nichts unter 120 €. Je Kind 1 € je 1 €, höchstens 300 €.
  const stufen: [string, number, number][] = [["119,99", 0, 0], ["120,00", 6000, 12000], ["300,00", 15000, 30000], ["360,00", 18000, 30000], ["364,00", 18100, 30000], ["1800,00", 54000, 30000], ["2500,00", 54000, 30000]];
  for (const [beitrag, grund, jeKind] of stufen) {
    const a = av(2027, [neu(beitrag)], [kind("Lea")]);
    assert.deepEqual([eins(a).grundzulageCent, eins(a).kinderzulagen[0]?.betragCent], [grund, jeKind], beitrag);
  }
  // 120 € sind nur der Mindestbeitrag, nicht der Beitrag für die volle Zulage
  const wenig = av(2027, [neu("120,00")], [kind("Lea")]);
  assert.deepEqual([eins(wenig).mindesteigenbeitragCent, eins(wenig).fehltCent, wenig.zulageCent], [12000, 0, 18000]);
  assert.match(wenig.rechenweg.join(), /volle Grundzulage gibt es ab 1\.800,00 € eigenem Beitrag im Jahr, die volle Kinderzulage ab 300,00 €/);
  assert.doesNotMatch(av(2027, [neu("120,00")]).rechenweg.join(), /volle Kinderzulage/);
  // Beiträge höchstens 1.800, die Zulagen kommen dazu: 1.800 + 540 + 300
  assert.equal(av(2027, [neu("2500,00")], [kind("Lea")]).abzugCent, 264000);
  assert.equal(av(2027, [neu("1800,00", { berechtigung: "selbststaendig" })]).zulageCent, 54000);
  // 360,01: 180 + 0,0025 Cent-Bruchteil, der Hinweis nennt die Rundung
  assert.match(av(2027, [neu("360,01")]).hinweise.join(), /Bruchteile eines Cents/);
});

test("Neues Recht: mittelbar gefördert", () => {
  const ben = (beitrag: string): Felder => mittelbar(beitrag, { vertraege: [{ abgeschlossen: "2027-02-01", beitrag }] });
  // Ada 540, Ben höchstens 175 und 300 für Lea. 1.800 + 120 + 1.015 = 2.935
  const voll = av(2027, [neu("1800,00"), ben("500,00")], [kind("Lea", "2015-01-01", "Ben")]);
  assert.deepEqual([voll.personen.map((p) => p.zulageCent), voll.abzugCent, voll.personen[1]?.gefoerdertCent], [[54000, 47500], 293500, 12000]);
  // Ada 200: 100 Grundzulage für beide, Lea 200. Ben nutzt den Rest des Höchstbetrags: 200 + 500 + 400
  const wenig = av(2027, [neu("200,00"), ben("500,00")], [kind("Lea", "2015-01-01", "Ben")]);
  assert.deepEqual([wenig.personen.map((p) => p.zulageCent), wenig.abzugCent], [[10000, 30000], 110000]);
  bricht(() => av(2027, [neu("1800,00"), ben("119,99")]), /mindestens 120,00 €/);
  bricht(() => av(2027, [neu("119,99"), ben("120,00")]), /was dann für den mittelbar Berechtigten gilt, ist offen/i);
  bricht(() => av(2027, [person(), ben("120,00")]), /„Ben“ bekommt hier keine Zulage.*für „Ada“ noch altes \(§ 90 Abs\. 2 Satz 7 EStG\)/);
  // Auch wenn nur Ben für seinen alten Vertrag neues Recht erklärt hat
  bricht(() => av(2027, [person(), mittelbar("120,00", { erklaerungNeuesRecht: true })]), /„Ben“ bekommt hier keine Zulage/);
  // Erklärt Ada neues Recht, gilt es für beide: 540 und 175
  const erklaert = av(2027, [person({ erklaerungNeuesRecht: true, einnahmenVorjahr: null, vertraege: vertraege("1800,00") }), ben("120,00")]);
  assert.deepEqual(erklaert.personen.map((p) => [p.recht, p.zulageCent]), [["neu", 54000], ["neu", 17500]]);
});

test("2027: alter Vertrag bleibt beim alten Recht, bis ein neuer kommt oder es erklärt ist", () => {
  const alt = av(2027, [person()]);
  assert.deepEqual([eins(alt).recht, alt.zulageCent, alt.abzugCent], ["alt", 17500, 210000]);
  const erklaert = av(2027, [person({ erklaerungNeuesRecht: true, einnahmenVorjahr: null, vertraege: vertraege("1800,00") })]);
  assert.deepEqual([eins(erklaert).recht, erklaert.zulageCent, erklaert.offen.some((o) => o.includes("nicht eindeutig"))], ["neu", 54000, false]);
  const dazu = av(2027, [person({ einnahmenVorjahr: null, vertraege: [...vertraege("600,00"), { abgeschlossen: "2027-06-01", beitrag: "600,00" }] })]);
  // 180 + 25 % von 840 = 390
  assert.deepEqual([eins(dazu).recht, dazu.zulageCent, dazu.offen.some((o) => o.includes("nicht eindeutig"))], ["neu", 39000, true]);
  // Ein am 31.12.2026 geschlossener Vertrag ist noch alt
  assert.equal(eins(av(2027, [person({ vertraege: [{ abgeschlossen: "2026-12-31", beitrag: "1925,00" }] })])).recht, "alt");
  // Der mittelbar Geförderte folgt dem Partner
  const paar = av(2027, [neu("1800,00"), mittelbar("120,00")]);
  assert.deepEqual(paar.personen.map((p) => [p.recht, p.zulageCent]), [["neu", 54000], ["neu", 17500]]);
});

test("Vergleich mit eigenem zu versteuernden Einkommen", () => {
  // 2025: 30.000 → z = 1,2557: 4.303. 27.900 → z = 1,0457: (184,71 + 2.397) × 1,0457 + 1.015,13 = 3.714,83. Erspart 589, davon 175 Zulage
  const a = av(2025, [person()], [], { zuVersteuerndesEinkommen: "30000,00" });
  assert.deepEqual(a.vergleich, { guenstiger: "abzug", steuerOhneAbzugCent: 430300, steuerMitAbzugCent: 371400, ersparnisCent: 58900, zusaetzlichCent: 41400, aufteilung: [{ name: "Ada", betragCent: 41400 }] });
  const ohne = av(2025, [person()], [], { zuVersteuerndesEinkommen: "12096,00" });
  assert.deepEqual([ohne.vergleich?.guenstiger, ohne.vergleich?.ersparnisCent, ohne.vergleich?.aufteilung], ["zulage", 0, null]);
  // Beispiel 2027, Tarif 2026: z = 4,2201 → 14.233, mit 2.340 weniger z = 3,9861 → 13.339. 894 - 540 = 354
  const b = berechneAnlageAv(leseAnlageAv(lies("anlage-av-2027.json")));
  assert.deepEqual([b.vergleich?.ersparnisCent, b.vergleich?.zusaetzlichCent, b.ausfuellhilfe.length], [89400, 35400, 0]);
});

test("Beamte: Der Hinweis schickt nicht zur Einkommensteuer, die hier abbricht", () => {
  const mit = (berechtigung: string): string => av(2025, [person({ berechtigung, einnahmenVorjahr: vorjahr("0,00", "53000,00") })], [], { zuVersteuerndesEinkommen: "30000,00" }).hinweise.join();
  assert.match(mit("besoldung"), /rechnet nicht für Beamte/);
  assert.match(mit("pflichtversichert"), /Genau rechnet der Befehl „est“/);
});

test("Unter dem Ergebnis steht nur, was es ändern kann", () => {
  const liste = umfang().find((u) => u.titel.startsWith("Anlage AV"))?.nichtUnterstuetzt ?? [];
  for (const punkt of [/lohnt/, /Mehr als zwei Verträge/]) {
    assert.ok(liste.some((t) => punkt.test(t)));
    assert.ok(![av(2025, [person()]), av(2027, [neu("1800,00")])].some((a) => a.nichtUnterstuetzt.some((t) => punkt.test(t))));
  }
});

test("Ausfüllhilfe nennt die Zeilen von 2025, für 2026 bleiben sie offen", () => {
  const felder = (jahr: number) => av(jahr, [person({ einnahmenVorjahr: vorjahr("53000,90", "100,00"), vertraege: vertraege("1925,00") }), mittelbar("60,00")], [kind("Lea", "2015-01-01", "Ben")]).ausfuellhilfe.map((e) => [e.zeile, e.kennzahl, e.eingabe]);
  assert.deepEqual(felder(2025), [[4, "106", "1"], [5, "100", "53000"], [6, "101", "100"], [14, "306", "2"], [26, "501", "2"]]);
  assert.ok(felder(2026).every(([zeile, kennzahl]) => zeile === null && kennzahl === null));
});

test("Was nicht geht, bricht ab", () => {
  for (const k of Object.keys(ANLAGE_AV_AUSSCHLUESSE)) bricht(() => av(2025, [person()], [], { ausschluss: { ...AUSSCHLUSS, [k]: true } }), new RegExp(`„${k}“.*nicht unterstützt`));
  bricht(() => av(2025, [person({ berechtigung: "selbststaendig" })]), /nach altem Recht nicht selbst gefördert/);
  bricht(() => av(2027, [person({ berechtigung: "versorgungswerk", einnahmenVorjahr: null })]), /nach altem Recht nicht selbst gefördert/);
  bricht(() => av(2027, [neu("1800,00", { berechtigung: "selbststaendig", geburtstag: "1960-12-31" })]), /67\. Geburtstag/);
  bricht(() => av(2025, [person({ einnahmenVorjahr: null })]), /Einnahmen aus 2024/);
  bricht(() => av(2025, [person({ erklaerungNeuesRecht: true })]), /erst ab 2027/);
  bricht(() => av(2025, [person(), mittelbar("59,99")]), /mindestens 60,00 €/);
  bricht(() => av(2025, [mittelbar("60,00")]), /nur, wenn genau der andere Partner/);
  bricht(() => av(2025, [person({ vertraege: [], einnahmenVorjahr: null }), mittelbar("60,00")]), /einen eigenen geförderten Vertrag/);
  bricht(() => av(2025, [person()], [], { veranlagung: "zusammen" }), /genau zwei Personen/);
  bricht(() => av(2025, [person({ vertraege: [], einnahmenVorjahr: null })]), /Es fehlt ein Vertrag/);
  bricht(() => av(2025, [person(), person({ name: "Ben", berechtigung: "keine", vertraege: [], einnahmenVorjahr: null })], [kind("Lea", "2015-01-01", "Ben")]), /„Ben“ hat keinen Vertrag/);
  bricht(() => av(2025, [person()], [kind("Lea", "2015-01-01", "Cleo")]), /Name einer Person/);
  bricht(() => av(2025, [person({ vertraege: [{ abgeschlossen: "2026-01-01", beitrag: "60,00" }] })]), /Vertrag ist von 2026/);
  bricht(() => av(2027, [neu("600,00", { vertraege: [1, 2, 3].map((m) => ({ abgeschlossen: `2027-0${m}-01`, beitrag: "600,00" })) })]), /Mehr als zwei Verträge/);
  bricht(() => av(2024, [person()]), /2024/);
  bricht(() => av(2025, [person({ unbekannt: 1 })]), /unbekannt/);
});

// Anschluss an die Einkommensteuer

const ANLAGEN = { betrieb: null, lohn: true, kapital: false, krypto: false, vermietung: [] };
const NULL = "0,00";
const estPerson = (rest: Felder = {}): Felder => ({
  name: "Ada", kirchensteuerpflichtig: false, anlagen: ANLAGEN, lohnersatz: NULL,
  altersvorsorge: { arbeitnehmeranteil: NULL, arbeitgeberanteil: NULL, gesetzlicheRente: NULL, versorgungswerk: NULL, basisrente: NULL },
  krankenversicherung: { art: "privat", beitraege: NULL, erstattet: NULL, zuschuss: NULL, wahlleistungen: NULL }, pflegeversicherung: { beitraege: NULL, erstattet: NULL, zuschuss: NULL },
  krankheitskostenAnspruch: false, weitereVorsorge: { arbeitslosigkeit: NULL, erwerbsunfaehigkeit: NULL, unfallHaftpflichtRisikoleben: NULL }, behinderung: null, hinterbliebenenPauschbetrag: false, gewerbesteuer: null, ...rest,
});
const estKind = (rest: Felder = {}): Felder => ({ name: "Lea", geboren: "2015-06-15", monate: 12, grundAb18: null, freibetraege: "voll", monateAlleinerziehend: 0, betreuungskosten: NULL, schulgeld: NULL, monateAuswaerts: 0, krankenversicherung: { kranken: NULL, pflege: NULL }, behinderung: null, ...rest });
const lohn = (jahr: number, brutto: string): string => JSON.stringify({
  ...JSON.parse(lies("familie-anlage-n-2025.json")), jahr, name: "Ada", arbeitswege: [], homeoffice: { tageOhneBetrieb: 0, tageOhneAnderenArbeitsplatz: 0 },
  lohnsteuerbescheinigungen: [{ arbeitgeber: "Test", steuerklasse: 1, bruttoarbeitslohn: brutto, lohnsteuer: NULL, solidaritaetszuschlag: NULL, kirchensteuer: NULL, lohnersatz: NULL, fahrtkostenSteuerfrei: NULL, fahrtkostenPauschal: NULL }],
});
const PAAR = { veranlagung: "zusammen", personen: [estPerson(), estPerson({ name: "Ben", anlagen: { ...ANLAGEN, lohn: false } })] };
const est = (jahr: number, brutto: string, rest: Felder, ...anlagen: string[]): Einkommensteuer => berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify({
  format: "steuern-einkommensteuer/1", jahr, ausschluss: Object.fromEntries(Object.keys(EST_AUSSCHLUESSE).map((k) => [k, false])), veranlagung: "einzeln", personen: [estPerson()], kinder: [],
  spenden: NULL, kirchensteuer: { gezahlt: NULL, erstattet: NULL }, belastungen: [], pflege: [], haushalt: { minijob: NULL, dienste: NULL, handwerker: NULL }, vorauszahlungen: { einkommensteuer: NULL, solidaritaetszuschlag: NULL }, ...rest,
})), [lohn(jahr, brutto), ...anlagen], "2027-01-15");

test("Einkommensteuer 2026: Der Abzug ist besser, die Zulage kommt zur Steuer und zum Soli", () => {
  // 81.230 - 1.230 - 36 = 79.964: 0,42 × 79.964 - 11.135,63 = 22.449. Mit 2.100 weniger: 77.864 → 21.567
  const e = est(2026, "81230,00", {}, text(2026, [person()]));
  assert.deepEqual(e.anlageAv, { guenstiger: "abzug", abzugCent: 210000, zulageCent: 17500, ersparnisCent: 88200, ermaessigungEntscheidet: false, zusaetzlichCent: 70700, aufteilung: [{ name: "Ada", betragCent: 70700 }] });
  assert.deepEqual([e.zuVersteuernCent, e.tariflicheSteuerCent, e.einkommensteuerCent], [7786400, 2156700, 2174200]);
  // 11,9 % von 21.742 - 20.350 = 165,648
  assert.equal(e.solidaritaetszuschlagCent, 16564);
  assert.match(e.hinweise.join(), /auch beim Soli/);
  assert.ok(e.eintragungen.some((x) => x.formular === "Anlage AV" && x.zeile === null));
});

test("Einkommensteuer 2026: Parteispende mindert die Steuer vor der Zulage, der Abzug bleibt besser", () => {
  // 21.567 - 25 + 175 = 21.717. Soli: 11,9 % von 1.367 = 162,673
  const e = est(2026, "81230,00", { parteispenden: { parteien: "50,00", waehlervereinigungen: NULL, nachweise: true, ausgeschlosseneParteien: false } }, text(2026, [person()]));
  assert.deepEqual([e.anlageAv?.guenstiger, e.anlageAv?.ersparnisCent, e.einkommensteuerCent, e.solidaritaetszuschlagCent], ["abzug", 88200, 2171700, 16267]);
});

test("Einkommensteuer 2026: Paar mit Kind, Kinderfreibetrag und Abzug zusammen", () => {
  // 4 % von 50.000 = 2.000, minus 175 + 175 + 300 = 1.350. Abziehbar 1.350 + 60 + 650 = 2.060
  const datei = text(2026, [person({ vertraege: vertraege("1350,00"), einnahmenVorjahr: vorjahr("50000,00") }), mittelbar("60,00")], [kind("Lea")]);
  const e = est(2026, "101230,00", { ...PAAR, kinder: [estKind()] }, datei);
  // 100.000 - 72 - 2.060 - 9.756 = 88.112. Hälfte 44.056, z = 2,6257: 8.522, mal zwei 17.044
  assert.deepEqual([e.zuVersteuernCent, e.tariflicheSteuerCent, e.kindergeldCent], [8811200, 1704400, 310800]);
  // Ohne Abzug 90.172: Hälfte 45.086, z = 2,7287: 8.864, mal zwei 17.728. Erspart 684, mehr als 650
  // Gefördert 1.350 und 60: 95,74 % von 34 = 32,55
  assert.deepEqual(e.anlageAv, { guenstiger: "abzug", abzugCent: 206000, zulageCent: 65000, ersparnisCent: 68400, ermaessigungEntscheidet: false, zusaetzlichCent: 3400, aufteilung: [{ name: "Ada", betragCent: 3255 }, { name: "Ben", betragCent: 145 }] });
  assert.equal(e.einkommensteuerCent, 2080200); // 17.044 + 3.108 + 650
});

test("Einkommensteuer 2025, Beispiel Familie: Die Zulage ist besser, die Steuer bleibt gleich", () => {
  const anlagen = ["familie-anlage-n-2025.json", "atelier-2025.json", "vermietung-2025.json"].map(lies);
  const [ohne, mit] = [[], [lies("anlage-av-2025.json")]].map((x) => berechneEinkommensteuer(leseEinkommensteuer(lies("familie-einkommensteuer-2025.json")), [...anlagen, ...x], "2027-01-15"));
  // 53.017 - 2.160 = 50.857. Hälfte 25.428, z = 0,7985: 3.041, mal zwei 6.082. 6.666 - 6.082 = 584, weniger als 950
  assert.deepEqual([mit?.anlageAv?.guenstiger, mit?.anlageAv?.ersparnisCent, mit?.anlageAv?.zulageCent], ["zulage", 58400, 0]);
  assert.deepEqual([mit?.einkommensteuerCent, mit?.abschluss], [ohne?.einkommensteuerCent, ohne?.abschluss]);
  assert.equal(mit?.abschluss.summeCent, -153400);
  assert.ok(mit?.eintragungen.some((x) => x.formular === "Anlage Kind: Lea" && x.kennzahl === "501" && x.eingabe === "1"));
  assert.equal(ohne?.anlageAv, null);
});

test("Einkommensteuer: Der Abzug entfällt, wenn die Steuer mit ihm höher wäre (BFH, X R 11/21)", () => {
  // 17.230 - 1.230 - 36 = 15.964 → 681, mit 2.100 weniger 13.864 → 276. Nach Tarif 405 gespart, mehr als 175.
  const wenig = text(2025, [person({ einnahmenVorjahr: vorjahr("16000,00") })]);
  const mit = (handwerker: string): unknown[] => {
    const e = est(2025, "17230,00", { haushalt: { minijob: NULL, dienste: NULL, handwerker } }, wenig);
    return [e.anlageAv?.guenstiger, e.anlageAv?.ersparnisCent, e.anlageAv?.ermaessigungEntscheidet, e.einkommensteuerCent];
  };
  assert.deepEqual(mit(NULL), ["abzug", 40500, false, 45100]); // 276 + 175
  // 20 % von 2.500 = 500. Ohne Abzug 681 - 500 = 181. Mit Abzug bleiben von 276 null, dazu 175: 175 ist weniger
  assert.deepEqual(mit("2500,00"), ["abzug", 18100, false, 17500]);
  // 20 % von 2.600 = 520. Ohne Abzug 161, mit Abzug wieder 175: Der Abzug entfällt
  assert.deepEqual(mit("2600,00"), ["zulage", 16100, true, 16100]);
  // 1.200 bringen die Steuer schon ohne Abzug auf null
  assert.deepEqual(mit("6000,00"), ["zulage", 0, true, 0]);
  const e = est(2025, "17230,00", { haushalt: { minijob: NULL, dienste: NULL, handwerker: "2600,00" } }, wenig);
  assert.match(e.hinweise.join(), /X R 11\/21/);
  assert.doesNotMatch(e.hinweise.join(), /eigener Schluss/);
});

test("Günstigerprüfung mit den Zahlen aus dem Urteil X R 11/21", () => {
  // Tarif 622 ohne und 355 mit Abzug, Ermäßigung 515, Zulage 154. Festzusetzen: 107 ohne, 0 + 154 mit Abzug
  const a = { ...av(2025, [person()]), zulageCent: 15400 };
  const stand = (tarif: number, fest: number) => ({ tariflicheSteuerCent: tarif, festzusetzenCent: fest, kinder: [], kapitalImTarif: false });
  const e = pruefeGuenstiger(a, stand(62200, 10700), stand(35500, 0));
  assert.deepEqual([e.guenstiger, e.ermaessigungEntscheidet, e.zulageCent, e.abzugCent], ["zulage", true, 0, 0]);
});

test("Abbruch, wenn die Reihenfolge bei Kindern oder Kapitalerträgen entscheidet", () => {
  // Zulage 650. Der Abzug spart 660. Lea: ohne Abzug spart der Freibetrag 3.110, mit Abzug 3.090, Kindergeld 3.108.
  // Andere Reihenfolge: bis zu 18 € weniger, also 642. Dann wäre die Zulage besser.
  const a = av(2026, [person({ vertraege: vertraege("1350,00"), einnahmenVorjahr: vorjahr("50000,00") }), mittelbar("60,00")], [kind("Lea")]);
  const stand = (steuer: number, ersparnis: number, kapitalImTarif = false) => ({ tariflicheSteuerCent: steuer - (ersparnis > 310800 ? 310800 : 0), festzusetzenCent: steuer, kinder: [{ name: "Lea", ersparnisCent: ersparnis, kindergeldCent: 310800, freibetragBesser: ersparnis > 310800 }], kapitalImTarif });
  bricht(() => pruefeGuenstiger(a, stand(2000000, 311000), stand(1934000, 309000)), /zuerst die Kinderfreibeträge/);
  // Ist der Abstand groß genug, ist die Reihenfolge egal: 700 - 18 = 682
  assert.equal(pruefeGuenstiger(a, stand(2000000, 311000), stand(1930000, 309000)).guenstiger, "abzug");
  // Genau gleich viel: Es bleibt bei der Zulage
  assert.equal(pruefeGuenstiger(a, stand(2000000, 300000), stand(1935000, 300000)).guenstiger, "zulage");
  bricht(() => pruefeGuenstiger(a, stand(2000000, 300000), stand(1900000, 300000, true)), /normale Tarif besser/);
  const kap = JSON.stringify({ ...JSON.parse(lies("anlage-kap-2026.json")), name: "Ada" });
  bricht(() => est(2026, "26000,00", { personen: [estPerson({ anlagen: { ...ANLAGEN, kapital: true } })] }, kap, text(2026, [person()])), /normale Tarif besser/);
});

test("Einkommensteuer: Datei zur Anlage AV muss passen", () => {
  bricht(() => est(2026, "50000,00", {}, text(2025, [person()])), /für 2026, die Datei zur Anlage AV für 2025/);
  bricht(() => est(2025, "50000,00", {}, text(2025, [person()]), text(2025, [person()])), /nur eine Datei zur Anlage AV/);
  bricht(() => est(2025, "50000,00", PAAR, text(2025, [person()])), /dieselben Personen/);
  bricht(() => est(2025, "50000,00", { kinder: [estKind()] }, text(2025, [person()])), /fehlt das Kind „Lea“/);
  bricht(() => est(2025, "50000,00", { kinder: [estKind()] }, text(2025, [person()], [kind("Lea", "2015-06-16")])), /anderen Geburtstag/);
  bricht(() => est(2025, "50000,00", {}, text(2025, [person()], [kind("Lea")])), /fehlt in der Einkommensteuerdatei/);
});
