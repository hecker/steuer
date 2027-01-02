import assert from "node:assert/strict";
import { test } from "node:test";
import { type Belegliste, SteuernFehler, leseBelegliste, leseBuchhaltung, planeAblage, verknuepfe } from "@steuern/rechenkern";
import { gleicheKontoAb } from "../src/konto/abgleich.ts";
import type { Kontoauszug, Umsatzangabe } from "../src/konto/format.ts";
import { rechnungsnummern } from "../src/konto/zahlungen.ts";

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const leer: Belegliste = { format: "steuern-belege/1", belege: [] };
const eintrag = (nummer: number, sha256: string, name = "x.pdf") => ({ nummer, datei: `Beleg${String(nummer).padStart(4, "0")}_${name}`, original: name, sha256, aufgenommenAm: "2026-04-01" });

test("Ablage: fortlaufende Nummer, gleicher Inhalt nur einmal", () => {
  const plan = planeAblage(leer, [{ pfad: "miete.pdf", sha256: A }, { pfad: "alt/miete kopie.pdf", sha256: A }, { pfad: "alt/hosting.pdf", sha256: B }], "2026-04-01");
  assert.deepEqual(plan.neu.map((b) => [b.nummer, b.datei, b.original, b.quelle, b.aufgenommenAm]), [
    [1, "Beleg0001_miete.pdf", "miete.pdf", "miete.pdf", "2026-04-01"],
    [2, "Beleg0002_hosting.pdf", "hosting.pdf", "alt/hosting.pdf", "2026-04-01"],
  ]);
  assert.deepEqual(plan.schonDa, [{ quelle: "alt/miete kopie.pdf", nummer: 1, datei: "Beleg0001_miete.pdf" }]);
});

test("Ablage: zählt nach der höchsten Nummer weiter und füllt keine Lücke", () => {
  const plan = planeAblage({ ...leer, belege: [eintrag(2, A), eintrag(9999, B)] }, [{ pfad: "neu.pdf", sha256: C }, { pfad: "anders.pdf", sha256: B }], "2026-05-02");
  assert.deepEqual(plan.neu.map((b) => b.datei), ["Beleg10000_neu.pdf"]);
  assert.deepEqual(plan.schonDa.map((b) => b.nummer), [9999]);
});

test("Ablage: lange Namen und Umlaute passen ins Dateisystem, die Endung bleibt", () => {
  // „u“ und zwei Punkte als eigene Zeichen, wie macOS sie speichert: zusammen ein Zeichen mit 2 Byte, also 100 von 150.
  const [beleg] = planeAblage(leer, [{ pfad: `${"u\u0308".repeat(150)}.pdf`, sha256: A }], "2026-04-01").neu;
  assert.equal(beleg?.datei, `Beleg0001_${"ü".repeat(100)}.pdf`);
});

test("Die Belegnummer gilt beim Kontoabgleich nie als Rechnungsnummer", () => {
  assert.deepEqual(rechnungsnummern(["Beleg0001_miete.pdf"]), []);
  assert.deepEqual(rechnungsnummern(["Beleg12345_miete.pdf"]), []);
  for (const name of ["RE-2026-014.pdf", "4711.pdf", "rechnung 20260815.pdf"]) assert.deepEqual(rechnungsnummern([`Beleg0001_${name}`]), rechnungsnummern([name]), name);
  assert.deepEqual(rechnungsnummern(["Beleg0001_RE-2026-014.pdf"]), ["re2026014"]);
});

test("Belegliste: beschädigte Listen brechen ab", () => {
  const mit = (...belege: unknown[]) => () => leseBelegliste(JSON.stringify({ format: "steuern-belege/1", belege }));
  assert.equal(mit(eintrag(1, A), eintrag(2, B))().belege.length, 2);
  for (const falsch of [
    mit(eintrag(1, A), eintrag(1, B)), mit(eintrag(1, A), eintrag(2, A)), mit({ ...eintrag(1, A), datei: "Beleg0002_x.pdf" }), mit({ ...eintrag(1, A), datei: "Beleg0001_../../x.pdf" }),
    mit({ ...eintrag(1, A), sha256: "kurz" }), mit({ ...eintrag(1, A), aufgenommenAm: "2026-02-30" }), mit({ ...eintrag(1, A), nummer: 1.5 }), mit(null),
    () => leseBelegliste('{"format": "steuern-buchungen/1", "belege": []}'),
  ]) assert.throws(falsch, SteuernFehler);
});

const ausgabe = (id: string, netto: string, steuer: string, tag: string, beleg: string | null) => ({ id, art: "ausgabe", text: `Ausgabe ${id}`, kategorie: "edv", steuerfall: "inland-19", netto, steuer, rechnungsdatum: tag, leistungsdatum: tag, zahlungsdatum: tag, ...(beleg === null ? {} : { beleg }) });
const umsatz = (buchungstag: string, betragCent: number, zweck: string): Umsatzangabe => ({ buchungstag, wertstellung: null, betragCent, name: "Erfunden", zweck, gegenkonto: null, storno: false, rueckgabe: false });

