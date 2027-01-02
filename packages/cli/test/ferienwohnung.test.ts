import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "beispiel", name);
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });

test("Ferienwohnung: Überschuss, Aufteilung und Anlage V-FeWo", () => {
  const { status, stdout, stderr } = cli("anlage-v", beispiel("ferienwohnung-2025.json"));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /3\.531,30 €/);
  assert.match(stdout, /75,00 %/);
  assert.match(stdout, /Dazu zur Ferienwohnung eintragen/);
  assert.match(stdout, /50 \/ 150 \/ 165/);
});

test("Gewerbe: Abbruch ohne Zahlen", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-ferienwohnung-"));
  try {
    const d = JSON.parse(readFileSync(beispiel("ferienwohnung-2025.json"), "utf8"));
    d.ferienwohnung.einordnung.verpflegung = "ja";
    const datei = join(ordner, "f.json");
    writeFileSync(datei, JSON.stringify(d));
    const { status, stdout, stderr } = cli("anlage-v", datei);
    assert.equal(status, 1);
    assert.match(stdout + stderr, /spricht für ein Gewerbe/);
    assert.doesNotMatch(stdout, /Überschuss:/);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("Einkommensteuer übernimmt die Ferienwohnung in vollen Euro", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-ferienwohnung-"));
  try {
    const e = JSON.parse(readFileSync(beispiel("maklerin-einkommensteuer-2025.json"), "utf8"));
    const wohnung = JSON.parse(readFileSync(beispiel("ferienwohnung-2025.json"), "utf8")).objekt;
    e.personen[0].anlagen.vermietung = [wohnung];
    const datei = join(ordner, "e.json");
    writeFileSync(datei, JSON.stringify(e));
    const { status, stdout, stderr } = cli("est", datei, "--anlage", beispiel("maklerin-2025.json"), "--anlage", beispiel("ferienwohnung-2025.json"), "--json");
    assert.equal(status, 0, stderr);
    // 3.531,30 in vollen Euro, wie bei jeder Anlage V
    assert.equal(JSON.parse(stdout).personen[0].vermietungCent, 353100);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});

test("Umsatzsteuer: Portalgebühr und Verweis statt EÜR", () => {
  assert.match(cli("ustva", beispiel("ferienwohnung-buchungen-2025.json"), "--zeitraum", "2025-Q3").stdout, /262,20 €/);
  assert.match(cli("ustva", beispiel("ferienwohnung-buchungen-2026.json"), "--zeitraum", "2026-Q3").stdout, /110,65 €/);
  const euer = cli("euer", beispiel("ferienwohnung-buchungen-2025.json"));
  assert.equal(euer.status, 1);
  assert.match(euer.stdout + euer.stderr, /keine EÜR/);
});

test("Gästezimmer in der gemieteten Wohnung neben dem Betrieb: eine Voranmeldung, zwei Dateien für die Einkommensteuer", () => {
  const ordner = mkdtempSync(join(tmpdir(), "steuern-ferienwohnung-"));
  try {
    const json = (...args: string[]) => {
      const { status, stdout, stderr } = cli(...args, "--json");
      assert.equal(status, 0, stdout + stderr);
      return JSON.parse(stdout);
    };
    // Die Buchungen w1 bis w4 des Beispiels sind hier die Gäste und Kosten des Zimmers.
    const betrieb = beispiel("betrieb-ferienwohnung-2026.json");
    const teil: string = json("ustva", betrieb, "--zeitraum", "2026-Q3").bereiche.eintrag;
    assert.equal(teil, "75,65");
    const z = JSON.parse(readFileSync(beispiel("zimmer-untermiete-2025.json"), "utf8").replaceAll("2025", "2026"));
    const frei = { angehoerige: false, gemeinsamVermietet: false, anderes: false, geaendert: false, arbeitszimmer: false };
    Object.assign(z, {
      wohnflaeche: { gesamt: "80,00", vermietet: "20,00" },
      zimmer: { wohnung: "gemietet", von: "2026-01-01", bis: "2026-12-31", gemeinsameFlaeche: "0,00", belegung: [{ tage: 7, mieter: 1, bewohner: 1 }], voruebergehend: false, ausschluss: frei },
      ferienwohnung: {
        einordnung: { verpflegung: "nein", service: "nein", rezeption: "nein", wohnanlage: "nein", betrieb: "nein" },
        ausschluss: { auchLangfristig: false, verbilligt: false, vorsteuerGebaeude: false, wechsel: false, moebelGebraucht: false, moebelAbgang: false },
        umsatzsteuer: "regelbesteuert", nutzung: { selbstnutzung: "keine", vermietet: 7, selbst: 0, leer: 358 }, gewinnabsicht: "positiv",
        auslastung: [], nachweise: { vermittlerSchliesstAus: false, inDerNaehe: false, andereFerienwohnung: false }, moebel: [],
      },
      einnahmen: [{ text: "Gäste", art: "miete", betrag: "1190,00", umsatzsteuer: "94,67", datum: "2026-07-11" }],
      ausgaben: [
        { text: "Portal", art: "sonstige", betrag: "200,00", vorsteuer: "0,00", datum: "2026-07-11", zuordnung: "mieter" },
        { text: "Endreinigung", art: "sonstige", betrag: "119,00", vorsteuer: "19,00", datum: "2026-07-22", zuordnung: "mieter" },
        { text: "Spülmaschine", art: "sonstige", betrag: "59,50", vorsteuer: "9,50", datum: "2026-11-06", zuordnung: "mieter" },
        { text: "Voranmeldung 3. Quartal, Teil der Vermietung", art: "umsatzsteuer-gezahlt", betrag: teil, datum: "2026-10-09" },
        { text: "Miete", art: "wohnungsmiete", betrag: "100,00", vorsteuer: "0,00", vonMonat: 1, bisMonat: 12, zuordnung: "wohnung" },
      ],
    });
    const zimmer = join(ordner, "zimmer.json");
    writeFileSync(zimmer, JSON.stringify(z));
    // 1.190 − 200 − 119 − 59,50 − 75,65 − 1.200 × 20 / 80 = 435,85
    const a = json("anlage-v", zimmer);
    assert.deepEqual([a.ueberschussCent, a.zimmer.untervermietung.formular], [43585, "Anlage V-Sonstige"]);
    assert.match(a.hinweise.join("\n"), /oder aus der deines Betriebs/);
    const csv = join(ordner, "z.csv");
    assert.equal(cli("anlage-v", zimmer, "--tabelle", csv).status, 0);
    assert.match(readFileSync(join(ordner, "z-zeilen.csv"), "utf8"), /"offen";;"Für die Anlage V-Sonstige";435,85;/);
    // Im Gewinn des Betriebs steht davon nichts.
    assert.equal(json("euer", betrieb).gewinnCent, 450000);
  } finally {
    rmSync(ordner, { recursive: true });
  }
});
