import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { VORAUS_AUSSCHLUESSE, berechneEuer, berechneRuecklage, berechneVorauszahlungen, leseBuchhaltung, passendeRate, vorauszahlungstermine } from "../src/index.ts";

// Alle Erwartungen sind von Hand gerechnet, Steuer nach § 32a EStG in der Fassung ab 2026:
// y = (zvE - 17.799) / 10.000, Steuer = (173,10 y + 2.397) y + 1.034,87, abgerundet auf volle Euro.
// Alle Firmen und Beträge sind erfunden.
type Objekt = Record<string, any>;
const lies = (name: string): string => readFileSync(resolve(import.meta.dirname, "../../../beispiel", name), "utf8");
const WERKSTATT = lies("vorauszahlungen-2027.json");
const ATELIER = lies("vorauszahlungen-atelier-2026.json");
const BUCHUNGEN = lies("atelier-2026.json");

function mit(basis: string, aendere: (d: Objekt) => void): string {
  const d = JSON.parse(basis) as Objekt;
  aendere(d);
  return JSON.stringify(d);
}
const werkstatt = (aendere: (d: Objekt) => void = () => undefined, heute = "2027-04-20") => berechneVorauszahlungen(mit(WERKSTATT, aendere), null, heute);
const atelier = (aendere: (d: Objekt) => void = () => undefined, buchungen: (d: Objekt) => void = () => undefined) => berechneVorauszahlungen(mit(ATELIER, aendere), mit(BUCHUNGEN, buchungen), "2026-04-05");
const raten = (rate: string, gezahlt: string) => ({ raten: [rate, rate, rate, rate], gezahlt });
const steuer = (v: ReturnType<typeof berechneVorauszahlungen>, name: string) => {
  const s = v.steuern.find((x) => x.steuer === name);
  assert.ok(s, name);
  return s;
};

test("Beispiel Werkstatt 2027: hochgerechneter Gewinn, Steuern, Raten und Monatsbetrag", () => {
  const v = werkstatt();
  // 12.000 / 3 × 9 = 36.000
  assert.deepEqual([v.gewinn.bisherCent, v.gewinn.restCent, v.gewinn.gewinnCent], [1200000, 3600000, 4800000]);
  // (48.000 - 24.500) × 3,5 % = 822,50, abgerundet 822 × 400 % = 3.288
  const gewst = steuer(v, "gewerbesteuer");
  assert.deepEqual([gewst.erwartetCent, gewst.festgesetztCent, gewst.restCent, gewst.lage, gewst.passendeRateCent, gewst.naechsterTermin], [328800, 760000, -431200, "zu-hoch", 82200, "2027-05-18"]);
  // zvE 39.000: 6.894. Minus 822 × 4 = 3.288 bleiben 3.606, je Termin 901,50, abgerundet 901
  const est = steuer(v, "einkommensteuer");
  assert.deepEqual([est.erwartetCent, est.restCent, est.lage, est.passendeRateCent, est.naechsterTermin], [360600, -839400, "zu-hoch", 90100, "2027-06-10"]);
  assert.equal(steuer(v, "solidaritaetszuschlag").erwartetCent, 0);
  // Mit Dauerfristverlängerung ein Monat später. 15.05.2027 ist ein Samstag, 17.05. Pfingstmontag, 15.08. ein Sonntag.
  assert.deepEqual(v.zahlungen.map((z) => [z.faellig, z.betragCent / 100]), [
    ["2027-05-10", 1500], ["2027-05-18", 1900], ["2027-06-10", 3000], ["2027-08-10", 1500], ["2027-08-16", 1900], ["2027-09-10", 3000],
    ["2027-11-10", 1500], ["2027-11-15", 1900], ["2027-12-10", 3000], ["2028-02-10", 1500],
  ]);
  // (20.700 - 2.000) / 9 Monate = 2.077,78. Alle früheren Zahlungen brauchen weniger, z. B. bis Dezember ohne die letzte 17.200 / 9 = 1.911,11
  assert.deepEqual([v.ruecklage.summeCent, v.ruecklage.jeMonatCent, v.ruecklage.von, v.ruecklage.bis], [2070000, 207800, "2027-04", "2027-12"]);
  assert.equal(v.anpassungBis, "2029-03-31");
  assert.ok(v.zahlungen.every((z) => !z.ueberfaellig));
});

