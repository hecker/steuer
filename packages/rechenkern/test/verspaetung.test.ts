import assert from "node:assert/strict";
import { test } from "node:test";
import { SteuernFehler, VERSPAETUNG_AUSSCHLUESSE, berechneVerspaetung } from "../src/index.ts";
import { angefangeneMonate, monatsabschluss, volleMonate } from "../src/verspaetung/monate.ts";

const ohne = Object.fromEntries(Object.keys(VERSPAETUNG_AUSSCHLUESSE).map((k) => [k, false]));
const datei = (rest: object) => ({ format: "steuern-verspaetet/1", name: "Ada Erfunden", erklaerungen: [], zahlungen: [], offenlegung: null, ausschluss: ohne, ...rest });
const rechne = (rest: object, heute: string) => berechneVerspaetung(JSON.stringify(datei(rest)), heute);
const bricht = (rest: object, meldung: RegExp, heute = "2027-06-30") => assert.throws(() => rechne(rest, heute), (f) => f instanceof SteuernFehler && meldung.test(f.message), String(meldung));

// Nachzahlung 14.000 − 1.980 = 12.020 €, davon 0,25 % = 30,05 € je Monat
const erklaerung = (rest: object = {}) => ({
  steuer: "einkommensteuer", jahr: 2024, abgabepflicht: true, frist: "gesetzlich", eingegangenAm: null, festgesetzt: "14000,00", vorauszahlungen: "1980,00", abzugsbetraege: "0,00", vorabGezahlt: false, bescheid: null, ...rest,
});
const umsatzsteuer = (rest: object = {}) => {
  const { abzugsbetraege: _, ...e } = erklaerung({ steuer: "umsatzsteuer", vorauszahlungen: "0,00", ...rest });
  return e;
};
const messbetrag = { steuer: "gewerbesteuermessbetrag", jahr: 2024, abgabepflicht: true, frist: "gesetzlich", eingegangenAm: "2026-05-04", bescheid: null };
// Aufgabe zur Post 14.12.2026, plus 4 Tage: bekannt gegeben am Freitag, 18.12.2026
const bescheid = (rest: object = {}) => ({
  bescheiddatum: "2026-12-14", bekanntgabe: { weg: "post-inland", aufgabeZurPost: "2026-12-14" }, rechtsbehelfsbelehrung: true, geschaetzt: true, vorbehalt: true, einspruchAm: null, ...rest,
});
const folge = (e: object, heute = "2027-06-30") => {
  const f = rechne({ erklaerungen: [e] }, heute).erklaerungen[0];
  assert.ok(f);
  return f;
};
const zuschlag = (e: object, heute?: string) => {
  const z = folge(e, heute).zuschlag;
  return [z.ergebnis, z.monate, z.vonCent, z.bisCent];
};
const zahlung = (rest: object = {}) => ({ steuer: "umsatzsteuer", betrag: "1234,56", faelligAm: "2026-10-10", grundlage: "anmeldung", angemeldetAm: "2026-10-08", weg: "ueberweisung", gezahltAm: null, ...rest });
const saeumnis = (z: object, heute = "2027-06-30") => {
  const s = rechne({ zahlungen: [z] }, heute).zahlungen[0];
  assert.ok(s);
  return s;
};
const offenlegung = (rest: object = {}) => ({ stichtag: "2025-12-31", groesse: "klein", offengelegtAm: null, androhung: null, festsetzung: null, ...rest });
const geld = (o: object, heute = "2027-06-30") => {
  const g = rechne({ offenlegung: o }, heute).offenlegung;
  assert.ok(g);
  return g;
};

test("Abgabetage und Zinsbeginn je Jahr wie im Anwendungserlass zu §§ 149, 152 und 233a AO", () => {
  const faelle: [number, string, string, string][] = [
    [2020, "2021-11-01", "2022-08-31", "2022-10-01"], [2021, "2022-10-31", "2023-08-31", "2023-10-01"], [2022, "2023-10-02", "2024-07-31", "2024-09-01"],
    [2023, "2024-09-02", "2025-06-02", "2025-07-01"], [2024, "2025-07-31", "2026-04-30", "2026-06-01"],
    // 2025: 14 Monate enden am Sonntag, 28.02.2027, also Montag, 01.03.2027
    [2025, "2026-07-31", "2027-03-01", "2027-04-01"],
  ];
  for (const [jahr, allein, beraten, zinsbeginn] of faelle) {
    const f = folge(erklaerung({ jahr }), "2027-12-31");
    assert.deepEqual([f.abgabe?.ende, f.zinsen?.beginn], [allein, zinsbeginn], String(jahr));
    assert.equal(folge(erklaerung({ jahr, frist: "steuerberatung" }), "2027-12-31").abgabe?.ende, beraten, String(jahr));
  }
});

