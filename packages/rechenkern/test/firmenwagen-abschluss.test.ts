import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Gmbhabschluss, berechneBuecher, berechneFirmenwagen, berechneGmbh, berechneJahreserklaerung, erstelleGmbhEBilanz, leseAbschlussangaben, leseBuchhaltung, leseJahresdateien, monatsstand } from "../src/index.ts";
import { UEBERLASSUNG_AUSSCHLUESSE } from "../src/fahrzeug/format.ts";
import { FIRMA, angaben } from "./gmbh-hilfe.ts";
import { am, ausgabe, bricht, einnahme, werte } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const beispiel = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const DATEI = beispiel("firmenwagen-2026.json");
const ABSCHLUSS = beispiel("firmenwagen-abschluss-2026.json");
const NEIN = Object.fromEntries(Object.keys(UEBERLASSUNG_AUSSCHLUESSE).map((k) => [k, false]));
const VERTRAG: Felder = { person: "A", gesellschafter: true, vereinbartAm: "2025-12-15", von: "2026-01-01", bis: null, imLohn: true, wege: { entfernung: 10 }, ausschluss: NEIN };
/** Verbrenner, 30.000 €, 10 km: 390 € Lohn im Monat, darin 390 × 19 / 119 = 62,27 € Umsatzsteuer */
const wagen = (rest: Felder = {}, vertrag: Felder = {}): Felder => ({ id: "w", text: "Kombi", zuordnung: "ueberlassen", antrieb: "verbrenner", listenpreis: "30000,00", ...rest, ueberlassung: { ...VERTRAG, ...vertrag } });
const ALT: Felder = { id: "kauf", text: "Kombi", art: "anlage", gruppe: "kfz", abschreibung: "linear", nutzungsdauerJahre: 6, fahrzeug: "w", steuerfall: "inland-19", netto: "24000,00", steuer: "4560,00", ...am("2025-12-01"), buchwertVorjahr: "23666,67" };
const MIT_AUTO = { salden: { "1025": "23666,67", "1500": "30000,00", "2000": "25000,00", "2020": "28666,67" } };
const lies = (autos: Felder[], buchungen: Felder[]) => leseBuchhaltung(JSON.stringify({ format: "steuern-buchungen/1", jahr: 2026, firma: FIRMA, fahrzeuge: autos, buchungen })).buchhaltung;
const rechne = (autos: Felder[], buchungen: Felder[], a: string): Gmbhabschluss => berechneGmbh(lies(autos, buchungen), leseAbschlussangaben(a));
/** Soll positiv, Haben negativ */
const saldo = (a: Gmbhabschluss, konto: string): number => a.saldenliste.find((s) => s.konto === konto)?.saldoCent ?? 0;

test("Beispiel: Elektroauto ab Monatsmitte im Abschluss, von Hand gerechnet", () => {
  const { buchhaltung } = leseBuchhaltung(DATEI);
  const a = berechneGmbh(buchhaltung, leseAbschlussangaben(ABSCHLUSS));
  // 35.000 / 72 × 10 = 4.861,11
  assert.equal(saldo(a, "6100"), 4_861_11);
  assert.equal(saldo(a, "1025"), 30_138_89);
  // 100 Strom + 720 Versicherung, 2 von 12 Monaten für 2027
  assert.equal(saldo(a, "6397"), 700_00);
  assert.equal(saldo(a, "1600"), 120_00);
  // 10 × 155,04 Lohn, darin 10 × 99,67 Umsatzsteuer vom vollen Listenpreis
  assert.equal(saldo(a, "6005"), 1_550_40);
  assert.equal(saldo(a, "4105"), -553_70);
  assert.equal(saldo(a, "6000"), 12_000_00);
  // 30.000 − 12.000 − 4.861,11 − 700 − 996,70
  assert.equal(a.ergebnisVorSteuernCent, 11_442_19);
  assert.equal(a.koerperschaftsteuer.koerperschaftsteuer, 1_716_00);
  assert.equal(a.koerperschaftsteuer.solidaritaetszuschlag, 94_38);
  // 11.400 × 3,5 % × 440 %
  assert.equal(a.gewerbesteuer.gewerbesteuer, 1_755_60);
  assert.equal(a.jahresergebnisCent, 7_876_21);
  // 30.138,89 + 25.282,70 + 120
  assert.equal(a.bilanz.summeCent, 55_541_59);
  // 5.700 + 996,70 − 6.669 + 4.650,44 − 279,87 − 298,87
  assert.equal(saldo(a, "2410"), -4_099_40);
  const [f] = berechneFirmenwagen(buchhaltung).fahrzeuge;
  assert.equal(saldo(a, "6005"), f!.lohnCent);
  assert.equal(saldo(a, "6005") + saldo(a, "4105"), f!.umsatzsteuerCent);
  assert.match(a.hinweise.join("\n"), /1\.550,40 € stehen als Lohn.*553,70 € als Ertrag.*996,70 € als Umsatzsteuer/);
});

