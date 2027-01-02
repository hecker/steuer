import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PROJEKT_AUSSCHLUESSE, type Projektvergleich, type Projektweg, type Projektwegname, VORHANDENE_AUSSCHLUESSE, berechneProjektvergleich } from "../src/index.ts";

type Felder = Record<string, unknown>;
type Teile = { projekt?: Felder; person?: Felder; eigeneFirma?: Felder | null; tochter?: Felder | null; holding?: Felder | null; vorhandeneGmbh?: Felder | null } & Felder;
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const nein = (fragen: object): Felder => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const GMBH = { rechtsform: "gmbh", stammkapital: "25000,00", hebesatz: 410 };
const FIRMA = { ...GMBH, gruendungskosten: "0,00", laufendeKosten: "0,00" };
const HOLDING = { ...GMBH, gibtEsSchon: false, gruendungskosten: "0,00", mehrkosten: "0,00" };
const nullen = (n: number): string[] => Array.from({ length: n }, () => "0,00");

/** Alle vier Wege ohne Kosten. Ohne das Projekt: 60.000 Einkünfte, 10.000 Abzüge, zu versteuern 50.000. */
function datei(gewinne: string[], t: Teile = {}): string {
  const { projekt, person, eigeneFirma, tochter, holding, vorhandeneGmbh, ...oben } = t;
  const oderNull = (basis: Felder, x: Felder | null | undefined): Felder | null => (x === null ? null : { ...basis, ...x });
  return JSON.stringify({
    format: "steuern-projektvergleich/1", name: "Test", startjahr: 2027,
    projekt: { art: "gewerbe", hebesatz: 410, gewinne, verkauf: null, ...projekt },
    person: { zusammenveranlagung: false, einkuenfte: "60000,00", abzuege: "10000,00", eigenerLohn: true, kinder: [], freierPauschbetrag: "1000,00", teileinkuenfte: false, krankenversicherung: "pflichtversichert", ...person },
    einzelunternehmen: { laufendeKosten: "0,00" }, privatAnteil: "0", gehalt: { jeJahr: nullen(gewinne.length), ohneSozialversicherung: true },
    eigeneFirma: oderNull(FIRMA, eigeneFirma), tochter: oderNull(FIRMA, tochter), holding: oderNull(HOLDING, holding),
    vorhandeneGmbh: oderNull({
      ...GMBH, anteil: "100", inhaber: "ich", gewinneOhneProjekt: nullen(gewinne.length), verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", verlustInBilanz: "0,00", mehrkosten: "0,00", ausschluss: nein(VORHANDENE_AUSSCHLUESSE),
    }, vorhandeneGmbh),
    ausschluss: nein(PROJEKT_AUSSCHLUESSE), ...oben,
  });
}
const rechne = (gewinne: string[], t: Teile = {}): Projektvergleich => berechneProjektvergleich(datei(gewinne, t));
const weg = (v: Projektvergleich, name: Projektwegname): Projektweg => v.wege.find((w) => w.weg === name)!;
const bricht = (inhalt: string, muster: RegExp): void => assert.throws(() => berechneProjektvergleich(inhalt), (f: Error) => muster.test(f.message) || assert.fail(f.message));

test("Projektvergleich: Anlaufverlust neben dem Gehalt", () => {
  const v = rechne(["-20000,00"]);
  // z = (50.000 − 17.799) / 10.000 = 3,2201: (173,10 z + 2.397) z + 1.034,87 = 10.548,3. Mit 30.000: z = 1,2201 → 4.217,1. Gespart 6.331.
  const e = weg(v, "einzelunternehmen");
  assert.deepEqual([e.summe.privateSteuerCent, e.bleibtCent, e.verlustEinkommenCent, e.verlustGewerbesteuerCent], [-633_100, -1_366_900, 0, 2_000_000]);
  // In jeder Firma bleibt der Verlust liegen.
  for (const name of ["eigene-firma", "tochter", "vorhandene-gmbh"] as const) {
    assert.deepEqual([weg(v, name).bleibtCent, weg(v, name).summe.privateSteuerCent, weg(v, name).verlustEinkommenCent], [-2_000_000, 0, 2_000_000], name);
  }
  assert.equal(v.raenge[0]!.vorn, "einzelunternehmen");
  assert.match(v.kippgrenzeFehlt!, /keinem Jahr/);
  assert.ok(v.hinweise.some((h) => h.includes("H 15.3 EStH")));
});

