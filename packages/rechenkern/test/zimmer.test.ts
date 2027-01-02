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
  // Zimmer 120 / (120 + 40) = 75 %, gemeinsam (94 × 1/3 + 26 × 2/4) / 365 = 44,3333 / 365 = 12,1461 %. (15 × 75 % + 30 × 12,1461 %) / 100 = 14,8938 %
  // Abschreibung 4.000, Zinsen 2.400, Strom 3.600, je × 14,8938 %. Bad 238 × 12,1461 % = 28,91. Portal 480 + 91,20
  assert.deepEqual([a.zimmer?.prozent.gemeinschaft, a.zimmer?.prozent.wohnung], ["12,15", "14,89"]);
  assert.deepEqual([cent(a, "abschreibung"), cent(a, "schuldzinsen"), cent(a, "nichtUmgelegt"), cent(a, "erhaltungAnteilig"), cent(a, "sonstige")], [59575, 35745, 53618, 2891, 57120]);
  assert.deepEqual([a.einnahmenCent, a.werbungskostenCent, a.ueberschussCent], [480000, 208949, 271051]);
  assert.equal(a.positionen.find((p) => p.schluessel === "miete")?.zeile, 15);
  assert.ok(a.ferienwohnung?.eintragungen.some((e) => e.formular === "Anlage V-FeWo"));
  assert.doesNotMatch(a.hinweise.join("\n"), /Erlaubnis des Vermieters/);
});

