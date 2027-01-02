import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { leseAbschlussangaben, leseHolding, leseVorjahr, umfang, uebernehmeAbschluss, unterstuetzteJahre, vergleicheVorjahr, type Vorjahresuebernahme, type Vorjahresvergleich } from "../src/index.ts";
import { ladeWissen } from "../src/gemeinsam/wissen.ts";
import { zielkonto } from "../src/vorjahr/abschluss.ts";
import { auffaelligWeil, vergleichbareJahre } from "../src/vorjahr/erklaerung.ts";
import { ABSCHLUSS_AUSSCHLUESSE, ERKLAERUNG_AUSSCHLUESSE } from "../src/vorjahr/format.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const beispiel = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const alsFelder = (text: string): Felder => JSON.parse(text) as Felder;
const q = (seite = 1): Felder => ({ datei: "alt.pdf", seite });

// --- Abschluss -------------------------------------------------------------------------------------------------------

const zeile = (posten: string, betrag: string, ...konten: [ziel: string, betrag: string][]): Felder => ({
  posten, text: `Posten ${posten}`, betrag, quelle: q(), konten: konten.map(([ziel, b]) => ({ konto: `A${ziel}`, name: `Alt ${ziel}`, ziel, betrag: b, quelle: q(2) })),
});
const wert = (betrag: string): Felder => ({ betrag, quelle: q() });
const guv = (...z: [art: string, betrag: string][]): Felder[] => z.map(([art, betrag]) => ({ art, text: art, betrag, quelle: q(3) }));
const keinAusschluss = Object.fromEntries(Object.keys(ABSCHLUSS_AUSSCHLUESSE).map((k) => [k, false]));
const WEITERE: Felder = { verlustvortragKoerperschaftsteuer: wert("0,00"), verlustvortragGewerbesteuer: wert("0,00"), einlagekonto: wert("0,00"), arbeitnehmer: { anzahl: 0, quelle: q() } };

/** Bank 26.000 = Stammkapital 25.000 + Gewinn 1.000. Umsatz 5.000 − Kosten 4.000 = 1.000. */
const bilanz = (aktiva: Felder[], summeAktiva: string, passiva: Felder[], summePassiva = summeAktiva): Felder => ({ aktiva, summeAktiva: wert(summeAktiva), passiva, summePassiva: wert(summePassiva) });
const GRUND: Felder = {
  format: "steuern-vorjahr/1", art: "abschluss", jahr: 2025, firma: "Test GmbH (erfunden)", rechtsform: "gmbh", fuer: "gmbh", ausschluss: keinAusschluss,
  bilanz: bilanz([zeile("B.IV", "26000,00", ["1500", "26000,00"])], "26000,00", [zeile("A.I", "25000,00", ["2000", "25000,00"]), zeile("A.V", "1000,00", ["2030", "1000,00"])]),
  guv: guv(["umsatz", "5000,00"], ["aufwand", "4000,00"]), jahresergebnis: wert("1000,00"), einstellungRuecklage: null, weitere: WEITERE,
};
const uebernimm = (rest: Felder = {}): Vorjahresuebernahme => {
  const d = leseVorjahr(JSON.stringify({ ...GRUND, ...rest }));
  return d.art === "abschluss" ? uebernehmeAbschluss(d) : assert.fail("falsche Art");
};

test("Abschluss: das Beispiel ergibt genau den Abschnitt „vorjahr“ der Abschlussdatei 2026", () => {
  const u = uebernimm(alsFelder(beispiel("vorjahr-gmbh-2025.json")));
  const abschluss = alsFelder(beispiel("gmbh-abschluss-2026.json"));
  const { abgegrenzt, steuernErledigt, stammkapitalLautVertrag, ...erwartet } = abschluss["vorjahr"] as Felder;
  assert.deepEqual(u.vorjahr, erwartet);
  // Zusammen mit den drei offenen Angaben liest der Jahresabschluss die Datei.
  const fertig = leseAbschlussangaben(JSON.stringify({ ...abschluss, vorjahr: { ...u.vorjahr, abgegrenzt, steuernErledigt, stammkapitalLautVertrag } }));
  assert.equal(fertig.vorjahr.salden.get("1500"), 3_000_000);
  // Ohne sie bricht er ab, statt 0 anzunehmen.
  bricht(() => leseAbschlussangaben(JSON.stringify({ ...abschluss, vorjahr: u.vorjahr })), /stammkapitalLautVertrag[\s\S]*abgegrenzt[\s\S]*steuernErledigt/);
  assert.match(u.offen.join("\n"), /abgegrenzt[\s\S]*steuernErledigt[\s\S]*rueckstellungen[\s\S]*darlehen[\s\S]*buchwertVorjahr[\s\S]*Offene Rechnungen/);
});

test("Abschluss: zwei alte Konten auf einem neuen, jedes mit Fundstelle", () => {
  const u = uebernimm(alsFelder(beispiel("vorjahr-gmbh-2025.json")));
  const bank = u.konten.find((k) => k.ziel === "1500");
  assert.equal(bank?.betragCent, 3_000_000); // 412,50 + 29.587,50
  assert.deepEqual(bank?.herkunft.map((h) => [h.konto, h.betragCent, h.quelle]), [["1600", 41_250, { datei: "abschluss-2025.pdf", seite: 6 }], ["1800", 2_958_750, { datei: "abschluss-2025.pdf", seite: 6 }]]);
  for (const k of u.konten) for (const h of k.herkunft) assert.ok(h.quelle.seite >= 1 && h.quelle.datei !== "");
  for (const w of u.werte) assert.ok(w.quellen.length > 0 || w.grund !== null, w.feld);
  assert.deepEqual(u.werte.find((w) => w.feld === "umsatz")?.quellen, [{ datei: "abschluss-2025.pdf", seite: 4 }]);
});

