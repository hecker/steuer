import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type AnlageV, EIGENHEIM_AUSSCHLUESSE, type Einkommensteuer, PAAR_AUSSCHLUESSE, SteuernFehler, berechneAnlageV, berechneAnlagenV, berechneEinkommensteuer, leseEinkommensteuer, leseVermietung, leseVermietungen, pruefeAbgabe } from "../src/index.ts";

type Roh = Record<string, any>;
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const HEUTE = "2027-01-15";
const bricht = (f: () => unknown, muster: RegExp): void => {
  assert.throws(f, (e: unknown) => (e instanceof SteuernFehler && muster.test(e.meldungen.join("\n"))) || assert.fail(String(e instanceof SteuernFehler ? e.meldungen.join("\n") : e)));
};

/** Vermietet, 2010 gekauft, Arbeiten 2018 fertig: 100.000 €, kein Zuschuss. Die 15-%-Grenze spielt keine Rolle mehr. */
const arbeit = (fertig = 2018, mehr: Roh = {}): Roh => ({
  text: "Dach", art: "denkmal", kostenart: "herstellung", schutzBesteht: true, abstimmung: `${fertig}-01-31`, beginn: `${fertig}-02-01`, abgeschlossen: `${fertig}-12-31`, kosten: "100000,00",
  bescheinigung: { behoerde: "Amt (erfunden)", datum: `${fertig + 1}-03-01`, betrag: "100000,00", nurDiesesObjekt: true }, zuschuesse: [], kostenNurHier: true, bisherAbgezogen: "0,00", ...mehr,
});
function haus(denkmal: Roh[], aendern: (d: Roh) => void = () => {}, jahr = 2025): string {
  const d = JSON.parse(lies("denkmal-vermietung-2025.json")) as Roh;
  Object.assign(d, { jahr, denkmal });
  Object.assign(d["gebaeude"], { uebergang: "2010-01-01", bisherAbgeschrieben: "75000,00" });
  aendern(d);
  return JSON.stringify(d);
}
const miete = (denkmal: Roh[], aendern?: (d: Roh) => void, jahr?: number): AnlageV => berechneAnlageV(leseVermietung(haus(denkmal, aendern, jahr)));
const dach = (mehr: Roh, fertig?: number, jahr?: number) => miete([arbeit(fertig, mehr)], undefined, jahr).denkmal[0]!;
const euro = (n: number): number => n * 100;

test("Beispiel Torhaus 2025: Zuschuss im zweiten Jahr", () => {
  const a = berechneAnlageV(leseVermietung(lies("denkmal-vermietung-2025.json")));
  // 2023: 9 % × 120.000 = 10.800. 2024 und 2025: 9 % × 100.000 = 9.000. Bisher 19.800
  const [d] = a.denkmal;
  assert.deepEqual([d?.nummer, d?.basisCent, d?.betragCent, d?.restCent, d?.letztesJahr], [3, euro(100000), euro(9000), euro(71200), 2034]);
  // 71.200 - 5 × 9.000 - 3 × 7.000 = 5.200
  assert.deepEqual(d?.plan.map((p) => p.betragCent / 100), [9000, 9000, 9000, 9000, 9000, 7000, 7000, 7000, 5200]);
  // 16.800 - 5.000 (2,5 % × 200.000) - 9.000 - 3.600 - 2.400
  assert.equal(a.ueberschussCent, -euro(3200));
  const p = a.positionen.find((x) => x.schluessel === "erhoeht");
  assert.deepEqual([p?.zeile, p?.kennzahl, p?.eintragenEuro], [41, "31", 9000]);
  assert.match(a.hinweise.join("\n"), /innerhalb von zehn Jahren.*auch die erhöhte/);
});

test("Amtliches Beispiel in H 7a EStH: nachträglicher Zuschuss von 40.000 € im dritten Jahr", () => {
  // Dort: 2 × 9.000, dann 6 × 5.400, 2 × 4.200, zuletzt 1.200. Hier ist Jahr 3 das Jahr 2025.
  const d = dach({ zuschuesse: [{ jahr: 2025, betrag: "40000,00" }], bisherAbgezogen: "18000,00" }, 2023);
  assert.deepEqual([d.betragCent, ...d.plan.map((p) => p.betragCent)], [5400, 5400, 5400, 5400, 5400, 5400, 4200, 4200, 1200].map(euro));
});

