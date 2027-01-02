/** Jede Ergebnisseite muss jeden Hinweis zeigen, den der Befehl für dasselbe Ergebnis ausgibt. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { leseBuchhaltung, unterstuetzteJahre, voranmeldungszeitraeume } from "@steuern/rechenkern";
import { neuerOrdner, starte, wurzel } from "./hilfe.ts";

const BEISPIELE = join(wurzel, "beispiel");
const VORLAEUFIG = "Der Zeitraum ist noch nicht vorbei. Das Ergebnis ist vorläufig.";

interface Vergleich {
  seite: string;
  befehl: string[];
  ids: string[];
}

function vergleiche(): Vergleich[] {
  const dateien = (readdirSync(BEISPIELE, { recursive: true }) as string[]).map((p) => p.replaceAll("\\", "/")).filter((p) => p.endsWith(".json"));
  return dateien.flatMap((datei): Vergleich[] => {
    const voll = join(BEISPIELE, datei);
    const inhalt = readFileSync(voll, "utf8");
    const suche = `datei=${encodeURIComponent(datei)}`;
    // Die Hinweise zum Anteilstausch hängen am heutigen Tag, siehe tausch.test.ts.
    if (JSON.parse(inhalt).format.startsWith("steuern-anteilstausch")) return [];
    // Ergänzen nur die Buchungsdatei oder haben in der App keine Seite.
    if (/^(depotangaben|steuern-(abschluss|vermietung|vermietungen|krypto|aktienvergleich|finanzierungsvergleich|auszahlungsvergleich|immobilienvergleich|altersvorsorgedepot|einkommensteuer|bescheid|anlage-n|anlage-r|anlage-av|anlage-kap|schenkung|erbfall|gewerbesteuer|vorauszahlungen|auskunft|anmeldung|aufgabe|liquidation|firmenverkauf|beteiligungswechsel|lohn|lohnsteuer|immobilienverkauf|zugewinn|wegzug|immobilienkauf|offenlegung|ausschuettung|darlehen|verspaetet|eignung|vorjahr|akte|pruefung|stand|belege|feststellung|ausland))\//.test(JSON.parse(inhalt).format)) return [];
    if (JSON.parse(inhalt).format.startsWith("steuern-holding")) return [{ seite: `/datei?${suche}`, befehl: ["holding", voll], ids: [] }];
    const { buchhaltung } = leseBuchhaltung(inhalt);
    const ids = buchhaltung.buchungen.map((b) => b.id);
    return [
      ...(unterstuetzteJahre("euer").includes(buchhaltung.jahr) && !["ug", "gmbh"].includes(buchhaltung.firma.rechtsform) ? [{ seite: `/gewinn?${suche}`, befehl: ["euer", voll], ids }] : []),
      ...voranmeldungszeitraeume(buchhaltung.firma, buchhaltung.jahr).map(({ schluessel }) => ({ seite: `/umsatzsteuer?${suche}&zeitraum=${schluessel}`, befehl: ["ustva", voll, "--zeitraum", schluessel], ids })),
    ];
  });
}

/** Die App zeigt statt der Kennung einen Verweis auf die Buchung. Zum Vergleich wird beides zur Kennung. */
function ausApp(text: string): string[] {
  const abschnitt = /<h2>Hinweise<\/h2>[\s\S]*?<\/section>/.exec(text)?.[0] ?? "";
  return [...abschnitt.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, li = ""]) =>
    li.replace(/<a href="[^"]*[?;]id=([^"&]+)"[^>]*>[^<]*<\/a>/g, (_, id: string) => `[${decodeURIComponent(id)}]`)
      .replace(/<[^>]*>/g, "").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
}

function ausBefehl(text: string, ids: readonly string[]): string {
  const liste = /^(.*nicht enthalten: )(.+)\.$/.exec(text);
  if (liste) return `${liste[1]}${(liste[2] ?? "").split(", ").map((id) => `[${id}]`).join(", ")}.`;
  return text.replace(/„[^“]+“ \(([^)]+)\)/g, (alles, id: string) => (ids.includes(id) ? `[${id}]` : alles)).replace(/„([^“]+)“/g, (alles, id: string) => (ids.includes(id) ? `[${id}]` : alles));
}

test("Alle Beispiele und Zeiträume: App und Befehle zeigen dieselben Hinweise", async (t) => {
  const d = new Date();
  const heute = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  const app = await starte(t, BEISPIELE, heute);
  const alle = vergleiche();
  assert.ok(alle.length >= 5 * 5 + 1, String(alle.length));
  const zahlen = await Promise.all(alle.map(async ({ seite, befehl, ids }) => {
    const [{ stdout }, { status, text }] = await Promise.all([
      promisify(execFile)(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...befehl, "--json"], { encoding: "utf8", cwd: wurzel }),
      app.seite(seite),
    ]);
    assert.equal(status, 200, seite);
    const soll: string[] = JSON.parse(stdout).hinweise;
    // „vorläufig“ steht in der App unter der Überschrift statt bei den Hinweisen.
    assert.equal(/<h1>[\s\S]*?<\/h1><p class="leise">[^\n]*vorläufig/i.test(text), soll.includes(VORLAEUFIG), `${seite}: vorläufig`);
    const rest = soll.filter((h) => h !== VORLAEUFIG);
    assert.deepEqual(ausApp(text), [...new Set(rest)].map((h) => ausBefehl(h, ids)), seite);
    return rest.length;
  }));
  assert.ok(zahlen.reduce((a, b) => a + b, 0) > 20);
});

