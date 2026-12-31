import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SteuernFehler, berechneEuer, berechneVoranmeldung, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, anlage, datei } from "./hilfe.ts";

/*
 * Zweite Fassung der Regeln zu Kauf, Statuswechsel und Abgang, unabhängig vom Rechenkern aus den Quellen geschrieben.
 * Sie zählt Monate einzeln, statt mit Zeiträumen zu rechnen, und fragt nur dann nach dem Stand beim Kauf,
 * wenn beide Antworten verschiedene Ergebnisse haben. Die Beträge sind so gewählt, dass nichts zu runden ist.
 * Teilt sie einen Irrtum mit dem Rechenkern, fällt er hier nicht auf. Dafür gibt es die Handrechnungen in abgang.test.ts.
 */
type Zuordnung = "ganz" | "anteilig" | "keine";
interface Fall {
  heute: "ist" | "soll" | "klein";
  damals: boolean | undefined;
  jahr: number;
  kauf: string;
  form: "linear" | "digital" | "gwg";
  nd: number;
  netto: number;
  kauffall: "inland-19" | "ohne-umsatzsteuer" | "eu-erwerb-19";
  abzug: boolean;
  nutzung: { betrieb: boolean; ust: Zuordnung } | null;
  weg: { art: "verkauf" | "entnahme" | "verschrottung"; datum: string; fall?: string; gezahlt?: string | null; gezahltKlein?: boolean; grund?: string } | null;
}
interface Ergebnis {
  kosten: number; afa: number; rest: number; erloes: number; steuerEuer: number; vorsteuer: number;
  /** Bemessungsgrundlage in Kennzahl 81 aller Voranmeldungen. null: Voranmeldung nicht möglich */
  kz81: number | null;
  offen: boolean;
}

const jahrAus = (d: string): number => +d.split("-")[0]!;
/** Monate seit Jahr 0 */
const monat = (d: string): number => jahrAus(d) * 12 + +d.split("-")[1]! - 1;
const tagAus = (d: string): number => +d.split("-")[2]!;

