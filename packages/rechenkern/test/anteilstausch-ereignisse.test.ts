/**
 * Zweite Fassung für mehrere Ereignisse nacheinander, nur aus § 21 Abs. 1, § 22 Abs. 2 und 3 UmwStG und Rn. 20.19a, 22.14, 22.24 des Erlasses geschrieben.
 * Sie nutzt nichts aus dem Rechenkern außer dem Aufruf. Sie rechnet mit genauen Brüchen je Anteilspaket und spielt jede mögliche Entscheidung des Finanzamts einzeln durch.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { berechneAnteilstausch } from "../src/index.ts";

/** Genauer Bruch */
type Bruch = readonly [bigint, bigint];
const ganz = (n: number): Bruch => [BigInt(n), 1n];
const mal = (a: Bruch, z: number, n: number): Bruch => [a[0] * BigInt(z), a[1] * BigInt(n)];
const plus = (a: Bruch, b: Bruch): Bruch => [a[0] * b[1] + b[0] * a[1], a[1] * b[1]];
const minus = (a: Bruch, b: Bruch): Bruch => plus(a, [-b[0], b[1]]);
const kleiner = (a: Bruch, b: Bruch): boolean => a[0] * b[1] < b[0] * a[1];
const cent = (a: Bruch): number => Number((2n * a[0] + a[1]) / (2n * a[1]));

const TAG = 86_400_000;
const text = (z: number) => new Date(z).toISOString().slice(0, 10);
const euro = (c: number) => `${Math.trunc(c / 100)},${String(c % 100).padStart(2, "0")}`;
/** Übergang 02.03.2026. Fristen von Hand aus dem Kalender: 2031 fallen 31.05. und 01.06. auf ein Wochenende, der 02.06. ist Pfingstmontag. */
const UEBERGANG = Date.UTC(2026, 2, 2);
const STICHTAGE = [2027, 2028, 2029, 2030, 2031, 2032, 2033].map((j) => Date.UTC(j, 2, 2));
const FRISTEN = [Date.UTC(2027, 4, 31), Date.UTC(2028, 4, 31), Date.UTC(2029, 4, 31), Date.UTC(2030, 4, 31), Date.UTC(2031, 5, 3), Date.UTC(2032, 4, 31), Date.UTC(2033, 4, 31)];
const NENNBETRAG = 2_000_000;

/** Fester Start, damit jeder Lauf dieselben Fälle prüft (mulberry32) */
function zufall(start: number) {
  let a = start;
  const zahl = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const bis = (von: number, ende: number): number => von + Math.floor(zahl() * (ende - von + 1));
  const aus = <T>(liste: readonly [T, ...T[]]): T => liste[bis(0, liste.length - 1)] ?? liste[0];
  return { bis, aus };
}

type Ereignis =
  | { art: "verkauf" | "weiter"; am: number; nennbetrag: number }
  | { art: "einlage"; am: number; betrag: number; gesamtnennbetrag: number; buchwert: number }
  | { art: "aufloesung"; am: number };
type Eingang = "rechtzeitig" | "verspaetet" | "anerkannt" | "abgelehnt" | "zu-frueh" | "keiner";
interface Paket { nennbetrag: number; wert: Bruch; beiHolding: boolean }

