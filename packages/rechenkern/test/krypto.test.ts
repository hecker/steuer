import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { KRYPTO_AUSSCHLUESSE, type Kryptoergebnis, berechneKrypto, leseMenge, mengeAlsText } from "../src/index.ts";
import { steuerfreiAb } from "../src/krypto/krypto.ts";
import { verteile } from "../src/krypto/menge.ts";

type Felder = Record<string, unknown>;
const HEUTE = "2027-01-01";
const ohne = { andereVeraeusserungen: "0,00", andereLeistungen: "0,00", werbungskostenZufluesse: "0,00" };
const kauf = (am: string, menge: string, kaufpreis: string, rest: Felder = {}): Felder => ({ art: "kauf", am, wallet: "W", wert: "BTC", menge, kaufpreis, gebuehr: "0,00", ...rest });
const verkauf = (am: string, menge: string, erloes: string, rest: Felder = {}): Felder => ({ art: "verkauf", am, wallet: "W", wert: "BTC", menge, erloes, gebuehr: "0,00", ...rest });
const datei = (bewegungen: Felder[], rest: Felder = {}, jahr: Felder = {}): string => JSON.stringify({
  format: "steuern-krypto/1", name: "A (erfunden)", methode: "fifo", jahre: [{ jahr: 2025, ...ohne, ...jahr }, { jahr: 2026, ...ohne, ...jahr }],
  bewegungen, ausschluss: Object.fromEntries(Object.keys(KRYPTO_AUSSCHLUESSE).map((k) => [k, false])), ...rest,
});
const rechne = (bewegungen: Felder[], rest: Felder = {}, jahr: Felder = {}): Kryptoergebnis => berechneKrypto(datei(bewegungen, rest, jahr), 2026, HEUTE);
const bricht = (inhalt: string, muster: RegExp, jahr = 2026): void => assert.throws(() => berechneKrypto(inhalt, jahr, HEUTE), (f: Error) => muster.test(f.message) || assert.fail(f.message));

test("Krypto: Beispiel wie von Hand gerechnet", () => {
  const k = berechneKrypto(readFileSync(resolve(import.meta.dirname, "../../../beispiel/krypto-2026.json"), "utf8"), 2026, HEUTE);
  // 0,05 BTC: 6.600 × 5/6 = 5.500, Gebühr 12 × 5/6 = 10, Kosten 4.010: 1.480 €, Frist vorbei.
  // 0,01 BTC: 1.100 − 2 − 2.706/3 = 902: 196 €. Tausch: 1.895 − 3 − 902 = 990 €.
  assert.deepEqual(k.abgaenge.map((a) => [a.gewinnCent, a.steuerbar]), [[148_000, false], [19_600, true], [99_000, true]]);
  // 196 + 990 + 120 andere = 1.306 €, also ab 1.000 € ganz steuerpflichtig
  assert.deepEqual([k.veraeusserungen.gesamtCent, k.veraeusserungen.zuVersteuernCent], [130_600, 130_600]);
  assert.equal(k.leistungen.zuVersteuernCent, 27_000);
  // Der Ether kostet den Marktwert des hingegebenen Bitcoin (Rn. 59)
  assert.equal(k.bestand.find((b) => b.wert === "ETH")?.anschaffungskostenCent, 190_000);
  const davor = berechneKrypto(readFileSync(resolve(import.meta.dirname, "../../../beispiel/krypto-2026.json"), "utf8"), 2025, HEUTE);
  assert.equal(davor.leistungen.zuVersteuernCent, 0); // 180 € liegen unter 256 €
});

test("Haltefrist: Jahrestag zählt noch, der Tag danach nicht mehr", () => {
  assert.equal(steuerfreiAb("2025-03-10", 1), "2026-03-11");
  assert.equal(steuerfreiAb("2025-12-31", 1), "2027-01-01");
  assert.equal(steuerfreiAb("2024-02-29", 1), "2025-03-01"); // Frist endet am 28.02.2025
  assert.equal(steuerfreiAb("2023-02-28", 1), "2024-02-29"); // Frist endet am 28.02.2024
  const am = (tag: string) => rechne([kauf("2025-03-10", "1", "1000,00"), verkauf(tag, "1", "5000,00")]).veraeusserungen.zuVersteuernCent;
  assert.deepEqual(["2026-03-09", "2026-03-10", "2026-03-11"].map(am), [400_000, 400_000, 0]);
});

