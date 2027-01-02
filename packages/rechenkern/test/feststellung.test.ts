import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  type Einkommensteuer, EST_AUSSCHLUESSE, type Feststellung, berechneEinkommensteuer, berechneFeststellung, berechneGewerbesteuererklaerung, leseBuchhaltung, leseEinkommensteuer, leseFeststellung, leseGewerbesteuerangaben,
  leseGrundlage,
} from "../src/index.ts";
import { GEWST_AUSSCHLUESSE } from "../src/gewerbesteuer/format.ts";
import type { Gewerbesteuererklaerung } from "../src/gewerbesteuer/gewerbesteuer.ts";
import { verteile } from "../src/feststellung/feststellung.ts";
import { ausschluesse, type FeststellungArt } from "../src/feststellung/format.ts";
import { KLEIN, anlage, ausgabe, bricht, datei, einnahme, euer } from "./hilfe.ts";

type Felder = Record<string, unknown>;
type Roh = any;
const lies = (name: string): string => readFileSync(new URL(`../../../beispiel/${name}`, import.meta.url), "utf8");
const GBR: Felder = { ...KLEIN, name: "Test GbR", rechtsform: "gbr", umsatzsteuer: "ist", voranmeldung: "befreit" };
const HEUTE = "2027-01-15";

const person = (name: string, zaehler: number, nenner: number, rest: Felder = {}): Felder =>
  ({ name, anteil: { zaehler, nenner }, vorabgewinn: "0,00", verguetungen: [], eigeneKosten: [], kilometer: 0, homeofficeTage: 0, ...rest });
const vermieter = (name: string, zaehler: number, nenner: number, rest: Felder = {}): Felder => ({ name, anteil: { zaehler, nenner }, eigeneKosten: [], kilometer: 0, ...rest });
const DRITTEL = [person("Ada", 1, 3), person("Ben", 1, 3), person("Cem", 1, 3)];
const HALB = [person("Ada", 1, 2), person("Ben", 1, 2)];
const angaben = (art: FeststellungArt, beteiligte: Felder[], rest: Felder = {}, jahr = 2025): Roh => ({
  format: "steuern-feststellung/1", jahr, name: "Test GbR", art, gemeinschaft: "gbr", beteiligte,
  gewerbesteuer: art === "gewerblich" ? { hebesatz: 400, hinzurechnungenOderKuerzungen: false } : null,
  ...(art === "vermietung" ? { paarZusammen: false } : {}), ausschluss: Object.fromEntries(Object.keys(ausschluesse(art)).map((k) => [k, false])), ...rest,
});
const buecher = (gewinn: string, mehr: Felder[] = [], jahr = 2025): string => {
  const tag = `${jahr}-05-05`;
  return datei(jahr, GBR, [gewinn.startsWith("-") ? ausgabe("ohne-umsatzsteuer", tag, { netto: gewinn.slice(1) }) : einnahme("steuerfrei-ohne-vorsteuer", tag, { netto: gewinn }), ...mehr]);
};
const rechne = (roh: Roh, grundlage: string): Feststellung => {
  const g = leseGrundlage(grundlage);
  assert.ok(g);
  return berechneFeststellung(leseFeststellung(JSON.stringify(roh)), g);
};
const einkuenfte = (f: Feststellung): number[] => f.beteiligte.map((b) => b.einkuenfteCent);
const eintrag = (f: Feststellung, kennzahl: string, wer: string | null = null): string | undefined => f.eintragungen.find((e) => e.kennzahl === kennzahl && e.person === wer)?.eingabe;

test("Verteilen: ganze Cent, nichts geht verloren", () => {
  const teile = (...b: [number, number][]) => b.map(([zaehler, nenner]) => ({ zaehler, nenner }));
  assert.deepEqual(verteile(100, teile([1, 3], [1, 3], [1, 3])), [34, 33, 33]);
  assert.deepEqual(verteile(-100, teile([1, 3], [1, 3], [1, 3])), [-34, -33, -33]);
  assert.deepEqual(verteile(200, teile([1, 3], [1, 3], [1, 3])), [67, 67, 66]);
  assert.deepEqual(verteile(100, teile([1, 6], [1, 3], [1, 2])), [17, 33, 50]); // 16,67 hat den größten Rest
  assert.deepEqual(verteile(1, teile([1, 2], [1, 2])), [1, 0]);
  assert.deepEqual(verteile(0, teile([1, 2], [1, 2])), [0, 0]);
  assert.deepEqual(verteile(900719925474099, teile([1, 3], [2, 3])), [300239975158033, 600479950316066]);
});

test("Beispiel GbR 2025: Vorabgewinn, Vergütung, eigene Kosten und Gewerbesteuer", () => {
  const f = rechne(JSON.parse(lies("gbr-feststellung-2025.json")), lies("gbr-2025.json"));
  // 80.000 + 15.200 - 6.000 - 1.140 - 10.260 - 12.000 - 4.799
  assert.equal(f.ergebnisCent, 6100100);
  assert.equal(f.verteiltCent, 5500100); // ohne den Vorabgewinn von 6.000
  assert.deepEqual(f.beteiligte.map((b) => b.anteilCent), [1833367, 1833367, 1833366]);
  // Ada - (250 + 500 km × 0,30 + 100 Tage × 6), Ben + 6.000, Mia + 12.000
  assert.deepEqual(einkuenfte(f), [1733367, 2433367, 3033366]);
  assert.equal(f.summeCent, 7200100);
  // 72.000 - 24.500 = 47.500 × 3,5 % = 1.662,50, abgerundet 1.662, × 410 %
  assert.deepEqual(f.gewerbesteuer, { messbetragCent: 166200, zuZahlenCent: 681420, geschaetzt: true });
  assert.deepEqual(f.beteiligte.map((b) => [b.messbetragCent, b.gewerbesteuerCent]), Array(3).fill([55394, 227117])); // je 33,33 %
  assert.equal(f.abgabe.frist, "2026-07-31");
  // Anlage FE-G: nach Schlüssel, Vorabgewinn, Saldo der Sonderbetriebseinnahmen und -ausgaben
  assert.deepEqual(["100", "108", "113"].map((k) => eintrag(f, k)), ["55001,00", "6000,00", "11000,00"]);
  assert.deepEqual(["Ada Beispiel (erfunden)", "Ben Beispiel (erfunden)", "Mia Muster (erfunden)"].map((n) => eintrag(f, "113", n)), ["-1000,00", undefined, "12000,00"]);
  assert.ok(f.hinweise.some((h) => h.includes("eigene Gewerbesteuererklärung")));
});