/** Spielt die Ereignisse nacheinander durch. Je Ereignis der Einbringungsgewinn II (null: keiner nach dem Gesetz), dazu der Rest danach. */
function verlauf(ereignisse: readonly Ereignis[], ganzer: number): { gewinn: Bruch | null; rest: Bruch; nennbetrag: number }[] {
  let pakete: Paket[] = [{ nennbetrag: NENNBETRAG, wert: ganz(ganzer), beiHolding: true }];
  return ereignisse.map((x) => {
    const jahre = STICHTAGE.filter((s) => s < x.am).length;
    let versteuert: Bruch | null = null;
    const eigenes = pakete.find((p) => p.beiHolding);
    if (x.art === "aufloesung") {
      versteuert = pakete.reduce((s, p) => plus(s, p.wert), ganz(0));
      pakete = [];
    } else if (x.art === "einlage" && eigenes) {
      // Eine Zahlung hat ganze Cent, auch ihr Anteil.
      const zuViel = ganz(cent(mal(ganz(x.betrag), eigenes.nennbetrag, x.gesamtnennbetrag)) - x.buchwert);
      if (kleiner(ganz(0), zuViel)) {
        versteuert = kleiner(zuViel, eigenes.wert) ? zuViel : eigenes.wert;
        eigenes.wert = minus(eigenes.wert, versteuert);
      }
    } else if (x.art !== "einlage" && eigenes) {
      const teil = mal(eigenes.wert, x.nennbetrag, eigenes.nennbetrag);
      eigenes.wert = minus(eigenes.wert, teil);
      eigenes.nennbetrag -= x.nennbetrag;
      if (x.art === "verkauf") versteuert = teil;
      else pakete.push({ nennbetrag: x.nennbetrag, wert: teil, beiHolding: false });
      pakete = pakete.filter((p) => p.nennbetrag > 0);
    } else if (x.art === "verkauf") versteuert = ganz(0);
    return {
      gewinn: versteuert && mal(versteuert, 7 - jahre, 7),
      rest: pakete.reduce((s, p) => plus(s, p.wert), ganz(0)), nennbetrag: pakete.reduce((s, p) => s + p.nennbetrag, 0),
    };
  });
}

const FAELLE = 12_000;

