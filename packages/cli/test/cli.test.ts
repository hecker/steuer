import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ermittleStand, fehlerhaftText, standText } from "@steuern/umgebung";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string) => join(wurzel, "beispiel", name);

function cli(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
  return { status, stdout, stderr };
}

/** Alle Werte von Hand aus beispiel/atelier-2025.json nachgerechnet, siehe beispiel/README.md. */
test("Beispielfirma 2025: vier Voranmeldungen", () => {
  const erwartet = { "2025-Q1": "114,50", "2025-Q2": "906,11", "2025-Q3": "66,50", "2025-Q4": "1274,90" };
  for (const [zeitraum, betrag] of Object.entries(erwartet)) {
    const { status, stdout } = cli("ustva", beispiel("atelier-2025.json"), "--zeitraum", zeitraum, "--json");
    assert.equal(status, 0);
    const v = JSON.parse(stdout);
    assert.equal(v.positionen.at(-1).kennzahl, "83");
    assert.equal(v.positionen.at(-1).eingabe, betrag, zeitraum);
  }
});

test("Voranmeldung als XML: Datei auf stdout, Hinweise auf stderr", () => {
  const ok = cli("ustva", beispiel("atelier-2026.json"), "--zeitraum", "2026-Q1", "--xml", "--ohne-auszug", "Konto von Hand verglichen");
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^<\?xml [^]*<Zeitraum>41<[^]*<\/Anmeldungssteuern>\n$/);
  assert.match(ok.stderr, /nicht versendet/);
  assert.equal(cli("euer", beispiel("atelier-2026.json"), "--xml").status, 2);
  assert.equal(cli("ustva", beispiel("atelier-2026.json"), "--zeitraum", "2026-Q1", "--xml", "--json").status, 2);
});

test("Beispielfirma 2025: EÜR", () => {
  const { status, stdout } = cli("euer", beispiel("atelier-2025.json"), "--json");
  assert.equal(status, 0);
  const e = JSON.parse(stdout);
  assert.equal(e.summeEinnahmen.eingabe, "26134,65");
  assert.equal(e.summeAusgaben.eingabe, "11155,31");
  assert.equal(e.gewinnCent, 1497934);
  assert.match(cli("euer", beispiel("atelier-2025.json")).stdout, /Gewinn: 14\.979,34 €/);
});

test("Beispiele 2026 und Kleinunternehmer", () => {
  assert.match(cli("ustva", beispiel("atelier-2026.json"), "--zeitraum", "2026-Q1").stdout, /Vorauszahlung von 672,60 €[\s\S]*10\.04\.2026/);
  assert.match(cli("ustva", beispiel("kleinunternehmer-2026.json"), "--zeitraum", "2026-Q1").stdout, /Auch Kleinunternehmer[\s\S]*28,50/);
  // 2700 + 480 − 238 − 150 − 28,50 = 2763,50
  assert.match(cli("euer", beispiel("kleinunternehmer-2026.json")).stdout, /Gewinn: 2\.763,50 €/);
  assert.equal(cli("pruefen", beispiel("kleinunternehmer-2026.json")).status, 0);
});

/** Von Hand nachgerechnet in beispiel/README.md. */
test("Beispiel 2027: Fristen, Sondervorauszahlung und Voranmeldung", () => {
  const datei = beispiel("monatlich-2027.json");
  assert.match(cli("fristen", datei).stdout, /Meldung jeden Monat[\s\S]*Februar 2027 +10\.03\.2027 +12\.04\.2027 \(10\.04\.2027: Samstag\)/);
  assert.equal(JSON.parse(cli("fristen", datei, "--json").stdout).fristen.length, 12);
  assert.match(cli("sondervorauszahlung", datei).stdout, /10\.02\.2027[\s\S]*38 .*1\.300,00 € +1300/);
  assert.equal(JSON.parse(cli("sondervorauszahlung", datei, "--json").stdout).betragCent, 130_000);
  assert.match(cli("ustva", datei, "--zeitraum", "2027-01").stdout, /323,00 €[\s\S]*10\.03\.2027/);
});

