import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import {
  type Gmbhabschluss, type Holdingabschluss, berechneGmbh, berechneHolding, bereiteOffenlegungVor, erstelleEBilanz, erstelleGmbhEBilanz, leseAbschlussangaben, leseBuchhaltung, leseHolding,
} from "../src/index.ts";
import { angaben, rechne as rechneGmbh } from "./gmbh-hilfe.ts";
import { bricht, werte } from "./hilfe.ts";

// Testdaten werden frei verändert, auch zu ungültigen Dateien.
type Datei = any;
const json = (name: string): Datei => JSON.parse(readFileSync(join(resolve(import.meta.dirname, "../../.."), "beispiel", name), "utf8"));
const salden = (a: Gmbhabschluss): Datei => a.folgejahr.vorjahr.salden;
const posten = (p: { posten: string; betragCent: number }[]) => Object.fromEntries(p.map((x) => [x.posten, x.betragCent]));
const HALB = [{ datum: "2026-04-20", betrag: "12500,00" }];

/** Gründungsbeispiel, aber nur 12.500 von 25.000 € gezahlt. Bank 41.650 − 12.500 = 29.150 */
function erstes(gruendung: Datei = {}, bank = "29150,00", aendern: (b: Datei) => void = () => {}): Gmbhabschluss {
  const [b, a] = [json("gmbh-gruendung-2026.json"), json("gmbh-gruendung-abschluss-2026.json")];
  Object.assign(a.gruendung, { einzahlungen: HALB, eingefordert: "12500,00", ...gruendung });
  a.geldkonten[0].jahresende = bank;
  aendern(b);
  return berechneGmbh(leseBuchhaltung(JSON.stringify(b)).buchhaltung, leseAbschlussangaben(JSON.stringify(a)));
}

/** 2027: Kunde zahlt 5.950, Umsatzsteuer 4.750 geht ab. Ohne Einzahlung 29.150 + 1.200 = 30.350 auf der Bank */
function zweites(einlagen: Datei, bank = "30350,00", vorjahr: Gmbhabschluss = erstes(), anders: Datei = {}): { b: string; a: string } {
  const [b, a] = [json("gmbh-gruendung-2026.json"), json("gmbh-gruendung-abschluss-2026.json")];
  const von = (id: string): Datei => b.buchungen.find((x: Datei) => x.id === id);
  const v = vorjahr.folgejahr.vorjahr as Datei;
  return {
    b: JSON.stringify({
      format: "steuern-buchungen/1", jahr: 2027, firma: { ...b.firma, voranmeldung: "monat" },
      buchungen: [von("g01"), { ...von("e02"), zahlungsdatum: "2027-01-10" }, { id: "u1", art: "umsatzsteuer", text: "Umsatzsteuer 4. Quartal 2026", richtung: "gezahlt", betrag: "4750,00", zahlungsdatum: "2027-01-11", fuer: "2026-Q4" }],
    }),
    a: JSON.stringify({
      ...a, jahr: 2027, gruendung: undefined, einlagen, vorjahr: { ...v, salden: { ...v.salden, ...anders }, steuernErledigt: false },
      geldkonten: [{ name: "Geschäftskonto", jahresende: bank, art: "bank" }],
      rueckstellungen: [{ name: "Jahresabschluss", art: "uebrige", vorjahr: "1500,00", verbraucht: "0,00", aufgeloest: "0,00", jahresende: "1500,00" }],
      ebilanz: { steuernummer: "9999012345678", strasse: "Weg", hausnummer: "1", plz: "10115", ort: "Berlin", geschaeftstaetigkeit: "Beratung", vorjahrBeginn: "2026-04-10" },
    }),
  };
}
const rechne = ({ b, a }: { b: string; a: string }): Gmbhabschluss => berechneGmbh(leseBuchhaltung(b).buchhaltung, leseAbschlussangaben(a));
const NICHTS = { eingefordert: "0,00", einzahlungen: [] };
/** Der Rest wird eingefordert, 5.000 kommen an, 7.500 fehlen noch. Bank 30.350 + 5.000 */
const TEIL = { eingefordert: "12500,00", einzahlungen: [{ datum: "2027-03-15", betrag: "5000,00" }] };

