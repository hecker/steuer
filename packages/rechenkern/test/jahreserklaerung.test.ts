/** Umsatzsteuer-Jahreserklärung mit Abgleich. Alle Zahlen erfunden, die Rechenwege stehen in den Kommentaren. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { JAHR_AUSSCHLUESSE, VORSCHRIFTEN, type Umsatzsteuerjahreserklaerung, berechneEuer, berechneJahreserklaerung, berechneVoranmeldung, bestimmeVoranmeldungspflicht, leseBuchhaltung, voranmeldungszeitraeume } from "../src/index.ts";
import { ladeWissen, unterstuetzteJahre } from "../src/gemeinsam/wissen.ts";
import { IST, KLEIN, anlage, ausgabe, bricht, datei, einnahme, kz, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const SOLL: Felder = { ...IST, umsatzsteuer: "soll" };
const NEIN = Object.fromEntries(Object.keys(JAHR_AUSSCHLUESSE).map((f) => [f, false]));
const QUARTALE = { "2026-Q1": "380,00", "2026-Q2": "475,00", "2026-Q3": "247,00", "2026-Q4": "323,00" };
const NULLMELDUNGEN = { "2026-Q1": "0,00", "2026-Q2": "0,00", "2026-Q3": "0,00", "2026-Q4": "0,00" };

const lies = (firma: Felder, buchungen: Felder[], angaben: Felder | null, weiteres: Felder = {}, jahr = 2026) =>
  leseBuchhaltung(JSON.stringify({ ...JSON.parse(datei(jahr, firma, buchungen)) as Felder, ...(angaben ? { umsatzsteuerjahr: { trifftZu: NEIN, ...angaben } } : {}), ...weiteres }));
const jahrE = (firma: Felder, buchungen: Felder[], angaben: Felder | null = { voranmeldungen: NULLMELDUNGEN }, weiteres: Felder = {}, jahr = 2026): Umsatzsteuerjahreserklaerung =>
  berechneJahreserklaerung(lies(firma, buchungen, angaben, weiteres, jahr).buchhaltung);
/** { Zeile/Kennzahl: Eintrag } */
const zeilen = (e: Umsatzsteuerjahreserklaerung): Felder => Object.fromEntries(e.positionen.map((p) => [`${p.zeile}/${p.kennzahl}`, p.eingabe]));
const wert = (e: Umsatzsteuerjahreserklaerung, zeile: number): string | undefined => e.berechnung.find((z) => z.zeile === zeile)?.eingabe;
const hat = (e: Umsatzsteuerjahreserklaerung, muster: RegExp): boolean => e.hinweise.some((h) => muster.test(h));

const umsatz = (tag: string, netto: string, steuer: string): Felder => einnahme("regel-19", tag, { netto, steuer });
const kosten = (tag: string, netto = "500,00", steuer = "95,00"): Felder => ausgabe("inland-19", tag, { netto, steuer });
/** Vier Quartale zu 19 %: 2.500,60 + 3.000,60 + 1.800,60 + 2.200,60 €, Vorsteuer je 95,00 €. */
const VIER = [
  umsatz("2026-02-10", "2500,60", "475,11"), umsatz("2026-05-10", "3000,60", "570,11"), umsatz("2026-08-10", "1800,60", "342,11"), umsatz("2026-11-10", "2200,60", "418,11"),
  kosten("2026-01-05"), kosten("2026-04-05"), kosten("2026-07-05"), kosten("2026-10-05"),
];

test("Nur Rundung: Rest 0,38 €, keine Buchung verdächtigt", () => {
  // Voranmeldungen: 2.500 × 19 % − 95 = 380; 3.000 → 475; 1.800 → 247; 2.200 → 323. Soll 1.425,00.
  // Jahr: 9.502,40 → 9.502 × 19 % = 1.805,38 − 380,00 = 1.425,38. Rest 0,38.
  for (const firma of [SOLL, IST]) {
    const e = jahrE(firma, VIER, { voranmeldungen: QUARTALE });
    assert.deepEqual(zeilen(e), { "24/177": "9502", "85/320": "380,00" });
    assert.deepEqual([109, 110, 113, 114, 115, 117, 122, 124, 125, 126].map((z) => wert(e, z)), ["1805,38", "0,00", "0,00", "1805,38", "380,00", "1425,38", "1425,38", "1425,38", "1425,00", "0,38"]);
    assert.deepEqual(e.aufteilung, { rundungCent: 38, abweichungenCent: 0, ohneMeldungCent: 0 });
    assert.deepEqual(e.vergleich.map((p) => [p.abweichungCent, p.buchungen.length]), [[0, 0], [0, 0], [0, 0], [0, 0]]);
    assert.equal(e.erklaerung.length, 3);
    assert.match(e.erklaerung.join(" "), /Kennzahl 83\) stimmen mit den Buchungen überein.*Nicht geprüft sind die einzelnen Kennzahlen.*0,38 € kommen nur vom Runden/);
    // Zeile 21: 1 = vereinbarte, 2 = vereinnahmte Entgelte
    assert.deepEqual(e.angaben, [{ kennzahl: "133", zeile: 21, text: "Entgelte: vereinbarte (1) oder vereinnahmte (2)", eingabe: firma === SOLL ? "1" : "2" }]);
    assert.ok(!hat(e, /§ 153/));
  }
});

test("Vergessene Rechnung: 2. Quartal weicht 38,00 € ab, Erstattung erst nach Zustimmung", () => {
  // Wie oben, dazu im Mai 38,00 € Vorsteuer: 1.425,38 − 38,00 = 1.387,38. Rest 1.387,38 − 1.425,00 = −37,62.
  const e = jahrE(SOLL, [...VIER, kosten("2026-05-20", "200,00", "38,00")], { voranmeldungen: QUARTALE });
  assert.deepEqual([wert(e, 124), wert(e, 126)], ["1387,38", "-37,62"]);
  const q2 = e.vergleich[1];
  assert.deepEqual([q2?.zeitraum.schluessel, q2?.berechnetCent, q2?.abweichungCent, q2?.passend], ["2026-Q2", 43700, -3800, ["b9"]]);
  assert.deepEqual(q2?.buchungen, [{ id: "b2", wirkungCent: 57000 }, { id: "b6", wirkungCent: -9500 }, { id: "b9", wirkungCent: -3800 }]);
  assert.deepEqual(e.aufteilung, { rundungCent: 38, abweichungenCent: -3800, ohneMeldungCent: 0 });
  assert.match(e.abgabe.grund, /Erstattung von 37,62 €, sobald das Finanzamt zustimmt/);
  assert.equal(e.zahlung, null);
});

test("Zu wenig gemeldet: Hinweis auf § 153 AO, mehrere oder keine passende Buchung", () => {
  // Zwei gleiche Umsätze von 100 € fehlten je zur Hälfte: gemeldet 19,00, berechnet 38,00, Unterschied 19,00.
  const zwei = [umsatz("2026-01-10", "100,00", "19,00"), umsatz("2026-02-10", "100,00", "19,00")];
  const e = jahrE(SOLL, zwei, { voranmeldungen: { ...NULLMELDUNGEN, "2026-Q1": "19,00" } });
  assert.deepEqual(e.vergleich[0]?.passend, ["b1", "b2"]);
  assert.match(e.erklaerung[0] ?? "", /19,00 € mehr.*jede dieser Buchungen.*„b1“, „b2“/);
  assert.ok(hat(e, /§ 153 AO/));
  const anders = jahrE(SOLL, zwei, { voranmeldungen: { ...NULLMELDUNGEN, "2026-Q1": "30,00" } });
  assert.match(anders.erklaerung[0] ?? "", /8,00 € mehr.*Keine einzelne Buchung.*„b1“, „b2“/);
  const leer = jahrE(SOLL, zwei, { voranmeldungen: { ...NULLMELDUNGEN, "2026-Q1": "38,00", "2026-Q3": "12,00" } });
  assert.match(leer.erklaerung[0] ?? "", /3\. Quartal.*12,00 € weniger.*keine Buchung/);
});

const MONATLICH: Felder = { ...SOLL, voranmeldung: "monat", dauerfristverlaengerung: true, sondervorauszahlung: "1300,00" };
const nr = (m: number): string => String(m).padStart(2, "0");
/** Januar: 14.000,00 € Steuer. Dezember: 1.150,00 € Steuer. */
const SVZ_BUCHUNGEN = [einnahme("regel-7", "2026-01-15", { netto: "200000,00", steuer: "14000,00" }), umsatz("2026-12-15", "6000,00", "1140,00"), einnahme("regel-7", "2026-12-16", { netto: "100,00", steuer: "7,00" }), umsatz("2026-12-17", "100,00", "19,00"), kosten("2026-12-18", "84,21", "16,00")];
const SVZ_MELDUNGEN = { ...Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`2026-${nr(i + 1)}`, i === 0 ? "14000,00" : "0,00"])), "2026-12": "-150,00" };

