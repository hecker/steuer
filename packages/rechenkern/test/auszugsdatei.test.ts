/** Auszug als JSON, z. B. aus einem PDF übertragen. Alle Ergebnisse von Hand gerechnet, alle Zahlen erfunden. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { gleicheKontoAb, leseAuszugsdatei, leseBuchhaltung } from "../src/index.ts";
import { IST, bricht, datei } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const karte = (rest: Felder = {}): string => JSON.stringify({
  format: "kontoauszug/1", herkunft: "pdf", konto: "Kreditkarte 1234", waehrung: "EUR", von: "2026-02-21", bis: "2026-03-20", anfang: "-120,00", ende: "-179,50",
  umsaetze: [{ tag: "2026-02-25", betrag: "120,00", name: "Ausgleich" }, { tag: "2026-03-05", betrag: "-59,50", name: "Hosting" }, { tag: "2026-03-20", betrag: "-120,00", name: "Software" }], ...rest,
});
const april = (rest: Felder = {}): string => karte({ von: "2026-03-21", bis: "2026-04-20", anfang: "-179,50", ende: "0,00", umsaetze: [{ tag: "2026-03-25", betrag: "179,50", name: "Ausgleich" }], ...rest });
const pruefe = (...texte: string[]) => gleicheKontoAb(leseBuchhaltung(datei(2026, IST, [])).buchhaltung, texte.map((t, i) => leseAuszugsdatei(t, `karte-${i + 1}.json`)));

test("Kreditkarte mit Schulden als Minus: −120,00 + 120,00 − 59,50 − 120,00 = −179,50", () => {
  const k = pruefe(karte());
  assert.deepEqual([k.konten[0]?.anfangCent, k.konten[0]?.endeCent, k.konten[0]?.vollstaendig, k.umsaetze.length], [-12_000, -17_950, true, 3]);
  assert.match(k.hinweise.join(), /aus einem PDF übertragen[\s\S]*zwei Fehler können sich aufheben/);
});

test("Kette über zwei Auszüge: −179,50 + 179,50 = 0,00. Fehlt etwas dazwischen, Abbruch", () => {
  const k = pruefe(april(), karte());
  assert.deepEqual([k.konten[0]?.anfangCent, k.konten[0]?.endeCent, k.umsaetze.length], [-12_000, 0, 4]);
  bricht(() => pruefe(karte(), april({ anfang: "-189,50", ende: "-10,00" })), /fehlt etwas\. Unterschied -10,00/);
});

test("Zeile vergessen, falsches Vorzeichen, Zahlendreher: Abbruch mit Unterschied", () => {
  // ohne −59,50: −120 + 120 − 120 = −120,00
  bricht(() => pruefe(karte({ umsaetze: [{ tag: "2026-02-25", betrag: "120,00" }, { tag: "2026-03-20", betrag: "-120,00" }] })), /ergibt -120,00[\s\S]*Unterschied -59,50/);
  // +59,50 statt −59,50: 119,00 zu viel
  bricht(() => pruefe(karte({ umsaetze: [{ tag: "2026-02-25", betrag: "120,00" }, { tag: "2026-03-05", betrag: "59,50" }, { tag: "2026-03-20", betrag: "-120,00" }] })), /Unterschied -119,00/);
  bricht(() => pruefe(karte({ ende: "-197,50" })), /Unterschied -18,00/);
});

test("Derselbe Auszug zweimal zählt einmal, ein überschneidender bricht ab", () => {
  assert.equal(pruefe(karte(), karte()).umsaetze.length, 3);
  bricht(() => pruefe(karte(), april({ von: "2026-03-15" })), /überschneiden sich/);
});

test("Dasselbe Konto mit und ohne Leerzeichen in der IBAN", () => {
  assert.equal(leseAuszugsdatei(karte({ konto: "de89 3704 0044 0532 0130 00" }), "a").konto, "DE89370400440532013000");
});

test("Pflichtfelder und Tage: nichts wird geraten", () => {
  const ohne = (feld: string): string => JSON.stringify({ ...JSON.parse(karte()), [feld]: undefined });
  for (const feld of ["anfang", "ende", "von", "bis", "konto", "waehrung", "umsaetze", "herkunft"]) bricht(() => leseAuszugsdatei(ohne(feld), "a"), new RegExp(`„${feld}“`));
  const tag = (t: string, rest: Felder = {}): string => karte({ umsaetze: [{ tag: t, betrag: "-59,50", ...rest }] });
  bricht(() => leseAuszugsdatei(tag("2026-03-21"), "a"), /nach dem Ende/);
  bricht(() => leseAuszugsdatei(tag("2026-02-20"), "a"), /vor dem Beginn[\s\S]*nicht den Kauftag/);
  assert.equal(leseAuszugsdatei(tag("2026-02-20", { nachbuchung: true }), "a").umsaetze.length, 1);
  assert.equal(leseAuszugsdatei(tag("2026-02-21"), "a").umsaetze.length, 1);
  bricht(() => leseAuszugsdatei(tag("2026-03-05", { betrag: "0,00" }), "a"), /kein Umsatz/);
  bricht(() => leseAuszugsdatei(tag("2026-03-05", { betrag: "-1.059,50" }), "a"), /Tausenderpunkt/);
  bricht(() => leseAuszugsdatei(tag("2026-03-05", { betrga: "1" }), "a"), /„betrga“ gibt es hier nicht/);
  bricht(() => leseAuszugsdatei(karte({ waehrung: "USD" }), "a"), /„waehrung“/);
  bricht(() => leseAuszugsdatei(karte({ format: "steuern-buchungen/1" }), "a"), /kein Kontoauszug als JSON/);
});
