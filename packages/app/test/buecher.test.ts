/** Bücher in der App: von der Zahl bis zum Beleg, mit von Hand gerechneten Werten aus beispiel/README.md */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type App, alleSeiten, neuerOrdner, starte, wurzel } from "./hilfe.ts";

const BEISPIELE = join(wurzel, "beispiel");
const lies = (name: string) => JSON.parse(readFileSync(join(BEISPIELE, name), "utf8"));
const glatt = (text: string): string => text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replaceAll("&quot;", '"');
const zeigt = async (app: App, pfad: string, ...muster: RegExp[]): Promise<string> => {
  const { status, text } = await app.seite(pfad);
  assert.equal(status, 200, pfad);
  for (const m of muster) assert.match(glatt(text), m, pfad);
  return text;
};

/** Legt Dateien in einen neuen Ordner. Der Wert ist der Name eines Beispiels oder der Inhalt. */
function ordnerMit(dateien: Record<string, string | object>): string {
  const ordner = neuerOrdner();
  for (const [name, was] of Object.entries(dateien)) {
    mkdirSync(join(ordner, name, ".."), { recursive: true });
    writeFileSync(join(ordner, name), typeof was === "string" ? (was.endsWith(".json") ? readFileSync(join(BEISPIELE, was)) : was) : JSON.stringify(was));
  }
  return ordner;
}
const GMBH = { "buchungen-2026.json": "gmbh-2026.json", "abschluss-2026.json": "gmbh-abschluss-2026.json" };

test("GmbH: Bilanz mit Vorjahr, von der Zahl zu Konto, Buchung und Beleg", async (t) => {
  const beleg = lies("gmbh-2026.json").buchungen.find((b: { beleg?: string }) => b.beleg).beleg as string;
  const name = beleg.slice(beleg.lastIndexOf("/") + 1);
  const app = await starte(t, ordnerMit({ ...GMBH, "buchungen-2025.json": "gmbh-2025.json", "abschluss-2025.json": "gmbh-abschluss-2025.json", [beleg]: "Erfundener Beleg" }), "2027-01-10");
  const uebersicht = await zeigt(app, "/buecher?datei=buchungen-2026.json", /Bücher 2026 Mit allen Abschlussbuchungen/, /Summe 2025: 43\.080,00 € 58\.865,00 €/, /Jahresüberschuss 2025: 5\.070,00 € 10\.919,15 €/, /Anfangsbestand und Abschluss stammen aus abschluss-2026\.json im Ordner \S+ \. Die Datei nennt keine Firma\. Prüf, ob sie zu Lampenladen Glimmer GmbH/);
  assert.doesNotMatch(uebersicht, /Passt nicht|nicht bekannt/);
  const konto = /href="\.(\/konto\?[^"]*konto=1500)"/.exec(uebersicht)?.[1]?.replaceAll("&amp;", "&");
  assert.ok(konto);
  const blatt = await zeigt(app, konto, /Konto 1500/, /Anfang 01\.01\.2026/, /Ende 31\.12\.2026/);
  assert.match(blatt, /<a href="\.\/buchung\?datei=buchungen-2026\.json&amp;id=/);
  const journal = await zeigt(app, "/buecher?datei=buchungen-2026.json&zeige=journal", /Abschlussbuchung/, /Vom Programm berechnet/, /nicht im Ordner/);
  const ziel = new RegExp(`<a href="\\.(/beleg\\?[^"]*)" data-fremd>${name.replaceAll(".", "\\.")}</a>`).exec(journal)?.[1]?.replaceAll("&amp;", "&");
  assert.ok(ziel, beleg);
  await zeigt(app, ziel, new RegExp(`Beleg ${beleg.replaceAll(".", "\\.")}`));
});