/** Ergebnis, wenn der Stand beim Kauf feststeht. null: Abbruch. `vergleich`: auch für Käufe, die das Programm nicht unterstützt */
function welt(f: Fall, kleinDamals: boolean, vergleich = false): Ergebnis | null {
  const kleinHeute = f.heute === "klein";
  const w = f.weg;
  const wegJahr = w ? jahrAus(w.datum) : Infinity;
  const n = f.nutzung;
  const betrieblich = n ? (n.betrieb ? 60 : 40) : 100;
  const satz = f.kauffall === "ohne-umsatzsteuer" ? 0 : 19;
  const steuer = f.netto * satz / 100;
  const aufRechnung = f.kauffall === "inland-19" ? steuer : 0;

  // Kauf: Wer ordnet dem Unternehmen zu, muss Vorsteuer abziehen dürfen.
  const durfte = !kleinDamals && f.abzug && satz > 0;
  if (kleinDamals && f.kauffall === "eu-erwerb-19" && !vergleich) return null;
  if (n && f.kauffall === "eu-erwerb-19") return null;
  if (n && n.ust !== "keine" && !durfte) return null;
  if (n && !n.betrieb && f.form === "gwg" && f.jahr < 2027) return null;
  const zugeordnet = n?.ust === "keine" ? 0 : n?.ust === "anteilig" ? betrieblich : 100;
  const abgezogen = durfte ? steuer * zugeordnet / 100 : 0;
  const kosten = f.netto + aufRechnung - (f.kauffall === "eu-erwerb-19" ? (kleinDamals ? -steuer : 0) : abgezogen);

  // Abschreibung Monat für Monat
  const start = monat(f.kauf);
  let afa = 0;
  let rest = kosten;
  if (f.form === "linear") {
    for (let i = 0; i < f.nd * 12; i++) {
      const m = start + i;
      if (m > f.jahr * 12 + 11 || (w && m > monat(w.datum))) break;
      rest -= kosten / (f.nd * 12);
      if (Math.floor(m / 12) === f.jahr) afa += kosten / (f.nd * 12);
    }
  } else {
    rest = 0;
    if (jahrAus(f.kauf) === f.jahr) afa = kosten;
  }
  if (wegJahr < f.jahr) afa = 0;
  const restbuchwert = wegJahr === f.jahr ? rest : 0;

  // Private Nutzung bei voller Zuordnung, je Monat
  let privat = 0;
  if (n?.ust === "ganz" && !kleinHeute) {
    const erster = start + (tagAus(f.kauf) > 16 ? 1 : 0);
    const letzter = w ? monat(w.datum) - (tagAus(w.datum) < 16 ? 1 : 0) : Infinity;
    for (let i = 0; i < f.nd * 12; i++) if (Math.floor((erster + i) / 12) === f.jahr && erster + i <= letzter) privat += f.netto * (100 - betrieblich) / 100 / (f.nd * 12);
  }

  let erloes = 0;
  let steuerAbgang = 0;
  let umsatz81 = 0;
  let voranmeldung = true;
  let offen = false;
  /** § 15a UStG: Vorsteuer, für die sich durch den Abgang oder den Wechsel etwas ändert */
  let betroffen = 0;
  const wechsel = kleinDamals !== kleinHeute;
  const nurOhneAbzug = !kleinDamals && !f.abzug && aufRechnung > 0;
  if (w?.grund && (f.damals === true || f.abzug || aufRechnung === 0)) return null;

  if (w?.art === "verkauf") {
    const kleinVerkauf = wegJahr === f.jahr || w.fall === "kein-umsatz" ? kleinHeute : w.fall === "kleinunternehmer";
    const privatInUst = n?.ust === "keine";
    if (w.fall === "kein-umsatz" ? !privatInUst : (w.fall === "kleinunternehmer") !== kleinVerkauf) return null;
    if (!kleinVerkauf && privatInUst && w.fall !== "kein-umsatz" && durfte) return null;
    if (w.fall === "steuerfrei-ohne-vorsteuer" && abgezogen > 0) return null;
    // Geld vor und Verkauf nach dem Wechsel: Nur die Voranmeldung ist nicht möglich.
    if (wegJahr > f.jahr && kleinVerkauf !== kleinHeute && w.gezahlt && jahrAus(w.gezahlt) === f.jahr) voranmeldung = false;
    // Geld in einem früheren Jahr: Nach einem Wechsel ist die Steuer nachzuholen oder zurückzuholen, das rechnet niemand.
    if (w.gezahltKlein !== undefined && jahrAus(w.gezahlt!) === f.jahr && w.gezahltKlein !== kleinHeute) return null;
    if (wegJahr === f.jahr && w.gezahlt && jahrAus(w.gezahlt) < f.jahr && (w.fall === "regel-19" || w.fall === "kleinunternehmer") && w.gezahltKlein !== kleinHeute) voranmeldung = false;
    // Preis: 1.000 € netto, bei anteiliger Zuordnung 1.190 € brutto für das ganze Gerät
    const mitSteuer = w.fall === "regel-19";
    const umsatz = n?.ust === "anteilig" ? 1190_00 * zugeordnet / 100 / (mitSteuer ? 1.19 : 1) : 1000_00;
    const ust = mitSteuer ? umsatz * 0.19 : 0;
    const gesamt = n?.ust === "anteilig" ? 1190_00 : umsatz + ust;
    if (w.gezahlt && jahrAus(w.gezahlt) === f.jahr) {
      steuerAbgang = ust;
      if (n?.betrieb !== false) erloes = gesamt - ust;
    }
    if (mitSteuer) {
      const fruehestens = w.gezahlt && w.gezahlt < w.datum ? w.gezahlt : w.datum;
      const entsteht = f.heute === "soll" ? fruehestens : w.gezahlt;
      if (entsteht && jahrAus(entsteht) === f.jahr) {
        if (kleinHeute) voranmeldung = false;
        umsatz81 += umsatz;
      }
    }
    if (wegJahr === f.jahr && w.fall !== "kein-umsatz" && w.fall !== "steuerfrei-ohne-vorsteuer") {
      if (kleinDamals && !kleinHeute) betroffen = steuer;
      if (!kleinDamals && kleinHeute) betroffen = abgezogen;
      if (!kleinDamals && !kleinHeute && nurOhneAbzug && w.grund !== "rechnung") betroffen = steuer;
    }
  }
  if (w?.art === "entnahme") {
    if (n && !n.betrieb && n.ust === "keine") return null;
    if (wegJahr === f.jahr) {
      if (n?.betrieb !== false) erloes = 900_00;
      if (kleinHeute) betroffen = kleinDamals ? 0 : abgezogen;
      else if (abgezogen > 0) {
        umsatz81 += 1000_00 * zugeordnet / 100;
        steuerAbgang = 190_00 * zugeordnet / 100;
      } else if (nurOhneAbzug) {
        if (!w.grund) return null;
        offen = w.grund === "rechnung";
      }
    }
  }

  if (betroffen > 1000_00 && w) {
    const jahre = f.form === "linear" ? Math.min(5, f.nd) : 5;
    const erster = start + (tagAus(f.kauf) > 16 ? 1 : 0);
    const alle = Array.from({ length: jahre * 12 }, (_, i) => erster + i);
    const geaendert = alle.filter((m) => m >= monat(w.datum));
    const noetig = [...new Set(geaendert.map((m) => Math.floor(m / 12)))].some((j) => {
      const monateDesJahres = alle.filter((m) => Math.floor(m / 12) === j);
      const anders = wechsel ? monateDesJahres.length : geaendert.filter((m) => Math.floor(m / 12) === j).length;
      return anders / monateDesJahres.length >= 0.1 || betroffen * anders / alle.length > 1000_00;
    });
    if (noetig) {
      if (f.form !== "digital" || monat(w.datum) < erster + 12) return null;
      offen = true;
    }
  }

  const rund = (x: number): number => Math.round(x);
  return {
    kosten: rund(kosten), afa: rund(afa), rest: rund(restbuchwert), erloes: rund(erloes), steuerEuer: rund(steuerAbgang + privat * 0.19),
    vorsteuer: jahrAus(f.kauf) === f.jahr ? rund(abgezogen) : 0,
    kz81: voranmeldung ? rund(umsatz81 + privat) : null, offen,
  };
}

