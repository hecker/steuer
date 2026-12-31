/**
 * Zweite Fassung von Fristen, Zwischenwert und Folgen, nur aus § 21 Abs. 1, § 22 Abs. 2 und 3 UmwStG und Rn. 20.19a, 22.31 des Erlasses geschrieben.
 * Sie nutzt nichts aus dem Rechenkern außer dem Aufruf: eigene Tage, eigene Brüche, und statt einer Regel zählt sie jede mögliche Entscheidung des Finanzamts durch.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { berechneAnteilstausch } from "../src/index.ts";

const TAG = 86_400_000;
const zeit = (text: string) => Date.parse(`${text}T00:00:00Z`);
const text = (z: number) => new Date(z).toISOString().slice(0, 10);
/** Pfingstmontag aus dem Kalender. Andere bundesweite Feiertage liegen in diesen Jahren nicht zwischen dem 31. Mai und dem 3. Juni. */
const PFINGSTMONTAG = ["2027-05-17", "2028-06-05", "2029-05-21", "2030-06-10", "2031-06-02", "2032-05-17", "2033-06-06", "2034-05-29", "2035-05-14"].map(zeit);

/** Der wievielte Kalendertag, ohne überzulaufen: Aus dem 29.02. wird im Folgejahr der 28.02. */
function nachJahren(start: string, jahre: number): number {
  const [j = 0, m = 0, t = 0] = start.split("-").map(Number);
  const z = new Date(Date.UTC(j + jahre, m - 1, t));
  return z.getUTCMonth() === m - 1 ? z.getTime() : Date.UTC(j + jahre, m, 0);
}
function fristZu(stichtag: number): number {
  let jahr = new Date(stichtag).getUTCFullYear();
  if (stichtag >= Date.UTC(jahr, 4, 31)) jahr++;
  let z = Date.UTC(jahr, 4, 31);
  while ([0, 6].includes(new Date(z).getUTCDay()) || PFINGSTMONTAG.includes(z)) z += TAG;
  return z;
}
const runde = (zaehler: bigint, nenner: bigint) => Number((2n * zaehler + nenner) / (2n * nenner));
const euro = (cent: number) => `${Math.trunc(cent / 100)},${String(cent % 100).padStart(2, "0")}`;

const KOSTEN_CENT = 200_000;
const WERT = 17_000_000;
const BUCHWERT = 2_800_000;
type Eingang = "rechtzeitig" | "verspaetet" | "fehlt";
const ARTEN: Eingang[] = ["rechtzeitig", "verspaetet", "fehlt"];

/** Wertansatz bei der Holding. null: Gegenleistung erreicht den Wert, keine Rechnung */
function ansatz(gegenleistung: number): number | null {
  const frei = Math.max(BUCHWERT / 4, Math.min(50_000_000, BUCHWERT));
  if (gegenleistung <= frei) return BUCHWERT;
  if (gegenleistung >= WERT) return null;
  const zuViel = gegenleistung - frei;
  return Math.max(gegenleistung, zuViel + runde(BigInt(BUCHWERT) * BigInt(WERT - zuViel), BigInt(WERT)));
}

/** Zeitjahr des ersten nicht anerkannten Nachweises für jede mögliche Entscheidung über die verspäteten. null: alle zählen. */
function moeglicheJahre(muster: readonly Eingang[]): Set<number | null> {
  const spaet = muster.flatMap((m, i) => (m === "verspaetet" ? [i] : []));
  const jahre = new Set<number | null>();
  for (let wahl = 0; wahl < 2 ** spaet.length; wahl++) {
    const zaehlt = muster.map((m, i) => m === "rechtzeitig" || (m === "verspaetet" && (wahl >> spaet.indexOf(i)) % 2 === 1));
    const erstes = zaehlt.indexOf(false);
    jahre.add(erstes < 0 ? null : erstes + 1);
  }
  return jahre;
}

