import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = join(wurzel, "beispiel/anteilstausch-2026.json");

function cli(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
  return { status, stdout, stderr };
}

interface Datei { einbringung: Record<string, unknown>; schritte: unknown[]; ausschluss: Record<string, boolean> }

function geaendert(aendern: (daten: Datei) => void): string {
  const daten = JSON.parse(readFileSync(beispiel, "utf8"));
  aendern(daten);
  const datei = join(mkdtempSync(join(tmpdir(), "steuern-")), "tausch.json");
  writeFileSync(datei, JSON.stringify(daten));
  return datei;
}

/** Der Befehl kennt nur den echten Tag. Hier steht deshalb nur, was an jedem Tag gleich bleibt. */
const versaeumt = () => geaendert((d) => {
  Object.assign(d.einbringung, { vertrag: "2022-02-01", uebergang: "2022-03-01", antragGestellt: "2022-06-10" });
  d.schritte = [];
});

test("Anteilstausch: Text und JSON nennen Sperrfrist, Fristen und Rechnung", () => {
  const { status, stdout } = cli("anteilstausch", beispiel);
  assert.equal(status, 0);
  assert.match(stdout, /Sperrfrist: 03\.03\.2026 bis 02\.03\.2033/);
  assert.match(stdout, /02\.03\.2031 +03\.06\.2031/);
  assert.match(stdout, /4 +03\.03\.2029 +02\.03\.2030 +4\/7 +400\.000,00 € +240\.000,00 €/);
  assert.match(stdout, /SCHÄDLICH: Die Holding verkauft Anteile[\s\S]*80\.000,00 €[\s\S]*48\.000,00 €/);
  assert.match(stdout, /Nicht unterstützt\. Trifft etwas davon zu, stimmt dieses Ergebnis nicht:\n- /);
  assert.match(stdout, /sendet nichts/);
  const a = JSON.parse(cli("anteilstausch", beispiel, "--json").stdout);
  assert.equal(a.sperrfrist.ende, "2033-03-02");
  assert.deepEqual(a.nachweise.map((n: { frist: string }) => n.frist), ["2027-05-31", "2028-05-31", "2029-05-31", "2030-05-31", "2031-06-03", "2032-05-31", "2033-05-31"]);
  assert.deepEqual(a.schritte.map((s: { urteil: string }) => s.urteil), ["unschaedlich", "schaedlich", "vorher-klaeren"]);
  assert.equal(a.schritte[1].gewinn.gewinnCent, 8000000);
  assert.ok(a.programm.version);
});

test("Anteilstausch: Fehlender Nachweis steht als Warnung da, mit Folge und Ausweg", () => {
  const { stdout } = cli("anteilstausch", versaeumt());
  assert.match(stdout, /ACHTUNG: Der Nachweis zum 01\.03\.2023 fehlt nach deinen Angaben\. Frist war der 31\.05\.2023\./);
  assert.match(stdout, /Der Nachweis zum 01\.03\.2024 fehlt nach deinen Angaben\. Frist war der 31\.05\.2024\./);
  assert.match(stdout, /gelten als am 02\.03\.2022 veräußert[\s\S]*700\.000,00 €[\s\S]*Das ist noch möglich:\n- Alle fehlenden Nachweise sofort nachreichen, mit allen Belegen: 01\.03\.2023, 01\.03\.2024/);
});

test("Anteilstausch: Verspäteter Nachweis mit Spanne, zu hohe Gegenleistung mit Zwischenwert", () => {
  const spaet = cli("anteilstausch", geaendert((d) => {
    Object.assign(d.einbringung, { vertrag: "2022-02-01", uebergang: "2022-03-01", antragGestellt: "2022-06-10" });
    // Frist zum ersten Stichtag: 31.05.2023. Der zweite Nachweis fehlt.
    Object.assign(d, { schritte: [], nachweise: [{ stichtag: "2023-03-01", eingegangen: "2023-06-01", beleg: null }] });
  })).stdout;
  assert.match(spaet, /ACHTUNG: Zu spät angekommen: Nachweis zum 01\.03\.2023\.[\s\S]*Spanne: Einbringungsgewinn II 600\.000,00 € bis 700\.000,00 €, davon steuerpflichtig 360\.000,00 € bis 420\.000,00 €/);
  // Buchwert 17.500, daneben 60.000: Ansatz 60.000, sofort 42.500 oder nach Kosten 40.000. Rest 720.000 − 2.500 − 60.000 = 657.500
  const zuViel = cli("anteilstausch", geaendert((d) => { d.einbringung["sonstigeGegenleistung"] = "60000,00"; d.schritte = []; })).stdout;
  assert.match(zuViel, /nur ZUM TEIL möglich[\s\S]*Sofort zu versteuernder Gewinn, Kosten abgezogen +40\.000,00 €[\s\S]*rückwirkend auf 42\.500,00 €, davon steuerpflichtig 25\.500,00 €[\s\S]*Sperrfrist: 03\.03\.2026[\s\S]*= 657\.500,00 €/);
});