test("Projektvergleich: Verlust höher als das Gehalt geht in das nächste Jahr", () => {
  // 2027: 60.000 − 80.000 = −20.000, Steuer 0, gespart 10.548. Die Abzüge von 10.000 wirken nicht mehr.
  // 2028: 60.000 + 30.000 − 20.000 − 10.000 = 60.000: z = 4,2201 → 14.233,2. Dazu 3.685. Gewerbeverlust 80.000 − 30.000 = 50.000.
  const e = weg(rechne(["-80000,00", "30000,00"]), "einzelunternehmen");
  assert.deepEqual(e.jahre.map((j) => j.privateSteuerCent), [-1_054_800, 368_500]);
  assert.deepEqual([e.summe.betriebssteuernCent, e.verlustEinkommenCent, e.verlustGewerbesteuerCent], [0, 0, 5_000_000]);
});

test("Projektvergleich: Gewinn mit Freibetrag, Anrechnung und Ausschüttung auf jedem Weg", () => {
  const v = rechne(["50000,00"], { privatAnteil: "100" });
  // Gewerbesteuer: 25.500 × 3,5 % = 892,50 → 892 × 410 % = 3.657,20. ESt auf 100.000: 30.864 − 4 × 892 = 27.296. Soli 6.946 × 11,9 % = 826,57.
  // 27.296 + 826,57 − 10.548 = 17.574,57
  const e = weg(v, "einzelunternehmen");
  assert.deepEqual([e.summe.betriebssteuernCent, e.summe.privateSteuerCent, e.bleibtCent], [365_720, 1_757_457, 2_876_823]);
  // GmbH: 7.500 + 412,50 + 1.750 × 410 % = 15.087,50. Ausschüttung 34.912,50, nach Pauschbetrag 33.912,50 × 25 % = 8.478,13, Soli 466,29.
  const g = weg(v, "eigene-firma");
  assert.deepEqual([g.summe.betriebssteuernCent, g.summe.privateSteuerCent, g.summe.privatCent, g.spaetereSteuerCent], [1_508_750, 894_442, 2_596_808, 0]);
  // Holding: 5 % von 34.912,50 = 1.745,63. 261 + 14,35 + 59 × 410 % (241,90) = 517,25. Es bleiben 34.395,25, darauf 8.348,81 + 459,18.
  const t = weg(v, "tochter");
  assert.deepEqual([t.summe.betriebssteuernCent, t.summe.privateSteuerCent, t.summe.privatCent], [1_560_475, 880_799, 2_558_726]);
  assert.equal(weg(v, "vorhandene-gmbh").bleibtCent, g.bleibtCent);
  // Bleibt alles in der Firma, fehlt dieselbe Steuer erst am Ende.
  const spaeter = weg(rechne(["50000,00"]), "eigene-firma");
  assert.deepEqual([spaeter.bleibtCent, spaeter.spaetereSteuerCent, spaeter.allesPrivatCent], [3_491_250, 894_442, 2_596_808]);
});

test("Projektvergleich: Freibetrag der Gewerbesteuer genau an der Grenze", () => {
  // 24.599 wird auf 24.500 abgerundet, 24.600 lässt 100 übrig: 3,50 → 3 × 410 % = 12,30
  assert.equal(weg(rechne(["24599,00"]), "einzelunternehmen").summe.betriebssteuernCent, 0);
  assert.equal(weg(rechne(["24600,00"]), "einzelunternehmen").summe.betriebssteuernCent, 1_230);
  // Ein freier Beruf zahlt keine, die GmbH mit derselben Arbeit schon.
  const frei = rechne(["50000,00"], { projekt: { art: "freier-beruf", hebesatz: null } });
  assert.deepEqual([weg(frei, "einzelunternehmen").summe.betriebssteuernCent, weg(frei, "eigene-firma").summe.betriebssteuernCent], [0, 1_508_750]);
});

