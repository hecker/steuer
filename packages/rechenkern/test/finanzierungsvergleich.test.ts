import assert from "node:assert/strict";
import { test } from "node:test";
import { FINANZIERUNG_AUSSCHLUESSE, type Finanzierungsvergleich, type Finanzierungsweg, berechneFinanzierungsvergleich } from "../src/index.ts";

type Felder = Record<string, unknown>;
const ausschluss = Object.fromEntries(Object.keys(FINANZIERUNG_AUSSCHLUESSE).map((k) => [k, false]));
const mutter = (f: Felder = {}): Felder => ({ name: "M (erfunden)", betrag: "100000,00", steuersatz: "42", freierPauschbetrag: "1000,00", nahestehend: "nein", fruehere: [], ...f });
const zins = (satz: string): Felder => ({ satz, quelle: "Angebot (erfunden)", vom: "2027-01-04" });
interface Teile { datei?: Felder; holding?: Felder; darlehen?: Felder }
const datei = ({ datei: d, holding, darlehen }: Teile = {}): string => JSON.stringify({
  format: "steuern-finanzierungsvergleich/1", name: "V (erfunden)", auszahlung: "2027-07-01", eltern: [mutter()], kind: { name: "K (erfunden)", steuersatz: "30" },
  holding: { name: "H (erfunden)", hebesatz: 400, gewinn: "10000,00", gewerbeertrag: "10000,00", andereFinanzierungskosten: "0,00", ...holding },
  darlehen: { laufzeit: 2, zinssatz: "4", tilgung: "endfaellig", vergleichszins: null, ...darlehen }, weitergabe: { art: "einlage" }, ausschluss, ...d,
});
const rechne = (t: Teile = {}): Finanzierungsvergleich => berechneFinanzierungsvergleich(datei(t), "2027-01-01");
const weg = (f: Finanzierungsvergleich, art: Finanzierungsweg["art"]): Finanzierungsweg => f.wege.find((w) => w.art === art)!;
const bricht = (t: Teile, muster: RegExp): void => assert.throws(() => rechne(t), (f: Error) => muster.test(f.message) || assert.fail(f.message));

test("Geld von den Eltern: Darlehen an die Holding über zwei Jahre", () => {
  const f = rechne();
  // 100.000 × 4 % = 4.000 im Jahr, 2027 und 2029 je ein halbes Jahr
  assert.deepEqual(f.plan, [
    { jahr: 2027, zinsenCent: 200_000, tilgungCent: 0, offenCent: 10_000_000 },
    { jahr: 2028, zinsenCent: 400_000, tilgungCent: 0, offenCent: 10_000_000 },
    { jahr: 2029, zinsenCent: 200_000, tilgungCent: 10_000_000, offenCent: 0 },
  ]);
  const w = weg(f, "darlehen-holding");
  // Über dem Pauschbetrag: 1.000, 3.000, 1.000. 25 % = 250, 750, 250, Soli 13,75 + 41,25 + 13,75. Zusammen 1.318,75. Persönlich 8.000 × 42 % = 3.360
  assert.deepEqual(w.eltern.map((e) => [e.zinsenCent, e.abgeltungCent, e.persoenlichCent, e.gerechnet, e.steuerCent]), [[800_000, 131_875, 336_000, "abgeltung", 131_875]]);
  // 2027: 10.000 € → 1.500 + 82,50 + 350 × 400 % = 1.400, zusammen 2.982,50. 8.000 € → 1.200 + 66 + 1.120 = 2.386
  // 2028 mit 14 %: 1.400 + 77 + 1.400 = 2.877. 6.000 € → 840 + 46,20 + 840 = 1.726,20
  // 2029 mit 13 %: 1.300 + 71,50 + 1.400 = 2.771,50. 8.000 € → 1.040 + 57,20 + 1.120 = 2.217,20
  assert.deepEqual(w.holding!.jahre.map((j) => [j.steuerOhneCent, j.steuerMitCent]), [[298_250, 238_600], [287_700, 172_620], [277_150, 221_720]]);
  assert.equal(w.holding!.ersparnisCent, 230_160);
  // Ohne Vergleichszins zählt 5,5 %: 1,5 % von 100.000 = 1.500 × 1,897 = 2.845,50
  assert.deepEqual(w.geschenke.map((g) => [g.wertCent, g.steuerCent, g.freibetragRestCent]), [[284_550, 0, 39_715_450]]);
  // Eltern 8.000 − 1.318,75. Holding 2.301,60 − 8.000
  assert.deepEqual(w.veraenderung, { elternCent: 668_125, kindCent: 0, holdingCent: -569_840, zusammenCent: 98_285 });
  assert.ok(w.offen.some((t) => /Ob der Zins üblich ist/.test(t)));
});

