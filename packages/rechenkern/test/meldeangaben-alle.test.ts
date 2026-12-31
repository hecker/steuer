/**
 * Alle Kombinationen der Angaben zum Meldezeitraum gegen eine zweite, einfach geschriebene Fassung der Regeln.
 * Grenzen 9.000 und 2.000 € stehen hier absichtlich noch einmal als Zahl. Alle Beträge erfunden.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { SteuernFehler, berechneSondervorauszahlung, berechneVoranmeldung, bestimmeVoranmeldungspflicht, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN } from "./hilfe.ts";

type Felder = Record<string, unknown>;
type Rhythmus = "monat" | "quartal" | "befreit";
const RHYTHMEN: Rhythmus[] = ["monat", "quartal", "befreit"];

const euro = (cent: number): string => `${cent < 0 ? "-" : ""}${Math.floor(Math.abs(cent) / 100)},${String(Math.abs(cent) % 100).padStart(2, "0")}`;
const zwei = (n: number): string => String(n).padStart(2, "0");
const wann = <T>(ja: boolean, felder: T): T | object => (ja ? felder : {});

/** null heißt Abbruch mit verständlicher Meldung. Jeder andere Fehler fällt auf. */
function oderAbbruch<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch (f) {
    if (f instanceof SteuernFehler && f.message.length > 20) return null;
    throw f;
  }
}

/** Beträge in Cent je Zeitraum. `summe` ist der Betrag, der ohne Kennzahl 39 herauskommen soll. */
function liste(art: string, vorjahr: number, ersterMonat: number, summe: number): Record<string, number> | null {
  const monate = Array.from({ length: 13 - ersterMonat }, (_, i) => ersterMonat + i);
  const verteilt = (ms: number[], gesamt: number): Record<string, number> => {
    const teil = Math.trunc(gesamt / ms.length);
    return Object.fromEntries(ms.map((m, i) => [`${vorjahr}-${zwei(m)}`, i === 0 ? gesamt - teil * (ms.length - 1) : teil]));
  };
  switch (art) {
    case "passt": return verteilt(monate, summe);
    case "weicht-ab": return verteilt(monate, 1_440_000);
    case "luecke": return verteilt(monate.filter((m) => m !== 11), summe);
    case "zwoelf-monate": return verteilt([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], summe);
    case "summe-null": return { ...verteilt(monate, 0), [`${vorjahr}-11`]: 30_000, [`${vorjahr}-12`]: -30_000 };
    case "quartale": return Object.fromEntries([1, 2, 3, 4].filter((q) => q * 3 >= ersterMonat).map((q) => [`${vorjahr}-Q${q}`, q === 4 ? summe : 0]));
    default: return null;
  }
}

const LISTEN = ["fehlt", "passt", "weicht-ab", "luecke", "zwoelf-monate", "summe-null", "quartale"];
const STEUERN = [undefined, -950_000, 0, 50_000, 300_000, 2_000_000];
/** Genau an, knapp unter und knapp über 2.000 und 9.000 €, auch geviertelt für drei Monate. 226.850 ist nach Monaten und nach Tagen (365/92) darüber. */
const GRENZFAELLE = [199_999, 200_000, 200_001, 899_999, 900_000, 900_001, 49_999, 50_001, 224_999, 225_000, 225_001, 226_849, 226_850];
const GRENZLISTEN = ["fehlt", "passt", "luecke", "quartale"];