test("Sätze an den Grenzen: 8 Jahre 9 %, 4 Jahre 7 %, dann Schluss", () => {
  const jahr = (fertig: number, bisher: string) => { const d = dach({ bisherAbgezogen: bisher }, fertig); return [d.nummer, d.satzProzent, d.betragCent, d.restCent]; };
  assert.deepEqual(jahr(2025, "0,00"), [1, 9, euro(9000), euro(91000)]); // am 31.12. fertig, trotzdem das ganze Jahr
  assert.deepEqual(jahr(2018, "63000,00"), [8, 9, euro(9000), euro(28000)]);
  assert.deepEqual(jahr(2017, "72000,00"), [9, 7, euro(7000), euro(21000)]);
  assert.deepEqual(jahr(2014, "93000,00"), [12, 7, euro(7000), 0]);
  bricht(() => dach({ bisherAbgezogen: "100000,00" }, 2013), /endete 2024, nach 12 Jahren/);
});

test("Schon abgezogene Beträge: zu viel bricht ab, zu wenig ist verloren", () => {
  bricht(() => dach({ bisherAbgezogen: "63007,01" }), /höchstens 63\.000,00 €/);
  assert.equal(dach({ bisherAbgezogen: "63007,00" }).betragCent, euro(9000)); // je Jahr ein Euro Rundung
  bricht(() => dach({ bisherAbgezogen: "0,01" }, 2025), /höchstens 0,00 €/);
  // Ein Jahr vergessen: 54.000 statt 63.000. Es bleibt bei 9.000 im Jahr, am Ende sind 9.000 übrig.
  const a = miete([arbeit(2018, { bisherAbgezogen: "54000,00" })]);
  assert.equal(a.denkmal[0]?.betragCent, euro(9000));
  assert.match(a.hinweise.join("\n"), /nicht nachholen/);
  assert.match(a.hinweise.join("\n"), /Nach 2029 bleiben 9\.000,00 € übrig/);
  // 63.000 abgezogen, nach dem Zuschuss bleiben nur 50.000 Kosten
  bricht(() => dach({ bisherAbgezogen: "63000,00", zuschuesse: [{ jahr: 2025, betrag: "50000,00" }] }), /schon mehr abgezogen/);
});

test("Ohne Bescheinigung keine Rechnung, sondern was fehlt", () => {
  const fehlt = /Bescheinigung fehlt.*Denkmalbehörde.*Höhe der Kosten und der Zuschüsse.*genau dieses Gebäude/;
  bricht(() => dach({ bescheinigung: null }), fehlt);
  bricht(() => dach({ bescheinigung: undefined }), fehlt);
  bricht(() => dach({ art: "sanierungsgebiet", bescheinigung: null }), /§ 7h Abs\. 2 EStG\).*der Gemeinde/);
  const schein = (mehr: Roh): Roh => ({ bescheinigung: { ...arbeit()["bescheinigung"], ...mehr } });
  bricht(() => dach(schein({ nurDiesesObjekt: false })), /eigene Bescheinigung/);
  bricht(() => dach(schein({ datum: "2018-12-30" })), /Zusage vorab/);
  bricht(() => dach(schein({ betrag: "99999,99" })), /höher als der bescheinigte Betrag/);
});

