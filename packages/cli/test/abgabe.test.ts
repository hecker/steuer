import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string) => join(wurzel, "beispiel", name);

function cli(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
  return { status, stdout, stderr };
}

/** Eigene Kopie des Beispiels, jeder Test darf sie ändern */
function ordner() {
  const o = mkdtempSync(join(tmpdir(), "steuern-abgabe-"));
  cpSync(join(wurzel, "packages/cli/beispiel/abgabe"), o, { recursive: true });
  const [buchungen, fragen] = [join(o, "buchungen-2026.json"), join(o, "offene-punkte-2026.md")];
  return { o, buchungen, fragen, konto: ["--auszug", join(o, "auszug-2026-q1.xml"), "--kontoangaben", join(o, "konto-2026.json")], aendere: (datei: string, alt: RegExp, neu: string) => {
    const text = readFileSync(datei, "utf8");
    assert.match(text, alt);
    writeFileSync(datei, text.replace(alt, neu));
  } };
}
const OHNE = ["--ohne-auszug", "Konto von Hand verglichen"];

test("Beispiel: 1. Quartal Ja mit Rückgabewert 0, 2. Quartal Nein mit 3", () => {
  const { buchungen, konto } = ordner();
  const q1 = cli("abgabe", buchungen, "--zeitraum", "2026-Q1", ...konto);
  assert.equal(q1.status, 0, q1.stderr);
  assert.match(q1.stdout, /JA: In den geprüften Dateien ist nichts mehr offen\.\nDas heißt nicht, dass alles stimmt/);
  assert.match(q1.stdout, /Erst für spätere Zeiträume offen[^]*Buchung „a02“[^]*Bahnfahrt/);
  assert.doesNotMatch(q1.stdout, /Was das Gesetz sagt/);
  const q2 = cli("abgabe", buchungen, "--zeitraum", "2026-Q2", ...OHNE);
  assert.equal(q2.status, 3);
  assert.match(q2.stdout, /Was das Gesetz sagt/);
  assert.match(q2.stdout, /NEIN, noch nicht abgeben: 2 Punkte sind offen\.[^]*Geschätzt, der Beleg fehlt noch:\n- Buchung „a02“: netto 200,00, steuer 38,00\. Grund: [^]*Offene Fragen:\n- 2026-Q2: Bahnfahrt/);
  assert.match(q2.stdout, /Kein Kontoauszug geprüft\. Grund: Konto von Hand verglichen/);
  const json = cli("abgabe", buchungen, "--zeitraum", "2026-Q2", "--json");
  assert.equal(json.status, 3);
  const a = JSON.parse(json.stdout);
  assert.deepEqual([a.bereit, a.offen.map((p: { art: string }) => p.art)], [false, ["schaetzung", "frage", "konto"]]);
});

test("Fertig geklärt: Aus Nein wird Ja", () => {
  const { buchungen, fragen, aendere } = ordner();
  aendere(buchungen, /,\s*"schaetzungen": \[[^]*?\]\s*\}\s*\]/, "}]");
  aendere(fragen, /- \[ \]/, "- [x]");
  const { status, stdout } = cli("abgabe", buchungen, "--zeitraum", "2026-Q2", ...OHNE);
  assert.equal(status, 0, stdout);
});

test("Schätzung: Die Ausgabe rechnet vorläufig weiter und sagt es oben und in den Daten", () => {
  const { buchungen } = ordner();
  // Von Hand: 500,00 × 19 % = 95,00. Geschätzte Vorsteuer 38,00. Bleibt 57,00.
  const q2 = cli("ustva", buchungen, "--zeitraum", "2026-Q2");
  assert.equal(q2.status, 0);
  assert.match(q2.stdout, /^VORLÄUFIG, NICHT ABGEBEN: 1 Angabe ist geschätzt\.\n- Buchung „a02“ in buchungen-2026\.json: netto 200,00/);
  assert.match(q2.stdout, /Vorauszahlung von 57,00 €/);
  const json = JSON.parse(cli("ustva", buchungen, "--zeitraum", "2026-Q2", "--json").stdout);
  assert.deepEqual([json.vorlaeufig, json.schaetzungen.length, json.schaetzungen[0].datei], [true, 1, "buchungen-2026.json"]);
  // Von Hand: 800,00 × 19 % = 152,00 minus 11,40 = 140,60. Die Schätzung liegt später.
  const q1 = cli("ustva", buchungen, "--zeitraum", "2026-Q1");
  assert.match(q1.stdout, /^Geschätzt erst nach dem 31\.03\.2026, für diese Meldung ohne Folgen/);
  assert.match(q1.stdout, /Vorauszahlung von 140,60 €/);
  assert.equal(JSON.parse(cli("ustva", buchungen, "--zeitraum", "2026-Q1", "--json").stdout).vorlaeufig, false);
  for (const befehl of ["pruefen", "euer"]) assert.match(cli(befehl, buchungen).stdout, /^VORLÄUFIG, NICHT ABGEBEN/, befehl);
});

