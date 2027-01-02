/** Alle Tage sind von Hand mit dem Kalender bestimmt. Namen und Zahlen sind erfunden. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { AKTE_AUSSCHLUESSE, type Gesamtbild, type Pflicht, PUNKTE, SteuernFehler, berechneGesamtbild, berechneUebersicht } from "../src/index.ts";

type Objekt = Record<string, any>;
const HEUTE = "2027-01-02";
const ICH = "Ida Probe", BUERO = "Büro", LADEN = "Laden", HOLDING = "Probe Holding UG", GMBH = "Probe GmbH";
const keine = { voranmeldung: "keine", dauerfristverlaengerung: false, zusammenfassendeMeldung: "keine", lohnsteuer: "keine" };
const quartal = { ...keine, voranmeldung: "quartal" };
const nicht = (grund: string): Objekt => ({ stand: "nicht-noetig", grund });
const ausschluss = Object.fromEntries(Object.keys(AKTE_AUSSCHLUESSE).map((k) => [k, false]));
const STEUERN = { person: ["einkommensteuer"], betrieb: ["gewerbesteuer"], gesellschaft: ["koerperschaftsteuer", "gewerbesteuer"] };

function akte(art: keyof typeof PUNKTE, name: string, jahr: Objekt = {}, mehr: Objekt = {}): Objekt {
  const stand = { ...Object.fromEntries(Object.keys(PUNKTE[art]).map((k) => [k, { stand: "fehlt" }])), ...jahr["stand"] };
  return {
    format: "steuern-akte/1", art, name, seit: null, allesErledigtBis: null, abgaben: [], erledigt: [], weitere: [], zahlungen: [], ausschluss, ...mehr,
    jahre: [{ jahr: 2026, steuerberatung: false, vorauszahlungen: Object.fromEntries(STEUERN[art].map((s) => [s, []])), ...(art === "person" ? { einkommensteuerPflicht: true } : { meldungen: keine }), ...jahr, stand }],
  };
}
const leer = { einkuenfte: [], anderes: [], betriebe: [], firmen: [], beteiligungen: [], darlehen: [] };
const person = (bild: Objekt, jahr: Objekt = {}, mehr: Objekt = {}): Objekt => akte("person", ICH, jahr, { gesamtbild: { ...leer, ...bild }, ...mehr });
const buero = (jahr: Objekt = {}, mehr: Objekt = {}): Objekt => akte("betrieb", BUERO, { meldungen: quartal, ...jahr, stand: { gewerbesteuer: nicht("Freier Beruf"), ...jahr["stand"] } }, mehr);
const ohneUst = { stand: { umsatzsteuer: nicht("Steht in der Umsatzsteuer von Büro") } };
const frei = { akte: BUERO, taetigkeit: "freier-beruf", gleichesFinanzamt: true };
const gewerbe = { akte: LADEN, taetigkeit: "gewerbe", gleichesFinanzamt: true };
const firmen = [{ akte: HOLDING, art: "holding" }, { akte: GMBH, art: "laufend" }];
const kette = (holding: string, gmbh: string): Objekt[] => [{ von: ICH, an: HOLDING, anteil: holding }, { von: HOLDING, an: GMBH, anteil: gmbh }];
const gesellschaften = (): Objekt[] => [akte("gesellschaft", HOLDING, { stand: { umsatzsteuer: nicht("Keine Umsätze") } }), akte("gesellschaft", GMBH)];

const rechne = (akten: Objekt[], { heute = HEUTE, jahr = 2026, dateien = [] as { pfad: string; text: string }[] } = {}): Gesamtbild =>
  berechneGesamtbild([...akten.map((a, i) => ({ pfad: `${i}/akte.json`, text: JSON.stringify(a) })), ...dateien], heute, jahr);
const alle = (g: Gesamtbild): Pflicht[] => g.steuerpflichtige.flatMap((s) => s.pflichten);
const eine = (g: Gesamtbild, anfang: string): Pflicht => alle(g).find((p) => p.was.startsWith(anfang)) ?? assert.fail(`${anfang} fehlt: ${alle(g).map((p) => p.was).join(" | ")}`);
const themen = (g: Gesamtbild): string[] => g.beruehrungen.map((b) => b.thema);
const bricht = (was: () => unknown, muster: RegExp): void => {
  assert.throws(was, (f: unknown) => f instanceof SteuernFehler && muster.test(f.meldungen.join("\n")) || assert.fail(f instanceof SteuernFehler ? f.meldungen.join("\n") : String(f)));
};
/** Fertig, wenn: Jede Pflicht nennt Frist und Skill, oder sagt klar, dass es den Teil noch nicht gibt. */
function vollstaendig(g: Gesamtbild): void {
  const skills = new Set(readdirSync(new URL("../../../.agents/skills/", import.meta.url)));
  for (const p of alle(g)) {
    if (p.lage === "nicht-noetig") { assert.notEqual(p.stand, "", p.was); continue; }
    assert.ok(p.bis !== null, `${p.was}: kein Tag`);
    assert.ok(p.skill === null ? p.gehtNicht !== null : skills.has(p.skill), `${p.was}: weder Skill noch Grund`);
  }
  for (const b of g.beruehrungen) assert.ok(b.skill === null || skills.has(b.skill), b.thema);
}