test("Alle Kombinationen: Zeitraum, Rückfragen und Sondervorauszahlung wie nach den einfach geschriebenen Regeln", () => {
  let faelle = 0;
  for (const jahr of [2026, 2027]) for (const beginn of [null, `${jahr - 8}-04-01`, `${jahr - 2}-10-01`, `${jahr - 1}-10-01`, `${jahr}-03-01`]) {
    const beginnJahr = beginn === null ? null : Number(beginn.slice(0, 4));
    const imJahr = beginnJahr === jahr;
    const imVorjahr = beginnJahr === jahr - 1;
    const gruender = imJahr || imVorjahr;
    const ersterMonat = imVorjahr ? 10 : 1;
    for (const rhythmus of RHYTHMEN) for (const frei of [undefined, true, false]) for (const steuer of [...STEUERN, ...GRENZFAELLE]) for (const art of LISTEN) for (const abzug of [undefined, 0, 100_000]) for (const dauerfrist of [false, true]) {
      if (GRENZFAELLE.includes(steuer ?? 0) && (dauerfrist || abzug === 100_000 || !GRENZLISTEN.includes(art))) continue;
      const eintraege = liste(art, jahr - 1, ersterMonat, (imJahr ? 0 : (steuer ?? 0)) - (abzug ?? 0));
      const angaben = {
        ...wann(frei !== undefined, { nurSteuerfreieUmsaetze: frei }),
        ...wann(steuer !== undefined, { [imJahr ? "erwarteteSteuer" : "steuerVorjahr"]: euro(steuer ?? 0) }),
        ...wann(eintraege !== null, { voranmeldungenVorjahr: Object.fromEntries(Object.entries(eintraege ?? {}).map(([z, b]) => [z, euro(b)])) }),
        ...wann(abzug !== undefined, { sondervorauszahlungVorjahr: euro(abzug ?? 0) }),
      };
      const firma = { ...IST, voranmeldung: rhythmus, ...wann(beginn !== null, { gruendung: beginn }), ...wann(dauerfrist && rhythmus !== "befreit", { dauerfristverlaengerung: true }), ...wann(dauerfrist && rhythmus === "monat", { sondervorauszahlung: "100,00" }) };
      const fall = JSON.stringify({ jahr, firma, angaben });
      const { buchhaltung, hinweise, klaeren } = leseBuchhaltung(JSON.stringify({ format: "steuern-buchungen/1", jahr, firma, umsatzsteuerangaben: angaben, buchungen: [] }));
      const text = hinweise.join("\n");
      faelle++;

      // Was gilt?
      const zeitraeume = Object.keys(eintraege ?? {});
      const betraege = Object.values(eintraege ?? {});
      // § 18 Abs. 2 UStG: Es zählt die tatsächliche Steuer des Vorjahres (Satz 2). Nur bis 2026 zählen bei Gründern die erwartete und die umgerechnete Steuer (Satz 6).
      const bis2026 = jahr <= 2026;
      const jahressteuer = imJahr && !bis2026 ? 0 : steuer === undefined ? null : imVorjahr && bis2026 ? steuer * 4 : steuer;
      // Ob nach Monaten oder Tagen umgerechnet wird, ist offen. 01.10. bis 31.12. sind 92 Tage.
      const umrechnungOffen = imVorjahr && bis2026 && steuer !== undefined && steuer * 4 > 900_000 !== (steuer * 365) / 92 > 900_000;
      const nachBetrag = jahressteuer === null ? null : jahressteuer > 900_000 ? "monat" : "quartal";
      const steuerTrotzFrei = frei === true && [steuer, ...(imJahr ? [] : [abzug, ...betraege])].some((b) => (b ?? 0) !== 0);
      const immerMonat = jahr === 2027 && gruender && frei === false;
      const richtig = beginn === null || (gruender && frei === undefined) ? null
        : immerMonat ? "monat"
        : jahr === 2027 && gruender && steuerTrotzFrei && nachBetrag !== "monat" ? null
        : umrechnungOffen ? null
        : imJahr && frei === true && steuer === undefined ? "quartal"
        : nachBetrag;

      const pflicht = oderAbbruch(() => bestimmeVoranmeldungspflicht(buchhaltung));
      assert.equal(pflicht?.rhythmus ?? null, richtig, fall);
      if (pflicht) assert.ok(hinweise.every((h) => pflicht.hinweise.includes(h)), fall);

      // Passt die Datei nicht zum Ergebnis, sagt es jeder Befehl. „monat“ statt Quartal kann richtig sein, der Rest ist eine Rückfrage.
      if (pflicht) {
        const passt = rhythmus === "befreit" ? pflicht.befreiungMoeglich : rhythmus === richtig;
        const befreiungErlaubt = !immerMonat && (jahressteuer ?? 0) <= 200_000 && (!gruender || (frei === true && (steuer ?? 0) === 0));
        assert.equal(pflicht.befreiungMoeglich, befreiungErlaubt, fall);
        if (!passt) assert.ok(rhythmus === "monat" ? hinweise.length > 0 : klaeren.length > 0, fall);
      }
      if (steuerTrotzFrei) assert.match(text, /„nurSteuerfreieUmsaetze“ steht auf true, aber/, fall);

      // Lücken und Monate vor dem Beginn
      const gemeldet = new Set(zeitraeume.flatMap((z) => { const q = /-Q(\d)$/.exec(z); return q ? [1, 2, 3].map((i) => Number(q[1]) * 3 - 3 + i) : [Number(z.slice(5))]; }));
      const fehlend = eintraege === null || imJahr ? [] : Array.from({ length: 13 - ersterMonat }, (_, i) => ersterMonat + i).filter((m) => !gemeldet.has(m));
      for (const m of fehlend) assert.match(text, new RegExp(`fehlen: [^\\n]*${jahr - 1}-${zwei(m)}`), fall);
      const zuFrueh = imJahr ? zeitraeume : zeitraeume.filter((z) => !z.includes("Q") && Number(z.slice(5)) < ersterMonat);
      for (const z of zuFrueh) assert.ok(klaeren.some((k) => k.includes(z)), fall);

      // Stimmt alles, bleibt es still. Sonst steht irgendwo ein Hinweis.
      const zusammen = betraege.reduce((a, b) => a + b, abzug ?? 0);
      const listeStimmig = eintraege === null || (!imJahr && fehlend.length === 0 && zuFrueh.length === 0 && (steuer === undefined || zusammen === steuer) && !(art === "quartale" && (abzug ?? 0) > 0));
      // Ergäben die Voranmeldungen einen anderen Zeitraum als „steuerVorjahr“, ist das eine Rückfrage und nicht nur ein Hinweis.
      const ueberGrenze = (cent: number): boolean => cent * (imVorjahr && bis2026 ? 4 : 1) > 900_000;
      if (!imJahr && !(jahr === 2027 && gruender && frei !== true) && eintraege !== null && steuer !== undefined && fehlend.length === 0 && zuFrueh.length === 0 && ueberGrenze(zusammen) !== ueberGrenze(steuer)) {
        assert.ok(klaeren.some((k) => /ergeben (die Voranmeldungen|zusammen)/.test(k)), fall);
      }
      const vorjahrLeer = !imJahr || (eintraege === null && !abzug);
      if (pflicht && listeStimmig && vorjahrLeer && !steuerTrotzFrei && (rhythmus === "befreit" ? pflicht.befreiungMoeglich : rhythmus === richtig)) assert.equal(text, "", fall);
      if (!listeStimmig || !vorjahrLeer) assert.notEqual(text, "", fall);

      // Voranmeldung: rechnet immer, außer sie entfällt
      const zeitraum = rhythmus === "monat" ? `${jahr}-05` : `${jahr}-Q2`;
      const meldung = oderAbbruch(() => berechneVoranmeldung(buchhaltung, zeitraum));
      assert.equal(meldung === null, rhythmus === "befreit", fall);
      if (meldung) {
        assert.equal(Number(meldung.frist?.faellig.slice(5, 7)), (rhythmus === "monat" ? 6 : 7) + (dauerfrist ? 1 : 0), fall);
      }

      // Sondervorauszahlung
      if (jahr !== 2027) continue;
      const svz = oderAbbruch(() => berechneSondervorauszahlung(buchhaltung));
      if (svz) assert.ok(hinweise.every((h) => svz.hinweise.includes(h)), fall);
      if (rhythmus !== "monat") {
        assert.equal(svz?.noetig ?? null, richtig === "quartal" ? false : null, fall);
        continue;
      }
      const listeGenuegt = eintraege !== null && abzug !== undefined && fehlend.length === 0 && zuFrueh.length === 0 && !(art === "quartale" && abzug > 0);
      const [zaehler, nenner] = imJahr ? [steuer, 10] : [listeGenuegt ? zusammen * 12 : undefined, (13 - ersterMonat) * 11];
      const erwartet = beginn === null || zaehler === undefined ? null : Math.max(0, Math.round(zaehler / nenner));
      assert.equal(svz?.betragCent ?? null, erwartet, fall);
    }
  }
  assert.equal(faelle, 2 * 5 * 3 * 3 * (6 * 7 * 3 * 2 + 13 * 4 * 2));
});

