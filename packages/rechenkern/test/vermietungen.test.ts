import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type AnlagenV, DARLEHEN_AUSSCHLUESSE, PAAR_AUSSCHLUESSE, SteuernFehler, berechneAnlagenV, istVermietungen, leseVermietungen, umfang } from "../src/index.ts";

const BEISPIEL = readFileSync(join(import.meta.dirname, "../../../beispiel/vermietungen-2025.json"), "utf8");
type Roh = Record<string, any>;
const HALB = [{ name: "Ada", anteil: "1/2" }, { name: "Bo", anteil: "1/2" }];
const nein = (fragen: object): Roh => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));

/** Miete 12.000 €, Abschreibung 2 % von 100.000 € = 2.000 €, sonst nichts: Überschuss 10.000 € */
function haus(objekt: string, eigentuemer: Roh[] = HALB, mehr: Roh = {}): Roh {
  const muster = (JSON.parse(BEISPIEL) as Roh).objekte[1];
  const { miteigentum, ...ausschluss } = muster.ausschluss;
  return {
    objekt, eigentumswohnung: false, eigentuemer, ausschluss: eigentuemer.length > 1 ? ausschluss : { ...ausschluss, miteigentum }, wohnflaeche: { gesamt: "100,00", vermietet: "100,00" },
    gebaeude: { erwerb: "kauf", fertigstellungsjahr: 1980, uebergang: "2015-01-01", gebaeudekosten: "100000,00", bodenkosten: "20000,00", abschreibung: "linear", bisherAbgeschrieben: "20000,00", nachtraeglicheKosten: [] },
    wohnungen: [{ name: "Haus", vereinbarteWarmmiete: "1000,00", ortsueblicheWarmmiete: "1000,00", angehoerige: false }],
    einnahmen: [{ text: "Miete", art: "miete", betrag: "1000,00", vonMonat: 1, bisMonat: 12 }],
    ausgaben: [], fahrten: [], erhaltung: [], weitereArbeiten: [], erhaltungFrueher: [], vorjahr: null, ...mehr,
  };
}
const kosten = (betrag: string, mehr: Roh = {}): Roh => ({ text: "Anzeige", art: "sonstige", betrag, datum: "2025-05-05", ...mehr });
const darlehen = (verwendung: Roh[], mehr: Roh = {}): Roh => ({
  text: "Darlehen", zahlungen: [{ text: "Zinsen", art: "schuldzinsen", betrag: "100,00", vonMonat: 1, bisMonat: 12 }], verwendung, andereZwecke: "0,00", ausschluss: nein(DARLEHEN_AUSSCHLUESSE), ...mehr,
});
const datei = (objekte: Roh[], mehr: Roh = {}): Roh => ({ format: "steuern-vermietungen/1", jahr: 2025, personen: ["Ada", "Bo"], paar: nein(PAAR_AUSSCHLUESSE), objekte, darlehen: [], ...mehr });
const allein = (objekte: Roh[], mehr: Roh = {}): Roh => { const { paar: _, ...d } = datei(objekte, { personen: ["Ada"], ...mehr }); return d; };
const ADA = [{ name: "Ada", anteil: "1/1" }];
const rechne = (d: Roh): AnlagenV => berechneAnlagenV(leseVermietungen(JSON.stringify(d)));
const bricht = (d: Roh, muster: RegExp): void => {
  assert.throws(() => rechne(d), (e: unknown) => e instanceof SteuernFehler && (muster.test(e.meldungen.join("\n")) || assert.fail(e.meldungen.join("\n"))));
};
const anteile = (a: AnlagenV, nr = 0) => a.objekte[nr]?.anteile.map((t) => [t.name, t.zeile, t.kennzahl, t.eintragenEuro, t.ueberschussCent]);
const wert = (a: AnlagenV, nr: number, schluessel: string) => a.objekte[nr]?.positionen.find((p) => p.schluessel === schluessel)?.betragCent;