test("Geld von den Eltern: persönlicher Satz, wenn die Eltern nahestehen", () => {
  const steuer = (nahestehend: string, steuersatz = "42") => {
    const e = weg(rechne({ datei: { eltern: [mutter({ nahestehend, steuersatz })] } }), "darlehen-holding").eltern[0]!;
    return [e.gerechnet, e.steuerCent];
  };
  assert.deepEqual(steuer("ja"), ["persoenlich", 336_000]);
  assert.deepEqual(steuer("unklar"), ["hoeherer", 336_000]);
  // 8.000 × 10 % = 800, weniger als 1.318,75. Nur bei „unklar“ zählt der höhere Betrag.
  assert.deepEqual(steuer("ja", "10"), ["persoenlich", 80_000]);
  assert.deepEqual(steuer("unklar", "10"), ["hoeherer", 131_875]);
});

test("Geld von den Eltern: Kind leiht und legt ein", () => {
  // Das Kind zieht nichts ab, deshalb bleiben die Eltern auch bei „ja“ bei 25 %.
  const w = weg(rechne({ datei: { eltern: [mutter({ nahestehend: "ja" })] } }), "darlehen-kind");
  assert.deepEqual([w.eltern[0]!.gerechnet, w.eltern[0]!.steuerCent, w.kindOhneAbzugCent, w.holding, w.kindzinsen], ["abgeltung", 131_875, 800_000, null, null]);
  assert.deepEqual(w.veraenderung, { elternCent: 668_125, kindCent: -10_800_000, holdingCent: 10_000_000, zusammenCent: -131_875 });
});

test("Geld von den Eltern: Kind leiht und leiht weiter", () => {
  const f = rechne({ datei: { eltern: [mutter({ nahestehend: "ja" })], weitergabe: { art: "darlehen", zinssatz: "5" } } });
  const w = weg(f, "darlehen-kind");
  // 5.000 im Jahr über zwei Jahre = 10.000. Davon 8.000 an die Eltern. 2.000 × 30 % = 600
  assert.deepEqual(w.kindzinsen, { bekommtCent: 1_000_000, zahltCent: 800_000, steuerCent: 60_000 });
  // Gesetz und BMF-Schreiben passen hier nicht zusammen: höhere Steuer, als offen gezeigt
  assert.deepEqual([w.eltern[0]!.gerechnet, w.eltern[0]!.steuerCent], ["hoeherer", 336_000]);
  assert.ok(w.offen.some((t) => /Rz\. 134/.test(t)));
  // 2027: 7.500 € → 1.125 + 61,87 + 262 × 4 = 1.048, zusammen 2.234,87
  assert.equal(w.holding!.jahre[0]!.steuerMitCent, 223_487);
});

test("Geld von den Eltern: Schenkung an das Kind und direkt an die Holding", () => {
  const f = rechne({ datei: { eltern: [mutter({ betrag: "450000,00" }), mutter({ name: "P (erfunden)", betrag: "50000,00" })] } });
  const [kind, holding] = [weg(f, "schenkung-kind"), weg(f, "zuwendung-holding")];
  // 450.000 − 400.000 = 50.000 × 7 % = 3.500. Jeder Elternteil hat seinen eigenen Freibetrag.
  for (const w of [kind, holding]) {
    assert.deepEqual(w.geschenke.map((g) => g.steuerCent), [350_000, 0]);
    assert.deepEqual(w.veraenderung, { elternCent: -50_000_000, kindCent: -350_000, holdingCent: 50_000_000, zusammenCent: -350_000 });
  }
  // Steuerklasse III: (450.000 − 20.000) × 30 % = 129.000 und (50.000 − 20.000) × 30 % = 9.000
  assert.deepEqual(holding.geschenkeAnHolding.map((g) => g.steuerCent), [12_900_000, 900_000]);
  assert.match(holding.risiken.join(" "), /138\.000,00 €/);
  assert.deepEqual([kind.geschenkeAnHolding, kind.holding, kind.eltern], [[], null, []]);
});