test("Alle Kombinationen mit Sonderfall und bei Kleinunternehmern", () => {
  for (const sonderfall of ["vorratsgesellschaft", "firmenmantel", "umwandlung", "organschaft"]) for (const klein of [false, true]) {
    for (const jahr of [2026, 2027]) for (const beginn of [null, `${jahr - 8}-04-01`, `${jahr - 1}-10-01`, `${jahr}-03-01`]) for (const rhythmus of klein ? (["monat", "quartal"] as const) : RHYTHMEN) for (const frei of [undefined, true, false]) for (const steuer of STEUERN) {
      const firma: Felder = { ...(klein ? KLEIN : IST), rechtsform: "gmbh", voranmeldung: rhythmus, ...wann(beginn !== null, { gruendung: beginn }) };
      const angaben = { sonderfall, ...wann(frei !== undefined, { nurSteuerfreieUmsaetze: frei }), ...wann(steuer !== undefined, { [beginn?.startsWith(String(jahr)) ? "erwarteteSteuer" : "steuerVorjahr"]: euro(steuer ?? 0) }) };
      const fall = JSON.stringify({ jahr, firma, angaben });
      const { buchhaltung, hinweise, klaeren } = leseBuchhaltung(JSON.stringify({ format: "steuern-buchungen/1", jahr, firma, umsatzsteuerangaben: angaben, buchungen: [] }));
      const organschaft = sonderfall === "organschaft";
      const pflicht = oderAbbruch(() => bestimmeVoranmeldungspflicht(buchhaltung));
      const meldung = oderAbbruch(() => berechneVoranmeldung(buchhaltung, rhythmus === "monat" ? `${jahr}-05` : `${jahr}-Q2`));
      if (organschaft) {
        assert.ok(klaeren.some((k) => k.includes("organschaft")), fall);
        assert.deepEqual([pflicht, meldung], [null, null], fall);
      } else if (klein) {
        assert.deepEqual([hinweise, pflicht?.rhythmus], [[], "keine"], fall);
        assert.notEqual(meldung, null, fall);
      } else {
        assert.ok((rhythmus === "monat" ? hinweise : klaeren).some((h) => h.includes(sonderfall)), fall);
        assert.equal(pflicht, null, fall);
        assert.equal(meldung === null, rhythmus === "befreit", fall);
      }
      if (jahr === 2027 && (organschaft || !klein) && !(klein && rhythmus === "monat")) assert.equal(oderAbbruch(() => berechneSondervorauszahlung(buchhaltung)), null, fall);
    }
  }
});