test("Beispiel Atelier 2026: Gewinn und Umsatzsteuer aus den Buchungen", () => {
  const v = atelier();
  // 2.920 laufend ohne Umsatzsteuer, minus 100 für das ganze Jahr, plus 30.000 Annahme
  assert.deepEqual([v.gewinn.bisherCent, v.gewinn.gewinnCent, v.gewinn.ausBuchungen], [282000, 3282000, true]);
  // zvE 25.820: 3.068. Je Termin 767
  const est = steuer(v, "einkommensteuer");
  assert.deepEqual([est.erwartetCent, est.lage, est.passendeRateCent], [306800, "zu-hoch", 76700]);
  assert.deepEqual(v.zahlungen[0], { was: "Umsatzsteuer 1. Quartal 2026", faellig: "2026-04-10", betragCent: 67260, ueberfaellig: false });
  // 672,60 + 3 × 1.500 + 3 × 1.200 = 8.772,60, geteilt durch 9 = 974,73
  assert.deepEqual([v.ruecklage.summeCent, v.ruecklage.jeMonatCent], [877260, 97500]);
  assert.equal(v.anpassungBis, "2028-03-31");
});

test("Zahlungstage: Wochenende und Feiertag verschieben auf den nächsten Werktag", () => {
  assert.deepEqual(vorauszahlungstermine("gewerbesteuer", 2026), ["2026-02-16", "2026-05-15", "2026-08-17", "2026-11-16"]);
  assert.deepEqual(vorauszahlungstermine("gewerbesteuer", 2027), ["2027-02-15", "2027-05-18", "2027-08-16", "2027-11-15"]);
  for (const s of ["einkommensteuer", "koerperschaftsteuer", "solidaritaetszuschlag"] as const) {
    assert.deepEqual(vorauszahlungstermine(s, 2026), ["2026-03-10", "2026-06-10", "2026-09-10", "2026-12-10"]);
    assert.deepEqual(vorauszahlungstermine(s, 2027), ["2027-03-10", "2027-06-10", "2027-09-10", "2027-12-10"]);
  }
});

test("Mindestbeträge: 400 € im Jahr und 100 € je Termin, bei der Gewerbesteuer 50 € je Termin", () => {
  const w = 2027;
  for (const s of ["einkommensteuer", "koerperschaftsteuer"] as const) {
    assert.equal(passendeRate(s, 399_99, w), 0);
    assert.equal(passendeRate(s, 400_00, w), 100_00);
    assert.equal(passendeRate(s, 407_99, w), 101_00);
  }
  assert.equal(passendeRate("gewerbesteuer", 199_99, w), 0);
  assert.equal(passendeRate("gewerbesteuer", 200_00, w), 50_00);
  assert.equal(passendeRate("gewerbesteuer", 203_99, w), 50_00);
  assert.equal(passendeRate("einkommensteuer", -5_00, w), 0);
});

test("Gewerbesteuer: Freibetrag und Stufe von 100 €", () => {
  const fuer = (gewinn: string) => steuer(werkstatt((d) => { d["gewinn"] = { bis: null, bisher: null, rest: gewinn }; }), "gewerbesteuer").erwartetCent;
  assert.equal(fuer("24500,00"), 0);
  assert.equal(fuer("24599,00"), 0);
  // 100 × 3,5 % = 3,50, abgerundet 3 € × 400 %
  assert.equal(fuer("24600,00"), 12_00);
  assert.equal(fuer("-5000,00"), 0);
});

test("Verlust: keine Steuer, Vorauszahlungen zu hoch, mit Hinweis auf andere Jahre", () => {
  const v = werkstatt((d) => { d["gewinn"] = { bis: "2027-03-31", bisher: "-8000,00", rest: "0,00" }; });
  assert.deepEqual(v.steuern.map((s) => [s.erwartetCent, s.passendeRateCent]), [[0, 0], [0, null], [0, 0]]);
  assert.ok(v.hinweise.some((h) => /Du erwartest einen Verlust/.test(h)));
  assert.match(v.briefe[1]?.text ?? "", /künftig 0,00 € im Jahr/);
});

test("Spenden und ähnliche Abzüge bis 600 € senken die Vorauszahlungen nicht, die Steuer schon", () => {
  const fuer = (davon: string) => werkstatt((d) => { d["einkommensteuer"].davonSpendenUndAehnliches = davon; });
  // Ohne die 600 €: zvE 39.600, Steuer 7.083 - 3.288 = 3.795, je Termin 948,75
  const an = fuer("600,00");
  assert.deepEqual([steuer(an, "einkommensteuer").erwartetCent, steuer(an, "einkommensteuer").passendeRateCent], [360600, 94800]);
  assert.ok(an.rechenweg.some((z) => /§ 37 Abs\. 3 Satz 4 EStG/.test(z)));
  assert.equal(steuer(fuer("600,01"), "einkommensteuer").passendeRateCent, 90100);
});

