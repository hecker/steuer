import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { SteuernFehler, exportiere, exportinhalt, leseBuchhaltung, pruefeBuchungen, vergleicheStaende } from "../src/index.ts";
import { FELDTEXTE } from "../src/steuerordner/export.ts";

const beispiel = resolve(import.meta.dirname, "../../../beispiel");
const einnahme = (id: string, rest: object = {}): object => ({ id, art: "einnahme", text: "Auftrag", steuerfall: "regel-19", netto: "100,00", steuer: "19,00", rechnungsdatum: "2026-03-02", leistungsdatum: "2026-03-02", zahlungsdatum: "2026-03-09", ...rest });
const datei = (...buchungen: object[]): string => JSON.stringify({ format: "steuern-buchungen/1", jahr: 2026, firma: { name: "Erfunden", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" }, buchungen });
const pruefe = (...b: object[]) => pruefeBuchungen(leseBuchhaltung(datei(...b)).buchhaltung.buchungen);

test("Rechnungsnummern: doppelt ist nur eine andere Rechnung mit derselben Nummer", () => {
  const nr = (id: string, rechnungsnummer: string, rest: object = {}) => einnahme(id, { rechnungsnummer, netto: `${100 + id.charCodeAt(0)},00`, steuer: undefined, ...rest });
  const betrag = (netto: string, steuer: string) => ({ netto, steuer });
  const doppelt = pruefe(nr("a", "RE 7", betrag("100,00", "19,00")), nr("b", "re7", { ...betrag("200,00", "38,00"), rechnungsdatum: "2026-03-03" }));
  assert.deepEqual(doppelt.nummernDoppelt, [{ nummer: "RE 7", ids: ["a", "b"], tage: ["2026-03-02", "2026-03-03"] }]);
  // Eine Rechnung mit zwei Steuersätzen: gleicher Tag und gleicher Beleg
  const eine = pruefe(nr("a", "7", { ...betrag("100,00", "19,00"), beleg: "7.pdf" }), nr("b", "7", { ...betrag("200,00", "14,00"), steuerfall: "regel-7", beleg: "7.pdf" }));
  assert.deepEqual(eine.nummernDoppelt, []);
  // Gleicher Tag, aber zwei Belege
  assert.equal(pruefe(nr("a", "7", { ...betrag("100,00", "19,00"), beleg: "7.pdf" }), nr("b", "7", { ...betrag("200,00", "38,00"), beleg: "8.pdf" })).nummernDoppelt.length, 1);
  // Die Gutschrift nennt die alte Nummer.
  assert.deepEqual(pruefe(nr("a", "7", betrag("100,00", "19,00")), nr("b", "7", { ...betrag("-50,00", "-9,50"), korrektur: true, rechnungsdatum: "2026-03-20", rechnungBezahlt: true, zahlungsdatum: "2026-03-20" })).nummernDoppelt, []);
  assert.deepEqual(pruefe(einnahme("a")).ohneNummer, ["a"]);
});

test("Vielleicht doppelt: gleiche Art, gleicher Betrag, gleicher Tag", () => {
  assert.deepEqual(pruefe(einnahme("a"), einnahme("b", { text: "anders" })).vielleichtDoppelt, [["a", "b"]]);
  assert.deepEqual(pruefe(einnahme("a"), einnahme("b", { rechnungsdatum: "2026-03-03" })).vielleichtDoppelt, []);
});

test("Die Rechnungsnummer ändert keine Zahl", () => {
  const { buchhaltung: mit } = leseBuchhaltung(datei(einnahme("a", { rechnungsnummer: "1" })));
  const { buchhaltung: ohne } = leseBuchhaltung(datei(einnahme("a")));
  assert.deepEqual({ ...mit.buchungen[0], rechnungsnummer: null }, ohne.buchungen[0]);
});

test("Stände vergleichen: nach id, nicht nach Reihenfolge", () => {
  const alt = { jahr: 2026, firma: { name: "A" }, buchungen: [{ id: "a", netto: "1,00" }, { id: "b", netto: "2,00" }] };
  assert.deepEqual(vergleicheStaende(alt, { ...alt, buchungen: [...alt.buchungen].reverse() }), []);
  assert.deepEqual(vergleicheStaende(alt, { ...alt, buchungen: [{ id: "b", netto: "2,50", notiz: "neu" }, { id: "c", netto: "3,00" }] }), [
    { wo: "buchungen, a", vorher: '{"id":"a","netto":"1,00"}', nachher: null },
    { wo: "buchungen, b, netto", vorher: "2,00", nachher: "2,50" },
    { wo: "buchungen, b, notiz", vorher: null, nachher: "neu" },
    { wo: "buchungen, c", vorher: null, nachher: '{"id":"c","netto":"3,00"}' },
  ]);
  // Ohne id zählt die Stelle. "1" und 1 sind verschieden, null und „fehlt“ auch.
  assert.deepEqual(vergleicheStaende([1, 2], [1, "2", 3]).map((a) => a.wo), ["Nr. 2", "Nr. 3"]);
  assert.deepEqual(vergleicheStaende({ a: null }, {}), [{ wo: "a", vorher: "null", nachher: null }]);
  // Zweimal dieselbe id: kein stiller Verlust
  assert.equal(vergleicheStaende([{ id: "a", x: 1 }, { id: "a", x: 2 }], [{ id: "a", x: 1 }, { id: "a", x: 3 }]).length, 1);
});

test("Export: jede Angabe, Komma, CRLF und sichere Anführungszeichen", () => {
  const json = datei(einnahme("a", { text: 'Bild "Meer";\nzweite Zeile', netto: "100.00", rechnungsnummer: "12.50" }), { id: "b", art: "privatentnahme", text: "Umbuchung", betrag: "5,00", zahlungsdatum: "2026-04-01" });
  const { csv, zeilen, hinweise } = exportiere(json, "buchungen");
  assert.equal(zeilen, 2);
  const [kopf, a, b, ende] = csv.split("\r\n");
  assert.equal(kopf, '"id";"art";"text";"steuerfall";"netto";"steuer";"rechnungsdatum";"leistungsdatum";"zahlungsdatum";"rechnungsnummer";"betrag"');
  assert.equal(a, `"a";"einnahme";"Bild 'Meer'; zweite Zeile";"regel-19";"100,00";"19,00";"2026-03-02";"2026-03-02";"2026-03-09";"12.50";""`);
  assert.equal(b, '"b";"privatentnahme";"Umbuchung";"";"";"";"";"";"2026-04-01";"";"5,00"');
  assert.equal(ende, "");
  assert.match(hinweise.join(" "), /einfache Zeichen[\s\S]*Leerzeichen/);
  assert.match(exportiere(json, "felder").csv, /"buchungen";"5";"netto";"Betrag mit Dezimalkomma";/);
  assert.match(exportiere(json, "stammdaten").csv, /"firma\.name";"Erfunden"/);
  assert.throws(() => exportiere(datei({ id: "x" }), "buchungen"), SteuernFehler);
});

test("Export: Text wie eine Formel bekommt ein Apostroph, ein Betrag mit Minus nicht", () => {
  const json = datei(einnahme("a", { text: "=1+1", notiz: "-5,00", beleg: "\u200b@x", netto: "-100,00", steuer: "-19,00", korrektur: true, rechnungBezahlt: true }));
  const { csv, hinweise } = exportiere(json, "buchungen");
  assert.match(csv, /"'=1\+1"/);
  assert.match(csv, /"'\u200b@x"/);
  assert.match(csv, /"-100,00";"-19,00"/);
  assert.match(csv, /"-5,00"/);
  assert.match(hinweise.join(" "), /Formel/);
  const e = exportinhalt(json);
  const wert = (spalte: string) => e.zeilen[0]?.[e.spalten.indexOf(spalte)];
  assert.deepEqual([wert("netto"), wert("rechnungsdatum"), wert("text"), wert("korrektur")], [{ cent: -10_000 }, { tag: "2026-03-02" }, "=1+1", "ja"]);
});

test("Export: In allen Beispielen ist jedes Feld der Buchungen erklärt", () => {
  const dateien = readdirSync(beispiel).filter((d) => d.endsWith(".json")).map((d) => readFileSync(join(beispiel, d), "utf8")).filter((t) => JSON.parse(t).format === "steuern-buchungen/1");
  assert.ok(dateien.length > 5);
  for (const text of dateien) for (const b of JSON.parse(text).buchungen) for (const feld of Object.keys(b)) assert.ok(FELDTEXTE[feld], feld);
});

test("Export: Jedes Feld, das eine Buchung haben kann, ist erklärt", () => {
  const quelle = readFileSync(resolve(import.meta.dirname, "../src/buchungen/lesen.ts"), "utf8");
  const felder = quelle.slice(quelle.indexOf("function leseVorschrift("), quelle.indexOf("export interface Gelesen")).matchAll(/\bl\.(?:text|textOderNull|auswahl|jaNein|betrag|positiv|betragOderNull|ganzeZahl|tag|tagOderNull|hat|roh)\("(\w+)"/g);
  assert.deepEqual([...new Set([...felder].map(([, f]) => f ?? ""))].filter((f) => !FELDTEXTE[f]), []);
});
