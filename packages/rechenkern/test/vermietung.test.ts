import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SteuernFehler, type AnlageV, berechneAnlageV, leseVermietung } from "../src/index.ts";

const BEISPIEL = readFileSync(join(import.meta.dirname, "../../../beispiel/vermietung-2025.json"), "utf8");
type Roh = Record<string, any>;

/** Ausgangspunkt: gekauft 2015, Miete 12.000 €, keine Kosten außer der Abschreibung von 2 % auf 100.000 € = 2.000 €. */
function schlicht(aendern: (d: Roh) => void = () => {}): string {
  const d = JSON.parse(BEISPIEL) as Roh;
  Object.assign(d, {
    eigentumswohnung: false, wohnflaeche: { gesamt: "100,00", vermietet: "100,00" },
    gebaeude: { erwerb: "kauf", fertigstellungsjahr: 1980, uebergang: "2015-01-01", gebaeudekosten: "100000,00", bodenkosten: "20000,00", abschreibung: "linear", bisherAbgeschrieben: "20000,00", nachtraeglicheKosten: [] },
    wohnungen: [{ name: "Haus", vereinbarteWarmmiete: "1000,00", ortsueblicheWarmmiete: "1000,00", angehoerige: false }],
    einnahmen: [{ text: "Miete", art: "miete", betrag: "1000,00", vonMonat: 1, bisMonat: 12 }],
    ausgaben: [], fahrten: [], erhaltung: [], weitereArbeiten: [], erhaltungFrueher: [],
  });
  aendern(d);
  return JSON.stringify(d);
}
const rechne = (json: string): AnlageV => berechneAnlageV(leseVermietung(json));
const mit = (aendern: (d: Roh) => void): AnlageV => rechne(schlicht(aendern));
const fehler = (aendern: (d: Roh) => void, muster: RegExp): void => {
  assert.throws(() => mit(aendern), (e: unknown) => e instanceof SteuernFehler && muster.test(e.meldungen.join("\n")) || assert.fail(String(e instanceof SteuernFehler ? e.meldungen.join("\n") : e)));
};
const cent = (a: AnlageV, schluessel: string) => a.positionen.find((p) => p.schluessel === schluessel)?.betragCent;
const reparatur = (mehr: Roh = {}): Roh => ({ text: "Dach", art: "instandsetzung", bezahlt: "2025-05-01", leistung: "2025-04-20", betrag: "1190,00", netto: "1000,00", verteilenAufJahre: 1, ...mehr });

test("Beispiel: jede Zeile der Anlage V 2025", () => {
  const a = rechne(BEISPIEL);
  // Einnahmen 12 × 800 = 9.600, 12 × 150 = 1.800, −60. Die Januarmiete vom 30.12. zählt zu 2026.
  // Abschreibung 2 % × 160.000 = 3.200. Zinsen 12 × 250 = 3.000. Therme 5.950 / 5 = 1.190. Maler 2024: 2.856 / 3 = 952.
  // Umgelegt 12 × 145 + 120 = 1.860. Verwaltung 12 × 25 = 300. Fahrten 168 km × 0,30 = 50,40.
  assert.deepEqual(a.positionen.map((p) => [p.zeile, p.kennzahl, p.betragCent, p.eintragenEuro]), [
    [15, "01", 960000, 9600], [20, "04", 180000, 1800], [21, "11", -6000, -60], [32, null, 1134000, 11340],
    [35, "30", 320000, 3200], [48, "33", 300000, 3000], [55, "36", 17850, 179], [60, "38", 119000, 1190], [72, "42", 95200, 952],
    [75, "52", 186000, 1860], [78, "48", 30000, 300], [82, "49", 5040, 51], [83, null, 1073090, 10732],
    [85, null, 60910, 608], // 11.340,00 − 10.730,90 = 609,10. In ganzen Euro 11.340 − 10.732 = 608
  ]);
  assert.equal(a.ueberschussCent, 60910);
  // Netto 5.000 + 150 + 2.400 = 7.550 von 15 % × 160.000 = 24.000
  assert.deepEqual(a.kaufnah, { bis: "2027-07-01", grenzeCent: 2400000, bisherCent: 755000 });
  assert.ok(a.hinweise.some((h) => h.includes("10-Tage-Regel zu 2026")));
  assert.ok(a.hinweise.some((h) => h.includes("In Zeile 57") && h.includes("5950 €")));
  assert.ok(!a.hinweise.some((h) => h.includes("bisherAbgeschrieben")));
});

