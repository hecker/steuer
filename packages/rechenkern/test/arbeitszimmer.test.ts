import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { berechneAufgabe, berechneEuer, berechneGewerbesteuererklaerung, berechneVoranmeldung, leseAufgabe, leseBuchhaltung, leseGewerbesteuerangaben } from "../src/index.ts";
import { AUFGABE_AUSSCHLUESSE } from "../src/aufgabe/format.ts";
import { ARBEITSZIMMER_AUSSCHLUESSE, ARBEITSZIMMER_KOSTEN_AUSSCHLUESSE } from "../src/arbeitszimmer/format.ts";
import { IST, KLEIN, am, bricht, kz, kzEuer } from "./hilfe.ts";

type Felder = Record<string, unknown>;

const nein = (fragen: object): Felder => Object.fromEntries(Object.keys(fragen).map((f) => [f, false]));
/** 12,50 von 62,50 m²: 20 % */
const RAUM: Felder = { id: "zimmer", text: "Arbeitszimmer", von: "2025-01-01", bis: null, wohnen: "miete", flaeche: "12,50", wohnflaeche: "62,50", allein: true };
/** 18 von 120 m²: 15 % */
const HAUS: Felder = { ...RAUM, wohnen: "eigentum", flaeche: "18,00", wohnflaeche: "120", nieBetriebsvermoegen: true };
const pauschale = (raeume: Felder[] = [RAUM], rest: Felder = {}): Felder => ({ abzug: "jahrespauschale", raeume, auchAndereTaetigkeit: false, ausschluss: nein(ARBEITSZIMMER_AUSSCHLUESSE), ...rest });
const echt = (raeume: Felder[] = [RAUM], rest: Felder = {}): Felder => ({ ...pauschale(raeume), abzug: "kosten", ausschluss: nein({ ...ARBEITSZIMMER_AUSSCHLUESSE, ...ARBEITSZIMMER_KOSTEN_AUSSCHLUESSE }), ...rest });
const JAHR = { von: "2026-01-01", bis: "2026-12-31" };
const beleg = (id: string, kosten: string, brutto: string, zeitraum: Felder | null = JAHR, rest: Felder = {}): Felder =>
  ({ id, text: id, art: "ausgabe", kategorie: "arbeitszimmer", arbeitszimmer: { raum: "zimmer", kosten, ...(zeitraum ? { zeitraum } : {}) }, steuerfall: "ohne-umsatzsteuer", netto: brutto, ...am("2026-06-15"), ...rest });
const tage = (n: number, von?: string, bis?: string): Felder => ({ id: "h", text: "Homeoffice", art: "homeoffice", tage: n, ...(von ? { zeitraum: { von, bis } } : {}) });
const lies = (arbeitszimmer: Felder | undefined, buchungen: Felder[], firma: Felder = IST, jahr = 2026) =>
  leseBuchhaltung(JSON.stringify({ format: "steuern-buchungen/1", jahr, firma, arbeitszimmer, buchungen })).buchhaltung;
const rechne = (...a: Parameters<typeof lies>) => berechneEuer(lies(...a));
const felder = (...a: Parameters<typeof lies>) => kzEuer(rechne(...a));

test("Jahrespauschale: gekürzt nur um volle Monate ohne Mittelpunkt", () => {
  const von = (v: string, bis: string | null = null) => felder(pauschale([{ ...RAUM, von: v, bis }]), [])["172"];
  assert.equal(von("2025-01-01"), "1260,00");
  // Beispiel im BMF-Schreiben, Rn. 21: ab 15. Juni, 7 Monate × 105
  assert.equal(von("2026-06-15"), "735,00");
  assert.equal(von("2026-06-30"), "735,00");
  assert.equal(von("2026-07-01"), "630,00");
  assert.equal(von("2026-01-01", "2026-08-31"), "840,00");
  assert.equal(von("2026-01-01", "2026-09-01"), "945,00");
  assert.equal(von("2026-12-31"), "105,00");
  assert.equal(felder(pauschale([{ ...RAUM, von: "2025-06-15" }]), [], IST, 2025)["172"], "735,00");
});

