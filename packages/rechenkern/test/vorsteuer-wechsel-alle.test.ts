import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SteuernFehler, berechneEuer, berechneVoranmeldung, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, ausgabe, datei } from "./hilfe.ts";

/*
 * Zweite Fassung der Regeln zur Vorsteuer rund um einen Wechsel, unabhängig vom Rechenkern aus § 13b, § 15 UStG und UStAE 15.1, 15.3 geschrieben.
 * Sie kennt keine unbekannten Angaben: Sie spielt jede Vorgeschichte durch, die zu den Angaben passt, und rechnet jede ganz aus.
 * Kommt überall dasselbe heraus, muss das Programm genau das rechnen. Sonst muss es fragen. Ein grundloser Abbruch ist auch ein Fehler.
 */
type Art = "inland" | "13b-eu" | "13b-drittland" | "eu-erwerb";
interface Fall {
  jahr: number;
  heute: "ist" | "soll" | "klein";
  angabe: "keine" | "immer" | "neujahr" | "mitte" | "vorjahr" | boolean;
  art: Art;
  netto: number;
  gutschrift: boolean;
  leistung: string;
  rechnung: string;
  zahlung: string | null;
}
/** War die Firma an dem Tag Kleinunternehmer? `original`: beim Kauf, zu dem eine Gutschrift gehört */
interface Vorgeschichte { klein: (tag: string) => boolean; original: boolean }
interface Quartal { bemessung: number; steuer: number; vorsteuer: number }

const jahrAus = (t: string): number => Number(t.split("-")[0]);
const quartal = (t: string): number => jahrAus(t) * 4 + Math.ceil(Number(t.split("-")[1]) / 3) - 1;

function vorgeschichten(f: Fall): Vorgeschichte[] {
  const heute = f.heute === "klein";
  const beide = [true, false];
  const mach = (vorvorjahr: boolean, vorjahr: (t: string) => boolean, original: boolean): Vorgeschichte => ({
    original, klein: (t) => (jahrAus(t) >= f.jahr ? heute : jahrAus(t) === f.jahr - 1 ? vorjahr(t) : vorvorjahr),
  });
  const alle = (vv: boolean[], v: ((t: string) => boolean)[], o: boolean[]): Vorgeschichte[] => vv.flatMap((a) => v.flatMap((b) => o.map((c) => mach(a, b, c))));
  switch (f.angabe) {
    case "keine": return alle(beide, beide.map((x) => () => x), beide);
    case "immer": return alle([heute], [() => heute], [heute]);
    case "neujahr": return alle(beide, [() => !heute], beide);
    case "mitte": return alle(beide, [(t) => (t < `${f.jahr - 1}-12-15` ? !heute : heute)], beide);
    case "vorjahr": return alle([!heute], [() => heute], beide);
    default: {
      const v = f.angabe;
      // Bei EU-Ware sagt die Angabe nur etwas über den Tag der Lieferung, nicht über den der Rechnung.
      // Bei Vorauszahlung sagt sie nur etwas über den Tag der Zahlung. Bei Leistung und Rechnung kann es anders gewesen sein.
      if (f.art === "inland" && !f.gutschrift && f.zahlung && f.zahlung < f.leistung) return alle(beide, beide.map((x) => () => x), [v]).filter((w) => w.klein(f.zahlung!) === v);
      return f.art === "eu-erwerb" && !f.gutschrift && jahrAus(f.leistung) >= f.jahr ? alle(beide, beide.map((x) => () => x), [v]) : alle([v], [() => v], [v]);
    }
  }
}

const letzterTagDesFolgemonats = (t: string): string => {
  const [j, m] = t.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(j, m + 1, 0)).toISOString().slice(0, 10);
};

/** Darf die Steuer aus dem Kauf als Vorsteuer abgezogen werden, und wann? Dazu der Tag, an dem Käufer selbst Steuer schulden. */
function kauf(f: Fall, v: Vorgeschichte): { schuld: string | null; abzugAm: string; abzug: boolean } {
  const { leistung: l, rechnung: r, zahlung: z } = f;
  if (f.gutschrift) return { schuld: f.art === "inland" ? null : l, abzugAm: l, abzug: !v.original };
  const voraus = z !== null && z < l && f.art !== "eu-erwerb";
  const rechnungOderFrist = [r, letzterTagDesFolgemonats(l)].sort()[0]!;
  if (f.art === "eu-erwerb") return { schuld: rechnungOderFrist, abzugAm: rechnungOderFrist, abzug: !v.klein(l) };
  const geschehen = voraus ? z : l;
  if (f.art === "inland") {
    const abzugAm = [r, geschehen].sort()[1]!;
    // Vor der Leistung sind Zahlung und Rechnung nötig. Fehlt bis dahin eines, entscheidet der Tag der Leistung.
    const abzug = !voraus ? !v.klein(l) : !v.klein(z) && !v.klein(r < l ? abzugAm : l);
    return { schuld: null, abzugAm, abzug };
  }
  const schuld = f.art === "13b-eu" ? geschehen : voraus ? [rechnungOderFrist, z].sort()[0]! : rechnungOderFrist;
  return { schuld, abzugAm: [schuld, geschehen].sort()[1]!, abzug: !v.klein(geschehen) };
}

