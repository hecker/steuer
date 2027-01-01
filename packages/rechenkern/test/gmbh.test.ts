import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { GMBH_AUSSCHLUESSE, type Gmbhabschluss, SteuernFehler, berechneGmbh, berechneVoranmeldung, leseAbschlussangaben, leseBuchhaltung } from "../src/index.ts";
import { anlage, ausgabe, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const wurzel = resolve(import.meta.dirname, "../../..");
const lies = (name: string): string => readFileSync(join(wurzel, "beispiel", name), "utf8");

const FIRMA: Felder = { name: "Test GmbH (erfunden)", rechtsform: "gmbh", umsatzsteuer: "soll", voranmeldung: "quartal", gruendung: "2020-01-01", umsatzsteuerSeit: "immer" };
const SALDEN: Felder = { "1500": "30000,00", "2000": "25000,00", "2020": "5000,00" };
const VORJAHR: Felder = { salden: SALDEN, verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", einlagekonto: "0,00", umsatz: "0,00", arbeitnehmer: 0, abgegrenzt: [] };

/** `bank`: Stand am 31.12., muss zu den Buchungen passen */
function angaben(bank: string, rest: Felder = {}, vorjahr: Felder = {}): string {
  return JSON.stringify({
    format: "steuern-abschluss/1", jahr: 2026, sitz: "Berlin", hebesatz: 400, arbeitnehmer: 0,
    ausschluss: Object.fromEntries(Object.keys(GMBH_AUSSCHLUESSE).map((k) => [k, false])),
    vorjahr: { ...VORJAHR, ...vorjahr }, geldkonten: [{ name: "Bank", jahresende: bank }],
    vorraete: "0,00", sozialabgaben: "0,00", abgrenzungen: [], rueckstellungen: [], darlehen: [], steuern: [], ...rest,
  });
}
const rechne = (buchungen: Felder[], a: string, firma: Felder = {}, jahr = 2026): Gmbhabschluss =>
  berechneGmbh(leseBuchhaltung(datei(jahr, { ...FIRMA, ...firma }, buchungen)).buchhaltung, leseAbschlussangaben(a));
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

test("Kleinunternehmer: Steuer nach § 13b ist Kosten und Schuld", () => {
  const a = rechne([ausgabe("13b-eu-19", "2026-03-03", { kategorie: "edv", netto: "100,00", steuer: "0,00" })], angaben("29900,00"), { umsatzsteuer: "kleinunternehmer", gesamtumsatzVorjahr: "10000,00" });
  assert.deepEqual([salden(a)["6360"], salden(a)["2410"]], [11900, -1900]);
  assert.ok(!a.fristen.some((f) => f.was.startsWith("Umsatzsteuer")));
});

test("Abgrenzung: nach Tagen, wenn der Zeitraum nicht aus ganzen Monaten besteht", () => {
  // 365 Tage, 15 davon im Dezember 2026
  const a = rechne([ausgabe("ohne-umsatzsteuer", "2026-12-17", { netto: "365,00", steuer: "0,00" })], angaben("29635,00", { abgrenzungen: [{ buchung: "b1", von: "2026-12-17", bis: "2027-12-16" }] }));
  assert.deepEqual([salden(a)["1600"], salden(a)["6400"]], [35000, 1500]);
  assert.deepEqual(a.folgejahr.vorjahr["abgegrenzt"], [{ text: "Test", art: "uebrige", betrag: "350,00", bis: "2027-12-16" }]);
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