test("Verlust wird nach demselben Anteil verteilt, ohne Gewerbesteuer", () => {
  const f = rechne(angaben("gewerblich", DRITTEL), buecher("-1000,00"));
  assert.deepEqual(einkuenfte(f), [-33334, -33333, -33333]);
  assert.deepEqual(f.gewerbesteuer, { messbetragCent: 0, zuZahlenCent: 0, geschaetzt: true });
  assert.ok(f.hinweise.some((h) => h.includes("um einen Cent abweichen")));
});

test("Vorabgewinn: höchstens der Gewinn", () => {
  const mit = (vorabgewinn: string) => angaben("freiberuflich", [person("Ada", 1, 2, { vorabgewinn }), person("Ben", 1, 2)]);
  assert.deepEqual(einkuenfte(rechne(mit("1000,00"), buecher("1000,00"))), [100000, 0]);
  assert.deepEqual(einkuenfte(rechne(mit("400,00"), buecher("1000,00"))), [70000, 30000]);
  bricht(() => rechne(mit("1000,01"), buecher("1000,00")), /höher als der Gewinn/);
  bricht(() => rechne(mit("0,01"), buecher("-1000,00")), /höher als der Gewinn/);
});

test("Gewerbesteuer: Freibetrag, Abrundung und Vergütungen", () => {
  const von = (gewinn: string, beteiligte = HALB, mehr: Felder[] = []) => rechne(angaben("gewerblich", beteiligte), buecher(gewinn, mehr));
  const erklaerung = (f: Feststellung) => f.hinweise.some((h) => h.includes("eigene Gewerbesteuererklärung"));
  assert.equal(von("24500,00").gewerbesteuer?.messbetragCent, 0);
  assert.equal(erklaerung(von("24500,00")), false);
  // 24.599,99 wird 24.500, die Erklärung ist trotzdem nötig
  assert.equal(von("24599,99").gewerbesteuer?.messbetragCent, 0);
  assert.equal(erklaerung(von("24599,99")), true);
  // 100 × 3,5 % = 3,50, abgerundet 3, × 400 % = 12
  const knapp = von("24600,00");
  assert.deepEqual(knapp.gewerbesteuer, { messbetragCent: 300, zuZahlenCent: 1200, geschaetzt: true });
  assert.deepEqual(knapp.beteiligte.map((b) => [b.messbetragCent, b.gewerbesteuerCent]), [[150, 600], [150, 600]]);
  // EÜR 25.000 - 5.000 = 20.000, die Vergütung zählt wieder dazu: 500 × 3,5 % = 17,50, abgerundet 17, × 400 %
  const mitLohn = von("25000,00", [person("Ada", 1, 2, { verguetungen: ["b2"] }), person("Ben", 1, 2)], [ausgabe("ohne-umsatzsteuer", "2025-06-01", { netto: "5000,00" })]);
  assert.deepEqual(einkuenfte(mitLohn), [1500000, 1000000]);
  assert.deepEqual(mitLohn.gewerbesteuer, { messbetragCent: 1700, zuZahlenCent: 6800, geschaetzt: true });
});

test("Gewerbesteuer aus den Bescheiden: Anteil in Prozent mit zwei Stellen", () => {
  const f = rechne(angaben("gewerblich", [person("Ada", 1, 3), person("Ben", 2, 3)], { gewerbesteuer: { messbetrag: "1000,00", zuZahlen: "4000,00" } }), buecher("60000,00"));
  // 33,33 % und 66,67 %
  assert.deepEqual(f.beteiligte.map((b) => [b.messbetragCent, b.gewerbesteuerCent]), [[33330, 133320], [66670, 266680]]);
  assert.equal(f.gewerbesteuer?.geschaetzt, false);
  assert.equal(f.eintragungen.some((e) => e.text.includes("geschätzt")), false);
});

test("Eigene Kosten: Kilometer und Höchstbetrag im Homeoffice", () => {
  const kosten = (rest: Felder) => rechne(angaben("freiberuflich", [person("Ada", 1, 2, rest), person("Ben", 1, 2)]), buecher("10000,00")).beteiligte[0]?.eigeneKostenCent;
  assert.equal(kosten({ kilometer: 1 }), 30);
  assert.equal(kosten({ homeofficeTage: 209 }), 125400);
  assert.equal(kosten({ homeofficeTage: 210 }), 126000);
  assert.equal(kosten({ homeofficeTage: 211 }), 126000);
  const posten = (betrag: string, art: string) => ({ text: "Test", art, betrag, datum: "2025-12-31" });
  const f = rechne(angaben("freiberuflich", [person("Ada", 1, 2, { eigeneKosten: [posten("10,00", "edv"), posten("5,50", "edv"), posten("1,00", "reise")] }), person("Ben", 1, 2)]), buecher("10000,00"));
  assert.equal(f.beteiligte[0]?.einkuenfteCent, 498350);
  assert.ok(f.eintragungen.some((e) => e.formular === "Anlage SE" && e.eingabe === "15,50")); // gleiche Art zusammengezählt
});

test("Frist: 31. Juli, am Wochenende der nächste Werktag", () => {
  assert.equal(rechne(angaben("freiberuflich", HALB), buecher("1,00")).abgabe.frist, "2026-07-31"); // Freitag
  assert.equal(rechne(angaben("freiberuflich", HALB, {}, 2026), buecher("1,00", [], 2026)).abgabe.frist, "2027-08-02"); // 31.07.2027 ist ein Samstag
});

test("Freie Berufe: keine Gewerbesteuer, Zeilen von 2026 ohne Kennzahl", () => {
  const f = rechne(angaben("freiberuflich", HALB, {}, 2026), buecher("60000,00", [], 2026));
  assert.equal(f.gewerbesteuer, null);
  const zeile = f.eintragungen.find((e) => e.eingabe === "60000,00");
  assert.equal(zeile?.formular, "Anlage FE-S");
  assert.equal(zeile?.kennzahl, null);
});

test("Vergütung: nur was die GbR im Jahr bezahlt und ganz abgezogen hat", () => {
  const mit = (buchung: Felder, ids = ["b2"]) => rechne(angaben("freiberuflich", [person("Ada", 1, 2, { verguetungen: ids }), person("Ben", 1, 2)]), buecher("10000,00", [buchung]));
  const arbeit = { netto: "1000,00" };
  assert.deepEqual(einkuenfte(mit(ausgabe("ohne-umsatzsteuer", "2025-06-01", arbeit))), [550000, 450000]);
  bricht(() => mit(ausgabe("ohne-umsatzsteuer", "2025-06-01", arbeit), ["b1"]), /keine Ausgabe/);
  bricht(() => mit(ausgabe("ohne-umsatzsteuer", "2025-06-01", arbeit), ["fehlt"]), /keine Ausgabe/);
  bricht(() => mit(ausgabe("inland-19", "2025-06-01", { ...arbeit, steuer: "190,00" })), /enthält Umsatzsteuer/);
  bricht(() => mit({ ...ausgabe("ohne-umsatzsteuer", "2025-12-01", arbeit), zahlungsdatum: "2026-02-01" }), /nicht in voller Höhe/);
});