test("Monate nach §§ 187, 188 BGB, auch am Monatsende", () => {
  assert.equal(monatsabschluss("2026-08-01", 7), "2027-02-28");
  assert.equal(monatsabschluss("2026-10-13", 1), "2026-11-12");
  assert.equal(monatsabschluss("2027-01-30", 1), "2027-02-28");
  assert.equal(monatsabschluss("2027-01-30", 2), "2027-03-29");
  assert.deepEqual(["2026-10-12", "2026-10-13", "2026-11-12", "2026-11-13"].map((t) => angefangeneMonate("2026-10-13", t)), [0, 1, 1, 2]);
  assert.deepEqual(["2026-06-29", "2026-06-30", "2026-07-30", "2026-07-31"].map((t) => volleMonate("2026-06-01", t)), [0, 1, 1, 2]);
});

test("Verspätungszuschlag: darf oder muss, Grenze nach 16 Monaten für 2024", () => {
  assert.deepEqual(zuschlag(erklaerung({ eingegangenAm: "2025-07-31" })), ["keiner", 0, 0, 0]);
  assert.deepEqual(zuschlag(erklaerung({ eingegangenAm: "2025-08-01" })), ["kann", 1, 0, 3_000]); // 30,05 → 30
  assert.deepEqual(zuschlag(erklaerung({ eingegangenAm: "2026-04-30" })), ["kann", 9, 0, 27_000]); // 270,45 → 270
  assert.deepEqual(zuschlag(erklaerung({ eingegangenAm: "2026-05-04" })), ["muss", 10, 30_000, 30_000]); // 300,50 → 300
});

test("Verspätungszuschlag 2025: Ende der 14 Monate am Sonntag bleibt offen", () => {
  const am = (eingegangenAm: string) => erklaerung({ jahr: 2025, eingegangenAm });
  assert.deepEqual(zuschlag(am("2027-02-28")), ["kann", 7, 0, 21_000]); // 210,35
  assert.deepEqual(zuschlag(am("2027-03-01")), ["offen", 8, 0, 24_000]); // 240,40
  assert.deepEqual(zuschlag(am("2027-03-02")), ["muss", 8, 24_000, 24_000]);
  const hinweis = (t: string) => folge(am(t)).hinweise.some((h) => h.includes("ein Monat weniger"));
  assert.deepEqual([hinweis("2027-02-28"), hinweis("2027-03-01"), hinweis("2027-03-02")], [false, true, false]);
});

test("Verspätungszuschlag: Mindestbetrag, Höchstbetrag und Ausnahmen", () => {
  const spaet = (rest: object) => erklaerung({ eingegangenAm: "2026-05-04", ...rest }); // 10 Monate
  assert.deepEqual(zuschlag(spaet({ festgesetzt: "11980,00" })), ["muss", 10, 25_000, 25_000]); // 10.000 € × 0,25 % = genau 25 €
  assert.deepEqual(zuschlag(spaet({ festgesetzt: "2380,00" })), ["muss", 10, 25_000, 25_000]); // 1 € je Monat, also 25 €
  assert.deepEqual(zuschlag(spaet({ festgesetzt: "1001980,00" })), ["muss", 10, 2_500_000, 2_500_000]); // genau 25.000 €
  assert.deepEqual(zuschlag(spaet({ festgesetzt: "2001980,00" })), ["muss", 10, 2_500_000, 2_500_000]); // 50.000 €, gedeckelt
  assert.deepEqual(zuschlag(spaet({ festgesetzt: "1980,00" })), ["kann", 10, 0, 25_000]); // nichts nachzuzahlen
  assert.deepEqual(zuschlag(spaet({ festgesetzt: "0,00", vorauszahlungen: "0,00" })), ["kann", 10, 0, 25_000]);
  assert.deepEqual(zuschlag(spaet({ festgesetzt: null })), ["offen", 10, 0, null]);
  assert.equal(folge(spaet({ festgesetzt: null })).zuschlag.mindestensCent, 25_000);
  assert.deepEqual(zuschlag(messbetrag), ["muss", 10, 25_000, 25_000]);
  assert.equal(folge(messbetrag).zinsen, null);
});