test("Beispiel: zwei Objekte, ein Darlehen, ein Paar", () => {
  const a = rechne(JSON.parse(BEISPIEL));
  // Zinsen 12 × 500 = 6.000. Verwendet 90.000 + 60.000 + 50.000 = 200.000: 45 % = 2.700, 30 % = 1.800, 25 % = 1.500
  assert.deepEqual(a.darlehen.map((d) => [d.zahlungenCent, d.teile.map((t) => t.betragCent), d.nichtAbziehbarCent]), [[600000, [270000, 180000], 150000]]);
  // Lindenweg: 12 × (900 + 150) = 12.600. Kosten 3.000 AfA + 2.700 + 9.000/3 + 4.000/4 + 12 × 140 + 12 × 30 = 11.740
  // Hafenstraße: 12 × (700 + 100) = 9.600. Kosten 2.400 AfA + 1.800 + 12 × 95 + 12 × 25 = 5.640
  assert.deepEqual(a.objekte.map((o) => [o.nummer, o.einnahmenCent, o.werbungskostenCent, o.ueberschussCent]), [[1, 1260000, 1174000, 86000], [2, 960000, 564000, 396000]]);
  assert.deepEqual(a.summe, {
    einnahmenCent: 2220000, werbungskostenCent: 1738000, kuerzungCent: 0, ueberschussCent: 482000,
    personen: [{ name: "Mara Beispiel (erfunden)", ueberschussCent: 43000 }, { name: "Jonas Beispiel (erfunden)", ueberschussCent: 43000 + 396000 }],
  });
  assert.deepEqual(anteile(a, 0)?.map((t) => t.slice(1)), [[86, "20", 430, 43000], [86, "21", 430, 43000]]);
  assert.deepEqual(anteile(a, 1)?.map((t) => t.slice(1)), [[86, "21", 3960, 396000]]); // gehört nur Person B
  assert.deepEqual(a.objekte[0]?.verteilung, [
    { ausJahr: 2023, betragCent: 400000, jahre: 4, diesesJahrCent: 100000, restCent: 100000, letztesJahr: 2026 },
    { ausJahr: 2025, betragCent: 900000, jahre: 3, diesesJahrCent: 300000, restCent: 600000, letztesJahr: 2027 },
  ]);
  // Lindenweg: 1.000 → 4.000 und 3.770 → 860. Hafenstraße: 900 → 1.140 sind 26,7 %, 4.100 → 3.960 sind 3,4 %
  assert.deepEqual(a.objekte.map((o) => o.vorjahr?.zeilen.filter((z) => z.auffaellig).map((z) => z.schluessel)), [["erhaltungVerteilt", "ueberschuss"], ["umgelegt"]]);
  assert.ok(istVermietungen(BEISPIEL));
});

test("Anteile wie in der amtlichen Anleitung: 6.380 € und 120 € für ein Ehepaar", () => {
  // 12.000 − 2.000 − 3.620 = 6.380. 12.000 − 2.000 − 9.880 = 120
  const a = rechne(datei([haus("A", HALB, { ausgaben: [kosten("3620,00")] }), haus("B", HALB, { ausgaben: [kosten("9880,00")] })]));
  assert.deepEqual(anteile(a, 0), [["Ada", 86, "20", 3190, 319000], ["Bo", 86, "21", 3190, 319000]]);
  assert.deepEqual(anteile(a, 1), [["Ada", 86, "20", 60, 6000], ["Bo", 86, "21", 60, 6000]]);
  assert.deepEqual(a.summe.personen.map((p) => p.ueberschussCent), [325000, 325000]);
});

