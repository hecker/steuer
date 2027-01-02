import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type AnlageV, PAAR_AUSSCHLUESSE, SteuernFehler, berechneAnlageV, berechneAnlagenV, leseVermietung, leseVermietungen } from "../src/index.ts";
import { ZIMMER_AUSSCHLUESSE } from "../src/vermietung/zimmer-format.ts";

const lies = (name: string): string => readFileSync(join(import.meta.dirname, "../../../beispiel", name), "utf8");
type Roh = Record<string, any>;
const nein = (fragen: object): Roh => Object.fromEntries(Object.keys(fragen).map((k) => [k, false]));
const rechne = (d: Roh): AnlageV => berechneAnlageV(leseVermietung(JSON.stringify(d)));
const bricht = (d: Roh, muster: RegExp): void => {
  assert.throws(() => rechne(d), (e: unknown) => e instanceof SteuernFehler && muster.test(e.meldungen.join("\n")) || assert.fail(String(e instanceof SteuernFehler ? e.meldungen.join("\n") : e)));
};
const cent = (a: AnlageV, schluessel: string) => a.positionen.find((p) => p.schluessel === schluessel)?.betragCent;

/** Gemietet, 100 m², Zimmer 20 m², gemeinsam 30 m², eine Person vermietet an eine: (20 + 30 / 2) / 100 = 35 % */
function miete(aendern: (d: Roh) => void = () => {}): Roh {
  const d = JSON.parse(lies("zimmer-untermiete-2025.json")) as Roh;
  Object.assign(d, {
    wohnflaeche: { gesamt: "100,00", vermietet: "20,00" },
    einnahmen: [{ text: "Untermiete", art: "miete", betrag: "500,00", vonMonat: 1, bisMonat: 12 }],
    ausgaben: [{ text: "Miete", art: "wohnungsmiete", betrag: "1000,00", vonMonat: 1, bisMonat: 12, zuordnung: "wohnung" }],
  });
  Object.assign(d["zimmer"], { gemeinsameFlaeche: "30,00", moebel: [] });
  aendern(d);
  return d;
}
/** Dieselbe Wohnung im Eigentum: Abschreibung 2 % von 100.000 € = 2.000 €, davon 35 % = 700 € */
function eigentum(aendern: (d: Roh) => void = () => {}): Roh {
  const gast = JSON.parse(lies("zimmer-gaeste-2025.json")) as Roh;
  return miete((d) => {
    Object.assign(d, {
      eigentumswohnung: true, ausschluss: gast["ausschluss"], ausgaben: [], erhaltung: [], weitereArbeiten: [], erhaltungFrueher: [],
      gebaeude: { erwerb: "kauf", fertigstellungsjahr: 1980, uebergang: "2015-01-01", gebaeudekosten: "100000,00", bodenkosten: "20000,00", abschreibung: "linear", bisherAbgeschrieben: "20000,00", nachtraeglicheKosten: [] },
    });
    d["zimmer"].wohnung = "eigentum";
    aendern(d);
  });
}

test("Beispiel zur Miete: jede Zahl von Hand", () => {
  const a = rechne(JSON.parse(lies("zimmer-untermiete-2025.json")));
  // (20 + 24 × 1/2) / 80 = 40 %. Miete 12.000 × 40 % = 4.800. Strom 1.200 × 40 % = 480, Waschmaschine 90 / 2 = 45, Anzeige 25, Bett 476
  assert.deepEqual(a.zimmer?.prozent, { zimmer: "100,00", gemeinschaft: "50,00", wohnung: "40,00" });
  assert.deepEqual([cent(a, "wohnungsmiete"), cent(a, "sonstige")], [480000, 102600]);
  assert.deepEqual([a.einnahmenCent, a.werbungskostenCent, a.ueberschussCent], [624000, 582600, 41400]);
  // Untervermietung steht in der Anlage V-Sonstige, keine Zeile der Anlage V.
  assert.deepEqual(a.zimmer?.untervermietung, { formular: "Anlage V-Sonstige", zeile: 31, kennzahlA: "866", kennzahlB: "867", eintragenEuro: 414 });
  assert.ok(a.positionen.every((p) => p.zeile === null && p.eintragenEuro === null));
  assert.match(a.hinweise.join("\n"), /Erlaubnis des Vermieters \(§§ 540 und 553 BGB\)/);
});