test("Widerspruch beim Meldezeitraum: alle Befehle zeigen dieselbe Warnung", () => {
  const datei = join(mkdtempSync(join(tmpdir(), "steuern-")), "gruender.json");
  const firma = { name: "Test (erfunden)", rechtsform: "einzelunternehmen", umsatzsteuer: "ist", voranmeldung: "quartal", gruendung: "2026-10-12" };
  writeFileSync(datei, JSON.stringify({ format: "steuern-buchungen/1", jahr: 2027, firma, umsatzsteuerangaben: { nurSteuerfreieUmsaetze: false }, buchungen: [] }));
  const warnung = "Bitte klären: Beginn am 12.10.2026: 2027 meldest du jeden Monat, nicht je Quartal";
  const pruefen = cli("pruefen", datei).stdout;
  assert.match(pruefen, /^Gelesen, aber noch etwas zu klären: 0 Buchungen/);
  for (const text of [pruefen, cli("ustva", datei, "--zeitraum", "2027-Q1").stdout, cli("fristen", datei).stdout]) assert.ok(text.includes(warnung), text);
  assert.match(cli("sondervorauszahlung", datei).stderr, /2027 ist je Monat zu melden/);
  assert.match(cli("pruefen", beispiel("monatlich-2027.json")).stdout, /^In Ordnung/);
});

test("EÜR 2027 und fehlende Angaben brechen ab", () => {
  const euer = cli("euer", beispiel("monatlich-2027.json"));
  assert.deepEqual([euer.status, euer.stdout], [1, ""]);
  assert.match(euer.stderr, /EÜR: Das Steuerjahr 2027 wird nicht unterstützt/);
  const ohne = cli("fristen", beispiel("atelier-2026.json"));
  assert.deepEqual([ohne.status, ohne.stdout], [1, ""]);
  assert.match(ohne.stderr, /„gruendung“ fehlt/);
  assert.match(cli("sondervorauszahlung", beispiel("atelier-2026.json")).stderr, /Sondervorauszahlung: Das Steuerjahr 2026/);
});

test("Beispiel mit EU-Kunden: Zusammenfassende Meldung", () => {
  const datei = beispiel("eu-kunden-2026.json");
  assert.match(cli("zm", datei, "--zeitraum", "2026-Q1").stdout, /Frist: 27\.04\.2026[\s\S]*ATU12345678 .* 1 +2\.000,00 € +2000\n[\s\S]*21 +2\.650,00 € .*stimmt/);
  assert.match(cli("zm", datei, "--zeitraum", "2026-Q2").stdout, /April und Mai 2026\nFrist: 25\.06\.2026[\s\S]*55\.000,00 €[\s\S]*Juni 2026\nFrist: 27\.07\.2026[\s\S]*400,00 €/);
  assert.equal(JSON.parse(cli("zm", datei, "--zeitraum", "2026-Q2", "--json").stdout).meldungen.length, 2);
  assert.match(cli("ustva", datei, "--zeitraum", "2026-Q1").stdout, /11\.05\.2026[\s\S]*„pnpm steuern zm“/);
});

test("Zusammenfassende Meldung als CSV: Datei auf stdout, Hinweise auf stderr", () => {
  const datei = beispiel("eu-kunden-2026.json");
  const ok = cli("zm", datei, "--zeitraum", "2026-Q1", "--csv", "--ohne-auszug", "Konto von Hand verglichen");
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^#v3\.0\n[^]*\nATU12345678,2000,S\nFR12345678901,650,S$/);
  assert.match(ok.stderr, /^Meldung für 1\. Quartal 2026\.\n[^]*nicht versendet/m);
  assert.equal(cli("zm", datei, "--zeitraum", "2026-Q2", "--csv").status, 1);
  assert.equal(cli("ustva", datei, "--zeitraum", "2026-Q1", "--csv").status, 2);
  assert.equal(cli("zm", datei, "--zeitraum", "2026-Q1", "--csv", "--json").status, 2);
});

test("Fehler in der Datei: Abbruch mit Code 1 und ohne Ergebnis", () => {
  const datei = join(mkdtempSync(join(tmpdir(), "steuern-")), "kaputt.json");
  writeFileSync(datei, '{"format":"steuern-buchungen/1","jahr":2026,"firma":{},"buchungen":[]}');
  const text = cli("euer", datei);
  assert.equal(text.status, 1);
  assert.equal(text.stdout, "");
  assert.match(text.stderr, /Abgebrochen, kein Ergebnis/);
  const json = cli("euer", datei, "--json");
  assert.equal(json.status, 1);
  assert.ok(JSON.parse(json.stdout).fehler.length > 0);
  assert.equal(cli("euer", join(wurzel, "gibt-es-nicht.json")).status, 1);
});