test("Anteile: ungerade Beträge, Verlust und Bruchteile ergeben zusammen immer das Ganze", () => {
  const eins = (ausgabe: string, eig = HALB) => anteile(rechne(datei([haus("A", eig, { ausgaben: [kosten(ausgabe)] })])));
  assert.deepEqual(eins("999,00"), [["Ada", 86, "20", 4501, 450050], ["Bo", 86, "21", 4500, 450050]]); // 9.001 €
  // 8.999,99 €. Im Vordruck 12.000 − 2.000 − 1.001 = 8.999
  assert.deepEqual(eins("1000,01"), [["Ada", 86, "20", 4500, 450000], ["Bo", 86, "21", 4499, 449999]]);
  assert.deepEqual(eins("12001,00"), [["Ada", 86, "20", -1001, -100050], ["Bo", 86, "21", -1000, -100050]]); // Verlust 2.001 €
  // 10.000 € zu 1/3 und 2/3, in der Datei in anderer Reihenfolge: Ada bleibt Person A
  const drittel = rechne(datei([haus("A", [{ name: "Bo", anteil: "2/3" }, { name: "Ada", anteil: "1/3" }])]));
  assert.deepEqual(anteile(drittel), [["Ada", 86, "20", 3333, 333333], ["Bo", 86, "21", 6667, 666667]]);
  const gemischt = rechne(datei([haus("A", [{ name: "Ada", anteil: "1/4" }, { name: "Bo", anteil: "75/100" }])]));
  assert.deepEqual(anteile(gemischt)?.map((t) => t[4]), [250000, 750000]);
});

test("Verbilligte Vermietung: Zeile 86 teilt vor der Kürzung, die Einkommensteuer danach", () => {
  // 40 %: Von 2.000 € Kosten zählen 800 €. Zeile 85 bleibt bei 10.000 €, steuerlich sind es 11.200 €
  const h = haus("A");
  h["wohnungen"][0].vereinbarteWarmmiete = "400,00";
  const a = rechne(datei([h]));
  assert.deepEqual(anteile(a), [["Ada", 86, "20", 5000, 560000], ["Bo", 86, "21", 5000, 560000]]);
  assert.equal(a.summe.kuerzungCent, 120000);
});

test("Darlehen: nach Verwendung, ohne verlorenen Cent", () => {
  const je = (objekt: string, betrag = "10000,00", mehr: Roh = {}) => ({ objekt, betrag, ...mehr });
  const zwei = (d: Roh) => rechne(allein([haus("A", ADA), haus("B", ADA)], { darlehen: [d] }));
  // 100,00 € auf drei gleiche Teile: 33,33 + 33,34 + 33,33
  const einmal = [{ text: "Zinsen", art: "schuldzinsen", betrag: "100,00", datum: "2025-06-30" }];
  const a = zwei(darlehen([je("A"), je("B")], { zahlungen: einmal, andereZwecke: "10000,00" }));
  assert.deepEqual([wert(a, 0, "schuldzinsen"), wert(a, 1, "schuldzinsen"), a.darlehen[0]?.nichtAbziehbarCent], [3333, 3334, 3333]);
  // Kosten der Finanzierung im selben Verhältnis 3:1, in ihrer eigenen Zeile
  const b = zwei(darlehen([je("A", "30000,00"), je("B")], { zahlungen: [...einmal, { text: "Notar", art: "finanzierung", betrag: "400,00", datum: "2025-01-10" }] }));
  assert.deepEqual([wert(b, 0, "schuldzinsen"), wert(b, 1, "schuldzinsen"), wert(b, 0, "geldbeschaffung"), wert(b, 1, "geldbeschaffung")], [7500, 2500, 30000, 10000]);
  // Eigene Zinsen des Objekts kommen dazu: 1.200 / 2 + 50
  const c = rechne(allein([haus("A", ADA, { ausgaben: [kosten("50,00", { text: "Zweites", art: "schuldzinsen" })] }), haus("B", ADA)], { darlehen: [darlehen([je("A"), je("B")])] }));
  assert.equal(wert(c, 0, "schuldzinsen"), 65000);
  assert.ok(c.hinweise.some((h) => h.includes("Grundschuld")));
});