const alsText = (e: Ergebnis | null, felder: (keyof Ergebnis)[]): string => (e ? JSON.stringify(felder.map((k) => e[k])) : "Abbruch");
const umsatzsteuer = (e: Ergebnis | null): string => alsText(e, ["kz81", "vorsteuer", "offen"]);
const gewinn = (e: Ergebnis | null): string => alsText(e, ["afa", "rest", "erloes", "steuerEuer"]);

/** Kann ein Wechsel in diesem Jahr eine Berichtigung nach § 15a UStG auslösen, auch ohne Abgang? */
function berichtigungMoeglich(f: Fall): boolean {
  if (f.kauffall === "ohne-umsatzsteuer" || f.netto * 0.19 <= 1000_00) return false;
  const erster = monat(f.kauf) + (tagAus(f.kauf) > 16 ? 1 : 0);
  return Array.from({ length: (f.form === "linear" ? Math.min(5, f.nd) : 5) * 12 }, (_, i) => Math.floor((erster + i) / 12)).includes(f.jahr);
}

/** Was das Programm tun muss: abbrechen, rechnen oder rechnen und auf die Annahme hinweisen. ohneEuer: Nur die EÜR bricht ab */
function erwartet(f: Fall): { ergebnis: Ergebnis | null; annahme: boolean; ohneEuer?: boolean } {
  const kleinHeute = f.heute === "klein";
  if (jahrAus(f.kauf) === f.jahr) return { ergebnis: f.damals !== undefined && f.damals !== kleinHeute ? null : welt(f, kleinHeute), annahme: false };
  if (f.damals !== undefined) return { ergebnis: welt(f, f.damals), annahme: false };
  // „ganz“ und „anteilig“ heißen, dass Vorsteuer abgezogen wurde. Beim Kleinunternehmer passt das nur mit ausdrücklicher Angabe.
  if (f.nutzung && f.nutzung.ust !== "keine") return { ergebnis: kleinHeute ? null : welt(f, false), annahme: false };
  // Wer einen anderen Grund für den fehlenden Abzug nennt, war nicht nur wegen der Kleinunternehmerregelung ohne Vorsteuer.
  if (f.weg?.grund && !kleinHeute) return { ergebnis: welt(f, false), annahme: false };
  const [mit, ohne] = [welt(f, false), welt(f, true, true)];
  const angenommen = kleinHeute ? welt(f, true) : mit;
  // Die Anschaffungskosten stehen im Anlageverzeichnis, auch wenn schon alles abgeschrieben ist.
  const nochDa = !f.nutzung && !(f.weg && jahrAus(f.weg.datum) < f.jahr);
  const imVerzeichnis = f.jahr < 2027 && f.form === "linear";
  if (f.weg && jahrAus(f.weg.datum) === f.jahr) {
    if (umsatzsteuer(mit) !== umsatzsteuer(ohne)) return { ergebnis: null, annahme: false };
    if (f.jahr < 2027 && gewinn(mit) !== gewinn(ohne)) return { ergebnis: angenommen, annahme: true, ohneEuer: true };
  }
  return { ergebnis: angenommen, annahme: nochDa && (imVerzeichnis || berichtigungMoeglich(f)) && angenommen !== null && mit?.kosten !== ohne?.kosten };
}