test("Geld von den Eltern: Freibetrag, zehn Jahre und Frist für die Anzeige", () => {
  const frueher = (am: string): Felder => ({ am, wert: "400000,00", steuer: "0,00", gleichesVerhaeltnis: true, davorNochMehr: false });
  const geschenk = (auszahlung: string, fruehere: Felder[] = []) => weg(rechne({ datei: { auszahlung, eltern: [mutter({ fruehere })] } }), "schenkung-kind").geschenke[0]!;
  // 15.05.2027 ist ein Samstag, 17.05.2027 Pfingstmontag
  assert.equal(geschenk("2027-02-15").anzeigeBis, "2027-05-18");
  assert.equal(geschenk("2027-02-15").zaehltNichtMehrAb, "2037-02-15");
  // Freibetrag schon verbraucht: 100.000 × 11 % = 11.000
  assert.equal(geschenk("2027-07-01", [frueher("2017-07-02")]).steuerCent, 1_100_000);
  assert.equal(geschenk("2027-07-01", [frueher("2017-06-30")]).steuerCent, 0);
});

test("Geld von den Eltern: zinsloses Darlehen", () => {
  const fruehere = [{ am: "2024-03-01", wert: "400000,00", steuer: "0,00", gleichesVerhaeltnis: true, davorNochMehr: false }];
  const f = rechne({ datei: { eltern: [mutter({ betrag: "500000,00", fruehere })] }, darlehen: { zinssatz: "0", laufzeit: 10 } });
  for (const art of ["darlehen-holding", "darlehen-kind"] as const) {
    const w = weg(f, art);
    // 500.000 × 5,5 % = 27.500 × 7,745 = 212.987,50, abgerundet 212.900 × 11 % = 23.419
    assert.deepEqual(w.geschenke.map((g) => [g.wertCent, g.steuerCent]), [[21_298_750, 2_341_900]]);
    assert.deepEqual([w.eltern[0]!.steuerCent, w.veraenderung.elternCent, w.veraenderung.zusammenCent], [0, 0, -2_341_900]);
    assert.match(w.todesfall[0]!, /abgezinst/);
  }
  assert.equal(weg(f, "darlehen-holding").holding!.ersparnisCent, 0);
});

test("Geld von den Eltern: kein Zinsvorteil ab 5,5 %, bei höherem Vergleichszins der höhere Wert", () => {
  const vorteil = (zinssatz: string, satz: string | null) => weg(rechne({ darlehen: { zinssatz, vergleichszins: satz === null ? null : zins(satz) } }), "darlehen-holding").geschenke.map((g) => g.wertCent);
  assert.deepEqual(vorteil("5,5", null), []);
  assert.deepEqual(vorteil("5,5", "5,5"), []);
  // 0,01 % von 100.000 = 10 × 1,897 = 18,97
  assert.deepEqual(vorteil("5,49", null), [1_897]);
  // 8 % − 4 % = 4.000 × 1,897 = 7.588, mehr als die 2.845,50 mit 5,5 %
  assert.deepEqual(vorteil("4", "8"), [758_800]);
});