test("Freigrenzen: ein Cent darunter frei, genau darauf ganz steuerpflichtig", () => {
  const gewinn = (erloes: string, andere = "0,00") => rechne([kauf("2026-01-02", "1", "1000,00"), verkauf("2026-02-02", "1", erloes)], {}, { andereVeraeusserungen: andere }).veraeusserungen.zuVersteuernCent;
  assert.deepEqual([gewinn("1999,99"), gewinn("2000,00"), gewinn("1999,99", "0,01"), gewinn("2500,00", "-500,01")], [0, 100_000, 100_000, 0]);
  const zufluss = (marktwert: string, jahr: Felder = {}) => rechne([{ art: "zufluss", am: "2026-05-01", wallet: "W", wert: "SOL", menge: "1", quelle: "staking", marktwert }], {}, jahr).leistungen.zuVersteuernCent;
  assert.deepEqual([zufluss("255,99"), zufluss("256,00"), zufluss("300,00", { werbungskostenZufluesse: "44,01" }), zufluss("200,00", { andereLeistungen: "56,00" })], [0, 25_600, 0, 25_600]);
});

test("Verluste bleiben im eigenen Topf", () => {
  const k = rechne([
    kauf("2026-01-02", "1", "5000,00"), verkauf("2026-02-02", "1", "3000,00"),
    { art: "zufluss", am: "2026-05-01", wallet: "W", wert: "SOL", menge: "1", quelle: "lending", marktwert: "900,00" },
  ]);
  assert.deepEqual([k.veraeusserungen.verlustCent, k.veraeusserungen.zuVersteuernCent, k.leistungen.zuVersteuernCent], [200_000, 0, 90_000]);
  // Ein Verlust nach Ablauf der Frist zählt nirgends.
  const alt = rechne([kauf("2024-01-02", "1", "5000,00"), verkauf("2026-02-02", "1", "3000,00")]);
  assert.deepEqual([alt.nichtSteuerbarCent, alt.veraeusserungen.verlustCent], [-200_000, 0]);
});

test("Reihenfolge: FiFo und Durchschnitt, je Wallet", () => {
  const b = [kauf("2025-01-10", "1", "1000,00"), kauf("2026-01-10", "3", "9000,00"), verkauf("2026-02-10", "2", "8000,00")];
  // FiFo: 1 BTC für 1.000 (Frist vorbei, Gewinn 3.000) und 1 BTC für 3.000 (Gewinn 1.000)
  assert.deepEqual(rechne(b).abgaenge.map((a) => [a.anschaffungskostenCent, a.gewinnCent, a.steuerbar]), [[100_000, 300_000, false], [300_000, 100_000, true]]);
  // Durchschnitt: 10.000 / 4 = 2.500 je BTC, Haltefrist weiter nach FiFo
  const d = rechne(b, { methode: "durchschnitt" });
  assert.deepEqual(d.abgaenge.map((a) => [a.anschaffungskostenCent, a.gewinnCent, a.steuerbar]), [[250_000, 150_000, false], [250_000, 150_000, true]]);
  assert.equal(d.bestand[0]?.anschaffungskostenCent, 500_000);
  // Der ältere Kauf liegt in einer anderen Wallet und zählt deshalb nicht.
  const w = rechne([kauf("2025-01-10", "1", "1000,00", { wallet: "X" }), kauf("2026-01-10", "1", "3000,00"), verkauf("2026-02-10", "1", "4000,00")]);
  assert.deepEqual(w.abgaenge.map((a) => a.angeschafft), ["2026-01-10"]);
});

test("Umbuchung: kein Verkauf, Kaufdatum und Kosten gehen mit", () => {
  const um = (menge: string): Felder => ({ art: "umbuchung", am: "2026-03-01", wallet: "W", wert: "BTC", menge, nach: "X" });
  const k = rechne([kauf("2026-01-10", "1", "3000,00", { wallet: "X" }), kauf("2025-06-10", "2", "4000,00")].reverse().concat([um("1"), verkauf("2026-06-11", "1", "5000,00", { wallet: "X" })]));
  // Der umgebuchte Bitcoin von 2025 ist in X der älteste und seit dem 11.06.2026 frei.
  assert.deepEqual(k.abgaenge.map((a) => [a.angeschafft, a.anschaffungskostenCent, a.steuerbar]), [["2025-06-10", 200_000, false]]);
  // Nur ein Kauf lag in W. Dann ist klar, was mitgeht.
  assert.deepEqual(k.offen, []);
  assert.match(rechne([kauf("2025-06-10", "1", "2000,00"), kauf("2026-01-10", "1", "3000,00"), um("1")]).offen.join(), /Nur ein Teil ging in eine andere Wallet/);
  assert.doesNotMatch(rechne([kauf("2025-06-10", "2", "4000,00"), um("2")]).offen.join(), /Nur ein Teil/);
});