test("Wer den Kredit aufgenommen hat: bei zwei Personen gefragt, bei einer ein Hinweis", () => {
  const hinweise = (d: Roh) => { const a = rechne(d); return [...a.hinweise, ...a.objekte.flatMap((o) => o.hinweise)].filter((h) => h.startsWith("Kredit:")).length; };
  const kredit = { darlehen: [darlehen([{ objekt: "A", betrag: "1000,00", zuordnung: "vermietet" }])] };
  assert.equal(hinweise(allein([haus("A", ADA)], kredit)), 1);
  assert.equal(hinweise(datei([haus("A", ADA)], kredit)), 0);
  bricht(datei([haus("A", ADA)], { ...kredit, paar: { ...nein(PAAR_AUSSCHLUESSE), fremdesDarlehen: true } }), /nicht selbst mit aufgenommen/);
});

test("Darlehen für ein teilweise vermietetes Haus", () => {
  const halb = haus("B", ADA, { wohnflaeche: { gesamt: "100,00", vermietet: "50,00" } });
  const mit = (w: Roh) => allein([haus("A", ADA), halb], { darlehen: [darlehen([{ objekt: "A", betrag: "50000,00" }, { objekt: "B", betrag: "50000,00", ...w }])] });
  // 1.200 € Zinsen, je 600 €. Gemeinsame Kosten zählen zur Hälfte
  assert.equal(wert(rechne(mit({ zuordnung: "gemeinsam" })), 1, "schuldzinsen"), 30000);
  assert.equal(wert(rechne(mit({ zuordnung: "vermietet" })), 1, "schuldzinsen"), 60000);
  bricht(mit({}), /zuordnung/);
});

test("Darlehen: 10-Tage-Regel am Jahreswechsel, auch am Wochenende ohne Aufschub", () => {
  const zins = (datum: string, gehoertZuJahr: number, faelligkeit: string) => wert(rechne(allein([haus("A", ADA)], {
    darlehen: [darlehen([{ objekt: "A", betrag: "50000,00" }], { andereZwecke: "50000,00", zahlungen: [{ text: "Zinsen", art: "schuldzinsen", betrag: "400,00", datum, gehoertZuJahr, faelligkeit }] })],
  })), 0, "schuldzinsen") ?? 0;
  assert.equal(zins("2026-01-10", 2025, "2025-12-31"), 20000); // Samstag, letzter Tag
  assert.equal(zins("2026-01-12", 2025, "2025-12-31"), 0); // Montag danach ist zu spät
  assert.equal(zins("2025-12-30", 2026, "2026-01-02"), 0); // gehört zu 2026
});

test("Verteilte Reparaturen: Rest und letztes Jahr", () => {
  const a = rechne(allein([haus("A", ADA, { erhaltungFrueher: [{ jahr: 2023, betrag: "1000,00", jahre: 3 }, { jahr: 2021, betrag: "1000,01", jahre: 5 }, { jahr: 2024, betrag: "1000,00", jahre: 3 }] })]));
  // 2021: 200,00 im Jahr, im fünften 1.000,01 − 800 = 200,01. 2023: 2 × 333,33, dann 333,34. 2024: danach bleiben 333,34
  assert.deepEqual(a.objekte[0]?.verteilung.map((v) => [v.ausJahr, v.diesesJahrCent, v.restCent, v.letztesJahr]), [[2021, 20001, 0, 2025], [2023, 33334, 0, 2025], [2024, 33333, 33334, 2026]]);
  bricht(allein([haus("A", ADA, { erhaltungFrueher: [{ jahr: 2022, betrag: "1000,00", jahre: 3 }] })]), /2022|2024/);
  const neu = (jahre: number) => allein([haus("A", ADA, { erhaltung: [{ text: "Dach", art: "instandsetzung", bezahlt: "2025-05-01", leistung: "2025-04-20", betrag: "1190,00", netto: "1000,00", verteilenAufJahre: jahre }] })]);
  assert.deepEqual(rechne(neu(5)).objekte[0]?.verteilung.map((v) => [v.diesesJahrCent, v.restCent, v.letztesJahr]), [[23800, 95200, 2029]]);
  assert.deepEqual(rechne(neu(1)).objekte[0]?.verteilung, []);
  bricht(neu(6), /verteilenAufJahre/);
});

