import assert from "node:assert/strict";
import { test } from "node:test";
import { SCHENKUNG_AUSSCHLUESSE, SteuernFehler, berechneSchenkung } from "../src/index.ts";

const ohne = Object.fromEntries(Object.keys(SCHENKUNG_AUSSCHLUESSE).map((k) => [k, false]));
const euro = (n: number): string => `${n},00`;
const rente = (monatlich: number, rest: object = {}) => ({ was: "Rente", monatlich: euro(monatlich), zusatzImJahr: "0,00", dauer: "lebenslang", ...rest });
const auf = (von: string, bis: string) => ({ dauer: "befristet", von, bis });
const versorgung = (renten: object[], einmalig: number[] = [], rest: object = {}) => ({
  geburtstag: "1960-03-01", geschlecht: "frau", renten, einmalig: einmalig.map((b) => ({ was: "Sterbegeld", betrag: euro(b) })), steuerpflichtig: false, aenderungSicher: false, ...rest,
});
const erbfall = (verhaeltnis: string, wert: number, v: object, rest: object = {}) => ({
  format: "steuern-schenkung/1", art: "erbfall", von: "Ada Erfunden", an: "Bo Erfunden", am: "2025-03-10", bekanntSeit: "2025-03-10", verhaeltnis, urkunde: "keine", auslandsvermoegen: false,
  positionen: [{ was: "Geld", betrag: euro(wert) }], abzuege: [], erbfallkosten: { nachgewiesen: "0,00", pauschale: "0,00" }, versorgungsbezuege: true, versorgung: v, fruehere: [], ausschluss: ohne, ...rest,
});
const kind = (renten: object[], einmalig: number[] = [], rest: object = {}) => {
  const { geburtstag: _, geschlecht: __, ...v } = versorgung(renten, einmalig);
  return erbfall("kind", 500_000, v, { geburtstag: "2010-01-01", ...rest });
};
const rechne = (d: object) => berechneSchenkung(JSON.stringify(d), "2027-06-30");
const bricht = (d: object, meldung: RegExp) => assert.throws(() => rechne(d), (f) => f instanceof SteuernFehler && meldung.test(f.message));
const rest = (d: object) => rechne(d).rechnung.flatMap((r) => r.schritte).find((s) => s.text === "Bleibt vom Versorgungsfreibetrag")?.betragCent;

test("Witwenrente auf Lebenszeit mit Sterbevierteljahr", () => {
  // Frau, 65: 12 × 900 = 10.800 × 12,534 = 135.367,20, plus 4.500 = 139.867 (abgerundet). 256.000 − 139.867 = 116.133
  const d = erbfall("ehepartner", 700_000, versorgung([rente(900)], [4_500]));
  assert.equal(rest(d), 11_613_300);
  // 700.000 − 116.133 − 500.000 = 83.867, abgerundet 83.800, 11 % = 9.218
  const r = rechne(d);
  assert.equal(r.steuerCent, 921_800);
  // Der 65. Geburtstag war am 01.03.2025, also „mehr als 65“: sechs Jahre (§ 14 Abs. 2 Nr. 5 BewG)
  assert.ok(r.hinweise.some((h) => h.includes("bis 10.03.2031")));
  assert.match(r.hinweise.join("\n"), /nicht abgezinst/);
  assert.doesNotMatch(rechne(erbfall("ehepartner", 100_000, versorgung([rente(900)]))).hinweise.join("\n"), /nicht abgezinst/);
  // 13. Monatsbetrag: (10.800 + 900) × 12,534 = 146.647,80
  assert.equal(rest(erbfall("ehepartner", 700_000, versorgung([rente(900, { zusatzImJahr: "900,00" })]))), 10_935_300);
});

