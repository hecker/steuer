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
  assert.match(text.replace(/<[^>]+>/g, ""), /Buchwert nur zum Teil möglich\. Sperrfrist bis 02\.03\.2033[\s\S]*Gewinn für 2026, Kosten abgezogen: 40\.000,00 €[\s\S]*rückwirkend auf 42\.500,00 €/);
  const ohne = ordner(mit({ neueAnteile: "nein" }));
  assert.deepEqual(aufgaben(ladeBestand(ohne, "2026-12-31").dateien, "2026-12-31").jetzt.map((a) => a.titel), ["Anteilstausch: Buchwert klären"]);
});

test("Anteilstausch: kaputte Datei wird gemeldet, auch unter anderem Namen", async (t) => {
  const app = await starte(t, ordner(BEISPIEL.replace('"nennbetrag": "17500,00"', '"nennbetrag": "17500"'), "tausch.json"));
  assert.match((await app.seite("/")).text, /lässt sich nicht auswerten[\s\S]*nennbetrag/);
});

test("Anteilstausch: Jeder fehlende Nachweis ist eine eigene Aufgabe", async (t) => {
  // Fristen: 31.05.2024, 02.06.2025 (31.05. ist ein Samstag), 01.06.2026 (31.05. ist ein Sonntag)
  const alt = { vertrag: "2023-03-02", uebergang: "2023-03-02", antragGestellt: null, schlussbilanzAbgegeben: null };
  const puenktlich = { stichtag: "2025-03-02", eingegangen: "2025-04-10", beleg: null };
  const offen = (nachweise: object[]) => aufgaben(ladeBestand(ordner(mit(alt, { nachweise, schritte: [] })), "2026-12-31").dateien, "2026-12-31").jetzt.filter((a) => a.dringlichkeit === "klaeren").map((a) => [a.titel, a.bis]);
  const titel = "Nachweis zur Sperrfrist, Stichtag 02.03.";
  assert.deepEqual(offen([puenktlich]), [[`${titel}2024 fehlt`, "2024-05-31"], [`${titel}2026 fehlt`, "2026-06-01"]]);
  assert.deepEqual(offen([{ stichtag: "2024-03-02", eingegangen: "2024-03-01", beleg: null }, puenktlich, { stichtag: "2026-03-02", eingegangen: "2026-07-01", beleg: null }]).map(([t]) => t), [`${titel}2024 kam zu früh`, `${titel}2026 kam zu spät`]);
  const { text } = await (await starte(t, ordner(mit(alt, { nachweise: [puenktlich], schritte: [] })), "2026-12-31")).seite("/");
  assert.match(text, /Alle fehlenden Nachweise sofort nachreichen, mit allen Belegen: 02\.03\.2024, 02\.03\.2026/);
});

test("Anteilstausch: Verkauf und fehlender Nachweis stehen einmal zusammen da", async (t) => {
  // 700.000 €: ein Viertel verkauft, der Rest gilt als verkauft. Zusammen der ganze Wertzuwachs.
  const inhalt = mit({}, { schritte: [{ art: "verkauf-gesellschaft", am: "2026-10-01", nennbetrag: "4375,00" }] });
  const { text } = await (await starte(t, ordner(inhalt), "2027-06-01")).seite("/");
  assert.match(text.replace(/<[^>]+>/g, ""), /Einbringungsgewinn II: 175\.000,00 €[\s\S]*Alles bisher Passierte zusammen: Einbringungsgewinn II 700\.000,00 €, davon steuerpflichtig 420\.000,00 €/);
});

test("Anteilstausch: Die Summe sagt, dass verkaufte Bezugsrechte fehlen", async (t) => {
  // Je ein Zehntel von 700.000 € im ersten Jahr: zweimal 70.000 €. Die Bezugsrechte rechnet das Programm nicht.
  const verkauf = (am: string) => ({ art: "verkauf-gesellschaft", am, nennbetrag: "1750,00" });
  const inhalt = mit({}, { schritte: [{ art: "kapitalerhoehung", am: "2026-09-01", neueZahlenVollenWert: "ja", holdingVerkauftRechteOderAnteile: "ja" }, verkauf("2026-10-01"), verkauf("2026-11-01")] });
  const { text } = await (await starte(t, ordner(inhalt), "2026-12-31")).seite("/");
  assert.match(text.replace(/<[^>]+>/g, ""), /Alles bisher Passierte zusammen: Einbringungsgewinn II 140\.000,00 €, davon steuerpflichtig 84\.000,00 €\. Unklare Schritte und verkaufte Bezugsrechte sind nicht enthalten\./);
});
