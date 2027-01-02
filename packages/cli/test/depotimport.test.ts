import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { type Depotimport, SteuernFehler, berechneAnlageKap, berechneHolding, berechneKrypto, leseAnlageKap, leseHolding } from "@steuern/rechenkern";
import { depotimportText } from "../src/ausgabe-depotimport.ts";
import { importiereDepot } from "../src/depotimport.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const lies = (name: string): string => readFileSync(beispiel(name), "utf8");
const json = (name: string): any => JSON.parse(lies(name));
const importiere = (angaben: string, csv: string): Depotimport => importiereDepot(lies(`depotimport/${angaben}`), [beispiel(`depotimport/${csv}`)]);
const ordner = mkdtempSync(join(tmpdir(), "steuern-depotimport-"));
after(() => rmSync(ordner, { recursive: true, force: true }));

test("Anlage KAP: Abschnitt aus Portfolio Performance ergibt dieselben Zahlen wie das abgetippte Depot", () => {
  const d = importiere("auslandsdepot-2026.json", "auslandsdepot-2026.csv");
  assert.deepEqual(d.zaehlung, { zeilen: 9, uebernommen: 6, nichtNoetig: 3, vonHand: 0 });
  const datei = json("anlage-kap-2026.json");
  const neu = berechneAnlageKap(leseAnlageKap(JSON.stringify({ ...datei, auslandsdepots: [d.abschnitt] })));
  // Von Hand: Verkauf 3000,00 - 6,00 = 2994,00. Zuerst gekauft: 804,00. Dazu 5 von 10 Stück zu 1254,17: 627,085. Gewinn 1562,915.
  const [verkauf] = neu.verkaeufe;
  assert.equal(neu.verkaeufe.length, 1);
  assert.ok(Math.abs((verkauf?.gewinnCent ?? 0) - 156_291.5) < 1, String(verkauf?.gewinnCent));
  // Im Beispiel steht dasselbe Depot in Dollar und Franken. Ausfüllhilfe und Steuer müssen gleich sein.
  const alt = berechneAnlageKap(leseAnlageKap(JSON.stringify(datei)));
  assert.deepEqual(neu.ausfuellhilfe, alt.ausfuellhilfe);
  // 70,00 einbehalten, erlaubt 15 % von 200,00 = 30,00. Der Rest ist ein Anspruch im anderen Land.
  const [schweiz] = (d.abschnitt as { ertraege: Record<string, string>[] }).ertraege;
  assert.deepEqual([schweiz?.["betrag"], schweiz?.["quellensteuer"], schweiz?.["erstattungsanspruch"]], ["200,00", "70,00", "40,00"]);
});

test("Krypto: Handelsverlauf von Kraken geht in die Kryptodatei", () => {
  const d = importiere("kraken.json", "kraken-trades.csv");
  assert.deepEqual(d.zaehlung, { zeilen: 5, uebernommen: 4, nichtNoetig: 0, vonHand: 1 });
  assert.deepEqual(d.zeilen.filter((z) => z.stand === "von-hand").map((z) => z.zeile), [5]);
  const k = berechneKrypto(JSON.stringify({ ...json("krypto-2026.json"), bewegungen: (d.abschnitt as { bewegungen: unknown[] }).bewegungen }), 2026, "2027-01-02");
  // Von Hand: 0,05 BTC sind über ein Jahr alt und steuerfrei. 0,01 BTC vom 01.09.2025: Erlös 1100,00 - 2,00, Kauf 900,00 + 2,00. Gewinn 196,00.
  assert.deepEqual(k.abgaenge.map((a) => [a.menge, a.steuerbar, a.gewinnCent]), [["0,05", false, 148_000], ["0,01", true, 19_600]]);
  assert.equal(k.veraeusserungen.ausDateiCent, 19_600);
  // 31.12.2026 um 23:30 Weltzeit ist in Deutschland schon der 01.01.2027.
  assert.ok(d.hinweise.some((h) => /Weltzeit.*Zeile 6/.test(h)));
  assert.equal((d.abschnitt as { bewegungen: { am: string }[] }).bewegungen.at(-1)?.am, "2027-01-01");
});