test("Jahrespauschale nach einem Umzug: kein Monat doppelt, leere Monate fehlen", () => {
  const raeume = (bis: string, von: string) => [{ ...RAUM, bis }, { ...RAUM, id: "neu", von }];
  assert.equal(felder(pauschale(raeume("2026-03-10", "2026-03-20")), [])["172"], "1260,00");
  // April fehlt ganz: 11 × 105
  const e = rechne(pauschale(raeume("2026-03-10", "2026-05-20")), []);
  assert.equal(kzEuer(e)["172"], "1155,00");
  assert.deepEqual(e.arbeitszimmer?.anteile, [{ id: "zimmer", betragCent: 31500 }, { id: "neu", betragCent: 84000 }]);
  bricht(() => lies(pauschale(raeume("2026-03-20", "2026-03-20")), []), /überschneiden sich/);
});

test("Tagespauschale nur in Monaten ohne Jahrespauschale", () => {
  const ab = pauschale([{ ...RAUM, von: "2026-06-15" }]);
  // 60 × 6 = 360
  const f = felder(ab, [tage(60, "2026-01-01", "2026-05-31")]);
  assert.deepEqual([f["172"], f["163"]], ["735,00", "360,00"]);
  bricht(() => lies(ab, [tage(60, "2026-01-01", "2026-06-01")]), /überschneidet sich mit dem Arbeitszimmer \(ab 01\.06\.2026\)/);
  bricht(() => lies(ab, [tage(60)]), /braucht die Tagespauschale einen „zeitraum“/);
  // Bei den Kosten zählt der Tag, nicht der Monat
  const kosten = echt([{ ...RAUM, von: "2026-06-15" }]);
  assert.equal(felder(kosten, [tage(60, "2026-01-01", "2026-06-14")])["163"], "360,00");
  bricht(() => lies(kosten, [tage(60, "2026-01-01", "2026-06-15")]), /An diesen Tagen/);
});

test("Tagespauschale: Höchstbetrag und Zahl der Tage", () => {
  assert.equal(felder(undefined, [tage(210)])["163"], "1260,00");
  assert.equal(felder(undefined, [tage(211)])["163"], "1260,00");
  assert.equal(felder(undefined, [tage(31, "2026-01-01", "2026-01-31")])["163"], "186,00");
  bricht(() => lies(undefined, [tage(32, "2026-01-01", "2026-01-31")]), /32 Tage passen nicht in den Zeitraum mit 31 Tagen/);
  bricht(() => lies(undefined, [tage(200), { ...tage(166), id: "h2" }]), /zusammen 366 Tage eingetragen, möglich sind nur 365/);
  assert.equal(felder(undefined, [tage(20, "2026-01-01", "2026-01-31"), { ...tage(11, "2026-01-01", "2026-01-31"), id: "h2" }])["163"], "186,00");
  bricht(() => lies(undefined, [tage(20, "2026-01-01", "2026-01-31"), { ...tage(12, "2026-01-01", "2026-01-31"), id: "h2" }]), /Vom 01\.01\.2026 bis 31\.01\.2026 sind zusammen 32 Tage/);
  bricht(() => lies(undefined, [tage(366)]), /möglich sind nur 365/);
  bricht(() => lies(undefined, [tage(5, "2025-12-20", "2026-01-31")]), /muss in 2026 liegen/);
});

test("Kosten bei Miete: Fläche und Tage", () => {
  // 20 % von 10.800
  assert.equal(felder(echt(), [beleg("miete", "miete", "10800,00")])["172"], "2160,00");
  // Ab 1. Juli 184 von 365 Tagen: 10.950 × 20 % × 184/365 = 1.104
  const juli = echt([{ ...RAUM, von: "2026-07-01" }]);
  assert.equal(felder(juli, [beleg("miete", "miete", "10950,00")])["172"], "1104,00");
  // Angefangener Monat: 900 × 20 % × 16/30 = 96
  const mitte = echt([{ ...RAUM, von: "2026-06-15" }]);
  assert.equal(felder(mitte, [beleg("miete", "miete", "900,00", { von: "2026-06-01", bis: "2026-06-30" })])["172"], "96,00");
  // Renovierung und Ausstattung nur für das Zimmer zählen ganz
  assert.equal(felder(echt(), [beleg("farbe", "renovierung", "300,00", null), beleg("lampe", "ausstattung", "800,00", null)])["172"], "1100,00");
  bricht(() => lies(echt(), [beleg("lampe", "ausstattung", "800,01", null)]), /über mehrere Jahre abgeschrieben/);
  bricht(() => lies(juli, [beleg("miete", "miete", "900,00", { von: "2026-06-01", bis: "2026-06-30" })]), /nicht in die Zeit/);
  bricht(() => lies(juli, [beleg("farbe", "renovierung", "300,00", null)]), /nicht in die Zeit/);
  // Umzug: jede Wohnung mit ihrer Fläche. 900 × 20 % + 1.000 × 10/80 = 180 + 125
  const umzug = echt([{ ...RAUM, bis: "2026-06-30" }, { ...RAUM, id: "neu", von: "2026-07-01", flaeche: "10,00", wohnflaeche: "80,00" }]);
  const neu = { ...beleg("m2", "miete", "1000,00"), arbeitszimmer: { raum: "neu", kosten: "miete", zeitraum: { von: "2026-07-01", bis: "2026-07-31" } } };
  assert.equal(felder(umzug, [beleg("m1", "miete", "900,00", { von: "2026-06-01", bis: "2026-06-30" }), neu])["172"], "305,00");
});

