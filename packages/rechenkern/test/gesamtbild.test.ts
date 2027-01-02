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
  for (const u of g.ungeprueft) for (const s of u.skills) assert.ok(skills.has(s), u.was);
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
  assert.deepEqual(themen(g), ["gewinn-neben-lohn", "gewinn-neben-lohn", "gewinn-neben-lohn", "geschaefte-mit-eigener-firma", "darlehen", "organschaft"]);
  assert.match(rechne([person({ einkuenfte: ["lohn"], betriebe: [frei] }), buero()]).beruehrungen[1]!.text, /ab 400,00 € im Jahr und 100,00 € je Termin/);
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
  assert.match(hinweis({ von: ICH, an: HOLDING, zinsen: false })!, /zählen bei der Firma nicht als Geld/);
  assert.match(hinweis({ von: HOLDING, an: ICH, zinsen: false })!, /verdeckte Gewinnausschüttung/);
  assert.match(hinweis({ von: GMBH, an: HOLDING, zinsen: false })!, /verdeckte Gewinnausschüttung.*zwischen zwei Firmen/);
  // „darlehenskrise“ rechnet den Gesellschafter als Geldgeber, nicht die Tochter.
  assert.doesNotMatch(hinweis({ von: GMBH, an: HOLDING, zinsen: false })!, /darlehenskrise/);
  assert.match(hinweis({ von: HOLDING, an: GMBH, zinsen: false })!, /nicht als Geld.*zwischen zwei Firmen prüft der Befehl „darlehen“ nicht.*„darlehenskrise“/);
  const skill = (von: string, an: string) => rechne([person({ firmen, beteiligungen: kette("100", "60"), darlehen: [{ von, an, zinsen: false }] }), ...gesellschaften()]).beruehrungen.find((b) => b.thema === "darlehen")?.skill;
  assert.deepEqual([skill(HOLDING, GMBH), skill(GMBH, HOLDING), skill(ICH, GMBH)], ["darlehenskrise", null, "darlehen"]);
  assert.match(hinweis({ von: ICH, an: HOLDING, zinsen: true }, "10")!, /mindestens 10 %.*persönlichen Steuersatz/);
  assert.equal(hinweis({ von: ICH, an: HOLDING, zinsen: true }, "9,99"), undefined);
  // Darlehen an die Tochter der Holding: BFH VIII R 27/15 verlangt die Mehrheit in der Holding und mindestens 10 % der Holding an der Tochter.
  const tochter = (holding: string, gmbh: string): boolean => /persönlichen Steuersatz/.test(rechne([person({ einkuenfte: ["kapital"], firmen, beteiligungen: kette(holding, gmbh), darlehen: [{ von: ICH, an: GMBH, zinsen: true }] }), ...gesellschaften()]).beruehrungen.find((b) => b.thema === "darlehen")?.text ?? "");
  assert.deepEqual([tochter("50,01", "10"), tochter("50", "10"), tochter("50,01", "9,99")], [true, false, false]);
});