test("Gründungsjahr: 12.500 von 25.000 € gezahlt, der Rest ist nicht eingefordert (§ 272 Abs. 1 Satz 2 HGB)", () => {
  const a = erstes();
  // Gewinn und Steuern wie im Beispiel mit voller Einzahlung
  assert.deepEqual([a.ergebnisVorSteuernCent, a.jahresergebnisCent, a.gewerbesteuer.gewerbesteuer], [1770000, 1208638, 281260]);
  // 48.950 − 12.500
  assert.equal(a.bilanz.summeCent, 3645000);
  assert.deepEqual(a.bilanz.passiva[0], { posten: "A.I", text: "Eingefordertes Kapital", betragCent: 1250000 });
  assert.deepEqual([a.bilanz.gezeichnetesKapitalCent, a.bilanz.nichtEingefordertCent], [2500000, 1250000]);
  assert.equal(salden(a)["2000"], "25000,00");
  assert.equal(salden(a)["2005"], "-12500,00");
  assert.ok(a.hinweise.some((h) => h.startsWith("Vom Stammkapital sind am 31.12. 12.500,00 € offen.")));
});

test("Gründungsjahr: eingefordert und nicht gezahlt steht als Forderung da (§ 272 Abs. 1 Satz 3 HGB)", () => {
  const a = erstes({ eingefordert: "25000,00" });
  // Laptop 1.350 + Kunde 5.950 + Gesellschafter 12.500 + Bank 29.150
  assert.equal(a.bilanz.summeCent, 4895000);
  assert.equal(posten(a.bilanz.aktiva)["B.II.5"], 1250000);
  assert.deepEqual([a.bilanz.passiva[0]?.text, a.bilanz.passiva[0]?.betragCent, a.bilanz.nichtEingefordertCent], ["Gezeichnetes Kapital", 2500000, 0]);
  // Beides zugleich: 20.000 eingefordert, 12.500 da
  const b = erstes({ eingefordert: "20000,00" });
  assert.deepEqual([posten(b.bilanz.aktiva)["B.II.5"], b.bilanz.passiva[0]?.betragCent, b.bilanz.summeCent], [750000, 2000000, 4395000]);
});

test("Gründungsjahr: Grenzen und Abbrüche", () => {
  bricht(() => erstes({ eingefordert: undefined }), /bei einer GmbH erlaubt.*„eingefordert“/);
  bricht(() => erstes({ eingefordert: "12499,99", sofortFaellig: "12499,99" }), /eingefordert nur 12\.499,99/);
  bricht(() => erstes({ eingefordert: "25000,01" }), /höher als „stammkapital“/);
  bricht(() => erstes({ sofortFaellig: "15000,00" }), /niedriger als „sofortFaellig“/);
  bricht(() => erstes({ aufgeld: "1000,00", sofortFaellig: "26000,00", eingefordert: "26000,00" }), /zusammen mit Aufgeld/);
  // Ein Viertel von 60.000 = 15.000
  bricht(() => erstes({ stammkapital: "60000,00", sofortFaellig: "14999,99", eingefordert: "14999,99" }), /mindestens 15\.000,00/);
  // Notar im Dezember, Zahlung erst im Januar: nichts da, 12.500 eingefordert. Hier mit Eintragung 2027.
  const a = erstes({ eintragung: "2027-01-12", einzahlungen: [] }, "16650,00");
  assert.deepEqual([posten(a.bilanz.aktiva)["B.II.5"], a.bilanz.passiva[0]?.betragCent], [1250000, 1250000]);
  assert.ok(a.hinweise.some((h) => h.includes("prüft nicht, ob vor der Anmeldung")));
  // UG: alles vor der Anmeldung
  const ug = json("holding-gruendung-2026.json");
  Object.assign(ug.gruendung, { aufgeld: "0,00", sofortFaellig: "500,00", eingefordert: "500,00", einzahlungen: [{ datum: "2026-08-10", betrag: "500,00" }] });
  bricht(() => leseHolding(JSON.stringify(ug)), /§ 5a Abs\. 2 GmbHG/);
});

