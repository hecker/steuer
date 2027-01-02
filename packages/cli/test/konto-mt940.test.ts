/** Kontoauszug im Format MT940. Aufbau wie im Beispiel der Anlage 3 zum DFÜ-Abkommen, Teil 5, Kapitel 5.1.5. Namen, Konten und Beträge sind erfunden. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { SteuernFehler } from "@steuern/rechenkern";
import { leseCamt } from "../src/konto/camt.ts";
import { leseMt940 } from "../src/konto/mt940.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "packages/cli/beispiel/konto", name);
const ordner = mkdtempSync(join(tmpdir(), "steuern-mt940-"));
const bricht = (fn: () => unknown, muster: RegExp): void => assert.throws(fn, (f) => f instanceof SteuernFehler && muster.test(f.message) || assert.fail(`Andere Meldung: ${String(f)}`));
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const lies = (zeilen: readonly string[]) => leseMt940(bytes(`\r\n${zeilen.join("\r\n")}\r\n`), "a.sta");
/** Ein Auszug mit Anfang 100,00 am 28.02.2026 und dem angegebenen Ende am 31.03.2026 */
const mit = (umsaetze: readonly string[], ende = "C260331EUR100,00", kopf: { nr?: string; anfang?: string; konto?: string } = {}): string[] =>
  [":20:STARTUMS", `:25:${kopf.konto ?? "10020030/1234567"}`, `:28C:${kopf.nr ?? "3/1"}`, kopf.anfang ?? ":60F:C260228EUR100,00", ...umsaetze, `:62F:${ende}`, "-"];
const cent = (zeile: string): number | undefined => lies(mit([zeile]))[0]?.umsaetze[0]?.betragCent;
const konto = (dateien: readonly string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), "konto", beispiel("buchungen-2026.json"), ...dateien.flatMap((d) => ["--auszug", d]), "--json"], { encoding: "utf8", cwd: wurzel });
  return { status, stderr, k: status === 0 ? JSON.parse(stdout) : null };
};
const schreibe = (name: string, zeilen: readonly string[]): string => {
  writeFileSync(join(ordner, name), `${zeilen.join("\r\n")}\r\n`);
  return join(ordner, name);
};