test("Geld von den Eltern: Hinzurechnung erst über 200.000 €", () => {
  // 1.000.000 € zu 6 % ab 01.01.2027: 60.000 € Zinsen im Jahr
  const erstes = (andereFinanzierungskosten: string) => weg(rechne({
    datei: { auszahlung: "2027-01-01", eltern: [mutter({ betrag: "1000000,00" })] }, darlehen: { zinssatz: "6", laufzeit: 1 },
    holding: { gewinn: "100000,00", gewerbeertrag: "100000,00", andereFinanzierungskosten },
  }), "darlehen-holding").holding!.jahre[0]!;
  assert.deepEqual([erstes("140000,00").zinsenCent, erstes("140000,00").hinzurechnungCent], [6_000_000, 0]);
  // 250.000 − 200.000 = 50.000 × 25 % = 12.500. Gewerbeertrag 52.500 × 3,5 % = 1.837,50 → 1.837 × 4 = 7.348. 40.000 → 6.000 + 330
  assert.deepEqual([erstes("190000,00").hinzurechnungCent, erstes("190000,00").steuerMitCent], [1_250_000, 1_367_800]);
  // Schon vorher darüber: nur ein Viertel der neuen Zinsen
  assert.equal(erstes("300000,00").hinzurechnungCent, 1_500_000);
});

test("Geld von den Eltern: Zinsen höher als der Gewinn", () => {
  const f = rechne({ datei: { auszahlung: "2027-01-01" }, darlehen: { laufzeit: 2, tilgung: "gleiche-tilgung" }, holding: { gewinn: "3000,00", gewerbeertrag: "3000,00" } });
  // Zahlungen am 31.12.2027, 31.12.2028 und 01.01.2029: je 33.333,34 Tilgung. 2028: 66.666,66 × 4 % = 2.666,67
  assert.deepEqual(f.plan.map((j) => [j.zinsenCent, j.tilgungCent]), [[400_000, 3_333_334], [266_667, 3_333_334], [0, 3_333_332]]);
  const h = weg(f, "darlehen-holding").holding!;
  // 2027 Verlust 1.000. 2028: 333,33 Gewinn, ganz mit dem Verlust verrechnet. 2029: 3.000 − 666,67 = 2.333,33 → 2.333 × 13 % = 303,29 → 303, Soli 16,66, 2.300 × 3,5 % = 80 × 4 = 320
  assert.deepEqual(h.jahre.map((j) => j.steuerMitCent), [0, 0, 63_966]);
  assert.deepEqual([h.verlustKoerperschaftsteuerCent, h.verlustGewerbesteuerCent], [0, 0]);

  const rest = rechne({ holding: { gewinn: "0,00", gewerbeertrag: "0,00" } });
  const ohneGewinn = weg(rest, "darlehen-holding").holding!;
  assert.deepEqual([ohneGewinn.ersparnisCent, ohneGewinn.verlustKoerperschaftsteuerCent, ohneGewinn.verlustGewerbesteuerCent], [0, 800_000, 800_000]);
  assert.ok(rest.hinweise.some((t) => /bleiben Verluste übrig, 8\.000,00 €/.test(t)));
});

test("Geld von den Eltern: Auszahlung an Silvester", () => {
  const f = rechne({ datei: { auszahlung: "2027-12-31" }, darlehen: { laufzeit: 1, tilgung: "gleiche-tilgung" } });
  assert.deepEqual(f.plan.map((j) => [j.jahr, j.zinsenCent, j.offenCent]), [[2027, 0, 10_000_000], [2028, 400_000, 0]]);
});

test("Geld von den Eltern: Alle zusammen verlieren genau die Steuern", () => {
  for (const tilgung of ["endfaellig", "gleiche-tilgung", "gleiche-rate"]) {
    for (const weitergabe of [{ art: "einlage" }, { art: "darlehen", zinssatz: "4,5" }, { art: "darlehen", zinssatz: "3,21" }]) {
      for (const laufzeit of [1, 7, 30]) {
        const f = rechne({ datei: { auszahlung: "2027-03-17", weitergabe, eltern: [mutter({ betrag: "433333,33", nahestehend: "unklar" }), mutter({ name: "P (erfunden)", betrag: "77777,77" })] }, darlehen: { tilgung, laufzeit, zinssatz: "3,21" } });
        assert.equal(f.plan.at(-1)!.offenCent, 0);
        for (const w of f.wege) {
          const steuern = [...w.eltern, ...w.geschenke].reduce((s, x) => s + x.steuerCent, w.kindzinsen?.steuerCent ?? 0);
          const erwartet = (w.holding?.ersparnisCent ?? 0) - steuern;
          assert.equal(w.veraenderung.zusammenCent, erwartet, `${tilgung} ${laufzeit} ${w.art}`);
        }
      }
    }
  }
});

