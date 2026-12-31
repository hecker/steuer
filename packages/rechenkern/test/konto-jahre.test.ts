/**
 * Zwei gewöhnliche Jahre, alles richtig gebucht. Dort darf fast nichts offen bleiben, sonst übersieht der Mensch den einen echten Fehler.
 * Danach dieselben Jahre mit je einem eingebauten Fehler. Dort darf nie „alles erklärt“ stehen. Alle Namen und Zahlen sind erfunden.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Kontoabgleich, type Kontoauszug, type Umsatzangabe, gleicheKontoAb, leseBuchhaltung, leseKontoangaben } from "../src/index.ts";
import { IST, ausgabe, datei, einnahme } from "./hilfe.ts";

type Felder = Record<string, unknown>;
interface Bewegung { konto: "A" | "B"; u: Umsatzangabe; buchungen: string[] }
interface Jahr { buchungen: Felder[]; bewegungen: Bewegung[] }

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const SCHREIBWEISEN = ["Hosting 09/2026", "Hosting September", "Belege 2026-001.pdf"] as const;
const LAEUFE = 20;
const zwei = (n: number): string => String(n).padStart(2, "0");
const drei = (n: number): string => String(n).padStart(3, "0");
const euro = (cent: number): string => (cent / 100).toFixed(2);

function wuerfel(saat: number): (n: number) => number {
  let zustand = saat * 7_919 + 1;
  return (n) => (zustand = (zustand * 48_271) % 2_147_483_647) % n;
}

/**
 * Jahr 1: ein Konto, 40 Rechnungen + 12 × (Miete, Telefon, Internet, Hosting, zwei Abos, Krankenkasse, Privat) + 36 Karten + 4 Umsatzsteuer = 176 Umsätze.
 * Jahr 2: dazu 20 Rechnungen, 36 Auszahlungen abzüglich Gebühr und 12 Umbuchungen auf beiden Konten = 256 Umsätze.
 */