test("Krypto: Die Haltefrist beginnt am deutschen Tag, nicht am Tag in Weltzeit", () => {
  // Kauf am 01.03.2025 um 23:30 Weltzeit, in Deutschland am 02.03.2025. Verkauf am 02.03.2026: genau ein Jahr, noch steuerbar.
  const datei = join(ordner, "frist.csv");
  const zeile = (nr: string, zeit: string, art: string, preis: string, kosten: string): string => `"${nr}","o","XXBTZEUR","${zeit}","${art}","limit","${preis}","${kosten}","0.00","0.01000000","0.00000","","l"`;
  const verkauf = (zeit: string): boolean | undefined => {
    writeFileSync(datei, [lies("depotimport/kraken-trades.csv").split("\n")[0], zeile("T1", "2025-03-01 23:30:00", "buy", "80000.0", "800.00"), zeile("T2", zeit, "sell", "90000.0", "900.00")].join("\n"));
    const { selbst: _, ...angaben } = json("depotimport/kraken.json");
    const { bewegungen } = importiereDepot(JSON.stringify(angaben), [datei]).abschnitt as { bewegungen: unknown[] };
    return berechneKrypto(JSON.stringify({ ...json("krypto-2026.json"), bewegungen }), 2026, "2027-01-02").abgaenge[0]?.steuerbar;
  };
  assert.equal(verkauf("2026-03-02 12:00:00"), true);
  assert.equal(verkauf("2026-03-02 23:30:00"), false);
});

test("Holding: eigene Zuordnung, gleiche Bilanz wie mit abgetippten Bewegungen", () => {
  const d = importiere("depot-holding-2026.json", "depot-holding-2026.csv");
  assert.deepEqual(d.zaehlung, { zeilen: 8, uebernommen: 7, nichtNoetig: 1, vonHand: 0 });
  assert.equal(d.abgleich?.passt, true);
  const datei = json("holding-depot-2026.json");
  const aus = (d.abschnitt as { bewegungen: { datum: string; wertpapier: string }[] }).bewegungen;
  const namen = new Set(aus.map((b) => b.wertpapier));
  const rest = datei.depot.bewegungen.filter((b: { wertpapier: string }) => !namen.has(b.wertpapier));
  assert.equal(rest.length + aus.length, datei.depot.bewegungen.length);
  const ohneBeleg = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (feld, wert) => (feld === "beleg" || feld === "belege" ? undefined : wert)));
  const nachTag = (x: { datum: string; wertpapier: string }, y: { datum: string; wertpapier: string }): number => (x.datum + x.wertpapier < y.datum + y.wertpapier ? -1 : 1);
  const rechne = (bewegungen: unknown[]): unknown => ohneBeleg(berechneHolding(leseHolding(JSON.stringify({ ...datei, depot: { ...datei.depot, bewegungen } }))));
  assert.deepEqual(rechne([...rest, ...aus].sort(nachTag)), rechne([...datei.depot.bewegungen].sort(nachTag)));
});

test("Bescheinigung: Summe der Steuer verglichen, eine Abweichung bleibt offen", () => {
  const d = importiere("inlandsdepot-2026.json", "inlandsdepot-2026.csv");
  // Von Hand: 263,75 + 105,50 - 52,75 = 316,50. Bescheinigung: 300,00 + 16,50 = 316,50.
  assert.deepEqual(d.abgleich, { zeilen: [{ was: "Alle Steuern zusammen", dateiCent: 31_650, bescheinigungCent: 31_650, unterschiedCent: 0 }], passt: true });
  assert.equal(d.abschnitt, null);
  const a = json("depotimport/inlandsdepot-2026.json");
  a.steuerbescheinigung.kapitalertragsteuer = "299,99";
  const anders = importiereDepot(JSON.stringify(a), [beispiel("depotimport/inlandsdepot-2026.csv")]);
  assert.equal(anders.abgleich?.passt, false);
  assert.equal(anders.abgleich?.zeilen[0]?.unterschiedCent, 1);
  assert.match(anders.offen.join(), /passt nicht zur Bescheinigung/);
});

test("Jede Zeile der Beispiele steht genau einmal im Ergebnis", () => {
  for (const [a, c] of [["auslandsdepot-2026.json", "auslandsdepot-2026.csv"], ["kraken.json", "kraken-trades.csv"], ["depot-holding-2026.json", "depot-holding-2026.csv"], ["inlandsdepot-2026.json", "inlandsdepot-2026.csv"]] as const) {
    const d = importiere(a, c);
    const kopf = a.startsWith("depot-holding") ? 2 : 1;
    const daten = lies(`depotimport/${c}`).trimEnd().split("\n").length - kopf;
    assert.deepEqual(d.zeilen.map((z) => z.zeile), Array.from({ length: daten }, (_, i) => i + kopf + 1), c);
    assert.ok(d.zeilen.every((z) => z.stand === "uebernommen" || z.text.length > 10));
  }
});