test("Verspätungszuschlag: Frist vom Finanzamt", () => {
  // verlängert bis Mittwoch, 31.12.2025: Januar bis 4. Mai sind 5 Monate, 150,25 €
  assert.deepEqual(zuschlag(erklaerung({ frist: "verlaengert", fristBis: "2025-12-31", eingegangenAm: "2026-05-04" })), ["kann", 5, 0, 15_000]);
  // angeordnet bis Freitag, 31.10.2025: ab dem nächsten Tag Pflicht
  assert.deepEqual(zuschlag(erklaerung({ frist: "angeordnet", fristBis: "2025-10-31", eingegangenAm: "2025-11-03" })), ["muss", 1, 3_000, 3_000]);
  // aufgefordert bis Freitag, 29.05.2026
  assert.deepEqual(zuschlag(erklaerung({ frist: "aufgefordert", fristBis: "2026-05-29", eingegangenAm: "2026-06-01" })), ["muss", 1, 3_000, 3_000]);
  assert.match(folge(erklaerung({ frist: "aufgefordert", fristBis: "2026-05-29" })).hinweise.join(" "), /gesetzlichen Frist/);
});

test("Ohne Pflicht zur Abgabe kein Verspätungszuschlag, ungeklärt bleibt offen", () => {
  // 2023 allein bis Montag, 02.09.2024. Bis 01.12.2026 sind es 27 angefangene Monate zu 25 € = 675 €
  const e = (abgabepflicht: boolean | null, festgesetzt: string, rest: object = {}) => erklaerung({ jahr: 2023, eingegangenAm: "2026-12-01", vorauszahlungen: "0,00", abzugsbetraege: "1000,00", abgabepflicht, festgesetzt, ...rest });
  assert.deepEqual(zuschlag(e(true, "1050,00")), ["muss", 27, 67_500, 67_500]); // 50 € nachzuzahlen
  assert.deepEqual(zuschlag(e(true, "400,00")), ["kann", 27, 0, 67_500]); // 600 € Erstattung
  for (const betrag of ["1050,00", "400,00"]) {
    assert.deepEqual(zuschlag(e(false, betrag)), ["keiner", 0, 0, 0]);
    assert.deepEqual(zuschlag(e(null, betrag)), ["offen", 27, 0, 67_500]);
  }
  const frei = folge(e(false, "11000,00"));
  assert.equal(frei.abgabe, null);
  // Zinsen gibt es auch freiwillig: 10.000 € ab 01.07.2025 bis heute, 30.06.2027. 18 Monate zu 0,15 % und 6 zu 0,3 % sind 4,5 % = 450 €
  assert.equal(frei.zinsen?.betragCent, 45_000);
  const offen = rechne({ erklaerungen: [e(null, "1050,00", { eingegangenAm: null })] }, "2027-06-30");
  assert.match(offen.schritte.map((s) => s.text).join(), /klären, ob du eine Erklärung abgeben musst/);
  assert.match(rechne({ erklaerungen: [e(false, "400,00", { eingegangenAm: null })] }, "2027-06-30").vorlagen.find((v) => v.art === "fristverlaengerung")?.grund ?? "", /Ohne Pflicht/);
  bricht({ erklaerungen: [e(undefined as never, "400,00")] }, /„abgabepflicht“ fehlt/);
  bricht({ erklaerungen: [e(false, "400,00", { frist: "aufgefordert", fristBis: "2026-10-30" })] }, /Abgabe Pflicht/);
  bricht({ erklaerungen: [e(false, "400,00", { frist: "verlaengert", fristBis: "2026-10-30" })] }, /Ohne Pflicht/);
  bricht({ erklaerungen: [erklaerung({ abgabepflicht: false, bescheid: bescheid() })] }, /geht also von einer Pflicht/);
});