test("Umsatzsteuerkonto passt zu Voranmeldungen und Jahreserklärung, auch in jedem Zwischenstand", () => {
  const d = leseJahresdateien([DATEI, ABSCHLUSS]);
  const b = berechneBuecher(d);
  const jahr = b.umsatzsteuer.find((z) => z.zeitraum === "2026-jahr") ?? assert.fail();
  // Konten 5.700 + 996,70 − 6.669. Die Erklärung rundet auf volle Euro.
  assert.equal(jahr.kontoCent, 27_70);
  assert.equal(jahr.berechnetCent, 27_55);
  assert.equal(jahr.berechnetCent, berechneJahreserklaerung(leseBuchhaltung(DATEI).buchhaltung).jahressteuerCent);
  for (const monat of ["02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"]) {
    const z = berechneBuecher(d, { stand: monatsstand(`2026-${monat}`) });
    assert.deepEqual(z.pruefungen.filter((p) => p.stand === "passt-nicht"), [], monat);
    const lohn = z.konten.find((k) => k.konto === "6005")?.endeCent ?? 0;
    assert.equal(lohn, Math.max(Number(monat) - 2, 0) * 155_04, monat);
  }
  // Fehlt ein Monat in der Meldung, findet ihn der Abgleich.
  const falsch = JSON.parse(DATEI) as { umsatzsteuerjahr: { voranmeldungen: Record<string, Felder> } };
  // 2 × 524,57 = 1.049 × 19 % = 199,31
  falsch.umsatzsteuerjahr.voranmeldungen["2026-Q3"] = { betrag: "199,31" };
  const q3 = berechneBuecher(leseJahresdateien([JSON.stringify(falsch), ABSCHLUSS])).umsatzsteuer.find((z) => z.zeitraum === "2026-Q3");
  assert.equal(q3?.stand, "passt-nicht");
  assert.match(q3?.text ?? "", /Elektro-Kombi, private Nutzung 07\/2026/);
});

test("E-Bilanz: Auto, Sachbezug und Autokosten in eigenen Feldern", () => {
  const { buchhaltung } = leseBuchhaltung(DATEI);
  const a = leseAbschlussangaben(ABSCHLUSS);
  const w = werte(erstelleGmbhEBilanz(buchhaltung, a, berechneGmbh(buchhaltung, a), "2027-03-01"));
  const guv = "is.netIncome.regular.operatingTC";
  assert.equal(w("bs.ass.fixAss.tan.otherEquipm.passengerCars"), "30138.89");
  assert.equal(w(`${guv}.staff.salaries.inKind`), "1550.40");
  assert.equal(w(`${guv}.otherOpRevenue.ownConsumption.nonCashBenefitsCompCar`), "553.70");
  assert.equal(w(`${guv}.otherCost.vehicles`), "700.00");
  assert.equal(w("is.netIncome"), "7876.21");
});

