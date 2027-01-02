import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { GMBH_AUSSCHLUESSE, type Gmbhabschluss, SteuernFehler, berechneGmbh, berechneVoranmeldung, leseAbschlussangaben, leseBuchhaltung } from "../src/index.ts";
import { SALDEN, angaben, rechne } from "./gmbh-hilfe.ts";
import { anlage, ausgabe, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const wurzel = resolve(import.meta.dirname, "../../..");
const lies = (name: string): string => readFileSync(join(wurzel, "beispiel", name), "utf8");

const salden = (a: Gmbhabschluss): Record<string, number> => Object.fromEntries(a.saldenliste.map((s) => [s.konto, s.saldoCent]));
function bricht(muster: RegExp, ...args: Parameters<typeof rechne>): void {
  assert.throws(() => rechne(...args), (f) => f instanceof SteuernFehler && muster.test(f.meldungen.join("\n")), String(muster));
}

test("Beispiel: ganzer Abschluss, von Hand gerechnet (beispiel/README.md)", () => {
  const { buchhaltung } = leseBuchhaltung(lies("gmbh-2026.json"));
  const a = berechneGmbh(buchhaltung, leseAbschlussangaben(lies("gmbh-abschluss-2026.json")));
  assert.deepEqual(Object.fromEntries(a.guv.map((p) => [p.posten, p.betragCent])), {
    "1": 6530000, "5a": -2300000, "6a": -875000, "6b": -175000, "7a": -135000, "8": -1454000, "13": -27000, "14": -472085,
  });
  assert.deepEqual(Object.fromEntries([...a.bilanz.aktiva, ...a.bilanz.passiva.map((p) => ({ ...p, posten: `P ${p.posten}` }))].map((p) => [p.posten, p.betragCent])), {
    "A.II.3": 315000, "B.I.3": 900000, "B.II.1": 595000, "B.IV": 4046500, C: 30000,
    "P A.I": 2500000, "P A.IV": 807000, "P A.V": 1091915, "P B.2": 431785, "P B.3": 160000, "P C.2": 400000, "P C.3": 200000, "P C.8": 205800, "P D": 90000,
  });
  assert.equal(a.bilanz.summeCent, 5886500);
  assert.equal(a.koerperschaftsteuer.zuVersteuerndesEinkommen, 1567000);
  assert.equal(a.koerperschaftsteuer.erstattungKoerperschaftsteuer, -195000);
  assert.equal(a.gewerbesteuer.gewerbesteuer, 223860);
  assert.equal(a.steueraufwand.vorjahre.gewerbesteuer, 300);
  // Die offene Umsatzsteuer ist genau die Voranmeldung für das 4. Quartal.
  assert.equal(-(salden(a)["2410"] ?? 0), berechneVoranmeldung(buchhaltung, "2026-Q4").vorauszahlungCent);
});

test("UG: ein Viertel des Gewinns nach Verlustvortrag in die Rücklage", () => {
  // 10.000 − 1.500 KSt − 82,50 Soli − 1.400 GewSt = 7.017,50. (7.017,50 − 1.000) / 4 = 1.504,375, aufgerundet
  const a = rechne([einnahme("regel-19", "2026-05-05", { netto: "10000,00", steuer: "1900,00" })],
    angaben("15900,00", {}, { salden: { "1500": "4000,00", "2000": "5000,00", "2020": "-2000,00", "2030": "1000,00" } }), { rechtsform: "ug" });
  assert.equal(a.jahresergebnisCent, 701750);
  assert.equal(a.einstellungRuecklageCent, 150438);
  assert.deepEqual(a.bilanz.passiva.find((p) => p.posten === "A.IV"), { posten: "A.IV", text: "Bilanzgewinn", betragCent: 451312 });
  assert.deepEqual(a.folgejahr.vorjahr["salden"], { "1500": "15900,00", "2000": "5000,00", "2015": "1504,38", "2020": "-1000,00", "2030": "5513,12", "2100": "1400,00", "2120": "1500,00", "2130": "82,50", "2410": "1900,00" });
});

test("UG ab 25.000 € Stammkapital: keine Pflicht zur Rücklage (§ 5a Abs. 5 GmbHG)", () => {
  const ug = (stammkapital: string, vortrag: string, rest: Felder = {}) => rechne([einnahme("steuerfrei-ohne-vorsteuer", "2026-05-05", { netto: "1000,00", steuer: "0,00" })],
    angaben("31000,00", {}, { salden: { "1500": "30000,00", "2000": stammkapital, "2020": vortrag, ...rest } }), { rechtsform: "ug" });
  // 1.000 − 150 KSt − 8,25 Soli − 140 GewSt = 701,75, ein Viertel 175,4375, aufgerundet
  const klein = ug("24999,00", "5001,00");
  assert.equal(klein.jahresergebnisCent, 70175);
  assert.equal(klein.einstellungRuecklageCent, 17544);
  const gross = ug("25000,00", "4500,00", { "2015": "500,00" });
  assert.equal(gross.jahresergebnisCent, 70175);
  assert.equal(gross.einstellungRuecklageCent, 0);
  assert.equal(salden(gross)["2015"], -50000);
  assert.ok(gross.hinweise.some((h) => /§ 5a Abs\. 5 GmbHG.*bleibt unverändert/.test(h)));
});

test("Verlust des halben Stammkapitals: UG unter 25.000 € bekommt den Abschluss mit Hinweis", () => {
  const verlust = (rechtsform: string, kapital: string, netto: string, bank: string): Parameters<typeof rechne> => [
    [ausgabe("ohne-umsatzsteuer", "2026-03-03", { netto, steuer: "0,00" })], angaben(bank, {}, { salden: { "1500": kapital, "2000": kapital } }), { rechtsform }];
  const a = rechne(...verlust("ug", "1000,00", "600,00", "400,00"));
  assert.equal(a.jahresergebnisCent, -60000);
  assert.ok(a.hinweise.some((h) => h.includes("§ 5a Abs. 4 GmbHG")));
  assert.ok(!rechne(...verlust("ug", "1000,00", "499,99", "500,01")).hinweise.some((h) => h.includes("§ 5a")));
  bricht(/§ 49 Abs\. 3 GmbHG/, ...verlust("ug", "25000,00", "12500,00", "12500,00"));
  bricht(/Überschuldung/, ...verlust("ug", "1000,00", "1000,01", "-0,01").map((x, i) => (i === 1 ? angaben("1000,00", {}, { salden: { "1500": "1000,00", "2000": "1000,00" } }) : i === 0 ? [ausgabe("ohne-umsatzsteuer", "2026-03-03", { netto: "1000,01", steuer: "0,00", zahlungsdatum: null })] : x)) as Parameters<typeof rechne>);
  bricht(/mindestens 25\.000,00 €.*nicht der eingezahlte Teil.*"rechtsform": "ug"/, ...verlust("gmbh", "1000,00", "1,00", "999,00"));
});

test("Zinsen und Zuschläge des Finanzamts: abziehbar je nach Steuer (§ 10 Nr. 2 KStG, § 4 Abs. 5b EStG)", () => {
  const mit = (text: string, nebenleistung: Felder | null, kategorie = "schuldzinsenUebrige") => rechne([
    einnahme("steuerfrei-ohne-vorsteuer", "2026-03-03", { id: "e1", netto: "100000,00", steuer: "0,00" }),
    ausgabe("ohne-umsatzsteuer", "2026-04-04", { id: "z1", text, kategorie, netto: "1000,00", steuer: "0,00" }),
  ], angaben("129000,00", nebenleistung ? { nebenleistungen: [{ buchung: "z1", ...nebenleistung }] } : {}));
  const steuern = (a: Gmbhabschluss) => [a.koerperschaftsteuer.koerperschaftsteuer, a.koerperschaftsteuer.solidaritaetszuschlag, a.gewerbesteuer.gewerbesteuer];
  // 100.000: 15 % = 15.000, davon 5,5 % = 825, 3.500 × 4 = 14.000. Mit 1.000 Abzug: 14.850, 816,75, 3.465 × 4 = 13.860
  const [ohne, mitAbzug] = [[1500000, 82500, 1400000], [1485000, 81675, 1386000]];
  const fall = (steuer: string, art: string) => steuern(mit("Finanzamt", { steuer, art }));
  for (const steuer of ["koerperschaftsteuer", "solidaritaetszuschlag", "gewerbesteuer"]) for (const art of ["nachzahlungszinsen", "andere-zinsen", "zuschlag"]) assert.deepEqual(fall(steuer, art), ohne, `${steuer} ${art}`);
  for (const steuer of ["umsatzsteuer", "lohnsteuer"]) {
    for (const art of ["nachzahlungszinsen", "andere-zinsen", "zuschlag"]) assert.deepEqual(fall(steuer, art), mitAbzug, `${steuer} ${art}`);
    // Nie abziehbar: § 4 Abs. 5 Satz 1 Nr. 8a und 12 EStG
    for (const art of ["hinterziehungszinsen", "schaetzungszuschlag"]) assert.deepEqual(fall(steuer, art), ohne, `${steuer} ${art}`);
  }
  // Im Ergebnis vor Steuern stehen die 1.000 immer.
  assert.equal(mit("Finanzamt", { steuer: "gewerbesteuer", art: "zuschlag" }).ergebnisVorSteuernCent, 9900000);

  const offen = (text: string, kategorie?: string): void => assert.throws(() => mit(text, null, kategorie), (f) => f instanceof SteuernFehler && f.meldungen.join().includes(`Zu welcher Steuer gehört „${text}“`), text);
  for (const text of ["Zinsen Finanzamt auf Körperschaftsteuer", "Verspätungszuschlag", "Säumniszuschläge 2025", "Nachzahlungszinsen", "Mahngebühr Finanzkasse", "Zinsen KSt 2024", "Zinsen zum Solidaritätszuschlag", "Hinterziehungszinsen Umsatzsteuer"]) offen(text, "uebrige");
  // Klar abziehbar, nicht abziehbar gebucht oder keine Steuer: gerechnet wird nach der Kategorie.
  assert.deepEqual(steuern(mit("Säumniszuschlag Umsatzsteuer", null)), mitAbzug);
  assert.deepEqual(steuern(mit("Zinsen auf Körperschaftsteuer", null, "nichtAbziehbar")), ohne);
  for (const text of ["Säumniszuschlag Krankenkasse", "Darlehenszinsen Bank", "Zinsen, umsatzsteuerfrei"]) assert.ok(!mit(text, null).hinweise.some((h) => h.includes("sieht nach Zinsen")), text);
  assert.deepEqual(steuern(mit("Verspätungszuschlag Spedition", { steuer: "keine" })), mitAbzug);

  const wirft = (muster: RegExp, ...args: Parameters<typeof mit>): void => assert.throws(() => mit(...args), (f) => f instanceof SteuernFehler && muster.test(f.meldungen.join("\n")), String(muster));
  wirft(/Bußgeld.*„nichtAbziehbar“/, "Bußgeld Falschparken", null, "uebrige");
  assert.deepEqual(steuern(mit("Bußgeld Falschparken", null, "nichtAbziehbar")), ohne);
  wirft(/sonst zählt sie doppelt/, "Gewerbesteuer 2026", null, "nichtAbziehbar");
  assert.deepEqual(steuern(mit("Gewerbesteuererklärung 2025", null, "uebrige")), mitAbzug);
  for (const text of ["Gewerbesteuervorauszahlung Q2", "KSt 2023"]) wirft(/unter „steuern“, sonst zählt sie doppelt/, text, null, "uebrige");
  for (const text of ["Zahlung Finanzamt", "Steuernachzahlung 2022"]) for (const kategorie of ["uebrige", "nichtAbziehbar"]) wirft(/Wofür ging .* an das Finanzamt\?/, text, null, kategorie);
  wirft(/Zu welcher Steuer gehört „FA Berlin Zinsen“/, "FA Berlin Zinsen", null);
  // Was der Text nicht verrät, rechnet das Programm mit. Der Hinweis dazu steht immer da.
  assert.ok(mit("Überweisung Mai", null).hinweise.some((h) => h.includes("nur am Text und findet nicht alle")));
  wirft(/„z1“ ist keine Ausgabe|„x“ ist keine Ausgabe/, "Miete", { buchung: "x", steuer: "keine" });
  wirft(/gibt es keine „art“/, "Miete", { steuer: "keine", art: "zuschlag" });
});

test("Rückstellung für Steuern oder Zinsen dazu bricht ab, für die Steuererklärung nicht", () => {
  const mit = (name: string): Parameters<typeof rechne> => [[], angaben("30000,00", { rueckstellungen: [{ name, art: "uebrige", vorjahr: "0,00", verbraucht: "0,00", aufgeloest: "0,00", jahresende: "500,00" }] })];
  bricht(/mindern/, ...mit("Zinsen Finanzamt Körperschaftsteuer"));
  bricht(/mindern/, ...mit("Gewerbesteuer 2026"));
  for (const name of ["Jahresabschluss und Steuererklärungen", "Nachzahlungszinsen Umsatzsteuer"]) assert.equal(rechne(...mit(name)).jahresergebnisCent, -50000);
});

test("Viele Fremdleistungen: Nachfrage nach Lizenzen ab der Grenze (§ 8 Nr. 1 Buchst. f GewStG)", () => {
  // Ein Viertel von 800.000 ist genau der Freibetrag von 200.000.
  const mit = (netto: string, bank: string) => rechne([einnahme("steuerfrei-ohne-vorsteuer", "2026-03-03", { netto: "900000,00", steuer: "0,00" }), ausgabe("ohne-umsatzsteuer", "2026-03-03", { kategorie: "fremdleistungen", netto, steuer: "0,00" })], angaben(bank));
  const fragt = (a: Gmbhabschluss) => a.hinweise.some((h) => h.includes("Lizenzen oder andere Rechte auf Zeit"));
  assert.equal(fragt(mit("800000,00", "130000,00")), false);
  assert.equal(fragt(mit("800001,00", "129999,00")), true);
});

test("Verlust wird vorgetragen, ein Vortrag mindert den Gewinn", () => {
  const vv = { verlustvortragKoerperschaftsteuer: "2000,00", verlustvortragGewerbesteuer: "500,00" };
  const verlust = rechne([ausgabe("ohne-umsatzsteuer", "2026-03-03", { netto: "1000,00", steuer: "0,00" })], angaben("29000,00", {}, vv));
  assert.equal(verlust.jahresergebnisCent, -100000);
  assert.equal(verlust.koerperschaftsteuer.verlustvortragJahresende, 300000);
  assert.equal(verlust.gewerbesteuer.verlustvortragJahresende, 150000);
  // KSt auf 3.000 = 450, GewSt auf 4.500: 157,50, abgerundet 157 × 4 = 628
  const gewinn = rechne([einnahme("steuerfrei-ohne-vorsteuer", "2026-03-03", { netto: "5000,00", steuer: "0,00" })], angaben("35000,00", {}, vv));
  assert.equal(gewinn.koerperschaftsteuer.koerperschaftsteuer, 45000);
  assert.equal(gewinn.gewerbesteuer.gewerbesteuer, 62800);
  assert.equal(gewinn.koerperschaftsteuer.verlustvortragJahresende, 0);
});

test("Anlage verkauft oder verschrottet: Abschreibung bis zum Abgang, dann Gewinn oder Verlust", () => {
  // 3.600 auf 72 Monate, 50 im Monat. Anfang 2.400, bis Juni 300, Rest 2.100
  const kauf = { netto: "3600,00", steuer: "684,00", abschreibung: "linear", nutzungsdauerJahre: 6 };
  const vorher = { salden: { ...SALDEN, "1020": "2400,00", "2020": "7400,00" } };
  const verkauf = rechne([anlage("2024-01-09", { ...kauf, abgang: { art: "verkauf", datum: "2026-06-30", steuerfall: "regel-19", netto: "2500,00", steuer: "475,00", rechnungsdatum: "2026-06-30", zahlungsdatum: "2026-07-02" } })], angaben("32975,00", {}, vorher));
  assert.deepEqual([salden(verkauf)["6100"], salden(verkauf)["4110"], salden(verkauf)["1020"], salden(verkauf)["2410"]], [30000, -40000, undefined, -47500]);
  const weg = rechne([anlage("2024-01-09", { ...kauf, abgang: { art: "verschrottung", datum: "2026-06-30" } })], angaben("30000,00", {}, vorher));
  assert.deepEqual([salden(weg)["6100"], salden(weg)["6420"]], [30000, 210000]);
});

test("Erinnerungswert von 1 €: bleibt in der Bilanz, beim Abgang Verlust oder weniger Gewinn", () => {
  const alt = (rest: object = {}) => anlage("2018-01-09", { netto: "3600,00", steuer: "684,00", abschreibung: "linear", nutzungsdauerJahre: 6, buchwertVorjahr: "1,00", ...rest });
  const vorher = { salden: { ...SALDEN, "1020": "1,00", "2020": "5001,00" } };
  const bleibt = rechne([alt()], angaben("30000,00", {}, vorher));
  assert.deepEqual([salden(bleibt)["1020"], salden(bleibt)["6100"], bleibt.jahresergebnisCent], [100, undefined, 0]);
  assert.match(bleibt.hinweise.join(), /Erinnerungswert/);
  const weg = rechne([alt({ abgang: { art: "verschrottung", datum: "2026-06-30" } })], angaben("30000,00", {}, vorher));
  assert.deepEqual([salden(weg)["1020"], salden(weg)["6420"], weg.jahresergebnisCent], [undefined, 100, -100]);
  // 50,00 Erlös − 1,00 = 49,00 Gewinn
  const verkauf = rechne([alt({ abgang: { art: "verkauf", datum: "2026-06-30", steuerfall: "regel-19", netto: "50,00", steuer: "9,50", rechnungsdatum: "2026-06-30", zahlungsdatum: "2026-07-02" } })], angaben("30059,50", {}, vorher));
  assert.deepEqual([salden(verkauf)["4110"], salden(verkauf)["1020"]], [-4900, undefined]);
  // Alter Computer, steuerlich in einem Jahr abgeschrieben
  const pc = rechne([anlage("2023-01-09", { netto: "1500,00", steuer: "285,00", abschreibung: "digital-1-jahr", buchwertVorjahr: "1,00" })], angaben("30000,00", {}, vorher));
  assert.equal(salden(pc)["1020"], 100);
  bricht(/abgelaufen/, [alt({ buchwertVorjahr: "1,01" })], angaben("30000,00", {}, vorher));
  bricht(/Mehr als 1,00 €/, [anlage("2023-01-09", { netto: "1500,00", steuer: "285,00", abschreibung: "digital-1-jahr", buchwertVorjahr: "1,01" })], angaben("30000,00", {}, vorher));
  // 2027 gilt dasselbe
  const spaeter = rechne([alt()], angaben("30000,00", { jahr: 2027 }, vorher), {}, 2027);
  assert.equal(salden(spaeter)["1020"], 100);
});

test("Kleinunternehmer: Steuer nach § 13b ist Kosten und Schuld", () => {
  const a = rechne([ausgabe("13b-eu-19", "2026-03-03", { kategorie: "edv", netto: "100,00", steuer: "0,00" })], angaben("29900,00"), { umsatzsteuer: "kleinunternehmer", gesamtumsatzVorjahr: "10000,00" });
  assert.deepEqual([salden(a)["6360"], salden(a)["2410"]], [11900, -1900]);
  assert.ok(!a.fristen.some((f) => f.was.startsWith("Umsatzsteuer")));
});

test("Abgrenzung: nach Tagen, wenn der Zeitraum nicht aus ganzen Monaten besteht", () => {
  // 365 Tage, 15 davon im Dezember 2026
  const a = rechne([ausgabe("ohne-umsatzsteuer", "2026-12-17", { netto: "365,00", steuer: "0,00" })], angaben("29635,00", { abgrenzungen: [{ buchung: "b1", von: "2026-12-17", bis: "2027-12-16" }] }));
  assert.deepEqual([salden(a)["1600"], salden(a)["6400"]], [35000, 1500]);
  assert.deepEqual(a.folgejahr.vorjahr["abgegrenzt"], [{ text: "Test", art: "uebrige", betrag: "350,00", von: "2026-12-17", bis: "2027-12-16" }]);
});

test("Im Voraus erhalten, Rest auf 0,00 € gerundet: kein Eintrag für das nächste Jahr", () => {
  // 1 von 365 Tagen liegt in 2026: 1,24 / 365 ergibt 0,00
  const a = rechne([einnahme("regel-19", "2025-01-02", { netto: "1,24", steuer: "0,24" })], angaben("30001,48", { jahr: 2025, abgrenzungen: [{ buchung: "b1", von: "2025-01-02", bis: "2026-01-01" }] }), {}, 2025);
  assert.deepEqual([salden(a)["4000"], a.folgejahr.vorjahr["abgegrenzt"]], [-124, []]);
  rechne([], angaben("30001,48", { jahr: 2026, vorjahr: { ...a.folgejahr.vorjahr, steuernErledigt: false } }), {}, 2026);
});

test("Im Voraus bezahlt, Beginn erst im nächsten Jahr: verteilt ab dem Beginn, über zwei Jahreswechsel", () => {
  // 24 Monate ab 01.03.2026, im Dezember 2025 bezahlt: 0, dann 10, 12 und 2 Monate. Kosten 100 € und Erlös 300 € im Monat
  const zeitraum = { von: "2026-03-01", bis: "2028-02-29" };
  const buchungen = [
    ausgabe("ohne-umsatzsteuer", "2025-12-10", { kategorie: "beitraege", netto: "2400,00", steuer: "0,00" }),
    einnahme("regel-19", "2025-12-10", { netto: "7200,00", steuer: "1368,00" }),
  ];
  let a = rechne(buchungen, angaben("36168,00", { jahr: 2025, abgrenzungen: [{ buchung: "b1", ...zeitraum }, { buchung: "b2", ...zeitraum }] }), {}, 2025);
  assert.equal(a.ergebnisVorSteuernCent, 0);
  for (const [jahr, monate, rest] of [[2026, 10, 14], [2027, 12, 2]] as const) {
    a = rechne([], angaben("36168,00", { jahr, vorjahr: { ...a.folgejahr.vorjahr, steuernErledigt: false } }), {}, jahr);
    assert.deepEqual([salden(a)["6355"], salden(a)["4090"]], [monate * 100_00, monate * -300_00], String(jahr));
    assert.deepEqual([salden(a)["1600"], salden(a)["2600"]], [rest * 100_00, rest * -300_00], String(jahr));
  }
});

test("Im Voraus bezahlt ohne „von“: Abbruch nur, wenn das Ergebnis davon abhängt", () => {
  // 1.200 € für zwölf Monate ab 1. März, wie in Issue 222 ein Jahr länger betrachtet
  const mit = (art: string, rest: Felder): Gmbhabschluss => {
    const konto = art === "umsatz" ? { "1500": "30000,00", "2000": "25000,00", "2020": "3800,00", "2600": "1200,00" } : { "1500": "30000,00", "1600": "1200,00", "2000": "25000,00", "2020": "6200,00" };
    return rechne([], angaben("30000,00", {}, { salden: konto, abgegrenzt: [{ text: "Versicherung", art, betrag: "1200,00", ...rest }] }));
  };
  const abbruch = (was: () => unknown, muster: RegExp): void => assert.throws(was, (f) => f instanceof SteuernFehler && muster.test(f.meldungen.join("\n")), String(muster));
  for (const [art, konto, seite] of [["beitraege", "6355", 1], ["umsatz", "4090", -1]] as const) {
    assert.equal(salden(mit(art, { von: "2026-03-01", bis: "2027-02-28" }))[konto], seite * 1_000_00);
    // Lief schon vorher: 12 von 14 Monaten ab Neujahr. 1.200 × 12 / 14 = 1.028,57
    assert.equal(salden(mit(art, { von: "2025-03-01", bis: "2027-02-28" }))[konto], seite * 1_028_57);
    abbruch(() => mit(art, { bis: "2027-02-28" }), /Nr\. 1, „Versicherung“: „von“ fehlt/);
    abbruch(() => mit(art, { von: null, bis: "2027-02-28" }), /„von“ fehlt/);
    for (const von of [undefined, "2026-03-01"]) assert.equal(salden(mit(art, { von, bis: "2026-12-31" }))[konto], seite * 1_200_00);
    // Beginnt erst im Jahr danach: Alles bleibt stehen.
    assert.equal(salden(mit(art, { von: "2027-03-01", bis: "2028-02-29" }))[konto], undefined);
  }
  abbruch(() => mit("beitraege", { von: "2027-03-01", bis: "2027-02-28" }), /„bis“ liegt vor „von“/);
});

test("Zwei Jahre: „folgejahr“ passt als Vorjahr, offene Rechnungen verschwinden mit der Zahlung", () => {
  const offen = (zahlungsdatum: string | null): Felder[] => [
    einnahme("regel-19", "2025-12-10", { netto: "1000,00", steuer: "190,00", zahlungsdatum }),
    ausgabe("inland-19", "2025-12-11", { netto: "200,00", steuer: "38,00", zahlungsdatum }),
  ];
  const versicherung = ausgabe("ohne-umsatzsteuer", "2025-10-01", { kategorie: "beitraege", netto: "1200,00", steuer: "0,00" });
  const eins = rechne([...offen(null), versicherung], angaben("33800,00", {
    jahr: 2025, abgrenzungen: [{ buchung: "b3", von: "2025-10-01", bis: "2026-09-30" }],
    rueckstellungen: [{ name: "Urlaub", art: "personal", vorjahr: "0,00", verbraucht: "0,00", aufgeloest: "0,00", jahresende: "300,00" }],
    darlehen: [{ name: "Darlehen", art: "gesellschafter", vorjahr: "0,00", jahresende: "5000,00" }],
  }), {}, 2025);
  // 1.000 − 200 − 300 Versicherung − 300 Urlaub = 200. KSt 30, Soli 1,65, GewSt 200 × 3,5 % = 7 × 4 = 28
  assert.equal(eins.jahresergebnisCent, 14035);
  assert.equal(eins.bilanz.davonVerbindlichkeitenGegenueberGesellschafterCent, 500000);

  const mehr = (feld: "rueckstellungen" | "darlehen", rest: Felder): Felder[] => eins.folgejahr[feld].map((x) => ({ ...x, ...rest }));
  const zwei = rechne([...offen("2026-01-20"), { art: "umsatzsteuer", richtung: "gezahlt", betrag: "152,00", zahlungsdatum: "2026-01-12", fuer: "2025-Q4" }], angaben("32600,00", {
    vorjahr: { ...eins.folgejahr.vorjahr, steuernErledigt: false },
    rueckstellungen: mehr("rueckstellungen", { verbraucht: "100,00", aufgeloest: "200,00", jahresende: "0,00" }),
    darlehen: mehr("darlehen", { jahresende: "3000,00" }),
  }));
  // Bank: 33.800 + 1.190 − 238 − 152 − 2.000 = 32.600. Ergebnis vor Steuern: −900 Versicherung + 100 + 200 Urlaub = −600
  assert.equal(zwei.ergebnisVorSteuernCent, -60000);
  assert.deepEqual(salden(zwei), {
    "1500": 3260000, "2000": -2500000, "2020": -514035, "2100": -2800, "2120": -3000, "2130": -165, "2300": -300000,
    "4120": -20000, "6000": -10000, "6355": 90000,
  });
});

test("Steuern für frühere Jahre: erst gegen die Rückstellung, der Rest nach dem Bescheid", () => {
  const vorjahr = { salden: { ...SALDEN, "2120": "600,00", "2020": "4400,00" } };
  const steuern = [{ steuer: "koerperschaftsteuer", fuerJahr: 2025, betrag: "650,00", datum: "2026-06-10" }];
  const fertig = rechne([], angaben("29350,00", { steuern }, { ...vorjahr, steuernErledigt: true }));
  assert.deepEqual([fertig.jahresergebnisCent, fertig.ergebnisVorSteuernCent, salden(fertig)["7630"], salden(fertig)["2120"]], [-5000, 0, 5000, undefined]);
  bricht(/mehr geflossen/, [], angaben("29350,00", { steuern }, { ...vorjahr, steuernErledigt: false }));
  bricht(/„steuernErledigt“ fehlt/, [], angaben("29350,00", { steuern }, vorjahr));
  const offen = rechne([], angaben("30000,00", {}, { ...vorjahr, steuernErledigt: false }));
  assert.equal(salden(offen)["2120"], -60000);
  const zuViel = rechne([], angaben("29000,00", { steuern: [{ steuer: "gewerbesteuer", fuerJahr: 2026, betrag: "1000,00", datum: "2026-05-15" }] }));
  assert.deepEqual([zuViel.jahresergebnisCent, salden(zuViel)["1420"]], [0, 100000]);
});

test("Gutschrift: offenes Guthaben steht auf der anderen Seite der Bilanz", () => {
  const minus = { netto: "-100,00", steuer: "-19,00", korrektur: true, rechnungBezahlt: true, zahlungsdatum: null };
  const a = rechne([ausgabe("inland-19", "2026-12-05", minus), einnahme("regel-19", "2026-12-06", { ...minus, netto: "-200,00", steuer: "-38,00" })], angaben("30000,00"));
  assert.deepEqual([salden(a)["1320"], salden(a)["2420"], salden(a)["1430"]], [11900, -23800, 1900]);
});

test("Nicht stimmige oder nicht unterstützte Angaben brechen ab", () => {
  const miete = ausgabe("ohne-umsatzsteuer", "2026-03-03", { kategorie: "miete", netto: "1000,00", steuer: "0,00" });
  bricht(/Unterschied 1\.000,00/, [miete], angaben("30000,00"));
  bricht(/Konto 1200 .*380,00 €, aus den einzelnen Einträgen 0,00/, [], angaben("30000,00", {}, { salden: { ...SALDEN, "1200": "380,00", "2020": "5380,00" } }));
  bricht(/Salden gehen nicht auf/, [], angaben("30000,00", {}, { salden: { ...SALDEN, "2020": "4000,00" } }));
  bricht(/nur für UG und GmbH/, [], angaben("30000,00"), { rechtsform: "einzelunternehmen" });
  bricht(/Beide müssen dasselbe Jahr/, [], angaben("30000,00"), {}, 2025);
  bricht(/Jahr der Gründung/, [], angaben("30000,00"), { gruendung: "2026-02-01" });
  bricht(/gibt es bei UG und GmbH nicht/, [{ art: "privatentnahme", betrag: "50,00", zahlungsdatum: "2026-03-03" }], angaben("29950,00"));
  bricht(/„digital-1-jahr“ geht/, [anlage("2026-03-03", { netto: "1000,00", steuer: "190,00", abschreibung: "digital-1-jahr" })], angaben("28810,00"));
  bricht(/Überschuldung/, [{ ...miete, netto: "31000,00", zahlungsdatum: null }], angaben("30000,00"));
  bricht(/Hälfte des Stammkapitals/, [{ ...miete, netto: "20000,00" }], angaben("10000,00"));
  bricht(/im Minus/, [], angaben("30100,00", { geldkonten: [{ name: "A", jahresende: "30100,00" }, { name: "B", jahresende: "-100,00" }] }));
  bricht(/über dem Freibetrag von 200\.000,00/, [einnahme("steuerfrei-ohne-vorsteuer", "2026-03-03", { netto: "300000,00", steuer: "0,00" }), { ...miete, netto: "200000,01" }], angaben("129999,99"));
  bricht(/„vorraete“ fehlt|„vorraete“ muss/, [], angaben("30000,00", { vorraete: undefined }));
  bricht(/„liquidation“: .*nicht unterstützt/, [], angaben("30000,00", { ausschluss: { ...Object.fromEntries(Object.keys(GMBH_AUSSCHLUESSE).map((k) => [k, false])), liquidation: true } }));
  bricht(/„liquidation“ fehlt/, [], angaben("30000,00", { ausschluss: Object.fromEntries(Object.keys(GMBH_AUSSCHLUESSE).filter((k) => k !== "liquidation").map((k) => [k, false])) }));
  bricht(/„tippfehler“ gibt es hier nicht/, [], angaben("30000,00", { tippfehler: 1 }));
  const teil = (buchung: string): Felder => ({ abgrenzungen: [{ buchung, von: "2026-03-01", bis: "2027-02-28" }] });
  bricht(/„x9“ ist keine Einnahme oder Ausgabe/, [miete], angaben("29000,00", teil("x9")));
  bricht(/„b1“ ist am 31\.12\.2026 noch nicht bezahlt/, [{ ...miete, zahlungsdatum: null }], angaben("30000,00", teil("b1")));
  bricht(/„b1“ ist schon vor 2026 bezahlt/, [{ ...miete, zahlungsdatum: "2025-12-30" }], angaben("30000,00", teil("b1")));
});

test("Genau am Freibetrag der Hinzurechnung wird gerechnet", () => {
  const a = rechne([einnahme("steuerfrei-ohne-vorsteuer", "2026-03-03", { netto: "300000,00", steuer: "0,00" }), ausgabe("ohne-umsatzsteuer", "2026-03-03", { kategorie: "miete", netto: "200000,00", steuer: "0,00" })], angaben("130000,00"));
  assert.equal(a.gewerbesteuer.hinzurechnungFinanzierung, 0);
  assert.equal(a.gewerbesteuer.gewerbesteuer, 1400000);
});

test("Verlust laut Bescheid: fehlt er oder weicht er ab, gibt es kein Ergebnis", () => {
  const mit = (k: string, g: string, verlustbescheid: Felder) => [[], angaben("30000,00", {}, { verlustvortragKoerperschaftsteuer: k, verlustvortragGewerbesteuer: g, verlustbescheid })] as const;
  const bescheid = { koerperschaftsteuer: { betrag: "2000,00", vom: "2026-05-04" }, gewerbesteuer: { betrag: "500,00", vom: "2026-05-04" } };
  bricht(/Der Verlust aus dem Bescheid fehlt/, [], mit("0,00", "500,00", bescheid)[1]);
  bricht(/Gewerbesteuer: Der Bescheid vom 04\.05\.2026 stellt zum 31\.12\.2025 einen Verlust von 500,00 € fest, unter „verlustvortragGewerbesteuer“ stehen 499,99 €/, [], mit("2000,00", "499,99", bescheid)[1]);
  bricht(/kann nicht den Verlust zum 31\.12\.2025 feststellen/, [], mit("2000,00", "500,00", { ...bescheid, gewerbesteuer: { betrag: "500,00", vom: "2025-12-31" } })[1]);
  assert.ok(!rechne([], mit("2000,00", "500,00", bescheid)[1]).hinweise.some((h) => h.includes("„verlustbescheid“")));
  assert.ok(rechne([], angaben("30000,00", {}, { verlustvortragKoerperschaftsteuer: "2000,00" })).hinweise.some((h) => h.includes("Trag Datum und Betrag des Bescheids")));
  // In der Bilanz steht ein alter Verlust, im Vortrag nicht
  const vergessen = angaben("20000,00", {}, { salden: { "1500": "20000,00", "2000": "25000,00", "2020": "-5000,00" } });
  assert.ok(rechne([], vergessen).hinweise.some((h) => h.includes("Ein vergessener Verlust kostet Steuern")));
});