test("Fristen vom Finanzamt, die es nicht geben kann, brechen ab", () => {
  const mit = (frist: string, fristBis: string, jahr = 2024) => ({ erklaerungen: [erklaerung({ jahr, frist, fristBis })] });
  // 2024: allein bis Donnerstag, 31.07.2025, mit Steuerberatung bis 30.04.2026
  for (const tag of ["2025-02-28", "2025-07-31"]) bricht(mit("verlaengert", tag), /keine Verlängerung/);
  for (const tag of ["2025-05-30", "2025-07-31"]) bricht(mit("aufgefordert", tag), /nach dem Ende der gesetzlichen Frist/);
  bricht(mit("angeordnet", "2025-07-30"), /§ 149 Abs\. 4 Satz 6 AO/);
  bricht(mit("angeordnet", "2026-04-30"), /dann „steuerberatung“/);
  for (const [frist, tag] of [["verlaengert", "2025-08-01"], ["aufgefordert", "2025-08-01"], ["angeordnet", "2025-07-31"], ["angeordnet", "2026-04-29"]] as const) assert.doesNotThrow(() => rechne(mit(frist, tag), "2027-06-30"));
  // 2023 endet am Samstag, 31.08.2024, also am Montag, 02.09.: Eine „Verlängerung“ bis dahin ist keine. Anordnen geht zum 31.08.
  bricht(mit("verlaengert", "2024-09-02", 2023), /keine Verlängerung/);
  assert.doesNotThrow(() => rechne(mit("angeordnet", "2024-08-31", 2023), "2027-06-30"));
});

test("Schätzung: Der Zuschlag endet mit dem ersten Bescheid, Einspruch und Zahlung enden am nächsten Werktag", () => {
  for (const eingegangenAm of [null, "2027-01-20"]) {
    const f = folge(erklaerung({ festgesetzt: "9480,00", vorauszahlungen: "2400,00", eingegangenAm, bescheid: bescheid() }), "2027-01-29");
    // 1.8.2025 bis 18.12.2026: 17 Monate. 7.080 € × 0,25 % = 17,70 €, also 25 €
    assert.deepEqual([f.zuschlag.ergebnis, f.zuschlag.monate, f.zuschlag.bisCent, f.zuschlag.laeuftWeiter], ["muss", 17, 42_500, false]);
    // 7.050 € × 6 × 0,15 % = 63,45 €
    assert.deepEqual([f.zinsen?.betragCent, f.zinsen?.verzinstCent], [6_300, 705_000]);
    // 18.01.2027 ist ein Montag
    assert.deepEqual([f.bekanntgabe?.ende, f.einspruch?.ende, f.einspruch?.vorbei, f.faelligAm], ["2026-12-18", "2027-01-18", true, "2027-01-18"]);
  }
  const ohneBelehrung = folge(erklaerung({ bescheid: bescheid({ rechtsbehelfsbelehrung: false, vorbehalt: false }) }), "2027-01-29");
  // 18.12.2027 ist ein Samstag
  assert.equal(ohneBelehrung.einspruch?.ende, "2027-12-20");
  assert.match(ohneBelehrung.hinweise.join(" "), /kein Vorbehalt/);
});

test("Zinsen: 0,15 % bis Ende 2026, 0,3 % ab 2027, nur volle Monate", () => {
  const am = (eingegangenAm: string, festgesetzt: string, rest: object = {}) => folge(umsatzsteuer({ eingegangenAm, festgesetzt, ...rest })).zinsen;
  // ab 01.06.2026: 7 Monate zu 0,15 % und 2 zu 0,3 % = 1,65 % von 10.000 €
  const z = am("2027-02-28", "10049,99");
  assert.deepEqual([z?.verzinstCent, z?.monateBis2026, z?.monateAb2027, z?.betragCent], [1_000_000, 7, 2, 16_500]);
  assert.equal(am("2027-02-27", "10049,99")?.betragCent, 13_500); // ein Monat weniger: 1,35 %
  assert.equal(am("2026-12-31", "1000,00")?.betragCent, 1_000); // 10,50 → 10
  assert.equal(am("2026-12-31", "999,99"), null); // 950 € × 1,05 % = 9,98 → 9, unter 10 €
  assert.equal(am("2026-06-29", "10000,00"), null); // kein voller Monat
  assert.equal(am("2026-12-31", "-500,00"), null);
  assert.equal(am("2026-12-31", "10000,00", { vorabGezahlt: true })?.hoechstens, true);
});