test("Vergessene Vergütung: Hinweis, wenn eine Ausgabe eine beteiligte Person nennt", () => {
  const mit = (text: string, verguetungen: string[] = [], notiz?: string) => rechne(
    angaben("freiberuflich", [person("Ada Beispiel (Büro)", 1, 2, { verguetungen }), person("Ben Muster", 1, 2)]),
    buecher("10000,00", [ausgabe("ohne-umsatzsteuer", "2025-06-01", { netto: "1000,00", text, ...(notiz ? { notiz } : {}) })]),
  ).hinweise.filter((h) => h.includes("steht aber nicht unter „verguetungen“"));
  assert.match(mit("Honorar an Ada")[0] ?? "", /^Ausgabe „b2“ nennt Ada Beispiel/);
  assert.equal(mit("Honorar MUSTER").length, 1);
  assert.equal(mit("Honorar", [], "für Ben").length, 1);
  assert.equal(mit("Honorar an Ada", ["b2"]).length, 0);
  assert.equal(mit("Adapter für das Büro").length, 0); // nur ganze Wörter, ohne Zusatz in Klammern
});

test("Formularzeilen der Anlage FE-G stehen in der Reihenfolge des Vordrucks, Quellen passen zum Fall", () => {
  const f = rechne(JSON.parse(lies("gbr-feststellung-2025.json")), lies("gbr-2025.json"));
  assert.deepEqual(f.eintragungen.filter((e) => e.formular === "Anlage FE-G").map((e) => e.zeile), [3, 6, 7, 27, 28, 105, 106, 106, 124, 124, 124, 125, 125, 125]);
  const schuldzinsen = (x: Feststellung) => x.quellen.some((q) => q.titel.includes("§ 4 Abs. 4a"));
  assert.equal(schuldzinsen(f), false);
  const zins = ausgabe("ohne-umsatzsteuer", "2025-06-01", { netto: "100,00", kategorie: "schuldzinsenUebrige" });
  assert.equal(schuldzinsen(rechne(angaben("freiberuflich", HALB), buecher("10000,00", [zins]))), true);
});

test("Beispiel gemeinsame Wohnung 2025", () => {
  const roh = JSON.parse(lies("vermietung-feststellung-2025.json")) as Roh;
  const f = rechne(roh, lies("vermietung-gemeinsam-2025.json"));
  // 3/4 von 609,10 = 456,825 und 1/4 = 152,275: der halbe Cent geht an den ersten Eintrag
  assert.equal(f.ergebnisCent, 60910);
  assert.deepEqual(f.beteiligte.map((b) => b.anteilCent), [45683, 15227]);
  assert.deepEqual(einkuenfte(f), [-14317, 11627]); // Mia - 600 Zinsen, Tom - 120 km × 0,30
  assert.equal(f.summeCent, -2690);
  assert.equal(f.pflicht, true);
  assert.ok(f.eintragungen.filter((e) => e.formular === "Anlage FE-V-Objekt" && e.text.startsWith("Schuldzinsen")).every((e) => e.zeile === null));
  const paar = rechne({ ...roh, paarZusammen: true }, lies("vermietung-gemeinsam-2025.json"));
  assert.equal(paar.pflicht, false);
  assert.ok(paar.hinweise[0]?.includes("§ 180 Abs. 3 AO"));
});

test("Nicht unterstützte Fälle und fehlende Antworten brechen ab", () => {
  for (const art of ["freiberuflich", "gewerblich", "vermietung"] as const) {
    const beteiligte = art === "vermietung" ? [vermieter("Ada", 1, 2), vermieter("Ben", 1, 2)] : HALB;
    for (const frage of Object.keys(ausschluesse(art))) {
      const d = angaben(art, beteiligte);
      bricht(() => leseFeststellung(JSON.stringify({ ...d, ausschluss: { ...d.ausschluss, [frage]: true } })), /^Nicht unterstützt: .*Steuerberatung/);
      bricht(() => leseFeststellung(JSON.stringify({ ...d, ausschluss: { ...d.ausschluss, [frage]: undefined } })), new RegExp(frage));
    }
  }
});

test("Fehler in der Feststellungsdatei", () => {
  const falsch = (muster: RegExp, art: FeststellungArt, beteiligte: Felder[], rest: Felder = {}, jahr = 2025) => bricht(() => leseFeststellung(JSON.stringify(angaben(art, beteiligte, rest, jahr))), muster);
  falsch(/nicht genau ein Ganzes/, "freiberuflich", [person("Ada", 33, 100), person("Ben", 33, 100), person("Cem", 33, 100)]);
  falsch(/nicht genau ein Ganzes/, "freiberuflich", [person("Ada", 2, 3), person("Ben", 1, 2)]);
  falsch(/mindestens zwei/, "freiberuflich", [person("Ada", 1, 1)]);
  falsch(/Name steht mehrfach/, "freiberuflich", [person("Ada", 1, 2), person("Ada", 1, 2)]);
  falsch(/„b2“ steht mehrfach/, "freiberuflich", [person("Ada", 1, 2, { verguetungen: ["b2"] }), person("Ben", 1, 2, { verguetungen: ["b2"] })]);
  falsch(/nicht in 2025/, "freiberuflich", [person("Ada", 1, 2, { eigeneKosten: [{ text: "Kurs", art: "fortbildung", betrag: "1,00", datum: "2026-01-01" }] }), person("Ben", 1, 2)]);
  falsch(/nur bei „gewerblich“/, "freiberuflich", HALB, { gewerbesteuer: { hebesatz: 400, hinzurechnungenOderKuerzungen: false } });
  falsch(/Für ein Gewerbe fehlt/, "gewerblich", HALB, { gewerbesteuer: null });
  falsch(/lässt sie sich hier nicht schätzen/, "gewerblich", HALB, { gewerbesteuer: { hebesatz: 400, hinzurechnungenOderKuerzungen: true } });
  falsch(/beide Bescheide prüfen/, "gewerblich", HALB, { gewerbesteuer: { messbetrag: "0,00", zuZahlen: "1,00" } });
  falsch(/hebesatz/, "gewerblich", HALB, { gewerbesteuer: { hebesatz: 199, hinzurechnungenOderKuerzungen: false } });
  falsch(/Ein gemeinsamer Betrieb ist „gbr“/, "freiberuflich", HALB, { gemeinschaft: "miteigentum" });
  falsch(/gibt es nur mit einem Betrieb/, "vermietung", HALB);
  falsch(/genau zwei Beteiligten/, "vermietung", ["Ada", "Ben", "Cem"].map((n) => vermieter(n, 1, 3)), { paarZusammen: true });
  falsch(/2024/, "freiberuflich", HALB, {}, 2024);
  falsch(/tippfehler/, "freiberuflich", HALB, { tippfehler: 1 });
});