test("Jahreswechsel: Abrechnung für das Vorjahr und Miete im Voraus", () => {
  const nachzahlung = [beleg("abrechnung", "energie", "300,00", { von: "2025-01-01", bis: "2025-12-31" })];
  bricht(() => lies(echt(), nachzahlung), /vorjahrMitKosten/);
  assert.equal(felder(echt([RAUM], { vorjahrMitKosten: true }), nachzahlung)["172"], "60,00");
  // Miete für Januar 2027, fällig am Samstag 02.01.2027, gezahlt am 30.12.2026: regelmäßig wiederkehrend, zählt erst 2027
  const januar = beleg("januar", "miete", "900,00", { von: "2027-01-01", bis: "2027-01-31" }, { ...am("2026-12-30"), wiederkehrend: { gehoertZuJahr: 2027, faelligkeit: "2027-01-02" } });
  assert.equal(felder(echt(), [januar])["172"], undefined);
});

test("Vorsteuer: Anteil nach Fläche, unabhängig vom Weg in der Einkommensteuer", () => {
  const strom = beleg("strom", "energie", "1000,00", JAHR, { steuerfall: "inland-19", steuer: "190,00" });
  // 20 % von 1.190 = 238, davon 38 Vorsteuer
  const kosten = felder(echt(), [strom]);
  assert.deepEqual([kosten["172"], kosten["185"], kosten["162"]], ["200,00", "38,00", undefined]);
  const p = felder(pauschale(), [strom]);
  assert.deepEqual([p["172"], p["185"], p["162"]], ["1260,00", "38,00", "200,00"]);
  for (const z of [echt(), pauschale()]) assert.equal(kz(berechneVoranmeldung(lies(z, [strom]), "2026-Q2"))["66"], "38,00");
  // Kleinunternehmer und „vorsteuerabzug“: false: die Umsatzsteuer gehört zu den Kosten
  assert.equal(felder(echt(), [strom], KLEIN)["172"], "238,00");
  assert.equal(felder(echt(), [{ ...strom, vorsteuerabzug: false }])["172"], "238,00");
  bricht(() => lies(echt([RAUM], { auchAndereTaetigkeit: true }), [strom]), /auch für eine andere Tätigkeit/);
  bricht(() => lies(echt(), [{ ...strom, steuerfall: "13b-eu-19", steuer: undefined }]), /§ 13b/);
  // Strom wird auch unter 10 % geteilt: 6 von 75 m² = 8 % von 190 = 15,20
  const klein = { ...RAUM, flaeche: "6,00", wohnflaeche: "75,00" };
  assert.equal(felder(echt([klein]), [strom])["185"], "15,20");
  const dach = { ...strom, arbeitszimmer: { raum: "zimmer", kosten: "reparatur", zeitraum: JAHR } };
  bricht(() => lies(echt([klein]), [dach]), /kleiner als 10 %/);
  // 2027 gibt es nur die Umsatzsteuer
  const j27 = { ...strom, ...am("2027-06-15"), arbeitszimmer: { raum: "zimmer", kosten: "energie", zeitraum: { von: "2027-01-01", bis: "2027-12-31" } } };
  assert.equal(kz(berechneVoranmeldung(lies(echt(), [j27], IST, 2027), "2027-Q2"))["66"], "38,00");
});