test("Projektvergleich: Ehepaar mit Kind, Freibetrag statt Kindergeld", () => {
  // Ohne: 90.000 − 9.756 = 80.244, je 40.122 → 7.248, zusammen 14.496 + 3.108 Kindergeld = 17.604. Mit 50.000 mehr: je 65.122 → 16.254, 32.508 + 3.108 = 35.616.
  const v = rechne(["50000,00"], { projekt: { art: "freier-beruf", hebesatz: null }, person: { zusammenveranlagung: true, einkuenfte: "100000,00", kinder: [{ freibetraege: "voll" }] } });
  assert.deepEqual([weg(v, "einzelunternehmen").summe.privateSteuerCent, weg(v, "einzelunternehmen").bleibtCent], [1_801_200, 3_198_800]);
});

test("Projektvergleich: Gehalt aus der Firma", () => {
  // 12.000 − 1.230 = 10.770. ESt auf 60.770: z = 4,2971 → 14.531,3. Dazu 3.983. Mit anderem eigenen Lohn ist der Pauschbetrag weg: 62.000, z = 4,4201 → 15.011,7, dazu 4.463.
  const gehalt = { jeJahr: ["12000,00"], ohneSozialversicherung: true };
  const ohneLohn = weg(rechne(["12000,00"], { gehalt, person: { eigenerLohn: false } }), "eigene-firma").summe;
  assert.deepEqual([ohneLohn.betriebssteuernCent, ohneLohn.privateSteuerCent, ohneLohn.privatCent], [0, 398_300, 801_700]);
  assert.equal(weg(rechne(["12000,00"], { gehalt }), "eigene-firma").summe.privateSteuerCent, 446_300);
  bricht(datei(["12000,00"], { gehalt: { ...gehalt, ohneSozialversicherung: false } }), /Sozialversicherung anfällt/);
  bricht(datei(["12000,00"], { gehalt, vorhandeneGmbh: { anteil: "49" } }), /unter 50 %/);
});

test("Projektvergleich: UG legt ein Viertel zurück, erst nach einem alten Verlust", () => {
  // 34.912,50 × 25 % = 8.728,13 bleiben in der Firma
  const ug = { rechtsform: "ug", stammkapital: "1000,00" };
  assert.deepEqual([weg(rechne(["50000,00"], { privatAnteil: "100", eigeneFirma: ug }), "eigene-firma").summe.inFirmaCent], [872_813]);
  // Verlust 20.000, dann 50.000: zu versteuern 30.000 mit 14 %: 4.200 + 231 + 1.050 × 410 % (4.305) = 8.736. Überschuss 41.264 − 20.000 = 21.264, Rücklage 5.316, ausgeschüttet 15.948.
  const v = weg(rechne(["-20000,00", "50000,00"], { privatAnteil: "100", eigeneFirma: ug }), "eigene-firma");
  assert.deepEqual([v.jahre[1]!.betriebssteuernCent, v.summe.inFirmaCent, v.zuschussCent], [873_600, 531_600, 1_900_000]);
  assert.equal(v.summe.privatCent + v.summe.privateSteuerCent, 1_594_800);
});

test("Projektvergleich: Verkauf am Ende", () => {
  const v = rechne(["0,00"], { projekt: { verkauf: { preis: "100000,00", ab55OderBerufsunfaehig: false } } });
  // Fünftelregelung: 5 × (18.264 auf 70.000 − 10.548) = 38.580. Soli auf 49.128: 5,5 % = 2.702,04. Keine Gewerbesteuer.
  assert.deepEqual([weg(v, "einzelunternehmen").summe.betriebssteuernCent, weg(v, "einzelunternehmen").bleibtCent], [0, 5_871_796]);
  // § 17: 60.000, kein Freibetrag mehr. ESt auf 110.000 = 35.064, dazu 24.516. Soli 14.714 × 11,9 % = 1.750,96.
  assert.deepEqual([weg(v, "eigene-firma").bleibtCent, weg(v, "eigene-firma").spaetereSteuerCent], [7_373_304, 0]);
  // Holding: 5.000 × 15 % = 750 + 41,25 + 175 × 410 % (717,50) = 1.508,75
  assert.equal(weg(v, "tochter").bleibtCent, 9_849_125);
  // GmbH verkauft selbst: 15.000 + 825 + 14.350 = 30.175
  assert.equal(weg(v, "vorhandene-gmbh").bleibtCent, 6_982_500);
  bricht(datei(["0,00"], { projekt: { verkauf: { preis: "100000,00", ab55OderBerufsunfaehig: true } } }), /ab 55 Jahren/);
});