test("Abstimmung, Kaufvertrag und Zeiten", () => {
  bricht(() => dach({ abstimmung: null }), /„abstimmung“ fehlt.*Denkmalbehörde/);
  bricht(() => dach({ abstimmung: "2018-02-01" }), /muss vor dem Beginn liegen/); // am selben Tag ist nicht vorher
  bricht(() => dach({ art: "sanierungsgebiet", abstimmung: null }), /Vertrag mit der Gemeinde/);
  bricht(() => dach({ schutzBesteht: false }), /nicht mehr unter Denkmalschutz/);
  bricht(() => dach({ abgeschlossen: "2026-01-01" }), /2025 noch nicht fertig/);
  bricht(() => dach({ kostenNurHier: false }), /nirgends sonst stehen/);
  bricht(() => dach({ zuschuesse: [{ jahr: 2018, betrag: "100000,00" }] }), /decken die Kosten ganz/);
  const kauf = (mehr: Roh) => dach({ kostenart: "kauf", bisherAbgezogen: "63000,00", ...mehr });
  assert.equal(kauf({ kaufvertrag: "2018-01-31" }).betragCent, euro(9000));
  bricht(() => kauf({ kaufvertrag: "2018-02-01" }), /nicht nach dem Kaufvertrag/);
  bricht(() => kauf({}), /kaufvertrag/);
  bricht(() => miete([arbeit(2018)], (d) => { Object.assign(d["gebaeude"], { uebergang: "2018-03-01", bisherAbgeschrieben: "0,00" }); }), /vor dem Übergang/);
  // Sanierungsgebiet: gleiche Sätze, die Frage zum Denkmalschutz gibt es nicht
  const { schutzBesteht: _, ...ohne } = arbeit(2018, { art: "sanierungsgebiet", bisherAbgezogen: "63000,00" });
  assert.equal(miete([ohne]).denkmal[0]?.betragCent, euro(9000));
});

test("Was mit Denkmal nicht zusammen geht", () => {
  const d = [arbeit(2018, { bisherAbgezogen: "63000,00" })];
  bricht(() => miete(d, (x) => { x["ausschluss"].denkmal = true; }), /„denkmal“ steht nicht in der Datei/);
  bricht(() => miete(d, (x) => { x["staat"] = "Spanien"; }), /nur für Gebäude in Deutschland/);
  bricht(() => leseVermietung(haus(d), { gemeinsam: true }), /gemeinsamen Vermietung/);
  bricht(() => miete([arbeit(2025)], (x) => { Object.assign(x["gebaeude"], { fertigstellungsjahr: 2024, uebergang: "2024-06-01", abschreibung: "degressiv", baubeginnOderKaufvertrag: "2024-01-10", bisherAbgeschrieben: "0,00" }); }), /degressiver Abschreibung/);
});

test("2026: gleiche Regeln, Zeile offen", () => {
  const a = miete([arbeit(2018, { bisherAbgezogen: "72000,00" })], (d) => { d["gebaeude"].bisherAbgeschrieben = "80000,00"; }, 2026);
  assert.equal(a.denkmal[0]?.betragCent, euro(7000));
  assert.deepEqual(a.positionen.filter((p) => p.schluessel === "erhoeht").map((p) => [p.zeile, p.eintragenEuro]), [[null, null]]);
});

test("15-%-Grenze: Arbeiten am Denkmal zählen mit", () => {
  const maler: Roh = { text: "Maler", art: "instandsetzung", bezahlt: "2025-06-10", leistung: "2025-06-01", betrag: "11900,00", netto: "10000,00", verteilenAufJahre: 1 };
  // Kauf am 01.03.2023 für 200.000 €, Grenze 30.000 €
  const neu = (m: Roh, mehr: (d: Roh) => void = () => {}) => miete([arbeit(2024, { bisherAbgezogen: "9000,00", ...m })], (d) => {
    Object.assign(d["gebaeude"], { uebergang: "2023-03-01", bisherAbgeschrieben: "9166,67" });
    d["erhaltung"] = [maler];
    mehr(d);
  });
  bricht(() => neu({}), /„erweiterung“ fehlt/);
  // 20.000 + 10.000 = genau 15 %, das ist nicht mehr als 15 %
  const genau = neu({ erweiterung: false, netto: "20000,00" });
  assert.deepEqual([genau.kaufnah?.bisherCent, genau.kaufnah?.grenzeCent], [euro(30000), euro(30000)]);
  assert.match(genau.hinweise.join("\n"), /als Reparaturen behandeln.*Kläre das vor der Abgabe/);
  bricht(() => neu({ erweiterung: false, netto: "20000,01" }), /mehr als 15 %/);
  assert.equal(neu({ erweiterung: true }).kaufnah?.bisherCent, euro(10000));
  // Beim Bauträger gehören 100.000 € zum Kaufpreis: 15 % von 300.000
  assert.deepEqual(neu({ kostenart: "kauf", kaufvertrag: "2023-01-10" }).kaufnah, { bis: "2026-03-01", grenzeCent: euro(45000), bisherCent: euro(10000) });
});

