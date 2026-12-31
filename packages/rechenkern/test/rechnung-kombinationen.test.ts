import assert from "node:assert/strict";
import { test } from "node:test";
import { leseBuchhaltung, pruefeRechnung } from "../src/index.ts";
import { IST, datei } from "./hilfe.ts";
import { type Probe, cii, ubl } from "./rechnunghilfe.ts";

/** Jede Angabe in Klassen, alle Kombinationen. Netto, Steuer und Brutto sind von Hand gerechnet. */
const ARTEN = ["380", "326", "381", "384", "386", "389", "877", "999", null];
const LAENDER = ["DE", "FR", "US", null];
const STEUERN = [
  // klein: 100,00 netto, groß: 1.000,00 netto
  { kat: "S", satz: "19", klein: ["19.00", "119.00"], gross: ["190.00", "1190.00"], falsch: "19.09" },
  { kat: "S", satz: "7", klein: ["7.00", "107.00"], gross: ["70.00", "1070.00"], falsch: "7.09" },
  { kat: "S", satz: "7.8", klein: ["7.80", "107.80"], gross: ["78.00", "1078.00"], falsch: "7.89" },
  { kat: "S", satz: null, klein: ["19.00", "119.00"], gross: ["190.00", "1190.00"], falsch: null },
  ...["E", "AE", "K", "G", "O", "Z", "XX"].map((kat) => ({ kat, satz: "0", klein: ["0.00", "100.00"], gross: ["0.00", "1000.00"], falsch: null })),
] as const;
const IDS = ["DE123456789", null, "DE12"];
const DATEN = ["2025-06-02", "2027-01-11", "2020-06-02", null];

test("Alle Kombinationen: Vorsteuer nur im klaren Fall, jeder fehlende Vorschlag ist begründet", () => {
  let anzahl = 0;
  const gesehen = new Set<string>();
  for (const art of ARTEN) for (const land of LAENDER) for (const s of STEUERN) for (const ustId of IDS) for (const datum of DATEN) for (const waehrung of ["EUR", "USD"]) for (const gross of [false, true]) for (const bild of [false, true]) {
    const [steuer, brutto] = gross ? s.gross : s.klein;
    const netto = gross ? "1000.00" : "100.00";
    const p: Probe = {
      art, datum, lieferung: datum, waehrung, verkaeufer: { land, ustId },
      positionen: [{ preis: netto, netto, kat: s.kat, satz: s.satz }], steuern: [{ netto, steuer, kat: s.kat, satz: s.satz, grund: "Reverse charge" }],
      summen: { positionen: netto, netto, steuer, brutto, zahlbar: brutto },
    };
    const name = JSON.stringify([art, land, s.kat, s.satz, ustId, datum, waehrung, gross, bild]);
    const e = pruefeRechnung(anzahl++ % 2 ? ubl(p) : cii(p), bild ? { bildBruttoCent: 5 } : {});
    const klar = ["380", "326", "381", "386"].includes(art ?? "") && land === "DE" && s.kat === "S" && (s.satz === "19" || s.satz === "7") && (ustId === "DE123456789" || !gross || art === "381") && (datum === "2025-06-02" || datum === "2027-01-11") && waehrung === "EUR" && !bild;
    const cent = Number(steuer.replace(".", ""));
    assert.equal(e.vorsteuerVorschlagCent, klar ? (art === "381" ? -cent : cent) : 0, name);
    assert.deepEqual(e.rechenfehler, [], name);
    if (e.buchungsvorschlaege.length === 0) assert.ok(e.fragen.some((f) => f.sperrt === "buchung") || e.fehlendeAngaben.length > 0, name);
    for (const { buchung: b, moeglicheSteuerfaelle } of e.buchungsvorschlaege) {
      const summe = [b.netto, b.steuer].reduce((x, t) => x + Math.abs(Number((t ?? "0").replace(",", ""))), 0);
      assert.equal(summe, Number(brutto.replace(".", "")), name);
      assert.ok(b.steuerfall !== undefined || moeglicheSteuerfaelle.length > 1, name);
      // Jeder Vorschlag muss mit den Ergänzungen des Menschen in die Buchungsdatei passen. Dieselbe Form genügt einmal.
      const form = JSON.stringify([b, moeglicheSteuerfaelle]);
      if (datum && !gesehen.has(form)) {
        gesehen.add(form);
        for (const steuerfall of b.steuerfall ? [b.steuerfall] : moeglicheSteuerfaelle) leseBuchhaltung(datei(Number(datum.slice(0, 4)), IST, [{ leistungsdatum: datum, ...b, steuerfall, kategorie: "edv", zahlungsdatum: null }]));
      }
    }
  }
  assert.equal(anzahl, 9 * 4 * 11 * 3 * 4 * 2 * 2 * 2);
  assert.ok(gesehen.size > 20);
});