test("Projektvergleich: Alter Verlust mit Mindestbesteuerung, 70 % bis 2027 und 60 % ab 2028", () => {
  const alt = { verlustvortragKoerperschaftsteuer: "2000000,00", verlustvortragGewerbesteuer: "2000000,00", verlustInBilanz: "0,00", hebesatz: 400 };
  const steuern = (gewinne: string[]): number => weg(rechne(gewinne, { vorhandeneGmbh: alt }), "vorhandene-gmbh").summe.betriebssteuernCent;
  assert.equal(steuern(["1000000,00"]), 0);
  // 2027: 300.000 × 15 % = 45.000 + 2.475. Gewerbesteuer 400.000 × 3,5 % × 400 % = 56.000
  assert.equal(steuern(["2000000,00"]), 10_347_500);
  // 2028: 400.000 × 14 % = 56.000 + 3.080 + 56.000
  assert.equal(steuern(["0,00", "2000000,00"]), 11_508_000);
});

test("Projektvergleich: Beispiel mit altem Verlust, Mitgesellschafter und wegfallendem Verlust", () => {
  const v = berechneProjektvergleich(lies("projektvergleich-verlust-2027.json"));
  const g = weg(v, "vorhandene-gmbh");
  // 2029: 89.000. Körperschaftsteuer nach 12.000 Restverlust: 77.000 × 13 % = 10.010 + 550,55. Gewerbesteuer nach 2.000: 3.045 × 400 % = 12.180.
  assert.deepEqual(g.jahre.map((j) => j.betriebssteuernCent), [0, 0, 2_274_055]);
  // Meins: 80 % von 29.000 + 59.000 + 66.259,45 = 123.407,56. Der Rest gehört den anderen.
  assert.deepEqual([g.summe.inFirmaCent, g.summe.andereCent], [12_340_756, 3_085_189]);
  // Ohne alten Verlust: 2027 4.350 + 239,25 + 1.015 × 4 = 8.649,25. 2028 8.260 + 454,30 + 2.065 × 4 = 16.974,30. 2029 11.570 + 636,35 + 3.115 × 4 = 24.666,35. Zusammen 50.289,90.
  assert.equal(v.alterVerlust!.ersparnisCent, 5_028_990 - 2_274_055);
  // (177.000 − 50.289,90) × 80 %
  assert.equal(v.alterVerlust!.ohneVerlust.bleibtCent, 10_136_808);
  assert.deepEqual(g.ohneProjekt, { verlustEinkommenCent: 10_000_000, verlustGewerbesteuerCent: 9_000_000 });
  assert.equal(weg(v, "eigene-firma").bleibtCent, 11_889_590);
});

test("Projektvergleich: Verlust in der Bilanz sperrt die Ausschüttung, fremde Gewinne zählen nicht als eigene", () => {
  const v = weg(rechne(["50000,00"], { privatAnteil: "100", vorhandeneGmbh: { verlustInBilanz: "40000,00" } }), "vorhandene-gmbh");
  assert.deepEqual([v.summe.privatCent, v.summe.inFirmaCent], [0, 3_491_250]);
  // Mit 20.000 Verlust sind 14.912,50 frei.
  assert.equal(weg(rechne(["50000,00"], { privatAnteil: "100", vorhandeneGmbh: { verlustInBilanz: "20000,00" } }), "vorhandene-gmbh").summe.inFirmaCent, 2_000_000);
  // Verdient die GmbH ohnehin 100.000, ist nur der Unterschied gezeigt: wieder 15.087,50 Steuern.
  assert.equal(weg(rechne(["50000,00"], { vorhandeneGmbh: { gewinneOhneProjekt: ["100000,00"] } }), "vorhandene-gmbh").summe.betriebssteuernCent, 1_508_750);
});