test("Sondervorauszahlung zählt genau einmal", () => {
  // Dezember vor Abzug 1.140 + 7 + 19 − 16 = 1.150,00. Minus 1.300 = −150,00 (Kennzahl 83).
  // Soll: 14.000 − 150 + 1.300 = 15.150,00. Jahr: 14.000 + 1.150 = 15.150,00. Rest 0,00.
  const e = jahrE(MONATLICH, SVZ_BUCHUNGEN, { voranmeldungen: SVZ_MELDUNGEN });
  assert.deepEqual(e.vorauszahlungssoll, { herkunft: "voranmeldungen", voranmeldungenCent: 1385000, sondervorauszahlungCent: 130000, summeCent: 1515000 });
  assert.deepEqual([wert(e, 124), wert(e, 125), wert(e, 126)], ["15150,00", "15150,00", "0,00"]);
  assert.match(e.abgabe.grund, /Nichts zu zahlen/);
  assert.equal(e.vergleich.at(-1)?.berechnetCent, -15000);
  assert.equal(jahrE(MONATLICH, SVZ_BUCHUNGEN, { voranmeldungen: SVZ_MELDUNGEN, eingang: "2027-03-01" }).zahlung, null); // nichts zu zahlen, also keine Fälligkeit
  // Vor dem Abzug eingetragen: genau die Sondervorauszahlung als Unterschied
  const falsch = jahrE(MONATLICH, SVZ_BUCHUNGEN, { voranmeldungen: { ...SVZ_MELDUNGEN, "2026-12": "1150,00" } });
  assert.match(falsch.erklaerung.join(" "), /Dezember 2026.*genau die Sondervorauszahlung/);
  bricht(() => jahrE({ ...MONATLICH, sondervorauszahlung: undefined }, SVZ_BUCHUNGEN, { voranmeldungen: SVZ_MELDUNGEN }), /„sondervorauszahlung“ fehlt/);
  const ohne = jahrE({ ...SOLL, voranmeldung: "monat" }, [], { voranmeldungen: Object.fromEntries(Object.keys(SVZ_MELDUNGEN).map((z) => [z, "0,00"])) });
  assert.ok(hat(ohne, /ohne Sondervorauszahlung/));
});

test("Gezahltes zählt nicht: Eine Zahlung an das Finanzamt ändert nichts", () => {
  const zahlung = { art: "umsatzsteuer", richtung: "gezahlt", betrag: "999,00", zahlungsdatum: "2026-04-10", fuer: "2026-Q1" };
  const [ohne, mit] = [jahrE(SOLL, VIER, { voranmeldungen: QUARTALE }), jahrE(SOLL, [...VIER, zahlung], { voranmeldungen: QUARTALE })];
  assert.deepEqual(mit, ohne);
});

test("Fehlende Voranmeldung bricht ab und wird genannt, vor dem Beginn und nach dem Ende fehlt nichts", () => {
  const { "2026-Q3": _, ...ohneQ3 } = QUARTALE;
  bricht(() => jahrE(SOLL, VIER, { voranmeldungen: ohneQ3 }), /fehlen: 2026-Q3\./);
  bricht(() => jahrE(SOLL, VIER, {}), /fehlen: 2026-Q1, 2026-Q2, 2026-Q3, 2026-Q4\./);
  bricht(() => jahrE(SOLL, [], { voranmeldungen: { ...ohneQ3, "2026-07": "0,00", "2026-09": "0,00" } }), /fehlen: 2026-08\./);
  const ab = { ...SOLL, gruendung: "2026-10-01" };
  const e = jahrE(ab, [umsatz("2026-11-10", "2200,60", "418,11")], { voranmeldungen: { "2026-Q4": "418,00" } });
  assert.deepEqual([wert(e, 126), e.angaben[0]?.eingabe], ["0,00", "01.10. bis 31.12."]);
  assert.ok(hat(e, /Zeile 18 \(Kennzahl 136\)/));
  // null: bewusst nicht gemeldet. 2.500 × 19 % − 95 = 380 fehlen im Soll.
  const nie = jahrE(SOLL, VIER, { voranmeldungen: { ...QUARTALE, "2026-Q1": null } });
  assert.deepEqual([wert(nie, 125), wert(nie, 126), nie.aufteilung], ["1045,00", "380,38", { rundungCent: 38, abweichungenCent: 0, ohneMeldungCent: 38000 }]);
  assert.ok(hat(nie, /Nicht gemeldet und nicht festgesetzt: 1\. Quartal 2026/));
});

test("Fristen: Samstag, Ende im Jahr und Fälligkeit nach Eingang", () => {
  // 31.07.2027 ist ein Samstag → Montag 02.08.2027. 31.07.2028 ist ein Montag.
  const e = jahrE(SOLL, VIER, { voranmeldungen: QUARTALE, eingang: "2027-06-14" });
  assert.deepEqual(e.frist, { faellig: "2027-08-02", gesetzlich: "2027-07-31", verschobenWegen: "Samstag" });
  assert.deepEqual(e.zahlung, { faellig: "2027-07-14", gesetzlich: "2027-07-14", verschobenWegen: null });
  const leer27 = jahrE({ ...SOLL, voranmeldung: "befreit", gruendung: "2020-01-01" }, [], {}, {}, 2027);
  assert.equal(leer27.frist?.faellig, "2028-07-31");
  // Eingang 31.01.2027 → 28.02.2027 ist ein Sonntag → 01.03.2027
  assert.equal(jahrE(SOLL, VIER, { voranmeldungen: QUARTALE, eingang: "2027-01-31" }).zahlung?.faellig, "2027-03-01");
  assert.ok(hat(jahrE(SOLL, VIER, { voranmeldungen: QUARTALE, eingang: "2027-08-03" }), /nach der Frist am 02\.08\.2027/));
  bricht(() => jahrE(SOLL, VIER, { voranmeldungen: QUARTALE, eingang: "2026-12-31" }), /„eingang“ .*vor dem Ablauf/);
  // Ende 31.07.2027 (Samstag) → 31.08.2027, Dienstag. Ein Ende am 31.12. verkürzt nichts.
  const enden: [string, string][] = [["2027-07-31", "2027-08-31"], ["2027-06-30", "2027-08-02"], ["2027-03-15", "2027-04-15"], ["2027-01-30", "2027-03-01"], ["2027-02-28", "2027-03-31"], ["2027-12-31", "2028-07-31"], ["2028-03-31", "2028-07-31"]];
  for (const [ende, frist] of enden) {
    const x = jahrE({ ...SOLL, voranmeldung: "befreit", gruendung: "2020-01-01", ende }, [], {}, {}, 2027);
    assert.equal(x.frist?.faellig, frist, ende);
  }
});

test("Ende der Tätigkeit: Zeiträume danach fehlen nicht, die Sondervorauszahlung geht im letzten Monat ab", () => {
  // Januar bis Juli, Steuer im Juli 190,00. Kennzahl 83 im Juli 190 − 50 = 140. Soll 140 + 50 = 190.
  const firma = { ...MONATLICH, sondervorauszahlung: "50,00", ende: "2026-07-20" };
  const meldungen = { ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((m) => [`2026-${nr(m)}`, "0,00"])), "2026-07": "140,00" };
  const b = [umsatz("2026-07-10", "1000,00", "190,00")];
  const e = jahrE(firma, b, { voranmeldungen: meldungen });
  assert.deepEqual([wert(e, 124), wert(e, 125), wert(e, 126), e.vergleich.at(-1)?.abweichungCent], ["190,00", "190,00", "0,00", 0]);
  const { buchhaltung } = lies(firma, b, null);
  assert.equal(kz(berechneVoranmeldung(buchhaltung, "2026-07"))["83"], "140,00");
  const danach = berechneVoranmeldung(buchhaltung, "2026-08");
  assert.deepEqual([danach.abgabe.noetig, danach.frist, danach.nullmeldung], [false, null, false]);
  assert.equal(voranmeldungszeitraeume(buchhaltung.firma, 2026).length, 7);
  // Buchung nach dem Ende
  const spaet = lies(firma, [...b, umsatz("2026-09-10", "100,00", "19,00")], { voranmeldungen: meldungen });
  assert.match(spaet.klaeren.join(), /nach dem Ende der Tätigkeit am 20\.07\.2026: „b2“/);
  bricht(() => berechneJahreserklaerung(spaet.buchhaltung), /Nach dem Ende.*„b2“/);
  bricht(() => berechneVoranmeldung(spaet.buchhaltung, "2026-09"), /nach dem Ende der Tätigkeit/);
  bricht(() => jahrE({ ...SOLL, gruendung: "2026-05-01", ende: "2026-04-30" }, []), /„ende“ liegt vor „gruendung“/);
  bricht(() => jahrE({ ...SOLL, ende: "2025-12-31" }, []), /„ende“ liegt vor 2026/);
  assert.ok(berechneEuer(lies({ ...SOLL, ende: "2026-07-20" }, b, null).buchhaltung).hinweise.some((h) => /Aufgabe oder dem Verkauf/.test(h)));
  const fristen = bestimmeVoranmeldungspflicht(lies({ ...SOLL, gruendung: "2020-01-01", ende: "2026-07-20" }, b, null, { umsatzsteuerangaben: { steuerVorjahr: "3000,00", sonderfall: "keiner" } }).buchhaltung);
  assert.deepEqual(fristen.fristen.map((f) => f.zeitraum.schluessel), ["2026-Q1", "2026-Q2", "2026-Q3"]);
});

test("Buchung vor dem Beginn bricht ab, gemeldeter Betrag davor wird gezeigt", () => {
  const firma = { ...SOLL, gruendung: "2026-10-01" };
  bricht(() => jahrE(firma, [umsatz("2026-02-10", "100,00", "19,00")], { voranmeldungen: { "2026-Q4": "0,00" } }), /Vor dem Beginn.*„b1“/);
  const e = jahrE(firma, [], { voranmeldungen: { "2026-Q1": "20,00", "2026-Q4": "0,00" } });
  assert.equal(wert(e, 126), "-20,00");
  assert.ok(hat(e, /Bitte klären: Für 1\. Quartal 2026 ist ein Betrag gemeldet/));
  bricht(() => jahrE({ ...SOLL, gruendung: "2027-02-01" }, [], { voranmeldungen: {} }), /gruendung.*liegt nach 2026/);
});