/** Von Hand nachgerechnet in beispiel/README.md. */
test("Jahreserklärung 2026: Text und JSON nennen Soll, Rest und die vergessene Rechnung", () => {
  const datei = beispiel("jahreserklaerung-2026.json");
  const { status, stdout } = cli("ust-jahr", datei);
  assert.equal(status, 0);
  assert.match(stdout, /Erstattung von 37,62 €[\s\S]*Abgabe bis: 02\.08\.2027 \(31\.07\.2027: Samstag\)[\s\S]*24 +177[^\n]* 9502 +1\.805,38 €[\s\S]*124 +816[^\n]* 1\.387,38 €[\s\S]*126 +820[^\n]* -37,62 €/);
  assert.match(stdout, /2\. Quartal 2026: gemeldet 475,00 €[^\n]*38,00 € weniger[^\n]*„a05“[\s\S]*Runden 0,38 €, Abweichungen -38,00 €/);
  assert.match(stdout, /Nicht unterstützt\. Trifft etwas davon zu, stimmt dieses Ergebnis nicht:\n- /);
  const json = JSON.parse(cli("ust-jahr", datei, "--json").stdout);
  assert.deepEqual([json.art, json.jahressteuerCent, json.vorauszahlungssoll.summeCent, json.restCent], ["umsatzsteuer-jahreserklaerung", 138738, 142500, -3762]);
  assert.match(cli("ust-jahr", beispiel("kleinunternehmer-2026.json")).stderr, /„wechsel“ fehlt/);
  assert.match(cli("ust-jahr", beispiel("atelier-2025.json")).stderr, /Jahreserklärung: Das Steuerjahr 2025 wird nicht unterstützt/);
});

test("Ein „--“ vor dem Befehl stört nicht", () => {
  const { status, stdout } = cli("--", "ustva", beispiel("atelier-2025.json"), "--zeitraum", "2025-Q1");
  assert.equal(status, 0);
  assert.match(stdout, /114,50/);
});

test("Falscher Aufruf: Code 2", () => {
  for (const args of [["quatsch", "x"], ["ustva", beispiel("atelier-2025.json")], ["euer"], ["euer", "x", "--zeitraum", "2026-Q1"], ["euer", "--falsch"], ["fristen"], ["zm", beispiel("atelier-2025.json")], ["fristen", "x", "--zeitraum", "2027-01"], ["sondervorauszahlung", "x", "--saldenliste"], ["ust-jahr"], ["ust-jahr", "x", "--zeitraum", "2026-Q1"]]) {
    assert.equal(cli(...args).status, 2, args.join(" "));
  }
  assert.equal(cli("--hilfe").status, 0);
});

test("Jede Ausgabe nennt Version und Commit", () => {
  const stand = ermittleStand();
  const fuss = `${standText(stand)}\n${stand.fehlerhaft ? `ACHTUNG: ${fehlerhaftText(stand.fehlerhaft)}\n` : ""}`;
  const quartal = ["ustva", beispiel("atelier-2025.json"), "--zeitraum", "2025-Q1"];
  const euer = ["euer", beispiel("atelier-2025.json")];
  const holding = ["holding", beispiel("holding-2026.json")];
  const fristen = ["fristen", beispiel("monatlich-2027.json")];
  const voraus = ["sondervorauszahlung", beispiel("monatlich-2027.json")];
  const jahr = ["ust-jahr", beispiel("jahreserklaerung-2026.json")];
  const zm = ["zm", beispiel("eu-kunden-2026.json"), "--zeitraum", "2026-Q1"];
  const tausch = ["anteilstausch", beispiel("anteilstausch-2026.json")];
  for (const args of [["pruefen", beispiel("atelier-2025.json")], quartal, zm, euer, holding, fristen, voraus, jahr, tausch, ["umfang"], ["--hilfe"]]) assert.ok(cli(...args).stdout.endsWith(fuss), args.join(" "));
  for (const args of [quartal, zm, euer, holding, fristen, voraus, jahr, tausch, ["euer", "gibt-es-nicht.json"]]) assert.deepEqual(JSON.parse(cli(...args, "--json").stdout).programm, stand, args.join(" "));
  const liste = cli(...holding, "--saldenliste", "--ohne-auszug", "Konto von Hand verglichen");
  // Davor stehen die Hinweise zum Abschluss.
  assert.ok(liste.stderr.endsWith(fuss));
  assert.doesNotMatch(liste.stdout, /Version|Commit/);
  for (const args of [["euer", "gibt-es-nicht.json"], ["quatsch"]]) assert.ok(cli(...args).stderr.endsWith(fuss), args.join(" "));
});