test("Projektvergleich: Jeder Euro ist auf jedem Weg und in jedem Jahr verteilt", () => {
  const faelle: string[] = [
    lies("projektvergleich-2027.json"), lies("projektvergleich-verlust-2027.json"),
    datei(["-30000,00", "20000,00", "90000,33"], {
      privatAnteil: "60", gehalt: { jeJahr: ["0,00", "5000,00", "12000,00"], ohneSozialversicherung: true }, person: { teileinkuenfte: true }, projekt: { verkauf: { preis: "250000,00", ab55OderBerufsunfaehig: false } },
      eigeneFirma: { rechtsform: "ug", stammkapital: "500,00", gruendungskosten: "900,00", laufendeKosten: "2000,00" }, holding: { rechtsform: "ug", stammkapital: "1000,00", gibtEsSchon: true, mehrkosten: "700,00" },
      vorhandeneGmbh: { inhaber: "meine-holding", anteil: "66,67", verlustInBilanz: "10000,00", verlustvortragKoerperschaftsteuer: "12000,00", verlustvortragGewerbesteuer: "9000,00", mehrkosten: "500,00", gewinneOhneProjekt: ["5000,00", "-3000,00", "8000,00"] },
    }),
  ];
  for (const f of faelle) for (const w of berechneProjektvergleich(f).wege) for (const x of [...w.jahre, w.summe]) {
    assert.equal(x.kostenCent + x.betriebssteuernCent + x.privateSteuerCent + x.andereCent + x.privatCent + x.inFirmaCent + x.inHoldingCent, x.projektCent, w.weg);
  }
});

/** Zweiter Rechenweg für die Kippgrenze, in Euro und ohne den Rechenkern: ein Jahr Verlust von 20.000, danach gleiche Gewinne. */
const est = (zvE: number): number => {
  const x = Math.floor(zvE);
  if (x <= 12_348) return 0;
  if (x <= 17_799) { const y = (x - 12_348) / 1e4; return Math.floor((914.51 * y + 1400) * y); }
  if (x <= 69_878) { const z = (x - 17_799) / 1e4; return Math.floor((173.1 * z + 2397) * z + 1034.87); }
  return Math.floor(x <= 277_825 ? 0.42 * x - 11_135.63 : 0.45 * x - 19_470.38);
};
const SAETZE = [0.14, 0.13, 0.12, 0.11, 0.1, 0.1, 0.1, 0.1, 0.1];
const mitSoli = (steuer: number): number => steuer + Math.max(0, Math.min(steuer * 0.055, (steuer - 20_350) * 0.119));
function selbststaendig(g: number, jahre: number, hebesatz: number): number {
  const heute = mitSoli(est(50_000));
  let rest = -20_000 + heute - mitSoli(est(30_000));
  let verlust = 20_000;
  for (let i = 0; i < jahre; i++) {
    const abzug = Math.min(verlust, g);
    verlust -= abzug;
    const mess = Math.floor(Math.max(Math.floor((g - abzug) / 100) * 100 - 24_500, 0) * 0.035 + 1e-9);
    const gewst = mess * hebesatz / 100;
    const tarif = est(50_000 + g);
    const anrechnung = Math.min(4 * mess, Math.ceil(gewst - 1e-9), Math.ceil(tarif * g / (60_000 + g)));
    rest += g - gewst - (mitSoli(tarif - (gewst > 0 ? anrechnung : 0)) - heute);
  }
  return rest;
}
function gmbh(g: number, jahre: number, hebesatz: number, auszahlen: boolean): number {
  let gewinn = -23_000;
  let verlust = 23_000;
  for (const satz of SAETZE.slice(0, jahre)) {
    const ergebnis = g - 3000;
    const abzug = Math.min(verlust, Math.max(ergebnis, 0));
    verlust += Math.max(-ergebnis, 0) - abzug;
    const zu = Math.max(ergebnis, 0) - abzug;
    gewinn += ergebnis - Math.floor(zu * satz + 1e-9) * 1.055 - Math.floor(Math.floor(zu / 100) * 3.5 + 1e-9) * hebesatz / 100;
  }
  // Auf so hohe Einkommen ist der persönliche Steuersatz nie günstiger als 26,375 %.
  return auszahlen ? gewinn - Math.max(gewinn - 1000, 0) * 0.26375 : gewinn;
}