test("Befreit: Ergebnis ohne Voranmeldungen, Widerspruch erst nach Bestätigung", () => {
  const befreit = { ...SOLL, voranmeldung: "befreit" };
  // 100 × 19 % − 5,00 = 14,00
  const b = [umsatz("2026-02-10", "100,00", "19,00"), kosten("2026-03-01", "26,32", "5,00")];
  const e = jahrE(befreit, b, {});
  assert.deepEqual([wert(e, 124), wert(e, 125), wert(e, 126), e.vergleich.length], ["14,00", "0,00", "14,00", 0]);
  assert.match(e.erklaerung.join(), /keine Vorauszahlungen/);
  const doch = jahrE(befreit, b, { voranmeldungen: { "2026-Q1": "14,00" } });
  assert.equal(wert(doch, 126), "0,00");
  assert.ok(hat(doch, /Bitte klären: Laut Datei bist du von Voranmeldungen befreit/));
  const offen = { umsatzsteuerangaben: { steuerVorjahr: "5000,00", sonderfall: "keiner" } };
  bricht(() => jahrE(befreit, b, {}, offen), /befreiungBestaetigt/);
  assert.equal(wert(jahrE(befreit, b, { befreiungBestaetigt: true }, offen), 126), "14,00");
  bricht(() => berechneVoranmeldung(lies(befreit, b, null).buchhaltung, "2026-Q1"), /nur die Jahreserklärung.*ust-jahr/);
});

test("Kleinunternehmer: nur mit § 13b-Steuer oder auf Verlangen", () => {
  const b = [einnahme("kleinunternehmer", "2026-03-10", { netto: "5000,90" })];
  const nein = jahrE(KLEIN, b, null);
  assert.deepEqual([nein.abgabe.noetig, nein.frist, nein.positionen.length], [false, null, 0]);
  assert.ok(hat(nein, /"abgeben": true/));
  // § 13b: 100,50 × 19 % = 19,095 → 19,10. Grundlage 100, Zeile 53: 5.000. Keine Vorsteuer.
  const mit = [...b, ausgabe("13b-eu-19", "2026-05-10", { netto: "100,50" })];
  const e = jahrE(KLEIN, mit, { voranmeldungen: { "2026-Q2": "19,10" } });
  assert.deepEqual(zeilen(e), { "53/236": "5000", "71/846": "100", "71/847": "19,10" });
  assert.deepEqual([wert(e, 113), wert(e, 124), wert(e, 126), e.angaben.length], ["19,10", "19,10", "0,00", 0]);
  bricht(() => jahrE(KLEIN, mit, {}), /fehlen: 2026-Q2\./);
  bricht(() => jahrE(KLEIN, mit, null), /„wechsel“ fehlt/);
  // Diese Fragen ändern für Kleinunternehmer nichts und werden nicht gestellt.
  const kurz = { wechsel: false, geschaeftsveraeusserung: false, steuerausweis: false, sonderregelungen: false };
  assert.equal(wert(jahrE(KLEIN, mit, { voranmeldungen: { "2026-Q2": "19,10" }, trifftZu: kurz }), 126), "0,00");
  assert.equal(wert(jahrE(KLEIN, b, { abgeben: true }), 124), "0,00");
  bricht(() => jahrE(KLEIN, b, { voranmeldungen: { "2026-Q2": "19,10" } }), /Fehlt eine Buchung mit § 13b-Steuer/);
  assert.equal(wert(jahrE(KLEIN, b, { abgeben: true, voranmeldungen: { "2026-Q2": "19,10" } }), 126), "-19,10");
  bricht(() => jahrE(KLEIN, b, { trifftZu: { steuerausweis: true } }), /„steuerausweis“ ist true/);
  bricht(() => jahrE(SOLL, [], { abgeben: true, voranmeldungen: NULLMELDUNGEN }), /nur für Kleinunternehmer/);
});

test("Alle Zeilen: jede Art von Umsatz und Eingang landet in ihrer Zeile", () => {
  const ust = "ATU12345678";
  const b = [
    umsatz("2026-01-10", "1000,99", "190,19"), einnahme("regel-7", "2026-01-10", { netto: "200,99", steuer: "14,07" }),
    einnahme("eu-lieferung", "2026-01-10", { netto: "300,99", ustIdKunde: ust }), einnahme("eu-leistung", "2026-01-10", { netto: "400,99", ustIdKunde: ust }),
    einnahme("ausland", "2026-01-10", { netto: "500,99" }), einnahme("13b-kunde-schuldet", "2026-01-10", { netto: "600,99" }),
    einnahme("steuerfrei-mit-vorsteuer", "2026-01-10", { netto: "10,60", vorschrift: "ausfuhr" }),
    einnahme("steuerfrei-mit-vorsteuer", "2026-01-10", { netto: "20,60", vorschrift: "§ 4 Nr. 3" }), einnahme("steuerfrei-mit-vorsteuer", "2026-01-10", { netto: "30,60", vorschrift: "lohnveredelung" }),
    einnahme("steuerfrei-mit-vorsteuer", "2026-01-10", { netto: "40,60", vorschrift: "nato" }), einnahme("steuerfrei-mit-vorsteuer", "2026-01-10", { netto: "50,60", vorschrift: "eu-verordnung" }),
    einnahme("steuerfrei-ohne-vorsteuer", "2026-01-10", { netto: "60,60", vorschrift: "§ 4 Nr. 12" }), einnahme("steuerfrei-ohne-vorsteuer", "2026-01-10", { netto: "70,60", vorschrift: "§ 4 Nr. 21" }),
    einnahme("steuerfrei-ohne-vorsteuer", "2026-01-10", { netto: "80,60", vorschrift: "§ 4 Nr. 8 a", hilfsumsatz: true }), einnahme("steuerfrei-ohne-vorsteuer", "2026-01-10", { netto: "90,60", vorschrift: "§ 4 Nr. 8 a", hilfsumsatz: false }),
    ausgabe("eu-erwerb-19", "2026-01-10", { netto: "100,60" }), ausgabe("eu-erwerb-7", "2026-01-10", { netto: "200,60" }),
    ausgabe("13b-eu-19", "2026-01-10", { netto: "300,60" }), ausgabe("13b-drittland-19", "2026-01-10", { netto: "400,60" }),
    kosten("2026-01-10", "500,00", "95,00"),
  ];
  // Umsätze: 1.000 × 19 % = 190,00; 200 × 7 % = 14,00. Erwerbe: 100 × 19 % = 19,00; 200 × 7 % = 14,00.
  // § 13b: 300,60 × 19 % = 57,114 → 57,11; 400,60 × 19 % = 76,114 → 76,11. Vorsteuer 95,00 + 100,60 × 19 % = 19,11 + 200,60 × 7 % = 14,04 + 133,22.
  const e = jahrE(SOLL, b);
  assert.deepEqual(zeilen(e), {
    "24/177": "1000", "27/275": "200", "42/741": "300", "45/752": "10", "46/": "51", "47/": "40", "48/": "50", "50/237": "141", "51/286": "60", "52/287": "151", "54/240": "90",
    "57/781": "100", "58/793": "200", "71/846": "300", "71/847": "57,11", "73/877": "400", "73/878": "76,11", "76/209": "600", "80/721": "400", "81/205": "500",
    "85/320": "95,00", "86/761": "33,15", "89/467": "133,22",
  });
  // 204,00 + 33,00 + 133,22 = 370,22; Vorsteuer 261,37; Jahressteuer 108,85
  assert.deepEqual([109, 110, 113, 114, 115, 124].map((z) => wert(e, z)), ["204,00", "33,00", "133,22", "370,22", "261,37", "108,85"]);
  assert.deepEqual(e.positionen.filter((p) => p.vorschriften.length > 0).map((p) => [p.zeile, p.vorschriften]), [[46, ["§ 4 Nr. 3", "§ 4 Nr. 1 a, § 7"]], [51, ["§ 4 Nr. 12"]], [52, ["§ 4 Nr. 21", "§ 4 Nr. 8 a"]], [54, ["§ 4 Nr. 8 a"]]]);
  assert.ok(hat(e, /Zusammenfassenden Meldungen/) && hat(e, /Zeile 82 \(Kennzahl 204\)/));
});

test("Private Nutzung eines Geräts gehört in Zeile 26, nicht in Zeile 24", () => {
  // 1.200 € netto, 40 % privat = 480 €, über 3 Jahre je Monat 13,33…; ab März 10 Monate: 480 × 10 ÷ 36 = 133,33 → 133 × 19 % = 25,27. Vorsteuer 228,00.
  const geraet = anlage("2026-03-10", { netto: "1200,00", steuer: "228,00", abschreibung: "linear", nutzungsdauerJahre: 3, gemischteNutzung: { gegenstand: "geraet", betrieblichProzent: 60, einkommensteuer: "betrieb", umsatzsteuer: "ganz", verteilungJahre: 3 } });
  const e = jahrE(SOLL, [geraet, umsatz("2026-05-01", "100,00", "19,00")]);
  assert.deepEqual(zeilen(e), { "24/177": "100", "26/179": "133", "85/320": "228,00" });
  assert.equal(wert(e, 124), "-183,73"); // 19,00 + 25,27 − 228,00
  // Endet die Tätigkeit vorher, ist das Gerät verkauft oder entnommen.
  bricht(() => jahrE({ ...SOLL, ende: "2026-06-30" }, [geraet], { voranmeldungen: { "2026-Q1": "0,00", "2026-Q2": "0,00" } }), /Nach dem Ende.*privaten Nutzung eines Geräts/);
});