test("Lineare Abschreibung: Satz nach Baujahr, Monate im ersten Jahr, Ende beim Restwert", () => {
  const afa = (g: Roh) => mit((d) => Object.assign(d.gebaeude, g)).abschreibung.gebaeudeCent;
  assert.equal(afa({}), 200000); // 2 % × 100.000
  assert.equal(afa({ fertigstellungsjahr: 1925 }), 200000);
  assert.equal(afa({ fertigstellungsjahr: 1924, bisherAbgeschrieben: "25000,00" }), 250000); // 2,5 %
  assert.equal(afa({ fertigstellungsjahr: 2022, uebergang: "2022-01-01", bisherAbgeschrieben: "6000,00" }), 200000);
  assert.equal(afa({ fertigstellungsjahr: 2023, uebergang: "2023-01-01", bisherAbgeschrieben: "6000,00" }), 300000); // 3 %
  // Kauf am 31.03.2025: März bis Dezember = 10 Monate, 2.000 × 10/12 = 1.666,67
  assert.equal(afa({ uebergang: "2025-03-31", bisherAbgeschrieben: "0,00" }), 166667);
  assert.equal(afa({ uebergang: "2025-12-01", bisherAbgeschrieben: "0,00" }), 16667); // 1/12
  assert.equal(afa({ bisherAbgeschrieben: "98500,00" }), 150000); // nur noch 1.500 übrig
  assert.equal(afa({ bisherAbgeschrieben: "100000,00" }), 0);
  fehler((d) => { d.gebaeude.bisherAbgeschrieben = "100000,01"; }, /höher als die Kosten/);
  fehler((d) => Object.assign(d.gebaeude, { uebergang: "2025-03-31" }), /muss "0,00" sein/);
});

test("Degressive Abschreibung: 5 % vom Restwert, nur mit den Stichtagen", () => {
  const neu = { fertigstellungsjahr: 2024, uebergang: "2024-10-15", gebaeudekosten: "300000,00", abschreibung: "degressiv", baubeginnOderKaufvertrag: "2023-10-01", bisherAbgeschrieben: "3750,00" };
  // 2024: 5 % × 300.000 × 3/12 = 3.750. 2025: 5 % × 296.250 = 14.812,50
  const a = mit((d) => Object.assign(d.gebaeude, neu));
  assert.equal(a.abschreibung.gebaeudeCent, 1481250);
  assert.equal(a.abschreibung.restwertEndeCent, 28143750);
  assert.ok(!a.hinweise.some((h) => h.includes("bisherAbgeschrieben")));
  fehler((d) => Object.assign(d.gebaeude, neu, { baubeginnOderKaufvertrag: "2023-09-30" }), /nach dem 30\.09\.2023/);
  fehler((d) => Object.assign(d.gebaeude, neu, { fertigstellungsjahr: 2023 }), /Ende des Jahres der Fertigstellung/);
  fehler((d) => Object.assign(d.gebaeude, neu, { nachtraeglicheKosten: [{ text: "Balkon", jahr: 2025, betrag: "5000,00", kaufnah: false }] }), /degressiver Abschreibung/);
});

test("Nachträgliche Kosten erhöhen die Abschreibung, als wären sie am Jahresanfang bezahlt", () => {
  // 2 % × (100.000 + 12.000) = 2.240. Zehn Jahre nach dem Kauf fragt das Programm nicht nach einer Erweiterung.
  const a = mit((d) => { d.gebaeude.nachtraeglicheKosten = [{ text: "Anbau", jahr: 2025, betrag: "12000,00", kaufnah: false }]; });
  assert.equal(a.abschreibung.gebaeudeCent, 224000);
});