const euro = (cent: number): string => (cent / 100).toFixed(2).replace(".", ",");

function alsBuchung(f: Fall): Record<string, unknown> {
  const n = f.nutzung;
  const w = f.weg;
  const anteilig = n?.ust === "anteilig";
  const abgang = w && {
    art: w.art, datum: w.datum, ...(w.grund ? { keineVorsteuerWeil: w.grund } : {}),
    ...(w.art === "verkauf" ? { steuerfall: w.fall, zahlungsdatum: w.gezahlt, ...(w.gezahltKlein === undefined ? {} : { zahlungAlsKleinunternehmer: w.gezahltKlein }), ...(anteilig ? { brutto: "1190,00" } : { netto: "1000,00", ...(w.fall === "regel-19" ? { steuer: "190,00" } : {}) }) } : {}),
    ...(w.art === "entnahme" ? { einkaufspreis: "1000,00", ...(n?.betrieb === false ? {} : { teilwert: "900,00" }) } : {}),
  };
  const betrieblich = n?.betrieb ? 60 : 40;
  return anlage(f.kauf, {
    netto: euro(f.netto), steuerfall: f.kauffall, ...(f.kauffall === "inland-19" ? { steuer: euro(f.netto * 0.19), vorsteuerabzug: f.abzug } : {}),
    abschreibung: f.form === "digital" ? "digital-1-jahr" : f.form,
    ...(f.form === "linear" || (f.form === "gwg" && n) ? { nutzungsdauerJahre: f.nd } : {}),
    ...(f.damals === undefined ? {} : { kaufAlsKleinunternehmer: f.damals }),
    ...(n ? { gemischteNutzung: {
      gegenstand: "geraet", betrieblichProzent: betrieblich, einkommensteuer: n.betrieb ? "betrieb" : "privat", umsatzsteuer: n.ust,
      ...(n.ust === "ganz" ? { verteilungJahre: f.nd } : {}), ...(anteilig && jahrAus(f.kauf) < f.jahr ? { umsatzsteuerProzent: betrieblich } : {}),
    } } : {}),
    ...(abgang ? { abgang } : {}),
  });
}

function* faelle(jahr: number): Generator<Fall> {
  const formen = [{ form: "linear", nd: 3, netto: 720_00 }, { form: "linear", nd: 5, netto: 7200_00 }, { form: "digital", nd: 5, netto: 7200_00 }, { form: "gwg", nd: 3, netto: 720_00 }] as const;
  const nutzungen: Fall["nutzung"][] = [null, ...[true, false].flatMap((betrieb) => (["ganz", "anteilig", "keine"] as const).map((ust) => ({ betrieb, ust })))];
  const kaeufe = [{ kauffall: "inland-19", abzug: true }, { kauffall: "inland-19", abzug: false }, { kauffall: "ohne-umsatzsteuer", abzug: true }, { kauffall: "eu-erwerb-19", abzug: true }] as const;
  // Der erste Kauf läuft Ende 2025 aus, der zweite beginnt wegen § 45 UStDV erst im Folgemonat.
  for (const kauf of ["2021-01-10", "2022-03-20", "2025-07-10", "2026-03-20"]) for (const datum of [null, "2025-12-20", "2026-03-31", "2026-05-10", "2027-03-10"]) {
    if (jahrAus(kauf) > jahr || (datum && (datum < kauf || jahrAus(datum) > jahr + 1))) continue;
    for (const k of kaeufe) for (const heute of ["ist", "soll", "klein"] as const) for (const damals of [undefined, true, false]) {
      const wege: Fall["weg"][] = datum === null ? [null] : [{ art: "verschrottung", datum }];
      if (datum) for (const grund of k.kauffall === "inland-19" ? [undefined, "rechnung", "andere-gruende"] : [undefined]) {
        wege.push({ art: "entnahme", datum, ...(grund ? { grund } : {}) });
        for (const fall of ["regel-19", "kleinunternehmer", "kein-umsatz", "steuerfrei-ohne-vorsteuer", "ausland"]) for (const gezahlt of fall === "regel-19" || fall === "kleinunternehmer" ? [datum, "2026-04-15", ...(kauf < "2025-11-15" && datum.startsWith("2026-05") ? ["2025-11-15"] : []), null] : [datum]) {
          const vorher = gezahlt !== null && jahrAus(gezahlt) < jahrAus(datum) && gezahlt >= kauf;
          for (const gezahltKlein of vorher ? [undefined, true, false] : [undefined]) {
            wege.push({ art: "verkauf", datum, fall, gezahlt, ...(gezahltKlein === undefined ? {} : { gezahltKlein }), ...(grund ? { grund } : {}) });
          }
        }
      }
      for (const form of formen) for (const nutzung of nutzungen) for (const weg of wege) {
        // Weglassen, was nichts Neues prüft: Soll wirkt nur auf steuerpflichtige Verkäufe, unpassende Angaben brechen immer ab, 2027 gibt es keine EÜR.
        if (jahr === 2027 && nutzung?.betrieb === false) continue;
        if (heute === "soll" && weg?.fall !== "regel-19") continue;
        if (weg?.grund && k.abzug && (nutzung || damals === true)) continue;
        if (nutzung && nutzung.ust !== "keine" && (k.kauffall !== "inland-19" || !k.abzug || damals === true) && (form.nd !== 3 || weg?.gezahlt === null)) continue;
        yield { heute, damals, jahr, kauf, ...form, ...k, nutzung, weg };
      }
    }
  }
}