test("Beispiel im Eigentum mit Gästen: jede Zahl von Hand", () => {
  const a = rechne(JSON.parse(lies("zimmer-gaeste-2025.json")));
  // Zimmer 120 / (120 + 40) = 75 %, gemeinsam 146 / (146 + 730) = 1/6. (15 × 75 % + 30 / 6) / 100 = 16,25 %
  // Abschreibung 4.000, Zinsen 2.400, Strom 3.600, je × 16,25 %. Bad 238 / 6 = 39,67. Portal 480 + 91,20
  assert.equal(a.zimmer?.prozent.wohnung, "16,25");
  assert.deepEqual([cent(a, "abschreibung"), cent(a, "schuldzinsen"), cent(a, "nichtUmgelegt"), cent(a, "erhaltungAnteilig"), cent(a, "sonstige")], [65000, 39000, 58500, 3967, 57120]);
  assert.deepEqual([a.einnahmenCent, a.werbungskostenCent, a.ueberschussCent], [480000, 223587, 256413]);
  assert.equal(a.positionen.find((p) => p.schluessel === "miete")?.zeile, 15);
  assert.ok(a.ferienwohnung?.eintragungen.some((e) => e.formular === "Anlage V-FeWo"));
  assert.doesNotMatch(a.hinweise.join("\n"), /Erlaubnis des Vermieters/);
});

test("Flächen und Personen wie im Urteil IX R 19/11: vier Zimmer, vier Mieter, eine Person wohnt selbst dort", () => {
  // (82,2 + 50,8 × 4/5) / 187,7 = 122,84 / 187,7 = 65,44 %
  const a = rechne(miete((d) => {
    d["wohnflaeche"] = { gesamt: "187,70", vermietet: "82,20" };
    Object.assign(d["zimmer"], { gemeinsameFlaeche: "50,80", mietertage: 4 * 365 });
  }));
  assert.equal(a.zimmer?.prozent.wohnung, "65,44");
  // 12.000 × 12.284 / 18.770 = 7.853,38
  assert.equal(a.werbungskostenCent, 785338);
});

test("Zuordnung: Mieter ganz, Zimmer, gemeinsame Räume, ganze Wohnung", () => {
  const mit = (zuordnung: string) => rechne(miete((d) => { d["ausgaben"] = [{ text: "Kosten", art: "sonstige", betrag: "200,00", datum: "2025-05-01", zuordnung }]; })).werbungskostenCent;
  assert.deepEqual(["mieter", "zimmer", "gemeinschaft", "wohnung"].map(mit), [20000, 20000, 10000, 7000]);
  bricht(miete((d) => { d["ausgaben"][0].zuordnung = "mieter"; }), /gehört zur ganzen Wohnung/);
  bricht(miete((d) => { delete d["ausgaben"][0].zuordnung; }), /zuordnung/);
});

test("Kleine Einnahmen: 520,00 € gehen, 520,01 € nicht, und nur bei vorübergehender Vermietung", () => {
  const mit = (betrag: string, voruebergehend: boolean) => rechne(miete((d) => {
    d["einnahmen"] = [{ text: "Gast", art: "miete", betrag, datum: "2025-05-01" }];
    d["ausgaben"] = [{ text: "Strom", art: "sonstige", betrag: "100,00", datum: "2025-05-01", zuordnung: "wohnung" }];
    d["zimmer"].voruebergehend = voruebergehend;
  }));
  const genau = mit("520,00", true);
  assert.deepEqual(genau.zimmer?.kleineEinnahmen, { grenzeCent: 52000, moeglich: true });
  // Gerechnet wird trotzdem: 520 − 100 × 35 %
  assert.equal(genau.ueberschussCent, 48500);
  assert.match(genau.hinweise.join("\n"), /weder die Einnahmen noch die Kosten/);
  assert.equal(mit("520,01", true).zimmer?.kleineEinnahmen.moeglich, false);
  assert.match(mit("520,01", true).hinweise.join("\n"), /zählt alles, nicht nur der Teil darüber/);
  assert.equal(mit("520,00", false).zimmer?.kleineEinnahmen.moeglich, false);
});

test("Nur vorübergehend vermietet: Verlust bricht ab, null nicht, auf Dauer auch nicht", () => {
  const mit = (monat: string, voruebergehend: boolean) => miete((d) => { d["einnahmen"][0].betrag = monat; d["zimmer"].voruebergehend = voruebergehend; });
  // Kosten 12.000 × 35 % = 4.200 = 12 × 350
  assert.equal(rechne(mit("350,00", true)).ueberschussCent, 0);
  bricht(mit("349,99", true), /Verlust von 0,12 €.*nur vorübergehend/);
  assert.equal(rechne(mit("349,99", false)).ueberschussCent, -12);
});