test("Eigenes Haus 2025: auch Zinsen, Grundsteuer und Abschreibung", () => {
  const J25 = { von: "2025-01-01", bis: "2025-12-31" };
  const b25 = (id: string, kosten: string, brutto: string) => beleg(id, kosten, brutto, J25, am("2025-06-15"));
  const alle = [b25("z", "zinsen", "4000,00"), b25("g", "hauskosten", "500,00"), b25("s", "energie", "2400,00")];
  const mit = (fertigstellungsjahr: number, uebergang: string, rest: Felder = {}) => echt([{ ...HAUS, gebaeude: { kosten: "240000,00", fertigstellungsjahr, uebergang }, ...rest }]);
  // 15 %: 600 + 75 + 360 = 1.035
  const ohne = rechne(echt([HAUS]), alle, IST, 2025);
  assert.equal(kzEuer(ohne)["172"], "1035,00");
  assert.ok(ohne.hinweise.some((h) => /Abschreibung des Gebäudes fehlt/.test(h)));
  // Dazu Abschreibung 2 % von 240.000 = 4.800, 15 % = 720
  assert.equal(felder(mit(1995, "2015-05-01"), alle, IST, 2025)["172"], "1755,00");
  // vor 1925 2,5 %: 900, ab 2023 3 %: 1.080
  assert.equal(felder(mit(1920, "2015-05-01"), [], IST, 2025)["172"], "900,00");
  assert.equal(felder(mit(2023, "2023-05-01"), [], IST, 2025)["172"], "1080,00");
  // Seit Juli 1975 sind 49,5 Jahre = 99 % verbraucht, Rest 2.400, 15 % = 360
  assert.equal(felder(mit(1960, "1975-07-01"), [], IST, 2025)["172"], "360,00");
  // Ab 1. Juli 184 von 365 Tagen: 720 × 184/365 = 362,958… → 362,96
  assert.equal(felder(mit(1995, "2015-05-01", { von: "2025-07-01" }), [], IST, 2025)["172"], "362,96");
  bricht(() => lies(mit(2020, "2025-03-01"), [], IST, 2025), /Kauf oder Bau in 2025/);
});

test("Eigenes Haus ab 2026: nur Verbrauch, Pauschale mit offener Frage", () => {
  assert.equal(felder(echt([HAUS]), [beleg("s", "energie", "2400,00"), beleg("r", "reinigung", "400,00")])["172"], "420,00");
  for (const k of ["zinsen", "hauskosten", "reparatur"]) bricht(() => lies(echt([HAUS]), [beleg("x", k, "1000,00")]), /ab 2026 nicht abziehbar/);
  bricht(() => lies(echt([HAUS]), [beleg("x", "renovierung", "100,00", null)]), /ab 2026 nicht abziehbar/);
  bricht(() => lies(echt([{ ...HAUS, gebaeude: { kosten: "240000,00", fertigstellungsjahr: 1995, uebergang: "2015-05-01" } }]), []), /Ab 2026 zählt die Abschreibung nicht mehr/);
  const e = rechne(pauschale([HAUS]), []);
  assert.equal(kzEuer(e)["172"], "1260,00");
  assert.ok(e.hinweise.some((h) => /Offen ist, ob die Jahrespauschale.*Sicher ist die Tagespauschale/.test(h)));
  const offen = /Jahrespauschale ginge, hier 1\.260,00 €, ist im eigenen Haus ab 2026 ungeklärt.*Sicher ist die Tagespauschale: 6,00 €/;
  assert.ok(rechne(echt([HAUS]), []).hinweise.some((h) => offen.test(h)));
  for (const h of [...rechne(echt(), []).hinweise, ...rechne(echt([HAUS]), [], IST, 2025).hinweise]) assert.doesNotMatch(h, /ungeklärt/);
  // Neben der Pauschale zählt nur die Vorsteuer: 15 % von 190 = 28,50. Der Rest von 150 steht bei „nicht abziehbar“.
  const dach = beleg("dach", "reparatur", "1000,00", JAHR, { steuerfall: "inland-19", steuer: "190,00" });
  const f = felder(pauschale([HAUS]), [dach]);
  assert.deepEqual([f["172"], f["185"], f["162"]], ["1260,00", "28,50", "150,00"]);
});

