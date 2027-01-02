import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/holding-2026.json");

const OHNE_AUSZUG = ["--ohne-auszug", "Konto von Hand verglichen"];

function cli(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
  return { status, stdout, stderr };
}

function geaendert(aendern: (daten: Record<string, Record<string, unknown>>) => void): string {
  const daten = JSON.parse(readFileSync(beispiel, "utf8"));
  aendern(daten);
  const datei = join(mkdtempSync(join(tmpdir(), "steuern-")), "holding.json");
  writeFileSync(datei, JSON.stringify(daten));
  return datei;
}

test("Beispielholding: Text, JSON und Saldenliste", () => {
  const { status, stdout } = cli("holding", beispiel);
  assert.equal(status, 0);
  assert.match(stdout, /Jahresüberschuss: 80\.528,37 €/);
  assert.match(stdout, /Gerechnet mit diesen Annahmen:\n- Wandlung.*\n- SAFE, gewählt „wie-forderung“/);
  assert.match(stdout, /Hinterlegen ist nicht erlaubt/);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("holding", beispiel, "--json").stdout);
  assert.equal(a.bilanz.summeCent, 33725937);
  assert.equal(a.gewerbesteuer.gewerbesteuer, 513600);
  const liste = cli("holding", beispiel, "--saldenliste", ...OHNE_AUSZUG).stdout;
  assert.match(liste, /^1010;30000,00;Beteiligung Algenwerk GmbH\n/);
  assert.match(liste, /\n4420;5136,00;Gewerbesteuer\n$/);
});

test("Holding: E-Bilanz nur als Datei auf der Ausgabe, Hinweise daneben", () => {
  const { status, stdout, stderr } = cli("holding", beispiel, "--ebilanz", ...OHNE_AUSZUG);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<xbrli:xbrl [\s\S]*>337259\.37<[\s\S]*<\/xbrli:xbrl>\n$/);
  assert.match(stderr, /Entwurf[\s\S]*nicht mit ERiC geprüft/);
  const ohne = cli("holding", geaendert((d) => { delete d["ebilanz"]; }), "--ebilanz", ...OHNE_AUSZUG);
  assert.equal(ohne.status, 1);
  assert.match(ohne.stderr, /fehlt der Abschnitt „ebilanz“/);
});

test("Holding: Widerspruch beim Zweck zeigt beide Wege", () => {
  const { stdout } = cli("holding", geaendert((d) => { (d["zweck"] ?? {})["lautVertrag"] = "auch-anderes"; }));
  assert.match(stdout, /Nicht eindeutig[\s\S]*Widerspruch[\s\S]*Weg „offenlegen“[\s\S]*Weg „hinterlegen“[\s\S]*Ordnungsgeld/);
});