test("Teilweise vermietet: Kosten und Bescheinigung nur für den vermieteten Teil, ohne Kürzung nach Fläche", () => {
  const a = miete([arbeit(2018, { bisherAbgezogen: "63000,00" })], (d) => {
    d["wohnflaeche"] = { gesamt: "200,00", vermietet: "100,00" };
    for (const x of d["ausgaben"]) x.zuordnung = "vermietet";
  });
  assert.equal(a.abschreibung.abziehbarCent, euro(2500));
  assert.equal(a.positionen.find((p) => p.schluessel === "erhoeht")?.betragCent, euro(9000));
});

test("Ehepaar: Die erhöhte Abschreibung folgt den Anteilen und steht im Vergleich mit dem Vorjahr", () => {
  const { format: _, jahr: _jahr, ...objekt } = JSON.parse(haus([arbeit(2018, { bisherAbgezogen: "63000,00" })])) as Roh;
  const { miteigentum: _mit, ...ausschluss } = objekt["ausschluss"] as Roh;
  const a = berechneAnlagenV(leseVermietungen(JSON.stringify({
    format: "steuern-vermietungen/1", jahr: 2025, personen: ["Ada", "Bo"], paar: Object.fromEntries(Object.keys(PAAR_AUSSCHLUESSE).map((k) => [k, false])), darlehen: [],
    objekte: [{ ...objekt, ausschluss, eigentuemer: [{ name: "Ada", anteil: "1/2" }, { name: "Bo", anteil: "1/2" }], vorjahr: { erhoeht: "9000,00", abschreibung: "5000,00", ueberschuss: "-14000,00" } }],
  })));
  assert.deepEqual(a.summe.personen.map((p) => p.ueberschussCent), [-euro(1600), -euro(1600)]);
  assert.deepEqual(a.objekte[0]?.vorjahr?.zeilen.filter((z) => z.schluessel === "erhoeht").map((z) => [z.vorjahrCent, z.jahrCent, z.auffaellig]), [[euro(9000), euro(9000), false]]);
});

// Selbst bewohnt, § 10f EStG
const eigen = (fertig = 2023, mehr: Roh = {}): Roh => { const { bisherAbgezogen: _, ...m } = arbeit(fertig); return { ...m, ...mehr }; };
const gebaeude = (massnahmen: Roh[], mehr: Roh = {}): Roh => ({ objekt: "Haus", uebergang: "2010-01-01", einzug: "2010-02-01", ausschluss: Object.fromEntries(Object.keys(EIGENHEIM_AUSSCHLUESSE).map((k) => [k, false])), massnahmen, ...mehr });
function est(liste: Roh[], andereGebaeude = 0, aendern: (d: Roh) => void = () => {}): Einkommensteuer {
  const d = JSON.parse(lies("denkmal-einkommensteuer-2025.json")) as Roh;
  d["denkmal"] = { andereGebaeude, gebaeude: liste };
  aendern(d);
  return berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify(d)), [lies("maklerin-2025.json")], HEUTE);
}
const abzug = (fertig: number, mehr: Roh = {}): number | undefined => est([gebaeude([eigen(fertig, mehr)])]).denkmal[0]?.abzugCent;

test("Beispiel Haus am Markt 2025: Abzug in der Einkommensteuer", () => {
  const e = berechneEinkommensteuer(leseEinkommensteuer(lies("denkmal-einkommensteuer-2025.json")), [lies("maklerin-2025.json")], HEUTE);
  // 9 % × (80.000 - 5.000) = 6.750, 9 % × 12.000 = 1.080
  assert.equal(e.denkmal[0]?.abzugCent, euro(7830));
  assert.equal(e.zuVersteuernCent, euro(53038)); // 60.868 ohne Denkmal
  // z = (53.038 - 17.443) / 10.000 = 3,5595: (176,64 × 3,5595 + 2.397) × 3,5595 + 1.015,13 = 11.785,29
  assert.equal(e.tariflicheSteuerCent, euro(11785));
  assert.equal(e.abschluss.summeCent, -euro(1383)); // 11.785 - 7.168 - 6.000
  assert.deepEqual(e.eintragungen.filter((x) => x.formular.startsWith("Anlage FW")).map((x) => [x.zeile, x.kennzahl, x.eingabe]), [[12, "69", "7830"]]);
  assert.match(e.hinweise.join("\n"), /2025 fertig 12\.000,00 €, aus früheren Jahren 75\.000,00 €/);
});