function pruefe(f: Fall): "gerechnet" | "abgebrochen" {
  const { ergebnis: soll, annahme, ohneEuer } = erwartet(f);
  let gelesen;
  try {
    gelesen = leseBuchhaltung(datei(f.jahr, f.heute === "klein" ? KLEIN : { ...IST, umsatzsteuer: f.heute }, [alsBuchung(f)]));
  } catch (fehler) {
    if (!(fehler instanceof SteuernFehler)) throw fehler;
    assert.equal(soll, null, `Grundloser Abbruch. ${fehler.message}`);
    return "abgebrochen";
  }
  assert.notEqual(soll, null, "Still gerechnet");
  if (!soll) return "abgebrochen";
  const { buchhaltung, hinweise } = gelesen;
  assert.equal(hinweise.some((h) => /kaufAlsKleinunternehmer/.test(h)), annahme, "Hinweis auf die Annahme");
  assert.equal(hinweise.some((h) => /Offen/.test(h)), soll.offen, "Offene Frage");

  const melde = () => [1, 2, 3, 4].flatMap((q) => berechneVoranmeldung(buchhaltung, `${f.jahr}-Q${q}`).positionen);
  if (soll.kz81 === null) assert.throws(melde, /vor der Kleinunternehmerregelung|„zahlungAlsKleinunternehmer“ fehlt|Das Geld kam am|dazwischen ein Wechsel/);
  else {
    const positionen = melde();
    const kz = (k: string): number => positionen.filter((p) => p.kennzahl === k).reduce((x, p) => x + p.summeAnteileCent, 0);
    assert.equal(kz("81"), soll.kz81, "Kennzahl 81");
    assert.equal(kz("66") + kz("61"), soll.vorsteuer, "Vorsteuer");
  }
  if (f.jahr === 2027) return "gerechnet";
  if (ohneEuer) {
    assert.throws(() => berechneEuer(buchhaltung), /„kaufAlsKleinunternehmer“ fehlt/);
    return "gerechnet";
  }
  const e = berechneEuer(buchhaltung);
  const c = (s: string): number => [...e.einnahmen, ...e.ausgaben].find((p) => p.schluessel === s)?.betragCent ?? 0;
  const gut = e.anlageverzeichnis[0];
  if (f.nutzung?.betrieb !== false) {
    assert.deepEqual([(gut?.afaCent ?? 0) + c("gwg"), c("restbuchwerte")], [soll.afa, soll.rest], "Abschreibung und Restbuchwert");
    if (gut) assert.equal(gut.anschaffungskostenCent, soll.kosten, "Kosten");
  }
  assert.deepEqual([c("anlagenabgang"), c("vereinnahmteUmsatzsteuer")], [soll.erloes, soll.steuerEuer], "Einnahmen");
  return "gerechnet";
}

describe("Abgang und Statuswechsel: alle Kombinationen gegen eine zweite Fassung der Regeln", () => {
  for (const jahr of [2025, 2026, 2027]) {
    it(`${jahr}`, (t) => {
      const zahl = { gerechnet: 0, abgebrochen: 0 };
      for (const f of faelle(jahr)) {
        try {
          zahl[pruefe(f)]++;
        } catch (fehler) {
          throw new Error(`${JSON.stringify(f)}
${String(fehler)}`);
        }
      }
      t.diagnostic(`${jahr}: ${zahl.gerechnet} gerechnet, ${zahl.abgebrochen} abgebrochen`);
      assert.ok(zahl.gerechnet > 1000 && zahl.abgebrochen > 1000);
    });
  }
});