test("Eigentum: Abschreibung nur für die Tage der Vermietung, der Rest des Jahres ist trotzdem verbraucht", () => {
  const ganz = rechne(eigentum());
  assert.deepEqual([ganz.abschreibung.abziehbarCent, ganz.abschreibung.restwertEndeCent], [70000, 7800000]);
  // 01.07. bis 31.12. sind 184 Tage: 2.000 × 184 / 365 = 1.008,22, davon 35 % = 352,88
  const halb = rechne(eigentum((d) => {
    Object.assign(d["zimmer"], { von: "2025-07-01", bewohnertage: 184, mietertage: 184 });
    d["einnahmen"][0].vonMonat = 7;
  }));
  assert.deepEqual([halb.abschreibung.gebaeudeCent, halb.abschreibung.abziehbarCent, halb.abschreibung.restwertEndeCent], [100822, 35288, 7800000]);
  assert.match(halb.hinweise.join("\n"), /vom 01.07.2025 bis 31.12.2025/);
  // Kauf am 01.07. und sofort vermietet: 6 von 12 Monaten, ohne weitere Kürzung
  const kauf = rechne(eigentum((d) => {
    Object.assign(d["gebaeude"], { uebergang: "2025-07-01", bisherAbgeschrieben: "0,00" });
    Object.assign(d["zimmer"], { von: "2025-07-01", bewohnertage: 184, mietertage: 184 });
    d["einnahmen"][0].vonMonat = 7;
  }));
  assert.equal(kauf.abschreibung.abziehbarCent, 35000);
  bricht(eigentum((d) => { Object.assign(d["gebaeude"], { uebergang: "2025-07-01", bisherAbgeschrieben: "0,00" }); }), /vor dem Übergang/);
});

test("Zeitraum und Tage müssen zusammenpassen", () => {
  const zeit = (mehr: Roh) => miete((d) => { Object.assign(d["zimmer"], mehr); });
  bricht(zeit({ bewohnertage: 364 }), /dauert 365 Tage/);
  bricht(zeit({ von: "2024-12-01" }), /müssen in 2025 liegen/);
  bricht(zeit({ von: "2025-06-01", bis: "2025-05-31" }), /„bis“ liegt vor „von“/);
  // Kosten für Januar bis Dezember passen nicht zu einer Vermietung ab März.
  bricht(zeit({ von: "2025-03-01" }), /außerhalb der Vermietung/);
  bricht(miete((d) => { d["zimmer"].gemeinsameFlaeche = "80,01"; }), /zusammen größer/);
  bricht(miete((d) => { d["wohnflaeche"].vermietet = "100,00"; }), /ganze Wohnung ist vermietet/);
});

test("Gäste: Die Tage füllen den Zeitraum der Vermietung, nicht das Jahr", () => {
  const gast = (leer: number): Roh => {
    const d = JSON.parse(lies("zimmer-gaeste-2025.json")) as Roh;
    // 01.06. bis 31.08.: 30 + 31 + 31 = 92 Tage
    Object.assign(d["zimmer"], { von: "2025-06-01", bis: "2025-08-31", bewohnertage: 184, mietertage: 46 });
    Object.assign(d["ferienwohnung"].nutzung, { vermietet: 40, selbst: 10, leer });
    d["ausgaben"] = [];
    return d;
  };
  // Zimmer 40 / 50 = 80 %, gemeinsam 46 / 230 = 20 %: (15 × 80 % + 30 × 20 %) / 100 = 18 %. Abschreibung 4.000 × 92 / 365 = 1.008,22, davon 181,48
  const a = rechne(gast(42));
  assert.deepEqual([a.zimmer?.prozent.wohnung, a.abschreibung.abziehbarCent], ["18,00", 18148]);
  bricht(gast(315), /Es müssen 92 sein, vom 01.06.2025 bis 31.08.2025/);
});

