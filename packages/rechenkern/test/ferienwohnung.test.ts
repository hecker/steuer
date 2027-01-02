import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type AnlageV, DARLEHEN_AUSSCHLUESSE, PAAR_AUSSCHLUESSE, SteuernFehler, VERMIETUNG_AUSSCHLUESSE, berechneAnlageV, berechneAnlagenV, leseVermietung, leseVermietungen } from "../src/index.ts";
import { FERIENWOHNUNG_AUSSCHLUESSE } from "../src/vermietung/ferienwohnung-format.ts";

const BEISPIEL = readFileSync(join(import.meta.dirname, "../../../beispiel/ferienwohnung-2025.json"), "utf8");
type Roh = Record<string, any>;
const nein = (fragen: object): Roh => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const NACHWEISE = { vermittlerSchliesstAus: false, inDerNaehe: false, andereFerienwohnung: false };
const GAESTE = { text: "Reinigung", art: "sonstige", betrag: "500,00", datum: "2025-08-01", zuordnung: "gaeste" };
const WOHNUNG = { text: "Strom", art: "nicht-umgelegt", betrag: "1000,00", datum: "2025-08-01", zuordnung: "wohnung" };

/** Miete 10.000 €, Abschreibung 2 % von 100.000 € = 2.000 €, Wohnung 1.000 €, Gäste 500 €. Keine eigene Nutzung: Überschuss 6.500 € */
function schlicht(aendern: (d: Roh) => void = () => {}): Roh {
  const d = JSON.parse(BEISPIEL) as Roh;
  Object.assign(d, {
    gebaeude: { erwerb: "kauf", fertigstellungsjahr: 1980, uebergang: "2015-01-01", gebaeudekosten: "100000,00", bodenkosten: "20000,00", abschreibung: "linear", bisherAbgeschrieben: "20000,00", nachtraeglicheKosten: [] },
    einnahmen: [{ text: "Gäste", art: "miete", betrag: "10000,00", datum: "2025-08-01" }], ausgaben: [WOHNUNG, GAESTE], fahrten: [], erhaltung: [],
  });
  const f = d["ferienwohnung"];
  delete f.gewinnabsicht;
  Object.assign(f, { nutzung: { selbstnutzung: "keine", vermietet: 200, selbst: 0, leer: 165 }, auslastung: [{ jahr: 2025, vermietet: 200, ortsueblich: 200 }], nachweise: NACHWEISE, moebel: [] });
  aendern(d);
  return d;
}
const rechne = (d: Roh): AnlageV => berechneAnlageV(leseVermietung(JSON.stringify(d)));
const mit = (aendern: (d: Roh) => void): AnlageV => rechne(schlicht(aendern));
const fehler = (aendern: (d: Roh) => void, muster: RegExp): void => {
  assert.throws(() => mit(aendern), (e: unknown) => e instanceof SteuernFehler && muster.test(e.meldungen.join("\n")) || assert.fail(String(e instanceof SteuernFehler ? e.meldungen.join("\n") : e)));
};
const cent = (a: AnlageV, schluessel: string) => a.positionen.find((p) => p.schluessel === schluessel)?.betragCent;
/** Eigene Nutzung: ohne Nachweise und Auslastung, dafür mit Prognose */
const selbst = (nutzung: Roh, mehr: (d: Roh) => void = () => {}) => (d: Roh): void => {
  const f = d["ferienwohnung"];
  Object.assign(f, { nutzung, gewinnabsicht: "positiv" });
  delete f.auslastung;
  delete f.nachweise;
  mehr(d);
};
const regel = (d: Roh): void => {
  d["ferienwohnung"].umsatzsteuer = "regelbesteuert";
  d["einnahmen"] = [{ text: "Gäste", art: "miete", betrag: "1070,00", umsatzsteuer: "70,00", datum: "2025-08-01" }];
  d["ausgaben"] = [{ text: "Reinigung", art: "sonstige", betrag: "119,00", vorsteuer: "19,00", datum: "2025-08-01" }, { text: "Zahlung an das Finanzamt", art: "umsatzsteuer-gezahlt", betrag: "51,00", datum: "2025-10-10" }];
};
const moebel = (mehr: Roh = {}): Roh => ({ text: "Bett", angeschafft: "2025-07-10", netto: "1000,00", umsatzsteuer: "190,00", abschreibung: "linear", nutzungsdauerJahre: 10, bisherAbgeschrieben: "0,00", zuordnung: "wohnung", ...mehr });