test("Folgejahr: Das Auto läuft mit Restwert und zwölf Monaten weiter", () => {
  const vorher = berechneGmbh(leseBuchhaltung(DATEI).buchhaltung, leseAbschlussangaben(ABSCHLUSS));
  const daten = JSON.parse(DATEI) as { jahr: number; umsatzsteuerjahr?: unknown; fahrzeuge: Felder[]; buchungen: Felder[] };
  delete daten.umsatzsteuerjahr;
  const kauf = { ...daten.buchungen.find((b) => b["id"] === "kauf"), buchwertVorjahr: "30138,89" };
  const buchungen = [kauf, { id: "u", art: "umsatzsteuer", text: "Umsatzsteuer 4. Quartal 2026", richtung: "gezahlt", betrag: "4098,87", zahlungsdatum: "2027-01-11", fuer: "2026-Q4" }];
  const a = { ...JSON.parse(ABSCHLUSS) as Felder, jahr: 2027, vorjahr: { ...vorher.folgejahr.vorjahr, steuernErledigt: false }, ebilanz: undefined, abgrenzungen: [], geldkonten: [{ name: "Bank", jahresende: "21183,83" }] };
  const e = berechneGmbh(leseBuchhaltung(JSON.stringify({ ...daten, jahr: 2027, buchungen })).buchhaltung, leseAbschlussangaben(JSON.stringify(a)));
  // 35.000 / 6 = 5.833,33, 12 × 155,04, 12 × 99,67, dazu 120 € Versicherung aus dem Vorjahr
  assert.equal(saldo(e, "6100"), 5_833_33);
  assert.equal(saldo(e, "6005"), 1_860_48);
  assert.equal(saldo(e, "6397"), 120_00);
  assert.equal(e.ergebnisVorSteuernCent, -(5_833_33 + 120_00 + 1_196_04));
});

const LEASING = { beginn: "2026-07-01", ende: "2029-06-30", sonderzahlung: { kosten: "3600,00", bezahltAm: "2026-07-16" } };
const RATEN: Felder[] = [
  { id: "e", text: "Beratung", ...einnahme("regel-19", "2026-08-10", { netto: "20000,00", steuer: "3800,00" }) },
  { id: "raten", text: "Leasingraten Juli bis Dezember", ...ausgabe("inland-19", "2026-12-15", { kategorie: "kfzLeasing", fahrzeug: "w", netto: "1800,00", steuer: "342,00" }) },
  { id: "sonder", text: "Sonderzahlung", ...ausgabe("inland-19", "2026-07-16", { kategorie: "kfzLeasing", fahrzeug: "w", netto: "3600,00", steuer: "684,00" }) },
];
const VERTEILT = [{ buchung: "sonder", von: "2026-07-01", bis: "2029-06-30" }];

test("Leasing: Raten, verteilte Sonderzahlung und Überlassung ab dem 16.", () => {
  const auto = wagen({ leasing: LEASING }, { von: "2026-07-16" });
  // 30.000 + 23.800 − 2.142 − 4.284
  const a = rechne([auto], RATEN, angaben("47374,00", { abgrenzungen: VERTEILT }));
  // 1.800 + 3.600 × 6 / 36
  assert.equal(saldo(a, "6396"), 2_400_00);
  assert.equal(saldo(a, "1600"), 3_000_00);
  // 6 × 390, darin 6 × 62,27
  assert.equal(saldo(a, "6005"), 2_340_00);
  assert.equal(saldo(a, "4105"), -1_966_38);
  // 20.000 − 2.400 − 373,62
  assert.equal(a.ergebnisVorSteuernCent, 17_226_38);
  // 3.800 + 373,62 − 342 − 684
  assert.equal(saldo(a, "2410"), -3_147_62);
  assert.equal(saldo(a, "1025"), 0);
  assert.match(a.hinweise.join("\n"), /Mietkauf/);
  assert.deepEqual(a.folgejahr.vorjahr["abgegrenzt"], [{ text: "Sonderzahlung", art: "kfzLeasing", betrag: "3000,00", von: "2026-07-01", bis: "2029-06-30" }]);

  bricht(() => rechne([auto], RATEN, angaben("47374,00")), /Trag „sonder“ mit genau diesen beiden Tagen unter „abgrenzungen“ ein/);
  bricht(() => rechne([auto], RATEN, angaben("47374,00", { abgrenzungen: [{ ...VERTEILT[0], bis: "2029-05-31" }] })), /vom 01\.07\.2026 bis zum 30\.06\.2029/);
  bricht(() => rechne([auto], RATEN.slice(0, 2), angaben("51658,00")), /fehlt die Ausgabe vom 16\.07\.2026 über 3\.600,00 €/);
  const frueher = wagen({ leasing: { ...LEASING, beginn: "2025-07-01", sonderzahlung: { kosten: "3600,00", bezahltAm: "2025-07-01" } } });
  bricht(() => rechne([frueher], [], angaben("30000,00")), /Der Rest aus dem Vorjahr fehlt.*Jedes Auto braucht einen eigenen Eintrag/);
});