test("Verknüpfung in beide Richtungen und die drei Listen", () => {
  const { buchhaltung } = leseBuchhaltung(JSON.stringify({
    format: "steuern-buchungen/1", jahr: 2026, firma: { name: "Erfunden", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" },
    buchungen: [
      ausgabe("a1", "100,00", "19,00", "2026-03-02", "Beleg0001_x.pdf"), // 119,00 € mit Beleg, auf dem Konto
      ausgabe("a2", "50,00", "9,50", "2026-03-10", null), // 59,50 € ohne Beleg, auf dem Konto
      ausgabe("a3", "20,00", "3,80", "2026-06-10", "Kassenbon"), // nicht im Auszug
      { id: "p1", art: "privatentnahme", text: "Privat", betrag: "10,00", zahlungsdatum: "2026-06-11" },
    ],
  }));
  const auszug: Kontoauszug = { quelle: "erfunden.xml", konto: "Konto", nummer: null, von: "2026-03-01", bis: "2026-03-31", zeitraumBekannt: true, anfangCent: 100_000, endeCent: 76_150, zwischenstand: false, hinweise: [], umsaetze: [
    umsatz("2026-03-02", -11_900, "Kauf eins"), umsatz("2026-03-10", -5_950, "Kauf zwei"), umsatz("2026-03-20", -6_000, "Unbekannt"),
  ] };
  const konto = gleicheKontoAb(buchhaltung, [auszug]);
  const belege = [{ kennung: "Beleg0001", pfade: ["Beleg0001_x.pdf"], andereDatei: false }, { kennung: "uebrig.pdf", pfade: ["uebrig.pdf"], andereDatei: false }, { kennung: "lohn.pdf", pfade: ["lohn.pdf"], andereDatei: true }];
  const v = verknuepfe(buchhaltung.buchungen, belege, new Map([["a1", ["Beleg0001"]]]), konto);
  const id = (cent: number): string => konto.umsaetze.find((u) => u.betragCent === cent)?.id ?? "fehlt";

  assert.deepEqual(v.buchungen.map((b) => [b.id, b.belege, b.umsaetze]), [["a1", ["Beleg0001"], [id(-11_900)]], ["a2", [], [id(-5_950)]], ["a3", [], []], ["p1", [], []]]);
  assert.deepEqual(v.belege[0]?.buchungen, ["a1"]);
  assert.deepEqual(v.belege[0]?.umsaetze, [id(-11_900)]);
  assert.deepEqual(v.umsaetze?.map((u) => [u.betragCent, u.stand, u.buchungen, u.belege]), [[-11_900, "vorschlag", ["a1"], ["Beleg0001"]], [-5_950, "vorschlag", ["a2"], []], [-6_000, "offen", [], []]]);
  assert.deepEqual(v.buchungenOhneBeleg, ["a2", "a3"]);
  assert.deepEqual(v.belegeOhneBuchung, ["uebrig.pdf"]);
  assert.deepEqual(v.umsaetzeOhneBeides, [id(-6_000)]);

  // Privat bestätigt: kein Umsatz ohne beides mehr
  const erklaert = gleicheKontoAb(buchhaltung, [auszug], { csv: null, excel: null, geschaeftskonten: [], bestaetigt: [{ umsaetze: [id(-6_000)], buchungen: [], erklaerung: "privat" }, { umsaetze: [id(-5_950)], buchungen: ["a2"], erklaerung: null, datumGeprueft: false }] });
  const w = verknuepfe(buchhaltung.buchungen, belege, new Map(), erklaert);
  assert.deepEqual(w.umsaetze?.map((u) => u.stand), ["vorschlag", "bestaetigt", "erklaert"]);
  assert.deepEqual(w.umsaetzeOhneBeides, []);
});

test("Zwei mögliche Buchungen: Der Umsatz bleibt offen und wird mit keiner verbunden", () => {
  const { buchhaltung } = leseBuchhaltung(JSON.stringify({
    format: "steuern-buchungen/1", jahr: 2026, firma: { name: "Erfunden", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" },
    buchungen: [ausgabe("a1", "100,00", "19,00", "2026-03-02", "eins.pdf"), ausgabe("a2", "100,00", "19,00", "2026-03-02", "zwei.pdf")],
  }));
  const konto = gleicheKontoAb(buchhaltung, [{ quelle: "erfunden.xml", konto: "Konto", nummer: null, von: "2026-03-01", bis: "2026-03-31", zeitraumBekannt: true, anfangCent: 20_000, endeCent: 8_100, zwischenstand: false, hinweise: [], umsaetze: [umsatz("2026-03-02", -11_900, "Kauf")] }]);
  const v = verknuepfe(buchhaltung.buchungen, [], new Map([["a1", ["eins.pdf"]], ["a2", ["zwei.pdf"]]]), konto);
  assert.deepEqual(v.umsaetze?.map((u) => [u.stand, u.buchungen, u.belege]), [["offen", [], []]]);
  assert.equal(v.umsaetzeOhneBeides.length, 1);
});
