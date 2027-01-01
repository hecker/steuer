import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { leseFragen } from "@steuern/rechenkern";
import { ladeBestand } from "../src/daten.ts";
import { Lesefehler, MAX_BYTES, durchsuche, liesText, oeffneOrdner } from "@steuern/umgebung";
import { neuerOrdner } from "./hilfe.ts";

test("Findet Dateien, übergeht Verstecktes und symbolische Links", () => {
  const [o, fremd] = [neuerOrdner(), neuerOrdner()];
  writeFileSync(join(fremd, "geheim.json"), "{}");
  mkdirSync(join(o, "2026"));
  writeFileSync(join(o, "2026/a.json"), "{}");
  writeFileSync(join(o, ".versteckt.json"), "{}");
  symlinkSync(join(fremd, "geheim.json"), join(o, "link.json"));
  symlinkSync(fremd, join(o, "ordnerlink"));
  const inhalt = durchsuche(o);
  assert.deepEqual(inhalt.dateien, ["2026/a.json"]);
  assert.equal(inhalt.links, 2);
});

test("Liest nichts außerhalb des Ordners", () => {
  const [o, fremd] = [neuerOrdner(), neuerOrdner()];
  writeFileSync(join(fremd, "geheim.json"), "GEHEIM");
  symlinkSync(join(fremd, "geheim.json"), join(o, "link.json"));
  symlinkSync(fremd, join(o, "ordnerlink"));
  for (const pfad of ["../x", "../../etc/passwd", "/etc/passwd", "a/../../x", "./a", "a//b", "a\0b", "", "link.json", "ordnerlink/geheim.json"]) {
    assert.throws(() => liesText(o, pfad), Lesefehler, pfad);
  }
});

test("Ordner nach dem Durchsuchen gegen einen Link getauscht", () => {
  const [o, fremd] = [neuerOrdner(), neuerOrdner()];
  mkdirSync(join(o, "2026"));
  writeFileSync(join(o, "2026/a.json"), "eigen");
  writeFileSync(join(fremd, "a.json"), "GEHEIM");
  assert.equal(liesText(o, "2026/a.json").text, "eigen");
  renameSync(join(o, "2026"), join(o, "alt"));
  symlinkSync(fremd, join(o, "2026"));
  assert.throws(() => liesText(o, "2026/a.json"), /Links/);
});

test("Zu große Datei, falsche Kodierung, keine normale Datei", () => {
  const o = neuerOrdner();
  writeFileSync(join(o, "gross.json"), "");
  truncateSync(join(o, "gross.json"), MAX_BYTES + 1);
  assert.throws(() => liesText(o, "gross.json"), /zu groß/);
  writeFileSync(join(o, "latin.json"), Buffer.from([0x22, 0xe4, 0x22]));
  assert.throws(() => liesText(o, "latin.json"), /UTF-8/);
  if (process.platform === "win32") return; // Dort gibt es kein mkfifo.
  execFileSync("mkfifo", [join(o, "rohr.json")]);
  assert.deepEqual(durchsuche(o).dateien, ["gross.json", "latin.json"]);
  assert.throws(() => liesText(o, "rohr.json"));
});

test("Der gewählte Ordner darf selbst ein Link sein, eine Datei nicht", () => {
  const [o, anderer] = [neuerOrdner(), neuerOrdner()];
  symlinkSync(o, join(anderer, "steuern"));
  assert.equal(oeffneOrdner(join(anderer, "steuern")), o);
  writeFileSync(join(o, "datei"), "");
  assert.throws(() => oeffneOrdner(join(o, "datei")));
});

test("Offene Punkte: Erledigtes fällt weg, freier Text bleibt", () => {
  assert.deepEqual(leseFragen("# Titel\n\n- [ ] Erste\n  geht weiter\n- [x] fertig\n* Zweite\n1. Dritte\n\nNur Text\n"), ["Erste geht weiter", "Zweite", "Dritte", "Nur Text"]);
});

test("Belege: Umlaute in beiden Schreibweisen, fehlende Datei, freie Angabe", () => {
  const o = neuerOrdner();
  mkdirSync(join(o, "belege"));
  writeFileSync(join(o, "belege", "Büro.pdf".normalize("NFD")), "");
  const b = (id: string, beleg?: string) => ({ id, art: "ausgabe", text: id, kategorie: "uebrige", steuerfall: "ohne-umsatzsteuer", netto: "1,00", rechnungsdatum: "2026-01-05", leistungsdatum: "2026-01-05", zahlungsdatum: "2026-01-05", ...(beleg ? { beleg } : {}) });
  writeFileSync(join(o, "buchungen-2026.json"), JSON.stringify({
    format: "steuern-buchungen/1", jahr: 2026, firma: { name: "Test (erfunden)", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" },
    buchungen: [b("a", "Büro.pdf".normalize("NFC")), b("b", "belege/Büro.pdf"), b("c", "fehlt.pdf"), b("d", "Quittung vom 24.08.2026"), b("e"), b("f", "BÜRO.PDF"), b("g", join(o, "belege/Büro.pdf")), b("h", "Büro.pdf, belege/Büro.pdf")],
  }));
  const d = ladeBestand(o, "2026-10-05").dateien[0];
  assert.ok(d?.art === "betrieb");
  assert.deepEqual([...d.belege.values()].map((x) => x.stand), ["gefunden", "gefunden", "nicht-gefunden", "nur-text", "fehlt", "gefunden", "gefunden", "gefunden"]);
});