test("Sonderzahlung, erst im Jahr nach dem Beginn bezahlt: Abbruch in beiden Jahren", () => {
  const auto = wagen({ leasing: { ...LEASING, sonderzahlung: { kosten: "12000,00", bezahltAm: "2027-01-10" } } }, { von: "2026-07-01" });
  const rechnung: Felder = { id: "sonder", text: "Leasing", ...ausgabe("inland-19", "2026-07-01", { kategorie: "kfzLeasing", fahrzeug: "w", netto: "12000,00", steuer: "2280,00" }), zahlungsdatum: null };
  for (const zahlung of [null, "2027-01-10"]) bricht(() => rechne([auto], [{ ...rechnung, zahlungsdatum: zahlung }], angaben("30000,00")), /erst am 10\.01\.2027, das Leasing lief aber schon 2026/);
  // Auch ohne Buchung: Dann fehlten 2.000 € Kosten für sechs Monate.
  bricht(() => rechne([auto], [], angaben("30000,00")), /erst am 10\.01\.2027/);
  // Dasselbe ein Jahr später gesehen: Beginn im Vorjahr, Zahlung in diesem Jahr
  const danach = wagen({ leasing: { beginn: "2025-07-01", ende: "2028-06-30", sonderzahlung: { kosten: "12000,00", bezahltAm: "2026-01-10" } } });
  bricht(() => rechne([danach], [{ ...rechnung, leistungsdatum: "2025-07-01", zahlungsdatum: "2026-01-10" }], angaben("15720,00")), /erst am 10\.01\.2026, das Leasing lief aber schon 2025/);
});