test("Ohne Schätzung bleibt jede Ausgabe wie vorher", () => {
  const json = JSON.parse(cli("euer", beispiel("atelier-2025.json"), "--json").stdout);
  assert.ok(!("vorlaeufig" in json) && !("schaetzungen" in json));
  assert.doesNotMatch(cli("euer", beispiel("atelier-2025.json")).stdout, /VORLÄUFIG/);
});

test("Die Datei für „Mein ELSTER“ gibt es erst, wenn nichts offen ist", () => {
  const { buchungen, konto } = ordner();
  const q1 = cli("ustva", buchungen, "--zeitraum", "2026-Q1", "--xml", ...konto);
  assert.equal(q1.status, 0, q1.stderr);
  // Auf stdout steht nur die Datei, auch wenn es spätere Schätzungen gibt.
  assert.match(q1.stdout, /^<\?xml [^]*<Kz83>140\.60<\/Kz83>[^]*<\/Anmeldungssteuern>\n$/);
  assert.match(q1.stderr, /Prüfung vor der Abgabe: nichts offen\./);
  const q2 = cli("ustva", buchungen, "--zeitraum", "2026-Q2", "--xml", ...OHNE);
  assert.deepEqual([q2.status, q2.stdout], [1, ""]);
  assert.match(q2.stderr, /erst, wenn nichts mehr offen ist[^]*Buchung „a02“[^]*Bahnfahrt/);
  const ohneKonto = cli("ustva", buchungen, "--zeitraum", "2026-Q1", "--xml");
  assert.deepEqual([ohneKonto.status, ohneKonto.stdout], [1, ""]);
  assert.match(ohneKonto.stderr, /Geschäftskonto ist nicht geprüft/);
});

test("Jede Datei zum Abgeben ist gesperrt, solange eine Frage offen ist", () => {
  const o = mkdtempSync(join(tmpdir(), "steuern-sperre-"));
  cpSync(join(wurzel, "beispiel"), o, { recursive: true });
  const d = (name: string) => join(o, name);
  const offenlegung = (ziel: string) => {
    const roh = JSON.parse(readFileSync(d("offenlegung-gmbh-2026.json"), "utf8"));
    writeFileSync(d(ziel), JSON.stringify({ ...roh, festgestelltAm: "2027-01-01", unterzeichnetAm: "2027-01-01" }));
    return d(ziel);
  };
  const faelle = [
    ["zm", d("eu-kunden-2026.json"), "--zeitraum", "2026-Q1", "--csv"],
    ["holding", d("holding-2026.json"), "--ebilanz"], ["holding", d("holding-2026.json"), "--saldenliste"],
    ["gmbh", d("gmbh-2026.json"), "--angaben", d("gmbh-abschluss-2026.json"), "--ebilanz"], ["gmbh", d("gmbh-2026.json"), "--angaben", d("gmbh-abschluss-2026.json"), "--saldenliste"],
    ["ustva", d("atelier-2026.json"), "--zeitraum", "2026-Q1", "--xml"],
  ];
  for (const f of faelle) assert.equal(cli(...f, ...OHNE).status, 0, f.join(" "));
  writeFileSync(d("offene-punkte.md"), "- [ ] Wofür war die Zahlung?\n");
  for (const f of [...faelle, ["offenlegung", offenlegung("o.json"), "--anlage", d("gmbh-2026.json"), "--anlage", d("gmbh-abschluss-2026.json"), "--rtf"]]) {
    const { status, stdout, stderr } = cli(...f, ...OHNE);
    assert.deepEqual([status, stdout], [1, ""], f.join(" "));
    assert.match(stderr, /Wofür war die Zahlung\?/, f.join(" "));
  }
});