test("Wie im Beispiel der Kreditwirtschaft: 1.100,00 + 250,40 − 30,15 = 1.320,25", () => {
  const [a, ...rest] = lies([
    ":20:1234567", ":21:9876543210", ":25:10020030/1234567", ":28C:5/1", ":60F:C260301EUR1100,",
    ":61:2603120312CR250,4NTRFNONREF//55555",
    ":86:166?00SEPA-UEBERWEISUNG?109315?20EREF+987654123456?21SVWZ+Rechnung-Nr. 12345505", "6?22734 und 123455056735?30TESTDE88XXX?31DE89370400440532013000?32Erika Muster",
    ":61:2603130312DR30,15NDDTNONREF//55555",
    ":86:105?00SEPA-BASIS-LASTSCHRIFT?109316?20EREF+987654123497?21MREF+10023?22CRED+DE54ZZZ099999", "99999?23SVWZ+Versicherungsbeitrag 2?24013?30TESTDE88XXX?32Beispiel Versicherung AG?34991",
    ":62F:C260312EUR1320,25", ":64:C260312EUR1320,25", ":86:Hinweis der Bank zum Auszug", "-",
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual([a?.konto, a?.von, a?.bis, a?.anfangCent, a?.endeCent, a?.zwischenstand], ["10020030/1234567", "2026-03-01", "2026-03-12", 110_000, 132_025, false]);
  assert.deepEqual(a?.umsaetze, [
    { buchungstag: "2026-03-12", wertstellung: "2026-03-12", betragCent: 25_040, name: "Erika Muster", zweck: "Rechnung-Nr. 123455056734 und 123455056735 987654123456", gegenkonto: "DE89370400440532013000", storno: false, rueckgabe: false },
    { buchungstag: "2026-03-12", wertstellung: "2026-03-13", betragCent: -3_015, name: "Beispiel Versicherung AG", zweck: "Versicherungsbeitrag 2013 987654123497", gegenkonto: null, storno: false, rueckgabe: false },
  ]);
});

test("Vorzeichen: C und RD kommen herein, D und RC gehen hinaus, der Buchstabe der Währung stört nicht", () => {
  const fall = (kennung: string): number | undefined => cent(`:61:2603120312${kennung}7,05NTRFNONREF`);
  assert.deepEqual(["C", "CR", "RD", "RDR", "D", "DR", "RC", "RCR"].map(fall), [705, 705, 705, 705, -705, -705, -705, -705]);
  const [a] = lies(mit([":61:2603120312RC7,05NTRFNONREF", ":61:2603120312C7,05NRTINONREF"]));
  assert.deepEqual(a?.umsaetze.map((u) => [u.storno, u.rueckgabe]), [[true, false], [false, true]]);
  // „RCD“: Der dritte Buchstabe wäre der von USD.
  for (const fremd of ["CD", "DF", "RCD"]) bricht(() => fall(fremd), /anderen Währung/);
  assert.deepEqual(["0,5", "0,", "1234567,89"].map((b) => cent(`:61:2603120312C${b}NTRFNONREF`)), [50, 0, 123_456_789]);
  for (const falsch of ["1", "1.00", "1,005", ",50", "-1,00"]) bricht(() => cent(`:61:2603120312C${falsch}NTRFNONREF`), /Zeile 6: Der Umsatz ist nicht lesbar/);
});

test("Jahreswechsel: Der Buchungstag hat kein Jahr und liegt nahe an der Wertstellung", () => {
  const tage = (zeile: string) => { const u = lies(mit([zeile]))[0]?.umsaetze[0]; return [u?.buchungstag, u?.wertstellung]; };
  assert.deepEqual(tage(":61:2601021231C1,00NTRFNONREF"), ["2025-12-31", "2026-01-02"]);
  assert.deepEqual(tage(":61:2512310102C1,00NTRFNONREF"), ["2026-01-02", "2025-12-31"]);
  assert.deepEqual(tage(":61:2802280229C1,00NTRFNONREF"), ["2028-02-29", "2028-02-28"]);
  assert.deepEqual(tage(":61:991231C1,00NTRFNONREF"), ["1999-12-31", "1999-12-31"]);
  bricht(() => tage(":61:2603120230C1,00NTRFNONREF"), /Buchungstag/);
  bricht(() => tage(":61:2602300302C1,00NTRFNONREF"), /Datum/);
  assert.match(lies(mit([":61:260312C1,00NTRFNONREF"]))[0]?.hinweise.join() ?? "", /fehlt der Buchungstag/);
});

test("Mehrzweckfeld: freier Text, „?20“ im Text, Rückgabe, Entgelt und Umlaute in beiden Zeichensätzen", () => {
  const u = (zweck: string, erste = ":61:2603120312C1,00NTRFNONREF") => lies(mit([erste, `:86:${zweck}`]))[0];
  assert.equal(u("Miete Maerz\r\nBuero")?.umsaetze[0]?.zweck, "Miete Maerz Buero");
  // Volle Zeilen sind mitten im Wort getrennt.
  assert.equal(u(`${"x".repeat(62)}RE-\r\n2026-019`)?.umsaetze[0]?.zweck, `${"x".repeat(62)}RE-2026-019`);
  assert.equal(u("166?20SVWZ+Was kostet das?21kurz?20 Euro?32Name")?.umsaetze[0]?.zweck, "Was kostet das kurz?20 Euro");
  assert.equal(u("166?00GUTSCHRIFT?20EREF+NOTPROVIDED")?.umsaetze[0]?.zweck, "GUTSCHRIFT");
  const zurueck = u("109?20EREF+7?21COAM+3,00?22SVWZ+RUECKLASTSCHRIFT AC04");
  assert.equal(zurueck?.umsaetze[0]?.rueckgabe, true);
  assert.match(zurueck?.hinweise.join() ?? "", /Bei 1 Umsatz nennt die Bank ein Entgelt/);
  assert.equal(u("", ":61:2603120312C1,00NTRFRE-77//ABC\r\n/OCMT/USD1,10/")?.umsaetze[0]?.zweck, "RE-77");
  const text = mit([":61:2603120312C1,00NTRFNONREF", ":86:Müller Größe"]).join("\r\n");
  for (const b of [bytes(text), Uint8Array.from(text, (z) => z.charCodeAt(0))]) assert.equal(leseMt940(b, "a.sta")[0]?.umsaetze[0]?.zweck, "Müller Größe");
  // Steuerzeichen und das Ende des Zitats kann ein Fremder nicht einschmuggeln.
  assert.equal(u("a\u001b[2J“b")?.umsaetze[0]?.zweck, 'a [2J"b');
});

test("Mehrere Auszüge, Hülle von SWIFT und fehlendes Ende: gelesen wird jeder, und die Stände schließen an", () => {
  const eins = mit([":61:2603050305C10,00NTRFNONREF"], "C260305EUR110,00", { nr: "1" });
  const zwei = mit([":61:2603310331D30,00NTRFNONREF"], "C260331EUR80,00", { nr: "2", anfang: ":60F:C260305EUR110,00" });
  const huelle = (z: readonly string[]): string[] => ["{1:F01TESTDE88AXXX0000000000}{2:I940TESTDE88XXXXN}{4:", ...z.slice(0, -1), "-}"];
  for (const datei of [[...eins, ...zwei], [...eins.slice(0, -1), ...zwei.slice(0, -1)], [...huelle(eins), ...huelle(zwei)]]) {
    assert.deepEqual(lies(datei).map((a) => [a.nummer, a.von, a.bis, a.anfangCent, a.endeCent]), [[100_000, "2026-02-28", "2026-03-05", 10_000, 11_000], [200_000, "2026-03-05", "2026-03-31", 11_000, 8_000]]);
  }
  // Der Hinweis zum Anfangstag steht nur einmal da, nicht bei jedem Auszug.
  assert.equal(lies([...eins, ...zwei]).flatMap((a) => a.hinweise).filter((h) => h.includes("Anfangsstand trägt")).length, 1);
  const [a, b] = [schreibe("eins.sta", eins), schreibe("zwei.sta", zwei)];
  const { k } = konto([b, a]);
  assert.deepEqual([k.konten.length, k.konten[0].anfangCent, k.konten[0].endeCent, k.vollstaendigkeitGeprueft], [1, 10_000, 8_000, true]);
  assert.doesNotMatch(k.hinweise.join(), /folgt Auszug/);
  // Fehlt Nummer 2 und hebt sich ihr Inhalt auf, passen die Stände trotzdem. Die Nummer verrät es.
  const drei = schreibe("drei.sta", mit([":61:2603310331D30,00NTRFNONREF"], "C260331EUR80,00", { nr: "3", anfang: ":60F:C260305EUR110,00" }));
  assert.match(konto([a, drei]).k.hinweise.join(), /Auf Auszug 1 \(eins\.sta\) folgt Auszug 3 \(drei\.sta\)/);
});

test("Ein fehlender Umsatz, ein fehlender Auszug und ein Zwischenstand fallen auf", () => {
  // 100,00 + 10,00 = 110,00, in der Datei steht 110,01
  const falsch = konto([schreibe("falsch.sta", mit([":61:2603050305C10,00NTRFNONREF"], "C260331EUR110,01"))]);
  assert.equal(falsch.status, 1);
  assert.match(falsch.stderr, /Unterschied 0,01/);
  const luecke = konto([schreibe("l1.sta", mit([], "C260305EUR100,00")), schreibe("l2.sta", mit([], "C260331EUR120,00", { anfang: ":60F:C260310EUR120,00" }))]);
  assert.match(luecke.stderr, /Unterschied 20,00.*Wahrscheinlich fehlt ein Auszug/);
  const teil = schreibe("teil.sta", mit([]).map((z) => z.replace(":62F:", ":62M:")));
  const { k } = konto([teil]);
  assert.equal(k.vollstaendigkeitGeprueft, false);
  assert.match(k.hinweise.join(), /endet mit einem Zwischenstand/);
});

test("Soll-Stände und der erste Auszug ohne Tag", () => {
  const [a] = lies(mit([":61:2603050305D0,50NTRFNONREF"], "D260331EUR0,50", { anfang: ":60F:C000000EUR0,00", nr: "0" }));
  assert.deepEqual([a?.anfangCent, a?.endeCent, a?.von, a?.zeitraumBekannt, a?.nummer], [0, -50, "2026-03-05", false, null]);
});

test("Bricht ab: MT942, fremde Währung, fehlende oder doppelte Felder, Text außerhalb", () => {
  bricht(() => lies([":20:X", ":25:1/2", ":28C:1", ":34F:EURD1,00", ":13D:2603121200+0100", "-"]), /MT942/);
  bricht(() => lies(mit([], "C260331USD100,00", { anfang: ":60F:C260228USD100,00" })), /„USD“/);
  bricht(() => lies(mit([]).filter((z) => !z.startsWith(":60F"))), /Der Anfangsstand fehlt/);
  bricht(() => lies(mit([]).filter((z) => !z.startsWith(":62F"))), /Der Endstand fehlt/);
  bricht(() => lies(mit([]).filter((z) => !z.startsWith(":25:"))), /Das Konto fehlt/);
  bricht(() => lies(mit([":62F:C260331EUR100,00"])), /zweimal/);
  bricht(() => lies([...mit([]).slice(0, -1), ":61:2603050305C1,00NTRFNONREF", "-"]), /außerhalb/);
  bricht(() => lies([...mit([]), "Werbung der Bank"]), /gehört zu keinem Auszug/);
  bricht(() => lies(mit([], "C260331EUR100.00")), /Kontostand ist nicht lesbar/);
  assert.match(lies(mit([":NS:22Test"]))[0]?.hinweise.join() ?? "", /nicht gelesen: :NS:/);
});

test("Dasselbe Ergebnis wie aus CAMT.053 mit denselben Umsätzen", () => {
  const camt = leseCamt(readFileSync(beispiel("auszug-2026-03.xml"), "utf8"), "a")[0] ?? assert.fail();
  const jjmmtt = (t: string): string => t.slice(2).replaceAll("-", "");
  const betrag = (c: number): string => `${Math.trunc(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, "0")}`;
  const stand = (feld: string, t: string, c: number): string => `:${feld}:${c < 0 ? "D" : "C"}${jjmmtt(t)}EUR${betrag(c)}`;
  const zeilen = [":20:X", `:25:${camt.konto}`, ":28C:3/1", stand("60F", camt.von, camt.anfangCent ?? 0), ...camt.umsaetze.flatMap((u) => [
    `:61:${jjmmtt(u.wertstellung ?? u.buchungstag)}${jjmmtt(u.buchungstag).slice(2)}${u.betragCent < 0 ? "D" : "C"}${betrag(u.betragCent)}NTRFNONREF`,
    `:86:166${(u.zweck.match(/.{1,27}/gs) ?? []).map((t, i) => `?${20 + i}${t}`).join("")}${u.gegenkonto === null ? "" : `?31${u.gegenkonto}`}${(u.name.match(/.{1,27}/gs) ?? []).map((t, i) => `?${32 + i}${t}`).join("")}`,
  ]), stand("62F", camt.bis, camt.endeCent ?? 0), "-"];
  const [a] = lies(zeilen);
  assert.deepEqual(a?.umsaetze.map((u) => [u.buchungstag, u.betragCent, u.name, u.zweck, u.gegenkonto]), camt.umsaetze.map((u) => [u.buchungstag, u.betragCent, u.name, u.zweck, u.gegenkonto]));
  const gleich = (datei: string) => { const { k } = konto([datei]); return [k.ergebnis, k.vorschlaege, k.konten]; };
  assert.deepEqual(gleich(schreibe("wie-camt.sta", zeilen)), gleich(beispiel("auszug-2026-03.xml")));
});
