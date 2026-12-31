import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { neuerOrdner, starte, wurzel } from "./hilfe.ts";

const glatt = (text: string): string => text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

test("Verkauf und Entnahme nennen ihren Tag, nicht den des Kaufs, und ein offener Preis steht bei Offenes", async (t) => {
  const ordner = neuerOrdner();
  const roh = readFileSync(join(wurzel, "beispiel/abgang-2026.json"), "utf8");
  writeFileSync(join(ordner, "bezahlt.json"), roh);
  writeFileSync(join(ordner, "offen.json"), roh.replace('"steuer": "171,00", "zahlungsdatum": "2026-05-31"', '"steuer": "171,00", "zahlungsdatum": null'));
  const app = await starte(t, ordner);
  const seite = async (pfad: string): Promise<string> => glatt((await app.seite(pfad)).text);
  assert.match(await seite("/umsatzsteuer?datei=bezahlt.json&zeitraum=2026-Q2"), /Kamera Am 31\.05\.2026 verkauft 900,00 €/);
  const gewinn = await seite("/gewinn?datei=bezahlt.json");
  assert.match(gewinn, /Gewinn 1\.940,00 €/);
  assert.match(gewinn, /Laptop Am 10\.08\.2026 entnommen 400,00 €/);
  assert.match(await seite("/buchung?datei=bezahlt.json&id=a03"), /Abgang am 30\.09\.2026 verschrottet/);
  assert.match(await seite("/offen?datei=offen.json"), /Kamera.*1\.071,00 €/);
  assert.match(await seite("/buchungen?datei=offen.json&nur=offen"), /Kamera/);
});