test("Anlage aus einem anderen Ordner: Fragen aus beiden Ordnern zählen, auch bei gleichem Dateinamen", () => {
  const [a, b] = [mkdtempSync(join(tmpdir(), "steuern-a-")), mkdtempSync(join(tmpdir(), "steuern-b-"))];
  cpSync(beispiel("maklerin-2025.json"), join(a, "maklerin-2025.json"));
  cpSync(beispiel("gewerbesteuer-2025.json"), join(b, "gewerbesteuer-2025.json"));
  writeFileSync(join(a, "offene-punkte-2025.md"), "- [ ] Frage eins?\n");
  writeFileSync(join(b, "offene-punkte-2025.md"), "- [ ] Frage zwei?\n");
  const { status, stdout } = cli("abgabe", join(a, "maklerin-2025.json"), "--anlage", join(b, "gewerbesteuer-2025.json"), ...OHNE);
  assert.equal(status, 3);
  assert.match(stdout, /Frage eins\?[^]*Frage zwei\?/);
});

test("Kaputte Schätzung: Abbruch mit 1, auch bei der Prüfung. Falscher Aufruf: 2", () => {
  const { buchungen, aendere } = ordner();
  aendere(buchungen, /"grund": "[^"]*"/, '"grund": ""');
  for (const args of [["abgabe", buchungen], ["ustva", buchungen, "--zeitraum", "2026-Q2"]]) {
    const { status, stderr } = cli(...args);
    assert.equal(status, 1);
    assert.match(stderr, /Das Feld „grund“ fehlt oder ist leer/);
  }
  const a = beispiel("atelier-2025.json");
  for (const args of [["abgabe"], ["abgabe", a, "--jahr", "26"], ["abgabe", a, "--ohne-auszug", " "], ["abgabe", a, "--auszug", a, ...OHNE], ["abgabe", a, "--kontoangaben", a], ["euer", a, ...OHNE], ["euer", a, "--auszug", a]]) assert.equal(cli(...args).status, 2, args.join(" "));
});

test("Angenommene Kilometer halten nur die letzte Voranmeldung und das Jahr auf", () => {
  const o = mkdtempSync(join(tmpdir(), "steuern-abgabe-"));
  const datei = join(o, "buchungen-2026.json");
  writeFileSync(datei, JSON.stringify({ format: "steuern-buchungen/1", jahr: 2026, firma: { name: "Atelier Beispiel", steuernummer: "9999012345678", rechtsform: "einzelunternehmen", umsatzsteuer: "ist", voranmeldung: "quartal" },
    fahrzeuge: [{ id: "auto", text: "Kleinwagen", zuordnung: "privat", kilometer: { gesamt: 12000, privat: 9000 }, wege: null }],
    buchungen: [{ id: "t", text: "Tanken", art: "ausgabe", kategorie: "fahrtkosten", fahrzeug: "auto", privatauto: "tanken", steuerfall: "inland-19", netto: "200,00", steuer: "38,00", rechnungsdatum: "2026-02-10", leistungsdatum: "2026-02-10", zahlungsdatum: "2026-02-10" }] }));
  writeFileSync(join(o, "offene-punkte-2026.md"), "- [ ] 2026-Q4: Echte Kilometer eintragen, angenommen sind 9.000 von 12.000 nach dem Vorjahr\n");
  const q1 = cli("abgabe", datei, "--zeitraum", "2026-Q1", ...OHNE);
  assert.equal(q1.status, 0, q1.stdout + q1.stderr);
  const xml = cli("ustva", datei, "--zeitraum", "2026-Q1", "--xml", ...OHNE);
  assert.equal(xml.status, 0, xml.stderr);
  assert.match(xml.stdout, /9[.,]50/);
  const q4 = cli("abgabe", datei, "--zeitraum", "2026-Q4", ...OHNE);
  assert.equal(q4.status, 3);
  assert.match(q4.stdout, /Echte Kilometer eintragen/);
});