test("Umsatzsteuer: Nachzahlung einen Monat nach Eingang, am Sonntag erst Montag", () => {
  assert.equal(folge(umsatzsteuer({ eingegangenAm: "2026-12-31" })).faelligAm, "2027-02-01");
});

test("Säumniszuschlag: Samstag, Schonfrist und Monatsgrenzen", () => {
  // 10.10.2026 ist ein Samstag, fällig also 12.10. Schonfrist bis 15.10. 1 % von 1.200 € = 12 €
  const faelle: [string, number][] = [["2026-10-15", 0], ["2026-10-16", 1], ["2026-11-12", 1], ["2026-11-13", 2], ["2026-12-12", 2]];
  for (const [gezahltAm, monate] of faelle) assert.deepEqual([saeumnis(zahlung({ gezahltAm })).monate, saeumnis(zahlung({ gezahltAm })).betragCent], [monate, monate * 1_200], gezahltAm);
  assert.equal(saeumnis(zahlung({ betrag: "49,99", gezahltAm: "2026-12-12" })).betragCent, 0);
  assert.equal(saeumnis(zahlung({ weg: "lastschrift", mandatRechtzeitig: true, gezahltAm: "2026-12-12" })).betragCent, 0);
});

test("Lastschrift zählt nur als pünktlich, wenn das Mandat rechtzeitig vorlag", () => {
  // 5.000 €, fällig Dienstag, 10.03.2026. 11.03. bis 10.09.2026 sind 6 Monate zu 50 € = 300 €
  const s = (mandatRechtzeitig: boolean | undefined, gezahltAm = "2026-09-10") => zahlung({ betrag: "5000,00", faelligAm: "2026-03-10", angemeldetAm: "2026-03-10", weg: "lastschrift", mandatRechtzeitig, gezahltAm });
  assert.deepEqual([saeumnis(s(false)).monate, saeumnis(s(false)).betragCent], [6, 30_000]);
  assert.equal(saeumnis(s(false, "2026-03-13")).betragCent, 0); // Schonfrist bis Freitag, 13.03.
  assert.equal(saeumnis(s(true)).betragCent, 0);
  assert.match(saeumnis(s(true)).hinweise.join(" "), /Scheiterte vorher eine Abbuchung/);
  assert.doesNotMatch(saeumnis(s(true, "2026-03-12")).hinweise.join(" "), /Scheiterte/);
  bricht({ zahlungen: [s(undefined)] }, /mandatRechtzeitig/);
  bricht({ zahlungen: [zahlung({ mandatRechtzeitig: true })] }, /nur bei „lastschrift“/);
});

test("Säumniszuschlag: Schonfrist endet am Feiertag, offene Zahlung, späte Anmeldung", () => {
  // Dienstag, 22.12.2026 plus 3 Tage ist der 1. Weihnachtstag, danach Wochenende: Montag, 28.12.
  const b = (gezahltAm: string) => saeumnis(zahlung({ steuer: "einkommensteuer", grundlage: "bescheid", angemeldetAm: undefined, faelligAm: "2026-12-22", gezahltAm }));
  assert.deepEqual([b("2026-12-28").schonfristBis, b("2026-12-28").monate, b("2026-12-29").monate], ["2026-12-28", 0, 1]);

  assert.equal(saeumnis(zahlung(), "2026-10-14").naechsterMonatAb, "2026-10-16");
  const offen = saeumnis(zahlung(), "2026-11-20");
  assert.deepEqual([offen.monate, offen.offen, offen.naechsterMonatAb], [2, true, "2026-12-13"]);

  // Fällig Dienstag, 10.11.2026, angemeldet Freitag, 20.11.: Säumnis ab 21.11., Schonfrist bis Montag, 23.11.
  const s = (gezahltAm: string) => saeumnis(zahlung({ faelligAm: "2026-11-10", angemeldetAm: "2026-11-20", gezahltAm }));
  assert.deepEqual(["2026-11-23", "2026-11-24", "2026-12-20", "2026-12-21"].map((t) => s(t).monate), [0, 1, 1, 2]);
  // Der erste Monat endete am Sonntag, 20.12.: Ob der Montag noch dazugehört, ist offen.
  assert.match(s("2026-12-21").hinweise.join(" "), /ein Monat weniger/);
  assert.match(s("2026-12-21").hinweise.join(" "), /§ 152 Abs\. 8 AO/);
});

