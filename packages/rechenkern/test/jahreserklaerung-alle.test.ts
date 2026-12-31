/**
 * Alle Kombinationen der Angaben zur Jahreserklärung gegen eine zweite, einfach geschriebene Fassung der Regeln.
 * Sätze und Fristen stehen hier absichtlich noch einmal als Zahl. Alle Beträge erfunden.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { JAHR_AUSSCHLUESSE, SteuernFehler, type Umsatzsteuerjahreserklaerung, berechneJahreserklaerung, berechneVoranmeldung, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, ausgabe, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const zwei = (n: number): string => String(n).padStart(2, "0");
const euro = (cent: number): string => `${cent < 0 ? "-" : ""}${Math.floor(Math.abs(cent) / 100)},${zwei(Math.abs(cent) % 100)}`;
const NEIN = Object.fromEntries(Object.keys(JAHR_AUSSCHLUESSE).map((f) => [f, false]));

/** Umsatz je Monat 1.000,60 € zu 19 % (190,11 €), Vorsteuer 10,00 €. § 13b im Mai: 100,60 € × 19 % = 19,11 €. */
const vorauszahlung = (monate: number[], klein: boolean, mit13b: boolean): number => {
  const mai = mit13b && monate.includes(5);
  if (klein) return mai ? 1911 : 0;
  return Math.floor((monate.length * 100_060) / 100) * 19 - monate.length * 1000; // § 13b hebt sich mit der Vorsteuer auf
};

type Meldung = "fehlt" | "passt" | "luecke" | "null" | "anderer-rhythmus" | "weicht-ab" | "leer";
const MELDUNGEN: Meldung[] = ["fehlt", "passt", "luecke", "null", "anderer-rhythmus", "weicht-ab", "leer"];
const LAUFZEITEN: [number, number][] = [[1, 12], [10, 12], [1, 7], [5, 5], [2, 11]];