test("Steuerfreie Umsätze: ohne Vorschrift kein Ergebnis, die Voranmeldung rechnet weiter", () => {
  const frei = (rest: Felder): Felder[] => [einnahme("steuerfrei-ohne-vorsteuer", "2026-02-01", { netto: "100,00", ...rest })];
  bricht(() => jahrE(SOLL, frei({})), /„b1“: „vorschrift“ fehlt.*§ 4 Nr\. 12/);
  bricht(() => jahrE(SOLL, frei({ vorschrift: "§ 4 Nr. 9 a" })), /„b1“: „hilfsumsatz“ fehlt/);
  bricht(() => jahrE(SOLL, frei({ vorschrift: "§ 4 Nr. 99" })), /passt nicht zu/);
  bricht(() => jahrE(SOLL, frei({ vorschrift: "§ 4 Nr. 14", hilfsumsatz: true })), /„hilfsumsatz“ gibt es nur/);
  bricht(() => jahrE(SOLL, [einnahme("regel-19", "2026-02-01", { netto: "100,00", steuer: "19,00", vorschrift: "ausfuhr" })]), /nur bei steuerfreien Umsätzen/);
  assert.equal(kz(berechneVoranmeldung(lies(SOLL, frei({}), null).buchhaltung, "2026-Q1"))["48"], "100");
  const bank = jahrE(SOLL, [einnahme("steuerfrei-mit-vorsteuer", "2026-02-01", { netto: "100,00", vorschrift: "§ 4 Nr. 8 a" })]);
  assert.ok(hat(bank, /§ 15 Abs\. 3 Nr\. 1 Buchst\. b/));
  for (const jahr of unterstuetzteJahre("umsatzsteuerjahr")) {
    const wissen = ladeWissen("umsatzsteuerjahr", jahr);
    for (const schluessel of Object.values(VORSCHRIFTEN).flatMap((v) => Object.values(v))) if (schluessel !== "hilfsumsatz") assert.ok(wissen.zeile(schluessel).zeile > 0);
  }
});

test("Fragen: jede fehlende wird genannt, jedes Ja bricht ab", () => {
  for (const frage of Object.keys(JAHR_AUSSCHLUESSE)) {
    const { [frage]: _, ...rest } = NEIN;
    bricht(() => jahrE(SOLL, VIER, { voranmeldungen: QUARTALE, trifftZu: rest }), new RegExp(`„${frage}“ fehlt`));
    bricht(() => jahrE(SOLL, VIER, { voranmeldungen: QUARTALE, trifftZu: { ...NEIN, [frage]: true } }), new RegExp(`„${frage}“ ist true`));
  }
  bricht(() => jahrE(SOLL, VIER, null), /„einfuhr“ fehlt/);
  bricht(() => jahrE(SOLL, VIER, { voranmeldungen: QUARTALE, trifftZu: { einfur: false } }), /„einfur“ gibt es hier nicht/);
  const gmbh = { ...SOLL, rechtsform: "gmbh" };
  bricht(() => jahrE(gmbh, VIER, { voranmeldungen: QUARTALE }), /„sonderfall“ fehlt/);
  assert.equal(wert(jahrE(gmbh, VIER, { voranmeldungen: QUARTALE }, { umsatzsteuerangaben: { sonderfall: "keiner" } }), 126), "0,38");
  bricht(() => jahrE(gmbh, VIER, { voranmeldungen: QUARTALE }, { umsatzsteuerangaben: { sonderfall: "organschaft" } }), /organschaft/);
});

test("Schon festgesetzt: der Betrag ersetzt Voranmeldungen und Sondervorauszahlung", () => {
  // Jahressteuer 1.425,38, festgesetzt 2.000,00 → −574,62
  const e = jahrE({ ...MONATLICH, sondervorauszahlung: "100,00" }, VIER, { festgesetzt: "2000,00", voranmeldungen: { "2026-01": "5,00" } });
  assert.deepEqual([wert(e, 125), wert(e, 126), e.vorauszahlungssoll.herkunft, e.aufteilung], ["2000,00", "-574,62", "festsetzung", null]);
  assert.ok(hat(e, /zählen die eingetragenen Voranmeldungen nicht zusätzlich/));
});

test("Eingaben prüfen: Überschneidung, falsches Jahr, falsche Form, 2025", () => {
  const mit = (voranmeldungen: unknown): (() => unknown) => () => jahrE(SOLL, [], { voranmeldungen });
  bricht(mit({ "2026-Q1": "0,00", "2026-02": "0,00" }), /überschneiden sich/);
  bricht(mit({ "2025-Q1": "0,00" }), /kein Zeitraum aus 2026/);
  bricht(mit({ "2026-Q1": 5 }), /muss ein Betrag/);
  bricht(mit([]), /nennt je Voranmeldung/);
  bricht(mit({ "2026-Q1": { betrag: "0,00", bezahlt: true } }), /„bezahlt“ gibt es hier nicht/);
  bricht(() => jahrE(SOLL, [], { zahlungen: [] }), /„zahlungen“ gibt es hier nicht/);
  bricht(() => jahrE(SOLL, [], null, { umsatzsteuerjahr: [] }), /muss ein Objekt sein/);
  bricht(() => jahrE(SOLL, [], {}, {}, 2025), /Umsatzsteuer-Jahreserklärung: Das Steuerjahr 2025 wird nicht unterstützt/);
  const frueh = jahrE(SOLL, [], { voranmeldungen: { ...NULLMELDUNGEN, "2026-Q1": { betrag: "0,00", abgegeben: "2026-03-20" } } });
  assert.ok(hat(frueh, /„abgegeben“ liegt vor dem Ende des Zeitraums: 1\. Quartal/));
  // Je Monat gemeldet, obwohl „quartal“ in der Datei steht: 2.500 × 19 % im Februar, −95 im Januar
  const gemischt = jahrE(SOLL, VIER, { voranmeldungen: { "2026-01": "-95,00", "2026-02": "475,00", "2026-03": "0,00", "2026-Q2": "475,00", "2026-Q3": "247,00", "2026-Q4": "323,00" } });
  assert.deepEqual([wert(gemischt, 126), gemischt.aufteilung?.abweichungenCent], ["0,38", 0]);
  assert.ok(hat(gemischt, /auch andere Zeiträume/));
});

test("Jahreswechsel: jeder Vorgang zählt nur in dem Jahr, in das er gehört", () => {
  // Ist: Rechnung aus 2025 im Januar 2026 bezahlt zählt, Rechnung 2026 erst 2027 bezahlt nicht.
  const b = [
    einnahme("regel-19", "2025-12-10", { netto: "100,00", steuer: "19,00", zahlungsdatum: "2026-01-10" }),
    einnahme("regel-19", "2026-12-10", { netto: "200,00", steuer: "38,00", zahlungsdatum: "2027-01-10" }),
    einnahme("regel-19", "2026-12-11", { netto: "400,00", steuer: "76,00", zahlungsdatum: null }),
  ];
  assert.deepEqual(zeilen(jahrE(IST, b)), { "24/177": "100" });
  assert.deepEqual(zeilen(jahrE(SOLL, b)), { "24/177": "600" });
  assert.ok(hat(jahrE(IST, b), /noch nicht bezahlt.*b3/));
});

test("Korrektur: Hinweis auf die zusätzliche Zeile bei uneinbringlichen Beträgen", () => {
  const e = jahrE({ ...SOLL, umsatzsteuerSeit: "immer" }, [umsatz("2026-02-10", "500,00", "95,00"), einnahme("regel-19", "2026-09-10", { netto: "-100,00", steuer: "-19,00", korrektur: true }), ausgabe("inland-19", "2026-09-10", { netto: "-50,00", steuer: "-9,50", korrektur: true })]);
  assert.deepEqual(zeilen(e), { "24/177": "400", "85/320": "-9,50" });
  assert.ok(hat(e, /„b2“.*Zeile 84 \(Kennzahl 650\)/) && hat(e, /„b3“.*Zeile 94 \(Kennzahl 637\)/));
});

test("Gutschrift um den Jahreswechsel: Das Jahr richtet sich nach Änderung oder Rückzahlung, sonst fragt das Programm", () => {
  // Umsatz 500 €, Nachlass 100 € im Dezember vereinbart, im Januar zurückgezahlt
  const gutschrift = (rest: Felder): Felder[] => [umsatz("2026-02-10", "500,00", "95,00"), { ...einnahme("regel-19", "2026-12-20", { netto: "-100,00", steuer: "-19,00", korrektur: true }), zahlungsdatum: "2027-01-15", ...rest }];
  bricht(() => jahrE(SOLL, gutschrift({})), /schon bezahlt.*in 2026 zählen: „b2“/);
  assert.equal(zeilen(jahrE(SOLL, gutschrift({ rechnungBezahlt: false })))["24/177"], "400");
  assert.equal(zeilen(jahrE(SOLL, gutschrift({ rechnungBezahlt: true })))["24/177"], "500");
  const offen = jahrE(SOLL, gutschrift({ rechnungBezahlt: true, zahlungsdatum: null }));
  assert.ok(hat(offen, /Gutschriften, noch nicht zurückgezahlt.*b2/));
  bricht(() => jahrE(SOLL, gutschrift({ rechnungBezahlt: true, zahlungsdatum: "2025-11-01" })), /Wann floss das Geld zurück/);
  // Innerhalb des Jahres ist das Jahresergebnis gleich. Ohne Voranmeldungen gibt es deshalb nichts zu fragen.
  const imJahr = gutschrift({ leistungsdatum: "2026-05-20", zahlungsdatum: "2026-08-20" });
  assert.equal(zeilen(jahrE({ ...SOLL, voranmeldung: "befreit" }, imJahr, {}))["24/177"], "400");
  bricht(() => jahrE(SOLL, imJahr), /in 2\. Quartal 2026 zählen/);
});

