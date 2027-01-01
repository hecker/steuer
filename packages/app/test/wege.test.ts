/** Suchen, blättern, eintippen, Offenes lösen, und das auch bei sehr vielen Buchungen */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { leseFilter, filtere } from "../src/filter.ts";
import { ladeBestand } from "../src/daten.ts";
import { hoechstens, neuerOrdner, starte, wurzel } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const zahlt = (id: string, text: string, tag: string, mehr: Felder = {}): Felder => ({ id, art: "ausgabe", text, kategorie: "miete", steuerfall: "inland-19", netto: "1000,00", steuer: "190,00", rechnungsdatum: tag, leistungsdatum: tag, zahlungsdatum: tag, ...mehr });
const inhalt = (buchungen: Felder[], jahr = 2026): string => JSON.stringify({ format: "steuern-buchungen/1", jahr, firma: { name: "Test (erfunden)", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" }, buchungen }, null, 1);
const D = "datei=buchungen-2026.json";

test("Filter: Suche, Zeitraum, Art, ohne Beleg, offen", () => {
  const o = neuerOrdner();
  writeFileSync(join(o, "da.txt"), "x");
  writeFileSync(join(o, "buchungen-2026.json"), inhalt([
    zahlt("a", "Café Sonne", "2026-01-31", { beleg: "da.txt" }), zahlt("b", "Miete", "2026-03-01", { beleg: "weg.pdf", notiz: "Halle" }), zahlt("c", "Miete", "2026-03-31", { zahlungsdatum: "2026-04-02" }),
    zahlt("d", "Miete Lager", "2026-05-01", { zahlungsdatum: null, netto: "1234,50", steuer: "234,56" }), { id: "p", art: "privatentnahme", text: "Privat", betrag: "50,00", zahlungsdatum: "2026-04-30" }, { id: "h", art: "homeoffice", text: "Zuhause", tage: 3 },
  ]));
  const d = ladeBestand(o, "2026-10-05").dateien[0];
  assert.ok(d?.art === "betrieb");
  const finde = (suche: string): string => filtere(d, leseFilter(new URLSearchParams(suche))).map((b) => b.id).join("");
  for (const [suche, ids] of [
    ["", "abcdph"], ["suche=cafe", "a"], ["suche=MIETE lager", "d"], ["suche=halle", "b"], ["suche=weg.pdf", "b"], ["suche=1.234,50", "d"], ["suche=1234,50 €", "d"], ["suche=1469,06", "d"], ["suche=02.04.2026", "c"], ["suche=31.03.", "c"], ["suche=nichts", ""],
    ["zeitraum=2026-03", "bc"], ["zeitraum=2026-04", "cp"], ["zeitraum=2026-Q1", "abc"], ["zeitraum=2026-Q2", "cdp"], ["zeitraum=2025-Q1", ""],
    ["art=privatentnahme", "p"], ["nur=offen", "d"], ["nur=ohne-beleg", "cd"], ["nur=beleg-weg", "b"], ["nur=ohne-beleg&zeitraum=2026-Q1&suche=miete", "c"],
    // Unbekannte Werte filtern nicht
    ["art=quatsch&nur=__proto__&zeitraum=2026-13", "abcdph"], ["art=constructor", "abcdph"],
  ] as const) assert.equal(finde(suche), ids, suche);
});

test("Suche im Browser: Eingaben bleiben Text, Treffer und Anzahl stimmen", async (t) => {
  const app = await starte(t, join(wurzel, "beispiel/steuerordner"));
  const datei = "datei=2026%2Fbuchungen-2026.json";
  const { text } = await app.seite(`/buchungen?${datei}&suche=miete&zeitraum=2026-Q1`);
  assert.match(text, /1 von 21 Einträgen/);
  assert.match(text, /<option value="2026-Q1" selected>/);
  assert.match(text, /name="suche" value="miete"/);
  const boese = await app.seite(`/buchungen?${datei}&suche=${encodeURIComponent('"><script>alert(1)</script>')}`);
  assert.match(boese.text, /Dazu gibt es keine Buchung/);
  assert.doesNotMatch(boese.text, /<script/);
});

test("Zum Eintippen: jeder Wert einzeln, Minus bleibt dabei, Vorläufiges mit Warnung", async (t) => {
  const app = await starte(t, join(wurzel, "beispiel/steuerordner"));
  const seite = async (q: string): Promise<string> => (await app.seite(`/elster?datei=2026%2Fbuchungen-2026.json&zeitraum=2026-${q}`)).text;
  const werte = (text: string): string[] => [...text.matchAll(/<input readonly value="([^"]*)"[^>]*aria-label="Kennzahl (\d+)"/g)].map((m) => `${m[2]}=${m[1]}`);
  // Von Hand gerechnet, siehe beispiel/README.md
  const q3 = await seite("Q3");
  assert.deepEqual(werte(q3), ["81=3500", "66=188,08", "83=476,92"]);
  assert.match(q3, /Frist: <time datetime="2026-10-12">/);
  assert.doesNotMatch(q3, /vorläufig/);
  const q1 = await seite("Q1");
  assert.ok(werte(q1).includes("83=-77,00"));
  assert.match(q1, /schon eine Zahlung gebucht/);
  assert.match(await seite("Q4"), /vorläufig, bitte noch nicht melden/);
});

test("Offenes: Übersicht führt zur Stelle, jede Stelle zur Buchung oder Datei", async (t) => {
  const o = neuerOrdner();
  mkdirSync(join(o, "belege"));
  for (const n of ["da.txt", "neu.pdf", "Kontoauszug März.pdf", "ELSTER-Uebertragungsprotokoll-2026-Q1.pdf", "liste.csv"]) writeFileSync(join(o, "belege", n), "x");
  writeFileSync(join(o, "buchungen-2026.json"), inhalt([zahlt("a", "Druckerei Muster", "2026-07-03", { beleg: "da.txt" }), zahlt("b", "Bahnfahrt", "2026-07-04"), zahlt("c", "Drucker", "2026-08-05", { beleg: "weg.pdf", zahlungsdatum: null })]));
  writeFileSync(join(o, "offene-punkte-2026.md"), "- [ ] Bahnfahrt am 04.07.2026: Wohin?\n");
  const app = await starte(t, o);
  const { text } = await app.seite("/");
  const offen = (await app.seite(`/offen?${D}`)).text;
  const anker = [...text.matchAll(/href="\.\/offen\?datei=buchungen-2026\.json#([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(anker, ["fragen", "zahlungen", "ohne-beleg", "beleg-weg", "ungebucht", "hinweise"]);
  for (const a of anker) assert.ok(offen.includes(`<section id="${a}">`), a);
  assert.match(offen, /Vielleicht gemeint: <a href="[^"]*id=b"/);
  assert.match(offen, /<a href="\.\/beleg\?pfad=belege%2Fneu\.pdf&amp;datei=buchungen-2026\.json"/);
  assert.match((await app.seite(`/beleg?pfad=belege%2Fneu.pdf&${D}`)).text, /<a href="\.\/offen\?datei=buchungen-2026\.json">Offen<\/a>/);
  assert.doesNotMatch(offen, /pfad=belege%2F(da|Kontoauszug|ELSTER|liste)/);
  assert.match(text, />3 Punkte vorher klären</);
  const ust = (await app.seite(`/umsatzsteuer?${D}&zeitraum=2026-Q3`)).text;
  assert.match(ust, /<section id="klaeren">[\s\S]*Kein Beleg genannt: [\s\S]*Bahnfahrt[\s\S]*Beleg nicht im Ordner: [\s\S]*Drucker[\s\S]*1 offene Frage/);
});

test("Geschätzte Angaben: Warnung auf jeder Seite der Datei, bei Offenes und vor dem Absenden, nur für ihren Zeitraum", async (t) => {
  const app = await starte(t, join(wurzel, "packages/cli/beispiel/abgabe"), "2026-07-02");
  const offen = (await app.seite(`/offen?${D}`)).text;
  assert.match(offen, /<section id="schaetzungen">[\s\S]*Buchung „a02“: netto 200,00, steuer 38,00[\s\S]*Rechnung der Gerberei/);
  for (const seite of ["/gewinn", "/buchungen", "/offen"]) assert.match((await app.seite(`${seite}?${D}`)).text, /<strong>Vorläufig:<\/strong> In dieser Datei ist 1 Angabe geschätzt/, seite);
  const klaeren = async (q: string): Promise<string> => /<section id="klaeren">[\s\S]*?<\/section>/.exec((await app.seite(`/umsatzsteuer?${D}&zeitraum=2026-${q}`)).text)?.[0] ?? "";
  assert.match(await klaeren("Q2"), /1 geschätzte Angabe<\/a>, der Beleg fehlt noch[\s\S]*pnpm steuern abgabe/);
  assert.doesNotMatch(await klaeren("Q1"), /geschätzte Angabe/);
  assert.match((await app.seite(`/elster?${D}&zeitraum=2026-Q2`)).text, /Noch nicht absenden: \d+ Punkte sind offen/);
});

test("Vor dem Absenden: Eine Rechnung ohne Zahlungstag zählt als offen, aber nur bis zum Ende ihres Zeitraums", async (t) => {
  const o = neuerOrdner();
  const rechnung = (id: string, tag: string): Felder => ({ id, art: "einnahme", text: `Kundin ${id}`, steuerfall: "regel-19", netto: "2000,00", steuer: "380,00", rechnungsdatum: tag, leistungsdatum: tag, zahlungsdatum: null });
  writeFileSync(join(o, "buchungen-2026.json"), inhalt([rechnung("sept", "2026-09-30"), rechnung("okt", "2026-10-01")]));
  const app = await starte(t, o);
  const q3 = (await app.seite(`/umsatzsteuer?${D}&zeitraum=2026-Q3`)).text;
  const klaeren = /<section id="klaeren">[\s\S]*?<\/section>/.exec(q3)?.[0] ?? "";
  assert.match(klaeren, /Ohne Zahlungstag und deshalb nicht enthalten: [\s\S]*Kundin sept/);
  assert.doesNotMatch(klaeren, /Kundin okt|nichts als offen/);
  assert.match((await app.seite("/")).text, />1 Punkt vorher klären</);
  // Bei 0 € gibt es keine Zahlung, die den Zeitraum erledigen könnte.
  assert.match((await app.seite(`/elster?${D}&zeitraum=2026-Q3`)).text, /Eine Zahlung gibt es nicht/);
});

test("Vergessene Belege neben den Jahresordnern stehen auf der Startseite", async (t) => {
  const o = neuerOrdner();
  for (const n of ["2025", "2026", "belege"]) mkdirSync(join(o, n));
  writeFileSync(join(o, "belege/vergessen.pdf"), "x");
  writeFileSync(join(o, "2026/buchungen-2026.json"), inhalt([]));
  assert.match((await (await starte(t, o)).seite("/offen?datei=2026%2Fbuchungen-2026.json")).text, /id="ungebucht"[\s\S]*vergessen\.pdf/);
  writeFileSync(join(o, "2025/buchungen-2025.json"), inhalt([], 2025));
  assert.match((await (await starte(t, o)).seite("/")).text, /Diese Dateien nennt keine Buchung[^<]*<a href="\.\/beleg\?pfad=belege%2Fvergessen\.pdf"/);
});

test("Frage nennt eine Buchung nur mit ganzen Wörtern", async (t) => {
  const o = neuerOrdner();
  writeFileSync(join(o, "buchungen-2026.json"), inhalt([zahlt("a", "Miete", "2026-01-05")]));
  writeFileSync(join(o, "offene-punkte-2026.md"), "- [ ] Wie heißt der Vermieter?\n");
  assert.doesNotMatch((await (await starte(t, o)).seite(`/offen?${D}`)).text, /Vielleicht gemeint/);
});

test("Kaputte Datei: Zeile und fertiger Auftrag für den Agenten", async (t) => {
  const o = neuerOrdner();
  writeFileSync(join(o, "buchungen-2026.json"), inhalt([zahlt("a", "Gut", "2026-01-01"), { ...zahlt("b", "Schlecht", "2026-01-01"), rechnungsdatum: "2026-13-01" }]));
  const zeile = inhalt([zahlt("a", "Gut", "2026-01-01"), zahlt("b", "x", "2026-01-01")]).split("\n").findIndex((z) => z.includes('"id": "b"')) + 1;
  const { text } = await (await starte(t, o)).seite("/");
  assert.ok(text.includes(`<li>Zeile ${zeile}: Buchung „b“`));
  assert.ok(text.includes(`berichtige die Datei „${o}/buchungen-2026.json“`));
});

test("Leerer Ordner: drei Schritte mit dem echten Pfad", async (t) => {
  const o = neuerOrdner();
  writeFileSync(join(o, "rechnung.pdf"), "x");
  const { text } = await (await starte(t, o)).seite("/");
  assert.match(text, /Jetzt liegt dort 1 Datei/);
  assert.ok(text.includes(`Meine Unterlagen liegen in „${o}“`));
});

test("Vorjahr: nur gleiche Monate, solange das Jahr läuft, danach das ganze Jahr", async (t) => {
  const o = neuerOrdner();
  writeFileSync(join(o, "buchungen-2025.json"), inhalt([zahlt("a", "x", "2025-02-01"), zahlt("b", "x", "2025-11-01")], 2025));
  writeFileSync(join(o, "buchungen-2026.json"), inhalt([zahlt("a", "x", "2026-02-01"), zahlt("b", "x", "2026-03-01")]));
  const zeigt = async (heute: string): Promise<string> => /Vergleich mit dem Vorjahr<\/h2>([\s\S]*?)<\/section>/.exec((await (await starte(t, o, heute)).seite(`/gewinn?${D}`)).text)?.[1]?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ") ?? "";
  assert.match(await zeigt("2026-10-05"), /Januar bis September, ohne Abschreibung.*Ausgaben 1\.190,00 € 2\.380,00 €/);
  assert.match(await zeigt("2027-01-05"), /Ausgaben 2\.380,00 € 2\.380,00 €.*Gewinn -2\.380,00 €/);
  assert.equal(await zeigt("2026-01-20"), "");
});

test("Zwischenspeicher: Jede Änderung ist sofort zu sehen, auch bei gleicher Größe und Zeit", async (t) => {
  const o = neuerOrdner();
  const datei = join(o, "buchungen-2026.json");
  writeFileSync(datei, inhalt([zahlt("a", "Alt", "2026-01-01")]));
  const app = await starte(t, o);
  assert.match((await app.seite(`/buchungen?${D}`)).text, />Alt</);
  const { atime, mtime } = statSync(datei);
  writeFileSync(datei, inhalt([zahlt("a", "Neu", "2026-01-01")]));
  utimesSync(datei, atime, mtime);
  assert.match((await app.seite(`/buchungen?${D}`)).text, />Neu</);
});

test("20.000 Buchungen: jede Seite bleibt schnell", async (t) => {
  const o = neuerOrdner();
  mkdirSync(join(o, "belege"));
  const zwei = (n: number): string => String(n).padStart(2, "0");
  writeFileSync(join(o, "buchungen-2026.json"), inhalt(Array.from({ length: 20_000 }, (_, i) => {
    const tag = `2026-${zwei(1 + (i % 9))}-${zwei(1 + (i % 28))}`;
    return zahlt(`b${i}`, `Einkauf Nummer ${i}`, tag, { ...(i % 3 === 0 ? {} : { beleg: `beleg-${i}.pdf` }), ...(i % 50 === 0 ? { zahlungsdatum: null } : {}) });
  })));
  const app = await starte(t, o);
  await app.seite("/");
  const json = readFileSync(join(o, "buchungen-2026.json"), "utf8");
  const einlesen = (): unknown => JSON.parse(json);
  await app.seite("/"); // einmal lesen und rechnen, danach hilft der Zwischenspeicher
  for (const weg of ["/", `/umsatzsteuer?${D}&zeitraum=2026-Q3`, `/elster?${D}&zeitraum=2026-Q3`, `/gewinn?${D}`, `/offen?${D}`, `/buchungen?${D}`, `/buchungen?${D}&suche=nummer+777&blatt=1`, `/buchungen?${D}&blatt=200`, `/herkunft?${D}&stelle=euer.miete&blatt=3`, `/buchung?${D}&id=b1`]) {
    const { status, text } = await app.seite(weg);
    assert.equal(status, 200, weg);
    assert.ok(text.length < 400_000, `${weg}: ${text.length} Zeichen`);
    await hoechstens(t, weg, 20, einlesen, () => app.seite(weg));
  }
});

test("Lange Listen: Blättern zeigt jede Buchung hinter einer Zahl genau einmal", async (t) => {
  const o = neuerOrdner();
  writeFileSync(join(o, "buchungen-2026.json"), inhalt(Array.from({ length: 230 }, (_, i) => zahlt(`b${i}`, `x${i}`, "2026-01-05"))));
  const app = await starte(t, o);
  assert.match((await app.seite(`/gewinn?${D}`)).text, /stelle=euer\.miete">Alle 230 Buchungen ansehen/);
  const ids: (string | undefined)[] = [];
  for (const blatt of [1, 2, 3]) ids.push(...[...(await app.seite(`/herkunft?${D}&stelle=euer.miete&blatt=${blatt}`)).text.matchAll(/anteil\.(b\d+)"/g)].map((m) => m[1]));
  assert.equal(ids.length, 230);
  assert.equal(new Set(ids).size, 230);
});