test("Ehepaar mit Lohn: Splitting, Anrechnung und Lohnsteuer", () => {
  const paar = (hebesatz: number, abzuege = "13000,00") => steuer(werkstatt((d) => {
    Object.assign(d["einkommensteuer"], { veranlagung: "zusammen", weitereEinkuenfte: [{ was: "Lohn nach Pauschbetrag", betrag: "30000,00" }], abzuege, lohnsteuer: "2500,00" });
    d["gewerbesteuer"].hebesatz = hebesatz;
  }), "einkommensteuer").erwartetCent;
  // zvE 65.000, je Person 32.500: 4.932, zusammen 9.864. Minus 3.288 minus 2.500 = 4.076
  assert.equal(paar(400), 407600);
  // Hebesatz 300 %: Anrechnung höchstens die Gewerbesteuer, 822 × 3 = 2.466
  assert.equal(paar(300), 489800);
  // Mehr Lohnsteuer als Steuer: Erstattung. zvE 30.000, je 15.000. Nach § 32a Abs. 1 Nr. 2: y = 0,2652, (914,51 y + 1.400) y = 435,59, zusammen 870.
  // Anrechnung höchstens 870 × 48.000 / 78.000 = 535,38, aufgerundet 536. 870 - 536 - 2.500 = -2.166
  assert.equal(paar(400, "48000,00"), -216600);
});

test("Anrechnung der Gewerbesteuer macht die Einkommensteuer nie negativ", () => {
  // zvE 18.000: 1.083, Gewerbesteuer 3.288
  assert.equal(steuer(werkstatt((d) => { d["einkommensteuer"].abzuege = "30000,00"; }), "einkommensteuer").erwartetCent, 0);
});

const gmbh = (aendere: (d: Objekt) => void = () => undefined) => werkstatt((d) => {
  Object.assign(d, {
    art: "gesellschaft", betrieb: "Lampen Beispiel GmbH (erfunden)", stand: "2027-07-20", einkommensteuer: null, umsatzsteuer: null, ruecklage: "0,00",
    gewinn: { bis: "2027-06-30", bisher: "30000,00", rest: "hochrechnen" },
    koerperschaftsteuer: { nichtAbziehbareKosten: "1000,00", verlustvortrag: "0,00", festgesetzt: raten("5000,00", "10000,00"), soliFestgesetzt: raten("275,00", "550,00") },
  });
  Object.assign(d["gewerbesteuer"], { hebesatz: 410, festgesetzt: raten("1000,00", "2000,00") });
  aendere(d);
}, "2027-07-20");

test("Tarif 2027: Hinweis auf den Gesetzentwurf nur bei Personen", () => {
  const tarif = (v: ReturnType<typeof werkstatt>) => [v.hinweise.filter((h) => /Steuertarif von 2026.*21\/8235/.test(h)).length, v.quellen.filter((q) => q.titel.includes("21/8235")).length, v.quellen.filter((q) => q.titel === "§ 32a EStG").length];
  assert.deepEqual(tarif(werkstatt()), [1, 1, 1]);
  assert.deepEqual(tarif(gmbh()), [0, 0, 0]);
});

test("GmbH 2027: Körperschaftsteuer zu hoch, Gewerbesteuer zu niedrig", () => {
  const v = gmbh();
  // 30.000 + 30.000 + 1.000 = 61.000. 15 % = 9.150, davon 5,5 % = 503,25
  const kst = steuer(v, "koerperschaftsteuer");
  assert.deepEqual([kst.erwartetCent, kst.lage, kst.passendeRateCent], [915000, "zu-hoch", 228700]);
  assert.deepEqual([steuer(v, "solidaritaetszuschlag").erwartetCent, steuer(v, "solidaritaetszuschlag").passendeRateCent], [50325, null]);
  // Kein Freibetrag: 61.000 × 3,5 % = 2.135 × 410 % = 8.753,50. Festgesetzt 4.000, es fehlen 4.753,50
  const gewst = steuer(v, "gewerbesteuer");
  assert.deepEqual([gewst.erwartetCent, gewst.restCent, gewst.lage, gewst.passendeRateCent], [875350, 475350, "zu-niedrig", null]);
  // KSt 10.000, Soli 550, GewSt 2.000, Nachzahlung 4.753,50 = 17.303,50. Juli bis Dezember: 17.303,50 / 6 = 2.883,92
  assert.deepEqual([v.ruecklage.summeCent, v.ruecklage.jeMonatCent, v.ruecklage.von], [1730350, 288400, "2027-07"]);
  assert.deepEqual(v.briefe.map((b) => b.an), ["finanzamt"]);
  assert.doesNotMatch(v.briefe[0]?.text ?? "", /Messbetrag/);
  assert.ok(v.hinweise.some((h) => /reichen voraussichtlich nicht: Gewerbesteuer 4\.753,50/.test(h)));
});