test("Ordnungsgeld: Nachfrist über Ostern, Stufen und Beschwerde", () => {
  assert.equal(geld(offenlegung({ offengelegtAm: "2026-12-31" })).stand, "rechtzeitig");
  assert.equal(geld(offenlegung(), "2026-12-31").stand, "noch-zeit");
  assert.equal(geld(offenlegung(), "2027-01-01").stand, "ohne-androhung");
  // Stichtag 31.12.2022: Die Frist endet am Sonntag, 31.12.2023.
  assert.match(geld(offenlegung({ stichtag: "2022-12-31" })).erklaerung.join(" "), /31\.12\.2023[\s\S]*Ob sich die Frist dann verschiebt, ist nicht belegt/);

  // Montag, 15.02.2027 plus 6 Wochen ist Ostermontag, 29.03.2027
  const androhung = { zugestelltAm: "2027-02-15", betrag: "2500,00" };
  const mit = (rest: object, heute?: string) => geld(offenlegung({ androhung, ...rest }), heute);
  assert.deepEqual([mit({}, "2027-03-30").stand, mit({}, "2027-03-30").nachfrist?.ende, mit({}, "2027-03-31").stand], ["nachfrist-laeuft", "2027-03-30", "nachfrist-versaeumt"]);
  const puenktlich = mit({ offengelegtAm: "2027-03-30" });
  assert.deepEqual([puenktlich.stand, puenktlich.bisCent, puenktlich.kostenCent], ["nachfrist-eingehalten", 0, 10_350]);
  for (const [groesse, cent] of [["kleinst-hinterlegung", 50_000], ["klein", 100_000], ["mittel-gross", 250_000]] as const) {
    assert.deepEqual([mit({ groesse, offengelegtAm: "2027-03-31" }).vonCent, mit({ groesse, offengelegtAm: "2027-03-31" }).bisCent], [0, cent], groesse);
  }

  // Zugestellt am 17.04.2027, plus 2 Wochen ist Samstag, der 1. Mai: Montag, 03.05.
  const festsetzung = { datum: "2027-04-15", zugestelltAm: "2027-04-17" };
  const spanne = (offengelegtAm: string | null) => { const g = mit({ festsetzung, offengelegtAm }); return [g.vonCent, g.bisCent]; };
  assert.equal(mit({ festsetzung }).beschwerde?.ende, "2027-05-03");
  assert.deepEqual(spanne(null), [250_000, 250_000]);
  assert.deepEqual(spanne("2027-04-14"), [0, 100_000]);
  assert.deepEqual(spanne("2027-04-15"), [0, 250_000]); // selber Tag: Reihenfolge unbekannt
  assert.deepEqual(spanne("2027-04-16"), [250_000, 250_000]);
});