test("Abweichende Abschreibung der Vorjahre fällt auf", () => {
  assert.ok(mit((d) => { d.gebaeude.bisherAbgeschrieben = "18000,00"; }).hinweise.some((h) => h.includes("wären es 20.000,00 €")));
});

test("15-%-Grenze nach dem Kauf", () => {
  const gekauft = (d: Roh) => Object.assign(d.gebaeude, { uebergang: "2023-06-15", bisherAbgeschrieben: "3166,67" });
  // Genau 15.000 € netto sind noch erlaubt, ein Cent mehr nicht.
  const genau = mit((d) => { gekauft(d); d.erhaltung = [reparatur({ betrag: "17850,00", netto: "15000,00" })]; });
  assert.equal(cent(genau, "erhaltungDirekt"), 1785000);
  fehler((d) => { gekauft(d); d.erhaltung = [reparatur({ betrag: "17850,01", netto: "15000,01" })]; }, /mehr als 15 %/);
  // Frühere Arbeiten zählen mit: 10.000 + 5.000,01
  fehler((d) => { gekauft(d); d.erhaltung = [reparatur({ betrag: "12000,00", netto: "10000,00" })]; d.weitereArbeiten = [{ text: "Fenster", leistung: "2024-02-01", netto: "5000,01" }]; }, /„Dach“, „Fenster“/);
  // Jährliche Wartung und spätere Schäden zählen nicht.
  mit((d) => { gekauft(d); d.erhaltung = [reparatur({ betrag: "12000,00", netto: "10000,00" }), reparatur({ text: "Wartung", art: "jaehrlich", betrag: "6000,00", netto: "6000,00" })]; });
  // Nach den drei Jahren spielt die Grenze keine Rolle.
  const spaeter = mit((d) => { Object.assign(d.gebaeude, { uebergang: "2022-04-19", bisherAbgeschrieben: "5500,00" }); d.erhaltung = [reparatur({ betrag: "30000,00", netto: "25000,00" })]; });
  assert.equal(spaeter.kaufnah?.bis, "2025-04-19");
  fehler((d) => { Object.assign(d.gebaeude, { uebergang: "2022-04-20", bisherAbgeschrieben: "5500,00" }); d.erhaltung = [reparatur({ betrag: "30000,00", netto: "25000,00" })]; }, /mehr als 15 %/);
});

test("Arbeiten über der 15-%-Grenze laufen über die Abschreibung", () => {
  const umbau = { text: "Bad", jahr: 2025, betrag: "23800,00", kaufnah: true, leistung: "2025-02-01", netto: "20000,00" };
  const gekauft = (d: Roh) => Object.assign(d.gebaeude, { uebergang: "2024-01-01", bisherAbgeschrieben: "2000,00", nachtraeglicheKosten: [umbau] });
  assert.equal(mit(gekauft).abschreibung.gebaeudeCent, 247600); // 2 % × 123.800
  fehler((d) => { gekauft(d); d.erhaltung = [reparatur()]; }, /Betroffen: „Dach“/); // Dann gehört auch die kleine Reparatur dazu.
  fehler((d) => { gekauft(d); Object.assign(umbau, { netto: "15000,00" }); }, /„kaufnah“ falsch/);
});

/** Kauf 01.07.2024 für 160.000 €, Grenze 24.000 €, Miete 12 × 800 = 9.600 €. Erfunden. */
const neuGekauft = (d: Roh): void => {
  Object.assign(d.gebaeude, { fertigstellungsjahr: 1995, uebergang: "2024-07-01", gebaeudekosten: "160000,00", bisherAbgeschrieben: "1600,00" });
  d.einnahmen[0].betrag = "800,00";
};
const besser = (mehr: Roh = {}): Roh => ({ text: "Bad, Heizung, Fenster", jahr: 2025, betrag: "23800,00", kaufnah: false, erweiterung: false, leistung: "2025-03-01", netto: "20000,00", ...mehr });