test("Sonderzahlung vor dem Jahr, in dem das Leasing beginnt: erst 0, dann ab dem Beginn verteilt", () => {
  const leasing = (jahr: number, bezahltAm: string): Felder => ({ beginn: `${jahr}-03-01`, ende: `${jahr + 3}-02-28`, sonderzahlung: { kosten: "3600,00", bezahltAm } });
  const neu = wagen({ leasing: leasing(2027, "2026-12-15") }, { von: "2027-03-01" });
  const zahlung = { ...RATEN[2], leistungsdatum: "2026-12-15", zahlungsdatum: "2026-12-15" };
  // 30.000 − 4.284
  const eins = rechne([neu], [zahlung], angaben("25716,00", { abgrenzungen: [{ buchung: "sonder", von: "2027-03-01", bis: "2030-02-28" }] }));
  assert.equal(saldo(eins, "6396"), 0);
  assert.equal(saldo(eins, "1600"), 3_600_00);
  assert.equal(eins.ergebnisVorSteuernCent, 0);

  // Ein Jahr später gesehen: 10 von 36 Monaten, nicht 12 von 38
  const laeuft = wagen({ leasing: leasing(2026, "2025-12-15") }, { von: "2026-03-01" });
  const vorjahr = (betrag: string): Felder => ({ salden: { "1500": "30000,00", "1600": betrag, "2000": "25000,00", "2020": `${5000 + Number.parseInt(betrag, 10)},00` }, abgegrenzt: [{ text: "Sonderzahlung", art: "kfzLeasing", betrag, bis: "2029-02-28" }] });
  const zwei = rechne([laeuft], [], angaben("30000,00", {}, vorjahr("3600,00")));
  assert.equal(saldo(zwei, "6396"), 1_000_00);
  assert.equal(saldo(zwei, "1600"), 2_600_00);
  bricht(() => rechne([laeuft], [], angaben("30000,00", {}, vorjahr("3000,00"))), /noch ganz stehen, mit 3\.600,00 €/);

  // Mit „von“ im Eintrag dasselbe. Ein anderer Beginn als beim Auto bricht ab.
  const mitVon = (von: string): Felder => { const v = vorjahr("3600,00"); return { ...v, abgegrenzt: (v["abgegrenzt"] as Felder[]).map((x) => ({ ...x, von })) }; };
  assert.equal(saldo(rechne([laeuft], [], angaben("30000,00", {}, mitVon("2026-03-01"))), "6396"), 1_000_00);
  bricht(() => rechne([laeuft], [], angaben("30000,00", {}, mitVon("2026-01-01"))), /„von“: „2026-03-01“/);

  // Zahlung und Beginn im nächsten Jahr: Die Rechnung davor ist noch keine Leistung.
  const spaeter = wagen({ leasing: leasing(2027, "2027-01-10") }, { von: "2027-03-01" });
  bricht(() => rechne([spaeter], [{ ...zahlung, zahlungsdatum: null }], angaben("30000,00")), /„leistungsdatum“ ist der Beginn des Leasings/);
  assert.equal(saldo(rechne([spaeter], [{ ...zahlung, leistungsdatum: "2027-03-01", zahlungsdatum: null }], angaben("30000,00")), "6396"), 0);
});

test("Sonderzahlung nur im Text: Abbruch, wenn bei „sonderzahlung“ null steht", () => {
  const auto = wagen({ leasing: { ...LEASING, sonderzahlung: null } }, { von: "2026-07-16" });
  bricht(() => rechne([auto], [{ ...RATEN[2], text: "Leasingsonderzahlung" }], angaben("25716,00")), /„sonder“ klingt nach einer Sonderzahlung/);
  bricht(() => rechne([auto], [{ ...RATEN[2], text: "Leasing ohne Anzahlung, Sonderzahlung" }], angaben("25716,00")), /klingt nach einer Sonderzahlung/);
  for (const text of ["Leasingrate (ohne Anzahlung)", "Leasing ohne weitere Anzahlung"]) assert.equal(saldo(rechne([auto], [{ ...RATEN[2], text }], angaben("25716,00")), "6396"), 3_600_00, text);
});

test("Elektroauto: Hinweis auf 75 % nur im Jahr des Kaufs und nicht beim Verbrenner", () => {
  const { buchwertVorjahr: _, ...neu } = ALT;
  const hinweise = (antrieb: string): string => rechne([wagen({ antrieb }, { von: "2026-04-01", ...(antrieb === "elektro" && { ersteUeberlassung: "2026-04-01" }) })], [{ ...neu, ...am("2026-04-01") }], angaben("1440,00")).hinweise.join("\n");
  assert.match(hinweise("elektro"), /vom 01\.07\.2025 bis zum 31\.12\.2027, darf .* 75 % abschreiben/);
  assert.doesNotMatch(hinweise("verbrenner"), /75 %/);
  const alt = rechne([wagen({ antrieb: "elektro" }, { ersteUeberlassung: "2026-01-01" })], [ALT], angaben("30000,00", {}, MIT_AUTO));
  assert.doesNotMatch(alt.hinweise.join("\n"), /75 %/);
});