test("Beispiel: jede Zahl von Hand", () => {
  const a = rechne(JSON.parse(BEISPIEL));
  // 150 vermietet, 50 selbst, 165 leer: 150 / 200 = 75 %, auch vom Leerstand.
  // Abschreibung 2 % × 180.000 × 75 % = 2.700. Küche 7.140 / 10 × 75 % = 535,50. Zinsen 2.400 × 75 % = 1.800.
  // Dusche 357 × 75 % = 267,75. Strom 1.800 × 75 % = 1.350. Portal 1.380 + Reinigung 1.500 + Fahrt 27 + § 13b 262,20 + Waschmaschine 595 × 75 % = 446,25
  assert.deepEqual(a.ferienwohnung?.zeitanteil.prozent, "75,00");
  assert.deepEqual([cent(a, "moebel"), cent(a, "erhaltungAnteilig"), cent(a, "nichtUmgelegt"), cent(a, "sonstige")], [53550, 26775, 135000, 361545]);
  assert.deepEqual([a.einnahmenCent, a.werbungskostenCent, a.ueberschussCent], [1380000, 1026870, 353130]);
});

test("Vier Arten der Nutzung teilen Leerstand verschieden", () => {
  // 3.000 € für die ganze Wohnung, 500 € nur für Gäste
  assert.equal(mit(() => {}).werbungskostenCent, 350000);
  // 73 Tage vorbehalten: 292 / 365 = 80 % → 2.400 + 500
  assert.equal(mit(selbst({ selbstnutzung: "beschraenkt", vermietet: 200, selbst: 50, leer: 115, vorbehalten: 73 })).werbungskostenCent, 290000);
  // 150 / (150 + 50) = 75 % → 2.250 + 500
  assert.equal(mit(selbst({ selbstnutzung: "jederzeit", vermietet: 150, selbst: 50, leer: 165 })).werbungskostenCent, 275000);
  // (146 + 146 / 2) / 365 = 60 % → 1.800 + 500
  assert.equal(mit(selbst({ selbstnutzung: "unklar", vermietet: 146, selbst: 73, leer: 146 })).werbungskostenCent, 230000);
});

test("Nur ein Teil des Hauses: erst Fläche, dann Zeit", () => {
  const a = mit(selbst({ selbstnutzung: "jederzeit", vermietet: 150, selbst: 50, leer: 165 }, (d) => {
    d["wohnflaeche"] = { gesamt: "100,00", vermietet: "40,00" };
    d["ausgaben"][0].zuordnung = "haus";
  }));
  // (2.000 + 1.000) × 40 % × 75 % = 900, dazu 500
  assert.equal(a.werbungskostenCent, 140000);
});

test("Tage müssen das Jahr genau füllen, auch nach einem Kauf im Jahr", () => {
  fehler((d) => { d["ferienwohnung"].nutzung.leer = 164; }, /364 Tage. Es müssen 365 sein/);
  const kauf = (leer: number) => (d: Roh): void => {
    Object.assign(d["gebaeude"], { uebergang: "2025-07-02", bisherAbgeschrieben: "0,00" });
    Object.assign(d["ferienwohnung"], { nutzung: { selbstnutzung: "keine", vermietet: 100, selbst: 0, leer }, auslastung: [{ jahr: 2025, vermietet: 100, ortsueblich: 100 }] });
  };
  // 02.07. bis 31.12.: 30 + 31 + 30 + 31 + 30 + 31 = 183 Tage. Abschreibung 6 / 12 = 1.000
  assert.equal(mit(kauf(83)).werbungskostenCent, 250000);
  fehler(kauf(82), /Es müssen 183 sein/);
  fehler((d) => { d["ferienwohnung"].nutzung = { selbstnutzung: "keine", vermietet: 200, selbst: 1, leer: 164 }; }, /kostenlose Aufenthalte/);
  fehler(selbst({ selbstnutzung: "beschraenkt", vermietet: 200, selbst: 50, leer: 115, vorbehalten: 49 }), /„vorbehalten“ passt nicht/);
  fehler(selbst({ selbstnutzung: "jederzeit", vermietet: 0, selbst: 0, leer: 365 }), /weder Gäste noch eigene Nutzung/);
});