test("Zwischenstand: heißt nicht Bilanz und nennt, was fehlt", async (t) => {
  const app = await starte(t, ordnerMit(GMBH), "2026-10-05");
  // Ohne Wunsch im laufenden Jahr der letzte volle Monat
  const text = await zeigt(app, "/buecher?datei=buchungen-2026.json", /Zwischenstand September 2026/, /keine Bilanz im Sinne des Gesetzes/, /Noch nicht enthalten Abschreibungen/, /Summe 2025: 43\.080,00 € 60\.827,00 €/, /Vorläufiges Ergebnis 2025: nicht bekannt 21\.257,00 €/, /Passt: Geld am 30\.09\.2026/);
  assert.match(text, /stand=2026-10"/);
  assert.doesNotMatch(text, /stand=2026-11"/);
  await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026-10", /Vorläufig, der Monat läuft noch/);
  await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026", /Vorläufig, das Jahr läuft noch/);
});

test("Überzogenes Konto: Hinweis statt Warnung, und der Auszug steht bei der Prüfung", async (t) => {
  const app = await starte(t, ordnerMit(GMBH), "2026-10-05");
  const mai = await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026-05", /Hinweise .*?Das Geld auf Konto 1500 ist am 31\.05\.2026 im Minus: -/);
  assert.doesNotMatch(glatt(mai), /Passt nicht|verlass dich nicht/);
  await zeigt(app, "/buecher?datei=buchungen-2026.json", /Passt: Geld am 30\.09\.2026 .*? Beleg belege\/auszug-09\.pdf/);
});

test("Fehlt ein Wert zum 31.12., bleibt der Zwischenstand sichtbar", async (t) => {
  const angaben = lies("gmbh-abschluss-2026.json");
  for (const k of angaben.geldkonten) delete k.jahresende;
  const holding = lies("holding-2026.json");
  delete holding.jahresende;
  const app = await starte(t, ordnerMit({ "buchungen-2026.json": "gmbh-2026.json", "abschluss-2026.json": angaben, "h/holding-2026.json": holding }), "2026-10-05");
  await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026", /Dafür gibt es kein Ergebnis/, /jahresende/, /Wähle dafür oben einen Monat/);
  await zeigt(app, "/buecher?datei=buchungen-2026.json&stand=2026-09", /60\.827,00 €/);
  await zeigt(app, "/datei?datei=h%2Fholding-2026.json", /lässt sich nicht auswerten/, /Der Abschluss geht noch nicht/);
  await zeigt(app, "/buecher?datei=h%2Fholding-2026.json&stand=2026-06", /163\.319,50 €/, /Vorläufiges Ergebnis [^€]*118\.972,00 €/);
});

test("Jahr der Gründung: keine Bücher, die Abschlussdatei geht an keine andere Firma", async (t) => {
  const gruendung = { "neu-2026.json": "gmbh-gruendung-2026.json", "neu-abschluss-2026.json": "gmbh-gruendung-abschluss-2026.json" };
  const app = await starte(t, ordnerMit({ ...gruendung, "h/holding.json": "holding-gruendung-2026.json", "zwei/gmbh.json": "gmbh-2026.json", "zwei/neu.json": "gmbh-gruendung-2026.json", "zwei/abschluss.json": "gmbh-gruendung-abschluss-2026.json" }), "2027-01-10");
  for (const datei of ["neu-2026.json", "h%2Fholding.json"]) {
    assert.equal((await app.seite(`/buecher?datei=${datei}`)).status, 404, datei);
    assert.doesNotMatch((await app.seite(`/datei?datei=${datei}`)).text, /buecher\?/, datei);
  }
  await zeigt(app, "/buecher?datei=zwei%2Fgmbh.json", /könnte zu mehreren Buchungsdateien gehören/);
});

test("Geschätzte Angaben der Abschlussdatei stehen auf jeder Seite der Bücher", async (t) => {
  const angaben = lies("gmbh-abschluss-2026.json");
  angaben.schaetzungen = [{ felder: ["vorraete"], grund: "Inventur fehlt noch", grundlage: "Zählung im Regal", ersetztDurch: "Inventurliste" }];
  const app = await starte(t, ordnerMit({ "buchungen-2026.json": "gmbh-2026.json", "abschluss-2026.json": angaben }), "2027-01-10");
  for (const zeige of ["uebersicht", "journal", "belege"]) await zeigt(app, `/buecher?datei=buchungen-2026.json&zeige=${zeige}`, /Geschätzte Angaben Vorläufig.*abschluss-2026\.json.*Inventur fehlt noch/);
  await zeigt(app, "/konto?datei=buchungen-2026.json&konto=1500", /Geschätzte Angaben Vorläufig/);
});

test("Die App rät nicht, welche Abschlussdatei gilt", async (t) => {
  const kein = /Dafür gibt es kein Ergebnis/;
  const ohne = await starte(t, ordnerMit({ "b.json": "gmbh-2026.json", "a.json": "gmbh-abschluss-2025.json" }), "2027-01-10");
  await zeigt(ohne, "/buecher?datei=b.json", kein, /Es fehlt die Abschlussdatei für 2026/);
  const zwei = await starte(t, ordnerMit({ "b.json": "gmbh-2026.json", "a1.json": "gmbh-abschluss-2026.json", "a2.json": "gmbh-abschluss-2026.json" }), "2027-01-10");
  await zeigt(zwei, "/buecher?datei=b.json", kein, /mehrere Abschlussdateien: a1\.json, a2\.json/);
  const andere = lies("gmbh-2026.json");
  andere.firma.name = "Andere GmbH (erfunden)";
  const firmen = await starte(t, ordnerMit({ "b1.json": "gmbh-2026.json", "b2.json": andere, "a.json": "gmbh-abschluss-2026.json" }), "2027-01-10");
  for (const b of ["b1.json", "b2.json"]) await zeigt(firmen, `/buecher?datei=${b}`, kein, /könnte zu mehreren Buchungsdateien gehören/);
  const getrennt = await starte(t, ordnerMit({ "x/b.json": "gmbh-2026.json", "x/a.json": "gmbh-abschluss-2026.json", "y/b.json": andere, "y/a.json": "gmbh-abschluss-2026.json" }), "2027-01-10");
  await zeigt(getrennt, "/buecher?datei=x%2Fb.json", /58\.865,00 €/, /stammen aus a\.json im Ordner [^ ]+\/x \./);
});

test("Die Abschlussdatei einer anderen Firma wird nie still genommen", async (t) => {
  const kein = /Dafür gibt es kein Ergebnis/;
  const b = lies("gmbh-2026.json");
  b.firma.name = "Andere GmbH (erfunden)";
  const mit = (aendere: (d: ReturnType<typeof lies>) => void): object => { const d = lies("gmbh-2026.json"); aendere(d); return d; };
  const steuerFalsch = mit((d) => { d.buchungen[0].steuer = "381,00"; });
  const fall = async (dateien: Record<string, string | object>, ...muster: RegExp[]): Promise<void> => { await zeigt(await starte(t, ordnerMit(dateien), "2027-01-10"), `/buecher?datei=${encodeURIComponent(Object.keys(dateien).find((n) => n.endsWith("b.json")) ?? "")}`, ...muster); };
  // Firma A ist fehlerhaft, Firma B hat noch keine Abschlussdatei: im selben Ordner und in eigenen Ordnern
  const mehrere = /könnte zu mehreren Buchungsdateien gehören: .*Nicht auswerten lässt sich: a\.json\./;
  await fall({ "b.json": b, "a.json": steuerFalsch, "abschluss.json": "gmbh-abschluss-2026.json" }, kein, mehrere);
  await fall({ "b.json": b, "a.json": mit((d) => { delete d.jahr; }), "abschluss.json": "gmbh-abschluss-2026.json" }, kein, mehrere);
  await fall({ "b.json": b, "a.json": '{ "format": "steuern-buchungen/1", "jahr": 2026,', "abschluss.json": "gmbh-abschluss-2026.json" }, kein, mehrere);
  const anderswo = /In einem anderen Ordner liegt: A\/abschluss\.json\. Die App nimmt sie nicht/;
  await fall({ "B/b.json": b, "A/a.json": steuerFalsch, "A/abschluss.json": "gmbh-abschluss-2026.json" }, kein, anderswo);
  await fall({ "b.json": b, "A/a.json": steuerFalsch, "A/abschluss.json": "gmbh-abschluss-2026.json" }, kein, anderswo);
  // Firma A hat nur die Abschlussdatei
  await fall({ "B/b.json": b, "A/abschluss.json": "gmbh-abschluss-2026.json" }, kein, anderswo);
  // Die eigene Abschlussdatei ist fehlerhaft, daneben liegt eine fremde
  await fall({ "b.json": b, "x.json": '{ "format": "steuern-abschluss/1", "jahr": 2026,', "y.json": "gmbh-abschluss-2026.json" }, kein, /mehrere Abschlussdateien: x\.json, y\.json/);
  const unlesbar = ordnerMit({ "b.json": b, "abschluss.json": "gmbh-abschluss-2026.json" });
  writeFileSync(join(unlesbar, "a.json"), Buffer.from('{"firma": "M\xfcller"}', "latin1"));
  await zeigt(await starte(t, unlesbar, "2027-01-10"), "/buecher?datei=b.json", kein, /nicht lesen lassen: a\.json/);
  // Was klar etwas anderes ist, stört nicht: andere Jahre, andere Rechtsform, eigene Ordner
  const ok = [/58\.865,00 €/, /stammen aus abschluss\.json/];
  await fall({ "b.json": b, "abschluss.json": "gmbh-abschluss-2026.json", "a.json": mit((d) => { d.jahr = 2025; }), "c.json": mit((d) => { d.firma.rechtsform = "freiberufler"; d.buchungen[0].steuer = "381,00"; }), "A/a.json": steuerFalsch, "A/abschluss.json": "gmbh-abschluss-2026.json" }, ...ok);
});

test("Passt das Vorjahr nicht, steht das oben, und der Vergleich nutzt die Anfangswerte", async (t) => {
  const angaben = lies("gmbh-abschluss-2025.json");
  angaben.hebesatz = 400;
  const app = await starte(t, ordnerMit({ ...GMBH, "buchungen-2025.json": "gmbh-2025.json", "abschluss-2025.json": angaben }), "2027-01-10");
  const text = await zeigt(app, "/buecher?datei=buchungen-2026.json", /Vorjahr passt nicht/, /Schluss 2025/, /58\.865,00 €/, /2025: nicht bekannt/);
  assert.ok(text.indexOf("Vorjahr passt nicht") < text.indexOf("<h2>Vermögen</h2>"));
});

test("Falscher Kontostand: Warnung auf jeder Ansicht", async (t) => {
  const angaben = lies("gmbh-abschluss-2026.json");
  angaben.geldkonten[0].staende[0].betrag = "48.071,00".replace(".", "");
  const app = await starte(t, ordnerMit({ "b.json": "gmbh-2026.json", "a.json": angaben }), "2026-10-05");
  for (const zeige of ["uebersicht", "saldenliste", "journal", "belege"]) await zeigt(app, `/buecher?datei=b.json&zeige=${zeige}`, /Eine Prüfung passt nicht\./);
  await zeigt(app, "/buecher?datei=b.json", /Passt nicht: Geld am 30\.09\.2026 .*? Unterschied 1,00 €/);
});

test("Unbekannte Werte in der Adresse ergeben 404, andere Firmen haben keine Bücher", async (t) => {
  const app = await starte(t, ordnerMit({ "gmbh-2026.json": "gmbh-2026.json", "gmbh-abschluss-2026.json": "gmbh-abschluss-2026.json", "atelier-2026.json": "atelier-2026.json" }), "2027-01-10");
  for (const p of ["stand=2025", "stand=2026-13", "stand=2026-9", "stand=__proto__", "zeige=constructor", "zeige=x"]) assert.equal((await app.seite(`/buecher?datei=gmbh-2026.json&${p}`)).status, 404, p);
  for (const k of ["", "9999", "__proto__", "<script>"]) assert.equal((await app.seite(`/konto?datei=gmbh-2026.json&konto=${encodeURIComponent(k)}`)).status, 404, k);
  assert.equal((await app.seite("/buecher?datei=atelier-2026.json")).status, 404);
  assert.doesNotMatch((await app.seite("/datei?datei=atelier-2026.json")).text, /buecher/);
});

test("Die Buchung nennt ihre Buchungssätze, Belege der Abschlussdatei gelten nicht als ungebucht", async (t) => {
  const beleg = (lies("gmbh-abschluss-2026.json").darlehen as { beleg?: string }[]).find((d) => d.beleg)?.beleg ?? "";
  const app = await starte(t, ordnerMit({ ...GMBH, [beleg]: "Erfunden", "vergessen.txt": "Erfunden" }), "2027-01-10");
  const id = lies("gmbh-2026.json").buchungen[0].id as string;
  await zeigt(app, `/buchung?datei=buchungen-2026.json&id=${id}`, /Buchungssätze In den Büchern für 2026/, /\d{4} an \d{4}/);
  const offen = await zeigt(app, "/offen?datei=buchungen-2026.json", /vergessen\.txt/);
  assert.ok(beleg !== "" && !offen.includes(beleg), beleg);
});

test("Fremder Text bleibt auf allen Seiten der Bücher Text", async (t) => {
  const boese = `"><script>alert(1)</script>`;
  const buchungen = lies("gmbh-2026.json");
  for (const b of buchungen.buchungen) { b.text = boese + b.text; b.beleg = boese; }
  const angaben = lies("gmbh-abschluss-2026.json");
  for (const d of angaben.darlehen) d.beleg = boese;
  const seiten = await alleSeiten(await starte(t, ordnerMit({ "b.json": buchungen, "a.json": angaben }), "2026-02-10"));
  assert.ok([...seiten.keys()].some((p) => p.startsWith("/konto")));
  for (const [pfad, text] of seiten) assert.doesNotMatch(text, /<script/, pfad);
});