test("Feststellungsdatei und Zahlen müssen zusammenpassen", () => {
  bricht(() => rechne(angaben("freiberuflich", HALB, { name: "Andere GbR" }), buecher("1,00")), /Der Name muss genau gleich sein/);
  bricht(() => rechne(angaben("freiberuflich", HALB), buecher("1,00", [], 2026)), /dasselbe Jahr/);
  bricht(() => rechne(angaben("freiberuflich", HALB), lies("vermietung-gemeinsam-2025.json")), /gehört eine Buchungsdatei/);
  bricht(() => rechne(angaben("freiberuflich", HALB), datei(2025, { ...GBR, ende: "2025-10-31" }, [einnahme("steuerfrei-ohne-vorsteuer", "2025-05-05", { netto: "1,00" })])), /endete/);
  assert.equal(leseGrundlage(lies("maklerin-2025.json")), null);
  assert.equal(leseGrundlage(lies("vermietung-2025.json")), null);
});

test("EÜR der GbR: Zeile für die Feststellung, Persönliches bricht ab", () => {
  const e = (buchungen: Felder[], jahr = 2025) => euer(jahr, GBR, buchungen);
  const zeile = (jahr: number) => e([einnahme("steuerfrei-ohne-vorsteuer", `${jahr}-05-05`, { netto: "100,00" })], jahr).ergebnis.at(-1);
  assert.deepEqual([zeile(2025)?.zeile, zeile(2025)?.betragCent], [98, 10000]);
  assert.equal(zeile(2026)?.zeile, 99);
  const dort = /gehört nicht in die Buchungsdatei der GbR/;
  bricht(() => e([{ art: "homeoffice", tage: 10 }]), dort);
  bricht(() => e([{ art: "kilometer", kilometer: 10 }]), dort);
  bricht(() => e([ausgabe("inland-19", "2025-03-03", { netto: "10,00", steuer: "1,90", kategorie: "telekommunikation", gemischteNutzung: { gegenstand: "vertrag", betrieblichProzent: 50 } })]), dort);
  bricht(() => e([anlage("2025-03-03", { netto: "1500,00", steuer: "285,00", abschreibung: "digital-1-jahr", abgang: { art: "entnahme", datum: "2025-09-01", teilwert: "400,00", einkaufspreis: "400,00" } })]), /privat übernehmen oder nutzen/);
  const buchhaltung = leseBuchhaltung(buecher("60000,00")).buchhaltung;
  bricht(() => berechneGewerbesteuererklaerung(buchhaltung, leseGewerbesteuerangaben(lies("gewerbesteuer-2025.json"))), /fehlt die Feststellungsdatei/);
});

// Gewerbesteuererklärung der GbR
const gewst = (buchungen: string, feststellung: Roh | null, rest: Felder = {}): Gewerbesteuererklaerung => berechneGewerbesteuererklaerung(leseBuchhaltung(buchungen).buchhaltung, leseGewerbesteuerangaben(JSON.stringify({
  format: "steuern-gewerbesteuer/1", jahr: 2025, betrieb: "Test GbR", gemeinde: "Beispielstadt", hebesatz: 400,
  finanzierung: { schuldzinsen: null, mieteGeraete: null, mieteRaeume: null, lizenzen: "0,00", mietfahrzeuge: "0,00" },
  spenden: [], verlustvortrag: "0,00", vomFinanzamtVerlangt: false, vorauszahlungen: "0,00", ausschluss: Object.fromEntries(Object.keys(GEWST_AUSSCHLUESSE).map((k) => [k, false])), ...rest,
})), feststellung && leseFeststellung(JSON.stringify(feststellung)));
const verguetung = (netto: string, kategorie = "fremdleistungen"): Felder => ausgabe("ohne-umsatzsteuer", "2025-06-06", { id: "lohn", netto, kategorie });
const kosten = (betrag: string): Felder => ({ eigeneKosten: [{ text: "Kurs", art: "fortbildung", betrag, datum: "2025-05-05" }] });

test("Gewerbesteuererklärung der GbR: Beispiel 2025", () => {
  const g = berechneGewerbesteuererklaerung(leseBuchhaltung(lies("gbr-2025.json")).buchhaltung, leseGewerbesteuerangaben(lies("gbr-gewerbesteuer-2025.json")), leseFeststellung(lies("gbr-feststellung-2025.json")));
  // 61.001 + 12.000 Vergütung - 1.000 eigene Kosten = 72.001 → 72.000 - 24.500 = 47.500 × 3,5 % = 1.662,50 → 1.662 × 410 % = 6.814,20
  assert.deepEqual([g.gewinnEuerCent, g.gbr, g.gewinnCent], [6100100, { verguetungenCent: 1200000, eigeneKostenCent: 100000 }, 7200100]);
  assert.deepEqual([g.gewerbeertragCent, g.freibetragCent, g.messbetragCent, g.gewerbesteuerCent, g.abschlussCent], [7200000, 2450000, 166200, 681420, 181420]);
  assert.deepEqual([g.abgabe.pflicht, g.abgabe.frist], [true, "2026-07-31"]);
  assert.deepEqual(g.eintragungen.map((e) => [e.zeile, e.betragCent]), [["39", 7200100], [null, 479900]]);
  assert.ok(g.hinweise.some((h) => h.includes("1.662,00 € und 6.814,20 €")));
});