test("Alle Kombinationen: Jahressteuer, Soll, Rest, Frist und Abbruch wie nach den einfach geschriebenen Regeln", () => {
  let gerechnet = 0;
  let abgebrochen = 0;
  for (const jahr of [2026, 2027]) for (const art of ["ist", "soll", "kleinunternehmer"]) for (const rhythmus of ["monat", "quartal", "befreit"]) for (const [von, bis] of LAUFZEITEN) for (const abzug of ["keiner", "fehlt", 0, 5000] as const)
    for (const meldung of MELDUNGEN) for (const mit13b of [false, true]) for (const festgesetzt of [null, 0, 77_700]) for (const fragen of ["nein", "fehlt", "ja"]) for (const zusatz of [undefined, "abgeben", "befreiungBestaetigt"]) {
      const klein = art === "kleinunternehmer";
      if (klein && rhythmus === "befreit") continue; // bricht schon beim Lesen ab
      if (abzug !== "keiner" && rhythmus !== "monat") continue;
      if (festgesetzt !== null && (fragen !== "nein" || zusatz)) continue;
      const monate = Array.from({ length: bis - von + 1 }, (_, i) => von + i);
      const tag = (m: number): string => `${jahr}-${zwei(m)}-15`;
      const buchungen = [
        ...monate.map((m) => (klein ? einnahme("kleinunternehmer", tag(m), { netto: "1000,60" }) : einnahme("regel-19", tag(m), { netto: "1000,60", steuer: "190,11" }))),
        ...(klein ? [] : monate.map((m) => ausgabe("inland-19", tag(m), { netto: "52,63", steuer: "10,00" }))),
        ...(mit13b ? [ausgabe("13b-eu-19", tag(5), { netto: "100,60" })] : []),
      ];
      const maiAktiv = monate.includes(5);
      if (mit13b && !maiAktiv) continue;

      // Gemeldete Zeiträume: Schlüssel, Monate, Betrag
      const inQuartalen = (rhythmus !== "monat") !== (meldung === "anderer-rhythmus");
      const alle = inQuartalen ? [1, 4, 7, 10].map((m) => ({ s: `${jahr}-Q${(m + 2) / 3}`, ms: [m, m + 1, m + 2] })) : Array.from({ length: 12 }, (_, i) => ({ s: `${jahr}-${zwei(i + 1)}`, ms: [i + 1] }));
      const svz = typeof abzug === "number" ? abzug : 0;
      let eintraege = alle.flatMap(({ s, ms }) => {
        const eigene = ms.filter((m) => monate.includes(m));
        return eigene.length === 0 ? [] : [{ s, eigene, betrag: vorauszahlung(eigene, klein, mit13b) - (eigene.includes(bis) ? svz : 0) as number | null }];
      });
      const letzte = eintraege.at(-1);
      if (meldung === "luecke") eintraege = eintraege.filter((e) => e !== (klein ? eintraege.find((x) => x.eigene.includes(5)) : letzte));
      if (meldung === "null" && letzte) letzte.betrag = null;
      if (meldung === "weicht-ab" && letzte) letzte.betrag = (letzte.betrag ?? 0) + 1234;
      if (meldung === "fehlt" || meldung === "leer") eintraege = [];

      const firma = {
        ...(klein ? KLEIN : IST), umsatzsteuer: art, voranmeldung: rhythmus, gruendung: von === 1 ? `${jahr - 5}-01-01` : `${jahr}-${zwei(von)}-01`,
        ...(bis === 12 ? {} : { ende: `${jahr}-${zwei(bis)}-${zwei(new Date(Date.UTC(jahr, bis, 0)).getUTCDate())}` }),
        ...(abzug === "keiner" ? {} : { dauerfristverlaengerung: true }), ...(typeof abzug === "number" ? { sondervorauszahlung: euro(abzug) } : {}),
      };
      const umsatzsteuerjahr = {
        ...(meldung === "fehlt" ? {} : { voranmeldungen: Object.fromEntries(eintraege.map((e) => [e.s, e.betrag === null ? null : euro(e.betrag)])) }),
        ...(festgesetzt === null ? {} : { festgesetzt: euro(festgesetzt) }), ...(zusatz ? { [zusatz]: true } : {}),
        ...(fragen === "fehlt" ? {} : { trifftZu: fragen === "ja" ? { ...NEIN, wechsel: true } : NEIN }),
      };
      const fall = JSON.stringify({ jahr, firma, umsatzsteuerjahr, mit13b });
      let e: Umsatzsteuerjahreserklaerung | null = null;
      let grund = "";
      try {
        const roh = JSON.parse(datei(jahr, firma, buchungen)) as Felder;
        e = berechneJahreserklaerung(leseBuchhaltung(JSON.stringify({ ...roh, umsatzsteuerjahr })).buchhaltung);
      } catch (f) {
        if (!(f instanceof SteuernFehler)) throw f;
        grund = f.message;
      }

      // Zweite Fassung der Regeln
      const gemeldet = eintraege.reduce((s, x) => s + (x.betrag ?? 0), 0);
      const noetig = !klein || mit13b || zusatz === "abgeben";
      const abgedeckt = new Set(eintraege.flatMap((x) => x.eigene));
      const pflicht = rhythmus === "befreit" ? [] : !klein ? monate : mit13b ? (rhythmus === "monat" ? [5] : [4, 5, 6].filter((m) => monate.includes(m))) : [];
      const luecke = pflicht.some((m) => !abgedeckt.has(m));
      // 2027 meldet jeder im Jahr des Beginns je Monat, eine Befreiung gibt es im Jahr des Beginns nie.
      const befreitUnklar = rhythmus === "befreit" && von > 1 && zusatz !== "befreiungBestaetigt";
      const soll = festgesetzt ?? gemeldet + svz;
      const muster = fragen === "ja" ? /„wechsel“ ist true/
        : noetig && fragen === "fehlt" ? /„wechsel“ fehlt/
        : !klein && zusatz === "abgeben" ? /nur für Kleinunternehmer/
        : !noetig ? (gemeldet !== 0 || (festgesetzt ?? 0) !== 0 ? /keine Umsatzsteuer, gemeldet oder festgesetzt/ : null)
        : befreitUnklar ? /befreiungBestaetigt/
        : festgesetzt === null && abzug === "fehlt" ? /„sondervorauszahlung“ fehlt/
        : festgesetzt === null && luecke ? /In „voranmeldungen“ fehlen/
        : null;
      if (muster) {
        assert.match(grund, muster, fall);
        abgebrochen++;
        continue;
      }
      assert.ok(e, `${grund}\n${fall}`);
      gerechnet++;
      assert.equal(e.abgabe.noetig, noetig, fall);
      if (!noetig) {
        assert.deepEqual([e.frist, e.restCent, e.positionen.length], [null, 0, 0], fall);
        continue;
      }
      const steuer = vorauszahlung(monate, klein, mit13b);
      assert.deepEqual([e.jahressteuerCent, e.vorauszahlungssoll.summeCent, e.restCent], [steuer, soll, steuer - soll], fall);
      const frist = { 12: jahr === 2026 ? "2027-08-02" : "2028-07-31", 7: jahr === 2026 ? "2026-08-31" : "2027-08-31", 5: jahr === 2026 ? "2026-06-30" : "2027-06-30", 11: jahr === 2026 ? "2026-12-31" : "2027-12-31" }[bis];
      assert.equal(e.frist?.faellig, frist, fall);
      if (festgesetzt !== null) continue;
      // Die drei Teile ergeben immer genau den Rest, und die Erklärung schweigt nie, wenn einer bleibt.
      assert.ok(e.aufteilung, fall);
      assert.equal(e.aufteilung.rundungCent + e.aufteilung.abweichungenCent + e.aufteilung.ohneMeldungCent, e.restCent, fall);
      assert.ok(e.erklaerung.length > 0, fall);
      if (meldung === "passt" || meldung === "anderer-rhythmus") assert.deepEqual([e.aufteilung.abweichungenCent, e.aufteilung.ohneMeldungCent, e.aufteilung.rundungCent], [0, 0, e.restCent], fall);
      if (meldung === "weicht-ab" && letzte) assert.deepEqual(e.vergleich.filter((p) => p.abweichungCent !== 0).map((p) => [p.zeitraum.schluessel, p.abweichungCent]), [[letzte.s, -1234]], fall);
    }
  assert.ok(gerechnet > 1500 && abgebrochen > 1500, `${gerechnet} gerechnet, ${abgebrochen} abgebrochen`);
});