test("Vorlagen: passend oder mit Grund abgelehnt", () => {
  const vorlagen = (rest: object, heute: string) => Object.fromEntries(rechne(rest, heute).vorlagen.map((v) => [v.art, v]));
  const geschaetzt = vorlagen({ erklaerungen: [erklaerung({ bescheid: bescheid() })] }, "2027-01-04");
  assert.match(geschaetzt["einspruch"]?.text ?? "", /Einspruch gegen den Bescheid über Einkommensteuer 2024 vom 14\.12\.2026/);
  assert.equal(geschaetzt["einspruch"]?.bis, "2027-01-18");
  assert.match(geschaetzt["einspruch"]?.text ?? "", /\[Nur wenn du auch gegen einen Verspätungszuschlag/);
  assert.match(geschaetzt["aussetzung"]?.hinweis ?? "", /0,5 % Zinsen für jeden vollen Monat \(§ 237/);
  assert.match(geschaetzt["stundung"]?.grund ?? "", /unter „zahlungen“ ein, fällig am 18\.01\.2027/);
  const eingetragen = zahlung({ steuer: "einkommensteuer", grundlage: "bescheid", angemeldetAm: undefined, faelligAm: "2027-01-18" });
  assert.match(vorlagen({ erklaerungen: [erklaerung({ bescheid: bescheid() })], zahlungen: [eingetragen] }, "2027-01-04")["stundung"]?.hinweis ?? "", /0,5 % Zinsen für jeden vollen Monat \(§ 234/);
  assert.match(geschaetzt["aussetzung"]?.text ?? "", /§ 361 Abs\. 2 AO/);
  assert.match(geschaetzt["fristverlaengerung"]?.grund ?? "", /schon einen Bescheid/);
  const vorbei = vorlagen({ erklaerungen: [erklaerung({ bescheid: bescheid() })] }, "2027-01-19");
  assert.match(vorbei["einspruch"]?.grund ?? "", /endete am 18\.01\.2027/);
  assert.match(vorbei["aussetzung"]?.grund ?? "", /rechtzeitigen Einspruch/);
  assert.match(vorlagen({ erklaerungen: [erklaerung()] }, "2027-01-04")["fristverlaengerung"]?.text ?? "", /rückwirkend[\s\S]*§ 109 Abs\. 1 AO/);
  assert.match(vorlagen({ erklaerungen: [erklaerung({ frist: "steuerberatung", jahr: 2025 })] }, "2027-01-04")["fristverlaengerung"]?.text ?? "", /§ 109 Abs\. 2 AO[\s\S]*ohne mein Verschulden/);
  const offen = vorlagen({ zahlungen: [zahlung()] }, "2026-11-20");
  assert.match(offen["stundung"]?.text ?? "", /1\.234,56 € zu stunden/);
  assert.match(offen["erlass"]?.text ?? "", /24,00 €[\s\S]*§ 227 AO/);
  assert.match(vorlagen({ zahlungen: [zahlung({ steuer: "lohnsteuer" })] }, "2026-11-20")["stundung"]?.grund ?? "", /Lohnsteuer/);
  assert.match(vorlagen({ zahlungen: [zahlung({ gezahltAm: "2026-10-15" })] }, "2026-11-20")["erlass"]?.grund ?? "", /kein Säumniszuschlag/);
});

test("Nicht unterstützte Fälle und Widersprüche brechen ab", () => {
  for (const frage of Object.keys(VERSPAETUNG_AUSSCHLUESSE)) bricht({ zahlungen: [zahlung()], ausschluss: { ...ohne, [frage]: true } }, /Nicht unterstützt/);
  bricht({}, /Datei ist leer/);
  bricht({ erklaerungen: [erklaerung({ jahr: 2019 })] }, /jahr/);
  bricht({ erklaerungen: [erklaerung(), erklaerung()] }, /doppelt/);
  bricht({ erklaerungen: [erklaerung({ eingegangenAm: "2027-07-01" })] }, /Zukunft/);
  bricht({ erklaerungen: [erklaerung({ eingegangenAm: undefined })] }, /„eingegangenAm“ fehlt/);
  bricht({ erklaerungen: [erklaerung({ fristBis: "2025-10-31" })] }, /fristBis/);
  bricht({ erklaerungen: [erklaerung({ bescheid: bescheid({ geschaetzt: false }) })] }, /keine Erklärung und keine Schätzung/);
  bricht({ erklaerungen: [umsatzsteuer({ eingegangenAm: "2026-10-01", bescheid: bescheid({ geschaetzt: false }) })] }, /Jahreserklärung die Steuer fest/);
  bricht({ erklaerungen: [{ ...messbetrag, festgesetzt: "100,00" }] }, /Messbetrag weglassen/);
  bricht({ zahlungen: [zahlung({ weg: "lastschrift", mandatRechtzeitig: true })] }, /abgebucht/);
  bricht({ zahlungen: [zahlung({ steuer: "einkommensteuer" })] }, /nur bei Umsatzsteuer und Lohnsteuer/);
  bricht({ offenlegung: offenlegung({ stichtag: "2021-12-31" }) }, /Stichtage vor/);
  bricht({ offenlegung: offenlegung({ androhung: { zugestelltAm: "2027-02-15", betrag: "103,50" } }) }, /nicht die Kosten/);
  bricht({ zahlungen: [zahlung({ tippfehler: 1 })] }, /tippfehler/);
});