test("15-%-Grenze: wesentliche Verbesserungen zählen mit, Erweiterungen nicht", () => {
  const maler = reparatur({ text: "Maler", betrag: "11900,00", netto: "10000,00" });
  // 20.000 + 10.000 = 30.000 > 24.000. Früher kam hier still ein Verlust von 9.600 − 3.676 − 11.900 = −5.976 € heraus.
  fehler((d) => { neuGekauft(d); d.gebaeude.nachtraeglicheKosten = [besser()]; d.erhaltung = [maler]; }, /netto 30\.000,00 €.*\n?.*Betroffen: „Maler“/s);
  // Wie gemeldet eingetragen: 2 % × (160.000 + 23.800 + 11.900) = 3.914. 9.600 − 3.914 = 5.686
  const richtig = mit((d) => { neuGekauft(d); d.gebaeude.nachtraeglicheKosten = [besser(), besser({ text: "Maler", betrag: "11900,00", netto: "10000,00", kaufnah: true, erweiterung: undefined })]; });
  assert.equal(richtig.ueberschussCent, 568600);
  assert.equal(richtig.kaufnah?.bisherCent, 3000000);
  // Ein Anbau zählt nicht: 9.600 − 3.676 − 11.900 = −5.976
  const anbau = mit((d) => { neuGekauft(d); d.gebaeude.nachtraeglicheKosten = [{ text: "Anbau", jahr: 2025, betrag: "23800,00", kaufnah: false, erweiterung: true }]; d.erhaltung = [maler]; });
  assert.deepEqual([anbau.ueberschussCent, anbau.kaufnah?.bisherCent], [-597600, 1000000]);
  // Genau 24.000 € geht, ein Cent mehr nicht.
  const genau = mit((d) => { neuGekauft(d); d.gebaeude.nachtraeglicheKosten = [besser({ netto: "14000,00" })]; d.erhaltung = [maler]; });
  assert.equal(genau.kaufnah?.bisherCent, 2400000);
  assert.ok(genau.hinweise.some((h) => h.includes("„Bad, Heizung, Fenster“") && h.includes("Rn. 77")));
  fehler((d) => { neuGekauft(d); d.gebaeude.nachtraeglicheKosten = [besser({ netto: "14000,01" })]; d.erhaltung = [maler]; }, /mehr als 15 %/);
  // Nach dem letzten Tag der drei Jahre zählt die Verbesserung nicht mehr.
  const spaet = (leistung: string) => (d: Roh): void => { neuGekauft(d); Object.assign(d.gebaeude, { uebergang: "2022-07-01", bisherAbgeschrieben: "8000,00", nachtraeglicheKosten: [besser({ leistung })] }); d.erhaltung = [maler]; };
  fehler(spaet("2025-07-01"), /mehr als 15 %/);
  assert.equal(mit(spaet("2025-07-02")).kaufnah?.bisherCent, 1000000);
});

test("15-%-Grenze: fehlende Angaben zu späteren Kosten fragt das Programm nach", () => {
  const ohne = (feld: string) => (d: Roh): void => { neuGekauft(d); const b = besser(); delete b[feld]; d.gebaeude.nachtraeglicheKosten = [b]; };
  fehler(ohne("erweiterung"), /„erweiterung“ fehlt/);
  fehler(ohne("leistung"), /„leistung“/);
  fehler(ohne("netto"), /„netto“/);
  fehler((d) => { neuGekauft(d); d.gebaeude.nachtraeglicheKosten = [besser({ netto: "23800,01" })]; }, /höher als „betrag“/);
  // Gefragt wird bis ein Jahr nach dem Ende am 01.07.2024, danach nicht mehr.
  const gekauft = (uebergang: string, bisher: string) => (d: Roh): void => { neuGekauft(d); Object.assign(d.gebaeude, { uebergang, bisherAbgeschrieben: bisher, nachtraeglicheKosten: [{ text: "Bad", jahr: 2025, betrag: "1000,00", kaufnah: false }] }); };
  fehler(gekauft("2021-07-01", "11200,00"), /„erweiterung“ fehlt/);
  assert.equal(mit(gekauft("2020-07-01", "14400,00")).abschreibung.gebaeudeCent, 322000); // 2 % × 161.000
});