test("Halbes Stammkapital: nicht eingefordert ist nicht verloren, negatives Eigenkapital bricht ab", () => {
  const ohneUmsatz = (miete: string) => (b: Datei): void => {
    b.buchungen = b.buchungen.filter((x: Datei) => x.art !== "einnahme");
    b.buchungen.find((x: Datei) => x.id === "a04").netto = miete;
  };
  // Verlust 7.300: Bilanz 25.000 − 12.500 − 7.300 = 5.200, mit dem offenen Teil 17.700. Bank 29.150 − 23.800
  const a = erstes({}, "5350,00", ohneUmsatz("3500,00"));
  assert.ok(a.hinweise.some((h) => h.includes("12.500,00 € nicht eingefordert und 7.300,00 € durch Verluste verloren. In der Bilanz bleiben 5.200,00 €") && h.includes("Ruft zur Sicherheit sofort die Gesellschafter zusammen") && h.includes("§ 49 Abs. 3") && h.includes("§ 84 GmbHG")));
  // Ab einem Viertel Verlust, 6.250, klingt der Hinweis dringend. Darunter nicht. Bank 29.150 − 20.300 − Miete
  const ton = (x: Gmbhabschluss): string => x.hinweise.filter((h) => h.includes("§ 49 Abs. 3")).map((h) => (h.includes("sofort") ? "dringend" : "ruhig")).join();
  assert.deepEqual([ton(a), ton(erstes({}, "6400,00", ohneUmsatz("2450,00"))), ton(erstes({}, "6400,01", ohneUmsatz("2449,99")))], ["dringend", "dringend", "ruhig"]);
  // Genau 12.500 Verlust: Auch mit dem offenen Teil ist die Hälfte weg. Einen Cent weniger geht.
  bricht(() => erstes({}, "150,00", ohneUmsatz("8700,00")), /Hälfte des Stammkapitals ist verloren/);
  assert.equal(erstes({}, "150,01", ohneUmsatz("8699,99")).jahresergebnisCent, -1249999);
  bricht(() => erstes({}, "149,99", ohneUmsatz("8700,01")), /Überschuldung.*12\.500,00 € nicht eingefordertes/);
});

test("Zweites Jahr: nichts eingefordert, ganz oder teilweise gezahlt", () => {
  // Laptop 1.350 − 600 = 750. Verlust 600
  const nichts = rechne(zweites(NICHTS));
  assert.deepEqual([nichts.jahresergebnisCent, nichts.bilanz.summeCent, nichts.bilanz.nichtEingefordertCent], [-60000, 3110000, 1250000]);
  assert.equal(salden(nichts)["2005"], "-12500,00");
  const teil = rechne(zweites(TEIL, "35350,00"));
  // 750 + 7.500 + 35.350
  assert.deepEqual([teil.bilanz.summeCent, posten(teil.bilanz.aktiva)["B.II.5"], teil.bilanz.nichtEingefordertCent], [4360000, 750000, 0]);
  assert.deepEqual([salden(teil)["1350"], salden(teil)["2005"]], ["7500,00", undefined]);
  const ganz = rechne(zweites({ ...TEIL, einzahlungen: [{ datum: "2027-03-15", betrag: "12500,00" }] }, "42850,00"));
  assert.deepEqual([ganz.bilanz.summeCent, ganz.jahresergebnisCent, ganz.bilanz.passiva[0]?.text], [4360000, -60000, "Gezeichnetes Kapital"]);
  assert.ok(!ganz.hinweise.some((h) => h.includes("Vom Stammkapital")));
  // Schon im Vorjahr eingefordert, jetzt gezahlt
  const spaet = rechne(zweites({ eingefordert: "0,00", einzahlungen: [{ datum: "2027-01-05", betrag: "12500,00" }] }, "42850,00", erstes({ eingefordert: "25000,00" })));
  assert.equal(spaet.bilanz.summeCent, 4360000);
});