const ordner = (name: string) => {
  const wurzel = new URL(`../../../beispiel/${name}/`, import.meta.url);
  return (readdirSync(wurzel, { recursive: true }) as string[]).map((p) => p.replaceAll("\\", "/")).filter((p) => p.endsWith(".json")).map((pfad) => ({ pfad, text: readFileSync(new URL(pfad, wurzel), "utf8") }));
};
const beispiel = (datei: string) => ({ pfad: `0/${datei}`, text: readFileSync(new URL(`../../../beispiel/${datei}`, import.meta.url), "utf8") });

test("Beispiel: Gehalt, freier Beruf, Holding und GmbH am 02.01.2027", () => {
  const g = berechneGesamtbild(ordner("gesamtbild"), HEUTE, 2026);
  vollstaendig(g);
  const kurz = (i: number) => g.steuerpflichtige[i]!.pflichten.filter((p) => p.lage === "offen").map((p) => [p.bis, p.was.replaceAll(" (erfunden)", ""), p.skill]);
  // 10.01.2027 ist ein Sonntag, 31.07.2027 ein Samstag.
  assert.deepEqual(kurz(0), [
    ["2027-01-11", "Umsatzsteuer-Voranmeldungen 2026 abgeben und zahlen", "umsatzsteuer-voranmeldung"],
    ["2027-08-02", "Einkommensteuererklärung 2026 abgeben", "einkommensteuer"],
    ["2027-08-02", "Anlage N 2026 (Lohn oder Gehalt)", "anlage-n"],
    ["2027-08-02", "Anlage S 2026 (Gewinn von Felsenmeer Illustration)", "einkommensteuer"],
    ["2027-08-02", "Einnahmenüberschussrechnung 2026 abgeben", "euer"],
    ["2027-08-02", "Umsatzsteuererklärung 2026 abgeben", "umsatzsteuer-jahreserklaerung"],
  ]);
  // Kleine Gesellschaft: sechs Monate für den Abschluss, elf für die Feststellung, zwölf für die Offenlegung
  const abschluss = ["jahresabschluss-holding", "jahresabschluss-gmbh"].map((skill) => [
    ["2027-06-30", "Jahresabschluss 2026 aufstellen", skill], ["2027-08-02", "Körperschaftsteuererklärung 2026 abgeben", skill], ["2027-08-02", "Gewerbesteuererklärung 2026 abgeben", skill], ["2027-08-02", "E-Bilanz 2026 abgeben", skill],
    ["2027-11-30", "Abschluss 2026 feststellen und über den Gewinn beschließen", "offenlegung"], ["2027-12-31", "Abschluss 2026 beim Unternehmensregister einreichen", "offenlegung"],
  ]);
  assert.deepEqual(kurz(1), abschluss[0]);
  assert.deepEqual(kurz(2).filter((x) => !x[1]!.startsWith("Umsatzsteuer")), abschluss[1]);
  assert.deepEqual(themen(g), ["gewinn-neben-lohn", "geschaefte-mit-eigener-firma", "darlehen", "organschaft"]);
  assert.match(g.beruehrungen[0]!.text, /ab 400,00 € im Jahr und 100,00 € je Termin/);
});

test("Dieselben Tage wie in der Übersicht, und keine Frist des Jahres geht verloren", () => {
  const dateien = ordner("gesamtbild");
  const g = berechneGesamtbild(dateien, HEUTE, 2026), u = berechneUebersicht(dateien, HEUTE);
  const drin = new Set(alle(g).flatMap((p) => p.kennungen.map((k) => `${p.akte} ${k}`)));
  for (const f of u.fristen.filter((x) => /-2026(-|$)/.test(x.kennung))) assert.ok(drin.has(`${f.akte} ${f.kennung}`), `${f.akte}: ${f.titel} fehlt`);
});