test("Gewerbe und Zweifel brechen ab, jedes Merkmal einzeln", () => {
  for (const merkmal of ["verpflegung", "service", "rezeption", "wohnanlage", "betrieb"]) {
    fehler((d) => { d["ferienwohnung"].einordnung[merkmal] = "ja"; }, /spricht für ein Gewerbe/);
    fehler((d) => { d["ferienwohnung"].einordnung[merkmal] = "unklar"; }, /ist unklar. Das Programm rät nicht/);
    fehler((d) => { delete d["ferienwohnung"].einordnung[merkmal]; }, new RegExp(merkmal));
  }
});

test("Auslastung: genau 25 % unter dem Üblichen verlangt eine Prognose, ein Tag mehr nicht", () => {
  const tage = (vermietet: number, mehr: Roh = {}) => (d: Roh): void => {
    Object.assign(d["ferienwohnung"], { nutzung: { selbstnutzung: "keine", vermietet, selbst: 0, leer: 365 - vermietet }, auslastung: [{ jahr: 2025, vermietet, ortsueblich: 200 }], ...mehr });
  };
  assert.equal(mit(tage(151)).ueberschussCent, 650000);
  fehler(tage(150), /„gewinnabsicht“ fehlt/);
  fehler(tage(150), /trag unter „auslastung“ bis zu fünf Jahre ein/);
  // Drei Jahre zusammen: 151 + 150 + 149 = 450 von 600 sind genau 75 %, 451 nicht mehr.
  const jahre = (erstes: number) => [{ jahr: 2023, vermietet: erstes, ortsueblich: 200 }, { jahr: 2024, vermietet: 150, ortsueblich: 200 }, { jahr: 2025, vermietet: 149, ortsueblich: 200 }];
  fehler(tage(149, { auslastung: jahre(151) }), /in 3 Jahren zusammen 450 von 600/);
  assert.equal(mit(tage(149, { auslastung: jahre(152) })).ueberschussCent, 650000);
  fehler(tage(149, { auslastung: [jahre(1)[0], jahre(1)[2]] }), /ohne Lücke/);
  fehler(tage(149, { auslastung: [{ jahr: 2025, vermietet: 148, ortsueblich: 200 }] }), /andere vermietete Tage/);
});

test("Gewinnabsicht: negativ bricht immer ab, offen nur beim Verlust", () => {
  const absicht = (wert: string, miete = "10000,00") => selbst({ selbstnutzung: "jederzeit", vermietet: 150, selbst: 50, leer: 165 }, (d) => { d["ferienwohnung"].gewinnabsicht = wert; d["einnahmen"][0].betrag = miete; });
  fehler(absicht("negativ"), /Prognose ist negativ/);
  assert.equal(mit(absicht("offen", "2750,00")).ueberschussCent, 0);
  fehler(absicht("offen", "2749,99"), /Verlust, und die Prognose ist offen/);
  assert.equal(mit(absicht("positiv", "2749,99")).ueberschussCent, -1);
});