test("Geld von den Eltern: Abbruch statt falscher Zahl", () => {
  for (const [frage, text] of Object.entries(FINANZIERUNG_AUSSCHLUESSE)) {
    assert.throws(() => rechne({ datei: { ausschluss: { ...ausschluss, [frage]: true } } }), (f: Error) => f.message.includes(text));
    bricht({ datei: { ausschluss: { ...ausschluss, [frage]: undefined } } }, new RegExp(`„${frage}“ fehlt`));
  }
  bricht({ darlehen: { zinssatz: "4,01", vergleichszins: zins("4") } }, /verdeckte Gewinnausschüttung/);
  bricht({ darlehen: { vergleichszins: zins("4") }, datei: { weitergabe: { art: "darlehen", zinssatz: "4,01" } } }, /Das Kind bekommt von der Holding 4,01 % Zinsen/);
  bricht({ datei: { weitergabe: { art: "darlehen", zinssatz: "3,99" } } }, /weniger Zinsen, als es den Eltern zahlt/);
  bricht({ darlehen: { vergleichszins: undefined } }, /„vergleichszins“ fehlt/);
  bricht({ datei: { auszahlung: "2026-12-31" } }, /2026 wird nicht unterstützt/);
  bricht({ datei: { auszahlung: "2028-01-01" } }, /2028 wird nicht unterstützt/);
  bricht({ datei: { eltern: [] } }, /einen oder zwei Einträge/);
  bricht({ datei: { eltern: [mutter(), mutter(), mutter()] } }, /einen oder zwei Einträge/);
  bricht({ datei: { eltern: [mutter({ nahestehend: "vielleicht" })] } }, /„nahestehend“/);
  bricht({ datei: { eltern: [mutter({ freierPauschbetrag: "1000,01" })] } }, /höchstens 1\.000,00 €/);
  bricht({ datei: { eltern: [mutter({ fruehere: [{ am: "2030-01-01", wert: "1,00", steuer: "0,00", gleichesVerhaeltnis: true, davorNochMehr: false }] })] } }, /Schenkung von M \(erfunden\): Datei: Der Erwerb vom 01\.01\.2030/);
  bricht({ holding: { hebesatz: 279 } }, /„hebesatz“/);
  bricht({ holding: { gewinn: "1000000,01" } }, /Nicht unterstützt: „gewinn“/);
  bricht({ darlehen: { laufzeit: 31 } }, /„laufzeit“/);
  bricht({ darlehen: { rate: "5" } }, /rate/);
});

test("Geld von den Eltern: Zinsschranke ab 3 Millionen Euro", () => {
  // 2028 kommen 4.000 € Zinsen dazu
  rechne({ holding: { andereFinanzierungskosten: "2995999,99" } });
  bricht({ holding: { andereFinanzierungskosten: "2996000,00" } }, /2028 Finanzierungskosten von 3\.000\.000,00 € oder mehr/);
});

test("Geld von den Eltern: neutral, mit Rechtsfolgen außerhalb der Steuer", () => {
  const f = rechne({ datei: { weitergabe: { art: "darlehen", zinssatz: "4" } } });
  assert.deepEqual(f.wege.map((w) => w.art), ["darlehen-holding", "darlehen-kind", "schenkung-kind", "zuwendung-holding"]);
  for (const w of f.wege) assert.ok(w.bedingungen.length > 0 && w.risiken.length > 0 && w.todesfall.length > 0);
  for (const stelle of ["§§ 528, 529 BGB", "§ 2325 Abs. 3 BGB", "§ 39 Abs. 1 Nr. 5 InsO", "§ 134 InsO"]) assert.ok(f.ausserhalbSteuer.some((t) => t.includes(stelle)), stelle);
  assert.ok(f.ausserhalbSteuer[0]!.includes("01.07.2037"));
  assert.doesNotMatch(JSON.stringify([f.wege, f.hinweise, f.annahmen]), /am besten|günstigste|lohnt sich|wir empfehlen/i);
  assert.match(f.hinweise[0]!, /keine Empfehlung/);
});