test("Tausch, Zahlung und Gebühr in Krypto sind Veräußerungen", () => {
  const tausch: Felder = { art: "tausch", am: "2026-02-01", wallet: "W", wert: "BTC", menge: "0,5", bekommenWert: "ETH", bekommenMenge: "10", marktwertGegeben: "2000,00", marktwertBekommen: null, gebuehrVerkauf: "5,00", gebuehrKauf: "7,00" };
  const k = rechne([
    kauf("2026-01-01", "1", "3000,00"), tausch,
    { art: "zahlung", am: "2026-02-02", wallet: "W", wert: "BTC", menge: "0,1", entgelt: "450,00", gebuehr: "0,00" },
    { art: "gebuehr", am: "2026-02-03", wallet: "W", wert: "BTC", menge: "0,001", marktwert: "4,00" },
  ]);
  // 2.000 − 1.500 − 5 = 495; 450 − 300 = 150; 4 − 3 = 1
  assert.deepEqual(k.abgaenge.map((a) => a.gewinnCent), [49_500, 15_000, 100]);
  const eth = k.bestand.find((b) => b.wert === "ETH");
  assert.deepEqual([eth?.anschaffungskostenCent, eth?.teile[0]?.steuerfreiAb], [200_700, "2027-02-02"]);
  assert.equal(rechne([kauf("2026-01-01", "1", "3000,00"), { ...tausch, marktwertBekommen: "1990,00" }]).abgaenge[0]?.gewinnCent, 48_500);
});

test("Mengen: 18 Nachkommastellen exakt, Cent gehen beim Aufteilen nicht verloren", () => {
  assert.equal(mengeAlsText(leseMenge("123456789,000000000000000001") ?? 0n), "123456789,000000000000000001");
  assert.deepEqual(["0", "0,0", "-1", "1e5", "1.000,5", "1,0000000000000000001", ""].map(leseMenge), Array(7).fill(null));
  // 0,10 € auf drei gleiche Mengen: 3,33 → 3, 6,67 → 7, 10
  assert.deepEqual(verteile(10, [1n, 1n, 1n]), [3, 4, 3]);
  const teile = Array.from({ length: 3 }, (_, i) => verkauf(`2026-02-0${i + 1}`, "0,000000000000000001", "1,00"));
  for (const methode of ["fifo", "durchschnitt"]) {
    const k = rechne([kauf("2026-01-01", "0,000000000000000003", "0,10"), ...teile], { methode });
    assert.equal(k.abgaenge.reduce((s, a) => s + a.anschaffungskostenCent, 0), 10);
    assert.deepEqual(k.bestand, []);
  }
  bricht(datei([kauf("2026-01-01", "0,3", "1,00"), verkauf("2026-01-02", "0,300000000000000001", "1,00")]), /nur 0,3 BTC, gebraucht werden 0,300000000000000001/);
});

test("Abbrüche: fehlender Kauf, 2027, Ausschluss, Reihenfolge, fehlendes Jahr", () => {
  bricht(datei([verkauf("2026-01-02", "1", "1,00")]), /Es fehlt ein Kauf/);
  bricht(datei([]), /2027 wird nichts berechnet/, 2027);
  bricht(datei([]), /2024 wird nicht unterstützt/, 2024);
  bricht(datei([kauf("2026-02-02", "1", "1,00"), kauf("2026-01-02", "1", "1,00")]), /nach Zeit ordnen/);
  bricht(datei([kauf("2027-01-02", "1", "1,00")]), /in der Zukunft/);
  bricht(datei([], { jahre: [] }), /fehlt 2026/);
  for (const frage of Object.keys(KRYPTO_AUSSCHLUESSE)) bricht(datei([], { ausschluss: { ...JSON.parse(datei([])).ausschluss, [frage]: true } }), /Nicht unterstützt/);
  // Bewegungen nach dem Steuerjahr zählen nicht mit, werden aber genannt.
  assert.match(berechneKrypto(datei([kauf("2026-01-02", "1", "1,00")]), 2025, HEUTE).hinweise.join(), /Bewegungen nach 2025: 1/);
});