test("Holding: Umsatzsteuer für Auslandsrechnungen, offene Einlage und Steuern für Vorjahre im Text", () => {
  const datei = geaendert((d: any) => {
    Object.assign(d.umsatzsteuer, { ustIdNr: true, auslandsrechnungen: true });
    Object.assign(d.beteiligungen[1], { ausstehendeEinlage: "3000,00", davonEingefordert: "1000,00" });
    for (const v of d.vorgaenge) if (v.art === "kosten") v.anbieter = "inland";
    d.vorgaenge.push(
      { art: "kosten", datum: "2026-05-04", text: "Datenraum", kategorie: "software", betrag: "100,00", zahlungsdatum: "2026-05-04", anbieter: "eu",
        ausland: { leistung: "digital", leistungsdatum: "2026-05-31", steuersatz: 19, rechnungssteuer: "keine" } },
      { art: "kosten", datum: "2026-05-05", text: "Paket der Bank", kategorie: "kontofuehrung", betrag: "10,00", zahlungsdatum: "2026-05-05", anbieter: "eu",
        ausland: { leistung: "unklar", leistungsdatum: "2026-05-31", steuersatz: 19, rechnungssteuer: "keine" } },
      { art: "steuerzahlung", datum: "2026-05-06", text: "Bescheid 2025", steuer: "gewerbesteuer", fuerJahr: 2025, betrag: "70,00", erledigt: true },
    );
    d.jahresende.bank = "94399,50";
  });
  const { status, stdout } = cli("holding", datei);
  assert.equal(status, 0, stdout);
  assert.match(stdout, /Datenraum, 100,00 €: Umsatzsteuer geschuldet 19,00 €/);
  assert.match(stdout, /Paket der Bank, 10,00 €: offen, höchstens 1,90 €/);
  assert.match(stdout, /2\. Quartal 2026, bis 10\.07\.2026: Kennzahl 46 \(Zeile 30\) 100, Kennzahl 47 \(Zeile 30\) 19,00, Kennzahl 83/);
  assert.match(stdout, /Offene Einlage bei Blitzkran GmbH: 3\.000,00 €, davon eingefordert und als Schuld gebucht 1\.000,00 €/);
  assert.match(stdout, /Gewerbesteuer für Vorjahre +70,00 €/);
  assert.match(stdout, /Vorläufiges Ergebnis/);
  // Solange die Rechnung offen ist, gibt es keine Datei zum Abgeben.
  for (const was of ["--ebilanz", "--saldenliste"]) {
    const gesperrt = cli("holding", datei, was, ...OHNE_AUSZUG);
    assert.equal(gesperrt.status, 1, was);
    assert.match(`${gesperrt.stdout}${gesperrt.stderr}`, /erst, wenn nichts mehr offen ist[^]*Vorläufiges Ergebnis[^]*Paket der Bank/);
  }
});

test("Holding: Abbruch mit Code 1, falscher Aufruf mit Code 2", () => {
  const krise = cli("holding", geaendert((d) => { (d["ausschluss"] ?? {})["zahlungsprobleme"] = true; }), "--json");
  assert.equal(krise.status, 1);
  assert.match(JSON.parse(krise.stdout).fehler.join(), /sofort rechtlich beraten/);
  for (const args of [["holding", beispiel, "--json", "--saldenliste"], ["euer", beispiel, "--saldenliste"], ["euer", beispiel, "--ebilanz"], ["holding", beispiel, "--ebilanz", "--saldenliste"], ["holding", beispiel, "--zeitraum", "2026-Q1"], ["holding"]]) {
    assert.equal(cli(...args).status, 2, args.join(" "));
  }
});

test("Holding mit Depot: Text, Saldenliste, E-Bilanz mit Überleitung", () => {
  const depot = join(wurzel, "beispiel/holding-depot-2026.json");
  const { status, stdout } = cli("holding", depot);
  assert.equal(status, 0);
  assert.match(stdout, /Jahresüberschuss: 4\.753,03 €/);
  assert.match(stdout, /Bitcoin \(Umlauf\) +0,4 +32\.746,67 € +30\.000,00 € +30\.000,00 € +32\.746,67 €/);
  // 9.546,67 + 1.475,20 − 3.761,67 − 24 − 45
  assert.match(stdout, /\nZusammen +9\.546,67 € +1\.475,20 € +-3\.761,67 € +-24,00 € +-45,00 € +7\.191,20 €\n/);
  assert.match(stdout, /558,83 €, zugeflossen am 02\.01\.2026/);
  assert.match(stdout, /US: einbehalten 45,00 €, anrechenbar 45,00 €, angerechnet 44,99 €/);
  assert.match(stdout, /Halbe Teilfreistellung der Fonds +1\.792,52 €/);
  assert.match(stdout, /In die E-Bilanz gehören davon nur andere Werte und Vorabpauschalen/);
  assert.match(cli("holding", depot, "--saldenliste", ...OHNE_AUSZUG).stdout, /\n1730;30000,00;Kryptowerte im Umlaufvermögen\n/);
  const ebilanz = cli("holding", depot, "--ebilanz", ...OHNE_AUSZUG);
  assert.equal(ebilanz.status, 0);
  assert.match(ebilanz.stdout, /<de-gaap-ci:hbst\.transfer>/);
  assert.match(ebilanz.stderr, /nicht mit ERiC geprüft/);
  assert.match(ebilanz.stderr, /Offen: .*Konto 4240/);
});