test("Eigenes Haus: 30 m² oder 40.000 €", () => {
  const mit = (flaeche: string, wert?: string) => () => lies(pauschale([{ ...HAUS, flaeche, wert }]), []);
  assert.doesNotThrow(mit("30,00"));
  bricht(mit("30,01"), /Trag „wert“ ein/);
  assert.doesNotThrow(mit("30,01", "40000,00"));
  bricht(mit("30,01", "40000,01"), /gehört es zum Betriebsvermögen/);
  // Bis 30 m² kommt es auf den Wert nicht an
  assert.doesNotThrow(mit("30,00", "90000,00"));
  bricht(() => lies(pauschale([{ ...HAUS, nieBetriebsvermoegen: false }]), []), /gehörte schon zum Betriebsvermögen/);
});

test("Mietvertrag zu zweit: Teil für das Zimmer ganz, höchstens die halbe Miete", () => {
  const miete = [beleg("m", "miete", "12000,00")];
  const mit = (rest: Felder) => echt([{ ...RAUM, allein: false, ...rest }]);
  // 20 % von 12.000, weniger als die eigene Hälfte von 6.000
  assert.equal(felder(mit({ mitmieter: "ehepartner" }), miete)["172"], "2400,00");
  // Genau die halbe Wohnung, dann 40 von 62,50 m² = 64 %: Es bleibt bei 6.000
  assert.equal(felder(mit({ mitmieter: "ehepartner", flaeche: "31,25" }), miete)["172"], "6000,00");
  const gross = { mitmieter: "ehepartner", flaeche: "40,00" };
  const e = rechne(mit(gross), miete);
  assert.equal(kzEuer(e)["172"], "6000,00");
  assert.match(e.arbeitszimmer?.rechenweg.join() ?? "", /höchstens die Hälfte/);
  assert.equal(felder(echt([{ ...RAUM, flaeche: "40,00" }]), miete)["172"], "7680,00");
  // Ab 1. Juli: 10.950 × 1/2 × 184/365 = 2.760
  assert.equal(felder(mit({ ...gross, von: "2026-07-01" }), [beleg("m", "miete", "10950,00")])["172"], "2760,00");
  // Strom hängt am Verbrauch, nicht am Vertrag: 64 % von 1.000
  assert.equal(felder(mit(gross), [beleg("s", "energie", "1000,00")])["172"], "640,00");
  const partner = rechne(mit({ mitmieter: "partner", mieteZurHaelfte: true }), miete);
  assert.equal(kzEuer(partner)["172"], "2400,00");
  assert.ok(partner.hinweise.some((h) => /unverheirateten Paaren.*noch nicht entschieden/.test(h)));
  assert.ok(!e.hinweise.some((h) => /unverheiratet/.test(h)));
  bricht(() => lies(mit({ mitmieter: "partner", mieteZurHaelfte: false }), miete), /weniger als die Hälfte der Miete/);
  bricht(() => lies(mit({ mitmieter: "partner" }), miete), /„mieteZurHaelfte“ fehlt/);
  bricht(() => lies(mit({ mitmieter: "andere" }), miete), /Wohngemeinschaft/);
  bricht(() => lies(mit({}), miete), /fehlt „mitmieter“/);
  bricht(() => lies(echt([{ ...RAUM, mitmieter: "ehepartner" }]), miete), /nur mit „allein“: false/);
  bricht(() => lies(mit(gross), [beleg("r", "reparatur", "100,00")]), /buchst du als „miete“/);
  bricht(() => lies(mit(gross), [beleg("m", "miete", "1000,00", JAHR, { steuerfall: "inland-19", steuer: "190,00" })]), /„vorsteuerabzug“: false/);
});

test("Nach dem Auszug: Die Abrechnung für die alte Wohnung zählt noch", () => {
  const alt = { ...RAUM, bis: "2025-12-31" };
  const abrechnung = [beleg("heizung", "energie", "300,00", { von: "2025-01-01", bis: "2025-12-31" })];
  const e = rechne(echt([alt], { vorjahrMitKosten: true }), [...abrechnung, tage(100)]);
  // 20 % von 300, dazu 100 Tage
  assert.deepEqual([kzEuer(e)["172"], kzEuer(e)["163"]], ["60,00", "600,00"]);
  assert.ok(!e.hinweise.some((h) => /Jahrespauschale, hier/.test(h)));
  bricht(() => lies(echt([alt]), abrechnung), /vorjahrMitKosten/);
  bricht(() => lies(echt([alt]), []), /Kein Raum gilt in 2026.*Abrechnung der Heizung/);
});