/** null: Das Programm soll abbrechen, weil es den Fall nicht rechnet. */
function meldung(f: Fall, v: Vorgeschichte, q: number): Quartal | null {
  const { schuld, abzugAm, abzug } = kauf(f, v);
  const heuteKlein = f.heute === "klein";
  const steuer = f.netto * 0.19;
  const erwerb = f.art === "eu-erwerb";
  const schuldet = schuld !== null && quartal(schuld) === q;
  const ziehtAb = abzug && quartal(abzugAm) === q;
  // Als Kleinunternehmer bezahlt, normal besteuert geliefert, Rechnung wieder als Kleinunternehmer: nicht geregelt
  if (heuteKlein && f.art === "inland" && !f.gutschrift && f.zahlung && f.zahlung < f.leistung && f.rechnung >= f.leistung && quartal(f.rechnung) === q && v.klein(f.zahlung) && !v.klein(f.leistung)) return null;
  if (heuteKlein && (ziehtAb || (erwerb && schuldet))) return null;
  if (erwerb && schuldet && (f.gutschrift ? v.original : v.klein(f.leistung))) return null;
  if (!f.gutschrift && jahrAus(f.leistung) === f.jahr && quartal(f.leistung) === q) {
    // Rechnung noch als Kleinunternehmer, EU-Ware erst danach: Zeitraum nicht geregelt
    if (erwerb && jahrAus(f.rechnung) < f.jahr && v.klein(f.rechnung)) return null;
    // § 15a UStG: Bei Zahlung galt etwas anderes als bei Leistung. Über 6.000 € gehört das in die Voranmeldung.
    if (!erwerb && f.zahlung && f.zahlung < f.leistung && steuer > 6000 && abzug === heuteKlein) return null;
  }
  return { bemessung: schuldet ? f.netto : 0, steuer: schuldet ? steuer : 0, vorsteuer: ziehtAb ? steuer : 0 };
}

/** Kosten und gezahlte Vorsteuer in der EÜR */
function inEuer(f: Fall, v: Vorgeschichte): { kosten: number; vorsteuer: number } {
  if (!f.zahlung || jahrAus(f.zahlung) !== f.jahr) return { kosten: 0, vorsteuer: 0 };
  if (f.art !== "inland") return { kosten: f.netto, vorsteuer: 0 };
  return kauf(f, v).abzug ? { kosten: f.netto, vorsteuer: f.netto * 0.19 } : { kosten: f.netto * 1.19, vorsteuer: 0 };
}

const einig = <T>(ergebnisse: T[]): T | "verschieden" => (new Set(ergebnisse.map((e) => JSON.stringify(e))).size === 1 ? ergebnisse[0]! : "verschieden");

function* faelle(jahr: number): Generator<Fall> {
  const [a, b, c] = [jahr - 2, jahr - 1, jahr];
  for (const heute of ["ist", "soll", "klein"] as const) for (const angabe of ["keine", "immer", "neujahr", "mitte", "vorjahr", true, false] as const)
  for (const art of ["inland", "13b-eu", "13b-drittland", "eu-erwerb"] as const) for (const [netto, gutschrift] of [[1000, false], [40000, false], [-1000, true]] as const)
  for (const leistung of [`${a}-11-20`, `${b}-12-20`, `${c}-02-10`, `${c}-05-10`, `${c + 1}-01-15`]) for (const rechnung of [`${b}-12-10`, `${b}-12-28`, `${c}-01-20`, `${c}-05-20`]) for (const zahlung of [`${a}-10-01`, `${b}-12-05`, `${b}-12-29`, `${c}-03-05`, null]) {
    if (heute === "soll" && jahr !== 2026) continue;
    // Ein Wechsel mitten im Jahr geht nur zur normalen Besteuerung. Gutschriften zählen am Tag der Änderung, die liegt im Jahr.
    if (angabe === "mitte" && heute === "klein") continue;
    if (gutschrift && (jahrAus(leistung) !== jahr || zahlung?.startsWith(`${a}`))) continue;
    yield { jahr, heute, angabe, art, netto, gutschrift, leistung, rechnung, zahlung };
  }
}

const euro = (betrag: number): string => betrag.toFixed(2).replace(".", ",");
const cent = (betrag: number): number => Math.round(betrag * 100) || 0;