test("15-%-Grenze: früher verteilte Reparaturen zählen mit", () => {
  const frueher = (mehr: Roh) => (d: Roh): void => { neuGekauft(d); d.erhaltungFrueher = [{ jahr: 2024, betrag: "35700,00", jahre: 3, ...mehr }]; };
  fehler(frueher({}), /„netto“ fehlt: .*bis zum 01\.07\.2027/);
  fehler(frueher({ netto: "30000,00" }), /netto 30\.000,00 €.*Betroffen: verteilte Reparaturen aus 2024/s);
  fehler(frueher({ netto: "35700,01" }), /höher als „betrag“/);
  // Nur Ausnahmen, z. B. ein später entstandener Schaden: 35.700 / 3 = 11.900
  const schaden = mit(frueher({ netto: "0,00" }));
  assert.deepEqual([cent(schaden, "erhaltungVor1"), schaden.kaufnah?.bisherCent], [1190000, 0]);
  // 20.000 früher und 4.000 jetzt sind genau 24.000. Ein Cent mehr bricht ab.
  const dazu = (netto: string) => (d: Roh): void => { frueher({ netto: "20000,00" })(d); d.erhaltung = [reparatur({ betrag: "4760,01", netto })]; };
  assert.equal(mit(dazu("4000,00")).kaufnah?.bisherCent, 2400000);
  fehler(dazu("4000,01"), /„Dach“, verteilte Reparaturen aus 2024/);
  // Auch wenn die drei Jahre 2024 endeten: Der Abzug 2025 wäre trotzdem falsch.
  fehler((d) => { frueher({ netto: "30000,00" })(d); Object.assign(d.gebaeude, { uebergang: "2021-07-01", bisherAbgeschrieben: "11200,00" }); }, /mehr als 15 %/);
  // Kauf 2010: 15 % × 60.000 = 9.000. Die 10.000 von 2024 zählen nicht mehr, 11.900 / 3 = 3.966,67 bleiben abziehbar.
  const alt = (uebergang: string, bisher: string) => (d: Roh): void => {
    neuGekauft(d);
    Object.assign(d.gebaeude, { uebergang, gebaeudekosten: "60000,00", bisherAbgeschrieben: bisher });
    d.erhaltungFrueher = [{ jahr: 2024, betrag: "11900,00", jahre: 3, netto: "10000,00" }];
  };
  const lange = mit(alt("2010-07-01", "17400,00"));
  assert.deepEqual([cent(lange, "erhaltungVor1"), lange.kaufnah], [396667, null]);
  // Rand: Die drei Jahre enden 2023, bezahlt werden kann bis 2024. Enden sie 2022, zählt 2024 nicht mehr.
  fehler(alt("2020-12-31", "4900,00"), /netto 10\.000,00 €/);
  assert.equal(cent(mit(alt("2019-12-31", "6100,00")), "erhaltungVor1"), 396667);
  // „netto“ gilt schon nur für den vermieteten Teil, die Grenze ebenso: 15 % × 160.000 × 50 % = 12.000
  const halb = (netto: string) => (d: Roh): void => { frueher({ netto })(d); d.wohnflaeche.vermietet = "50,00"; };
  assert.equal(mit(halb("12000,00")).kaufnah?.bisherCent, 1200000);
  fehler(halb("12000,01"), /mehr als 15 %/);
});

test("15-%-Grenze: Übergang am 29. Februar endet am 28. Februar (§ 188 Abs. 2 und 3 BGB)", () => {
  const schalt = (leistung: string) => (d: Roh): void => { Object.assign(d.gebaeude, { uebergang: "2024-02-29", bisherAbgeschrieben: "1833,33" }); d.weitereArbeiten = [{ text: "Fenster", leistung, netto: "1000,00" }]; };
  const a = mit(schalt("2027-02-28"));
  assert.deepEqual([a.kaufnah?.bis, a.kaufnah?.bisherCent], ["2027-02-28", 100000]);
  assert.equal(mit(schalt("2027-03-01")).kaufnah?.bisherCent, 0);
});