test("Windows-Zeilenenden, BOM, Anführungszeichen und Umbruch in der Notiz", () => {
  const datei = join(ordner, "konto.csv");
  const [kopf, , kauf] = lies("depotimport/auslandsdepot-2026.csv").split("\n");
  writeFileSync(datei, `\uFEFF${kopf}\r\n${kauf}"zwei; ""Zeilen""\r\nNotiz"\r\n${kauf?.replace("2024-03-11", "2024-03-12")}\r\n`);
  const d = importiereDepot(lies("depotimport/auslandsdepot-2026.json"), [datei]);
  assert.deepEqual(d.zeilen.map((z) => z.zeile), [2, 4]);
  assert.doesNotMatch(JSON.stringify(d), /Notiz/);
});

test("Andere Dateien brechen mit klarer Meldung ab", () => {
  const angaben = lies("depotimport/auslandsdepot-2026.json");
  const pruefe = (name: string, inhalt: string | Uint8Array, muster: RegExp): void => {
    writeFileSync(join(ordner, name), inhalt);
    assert.throws(() => importiereDepot(angaben, [join(ordner, name)]), (e) => e instanceof SteuernFehler && muster.test(e.message));
  };
  pruefe("x.xlsx", "PK\u0003\u0004...", /Excel/);
  pruefe("x.pdf", "%PDF-1.7", /PDF wird nicht gelesen/);
  pruefe("leer.csv", "", /leer/);
  pruefe("nur-kopf.csv", `${lies("depotimport/auslandsdepot-2026.csv").split("\n")[0]}\n`, /keine Zeile/);
  pruefe("latin.csv", new Uint8Array([0x44, 0xe4, 0x3b, 0x0a]), /nicht in UTF-8/);
  pruefe("anders.csv", "Datum;Typ;Wert\n2026-01-01;Kauf;1,00\n", /nicht die des Exports/);
});

test("Befehl: Vorschau und JSON, ohne CSV eine klare Meldung", () => {
  const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { cwd: wurzel, encoding: "utf8", env: { ...process.env, INIT_CWD: wurzel } });
  const pfad = "beispiel/depotimport/kraken.json";
  const text = cli("depotimport", pfad, "--auszug", "beispiel/depotimport/kraken-trades.csv");
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /5 Zeilen mit Daten: 4 übernommen, 0 nicht nötig, 1 von Hand/);
  assert.match(text.stdout, /Das Programm ändert keine Datei/);
  assert.match(text.stdout, /01\.01\.2027 \(CSV: 31\.12\.2026\)/);
  const roh = cli("depotimport", pfad, "--auszug", "beispiel/depotimport/kraken-trades.csv", "--json");
  assert.equal(JSON.parse(roh.stdout).abschnitt.bewegungen.length, 4);
  // Nummern der Börse braucht niemand in der Ausgabe.
  assert.doesNotMatch(text.stdout + roh.stdout, /TERFUN|OERFUN|LERFUN/);
  const ohne = cli("depotimport", pfad);
  assert.equal(ohne.status, 2);
  assert.match(ohne.stderr, /CSV-Datei angeben/);
});

test("Vielleicht doppelt an verschiedenen Tagen: steht über der Vorschau, nicht bei den Hinweisen am Ende", () => {
  const { steuerbescheinigung: _, ...angaben } = json("depotimport/depot-holding-2026.json");
  const [titel, kopf] = lies("depotimport/depot-holding-2026.csv").split("\n");
  const schreibe = (name: string, tag: string): string => {
    writeFileSync(join(ordner, name), [titel, kopf, `${tag};Ertrag;XX0000000041;Bluebird Tools Inc.;;;300,00;;;;45,00;EUR;R-1`, ""].join("\n"));
    return join(ordner, name);
  };
  const text = depotimportText(importiereDepot(JSON.stringify(angaben), [schreibe("zahltag.csv", "15.09.2026"), schreibe("buchungstag.csv", "16.09.2026")]));
  const stellen = ["Noch offen:", "Vielleicht dasselbe Geschäft in zwei Dateien: buchungstag.csv, Zeile 3 (16.09.2026) und zahltag.csv, Zeile 3 (15.09.2026)", "Datei, Zeile", "Hinweise:"].map((s) => text.indexOf(s));
  assert.ok(stellen.every((s, i) => s > (stellen[i - 1] ?? -1)), `${stellen.join()}\n${text}`);
});