test("Was die Befehle nicht rechnen, steht bei der Firma", () => {
  const g = rechne([person({ firmen, beteiligungen: [{ von: GMBH, an: HOLDING, anteil: "100" }] }), akte("gesellschaft", HOLDING, { meldungen: { ...keine, lohnsteuer: "jahr" } }), akte("gesellschaft", GMBH)]);
  vollstaendig(g);
  const abschluss = (name: string) => g.steuerpflichtige.find((s) => s.name === name)!.pflichten.find((p) => p.was.startsWith("Jahresabschluss"))!;
  assert.match(abschluss(HOLDING).gehtNicht ?? "", /„holding“ bricht.*andere Gesellschaft hält Anteile.*Lohn oder Gehalt/);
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

const klaeren = (akten: Objekt[], jahr = 2026): string => rechne(akten, { jahr }).klaeren.map((k) => `${k.akte}: ${k.text}`).join("\n");
const gehalt = (richtung: string, partner: string): Objekt => ({ am: "2026-06-30", richtung, partner, art: "gehalt", betrag: "2100,00" });

test("Gehalt ohne Lohnsteuer: nachfragen, auch wenn es nur auf einer Seite steht", () => {
  const akten = (name: string, lohnsteuer: string, beiDerFirma: boolean): Objekt[] => [
    person({ einkuenfte: ["lohn"], firmen, beteiligungen: kette("100", "60") }, {}, { zahlungen: beiDerFirma ? [] : [gehalt("von", name)] }),
    ...gesellschaften().map((a) => a["name"] === name ? { ...a, zahlungen: beiDerFirma ? [gehalt("an", ICH)] : [], jahre: [{ ...a["jahre"][0], meldungen: { ...keine, lohnsteuer } }] } : a),
  ];
  for (const name of [HOLDING, GMBH]) for (const seite of [true, false]) {
    assert.match(klaeren(akten(name, "keine", seite)), new RegExp(`${name}: 2026 floss Gehalt.*§ 41a EStG`));
    assert.doesNotMatch(klaeren(akten(name, "jahr", seite)), /floss Gehalt/);
  }
  const g = rechne(akten(HOLDING, "keine", true));
  assert.match(alle(g).find((p) => p.akte === HOLDING && p.was.startsWith("Jahresabschluss"))!.gehtNicht ?? "", /„holding“ bricht.*Lohn oder Gehalt/);
  // Steuerjahr 2026, jährliche Anmeldung: 10.01.2027 ist ein Sonntag.
  assert.equal(eine(rechne(akten(GMBH, "jahr", true)), "Lohnsteuer").bis, "2027-01-11");
});

test("Was erst nach dem Jahr beginnt, löst nichts aus", () => {
  const spaet = (seit: string): Gesamtbild => rechne([
    person({ einkuenfte: ["lohn"], betriebe: [frei, { ...gewerbe, gleichesFinanzamt: false }] }), buero(),
    seit > "2026-12-31" ? akte("betrieb", LADEN, { jahr: 2027 }, { seit }) : akte("betrieb", LADEN, ohneUst, { seit }),
  ]);
  const g = spaet("2027-01-01");
  vollstaendig(g);
  assert.match(g.steuerpflichtige[0]!.hinweise.join(), /Laden begann erst am 01\.01\.2027/);
  assert.equal(alle(g).some((p) => p.akte === LADEN || /Anlage G|gesonderten/.test(p.was)), false);
  assert.equal(eine(g, "Umsatzsteuererklärung").gehtNicht, null);
  assert.equal(eine(g, "Einkommensteuererklärung").gehtNicht, null);
  assert.equal(themen(g).includes("eine-umsatzsteuer"), false);
  assert.ok(g.beruehrungen.every((b) => !b.betrifft.includes(LADEN)));
  // Ein Tag früher zählt er.
  const da = spaet("2026-12-31");
  assert.ok(eine(da, "Anlage G") && eine(da, "Erklärung zur gesonderten"));
  // Nur ein späterer Betrieb: kein Gewinn neben dem Lohn, keine Frage nach der Pflicht.
  const nur = [person({ einkuenfte: ["lohn"], betriebe: [gewerbe] }, { einkommensteuerPflicht: false }), akte("betrieb", LADEN, { jahr: 2027 }, { seit: "2027-02-01" })];
  assert.deepEqual(themen(rechne(nur)), []);
  assert.doesNotMatch(klaeren(nur), /410,00/);
});

test("Die Umsatzsteuer steht beim ältesten Betrieb", () => {
  const akten = (ust: string, seitBuero: string | null, seitLaden: string): Objekt[] => [
    person({ betriebe: [frei, gewerbe] }),
    buero(ust === BUERO ? {} : { meldungen: keine, stand: { umsatzsteuer: nicht("Steht bei Laden") } }, { seit: seitBuero }),
    akte("betrieb", LADEN, ust === LADEN ? { meldungen: quartal } : ohneUst, { seit: seitLaden }),
  ];
  bricht(() => rechne(akten(LADEN, null, "2026-09-01")), /„Büro“ begann aber früher.*in der Akte von „Büro“/);
  bricht(() => rechne(akten(LADEN, "2026-08-31", "2026-09-01")), /„Büro“ begann aber früher/);
  assert.doesNotThrow(() => rechne(akten(LADEN, "2026-09-01", "2026-09-01")));
  // Alle vier Quartale: Das letzte endet am Sonntag, 10.01.2027.
  const g = rechne(akten(BUERO, null, "2026-09-01"));
  assert.deepEqual([eine(g, "Umsatzsteuer-Voranmeldungen").kennungen.length, eine(g, "Umsatzsteuer-Voranmeldungen").lage], [4, "ueberfaellig"]);
  // Verweist jeder auf den anderen, fehlt sie ganz.
  const ohne = (grund: string): Objekt[] => [person({ betriebe: [frei, gewerbe] }), buero({ meldungen: keine, stand: { umsatzsteuer: nicht(grund) } }), akte("betrieb", LADEN, { stand: { umsatzsteuer: nicht(grund) } })];
  assert.match(klaeren(ohne("Steht beim anderen")), /Dann gibt es gar keine/);
  assert.doesNotMatch(klaeren(ohne("Kleinunternehmer")), /Dann gibt es gar keine/);
  const klein = rechne(ohne("Kleinunternehmer")).beruehrungen[0]!;
  assert.match(klein.text, /Grenzen für Kleinunternehmer gelten für alle Umsätze zusammen/);
  assert.deepEqual([/einer Umsatzsteuer/.test(klein.text), klein.skill], [false, null]);
});

test("Mehrere Betriebe: Nur die EÜR geht je Betrieb", () => {
  const g = rechne([person({ betriebe: [frei, gewerbe] }), buero(), akte("betrieb", LADEN, ohneUst)]);
  const laden = (was: string): Pflicht => alle(g).find((p) => p.akte === LADEN && p.was.startsWith(was))!;
  assert.match(laden("Gewerbesteuererklärung").gehtNicht ?? "", /„gewerbesteuer“ ab/);
  assert.equal(laden("Einnahmen").gehtNicht, null);
  assert.match(eine(g, "Einkommensteuererklärung").gehtNicht ?? "", /Nur die EÜR geht je Betrieb/);
  const allein = rechne([person({ betriebe: [gewerbe] }), akte("betrieb", LADEN)]);
  assert.equal(eine(allein, "Gewerbesteuererklärung").gehtNicht, null);
});

test("Betrieb und Ferienwohnung oder Zimmer: eine Umsatzsteuer mit den Fristen des Betriebs", () => {
  const mit = (jahr: Objekt = {}, betriebe: Objekt[] = [frei], mehr: Objekt[] = []): Gesamtbild => rechne([person({ einkuenfte: ["vermietung"], betriebe }), buero(jahr), ...mehr]);
  const g = mit();
  vollstaendig(g);
  const b = g.beruehrungen.find((x) => x.thema === "eine-umsatzsteuer") ?? assert.fail("Hinweis fehlt");
  assert.deepEqual([b.betrifft, b.skill], [[BUERO], "umsatzsteuer-voranmeldung"]);
  assert.match(b.text, /auch steuerfreie von festen Mietern.*„bereich“: "vermietung" in der Buchungsdatei von Büro.*Gewerberäumen.*verzichtet/);
  // Die Voranmeldung geht, und nur die Gemeinschaft hat noch eigene Fristen.
  assert.equal(eine(g, "Umsatzsteuer-Voranmeldungen").gehtNicht, null);
  assert.deepEqual(g.ungeprueft.map((u) => /zusammen mit anderen/.test(u.was)), [true]);
  assert.match(eine(g, "Anlage V 2026").was, /bei Untervermietung Anlage V-Sonstige/);
  // Ohne laufende Umsatzsteuer fehlt z. B. die Meldung zur Gebühr eines Portals im Ausland. Zwei Betriebe rechnet das Programm nicht zusammen.
  const klein = mit({ meldungen: keine, stand: { umsatzsteuer: nicht("Kleinunternehmer") } });
  assert.deepEqual([themen(klein).includes("eine-umsatzsteuer"), /dieselbe Umsatzsteuer wie dein Betrieb/.test(klein.ungeprueft[0]!.was)], [false, true]);
  const zwei = mit({}, [frei, gewerbe], [akte("betrieb", LADEN, ohneUst)]);
  assert.match(eine(zwei, "Umsatzsteuer-Voranmeldungen").gehtNicht ?? "", /zählt mehrere Betriebe nicht zusammen/);
  assert.match(zwei.ungeprueft[0]!.was, /dieselbe Umsatzsteuer wie dein Betrieb/);
});

test("GbR, Vermietung und Bilanz: Was hier nicht geprüft ist, steht da", () => {
  const g = rechne([person({ einkuenfte: ["gbr", "vermietung"], betriebe: [gewerbe] }), akte("betrieb", LADEN, { stand: { euer: nicht("Ich mache eine Bilanz") } })]);
  vollstaendig(g);
  assert.deepEqual([eine(g, "Anlage S, G oder V").bis, eine(g, "Anlage S, G oder V").skill], ["2027-08-02", "einkommensteuer"]);
  assert.match(g.ungeprueft[0]!.was, /GbR.*EÜR, Umsatzsteuer, Gewerbesteuer und Lohnsteuer/);
  assert.match(g.ungeprueft[1]!.was, /Vermietung zusammen mit anderen.*: Umsatzsteuer/);
  assert.match(g.ungeprueft[2]!.was, /Laden: Bilanz und E-Bilanz/);
  assert.deepEqual(rechne([person({ einkuenfte: ["lohn", "rente", "kapital", "krypto"] })]).ungeprueft, []);
});

test("Gesonderte Feststellung mit Steuerberatung des Betriebs: 29.02.2028", () => {
  const tag = (steuerberatung: boolean): string | null => eine(rechne([person({ betriebe: [{ ...frei, gleichesFinanzamt: false }] }), buero({ steuerberatung })]), "Erklärung zur gesonderten").bis;
  assert.deepEqual([tag(true), tag(false)], ["2028-02-29", "2027-08-02"]);
});

test("Pflicht zur Steuererklärung: Nachfrage bei allen Einkünften neben dem Lohn", () => {
  const frage = (bild: Objekt): boolean => /über 410,00 €/.test(klaeren([person({ einkuenfte: ["lohn"], ...bild }, { einkommensteuerPflicht: false })]));
  for (const e of ["vermietung", "rente", "gbr", "kapital", "krypto"]) assert.equal(frage({ einkuenfte: ["lohn", e] }), true, e);
  assert.equal(frage({ anderes: ["Lizenz aus einem alten Buch"] }), true);
  assert.equal(frage({}), false);
});

test("Abhaken: Kapitalertragsteuer und Feststellungen", () => {
  const akten = (firma: Objekt[], betrieb: Objekt[], ich: Objekt[]): Objekt[] => [
    person({ einkuenfte: ["gbr"], betriebe: [{ ...frei, gleichesFinanzamt: false }], firmen: [firmen[1]!], beteiligungen: [{ von: ICH, an: GMBH, anteil: "100" }] }, {}, { erledigt: ich }),
    buero({}, { erledigt: betrieb }), akte("gesellschaft", GMBH, {}, { erledigt: firma, zahlungen: [{ am: "2026-11-12", richtung: "an", partner: ICH, art: "ausschuettung", betrag: "736,25" }] }),
  ];
  const offen = akten([], [], []);
  assert.match(klaeren(offen), /am Tag nach dem Beschluss fällig \(§ 44 Abs\. 2 EStG\)/);
  assert.deepEqual(["Kapitalertragsteuer", "Erklärung zur gesonderten", "Feststellungserklärung"].map((w) => eine(rechne(offen), w).kennungen[0]), ["kapitalertragsteuer-2026-11-12", "gesonderte-feststellung-2026", "gbr-feststellung-2026"]);
  const haken = (frist: string, am: string): Objekt[] => [{ frist, am }];
  const spaeter = { heute: "2027-06-01" };
  const fertig = akten(haken("kapitalertragsteuer-2026-11-12", "2026-11-12"), haken("gesonderte-feststellung-2026", "2027-05-03"), haken("gbr-feststellung-2026", "2027-05-03"));
  const g = rechne(fertig, spaeter);
  for (const w of ["Kapitalertragsteuer", "Erklärung zur gesonderten", "Feststellungserklärung"]) assert.equal(eine(g, w).lage, "erledigt", w);
  assert.equal(g.klaeren.some((k) => /Haken|Tag nach dem Beschluss/.test(k.text)), false);
  // Falscher Tag, falsche Akte und ein Haken vor dem Ende des Jahres zählen nicht.
  assert.match(klaeren(akten(haken("kapitalertragsteuer-2026-11-13", "2026-11-13"), [], [])), /„kapitalertragsteuer-2026-11-13“ zählt nicht/);
  assert.match(klaeren(akten([], [], haken("gesonderte-feststellung-2026", "2027-01-01"))), /zählt nicht/);
  assert.match(klaeren(akten([], haken("gesonderte-feststellung-2026", "2026-12-31"), [])), /zählt nicht/);
});

test("Andere Jahre, kleine Beteiligung, Organschaft mit Kleinunternehmer", () => {
  const ich = person({});
  // Steuerjahr 2025 mit Steuerberatung: 28.02.2027 ist ein Sonntag.
  const zwei = { ...ich, jahre: [{ ...ich["jahre"][0], jahr: 2025, steuerberatung: true }, ich["jahre"][0]] };
  assert.match(klaeren([zwei]), /Aus anderen Jahren ist noch 1 Frist offen oder überfällig: .*2025.*bis 01\.03\.2027/);
  bricht(() => rechne([person({ beteiligungen: [{ von: ICH, an: "Startup GmbH", anteil: "5" }] })]), /kleine Beteiligung.*„kapital“/);
  const klein = buero({ meldungen: keine, stand: { umsatzsteuer: nicht("Kleinunternehmer") } });
  const g = rechne([person({ betriebe: [frei], firmen, beteiligungen: kette("100", "60") }), klein, ...gesellschaften()]);
  assert.match(g.beruehrungen.find((b) => b.thema === "organschaft")?.text ?? "", /direkt oder über andere Firmen die Mehrheit an Probe GmbH/);
  assert.ok(!g.nichtUnterstuetzt.some((t) => /^(Gesonderte Feststellungen|Kapitalertragsteuer)/.test(t)));
});

test("Darlehen mit Zinsen an die eigene Firma: Anlage KAP und Frage nach der Pflicht", () => {
  const akten = (einkuenfte: string[], zinsen: boolean, von = ICH): Objekt[] => [
    person({ einkuenfte, betriebe: von === BUERO ? [frei] : [], firmen: [firmen[1]!], beteiligungen: [{ von: ICH, an: GMBH, anteil: "100" }], darlehen: [{ von, an: GMBH, zinsen }] }, { einkommensteuerPflicht: false }),
    ...(von === BUERO ? [buero()] : []), akte("gesellschaft", GMBH),
  ];
  const fehlt = klaeren(akten(["lohn"], true));
  assert.match(fehlt, /Darlehen an Probe GmbH.*fehlt „kapital“.*Anlage KAP.*§ 32d Abs\. 2 Nr\. 1 Buchst\. b und Abs\. 3/);
  assert.match(fehlt, /über 410,00 €/);
  const da = klaeren(akten(["lohn", "kapital"], true));
  assert.deepEqual([/fehlt „kapital“/.test(da), /über 410,00 €/.test(da)], [false, true]);
  assert.doesNotMatch(klaeren(akten(["lohn"], false)), /kapital|410,00/);
  // Gehört das Darlehen zum Betrieb, sind die Zinsen dessen Gewinn.
  assert.doesNotMatch(klaeren(akten(["lohn"], true, BUERO)), /fehlt „kapital“/);
});

test("Geld zwischen der Person und ihren Betrieben ist Entnahme oder Einlage", () => {
  const fluss = (art: string, von: string, an: string, seiten = [von, an]): string => {
    const z = (name: string): Objekt => ({ zahlungen: [...(name === von && seiten.includes(von) ? [{ am: "2026-06-30", richtung: "an", partner: an, art, betrag: "900,00" }] : []), ...(name === an && seiten.includes(an) ? [{ am: "2026-06-30", richtung: "von", partner: von, art, betrag: "900,00" }] : [])] });
    return klaeren([person({ betriebe: [frei, gewerbe] }, {}, z(ICH)), buero({}, z(BUERO)), akte("betrieb", LADEN, ohneUst, z(LADEN))]);
  };
  for (const [art, anlage] of [["gehalt", "keine Lohnsteuer, keine Anlage N"], ["miete", "keine Anlage V"], ["zinsen", "keine Anlage KAP"], ["darlehen", "kein Darlehen"]] as const) {
    for (const [von, an] of [[LADEN, ICH], [LADEN, BUERO]] as const) for (const seiten of [[von, an], [von], [an]]) {
      const text = fluss(art, von, an, seiten);
      assert.match(text, new RegExp(`Laden: 2026 floss Geld an ${an}.*eine Entnahme.*${anlage}`));
      assert.equal(text.split("dieselbe Person").length, 2);
      assert.doesNotMatch(text, /§ 41a|fehlt „|unter „darlehen“/);
    }
  }
  assert.match(fluss("darlehen", ICH, LADEN), /eine Einlage.*„einlage“/);
  assert.doesNotMatch(fluss("entnahme", LADEN, ICH), /dieselbe Person/);
  // Gehalt an eine andere Person bleibt eine Frage, der Hinweis auf § 41a EStG steht nur bei Firmen.
  const zweite = klaeren([person({ betriebe: [frei] }), buero({}, { zahlungen: [gehalt("an", "Ole Probe")] }), akte("person", "Ole Probe")]);
  assert.match(zweite, /Büro: 2026 floss Gehalt an Ole Probe.*Ist das eine Anstellung/);
  assert.doesNotMatch(zweite, /§ 41a|dieselbe Person/);
});

test("Zahlung nur auf einer Seite, Vermietung an die eigene Firma, Umsatzsteuer beim späteren Betrieb", () => {
  const z = (art: string, richtung: string, partner: string): Objekt => ({ zahlungen: [{ am: "2026-11-12", richtung, partner, art, betrag: "800,00" }] });
  const akten = (ich: Objekt, firma: Objekt, einkuenfte: string[] = [], anteil = "100"): Objekt[] => [person({ einkuenfte, firmen: [firmen[1]!], beteiligungen: [{ von: ICH, an: GMBH, anteil }] }, {}, ich), akte("gesellschaft", GMBH, {}, firma)];
  for (const [art, einkunft] of [["gehalt", "lohn"], ["miete", "vermietung"], ["zinsen", "kapital"]] as const) assert.match(klaeren(akten({}, z(art, "an", ICH))), new RegExp(`fehlt „${einkunft}“`));
  // Ausschüttung nur beim Empfänger
  const g = rechne(akten(z("ausschuettung", "von", GMBH), {}));
  vollstaendig(g);
  assert.deepEqual([eine(g, "Kapitalertragsteuer").akte, eine(g, "Kapitalertragsteuer").bis], [GMBH, "2026-11-12"]);
  assert.match(eine(g, "Kapitalertragsteuer").stand, /Tag laut Empfänger/);
  // Auf beiden Seiten, an der Bank zwei Tage auseinander: Es zählt nur der Tag der Firma.
  const beide = rechne(akten({ zahlungen: [{ ...z("ausschuettung", "von", GMBH)["zahlungen"][0], am: "2026-11-14" }] }, z("ausschuettung", "an", ICH)));
  assert.deepEqual(alle(beide).filter((p) => p.was.startsWith("Kapitalertragsteuer")).map((p) => p.bis), ["2026-11-12"]);
  const organschaft = (firma: Objekt, anteil: string): boolean => themen(rechne(akten({}, firma, ["vermietung"], anteil))).includes("organschaft");
  assert.deepEqual([organschaft(z("miete", "an", ICH), "50,01"), organschaft(z("miete", "an", ICH), "50"), organschaft({}, "100")], [true, false, false]);
  const spaeter = (grund: string): string => klaeren([person({ betriebe: [frei, gewerbe] }), buero({ meldungen: keine, stand: { umsatzsteuer: nicht(grund) } }), akte("betrieb", LADEN, { jahr: 2027 }, { seit: "2027-02-01" })]);
  assert.match(spaeter("Steht bei Laden"), /Büro: Die Umsatzsteuer 2026 soll bei „Laden“ stehen/);
  assert.doesNotMatch(spaeter("Kleinunternehmer"), /soll bei/);
});