test("Hinweise: Zinsen bei später Zahlung (§ 20 GmbHG) und Viertel je Anteil (§ 7 Abs. 2 GmbHG)", () => {
  const zahl = (a: { hinweise: readonly string[] }): number[] => ["(§ 20 GmbHG)", "jeden einzelnen Geschäftsanteil"].map((t) => a.hinweise.filter((h) => h.includes(t)).length);
  const am = (...tage: string[]): Datei => ({ eingefordert: "25000,00", einzahlungen: tage.map((datum) => ({ datum, betrag: "12500,00" })) });
  // Eintragung am 18.05.2026. Nichts eingefordert und offen: keine Zinsen
  assert.deepEqual(zahl(erstes()), [0, 1]);
  assert.deepEqual(zahl(erstes({ eingefordert: "25000,00" })), [1, 1]);
  // Alles gezahlt, Vertrag am 10.04.: genau einen Monat danach, dann einen Tag später, noch vor der Eintragung
  assert.deepEqual(zahl(erstes(am("2026-04-20", "2026-05-10"), "41650,00")), [0, 0]);
  assert.deepEqual(zahl(erstes(am("2026-04-20", "2026-05-11"), "41650,00")), [1, 0]);
  assert.deepEqual(zahl(erstes(am("2026-04-20", "2026-05-19"), "41650,00")), [1, 1]);
  // Eintragung schon am 24.04.: am selben Tag gezahlt, dann einen Tag später
  const frueh = { eintragung: "2026-04-24", geschaeftsbeginn: "2026-04-24" };
  assert.deepEqual(zahl(erstes({ ...am("2026-04-20", "2026-04-24"), ...frueh }, "41650,00")), [0, 0]);
  assert.deepEqual(zahl(erstes({ ...am("2026-04-20", "2026-04-25"), ...frueh }, "41650,00")), [1, 1]);
  assert.deepEqual(zahl(rechne(zweites(NICHTS))), [0, 1]);
  assert.deepEqual(zahl(rechne(zweites(TEIL, "35350,00"))), [1, 1]);
  // Am Jahresende ist nichts mehr offen, gezahlt wurde aber
  const ganz = { eingefordert: "12500,00", einzahlungen: [{ datum: "2026-05-04", betrag: "12500,00" }] };
  assert.deepEqual(zahl(rechneHolding(holding(ganz, "100000,00"))), [1, 0]);
});

test("Zweites Jahr: Abbrüche", () => {
  bricht(() => rechne(zweites(undefined)), /„einlagen“ fehlt/);
  bricht(() => rechne(zweites({ ...NICHTS, eingefordert: "12500,01" })), /höher als der Teil/);
  bricht(() => rechne(zweites({ eingefordert: "1000,00", einzahlungen: [{ datum: "2027-03-15", betrag: "1000,01" }] })), /eingefordert nur 1\.000,00/);
  bricht(() => rechne(zweites({ eingefordert: "1000,00", einzahlungen: [{ datum: "2026-12-31", betrag: "1000,00" }] })), /nur Einzahlungen aus 2027/);
  bricht(() => rechne(zweites(NICHTS, "30350,00", erstes(), { "2005": "12500,00" })), /steht mit Minus/);
  const voll = zweites(NICHTS, "42850,00", erstes({ einzahlungen: json("gmbh-gruendung-abschluss-2026.json").gruendung.einzahlungen, eingefordert: undefined }, "41650,00"));
  bricht(() => rechne(voll), /gibt es nur, wenn im Vorjahr/);
  // Die Mindesteinzahlung fehlt auch am Ende des zweiten Jahres
  const ohne = erstes({ eintragung: "2027-01-12", einzahlungen: [] }, "16650,00");
  bricht(() => rechne(zweites(NICHTS, "17850,00", ohne)), /sind nur 0,00 € eingezahlt/);
});

test("E-Bilanz im zweiten Jahr: offene Einlagen und Betriebsvermögensvergleich gehen auf", () => {
  const datei = (einlagen: Datei, bank: string): ReturnType<typeof werte> => {
    const { b, a } = zweites(einlagen, bank);
    const [buchhaltung, angaben] = [leseBuchhaltung(b).buchhaltung, leseAbschlussangaben(a)];
    return werte(erstelleGmbhEBilanz(buchhaltung, angaben, berechneGmbh(buchhaltung, angaben), "2028-03-01" as never));
  };
  const K = "bs.eqLiab.equity.subscribed";
  const n = datei(NICHTS, "30350,00");
  assert.deepEqual([n(`${K}.corp`), n(`${K}.unpaidCap`), n(K), n("bs.ass")], ["25000.00", "12500.00", "12500.00", "31100.00"]);
  const t = datei(TEIL, "35350,00");
  assert.deepEqual([t(`${K}.unpaidCap`), t(K), t("bs.ass.currAss.receiv.other.unpaidCapital"), t("bs.ass.currAss.receiv")], [undefined, "25000.00", "7500.00", "7500.00"]);
  // Betriebsvermögen: 12.500 + 12.086,38 = 24.586,38. Mit 12.500 eingefordert und 600 Verlust: 36.486,38
  const BVV = "BVV.profitLoss";
  assert.deepEqual([t(`${BVV}.assetsPreviousYear.assets`), t(`${BVV}.contribution`), t(`${BVV}.assetsCurrentYear`)], ["24586.38", "12500.00", "36486.38"]);
});