test("Abschluss: ein Cent Unterschied bricht an jeder Stelle ab", () => {
  const akt = (posten: string, konto: string): Felder[] => [zeile("B.IV", posten, ["1500", konto])];
  const pas = (GRUND["bilanz"] as Felder)["passiva"] as Felder[];
  bricht(() => uebernimm({ bilanz: bilanz(akt("26000,00", "25999,99"), "26000,00", pas) }), /Konten in „Posten B\.IV“ und Posten: 25\.999,99 € gegen 26\.000,00 €, Unterschied 0,01 €/);
  bricht(() => uebernimm({ bilanz: bilanz(akt("26000,00", "26000,00"), "26000,01", pas, "26000,00") }), /Posten der Aktiva und gedruckte Summe[\s\S]*Summe Aktiva und Summe Passiva/);
  bricht(() => uebernimm({ bilanz: bilanz(akt("26000,00", "26000,00"), "26000,00", pas, "25999,99") }), /Posten der Passiva und gedruckte Summe/);
  bricht(() => uebernimm({ guv: guv(["umsatz", "5000,01"], ["aufwand", "4000,00"]) }), /Erträge minus Aufwendungen und gedrucktes Jahresergebnis: 1\.000,01 € gegen 1\.000,00 €/);
  bricht(() => uebernimm({ guv: guv(["umsatz", "5000,01"], ["aufwand", "4000,00"]), jahresergebnis: wert("1000,01") }), /Jahresergebnis und Konto 2030: 1\.000,01 € gegen 1\.000,00 €/);
});

test("Abschluss: falsches Zielkonto bricht ab", () => {
  const mit = (posten: string, ziel: string): Felder => ({ bilanz: bilanz([zeile(posten, "26000,00", [ziel, "26000,00"])], "26000,00", (GRUND["bilanz"] as Felder)["passiva"] as Felder[]) });
  bricht(() => uebernimm(mit("B.IV", "9999")), /Zielkonto 9999 gibt es nicht/);
  bricht(() => uebernimm(mit("B.IV", "4000")), /Zielkonto 4000 gibt es nicht/);
  bricht(() => uebernimm(mit("B.IV", "2040")), /Zielkonto 2040 gibt es nicht/);
  bricht(() => uebernimm(mit("B.IV", "2200")), /andere Seite/);
  bricht(() => uebernimm(mit("B.I", "1500")), /Zielkonto 1500 gehört zu B\.IV/);
  // Kleinstgesellschaft: nur Buchstaben
  assert.equal(uebernimm(mit("B", "1500")).konten[0]?.ziel, "1500");
  bricht(() => uebernimm(mit("A", "1500")), /gehört zu B\.IV/);
  bricht(() => uebernimm(mit("E", "1500")), /Erlaubt: A, A\.I/);
});

test("Abschluss: Verlust, Bilanzgewinn und negatives Eigenkapital", () => {
  // Bank 21.000 = 25.000 + Vortrag 1.000 − Verlust 5.000
  const verlust = uebernimm({
    bilanz: bilanz([zeile("B.IV", "21000,00", ["1500", "21000,00"])], "21000,00", [zeile("A.I", "25000,00", ["2000", "25000,00"]), zeile("A", "-4000,00", ["2020", "1000,00"], ["2030", "-5000,00"])]),
    guv: guv(["umsatz", "2000,00"], ["aufwand", "7000,00"]), jahresergebnis: wert("-5000,00"),
  });
  assert.deepEqual(verlust.vorjahr["salden"], { 1500: "21000,00", 2000: "25000,00", 2020: "1000,00", 2030: "-5000,00" });
  bricht(() => uebernimm({
    bilanz: bilanz([zeile("B.IV", "0,00", ["1500", "0,00"])], "0,00", [zeile("A.I", "25000,00", ["2000", "25000,00"]), zeile("A.V", "-25000,01", ["2030", "-25000,01"]), zeile("C", "0,01", ["2200", "0,01"])]),
    guv: guv(["aufwand", "25000,01"]), jahresergebnis: wert("-25000,01"),
  }), /Eigenkapital ist negativ \(-0,01 €\)/);
  bricht(() => uebernimm({
    bilanz: bilanz([zeile("B.IV", "26500,00", ["1500", "26500,00"]), zeile("B.II", "-500,00", ["1200", "-500,00"])], "26000,00", (GRUND["bilanz"] as Felder)["passiva"] as Felder[]),
  }), /Konto 1200: Der Saldo wäre -500,00 €/);
});

test("Abschluss: Stammkapital der GmbH an der Grenze", () => {
  const mit = (kapital: string, gewinn: string, rest: Felder = {}): Felder => ({ bilanz: bilanz([zeile("B.IV", "26000,00", ["1500", "26000,00"])], "26000,00", [zeile("A.I", kapital, ["2000", kapital]), zeile("A.V", gewinn, ["2030", gewinn])]), guv: guv(["ertrag", gewinn]), jahresergebnis: wert(gewinn), ...rest });
  assert.equal(uebernimm(mit("25000,00", "1000,00")).konten.length, 3);
  bricht(() => uebernimm(mit("24999,99", "1000,01")), /mindestens 25\.000,00 €/);
  assert.match(uebernimm(mit("24999,99", "1000,01", { rechtsform: "ug" })).hinweise.join(), /250,01 € in die gesetzliche Rücklage/); // 1.000,01 / 4 = 250,0025, aufgerundet
});