test("Mit Steuerberatung: letzter Tag ist der 29.02.2028, ein Dienstag im Schaltjahr", () => {
  const g = rechne([person({ einkuenfte: ["lohn"] }, { steuerberatung: true })]);
  assert.equal(eine(g, "Einkommensteuererklärung").bis, "2028-02-29");
  assert.equal(eine(g, "Anlage N").bis, "2028-02-29");
  assert.match(g.steuerpflichtige[0]!.hinweise.join(), /Steuerberatung/);
});

test("Zwei Betriebe: freier Beruf und Gewerbe getrennt, eine Umsatzsteuer", () => {
  const g = rechne([person({ betriebe: [frei, gewerbe] }), buero(), akte("betrieb", LADEN, ohneUst)]);
  vollstaendig(g);
  assert.equal(g.steuerpflichtige.length, 1);
  assert.equal(alle(g).filter((p) => p.was.startsWith("Umsatzsteuererklärung") && p.lage !== "nicht-noetig").length, 1);
  assert.match(eine(g, "Umsatzsteuer-Voranmeldungen").was, /für alle Betriebe zusammen/);
  assert.match(eine(g, "Umsatzsteuererklärung").gehtNicht ?? "", /zählt mehrere Betriebe nicht zusammen/);
  assert.match(eine(g, "Einkommensteuererklärung").gehtNicht ?? "", /mehr als einem Betrieb bricht/);
  assert.deepEqual(alle(g).filter((p) => p.was.startsWith("Einnahmen")).map((p) => p.akte), [BUERO, LADEN]);
  assert.deepEqual(alle(g).filter((p) => p.was.startsWith("Gewerbesteuererklärung") && p.lage !== "nicht-noetig").map((p) => p.akte), [LADEN]);
  assert.ok(eine(g, "Anlage S") && eine(g, "Anlage G"));
  assert.deepEqual(themen(g), ["eine-umsatzsteuer"]);
});

test("Abbruch: zwei Umsatzsteuern, freier Beruf mit Gewerbesteuer", () => {
  bricht(() => rechne([person({ betriebe: [frei, gewerbe] }), buero(), akte("betrieb", LADEN)]), /nur ein Unternehmen/);
  bricht(() => rechne([person({ betriebe: [frei] }), buero({ stand: { gewerbesteuer: { stand: "fehlt" } } })]), /freier Beruf zahlt keine/);
});

test("Abbruch: Angaben passen nicht zusammen", () => {
  const mit = (bild: Objekt) => () => rechne([person({ betriebe: [frei], firmen, ...bild }), buero(), ...gesellschaften()]);
  bricht(() => rechne([akte("person", ICH)]), /In keiner Akte steht „gesamtbild“/);
  bricht(() => rechne([person({}), { ...person({}), name: "Zweite Person" }]), /in mehreren Akten/);
  bricht(() => rechne([{ ...akte("gesellschaft", GMBH), gesamtbild: leer }]), /nur in die Akte der Person/);
  bricht(mit({ firmen: [{ akte: "Gibt es nicht", art: "holding" }] }), /keine Akte/);
  bricht(mit({ firmen: [{ akte: BUERO, art: "laufend" }] }), /nicht eine GmbH oder UG/);
  bricht(mit({ firmen: [...firmen, firmen[0]] }), /doppelt/);
  bricht(mit({ beteiligungen: [{ von: BUERO, an: GMBH, anteil: "10" }] }), /Betriebsvermögen/);
  bricht(mit({ beteiligungen: [...kette("100", "60"), { von: ICH, an: GMBH, anteil: "40,01" }] }), /mehr als 100 %/);
  bricht(mit({ beteiligungen: [{ von: HOLDING, an: GMBH, anteil: "60" }, { von: GMBH, an: HOLDING, anteil: "10" }] }), /an sich selbst beteiligt/);
  bricht(mit({ beteiligungen: [{ von: ICH, an: GMBH, anteil: "0" }] }), /größer als 0/);
  bricht(mit({ darlehen: [{ von: ICH, an: BUERO, zinsen: false }] }), /Einlage oder Entnahme/);
  bricht(mit({ einkuenfte: ["lotto"] }), /„lotto“/);
  bricht(() => rechne([person({})], { jahr: 2028 }), /2028/);
  // Genau 100 % geht.
  assert.doesNotThrow(mit({ beteiligungen: [...kette("100", "60"), { von: ICH, an: GMBH, anteil: "40" }] }));
});