test("Projektvergleich: Die Kippgrenze stimmt mit einem zweiten Rechenweg überein", () => {
  // Nach vier Gewinnjahren kippt es nur, wenn das Geld in der Firma bleibt, nach neun und mit dem niedrigsten Hebesatz auch mit Auszahlung.
  for (const [jahre, hebesatz, kippt] of [[4, 410, [true, false]], [9, 280, [true, true]]] as const) {
    const v = rechne(["-20000,00", ...Array.from({ length: jahre }, () => "60000,00")], { projekt: { hebesatz }, eigeneFirma: { laufendeKosten: "3000,00", hebesatz }, tochter: null, holding: null, vorhandeneGmbh: null });
    // Erst stimmen die Werte selbst, bis auf Rundung in Cent.
    assert.ok(Math.abs(weg(v, "einzelunternehmen").bleibtCent / 100 - selbststaendig(60_000, jahre, hebesatz)) < 0.2);
    assert.ok(Math.abs(weg(v, "eigene-firma").bleibtCent / 100 - gmbh(60_000, jahre, hebesatz, false)) < 0.2);
    assert.ok(Math.abs(weg(v, "eigene-firma").allesPrivatCent / 100 - gmbh(60_000, jahre, hebesatz, true)) < 0.2);
    for (const i of [0, 1] as const) {
      // Jeder Schritt von 100 € bis 500.000 €, der letzte Wechsel zählt.
      const vorn = Array.from({ length: 5001 }, (_, k) => gmbh(k * 100, jahre, hebesatz, i === 1) > selbststaendig(k * 100, jahre, hebesatz));
      const grenzen = vorn.flatMap((x, k) => (k > 0 && x !== vorn[k - 1] ? [k * 10_000] : []));
      const { abschnitte } = v.kippgrenzen[i]!;
      assert.equal(grenzen.length > 0, kippt[i]);
      assert.deepEqual(abschnitte, [{ ab: 0, vorn: "einzelunternehmen" }, ...(kippt[i] ? [{ ab: grenzen.at(-1), vorn: "eigene-firma" }] : [])]);
    }
  }
});