test("Verteilte Reparaturen: gleiche Raten, das letzte Jahr nimmt den Rest", () => {
  // 1.000 / 3 = 333,33, im dritten Jahr 1.000 − 666,66 = 333,34
  const a = mit((d) => { d.erhaltungFrueher = [{ jahr: 2023, betrag: "1000,00", jahre: 3 }, { jahr: 2024, betrag: "1000,00", jahre: 3 }]; });
  assert.equal(cent(a, "erhaltungVor2"), 33334);
  assert.equal(cent(a, "erhaltungVor1"), 33333);
  assert.deepEqual(a.positionen.filter((p) => p.schluessel.startsWith("erhaltungVor")).map((p) => p.zeile), [69, 72]);
  fehler((d) => { d.erhaltungFrueher = [{ jahr: 2023, betrag: "1000,00", jahre: 2 }]; }, /endete schon 2024/);
  fehler((d) => { d.erhaltung = [reparatur({ verteilenAufJahre: 6 })]; }, /1 bis 5/);
  fehler((d) => { d.erhaltung = [reparatur({ verteilenAufJahre: 2 }), reparatur({ verteilenAufJahre: 3 })]; }, /dieselbe Zahl/);
});

test("Teilweise vermietet: gemeinsame Kosten nach Fläche", () => {
  const a = mit((d) => {
    d.wohnflaeche = { gesamt: "200,00", vermietet: "80,00" }; // 40 %
    d.ausgaben = [{ text: "Grundsteuer", art: "umgelegt", betrag: "500,00", datum: "2025-02-15", zuordnung: "gemeinsam" }, { text: "Zinsen", art: "schuldzinsen", betrag: "1000,00", datum: "2025-02-15", zuordnung: "vermietet" }];
    d.erhaltung = [reparatur({ zuordnung: "gemeinsam" }), reparatur({ zuordnung: "vermietet" })];
    d.fahrten = [{ text: "Material", datum: "2025-03-01", kilometer: 50, zuordnung: "gemeinsam" }];
  });
  assert.equal(cent(a, "abschreibung"), 80000); // 2.000 × 40 %
  assert.equal(cent(a, "umgelegt"), 20000);
  assert.equal(cent(a, "schuldzinsen"), 100000);
  assert.equal(cent(a, "erhaltungAnteilig"), 47600); // 1.190 × 40 %
  assert.equal(cent(a, "erhaltungDirekt"), 119000);
  assert.equal(cent(a, "sonstige"), 600); // 15,00 × 40 %
  assert.equal(a.ueberschussCent, 1200000 - 80000 - 20000 - 100000 - 47600 - 119000 - 600);
  fehler((d) => { d.wohnflaeche.vermietet = "80,00"; d.erhaltung = [reparatur()]; }, /„zuordnung“ ist nicht angegeben/);
  fehler((d) => { d.wohnflaeche.vermietet = "100,01"; }, /größer als „gesamt“/);
});

test("Verbilligte Vermietung: 66 %, 50 % und darunter", () => {
  const miete = (vereinbart: string) => (d: Roh) => { d.wohnungen[0].vereinbarteWarmmiete = vereinbart; };
  assert.equal(mit(miete("660,00")).kuerzungCent, 0);
  fehler(miete("659,99"), /65,99 %.*Prognose/);
  fehler(miete("500,00"), /Zwischen 50 und 66 %/);
  // 49 %: Von 2.000 € Kosten zählen 980 €, die Miete zählt ganz.
  const a = mit(miete("490,00"));
  assert.equal(a.kuerzungCent, 102000);
  assert.equal(a.ueberschussCent, 1200000 - 98000);
  assert.equal(cent(a, "summeWerbungskosten"), 200000);
  const k = a.positionen.at(-1);
  assert.deepEqual([k?.zeile, k?.kennzahl, k?.text, k?.eintragenEuro], [87, "50", "Kürzung der Werbungskosten um 51,00 %", null]);
  fehler((d) => { miete("490,00")(d); d.wohnungen.push({ name: "Zweite", vereinbarteWarmmiete: "900,00", ortsueblicheWarmmiete: "900,00", angehoerige: false }); }, /mehreren Wohnungen/);
});