test("Mehrheit: 50 % reichen nicht, mehr als 50 % auch über die Holding", () => {
  const rechnung = { am: "2026-09-15", richtung: "an", partner: GMBH, art: "rechnung", betrag: "119,00" };
  const text = (holding: string, gmbh: string, mehr: Objekt[] = []): [string, boolean] => {
    const g = rechne([person({ betriebe: [frei], firmen, beteiligungen: [...kette(holding, gmbh), ...mehr] }), buero({}, { zahlungen: [rechnung] }), ...gesellschaften()]);
    return [g.beruehrungen.find((b) => b.thema === "geschaefte-mit-eigener-firma")?.text ?? "", themen(g).includes("organschaft")];
  };
  for (const [fall, bestimmt] of [[text("100", "50"), false], [text("100", "50,01"), true], [text("50", "100"), false], [text("50,01", "100"), true],
    // 30 % selbst und 21 % über die eigene Holding sind zusammen 51 %.
    [text("100", "21", [{ von: ICH, an: GMBH, anteil: "30" }]), true]] as const) {
    assert.match(fall[0], /wie ihn auch Fremde vereinbart hätten/);
    assert.deepEqual([/Du bestimmst/.test(fall[0]), fall[1]], [bestimmt, bestimmt]);
  }
  // Ohne Beteiligung ist es ein Geschäft unter Fremden.
  assert.deepEqual(themen(rechne([person({ betriebe: [frei], firmen }), buero({}, { zahlungen: [rechnung] }), ...gesellschaften()])), []);
});

test("Darlehen: Richtung, Zinsen und die Grenze von 10 %", () => {
  const hinweis = (d: Objekt, anteil = "100"): string | undefined => rechne([person({ einkuenfte: ["kapital"], firmen, beteiligungen: kette(anteil, "60"), darlehen: [d] }), ...gesellschaften()]).beruehrungen.find((b) => b.thema === "darlehen")?.text;
  assert.match(hinweis({ von: ICH, an: HOLDING, zinsen: false })!, /keine Einlage/);
  assert.match(hinweis({ von: HOLDING, an: ICH, zinsen: false })!, /verdeckte Gewinnausschüttung/);
  assert.match(hinweis({ von: GMBH, an: HOLDING, zinsen: false })!, /verdeckte Gewinnausschüttung.*zwischen zwei Firmen/);
  assert.match(hinweis({ von: ICH, an: HOLDING, zinsen: true }, "10")!, /mindestens 10 %.*persönlichen Steuersatz/);
  assert.equal(hinweis({ von: ICH, an: HOLDING, zinsen: true }, "9,99"), undefined);
});

test("Was die Befehle nicht rechnen, steht bei der Firma", () => {
  const g = rechne([person({ firmen, beteiligungen: [{ von: GMBH, an: HOLDING, anteil: "100" }] }), akte("gesellschaft", HOLDING, { meldungen: { ...keine, lohnsteuer: "jahr" } }), akte("gesellschaft", GMBH)]);
  vollstaendig(g);
  const abschluss = (name: string) => g.steuerpflichtige.find((s) => s.name === name)!.pflichten.find((p) => p.was.startsWith("Jahresabschluss"))!;
  assert.match(abschluss(HOLDING).gehtNicht ?? "", /„holding“ bricht.*andere Gesellschaft hält Anteile.*Lohnsteuer/);
  assert.match(abschluss(GMBH).gehtNicht ?? "", /„gmbh“ bricht.*hält Anteile an einer anderen Firma/);
  assert.deepEqual(abschluss(GMBH).fehlt, []);
});