function baueJahr(welches: 1 | 2, weise: (typeof SCHREIBWEISEN)[number], saat: number): Jahr {
  const zufall = wuerfel(saat);
  const j: Jahr = { buchungen: [], bewegungen: [] };
  const tag = (m: number, t: number): string => `2026-${zwei(m)}-${zwei(t)}`;
  const u = (buchungstag: string, betragCent: number, name: string, zweck: string, gegenkonto: string | null = null): Umsatzangabe =>
    ({ buchungstag, wertstellung: buchungstag, betragCent, name, zweck, gegenkonto, storno: false, rueckgabe: false });
  const buche = (b: Felder): string => {
    const id = `b${j.buchungen.length + 1}`;
    j.buchungen.push({ id, ...b });
    return id;
  };
  // Jedes fünfte Zahlungsdatum liegt 1 bis 3 Tage vor dem Auszug.
  const gebucht = (m: number, t: number): string => tag(m, zufall(5) === 0 ? Math.max(1, t - 1 - zufall(3)) : t);
  let belegNr = 0;
  const beleg = (): Felder => (weise === "Belege 2026-001.pdf" ? { beleg: `2026-${drei(++belegNr)}.pdf` } : {});
  const monat = (m: number): string => (weise === "Hosting 09/2026" ? `${zwei(m)}/2026` : MONATE[m - 1] as string);
  const zahle = (m: number, t: number, cent: number, text: string, name: string, zweck: string): void => {
    j.bewegungen.push({ konto: "A", u: u(tag(m, t), -cent, name, zweck), buchungen: [buche(ausgabe("inland-19", gebucht(m, t), { brutto: euro(cent), text, ...beleg() }))] });
  };

  for (let i = 1; i <= (welches === 1 ? 40 : 60); i++) {
    const [m, t, cent] = [1 + ((i - 1) % 12), 1 + zufall(28), (2 + zufall(30)) * 5_950];
    const nr = `2026-${drei(i)}`;
    const zweck = [`RE-${nr}`, `Rechnung ${nr}`, `Rg. ${nr} vom ${zwei(t)}.${zwei(m)}.2026`, `RE ${nr} danke`, `RE ${nr.replace("-", " ")}`, `Rechnung ${nr.replace("-", " ")}`][zufall(6)] as string;
    j.bewegungen.push({ konto: "A", u: u(tag(m, t), cent, `Kunde ${i % 9}`, zweck), buchungen: [buche(einnahme("regel-19", gebucht(m, t), { brutto: euro(cent), text: `Auftrag, RE-${nr}` }))] });
  }
  for (let m = 1; m <= 12; m++) {
    zahle(m, 1, 71_400, `Büromiete ${monat(m)}`, "Vermietung Beispiel", `Miete ${zwei(m)}/2026`);
    zahle(m, 5 + zufall(3), 2_999 + zufall(4) * 100, `Telefon ${monat(m)}`, "Telefon Beispiel", `Kundennr 7712345 RG 2026-${44_000 + m * 37}`);
    zahle(m, 6 + zufall(4), 4_499, `Internet ${monat(m)}`, "Netz Beispiel", `Rechnung ${88_100 + m} vom 02.${zwei(m)}.2026`);
    zahle(m, 9 + zufall(3), 1_190, `Hosting ${monat(m)}`, "Hosting Beispiel", `RG 2026-${drei(m * 11)} Hosting`);
    zahle(m, 12, 2_380, `Software-Abo ${monat(m)}`, "Software Beispiel", `Abo ${zwei(m)}/2026`);
    zahle(m, 20, 1_785, `Bildarchiv ${monat(m)}`, "Bilder Beispiel", `Abo 2026-${zwei(m)}`);
    const kk = buche({ art: "privatentnahme", betrag: "312.00", zahlungsdatum: gebucht(m, 15), text: "Krankenkasse" });
    j.bewegungen.push({ konto: "A", u: u(tag(m, 15), -31_200, "Krankenkasse Beispiel", [`Beitrag ${zwei(m)}.2026`, `Beitrag 01.${zwei(m)}.2026-28.${zwei(m)}.2026`][m % 2] as string), buchungen: [kk] });
    const privat = buche({ art: "privatentnahme", betrag: "1500.00", zahlungsdatum: gebucht(m, 27), text: "Privatentnahme" });
    j.bewegungen.push({ konto: "A", u: u(tag(m, 27), -150_000, "Privatkonto", "Entnahme"), buchungen: [privat] });
    for (let k = 0; k < 3; k++) zahle(m, 1 + zufall(28), 500 + zufall(11_500), ["Büromaterial", "Fahrkarte", "Fachbuch"][k] as string, "Kartenzahlung", `Karte ${10_000 + zufall(80_000)}`);
    if (m % 3 === 1) {
      const cent = 90_000 + zufall(50_000);
      const ust = buche({ art: "umsatzsteuer", richtung: "gezahlt", betrag: euro(cent), zahlungsdatum: gebucht(m, 10), fuer: m === 1 ? "2025-Q4" : `2026-Q${(m - 1) / 3}`, text: "Umsatzsteuer" });
      j.bewegungen.push({ konto: "A", u: u(tag(m, 10), -cent, "Finanzamt Beispiel", `USt Q${m === 1 ? 4 : (m - 1) / 3}/${m === 1 ? 2025 : 2026}`), buchungen: [ust] });
    }
    if (welches === 1) continue;
    for (let k = 0; k < 3; k++) {
      const [t, verkauf] = [3 + k * 9, 20_000 + zufall(60_000)];
      const gebuehr = 35 + Math.round(verkauf * 0.029);
      const am = tag(m, t);
      j.bewegungen.push({ konto: "A", u: u(am, verkauf - gebuehr, "Zahlungsdienst Beispiel", `Auszahlung ${700_000 + zufall(90_000)}`), buchungen: [
        buche(einnahme("regel-19", am, { brutto: euro(verkauf), text: "Verkäufe im Shop" })),
        buche(ausgabe("ohne-umsatzsteuer", am, { netto: euro(gebuehr), text: "Gebühr Zahlungsdienst" })),
      ] });
    }
    const cent = 50_000 + zufall(5) * 10_000;
    j.bewegungen.push({ konto: "A", u: u(tag(m, 24), -cent, "Ich", "Rücklage", "B"), buchungen: [] }, { konto: "B", u: u(tag(m, 24 + zufall(2)), cent, "Ich", "Rücklage", "A"), buchungen: [] });
  }
  return j;
}

const lauf = (j: Jahr, bestaetigt: unknown[] = []): Kontoabgleich => {
  const auszug = (konto: "A" | "B"): Kontoauszug => {
    const umsaetze = j.bewegungen.filter((b) => b.konto === konto).map((b) => b.u);
    return { quelle: `${konto}.xml`, konto, nummer: null, von: "2026-01-01", bis: "2027-01-31", zeitraumBekannt: true, anfangCent: 0, endeCent: umsaetze.reduce((s, x) => s + x.betragCent, 0), zwischenstand: false, umsaetze, hinweise: [] };
  };
  const auszuege = j.bewegungen.some((b) => b.konto === "B") ? [auszug("A"), auszug("B")] : [auszug("A")];
  return gleicheKontoAb(leseBuchhaltung(datei(2026, IST, j.buchungen)).buchhaltung, auszuege, leseKontoangaben(JSON.stringify({ format: "kontoangaben/1", bestaetigt })));
};
const schluessel = (konto: string, u: Umsatzangabe): string => JSON.stringify([konto, u.buchungstag, u.betragCent, u.name, u.zweck]);
const offene = (k: Kontoabgleich): string[] => [...k.fehltInBuchungen.map((p) => p.id), ...[...k.unklar, ...k.betragWeichtAb].flatMap((g) => g.umsaetze), ...k.anderesJahr];