test(`Gegenprobe: ${FAELLE} Verläufe mit mehreren Ereignissen, nie mehr als der ganze Gewinn`, () => {
  const { bis, aus } = zufall(35);
  const gesehen = { mehrere: 0, nachweisUndSchritt: 0, ganzerGewinn: 0, spanne: 0, weitere: 0, ueberGrenze: 0 };
  for (let nr = 0; nr < FAELLE; nr++) {
    const buchwert = aus([0, 1, 2_800_000, bis(1, 50_000_000), bis(200_000_000, 400_000_000)]);
    const wert = buchwert + aus([0, 1, 7, 14_000_001, bis(1, 90_000_000), bis(1, 900_000_000)]) + 1;
    const kosten = aus([0, 1, 200_000, bis(0, 3_000_000)]);
    const frei = Math.max(Math.floor((buchwert * 25 + 50) / 100), Math.min(50_000_000, buchwert));
    const gegenleistung = aus([0, 0, frei, Math.min(wert - 1, frei + bis(0, 5_000_000)), bis(0, wert - 1)]);
    const zuViel = Math.max(0, gegenleistung - frei);
    const ansatz = zuViel === 0 ? buchwert : Math.max(gegenleistung, zuViel + cent(mal(ganz(buchwert), wert - zuViel, wert)));
    const ganzer = Math.max(0, wert - kosten - ansatz);
    if (zuViel > 0) gesehen.ueberGrenze++;

    // Ereignisse an verschiedenen Tagen der Sperrfrist, nach einer Auflösung kommt keines mehr
    const tage = [...new Set(Array.from({ length: bis(0, 5) }, () => (bis(0, 2) === 0 ? aus([...STICHTAGE.slice(0, 1), ...STICHTAGE] as [number, ...number[]]) + bis(-1, 0) * TAG : UEBERGANG + bis(1, bis(0, 1) === 0 ? 364 : 2_557) * TAG)))].sort((x, y) => x - y);
    let eigene = NENNBETRAG;
    const ereignisse: Ereignis[] = [];
    for (const [i, am] of tage.entries()) {
      const art = aus(["verkauf", "einlage", "einlage", "weiter", "aufloesung"]);
      if (art === "aufloesung" && i === tage.length - 1) ereignisse.push({ art, am });
      else if (eigene === 0) continue;
      else if (art === "verkauf" || art === "weiter") {
        const nennbetrag = bis(0, 2) === 0 ? eigene : bis(1, eigene);
        eigene -= nennbetrag;
        ereignisse.push({ art, am, nennbetrag });
      } else if (art === "einlage") ereignisse.push({ art, am, betrag: bis(1, Math.max(2, aus([ganzer * 2, 1_000_000]))), gesamtnennbetrag: aus([eigene, 2_500_000]), buchwert: aus([0, 0, bis(0, 5_000_000)]) });
    }

    const heute = UEBERGANG + bis(1, 2_900) * TAG;
    const eingaenge = STICHTAGE.map((stichtag, i): { art: Eingang; tag: number } => {
      const frist = FRISTEN[i] ?? 0;
      const art = aus<Eingang>(["rechtzeitig", "rechtzeitig", "rechtzeitig", "verspaetet", "anerkannt", "abgelehnt", "zu-frueh", "keiner"]);
      const tag = art === "rechtzeitig" ? aus([stichtag + TAG, frist]) : art === "zu-frueh" ? stichtag : frist + bis(1, 200) * TAG;
      return art === "keiner" || tag > heute ? { art: "keiner", tag: 0 } : { art, tag };
    });

    const t = berechneAnteilstausch(JSON.stringify({
      format: "steuern-anteilstausch/1", gruender: "A (erfunden)", holding: "H GmbH (erfunden)", gesellschaft: "G GmbH (erfunden)", stammkapital: "25000,00",
      einbringung: {
        vertrag: text(UEBERGANG), uebergang: text(UEBERGANG), nennbetrag: euro(NENNBETRAG), stimmrechteDanach: "80", neueAnteile: "ja", anschaffungskosten: euro(buchwert), sonstigeGegenleistung: euro(gegenleistung),
        antragGestellt: null, schlussbilanzAbgegeben: null, gemeinerWert: euro(wert), kosten: euro(kosten),
      },
      nachweise: eingaenge.flatMap(({ art, tag }, i) => (art === "keiner" ? [] : [{
        stichtag: text(STICHTAGE[i] ?? 0), eingegangen: text(tag), beleg: null, ...(art === "anerkannt" ? { vomFinanzamtBeruecksichtigt: "ja" } : art === "abgelehnt" ? { vomFinanzamtBeruecksichtigt: "nein" } : {}),
      }])),
      schritte: ereignisse.map((x) => {
        const am = text(x.am);
        switch (x.art) {
          case "verkauf": return { art: "verkauf-gesellschaft", am, nennbetrag: euro(x.nennbetrag) };
          case "weiter": return { art: "weitereinbringung", am, in: "kapitalgesellschaft", zumBuchwert: "ja", gegenNeueAnteile: "ja", gegenleistungInGrenzen: "ja", nennbetrag: euro(x.nennbetrag) };
          case "einlage": return { art: "einlagenrueckgewaehr", am, betrag: euro(x.betrag), nennbetragHolding: euro(x.gesamtnennbetrag), buchwertVorher: euro(x.buchwert) };
          case "aufloesung": return { art: "liquidation", am, wer: "gesellschaft" };
        }
      }),
      ausschluss: { betriebsvermoegen: false, keineNatuerlichePerson: false, ausland: false, andererWert: false, schonGesperrt: false, mitBetrieb: false, verschiedeneTage: false },
    }), text(heute));
    const wo = `Fall ${nr}: ${JSON.stringify({ ganzer, heute: text(heute), ereignisse: ereignisse.map((x) => ({ ...x, am: text(x.am) })), eingaenge: eingaenge.map((x) => x.art) })}`;
    const nahe = (ist: number | undefined, soll: Bruch | null, was: string) => {
      if (soll === null) assert.equal(ist, undefined, `${was}, ${wo}`);
      else assert.ok(ist !== undefined && Math.abs(ist - cent(soll)) <= ereignisse.length + 1, `${was}: ${ist} statt ${cent(soll)}, ${wo}`);
    };
    assert.equal(t.werte?.vorAbbauCent, ganzer, wo);

    // Jeder Schritt für sich, in der Reihenfolge des Kalenders
    const soll = verlauf(ereignisse, ganzer);
    const ist = t.schritte.map((s) => s.gewinn?.gewinnCent);
    soll.forEach((s, i) => { nahe(ist[i], s.gewinn, `Schritt ${i + 1}`); });
    const summe = (gilt: (am: number) => boolean) => ereignisse.reduce((s, x, i) => s + (gilt(x.am) ? ist[i] ?? 0 : 0), 0);
    assert.ok(summe(() => true) <= ganzer, `Alle Schritte: ${summe(() => true)}, ${wo}`);
    if (ist.filter((x) => (x ?? 0) > 0).length > 1) gesehen.mehrere++;
    if (ereignisse.at(-1)?.art === "aufloesung" && (ereignisse.at(-1)?.am ?? 0) <= (STICHTAGE[0] ?? 0)) {
      assert.equal(summe(() => true), ganzer, wo);
      if (ereignisse.length > 1) gesehen.ganzerGewinn++;
    }

    // Was ist am Stichtag noch da? Danach jede Entscheidung über die offenen Nachweise durchspielen.
    const rest = STICHTAGE.map((stichtag) => soll.filter((_, i) => { const am = ereignisse[i]?.am ?? 0; return am <= stichtag && am <= heute; }).at(-1) ?? { rest: ganz(ganzer), nennbetrag: NENNBETRAG });
    const zaehlt = eingaenge.map(({ art }, i): boolean | null => {
      const abgelaufen = heute > (FRISTEN[i] ?? 0);
      if (rest[i]?.nennbetrag === 0 || art === "rechtzeitig" || art === "anerkannt") return true;
      return art === "verspaetet" ? null : art === "abgelehnt" ? false : !abgelaufen;
    });
    const spaete = zaehlt.flatMap((z, i) => (z === null ? [i] : []));
    const erste = new Set<number>();
    for (let wahl = 0; wahl < 2 ** spaete.length; wahl++) erste.add(zaehlt.findIndex((z, i) => (z === null ? (wahl >> spaete.indexOf(i)) % 2 === 0 : !z)));
    const faelle = [...erste].filter((i) => i >= 0).sort((x, y) => x - y);
    const sicher = !erste.has(-1);
    assert.deepEqual(t.versaeumnis?.faelle.map((f) => f.nr - 1) ?? [], faelle, wo);
    if (faelle.length === 0) { assert.equal(t.versaeumnis, null, wo); if (t.gesamt) assert.equal(t.gesamt.gewinn.bis, summe((am) => am <= heute), wo); continue; }
    assert.equal(t.versaeumnis?.sicher, sicher, wo);
    const uebrige = zaehlt.flatMap((z, i) => (z !== true && !faelle.includes(i) ? [i] : []));
    assert.deepEqual(t.versaeumnis?.weitere.map((f) => f.nr - 1), uebrige, wo);
    if (uebrige.length > 0) gesehen.weitere++;

    const summen = t.versaeumnis.faelle.map((f, k) => {
      const i = faelle[k] ?? 0;
      nahe(f.gewinn?.gewinnCent, mal(rest[i]?.rest ?? ganz(0), 7 - i, 7), `Nachweis ${i + 1}`);
      const zusammen = summe((am) => am <= heute && am <= (STICHTAGE[i] ?? 0)) + (f.gewinn?.gewinnCent ?? 0);
      assert.ok(zusammen <= ganzer, `Mit Nachweis ${i + 1}: ${zusammen}, ${wo}`);
      return zusammen;
    });
    if (!sicher) summen.push(summe((am) => am <= heute));
    if (t.gesamt) {
      assert.deepEqual(t.gesamt.gewinn, { von: Math.min(...summen), bis: Math.max(...summen) }, wo);
      gesehen.nachweisUndSchritt++;
      if (t.gesamt.gewinn.von < t.gesamt.gewinn.bis) gesehen.spanne++;
    } else assert.ok(!ereignisse.some((x, i) => x.am <= heute && ist[i] !== undefined), wo);
    // Wer nach dem ersten offenen Stichtag verkauft, sieht, dass nur einer der Beträge gilt.
    const [erster = 0] = faelle;
    t.schritte.forEach((s, i) => { if ((ist[i] ?? 0) > 0) assert.equal(s.entfaelltMitNachweis, (ereignisse[i]?.am ?? 0) > (STICHTAGE[erster] ?? 0) ? text(STICHTAGE[erster] ?? 0) : null, wo); });
  }
  // Der Zufall muss die Fälle auch treffen, um die es geht.
  for (const [was, anzahl] of Object.entries(gesehen)) assert.ok(anzahl > 100, `${was}: nur ${anzahl} Fälle`);
});
