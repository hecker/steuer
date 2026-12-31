import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { berechneAnteilstausch } from "@steuern/rechenkern";
import { aufgaben } from "../src/aufgaben.ts";
import { ladeBestand } from "../src/daten.ts";
import { neuerOrdner, starte, wurzel } from "./hilfe.ts";

const BEISPIEL = readFileSync(join(wurzel, "beispiel/anteilstausch-2026.json"), "utf8");
const ordner = (inhalt = BEISPIEL, name = "anteilstausch.json"): string => {
  const o = neuerOrdner();
  writeFileSync(join(o, name), inhalt);
  return o;
};
const liste = (heute: string) => aufgaben(ladeBestand(ordner(), heute).dateien, heute).jetzt.map((a) => [a.dringlichkeit, a.titel, a.bis]);

test("Anteilstausch: Der Nachweis steht bei den Aufgaben, ein fehlender zuerst und dauerhaft", () => {
  const [erster, zweiter] = ["Nachweis zur Sperrfrist, Stichtag 02.03.2027", "Nachweis zur Sperrfrist, Stichtag 02.03.2028"];
  assert.deepEqual(liste("2027-03-02"), [["spaeter", erster, "2027-05-31"]]);
  assert.deepEqual(liste("2027-03-03"), [["offen", erster, "2027-05-31"]]);
  assert.deepEqual(liste("2027-06-01"), [["klaeren", `${erster} fehlt`, "2027-05-31"], ["spaeter", zweiter, "2028-05-31"]]);
  assert.equal(liste("2028-02-01")[0]?.[0], "klaeren");
});

test("Anteilstausch: Seite mit Fristen, Schritten und denselben Hinweisen wie der Rechenkern", async (t) => {
  const app = await starte(t, ordner(), "2027-06-01");
  const { text } = await app.seite("/");
  assert.match(text, /Sperrfrist bis 02\.03\.2033</);
  assert.match(text, /Wenn der Nachweis wirklich fehlt[\s\S]*700\.000,00 €[\s\S]*Vorher klären\./);
  for (const h of berechneAnteilstausch(BEISPIEL, "2027-06-01").hinweise) assert.ok(text.includes(h), h);
  assert.doesNotMatch(text, /Für 2027 liegt noch keine Datei/);
});

const mit = (einbringung: object, rest: object = {}): string => { const d = JSON.parse(BEISPIEL); return JSON.stringify({ ...d, ...rest, einbringung: { ...d.einbringung, ...einbringung } }); };

test("Anteilstausch: Ein verspäteter Nachweis bleibt bei den Aufgaben, mit Spanne auf der Seite", async (t) => {
  const inhalt = mit({}, { nachweise: [{ stichtag: "2027-03-02", eingegangen: "2027-08-01", beleg: null }] });
  assert.deepEqual(aufgaben(ladeBestand(ordner(inhalt), "2027-09-01").dateien, "2027-09-01").jetzt[0]?.titel, "Nachweis zur Sperrfrist, Stichtag 02.03.2027 kam zu spät");
  const { text } = await (await starte(t, ordner(inhalt), "2027-09-01")).seite("/");
  assert.match(text, /Offen ist, ob das Finanzamt ihn berücksichtigt/);
  assert.doesNotMatch(text, /Nach dieser Datei fehlt er/);
  assert.match(text.replace(/<[^>]+>/g, ""), /Wenn der späte Nachweis nicht zählt[\s\S]*Einbringungsgewinn II: 0,00 € bis 700\.000,00 €, davon steuerpflichtig 0,00 € bis 420\.000,00 €/);
});

test("Anteilstausch: Zwischenwert mit Fristen, und ohne Buchwert eine Aufgabe", async (t) => {
  const { text } = await (await starte(t, ordner(mit({ sonstigeGegenleistung: "60000,00" })), "2026-12-31")).seite("/");
  assert.match(text.replace(/<[^>]+>/g, ""), /Buchwert nur zum Teil möglich\. Sperrfrist bis 02\.03\.2033[\s\S]*Gewinn für 2026: 40\.000,00 € bis 42\.500,00 €/);
  const ohne = ordner(mit({ neueAnteile: "nein" }));
  assert.deepEqual(aufgaben(ladeBestand(ohne, "2026-12-31").dateien, "2026-12-31").jetzt.map((a) => a.titel), ["Anteilstausch: Buchwert klären"]);
});

test("Anteilstausch: kaputte Datei wird gemeldet, auch unter anderem Namen", async (t) => {
  const app = await starte(t, ordner(BEISPIEL.replace('"nennbetrag": "17500,00"', '"nennbetrag": "17500"'), "tausch.json"));
  assert.match((await app.seite("/")).text, /lässt sich nicht auswerten[\s\S]*nennbetrag/);
});