test("Vorjahr: Schwellen genau an der Grenze", () => {
  const auffaellig = (vorjahr: Roh, mehr: Roh = {}) => rechne(allein([haus("A", ADA, { vorjahr, ...mehr })])).objekte[0]?.vorjahr?.zeilen.filter((z) => z.auffaellig).map((z) => z.schluessel);
  const v = (miete: string, abschreibung: string, ueberschuss: string, mehr: Roh = {}) => ({ miete, abschreibung, ueberschuss, ...mehr });
  assert.deepEqual(auffaellig(v("10000,00", "2000,00", "8000,00")), ["miete", "ueberschuss"]); // 2.000 von 10.000 = 20 %
  assert.deepEqual(auffaellig(v("10000,01", "2000,00", "8000,01")), ["ueberschuss"]); // knapp unter 20 %. 1.999,99 von 8.000,01 = 25 %
  const anzeige = { ausgaben: [kosten("1000,00")] };
  assert.deepEqual(auffaellig(v("12000,00", "2000,00", "9200,00", { sonstige: "800,00" }), anzeige), ["sonstige"]); // genau 200 €
  assert.deepEqual(auffaellig(v("12000,00", "2000,00", "9199,99", { sonstige: "800,01" }), anzeige), []);
  assert.deepEqual(auffaellig(v("12000,00", "1995,00", "10005,00")), []); // 5,00 € Unterschied
  assert.deepEqual(auffaellig(v("12000,00", "1994,99", "10005,01")), ["abschreibung"]);
  assert.deepEqual(auffaellig(v("12000,00", "2000,00", "9000,00", { sonstige: "1000,00" })), ["sonstige"]); // Kosten fallen ganz weg
});

test("Vorjahr: Lücken werden genannt, nicht als 0 verglichen", () => {
  const v = rechne(allein([haus("A", ADA, { vorjahr: { miete: "12000,00", ueberschuss: "10000,00" } })])).objekte[0]?.vorjahr;
  assert.equal(v?.zeilen.find((z) => z.schluessel === "abschreibung")?.vorjahrCent, null);
  assert.match(v?.hinweise.join("\n") ?? "", /12\.000,00 €, als Überschuss stehen dort 10\.000,00 €/);
  assert.equal(rechne(allein([haus("A", ADA)])).objekte[0]?.vorjahr, null);
  const ohne = haus("A", ADA);
  delete ohne["vorjahr"];
  bricht(allein([ohne]), /„vorjahr“ fehlt/);
  bricht(allein([haus("A", ADA, { vorjahr: { miete: "1,00", mieten: "1,00", ueberschuss: "1,00" } })]), /mieten/);
});

test("2026: gerechnet wird, auch Zeile 86 bleibt offen", () => {
  const h = haus("A");
  h["gebaeude"].bisherAbgeschrieben = "22000,00";
  assert.deepEqual(anteile(rechne(datei([h], { jahr: 2026 }))), [["Ada", null, null, null, 500000], ["Bo", null, null, null, 500000]]);
  bricht(datei([h], { jahr: 2024 }), /2024 wird nicht unterstützt/);
});

test("Jede Ausschlussfrage bricht ab, jede fehlende Antwort auch, und der Umfang nennt sie", () => {
  const genannt = umfang().flatMap((u) => u.ausschluesse).join("\n");
  for (const [feld, text] of Object.entries(PAAR_AUSSCHLUESSE)) {
    const d = datei([haus("A")]);
    d["paar"][feld] = true;
    bricht(d, new RegExp(`„${feld}“.*nicht unterstützt`, "s"));
    delete d["paar"][feld];
    bricht(d, new RegExp(feld));
    assert.ok(genannt.includes(text), feld);
  }
  for (const [feld, text] of Object.entries(DARLEHEN_AUSSCHLUESSE)) {
    const d = allein([haus("A", ADA)], { darlehen: [darlehen([{ objekt: "A", betrag: "1,00" }])] });
    d["darlehen"][0].ausschluss[feld] = true;
    bricht(d, new RegExp(`„${feld}“.*nicht unterstützt`, "s"));
    delete d["darlehen"][0].ausschluss[feld];
    bricht(d, new RegExp(feld));
    assert.ok(genannt.includes(text), feld);
  }
  const einzeln = haus("A", ADA);
  einzeln["ausschluss"].miteigentum = true;
  bricht(allein([einzeln]), /objekte Nr\. 1 „A“.*miteigentum/);
});

