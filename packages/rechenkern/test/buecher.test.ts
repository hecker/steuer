import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { stimmeSteuernAb } from "../src/buecher/abstimmung.ts";
import { type Buecher, type Jahresdateien, type Kontoblatt, berechneBuecher, berechneGmbh, berechneHolding, leseHolding, leseJahresdateien, monatsstand, tagAlsText } from "../src/index.ts";
import { FIRMA, angaben } from "./gmbh-hilfe.ts";
import { ausgabe, bricht, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const beispiel = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}.json`, import.meta.url), "utf8");
const glimmer = (jahr = 2026): string[] => [beispiel(`gmbh-${jahr}`), beispiel(`gmbh-abschluss-${jahr}`)];
const konto = (b: Buecher, nummer: string): Kontoblatt => b.konten.find((k) => k.konto === nummer) ?? assert.fail(`Konto ${nummer} fehlt`);
const zeilen = (b: Buecher): Record<string, [number, number | null]> => Object.fromEntries([...b.aktiva, ...b.passiva, ...b.guv].map((z) => [z.schluessel, [z.betragCent, z.vorjahrCent]]));
const stand = (b: Buecher, was: string): string | undefined => b.pruefungen.find((p) => p.was === was)?.stand;
const falsche = (b: Buecher): string[] => b.pruefungen.filter((p) => p.stand === "passt-nicht").map((p) => p.was);

/** Zwei Buchungen: 1.000 € Einnahme am 30.06. und 400 € Ausgabe am 01.07., beide ohne Umsatzsteuer */
const klein = (rest: Felder = {}, { bank = "30600,00", vorjahr = {}, firma = {}, laufend = false }: { bank?: string; vorjahr?: Felder; firma?: Felder; laufend?: boolean } = {}): Jahresdateien => leseJahresdateien([
  datei(2026, { ...FIRMA, ...firma }, [
    einnahme("steuerfrei-ohne-vorsteuer", "2026-06-30", { netto: "1000,00", steuer: "0,00", beleg: "e.pdf" }),
    ausgabe("ohne-umsatzsteuer", "2026-07-01", { netto: "400,00", steuer: "0,00", beleg: "a.pdf" }),
  ]),
  angaben(bank, rest, vorjahr),
], { laufend });

test("Bilanz und GuV mit Vorjahr: jede Zeile führt zu ihren Konten, von Hand gerechnet", () => {
  const b = berechneBuecher(leseJahresdateien(glimmer()), { vorjahr: leseJahresdateien(glimmer(2025)) });
  const z = zeilen(b);
  assert.deepEqual([b.summeCent, b.summeVorjahrCent, b.ergebnisCent, b.ergebnisVorjahrCent], [58_865_00, 43_080_00, 10_919_15, 5_070_00]);
  // 2025: 56.000 + 2.000 Umsatz, 20.000 + 1.000 Ware, 12.000 Miete + 300 Versicherung + 1.500 Rückstellung, Steuern 1.087 + 59,78 + 1.033,20
  assert.deepEqual([z["guv:1"], z["guv:5a"], z["guv:8"], z["guv:14"]], [[65_300_00, 58_000_00], [-23_000_00, -21_000_00], [-14_540_00, -13_800_00], [-4_720_85, -2_179_98]]);
  // Nur im Vorjahr belegt: Der Posten bleibt stehen (§ 265 Abs. 8 HGB).
  assert.deepEqual(z["passiva:C.4"], [0, 1_190_00]);
  for (const zeile of [...b.aktiva, ...b.passiva, ...b.guv]) assert.equal(zeile.konten.reduce((s, k) => s + k.betragCent, zeile.ausGuvCent), zeile.betragCent, zeile.schluessel);
  assert.deepEqual(b.passiva.find((x) => x.posten === "B.2")?.konten.map((k) => [k.konto, k.betragCent]), [["2100", 2_238_60], ["2120", 1_950_00], ["2130", 129_25]]);
  assert.equal(stand(b, "Anfang 2026 gleich Schluss 2025"), "passt");
  assert.deepEqual(falsche(b), []);
});

test("Kontoblatt: Anfang, laufender Saldo und Ende, mit Gegenkonto, Buchung und Beleg", () => {
  const b = berechneBuecher(leseJahresdateien(glimmer()));
  const k = konto(b, "1200");
  // 2.380 offen, 15.01. bezahlt; 71.400 am 30.06., bezahlt 10.07.; 1.428 Wartung am 05.10.; 5.950 am 15.12. bleibt offen
  assert.equal(k.anfangCent, 2_380_00);
  assert.deepEqual(k.zeilen.map((z) => [z.datum, z.gegenkonto, z.sollCent, z.habenCent, z.saldoCent, z.herkunft.id, z.herkunft.beleg]), [
    ["2026-01-15", "1500", 0, 2_380_00, 0, "e01", "belege/e01.pdf"],
    ["2026-06-30", "4000", 60_000_00, 0, 60_000_00, "e02", "belege/e02.pdf"],
    ["2026-06-30", "2410", 11_400_00, 0, 71_400_00, "e02", "belege/e02.pdf"],
    ["2026-07-10", "1500", 0, 71_400_00, 0, "e02", "belege/e02.pdf"],
    ["2026-10-05", "4000", 1_200_00, 0, 1_200_00, "e05", "belege/e05.pdf"],
    ["2026-10-05", "2410", 228_00, 0, 1_428_00, "e05", "belege/e05.pdf"],
    ["2026-10-05", "1500", 0, 1_428_00, 0, "e05", "belege/e05.pdf"],
    ["2026-12-15", "4000", 5_000_00, 0, 5_000_00, "e03", "belege/e03.pdf"],
    ["2026-12-15", "2410", 950_00, 0, 5_950_00, "e03", "belege/e03.pdf"],
  ]);
  assert.equal(k.endeCent, 5_950_00);
  assert.equal(k.zeile, "aktiva:B.II.1");
  // Kapital steht im Haben, also mit Minus.
  assert.deepEqual([konto(b, "2000").anfangCent, konto(b, "2000").endeCent], [-25_000_00, -25_000_00]);
});

test("Journal: nach Tagen geordnet, Abschlussbuchungen am Ende, jede Nummer einmal", () => {
  const { journal } = berechneBuecher(leseJahresdateien(glimmer()));
  assert.deepEqual(journal.map((z) => z.nr), journal.map((_, i) => i + 1));
  const erste = journal.findIndex((z) => z.abschluss);
  assert.ok(erste > 0 && journal.slice(erste).every((z) => z.abschluss && z.datum === "2026-12-31"));
  const tage = journal.slice(0, erste).map((z) => z.datum);
  assert.deepEqual(tage, [...tage].sort());
});

test("Belege: genannt, fehlend und berechnet", () => {
  const b = berechneBuecher(leseJahresdateien(glimmer()));
  const fehlt = b.belege.filter((z) => z.stand === "fehlt").map((z) => z.herkunft.id);
  assert.deepEqual(fehlt.sort(), ["a08", "u01", "u02", "u03", "u04"]);
  assert.equal(stand(b, "Belege"), "offen");
  assert.ok(b.belege.some((z) => z.stand === "berechnet" && z.herkunft.text.startsWith("Gewerbesteuer 2026")));
  assert.equal(b.belege.flatMap((z) => z.nummern).length, b.journal.length);
  assert.equal(stand(berechneBuecher(klein()), "Belege"), "passt");
});

test("Zwischenstand am 30.09.: ohne Abschlussbuchungen, von Hand gerechnet", () => {
  const b = berechneBuecher(leseJahresdateien(glimmer(), { laufend: true }), { stand: "2026-09-30" });
  const z = zeilen(b);
  // Bank: 30.000 - 1.190 - 190 + 2.380 - 119 - 240 - 2.142 + 19 - 28.560 - 1.785 - 12.000 - 1.000 - 600 + 71.400 - 6.213 - 357 - 633 - 500
  assert.equal(konto(b, "1500").endeCent, 48_270_00);
  // Anlagen ohne Abschreibung: 2.400 + 1.800. Vorsteuer aus der Bohrmaschine: 57
  assert.deepEqual([z["aktiva:A.II.3"]?.[0], z["aktiva:B.II.4"]?.[0], b.summeCent], [4_200_00, 57_00, 60_827_00]);
  // 60.000 - 24.000 - 300 - (12.000 + 1.500 + 600 + 240 + 100) - 3 Gewerbesteuer 2025 über der Rückstellung
  assert.equal(b.ergebnisCent, 21_257_00);
  assert.equal(b.passiva.find((x) => x.posten === "A.V")?.text, "Vorläufiges Ergebnis");
  assert.ok(b.zwischenstand && b.fehltNoch.length > 0 && b.journal.every((x) => !x.abschluss && x.datum <= "2026-09-30"));
  assert.equal(stand(b, "Geld am 30.09.2026"), "passt");
  assert.equal(stand(b, "Steuererklärung"), "offen");
  // Die GuV des Vorjahres ist ohne seine Dateien nicht bekannt, nicht null.
  assert.deepEqual([z["guv:1"]?.[1], b.ergebnisVorjahrCent, z["aktiva:B.IV"]?.[1]], [null, null, 30_000_00]);
});

test("Zwischenstand: Der letzte Tag des Monats zählt mit, der erste des nächsten nicht", () => {
  assert.equal(konto(berechneBuecher(klein(), { stand: "2026-06-30" }), "1500").endeCent, 31_000_00);
  assert.equal(konto(berechneBuecher(klein(), { stand: "2026-07-31" }), "1500").endeCent, 30_600_00);
  assert.deepEqual(["2026-02", "2028-02", "2026-12", "2026-04"].map(monatsstand), ["2026-02-28", "2028-02-29", "2026-12-31", "2026-04-30"]);
  for (const falsch of ["2026-13", "2026-00", "2026-6", "2026-06-15", "Juni"]) bricht(() => monatsstand(falsch), /kein Monat/);
  bricht(() => berechneBuecher(klein(), { stand: "2027-01-31" }), /muss in 2026 liegen/);
});

test("Zwischenstand: Rechnung vor, Zahlung nach dem Stichtag bleibt offen, Zahlung vor der Leistung ist eine Anzahlung", () => {
  const b = (buchungen: Felder[], bis: string): Buecher => berechneBuecher(leseJahresdateien([datei(2026, FIRMA, buchungen), angaben("0,00")]), { stand: bis });
  const offen = b([einnahme("regel-19", "2026-06-30", { netto: "1000,00", steuer: "190,00", zahlungsdatum: "2026-07-01" })], "2026-06-30");
  assert.deepEqual([konto(offen, "1200").endeCent, konto(offen, "1500").endeCent, offen.ergebnisCent], [1_190_00, 30_000_00, 1_000_00]);
  const anzahlung = b([einnahme("regel-19", "2026-07-01", { netto: "1000,00", steuer: "190,00", zahlungsdatum: "2026-06-30" })], "2026-06-30");
  assert.deepEqual([konto(anzahlung, "2210").endeCent, konto(anzahlung, "1500").endeCent, anzahlung.ergebnisCent], [-1_000_00, 31_190_00, 0]);
});

test("Geld: Stand laut Auszug gegen Konto 1500, Unterschied in Cent", () => {
  const konten = (...staende: Felder[]): Felder => ({ geldkonten: [{ name: "Bank", jahresende: "30600,00", staende }] });
  const gut = berechneBuecher(klein(konten({ datum: "2026-06-30", betrag: "31000,00" })));
  assert.deepEqual([stand(gut, "Geld am 30.06.2026"), stand(gut, "Geld am 31.12.2026")], ["passt", "passt"]);
  const falsch = berechneBuecher(klein(konten({ datum: "2026-06-30", betrag: "30999,99" })));
  assert.deepEqual(falsche(falsch), ["Geld am 30.06.2026"]);
  assert.equal(falsch.pruefungen.find((p) => p.stand === "passt-nicht")?.unterschiedCent, -1);
  // Ein Stand nach dem Stichtag zählt nicht, der fehlende am Stichtag steht als offen da.
  const frueher = berechneBuecher(klein(konten({ datum: "2026-08-31", betrag: "1,00" })), { stand: "2026-07-31" });
  assert.deepEqual([stand(frueher, "Geld am 31.08.2026"), stand(frueher, "Geld am 31.07.2026")], [undefined, "offen"]);
  // Zwei Konten, aber nur ein Stand: kein Vergleich mit halben Zahlen
  const halb = berechneBuecher(klein({ geldkonten: [{ name: "Bank", jahresende: "30500,00", staende: [{ datum: "2026-06-30", betrag: "31000,00" }] }, { name: "Kasse", jahresende: "100,00" }] }));
  assert.equal(stand(halb, "Geld am 30.06.2026"), "offen");
  bricht(() => klein(konten({ datum: "2026-06-30", betrag: "1,00" }, { datum: "2026-06-30", betrag: "2,00" })), /mehrere Stände/);
  bricht(() => klein(konten({ datum: "2026-12-31", betrag: "1,00" })), /zwei verschiedene Stände/);
  bricht(() => klein(konten({ datum: "2025-12-31", betrag: "1,00" })), /liegt nicht in 2026/);
});

test("Überzogenes Konto im Zwischenstand: nur ein Hinweis, der Kontostand entscheidet", () => {
  // 30.000 - 30.500 am 03.03. + 1.000 am 30.06. = -500, dann 500
  const d = (betrag: string): Jahresdateien => leseJahresdateien([
    datei(2026, FIRMA, [ausgabe("ohne-umsatzsteuer", "2026-03-03", { netto: "30500,00", steuer: "0,00" }), einnahme("steuerfrei-ohne-vorsteuer", "2026-06-30", { netto: "1000,00", steuer: "0,00" })]),
    angaben("500,00", { geldkonten: [{ name: "Bank", jahresende: "500,00", staende: [{ datum: "2026-03-31", betrag, beleg: "auszug-03.pdf" }] }] }),
  ]);
  const maerz = berechneBuecher(d("-500,00"), { stand: "2026-03-31" });
  assert.equal(konto(maerz, "1500").endeCent, -500_00);
  assert.deepEqual(falsche(maerz), []);
  assert.deepEqual([stand(maerz, "Geld am 31.03.2026"), maerz.pruefungen.find((p) => p.thema === "geld")?.belege], ["passt", ["auszug-03.pdf"]]);
  assert.match(maerz.hinweise.join(), /am 31\.03\.2026 im Minus: -500,00 €/);
  assert.doesNotMatch(berechneBuecher(d("-500,00"), { stand: "2026-06-30" }).hinweise.join(), /im Minus/);
  // Ein falscher Kontostand fällt weiter auf.
  assert.deepEqual(falsche(berechneBuecher(d("500,00"), { stand: "2026-03-31" })), ["Geld am 31.03.2026"]);
  // Das mitgelieferte Beispiel ist im Mai und Juni überzogen.
  for (const monat of ["2026-05", "2026-06"]) {
    const b = berechneBuecher(leseJahresdateien(glimmer()), { stand: monatsstand(monat) });
    assert.ok(konto(b, "1500").endeCent < 0);
    assert.deepEqual(falsche(b), []);
  }
});

test("Überzogenes Konto der Holding: auch nur ein Hinweis", () => {
  const roh = JSON.parse(beispiel("holding-2026")) as { vorjahr: Felder; vorgaenge: Felder[] };
  const grosse = { ...roh, vorgaenge: [...roh.vorgaenge, { art: "kosten", datum: "2026-06-30", text: "Erfundene Beratung", kategorie: "rechtsberatung", betrag: "163319,51", zahlungsdatum: "2026-06-30" }] };
  const b = berechneBuecher(leseJahresdateien([JSON.stringify(grosse)], { laufend: true }), { stand: "2026-06-30" });
  // 163.319,50 Bestand, siehe unten
  assert.equal(konto(b, "1500").endeCent, -1);
  assert.deepEqual(falsche(b), []);
  assert.match(b.hinweise.join(), /im Minus: -0,01 €/);
});

test("Steuerbescheid über der Rückstellung: offen mit Erklärung, mit „steuernErledigt“ im Ergebnis", () => {
  // Rückstellung 1.000, gezahlt 1.200
  const d = (erledigt: boolean): Jahresdateien => klein(
    { steuern: [{ steuer: "gewerbesteuer", fuerJahr: 2025, datum: "2026-05-05", betrag: "1200,00" }] },
    { bank: "29400,00", vorjahr: { salden: { "1500": "30000,00", "2000": "25000,00", "2020": "4000,00", "2100": "1000,00" }, steuernErledigt: erledigt } },
  );
  const offen = berechneBuecher(d(false), { stand: "2026-06-30" });
  const probe = offen.pruefungen.find((p) => p.konten.includes("2100"));
  assert.deepEqual([probe?.stand, falsche(offen), offen.ergebnisCent], ["offen", [], 1_000_00]);
  assert.match(probe?.text ?? "", /steuernErledigt/);
  const fertig = berechneBuecher(d(true), { stand: "2026-06-30" });
  assert.deepEqual([fertig.pruefungen.some((p) => p.konten.includes("2100")), fertig.ergebnisCent], [false, 800_00]);
});

test("Bank passt am Jahresende nicht: Der Abschluss bricht ab, der Stand für Dezember zeigt den Unterschied", () => {
  const d = klein({}, { bank: "30500,00" });
  bricht(() => berechneBuecher(d), /Das Geld am 31\.12\.2026 passt nicht/);
  const b = berechneBuecher(d, { stand: "2026-12-31" });
  assert.equal(b.pruefungen.find((p) => p.was === "Geld am 31.12.2026")?.unterschiedCent, -100_00);
});

test("Darlehen: ohne Tage kein Zwischenstand, mit Tagen zählt jede Zahlung an ihrem Tag", () => {
  const darlehen = (rest: Felder = {}): Felder => ({ darlehen: [{ name: "Bank", art: "bank", vorjahr: "0,00", jahresende: "5000,00", ...rest }] });
  const ohne = klein(darlehen(), { bank: "35600,00" });
  bricht(() => berechneBuecher(ohne, { stand: "2026-11-30" }), /der Tag fehlt.*bewegungen/);
  assert.equal(konto(berechneBuecher(ohne), "2350").endeCent, -5_000_00);
  const bewegungen = [{ datum: "2026-07-31", betrag: "6000,00", beleg: "vertrag.pdf" }, { datum: "2026-08-01", betrag: "-1000,00" }];
  const mit = klein(darlehen({ bewegungen }), { bank: "35600,00" });
  assert.deepEqual(["2026-06-30", "2026-07-31", "2026-08-31"].map((t) => berechneBuecher(mit, { stand: t }).passiva.find((z) => z.posten === "C.2")?.betragCent), [undefined, 6_000_00, 5_000_00]);
  // Gleiches Ergebnis im Jahr, mit und ohne Tage
  assert.deepEqual(zeilen(berechneBuecher(mit)), zeilen(berechneBuecher(ohne)));
  bricht(() => klein(darlehen({ bewegungen: [{ datum: "2026-07-31", betrag: "5000,01" }] })), /ergeben 5\.000,01/);
  bricht(() => klein(darlehen({ bewegungen: [{ datum: "2026-07-31", betrag: "-1,00" }, { datum: "2026-08-01", betrag: "5001,00" }] })), /mehr getilgt als offen/);
  // Ein Stand vor dem 31.12. lässt sich ohne Tage nicht vergleichen.
  const geld = klein({ ...darlehen(), geldkonten: [{ name: "Bank", jahresende: "35600,00", staende: [{ datum: "2026-06-30", betrag: "31000,00" }] }] });
  assert.equal(stand(berechneBuecher(geld), "Geld am 30.06.2026"), "offen");
});

test("Laufendes Jahr: Werte zum 31.12. dürfen nur im Zwischenstand fehlen", () => {
  const ohneEnde = { geldkonten: [{ name: "Bank", staende: [{ datum: "2026-06-30", betrag: "31000,00" }] }], vorraete: undefined, sozialabgaben: undefined };
  assert.equal(stand(berechneBuecher(klein(ohneEnde, { laufend: true }), { stand: "2026-06-30" }), "Geld am 30.06.2026"), "passt");
  bricht(() => klein(ohneEnde), /jahresende|vorraete/);
  bricht(() => klein({ darlehen: [{ name: "Bank", art: "bank", vorjahr: "0,00" }] }, { laufend: true }), /Im laufenden Jahr fehlt „jahresende“/);
});

test("Vorjahr: Andere Anfangswerte als der Schluss brechen ab und nennen das Konto", () => {
  const [buchungen = "", abschluss = ""] = glimmer();
  const anders = JSON.parse(abschluss) as { vorjahr: { salden: Record<string, string> } };
  Object.assign(anders.vorjahr.salden, { "1500": "30000,01", "2020": "3000,01" });
  const d = leseJahresdateien([buchungen, JSON.stringify(anders)]);
  bricht(() => berechneBuecher(d, { vorjahr: leseJahresdateien(glimmer(2025)), stand: "2026-06-30" }), /Konto 1500 \(Kasse und Bank\): Schluss 2025 30\.000,00 €, Anfang 2026 30\.000,01 €[\s\S]*§ 252/);
  bricht(() => berechneBuecher(leseJahresdateien(glimmer()), { vorjahr: leseJahresdateien(glimmer()) }), /müssen für 2025/);
  bricht(() => berechneBuecher(leseJahresdateien(glimmer()), { vorjahr: leseJahresdateien([beispiel("holding-2026")]) }), /müssen für 2025/);
});

test("UG mit Rücklage: Der Bilanzgewinn führt zu Vortrag, Ergebnis und Einstellung", () => {
  const d = klein({}, { bank: "1600,00", firma: { rechtsform: "ug" }, vorjahr: { salden: { "1500": "1000,00", "2000": "500,00", "2015": "125,00", "2020": "100,00", "2030": "275,00" } } });
  const b = berechneBuecher(d);
  // Gewinn 600 vor Steuern: KSt 90, Soli 4,95, GewSt 600 x 3,5 % = 21 x 4 = 84. Überschuss 421,05, davon ein Viertel 105,27
  assert.equal(b.ergebnisCent, 421_05);
  const gewinn = b.passiva.find((z) => z.text === "Bilanzgewinn");
  assert.deepEqual([gewinn?.betragCent, gewinn?.vorjahrCent, gewinn?.ausGuvCent], [375_00 + 421_05 - 105_27, 375_00, 421_05]);
  assert.deepEqual(gewinn?.konten.map((k) => [k.konto, k.betragCent]), [["2020", 375_00], ["2040", -105_27]]);
  assert.equal(konto(b, "2015").endeCent, -(125_00 + 105_27));
  // Im Zwischenstand gibt es noch keinen Bilanzgewinn. Dort steht der Betrag des Vorjahres in der anderen Zeile, nicht 0.
  const juni = berechneBuecher(d, { stand: "2026-06-30" });
  const vorjahr = Object.fromEntries(juni.passiva.map((z) => [z.posten + z.text, [z.vorjahrCent, z.vorjahrText]]));
  assert.deepEqual(vorjahr["A.IVGewinnvortrag"], [null, "im Bilanzgewinn enthalten"]);
  assert.deepEqual(vorjahr["A.VVorläufiges Ergebnis"], [null, "im Bilanzgewinn enthalten"]);
  assert.deepEqual([vorjahr["A.IVBilanzgewinn"], juni.summeVorjahrCent], [[375_00, null], 1_000_00]);
  assert.ok(!b.passiva.some((z) => z.text.startsWith("Jahres") || z.text.startsWith("Gewinnvortrag")));
});

test("Holding: alle Zeilen der Steuererklärung passen zu den Konten, Zwischenstand von Hand gerechnet", () => {
  const b = berechneBuecher(leseJahresdateien([beispiel("holding-2026")]));
  assert.deepEqual(falsche(b), []);
  assert.ok(b.pruefungen.filter((p) => p.thema === "steuer" && p.stand === "passt").length >= 14);
  assert.deepEqual([b.ergebnisCent, b.summeCent], [80_528_37, 337_259_37]);
  const juni = berechneBuecher(leseJahresdateien([beispiel("holding-2026")]), { stand: "2026-06-30" });
  // 41.500 - 150 + 80.000 - 2.000 - 30 - 1.190 + 22.087,50 + 14.725 + 8.835 - 428 - 30
  assert.equal(konto(juni, "1500").endeCent, 163_319_50);
  // Halbes Jahr Zinsen: 60.000 x 4 % / 2 Schuld, 50.000 x 6 % / 2 Ertrag
  assert.deepEqual([juni.guv.find((z) => z.posten === "13")?.betragCent, juni.guv.find((z) => z.posten === "10")?.betragCent], [-1_200_00, 1_500_00]);
  // Das Ergebnis 2025 ist erst am 15.06. festgestellt. Vorher gehört es schon zum Vortrag, nicht zum laufenden Ergebnis.
  const mai = berechneBuecher(leseJahresdateien([beispiel("holding-2026")]), { stand: "2026-05-31" });
  assert.deepEqual(mai.passiva.find((z) => z.posten === "A.IV")?.konten.map((k) => [k.konto, k.betragCent]), [["2020", -6_000_00], ["2030", -8_500_00]]);
});

test("Holding mit mehreren Gesellschaftern: Zinsen auf eigenem Konto, alle Prüfungen passen", () => {
  const d = () => leseJahresdateien([beispiel("holding-gesellschafter-2026")]);
  const b = berechneBuecher(d());
  assert.deepEqual(falsche(b), []);
  // Dividende 20.000 - Kosten 2.120 - Zinsen 1.000 + Abrundung der Steuer 0,74
  assert.equal(b.ergebnisCent, 16_880_74);
  assert.equal(konto(b, "4305").endeCent, 1_000_00);
  const juni = berechneBuecher(d(), { stand: "2026-06-30" });
  assert.deepEqual([falsche(juni), konto(juni, "4305").endeCent], [[], 500_00]);
});

test("Holding: Kontostände im Jahr und fehlendes Jahresende", () => {
  const roh = JSON.parse(beispiel("holding-2026")) as Felder;
  const { jahresende: _, ...ohne } = roh;
  const d = (cent: string): Jahresdateien => leseJahresdateien([JSON.stringify({ ...ohne, kontostaende: [{ datum: "2026-06-30", betrag: cent }] })], { laufend: true });
  assert.equal(stand(berechneBuecher(d("163319,50"), { stand: "2026-06-30" }), "Geld am 30.06.2026"), "passt");
  assert.deepEqual(falsche(berechneBuecher(d("163319,49"), { stand: "2026-06-30" })), ["Geld am 30.06.2026"]);
  bricht(() => leseJahresdateien([JSON.stringify(ohne)]), /jahresende/);
});

test("Jeder Monat geht auf und endet im Dezember bei denselben Zahlungen wie der Abschluss", () => {
  for (const d of [leseJahresdateien(glimmer()), leseJahresdateien([beispiel("holding-2026")])]) {
    const bank = Array.from({ length: 12 }, (_, i) => konto(berechneBuecher(d, { stand: monatsstand(`2026-${String(i + 1).padStart(2, "0")}`) }), "1500"));
    assert.equal(bank[11]?.endeCent, konto(berechneBuecher(d), "1500").endeCent);
    // Ein Monat ist immer der Anfang des nächsten.
    bank.slice(1).forEach((k, i) => assert.ok(k.zeilen.length >= (bank[i]?.zeilen.length ?? 0), tagAlsText(`2026-${String(i + 2).padStart(2, "0")}-01`)));
  }
});

test("Steuererklärung: Eine falsche oder vergessene Zeile fällt auf", () => {
  const d = leseJahresdateien(glimmer());
  const b = berechneBuecher(d);
  const abschluss = d.art === "gmbh" ? berechneGmbh(d.buchhaltung, d.angaben) : assert.fail();
  const mit = (ausfuellhilfe: typeof abschluss.ausfuellhilfe): string[] => stimmeSteuernAb({ ...abschluss, ausfuellhilfe }, b.konten, b.journal).filter((p) => p.stand === "passt-nicht").map((p) => p.was);
  assert.deepEqual(mit(abschluss.ausfuellhilfe), []);
  // Beide Wege hängen zusammen: Der Gewinn für die Gewerbesteuer enthält die nicht abziehbaren Kosten.
  assert.deepEqual(mit(abschluss.ausfuellhilfe.map((e) => (e.schluessel === "nichtAbziehbar" ? { ...e, betragCent: e.betragCent + 1 } : e))), ["Anlage GK: Andere nicht abziehbare Kosten", "GewSt 1 A: Gewinn aus Gewerbebetrieb"]);
  assert.deepEqual(mit(abschluss.ausfuellhilfe.filter((e) => e.schluessel !== "nichtAbziehbar")), ["Zeile „nichtAbziehbar“ fehlt in der Steuererklärung", "GewSt 1 A: Gewinn aus Gewerbebetrieb"]);
});

test("Zwischenstand mit mehr Schulden als Vermögen warnt, zu kleines Stammkapital bricht ab", () => {
  const verlust = (betrag: string): Jahresdateien => leseJahresdateien([datei(2026, FIRMA, [ausgabe("ohne-umsatzsteuer", "2026-03-03", { netto: betrag, steuer: "0,00", zahlungsdatum: null })]), angaben("30000,00")]);
  assert.match(berechneBuecher(verlust("30000,01"), { stand: "2026-03-31" }).hinweise.join(), /vorläufigen Zahlen.*Überschuldung/);
  assert.match(berechneBuecher(verlust("17500,00"), { stand: "2026-03-31" }).hinweise.join(), /Hälfte des Stammkapitals/);
  assert.deepEqual(berechneBuecher(verlust("17499,99"), { stand: "2026-03-31" }).hinweise, []);
  const wenig = { vorjahr: { salden: { "1500": "1000,00", "2000": "1000,00" } } };
  bricht(() => berechneBuecher(klein({}, wenig), { stand: "2026-06-30" }), /mindestens 25\.000,00/);
});

test("Dateien: falsche Art, falsche Mischung und Jahr ohne Wissen brechen ab", () => {
  const [buchungen = "", abschluss = ""] = glimmer();
  for (const falsch of [[buchungen], [abschluss], [beispiel("holding-2026"), abschluss], []]) bricht(() => leseJahresdateien(falsch), /passen nicht zusammen/);
  bricht(() => leseJahresdateien([buchungen, buchungen]), /dasselbe Format/);
  bricht(() => berechneBuecher(klein({}, { firma: { rechtsform: "einzelunternehmen" } }), { stand: "2026-06-30" }), /nur für UG und GmbH/);
});

test("Jahr der Gründung bricht ab, auch als Vorjahr", () => {
  const gmbh = [beispiel("gmbh-gruendung-2026"), beispiel("gmbh-gruendung-abschluss-2026")];
  bricht(() => berechneBuecher(leseJahresdateien(gmbh)), /2026 ist das Jahr der Gründung.*steuern gmbh/);
  bricht(() => berechneBuecher(leseJahresdateien(gmbh), { stand: monatsstand("2026-09") }), /Jahr der Gründung/);
  bricht(() => berechneBuecher(leseJahresdateien([beispiel("holding-gruendung-2026")])), /2026 ist das Jahr der Gründung.*steuern holding/);
  // Das Jahr danach rechnet ohne „--vorjahr“, und die Meldung sagt es.
  const erstes = leseJahresdateien([beispiel("holding-gruendung-2026")]);
  const text = JSON.parse(beispiel("holding-gruendung-2026"));
  const { folgejahr } = berechneHolding(leseHolding(JSON.stringify(text)));
  Object.assign(text, { jahr: 2027, gruendung: undefined, vorjahr: { ...folgejahr.vorjahr, feststellung: "2027-05-03" }, vorgaenge: [] });
  text.beteiligungen[0].anteilJahresbeginn = "5";
  text.ebilanz.vorjahrBeginn = "2026-08-03";
  text.jahresende.rueckstellungAbschluss = "0,00";
  const zweites = leseJahresdateien([JSON.stringify(text)]);
  bricht(() => berechneBuecher(zweites, { vorjahr: erstes }), /2026 ist das Jahr der Gründung\..*Lass „--vorjahr“ weg: Dann rechnet „buecher“ 2027 mit den Anfangswerten aus „vorjahr“\. Ob sie .* passen, prüft das Programm dann nicht/);
  const vorjahr = (nachGruendung: boolean) => berechneBuecher(zweites, { nachGruendung }).pruefungen.find((p) => p.thema === "vorjahr");
  assert.deepEqual([vorjahr(true)?.stand, vorjahr(false)?.stand], ["offen", "offen"]);
  assert.match(vorjahr(true)?.text ?? "", /2026 ist das Jahr der Gründung\. Bücher gibt es dafür noch nicht/);
  assert.match(vorjahr(false)?.text ?? "", /Die Dateien für 2026 sind nicht dabei\. War 2026 das Jahr der Gründung, ist das richtig so/);
});

test("Ausschüttung: jeder Satz führt zur Angabe und zum Beschluss, im Zwischenstand davor fehlt sie", () => {
  // 4.000 € Ausschüttung: 2.945 € an die Gesellschafter, 1.055 € Steuer, beides am 05.05.
  const d = (bank: string): Jahresdateien => klein({ ausschuettungen: [{ beschlossenAm: "2026-05-04", ausgezahltAm: "2026-05-05", betrag: "4000,00", kapitalertragsteuer: "1000,00", solidaritaetszuschlag: "55,00", kirchensteuer: "0,00", steuerGezahlt: "1055,00", steuerGezahltAm: "2026-05-05", beleg: "beschluss.pdf" }] }, { bank });
  const b = berechneBuecher(d("26600,00"));
  const saetze = b.journal.filter((z) => z.herkunft.id === "ausschuettungen Nr. 1");
  assert.deepEqual(saetze.map((z) => [z.soll, z.haben, z.betragCent, z.herkunft.beleg, z.abschluss]), [["2020", "1500", 2_945_00, "beschluss.pdf", false], ["2020", "2400", 1_055_00, "beschluss.pdf", false], ["2400", "1500", 1_055_00, "beschluss.pdf", false]]);
  assert.equal(b.belege.find((z) => z.herkunft.id === "ausschuettungen Nr. 1")?.stand, "genannt");
  assert.deepEqual(falsche(b), []);
  const april = berechneBuecher(d("26600,00"), { stand: monatsstand("2026-04") });
  assert.equal(april.journal.some((z) => z.herkunft.id.startsWith("ausschuettungen")), false);
});

test("Halb eingezahltes Stammkapital: eigener Name, Herkunft mit Beleg, Zwischenstand vor und nach der Zahlung", () => {
  const vorjahr = { salden: { "1500": "17500,00", "2000": "25000,00", "2005": "-12500,00", "2020": "5000,00" } };
  const d = (einzahlungen: Felder[], bank: string, eingefordert = "12500,00"): Jahresdateien => klein({ einlagen: { eingefordert, beleg: "beschluss.pdf", einzahlungen } }, { bank, vorjahr });
  const teil = d([{ datum: "2026-08-03", betrag: "5000,00", beleg: "auszug.pdf" }], "23100,00");
  const a1 = (b: Buecher) => b.passiva.find((z) => z.posten === "A.I");
  // Bank 17.500 + 600 + 5.000 = 23.100, offen 7.500: 30.600 = 25.000 + 5.000 + 600
  const jahr = berechneBuecher(teil);
  assert.deepEqual([jahr.summeCent, jahr.summeVorjahrCent, a1(jahr)?.text, a1(jahr)?.betragCent, a1(jahr)?.vorjahrCent], [30_600_00, 17_500_00, "Gezeichnetes oder eingefordertes Kapital", 25_000_00, 12_500_00]);
  assert.deepEqual(falsche(jahr), []);
  assert.deepEqual(jahr.belege.filter((z) => z.herkunft.id.startsWith("einlagen")).map((z) => [z.herkunft.id, z.herkunft.beleg]), [["einlagen.eingefordert", "beschluss.pdf"], ["einlagen.einzahlungen Nr. 1", "auszug.pdf"]]);
  // Ende Juni: 17.500 + 1.000 = 18.500 = 12.500 + 5.000 + 1.000
  const juni = berechneBuecher(teil, { stand: monatsstand("2026-06") });
  assert.deepEqual([juni.summeCent, a1(juni)?.text, a1(juni)?.betragCent], [18_500_00, "Eingefordertes Kapital", 12_500_00]);
  assert.ok(juni.fehltNoch.some((t) => t.startsWith("Neu eingefordertes Stammkapital")));
  assert.deepEqual([falsche(juni), juni.hinweise.filter((h) => h.includes("Stammkapital"))], [[], []]);
  // Ende August: 17.500 + 600 + 5.000 + 7.500
  assert.equal(berechneBuecher(teil, { stand: monatsstand("2026-08") }).summeCent, 30_600_00);
  const nichts = berechneBuecher(d([], "18100,00", "0,00"));
  assert.deepEqual([a1(nichts)?.text, nichts.summeCent, falsche(nichts)], ["Eingefordertes Kapital", 18_100_00, []]);
});

test("Holding mit Depot: Belege, Zwischenstand und Gegenprobe der Steuern", () => {
  const b = berechneBuecher(leseJahresdateien([beispiel("holding-depot-2026")]));
  assert.equal(b.ergebnisCent, 475_303);
  assert.equal(b.pruefungen.some((p) => p.stand === "passt-nicht"), false);
  // 97,80 Vorabpauschale + 61,25 + 150 + 37,60. Die Steuer auf die Vorabpauschale geht gegen die Bank, nicht gegen einen Ertrag.
  assert.match(b.pruefungen.find((p) => p.was === "Anlage WA: Einbehaltene Kapitalertragsteuer")?.text ?? "", /^346,65 €, auch laut Konten/);
  assert.equal(b.guv.find((z) => z.posten === "11")?.text, "Sonstige Zinsen und ähnliche Erträge");
  const verkauf = b.belege.find((z) => z.herkunft.id === "depot.bewegungen Nr. 11");
  assert.deepEqual([verkauf?.herkunft.beleg, verkauf?.datum, verkauf?.konten], ["2026-11-02-verkauf.pdf", "2026-11-02", ["1500", "1730", "3445"]]);

  // Juni, auch ohne Werte zum 31.12.: 1.990 Gewinn + 600 + 350 − 149,59 Stückzinsen − 150 Beitrag
  const roh = JSON.parse(beispiel("holding-depot-2026"));
  delete roh.jahresende;
  for (const w of roh.depot.wertpapiere) delete w.ende;
  const juni = berechneBuecher(leseJahresdateien([JSON.stringify(roh)], { laufend: true }), { stand: "2026-06-30" });
  assert.equal(juni.ergebnisCent, 264_041);
  assert.equal(juni.konten.find((k) => k.konto === "1500")?.endeCent, 1_679_438);
  assert.ok(juni.fehltNoch.some((t) => /^Depot: Kurse vom Jahresende/.test(t)));
  bricht(() => leseJahresdateien([JSON.stringify(roh)]), /„ende“ fehlt/);
});

test("Im Vorjahr bezahlt ohne „von“: Der Zwischenstand geht, das ganze Jahr bricht ab", () => {
  const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
  const d = leseJahresdateien([lies("gmbh-2026.json"), lies("gmbh-abschluss-2026.json").replace('"bis": "2026-06-30"', '"bis": "2027-06-30"')]);
  assert.equal(berechneBuecher(d, { stand: "2026-09-30" }).konten.find((k) => k.konto === "1600")?.endeCent, 300_00);
  assert.throws(() => berechneBuecher(d), /„von“ fehlt/);
});