test("Gewerbesteuererklärung der GbR: Die Grenze von 24.500 € gilt mit Vergütung und eigenen Kosten", () => {
  // EÜR immer 20.000, dazu 5.000 Vergütung. [eigene Kosten, Gewerbeertrag, Messbetrag, Steuer, Pflicht]
  const faelle: [string | null, number, number, number, boolean][] = [
    [null, 2500000, 1700, 6800, true], // 500 × 3,5 % = 17,50 → 17
    ["499,99", 2450000, 0, 0, true], // 24.500,01
    ["500,00", 2450000, 0, 0, false], // genau 24.500
  ];
  for (const [eigene, ertrag, mess, steuer, pflicht] of faelle) {
    const f = angaben("gewerblich", [person("Ada", 1, 2, { verguetungen: ["lohn"], ...(eigene === null ? {} : kosten(eigene)) }), person("Ben", 1, 2)]);
    const g = gewst(buecher("25000,00", [verguetung("5000,00")]), f);
    assert.deepEqual([g.gewinnEuerCent, g.gewerbeertragCent, g.messbetragCent, g.gewerbesteuerCent, g.abgabe.pflicht], [2000000, ertrag, mess, steuer, pflicht], String(eigene));
  }
});

test("Gewerbesteuererklärung der GbR: alte Verluste nur bei gleichen Beteiligten und Anteilen", () => {
  const f = angaben("gewerblich", HALB, { gewerbesteuer: { offen: true } });
  const g = gewst(buecher("60000,00"), f, { verlustvortrag: "10000,00", gleicheBeteiligteSeitVerlust: true });
  // 60.000 - 10.000 - 24.500 = 25.500 × 3,5 % = 892,50 → 892 × 400 % = 3.568
  assert.deepEqual([g.verlustabzugCent, g.messbetragCent, g.gewerbesteuerCent, g.verlustvortragJahresendeCent], [1000000, 89200, 356800, 0]);
  assert.ok(g.hinweise.some((h) => h.includes("Anlage EMU")));
  bricht(() => gewst(buecher("60000,00"), f, { verlustvortrag: "10000,00" }), /„gleicheBeteiligteSeitVerlust“ fehlt/);
  bricht(() => gewst(buecher("60000,00"), f, { verlustvortrag: "10000,00", gleicheBeteiligteSeitVerlust: false }), /für jede Person einzeln/);
  assert.equal(gewst(buecher("-3000,00"), f).verlustvortragJahresendeCent, 300000);
});

test("Gewerbesteuererklärung der GbR: Hinzurechnung, wenn die Steuer in der Feststellung noch offen ist", () => {
  const f = angaben("gewerblich", HALB, { gewerbesteuer: { offen: true } });
  const g = gewst(buecher("60000,00"), f, { finanzierung: { schuldzinsen: null, mieteGeraete: null, mieteRaeume: "600000,00", lizenzen: "0,00", mietfahrzeuge: "0,00" } });
  // Hälfte 300.000 - 200.000 = 100.000, davon ein Viertel. 85.000 - 24.500 = 60.500 × 3,5 % = 2.117,50 → 2.117 × 400 %
  assert.deepEqual([g.hinzurechnungCent, g.messbetragCent, g.gewerbesteuerCent], [2500000, 211700, 846800]);
  const offen = rechne(f, buecher("60000,00"));
  assert.equal(offen.gewerbesteuer, null);
  assert.ok(offen.hinweise.some((h) => h.includes("sind offen und fehlen")));
  bricht(() => est([esPerson("Ada", MIT)], text(f), buecher("60000,00")), /ist die Gewerbesteuer offen/);
  bricht(() => rechne(angaben("gewerblich", HALB, { gewerbesteuer: { offen: false } }), buecher("60000,00")), /nur mit true/);
});

test("Gewerbesteuer- und Feststellungsdatei widersprechen sich: Abbruch mit beiden Werten", () => {
  const b = buecher("60000,00");
  const verlust = { verlustvortrag: "10000,00", gleicheBeteiligteSeitVerlust: true };
  const miete = { finanzierung: { schuldzinsen: null, mieteGeraete: null, mieteRaeume: "600000,00", lizenzen: "0,00", mietfahrzeuge: "0,00" } };
  const mit = (messbetrag: string, zuZahlen: string) => angaben("gewerblich", HALB, { gewerbesteuer: { messbetrag, zuZahlen } });
  // Schätzung: 60.000 - 24.500 = 35.500 × 3,5 % = 1.242,50 → 1.242 × 400 % = 4.968. Mit Verlust 892 und 3.568, mit Miete 2.117 und 8.468
  bricht(() => gewst(b, angaben("gewerblich", HALB), verlust), /892,00 € Messbetrag und 3\.568,00 € Gewerbesteuer, nach der Feststellungsdatei 1\.242,00 € und 4\.968,00 €.*ohne Hinzurechnungen und alte Verluste.*"offen": true/);
  bricht(() => gewst(b, angaben("gewerblich", HALB), miete), /2\.117,00 € Messbetrag und 8\.468,00 € .* 1\.242,00 € und 4\.968,00 €/);
  bricht(() => gewst(b, mit("1242,00", "4968,00"), verlust), /1\.242,00 € und 4\.968,00 €.*aus Bescheiden/);
  bricht(() => gewst(b, mit("892,00", "3568,01"), verlust), /892,00 € und 3\.568,01 €/);
  assert.equal(gewst(b, mit("892,00", "3568,00"), verlust).messbetragCent, 89200);
  assert.equal(gewst(b, angaben("gewerblich", HALB)).messbetragCent, 124200);
  // 20.000 - 10.000 liegt wie 20.000 unter dem Freibetrag: beide 0, kein Widerspruch
  assert.equal(gewst(buecher("20000,00"), angaben("gewerblich", HALB), verlust).messbetragCent, 0);
});