test("Zwei gewöhnliche, richtig gebuchte Jahre: fast nichts offen, kein falscher Vorschlag, am Ende alles erklärt", (t) => {
  for (const [welches, anzahl] of [[1, 176], [2, 256]] as const) {
    for (const weise of SCHREIBWEISEN) {
      const zahlen: number[] = [];
      for (let saat = 1; saat <= LAEUFE; saat++) {
        const j = baueJahr(welches, weise, saat);
        const k = lauf(j);
        assert.equal(k.umsaetze.length, anzahl);
        zahlen.push(offene(k).length);
        const wahr = new Map(j.bewegungen.map((b) => [schluessel(b.konto, b.u), b.buchungen]));
        const wahrZu = (id: string): string[] => wahr.get(schluessel(k.umsaetze.find((x) => x.id === id)?.konto ?? "", k.umsaetze.find((x) => x.id === id) as Umsatzangabe)) ?? assert.fail(id);
        for (const z of k.zuordnungen) assert.deepEqual([...z.buchungen].sort(), z.umsaetze.flatMap(wahrZu).sort(), z.grund);
        for (const o of k.ohneBuchung) for (const id of o.umsaetze) assert.deepEqual(wahrZu(id), []);
        // Der Mensch bestätigt, was stimmt. Liegt das Datum in einem anderen Quartal, hat er es geprüft.
        const richtig = k.umsaetze.filter((x) => wahrZu(x.id).length > 0).map((x) => ({ umsaetze: [x.id], buchungen: wahrZu(x.id), datumGeprueft: true }));
        assert.equal(lauf(j, [...richtig, ...k.vorschlaege.filter((v) => "erklaerung" in v)]).ergebnis, "alles-erklaert");
      }
      const mittel = zahlen.reduce((a, b) => a + b, 0) / zahlen.length;
      t.diagnostic(`Jahr ${welches}, ${weise}: offen im Mittel ${mittel.toFixed(1)} von ${anzahl} (${Math.min(...zahlen)} bis ${Math.max(...zahlen)})`);
      assert.ok(mittel <= 1.5 && Math.max(...zahlen) <= 6, `Jahr ${welches}, ${weise}: ${zahlen.join(", ")}`);
    }
  }
});

test("Dieselben Jahre mit je einem Fehler: blind bestätigt, aber nie „alles erklärt“", (t) => {
  let laeufe = 0;
  for (const welches of [1, 2] as const) {
    for (const weise of SCHREIBWEISEN) {
      for (let saat = 1; saat <= LAEUFE; saat++) {
        const zufall = wuerfel(saat + 100);
        const fehler: Record<string, (j: Jahr) => void> = {
          "Buchung fehlt": (j) => { j.buchungen.splice(zufall(j.buchungen.length), 1); },
          "Umsatz fehlt": (j) => { j.bewegungen.splice(zufall(j.bewegungen.length), 1); },
          "Betrag anders": (j) => { const b = j.bewegungen[zufall(j.bewegungen.length)] as Bewegung; b.u = { ...b.u, betragCent: b.u.betragCent + 100 + zufall(900) }; },
          "Unbezahlt eingetragen": (j) => { const b = j.buchungen.filter((x) => x["art"] === "einnahme" || x["art"] === "ausgabe"); (b[zufall(b.length)] as Felder)["zahlungsdatum"] = null; },
          "Doppelt gebucht": (j) => { j.buchungen.push({ ...j.buchungen[zufall(j.buchungen.length)], id: "doppelt" }); },
          "Fremde Rechnung bezahlt": (j) => {
            const b = j.bewegungen.filter((x) => x.u.name.startsWith("Kunde"));
            const x = b[zufall(b.length)] as Bewegung;
            x.u = { ...x.u, name: "Anderer Kunde", zweck: [`RE 2026 ${200 + saat}`, `Rechnung 2026.${200 + saat}`, `RE-2026-${200 + saat}`][zufall(3)] as string };
          },
          "Umsatz aus 2027": (j) => { const b = j.bewegungen[zufall(j.bewegungen.length)] as Bewegung; j.bewegungen.push({ konto: "A", u: { ...b.u, buchungstag: "2027-01-05", gegenkonto: null }, buchungen: [] }); },
        };
        for (const [name, baue] of Object.entries(fehler)) {
          const j = baueJahr(welches, weise, saat);
          baue(j);
          const k = lauf(j);
          // Auch offene Gruppen, deren Summe passt, bestätigt dieser Mensch ungelesen. Bei der fremden Rechnung ist genau diese Warnung das richtige Ergebnis.
          const blind = [...k.vorschlaege, ...k.unklar.filter((g) => name !== "Fremde Rechnung bezahlt" && g.umsaetze.length > 0 && g.buchungen.length > 0 && g.umsaetzeCent === g.buchungenCent)]
            .map((v) => ("erklaerung" in v ? v : { umsaetze: v.umsaetze, buchungen: v.buchungen, datumGeprueft: true }));
          assert.notEqual(lauf(j, blind).ergebnis, "alles-erklaert", `Jahr ${welches}, ${weise}, Lauf ${saat}: ${name}`);
          laeufe++;
        }
      }
    }
  }
  t.diagnostic(`${laeufe} Läufe mit eingebautem Fehler, keiner „alles erklärt“`);
});