test("Welche Tage zählen: Der Hinweis nennt auch den Fall ohne anderen Arbeitsplatz", () => {
  const platz = /dauerhaft keinen anderen Platz/;
  const fahrt: Felder = { id: "k", text: "Kunde", art: "kilometer", kilometer: 100 };
  assert.equal(rechne(undefined, [tage(10)]).hinweise.filter((h) => platz.test(h)).length, 1);
  assert.equal(rechne(undefined, [tage(10), fahrt]).hinweise.filter((h) => platz.test(h) && /Kundentermin/.test(h)).length, 1);
  assert.ok(!rechne(undefined, []).hinweise.some((h) => platz.test(h)));
});

test("Gemeinsame Wohnung: Verbrauch und Jahrespauschale gehen immer", () => {
  const paar = { ...HAUS, allein: false };
  assert.equal(felder(echt([paar]), [beleg("s", "energie", "1200,00")])["172"], "180,00");
  assert.equal(felder(echt([{ ...RAUM, allein: false }]), [beleg("s", "energie", "1200,00")])["172"], "240,00");
  bricht(() => lies(echt([paar]), [beleg("z", "zinsen", "1200,00", { von: "2025-01-01", bis: "2025-12-31" }, am("2025-06-15"))], IST, 2025), /nur, soweit du es selbst schuldest/);
  bricht(() => lies(echt([{ ...RAUM, allein: undefined }]), [beleg("m", "miete", "1200,00")]), /fehlt „allein“/);
  assert.equal(felder(pauschale([paar]), [])["172"], "1260,00");
});

test("Kein Arbeitszimmer: Jede Frage braucht eine Antwort, Ja bricht ab", () => {
  for (const f of Object.keys({ ...ARBEITSZIMMER_AUSSCHLUESSE, ...ARBEITSZIMMER_KOSTEN_AUSSCHLUESSE })) {
    const fragen = echt()["ausschluss"] as Felder;
    bricht(() => lies(echt([RAUM], { ausschluss: { ...fragen, [f]: true } }), []), /nicht als Arbeitszimmer/);
    bricht(() => lies(echt([RAUM], { ausschluss: { ...fragen, [f]: undefined } }), []), new RegExp(`„${f}“ fehlt`));
  }
  bricht(() => lies(echt([RAUM], { ausschluss: { ...(echt()["ausschluss"] as Felder), auchPrivat: true } }), []), /gibt es dann die Tagespauschale/);
});

test("Widersprüche und fehlende Angaben brechen ab", () => {
  bricht(() => lies(undefined, [beleg("m", "miete", "900,00")]), /fehlt der Abschnitt „arbeitszimmer“/);
  bricht(() => lies(echt(), [{ ...beleg("m", "miete", "900,00"), arbeitszimmer: undefined }]), /gehört das Feld „arbeitszimmer“/);
  bricht(() => lies(echt(), [{ ...beleg("m", "miete", "900,00"), kategorie: "miete" }]), /nur bei der Kategorie/);
  bricht(() => lies(echt(), [beleg("m", "miete", "900,00", null)]), /„zeitraum“ fehlt/);
  bricht(() => lies(echt(), [beleg("m", "zinsen", "900,00")]), /nur bei der eigenen Wohnung/);
  bricht(() => lies(echt([{ ...RAUM, flaeche: undefined }]), [beleg("m", "miete", "900,00")]), /„flaeche“ und „wohnflaeche“/);
  bricht(() => lies(echt([{ ...RAUM, flaeche: "62,50" }]), []), /kleiner sein als „wohnflaeche“/);
  bricht(() => lies(pauschale([{ ...RAUM, bis: undefined }]), []), /„bis“ fehlt/);
  bricht(() => lies(pauschale([{ ...RAUM, bis: "2025-12-31" }]), []), /Kein Raum gilt in 2026/);
  bricht(() => lies(pauschale(), [], { ...IST, gruendung: "2026-04-10" }), /vor dem Beginn der Tätigkeit am 10\.04\.2026/);
  bricht(() => lies(pauschale(), [], { ...IST, ende: "2026-08-31" }), /Die Tätigkeit endet am 31\.08\.2026/);
  // Beginn mitten im Jahr: April bis Dezember = 9 × 105
  assert.equal(felder(pauschale([{ ...RAUM, von: "2026-04-10" }]), [], { ...IST, gruendung: "2026-04-10" })["172"], "945,00");
  for (const rechtsform of ["gbr", "ug", "gmbh"]) bricht(() => lies(pauschale(), [], { ...IST, rechtsform }), /Arbeitszimmer/);
  const vermieter = { ...IST, rechtsform: "vermieter", weitereTaetigkeit: false };
  bricht(() => lies(pauschale(), [], vermieter), /Arbeitszimmer gibt es bei „vermieter“ nicht/);
  bricht(() => lies(undefined, [beleg("a", "miete", "100,00")], vermieter), /Arbeitszimmer gibt es bei „vermieter“ nicht/);
  bricht(() => lies(pauschale(), [{ ...tage(1, "2026-01-01", "2026-01-31"), id: "zimmer" }]), /„id“ gibt es mehrfach/);
});