function pruefe(f: Fall): "gerechnet" | "abgebrochen" {
  const welten = vorgeschichten(f);
  const amKauftag = f.zahlung && f.zahlung < f.leistung && f.art !== "eu-erwerb" ? f.zahlung : f.leistung;
  const falscheAngabe = typeof f.angabe === "boolean" && !f.gutschrift && jahrAus(amKauftag) >= f.jahr && f.angabe !== (f.heute === "klein");
  // Mit der Erwerbsschwelle rechnet das Programm nicht, deshalb liest es solche Käufe von Kleinunternehmern gar nicht erst.
  const schwelle = f.heute === "klein" && f.art === "eu-erwerb" && welten.some((v) => (f.gutschrift ? v.original : v.klein(f.leistung)));
  const seit = { immer: "immer", neujahr: `${f.jahr}-01-01`, mitte: `${f.jahr - 1}-12-15`, vorjahr: `${f.jahr - 1}-01-01`, keine: undefined }[f.angabe as string];
  const firma = { ...(f.heute === "klein" ? KLEIN : { ...IST, umsatzsteuer: f.heute }), ...(seit ? { umsatzsteuerSeit: seit } : {}) };
  const lies = () => leseBuchhaltung(datei(f.jahr, firma, [ausgabe(`${f.art}-19`, f.leistung, {
    netto: euro(f.netto), ...(f.art === "inland" ? { steuer: euro(f.netto * 0.19) } : {}), rechnungsdatum: f.rechnung, zahlungsdatum: f.zahlung,
    ...(f.gutschrift ? { korrektur: true, rechnungBezahlt: false } : {}), ...(typeof f.angabe === "boolean" ? { kaufAlsKleinunternehmer: f.angabe } : {}),
  })]));
  if (falscheAngabe || schwelle) {
    assert.throws(lies, SteuernFehler, "Still gelesen");
    return "abgebrochen";
  }
  const { buchhaltung, hinweise } = lies();
  const gefragt = hinweise.some((h) => /Seit wann gilt für dich|Warst du (damals|an dem Tag) Kleinunternehmer/.test(h));

  let abbruch = false;
  for (const q of [1, 2, 3, 4]) {
    const soll = einig(welten.map((v) => meldung(f, v, f.jahr * 4 + q - 1)));
    const rechne = () => berechneVoranmeldung(buchhaltung, `${f.jahr}-Q${q}`);
    if (soll === null || soll === "verschieden") {
      abbruch = true;
      assert.throws(rechne, SteuernFehler, `Q${q}: Still gerechnet`);
      if (soll === "verschieden") assert.ok(gefragt, `Q${q}: Die Frage fehlt schon beim Lesen`);
      continue;
    }
    const p = rechne().positionen;
    const kz = (...k: string[]): number => p.filter((x) => k.includes(x.kennzahl)).reduce((s, x) => s + x.summeAnteileCent, 0);
    assert.deepEqual([kz("46", "84", "89"), kz("47", "85") + (f.art === "eu-erwerb" ? kz("89") * 0.19 : 0), kz("66", "61", "67")], [soll.bemessung, soll.steuer, soll.vorsteuer].map(cent), `Q${q}`);
  }

  if (f.jahr < 2027) {
    const soll = einig(welten.map((v) => inEuer(f, v)));
    const e = berechneEuer(buchhaltung);
    const c = (s: string): number => e.ausgaben.find((p) => p.schluessel === s)?.betragCent ?? 0;
    // Fehlt die Angabe, rechnet die EÜR mit dem Stand von heute und sagt das.
    const wieHeute: Vorgeschichte = { klein: () => f.heute === "klein", original: f.heute === "klein" };
    if (soll === "verschieden") assert.ok(gefragt, "EÜR ohne Hinweis");
    const { kosten, vorsteuer } = soll === "verschieden" ? inEuer(f, wieHeute) : soll;
    assert.deepEqual([c("uebrige"), c("vorsteuer")], [cent(kosten), cent(vorsteuer)], "EÜR");
  }
  if (f.angabe === "immer") assert.ok(!gefragt, "Frage trotz Antwort");
  return abbruch ? "abgebrochen" : "gerechnet";
}

describe("Vorsteuer rund um einen Wechsel: alle Reihenfolgen gegen eine zweite Fassung der Regeln", () => {
  for (const jahr of [2025, 2026, 2027]) {
    it(`${jahr}`, (t) => {
      const zahl = { gerechnet: 0, abgebrochen: 0 };
      for (const f of faelle(jahr)) {
        try {
          zahl[pruefe(f)]++;
        } catch (fehler) {
          throw new Error(`${JSON.stringify(f)}\n${String(fehler)}`);
        }
      }
      t.diagnostic(`${jahr}: ${zahl.gerechnet} gerechnet, ${zahl.abgebrochen} abgebrochen`);
      assert.ok(zahl.gerechnet > 1000 && zahl.abgebrochen > 1000);
    });
  }
});