test("Gegenprobe: alle 2.187 Nachweiskombinationen mit jeder Gegenleistung", () => {
  let geprueft = 0;
  // Vor dem 31. Mai, danach und am 29. Februar
  for (const uebergang of ["2026-03-02", "2026-08-01", "2028-02-29"]) {
    const stichtage = Array.from({ length: 7 }, (_, i) => nachJahren(uebergang, i + 1));
    const fristen = stichtage.map(fristZu);
    // Einen Tag nach der letzten verspäteten Meldung ist alles entschieden, was fehlen kann.
    const heute = text(Math.max(...fristen) + 2 * TAG);
    for (const gegenleistung of [0, 2_800_000, 2_800_001, 4_000_000, 6_000_000, 16_999_999, 17_000_000]) {
      const a = ansatz(gegenleistung);
      const rest = a === null ? null : Math.max(0, WERT - KOSTEN_CENT - a);
      const gewinnIm = (jahr: number) => runde(BigInt(rest ?? 0) * BigInt(8 - jahr), 7n);
      for (let nr = 0; nr < 3 ** 7; nr++) {
        // Der erste Tag läuft durch alle Kombinationen, die beiden anderen prüfen vor allem die Fristen.
        if (uebergang !== "2026-03-02" && nr % 7 !== 0) continue;
        const muster = Array.from({ length: 7 }, (_, i) => ARTEN[Math.floor(nr / 3 ** i) % 3] ?? "fehlt");
        const t = berechneAnteilstausch(JSON.stringify({
          format: "steuern-anteilstausch/1", gruender: "A (erfunden)", holding: "H GmbH (erfunden)", gesellschaft: "G GmbH (erfunden)", stammkapital: "25000,00",
          einbringung: {
            vertrag: uebergang, uebergang, nennbetrag: "20000,00", stimmrechteDanach: "80", neueAnteile: "ja", anschaffungskosten: euro(BUCHWERT), sonstigeGegenleistung: euro(gegenleistung),
            antragGestellt: uebergang, schlussbilanzAbgegeben: null, gemeinerWert: euro(WERT), kosten: euro(KOSTEN_CENT),
          },
          nachweise: muster.flatMap((m, i) => (m === "fehlt" ? [] : [{ stichtag: text(stichtage[i] ?? 0), eingegangen: text((fristen[i] ?? 0) + (m === "verspaetet" ? TAG : 0)), beleg: null }])),
          schritte: [], ausschluss: { betriebsvermoegen: false, keineNatuerlichePerson: false, ausland: false, andererWert: false, schonGesperrt: false, mitBetrieb: false, verschiedeneTage: false },
        }), heute);
        const wo = `${uebergang}, ${gegenleistung}, ${muster.join(" ")}`;

        assert.deepEqual(t.nachweise.map((n) => [n.stichtag, n.frist, n.stand]), muster.map((m, i) => [text(stichtage[i] ?? 0), text(fristen[i] ?? 0), m === "rechtzeitig" ? "erbracht" : m]), wo);
        assert.equal(t.sperrfrist?.ende, text(stichtage[6] ?? 0), wo);
        assert.equal(t.zwischenwert?.ansatzCent ?? null, gegenleistung > BUCHWERT ? a : null, wo);
        assert.deepEqual(t.jahre.map((j) => j.gewinn?.gewinnCent ?? null), [1, 2, 3, 4, 5, 6, 7].map((j) => (rest === null ? null : gewinnIm(j))), wo);

        const jahre = moeglicheJahre(muster);
        const mitFolge = [...jahre].filter((j) => j !== null).sort((x, y) => x - y);
        if (mitFolge.length === 0) assert.equal(t.versaeumnis, null, wo);
        else {
          const betraege = [...jahre].map((j) => (j === null ? 0 : gewinnIm(j)));
          assert.equal(t.versaeumnis?.sicher, !jahre.has(null), wo);
          assert.deepEqual(t.versaeumnis?.faelle.map((f) => [f.nr, f.veraeussertAm]), mitFolge.map((j) => [j, text(j === 1 ? zeit(uebergang) + TAG : (stichtage[j - 2] ?? 0) + TAG)]), wo);
          assert.deepEqual(t.versaeumnis?.gewinn, rest === null ? null : { von: Math.min(...betraege), bis: Math.max(...betraege) }, wo);
          assert.deepEqual(t.versaeumnis?.steuerpflichtig, rest === null ? null : { von: runde(BigInt(Math.min(...betraege)) * 60n, 100n), bis: runde(BigInt(Math.max(...betraege)) * 60n, 100n) }, wo);
        }
        geprueft++;
      }
    }
  }
  // 7 Gegenleistungen × (2.187 + 2 × 313)
  assert.equal(geprueft, 19_691);
});