test("Beispiel: Ergebnisse wie in beispiel/README.md", () => {
  const b = leseBuchhaltung(readFileSync(new URL("../../../beispiel/arbeitszimmer-2026.json", import.meta.url), "utf8")).buchhaltung;
  const e = berechneEuer(b);
  const f = kzEuer(e);
  assert.deepEqual([f["172"], f["185"], f["163"], e.gewinnCent], ["2112,44", "93,56", "300,00", 2605400]);
  assert.equal(kz(berechneVoranmeldung(b, "2026-Q4"))["66"], "17,56");
});

test("Gewerbesteuer: Miete und Zinsen des Zimmers zählen bei der Hinzurechnung mit", () => {
  const angaben = (rest: Felder = {}) => leseGewerbesteuerangaben(JSON.stringify({ ...JSON.parse(readFileSync(new URL("../../../beispiel/gewerbesteuer-2025.json", import.meta.url), "utf8")), betrieb: "Test (erfunden)", ...rest }));
  const J25 = { von: "2025-01-01", bis: "2025-12-31" };
  const posten = (z: Felder, kosten: string) => berechneGewerbesteuererklaerung(lies(z, [beleg("x", kosten, "12000,00", J25, am("2025-06-15"))], { ...IST, rechtsform: "einzelunternehmen", voranmeldung: "befreit" }, 2025), angaben()).finanzierung.posten.map((p) => [p.betragCent, p.zaehltCent]);
  // 20 % von 12.000 Miete = 2.400, die Hälfte zählt
  assert.deepEqual(posten(echt(), "miete"), [[240000, 120000]]);
  // 15 % von 12.000 Zinsen = 1.800, alles zählt
  assert.deepEqual(posten(echt([HAUS]), "zinsen"), [[180000, 180000]]);
});

test("Betrieb aufgegeben: Das Zimmer endet spätestens am selben Tag", () => {
  const a = leseAufgabe(JSON.stringify({
    format: "steuern-aufgabe/1", jahr: 2026, aufgabe: "2026-10-31", gegenstaende: [], kosten: [], vollstaendig: true, umsatzsteuerVorjahreOffen: "0,00", hatPersonal: false,
    freibetrag: { geburtstag: "1985-05-05", dauerndBerufsunfaehig: false, schonGenutzt: false }, ausschluss: nein(AUFGABE_AUSSCHLUESSE),
  }));
  const bis = (tag: string | null) => berechneAufgabe(a, lies(pauschale([{ ...RAUM, bis: tag }]), []));
  // 10 × 105
  assert.equal(bis("2026-10-31").euer.gewinnCent, -105000);
  for (const t of ["2026-11-01", null]) bricht(() => bis(t), /noch nach der Aufgabe/);
});

test("Gutschrift mindert die Kosten, andere Teilungen gehen daneben nicht", () => {
  const strom = beleg("strom", "energie", "1000,00", JAHR, { steuerfall: "inland-19", steuer: "190,00" });
  const gutschrift = beleg("gutschrift", "energie", "-100,00", JAHR, { steuerfall: "inland-19", steuer: "-19,00", korrektur: true });
  // 20 % von 900 und von 171
  const f = felder(echt(), [strom, gutschrift]);
  assert.deepEqual([f["172"], f["185"]], ["180,00", "34,20"]);
  bricht(() => lies(echt(), [{ ...strom, gemischteNutzung: { gegenstand: "vertrag", betrieblichProzent: 50 } }]), /„gemischteNutzung“ wird bei der Kategorie „arbeitszimmer“ nicht unterstützt/);
  bricht(() => lies(echt(), [{ ...strom, zahlbetrag: "700,00" }]), /„zahlbetrag“ gibt es nur/);
  bricht(() => lies(echt(), [{ ...strom, fahrzeug: "auto" }]), /„fahrzeug“ passt nicht/);
});