test("Flächen und Personen wie im Urteil IX R 19/11: vier Zimmer, vier Mieter, eine Person wohnt selbst dort", () => {
  // (82,2 + 50,8 × 4/5) / 187,7 = 122,84 / 187,7 = 65,44 %
  const a = rechne(miete((d) => {
    d["wohnflaeche"] = { gesamt: "187,70", vermietet: "82,20" };
    Object.assign(d["zimmer"], { gemeinsameFlaeche: "50,80", belegung: [{ tage: 365, mieter: 4, bewohner: 1 }] });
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
  // Auf Dauer vermietet und weit über der Grenze: Der Hinweis hilft niemandem.
  assert.doesNotMatch(rechne(miete()).hinweise.join("\n"), /Kleine Einnahmen/);
});

test("Nur vorübergehend vermietet: Verlust bricht ab, null nicht, auf Dauer auch nicht", () => {
  const mit = (monat: string, voruebergehend: boolean) => miete((d) => { d["einnahmen"][0].betrag = monat; d["zimmer"].voruebergehend = voruebergehend; });
  // Kosten 12.000 × 35 % = 4.200 = 12 × 350
  assert.equal(rechne(mit("350,00", true)).ueberschussCent, 0);
  bricht(mit("349,99", true), /Verlust von 0,12 €.*nur vorübergehend/);
  assert.equal(rechne(mit("349,99", false)).ueberschussCent, -12);
  // 300 € Einnahmen, 1.000 € Kosten × 35 %: Verlust 50 €. Bis 520 € nennt die Meldung die Vereinfachung, darüber nicht.
  const wenig = (betrag: string, kosten: string) => miete((d) => {
    Object.assign(d, { einnahmen: [{ text: "Gast", art: "miete", betrag, datum: "2025-05-01" }], ausgaben: [{ text: "Strom", art: "sonstige", betrag: kosten, datum: "2025-05-01", zuordnung: "wohnung" }] });
    d["zimmer"].voruebergehend = true;
  });
  bricht(wenig("300,00", "1000,00"), /Verlust von 50,00 €.*nicht über 520,00 €.*R 21\.2 Abs\. 1 EStR/);
  assert.throws(() => rechne(wenig("520,01", "2000,00")), (e: unknown) => e instanceof SteuernFehler && !/R 21\.2/.test(e.meldungen.join()));
});

test("Eigentum: Abschreibung nur für die Tage der Vermietung, der Rest des Jahres ist trotzdem verbraucht", () => {
  const ganz = rechne(eigentum());
  assert.deepEqual([ganz.abschreibung.abziehbarCent, ganz.abschreibung.restwertEndeCent], [70000, 7800000]);
  // 01.07. bis 31.12. sind 184 Tage: 2.000 × 184 / 365 = 1.008,22, davon 35 % = 352,88
  const halb = rechne(eigentum((d) => {
    Object.assign(d["zimmer"], { von: "2025-07-01", belegung: [{ tage: 184, mieter: 1, bewohner: 1 }] });
    d["einnahmen"][0].vonMonat = 7;
  }));
  assert.deepEqual([halb.abschreibung.gebaeudeCent, halb.abschreibung.abziehbarCent, halb.abschreibung.restwertEndeCent], [100822, 35288, 7800000]);
  assert.match(halb.hinweise.join("\n"), /vom 01.07.2025 bis 31.12.2025/);
  // Kauf am 01.07. und sofort vermietet: 6 von 12 Monaten, ohne weitere Kürzung
  const kauf = rechne(eigentum((d) => {
    Object.assign(d["gebaeude"], { uebergang: "2025-07-01", bisherAbgeschrieben: "0,00" });
    Object.assign(d["zimmer"], { von: "2025-07-01", belegung: [{ tage: 184, mieter: 1, bewohner: 1 }] });
    d["einnahmen"][0].vonMonat = 7;
  }));
  assert.equal(kauf.abschreibung.abziehbarCent, 35000);
  bricht(eigentum((d) => { Object.assign(d["gebaeude"], { uebergang: "2025-07-01", bisherAbgeschrieben: "0,00" }); }), /vor dem Übergang/);
});

test("Zeitraum und Tage müssen zusammenpassen", () => {
  const zeit = (mehr: Roh) => miete((d) => { Object.assign(d["zimmer"], mehr); });
  bricht(zeit({ belegung: [{ tage: 200, mieter: 1, bewohner: 1 }, { tage: 166, mieter: 2, bewohner: 1 }] }), /„belegung“ hat 366 Tage.*nur 365/);
  bricht(zeit({ belegung: [] }), /„belegung“ ist leer, es gibt aber Miete/);
  bricht(zeit({ belegung: [{ tage: 365, mieter: 0, bewohner: 1 }] }), /mieter/);
  bricht(zeit({ belegung: [{ tage: 365, mieter: 1, bewohner: 0 }] }), /bewohner/);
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
    Object.assign(d["zimmer"], { von: "2025-06-01", bis: "2025-08-31", belegung: [{ tage: 40, mieter: 2, bewohner: 2 }] });
    Object.assign(d["ferienwohnung"].nutzung, { vermietet: 40, selbst: 10, leer });
    d["ausgaben"] = [];
    return d;
  };
  // Zimmer 40 / 50 = 80 %, gemeinsam 40 × 2/4 / 92 = 21,739 %: (15 × 80 % + 30 × 21,739 %) / 100 = 18,5217 %. Abschreibung 4.000 × 92 / 365 = 1.008,22, davon 186,74
  const a = rechne(gast(42));
  assert.deepEqual([a.zimmer?.prozent.wohnung, a.abschreibung.abziehbarCent], ["18,52", 18674]);
  bricht(gast(315), /Es müssen 92 sein, vom 01.06.2025 bis 31.08.2025/);
});

test("Möbel: linear über die Jahre, beim Ende der Vermietung im Jahr Abbruch", () => {
  const bett = { text: "Bett", angeschafft: "2025-01-02", netto: "1000,00", umsatzsteuer: "190,00", abschreibung: "linear", nutzungsdauerJahre: 10, bisherAbgeschrieben: "0,00", zuordnung: "zimmer" };
  assert.equal(cent(rechne(miete((d) => { d["zimmer"].moebel = [bett]; })), "moebel"), 11900);
  bricht(miete((d) => { Object.assign(d["zimmer"], { moebel: [bett], bis: "2025-12-30" }); }), /endete am 30.12.2025/);
  bricht(miete((d) => { Object.assign(d["zimmer"], { moebel: [{ ...bett, angeschafft: "2024-01-02", bisherAbgeschrieben: "119,00" }], von: "2025-01-02" }); }), /die Möbel sind älter/);
});

/** Eigenes Modell: jeden Tag einzeln, ohne die Brüche des Programms */
function tagesmodell(tage: { mieter: number; bewohner: number }[], zimmer: number, zimmerTeil: number, gemeinsam: number, gesamt: number): { gemeinschaft: number; wohnung: number } {
  let summe = 0;
  for (const t of tage) summe += t.mieter === 0 ? 0 : t.mieter / (t.mieter + t.bewohner);
  const gemeinschaft = summe / tage.length;
  return { gemeinschaft, wohnung: (zimmer * zimmerTeil + gemeinsam * gemeinschaft) / gesamt };
}

test("Gemeinsame Räume Tag für Tag: 2 Gäste an 60 von 365 Tagen sind 10,96 %", () => {
  const mit = (belegung: Roh[]) => rechne(miete((d) => { Object.assign(d["zimmer"], { belegung }); })).zimmer?.prozent.gemeinschaft;
  // 60 × 2/3 = 40 von 365
  assert.equal(mit([{ tage: 60, mieter: 2, bewohner: 1 }]), "10,96");
  assert.equal(mit([{ tage: 120, mieter: 2, bewohner: 1 }]), "21,92");
  // Halbes Jahr leer: 182 × 1/2 = 91 von 365.
  assert.equal(mit([{ tage: 182, mieter: 1, bewohner: 1 }]), "24,93");
  assert.equal(mit([{ tage: 365, mieter: 1, bewohner: 1 }]), "50,00");
  assert.match(rechne(miete((d) => { d["zimmer"].belegung[0].tage = 182; })).hinweise.join("\n"), /An 183 Tagen war kein Mieter da/);
});

test("600 gewürfelte Fälle gegen das eigene Tagesmodell", () => {
  let zustand = 20270102;
  const wuerfel = (von: number, bis: number): number => {
    zustand = (zustand * 48271) % 2147483647;
    return von + (zustand % (bis - von + 1));
  };
  const euro = (c: number): string => `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}`;
  for (let fall = 0; fall < 600; fall++) {
    const gaeste = fall % 2 === 0;
    const ende = new Date(Date.UTC(2025, 0, wuerfel(30, 365)));
    const dauer = Math.round((ende.getTime() - Date.UTC(2025, 0, 1)) / 86_400_000) + 1;
    const tage = Array.from({ length: dauer }, () => ({ mieter: Math.max(0, wuerfel(-2, 4)), bewohner: wuerfel(1, 3) }));
    tage[0] = { mieter: 1, bewohner: 1 };
    const belegt = tage.filter((t) => t.mieter > 0);
    const gruppen = new Map<string, Roh>();
    for (const t of belegt) {
      const k = `${t.mieter}/${t.bewohner}`;
      gruppen.set(k, { ...t, tage: (gruppen.get(k)?.["tage"] ?? 0) + 1 });
    }
    const selbst = gaeste ? wuerfel(0, dauer - belegt.length) : 0;
    const [gesamt, zimmer] = [wuerfel(6000, 20000), wuerfel(800, 3000)];
    const gemeinsam = wuerfel(0, gesamt - zimmer);
    const kosten = [wuerfel(1, 2_000_000), wuerfel(1, 300_000)] as const;
    const d = miete((x) => {
      x["wohnflaeche"] = { gesamt: euro(gesamt), vermietet: euro(zimmer) };
      x["einnahmen"] = [{ text: "Miete", art: "miete", betrag: "90000,00", datum: "2025-01-05" }];
      x["ausgaben"] = [["wohnung", kosten[0]], ["gemeinschaft", kosten[1]]].map(([zuordnung, c]) => ({ text: String(zuordnung), art: "sonstige", betrag: euro(Number(c)), datum: "2025-01-05", zuordnung }));
      Object.assign(x["zimmer"], { bis: ende.toISOString().slice(0, 10), gemeinsameFlaeche: euro(gemeinsam), belegung: [...gruppen.values()] });
      if (!gaeste) return;
      const f = JSON.parse(lies("zimmer-gaeste-2025.json"))["ferienwohnung"];
      x["ferienwohnung"] = { ...f, nutzung: { selbstnutzung: "jederzeit", vermietet: belegt.length, selbst, leer: dauer - belegt.length - selbst } };
      delete x["zimmer"].moebel;
      for (const frage of ["zwischendurch", "hotelaehnlich", "moebelPrivat"]) delete x["zimmer"].ausschluss[frage];
    });
    const a = rechne(d);
    const soll = tagesmodell(tage, zimmer, belegt.length / (gaeste ? belegt.length + selbst : belegt.length), gemeinsam, gesamt);
    // Jeder der beiden Beträge ist für sich auf ganze Cent gerundet.
    const genau = kosten[0] * soll.wohnung + kosten[1] * soll.gemeinschaft;
    assert.ok(Math.abs(a.werbungskostenCent - genau) <= 1.000001, `Fall ${fall}: ${a.werbungskostenCent} statt ${genau}`);
  }
});

test("Gäste: Tage der Belegung und vermietete Tage müssen gleich sein", () => {
  const mit = (belegung: Roh[]): Roh => { const d = JSON.parse(lies("zimmer-gaeste-2025.json")) as Roh; d["zimmer"].belegung = belegung; return d; };
  for (const belegung of [[], [{ tage: 119, mieter: 1, bewohner: 2 }], [{ tage: 121, mieter: 1, bewohner: 2 }]]) bricht(mit(belegung), /„belegung“ hat \d+ Tage, unter „nutzung“ stehen 120 vermietete/);
});

test("Frühstück und Reinigung sind beim Zimmer kein Gewerbe, eine Organisation wie im Hotel schon", () => {
  const mit = (merkmal: string, antwort: string, umsatzsteuer = "kleinunternehmer"): Roh => {
    const d = JSON.parse(lies("zimmer-gaeste-2025.json")) as Roh;
    d["ferienwohnung"].einordnung[merkmal] = antwort;
    d["ferienwohnung"].umsatzsteuer = umsatzsteuer;
    return d;
  };
  for (const merkmal of ["verpflegung", "service"]) {
    const a = rechne(mit(merkmal, "ja"));
    assert.equal(a.ueberschussCent, 271051);
    assert.match(a.hinweise.join("\n"), /Frühstück und Reinigung:.*noch kein Gewerbe.*H 15\.7 \(2\) EStH/);
  }
  assert.doesNotMatch(rechne(mit("verpflegung", "nein")).hinweise.join("\n"), /Frühstück und Reinigung/);
  for (const merkmal of ["rezeption", "wohnanlage", "betrieb"]) for (const antwort of ["ja", "unklar"]) bricht(mit(merkmal, antwort), /Gewerbe/);
  // Bei einer ganzen Ferienwohnung bleibt es beim Abbruch.
  const ganz = JSON.parse(lies("ferienwohnung-2025.json")) as Roh;
  ganz["ferienwohnung"].einordnung.verpflegung = "ja";
  bricht(ganz, /spricht für ein Gewerbe/);
});

test("Eigene Miete: Im ersten und letzten Monat zählen nur die Tage der Vermietung", () => {
  // 20.07. bis 15.11.: 1.000 × 12/31 = 387,10, drei volle Monate, 1.000 × 15/30 = 500. Zusammen 3.887,10, davon 35 % = 1.360,49. Tage: 12 + 31 + 30 + 31 + 15 = 119
  const a = rechne(miete((d) => {
    Object.assign(d["zimmer"], { von: "2025-07-20", bis: "2025-11-15", belegung: [{ tage: 119, mieter: 1, bewohner: 1 }] });
    for (const x of [d["einnahmen"][0], d["ausgaben"][0]]) Object.assign(x, { vonMonat: 7, bisMonat: 11 });
  }));
  assert.equal(cent(a, "wohnungsmiete"), 136049);
  assert.match(a.hinweise.join("\n"), /zusammen 3\.887,10 € statt 5\.000,00 €/);
});

test("Jede Ausschlussfrage bricht ab, jede fehlende auch", () => {
  for (const frage of Object.keys(ZIMMER_AUSSCHLUESSE)) {
    bricht(miete((d) => { d["zimmer"].ausschluss[frage] = true; }), new RegExp(`„${frage}“.*nicht unterstützt`));
    bricht(miete((d) => { delete d["zimmer"].ausschluss[frage]; }), new RegExp(`„${frage}“ fehlt`));
  }
  // Nach dem Gebäude wird nur gefragt, wenn es dir gehört.
  bricht(eigentum((d) => { delete d["ausschluss"].niessbrauch; }), /„niessbrauch“ fehlt/);
  for (const frage of ["zimmer", "ferienwohnung", "befristet", "selbstGenutzt", "endeImJahr", "einrichtung"]) bricht(miete((d) => { d["ausschluss"][frage] = true; }), new RegExp(`„${frage}“`));
  bricht(miete((d) => { delete d["ausschluss"].umsatzsteuer; }), /„umsatzsteuer“ fehlt/);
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

test("Ehepaar: Zimmer im gemeinsamen Haus und in der gemeinsam gemieteten Wohnung", () => {
  const datei = (o: Roh, anteile = ["1/2", "1/2"], vorjahr: unknown = null): string => {
    const { format: _f, jahr: _j, ...objekt } = o;
    objekt["ausschluss"] = { ...objekt["ausschluss"] };
    delete objekt["ausschluss"].miteigentum;
    return JSON.stringify({ format: "steuern-vermietungen/1", jahr: 2025, personen: ["Ada", "Ben"], paar: nein(PAAR_AUSSCHLUESSE), objekte: [{ ...objekt, eigentuemer: ["Ada", "Ben"].flatMap((name, i) => (anteile[i] ? [{ name, anteil: anteile[i] }] : [])), vorjahr }], darlehen: [] });
  };
  // 6.000 − 700 = 5.300, je 2.650
  const a = berechneAnlagenV(leseVermietungen(datei(eigentum())));
  assert.deepEqual(a.summe.personen.map((p) => p.ueberschussCent), [265000, 265000]);
  // 6.000 − 4.200 = 1.800, je 900. Ohne Nummer, weil es keine Anlage V gibt.
  const m = berechneAnlagenV(leseVermietungen(datei(miete())));
  assert.deepEqual(m.objekte[0]?.anteile.map((p) => [p.ueberschussCent, p.eintragenEuro, p.zeile, p.kennzahl]), [[90000, 900, 31, "866"], [90000, 900, 31, "867"]]);
  assert.deepEqual([m.objekte[0]?.nummer, m.summe.ueberschussCent], [null, 180000]);
  const eintrag = (x: typeof m): string[] => x.objekte.flatMap((o) => o.hinweise).filter((h) => h.startsWith("Untervermietung gehört"));
  assert.deepEqual(eintrag(m), ["Untervermietung gehört in die Anlage V-Sonstige, nicht in die Anlage V: Zeile 31, nur der Überschuss oder Verlust, Ada 900 € (Kennzahl 866), Ben 900 € (Kennzahl 867). Heb die Aufstellung oben auf, das Finanzamt kann danach fragen."]);
  assert.match(eintrag(berechneAnlagenV(leseVermietungen(datei(miete(), ["", "1/1"])))).join(), /Verlust, Ben 1800 € \(Kennzahl 867\)\./);
  assert.match(m.hinweise.join("\n"), /§ 742 BGB/);
  assert.doesNotMatch(m.hinweise.join("\n"), /nur eine Anlage V aus/);
  const falsch = (json: string, muster: RegExp) => assert.throws(() => leseVermietungen(json), (e: unknown) => e instanceof SteuernFehler && muster.test(e.meldungen.join("\n")));
  falsch(datei(miete(), ["1/3", "2/3"]), /„eigentuemer“.*"1\/2"/);
  falsch(datei(miete(), undefined, { ueberschuss: "1,00" }), /„vorjahr“/);
  // Nur eine Person im Mietvertrag: Ihr gehört alles, und die Frage nach anderen Vermietern bleibt.
  assert.deepEqual(berechneAnlagenV(leseVermietungen(datei(miete(), ["1/1"]))).summe.personen.map((p) => p.ueberschussCent), [180000, 0]);
  falsch(datei(miete((d) => { delete d["zimmer"].ausschluss.gemeinsamVermietet; }), ["1/1"]), /„gemeinsamVermietet“ fehlt/);
});

test("2026: Ergebnis ja, Zeile offen", () => {
  const a = rechne(JSON.parse(JSON.stringify(miete()).replaceAll("2025", "2026")));
  assert.equal(a.ueberschussCent, 180000);
  assert.equal(a.zimmer?.untervermietung?.zeile, null);
  assert.match(a.hinweise.join("\n"), /noch offen/);
});