/** GmbH-Holding ohne Vorgänge: 25.000 Stammkapital, 75.000 Rücklage, 12.500 nicht eingefordert */
function holding(einlagen: Datei, bank: string, aendern: (h: Datei) => void = () => {}): string {
  const h = json("holding-2026.json");
  delete h.annahmen;
  h.vorjahr = { ...h.vorjahr, salden: { "1500": "87500,00", "2000": "25000,00", "2005": "-12500,00", "2010": "75000,00" }, verlustvortragKoerperschaftsteuer: "0,00", verlustvortragGewerbesteuer: "0,00", einlagekonto: "75000,00", feststellung: "2026-06-15" };
  Object.assign(h, { einlagen, beteiligungen: [], darlehen: [], vorgaenge: [], jahresende: { bank, rueckstellungAbschluss: "0,00", wertminderungen: [] } });
  aendern(h);
  return JSON.stringify(h);
}
const rechneHolding = (h: string): Holdingabschluss => berechneHolding(leseHolding(h));

test("Holding: offene Einlagen im Folgejahr, Ausschüttung nur mit voller Deckung", () => {
  const a = rechneHolding(holding(NICHTS, "87500,00"));
  assert.deepEqual([a.bilanz.summeCent, a.bilanz.passiva[0]?.text, a.bilanz.passiva[0]?.betragCent, a.steuerlichesEinlagekontoCent], [8750000, "Eingefordertes Kapital", 1250000, 7500000]);
  const b = rechneHolding(holding({ eingefordert: "12500,00", einzahlungen: [{ datum: "2026-05-04", betrag: "12500,00" }] }, "100000,00"));
  // Die Zahlung auf das Stammkapital ist kein Zugang im Einlagekonto (§ 27 Abs. 1 Satz 1 KStG).
  assert.deepEqual([b.bilanz.summeCent, b.bilanz.nichtEingefordertCent, b.steuerlichesEinlagekontoCent], [10000000, 0, 7500000]);
  const ausschuettung = { art: "ausschuettung", datum: "2026-06-15", text: "Ausschüttung", betrag: "10000,00" };
  const GANZ = { eingefordert: "12500,00", einzahlungen: [{ datum: "2026-05-04", betrag: "12500,00" }] };
  // Gewinn nach § 27 KStG: 107.500 − 25.000 − 75.000 = 7.500, also 2.500 aus Einlagen. Steuer 1.875 + 103,12, noch nicht gezahlt. Bank 107.500 + 12.500 − 10.000 + 1.978,12
  const c = rechneHolding(holding(GANZ, "111978,12", (h) => { h.vorgaenge = [ausschuettung]; Object.assign(h.vorjahr.salden, { "1500": "107500,00", "2020": "20000,00" }); }));
  assert.deepEqual([c.steuerlichesEinlagekontoCent, c.bilanz.nichtEingefordertCent], [7250000, 0]);
  // Ohne Rücklage: Nach 10.000 müssen 12.500 bleiben. Steuer 2.500 + 137,50. Bank 12.500 + 22.500 − 10.000 + 2.637,50
  const ohne = (bank: string, vortrag: string, ende: string, kosten: Datei[] = []) => () => rechneHolding(holding(NICHTS, ende, (h) => { h.vorgaenge = [ausschuettung, ...kosten]; Object.assign(h.vorjahr, { einlagekonto: "0,00", salden: { "1500": bank, "2000": "25000,00", "2005": "-12500,00", "2020": vortrag } }); }));
  assert.equal(ohne("35000,00", "22500,00", "27637,50")().bilanz.nichtEingefordertCent, 1250000);
  bricht(ohne("34999,99", "22499,99", "27637,49"), /Ausschüttung.*bleiben nur 12\.499,99 €.*§ 30 Abs\. 1 GmbHG/);
  bricht(ohne("35000,00", "22500,00", "27637,49", [{ art: "kosten", datum: "2026-07-01", text: "Porto", kategorie: "sonstige", betrag: "0,01", zahlungsdatum: "2026-07-01" }]), /mit dem Ergebnis dieses Jahres.*12\.499,99 €/);
  // Eine Einlage deckt den Verlust nur, wenn sie vor der Ausschüttung kam.
  const porto = { art: "kosten", datum: "2026-07-01", text: "Porto", kategorie: "sonstige", betrag: "0,01", zahlungsdatum: "2026-07-01" };
  const einlage = (datum: string): Datei => ({ art: "einlage", datum, text: "Zuzahlung", betrag: "1000,00" });
  bricht(ohne("35000,00", "22500,00", "28637,49", [porto, einlage("2026-08-01")]), /bleiben nur 12\.499,99 €\. Einlagen ab dem Tag der ersten Ausschüttung zählen nicht mit\./);
  assert.equal(ohne("35000,00", "22500,00", "28637,49", [porto, einlage("2026-06-01")])().steuerlichesEinlagekontoCent, 100000);
  bricht(() => leseHolding(holding(NICHTS, "87500,00", (h) => { h.gesellschaft.rechtsform = "ug"; h.vorjahr.salden["2000"] = h.vorjahr.stammkapitalLautVertrag = "24000,00"; h.vorjahr.salden["1500"] = "86500,00"; })), /§ 5a Abs\. 2 GmbHG/);
  const h = leseHolding(holding(TEIL_2026, "92500,00"));
  const w = werte(erstelleEBilanz(h, berechneHolding(h), "2027-03-01" as never));
  assert.deepEqual([w("bs.ass.currAss.receiv.other.unpaidCapital"), w("BVV.profitLoss.contribution")], ["7500.00", "12500.00"]);
});
const TEIL_2026 = { eingefordert: "12500,00", einzahlungen: [{ datum: "2026-03-16", betrag: "5000,00" }] };