test("Anteilstausch: Vorlage für den Brief, ohne Senden", () => {
  const { status, stdout } = cli("anteilstausch", versaeumt(), "--schreiben");
  assert.equal(status, 0);
  assert.match(stdout, /Nachweis nach § 22 Abs\. 3 UmwStG zu den Stichtagen 01\.03\.2023, 01\.03\.2024/);
  assert.match(stdout, /Schick die fehlenden Nachweise jetzt/);
  assert.match(stdout, /Stand 01\.03\.2023, 01\.03\.2024/);
  assert.match(stdout, /Bestätigung der Sandkorn Holding GmbH/);
  assert.match(stdout, /Sonstige Nachricht an das Finanzamt/);
  assert.match(stdout, /sendet nichts/);
});

test("Anteilstausch: Abbruch mit Grund und falscher Aufruf", () => {
  const ausland = cli("anteilstausch", geaendert((d) => { d.ausschluss["ausland"] = true; }));
  assert.equal(ausland.status, 1);
  assert.match(ausland.stderr, /Nicht unterstützt: Gründer, Holding oder GmbH saß bei der Einbringung im Ausland/);
  assert.equal(ausland.stdout, "");
  for (const args of [["anteilstausch"], ["anteilstausch", beispiel, "--json", "--schreiben"], ["anteilstausch", beispiel, "--saldenliste"], ["holding", beispiel, "--schreiben"], ["anteilstausch", beispiel, "--zeitraum", "2026-Q1"]]) {
    assert.equal(cli(...args).status, 2, args.join(" "));
  }
});

test("Anteilstausch: Zu früher Nachweis und mehrere Ereignisse zusammen", () => {
  const { stdout } = cli("anteilstausch", geaendert((d) => {
    Object.assign(d.einbringung, { vertrag: "2022-02-01", uebergang: "2022-03-01", antragGestellt: "2022-06-10" });
    Object.assign(d, { schritte: [{ art: "verkauf-gesellschaft", am: "2022-10-01", nennbetrag: "4375,00" }], nachweise: [{ stichtag: "2023-03-01", eingegangen: "2023-02-01", beleg: null }] });
  }));
  assert.match(stdout, /Der Nachweis zum 01\.03\.2023 zählt nicht, weil er zu früh kam\./);
  assert.match(stdout, /Alles bisher Passierte zusammen: Einbringungsgewinn II 700\.000,00 €, davon steuerpflichtig 420\.000,00 €/);
});

test("Anteilstausch: Die Summe sagt, dass verkaufte Bezugsrechte fehlen", () => {
  const { stdout } = cli("anteilstausch", geaendert((d) => {
    Object.assign(d.einbringung, { vertrag: "2022-02-01", uebergang: "2022-03-01", antragGestellt: "2022-06-10" });
    const verkauf = (am: string) => ({ art: "verkauf-gesellschaft", am, nennbetrag: "1750,00" });
    d.schritte = [{ art: "kapitalerhoehung", am: "2022-09-01", neueZahlenVollenWert: "ja", holdingVerkauftRechteOderAnteile: "ja" }, verkauf("2022-10-01"), verkauf("2022-11-01")];
  }));
  assert.match(stdout, /SCHÄDLICH: Die GmbH nimmt neue Investoren auf[\s\S]*Alles bisher Passierte zusammen: .*Unklare Schritte und verkaufte Bezugsrechte sind nicht enthalten\./);
});