test("Renten auf Zeit: amtliche Beispiele 1 und 2 aus dem Erlass vom 10.10.2010, III. 2.1", () => {
  // 10 Jahre: 7,745 × 12.000 = 92.940. 9 Jahre 9 Monate: 7,595 × 12.000 = 91.140
  assert.equal(rest(erbfall("ehepartner", 700_000, versorgung([rente(1_000, auf("2025-04-01", "2035-03-01"))]))), 25_600_000 - 9_294_000);
  assert.equal(rest(erbfall("ehepartner", 700_000, versorgung([rente(1_000, auf("2025-04-01", "2034-12-31"))]))), 25_600_000 - 9_114_000);
});

test("Rente auf Zeit zählt nie mehr als auf Lebenszeit (§ 13 Abs. 1 Satz 2 BewG)", () => {
  // Mann, 90: 3,192 statt 7,745
  assert.equal(rest(erbfall("ehepartner", 700_000, versorgung([rente(1_000, auf("2025-04-01", "2035-03-01"))], [], { geburtstag: "1935-01-01", geschlecht: "mann" }))), 25_600_000 - 3_830_400);
});

test("Waisenrente bis zum voraussichtlichen Ende", () => {
  // 15 Jahre alt: 20.500. März 2025 bis Januar 2028 sind 35 Monate: 1,897 + 0,875 × 11/12 = 2,699. × 1.800 = 4.858,20
  const d = kind([rente(150, auf("2025-03-01", "2028-01-31"))]);
  assert.equal(rest(d), 1_564_200);
  // 500.000 − 15.642 − 400.000 = 84.358, abgerundet 84.300, 11 % = 9.273
  assert.equal(rechne(d).steuerCent, 927_300);
  assert.ok(!rechne(d).hinweise.some((h) => h.includes("Lebenserwartung")));
  // Ein Monat: 0,974 / 12 = 0,081
  assert.equal(rest(kind([rente(1_000, auf("2025-03-01", "2025-03-31"))])), 2_050_000 - 97_200);
});

test("Die Kürzung geht nie unter null, und einmalige Zahlungen zählen voll", () => {
  assert.equal(rest(erbfall("ehepartner", 700_000, versorgung([], [256_000]))), 0);
  assert.equal(rest(erbfall("ehepartner", 700_000, versorgung([], [255_999]))), 100);
  // Zu hoch: 700.000 − 500.000 = 200.000, 11 % = 22.000
  assert.equal(rechne(erbfall("ehepartner", 700_000, versorgung([rente(3_000)]))).steuerCent, 2_200_000);
});

test("Ohne Versorgungsfreibetrag bleibt der Abschnitt ohne Wirkung", () => {
  const ab27 = kind([rente(150, auf("2025-03-01", "2028-01-31"))], [], { geburtstag: "1990-01-01" });
  assert.equal(rest(ab27), undefined);
  assert.equal(rechne(ab27).steuerCent, 1_100_000);
});

test("Abbrüche bei der Versorgung", () => {
  const witwe = (v: object) => erbfall("ehepartner", 700_000, v);
  bricht(witwe(versorgung([])), /beide leer/);
  bricht(witwe(versorgung([rente(900)], [], { steuerpflichtig: true })), /45 %/);
  bricht(witwe(versorgung([rente(900)], [], { aenderungSicher: true })), /Höhe einer Rente/);
  bricht(witwe(versorgung([rente(900, auf("2025-02-28", "2026-01-31"))])), /vor dem Todesmonat/);
  assert.ok(rest(witwe(versorgung([rente(900, auf("2025-07-01", "2026-01-31"))]))));
  bricht(witwe(versorgung([rente(900, auf("2025-08-01", "2026-01-31"))])), /mehr als 4 Monate/);
  bricht(witwe(versorgung([rente(900, auf("2025-04-01", "2025-03-31"))])), /„bis“ liegt vor „von“/);
  bricht(witwe(versorgung([rente(900, auf("2025-04-01", "2126-04-01"))])), /länger als die amtliche Tabelle/);
  bricht(witwe(versorgung([rente(900)], [], { geburtstag: "2025-03-11" })), /nach dem Todestag/);
  bricht(kind([rente(150)]), /letzten Monat/);
});