test("Einzahlung nach dem Gründungsjahr: Hinweis auf § 7 Abs. 8 ErbStG, außer bei nur einem Gesellschafter", () => {
  const GANZ = { eingefordert: "12500,00", einzahlungen: [{ datum: "2026-05-04", betrag: "12500,00" }] };
  const schenkung = /Zahlt jemand mehr als seinen Teil.*§ 7 Abs\. 8 ErbStG/;
  const zwei = (h: Datei) => { h.ausschluss.mehrereGesellschafter = true; h.gesellschaft.gesellschafter = [{ name: "Ada Erfunden", anteil: "15000,00", art: "privat" }, { name: "Bo Erfunden", anteil: "10000,00", art: "privat" }]; };
  assert.match(rechneHolding(holding(GANZ, "100000,00", zwei)).hinweise.join("\n"), schenkung);
  assert.match(rechneHolding(holding(TEIL_2026, "92500,00", zwei)).hinweise.join("\n"), schenkung);
  assert.doesNotMatch(rechneHolding(holding(NICHTS, "87500,00", zwei)).hinweise.join("\n"), schenkung);
  assert.doesNotMatch(rechneHolding(holding(GANZ, "100000,00")).hinweise.join("\n"), schenkung);
});

test("Unternehmensregister: gezeichnetes Kapital und offener Teil stehen neben dem eingeforderten Kapital", () => {
  const null2 = { jahr: "0,00", vorjahr: "0,00" };
  const zeilen = (einlagen: Datei, bank: string, aendern: (d: Datei) => void = () => {}, abschluss: (h: Datei) => void = () => {}): string[] => {
    const d = json("offenlegung-holding-2026.json");
    Object.assign(d, { forderungenUeberEinJahr: null2, schuldenUeberEinJahr: null2, forderungenGegenGesellschafter: null2, schuldenGegenueberGesellschaftern: null2, kredite: [] });
    delete d.beschluss;
    aendern(d);
    return bereiteOffenlegungVor(JSON.stringify(d), [holding(einlagen, bank, abschluss)], "2027-06-30" as never).dokument.flatMap((b) => (b.art === "tabelle" && b.betraege ? b.zeilen.map((z) => z.zellen.join("|")) : []));
  };
  const n = zeilen(NICHTS, "87500,00");
  const i = n.indexOf("I. Eingefordertes Kapital|12.500,00|12.500,00");
  assert.ok(i > 0, n.join("\n"));
  assert.deepEqual(n.slice(i + 1, i + 3), ["Zur Berechnung: gezeichnetes Kapital|25.000,00|25.000,00", "Zur Berechnung: davon abgesetzt, nicht eingeforderte ausstehende Einlagen|12.500,00|12.500,00"]);
  const t = zeilen(TEIL_2026, "92500,00");
  assert.ok(t.includes("I. Eingefordertes Kapital|25.000,00|12.500,00"), t.join("\n"));
  assert.ok(t.includes("davon eingeforderte, noch nicht eingezahlte Einlagen|7.500,00|0,00"));
  assert.ok(t.includes("Bilanzsumme|100.000,00|87.500,00"));
  const beschluss = { ...json("offenlegung-holding-2026.json").beschluss, ausschuettung: "100,00", auszahlungAm: "2027-07-01" };
  // Nach 100 € Ausschüttung müssen 12.500 bleiben. Bank 12.500 + Vortrag
  const mit = (vortrag: string, bank: string) => () => zeilen(NICHTS, bank, (d) => { d.beschluss = beschluss; }, (h) => Object.assign(h.vorjahr, { einlagekonto: "0,00", salden: { "1500": bank, "2000": "25000,00", "2005": "-12500,00", "2020": vortrag } }));
  assert.ok(mit("12600,00", "25100,00")().includes("I. Eingefordertes Kapital|12.500,00|12.500,00"));
  bricht(mit("12599,99", "25099,99"), /beschluss: .*bleiben nur 12\.499,99 €.*§ 30 Abs\. 1 GmbHG/);
});