test("Möbel: 800,00 € netto sofort, 800,01 € nicht, sonst ab dem Monat des Kaufs", () => {
  const sofort = (netto: string): Roh => { const { nutzungsdauerJahre: _n, bisherAbgeschrieben: _b, ...m } = moebel({ netto, umsatzsteuer: "152,00", abschreibung: "sofort" }); return m; };
  assert.equal(cent(mit((d) => { d["ferienwohnung"].moebel = [sofort("800,00")]; }), "sonstige"), 50000 + 95200);
  fehler((d) => { d["ferienwohnung"].moebel = [sofort("800,01")]; }, /nur bis 800,00 € netto/);
  // 1.190 / 10 = 119 im Jahr, Juli bis Dezember 6 / 12 = 59,50. Mit 75 % Vermietung 44,63 (44,625)
  assert.equal(cent(mit((d) => { d["ferienwohnung"].moebel = [moebel()]; }), "moebel"), 5950);
  assert.equal(cent(mit(selbst({ selbstnutzung: "jederzeit", vermietet: 150, selbst: 50, leer: 165 }, (d) => { d["ferienwohnung"].moebel = [moebel()]; })), "moebel"), 4463);
  // Kauf im April 2022, drei Jahre: 2025 bleiben Januar bis März, 3 von 36 Monaten. 360 × 3 / 36 = 30
  const alt = moebel({ angeschafft: "2022-04-15", netto: "360,00", umsatzsteuer: "0,00", nutzungsdauerJahre: 3, bisherAbgeschrieben: "330,00" });
  assert.equal(cent(mit((d) => { d["ferienwohnung"].moebel = [alt]; }), "moebel"), 3000);
  fehler((d) => { d["ferienwohnung"].moebel = [moebel({ angeschafft: "2026-01-01" })]; }, /liegt nach 2025/);
});

test("Normale Umsatzsteuer: Steuer läuft durch und bleibt am Ende neutral", () => {
  const a = mit(regel);
  assert.deepEqual([cent(a, "miete"), cent(a, "umsatzsteuer"), cent(a, "umsatzsteuerGezahlt"), cent(a, "sonstige")], [100000, 7000, 5100, 11900]);
  // 1.000 Miete − 100 Reinigung − 2.000 Abschreibung = −1.100
  assert.equal(a.ueberschussCent, -110000);
  // Bett 1.000 netto: 6 Monate von 10 Jahren = 50. Die Vorsteuer von 190 ist beim Zahlen eine Ausgabe.
  const b = mit((d) => { regel(d); d["ferienwohnung"].moebel = [moebel({ bezahlt: "2025-07-12" })]; });
  assert.deepEqual([cent(b, "moebel"), cent(b, "sonstige")], [5000, 11900 + 19000]);
  fehler((d) => { regel(d); delete d["einnahmen"][0].umsatzsteuer; }, /Wie viel Umsatzsteuer steckt/);
  fehler((d) => { regel(d); delete d["ausgaben"][0].vorsteuer; }, /als Vorsteuer ab/);
  fehler((d) => { regel(d); selbst({ selbstnutzung: "jederzeit", vermietet: 150, selbst: 50, leer: 165 })(d); }, /zusammen mit normaler Umsatzsteuer/);
});

test("Was nicht geht, bricht ab", () => {
  for (const frage of Object.keys(schlicht()["ferienwohnung"].ausschluss)) fehler((d) => { d["ferienwohnung"].ausschluss[frage] = true; }, /wird nicht unterstützt/);
  fehler((d) => { delete d["ferienwohnung"]; }, /./);
  fehler((d) => { d["wohnungen"] = [{ name: "A", vereinbarteWarmmiete: "1,00", ortsueblicheWarmmiete: "1,00", angehoerige: false }]; }, /leer sein/);
  fehler((d) => { d["erhaltung"] = [{ text: "Dach", art: "instandsetzung", bezahlt: "2025-05-01", leistung: "2025-04-20", betrag: "1190,00", netto: "1000,00", verteilenAufJahre: 2 }]; }, /§ 82b EStDV/);
  fehler(selbst({ selbstnutzung: "jederzeit", vermietet: 150, selbst: 50, leer: 165 }, (d) => { d["ausgaben"] = [{ ...GAESTE, art: "schuldzinsen" }]; }), /nicht nur zu den Gästen/);
});

test("Anlage V-FeWo: vorbehaltene Zeit zählt als eigene Nutzung, 2026 ohne Zeilen", () => {
  const e = (a: AnlageV, text: RegExp) => a.ferienwohnung?.eintragungen.find((x) => text.test(x.text));
  const a = mit(selbst({ selbstnutzung: "beschraenkt", vermietet: 200, selbst: 50, leer: 115, vorbehalten: 73 }));
  assert.equal(e(a, /^Tage/)?.eingabe, "73 / 292 / 0");
  assert.equal(e(a, /^Tage/)?.zeile, 9);
  const b = JSON.parse(JSON.stringify(schlicht((d) => { d["gebaeude"].bisherAbgeschrieben = "22000,00"; })).replaceAll('"2025-', '"2026-').replaceAll('"jahr":2025', '"jahr":2026')) as Roh;
  const neu = rechne(b);
  assert.equal(neu.ueberschussCent, 650000);
  assert.equal(e(neu, /^Tage/)?.zeile, null);
});