test("Vergessene Vergütung: Die Warnung bleibt in Gewerbesteuer und Einkommensteuer sichtbar", () => {
  const b = leseBuchhaltung(lies("gbr-2025.json")).buchhaltung;
  const roh = JSON.parse(lies("gbr-feststellung-2025.json")) as Roh;
  roh.beteiligte[2].verguetungen = [];
  const g = () => berechneGewerbesteuererklaerung(b, leseGewerbesteuerangaben(lies("gbr-gewerbesteuer-2025.json")), leseFeststellung(text(roh)));
  // 61.001 - 1.000 = 60.001 → 60.000 - 24.500 = 35.500 × 3,5 % = 1.242,50 → 1.242 × 410 % = 5.092,20. Mit Vergütung wären es 6.814,20.
  const ohne = g();
  assert.deepEqual([ohne.gewerbesteuerCent, ohne.offen.length], [509220, 4]);
  assert.match(ohne.offen[0] ?? "", /^Ausgabe „v01“ nennt Mia Muster/);
  assert.ok(ohne.offen.every((o) => ohne.hinweise.includes(o)));
  // Auch was sonst den Gewinn ändern kann, geht mit: Ada hat Homeoffice und eigene Kosten
  for (const t of ["Tagespauschale ist auf 1.260,00 €", "Eigene Kosten für die Gemeinschaft"]) assert.ok(ohne.hinweise.some((h) => h.includes(t)), t);
  const e = est([esPerson("Ada Beispiel (erfunden)", { beteiligungen: [roh.name] })], text(roh), lies("gbr-2025.json"));
  // Dazu kommt, dass die Gewerbesteuer der GbR hier nur geschätzt ist
  assert.equal(e.offen.length, 5);
  assert.match(e.offen[4] ?? "", /nur aus dem Hebesatz geschätzt/);
  assert.match(e.warnungen[0] ?? "", /^„Webwerk Beispiel GbR \(erfunden\)“: Ausgabe „v01“ nennt/);
  assert.ok(e.hinweise.some((h) => h.includes("Tagespauschale ist auf")));
  // Der Mensch sagt, dass es keine Vergütung war
  roh.keineVerguetung = ["v01", "v02", "v03", "v04"];
  assert.deepEqual(g().offen, []);
  roh.keineVerguetung = ["v01", "v99"];
  bricht(g, /„v99“ ist keine Ausgabe/);
  roh.beteiligte[2].verguetungen = ["v01"];
  roh.keineVerguetung = ["v01"];
  bricht(g, /Nur eines kann stimmen/);
  bricht(() => leseFeststellung(text({ ...JSON.parse(lies("vermietung-feststellung-2025.json")), keineVerguetung: [] })), /nur mit einem Betrieb/);
});

test("Gewerbesteuererklärung der GbR: Was nicht passt, bricht ab", () => {
  const f = angaben("gewerblich", HALB);
  const b = buecher("60000,00");
  bricht(() => gewst(b, null), /fehlt die Feststellungsdatei/);
  bricht(() => gewst(b, angaben("freiberuflich", HALB)), /nur bei „gewerblich“/);
  bricht(() => gewst(b, f, { hebesatz: 410 }), /Hebesatz ist 410 %, in der Feststellungsdatei stehen 400 %/);
  bricht(() => gewst(b, f, { spenden: [{ an: "Verein", betrag: "10,00" }] }), /Spenden einer GbR/);
  bricht(() => gewst(b, { ...f, name: "Andere GbR" }), /genau gleich/);
  bricht(() => gewst(datei(2025, { ...GBR, rechtsform: "einzelunternehmen" }, [einnahme("steuerfrei-ohne-vorsteuer", "2025-05-05", { netto: "1,00" })]), f), /gehört nur zu einer GbR/);
  bricht(() => gewst(datei(2025, { ...GBR, rechtsform: "einzelunternehmen" }, [einnahme("steuerfrei-ohne-vorsteuer", "2025-05-05", { netto: "1,00" })]), null, { gleicheBeteiligteSeitVerlust: true }), /nur bei einer GbR/);
  const miete = angaben("gewerblich", [person("Ada", 1, 2, { verguetungen: ["lohn"] }), person("Ben", 1, 2)]);
  bricht(() => gewst(buecher("60000,00", [verguetung("5000,00", "miete")]), miete), /nur für bezahlte Arbeit/);
});

// Übergabe an die Einkommensteuer
const OHNE = { betrieb: null, lohn: false, kapital: false, krypto: false, vermietung: [] };
const esPerson = (name: string, anlagen: Felder, rest: Felder = {}): Felder => ({
  name, kirchensteuerpflichtig: false, anlagen: { ...OHNE, ...anlagen }, lohnersatz: "0,00",
  altersvorsorge: { arbeitnehmeranteil: "0,00", arbeitgeberanteil: "0,00", gesetzlicheRente: "0,00", versorgungswerk: "0,00", basisrente: "0,00" },
  krankenversicherung: { art: "privat", beitraege: "0,00", erstattet: "0,00", zuschuss: "0,00", wahlleistungen: "0,00" }, pflegeversicherung: { beitraege: "0,00", erstattet: "0,00", zuschuss: "0,00" },
  krankheitskostenAnspruch: false, weitereVorsorge: { arbeitslosigkeit: "0,00", erwerbsunfaehigkeit: "0,00", unfallHaftpflichtRisikoleben: "0,00" },
  behinderung: null, hinterbliebenenPauschbetrag: false, gewerbesteuer: null, ...rest,
});
const est = (personen: Felder[], ...anlagen: string[]): Einkommensteuer => estMit({}, personen, ...anlagen);
const estMit = (rest: Felder, personen: Felder[], ...anlagen: string[]): Einkommensteuer => berechneEinkommensteuer(leseEinkommensteuer(JSON.stringify({
  format: "steuern-einkommensteuer/1", jahr: 2025, ausschluss: Object.fromEntries(Object.keys(EST_AUSSCHLUESSE).map((k) => [k, false])), veranlagung: personen.length === 2 ? "zusammen" : "einzeln", personen, kinder: [],
  spenden: "0,00", kirchensteuer: { gezahlt: "0,00", erstattet: "0,00" }, belastungen: [], pflege: [], haushalt: { minijob: "0,00", dienste: "0,00", handwerker: "0,00" },
  vorauszahlungen: { einkommensteuer: "0,00", solidaritaetszuschlag: "0,00" }, ...rest,
})), anlagen, HEUTE);
const MIT = { beteiligungen: ["Test GbR"] };
const text = (roh: Roh): string => JSON.stringify(roh);
const eigener = (gewinn: string): string => datei(2025, { ...GBR, name: "Eigener Laden", rechtsform: "einzelunternehmen" }, [gewinn.startsWith("-") ? ausgabe("ohne-umsatzsteuer", "2025-05-05", { netto: gewinn.slice(1) }) : einnahme("steuerfrei-ohne-vorsteuer", "2025-05-05", { netto: gewinn })]);

test("Einkommensteuer: Anteil am freien Beruf", () => {
  const e = est([esPerson("Ada", MIT)], text(angaben("freiberuflich", HALB)), buecher("60000,00"));
  // 30.000 - 36, z = 1,2521: (176,64 × 1,2521 + 2.397) × 1,2521 + 1.015,13 = 4.293,3…
  assert.equal(e.zuVersteuernCent, 2996400);
  assert.equal(e.tariflicheSteuerCent, 429300);
  assert.equal(e.ermaessigungGewerbesteuerCent, 0);
  assert.ok(e.eintragungen.some((x) => x.formular === "Anlage S" && x.eingabe === "30000"));
});