test("Abschluss: offenes Stammkapital geht auf 2000, 2005 und 1350", () => {
  // Bank 13.500 + Forderung 2.500 = 25.000 − 10.000 nicht eingefordert + Gewinn 1.000
  const mit = (offen: string, eingefordert: string, bank: string, forderung: string, rest: Felder = {}): Vorjahresuebernahme => uebernimm({
    bilanz: bilanz([zeile("B.II", forderung, ["1350", forderung]), zeile("B.IV", bank, ["1500", bank])], "16000,00", [zeile("A.I", eingefordert, ["2000", "25000,00"], ["2005", offen]), zeile("A.V", "1000,00", ["2030", "1000,00"])]), ...rest,
  });
  for (const fuer of ["gmbh", "holding"]) {
    const u = mit("-10000,00", "15000,00", "13500,00", "2500,00", { fuer });
    assert.deepEqual(u.vorjahr["salden"], { 1350: "2500,00", 1500: "13500,00", 2000: "25000,00", 2005: "-10000,00", 2030: "1000,00" });
    assert.match(u.offen.join("\n"), /stammkapitalLautVertrag[\s\S]*„einlagen“: Was haben die Gesellschafter 2026/);
  }
  // Mindestens 12.500 müssen eingefordert sein (§ 7 Abs. 2 GmbHG). 25.000 − 12.500,01
  bricht(() => uebernimm({ bilanz: bilanz([zeile("B.IV", "13499,99", ["1500", "13499,99"])], "13499,99", [zeile("A.I", "12499,99", ["2000", "25000,00"], ["2005", "-12500,01"]), zeile("A.V", "1000,00", ["2030", "1000,00"])]) }), /nur 12\.499,99 € eingefordert/);
  bricht(() => uebernimm({ bilanz: bilanz([zeile("B.IV", "36000,00", ["1500", "36000,00"])], "36000,00", [zeile("A.I", "35000,00", ["2000", "25000,00"], ["2005", "10000,00"]), zeile("A.V", "1000,00", ["2030", "1000,00"])]) }), /steht mit Minus/);
  assert.doesNotMatch(uebernimm().offen.join(), /„einlagen“/);
});