test("Jedes Ergebnis nennt, was nicht unterstützt ist", () => {
  const TITEL = /Nicht unterstützt\. Trifft etwas davon zu, stimmt dieses Ergebnis nicht:\n- /;
  assert.match(cli("ustva", beispiel("atelier-2025.json"), "--zeitraum", "2025-Q1").stdout, TITEL);
  assert.match(cli("euer", beispiel("atelier-2025.json")).stdout, TITEL);
  assert.match(cli("holding", beispiel("holding-2026.json")).stdout, TITEL);
  for (const befehl of ["fristen", "sondervorauszahlung"]) assert.match(cli(befehl, beispiel("monatlich-2027.json")).stdout, TITEL);
  assert.match(cli("umfang").stdout, /Einfuhrumsatzsteuer[\s\S]*Häusliches Arbeitszimmer[\s\S]*Rangrücktritt[\s\S]*Organschaft oder[\s\S]*Gar nicht enthalten/);
  assert.equal(cli("umfang", "x").status, 2);
  const euerThema = cli("umfang", "--thema", "euer");
  assert.equal(euerThema.status, 0);
  assert.match(euerThema.stdout, /Häusliches Arbeitszimmer[\s\S]*Gar nicht enthalten/);
  assert.doesNotMatch(euerThema.stdout, /Rangrücktritt/);
  assert.match(cli("umfang", "--themen").stdout, /^euer: EÜR/m);
  for (const falsch of [["--json"], ["--thema", "euer", "--themen"], ["--jahr", "2026"]]) assert.equal(cli("umfang", ...falsch).status, 2, falsch.join(" "));
  assert.match(cli("umfang", "--thema", "gibt-es-nicht").stderr, /gibt es nicht\. Möglich: ustva/);
  assert.equal(cli("euer", beispiel("atelier-2025.json"), "--themen").status, 2);
});

test("„~“ im Pfad, auch wenn die Eingabeaufforderung es nicht ersetzt", () => {
  assert.ok(cli("euer", "~/gibt-es-nicht.json").stderr.includes(`„${join(homedir(), "gibt-es-nicht.json")}“`));
});

test("Befehle, Rechenkern und Versionsanzeige rufen nichts aus dem Netz ab", () => {
  for (const paket of ["cli", "rechenkern", "umgebung"]) {
    const ordner = join(wurzel, "packages", paket, "src");
    for (const datei of (readdirSync(ordner, { recursive: true }) as string[]).filter((d) => d.endsWith(".ts"))) {
      assert.doesNotMatch(readFileSync(join(ordner, datei), "utf8"), /\bfetch\(|"node:(https?|http2|net|tls|dgram|dns)"|ls-remote/, datei);
    }
  }
});

/** Von Hand gerechnet: 48.560 € geviertelt und abgerundet 12.100 €, 9 Monate ab April */
test("Auto im Betrieb: Beispiel mit Rechenweg, EÜR und Voranmeldung", () => {
  const { stdout } = cli("euer", beispiel("auto-2026.json"));
  assert.match(stdout, /Gewinn: 24\.475,53 €/);
  assert.match(stdout, /Auto „Elektro-Kombi“ \(gehört zum Betrieb\)[\s\S]*= 1\.089,00 €[\s\S]*= 490,05 €[\s\S]*= 513,00 €[\s\S]*= 663,48 €/);
  // 30.000 € + 3 × 388 € = 31.164 €, Steuer 5.921,16 €, Vorsteuer 6.840 €
  assert.match(cli("ustva", beispiel("auto-2026.json"), "--zeitraum", "2026-Q2").stdout, /Erstattung von 918,84 €/);
});