test("Ehepaar: Anteile und gemeinsames Darlehen, auch mit eigener Nutzung", () => {
  const { format: _f, jahr: _j, ausschluss, ...objekt } = schlicht(selbst({ selbstnutzung: "jederzeit", vermietet: 150, selbst: 50, leer: 165 }));
  const { miteigentum: _m, ...fragen } = ausschluss;
  const d = {
    format: "steuern-vermietungen/1", jahr: 2025, personen: ["Ada", "Bo"], paar: nein(PAAR_AUSSCHLUESSE), darlehen: [],
    objekte: [{ ...objekt, ausschluss: fragen, eigentuemer: [{ name: "Ada", anteil: "3/4" }, { name: "Bo", anteil: "1/4" }], vorjahr: null }],
  };
  const a = berechneAnlagenV(leseVermietungen(JSON.stringify(d)));
  // 10.000 − 2.750 = 7.250. Drei Viertel 5.437,50, ein Viertel 1.812,50
  assert.deepEqual(a.objekte[0]?.anteile.map((t) => t.ueberschussCent), [543750, 181250]);
  // Zinsen 1.200, davon 75 % = 900: 7.250 − 900 = 6.350
  const kredit = (zuordnung: string): Roh => ({ text: "Darlehen", zahlungen: [{ text: "Zinsen", art: "schuldzinsen", betrag: "100,00", vonMonat: 1, bisMonat: 12 }], verwendung: [{ objekt: objekt["objekt"], betrag: "50000,00", zuordnung }], andereZwecke: "0,00", ausschluss: nein(DARLEHEN_AUSSCHLUESSE) });
  const b = berechneAnlagenV(leseVermietungen(JSON.stringify({ ...d, darlehen: [kredit("wohnung")] })));
  assert.equal(b.objekte[0]?.ueberschussCent, 635000);
  assert.throws(() => leseVermietungen(JSON.stringify({ ...d, darlehen: [kredit("gaeste")] })), /nicht nur zu den Gästen/);
});

test("Gast zahlt im alten Jahr, das Portal im neuen aus: Meldung nennt R 11 EStR, die 10-Tage-Regel gilt nicht", () => {
  fehler((d) => { d["einnahmen"][0].datum = "2026-01-03"; }, /an dem der Gast bezahlt hat, nicht der Tag der Auszahlung \(R 11 EStR\)/);
  fehler((d) => { Object.assign(d["einnahmen"][0], { datum: "2026-01-03", gehoertZuJahr: 2025, faelligkeit: "2026-01-02" }); }, /nicht für Zahlungen von Gästen/);
  // Steuer vom Finanzamt ist weiter regelmäßig: 51,00 € vom 08.01.2026 zählen für 2025.
  const spaet = mit((d) => { regel(d); Object.assign(d["ausgaben"][1], { datum: "2026-01-08", gehoertZuJahr: 2025, faelligkeit: "2026-01-10" }); });
  // 1.070 − 2.000 Abschreibung − 119 − 51 = −1.100
  assert.equal(spaet.ueberschussCent, -110000);
  assert.ok(mit(() => {}).hinweise.some((h) => /R 11 EStR/.test(h)));
  assert.ok(mit(() => {}).hinweise.some((h) => /Gebühr, die der Gast zusätzlich an das Portal zahlt, gehört nicht/.test(h)));
});

test("Die Anleitung für Agenten nennt jede Ausschlussfrage", () => {
  const skill = readFileSync(join(import.meta.dirname, "../../../.agents/skills/ferienwohnung/SKILL.md"), "utf8");
  const fehlt = [VERMIETUNG_AUSSCHLUESSE, FERIENWOHNUNG_AUSSCHLUESSE, PAAR_AUSSCHLUESSE].flatMap((f) => Object.keys(f)).filter((k) => !skill.includes(`\`${k}\``));
  assert.deepEqual(fehlt, []);
});