test("Anderes Finanzamt, GbR, Ausschüttung und eigene Worte", () => {
  const akten = (jahr: Objekt): Objekt[] => [
    person({ einkuenfte: ["gbr"], anderes: ["Lizenz aus einem alten Buch"], betriebe: [{ ...frei, gleichesFinanzamt: false }], firmen: [firmen[1]!], beteiligungen: [{ von: ICH, an: GMBH, anteil: "100" }] }, jahr),
    buero(), akte("gesellschaft", GMBH, {}, { zahlungen: [{ am: "2026-11-12", richtung: "an", partner: ICH, art: "ausschuettung", betrag: "736,25" }] }),
  ];
  const g = rechne(akten({}));
  vollstaendig(g);
  assert.deepEqual([eine(g, "Erklärung zur gesonderten").bis, eine(g, "Erklärung zur gesonderten").skill], ["2027-08-02", null]);
  assert.deepEqual([eine(g, "Feststellungserklärung").bis, eine(g, "Feststellungserklärung").skill], ["2027-08-02", "feststellung"]);
  assert.match(eine(g, "Lizenz aus").gehtNicht ?? "", /Selbst beschrieben/);
  assert.deepEqual([eine(g, "Kapitalertragsteuer").bis, eine(g, "Kapitalertragsteuer").skill], ["2026-11-12", "gewinnausschuettung"]);
  // Ohne eigene Steuererklärung fallen nur ihre Anlagen weg, nicht die Feststellungen.
  const ohne = rechne(akten({ einkommensteuerPflicht: false, stand: { einkommensteuer: nicht("Keine Pflicht") } }));
  assert.ok(eine(ohne, "Erklärung zur gesonderten") && eine(ohne, "Feststellungserklärung"));
  assert.equal(alle(ohne).some((p) => p.was.startsWith("Anlage S")), false);
});

test("Anteilstausch und Schenkung: Hinweis nur mit Datei und nur, solange es zählt", () => {
  const tausch = beispiel("anteilstausch-2026.json"), schenkung = beispiel("schenkung-2026.json");
  const ohne = rechne([person({})]);
  assert.deepEqual(themen(ohne), []);
  const g = rechne([person({})], { dateien: [tausch] });
  assert.deepEqual(themen(g), ["sperrfrist"]);
  // Der erste Nachweis ist am 31. Mai fällig, 2027 ein Montag.
  assert.deepEqual([eine(g, "Jährlicher Nachweis").bis, eine(g, "Jährlicher Nachweis").skill], ["2027-05-31", "anteilstausch"]);
  const s = rechne([person({})], { dateien: [schenkung] });
  // Zehn Jahre: Am 02.05.2031 zählt die Schenkung vom 03.05.2021 noch mit, am 03.05.2031 nicht mehr.
  assert.match(s.beruehrungen[0]?.text ?? "", /Die vom 03\.05\.2021 zählt ab dem 03\.05\.2031 nicht mehr mit, die vom 20\.11\.2026 zählt ab dem 20\.11\.2036/);
  const spaeter = (heute: string): string => rechne([person({})], { heute, dateien: [schenkung] }).beruehrungen[0]?.text ?? "";
  assert.match(spaeter("2031-05-02"), /03\.05\.2021/);
  assert.doesNotMatch(spaeter("2031-05-03"), /03\.05\.2021/);
});

test("Klären: Was fehlt oder sich widerspricht", () => {
  const offen = (akten: Objekt[], jahr = 2026): string => rechne(akten, { jahr }).klaeren.map((k) => `${k.akte}: ${k.text}`).join("\n");
  assert.match(offen([person({}), buero()]), /Büro: Diese Akte steht nicht im Gesamtbild/);
  assert.match(offen([person({ firmen: [firmen[1]!] }), akte("gesellschaft", GMBH)]), /Wem gehört diese Firma/);
  assert.match(offen([person({ betriebe: [frei] }, { einkommensteuerPflicht: false }), buero()]), /über 410,00 €/);
  assert.match(offen([person({ betriebe: [{ ...frei, taetigkeit: "gewerbe" }] }), buero()]), /Eines davon ist falsch/);
  const zahlung = (art: string, richtung: string): Objekt => ({ am: "2026-06-01", richtung, partner: GMBH, art, betrag: "500,00" });
  const mitFirma = (art: string, richtung: string): Objekt[] => [person({ firmen: [firmen[1]!], beteiligungen: [{ von: ICH, an: GMBH, anteil: "100" }] }, {}, { zahlungen: [zahlung(art, richtung)] }), akte("gesellschaft", GMBH)];
  assert.match(offen(mitFirma("gehalt", "von")), /fehlt „lohn“/);
  assert.match(offen(mitFirma("darlehen", "an")), /fehlt es unter „darlehen“/);
});

test("Ohne Eintrag „gesamtbild“ bleibt die Übersicht, wie sie ist", () => {
  const a = person({ einkuenfte: ["lohn"] });
  const { gesamtbild: _, ...ohne } = a;
  const u = (x: Objekt) => berechneUebersicht([{ pfad: "a/akte.json", text: JSON.stringify(x) }], HEUTE);
  assert.deepEqual(u(a), u(ohne));
});