test("Stammkapital laut Vertrag: Steht auf 2000 nur der eingezahlte Teil, bricht es ab", () => {
  // Vertrag 50.000, gezahlt 25.000. Die alte Bilanz zeigt nur „Eingefordertes Kapital 25.000“.
  const gmbh = (vorjahr: Datei, rest: Datei = {}) => () => rechneGmbh([], angaben("30000,00", rest, vorjahr));
  bricht(gmbh({ stammkapitalLautVertrag: "50000,00" }), /Laut Vertrag beträgt das Stammkapital 50\.000,00 €, auf Konto 2000 stehen 25\.000,00 €/);
  bricht(gmbh({ stammkapitalLautVertrag: "25000,01" }), /Laut Vertrag/);
  bricht(gmbh({ stammkapitalLautVertrag: undefined }), /„stammkapitalLautVertrag“ fehlt/);
  const richtig = { stammkapitalLautVertrag: "50000,00", salden: { "1500": "30000,00", "2000": "50000,00", "2005": "-25000,00", "2020": "5000,00" } };
  const a = gmbh(richtig, { einlagen: NICHTS })();
  assert.deepEqual([a.bilanz.gezeichnetesKapitalCent, a.bilanz.nichtEingefordertCent, a.bilanz.summeCent], [5000000, 2500000, 3000000]);
  assert.equal(a.folgejahr.vorjahr["stammkapitalLautVertrag"], "50000,00");
  bricht(() => leseHolding(holding(NICHTS, "87500,00", (h) => { h.vorjahr.stammkapitalLautVertrag = "50000,00"; })), /Laut Vertrag beträgt das Stammkapital 50\.000,00 €/);
  // Auch bei einer UG, für die 2000 allein keinen Fehler zeigt
  bricht(() => leseHolding(holding(undefined, "0,00", (h) => { h.gesellschaft.rechtsform = "ug"; h.vorjahr.stammkapitalLautVertrag = "2000,00"; h.vorjahr.salden = { "1500": "1000,00", "2000": "1000,00" }; })), /Laut Vertrag beträgt das Stammkapital 2\.000,00 €/);
});
