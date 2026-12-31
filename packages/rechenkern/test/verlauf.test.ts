import assert from "node:assert/strict";
import { test } from "node:test";
import { berechneEuer, bisMonat, leseBuchhaltung, monatsverlauf } from "../src/index.ts";

const b = (id: string, art: string, tag: string, mehr: object) => ({ id, art, text: id, rechnungsdatum: tag, leistungsdatum: tag, zahlungsdatum: tag, ...mehr });

test("Monate und Rest ergeben die Summen der EÜR, von Hand gerechnet", () => {
  const { buchhaltung } = leseBuchhaltung(JSON.stringify({
    format: "steuern-buchungen/1", jahr: 2026,
    firma: { name: "Test (erfunden)", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" },
    buchungen: [
      b("e1", "einnahme", "2026-01-10", { steuerfall: "regel-19", netto: "1000,00", steuer: "190,00" }),
      // Rechnung im Januar, Zahlung im März: Es zählt der März.
      { ...b("e2", "einnahme", "2026-01-20", { steuerfall: "regel-19", netto: "2000,00", steuer: "380,00" }), zahlungsdatum: "2026-03-05" },
      { ...b("e3", "einnahme", "2026-03-20", { steuerfall: "regel-19", netto: "500,00", steuer: "95,00" }), zahlungsdatum: null },
      b("a1", "ausgabe", "2026-01-15", { steuerfall: "inland-19", kategorie: "miete", netto: "100,00", steuer: "19,00" }),
      // Bezahlt am 05.01.2027, zählt nach der 10-Tage-Regel zu 2026: kein Monat dieses Jahres
      { ...b("a2", "ausgabe", "2026-12-31", { steuerfall: "ohne-umsatzsteuer", kategorie: "miete", netto: "70,00", wiederkehrend: { gehoertZuJahr: 2026, faelligkeit: "2026-12-31" } }), zahlungsdatum: "2027-01-05" },
      // Vorsteuer 228 im Februar, Abschreibung 1.200 / 3 × 11/12 = 366,67 ohne Monat
      b("g1", "anlage", "2026-02-10", { steuerfall: "inland-19", gruppe: "andere", abschreibung: "linear", nutzungsdauerJahre: 3, netto: "1200,00", steuer: "228,00" }),
      // Sofort abziehbar: 300 + 57 im Februar
      b("g2", "anlage", "2026-02-11", { steuerfall: "inland-19", gruppe: "andere", abschreibung: "gwg", netto: "300,00", steuer: "57,00" }),
      // Höchstens 1.260 im Jahr, ohne Monat
      { id: "h", art: "homeoffice", text: "Homeoffice", tage: 220 },
    ],
  }));
  const euer = berechneEuer(buchhaltung);
  const v = monatsverlauf(buchhaltung, euer);
  assert.deepEqual(v.monate.slice(0, 4), [
    { einnahmenCent: 1190_00, ausgabenCent: 119_00 },
    { einnahmenCent: 0, ausgabenCent: 228_00 + 300_00 + 57_00 },
    { einnahmenCent: 2380_00, ausgabenCent: 0 },
    { einnahmenCent: 0, ausgabenCent: 0 },
  ]);
  assert.deepEqual(v.ohneMonat, { einnahmenCent: 0, ausgabenCent: 70_00 + 366_67 + 1260_00 });
  assert.equal(euer.summeEinnahmen.betragCent, 3570_00);
  assert.equal(euer.summeAusgaben.betragCent, 119_00 + 585_00 + 70_00 + 366_67 + 1260_00);
  assert.deepEqual(bisMonat(v, 2), { einnahmenCent: 1190_00, ausgabenCent: 704_00 });
  assert.deepEqual(bisMonat(v, 0), { einnahmenCent: 0, ausgabenCent: 0 });
});