test("GmbH mit altem Verlust: er senkt Körperschaft- und Gewerbesteuer", () => {
  const v = gmbh((d) => { d["koerperschaftsteuer"].verlustvortrag = "21000,00"; d["gewerbesteuer"].verlustvortrag = "11000,00"; });
  // 40.000 × 15 % = 6.000. 50.000 × 3,5 % = 1.750 × 410 % = 7.175
  assert.deepEqual([steuer(v, "koerperschaftsteuer").erwartetCent, steuer(v, "gewerbesteuer").erwartetCent], [600000, 717500]);
});

test("Rücklage: früher Zahlungstag, Überfälliges, Vorhandenes und Zahlungen nach dem Jahr", () => {
  const z = (faellig: string | null, euro: number, ueberfaellig = false) => ({ was: `Zahlung ${faellig}`, faellig, betragCent: Math.round(euro * 100), ueberfaellig });
  const je = (zahlungen: ReturnType<typeof z>[], vorhanden = 0, stand = "2027-04-20") => berechneRuecklage(zahlungen, vorhanden, stand, 2027);
  // Mai: 3.000 / 2 = 1.500. Dezember: 4.500 / 9 = 500. Es zählt der höhere Betrag.
  const frueh = je([z("2027-12-10", 1500), z("2027-05-18", 3000)]);
  assert.deepEqual([frueh.jeMonatCent, frueh.grund], [150000, "Zahlung 2027-05-18, fällig am 18.05.2027"]);
  assert.equal(je([z("2027-03-10", 700, true)]).jeMonatCent, 70000);
  assert.equal(je([z("2027-06-10", 1000.01)]).jeMonatCent, 33400); // 333,34 aufgerundet
  assert.equal(je([z("2027-06-10", 900)]).jeMonatCent, 30000); // genau, nicht aufgerundet
  const genug = je([z("2027-06-10", 1000)], 100000);
  assert.deepEqual([genug.jeMonatCent, genug.grund], [0, null]);
  assert.equal(je([z("2027-06-10", 1000)], 99999).jeMonatCent, 100);
  // Nach dem Bescheid und Februar 2028: bis Dezember, 900 / 9
  assert.equal(je([z(null, 450), z("2028-02-10", 450)]).jeMonatCent, 10000);
  assert.deepEqual([je([z(null, 450)], 0, "2028-02-01").jeMonatCent, je([z(null, 450)], 0, "2028-02-01").von], [45000, "2028-02"]);
  assert.equal(je([]).jeMonatCent, 0);
});