test("Offener Lohn in Höhe der privaten Nutzung: Hinweis, kein Abbruch", () => {
  const lohn = (netto: string, zahlungsdatum: string | null): Felder => ({ id: "l", text: "Gehalt Dezember", ...ausgabe("ohne-umsatzsteuer", "2026-12-31", { kategorie: "personal", netto, steuer: "0,00" }), zahlungsdatum });
  const mit = (netto: string, tag: string | null, bank = "30000,00"): string => rechne([wagen()], [ALT, lohn(netto, tag)], angaben(bank, {}, MIT_AUTO)).hinweise.join("\n");
  // Ein Monat 390, zwölf Monate 4.680
  for (const netto of ["390,00", "4680,00"]) assert.match(mit(netto, null), /„l“ ist am 31\.12\. nicht bezahlt und genau so hoch/);
  assert.match(mit("390,00", "2027-01-05"), /zählt er doppelt/);
  assert.doesNotMatch(mit("400,00", null), /genau so hoch/);
  assert.doesNotMatch(mit("390,00", "2026-12-31", "29610,00"), /genau so hoch/);
});

test("Gewerbesteuer: Leasingraten zählen beim Freibetrag mit, geprüft wird mit vollen Beträgen", () => {
  const auto = (antrieb: Felder): Felder => wagen({ leasing: { ...LEASING, sonderzahlung: null }, ...antrieb }, { von: "2026-07-01" });
  const mit = (netto: string, steuer: string, bank: string, antrieb: Felder = {}) => rechne([auto(antrieb)], [
    { ...RATEN[0], netto: "300000,00", steuer: "57000,00" }, { ...RATEN[1], netto, steuer },
  ], angaben(bank));
  // 30.000 + 357.000 − 238.000
  assert.equal(mit("200000,00", "38000,00", "149000,00").gewerbesteuer.hinzurechnungFinanzierung, 0);
  bricht(() => mit("200001,00", "38000,19", "148998,81"), /Leasing und Lizenzen können zusammen über dem Freibetrag von 200\.000,00 €/);
});

test("Verkauf im Jahr: Abschreibung, Verlust und sechs Monate private Nutzung", () => {
  const verkauft = { ...ALT, abgang: { art: "verkauf", datum: "2026-06-30", steuerfall: "regel-19", zahlungsdatum: "2026-06-30", netto: "20000,00", steuer: "3800,00" } };
  const a = rechne([wagen({}, { bis: "2026-06-30" })], [verkauft], angaben("53800,00", {}, MIT_AUTO));
  assert.equal(saldo(a, "1025"), 0);
  // Abschreibung und Verlust sind zusammen 23.666,67 − 20.000
  assert.equal(saldo(a, "6100") + saldo(a, "6420"), 3_666_67);
  assert.equal(saldo(a, "6005"), 2_340_00);
  assert.equal(a.ergebnisVorSteuernCent, -(3_666_67 + 373_62));
  assert.equal(saldo(a, "2410"), -(3_800_00 + 373_62));
});

test("Fahrtkosten: Mit Auto sind es Autokosten, ohne bleiben es Fahrtkosten", () => {
  const kosten = (rest: Felder): Felder => ({ text: "Fahrt", ...ausgabe("inland-19", "2026-03-10", { kategorie: "fahrtkosten", netto: "100,00", steuer: "19,00", ...rest }) });
  const a = rechne([wagen()], [ALT, kosten({ id: "tanken", fahrzeug: "w" }), kosten({ id: "bahn" })], angaben("29762,00", {}, MIT_AUTO));
  assert.equal(saldo(a, "6397"), 100_00);
  assert.equal(saldo(a, "6395"), 100_00);
});