test("Einkommensteuer: Anteil am Gewerbe und Ermäßigung nach § 35 EStG", () => {
  const mit = (hebesatz: number) => est([esPerson("Ada", MIT)], text(angaben("gewerblich", HALB, { gewerbesteuer: { hebesatz, hinzurechnungenOderKuerzungen: false } })), buecher("60000,00"));
  // 60.000 - 24.500 = 35.500 × 3,5 % = 1.242,50, abgerundet 1.242, davon die Hälfte 621. 4 × 621 = 2.484
  assert.equal(mit(410).ermaessigungGewerbesteuerCent, 248400);
  assert.equal(mit(400).ermaessigungGewerbesteuerCent, 248400);
  // Hebesatz 300 %: höchstens die gezahlte Steuer, 3.726 / 2
  assert.equal(mit(300).ermaessigungGewerbesteuerCent, 186300);
  assert.equal(mit(300).abschluss.einkommensteuerCent, 243000); // 4.293 - 1.863
});

test("Einkommensteuer: eigener Betrieb und GbR, die Grenze gilt je Betrieb", () => {
  const e = est([esPerson("Ada", { ...MIT, betrieb: "Eigener Laden" }, { gewerbesteuer: { messbetrag: "100,00", zuZahlen: "500,00" } })], text(angaben("gewerblich", HALB, { gewerbesteuer: { hebesatz: 300, hinzurechnungenOderKuerzungen: false } })), buecher("60000,00"), eigener("10000,00"));
  // 40.000 - 36, z = 2,2521: 7.309,3…
  assert.equal(e.tariflicheSteuerCent, 730900);
  // Laden: 4 × 100 = 400, weniger als 500. GbR: 3.726 / 2 = 1.863, weniger als 4 × 621. In einer Summe wären es falsche 2.363
  assert.equal(e.ermaessigungGewerbesteuerCent, 226300);
});

test("Einkommensteuer: Verlust im eigenen Gewerbe mindert den Anteil", () => {
  const e = est([esPerson("Ada", { ...MIT, betrieb: "Eigener Laden" }, { gewerbesteuer: { messbetrag: "0,00", zuZahlen: "0,00" } })], text(angaben("gewerblich", HALB)), buecher("60000,00"), eigener("-5000,00"));
  // 30.000 - 5.000 - 36 = 24.964, z = 0,7521: 2.917,8…
  assert.equal(e.zuVersteuernCent, 2496400);
  assert.equal(e.tariflicheSteuerCent, 291700);
});

test("Einkommensteuer: Paar, eine Person ist gewerblich im Minus, ihr Messbetrag aus der GbR zählt nicht", () => {
  const laden = (name: string, gewinn: string) => eigener(gewinn).replace("Eigener Laden", name);
  const bert = esPerson("Bert", { betrieb: "Laden Bert" }, { gewerbesteuer: { messbetrag: "1000,00", zuZahlen: "4100,00" } });
  const g = { gewerbesteuer: { hebesatz: 410, hinzurechnungenOderKuerzungen: false } };
  // Ada: 60.000 aus der GbR - 80.000 = -20.000. GbR: 95.500 × 3,5 % = 3.342,50, abgerundet 3.342, die Hälfte 1.671
  const a = est([esPerson("Ada", { ...MIT, betrieb: "Laden Ada" }, { gewerbesteuer: { messbetrag: "0,00", zuZahlen: "0,00" } }), bert], text(angaben("gewerblich", [person("Ada", 1, 2), person("Ben", 1, 2)], g)), buecher("120000,00"), laden("Laden Ada", "-80000,00"), laden("Laden Bert", "80000,00"));
  // 80.000 - 20.000 - 72 = 59.928, je Person 29.964: 4.293 × 2. Nur Bert: 4 × 1.000
  assert.deepEqual([a.tariflicheSteuerCent, a.ermaessigungGewerbesteuerCent, a.einkommensteuerCent], [858600, 400000, 458600]);
  assert.ok(a.rechenweg.some((z) => z.startsWith("Ada: ") && z.includes("Rn. 10")));
  // Auch ohne eigenen Laden: 8.000 Anteil - 9.000 eigene Kosten
  const kosten = [{ text: "Kurs", art: "fortbildung", betrag: "9000,00", datum: "2025-05-05" }];
  const b = est([esPerson("Ada", MIT), bert], text(angaben("gewerblich", [person("Ada", 1, 10, { eigeneKosten: kosten }), person("Ben", 9, 10)], g)), buecher("80000,00"), laden("Laden Bert", "80000,00"));
  assert.equal(b.ermaessigungGewerbesteuerCent, 400000);
  // Umgekehrt: eigener Laden 10.000 mit Messbetrag 100, Verlust aus der GbR. Es zählt die Summe aus beidem.
  const mitVerlust = (gewinn: string) => est([esPerson("Ada", { ...MIT, betrieb: "Laden Ada" }, { gewerbesteuer: { messbetrag: "100,00", zuZahlen: "410,00" } }), bert],
    text(angaben("gewerblich", [person("Ada", 1, 2), person("Ben", 1, 2)], g)), buecher(gewinn), laden("Laden Ada", "10000,00"), laden("Laden Bert", "80000,00"));
  // 10.000 - 20.000 = -10.000. 80.000 - 10.000 - 72 = 69.928, je Person 34.964: z = 1,7521, 5.757,1… × 2. Nur Bert: 4.000
  const c = mitVerlust("-40000,00");
  assert.deepEqual([c.tariflicheSteuerCent, c.ermaessigungGewerbesteuerCent, c.einkommensteuerCent], [1151400, 400000, 751400]);
  // 10.000 - 10.000 = 0 zählt auch nicht, 10.000 - 5.000 schon: 4.000 + 4 × 100
  assert.equal(mitVerlust("-20000,00").ermaessigungGewerbesteuerCent, 400000);
  assert.equal(mitVerlust("-10000,00").ermaessigungGewerbesteuerCent, 440000);
});

test("Einkommensteuer: Beispiel mit GbR und gemeinsamer Wohnung", () => {
  const dateien = ["gbr-2025.json", "gbr-feststellung-2025.json", "vermietung-gemeinsam-2025.json", "vermietung-feststellung-2025.json"].map(lies);
  const e = berechneEinkommensteuer(leseEinkommensteuer(lies("gbr-einkommensteuer-2025.json")), dateien, HEUTE);
  // 30.333 - 144 - 4.800 - 5.800 - 36, z = 0,211: 1.528,7…
  assert.equal(e.zuVersteuernCent, 1955300);
  assert.equal(e.tariflicheSteuerCent, 152800);
  assert.equal(e.ermaessigungGewerbesteuerCent, 152800); // 4 × 553,94 ist höher als die Steuer
  assert.equal(e.abschluss.einkommensteuerCent, -100000);
});