test("Alle Kombinationen mit falscher Steuer oder fehlenden Beträgen: nie Vorsteuer", () => {
  const felder = ["positionen", "netto", "steuer", "brutto", "zahlbar"] as const;
  for (const s of STEUERN) for (const art of ARTEN) for (const land of LAENDER) {
    if (s.falsch) {
      const brutto = (100 + Number(s.falsch)).toFixed(2);
      const e = pruefeRechnung(cii({ art, verkaeufer: { land }, positionen: [{ preis: "100.00", netto: "100.00", satz: s.satz }], steuern: [{ netto: "100.00", steuer: s.falsch, satz: s.satz }], summen: { positionen: "100.00", netto: "100.00", steuer: s.falsch, brutto, zahlbar: brutto } }));
      assert.deepEqual([e.rechenfehler.map((f) => f.unterschiedCent), e.buchungsvorschlaege, e.vorsteuerVorschlagCent], [[9], [], 0]);
    }
    // Fehlt eine Summe, wird gefragt. Nur die Summe der Steuer darf fehlen, wenn es keine gibt.
    for (const feld of felder) {
      const [steuer, brutto] = s.klein;
      const summen = { positionen: "100.00", netto: "100.00", steuer, brutto, zahlbar: brutto, [feld]: null };
      const e = pruefeRechnung(ubl({ art, verkaeufer: { land }, positionen: [{ preis: "100.00", netto: "100.00", kat: s.kat, satz: s.satz }], steuern: [{ netto: "100.00", steuer, kat: s.kat, satz: s.satz, grund: "x" }], summen }));
      assert.equal(e.vorsteuerVorschlagCent, 0);
      if (feld === "steuer" && s.kat !== "S") continue;
      assert.ok(e.fragen.some((f) => f.sperrt === "buchung" && f.text.startsWith("In den Daten fehlt: ")));
      assert.deepEqual(e.buchungsvorschlaege, []);
    }
  }
  for (const zeile of [{ netto: null, steuer: "19.00" }, { netto: "100.00", steuer: null }, { netto: null, steuer: null }]) {
    const e = pruefeRechnung(cii({ positionen: [{ preis: "1000.00", netto: "1000.00" }], steuern: [zeile], summen: { positionen: "1000.00", netto: "1000.00", steuer: "190.00", brutto: "1190.00", zahlbar: "1190.00" } }));
    assert.equal(e.vorsteuerVorschlagCent, 0);
    assert.ok(e.fehlendeAngaben.length > 0 || e.rechenfehler.length > 0);
  }
});

test("Jede Auswahl fehlender Summen mal jeder falsche Betrag: Vorsteuer nur, wenn alles da ist und stimmt", () => {
  const richtig = { positionen: "1000.00", netto: "1000.00", steuer: "190.00", brutto: "1190.00", zahlbar: "1190.00" };
  const felder = Object.keys(richtig) as (keyof typeof richtig)[];
  for (const art of ["380", "381"]) for (let fehlend = 0; fehlend < 2 ** felder.length; fehlend++) for (const falsch of [null, ...felder]) for (const zeile of [{}, { netto: null }, { steuer: null }]) {
    const summen = Object.fromEntries(felder.map((f, i) => [f, fehlend & (1 << i) ? null : f === falsch ? "1001.00" : richtig[f]]));
    const e = pruefeRechnung(cii({ art, positionen: [{ preis: "1000.00", netto: "1000.00" }], steuern: [{ netto: "1000.00", steuer: "190.00", ...zeile }], summen }));
    const alles = fehlend === 0 && falsch === null && Object.keys(zeile).length === 0;
    const name = JSON.stringify([art, summen, zeile]);
    assert.equal(e.vorsteuerVorschlagCent, alles ? (art === "381" ? -19000 : 19000) : 0, name);
    if (!alles) assert.ok(e.rechenfehler.length > 0 || e.fragen.some((f) => f.sperrt === "buchung"), name);
    // Position und Steuerzeile sind da. Deshalb fällt jeder falsche Betrag auf, egal welche Summen fehlen.
    if (falsch && !(fehlend & (1 << felder.indexOf(falsch))) && Object.keys(zeile).length === 0) assert.ok(e.rechenfehler.length > 0, name);
  }
});
