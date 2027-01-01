import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { type Dokumentblock, type Einreichung, OFFENLEGUNG_AUSSCHLUESSE, OFFENLEGUNG_NICHT_UNTERSTUETZT, SteuernFehler, alsRtf, bereiteOffenlegungVor } from "../src/index.ts";
import { sichtbareZeichen } from "../src/offenlegung/dokument.ts";

// Testdaten werden frei verändert, auch zu ungültigen Dateien.
type Datei = any;

const wurzel = resolve(import.meta.dirname, "../../..");
const json = (name: string): Datei => JSON.parse(readFileSync(join(wurzel, "beispiel", name), "utf8"));
const HEUTE = "2027-06-30";

const laden = (aendern: (d: Datei) => void = () => {}, abschluss: (a: Datei) => void = () => {}, heute = HEUTE): Einreichung => {
  const [d, a] = [json("offenlegung-gmbh-2026.json"), json("gmbh-abschluss-2026.json")];
  aendern(d);
  abschluss(a);
  return bereiteOffenlegungVor(JSON.stringify(d), [JSON.stringify(json("gmbh-2026.json")), JSON.stringify(a)], heute);
};
const holding = (aendern: (d: Datei) => void = () => {}, abschluss: (h: Datei) => void = () => {}, heute = HEUTE): Einreichung => {
  const [d, h] = [json("offenlegung-holding-2026.json"), json("holding-2026.json")];
  aendern(d);
  abschluss(h);
  return bereiteOffenlegungVor(JSON.stringify(d), [JSON.stringify(h)], heute);
};
/** Holding nur mit Bankguthaben, ohne Vorgänge */
const leereHolding = (jahr: number, aendern: (h: Datei, d: Datei) => void, heute: string): Einreichung => {
  const [d, h] = [json("offenlegung-holding-2026.json"), json("holding-2026.json")];
  for (const teil of [d, h]) teil.jahr = jahr;
  const null2 = { jahr: "0,00", vorjahr: "0,00" };
  Object.assign(d, { forderungenUeberEinJahr: null2, schuldenUeberEinJahr: null2, forderungenGegenGesellschafter: null2, schuldenGegenueberGesellschaftern: null2, kredite: [] });
  delete d.beschluss;
  delete h.annahmen;
  delete h.ebilanz;
  h.vorjahr = { ...h.vorjahr, salden: { "1500": "100000,00", "2000": "25000,00", "2010": "75000,00" }, verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", einlagekonto: "75000,00", feststellung: `${jahr}-06-15` };
  Object.assign(h, { beteiligungen: [], darlehen: [], vorgaenge: [], jahresende: { bank: "100000,00", rueckstellungAbschluss: "0,00", wertminderungen: [] } });
  aendern(h, d);
  return bereiteOffenlegungVor(JSON.stringify(d), [JSON.stringify(h)], heute);
};
const bricht = (f: () => unknown, meldung: RegExp): void => { assert.throws(f, (e) => e instanceof SteuernFehler && meldung.test(e.meldungen.join("\n"))); };
const fertig = (d: Datei): void => { Object.assign(d, { festgestelltAm: "2027-05-14", unterzeichnetAm: "2027-05-10" }); };

/** Alle Zeilen der beiden Bilanztabellen als Text */
const bilanz = (e: Einreichung): string[] => e.dokument.flatMap((b) => (b.art === "tabelle" && b.betraege ? b.zeilen.map((z) => z.zellen.join("|")) : []));
const saetze = (e: Einreichung): string => e.dokument.flatMap((b) => (b.art === "tabelle" ? [] : [b.text])).join("\n");

test("Kleinstgesellschaft: nur Buchstaben, mit Vorjahr und Restlaufzeiten (§ 266 Abs. 1 Satz 4, § 265 Abs. 2, § 268 Abs. 5 HGB)", () => {
  const e = laden();
  // Aktiva: 9.000 + 5.950 + 40.465 = 55.415. Vorjahr: 8.000 + 2.380 + 30.000 = 40.380
  // Eigenkapital: 25.000 + 8.070 + 10.919,15. Rückstellungen: 4.317,85 + 1.600. Schulden: 4.000 + 2.000 + 2.058, Vorjahr 1.190 + 6.000 + 190
  assert.deepEqual(bilanz(e), [
    "Aktiva|31.12.2026 EUR|31.12.2025 EUR",
    "A. Anlagevermögen|3.150,00|2.400,00", "B. Umlaufvermögen|55.415,00|40.380,00", "C. Rechnungsabgrenzungsposten|300,00|300,00", "Bilanzsumme|58.865,00|43.080,00",
    "Passiva|31.12.2026 EUR|31.12.2025 EUR",
    "A. Eigenkapital|43.989,15|33.070,00", "B. Rückstellungen|5.917,85|2.630,00", "C. Verbindlichkeiten|8.058,00|7.380,00",
    "davon mit einer Restlaufzeit bis zu einem Jahr|6.058,00|3.380,00", "davon mit einer Restlaufzeit von mehr als einem Jahr|2.000,00|4.000,00",
    "D. Rechnungsabgrenzungsposten|900,00|0,00", "Bilanzsumme|58.865,00|43.080,00",
  ]);
  assert.deepEqual([e.umfang, e.groessenklasse, e.kosten.gebuehrCent], ["bilanz", "kleinst", 1850]);
  assert.match(saetze(e), /Angaben unter der Bilanz\nHaftungsverhältnisse nach § 251 HGB bestehen nicht\.\nVorschüsse und Kredite/);
  assert.doesNotMatch(saetze(e), /^Anhang/m);
  // Die Gebühr hängt an der Größe, nicht am Weg (Nr. 1420 KV JVKostG).
  const offen = laden((d) => { d.weg = "veroeffentlichen"; });
  assert.deepEqual([offen.umfang, offen.kosten.gebuehrCent], ["bilanz", 1850]);
});

test("Reine Holding: römische Zahlen und Anhang, Hinterlegen bricht ab", () => {
  const e = holding();
  const b = bilanz(e);
  // Finanzanlagen: 176.000 + 40.000. Vorjahr: 30.000 + 48.000 + 40.000 + 25.000 + 20.000 + 15.000 + 50.000
  assert.ok(b.includes("III. Finanzanlagen|216.000,00|228.000,00"));
  assert.ok(b.includes("IV. Verlustvortrag|-14.500,00|-6.000,00"));
  assert.ok(b.includes("V. Jahresüberschuss/Jahresfehlbetrag|80.528,37|-8.500,00"));
  // 40.000 + 595 = 40.595, davon 30.000 über ein Jahr
  assert.ok(b.includes("davon mit einer Restlaufzeit bis zu einem Jahr|10.595,00|20.000,00"));
  assert.ok(b.includes("davon gegenüber Gesellschaftern|40.000,00|60.000,00"));
  assert.deepEqual([e.umfang, e.kosten.gebuehrCent], ["bilanz-und-anhang", 2500]);
  for (const satz of [/^Anhang zum 31\.12\.2026$/m, /Finanzanlagen sind zu Anschaffungskosten/, /mehr als 5 Jahren bestehen nicht/, /Arbeitnehmer im Geschäftsjahr: 0/, /an die Geschäftsführung: 12\.300,00 €\. Zinssatz: 5 % im Jahr/]) assert.match(saetze(e), satz);
  assert.doesNotMatch(saetze(e), /Vorräte|Sachanlagen/);
  bricht(() => holding((d) => { d.weg = "hinterlegen"; }), /Hinterlegen ist nicht erlaubt.*§ 267a Abs\. 3 Nr\. 3/);
  bricht(() => holding((d) => { delete d.anhang; }), /„anhang“ fehlt/);
});

test("Nicht eindeutige Größe: nur Veröffentlichen mit Anhang, nie Hinterlegen", () => {
  const unklar = (h: Datei): void => { h.zweck.tatsaechlich = "mit-eingriff"; };
  const e = holding(undefined, unklar);
  assert.deepEqual([e.groessenklasse, e.umfang, e.kosten.gebuehrCent], ["nicht-eindeutig", "bilanz-und-anhang", 2500]);
  assert.match(e.hinweise.join("\n"), /nicht eindeutig/);
  bricht(() => holding((d) => { d.weg = "hinterlegen"; }, unklar), /steht nicht fest/);
});

test("UG mit gesetzlicher Rücklage: Bilanzgewinn in beiden Jahren, mit Vortrag (§ 268 Abs. 1 HGB)", () => {
  const ug = (h: Datei): void => {
    h.gesellschaft.rechtsform = "ug";
    Object.assign(h.vorjahr.salden, { "2000": "5000,00", "2010": "220000,00" });
    h.vorjahr.stammkapitalLautVertrag = "5000,00";
  };
  const mitFirma = (d: Datei): void => { d.firma = "Muster Kranichsee UG (haftungsbeschränkt)"; d.beschluss.gesellschafter[0].anteil = "5000,00"; };
  const e = holding(mitFirma, ug);
  const b = bilanz(e);
  // (80.528,37 − 14.500) / 4 = 16.507,0925, aufgerundet 16.507,10. Bilanzgewinn: 66.028,37 − 16.507,10 = 49.521,27. Vorjahr: −6.000 − 8.500
  assert.ok(b.includes("III. Gewinnrücklagen|16.507,10|0,00"), b.join("\n"));
  assert.ok(b.includes("IV. Bilanzgewinn/Bilanzverlust|49.521,27|-14.500,00"));
  assert.ok(b.includes("davon Gewinnvortrag oder Verlustvortrag|-14.500,00|-6.000,00"));
  // Davon 20.000 ausgeschüttet
  assert.equal(e.ergebnisverwendung?.neuerVortragCent, 2_952_127);
  assert.match(e.protokoll ?? "", /Gesetzliche Rücklage nach § 5a Abs\. 3 GmbHG: -16\.507,10 €/);
  // Auszahlung erst im übernächsten Jahr: Ein Verlust dazwischen wäre nicht zu sehen
  bricht(() => holding((d) => { mitFirma(d); d.beschluss.auszahlungAm = "2028-01-10"; }, ug), /Ein Verlust in der Zwischenzeit/);
  bricht(() => holding((d) => { mitFirma(d); d.firma = "Muster Kranichsee GmbH"; }, ug), /UG \(haftungsbeschränkt\)/);
});

test("Frist: ein Jahr nach dem Stichtag, es zählt der Tag der Übermittlung (§ 325 Abs. 1a und 4 HGB)", () => {
  const am = (tag: string) => laden((d) => { fertig(d); d.uebermitteltAm = tag; }, undefined, "2028-02-01").frist.stand;
  assert.equal(am("2027-12-31"), "eingehalten");
  assert.equal(am("2028-01-01"), "zu-spaet");
  assert.match(laden(undefined, undefined, "2027-12-30").frist.text, /31\.12\.2027, noch ein Tag/);
  assert.match(laden(undefined, undefined, "2027-12-31").frist.text, /also heute/);
  const danach = laden(undefined, undefined, "2028-01-03");
  assert.equal(danach.frist.stand, "abgelaufen");
  assert.match(danach.frist.text, /2\.500,00 € bis 25\.000,00 €.*6 Wochen/);
});

test("Frist am Wochenende: nicht verschoben, mit Warnung", () => {
  const e = leereHolding(2027, () => {}, "2028-12-20");
  // Der 31.12.2028 ist ein Sonntag.
  assert.equal(e.frist.tag, "2028-12-31");
  assert.match(e.frist.text, /ein Sonntag\. Dass sich die Frist dann verschiebt, ist nicht belegt/);
  assert.equal(e.protokoll, null);
});

test("Feststellung: bis 30.11., vorher gibt es nichts Fertiges", () => {
  const offen = laden();
  assert.equal(offen.feststellungBis, "2027-11-30");
  assert.equal(offen.fehltNoch.length, 2);
  assert.match(saetze(offen), /am \[TT\.MM\.JJJJ\] festgestellt/);
  assert.doesNotMatch(offen.hinweise.join("\n"), /Holt das gleich nach/);
  assert.doesNotMatch(laden(undefined, undefined, "2027-11-30").hinweise.join("\n"), /Holt das gleich nach/);
  assert.match(laden(undefined, undefined, "2027-12-01").hinweise.join("\n"), /Holt das gleich nach/);
  const e = laden(fertig);
  assert.deepEqual(e.fehltNoch, []);
  assert.match(saetze(e), /am 14\.05\.2027 festgestellt\.\nUnterzeichnet am 10\.05\.2027 von der Geschäftsführung: Runa Glimmer\./);
  assert.match(laden((d) => { fertig(d); d.festgestelltAm = "2027-12-01"; }, undefined, "2027-12-05").hinweise.join("\n"), /Festgestellt wurde erst am 01\.12\.2027/);
});

test("Tage müssen zusammenpassen", () => {
  bricht(() => laden((d) => { d.festgestelltAm = "2027-07-01"; }), /in der Zukunft/);
  bricht(() => laden((d) => { d.unterzeichnetAm = "2026-12-31"; }), /nicht nach dem 31\.12\.2026/);
  bricht(() => laden((d) => { d.uebermitteltAm = "2027-06-01"; }), /erst der festgestellte und unterschriebene/);
  bricht(() => laden((d) => { fertig(d); d.uebermitteltAm = "2027-05-13"; }), /liegt vor „festgestelltAm“/);
  bricht(() => laden((d) => { fertig(d); Object.assign(d, { uebermitteltAm: "2027-05-15", unterzeichnetAm: "2027-05-16" }); }), /liegt vor „unterzeichnetAm“/);
  bricht(() => laden((d) => { delete d.festgestelltAm; }), /„festgestelltAm“ fehlt/);
  bricht(() => laden(undefined, undefined, "2026-12-31"), /noch nicht vorbei/);
});

test("Widersprüche zum Abschluss brechen ab", () => {
  bricht(() => laden((d) => { d.sitz = "Hamburg"; }), /Sitz/);
  bricht(() => laden((d) => { d.jahr = 2025; }), /für 2025, der Abschluss für 2026/);
  bricht(() => laden((d) => { d.schuldenUeberEinJahr.jahr = "8058,01"; }), /höher als der Posten „Verbindlichkeiten“/);
  assert.ok(bilanz(laden((d) => { d.schuldenUeberEinJahr.jahr = "8058,00"; })).includes("davon mit einer Restlaufzeit bis zu einem Jahr|0,00|3.380,00"));
  bricht(() => laden((d) => { d.anhang = json("offenlegung-holding-2026.json").anhang; }), /nicht nötig/);
  bricht(() => holding((d) => { d.schuldenGegenueberGesellschaftern.jahr = "39999,99"; }), /zu niedrig/);
  bricht(() => holding((d) => { d.kredite = []; }), /Kim Muster führt die Geschäfte und schuldet/);
  assert.doesNotThrow(() => holding((d) => { d.kredite = []; d.geschaeftsfuehrung = ["Lou Beispiel"]; }));
  bricht(() => holding((d) => { d.anhang.schuldenUeberFuenfJahre = "30000,01"; }), /höher als „schuldenUeberEinJahr“/);
  bricht(() => holding((d) => { d.anhang.gesicherteSchulden = [{ betrag: "40595,01", sicherheit: "Pfand" }]; }), /höher als alle Verbindlichkeiten/);
  bricht(() => bereiteOffenlegungVor(JSON.stringify(json("offenlegung-gmbh-2026.json")), [JSON.stringify(json("gmbh-2026.json"))], HEUTE), /Buchungsdatei und Abschlussdatei/);
  bricht(() => laden((d) => { d.registernummer = "12345"; }), /HRB 12345/);
  bricht(() => laden((d) => { d.unbekannt = 1; }), /gibt es hier nicht/);
});

test("Jede Ausschlussfrage braucht eine Antwort, true bricht ab", () => {
  for (const frage of Object.keys(OFFENLEGUNG_AUSSCHLUESSE)) {
    bricht(() => laden((d) => { d.ausschluss[frage] = true; }), /Nicht unterstützt/);
    bricht(() => laden((d) => { delete d.ausschluss[frage]; }), new RegExp(`„${frage}“ fehlt`));
  }
});

test("Haftungen und Kredite stehen mit allen Pflichtangaben da (§ 268 Abs. 7, § 285 Nr. 9 Buchst. c HGB)", () => {
  const e = laden((d) => {
    d.haftungen = [{ art: "buergschaft", betrag: "7000,00", sicherheit: null, gegenueberVerbundenen: true, altersversorgung: false, fuerOrgane: false }];
    d.kredite = [{ an: "beirat", betrag: "500,00", zinssatz: "keine Zinsen", bedingungen: "fällig am 30.06.2027", zurueckgezahlt: "100,00", erlassen: "0,00" }];
  });
  assert.match(saetze(e), /Bürgschaften.*: 7\.000,00 €\. Sicherheiten sind dafür nicht gegeben\. Die Verpflichtung besteht gegenüber verbundenen/);
  assert.match(saetze(e), /an den Beirat: 500,00 €\. Zinssatz: keine Zinsen.*zurückgezahlt: 100,00 €/);
  assert.doesNotMatch(saetze(e), /bestehen nicht/);
});

test("Beschluss: Verteilung nach Anteilen, Grenze der Ausschüttung (§ 29 GmbHG)", () => {
  const mit = (betrag: string) => laden((d) => { Object.assign(d.beschluss, { ausschuettung: betrag, auszahlungAm: "2027-07-15" }); });
  // Verfügbar: 10.919,15 + 8.070 = 18.989,15. Von 10.000 bekommen 15.000/25.000 und 10.000/25.000
  const e = mit("10000,00");
  assert.deepEqual(e.ergebnisverwendung?.verteilung, [{ name: "Runa Glimmer", betragCent: 600_000 }, { name: "Tilo Docht", betragCent: 400_000 }]);
  assert.equal(e.ergebnisverwendung?.neuerVortragCent, 898_915);
  assert.match(e.protokoll ?? "", /Runa Glimmer: Anteil 15\.000,00 €, 15\.000 Stimmen/);
  assert.equal(e.protokoll?.match(/Ja-Stimmen/g)?.length, 2);
  assert.equal(mit("18989,15").ergebnisverwendung?.neuerVortragCent, 0);
  bricht(() => mit("18989,16"), /höchstens 18\.989,15 €/);
  // Seit dem Jahresende schon 8.000 ausgeschüttet: 18.989,15 − 8.000 = 10.989,15
  const frueher = (betrag: string) => laden((d) => { Object.assign(d.beschluss, { ausschuettung: betrag, auszahlungAm: "2027-07-15", fruehereAusschuettungen: "8000,00" }); });
  assert.equal(frueher("10000,00").ergebnisverwendung?.neuerVortragCent, 98_915);
  assert.match(frueher("10000,00").protokoll ?? "", /Seit dem 31\.12\.2026 schon ausgeschüttet: -8\.000,00 €/);
  bricht(() => frueher("10989,20"), /höchstens 10\.989,15 €/);
  bricht(() => laden((d) => { delete d.beschluss.fruehereAusschuettungen; }), /fruehereAusschuettungen/);
  bricht(() => mit("0,01"), /nicht auf den Cent/);
  bricht(() => laden((d) => { d.beschluss.gesellschafter.pop(); }), /ergeben 15\.000,00 €, das Stammkapital ist 25\.000,00 €/);
  bricht(() => laden((d) => { d.beschluss.alleAnwesend = false; }), /§ 51 GmbHG/);
  bricht(() => laden((d) => { d.beschluss.besondereRegeln = true; }), /passt die Vorlage nicht/);
  bricht(() => laden((d) => { d.beschluss.ausschuettung = "100,00"; }), /„auszahlungAm“ fehlt/);
  bricht(() => laden((d) => { fertig(d); Object.assign(d.beschluss, { ausschuettung: "100,00", auszahlungAm: "2027-05-13" }); }), /Vorabausschüttungen/);
  bricht(() => holding((d) => { d.beschluss.gesellschafter[0].name = "Lou Beispiel"; }), /einzige Gesellschafter/);
  const allein = holding().protokoll ?? "";
  assert.match(allein, /Der alleinige Gesellschafter hält alle Geschäftsanteile/);
  assert.doesNotMatch(allein, /Ja-Stimmen|[Ee]ntlast/);
});

test("Umwandlung: 1,75 Cent je sichtbares Zeichen, ohne Leerzeichen", () => {
  const bloecke: Dokumentblock[] = [{ art: "absatz", text: "Ä b\u00a0c" }, { art: "tabelle", betraege: true, zeilen: [{ zellen: ["A 1", "2,00"], fett: false }] }];
  assert.equal(sichtbareZeichen(bloecke), 9);
  const { kosten } = laden(fertig);
  assert.equal(kosten.umwandlungOhneUmsatzsteuerCent, Math.round(kosten.zeichen * 1.75));
});

test("RTF: echte Tabellen, Umlaute und Sonderzeichen sicher, nichts Verbotenes", () => {
  const rtf = alsRtf(laden((d) => { fertig(d); d.geschaeftsfuehrung = ["Zoë {\\field Łuka}\n\u{1F4A1}"]; }).dokument);
  assert.equal(rtf.match(/\\trowd/g)?.length, 5 + 5 + 8);
  assert.match(rtf, /Zo\\u235\? \\\{\\\\field \\u321\?uka\\\} \\u-10179\?\\u-9055\?/);
  assert.ok([...rtf].every((z) => z.charCodeAt(0) < 128));
  assert.doesNotMatch(rtf, /\\(header|footer|object|pict|shp|v |cols|clmgf|trhdr)/);
  // Jede Klammer geht wieder zu.
  const klammern = rtf.replace(/\\[\\{}]/g, "");
  assert.equal(klammern.match(/\{/g)?.length, klammern.match(/\}/g)?.length);
});

test("Firma: jede übliche Abkürzung gilt, auch der alte Name einer UG (§ 4, § 5a Abs. 5 GmbHG)", () => {
  const mit = (firma: string) => () => laden((d) => { d.firma = firma; });
  for (const firma of ["Glimmer Verwaltungsgesellschaft mbH", "Glimmer Gesellschaft mbH", "Glimmer G.m.b.H.", "Glimmer G. m. b. H.", "GLIMMER GMBH", "Glimmer Ges.m.b.H.", "Glimmer-GmbH", "Glimmer Beteiligungsgesellschaft mit beschränkter Haftung", "Glimmer UG (haftungsbeschränkt)", "Glimmer UG (haftungsbeschra\u0308nkt)"]) {
    assert.ok(saetze(laden((d) => { d.firma = firma; })) !== "", firma);
  }
  for (const firma of ["Glimmer", "Glimmer AG", "Glimmer UG", "Glimmer Lambhaus"]) bricht(mit(firma), /genau so lauten wie im Handelsregister/);
  // Unter 25.000 € bleibt der Zusatz der UG Pflicht, ab 25.000 € nicht.
  const ug = (stamm: string, ruecklage: string, firma: string) => leereHolding(2026, (h, d) => {
    h.gesellschaft.rechtsform = "ug";
    Object.assign(h.vorjahr.salden, { "2000": stamm, "2010": ruecklage });
    h.vorjahr.stammkapitalLautVertrag = stamm;
    d.firma = firma;
  }, HEUTE);
  bricht(() => ug("24999,00", "75001,00", "Kranichsee GmbH"), /§ 5a Abs\. 1/);
  assert.doesNotThrow(() => ug("24999,00", "75001,00", "Kranichsee UG (haftungsbeschränkt)"));
  assert.doesNotThrow(() => ug("25000,00", "75000,00", "Kranichsee GmbH"));
  assert.doesNotThrow(() => ug("25000,00", "75000,00", "Kranichsee UG (haftungsbeschränkt)"));
});

test("Kleinstgesellschaft: Forderungen zählen gegen B.II, nicht gegen das ganze Umlaufvermögen", () => {
  // B.II: 5.950,00, Vorjahr 2.380,00. Umlaufvermögen: 55.415,00 und 40.380,00
  for (const feld of ["forderungenGegenGesellschafter", "forderungenUeberEinJahr"]) {
    assert.ok(bilanz(laden((d) => { d[feld] = { jahr: "5950,00", vorjahr: "2380,00" }; })).some((z) => /^davon Forderungen .*\|5\.950,00\|2\.380,00$/.test(z)));
    bricht(() => laden((d) => { d[feld] = { jahr: "5950,01", vorjahr: "0,00" }; }), /höher als der Posten „Forderungen und sonstige Vermögensgegenstände“/);
    bricht(() => laden((d) => { d[feld] = { jahr: "0,00", vorjahr: "2380,01" }; }), /höher als der Posten „Forderungen und sonstige Vermögensgegenstände“/);
  }
});

test("Anhang: Gesamtbetrag der sonstigen Verpflichtungen, zwei Teile gesondert (§ 285 Nr. 3a HGB)", () => {
  const mit = (...v: [string, string, boolean, boolean][]) => saetze(holding((d) => { d.anhang.verpflichtungen = v.map(([was, betrag, gegenueberVerbundenen, altersversorgung]) => ({ was, betrag, gegenueberVerbundenen, altersversorgung })); }));
  const einfach = mit(["Miete", "10000,00", false, false], ["Leasing", "5000,00", false, false]);
  assert.match(einfach, /Gesamtbetrag der sonstigen finanziellen Verpflichtungen, die nicht in der Bilanz stehen: 15\.000,00 €\.\nIm Einzelnen: Miete, 10\.000,00 €; Leasing, 5\.000,00 €\./);
  // Zusammen 18.000, Altersversorgung 1.000 + 2.000, verbundene Unternehmen 5.000 + 2.000
  const alles = mit(["Miete", "10000,00", false, false], ["Einlage", "5000,00", true, false], ["Zusage", "1000,00", false, true], ["Zusage im Verbund", "2000,00", true, true]);
  assert.match(alles, /stehen: 18\.000,00 €\.\nDavon für die Altersversorgung: 3\.000,00 €\.\nDavon gegenüber verbundenen oder assoziierten Unternehmen: 7\.000,00 €\./);
  assert.doesNotMatch(mit(), /Gesamtbetrag/);
});

test("UG-Holding mit Verlust nach einem Gewinnjahr bricht ab, und der Umfang nennt es", () => {
  const ug = (salden: Datei) => leereHolding(2026, (h, d) => {
    h.gesellschaft.rechtsform = "ug";
    h.vorjahr.salden = { "1500": "100000,00", "2000": "5000,00", ...salden };
    h.vorjahr.stammkapitalLautVertrag = "5000,00";
    h.jahresende.rueckstellungAbschluss = "500,00";
    d.firma = "Kranichsee UG (haftungsbeschränkt)";
  }, HEUTE);
  bricht(() => ug({ "2010": "91000,00", "2015": "1000,00", "2030": "3000,00" }), /gesetzliche Rücklage gegangen.*nicht unterstützt/);
  assert.ok(bilanz(ug({ "2010": "95000,00" })).some((z) => z.startsWith("V. Jahresfehlbetrag|-500,00")));
  assert.ok(OFFENLEGUNG_NICHT_UNTERSTUETZT.some((t) => /UG-Holding mit Verlust nach einem Gewinnjahr/.test(t)));
});

test("Zu spät: herabgesetztes Ordnungsgeld und Vorbehalt am Wochenende (§ 335 Abs. 4 Satz 2 HGB)", () => {
  assert.match(laden(undefined, undefined, "2028-01-03").frist.text, /sinkt das Ordnungsgeld auf 500,00 €/);
  assert.match(laden((d) => { d.weg = "veroeffentlichen"; }, undefined, "2028-01-03").frist.text, /auf 1\.000,00 €/);
  assert.match(holding(undefined, undefined, "2028-01-03").frist.text, /auf 1\.000,00 €/);
  // 31.12.2028 Sonntag, 01.01.2029 Neujahr, erster Werktag also Dienstag, der 02.01.2029
  const am = (tag: string) => leereHolding(2027, (_h, d) => { Object.assign(d, { festgestelltAm: "2028-05-14", unterzeichnetAm: "2028-05-10", uebermitteltAm: tag }); }, "2029-02-01").frist;
  assert.match(am("2029-01-02").text, /war ein Sonntag\. Ob sich die Frist dann auf den 02\.01\.2029 verschiebt, ist nicht belegt/);
  assert.equal(am("2029-01-02").stand, "zu-spaet");
  assert.doesNotMatch(am("2029-01-03").text, /nicht belegt/);
  assert.match(leereHolding(2027, () => {}, "2029-01-02").frist.text, /war ein Sonntag/);
  // Der 31.12.2027 ist ein Freitag.
  assert.doesNotMatch(laden(undefined, undefined, "2028-01-03").frist.text, /nicht belegt/);
});

test("Veröffentlichen ist endgültig, Vollmachten nur bei Vertretung", () => {
  assert.match(laden((d) => { d.weg = "veroeffentlichen"; }).hinweise.join("\n"), /nicht mehr in eine Hinterlegung ändern/);
  assert.doesNotMatch(laden().hinweise.join("\n") + holding().hinweise.join("\n"), /in eine Hinterlegung ändern/);
  assert.doesNotMatch(laden().protokoll ?? "", /Vollmacht/);
  assert.match(laden((d) => { d.beschluss.gesellschafter[1].vertretenDurch = "Lou Beispiel"; }).protokoll ?? "", /Vollmachten liegen in Textform vor/);
});

test("Holding mit Depot: Wertpapiere im Umlaufvermögen und Bewertung im Anhang", () => {
  const [d, h] = [json("offenlegung-holding-2026.json"), json("holding-depot-2026.json")];
  const null2 = { jahr: "0,00", vorjahr: "0,00" };
  Object.assign(d, { firma: h.gesellschaft.name, forderungenUeberEinJahr: null2, schuldenUeberEinJahr: null2, forderungenGegenGesellschafter: null2, schuldenGegenueberGesellschaftern: null2, kredite: [] });
  delete d.beschluss;
  Object.assign(h.zweck, { lautVertrag: "nur-beteiligungen", tatsaechlich: "nur-beteiligungen" });
  const e = bereiteOffenlegungVor(JSON.stringify(d), [JSON.stringify(h)], HEUTE);
  const b = bilanz(e);
  // Vorjahr: 10.000 + 70.000 Anlagevermögen, 70.000 Bank
  for (const zeile of ["III. Finanzanlagen|55.000,00|80.000,00", "III. Wertpapiere|18.905,00|0,00", "Bilanzsumme|156.055,51|150.000,00"]) assert.ok(b.includes(zeile), `${zeile}\n${b.join("\n")}`);
  assert.match(saetze(e), /im Umlaufvermögen: durchschnittliche Anschaffungskosten oder der niedrigere Kurswert am 31\.12\.\n/);
  assert.match(saetze(e), /sonstige Vermögensgegenstände ohne Kryptowerte und Guthaben sind zum Nennwert bewertet/);
});