test("Ende der Dauerfristverlängerung in jedem Monat, mit und ohne Angabe, mit und ohne vergessenen Umsatz", () => {
  // Jeder Monat 1.000 € Umsatz: 190,00. Sondervorauszahlung 50,00. Vergessen: ein Umsatz von 100 € = 19,00.
  const SVZ = 5000;
  let faelle = 0;
  for (let ende = 1; ende <= 12; ende++) for (const angabe of ["richtig", "fehlt", "keine Verlängerung", "bestätigt keine"]) for (let vergessen = 0; vergessen <= 12; vergessen++) {
    const abweichung = Array.from({ length: 12 }, (_, i) => (i + 1 === vergessen ? 1900 : 0));
    const buchungen = abweichung.flatMap((a, i) => [einnahme("regel-19", `2026-${zwei(i + 1)}-10`, { netto: "1000,00", steuer: "190,00" }), ...(a ? [einnahme("regel-19", `2026-${zwei(i + 1)}-11`, { netto: "100,00", steuer: "19,00" })] : [])]);
    const voranmeldungen = Object.fromEntries(abweichung.map((_, i) => [`2026-${zwei(i + 1)}`, euro(19000 - (i + 1 === ende ? SVZ : 0))]));
    const mit = angabe === "richtig" || angabe === "fehlt";
    const firma = { ...IST, umsatzsteuer: "soll", voranmeldung: "monat", ...(mit ? { dauerfristverlaengerung: true, sondervorauszahlung: euro(SVZ) } : {}), ...(angabe === "richtig" ? { dauerfristverlaengerungBis: `2026-${zwei(ende)}` } : {}) };
    const angaben = { trifftZu: NEIN, voranmeldungen, ...(angabe === "bestätigt keine" ? { keineSondervorauszahlung: true } : {}) };
    const rechne = () => berechneJahreserklaerung(leseBuchhaltung(JSON.stringify({ ...JSON.parse(datei(2026, firma, buchungen)) as Felder, umsatzsteuerjahr: angaben })).buchhaltung);
    const fall = `Ende ${ende}, ${angabe}, vergessen ${vergessen}`;
    faelle++;
    if (angabe === "keine Verlängerung") {
      assert.throws(rechne, /Hattest du 2026.*Dauerfristverlängerung/, fall);
      continue;
    }
    const e = rechne();
    const fehlt = vergessen ? 1900 : 0;
    assert.equal(e.restCent, fehlt + (mit ? 0 : SVZ), fall);
    const abzug = angabe === "richtig" ? ende : angabe === "fehlt" ? 12 : 0;
    const erwartet = abweichung.map((a, i) => a + (i + 1 === ende ? SVZ : 0) - (i + 1 === abzug ? SVZ : 0));
    assert.deepEqual(e.vergleich.map((p) => p.abweichungCent), erwartet, fall);
    const paragraf = e.hinweise.find((h) => /§ 153/.test(h)) ?? null;
    const klaeren = e.erklaerung.some((x) => /„dauerfristverlaengerungBis“/.test(x));
    const unsicher = angabe === "fehlt" && ende < 12;
    if (unsicher && !vergessen) assert.ok(paragraf === null && klaeren, fall);
    else if (unsicher) assert.ok(paragraf?.startsWith("Klär zuerst"), `${fall}: ${paragraf}`);
    else assert.equal(paragraf?.startsWith("Für mindestens") ?? false, fehlt > 0 || !mit, fall);
    if (unsicher) assert.ok(klaeren, fall);
  }
  assert.equal(faelle, 12 * 4 * 13);
});

