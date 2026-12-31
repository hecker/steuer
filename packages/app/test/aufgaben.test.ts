import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { aufgaben } from "../src/aufgaben.ts";
import { ladeBestand } from "../src/daten.ts";
import { neuerOrdner, starte } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const FIRMA = { name: "Test (erfunden)", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "monat" };
/** 1.000 € × 19 % = 190 € */
const umsatz = (id: string, tag: string): Felder => ({ id, art: "einnahme", text: id, steuerfall: "regel-19", netto: "1000,00", steuer: "190,00", rechnungsdatum: tag, leistungsdatum: tag, zahlungsdatum: tag });
const zahlung = (fuer: string, betrag: string, zahlungsdatum: string): Felder => ({ id: `u${fuer}`, art: "umsatzsteuer", text: "USt", fuer, richtung: "gezahlt", betrag, zahlungsdatum });
const schreibe = (o: string, jahr: number, firma: Felder, buchungen: Felder[], name = `buchungen-${jahr}.json`) =>
  writeFileSync(join(o, name), JSON.stringify({ format: "steuern-buchungen/1", jahr, firma: { ...FIRMA, ...firma }, buchungen }));
const liste = (o: string, heute: string) => {
  const a = aufgaben(ladeBestand(o, heute).dateien, heute);
  return { jetzt: a.jetzt.map((x) => x.titel), frueher: a.frueher.map((x) => x.titel) };
};

test("Die nächste Frist steht vor alten, die niemand abhaken kann", () => {
  const o = neuerOrdner();
  schreibe(o, 2025, {}, []);
  schreibe(o, 2026, {}, [umsatz("a", "2026-03-10"), umsatz("b", "2026-10-10"), umsatz("c", "2026-11-10")]);
  const { jetzt, frueher } = liste(o, "2026-12-08");
  // Oktober war am 10.11. fällig, das ist erst 28 Tage her. März (10.04.) steht bei den früheren.
  assert.deepEqual(jetzt, ["Umsatzsteuer Oktober 2026", "Umsatzsteuer November 2026", "Umsatzsteuer Dezember 2026", "Steuererklärungen für 2026"]);
  assert.equal(frueher.length, 12 + 9 + 1);
  assert.ok(frueher.includes("Umsatzsteuer März 2026"));
});

test("Abweichende Zahlung: beide Beträge, keine zweite Aufforderung", async (t) => {
  const o = neuerOrdner();
  schreibe(o, 2026, { voranmeldung: "quartal" }, [umsatz("a", "2026-01-10"), zahlung("2026-Q1", "150,00", "2026-04-10")]);
  const { text } = await (await starte(t, o, "2026-05-01")).seite("/");
  assert.match(text, /berechnet <data[^>]*>190,00 €<\/data>, gebucht <data[^>]*>150,00 €/);
  assert.doesNotMatch(text, /190,00 €<\/data> zahlen/);
});

test("Kleinunternehmer ohne § 13b: keine Voranmeldung als Aufgabe", () => {
  const o = neuerOrdner();
  schreibe(o, 2026, { umsatzsteuer: "kleinunternehmer", voranmeldung: "quartal", gesamtumsatzVorjahr: "100,00" }, []);
  assert.deepEqual(liste(o, "2026-10-05"), { jetzt: ["Steuererklärungen für 2026"], frueher: [] });
});

test("Fehlende Sondervorauszahlung drängelt sich erst nach Dezember vor", () => {
  const o = neuerOrdner();
  schreibe(o, 2026, { dauerfristverlaengerung: true }, [umsatz("a", "2026-01-10")]);
  assert.match(liste(o, "2026-02-01").jetzt.at(0) ?? "", /Januar/);
  assert.match(liste(o, "2027-01-02").jetzt.at(0) ?? "", /Dezember 2026 lässt sich nicht berechnen/);
});

test("Zahlung nur in der Datei des neuen Jahres", async (t) => {
  const o = neuerOrdner();
  schreibe(o, 2025, { voranmeldung: "quartal" }, [umsatz("a", "2025-11-10")]);
  schreibe(o, 2026, { voranmeldung: "quartal" }, [zahlung("2025-Q4", "190,00", "2026-01-09")]);
  assert.match((await (await starte(t, o, "2026-01-20")).seite("/")).text, /Die Zahlung steht nur in „buchungen-2026\.json“/);
});

test("Ordner: Kopie, fehlendes Jahr, Jahr ohne Regeln, fremde Dateien", async (t) => {
  const o = neuerOrdner();
  schreibe(o, 2025, {}, []);
  const app = await starte(t, o, "2026-05-01");
  assert.match((await app.seite("/")).text, /Für 2026 liegt noch keine Datei/);
  schreibe(o, 2025, {}, [], "buchungen-2025 Kopie.json");
  schreibe(o, 2028, {}, []);
  writeFileSync(join(o, "bankexport.json"), "{kaputt");
  const { text } = await app.seite("/");
  assert.match(text, /mehrere Dateien: buchungen-2025 Kopie\.json, buchungen-2025\.json/);
  assert.match(text, /2028 geht noch nicht/);
  assert.match(text, /anderes Format[^<]*bankexport\.json/);
  assert.doesNotMatch(text, /in Ordnung bringen/);
  assert.match((await app.seite("/datei?datei=buchungen-2028.json")).text, /ändere das Jahr darin nicht/);
});

test("2027: Voranmeldung geht, EÜR und Frist für die Erklärungen fehlen sichtbar", async (t) => {
  const o = neuerOrdner();
  schreibe(o, 2027, { voranmeldung: "quartal", gruendung: "2019-04-01" }, []);
  writeFileSync(join(o, "holding-2027.json"), JSON.stringify({ format: "steuern-holding/1", jahr: 2027 }));
  const app = await starte(t, o, "2027-04-05");
  const start = (await app.seite("/")).text;
  assert.match(start, /Umsatzsteuer 1\. Quartal 2027/);
  assert.match(start, /2027 geht noch nicht/);
  assert.doesNotMatch(start, /in Ordnung bringen|Steuererklärungen für 2027/);
  const datei = (await app.seite("/datei?datei=buchungen-2027.json")).text;
  assert.match(datei, /EÜR: Das Steuerjahr 2027 wird nicht unterstützt/);
  assert.match((await app.seite("/grenzen")).text, /Steuererklärungen für 2027/);
});

test("Widerspruch beim Meldezeitraum steht auf Startseite, Übersicht, Umsatzsteuer und Offen", async (t) => {
  for (const [voranmeldung, muster] of [["quartal", /2027 meldest du jeden Monat, nicht je Quartal/], ["befreit", /Eine Befreiung gibt es für Gründer nicht/]] as const) {
    const o = neuerOrdner();
    schreibe(o, 2027, { voranmeldung, gruendung: "2026-10-12" }, []);
    assert.equal(liste(o, "2027-02-20").jetzt[0], "Umsatzsteuer 2027: Angaben klären");
    const app = await starte(t, o, "2027-02-20");
    for (const weg of ["/", "/datei", "/umsatzsteuer", "/offen"]) {
      const { text } = await app.seite(weg === "/" ? weg : `${weg}?datei=buchungen-2027.json`);
      assert.match(text, muster, `${voranmeldung} ${weg}`);
      assert.doesNotMatch(text, /Gerade steht nichts an|Die Jahreserklärung erstellt/, `${voranmeldung} ${weg}`);
    }
  }
  const o = neuerOrdner();
  schreibe(o, 2027, { voranmeldung: "quartal", gruendung: "2019-04-01" }, []);
  assert.doesNotMatch(liste(o, "2027-02-20").jetzt.join(), /klären/);
});