test("Gemeinsame Ferienwohnung: ohne eigene Nutzung geteilt, sonst Abbruch", () => {
  const roh = JSON.parse(lies("ferienwohnung-2025.json"));
  roh.ausschluss.miteigentum = true;
  const f = roh.ferienwohnung;
  delete f.gewinnabsicht;
  const mitNutzung = (nutzung: Felder): string => text({ ...roh, ferienwohnung: { ...f, nutzung, auslastung: [{ jahr: 2025, vermietet: 200, ortsueblich: 200 }], nachweise: { vermittlerSchliesstAus: false, inDerNaehe: false, andereFerienwohnung: false } } });
  const fest = rechne({ ...angaben("vermietung", [vermieter("Ada", 1, 2), vermieter("Ben", 1, 2)]), name: roh.objekt }, mitNutzung({ selbstnutzung: "keine", vermietet: 200, selbst: 0, leer: 165 }));
  // 13.800 − (3.600 + 714 + 2.400 + 357 + 1.800 + 1.380 + 262,20 + 1.500 + 27 + 595) = 13.800 − 12.635,20 = 1.164,80
  assert.deepEqual(einkuenfte(fest), [58240, 58240]);
  const { auslastung: _a, nachweise: _n, ...selbst } = JSON.parse(mitNutzung({ selbstnutzung: "jederzeit", vermietet: 150, selbst: 50, leer: 165 })).ferienwohnung;
  bricht(() => rechne({ ...angaben("vermietung", [vermieter("Ada", 1, 2), vermieter("Ben", 1, 2)]), name: roh.objekt }, text({ ...roh, ferienwohnung: { ...selbst, gewinnabsicht: "positiv" } })), /gemeinsamen Ferienwohnung/);
});

test("Einkommensteuer: Paar mit gemeinsamer Wohnung", () => {
  const roh = (paarZusammen: boolean) => text({ ...JSON.parse(lies("vermietung-feststellung-2025.json")), paarZusammen });
  const wohnung = lies("vermietung-gemeinsam-2025.json");
  const B = { beteiligungen: ["Musterweg 9, Wohnung 1, Beispielstadt"] };
  const paar = [esPerson("Mia Muster (erfunden)", { ...B, betrieb: "Eigener Laden" }, { gewerbesteuer: { messbetrag: "0,00", zuZahlen: "0,00" } }), esPerson("Tom Muster (erfunden)", B)];
  // Mia -143,17 wird -144, Tom 116,27 wird 116: 10.000 - 144 + 116 - 72
  assert.equal(est(paar, roh(true), wohnung, eigener("10000,00")).zuVersteuernCent, 990000);
  bricht(() => est(paar, roh(false), wohnung, eigener("10000,00")), /„paarZusammen“ false/);
  bricht(() => est([paar[0] as Felder], roh(true), wohnung, eigener("10000,00")), /passt nicht zur Einkommensteuerdatei/);
});

test("Einkommensteuer: Warnung, wenn dieselbe Wohnung unter zwei Namen doppelt zählen könnte", () => {
  const wohnung = JSON.parse(lies("vermietung-gemeinsam-2025.json"));
  const gemeinsam = text({ ...wohnung, objekt: "Gemeinsam" });
  const allein = text({ ...wohnung, objekt: "Allein", ausschluss: { ...wohnung.ausschluss, miteigentum: false } });
  const f = text({ ...angaben("vermietung", [vermieter("Ada", 1, 2), vermieter("Ben", 1, 2)]), name: "Gemeinsam" });
  const e = est([esPerson("Ada", { vermietung: ["Allein"], beteiligungen: ["Gemeinsam"] })], allein, gemeinsam, f);
  // 609,10 allein und 304,55 als Hälfte, je in vollen Euro: 609 + 304
  assert.equal(e.personen[0]?.vermietungCent, 91300);
  assert.equal(e.warnungen.length, 1);
  assert.match(e.warnungen[0] ?? "", /wirklich verschiedene Wohnungen\?.*„Allein“.*„Gemeinsam“/);
  const bestaetigt = (verschiedeneWohnungen: string[]) => estMit({ verschiedeneWohnungen }, [esPerson("Ada", { vermietung: ["Allein"], beteiligungen: ["Gemeinsam"] })], allein, gemeinsam, f);
  assert.match(bestaetigt(["Allein"]).warnungen[0] ?? "", /„Allein“.*„Gemeinsam“/);
  assert.deepEqual([bestaetigt(["Allein", "Gemeinsam"]).warnungen, bestaetigt(["Allein", "Gemeinsam"]).personen[0]?.vermietungCent], [[], 91300]);
  const nurAnteil = est([esPerson("Ada", { beteiligungen: ["Gemeinsam"] })], gemeinsam, f);
  assert.deepEqual([nurAnteil.personen[0]?.vermietungCent, nurAnteil.warnungen], [30400, []]);
  assert.deepEqual(est([esPerson("Ada", { vermietung: ["Allein"] })], allein).warnungen, []);
});

test("Einkommensteuer: fehlende und unpassende Dateien brechen ab", () => {
  const f = text(angaben("freiberuflich", HALB));
  const b = buecher("60000,00");
  bricht(() => est([esPerson("Ada", MIT)], f), /fehlt die Buchungsdatei/);
  bricht(() => est([esPerson("Ada", MIT)], b), /fehlt die Feststellungsdatei/);
  bricht(() => est([esPerson("Ada", MIT)]), /Es fehlt die Feststellungsdatei/);
  bricht(() => est([esPerson("Ada", {})], f, b), /gehört zu keiner Person/);
  bricht(() => est([esPerson("Eva", MIT)], f, b), /steht nicht unter „beteiligte“/);
  bricht(() => est([esPerson("Ada", MIT), esPerson("Ben", {})], f, b), /fehlt dort aber unter „beteiligungen“/);
  bricht(() => est([esPerson("Ada", MIT)], f, f, b), /mehrfach angehängt/);
  const tage = (name: string) => text(angaben("freiberuflich", [person("Ada", 1, 2, { homeofficeTage: 10 }), person("Ben", 1, 2)], { name }));
  bricht(() => est([esPerson("Ada", { beteiligungen: ["Test GbR", "Zweite GbR"] })], tage("Test GbR"), tage("Zweite GbR"), b, b.replace("Test GbR", "Zweite GbR")), /Homeoffice stehen in mehreren Dateien/);
});