/** Sondervorauszahlung 500,00. Juni: 5.000 × 19 % = 950,00. Dezember: 1.000 × 19 % = 190,00. Jahr: 6.000 × 19 % = 1.140,00. */
const VERZICHT = [umsatz("2026-06-10", "5000,00", "950,00"), umsatz("2026-12-10", "1000,00", "190,00")];
const BIS_JUNI: Felder = { ...MONATLICH, sondervorauszahlung: "500,00", dauerfristverlaengerungBis: "2026-06" };
const jeMonat = (juni: unknown, dezember: unknown): Felder => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2026-${nr(i + 1)}`, i === 5 ? juni : i === 11 ? dezember : "0,00"]));

test("Verzicht auf die Dauerfristverlängerung im Juni: Abzug im Juni, keine Abweichung, kein § 153 AO", () => {
  // Gemeldet: Juni 950 − 500 = 450,00, Dezember 190,00. Soll 450 + 190 + 500 = 1.140,00. Rest 0,00.
  const e = jahrE(BIS_JUNI, VERZICHT, { voranmeldungen: jeMonat("450,00", "190,00") });
  assert.deepEqual([e.jahressteuerCent, e.vorauszahlungssoll.summeCent, e.restCent], [114000, 114000, 0]);
  assert.ok(e.vergleich.every((p) => p.abweichungCent === 0));
  assert.equal(e.vergleich.find((p) => p.zeitraum.schluessel === "2026-06")?.berechnetCent, 45000);
  assert.match(e.erklaerung[0] ?? "", /stimmen mit den Buchungen überein/);
  assert.ok(!hat(e, /§ 153/));
  // Die Voranmeldung zieht im selben Monat ab, danach gilt die kurze Frist. Juni: 10. August, Juli: 10. August.
  const { buchhaltung } = lies(BIS_JUNI, VERZICHT, null);
  const juni = berechneVoranmeldung(buchhaltung, "2026-06");
  assert.deepEqual([juni.vorauszahlungCent, juni.positionen.find((p) => p.kennzahl === "39")?.eingabe, juni.frist?.faellig], [45000, "500,00", "2026-08-10"]);
  assert.equal(berechneVoranmeldung(buchhaltung, "2026-07").frist?.faellig, "2026-08-10");
  const dezember = berechneVoranmeldung(buchhaltung, "2026-12");
  assert.deepEqual([dezember.vorauszahlungCent, dezember.frist?.faellig], [19000, "2027-01-11"]);
  assert.ok(bestimmeVoranmeldungspflicht(lies({ ...BIS_JUNI, gruendung: "2020-01-01" }, VERZICHT, null, { umsatzsteuerangaben: { steuerVorjahr: "20000,00" } }).buchhaltung).hinweise.some((h) => /nur bis Juni 2026/.test(h)));
  // Endet die Tätigkeit noch vorher, zählt ihr letzter Monat.
  assert.equal(berechneVoranmeldung(lies({ ...BIS_JUNI, ende: "2026-04-30" }, [], null).buchhaltung, "2026-04").vorauszahlungCent, -50000);
});

test("Verzicht nicht angegeben: Das Programm nennt ihn als Ursache und warnt nicht vor § 153 AO", () => {
  const ohneBis = { ...BIS_JUNI, dauerfristverlaengerungBis: undefined };
  const e = jahrE(ohneBis, VERZICHT, { voranmeldungen: jeMonat("450,00", "190,00") });
  assert.equal(e.restCent, 0);
  assert.match(e.erklaerung[0] ?? "", /Juni 2026 und Dezember 2026.*500,00 €.*Endete deine Dauerfristverlängerung schon mit Juni 2026.*„dauerfristverlaengerungBis“: "2026-06"/);
  assert.ok(!hat(e, /§ 153/));
  // Dazu fehlen im Mai 19,00 €: Der Hinweis gilt wieder, aber erst nach der Klärung.
  const mai = umsatz("2026-05-10", "100,00", "19,00");
  assert.ok(hat(jahrE(ohneBis, [...VERZICHT, mai], { voranmeldungen: jeMonat("450,00", "190,00") }), /^Klär zuerst.*§ 153/));
  assert.ok(hat(jahrE(BIS_JUNI, [...VERZICHT, mai], { voranmeldungen: jeMonat("450,00", "190,00") }), /^Für mindestens.*§ 153/));
  // Zwei Monate weichen um 500,00 ab: Welcher es war, bleibt offen.
  const zwei = jahrE(ohneBis, VERZICHT, { voranmeldungen: { ...jeMonat("450,00", "190,00"), "2026-08": "-500,00" } });
  assert.ok(!zwei.erklaerung.some((t) => /Zusammen hebt sich das auf/.test(t)));
  assert.ok(hat(zwei, /§ 153/));
});

test("Ohne Dauerfristverlängerung in der Datei: Bei zu wenig Gemeldetem wird nach der Sondervorauszahlung gefragt", () => {
  const ohne = { ...SOLL, voranmeldung: "monat" };
  const angaben = { voranmeldungen: jeMonat("450,00", "190,00") };
  bricht(() => jahrE(ohne, VERZICHT, angaben), /Juni 2026.*Dauerfristverlängerung.*„dauerfristverlaengerungBis“.*keineSondervorauszahlung/);
  // Nein: 1.140 − 640 = 500,00 fehlen wirklich.
  const e = jahrE(ohne, VERZICHT, { ...angaben, keineSondervorauszahlung: true });
  assert.equal(e.restCent, 50000);
  assert.ok(hat(e, /§ 153/) && !hat(e, /ohne Sondervorauszahlung/));
  // Passt alles, wird nicht gefragt.
  assert.equal(jahrE(ohne, VERZICHT, { voranmeldungen: jeMonat("950,00", "190,00") }).restCent, 0);
  bricht(() => jahrE(BIS_JUNI, VERZICHT, { ...angaben, keineSondervorauszahlung: true }), /„keineSondervorauszahlung“ passt nicht/);
  bricht(() => lies({ ...ohne, sondervorauszahlung: "500,00" }, [], null), /Endete die Verlängerung während des Jahres.*„dauerfristverlaengerungBis“/);
});

test("dauerfristverlaengerungBis: falsche Angaben brechen ab", () => {
  bricht(() => lies({ ...BIS_JUNI, dauerfristverlaengerungBis: "2025-06" }, [], null), /letzte Monat aus 2026/);
  bricht(() => lies({ ...BIS_JUNI, dauerfristverlaengerungBis: "2026-Q2" }, [], null), /letzte Monat aus 2026/);
  bricht(() => lies({ ...SOLL, voranmeldung: "monat", dauerfristverlaengerungBis: "2026-06" }, [], null), /gehört „dauerfristverlaengerung“: true/);
  bricht(() => lies({ ...SOLL, dauerfristverlaengerung: true, dauerfristverlaengerungBis: "2026-05" }, [], null), /letzte Monat eines Quartals/);
  bricht(() => lies({ ...BIS_JUNI, gruendung: "2026-07-01" }, [], null), /liegt vor „gruendung“/);
});

test("EÜR: Umsatzsteuer um den Jahreswechsel folgt der Frist, die für den Monat galt", () => {
  // November 2025 mit Verlängerung: fällig 10.01.2026, gezahlt 08.01.2026, zählt zu 2025. Ohne: fällig 10.12.2025, zählt 2026.
  const zahlung = { art: "umsatzsteuer", text: "Voranmeldung", richtung: "gezahlt", betrag: "300,00", zahlungsdatum: "2026-01-08", fuer: "2025-11" };
  const gezahlt = (bis: Felder): number => berechneEuer(lies({ ...SOLL, voranmeldung: "monat", dauerfristverlaengerung: true, ...bis }, [zahlung], null, {}, 2025).buchhaltung).ausgaben.find((p) => p.buchungen.includes("b1"))?.betragCent ?? 0;
  assert.deepEqual([gezahlt({}), gezahlt({ dauerfristverlaengerungBis: "2025-11" }), gezahlt({ dauerfristverlaengerungBis: "2025-10" })], [30000, 30000, 0]);
});

/** Umsatz 1.000 € (190,00 €) und Rechnung mit 190,00 € Vorsteuer im 1. Quartal: zusammen 0,00. */
const AUFGEHOBEN = [umsatz("2026-02-10", "1000,00", "190,00"), kosten("2026-02-11", "1000,00", "190,00")];
const q1 = (eintrag: unknown): Felder => ({ voranmeldungen: { ...NULLMELDUNGEN, "2026-Q1": eintrag } });
const LEER = { betrag: "0,00", kennzahlen: {} };

test("Fehler im selben Zeitraum heben sich auf: ohne Kennzahlen offen gesagt, mit Kennzahlen gefunden", () => {
  const ohne = jahrE(SOLL, AUFGEHOBEN, q1("0,00"));
  assert.deepEqual(ohne.vergleich[0]?.hebtSichAuf, [["b1", "b2"]]);
  assert.equal(ohne.vergleich[0]?.kennzahlen, null);
  assert.match(ohne.erklaerung.join(" "), /Nicht geprüft sind die einzelnen Kennzahlen\. .*Genau aufheben würden sich „b1“ und „b2“ \(1\. Quartal 2026\)/);
  assert.ok(!ohne.erklaerung.some((t) => /Alle Voranmeldungen passen/.test(t)));

  // Nullmeldung mit Kennzahlen: Beide fehlten.
  const mit = jahrE(SOLL, AUFGEHOBEN, q1(LEER));
  assert.equal(mit.restCent, 0);
  assert.deepEqual(mit.vergleich[0]?.kennzahlen, [{ kennzahl: "66", gemeldetCent: 0, berechnetCent: 19000, buchungen: ["b2"] }, { kennzahl: "81", gemeldetCent: 0, berechnetCent: 100000, buchungen: ["b1"] }]);
  assert.match(mit.erklaerung[0] ?? "", /1\. Quartal 2026: Kennzahl 83 stimmt, einzelne Kennzahlen aber nicht.*Kennzahl 66.*„b2“.*Kennzahl 81.*1\.000,00 € \(„b1“\)/);
  assert.match(mit.erklaerung.join(" "), /Nicht geprüft.*für 2\. Quartal 2026, 3\. Quartal 2026, 4\. Quartal 2026/);
  assert.ok(!hat(mit, /§ 153/));

  // Alles richtig gemeldet und alles angegeben: erst dann „passt“.
  const alles = jahrE(SOLL, AUFGEHOBEN, { voranmeldungen: { "2026-Q1": { betrag: "0,00", kennzahlen: { "81": "1000", "66": "190,00" } }, "2026-Q2": LEER, "2026-Q3": LEER, "2026-Q4": LEER } });
  assert.deepEqual(alles.erklaerung, ["Alle Voranmeldungen passen zu den Buchungen, auch jede einzelne Kennzahl. Nur Fehler, die sich in derselben Kennzahl aufheben, wären nicht zu sehen."]);
});

test("Kennzahlen: Summe passt nicht zum Betrag, unbekannte Kennzahl, Sondervorauszahlung, falsche Eingabe", () => {
  // 1.000 × 19 % − 90 = 100,00, eingetragen sind 0,00.
  const e = jahrE(SOLL, AUFGEHOBEN, q1({ betrag: "0,00", kennzahlen: { "81": "1000,00", "66": "90,00" } }));
  assert.equal(e.vergleich[0]?.kennzahlenErgebenCent, 10000);
  assert.match(e.erklaerung.join(" "), /ergeben zusammen 100,00 €, unter „betrag“ stehen 0,00 €/);
  // Kennzahl 62 rechnet das Programm nicht: kein Abbruch, kein Urteil über die Summe.
  const zoll = jahrE(SOLL, AUFGEHOBEN, q1({ betrag: "-10,00", kennzahlen: { "81": "1000", "66": "190,00", "62": "10,00" } }));
  assert.deepEqual([zoll.vergleich[0]?.kennzahlen, zoll.vergleich[0]?.kennzahlenErgebenCent], [[{ kennzahl: "62", gemeldetCent: 1000, berechnetCent: null, buchungen: [] }], null]);
  assert.match(zoll.erklaerung.join(" "), /Kennzahl 62 mit 10,00 € rechnet das Programm nicht/);
  // Kennzahl 39 gehört in den letzten Monat mit Verlängerung. 5.000 × 19 % − 500 = 450,00.
  const juni = { betrag: "450,00", kennzahlen: { "81": "5000", "39": "500,00" } };
  const richtig = jahrE(BIS_JUNI, VERZICHT, { voranmeldungen: jeMonat(juni, { betrag: "190,00", kennzahlen: { "81": "1000" } }) });
  assert.deepEqual([richtig.vergleich.map((p) => p.kennzahlen?.length ?? null).filter((n) => n !== null), richtig.vergleich.find((p) => p.zeitraum.schluessel === "2026-06")?.kennzahlenErgebenCent], [[0, 0], 45000]);
  const ohne39 = jahrE(BIS_JUNI, VERZICHT, { voranmeldungen: jeMonat({ betrag: "450,00", kennzahlen: { "81": "5000" } }, "190,00") }).vergleich.find((p) => p.zeitraum.schluessel === "2026-06");
  assert.deepEqual([ohne39?.kennzahlen, ohne39?.kennzahlenErgebenCent], [[{ kennzahl: "39", gemeldetCent: 0, berechnetCent: 50000, buchungen: [] }], 95000]);
  // Kennzahl 39 ohne Verlängerung in der Datei: fragen, auch wenn nichts fehlt.
  bricht(() => jahrE({ ...SOLL, voranmeldung: "monat" }, VERZICHT, { voranmeldungen: jeMonat(juni, "190,00") }), /Hattest du 2026.*Dauerfristverlängerung/);
  bricht(() => jahrE(SOLL, [], q1({ betrag: "0,00", kennzahlen: { "83": "0,00" } })), /Kennzahl 83 gehört in „betrag“/);
  bricht(() => jahrE(SOLL, [], q1({ betrag: "0,00", kennzahlen: { umsatz: "0,00" } })), /keine Kennzahl der Voranmeldung/);
  bricht(() => jahrE(SOLL, [], q1({ betrag: "0,00", kennzahlen: { "81": 1000 } })), /„81“ muss ein Betrag/);
  bricht(() => jahrE(SOLL, [], q1({ betrag: "0,00", kennzahlen: "81" })), /„kennzahlen“ nennt alle/);
});

test("Alle offenen Fragen stehen in einer Meldung, mit Beispielen in Alltagssprache", () => {
  const buchungen = [einnahme("steuerfrei-ohne-vorsteuer", "2026-02-10", { netto: "10,00" }), einnahme("steuerfrei-ohne-vorsteuer", "2026-03-10", { netto: "10,00" }), einnahme("steuerfrei-mit-vorsteuer", "2026-03-10", { netto: "10,00" }), einnahme("steuerfrei-ohne-vorsteuer", "2026-02-11", { netto: "10,00", vorschrift: "§ 4 Nr. 8 a" })];
  let text = "";
  try { jahrE({ ...SOLL, voranmeldung: "monat", dauerfristverlaengerung: true }, buchungen, { trifftZu: {} }); } catch (f) { text = (f as Error).message; }
  for (const frage of Object.keys(JAHR_AUSSCHLUESSE)) assert.match(text, new RegExp(`„${frage}“ fehlt`));
  assert.match(text, /„b1“, „b2“: „vorschrift“ fehlt.*Vermietung.*„§ 4 Nr\. 12“.*Heilbehandlung: „§ 4 Nr\. 14“.*Unterricht: „§ 4 Nr\. 21“/);
  assert.match(text, /„b3“: „vorschrift“ fehlt.*außerhalb der EU: „ausfuhr“/);
  assert.match(text, /„b4“: „hilfsumsatz“ fehlt.*nebenbei/);
  assert.match(text, /„sondervorauszahlung“ fehlt/);
  assert.match(text, /In „voranmeldungen“ fehlen: 2026-01/);
  assert.equal(text.split("„vorschrift“ fehlt").length, 3);
});

test("Schon festgesetzt: Hinweis auf „Berichtigte Steuererklärung“ in Zeile 3", () => {
  assert.ok(hat(jahrE(SOLL, VIER, { festgesetzt: "1425,00" }), /schon eine Jahreserklärung abgegeben.*Zeile 3 \(Kennzahl 110\) eine 1/));
  assert.ok(!hat(jahrE(SOLL, VIER, { voranmeldungen: QUARTALE }), /Kennzahl 110/));
  assert.ok(jahrE(SOLL, VIER, { voranmeldungen: QUARTALE }).nichtUnterstuetzt.some((t) => /Zeile 95, Kennzahl 370/.test(t)));
});

const kamera = (mehr: Felder): Felder => anlage("2024-03-10", { netto: "2000,00", steuer: "380,00", abschreibung: "linear", nutzungsdauerJahre: 7, kaufAlsKleinunternehmer: false, ...mehr });

test("Anlagegüter: Verkauf in Zeile 24, Entnahme in Zeile 25 oder 28, private Nutzung bleibt in Zeile 26", () => {
  // Verkauf 900 (171,00), Entnahme 1.000 × 19 % = 190,00, Fachbücher 300 × 7 % = 21,00, Umsatz 100 (19,00): zusammen 401,00.
  const buchungen = [
    kamera({ abgang: { art: "verkauf", datum: "2026-05-31", steuerfall: "regel-19", netto: "900,00", steuer: "171,00", zahlungsdatum: "2026-06-03" } }),
    kamera({ abgang: { art: "entnahme", datum: "2026-05-31", teilwert: "1000,00", einkaufspreis: "1000,00" } }),
    anlage("2024-03-10", { steuerfall: "inland-7", netto: "600,00", steuer: "42,00", abschreibung: "linear", nutzungsdauerJahre: 5, kaufAlsKleinunternehmer: false, abgang: { art: "entnahme", datum: "2026-05-31", teilwert: "300,00", einkaufspreis: "300,00" } }),
    umsatz("2026-05-10", "100,00", "19,00"),
  ];
  const e = jahrE(SOLL, buchungen, { voranmeldungen: { ...NULLMELDUNGEN, "2026-Q2": "401,00" } });
  assert.deepEqual(zeilen(e), { "24/177": "1000", "25/178": "1000", "28/195": "300" });
  assert.deepEqual(e.positionen.map((p) => p.steuerCent), [19000, 19000, 2100]);
  assert.deepEqual([e.jahressteuerCent, e.restCent], [40100, 0]);
});

test("Verkauf von Anlagegütern: steuerfrei mit Vorschrift, sonst Frage", () => {
  const verkauf = (steuerfall: string, mehr: Felder = {}) => kamera({ abgang: { art: "verkauf", datum: "2026-05-31", steuerfall, netto: "900,00", zahlungsdatum: "2026-06-03", ...mehr } });
  bricht(() => jahrE(SOLL, [verkauf("steuerfrei-mit-vorsteuer")]), /„b1“: „vorschrift“ fehlt.*„ausfuhr“/);
  assert.deepEqual(zeilen(jahrE(SOLL, [verkauf("steuerfrei-mit-vorsteuer", { vorschrift: "ausfuhr" })])), { "45/752": "900" });
  // Ohne Vorsteuer aus dem Kauf ist nur § 4 Nr. 28 UStG möglich. Sie steht dann von selbst in der Zeile.
  const frei = { ...verkauf("steuerfrei-ohne-vorsteuer"), vorsteuerabzug: false };
  const e = jahrE(SOLL, [frei]);
  assert.deepEqual([zeilen(e), e.positionen[0]?.vorschriften], [{ "52/287": "900" }, ["§ 4 Nr. 28"]]);
  bricht(() => jahrE(SOLL, [{ ...verkauf("steuerfrei-ohne-vorsteuer", { vorschrift: "§ 4 Nr. 12" }), vorsteuerabzug: false }]), /nur „vorschrift“: „§ 4 Nr\. 28“/);
});

test("Wechsel der Besteuerung: Vorsteuer über 1.000 € bricht ab, darunter nicht", () => {
  const maschine = (netto: string, steuer: string, mehr: Felder = {}) => kamera({ netto, steuer, ...mehr });
  // Als Kleinunternehmer gekauft, jetzt nicht mehr: 6.000 × 19 % = 1.140,00 € > 1.000 €.
  bricht(() => jahrE(SOLL, [maschine("6000,00", "1140,00", { kaufAlsKleinunternehmer: true })]), /„b1“.*noch Kleinunternehmer.*1\.140,00 €.*§ 15a UStG/);
  assert.equal(jahrE(SOLL, [maschine("5000,00", "950,00", { kaufAlsKleinunternehmer: true })]).restCent, 0);
  // Umgekehrt schuldet auch der Kleinunternehmer die Berichtigung, selbst ohne § 13b-Steuer.
  bricht(() => jahrE(KLEIN, [maschine("6000,00", "1140,00")], {}), /noch kein Kleinunternehmer.*§ 15a UStG/);
  assert.equal(jahrE(KLEIN, [maschine("5000,00", "950,00")], {}).abgabe.noetig, false);
  // Nach fünf Jahren ist Schluss: Kauf 10.03.2020, Zeitraum bis Februar 2025.
  assert.equal(jahrE(SOLL, [maschine("6000,00", "1140,00", { kaufAlsKleinunternehmer: true, leistungsdatum: "2020-03-10", rechnungsdatum: "2020-03-10", zahlungsdatum: "2020-03-10", nutzungsdauerJahre: 10 })]).restCent, 0);
});

test("Kleinunternehmer: Entnahme steht steuerfrei in Zeile 53, alter Umsatz bricht ab", () => {
  const software = ausgabe("13b-eu-19", "2026-05-05", { netto: "100,00" });
  const angaben = { voranmeldungen: { "2026-Q2": "19,00" } };
  const entnahme = (mehr: Felder) => kamera({ abgang: { art: "entnahme", datum: "2026-05-31", teilwert: "1000,00", ...mehr } });
  bricht(() => jahrE(KLEIN, [software, entnahme({})], angaben), /„b2“, „abgang“: „einkaufspreis“ fehlt/);
  // 500 Umsatz + 1.000 Entnahme = 1.500 in Zeile 53. Steuer nur 19,00 aus § 13b.
  const e = jahrE(KLEIN, [software, entnahme({ einkaufspreis: "1000,00" }), einnahme("kleinunternehmer", "2026-02-01", { netto: "500,00" })], angaben);
  assert.deepEqual([zeilen(e), e.restCent], [{ "53/236": "1500", "71/846": "100", "71/847": "19,00" }, 0]);
  // Als Kleinunternehmer gekauft: keine Wertabgabe, keine Frage.
  assert.deepEqual(zeilen(jahrE(KLEIN, [software, { ...entnahme({}), kaufAlsKleinunternehmer: true }], angaben)), { "71/846": "100", "71/847": "19,00" });
  // Verkauf 2025 mit 19 %, bezahlt 2026 als Kleinunternehmer: Die Steuer kann jetzt fällig sein.
  const alt = kamera({ abgang: { art: "verkauf", datum: "2025-12-20", steuerfall: "regel-19", netto: "900,00", steuer: "171,00", zahlungsdatum: "2026-01-10" } });
  bricht(() => jahrE(KLEIN, [alt], {}), /vor der Kleinunternehmerregelung.*Diese Jahreserklärung wird nicht unterstützt/);
});

test("Geld vor, Leistung oder Verkauf nach einem Wechsel: Abbruch, ohne Angabe eine Frage", () => {
  // 1.000 € netto, Geld am 20.12.2025, Leistung oder Verkauf 2026. Nach dem Wechsel fehlen 1.000 × 19 % = 190,00 €.
  const vorher = { netto: "1000,00", rechnungsdatum: "2025-12-15", zahlungsdatum: "2025-12-20" };
  const leistung = (mehr: Felder = {}): Felder => einnahme("regel-19", "2026-02-10", { ...vorher, steuer: "190,00", ...mehr });
  const verkauf = (mehr: Felder = {}): Felder => kamera({ abgang: { art: "verkauf", datum: "2026-02-10", steuerfall: "regel-19", netto: "1000,00", steuer: "190,00", zahlungsdatum: "2025-12-20", ...mehr } });
  for (const buchung of [leistung, verkauf]) {
    for (const firma of [IST, SOLL]) {
      bricht(() => jahrE(firma, [buchung()]), /„zahlungAlsKleinunternehmer“ fehlt: Das Geld kam schon am 20\.12\.2025/);
      bricht(() => jahrE(firma, [buchung({ zahlungAlsKleinunternehmer: true })]), /voll steuerpflichtig: 190,00 € Umsatzsteuer/);
      // Kein Wechsel: Die 190 € gehörten in das Jahr 2025.
      assert.equal(jahrE(firma, [buchung({ zahlungAlsKleinunternehmer: false })]).jahressteuerCent, 0);
    }
  }
  bricht(() => jahrE(SOLL, [leistung({ steuerfall: "regel-7", steuer: "70,00", zahlungAlsKleinunternehmer: true })]), /70,00 € Umsatzsteuer/);

  // Gegenrichtung: Die 2025 gezahlte Steuer kommt zurück. Das gilt auch, wenn sonst keine Jahreserklärung nötig wäre.
  const klein = (mehr: Felder = {}): Felder => einnahme("kleinunternehmer", "2026-02-10", { ...vorher, ...mehr });
  const kleinVerkauf = (mehr: Felder = {}): Felder => kamera({ abgang: { art: "verkauf", datum: "2026-02-10", steuerfall: "kleinunternehmer", netto: "1000,00", zahlungsdatum: "2025-12-20", ...mehr } });
  for (const buchung of [klein, kleinVerkauf]) {
    bricht(() => jahrE(KLEIN, [buchung()], {}), /„zahlungAlsKleinunternehmer“ fehlt/);
    bricht(() => jahrE(KLEIN, [buchung({ zahlungAlsKleinunternehmer: false })], {}), /bekommst du die Umsatzsteuer zurück/);
    assert.equal(jahrE(KLEIN, [buchung({ zahlungAlsKleinunternehmer: true })], {}).abgabe.noetig, false);
  }

  // Keine Frage, wenn die Antwort nichts ändert: Geld im selben Jahr, keine deutsche Steuer, Leistung in einem anderen Jahr.
  assert.equal(jahrE(SOLL, [leistung({ zahlungsdatum: "2026-01-20" })]).jahressteuerCent, 190_00);
  assert.deepEqual(zeilen(jahrE(SOLL, [einnahme("ausland", "2026-02-10", vorher)])), { "81/205": "1000" });
  assert.equal(jahrE(SOLL, [leistung({ leistungsdatum: "2027-02-10", zahlungsdatum: "2026-12-20", rechnungsdatum: "2026-12-15" })]).jahressteuerCent, 190_00);
});

test("Kleinunternehmer: Entnahme ohne Angabe zum Kauf fragt, statt Zeile 53 still leer zu lassen", () => {
  const entnahme = { ...kamera({ abgang: { art: "entnahme", datum: "2026-05-31", teilwert: "1000,00", einkaufspreis: "1000,00" } }), kaufAlsKleinunternehmer: undefined };
  bricht(() => jahrE(KLEIN, [entnahme], { abgeben: true, voranmeldungen: NULLMELDUNGEN }), /„kaufAlsKleinunternehmer“ fehlt: Warst du beim Kauf am 10\.03\.2024/);
});

test("Einkauf rund um einen Wechsel: Es zählt der Stand am Tag der Leistung", () => {
  // Leistung 20.12.2025, Rechnung und Zahlung 05.01.2026: 1.000 € × 19 % = 190,00 € Vorsteuer oder keine.
  const spaet = (mehr: Felder = {}): Felder => ausgabe("inland-19", "2025-12-20", { netto: "1000,00", steuer: "190,00", rechnungsdatum: "2026-01-05", zahlungsdatum: "2026-01-05", ...mehr });
  for (const firma of [IST, SOLL]) {
    bricht(() => jahrE(firma, [spaet()]), /Seit wann gilt für dich die normale Besteuerung\?.*hängt 2026 die Vorsteuer.*„b1“.*„umsatzsteuerSeit“/);
    assert.equal(jahrE({ ...firma, umsatzsteuerSeit: "2026-01-01" }, [spaet()]).jahressteuerCent, 0);
    assert.equal(jahrE(firma, [spaet({ kaufAlsKleinunternehmer: true })]).jahressteuerCent, 0);
    assert.equal(jahrE({ ...firma, umsatzsteuerSeit: "immer" }, [spaet()]).jahressteuerCent, -190_00);
  }
  // Die Frage steht mit den anderen in einer Meldung.
  bricht(() => jahrE(SOLL, [spaet()], { voranmeldungen: {} }), /2026-Q1[^]*„umsatzsteuerSeit“|„umsatzsteuerSeit“[^]*2026-Q1/);
  // Umgekehrt ist die Vorsteuer noch abziehbar und eine Gutschrift noch zu melden. Beides rechnet das Programm nicht.
  const jetztKlein = { ...KLEIN, umsatzsteuerSeit: "2026-01-01" };
  bricht(() => jahrE(jetztKlein, [spaet()], {}), /Kauf vor der Kleinunternehmerregelung, Rechnung erst 2026: „b1“.*Diese Jahreserklärung wird nicht unterstützt/);
  bricht(() => jahrE(KLEIN, [spaet({ leistungsdatum: "2026-02-01", netto: "-100,00", steuer: "-19,00", korrektur: true, rechnungBezahlt: true, zahlungsdatum: "2026-02-05", kaufAlsKleinunternehmer: false })], {}), /Gutschrift in 2026.*Diese Jahreserklärung wird nicht unterstützt/);
  assert.equal(jahrE({ ...KLEIN, umsatzsteuerSeit: "immer" }, [spaet()], {}).abgabe.noetig, false);
});

test("Voraus bezahlt, nach dem Wechsel geliefert: Berichtigung ab 1.000 € gehört in die Jahreserklärung", () => {
  const voraus = (netto: string, steuer: string, mehr: Felder = {}): Felder => ausgabe("inland-19", "2026-02-10", { netto, steuer, rechnungsdatum: "2025-12-15", zahlungsdatum: "2025-12-20", ...mehr });
  const neu = { ...SOLL, umsatzsteuerSeit: "2026-01-01" };
  // 5.000 × 19 % = 950 € ≤ 1.000 €: nichts zu berichtigen. 10.000 × 19 % = 1.900 €: Die Voranmeldung rechnet, die Jahreserklärung bricht ab.
  assert.equal(jahrE(neu, [voraus("5000,00", "950,00")]).jahressteuerCent, 0);
  assert.equal(ustva("2026-Q1", neu, [voraus("10000,00", "1900,00")]).vorauszahlungCent, 0);
  bricht(() => jahrE(neu, [voraus("10000,00", "1900,00")]), /1\.900,00 € Vorsteuer zu berichtigen.*mehr als 6\.000,00 €.*sonst in der Jahreserklärung/);
  bricht(() => jahrE({ ...KLEIN, umsatzsteuerSeit: "2026-01-01" }, [voraus("10000,00", "1900,00")], {}), /1\.900,00 € Vorsteuer zu berichtigen/);
  // Ist der Stand offen, kommt ab derselben Grenze die Frage. Ohne Wechsel gehörte die Vorsteuer in das Jahr 2025.
  bricht(() => jahrE(SOLL, [voraus("10000,00", "1900,00")]), /„umsatzsteuerSeit“/);
  assert.equal(jahrE(SOLL, [voraus("5000,00", "950,00")]).jahressteuerCent, 0);
  assert.equal(jahrE({ ...SOLL, umsatzsteuerSeit: "immer" }, [voraus("10000,00", "1900,00")]).jahressteuerCent, 0);
});

test("Ware von vor einem Wechsel: gefragt wird nur, wenn es einen gab, sonst bleibt sie offen stehen", () => {
  // Erfundener Fall: 2025 Ware für 10.000 € + 1.900 € gekauft und bezahlt, 2026 nach dem Wechsel verkauft. Sie steht nicht in der Datei für 2026.
  const { vorsteuerberichtigung: _, ...ohne } = NEIN;
  const software = ausgabe("13b-eu-19", "2026-05-05", { netto: "100,00" });
  const meldung = { voranmeldungen: { "2026-Q2": "19,00" } };
  const gewechselt = { ...KLEIN, umsatzsteuerSeit: "2026-01-01" };
  const hinweis = /^Bitte prüfen: .*Ware, Material oder Leistungen.*höchstens 1\.000,00 €.*Bei Ja gilt dieses Ergebnis nicht/;

  // Kleinunternehmer nach einem Wechsel: Frage, Ja bricht ab, Nein rechnet 100 € × 19 % = 19,00 €.
  bricht(() => jahrE(gewechselt, [software], { ...meldung, trifftZu: ohne }), /„vorsteuerberichtigung“ fehlt.*anders besteuert.*§ 15a UStG.*An-, Teil- und Restzahlungen/);
  bricht(() => jahrE(gewechselt, [software], { ...meldung, trifftZu: { ...ohne, vorsteuerberichtigung: true } }), /„vorsteuerberichtigung“ ist true/);
  const nein = jahrE(gewechselt, [software], meldung);
  assert.deepEqual([nein.jahressteuerCent, hat(nein, hinweis)], [19_00, false]);
  // Auch eine einzelne Buchung verrät den Wechsel.
  const alt = ausgabe("inland-19", "2025-06-10", { netto: "50,00", steuer: "9,50", kaufAlsKleinunternehmer: false });
  bricht(() => jahrE(KLEIN, [software, alt], { ...meldung, trifftZu: ohne }), /„vorsteuerberichtigung“ fehlt/);

  // Nie gewechselt oder im selben Jahr gegründet: weder Frage noch Hinweis. Unbekannt: Die Rechnung läuft, die Frage bleibt offen.
  for (const firma of [{ ...KLEIN, umsatzsteuerSeit: "immer" }, { ...KLEIN, gruendung: "2026-01-01" }]) assert.ok(!hat(jahrE(firma, [software], { ...meldung, trifftZu: ohne }), hinweis));
  const offen = jahrE(KLEIN, [software], { ...meldung, trifftZu: ohne });
  assert.ok(offen.jahressteuerCent === 19_00 && hat(offen, hinweis) && hat(offen, /„umsatzsteuerSeit“: „immer“/) && offen.offen.length === 1);

  // Ist keine Erklärung nötig, bricht die offene Frage nicht ab. Ein Ja bricht auch dort ab.
  const nichts = jahrE(gewechselt, [], { trifftZu: ohne });
  assert.ok(!nichts.abgabe.noetig && hat(nichts, hinweis) && !hat(nichts, /„immer“/) && nichts.offen.length === 1);
  assert.ok(!hat(jahrE(gewechselt, [], {}), hinweis));
  assert.ok(!hat(jahrE({ ...KLEIN, umsatzsteuerSeit: "immer" }, [], { trifftZu: ohne }), hinweis));
  for (const firma of [gewechselt, KLEIN]) bricht(() => jahrE(firma, [], { trifftZu: { vorsteuerberichtigung: true } }), /„vorsteuerberichtigung“ ist true/);

  // Normal besteuert bleibt es bei sieben Fragen, die Frage nennt beide Fälle.
  bricht(() => jahrE(SOLL, VIER, { voranmeldungen: QUARTALE, trifftZu: ohne }), /„vorsteuerberichtigung“ fehlt.*Erstens: .*Kamera.*Zweitens: .*Ware, Material/);
  assert.ok(!hat(jahrE(SOLL, VIER, { voranmeldungen: QUARTALE }), hinweis));
  assert.ok(nein.nichtUnterstuetzt.some((t) => /§ 15a UStG.*Ware, Material/.test(t)));
});

test("Kleine Hinweise: „einkaufspreis“ widerspricht sich nicht, steuerfreie Umsätze fehlen ohne „kennzahlen“ unbemerkt", () => {
  const entnahme = (kaufAlsKleinunternehmer: boolean): Felder => ({ ...kamera({ abgang: { art: "entnahme", datum: "2026-05-31", teilwert: "1000,00", einkaufspreis: "1000,00" } }), kaufAlsKleinunternehmer });
  const text = (b: Felder): string => lies(KLEIN, [b], {}).hinweise.join("\n");
  assert.match(text(entnahme(false)), /„einkaufspreis“ zählt nur für die Jahreserklärung/);
  assert.doesNotMatch(text(entnahme(false)), /nicht gebraucht/);
  assert.match(text(entnahme(true)), /„einkaufspreis“ wird nicht gebraucht/);
  // EU-Leistung über 900 €, nicht gemeldet: Kennzahl 83 stimmt trotzdem.
  const e = jahrE(SOLL, [einnahme("eu-leistung", "2026-02-10", { netto: "900,00", ustIdKunde: "ATU12345678" })]);
  assert.equal(e.restCent, 0);
  assert.match(e.erklaerung.join(" "), /vergessenen Umsatz ohne deutsche Steuer/);
});