test("Eigentum: Anteile, Namen und Personen", () => {
  const eig = (...e: [string, string][]) => datei([haus("A", e.map(([name, anteil]) => ({ name, anteil })))]);
  bricht(eig(["Ada", "1/2"], ["Bo", "1/3"]), /nicht das ganze Objekt/);
  bricht(datei([haus("A", [{ name: "Ada", anteil: "1/2" }])]), /nicht das ganze Objekt/);
  bricht(eig(["Ada", "50 %"], ["Bo", "1/2"]), /Bruch wie im Grundbuch/);
  bricht(eig(["Ada", "1/2"], ["Cem", "1/2"]), /„Cem“ steht nicht in „personen“/);
  bricht(eig(["Ada", "1/2"], ["Ada", "1/2"]), /mehrfach/);
  bricht(eig(), /„eigentuemer“ ist leer/);
  bricht(datei([haus("A")], { personen: ["Ada", "Bo", "Cem"] }), /„personen“ muss/);
  bricht(datei([haus("A")], { personen: [] }), /„personen“ muss/);
  const { paar: _, ...ohne } = datei([haus("A")]);
  bricht(ohne, /paar/);
  bricht({ ...allein([haus("A", ADA)]), paar: nein(PAAR_AUSSCHLUESSE) }, /nur mit zwei Namen/);
  // Gehört nur einer Person etwas, bleibt die andere mit 0 € stehen
  assert.deepEqual(rechne(datei([haus("A", ADA)])).summe.personen.map((p) => p.ueberschussCent), [1000000, 0]);
});

test("Darlehen und Objekte: Tippfehler und Doppeltes", () => {
  bricht(allein([]), /„objekte“ fehlt oder ist leer/);
  bricht(allein([haus("A", ADA), haus("A", ADA)]), /mehrfach/);
  bricht(allein([haus("A", ADA)], { darlehen: [darlehen([{ objekt: "a", betrag: "1,00" }])] }), /„a“ steht nicht in „objekte“/);
  bricht(allein([haus("A", ADA)], { darlehen: [darlehen([])] }), /„verwendung“ ist leer/);
  bricht(allein([haus("A", ADA)], { darlehen: [darlehen([{ objekt: "A", betrag: "1,00" }], { zahlungen: [] })] }), /„zahlungen“ ist leer/);
  bricht(allein([haus("A", ADA)], { dahrlehen: [] }), /dahrlehen/);
  const beide = rechne(allein([haus("A", ADA, { ausgaben: [kosten("80,00")] }), haus("B", ADA, { ausgaben: [kosten("80,00")] })]));
  assert.ok(beide.hinweise.some((h) => h.includes("„Anzeige“ steht mit denselben Angaben bei „A“ und „B“")));
  const doppelt = rechne(allein([haus("A", ADA, { ausgaben: [kosten("600,00", { text: "Darlehen", art: "schuldzinsen" })] })], { darlehen: [darlehen([{ objekt: "A", betrag: "1000,00" }])] }));
  assert.ok(doppelt.hinweise.some((h) => h.includes("gehören nur unter „darlehen“")));
  // Kauf kostete 120.000 €
  const zuViel = (betrag: string) => rechne(allein([haus("A", ADA)], { darlehen: [darlehen([{ objekt: "A", betrag }])] })).hinweise.some((h) => h.includes("„verwendung“ prüfen"));
  assert.deepEqual([zuViel("120000,00"), zuViel("120000,01")], [false, true]);
});

test("Fehler der Rechnung nennen das Objekt", () => {
  const h = haus("B", ADA);
  h["wohnungen"][0].vereinbarteWarmmiete = "600,00"; // 60 %: braucht eine Prognose
  bricht(allein([haus("A", ADA), h]), /„B“: .*Prognose/s);
});
