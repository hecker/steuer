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

test("Anteilstausch: kaputte Datei wird gemeldet, auch unter anderem Namen", async (t) => {
  const app = await starte(t, ordner(BEISPIEL.replace('"nennbetrag": "17500,00"', '"nennbetrag": "17500"'), "tausch.json"));
  assert.match((await app.seite("/")).text, /lässt sich nicht auswerten[\s\S]*nennbetrag/);
});