test("Eigenes Haus: zehn Jahre je 9 %, ohne Abschnitt ändert sich nichts", () => {
  assert.equal(abzug(2025), euro(9000));
  assert.equal(abzug(2016), euro(9000)); // zehntes Jahr
  bricht(() => abzug(2015), /endete 2024, nach 10 Jahren/);
  assert.equal(abzug(2023, { kosten: "99999,99" }), euro(9000)); // 8.999,9991 €, zu Gunsten auf volle Euro
  const ohne = est([gebaeude([eigen()])], 0, (d) => { delete d["denkmal"]; });
  assert.deepEqual([ohne.denkmal, ohne.zuVersteuernCent], [[], euro(60868)]);
  // Neben dem Pauschbetrag: 75.712 - 4.800 - 9.744 - 36 - 9.000
  assert.equal(est([gebaeude([eigen()])], 0, (d) => { d["spenden"] = "0,00"; }).zuVersteuernCent, euro(52132));
});

test("Eigenes Haus: Zuschüsse, auch im Formular", () => {
  const e = est([gebaeude([eigen(2025, { zuschuesse: [{ jahr: 2025, betrag: "10000,00" }], zuschuesseOeffentlich: "6000,00" })])]);
  assert.equal(e.denkmal[0]?.abzugCent, euro(8100)); // 9 % × 90.000
  assert.deepEqual(e.eintragungen.filter((x) => x.formular.startsWith("Anlage FW")).map((x) => [x.zeile, x.eingabe]), [[12, "8100"], [13, "6000"]]);
  bricht(() => abzug(2023, { zuschuesse: [{ jahr: 2024, betrag: "1000,00" }] }), /erst nach 2023 bewilligt/);
});

test("Eigenes Haus: fehlende Bescheinigung und jede Ausschlussfrage brechen ab", () => {
  bricht(() => abzug(2023, { bescheinigung: null }), /Bescheinigung fehlt/);
  for (const k of Object.keys(EIGENHEIM_AUSSCHLUESSE)) {
    bricht(() => { const g = gebaeude([eigen()]); g["ausschluss"][k] = true; return est([g]); }, new RegExp(`„${k}“`));
    bricht(() => { const g = gebaeude([eigen()]); delete g["ausschluss"][k]; return est([g]); }, new RegExp(`„${k}“ fehlt`));
  }
  bricht(() => est([]), /„gebaeude“ ist leer/);
  bricht(() => est([gebaeude([])]), /„massnahmen“ ist leer/);
});

test("Eigenes Haus, Einzug im Jahr: ganzer Betrag nur, wenn die Arbeiten im selben Jahr fertig wurden", () => {
  const e = est([gebaeude([eigen(2025)], { einzug: "2025-12-31" })]);
  assert.equal(e.denkmal[0]?.abzugCent, euro(9000)); // 9 % × 100.000, nicht 1/12
  assert.match(e.denkmal[0]?.offeneRechtsfragen.join() ?? "", /9 K 279\/12.*nach Monaten kürzen/);
  // Das ganze Jahr bewohnt: keine offene Frage
  assert.deepEqual(est([gebaeude([eigen(2024)], { einzug: "2024-12-31" })]).denkmal[0]?.offeneRechtsfragen, []);
  for (const fertig of [2024, 2025]) assert.deepEqual(est([gebaeude([eigen(fertig)], { einzug: "2025-01-01" })]).denkmal[0]?.offeneRechtsfragen, []); // ab dem 1. Januar ist es das ganze Jahr
  assert.equal(est([gebaeude([eigen(2025)], { einzug: "2025-01-02" })]).denkmal[0]?.offeneRechtsfragen.length, 1);
  // Später eingezogen als fertig: Abbruch, auch wenn nur ein Teil früher fertig war
  const spaet = /„Dach“ war schon vorher fertig.*9 K 279\/12.*Nachholen geht wohl nicht.*Ab 2026 rechnet/;
  bricht(() => est([gebaeude([eigen(2024)], { einzug: "2025-01-15" })]), spaet);
  bricht(() => est([gebaeude([eigen(2024), eigen(2025, { text: "Bad" })], { einzug: "2025-01-15" })]), spaet);
  bricht(() => est([gebaeude([eigen(2025)], { einzug: "2026-01-01" })]), /erst 2026 eingezogen/);
  bricht(() => est([gebaeude([eigen(2025)], { einzug: undefined })]), /einzug/);
  // Vorher zur Miete dort gewohnt: Es zählt der Übergang
  const mieter = est([gebaeude([eigen(2025, { abstimmung: "2025-03-01", beginn: "2025-04-01" })], { einzug: "2015-01-01", uebergang: "2025-03-01" })]);
  assert.deepEqual([mieter.denkmal[0]?.abzugCent, mieter.denkmal[0]?.offeneRechtsfragen.length], [euro(9000), 1]);
  const g = gebaeude([eigen()]);
  g["ausschluss"].auszugImJahr = true;
  bricht(() => est([g]), /9 K 279\/12.*Nachholen geht wohl nicht/);
});

