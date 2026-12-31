import assert from "node:assert/strict";
import { test } from "node:test";
import { bundesweiteFeiertage, istTag, keinWerktag, monatsende, naechsterWerktag, ostersonntag, plusTage, tag } from "../src/gemeinsam/datum.ts";
import { alsEingabe, alsText, anteil, leseBetrag, prozent, volleEuro } from "../src/gemeinsam/geld.ts";
import { ladeWissen, unterstuetzteJahre, wissensdateien } from "../src/gemeinsam/wissen.ts";
import { KATEGORIEN } from "../src/index.ts";
import { abgabefrist } from "../src/umsatzsteuer/zeitraum.ts";
import { bricht } from "./hilfe.ts";

test("Beträge lesen: nur eindeutige Schreibweisen", () => {
  assert.equal(leseBetrag("1234,56"), 123456);
  assert.equal(leseBetrag("1234.56"), 123456);
  assert.equal(leseBetrag("-0,05"), -5);
  assert.ok(Object.is(leseBetrag("-0,00"), 0));
  for (const falsch of ["1.234,56", "1234", "1234,5", "1234,567", "", " 1,00", "1e3", "12 €"]) assert.equal(leseBetrag(falsch), null, falsch);
});

test("Beträge runden und schreiben", () => {
  assert.equal(prozent(50, 19), 10); // 9,5 Cent
  assert.equal(prozent(-50, 19), -10);
  assert.equal(anteil(100, 1, 3), 33);
  assert.equal(volleEuro(12399), 12300);
  assert.equal(volleEuro(-12399), -12300);
  assert.ok(Object.is(volleEuro(-99), 0));
  assert.equal(alsEingabe(-5), "-0,05");
  assert.equal(alsText(123456789), "1.234.567,89 €");
  assert.equal(alsText(-100000), "-1.000,00 €");
  bricht(() => anteil(0.5, 1, 2), /ganzen Zahlen/);
});

test("Kalender", () => {
  // Ostersonntage nach Kalender: 20.04.2025, 05.04.2026, 28.03.2027
  assert.deepEqual([2025, 2026, 2027].map(ostersonntag), ["2025-04-20", "2026-04-05", "2027-03-28"]);
  assert.equal(bundesweiteFeiertage(2026).get("2026-05-14"), "Christi Himmelfahrt");
  assert.equal(monatsende("2024-01-31", 1), "2024-02-29");
  assert.equal(keinWerktag("2026-01-10"), "Samstag");
  assert.equal(naechsterWerktag("2025-04-18"), "2025-04-22"); // Karfreitag bis Ostermontag
  assert.ok(istTag("2024-02-29"));
  for (const falsch of ["2026-02-29", "2026-13-01", "2026-1-1", "01.02.2026"]) assert.ok(!istTag(falsch), falsch);
});

test("Landesfeiertage treffen 2025 und 2026 keine Abgabefrist", () => {
  const fristen = new Set<string>();
  for (const jahr of unterstuetzteJahre("umsatzsteuer")) {
    for (let monat = 1; monat <= 12; monat++) {
      for (const dauer of [true, false]) fristen.add(abgabefrist(monatsende(tag(jahr, monat, 1)), dauer, ladeWissen("umsatzsteuer", jahr)).faellig);
    }
  }
  const landesfeiertage = [2025, 2026, 2027].flatMap((j) => [
    tag(j, 1, 6), tag(j, 3, 8), tag(j, 8, 8), tag(j, 8, 15), tag(j, 9, 20), tag(j, 10, 31), tag(j, 11, 1),
    plusTage(ostersonntag(j), 60), // Fronleichnam
    // Buß- und Bettag: Mittwoch vor dem 23. November
    [16, 17, 18, 19, 20, 21, 22].map((t) => tag(j, 11, t)).find((t) => new Date(`${t}T00:00:00Z`).getUTCDay() === 3) ?? "",
  ]).concat("2025-05-08"); // einmalig in Berlin
  assert.equal(fristen.size, 25);
  assert.deepEqual(landesfeiertage.filter((t) => fristen.has(t)), []);
});

test("Wissen: jeder Wert hat Quelle, Prüfdatum und Status", () => {
  assert.ok(wissensdateien.length >= 4);
  for (const datei of wissensdateien) {
    const ort = `${datei.jahr}/${datei.thema}`;
    for (const [id, q] of Object.entries(datei.quellen)) {
      assert.match(q.url, /^https:\/\//, `${ort} ${id}`);
      assert.ok(istTag(q.geprueft), `${ort} ${id}`);
    }
    for (const [name, eintrag] of [...Object.entries(datei.werte), ...Object.entries(datei.zeilen)]) {
      assert.ok(["belegt", "offen"].includes(eintrag.status), `${ort} ${name}`);
      assert.ok(istTag(eintrag.geprueft), `${ort} ${name}`);
      if (eintrag.status === "belegt") assert.ok(eintrag.quelle && datei.quellen[eintrag.quelle], `${ort} ${name}: Quelle fehlt`);
    }
  }
});

test("Wissen: alle Kategorien haben eine Formularzeile, Unbelegtes bricht ab", () => {
  for (const jahr of [2025, 2026]) {
    const w = ladeWissen("euer", jahr);
    for (const k of KATEGORIEN) assert.ok(w.zeile(k).zeile > 0, k);
    bricht(() => w.wert("lastschriftAmWochenende"), /./);
  }
  bricht(() => ladeWissen("euer", 2027), /2027/);
});