test("Abschluss: gesetzliche Rücklage der UG", () => {
  // Gewinn 4.000, Verlustvortrag 1.000: ein Viertel von 3.000 = 750
  const ug = (ruecklage: string, ergebnis: string, einstellung: Felder | null): Felder => ({
    rechtsform: "ug", bilanz: bilanz([zeile("B.IV", "4000,00", ["1500", "4000,00"])], "4000,00", [zeile("A.I", "1000,00", ["2000", "1000,00"]), ...(ruecklage === "0,00" ? [] : [zeile("A.III", ruecklage, ["2015", ruecklage])]), zeile("A.IV", "-1000,00", ["2020", "-1000,00"]), zeile("A.V", ergebnis, ["2030", ergebnis])]),
    guv: guv(["umsatz", "4000,00"]), jahresergebnis: wert("4000,00"), einstellungRuecklage: einstellung,
  });
  const richtig = uebernimm(ug("750,00", "3250,00", wert("750,00")));
  assert.equal((richtig.vorjahr["salden"] as Felder)["2030"], "3250,00");
  assert.doesNotMatch(richtig.hinweise.join(), /Rücklage \(§ 5a/);
  assert.match(uebernimm(ug("749,99", "3250,01", wert("749,99"))).hinweise.join(), /gehören 750,00 €[\s\S]*eingestellt sind 749,99 €/);
  assert.match(uebernimm(ug("0,00", "4000,00", null)).hinweise.join(), /eingestellt sind 0,00 €/);
  bricht(() => uebernimm(ug("750,00", "3250,00", null)), /Jahresergebnis und Konto 2030: 4\.000,00 € gegen 3\.250,00 €/);
  bricht(() => uebernimm({ einstellungRuecklage: wert("0,00") }), /größer als 0,00/);
});

test("Abschluss: Rohergebnis lässt den Umsatz offen, fehlt er ganz, fragt die GmbH nach", () => {
  const roh = uebernimm({ guv: guv(["rohergebnis", "3000,00"], ["aufwand", "2000,00"]) });
  assert.equal("umsatz" in roh.vorjahr, false);
  assert.match(roh.offen.join(), /Rohergebnis \(§ 276 HGB\)/);
  bricht(() => uebernimm({ guv: guv(["rohergebnis", "3000,00"], ["umsatz", "0,00"], ["aufwand", "2000,00"]) }), /schließen sich aus/);
  // Vielleicht steckt er aus Versehen in „ertrag“.
  const gmbh = uebernimm({ guv: guv(["ertrag", "1000,00"]) });
  assert.equal("umsatz" in gmbh.vorjahr, false);
  assert.match(gmbh.offen.join(), /„umsatz“.*keine Zeile.*„ertrag“.*2025 keinen/);
  const null0 = uebernimm({ guv: guv(["umsatz", "0,00"], ["ertrag", "1000,00"]) });
  assert.equal(null0.vorjahr["umsatz"], "0,00");
  assert.doesNotMatch(null0.offen.join(), /„umsatz“/);
  // Bei einer Holding ist kein Umsatz der Normalfall.
  const ohne = uebernimm({ fuer: "holding", guv: guv(["ertrag", "1000,00"]) });
  assert.equal(ohne.vorjahr["umsatz"], "0,00");
  assert.match(ohne.werte.find((w) => w.feld === "umsatz")?.grund ?? "", /kein Umsatz/);
  bricht(() => uebernimm({ guv: [] }), /„guv“ ist leer/);
});

test("Abschluss: unbekannte Werte bleiben offen, 0 braucht einen Grund, alles andere eine Fundstelle", () => {
  const offen = uebernimm({ weitere: { ...WEITERE, einlagekonto: null } });
  assert.equal("einlagekonto" in offen.vorjahr, false);
  assert.match(offen.offen.join(), /„einlagekonto“.*31\.12\.2025/);
  const { einlagekonto: _, ...ohne } = WEITERE;
  bricht(() => uebernimm({ weitere: ohne }), /„einlagekonto“ fehlt/);
  bricht(() => uebernimm({ weitere: { ...WEITERE, einlagekonto: { betrag: "0,00" } } }), /Fundstelle fehlt/);
  bricht(() => uebernimm({ weitere: { ...WEITERE, einlagekonto: { betrag: "5,00", grund: "geschätzt" } } }), /„grund“ gibt es nur bei 0/);
  for (const quelle of [undefined, {}, { datei: "a.pdf" }, { datei: " ", seite: 1 }, { datei: "a.pdf", seite: 0 }, { datei: "a.pdf", seite: 1.5 }, { datei: "a.pdf", seite: "1" }]) {
    bricht(() => uebernimm({ jahresergebnis: { betrag: "1000,00", quelle } }), /Fundstelle fehlt/);
  }
});

test("Abschluss: Verlust im alten Jahr und Verlustvortrag 0 ohne Fundstelle ergibt eine Rückfrage", () => {
  // Bank 24.000 = 25.000 − 1.000
  const mit = (ergebnis: "verlust" | "gewinn", weitere: Felder): string => uebernimm(ergebnis === "gewinn" ? { weitere: { ...WEITERE, ...weitere } } : {
    bilanz: bilanz([zeile("B.IV", "24000,00", ["1500", "24000,00"])], "24000,00", [zeile("A.I", "25000,00", ["2000", "25000,00"]), zeile("A.V", "-1000,00", ["2030", "-1000,00"])]),
    guv: guv(["umsatz", "3000,00"], ["aufwand", "4000,00"]), jahresergebnis: wert("-1000,00"), weitere: { ...WEITERE, ...weitere },
  }).hinweise.join("\n");
  const null0 = { betrag: "0,00", grund: "kein Verlust" };
  assert.match(mit("verlust", { verlustvortragKoerperschaftsteuer: null0, verlustvortragGewerbesteuer: null0 }), /Verlust von 1\.000,00 €, bei „verlustvortragKoerperschaftsteuer“ und „verlustvortragGewerbesteuer“ steht aber 0/);
  assert.match(mit("verlust", { verlustvortragGewerbesteuer: null0 }), /, bei „verlustvortragGewerbesteuer“ steht/);
  // Aus einem Bescheid, noch offen oder mit Gewinn: keine Rückfrage
  assert.doesNotMatch(mit("verlust", {}), /Stimmt die 0/);
  assert.doesNotMatch(mit("verlust", { verlustvortragKoerperschaftsteuer: null, verlustvortragGewerbesteuer: null }), /Stimmt die 0/);
  assert.doesNotMatch(mit("gewinn", { verlustvortragKoerperschaftsteuer: null0 }), /Stimmt die 0/);
});

test("Abschluss: Anzahlungen, Guthaben und Löhne stehen unter „Noch offen“", () => {
  // Aktiva: 25.900 Bank + 100. Passiva: 26.000 + 100 = 26.100 Bank.
  for (const [ziel, posten] of [["1110", "B.I"], ["1310", "B.II"], ["1320", "B.II"], ["1330", "B.II"]] as const) {
    const u = uebernimm({ bilanz: bilanz([zeile(posten, "100,00", [ziel, "100,00"]), zeile("B.IV", "25900,00", ["1500", "25900,00"])], "26000,00", (GRUND["bilanz"] as Felder)["passiva"] as Felder[]) });
    assert.match(u.offen.join("\n"), new RegExp(`Anzahlungen.*31\\.12\\.2025 \\(${ziel}\\): einzeln`));
  }
  for (const ziel of ["2210", "2420", "2430"]) {
    const u = uebernimm({ bilanz: bilanz([zeile("B.IV", "26100,00", ["1500", "26100,00"])], "26100,00", [...(GRUND["bilanz"] as Felder)["passiva"] as Felder[], zeile("C", "100,00", [ziel, "100,00"])]) });
    assert.match(u.offen.join("\n"), new RegExp(`\\(${ziel}\\): einzeln`));
  }
  assert.doesNotMatch(uebernimm().offen.join("\n"), /Offene Rechnungen/);
});

test("Abschluss: jede Ausschlussfrage bricht ab, auch ohne Antwort", () => {
  for (const [feld, text] of Object.entries(ABSCHLUSS_AUSSCHLUESSE)) {
    bricht(() => uebernimm({ ausschluss: { ...keinAusschluss, [feld]: true } }), new RegExp(text.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    const { [feld]: _, ...rest } = keinAusschluss as Record<string, boolean>;
    bricht(() => uebernimm({ ausschluss: rest }), new RegExp(`„${feld}“ fehlt`));
  }
});

test("Abschluss: Holding mit Beteiligung, Darlehen und Abgrenzung", () => {
  const holding = alsFelder(beispiel("holding-2026.json"));
  const alt = holding["vorjahr"] as Felder;
  const s = alt["salden"] as Record<string, string>;
  const k = (...ziele: string[]): [string, string][] => ziele.map((z) => [z, s[z] ?? assert.fail(z)]);
  // Finanzanlagen 30.000 + 48.000 + 40.000 + 25.000 + 20.000 + 15.000 + 50.000 = 228.000. Mit 1.500 und 41.500: 271.000
  const daten: Felder = {
    fuer: "holding",
    bilanz: bilanz([zeile("A.III", "228000,00", ...k("1010", "1020", "1030", "1040", "1050", "1060", "1110")), zeile("B.II", "1500,00", ...k("1200")), zeile("B.IV", "41500,00", ...k("1500"))], "271000,00",
      [zeile("A.I", "25000,00", ...k("2000")), zeile("A.II", "200000,00", ...k("2010")), zeile("A.IV", "-6000,00", ...k("2020")), zeile("A.V", "-8500,00", ...k("2030")), zeile("B", "500,00", ...k("2110")), zeile("C", "60000,00", ...k("2300"))]),
    guv: guv(["ertrag", "1500,00"], ["aufwand", "10000,00"]), jahresergebnis: wert("-8500,00"),
    weitere: { ...WEITERE, verlustvortragKoerperschaftsteuer: wert("14200,00"), verlustvortragGewerbesteuer: wert("14200,00"), einlagekonto: wert("200000,00") },
  };
  const u = uebernimm(daten);
  const { feststellung, stammkapitalLautVertrag, ...erwartet } = alt;
  assert.deepEqual(u.vorjahr, erwartet);
  assert.equal(leseHolding(JSON.stringify({ ...holding, vorjahr: { ...u.vorjahr, feststellung, stammkapitalLautVertrag } })).vorjahr.salden.get("1110"), 5_000_000);
  assert.match(u.offen.join("\n"), /feststellung[\s\S]*beteiligungen[\s\S]*darlehen/);
  // Die Konten der Holding gibt es bei der GmbH nicht.
  bricht(() => uebernimm({ ...daten, fuer: "gmbh" }), /gehört zu|gibt es nicht/);
  // Steht etwas auf 1600, ist die steuerliche Behandlung Pflicht.
  const mit1600 = { fuer: "holding", bilanz: bilanz([zeile("B.IV", "25900,00", ["1500", "25900,00"]), zeile("C", "100,00", ["1600", "100,00"])], "26000,00", (GRUND["bilanz"] as Felder)["passiva"] as Felder[]) };
  bricht(() => uebernimm(mit1600), /„abgrenzungNurHandelsbilanz“ fehlt/);
  assert.equal(uebernimm({ ...mit1600, weitere: { ...WEITERE, abgrenzungNurHandelsbilanz: wert("100,00") } }).vorjahr["abgrenzungNurHandelsbilanz"], "100,00");
  bricht(() => uebernimm({ ...mit1600, weitere: { ...WEITERE, abgrenzungNurHandelsbilanz: wert("100,01") } }), /höher als Konto 1600/);
});

test("Zielkonten: Grenzen der Nummernkreise", () => {
  for (const [nummer, posten] of [["1010", "A.III"], ["1099", "A.III"], ["1110", "A.III"], ["1199", "A.III"], ["1300", "B.II"], ["1309", "B.II"], ["1310", "B.II"], ["2300", "C"], ["2309", "C"], ["2310", "C"], ["2510", "C"]] as const) assert.equal(zielkonto("holding", nummer)?.posten, posten, nummer);
  for (const nummer of ["1009", "1100", "1109", "2040", "2509", "3000", "", "x1010"]) assert.equal(zielkonto("holding", nummer), null, nummer);
});

test("Datei: falsches Format, unbekanntes Feld, Jahr ohne Wissen", () => {
  bricht(() => leseVorjahr("[]"), /steuern-vorjahr\/1/);
  bricht(() => uebernimm({ notiz: "x" }), /„notiz“ gibt es hier nicht/);
  bricht(() => uebernimm({ jahr: 2023 }), /Steuerjahr 2024 wird nicht unterstützt/);
  bricht(() => uebernimm({ jahr: 2027 }), /Steuerjahr 2028 wird nicht unterstützt/);
  for (const jahr of [2024, 2025, 2026]) assert.equal(uebernimm({ jahr }).nachJahr, jahr + 1);
});

// --- Steuererklärung -------------------------------------------------------------------------------------------------

const keinAusschlussE = Object.fromEntries(Object.keys(ERKLAERUNG_AUSSCHLUESSE).map((k) => [k, false]));
type Alt = [zeile: number, kennzahl: string, betrag: string | number, formular?: string];
const zeilen = (...z: Alt[]): Felder[] => z.map(([nr, kennzahl, b, formular]) => ({ ...(formular ? { formular } : {}), zeile: nr, kennzahl, ...(typeof b === "number" ? { anzahl: b } : { betrag: b }), quelle: q() }));
const erklaerung = (anlage: string, name: string, z: Felder[], rest: Felder = {}): string => JSON.stringify({ format: "steuern-vorjahr/1", art: "erklaerung", jahr: 2025, anlage, name, ausschluss: keinAusschlussE, zeilen: z, ...rest });
const vergleiche = (text: string, neu: string): Vorjahresvergleich => {
  const d = leseVorjahr(text);
  return d.art === "erklaerung" ? vergleicheVorjahr(d, neu) : assert.fail("falsche Art");
};
const auffaellig = (v: Vorjahresvergleich): string[] => v.zeilen.filter((z) => z.auffaellig !== null).map((z) => z.schluessel);

test("Auffällig: Grenzen bei 500 € und 25 %", () => {
  const cent = (alt: number, neu: number): string | null => auffaelligWeil(alt, neu, "Cent");
  assert.equal(cent(100_000, 149_999), null); // 499,99 €
  assert.equal(cent(100_000, 150_000), "50 % mehr");
  assert.equal(cent(200_000, 250_000), null); // genau 25 %
  assert.equal(cent(200_000, 250_001), "25 % mehr");
  assert.equal(cent(200_000, 149_999), "25 % weniger");
  assert.equal(cent(0, 49_999), null);
  assert.equal(cent(0, 50_000), "neu, im Vorjahr leer");
  assert.equal(cent(50_000, 0), "im Vorjahr ausgefüllt, jetzt leer");
  assert.equal(cent(1, -1), "vorher positiv, jetzt negativ");
  assert.equal(cent(-1, 1), "vorher negativ, jetzt positiv");
  assert.equal(cent(-100_000, -200_000), "100 % mehr Verlust");
  assert.equal(cent(-200_000, -100_000), "50 % weniger Verlust");
  assert.equal(cent(-0, 0), null);
  assert.equal(auffaelligWeil(30, 39, "Anzahl"), null);
  assert.equal(auffaelligWeil(30, 40, "Anzahl"), "33 % mehr");
  assert.equal(auffaelligWeil(40, 50, "Anzahl"), null); // genau 25 %
});

test("EÜR: Beispiel, verschobene Zeilen und Anschluss des Anlageverzeichnisses", () => {
  const v = vergleiche(beispiel("vorjahr-euer-2025.json"), beispiel("abgang-2026.json"));
  const z = (s: string) => v.zeilen.find((x) => x.schluessel === s);
  // AfA: 2025 Zeile 33, 2026 Zeile 34, gleiche Kennzahl
  assert.deepEqual([z("afaBeweglich")?.alt?.zeile, z("afaBeweglich")?.neu?.zeile, z("afaBeweglich")?.unterschied], [33, 34, -226_000]);
  assert.equal(z("summeAusgaben")?.auffaellig, null); // 883 € von 5.250 € sind 17 %
  assert.equal(z("gewinn")?.auffaellig, "64 % weniger"); // 3.520 / 5.460 = 64,5 %
  assert.deepEqual(auffaellig(v), ["einnahmenSteuerpflichtig", "vereinnahmteUmsatzsteuer", "anlagenabgang", "summeEinnahmen", "afaBeweglich", "restbuchwerte", "edv", "vorsteuer", "gezahlteUmsatzsteuer", "gewinn", "entnahmen"]);
  // Kamera 3.600 − 1.200 und Kamerakran 1.200 − 240
  assert.deepEqual(v.pruefungen.at(-1), { was: "AVEÜR, Andere bewegliche Wirtschaftsgüter: Ende 2025 und Anfang 2026", linksCent: 336_000, rechtsCent: 336_000 });
  assert.equal(v.klaeren.length, 0);
});

test("EÜR mit Auto: Wege zum Betrieb stehen ohne Minus im Formular und mindern die Ausgaben", () => {
  const w = ladeWissen("euer", 2025);
  const alt = (ausgaben: string) => erklaerung("euer", "Hochzeitsplanung Beispiel (erfunden)", zeilen(...([
    ["einnahmenSteuerpflichtig", "10000,00"], ["privatKfz", "1200,00"], ["summeEinnahmen", "11200,00"],
    ["kfzSteuernVersicherung", "800,00"], ["kfzWege", "300,00"], ["entfernungspauschale", "400,00"], ["summeAusgaben", ausgaben], ["gewinn", "10300,00"],
  ] as const).map(([s, betrag]): Alt => [w.zeile(s).zeile, w.zeile(s).kennzahl, betrag, "Anlage EÜR"])));
  // 800 − 300 + 400 = 900 €
  const wege = vergleiche(alt("900,00"), beispiel("auto-2026.json")).zeilen.find((z) => z.schluessel === "kfzWege");
  assert.deepEqual([wege?.alt?.wert, wege?.neu?.wert, wege?.unterschied], [30_000, 49_005, 19_005]);
  bricht(() => vergleiche(alt("1500,00"), beispiel("auto-2026.json")), /Summe der Betriebsausgaben: 900,00 € gegen 1\.500,00 €/);
});

test("EÜR: was nicht aufgeht, bricht ab", () => {
  const d = alsFelder(beispiel("vorjahr-euer-2025.json"));
  const mit = (aendere: (z: Felder[]) => Felder[]): string => JSON.stringify({ ...d, zeilen: aendere(structuredClone(d["zeilen"]) as Felder[]) });
  const setze = (kennzahl: string, betrag: string) => (z: Felder[]): Felder[] => z.map((x) => (x["kennzahl"] === kennzahl ? { ...x, betrag } : x));
  const neu = beispiel("abgang-2026.json");
  bricht(() => vergleiche(mit(setze("112", "9000,01")), neu), /Summe der Betriebseinnahmen: 10\.710,01 € gegen 10\.710,00 €/);
  bricht(() => vergleiche(mit(setze("228", "600,01")), neu), /Summe der Betriebsausgaben/);
  bricht(() => vergleiche(mit(setze("290", "5000,00")), neu), /Korrigierter Gewinn[\s\S]*Investitionsabzugsbetrag/);
  bricht(() => vergleiche(mit((z) => z.filter((x) => x["kennzahl"] !== "199")), neu), /Zeile 75 „Summe Betriebsausgaben“ fehlt/);
  bricht(() => vergleiche(mit(setze("424", "1440,01")), neu), /AVEÜR, Andere/);
  // In sich richtig, schließt aber nicht an: 1 € weniger AfA, 1 € mehr Ende
  bricht(() => vergleiche(mit((z) => setze("426", "3361,00")(setze("422", "4801,00")(z))), neu), /Ende 2025 und Anfang 2026: 3\.361,00 € gegen 3\.360,00 €/);
  const ohne = vergleiche(mit((z) => z.filter((x) => x["formular"] !== "Anlage AVEÜR")), neu);
  assert.match(ohne.klaeren.join(), /AVEÜR 2025 fehlt/);
  // Zeile aus dem falschen Jahr: AfA steht 2025 in 33, nicht in 34.
  bricht(() => vergleiche(mit((z) => z.map((x) => (x["kennzahl"] === "130" ? { ...x, zeile: 34 } : x))), neu), /Zeile 34, Kennzahl „130“: Diese Zeile kennt das Programm nicht/);
  bricht(() => vergleiche(mit((z) => [...z, z[0] as Felder]), neu), /steht doppelt/);
  bricht(() => vergleiche(mit(() => []), neu), /„zeilen“ ist leer/);
  bricht(() => vergleiche(JSON.stringify({ ...d, name: "Andere (erfunden)" }), neu), /Namen sind verschieden/);
  bricht(() => vergleiche(JSON.stringify(d), beispiel("atelier-2025.json")), /Erwartet wird 2026/);
  for (const feld of Object.keys(ERKLAERUNG_AUSSCHLUESSE)) bricht(() => vergleiche(JSON.stringify({ ...d, ausschluss: { ...keinAusschlussE, [feld]: true } }), neu), /nicht unterstützt/);
});

test("Anlage V: ganze Euro, Summen und verteilte Reparaturen", () => {
  // Werte der Beispielwohnung 2025 in ganzen Euro. Gastherme 5.950 € auf fünf Jahre: 1.190 € je Jahr
  const alt = (verteilt: string, summe: string, ueberschuss: string): Felder[] => zeilen(
    [15, "01", "9600,00"], [20, "04", "1800,00"], [21, "11", "-60,00"], [32, "", "11340,00"],
    [35, "30", "3200,00"], [48, "33", "3000,00"], [55, "36", "179,00"], [57, "57", "5950,00"], [60, "38", verteilt], [75, "52", "1860,00"], [78, "48", "300,00"], [82, "49", "51,00"],
    [83, "", summe], [85, "", ueberschuss],
  );
  const d = alsFelder(beispiel("vermietung-2025.json"));
  const gebaeude = { ...(d["gebaeude"] as Felder), bisherAbgeschrieben: "4800,00" };
  const neu = (frueher: Felder[], rest: Felder = {}): string => JSON.stringify({
    ...d, jahr: 2026, gebaeude, erhaltung: [], erhaltungFrueher: frueher, fahrten: [], ausgaben: [{ text: "Zinsen", art: "schuldzinsen", betrag: "240,00", vonMonat: 1, bisMonat: 12 }],
    einnahmen: [{ text: "Miete", art: "miete", betrag: "800,00", vonMonat: 1, bisMonat: 12 }], ...rest,
  });
  const name = String(d["objekt"]);
  const therme = { jahr: 2025, betrag: "5950,00", jahre: 5, netto: "5000,00" };
  // 3.200 + 3.000 + 179 + 1.190 + 1.860 + 300 + 51 = 9.780. 11.340 − 9.780 = 1.560
  const v = vergleiche(erklaerung("anlage-v", name, alt("1190,00", "9780,00", "1560,00")), neu([therme]));
  assert.equal(v.klaeren.length, 0);
  assert.ok(!v.zeilen.some((z) => z.schluessel === "erhaltungGesamt"));
  assert.equal(v.zeilen.find((z) => z.schluessel === "erhaltungVor1")?.neu?.zeile, null); // 2026 nicht am Vordruck geprüft
  // Neu: 9.600 − (3.200 + 2.880 + 1.190) = 2.330
  assert.equal(v.zeilen.find((z) => z.schluessel === "ueberschuss")?.neu?.wert, 233_000);
  assert.match(vergleiche(erklaerung("anlage-v", name, alt("1190,00", "9780,00", "1560,00")), neu([])).klaeren.join(), /2025 waren es 1\.190,00 €, 2026 sind es 0,00 €/);
  // 2 € Abstand gelten als Rundung, 3 € nicht.
  assert.equal(vergleiche(erklaerung("anlage-v", name, alt("1192,00", "9782,00", "1558,00")), neu([therme])).klaeren.length, 0);
  assert.equal(vergleiche(erklaerung("anlage-v", name, alt("1193,00", "9783,00", "1557,00")), neu([therme])).klaeren.length, 1);
  bricht(() => vergleiche(erklaerung("anlage-v", name, alt("1190,00", "9781,00", "1559,00")), neu([therme])), /Summe der Werbungskosten/);
  bricht(() => vergleiche(erklaerung("anlage-v", name, [...alt("1190,00", "9780,00", "1560,00"), ...zeilen([87, "50", "10,00"])]), neu([therme])), /Kürzung/);
  // Steuerfreie Miete aus dem Ausland steht nicht in der Anlage V.
  bricht(() => vergleiche(erklaerung("anlage-v", name, alt("1190,00", "9780,00", "1560,00")), neu([therme], { staat: "USA" })), /liegt in „USA“/);
});

test("Anlage N: Tage und Kilometer als Anzahl, Steuerklasse, gleiche Kennzahl in zwei Zeilen", () => {
  const name = "Mara Beispiel (erfunden)";
  const neu = beispiel("anlage-n-2026.json");
  const v = vergleiche(erklaerung("anlage-n", name, zeilen([4, "168", 4], [5, "110", "47000,00"], [6, "140", "6000,00"], [29, "110", 180], [30, "111", 24], [31, "112", 24], [58, "335", 40])), neu);
  const z = (s: string) => v.zeilen.find((x) => x.schluessel === s);
  assert.equal(z("brutto")?.unterschied, 100_000);
  assert.equal(z("steuerklasse")?.auffaellig, "andere Steuerklasse");
  assert.deepEqual([z("wegTage1")?.einheit, z("wegTage1")?.unterschied, z("wegTage1")?.auffaellig], ["Anzahl", -50, "28 % weniger"]); // 50 / 180 = 27,8 %
  assert.equal(z("homeofficeAndererPlatz")?.auffaellig, "113 % mehr"); // 45 / 40 = 112,5 %
  assert.equal(z("wegKilometer1")?.auffaellig, null);
  assert.match(v.hinweise.join("\n"), /keine Summe über alle Zeilen/);
  bricht(() => vergleiche(erklaerung("anlage-n", name, zeilen([29, "110", "180,00"])), neu), /„anzahl“ muss eine ganze Zahl/);
  bricht(() => vergleiche(erklaerung("anlage-n", name, zeilen([5, "110", 47000])), neu), /„betrag“ muss ein Betrag/);
});

test("Anlage KAP und Jahre ohne geprüfte Zeilen", () => {
  const name = "Kim Beispiel (erfunden)";
  const v = vergleiche(erklaerung("anlage-kap", name, zeilen([7, "210", "1400,00"], [37, "280", "100,00"])), beispiel("anlage-kap-2026.json"));
  assert.equal(v.zeilen.find((z) => z.schluessel === "kapitalertraege")?.auffaellig, null);
  assert.ok(auffaellig(v).includes("auslaendischeErtraege"));
  // Fonds: Die Anlage KAP-INV wird nicht verglichen, das steht als Hinweis da.
  const ohne = JSON.parse(beispiel("anlage-kap-2026.json"));
  const mitFonds = JSON.parse(beispiel("anlage-kap-inv-2025.json"));
  const fonds = { ...mitFonds.auslandsdepots[0].fonds[0], verkaeufe: [], fruehereVorabpauschalen: [] };
  const kap = JSON.stringify({ ...ohne, ausschluss: mitFonds.ausschluss, fondsAusschluss: mitFonds.fondsAusschluss, auslandsdepots: [{ ...ohne.auslandsdepots[0], fonds: [fonds] }] });
  assert.match(vergleiche(erklaerung("anlage-kap", name, zeilen([7, "210", "1400,00"])), kap).hinweise.join("\n"), /KAP-INV vergleicht das Programm noch nicht/);
  assert.doesNotMatch(v.hinweise.join("\n"), /KAP-INV/);
  // Die Zeilen 2026 sind offen: Im nächsten Jahr gibt es dafür keinen Vergleich.
  for (const anlage of ["anlage-v", "anlage-n", "anlage-kap"]) bricht(() => vergleiche(erklaerung(anlage, name, zeilen([7, "210", "1,00"]), { jahr: 2026 }), "{}"), /nicht am Vordruck geprüft/);
  bricht(() => vergleiche(erklaerung("euer", name, zeilen([7, "210", "1,00"]), { jahr: 2024 }), "{}"), /Steuerjahr 2024 wird nicht unterstützt/);
});

test("Wissen und Umfang", () => {
  const w = ladeWissen("vorjahr", 2026);
  assert.equal(w.wert("bilanzidentitaet"), 0);
  bricht(() => w.wert("nachfrageAb"), /nicht belegt/);
  assert.deepEqual(unterstuetzteJahre("vorjahr"), [2025, 2026, 2027]);
  assert.deepEqual(vergleichbareJahre(), [2026]);
  const u = umfang().filter((x) => /Vorjahres/.test(x.titel));
  assert.deepEqual(u.map((x) => x.jahre), [[2025, 2026, 2027], [2026]]);
  assert.ok(u.every((x) => x.nichtUnterstuetzt.length > 0 && x.ausschluesse.length > 0));
});