test("Ein Haus im Leben, bei einem Ehepaar zwei", () => {
  const zwei = [gebaeude([eigen()]), gebaeude([eigen()], { objekt: "Haus 2" })];
  bricht(() => est(zwei), /nur für ein Gebäude/);
  bricht(() => est([gebaeude([eigen()])], 1), /nur für ein Gebäude/);
  const paar = (d: Roh): void => {
    d["veranlagung"] = "zusammen";
    d["personen"].push({ ...structuredClone(d["personen"][0]), name: "Bo", gewerbesteuer: null, anlagen: { betrieb: null, lohn: false, kapital: false, krypto: false, vermietung: [] } });
  };
  const e = est(zwei, 0, paar);
  assert.deepEqual(e.denkmal.map((g) => g.abzugCent), [euro(9000), euro(9000)]);
  assert.equal(e.eintragungen.filter((x) => x.kennzahl === "69").length, 2);
  bricht(() => est(zwei, 1, paar), /2 Gebäude zusammen/);
});

test("Abzug höher als das Einkommen: Der Rest ist verloren", () => {
  const e = est([gebaeude([eigen(2023, { kosten: "800000,00", bescheinigung: { ...arbeit(2023)["bescheinigung"], betrag: "800000,00" } })])]);
  // 60.868 - 72.000 = -11.132
  assert.deepEqual([e.einkommenCent, e.zuVersteuernCent, e.tariflicheSteuerCent], [-euro(11132), 0, 0]);
  assert.match(e.hinweise.join("\n"), /11\.132,00 € vom Abzug wirken 2025 nicht/);
});

test("Vor der Abgabe: Fehlt die Bescheinigung, gibt es kein Ja", () => {
  const pruefe = (text: string) => pruefeAbgabe({ dateien: [{ name: "v.json", text }], fragen: [], zeitraum: null, jahr: null, konto: null, heute: HEUTE });
  assert.equal(pruefe(lies("denkmal-vermietung-2025.json")).offen.some((p) => /Bescheinigung/.test(p.text)), false);
  bricht(() => pruefe(haus([arbeit(2018, { bescheinigung: null })])), /Bescheinigung fehlt/);
  // Einzug im Jahr: sichtbar, hält aber nicht auf, weil niemand die Rechtsfrage klären kann
  const d = JSON.parse(lies("denkmal-einkommensteuer-2025.json")) as Roh;
  d["denkmal"] = { andereGebaeude: 0, gebaeude: [gebaeude([eigen(2025)], { einzug: "2025-09-01" })] };
  const a = pruefeAbgabe({ dateien: [{ name: "e.json", text: JSON.stringify(d) }, { name: "m.json", text: lies("maklerin-2025.json") }], fragen: [], zeitraum: null, jahr: null, konto: null, heute: HEUTE });
  const einzug = a.hinweise.filter((h) => /^Nicht amtlich geklärt: .*9 K 279\/12/.test(h));
  assert.equal(einzug.length, 1);
  assert.match(einzug[0] ?? "", /^Nicht amtlich geklärt: „Haus“: Du hast 2025 .*nur in der Begründung\. Viele Fachleute wollen nach Monaten kürzen/); // Name nur einmal
  assert.equal(a.offen.some((p) => /9 K 279/.test(p.text)), false);
});