test("Gezahltes deckt die frühesten Raten, Überfälliges wird genannt, Erstattungen werden nicht verrechnet", () => {
  const v = werkstatt((d) => { d["einkommensteuer"].festgesetzt.gezahlt = "2000,00"; });
  const offen = v.zahlungen.filter((z) => z.was.startsWith("Einkommensteuer"));
  assert.deepEqual(offen.map((z) => [z.betragCent, z.ueberfaellig]), [[100000, true], [300000, false], [300000, false], [300000, false]]);
  assert.ok(v.hinweise.some((h) => /Schon fällig.*Einkommensteuer, 1\. Rate \(1\.000,00/.test(h)));
  assert.equal(v.ruecklage.summeCent, 2170000);
});

test("Raten passen: kein Brief, keine Empfehlung", () => {
  const v = werkstatt((d) => {
    d["einkommensteuer"].festgesetzt = raten("901,00", "901,00");
    d["gewerbesteuer"].festgesetzt = raten("822,00", "822,00");
  });
  assert.deepEqual(v.steuern.map((s) => s.lage), ["passt", "passt", "passt"]);
  assert.deepEqual(v.briefe, []);
});

test("Beginn im Jahr: hochgerechnet wird ab dem ersten Monat", () => {
  const v = werkstatt((d) => {
    Object.assign(d, { beginn: "2027-03-15", stand: "2027-05-05", gewinn: { bis: "2027-04-30", bisher: "4000,00", rest: "hochrechnen" } });
    d["umsatzsteuer"].erwartet = d["umsatzsteuer"].erwartet.slice(0, 4);
  });
  // 4.000 / 2 × 8 = 16.000
  assert.equal(v.gewinn.gewinnCent, 2000000);
  assert.ok(v.hinweise.some((h) => /zählt beim Hochrechnen als ganzer Monat/.test(h)));
});

test("Ganzes Jahr gebucht: der Gewinn ist der aus der EÜR", () => {
  const v = atelier((d) => {
    Object.assign(d, { stand: "2027-01-05", gewinn: { bis: "2026-12-31", bisher: null, rest: "hochrechnen" } });
    d["umsatzsteuer"].erwartet = [];
  });
  const euer = berechneEuer(leseBuchhaltung(BUCHUNGEN).buchhaltung);
  assert.equal(v.gewinn.gewinnCent, euer.summeEinnahmen.betragCent - euer.summeAusgaben.betragCent);
  assert.equal(v.gewinn.restCent, 0);
  assert.ok(v.hinweise.some((h) => /Das Jahr 2026 ist vorbei/.test(h)));
});

test("Kirchensteuer fehlt sichtbar, alte und künftige Angaben fallen auf", () => {
  const v = werkstatt((d) => { d["einkommensteuer"].kirchensteuerpflichtig = true; }, "2027-05-22");
  assert.equal(v.kirchensteuerFehlt, true);
  // Vor Anrechnung der Gewerbesteuer: 6.894 × 9 % = 620,46, nicht 3.606 × 9 %
  assert.equal(v.kirchensteuerBeispielCent, 62046);
  assert.ok(v.quellen.some((q) => q.titel === "§ 51a EStG"));
  assert.equal(werkstatt().kirchensteuerBeispielCent, null);
  assert.ok(v.hinweise.some((h) => /Kirchensteuer.*fehlt in allen Beträgen/.test(h)));
  assert.ok(v.hinweise.some((h) => /mehr als ein Monat vergangen/.test(h)));
  assert.ok(!werkstatt(undefined, "2027-05-21").hinweise.some((h) => /mehr als ein Monat/.test(h)));
  assert.ok(werkstatt(undefined, "2027-04-19").hinweise.some((h) => /liegt in der Zukunft/.test(h)));
});

test("Briefe: Beträge, Begründung und Platzhalter", () => {
  const [finanzamt, gemeinde] = werkstatt().briefe;
  assert.match(finanzamt?.text ?? "", /Einkommensteuer 2027: bisher 12\.000,00 € im Jahr, künftig 3\.604,00 € im Jahr, also 901,00 € je Termin/);
  assert.match(finanzamt?.text ?? "", /Messbetrag für Zwecke der Vorauszahlungen 2027 auf 822,00 € fest/);
  assert.match(finanzamt?.text ?? "", /Steuernummer \[deine Steuernummer\]/);
  assert.match(gemeinde?.text ?? "", /Gewerbesteuer 2027: bisher 7\.600,00 € im Jahr, künftig 3\.288,00 € im Jahr, also 822,00 € je Termin/);
  const ohne = werkstatt((d) => { d["grund"] = null; d["steuernummer"] = "123/456/78901"; }).briefe[0]?.text ?? "";
  assert.match(ohne, /Begründung: \[Warum/);
  assert.match(ohne, /Steuernummer 123\/456\/78901/);
  // Nur die Gewerbesteuer ist zu hoch: Der Brief ans Finanzamt bittet nur um den Messbetrag.
  const nurGewerbe = werkstatt((d) => { d["einkommensteuer"].festgesetzt = raten("901,00", "901,00"); }).briefe;
  assert.match(nurGewerbe[0]?.text ?? "", /ich bitte darum, den Gewerbesteuer-Messbetrag .* auf 822,00 € festzusetzen/);
  assert.doesNotMatch(nurGewerbe[0]?.text ?? "", /- Einkommensteuer/);
});

test("Jeder ausgeschlossene Fall bricht ab, auch eine offene Frage", () => {
  for (const frage of Object.keys(VORAUS_AUSSCHLUESSE)) {
    assert.throws(() => werkstatt((d) => { d["ausschluss"][frage] = true; }), /Nicht unterstützt: .*Steuerberatung/, frage);
    assert.throws(() => werkstatt((d) => { delete d["ausschluss"][frage]; }), new RegExp(frage), frage);
  }
});

test("Ausschlussfragen zählen nur, wo sie passen", () => {
  const gewerbe = ["mehrereGemeinden", "grundbesitz", "hoheFinanzierungskosten"];
  const persoenlich = ["weitererBetrieb", "vermietungNeu", "sondertarif", "verlustAnderesJahr"];
  const frei = (frage: string, antwort: boolean) => () => werkstatt((d) => { d["gewerbesteuer"] = null; d["ausschluss"][frage] = antwort; });
  const firma = (frage: string, antwort: boolean) => () => gmbh((d) => { d["ausschluss"][frage] = antwort; });
  for (const frage of Object.keys(VORAUS_AUSSCHLUESSE)) {
    if (gewerbe.includes(frage)) assert.doesNotThrow(frei(frage, true), frage);
    else assert.throws(frei(frage, true), /Nicht unterstützt/, frage);
    if (persoenlich.includes(frage)) assert.doesNotThrow(firma(frage, true), frage);
    else assert.throws(firma(frage, true), /Nicht unterstützt/, frage);
  }
  assert.doesNotThrow(() => werkstatt((d) => { d["gewerbesteuer"] = null; for (const f of gewerbe) delete d["ausschluss"][f]; }));
  assert.doesNotThrow(() => gmbh((d) => { for (const f of persoenlich) delete d["ausschluss"][f]; }));
  assert.throws(() => gmbh((d) => { d["ausschluss"].sondertarif = "ja"; }), /sondertarif/);
});

const januar = (aendere: (d: Objekt) => void = () => undefined, stand = "2027-01-05") => werkstatt((d) => {
  Object.assign(d, { stand, gewinn: { bis: null, bisher: null, rest: "48000,00" } });
  d["einkommensteuer"].festgesetzt.gezahlt = "0,00";
  d["gewerbesteuer"].festgesetzt.gezahlt = "0,00";
  aendere(d);
}, stand);
const vorjahr = (...zeitraeume: [string, string][]) => (d: Objekt) => { d["umsatzsteuer"].erwartet.unshift(...zeitraeume.map(([zeitraum, betrag]) => ({ zeitraum, betrag }))); };

test("Jahresanfang: offene Umsatzsteuer aus dem Vorjahr fehlt nie still", () => {
  assert.throws(() => januar(), /Es fehlen 2026-Q4 aus dem Vorjahr/);
  const v = januar(vorjahr(["2026-Q4", "1500,00"]));
  assert.deepEqual([v.zahlungen[0]?.faellig, v.zahlungen[0]?.betragCent], ["2027-02-10", 150000]);
  // 1.500 + 7.600 + 12.000 + 6.000 = 27.100. (27.100 - 2.000) / 12 = 2.091,67. Ohne das Vorjahr wären es 1.966,67.
  assert.deepEqual([v.ruecklage.summeCent, v.ruecklage.jeMonatCent], [2710000, 209200]);
  // Nichts offen: "0,00" reicht
  assert.equal(januar(vorjahr(["2026-Q4", "0,00"])).ruecklage.jeMonatCent, 196700);
  // Zahlungstag 10.02.2027: an dem Tag noch nötig, danach nicht mehr. Ohne Verlängerung 11.01.2027, denn der 10.01. ist ein Sonntag.
  assert.throws(() => januar(undefined, "2027-02-10"), /2026-Q4/);
  assert.doesNotThrow(() => januar(undefined, "2027-02-11"));
  const ohne = (d: Objekt) => { d["umsatzsteuer"].dauerfristverlaengerung = false; };
  assert.throws(() => januar(ohne, "2027-01-11"), /2026-Q4/);
  assert.doesNotThrow(() => januar(ohne, "2027-01-12"));
  // Erst in diesem Jahr begonnen: kein Vorjahr
  assert.doesNotThrow(() => januar((d) => { d["beginn"] = "2027-01-02"; }));
});

test("Jahresanfang mit Meldung je Monat: November und Dezember, auch nach einem Wechsel des Rhythmus", () => {
  const monatlich = (dauer: boolean) => (d: Objekt) => {
    d["umsatzsteuer"] = { voranmeldung: "monat", dauerfristverlaengerung: dauer, erwartet: Array.from({ length: 12 }, (_, i) => ({ zeitraum: `2027-${String(i + 1).padStart(2, "0")}`, betrag: "500,00" })) };
  };
  assert.throws(() => januar(monatlich(true)), /Es fehlen 2026-11, 2026-12 aus dem Vorjahr/);
  assert.throws(() => januar(monatlich(false)), /Es fehlen 2026-12 aus dem Vorjahr/);
  const v = januar((d) => { monatlich(true)(d); vorjahr(["2026-11", "400,00"], ["2026-12", "600,00"])(d); });
  assert.deepEqual(v.zahlungen.slice(0, 2).map((z) => [z.faellig, z.betragCent]), [["2027-01-11", 40000], ["2027-02-10", 60000]]);
  // 2026 je Quartal gemeldet, 2027 je Monat
  assert.doesNotThrow(() => januar((d) => { monatlich(true)(d); vorjahr(["2026-Q4", "1000,00"])(d); }));
  assert.throws(() => januar(vorjahr(["2026-Q4", "1,00"], ["2026-12", "1,00"])), /mischt für 2026/);
  assert.throws(() => januar(vorjahr(["2025-Q4", "1,00"])), /„weitereZahlungen“/);
});

test("Steuern aus früheren Jahren: Hinweis, solange nichts eingetragen ist", () => {
  const hinweis = /Steuern aus früheren Jahren/;
  assert.ok(werkstatt().hinweise.some((h) => hinweis.test(h)));
  assert.ok(!werkstatt((d) => { d["weitereZahlungen"] = [{ was: "Nachzahlung 2025", betrag: "100,00", faellig: "2027-05-03" }]; }).hinweise.some((h) => hinweis.test(h)));
});

test("Hochrechnung: Verlust bricht ab, wenige Monate warnen, der Brief nennt sie", () => {
  const bis = (ende: string, bisher: string, rest = "hochrechnen") => werkstatt((d) => { d["gewinn"] = { bis: ende, bisher, rest }; });
  assert.throws(() => bis("2027-01-31", "-5000,00"), /Verlust von 5\.000,00 €\. Einen Verlust rechnet das Programm nicht hoch.*übrigen 11 Monate/);
  assert.throws(() => bis("2027-03-31", "-0,01"), /Einen Verlust/);
  assert.equal(bis("2027-01-31", "-5000,00", "30000,00").gewinn.gewinnCent, 2500000);
  const einer = bis("2027-01-31", "4000,00");
  assert.equal(einer.gewinn.gewinnCent, 4800000);
  assert.match(einer.gewinn.warnung ?? "", /aus nur einem Monat hochgerechnet/);
  assert.match(einer.briefe[0]?.text ?? "", /bis Jahresende: 44\.000,00 €, hochgerechnet aus dem Durchschnitt von 1 Monat\n/);
  assert.match(bis("2027-02-28", "8000,00").gewinn.warnung ?? "", /aus nur 2 Monaten/);
  assert.equal(werkstatt().gewinn.warnung, null);
  for (const b of werkstatt().briefe) assert.match(b.text, /bis Jahresende: 36\.000,00 €, hochgerechnet aus dem Durchschnitt von 3 Monaten\n/);
  const eigen = bis("2027-01-31", "4000,00", "44000,00");
  assert.equal(eigen.gewinn.warnung, null);
  assert.doesNotMatch(eigen.briefe[0]?.text ?? "", /hochgerechnet/);
});

test("Kleiner Unterschied passt, der Monatsbetrag rechnet trotzdem genau", () => {
  const est = (rate: string) => steuer(werkstatt((d) => { d["einkommensteuer"].festgesetzt = raten(rate, "0,00"); }), "einkommensteuer");
  // 4 × 901 = 3.604 passend. 4 × 926 = 3.704 sind genau 100 € mehr, 4 × 926,01 mehr als 100 €
  assert.equal(est("903,00").lage, "passt");
  assert.equal(est("926,00").lage, "passt");
  assert.equal(est("926,01").lage, "zu-hoch");
  // Erwartet 3.606: bei 3.506 fehlen genau 100 €
  assert.equal(est("876,50").lage, "passt");
  assert.equal(est("876,49").lage, "zu-niedrig");
  const v = werkstatt((d) => { d["einkommensteuer"].festgesetzt = raten("876,50", "3506,00"); });
  assert.ok(v.zahlungen.some((z) => z.was === "Einkommensteuer, Nachzahlung nach dem Bescheid" && z.betragCent === 10000));
});

test("Nur der Soli ist zu hoch: Erklärung statt Brief", () => {
  const v = werkstatt((d) => {
    d["einkommensteuer"].festgesetzt = raten("901,00", "901,00");
    d["gewerbesteuer"].festgesetzt = raten("822,00", "822,00");
    d["einkommensteuer"].soliFestgesetzt = raten("50,00", "50,00");
  });
  assert.equal(steuer(v, "solidaritaetszuschlag").lage, "zu-hoch");
  assert.deepEqual(v.briefe, []);
  assert.ok(v.hinweise.some((h) => /^Nur der Solidaritätszuschlag/.test(h)));
});

test("Jahr vorbei und alles bezahlt: keine Aufforderung, weiter zu zahlen", () => {
  const weiter = /Zahl sie weiter pünktlich/;
  const v = januar((d) => {
    d["einkommensteuer"].festgesetzt.gezahlt = "12000,00";
    d["gewerbesteuer"].festgesetzt.gezahlt = "7600,00";
    d["umsatzsteuer"].erwartet = [];
  }, "2028-02-11");
  assert.equal(v.ruecklage.summeCent, 0);
  assert.ok(!v.hinweise.some((h) => weiter.test(h)));
  assert.ok(werkstatt().hinweise.some((h) => weiter.test(h)));
});

test("Falsche und fehlende Angaben brechen ab", () => {
  const faelle: [(d: Objekt) => void, RegExp][] = [
    [(d) => { d["jahr"] = 2025; }, /2025/],
    [(d) => { d["tippfehler"] = 1; }, /tippfehler/],
    [(d) => { delete d["einkommensteuer"]; }, /„einkommensteuer“ fehlt/],
    [(d) => { delete d["beginn"]; }, /„beginn“ fehlt/],
    [(d) => { d["stand"] = "2026-12-31"; d["gewinn"] = { bis: null, bisher: null, rest: "48000,00" }; }, /liegt vor 2027/],
    [(d) => { d["stand"] = "2029-04-01"; }, /nur bis 31\.03\.2029/],
    [(d) => { d["gewinn"].bis = "2027-03-30"; }, /letzte Tag eines Monats/],
    [(d) => { d["gewinn"].bis = "2027-04-30"; }, /nach „stand“/],
    [(d) => { d["gewinn"].bis = null; }, /„bisher“ braucht „bis“/],
    [(d) => { d["gewinn"] = { bis: null, bisher: null, rest: "hochrechnen" }; }, /nichts hochrechnen/],
    [(d) => { d["gewinn"].bisher = null; }, /Buchungsdatei/],
    [(d) => { d["gewerbesteuer"].hebesatz = 199; }, /hebesatz/],
    [(d) => { d["gewerbesteuer"].festgesetzt.raten = ["1900,00"]; }, /genau 4 Beträge/],
    [(d) => { d["umsatzsteuer"].erwartet.pop(); }, /Es fehlen 2027-Q4/],
    [(d) => { d["umsatzsteuer"].erwartet[3].zeitraum = "2027-Q3"; }, /Doppelt/],
    [(d) => { d["umsatzsteuer"].erwartet[0].zeitraum = "2027-01"; }, /passt nicht zu „voranmeldung“/],
    [(d) => { d["weitereZahlungen"] = [{ was: "Nachzahlung 2025", betrag: "100,00", faellig: "2027-04-19" }]; }, /liegt vor „stand“/],
    [(d) => { d["einkommensteuer"].davonSpendenUndAehnliches = "9000,01"; }, /höher als „abzuege“/],
    [(d) => { d["art"] = "gesellschaft"; }, /koerperschaftsteuer/],
  ];
  for (const [aendere, meldung] of faelle) assert.throws(() => werkstatt(aendere), meldung);
  assert.doesNotThrow(() => werkstatt((d) => { d["stand"] = "2029-03-31"; }));
});

test("Umsatzsteuer: vergangene Zeiträume ohne Angabe gelten sichtbar als bezahlt", () => {
  const v = werkstatt((d) => { d["stand"] = "2027-05-11"; d["umsatzsteuer"].erwartet.shift(); });
  assert.ok(v.hinweise.some((h) => /gilt hier als bezahlt/.test(h)));
  // Am Zahlungstag selbst ist sie noch offen
  assert.throws(() => werkstatt((d) => { d["stand"] = "2027-05-10"; d["umsatzsteuer"].erwartet.shift(); }), /Es fehlen 2027-Q1/);
});

test("Buchungsdatei und Angaben müssen zusammenpassen", () => {
  assert.throws(() => atelier((d) => { d["betrieb"] = "Anderes Atelier"; }), /Der Name muss genau gleich sein/);
  assert.throws(() => atelier((d) => { d["gewinn"].bis = "2026-01-31"; d["umsatzsteuer"].erwartet.unshift({ zeitraum: "2026-Q1", betrag: "500,00" }); }), /Zahlungen nach dem 31\.01\.2026/);
  assert.throws(() => atelier((d) => { d["umsatzsteuer"] = null; }), /gibst du aber Voranmeldungen ab/);
  assert.throws(() => atelier((d) => { d["umsatzsteuer"].erwartet.unshift({ zeitraum: "2026-Q1", betrag: "500,00" }); }), /ist schon gebucht/);
  assert.throws(() => atelier((d) => { d["gewerbesteuer"] = JSON.parse(WERKSTATT).gewerbesteuer; }), /Freie Berufe zahlen keine Gewerbesteuer/);
  assert.throws(() => atelier((d) => { d["umsatzsteuer"].dauerfristverlaengerung = true; }), /steht in der Buchungsdatei anders/);
  assert.throws(() => berechneVorauszahlungen(WERKSTATT, BUCHUNGEN, "2027-04-20"), /Beide müssen dasselbe Jahr haben/);
  // Der Gewinn einer GbR ist nicht der Gewinn einer Person
  assert.ok(BUCHUNGEN.includes('"freiberufler"'));
  assert.throws(() => berechneVorauszahlungen(ATELIER, BUCHUNGEN.replace('"freiberufler"', '"gbr"'), "2026-04-20"), /Der Gewinn einer GbR gehört mehreren Personen/);
});