test("Möbel: linear über die Jahre, beim Ende der Vermietung im Jahr Abbruch", () => {
  const bett = { text: "Bett", angeschafft: "2025-01-02", netto: "1000,00", umsatzsteuer: "190,00", abschreibung: "linear", nutzungsdauerJahre: 10, bisherAbgeschrieben: "0,00", zuordnung: "zimmer" };
  assert.equal(cent(rechne(miete((d) => { d["zimmer"].moebel = [bett]; })), "moebel"), 11900);
  bricht(miete((d) => { Object.assign(d["zimmer"], { moebel: [bett], bis: "2025-12-30" }); }), /endete am 30.12.2025/);
  bricht(miete((d) => { Object.assign(d["zimmer"], { moebel: [{ ...bett, angeschafft: "2024-01-02", bisherAbgeschrieben: "119,00" }], von: "2025-01-02" }); }), /die Möbel sind älter/);
});

test("Jede Ausschlussfrage bricht ab, jede fehlende auch", () => {
  for (const frage of Object.keys(ZIMMER_AUSSCHLUESSE)) {
    bricht(miete((d) => { d["zimmer"].ausschluss[frage] = true; }), new RegExp(`„${frage}“.*nicht unterstützt`));
    bricht(miete((d) => { delete d["zimmer"].ausschluss[frage]; }), new RegExp(`„${frage}“ fehlt`));
  }
  // Nach dem Gebäude wird nur gefragt, wenn es dir gehört.
  bricht(eigentum((d) => { delete d["ausschluss"].niessbrauch; }), /„niessbrauch“ fehlt/);
  bricht(miete((d) => { d["ausschluss"].zimmer = true; }), /„zimmer“/);
});

test("Was nicht geht, bricht ab", () => {
  bricht(miete((d) => { d["gebaeude"] = {}; }), /„gebaeude“ gibt es nur, wenn dir die Wohnung gehört/);
  bricht(miete((d) => { d["erhaltung"] = [{}]; }), /gibt es nur, wenn dir die Wohnung gehört/);
  bricht(miete((d) => { d["ausgaben"][0].art = "schuldzinsen"; }), /art/);
  bricht(miete((d) => { d["wohnungen"] = [{ name: "Zimmer", vereinbarteWarmmiete: "1,00", ortsueblicheWarmmiete: "1,00", angehoerige: false }]; }), /muss bei einem Zimmer leer sein/);
  bricht(eigentum((d) => { d["staat"] = "Spanien"; }), /Zimmer im Ausland/);
  bricht(eigentum((d) => { Object.assign(d["gebaeude"], { abschreibung: "degressiv", baubeginnOderKaufvertrag: "2024-01-01", fertigstellungsjahr: 2024, uebergang: "2024-06-01", bisherAbgeschrieben: "2916,67" }); }), /Degressive Abschreibung/);
  bricht(eigentum((d) => { d["ausgaben"] = [{ text: "Miete", art: "wohnungsmiete", betrag: "1,00", datum: "2025-05-01", zuordnung: "wohnung" }]; }), /art/);
});

test("Ehepaar: Zimmer im gemeinsamen Haus geht, in der gemieteten Wohnung nicht", () => {
  const datei = (o: Roh): string => {
    const { format: _f, jahr: _j, ...objekt } = o;
    objekt["ausschluss"] = { ...objekt["ausschluss"] };
    delete objekt["ausschluss"].miteigentum;
    return JSON.stringify({ format: "steuern-vermietungen/1", jahr: 2025, personen: ["Ada", "Ben"], paar: nein(PAAR_AUSSCHLUESSE), objekte: [{ ...objekt, eigentuemer: [{ name: "Ada", anteil: "1/2" }, { name: "Ben", anteil: "1/2" }], vorjahr: null }], darlehen: [] });
  };
  // 6.000 − 700 = 5.300, je 2.650
  const a = berechneAnlagenV(leseVermietungen(datei(eigentum((d) => { Object.assign(d["zimmer"], { bewohnertage: 365 }); }))));
  assert.deepEqual(a.summe.personen.map((p) => p.ueberschussCent), [265000, 265000]);
  assert.throws(() => leseVermietungen(datei(miete())), (e: unknown) => e instanceof SteuernFehler && /braucht eine eigene Datei/.test(e.meldungen.join("\n")));
});

test("2026: Ergebnis ja, Zeile offen", () => {
  const a = rechne(JSON.parse(JSON.stringify(miete()).replaceAll("2025", "2026")));
  assert.equal(a.ueberschussCent, 180000);
  assert.equal(a.zimmer?.untervermietung?.zeile, null);
  assert.match(a.hinweise.join("\n"), /noch offen/);
});
