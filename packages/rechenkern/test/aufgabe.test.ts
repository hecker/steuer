import assert from "node:assert/strict";
import { test } from "node:test";
import { type Aufgabeergebnis, berechneAufgabe, leseAufgabe, leseBuchhaltung } from "../src/index.ts";
import { AUFGABE_AUSSCHLUESSE } from "../src/aufgabe/format.ts";
import { IST, KLEIN, anlage, ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const ausschluss = Object.fromEntries(Object.keys(AUFGABE_AUSSCHLUESSE).map((k) => [k, false]));
const AUFGABE: Felder = {
  format: "steuern-aufgabe/1", jahr: 2026, aufgabe: "2026-10-31", gegenstaende: [], kosten: [], vollstaendig: true,
  umsatzsteuerVorjahreOffen: "0,00", hatPersonal: false, freibetrag: { geburtstag: "1985-05-05", dauerndBerufsunfaehig: false, schonGenutzt: false }, ausschluss,
};
const rechne = (firma: Felder, buchungen: Felder[], rest: Felder = {}): Aufgabeergebnis =>
  berechneAufgabe(leseAufgabe(JSON.stringify({ ...AUFGABE, ...rest })), leseBuchhaltung(datei(2026, firma, buchungen)).buchhaltung);

/** Kauf am 15.01.2025 für 3.600 € netto, drei Jahre Nutzung: 100 € im Monat. Bis Ende Oktober 2026 sind 22 Monate weg, Rest 1.400 €. */
const kamera = (abgang: Felder): Felder => anlage("2025-01-15", { gruppe: "andere", abschreibung: "linear", nutzungsdauerJahre: 3, netto: "3600,00", steuer: "684,00", kaufAlsKleinunternehmer: false, abgang });
const entnahme: Felder = { art: "entnahme", datum: "2026-10-31", teilwert: "2000,00", einkaufspreis: "2000,00" };
const verkauf: Felder = { art: "verkauf", datum: "2026-10-31", steuerfall: "regel-19", netto: "2000,00", steuer: "380,00", zahlungsdatum: "2026-10-31" };

test("Laufender Gewinn, Übergang und Aufgabegewinn mit offener Rechnung, offener Ausgabe und behaltenem Gerät (Ist)", () => {
  const e = rechne(IST, [
    einnahme("regel-19", "2026-02-10", { netto: "10000,00", steuer: "1900,00" }),
    einnahme("regel-19", "2026-09-10", { netto: "3000,00", steuer: "570,00", zahlungsdatum: null }),
    ausgabe("inland-19", "2026-10-15", { netto: "500,00", steuer: "95,00", zahlungsdatum: "2027-01-20" }),
    ausgabe("inland-19", "2026-10-30", { netto: "200,00", steuer: "38,00" }),
    kamera(entnahme),
    { art: "umsatzsteuer", richtung: "gezahlt", betrag: "1900,00", fuer: "2026-Q1", zahlungsdatum: "2026-04-10", text: "USt" },
  ], { gegenstaende: [{ id: "b5", zu: "aufgabe", gemeinerWert: "2100,00" }], kosten: [{ id: "b4" }] });
  // EÜR: 10.000 + 1.900 + 2.000 Teilwert + 380 Steuer = 14.280. Ausgaben: 238 + 1.000 AfA + 1.400 Rest + 1.900 Steuer = 4.538. Gewinn 9.742.
  assert.equal(e.euer.gewinnCent, 974200);
  // Davon Aufgabe: 2.000 − 1.400 = 600, Kosten 200. Laufend: 9.742 − 600 + 200 = 9.342.
  assert.deepEqual([e.euer.ausAufgabeCent, e.euer.kostenCent, e.euer.laufendCent], [60000, 20000, 934200]);
  // Offen: Kunde 3.570, Ausgabe 595. Steuer: 1.900 + 570 + 380 − 95 − 38 = 2.717, gezahlt 1.900, offen 817. Übergang 3.570 − 595 − 817 = 2.158.
  assert.deepEqual([e.uebergang.offeneEinnahmenCent, e.uebergang.offeneAusgabenCent, e.uebergang.offeneUmsatzsteuerCent, e.uebergang.gewinnCent], [357000, 59500, 81700, 215800]);
  // Probe ohne Umsatzsteuer: 10.000 + 3.000 − 500 − 1.000 AfA = 11.500.
  assert.equal(e.laufenderGewinnCent, 1150000);
  // 2.100 gemeiner Wert − 1.400 Rest − 200 Kosten = 500.
  assert.equal(e.aufgabegewinnCent, 50000);
  assert.equal(e.posten[0]?.umsatzsteuerCent, 38000);
  assert.ok(e.hinweise.some((h) => h.includes("380,00 €") && h.includes("§ 12 Nr. 3") && h.includes("399,00 €")));
  assert.deepEqual(e.uebergang.buchungen, ["b2", "b3"]);
});

test("Soll-Versteuerung: gleicher Gewinn, die Steuer der offenen Rechnung ist schon gezahlt", () => {
  const e = rechne({ ...IST, umsatzsteuer: "soll" }, [
    einnahme("regel-19", "2026-02-10", { netto: "1000,00", steuer: "190,00", zahlungsdatum: null }),
    { art: "umsatzsteuer", richtung: "gezahlt", betrag: "190,00", fuer: "2026-Q1", zahlungsdatum: "2026-04-10", text: "USt" },
  ]);
  assert.deepEqual([e.euer.gewinnCent, e.uebergang.offeneEinnahmenCent, e.uebergang.offeneUmsatzsteuerCent, e.laufenderGewinnCent], [-19000, 119000, 0, 100000]);
});

test("Verkauf zur Aufgabe, noch nicht bezahlt: im Aufgabegewinn und nicht im Übergang", () => {
  const e = rechne(IST, [kamera({ ...verkauf, zahlungsdatum: null })], { gegenstaende: [{ id: "b1", zu: "aufgabe" }] });
  // Übergang: 380 Steuer im Preis offen, 380 Steuer zu zahlen. Laufend nur die Abschreibung von 1.000.
  assert.deepEqual([e.laufenderGewinnCent, e.aufgabegewinnCent, e.uebergang.offeneEinnahmenCent, e.uebergang.offeneUmsatzsteuerCent], [-100000, 60000, 38000, 38000]);
});

test("Als laufend eingetragen gehört der Verkauf zum laufenden Gewinn", () => {
  const e = rechne(IST, [kamera({ ...verkauf, datum: "2026-10-31" })], { gegenstaende: [{ id: "b1", zu: "laufend" }] });
  // −1.000 Abschreibung + 2.000 − 1.400
  assert.deepEqual([e.laufenderGewinnCent, e.aufgabegewinnCent, e.posten.length], [-40000, 0, 0]);
});

test("Rechnung einer Ausgabe kommt erst im nächsten Jahr: Die Vorsteuer steht im Übergang", () => {
  const e = rechne(IST, [ausgabe("inland-19", "2026-10-15", { netto: "100,00", steuer: "19,00", rechnungsdatum: "2027-01-05", zahlungsdatum: "2027-01-10" })]);
  assert.equal(e.laufenderGewinnCent, -10000);
});

test("Dauerfristverlängerung: Die Sondervorauszahlung zählt als Zahlung", () => {
  const e = rechne({ ...IST, voranmeldung: "monat", dauerfristverlaengerung: true, sondervorauszahlung: "100,00" }, [
    einnahme("regel-19", "2026-02-10", { netto: "1000,00", steuer: "190,00" }),
    { art: "umsatzsteuer", richtung: "gezahlt", betrag: "100,00", fuer: "2026-sondervorauszahlung", zahlungsdatum: "2026-02-10", text: "SVZ" },
  ]);
  // 190 Steuer − 100 gezahlt = 90 offen. Gewinn ohne Umsatzsteuer 1.000.
  assert.deepEqual([e.uebergang.offeneUmsatzsteuerCent, e.laufenderGewinnCent], [9000, 100000]);
});

test("Umsatzsteuer des Vorjahres: offene Schuld mindert, 10-Tage-Regel zählt nicht doppelt", () => {
  const umsatz = einnahme("regel-19", "2026-02-10", { netto: "1000,00", steuer: "190,00" });
  assert.equal(rechne(IST, [umsatz], { umsatzsteuerVorjahreOffen: "50,00" }).laufenderGewinnCent, 95000);
  const ust = (fuer: string, zahlungsdatum: string): Felder => ({ art: "umsatzsteuer", richtung: "gezahlt", betrag: "190,00", fuer, zahlungsdatum, text: "USt" });
  // Für das 4. Quartal am 08.01.2027 gezahlt: Die EÜR 2026 zählt es schon, offen ist nichts mehr.
  const q = rechne(IST, [einnahme("regel-19", "2026-10-10", { netto: "1000,00", steuer: "190,00" }), ust("2026-Q4", "2027-01-08")]);
  assert.deepEqual([q.euer.gewinnCent, q.uebergang.offeneUmsatzsteuerCent, q.laufenderGewinnCent], [100000, 0, 100000]);
});

test("Kleinunternehmer: keine Umsatzsteuer, voll abgeschriebenes Gerät bringt trotzdem Gewinn", () => {
  const e = rechne({ ...KLEIN, rechtsform: "freiberufler" }, [
    einnahme("kleinunternehmer", "2026-03-01", { netto: "800,00", zahlungsdatum: null }),
    anlage("2024-03-01", { abschreibung: "digital-1-jahr", netto: "1000,00", steuer: "190,00", kaufAlsKleinunternehmer: true, abgang: { art: "entnahme", datum: "2026-10-31", teilwert: "300,00" } }),
  ], { gegenstaende: [{ id: "b2", zu: "aufgabe", gemeinerWert: "300,00" }] });
  assert.deepEqual([e.laufenderGewinnCent, e.aufgabegewinnCent, e.uebergang.offeneUmsatzsteuerCent], [80000, 30000, 0]);
  assert.ok(!e.schritte.some((s) => s.was === "Gewerbe abmelden"));
  assert.match(e.brief, /freiberufliche Tätigkeit/);
});

const mitGewinn = (gewinn: string, freibetrag: Felder, rest: Felder = {}): Aufgabeergebnis["freibetrag"] => {
  // Gekauft 2026 und im selben Jahr voll abgeschrieben: Der Wert ist der Gewinn.
  const computer = (tag: string): Felder => anlage("2026-01-05", { abschreibung: "digital-1-jahr", netto: "1000,00", steuer: "190,00", abgang: { ...entnahme, datum: tag } });
  return rechne(IST, [computer("2026-10-31"), computer("2026-10-20")], {
    gegenstaende: [{ id: "b1", zu: "aufgabe", gemeinerWert: gewinn }, { id: "b2", zu: "aufgabe", gemeinerWert: "0,00" }],
    freibetrag: { geburtstag: "1960-01-01", dauerndBerufsunfaehig: false, schonGenutzt: false, ...freibetrag }, ...rest,
  }).freibetrag;
};

test("Freibetrag: 45.000 €, ab 136.000 € Gewinn weniger, ab 181.000 € nichts", () => {
  assert.equal(mitGewinn("20000,00", {}).betragCent, 2000000);
  assert.equal(mitGewinn("136000,00", {}).betragCent, 4500000);
  assert.equal(mitGewinn("136000,01", {}).betragCent, 4499999);
  assert.equal(mitGewinn("150000,00", {}).betragCent, 3100000);
  assert.equal(mitGewinn("180999,99", {}).betragCent, 1);
  assert.equal(mitGewinn("181000,00", {}).moeglich, "nein");
  assert.equal(mitGewinn("20000,00", { schonGenutzt: true }).moeglich, "nein");
});

test("Freibetrag: 55 vor dem Ende der Aufgabe reicht, danach nicht, auch nicht im selben Jahr (BMF vom 20.12.2005, Abschnitt IV)", () => {
  // Erster Gegenstand 20.10., letzter 31.10.2026
  assert.equal(mitGewinn("20000,00", { geburtstag: "1971-10-20" }).moeglich, "ja");
  assert.equal(mitGewinn("20000,00", { geburtstag: "1971-10-21" }).betragCent, 2000000);
  assert.equal(mitGewinn("20000,00", { geburtstag: "1971-10-31" }).moeglich, "ja");
  // Geburtstag am 01.11.: Das Lebensjahr endet mit dem 31.10., dem Tag der Aufgabe.
  assert.deepEqual([mitGewinn("20000,00", { geburtstag: "1971-11-01" }).moeglich, mitGewinn("20000,00", { geburtstag: "1971-11-01" }).betragCent], ["offen", null]);
  assert.equal(mitGewinn("20000,00", { geburtstag: "1971-11-02" }).moeglich, "nein");
  assert.equal(mitGewinn("20000,00", { geburtstag: "1971-12-15" }).moeglich, "nein");
  assert.equal(mitGewinn("20000,00", { geburtstag: "1990-01-01", dauerndBerufsunfaehig: true }).moeglich, "ja");
});

test("Hinweis zu Freibetrag und niedrigerem Satz nur, wenn es ihn geben kann", () => {
  const hinweise = (freibetrag: Felder, gemeinerWert = "2000,00"): string =>
    rechne(IST, [kamera(entnahme)], { gegenstaende: [{ id: "b1", zu: "aufgabe", gemeinerWert }], freibetrag: { geburtstag: "1960-01-01", dauerndBerufsunfaehig: false, schonGenutzt: false, ...freibetrag } }).hinweise.join("\n");
  assert.match(hinweise({}), /Ob du ihn jetzt nutzt[^]*§ 34 Abs\. 3/);
  // Erst im Dezember 55: nur die Fünftelregelung
  const spaeter = hinweise({ geburtstag: "1971-12-15" });
  assert.doesNotMatch(spaeter, /Ob du ihn jetzt nutzt|§ 34 Abs\. 3/);
  assert.match(spaeter, /Fünftelregelung/);
  // Freibetrag verbraucht, der niedrigere Satz hat eine eigene Grenze
  assert.doesNotMatch(hinweise({ schonGenutzt: true }), /Ob du ihn jetzt nutzt/);
  assert.match(hinweise({ schonGenutzt: true }), /§ 34 Abs\. 3/);
  // Verlust von 1.400, und bei 0 € Wert ist auch die Umsatzsteuer darauf nicht strittig
  assert.doesNotMatch(hinweise({}, "0,00"), /§ 34|höher/);
});

test("„ende“ vor der letzten Zahlung bricht ab, am Tag der letzten Zahlung stimmen die Fristen", () => {
  const monat = { ...IST, voranmeldung: "monat" };
  const spaet = [einnahme("regel-19", "2026-10-16", { netto: "4000,00", steuer: "760,00", zahlungsdatum: "2026-12-15" })];
  bricht(() => rechne({ ...monat, ende: "2026-11-05" }, spaet), /05\.11\.2026.*„b1“.*letzten Zahlung/);
  // Auch im selben Monat: Die Frist der Jahreserklärung hängt am Tag.
  bricht(() => rechne({ ...monat, ende: "2026-12-14" }, spaet), /„b1“/);
  bricht(() => rechne({ ...monat, ende: "2026-11-05" }, [kamera({ ...verkauf, zahlungsdatum: "2026-12-01" })], { gegenstaende: [{ id: "b1", zu: "aufgabe" }] }), /„b1“/);
  const meldung = (f: () => unknown): string => { try { f(); } catch (e) { return String(e); } return assert.fail("kein Abbruch"); };
  assert.match(meldung(() => rechne({ ...monat, ende: "2026-12-14" }, spaet)), /Trag diesen Tag ein/);
  // Zahlung erst 2027: gleich sagen, dass „ende“ wegbleibt. Ohne „ende“ rechnet es.
  const naechstes = [{ ...spaet[0], zahlungsdatum: "2027-01-15" }];
  const m = meldung(() => rechne({ ...monat, ende: "2026-12-31" }, naechstes));
  assert.match(m, /erst nach 2026\. Nimm „ende“ deshalb aus der Datei für 2026 heraus/);
  assert.doesNotMatch(m, /Trag diesen Tag ein/);
  assert.equal(rechne(monat, naechstes).ende, null);
  // „ende“ sogar vor der Aufgabe: nur eine Meldung
  const vorher = meldung(() => rechne({ ...monat, ende: "2026-10-30" }, spaet));
  assert.match(vorher, /liegt vor der Aufgabe/);
  assert.doesNotMatch(vorher, /reichen darüber hinaus/);
  const e = rechne({ ...monat, ende: "2026-12-15" }, spaet);
  const bis = (was: RegExp) => e.schritte.find((s) => was.test(s.was));
  // Dezember: 10.01.2027 ist Sonntag, also 11.01. Jahreserklärung: 15.01.2027, ein Freitag.
  assert.deepEqual([bis(/Letzte Voranmeldung/)?.was, bis(/Letzte Voranmeldung/)?.bis, bis(/Umsatzsteuererklärung/)?.bis], ["Letzte Voranmeldung: Dezember 2026", "2027-01-11", "2027-01-15"]);
  // Die Umsatzsteuer selbst wird erst nach dem Ende gezahlt. Das ist kein Fehler.
  assert.ok(rechne({ ...monat, ende: "2026-12-15" }, [...spaet, { art: "umsatzsteuer", richtung: "gezahlt", betrag: "760,00", fuer: "2026-12", zahlungsdatum: "2027-01-08", text: "USt" }]));
});

test("Miete nach der Aufgabe wegen der Kündigungsfrist", () => {
  const miete = (tag: string): Felder => ausgabe("inland-19", tag, { kategorie: "miete", netto: "500,00", steuer: "95,00" });
  bricht(() => rechne(IST, [miete("2026-10-31"), miete("2026-11-30")]), /„b2“.*Kündigungsfrist/);
  const e = rechne(IST, [miete("2026-10-31"), miete("2026-11-30")], { kosten: [{ id: "b2" }] });
  // Oktober laufend, November bei der Aufgabe. Die Vorsteuer mindert keinen Gewinn.
  assert.deepEqual([e.laufenderGewinnCent, e.aufgabegewinnCent], [-50000, -50000]);
  assert.ok(e.hinweise.some((h) => h.includes("„b2“") && h.includes("§ 24 Nr. 2")));
  bricht(() => rechne(IST, [ausgabe("inland-19", "2027-01-31", { netto: "500,00", steuer: "95,00", zahlungsdatum: null })], { kosten: [{ id: "b1" }] }), /2027/);
});

test("Fristen: Finanzamt ein Monat mit Wochenende, letzte Voranmeldung, Jahreserklärung ein Monat nach dem Ende", () => {
  const bis = (e: Aufgabeergebnis, was: RegExp): string | null | undefined => e.schritte.find((s) => was.test(s.was))?.bis;
  // 31.10. + 1 Monat = 30.11.2026 (Montag), 14.10. + 1 Monat = 14.11.2026 (Samstag), also 16.11.
  assert.equal(bis(rechne(IST, []), /Finanzamt/), "2026-11-30");
  assert.equal(bis(rechne(IST, [], { aufgabe: "2026-10-14" }), /Finanzamt/), "2026-11-16");
  // 25.11. + 1 Monat = 25.12., danach 26.12. und Sonntag: 28.12.
  assert.equal(bis(rechne(IST, [], { aufgabe: "2026-11-25" }), /Finanzamt/), "2026-12-28");
  const e = rechne({ ...IST, ende: "2026-11-20" }, []);
  // 4. Quartal: 10.01.2027 ist Sonntag, also 11.01. Jahreserklärung: 20.11. + 1 Monat = 20.12.2026, Sonntag, also 21.12.
  assert.deepEqual([bis(e, /Letzte Voranmeldung/), bis(e, /Umsatzsteuererklärung/)], ["2027-01-11", "2026-12-21"]);
  assert.equal(bis(rechne(IST, []), /Umsatzsteuer beenden/), null);
});

test("Abbruch: fehlende, falsche und nicht unterstützte Angaben", () => {
  const offen = [{ id: "b1", zu: "aufgabe", gemeinerWert: "1,00" }];
  bricht(() => rechne(IST, [kamera(entnahme)]), /„b1“ fehlt/);
  bricht(() => rechne(IST, [anlage("2026-01-15", { abschreibung: "gwg", netto: "300,00", steuer: "57,00" })]), /gehört noch zum Betrieb/);
  bricht(() => rechne(IST, [kamera(entnahme)], { gegenstaende: [{ id: "b1", zu: "aufgabe" }] }), /fehlt „gemeinerWert“/);
  bricht(() => rechne(IST, [kamera(verkauf)], { gegenstaende: offen }), /gehört „gemeinerWert“ nicht hin/);
  bricht(() => rechne(IST, [kamera(entnahme)], { gegenstaende: offen, aufgabe: "2026-10-30" }), /nach der Aufgabe/);
  bricht(() => rechne(IST, [], { gegenstaende: offen }), /keine Anlage des Betriebs/);
  bricht(() => rechne(IST, [], { kosten: [{ id: "x" }] }), /keine Ausgabe/);
  bricht(() => rechne(IST, [ausgabe("inland-19", "2026-11-15", { netto: "100,00", steuer: "19,00" })]), /nach der Aufgabe/);
  bricht(() => rechne({ ...IST, ende: "2026-09-30" }, []), /liegt vor der Aufgabe/);
  bricht(() => rechne({ ...IST, ende: "2026-12-15" }, [einnahme("regel-19", "2026-09-10", { netto: "100,00", steuer: "19,00", zahlungsdatum: null })]), /nicht bezahlt/);
  bricht(() => rechne({ ...IST, rechtsform: "ug" }, []), /liquidation/);
  bricht(() => rechne(IST, [], { vollstaendig: false }), /längst abgeschrieben/);
  bricht(() => rechne(IST, [], { jahr: 2031 }), /2031/);
  for (const frage of Object.keys(AUFGABE_AUSSCHLUESSE)) bricht(() => rechne(IST, [], { ausschluss: { ...ausschluss, [frage]: true } }), /./);
});

test("Ausgabe nach der Aufgabe geht, wenn sie zu den Kosten der Aufgabe gehört", () => {
  const e = rechne(IST, [ausgabe("inland-19", "2026-11-15", { netto: "100,00", steuer: "19,00", zahlungsdatum: null })], { kosten: [{ id: "b1" }] });
  assert.deepEqual([e.laufenderGewinnCent, e.aufgabegewinnCent], [0, -10000]);
});

test("Eine GbR bricht ab: Gewinn und Freibetrag gehören jedem Beteiligten einzeln", () => {
  bricht(() => rechne({ ...IST, rechtsform: "gbr" }, [einnahme("regel-19", "2026-02-10", { netto: "1000,00", steuer: "190,00" })]), /Ende einer GbR wird nicht unterstützt/);
});