test("Jede Teilmenge vergessener Buchungen: „passt“ steht nur da, wenn wirklich jede Kennzahl passt", () => {
  // Drei Paare, die sich an Kennzahl 83 genau aufheben: 190,00 gegen 190,00, 70,00 gegen 70,00, § 13b gegen seine Vorsteuer.
  const alle = [
    einnahme("regel-19", "2026-02-10", { netto: "1000,00", steuer: "190,00" }), ausgabe("inland-19", "2026-02-11", { netto: "1000,00", steuer: "190,00" }),
    einnahme("regel-7", "2026-02-12", { netto: "1000,00", steuer: "70,00" }), ausgabe("inland-7", "2026-02-13", { netto: "1000,00", steuer: "70,00" }),
    ausgabe("13b-eu-19", "2026-02-14", { netto: "100,00" }), einnahme("eu-leistung", "2026-02-15", { netto: "500,00", ustIdKunde: "ATU12345678" }),
  ].map((b, i) => ({ id: `x${i}`, ...b }));
  const firma = { ...IST, umsatzsteuer: "soll" };
  const leer = { betrag: "0,00", kennzahlen: {} };
  let verdeckt = 0;
  for (let maske = 0; maske < 64; maske++) for (const mitKennzahlen of [false, true]) {
    const gemeldet = berechneVoranmeldung(leseBuchhaltung(datei(2026, firma, alle.filter((_, i) => maske & (1 << i)))).buchhaltung, "2026-Q1");
    const kennzahlen = Object.fromEntries(gemeldet.positionen.filter((p) => p.kennzahl !== "83").map((p) => [p.kennzahl, p.eingabe]));
    const betrag = euro(gemeldet.vorauszahlungCent);
    const voranmeldungen = mitKennzahlen ? { "2026-Q1": { betrag, kennzahlen }, "2026-Q2": leer, "2026-Q3": leer, "2026-Q4": leer } : { "2026-Q1": betrag, "2026-Q2": "0,00", "2026-Q3": "0,00", "2026-Q4": "0,00" };
    const e = berechneJahreserklaerung(leseBuchhaltung(JSON.stringify({ ...JSON.parse(datei(2026, firma, alle)) as Felder, umsatzsteuerjahr: { trifftZu: NEIN, voranmeldungen } })).buchhaltung);
    const passt = e.erklaerung.some((x) => /^Alle Voranmeldungen passen/.test(x));
    assert.equal(passt, mitKennzahlen && maske === 63, `${maske} ${mitKennzahlen}`);
    assert.equal(e.erklaerung.some((x) => /^Nicht geprüft/.test(x)), !mitKennzahlen);
    assert.equal(e.vergleich[0]?.kennzahlen === null, !mitKennzahlen);
    if (mitKennzahlen) {
      assert.equal(e.vergleich[0]?.kennzahlenErgebenCent, gemeldet.vorauszahlungCent);
      if (maske !== 63 && e.restCent === 0) verdeckt++;
    } else assert.deepEqual(e.vergleich[0]?.hebtSichAuf, [["b1", "b2"], ["b3", "b4"]].map((p) => p.map((id) => `x${Number(id.slice(1)) - 1}`)));
  }
  // Rest 0 bei vergessenen Buchungen: 2 × 2 Paare je ganz da oder ganz weg, § 13b und EU-Leistung beliebig, ohne den vollen Fall: 4 × 4 − 1.
  assert.equal(verdeckt, 15);
});
