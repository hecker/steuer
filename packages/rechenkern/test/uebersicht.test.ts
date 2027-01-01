/** Alle Tage sind von Hand mit dem Kalender bestimmt. Namen und Zahlen sind erfunden. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { AKTE_AUSSCHLUESSE, PUNKTE, SteuernFehler, type Uebersicht, abweichungText, berechneUebersicht, kalenderdatei } from "../src/index.ts";

type Objekt = Record<string, any>;
const HEUTE = "2026-10-05";
const keine = { voranmeldung: "keine", dauerfristverlaengerung: false, zusammenfassendeMeldung: "keine", lohnsteuer: "keine" };
const ausschluss = Object.fromEntries(Object.keys(AKTE_AUSSCHLUESSE).map((k) => [k, false]));
const offen = (art: keyof typeof PUNKTE): Objekt => Object.fromEntries(Object.keys(PUNKTE[art]).map((k) => [k, { stand: "fehlt" }]));
const STEUERN = { person: ["einkommensteuer"], betrieb: ["gewerbesteuer"], gesellschaft: ["koerperschaftsteuer", "gewerbesteuer"] };

const jahr = (art: keyof typeof PUNKTE, j: number, mehr: Objekt = {}): Objekt => ({
  jahr: j, steuerberatung: false, vorauszahlungen: Object.fromEntries(STEUERN[art].map((s) => [s, []])),
  ...(art === "person" ? { einkommensteuerPflicht: true } : { meldungen: keine }), ...mehr, stand: { ...offen(art), ...mehr["stand"] },
});
const akte = (art: keyof typeof PUNKTE, jahre: Objekt[], mehr: Objekt = {}): Objekt =>
  ({ format: "steuern-akte/1", art, name: "Probe (erfunden)", seit: null, jahre, allesErledigtBis: null, abgaben: [], erledigt: [], weitere: [], zahlungen: [], ausschluss, ...mehr });
const datei = (pfad: string, inhalt: unknown) => ({ pfad, text: JSON.stringify(inhalt) });
const rechne = (a: Objekt, heute = HEUTE, ...mehr: { pfad: string; text: string }[]): Uebersicht => berechneUebersicht([datei("a/akte.json", a), ...mehr], heute);
const tage = (u: Uebersicht, ...kennungen: string[]): (string | undefined)[] => kennungen.map((k) => u.fristen.find((f) => f.kennung === k)?.faellig);
const eine = (u: Uebersicht, kennung: string) => u.fristen.find((f) => f.kennung === kennung) ?? assert.fail(`${kennung} fehlt: ${u.fristen.map((f) => f.kennung).join(", ")}`);
const bricht = (was: () => unknown, muster: RegExp): void => {
  assert.throws(was, (f: unknown) => f instanceof SteuernFehler && muster.test(f.meldungen.join("\n")) || assert.fail(f instanceof SteuernFehler ? f.meldungen.join("\n") : String(f)));
};

const BEISPIEL = new URL("../../../beispiel/fristen/", import.meta.url);
const beispiel = () => (readdirSync(BEISPIEL, { recursive: true }) as string[]).map((p) => p.replaceAll("\\", "/")).filter((p) => p.endsWith(".json"))
  .map((pfad) => ({ pfad, text: readFileSync(new URL(pfad, BEISPIEL), "utf8") }));

test("Beispiel am 05.10.2026: Person, Betrieb und zwei Gesellschaften", () => {
  const u = berechneUebersicht(beispiel(), HEUTE);
  assert.deepEqual(u.akten.map((a) => a.art), ["person", "betrieb", "gesellschaft", "gesellschaft"]);
  assert.deepEqual(u.klaeren, []);
  const kurz = (f: Uebersicht["fristen"][number]): string => `${f.faellig} ${f.akte.replace(" (erfunden)", "")} ${f.kennung.replace(/-[0-9a-f]{6}$/, "")}`;
  assert.deepEqual(u.fristen.filter((f) => f.stand === "ueberfaellig").map(kurz), ["2026-09-10 Wolkenwerk GmbH lohnsteuer-2026-08"]);
  // Abgegeben, aber nicht bezahlt: bleibt überfällig, jetzt nur noch mit der Zahlung.
  assert.equal(u.fristen[0]?.titel, "Lohnsteuer-Anmeldung August 2026 bezahlen");
  assert.match(eine(u, "voranmeldung-2026-08").hinweise.join(" "), /02\.10\.2026 wurde abgelehnt und zählt nicht/);
  assert.equal(u.fristen[0]?.kennung, "lohnsteuer-2026-08");
  assert.equal(u.fristen[0]?.tageNoch, -25);
  assert.deepEqual(u.fristen.filter((f) => f.stand === "offen" && f.faellig <= "2027-01-31").map(kurz), [
    "2026-10-12 Sandkorn Beratung voranmeldung-2026-Q3",
    "2026-10-12 Wolkenwerk GmbH voranmeldung-2026-08",
    "2026-10-12 Wolkenwerk GmbH lohnsteuer-2026-09",
    "2026-10-19 Mira Sandkorn einspruch-einkommensteuer-2025-2026-09-14",
    "2026-10-19 Mira Sandkorn nachzahlung-einkommensteuer-2025-2026-09-14",
    "2026-10-26 Wolkenwerk GmbH zusammenfassende-meldung-2026-Q3",
    "2026-11-10 Wolkenwerk GmbH voranmeldung-2026-09",
    "2026-11-10 Wolkenwerk GmbH lohnsteuer-2026-10",
    "2026-11-16 Wolkenwerk GmbH vorauszahlung-gewerbesteuer-2026-Q4",
    "2026-11-30 Wolkenwerk GmbH eigene-2026-11-30",
    "2026-12-04 Mira Sandkorn anzeige-2026-09-04",
    "2026-12-10 Mira Sandkorn vorauszahlung-einkommensteuer-2026-Q4",
    "2026-12-10 Wolkenwerk GmbH voranmeldung-2026-10",
    "2026-12-10 Wolkenwerk GmbH lohnsteuer-2026-11",
    "2026-12-10 Wolkenwerk GmbH vorauszahlung-koerperschaftsteuer-2026-Q4",
    "2026-12-31 Wolkenwerk GmbH offenlegung-2025",
    "2027-01-11 Sandkorn Beratung voranmeldung-2026-Q4",
    "2027-01-11 Wolkenwerk GmbH voranmeldung-2026-11",
    "2027-01-11 Wolkenwerk GmbH lohnsteuer-2026-12",
    "2027-01-25 Wolkenwerk GmbH zusammenfassende-meldung-2026-Q4",
  ]);
  assert.deepEqual(u.fristen.filter((f) => f.art === "nachweis").map((f) => f.faellig)[0], "2027-05-31");
  // Umsatzsteuer 2025: Frist Freitag, 31.07.2026, abgegeben am 12.08.2026
  assert.deepEqual(u.fristen.filter((f) => f.zuSpaet).map((f) => f.kennung), ["umsatzsteuer-2025"]);
  assert.equal(u.zahlungen.passend, 3);
  assert.deepEqual(u.zahlungen.abweichungen.map((a) => [a.was, a.gezahlt?.betragCent]), [["fehlt", 310000], ["art", 500000]]);
  assert.match(abweichungText(u.zahlungen.abweichungen[0]!), /3\.100,00 €, Gehalt, am 31\.08\.2026\. In der Akte von Mira Sandkorn \(erfunden\) fehlt der Eingang/);
});

test("Steuererklärungen: 7 oder 14 Monate, Wochenende, Schaltjahr, Frist vom Finanzamt, freiwillig", () => {
  const faelle: [number, Objekt, string, string][] = [
    [2025, {}, "2026-07-31", "2026-07-31"], // Freitag
    [2025, { steuerberatung: true }, "2027-02-28", "2027-03-01"], // Sonntag
    [2026, {}, "2027-07-31", "2027-08-02"], // Samstag
    [2026, { steuerberatung: true }, "2028-02-29", "2028-02-29"], // Dienstag im Schaltjahr
    [2027, {}, "2028-07-31", "2028-07-31"], // Montag
    [2027, { steuerberatung: true }, "2029-02-28", "2029-02-28"], // Mittwoch
    [2025, { stand: { einkommensteuer: { stand: "fehlt", bis: "2026-10-31" } } }, "2026-10-31", "2026-10-31"], // Samstag, wird nicht verschoben
    [2025, { einkommensteuerPflicht: false }, "2029-12-31", "2029-12-31"],
  ];
  for (const [j, mehr, gesetzlich, faellig] of faelle) {
    const f = eine(rechne(akte("person", [jahr("person", j, mehr)])), `einkommensteuer-${j}`);
    assert.deepEqual([f.gesetzlich, f.faellig], [gesetzlich, faellig], `${j} ${JSON.stringify(mehr)}`);
  }
  const gesetzt = eine(rechne(akte("person", [jahr("person", 2025, { stand: { einkommensteuer: { stand: "fehlt", bis: "2026-10-31" } } })])), "einkommensteuer-2025");
  assert.match(gesetzt.hinweise.join(" "), /kein Werktag \(Samstag\)/);
  // Eine Möglichkeit, die vorbei ist, ist nicht überfällig.
  assert.equal(eine(rechne(akte("person", [jahr("person", 2025, { einkommensteuerPflicht: false })]), "2030-01-01"), "einkommensteuer-2025").stand, "verstrichen");
});

test("Der letzte Tag ist noch offen, am Tag danach ist die Frist überfällig", () => {
  const a = akte("person", [jahr("person", 2025)]);
  const stand = (heute: string) => { const f = eine(rechne(a, heute), "einkommensteuer-2025"); return [f.stand, f.tageNoch]; };
  assert.deepEqual(stand("2026-07-30"), ["offen", 1]);
  assert.deepEqual(stand("2026-07-31"), ["offen", 0]);
  assert.deepEqual(stand("2026-08-01"), ["ueberfaellig", -1]);
});

test("Vorauszahlungen: Wochenende, und Feiertag nur in einzelnen Ländern bleibt beim früheren Tag", () => {
  const u = rechne(akte("gesellschaft", [2025, 2026, 2027].map((j) => jahr("gesellschaft", j, { vorauszahlungen: { koerperschaftsteuer: [1, 2, 3, 4], gewerbesteuer: [1, 2, 3, 4] } }))));
  const gewst = (j: number) => tage(u, ...[1, 2, 3, 4].map((q) => `vorauszahlung-gewerbesteuer-${j}-Q${q}`));
  const kst = (j: number) => tage(u, ...[1, 2, 3, 4].map((q) => `vorauszahlung-koerperschaftsteuer-${j}-Q${q}`));
  assert.deepEqual(gewst(2025), ["2025-02-17", "2025-05-15", "2025-08-15", "2025-11-17"]);
  assert.deepEqual(gewst(2026), ["2026-02-16", "2026-05-15", "2026-08-17", "2026-11-16"]);
  assert.deepEqual(gewst(2027), ["2027-02-15", "2027-05-18", "2027-08-16", "2027-11-15"]); // 15.05. Samstag, 17.05. Pfingstmontag
  assert.deepEqual(kst(2025), ["2025-03-10", "2025-06-10", "2025-09-10", "2025-12-10"]);
  assert.deepEqual(kst(2026), ["2026-03-10", "2026-06-10", "2026-09-10", "2026-12-10"]);
  assert.deepEqual(kst(2027), ["2027-03-10", "2027-06-10", "2027-09-10", "2027-12-10"]);
  assert.match(eine(u, "vorauszahlung-gewerbesteuer-2025-Q3").hinweise.join(" "), /Mariä Himmelfahrt/);
  const nurZwei = rechne(akte("person", [jahr("person", 2026, { vorauszahlungen: { einkommensteuer: [4, 2] } })]));
  assert.deepEqual(nurZwei.fristen.filter((f) => f.art === "zahlung").map((f) => f.faellig), ["2026-12-10", "2026-06-10"].sort());
});

test("Meldungen: Dauerfristverlängerung, Sondervorauszahlung, Zusammenfassende Meldung und Lohnsteuer", () => {
  const m = (mehr: Objekt) => ({ meldungen: { ...keine, ...mehr } });
  const u = rechne(akte("betrieb", [jahr("betrieb", 2026, m({ voranmeldung: "monat", dauerfristverlaengerung: true, zusammenfassendeMeldung: "monat", lohnsteuer: "monat" }))]));
  // Sondervorauszahlung: 10.02.2026, Dienstag. Januar: ein Monat mehr. Voranmeldung für den April: 10.06.2026, Mittwoch.
  assert.deepEqual(tage(u, "sondervorauszahlung-2026", "voranmeldung-2026-01", "voranmeldung-2026-04", "voranmeldung-2026-12"), ["2026-02-10", "2026-03-10", "2026-06-10", "2027-02-10"]);
  // Die Dauerfristverlängerung gilt nicht für Zusammenfassende Meldung und Lohnsteuer. 25.05.2026: Pfingstmontag. 10.01.2027: Sonntag.
  assert.deepEqual(tage(u, "zusammenfassende-meldung-2026-04", "lohnsteuer-2026-01", "lohnsteuer-2026-12"), ["2026-05-26", "2026-02-10", "2027-01-11"]);
  const q = rechne(akte("betrieb", [jahr("betrieb", 2026, m({ voranmeldung: "quartal", dauerfristverlaengerung: true, lohnsteuer: "quartal" }))]));
  assert.deepEqual(tage(q, "sondervorauszahlung-2026", "voranmeldung-2026-Q1", "lohnsteuer-2026-Q1"), [undefined, "2026-05-11", "2026-04-10"]); // 10.05. Sonntag
  const j = rechne(akte("betrieb", [jahr("betrieb", 2026, m({ lohnsteuer: "jahr" }))]));
  assert.deepEqual(tage(j, "lohnsteuer-2026"), ["2027-01-11"]);
});

test("Beginn mitten im Jahr: erst ab dem ersten Zeitraum", () => {
  const u = rechne(akte("betrieb", [jahr("betrieb", 2026, { meldungen: { ...keine, voranmeldung: "monat", dauerfristverlaengerung: true, lohnsteuer: "monat" } })], { seit: "2026-05-20" }));
  const k = u.fristen.map((f) => f.kennung);
  assert.equal(k.filter((x) => x.startsWith("voranmeldung-")).length, 8);
  assert.ok(!k.includes("voranmeldung-2026-04") && k.includes("voranmeldung-2026-05"));
  assert.deepEqual(tage(u, "sondervorauszahlung-2026"), ["2026-06-10"]);
  assert.deepEqual(u.klaeren, []);
  bricht(() => rechne(akte("betrieb", [jahr("betrieb", 2025)], { seit: "2026-05-20" })), /2025 liegt vor „seit“/);
});

test("Abschluss: sechs, elf und zwölf Monate. Am Wochenende bleibt der Tag mit Hinweis stehen", () => {
  const u = rechne(akte("gesellschaft", [2025, 2026, 2027].map((j) => jahr("gesellschaft", j))));
  assert.deepEqual(tage(u, "abschluss-2025", "feststellung-2025", "offenlegung-2025"), ["2026-06-30", "2026-11-30", "2026-12-31"]);
  assert.deepEqual(tage(u, "abschluss-2026", "feststellung-2026", "offenlegung-2026"), ["2027-06-30", "2027-11-30", "2027-12-31"]);
  assert.deepEqual(tage(u, "abschluss-2027", "feststellung-2027", "offenlegung-2027"), ["2028-06-30", "2028-11-30", "2028-12-31"]);
  assert.match(eine(u, "offenlegung-2027").hinweise.join(" "), /31\.12\.2028 ist kein Werktag \(Sonntag\).*nicht belegt/);
  const frueh = rechne(akte("gesellschaft", [jahr("gesellschaft", 2025, { stand: { abschluss: { stand: "erledigt", am: "2026-05-04" }, offenlegung: { stand: "offengelegt", am: "2026-06-01" } } })]));
  assert.match(frueh.klaeren.map((k) => k.text).join(" "), /offengelegt, aber noch nicht festgestellt/);
});

test("Abhaken: einzeln, alles bis zu einem Tag, zu spät und was nicht zählt", () => {
  const j = jahr("betrieb", 2026, { meldungen: { ...keine, voranmeldung: "quartal" }, vorauszahlungen: { gewerbesteuer: [1, 2, 3, 4] } });
  const u = rechne(akte("betrieb", [jahr("betrieb", 2025), j], { allesErledigtBis: "2026-07-09", abgaben: [{ frist: "voranmeldung-2026-Q2", abgegebenAm: "2026-07-13", bezahltAm: "2026-07-10" }, { frist: "voranmeldung-2026-Q3", abgegebenAm: "2026-09-29", betrag: "0,00" }], erledigt: [{ frist: "voranmeldung-2026-Q4", am: "2026-10-01" }, { frist: "euer-2025", am: "2026-07-01" }, { frist: "gibt-es-nicht", am: "2026-07-01" }] }));
  const stand = (k: string) => { const f = eine(u, k); return [f.stand, f.erledigtAm, f.zuSpaet]; };
  assert.deepEqual(stand("voranmeldung-2026-Q1"), ["erledigt", null, false]); // 10.04.
  assert.deepEqual(stand("vorauszahlung-gewerbesteuer-2026-Q2"), ["erledigt", null, false]); // 15.05.
  assert.deepEqual(stand("voranmeldung-2026-Q2"), ["erledigt", "2026-07-13", true]); // 10.07., Freitag
  assert.equal(eine(u, "voranmeldung-2026-Q3").stand, "offen"); // vor dem Ende des Quartals geht es nicht
  assert.equal(eine(u, "vorauszahlung-gewerbesteuer-2026-Q3").stand, "ueberfaellig");
  assert.equal(eine(u, "euer-2025").stand, "ueberfaellig"); // Erklärungen hakt „allesErledigtBis“ nie ab
  const texte = u.klaeren.map((k) => k.text).join("\n");
  for (const muster of [/voranmeldung-2026-Q3“ ist am 29\.09\.2026 abgegeben, geht aber erst/, /voranmeldung-2026-Q4“ steht unter „erledigt“. Trag Abgabe und Zahlung getrennt/, /euer-2025“ steht unter „erledigt“/, /gibt-es-nicht“ unter „erledigt“ gehört zu keiner Frist/]) assert.match(texte, muster);
});

test("Abgegeben und bezahlt sind zwei Schritte", () => {
  const meldungen = { ...keine, voranmeldung: "quartal", zusammenfassendeMeldung: "quartal" };
  const mit = (abgabe: Objekt, heute = "2026-07-20", frist = "voranmeldung-2026-Q2") => {
    const u = rechne(akte("betrieb", [jahr("betrieb", 2025), jahr("betrieb", 2026, { meldungen })], { abgaben: [{ frist, ...abgabe }] }), heute);
    assert.deepEqual(u.klaeren, []);
    return eine(u, frist);
  };
  const kurz = (abgabe: Objekt, heute?: string) => { const f = mit(abgabe, heute); return [f.stand, f.titel.split("2026 ")[1], f.erledigtAm, f.zuSpaet]; };
  const am = { abgegebenAm: "2026-07-06" };
  // Frist und Fälligkeit: Freitag, 10.07.2026
  assert.deepEqual(kurz({ ...am, betrag: "476,92" }), ["ueberfaellig", "bezahlen", null, false]);
  assert.deepEqual(kurz({ ...am, betrag: "476,92" }, "2026-07-10"), ["offen", "bezahlen", null, false]);
  assert.deepEqual(kurz({ ...am, betrag: "476,92", bezahltAm: "2026-07-10" }), ["erledigt", "abgeben und zahlen", "2026-07-10", false]);
  assert.deepEqual(kurz({ ...am, betrag: "476,92", bezahltAm: "2026-07-13" }), ["erledigt", "abgeben und zahlen", "2026-07-13", true]);
  assert.deepEqual(kurz({ ...am, lastschrift: true }), ["erledigt", "abgeben und zahlen", "2026-07-06", false]);
  assert.deepEqual(kurz({ ...am, betrag: "0,00" }), ["erledigt", "abgeben und zahlen", "2026-07-06", false]);
  assert.deepEqual(kurz({ ...am, betrag: "-77,00" }), ["erledigt", "abgeben und zahlen", "2026-07-06", false]);
  assert.deepEqual(kurz({ ...am }), ["ueberfaellig", "bezahlen", null, false]);
  assert.deepEqual(kurz({ bezahltAm: "2026-07-08" }), ["ueberfaellig", "abgeben", null, false]);
  assert.deepEqual(kurz({ ...am, ergebnis: "abgelehnt", transferticket: "erfunden-1" }), ["ueberfaellig", "abgeben und zahlen", null, false]);
  assert.deepEqual(kurz({ ...am, ergebnis: "abgelehnt", bezahltAm: "2026-07-08" }), ["ueberfaellig", "abgeben", null, false]);
  // Mit der Zusammenfassenden Meldung wird kein Geld fällig. Frist: Samstag, 25.07.2026, also 27.07.
  assert.equal(mit(am, "2026-07-20", "zusammenfassende-meldung-2026-Q2").stand, "erledigt");
  // „allesErledigtBis“ überdeckt keine abgelehnte Abgabe.
  const u = rechne(akte("betrieb", [jahr("betrieb", 2025), jahr("betrieb", 2026, { meldungen })], { allesErledigtBis: "2026-07-31", abgaben: [{ frist: "voranmeldung-2026-Q2", ...am, ergebnis: "abgelehnt" }] }));
  assert.equal(eine(u, "voranmeldung-2026-Q2").stand, "ueberfaellig");
  // Eine abgelehnte Steuererklärung ist nicht abgegeben.
  const e = rechne(akte("person", [jahr("person", 2025, { stand: { einkommensteuer: { stand: "abgegeben", am: "2026-07-20", ergebnis: "abgelehnt" } } }), jahr("person", 2026)]));
  assert.deepEqual([eine(e, "einkommensteuer-2025").stand, e.staende[0]?.punkte[0]?.text], ["ueberfaellig", "abgelehnt, zählt nicht"]);
  // Transferticket und Betrag kommen nie in den Kalender.
  const k = rechne(akte("betrieb", [jahr("betrieb", 2026, { meldungen })], { abgaben: [{ frist: "voranmeldung-2026-Q2", ...am, transferticket: "et-4711-geheim", betrag: "476,92" }] }));
  assert.doesNotMatch(kalenderdatei(k.fristen, HEUTE).replaceAll("\r\n ", ""), /geheim|476/);
});

test("Nachzahlung laut Umsatzsteuererklärung: einen Monat nach der Abgabe, ohne Bescheid", () => {
  const mit = (stand: Objekt, abgaben: Objekt[] = [], heute = HEUTE) => rechne(akte("betrieb", [jahr("betrieb", 2025, { stand: { umsatzsteuer: stand } }), jahr("betrieb", 2026)], { abgaben, allesErledigtBis: heute }), heute);
  const ab = (am: string) => ({ stand: "abgegeben", am });
  const zahlung = "zahlung-umsatzsteuer-2025";
  // 20.08.2026 Donnerstag. 12.09.2026 Samstag. 31.08. hat im September keinen 31., der 30.09.2026 ist Mittwoch.
  for (const [am, gesetzlich, faellig] of [["2026-07-20", "2026-08-20", "2026-08-20"], ["2026-08-12", "2026-09-12", "2026-09-14"], ["2026-08-31", "2026-09-30", "2026-09-30"]] as const) {
    const f = eine(mit(ab(am)), zahlung);
    assert.deepEqual([f.gesetzlich, f.faellig, f.stand], [gesetzlich, faellig, "ueberfaellig"], am);
  }
  const stand = (a: Objekt, heute?: string) => { const f = eine(mit(ab("2026-08-12"), [{ frist: zahlung, ...a }], heute), zahlung); return [f.stand, f.zuSpaet]; };
  assert.deepEqual(stand({ betrag: "84,20" }), ["ueberfaellig", false]);
  assert.deepEqual(stand({ betrag: "84,20" }, "2026-09-14"), ["offen", false]);
  assert.deepEqual(stand({ betrag: "84,20", bezahltAm: "2026-09-14" }), ["erledigt", false]);
  assert.deepEqual(stand({ betrag: "84,20", bezahltAm: "2026-09-15" }), ["erledigt", true]);
  for (const a of [{ lastschrift: true }, { betrag: "0,00" }, { betrag: "-12,00" }]) assert.deepEqual(stand(a), ["erledigt", false]);
  const keineFrist = (u: Uebersicht) => assert.ok(!u.fristen.some((f) => f.kennung === zahlung));
  for (const s of [{ stand: "fehlt" }, { ...ab("2026-08-12"), ergebnis: "abgelehnt" }, { stand: "bescheid-da", am: "2026-09-14", geprueft: true }]) keineFrist(mit(s));
  const texte = (u: Uebersicht) => u.klaeren.map((k) => k.text).join("\n");
  assert.match(texte(mit({ stand: "fehlt" }, [{ frist: zahlung, bezahltAm: "2026-09-01" }])), /nicht abgegeben\. Bitte prüfen/);
  // Kommt ein Bescheid, geht die offene eigene Nachzahlung nicht still verloren.
  assert.match(texte(mit({ stand: "bescheid-da", am: "2026-09-14" }, [{ frist: zahlung, betrag: "84,20" }])), /ist nach „abgaben“ nicht bezahlt/);
  assert.doesNotMatch(texte(mit({ stand: "bescheid-da", am: "2026-09-14" }, [{ frist: zahlung, betrag: "84,20", bezahltAm: "2026-09-01" }])), /zahlung-umsatzsteuer/);
});

test("Gründer melden ab 2027 jeden Monat, sonst steht es unter „klären“", () => {
  const texte = (seit: string | null, j: number, meldungen: Objekt, mehr: Objekt = {}) =>
    rechne(akte("betrieb", [...[2025, 2026, 2027].filter((x) => x !== j && (seit === null || x >= Number(seit.slice(0, 4)))).map((x) => jahr("betrieb", x, { meldungen: { ...keine, voranmeldung: "monat" } })), jahr("betrieb", j, { meldungen: { ...keine, ...meldungen }, ...mehr })], { seit }), "2027-06-01").klaeren.map((k) => k.text).join("\n");
  const quartal = { voranmeldung: "quartal" };
  for (const seit of ["2027-02-01", "2026-05-01", "2026-01-01"]) for (const m of [quartal, {}]) assert.match(texte(seit, 2027, m), /Voranmeldungen 2027: .*jeden Monat \(§ 18 Abs\. 2 Satz 4 UStG\)/, seit);
  assert.equal(texte("2026-05-01", 2027, { voranmeldung: "monat" }), "");
  // Beginn 2025: 2027 ist das dritte Jahr. Für 2026 galt die Regel nicht.
  for (const [seit, j] of [["2025-12-31", 2027], [null, 2027], ["2026-05-01", 2026], ["2025-03-01", 2026]] as const) assert.equal(texte(seit, j, quartal), "", `${seit} ${j}`);
  assert.equal(texte("2026-05-01", 2027, { ...quartal, nurSteuerfreieUmsaetze: true }), "");
  assert.equal(texte("2026-05-01", 2027, {}, { stand: { umsatzsteuer: { stand: "nicht-noetig", grund: "Kleinunternehmer" } } }), "");
});

test("Lohnsteuer-Anmeldung vor dem Monatsende zählt, wenn sie angenommen ist", () => {
  const mit = (mehr: Objekt) => rechne(akte("betrieb", [jahr("betrieb", 2025), jahr("betrieb", 2026, { meldungen: { ...keine, lohnsteuer: "monat" } })], { abgaben: [{ frist: "lohnsteuer-2026-08", abgegebenAm: "2026-08-28", betrag: "310,00", ...mehr }] }));
  const u = mit({ ergebnis: "angenommen", bezahltAm: "2026-09-08" }); // Frist: Donnerstag, 10.09.2026
  const f = eine(u, "lohnsteuer-2026-08");
  assert.deepEqual([f.stand, f.erledigtAm, f.zuSpaet, u.klaeren], ["erledigt", "2026-09-08", false, []]);
  assert.match(f.hinweise.join(" "), /bevor der Zeitraum vorbei war/);
  assert.equal(eine(mit({ ergebnis: "angenommen" }), "lohnsteuer-2026-08").titel, "Lohnsteuer-Anmeldung August 2026 bezahlen");
  assert.match(mit({ bezahltAm: "2026-09-08" }).klaeren[0]?.text ?? "", /geht aber erst ab 31\.08\.2026/);
});

test("Geprüfter Bescheid: Einspruch und Nachzahlung aus der Bescheiddatei sind erledigt", () => {
  const text = readFileSync(new URL("mira-sandkorn/bescheid-2025.json", BEISPIEL), "utf8");
  const mit = (mehr: Objekt) => rechne(akte("person", [jahr("person", 2025, { stand: { einkommensteuer: { stand: "bescheid-da", am: "2026-09-14", ...mehr } } }), jahr("person", 2026)]), "2026-11-02", { pfad: "a/bescheid.json", text });
  const stand = (u: Uebersicht) => ["einspruch", "nachzahlung"].map((k) => eine(u, `${k}-einkommensteuer-2025-2026-09-14`).stand);
  assert.deepEqual(stand(mit({})), ["verstrichen", "ueberfaellig"]); // beide 19.10.2026
  assert.deepEqual(stand(mit({ geprueft: true })), ["erledigt", "erledigt"]);
  // Ein anderer Tag ist ein anderer Bescheid.
  assert.deepEqual(stand(mit({ geprueft: true, am: "2026-09-15" })), ["verstrichen", "ueberfaellig"]);
});

test("Gewinnausschüttung: Hinweis auf die Kapitalertragsteuer, nur beim Zahler", () => {
  const treffer = berechneUebersicht(beispiel(), HEUTE).hinweise.filter((h) => h.includes("Kapitalertragsteuer"));
  assert.equal(treffer.length, 1);
  assert.match(treffer[0] ?? "", /^Wolkenwerk GmbH \(erfunden\): Zur Gewinnausschüttung vom \d\d\.06\.2026/);
});

test("Texte im Kalender: Beträge und Nummern nein, Tage, Jahre und Firmennamen ja", () => {
  const was = (text: string) => () => rechne(akte("person", [jahr("person", 2025)], { weitere: [{ was: text, bis: "2026-12-01" }] }));
  const name = (text: string) => () => rechne(akte("person", [jahr("person", 2025)], { name: text }));
  for (const text of ["Rate 2000", "Rate 12.10", "Konto 2015 2016 2017 2018", "Rate 12,5", "Miete 500"]) bricht(was(text), /steht auch im Kalender/);
  for (const text of ["Abschluss 2026 an die Bank", "Unterlagen 2025 und 2026 bis 30.11. schicken", "Antrag nach § 109 AO", "Brief vom 05.10.2026"]) was(text)();
  for (const text of ["Firma 4711", "Firma 1998 GmbH", "Studio 54"]) name(text)();
  for (const text of ["Firma 4711 4712", "Firma 12/345/67890", "Firma 47112"]) bricht(name(text), /steht auch im Kalender/);
});

test("Nichts offen: Ein leerer Kalender wird nicht geschrieben", () => bricht(() => kalenderdatei([], HEUTE), /nichts offen/));

test("Gebuchte Zahlung wird vorgeschlagen, aber nie eingetragen", () => {
  const text = readFileSync(new URL("../../../beispiel/steuerordner/2026/buchungen-2026.json", import.meta.url), "utf8");
  const mit = (abgaben: Objekt[]) => rechne(akte("betrieb", [jahr("betrieb", 2025), jahr("betrieb", 2026, { meldungen: { ...keine, voranmeldung: "quartal" } })], { abgaben }), HEUTE, { pfad: "a/buchungen.json", text });
  const ohne = mit([]);
  assert.equal(ohne.vorschlaege.length, 2);
  assert.match(ohne.vorschlaege[0]?.text ?? "", /Erstattung von 77,00 € am 20\.04\.2026 für „voranmeldung-2026-Q1“/);
  assert.match(ohne.vorschlaege[1]?.text ?? "", /Zahlung von 713,30 € am 10\.07\.2026 für „voranmeldung-2026-Q2“/);
  assert.equal(eine(ohne, "voranmeldung-2026-Q2").stand, "ueberfaellig");
  const abgabe = { frist: "voranmeldung-2026-Q2", abgegebenAm: "2026-07-06" };
  assert.equal(eine(mit([{ ...abgabe, betrag: "713,30" }]), "voranmeldung-2026-Q2").stand, "ueberfaellig");
  assert.equal(mit([{ ...abgabe, betrag: "713,30", bezahltAm: "2026-07-10" }]).vorschlaege.length, 1);
  const anders = mit([{ ...abgabe, betrag: "731,30" }]);
  // Eine Zahlung zur Jahreserklärung passt zur Nachzahlung für dieses Jahr.
  const daten = JSON.parse(readFileSync(new URL("../../../beispiel/steuerordner/2026/buchungen-2026.json", import.meta.url), "utf8"));
  const vorlage = daten.buchungen.find((b: Objekt) => b["art"] === "umsatzsteuer" && b["richtung"] === "gezahlt");
  daten.buchungen.push({ ...vorlage, id: "ust-jahr", betrag: "84,20", zahlungsdatum: "2026-09-09", fuer: "2025-jahr" });
  const j = rechne(akte("betrieb", [jahr("betrieb", 2025, { stand: { umsatzsteuer: { stand: "abgegeben", am: "2026-08-12" } } }), jahr("betrieb", 2026, { meldungen: { ...keine, voranmeldung: "quartal" } })]), HEUTE, { pfad: "a/buchungen.json", text: JSON.stringify(daten) });
  assert.match(j.vorschlaege.map((v) => v.text).join("\n"), /Zahlung von 84,20 € am 09\.09\.2026 für „zahlung-umsatzsteuer-2025“/);
  assert.equal(anders.vorschlaege.length, 1);
  assert.match(anders.klaeren.map((k) => k.text).join("\n"), /713,30 €.*In der Akte steht 731,30 €/);
});

test("Bescheid da: Der Tag des Bescheids zählt nicht als verspätete Abgabe, und ohne Datei fehlt die Einspruchsfrist", () => {
  const a = (mehr: Objekt) => rechne(akte("person", [jahr("person", 2025, { stand: { einkommensteuer: { stand: "bescheid-da", am: "2026-09-14", ...mehr } } }), jahr("person", 2026)]));
  const u = a({});
  assert.deepEqual([eine(u, "einkommensteuer-2025").stand, eine(u, "einkommensteuer-2025").zuSpaet], ["erledigt", false]);
  assert.match(u.klaeren[0]?.text ?? "", /fehlt die Bescheiddatei/);
  assert.deepEqual(a({ geprueft: true }).klaeren, []);
});

test("Was fehlt oder nicht passt, steht unter „klären“", () => {
  const u = berechneUebersicht([datei("a/akte.json", akte("betrieb", [jahr("betrieb", 2025)])), datei("b/schenkung.json", { format: "steuern-schenkung/1" }), { pfad: "a/bescheid.json", text: '{ "format": "steuern-bescheid/1", ' }, datei("a/spaet.json", { format: "steuern-verspaetet/1" })], HEUTE, ["Ein Ordner ist gesperrt."]);
  const texte = u.klaeren.map((k) => k.text).join("\n");
  for (const muster of [/gesperrt/, /„a\/spaet\.json“ nennt verpasste Fristen/, /„b\/schenkung\.json“ liegt in keinem Ordner mit einer Akte/, /„a\/bescheid\.json“ lässt sich nicht auswerten/, /Für 2026 steht nichts unter „jahre“/]) assert.match(texte, muster);
  assert.match(rechne(akte("person", [2025, 2026, 2027].map((j) => jahr("person", j))), "2028-01-02").klaeren[0]?.text ?? "", /Für 2028 kennt dieses Programm noch keine Fristen/);
  const buchungen = readFileSync(new URL("../../../beispiel/atelier-2026.json", import.meta.url), "utf8");
  const { voranmeldung } = JSON.parse(buchungen).firma;
  const anders = rechne(akte("betrieb", [jahr("betrieb", 2025), jahr("betrieb", 2026)]), HEUTE, { pfad: "a/2026/buchungen.json", text: buchungen });
  assert.match(anders.klaeren.map((k) => k.text).join("\n"), new RegExp(`In der Akte steht „keine“, in „a/2026/buchungen.json“ „${voranmeldung}“`));
});

test("Zahlungen zwischen den Akten: Abstand, Betrag, Grund, fehlende Seite, Jahreswechsel", () => {
  const z = (am: string, richtung: "an" | "von", betrag: string, art = "darlehen") => ({ am, richtung, betrag, art, partner: richtung === "an" ? "B" : "A" });
  const pruefe = (an: Objekt[], von: Objekt[]) => berechneUebersicht([
    datei("a/akte.json", akte("betrieb", [jahr("betrieb", 2025), jahr("betrieb", 2026)], { name: "A", zahlungen: an })),
    datei("b/akte.json", akte("betrieb", [jahr("betrieb", 2025), jahr("betrieb", 2026)], { name: "B", zahlungen: von })),
  ], HEUTE).zahlungen;
  const was = (an: Objekt[], von: Objekt[]) => { const r = pruefe(an, von); return [r.passend, ...r.abweichungen.map((a) => a.was)]; };
  assert.deepEqual(was([z("2026-03-02", "an", "100,00")], [z("2026-03-09", "von", "100,00")]), [1]); // 7 Tage
  assert.deepEqual(was([z("2026-03-02", "an", "100,00")], [z("2026-03-10", "von", "100,00")]), [0, "tag"]); // 8 Tage
  assert.deepEqual(was([z("2026-03-02", "an", "100,00")], [z("2026-04-02", "von", "100,00")]), [0, "tag"]); // 31 Tage
  assert.deepEqual(was([z("2026-03-02", "an", "100,00")], [z("2026-04-03", "von", "100,00")]), [0, "fehlt", "fehlt"]); // 32 Tage
  assert.deepEqual(was([z("2026-03-02", "an", "100,00")], [z("2026-03-02", "von", "100,01")]), [0, "betrag"]);
  assert.deepEqual(was([z("2026-03-02", "an", "100,00")], [z("2026-03-02", "von", "100,00", "einlage")]), [0, "art"]);
  assert.deepEqual(was([z("2026-03-02", "an", "100,00"), z("2026-03-02", "an", "100,00")], [z("2026-03-02", "von", "100,00")]), [1, "fehlt"]);
  const wechsel = pruefe([z("2025-12-31", "an", "100,00")], [z("2026-01-02", "von", "100,00")]);
  assert.deepEqual([wechsel.passend, wechsel.ueberJahreswechsel.length, wechsel.abweichungen.length], [1, 1, 0]);
});

test("Abbruch mit klarer Meldung statt einer halben Liste", () => {
  const person = jahr("person", 2025);
  for (const [frage, text] of Object.entries(AKTE_AUSSCHLUESSE)) bricht(() => rechne(akte("person", [person], { ausschluss: { ...ausschluss, [frage]: true } })), new RegExp(text.slice(0, 30).replace(/[().]/g, "\\$&")));
  const faelle: [Objekt, RegExp][] = [
    [akte("person", [jahr("person", 2024)]), /Jahr 2024 wird nicht unterstützt/],
    [akte("person", [jahr("person", 2028)]), /Jahr 2028 wird nicht unterstützt/],
    [akte("person", []), /„jahre“ ist leer/],
    [akte("person", [person, person]), /2025 steht doppelt/],
    [akte("person", [person], { name: "Firma 12/345/67890" }), /steht auch im Kalender/],
    [akte("person", [person], { weitere: [{ was: "Miete 500 Euro", bis: "2026-12-01" }] }), /steht auch im Kalender/],
    [akte("person", [person], { allesErledigtBis: "2026-10-06" }), /liegt mit dem 06\.10\.2026 in der Zukunft/],
    [akte("person", [person], { allesErledigtBis: undefined }), /„allesErledigtBis“ fehlt/],
    [akte("person", [jahr("person", 2025, { stand: { einkommensteuer: { stand: "abgegeben", am: "2025-12-31" } } })]), /vor dem Ende von 2025/],
    [akte("person", [jahr("person", 2025, { stand: { einkommensteuer: { stand: "nicht-noetig", grund: "x" } } })]), /passt nicht zu „einkommensteuerPflicht“/],
    [akte("gesellschaft", [jahr("gesellschaft", 2025, { stand: { offenlegung: { stand: "fehlt", bis: "2027-02-01" } } })]), /kann diese Frist nicht verlängern/],
    [akte("gesellschaft", [jahr("gesellschaft", 2025, { stand: { feststellung: { stand: "erledigt", am: "2026-06-01" } } })]), /geht erst, wenn der Abschluss aufgestellt ist/],
    [akte("person", [person], { zahlungen: [{ am: "2026-01-05", richtung: "an", partner: "Fremd", art: "miete", betrag: "1,00" }] }), /gibt es keine Akte/],
    [akte("person", [person], { abgaben: [{ frist: "x", transferticket: "1" }] }), /brauchen „abgegebenAm“/],
    [akte("person", [person], { abgaben: [{ frist: "x", ergebnis: "vielleicht" }] }), /ergebnis/],
    [akte("person", [person], { abgaben: [{ frist: "x" }], erledigt: [{ frist: "x", am: "2026-01-05" }] }), /„x“ steht doppelt/],
    [akte("person", [person], { tippfehler: 1 }), /tippfehler/],
  ];
  for (const [a, muster] of faelle) bricht(() => rechne(a), muster);
  const a = akte("person", [person]);
  bricht(() => berechneUebersicht([], HEUTE), /keine Akte/);
  bricht(() => berechneUebersicht([datei("a/akte.json", a), datei("b/akte.json", a)], HEUTE), /denselben Namen/);
  bricht(() => berechneUebersicht([datei("a/akte.json", a), datei("a/zwei.json", { ...a, name: "Zwei" })], HEUTE), /im selben Ordner/);
  bricht(() => berechneUebersicht([datei("a/akte.json", a), { pfad: "b/akte.json", text: '{ "format": "steuern-akte/1", ' }], HEUTE), /b\/akte\.json/);
});

test("Kalender: nur Offenes, ohne Beträge, jede Zeile höchstens 75 Bytes", () => {
  const u = berechneUebersicht(beispiel(), HEUTE);
  const ics = kalenderdatei(u.fristen, u.heute);
  const zuTun = u.fristen.filter((f) => f.stand === "offen" || f.stand === "ueberfaellig");
  assert.equal(ics.match(/BEGIN:VEVENT\r\n/g)?.length, zuTun.length);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/(?<!\r)\n/.test(ics));
  for (const zeile of ics.split("\r\n")) assert.ok(Buffer.byteLength(zeile) <= 75, zeile);
  const ganz = ics.replaceAll("\r\n ", "");
  assert.doesNotMatch(ganz, /€|\d,\d{2}\b/);
  for (const betrag of ["29450", "3100", "15000", "25000", "1400"]) assert.ok(!ganz.replace(/UID:.*/g, "").includes(betrag), betrag);
  assert.match(ganz, /DTSTART;VALUE=DATE:20261012\r\nDTEND;VALUE=DATE:20261013\r\nSUMMARY:Sandkorn Beratung \(erfunden\): Umsatzsteuer-Voranmeldung 3\. Quartal 2026/);
  const uids = ganz.match(/UID:.*/g) ?? [];
  assert.equal(new Set(uids).size, zuTun.length);
  // Am nächsten Tag dieselben Kennungen, sonst verdoppelt ein Kalender die Termine.
  assert.deepEqual(kalenderdatei(berechneUebersicht(beispiel(), "2026-10-06").fristen, "2026-10-06").replaceAll("\r\n ", "").match(/UID:.*/g), uids);
  const sonder = rechne(akte("person", [jahr("person", 2025)], { weitere: [{ was: "Brief an A; B, C\\D", bis: "2026-12-01" }] }));
  assert.match(kalenderdatei(sonder.fristen, HEUTE).replaceAll("\r\n ", ""), /Brief an A\\; B\\, C\\\\D/);
});

test("Übersicht: Eine Datei mit Schätzung wird ausgewertet und als vorläufig gemeldet", () => {
  const dateien = beispiel();
  const schaetzungen = [{ felder: ["betrag"], grund: "Beleg fehlt", grundlage: "Vorjahr", ersetztDurch: "Beleg" }];
  const mit = dateien.map((d) => {
    if (!d.pfad.endsWith("schenkung-2026.json")) return d;
    const inhalt = JSON.parse(d.text);
    return { ...d, text: JSON.stringify({ ...inhalt, positionen: [{ ...inhalt.positionen[0], schaetzungen }] }) };
  });
  const [ohne, u] = [berechneUebersicht(dateien, HEUTE), berechneUebersicht(mit, HEUTE)];
  assert.deepEqual(u.fristen, ohne.fristen);
  assert.deepEqual([ohne.schaetzungen.length, u.schaetzungen.length], [0, 1]);
  assert.deepEqual(u.klaeren.filter((k) => !ohne.klaeren.some((o) => o.text === k.text)).map((k) => k.text), ["In „mira-sandkorn/schenkung-2026.json“ ist etwas geschätzt. Was daraus folgt, ist vorläufig."]);
});