test("Projektvergleich: Auch mit altem Verlust stimmt die Kippgrenze mit einem zweiten Rechenweg überein", () => {
  // Gewinne im Verhältnis 1 : 2 : 3, im Durchschnitt g. Alles bleibt in der Firma, 400 % Hebesatz.
  const firmensteuer = (kst: number, gewst: number, satz: number): number => Math.floor(kst * satz + 1e-9) * 1.055 + Math.floor(Math.floor(gewst / 100) * 3.5 + 1e-9) * 4;
  const firma = (g: number, erstesJahr: number, kosten: number, kst: number, gewst: number): number => [0.5, 1, 1.5].reduce((summe, teil, i) => {
    const x = g * teil - kosten - (i === 0 ? erstesJahr : 0);
    const [abzugK, abzugG] = [Math.min(kst, Math.max(x, 0)), Math.min(gewst, Math.max(x, 0))];
    kst += Math.max(-x, 0) - abzugK;
    gewst += Math.max(-x, 0) - abzugG;
    return summe + x - firmensteuer(Math.max(x, 0) - abzugK, Math.max(x, 0) - abzugG, [0.15, 0.14, 0.13][i]!);
  }, 0);
  const allein = (g: number): number => [0.5, 1, 1.5].reduce((summe, teil) => {
    const x = g * teil;
    const mess = Math.floor(Math.max(Math.floor(x / 100) * 100 - 24_500, 0) * 0.035 + 1e-9);
    const tarif = est(32_000 + x);
    return summe + x - mess * 4 - (mitSoli(tarif - Math.min(mess * 4, Math.ceil(tarif * x / (40_000 + x)))) - est(32_000));
  }, 0);
  const wege = (g: number): [string, number][] => [["einzelunternehmen", allein(g)], ["eigene-firma", firma(g, 2000, 4000, 0, 0)], ["vorhandene-gmbh", firma(g, 0, 1000, 100_000, 90_000) * 0.8]];
  const v = berechneProjektvergleich(lies("projektvergleich-verlust-2027.json"));
  for (const [name, wert] of wege(60_000)) assert.ok(Math.abs(weg(v, name as Projektwegname).bleibtCent / 100 - wert) < 0.1, name);
  const vorn = Array.from({ length: 5001 }, (_, k) => wege(k * 100).reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  const wechsel = vorn.flatMap((x, k) => (k === 0 || x !== vorn[k - 1] ? [{ ab: k * 10_000, vorn: x }] : []));
  assert.deepEqual(v.kippgrenzen[0]!.abschnitte, wechsel);
});

test("Projektvergleich: Die Grenze beim privaten Anteil stimmt mit einzelnen Läufen überein", () => {
  const d = JSON.parse(lies("projektvergleich-2027.json"));
  const [, , k] = berechneProjektvergleich(JSON.stringify(d)).kippgrenzen;
  assert.equal(k!.was, "privat-anteil");
  for (let i = 1; i < k!.abschnitte.length; i++) {
    const vornBei = (p: number): string => berechneProjektvergleich(JSON.stringify({ ...d, privatAnteil: String(p) })).raenge[0]!.vorn;
    const a = k!.abschnitte[i]!;
    assert.deepEqual([vornBei(a.ab - 1), vornBei(a.ab)], [k!.abschnitte[i - 1]!.vorn, a.vorn]);
  }
  assert.equal(k!.abschnitte.length, 2);
});

test("Projektvergleich: Unsichere Fälle brechen ab", () => {
  for (const [frage, text] of Object.entries(PROJEKT_AUSSCHLUESSE)) bricht(datei(["1000,00"], { ausschluss: { ...nein(PROJEKT_AUSSCHLUESSE), [frage]: true } }), new RegExp(text.slice(0, 20)));
  for (const frage of Object.keys(VORHANDENE_AUSSCHLUESSE)) bricht(datei(["1000,00"], { vorhandeneGmbh: { ausschluss: { ...nein(VORHANDENE_AUSSCHLUESSE), [frage]: true } } }), /Nicht unterstützt/);
  bricht(datei(["1000,00"], { startjahr: 2026 }), /2026/);
  bricht(datei(Array.from({ length: 11 }, () => "1,00")), /Höchstens 10 Jahre/);
  bricht(datei(["1000,00"], { gehalt: { jeJahr: ["0,00", "0,00"], ohneSozialversicherung: true } }), /gleich viele Jahre/);
  bricht(datei(["1000,00"], { eigeneFirma: null, tochter: null, holding: null, vorhandeneGmbh: null }), /fehlt ein Weg mit Firma/);
  bricht(datei(["1000,00"], { holding: null }), /Abschnitt „holding“/);
  bricht(datei(["1000,00"], { tochter: null }), /für keinen Weg gebraucht/);
  bricht(datei(["1000,00"], { vorhandeneGmbh: { inhaber: "meine-holding" } }), /gibtEsSchon/);
  bricht(datei(["1000,00"], { projekt: { art: "freier-beruf" } }), /keine Gewerbesteuer/);
  bricht(datei(["1000,00"], { projekt: { hebesatz: null } }), /braucht den „hebesatz“/);
  bricht(datei(["1000,00"], { person: { teileinkuenfte: true }, vorhandeneGmbh: { anteil: "24,99" } }), /unter 25 %/);
  bricht(datei(["1000,00"], { person: { abzuege: "60000,01" } }), /höher als „einkuenfte“/);
  bricht(datei(["1000,00"], { eigeneFirma: { stammkapital: "24999,99" } }), /mindestens 25\.000/);
});