test("Der Wert der privaten Nutzung darf nicht noch einmal gebucht sein", () => {
  const lohn = (text: string): Felder => ({ id: "l", text, ...ausgabe("ohne-umsatzsteuer", "2026-12-31", { kategorie: "personal", netto: "4680,00", steuer: "0,00" }), zahlungsdatum: null });
  for (const text of ["Sachbezug PKW", "Geldwerter Vorteil Kombi", "Private Kfz-Nutzung 2026", "Firmenwagenüberlassung"]) {
    bricht(() => rechne([wagen()], [ALT, lohn(text)], angaben("30000,00", {}, MIT_AUTO)), /Buchung „l“: .*hier wäre er doppelt/);
  }
  for (const text of ["Lohnsteuer und Sachbezug PKW", "Lohnsteuer 03/2026 / Sachbezug PKW", "Lohnsteuer 03/26 / Sachbezug PKW", "Sachbezug PKW, lohnsteuerpflichtig", "Sachbezug Gutschein und Auto"]) bricht(() => rechne([wagen()], [ALT, lohn(text)], angaben("30000,00", {}, MIT_AUTO)), /doppelt/);
  for (const text of ["Lohnsteuer auf geldwerten Vorteil Auto", "Lohnsteuer 03/2026 auf geldwerten Vorteil", "Lohnsteuer 03/26 Sachbezug", "Sachbezug Gutscheinkarte Team"]) assert.equal(saldo(rechne([wagen()], [ALT, lohn(text)], angaben("30000,00", {}, MIT_AUTO)), "6000"), 4_680_00, text);
  const verrechnet = { id: "s", text: "Verrechneter Sachbezug", ...einnahme("regel-19", "2026-12-31", { netto: "3932,77", steuer: "747,23" }), zahlungsdatum: null };
  bricht(() => rechne([wagen()], [ALT, verrechnet], angaben("30000,00", {}, MIT_AUTO)), /Buchung „s“/);
  assert.equal(saldo(rechne([wagen()], [ALT, lohn("Gehalt Dezember")], angaben("30000,00", {}, MIT_AUTO)), "6000"), 4_680_00);
});

test("Gründungsjahr: nur, wenn die Überlassung nach dem Beginn der Gewerbesteuer anfängt", () => {
  const daten = JSON.parse(beispiel("gmbh-gruendung-2026.json")) as { fahrzeuge?: Felder[] };
  const gruendung = leseAbschlussangaben(beispiel("gmbh-gruendung-abschluss-2026.json"));
  const ab = (von: string): Gmbhabschluss => {
    daten.fahrzeuge = [wagen({ leasing: { beginn: von, ende: "2029-04-30", sonderzahlung: null } }, { von, vereinbartAm: von })];
    return berechneGmbh(leseBuchhaltung(JSON.stringify(daten)).buchhaltung, gruendung);
  };
  const ohne = berechneGmbh(leseBuchhaltung(beispiel("gmbh-gruendung-2026.json")).buchhaltung, gruendung);
  // Eingetragen am 18.05., das ist vor dem Geschäftsbeginn am 01.06.
  bricht(() => ab("2026-05-17"), /die Gewerbesteuer beginnt aber erst am 18\.05\.2026/);
  const a = ab("2026-05-18");
  // Mai bis Dezember: 8 × 62,27
  assert.equal(a.ergebnisVorSteuernCent, ohne.ergebnisVorSteuernCent - 498_16);
  assert.equal(a.gewerbesteuer.kostenVorBeginn, ohne.gewerbesteuer.kostenVorBeginn);
});

test("Andere Fahrzeuge und verdeckte Gewinnausschüttung brechen weiter ab", () => {
  const mit = (frage: string): string => ABSCHLUSS.replace(`"${frage}": false`, `"${frage}": true`);
  bricht(() => leseAbschlussangaben(mit("fahrzeuge")), /nicht als Firmenwagen in der Buchungsdatei/);
  bricht(() => leseAbschlussangaben(mit("verdeckteAusschuettung")), /ohne Vereinbarung/);
  bricht(() => lies([wagen({}, { vereinbartAm: null })], [ALT]), /verdeckte Gewinnausschüttung/);
});