test("Ungeklärte Verteilung der Privatnutzung steht bei Voranmeldung und Gewinn", async (t) => {
  const app = await starte(t, BEISPIELE);
  for (const seite of ["/gewinn?datei=gemischt-2026.json", ...[1, 2, 3, 4].map((q) => `/umsatzsteuer?datei=gemischt-2026.json&zeitraum=2026-Q${q}`)]) {
    assert.ok(ausApp((await app.seite(seite)).text).some((h) => h.startsWith("[a01]: Ob sich die Privatnutzung") && h.includes("amtlich nicht ausdrücklich geregelt")), seite);
  }
});

test("„Bitte klären“ steht über Betrag und Kennzahlen und nicht noch einmal bei den Hinweisen", async (t) => {
  const ordner = neuerOrdner();
  // Beginn am 01.10.2026 und trotzdem „quartal“: 2027 gilt der Monat.
  const firma = { name: "Test (erfunden)", rechtsform: "einzelunternehmen", umsatzsteuer: "ist", voranmeldung: "quartal", gruendung: "2026-10-01" };
  const buchungen = [{ id: "e1", art: "einnahme", text: "Test", steuerfall: "regel-19", netto: "100,00", steuer: "19,00", rechnungsdatum: "2027-01-05", leistungsdatum: "2027-01-05", zahlungsdatum: "2027-01-05" }];
  writeFileSync(join(ordner, "b.json"), JSON.stringify({ format: "steuern-buchungen/1", jahr: 2027, firma, buchungen }));
  const app = await starte(t, ordner, "2027-04-02");
  const { text } = await app.seite("/umsatzsteuer?datei=b.json&zeitraum=2027-Q1");
  const [klaeren, betrag, kennzahlen] = ["<h2>Bitte klären</h2>", "<h2>Zu zahlen</h2>", "<h2>Kennzahlen für ELSTER</h2>"].map((h) => text.indexOf(h));
  assert.ok(klaeren !== undefined && betrag !== undefined && kennzahlen !== undefined && klaeren > 0 && klaeren < betrag && betrag < kennzahlen, String([klaeren, betrag, kennzahlen]));
  const einmal = (seite: string): void => assert.equal(seite.split("2027 meldest du jeden Monat, nicht je Quartal").length, 2);
  einmal(text);
  assert.match(text, /<h2>Vor dem Absenden klären<\/h2>[^]*<a href="#angaben">1 Angabe<\/a> zu Zeitraum und Frist/);
  // Auch beim Eintippen steht es vor den Werten.
  const eintippen = (await app.seite("/elster?datei=b.json&zeitraum=2027-Q1")).text;
  einmal(eintippen);
  assert.ok(eintippen.indexOf("<h2>Bitte klären</h2>") > 0 && eintippen.indexOf("<h2>Bitte klären</h2>") < eintippen.indexOf("<h2>1. Formular öffnen</h2>"));
  const uebersicht = (await app.seite("/datei?datei=b.json")).text;
  assert.match(uebersicht, /<div class="schritt"><h3><a href="[^"]*offen[^"]*#angaben"><span data-fremd>Umsatzsteuer 2027: Angaben klären/);
  assert.match(uebersicht, /<ol class="wege"><li><a href="[^"]*#angaben">Angaben klären<\/a>/);
  assert.match(uebersicht, /#angaben">1 Angabe zur Umsatzsteuer klären/);
  assert.doesNotMatch(uebersicht, /Hinweis vom Programm/);
  const offen = (await app.seite("/offen?datei=b.json")).text;
  assert.match(offen, /<section id="angaben"><h2>Bitte klären<\/h2>[^]*Klär mit mir die Angaben zur Umsatzsteuer/);
  assert.doesNotMatch(offen, /<h2>Alles da<\/h2>|<h2>Hinweise<\/h2>/);
});

test("Laufender Zeitraum heißt vorläufig, ein vergangener nicht", async (t) => {
  const app = await starte(t, BEISPIELE, "2026-10-05");
  const zeigt = async (seite: string) => /<h1>[\s\S]*?<\/h1><p class="leise">[^\n]*vorläufig/i.test((await app.seite(seite)).text);
  assert.equal(await zeigt("/umsatzsteuer?datei=gemischt-2026.json&zeitraum=2026-Q4"), true);
  assert.equal(await zeigt("/umsatzsteuer?datei=gemischt-2026.json&zeitraum=2026-Q3"), false);
  assert.equal(await zeigt("/gewinn?datei=gemischt-2026.json"), true);
  assert.equal(await zeigt("/gewinn?datei=atelier-2025.json"), false);
});