test("Zinsen: Das Programm erinnert daran, wer den Kredit aufgenommen hat", () => {
  const KREDIT = /^Kredit: .*nur auf jemand anderen als den Eigentümer.*H 21\.2 EStH/;
  const zahl = (a: AnlageV) => a.hinweise.filter((h) => KREDIT.test(h)).length;
  for (const art of ["schuldzinsen", "finanzierung"]) assert.equal(zahl(mit((d) => { d.ausgaben = [{ text: "Bank", art, betrag: "100,00", datum: "2025-05-05" }]; })), 1, art);
  assert.equal(zahl(mit(() => {})), 0);
});

test("10-Tage-Regel für Miete und Kosten", () => {
  const zahlung = (datum: string, gehoertZuJahr: number, faelligkeit: string) => (d: Roh) => { d.einnahmen = [{ text: "Miete", art: "miete", betrag: "1000,00", datum, gehoertZuJahr, faelligkeit }]; };
  assert.equal(mit(zahlung("2026-01-08", 2025, "2025-12-31")).einnahmenCent, 100000); // zurück nach 2025
  assert.equal(mit(zahlung("2026-01-11", 2025, "2025-12-31")).einnahmenCent, 0); // ein Tag zu spät
  assert.equal(mit(zahlung("2025-01-05", 2024, "2024-12-03")).einnahmenCent, 100000); // Fälligkeit außerhalb
  assert.equal(mit(zahlung("2024-12-30", 2025, "2025-01-03")).einnahmenCent, 100000);
  fehler((d) => { d.einnahmen = [{ text: "Miete", art: "miete", betrag: "1000,00", datum: "2026-01-08" }]; }, /liegt nicht in 2025/);
});

test("Vermietung an Angehörige nutzt eigene Zeilen", () => {
  const a = mit((d) => { d.wohnungen[0].angehoerige = true; d.einnahmen.push({ text: "Nebenkosten", art: "nebenkosten", betrag: "100,00", vonMonat: 1, bisMonat: 12 }); });
  assert.deepEqual(a.positionen.slice(0, 2).map((p) => [p.zeile, p.kennzahl]), [[19, "03"], [22, "05"]]);
});

test("2026: gerechnet wird, Zeilen bleiben offen", () => {
  const a = mit((d) => { d.jahr = 2026; d.gebaeude.bisherAbgeschrieben = "22000,00"; });
  assert.equal(a.ueberschussCent, 1000000); // 12.000 − 2.000
  assert.ok(a.positionen.every((p) => p.zeile === null && p.kennzahl === null && p.eintragenEuro === null));
  assert.ok(a.hinweise.some((h) => h.includes("2026 sind noch offen")));
  fehler((d) => { d.jahr = 2024; }, /Anlage V: Das Steuerjahr 2024 wird nicht unterstützt/);
});

test("Verlust und Leerstand", () => {
  const a = mit((d) => { d.einnahmen = []; d.wohnungen = []; });
  assert.equal(a.ueberschussCent, -200000);
  assert.ok(a.hinweise.some((h) => h.includes("ernsthaft vermieten")));
});

test("Ausschlüsse, fehlende Antworten und Tippfehler brechen ab", () => {
  for (const feld of Object.keys((JSON.parse(BEISPIEL) as Roh)["ausschluss"])) {
    fehler((d) => { d.ausschluss[feld] = true; }, new RegExp(`„${feld}“: .*${feld === "miteigentum" ? "Befehl „feststellung“" : "nicht unterstützt"}`));
    fehler((d) => { delete d.ausschluss[feld]; }, new RegExp(`„${feld}“ fehlt`));
  }
  fehler((d) => { d.mieten = []; }, /„mieten“ gibt es hier nicht/);
  fehler((d) => { d.einnahmen[0].betrag = "-5,00"; }, /größer als 0,00/);
  fehler((d) => { d.erhaltung = [reparatur({ leistung: "2014-12-31" })]; }, /vor dem Übergang/);
  fehler((d) => { d.gebaeude.uebergang = "2026-02-01"; }, /nach 2025/);
});
