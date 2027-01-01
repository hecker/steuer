import assert from "node:assert/strict";
import { test } from "node:test";
import { ERBFALL_AUSSCHLUESSE, type Erbfallergebnis, SteuernFehler, berechneErbfall } from "../src/index.ts";

const HEUTE = "2027-12-31";
const ohne = Object.fromEntries(Object.keys(ERBFALL_AUSSCHLUESSE).map((k) => [k, false]));
const leer = { immobilie: false, vermietung: false, depot: false, firmenanteile: false, ausland: false, betrieb: null };
const laden = { art: "gewerbe", fortgefuehrtSeit: null, geschlossenAm: null };
const datei = (rest: object = {}, nachlass: object = {}) => ({
  format: "steuern-erbfall/1", verstorben: "Ada Erfunden", erbe: "Bo Erfunden", todestag: "2027-03-01", bekanntSeit: "2027-03-01", annahme: "offen", ausschlagungEingang: null, ueberschuldet: "nein",
  letzterWohnsitzNurAusland: false, aufenthaltBeiFristbeginn: "deutschland", testament: null, erben: 1, aufteilung: null, verheiratet: false, steuerberatung: false, umsatzsteuer: "ja",
  vorjahr: "erledigt", offeneJahre: [], erledigt: [], nachlass: { ...leer, ...nachlass }, unversteuert: null, ausschluss: ohne, ...rest,
});
const am = (tag: string, rest: object = {}, nachlass: object = {}) => datei({ todestag: tag, bekanntSeit: tag, ...rest }, nachlass);
const rechne = (d: object, heute = HEUTE) => berechneErbfall(JSON.stringify(d), heute);
const suche = (e: Erbfallergebnis, id: string) => e.aufgaben.find((a) => a.id === id);
const frist = (e: Erbfallergebnis, id: string) => suche(e, id)?.frist;
const ids = (e: Erbfallergebnis) => e.aufgaben.map((a) => a.id);
const hinweis = (e: Erbfallergebnis, muster: RegExp) => e.hinweise.some((h) => muster.test(h));
const bricht = (d: object, meldung: RegExp, heute = HEUTE) => assert.throws(() => rechne(d, heute), (f) => f instanceof SteuernFehler && meldung.test(f.message));

test("Ausschlagung: sechs Wochen, am Wochenende und an bundesweiten Feiertagen der nächste Werktag", () => {
  const faelle: [string, string, string][] = [
    ["2027-03-01", "2027-04-12", "Montag + 42 Tage = Montag"],
    ["2027-03-06", "2027-04-19", "Samstag, 17.04. wird Montag"],
    ["2027-02-12", "2027-03-30", "Karfreitag, 26.03.2027, dann Wochenende und Ostermontag"],
    ["2026-11-13", "2026-12-28", "25.12. ist Freitag und Feiertag, 26. und 27.12. Wochenende"],
    ["2025-11-20", "2026-01-02", "1. Januar 2026 ist Feiertag"],
  ];
  for (const [ab, soll, warum] of faelle) assert.equal(frist(rechne(am(ab)), "ausschlagung"), soll, warum);
});

test("Ausschlagung: Landesfeiertag verschiebt nicht, steht aber im Hinweis", () => {
  // 25.11.2026 + 42 Tage = 06.01.2027, Mittwoch
  const e = rechne(am("2026-11-25"));
  assert.equal(frist(e, "ausschlagung"), "2027-01-06");
  assert.ok(hinweis(e, /06\.01\.2027 ist in manchen Bundesländern ein Feiertag/));
});

test("Ausschlagung mit Auslandsbezug: sechs Monate, am Monatsende der letzte Tag", () => {
  // 31.08.2026 + 6 Monate = 28.02.2027, ein Sonntag
  assert.equal(frist(rechne(am("2026-08-31", { aufenthaltBeiFristbeginn: "ausland-wohnsitz" })), "ausschlagung"), "2027-03-01");
  assert.equal(frist(rechne(am("2027-03-01", { letzterWohnsitzNurAusland: true })), "ausschlagung"), "2027-09-01");
  const reise = rechne(am("2027-03-01", { aufenthaltBeiFristbeginn: "ausland-reise" }));
  assert.equal(frist(reise, "ausschlagung"), "2027-04-12");
  assert.ok(hinweis(reise, /nicht sicher/));
});

test("Ausschlagung: Beginn mit Kenntnis, bei Testament nicht vor der Bekanntgabe", () => {
  const mit = (bekanntgabe: string | null) => datei({ bekanntSeit: "2027-03-08", aufenthaltBeiFristbeginn: bekanntgabe ? "deutschland" : null, testament: { bekanntgabe, eroeffnetUndVerhaeltnisKlar: false } });
  assert.equal(frist(rechne(datei({ bekanntSeit: "2027-03-08" })), "ausschlagung"), "2027-04-19");
  assert.equal(frist(rechne(mit("2027-04-12")), "ausschlagung"), "2027-05-24");
  // Bekanntgabe vor der Kenntnis: Die spätere Kenntnis zählt.
  assert.equal(frist(rechne(mit("2027-03-02")), "ausschlagung"), "2027-04-19");
  const ohneBrief = suche(rechne(mit(null)), "ausschlagung");
  assert.equal(ohneBrief?.frist, "2027-04-19");
  assert.match(ohneBrief?.rechenweg ?? "", /sichere Tag/);
  assert.match(ohneBrief?.tun.join(" ") ?? "", /Frag heute noch/);
});

test("Ausschlagung: Es zählt der Aufenthalt am Tag, an dem die Frist beginnt", () => {
  // Lebt im Ausland, erfährt dort am 03.11.2026 davon. Bekanntgabe am 14.12.2026.
  const mit = (aufenthaltBeiFristbeginn: string | null, bekanntgabe: string | null = "2026-12-14") =>
    datei({ todestag: "2026-11-02", bekanntSeit: "2026-11-03", aufenthaltBeiFristbeginn, testament: { bekanntgabe, eroeffnetUndVerhaeltnisKlar: false } });
  // An dem Tag in Deutschland: 14.12.2026 + 42 Tage = Montag, 25.01.2027
  assert.equal(frist(rechne(mit("deutschland")), "ausschlagung"), "2027-01-25");
  // An dem Tag im Ausland: 14.06.2027, Montag. Die Liste nennt den Tag, auf den es ankommt.
  const ausland = suche(rechne(mit("ausland-wohnsitz"), "2027-01-01"), "ausschlagung");
  assert.equal(ausland?.frist, "2027-06-14");
  assert.match(ausland?.tun[0] ?? "", /am 14\.12\.2026 im Ausland/);
  // Noch keine Bekanntgabe: sechs Wochen ab 03.11.2026 = Dienstag, 15.12.2026. Der Aufenthalt steht noch nicht fest.
  assert.equal(frist(rechne(mit(null, null)), "ausschlagung"), "2026-12-15");
  bricht(mit("ausland-wohnsitz", null), /noch nicht begonnen/);
  bricht(mit(null), /Wo warst du an dem Tag/);
  bricht(datei({ aufenthaltBeiFristbeginn: null }), /Wo warst du an dem Tag/);
});

test("Reihenfolge: nahe Termine vor Aufgaben ohne Tag, spätere danach", () => {
  const unversteuert = { selbstBeteiligt: false, verfahrenOderPruefung: false, ausserhalbEuEfta: false, jahre: [{ jahr: 2024, abgegebenIn: 2025 }] };
  const d = am("2026-12-12", { bekanntSeit: "2026-12-14", vorjahr: "offen", unversteuert }, { depot: true });
  assert.deepEqual(ids(rechne(d, "2027-01-11")), ["ausschlagung", "nacherklaerung", "umsatzsteuer", "einkommensteuer-2025", "testament-abgeben", "depot", "anzeige-erbschaft", "einkommensteuer-2026"]);
  // Die Anzeige bis 15.03.2027 rückt 42 Tage vorher auf, am 01.02.2027
  const stelle = (heute: string) => { const l = ids(rechne(d, heute)); return l.indexOf("anzeige-erbschaft") < l.indexOf("depot"); };
  assert.deepEqual([stelle("2027-01-31"), stelle("2027-02-01")], [false, true]);
  // Sechs Monate Zeit: Die Ausschlagung verdrängt nichts, was bald fällig ist.
  assert.equal(ids(rechne(am("2026-12-12", { aufenthaltBeiFristbeginn: "ausland-wohnsitz" }), "2027-01-11"))[0], "umsatzsteuer");
});

test("Ausschlagung steht oben, am letzten Tag noch offen, danach vorbei", () => {
  const d = datei({ vorjahr: "offen", offeneJahre: [{ jahr: 2024 }] });
  const offen = rechne(d, "2027-04-12");
  assert.equal(offen.aufgaben[0]?.id, "ausschlagung");
  assert.equal(offen.aufgaben[0]?.dringlichkeit, "termin");
  const vorbei = rechne(d, "2027-04-13").aufgaben[0];
  assert.equal(vorbei?.dringlichkeit, "vorbei");
  assert.match(vorbei?.tun.join(" ") ?? "", /gilt das Erbe als angenommen/);
  assert.equal(suche(rechne(datei({ annahme: "angenommen" })), "ausschlagung"), undefined);
});

test("Anzeige des Erbes: drei Monate ab Kenntnis", () => {
  assert.equal(frist(rechne(datei()), "anzeige-erbschaft"), "2027-06-01");
  // 30.11.2026 + 3 Monate = 28.02.2027, Sonntag
  assert.equal(frist(rechne(am("2026-11-30")), "anzeige-erbschaft"), "2027-03-01");
});

test("Anzeige des Erbes entfällt nur bei klarem Testament ohne besonderes Vermögen", () => {
  const testament = { bekanntgabe: "2027-03-15", eroeffnetUndVerhaeltnisKlar: true };
  assert.equal(suche(rechne(datei({ testament })), "anzeige-erbschaft")?.dringlichkeit, "klaeren");
  for (const n of [{ immobilie: true }, { firmenanteile: true }, { ausland: true }, { betrieb: laden }]) assert.equal(frist(rechne(datei({ testament }, n)), "anzeige-erbschaft"), "2027-06-01", JSON.stringify(n));
  // Ein Depot allein ändert nichts.
  const nurDepot = suche(rechne(datei({ testament }, { depot: true })), "anzeige-erbschaft");
  // Der Tag für den Zweifelsfall steht trotzdem da.
  assert.deepEqual([nurDepot?.dringlichkeit, nurDepot?.frist], ["klaeren", "2027-06-01"]);
});

test("Letzte Einkommensteuererklärung mit und ohne Steuerberatung", () => {
  // 31.07.2026 Freitag, 31.07.2027 Samstag, 31.07.2028 Montag. Mit Beratung: 28.02.2027 Sonntag, 29.02.2028 Dienstag, 28.02.2029 Mittwoch
  const faelle: [string, string, string][] = [["2025", "2026-07-31", "2027-03-01"], ["2026", "2027-08-02", "2028-02-29"], ["2027", "2028-07-31", "2029-02-28"]];
  for (const [jahr, allein, beratung] of faelle) {
    assert.equal(frist(rechne(am(`${jahr}-03-03`)), `einkommensteuer-${jahr}`), allein);
    assert.equal(frist(rechne(am(`${jahr}-03-03`, { steuerberatung: true })), `einkommensteuer-${jahr}`), beratung);
  }
});

test("Offene Jahre: bekannter Termin oder gleich beim Finanzamt fragen", () => {
  const e = rechne(datei({ vorjahr: "offen", offeneJahre: [{ jahr: 2022 }] }));
  assert.equal(frist(e, "einkommensteuer-2026"), "2027-08-02");
  assert.equal(suche(e, "einkommensteuer-2022")?.dringlichkeit, "sofort");
  // freiwillig: vier Jahre nach Ende 2022
  assert.match(suche(e, "einkommensteuer-2022")?.tun.join(" ") ?? "", /31\.12\.2026/);
});

test("Umsatzsteuer: ein Monat ab Todestag, auch ohne Betrieb", () => {
  const mit = (tag: string, umsatzsteuer = "ja") => rechne(am(tag, { umsatzsteuer }, { betrieb: laden }));
  assert.equal(frist(mit("2027-03-01"), "umsatzsteuer"), "2027-04-01");
  // Der Zeitraum endet am Monatsletzten, der Monat danach auch: 30.06.2026 → 31.07.2026, 28.02.2027 → 31.03.2027
  assert.equal(frist(mit("2026-06-30"), "umsatzsteuer"), "2026-07-31");
  assert.equal(frist(mit("2027-02-28"), "umsatzsteuer"), "2027-03-31");
  assert.equal(frist(mit("2026-06-29"), "umsatzsteuer"), "2026-07-29");
  // 31.01. → 28.02.2027, Sonntag. Ebenso 30.01., weil es den 30.02. nicht gibt
  assert.equal(frist(mit("2027-01-30"), "umsatzsteuer"), "2027-03-01");
  assert.equal(frist(mit("2027-01-31"), "umsatzsteuer"), "2027-03-01");
  // 01.04.2027 + 1 Monat = 1. Mai, Samstag und Feiertag
  assert.equal(frist(mit("2027-04-01"), "umsatzsteuer"), "2027-05-03");
  const klein = mit("2027-03-01", "nein");
  assert.equal(suche(klein, "umsatzsteuer"), undefined);
  assert.ok(hinweis(klein, /Kleinunternehmer/));
  // Vermieteter Laden ohne Betrieb
  const n = { immobilie: true, vermietung: true };
  assert.equal(frist(rechne(datei({}, n)), "umsatzsteuer"), "2027-04-01");
  const unklar = suche(rechne(datei({ umsatzsteuer: "unklar" }, n)), "umsatzsteuer");
  assert.equal(unklar?.frist, "2027-04-01");
  assert.match(unklar?.was ?? "", /^Klären/);
  const ohneSteuer = rechne(datei({ umsatzsteuer: "nein" }, n));
  assert.equal(suche(ohneSteuer, "umsatzsteuer"), undefined);
  assert.ok(hinweis(ohneSteuer, /Auch beim Vermieten kann Umsatzsteuer anfallen/));
});

test("Umsatzsteuer bei Tod am 31.12.: volles Jahr, übliche Frist, auch mit Steuerberatung", () => {
  // § 16 Abs. 3 UStG greift nicht, § 149 Abs. 5 AO schließt Ende Februar aus. 31.07.2027 ist Samstag.
  for (const steuerberatung of [false, true]) assert.equal(frist(rechne(am("2026-12-31", { steuerberatung })), "umsatzsteuer"), "2027-08-02");
  // Einen Tag vorher gilt ein Monat: Samstag, 30.01.2027, also Montag
  assert.equal(frist(rechne(am("2026-12-30")), "umsatzsteuer"), "2027-02-01");
});

test("Vorjahr: wird ausdrücklich gefragt und steht bei offen und unklar in der Liste", () => {
  const mit = (vorjahr: string) => rechne(am("2027-01-15", { vorjahr }));
  assert.equal(frist(mit("offen"), "einkommensteuer-2026"), "2027-08-02");
  assert.match(suche(mit("unklar"), "einkommensteuer-2026")?.tun.join(" ") ?? "", /schon einen Bescheid[\s\S]*Umsatzsteuererklärung fehlt/);
  assert.equal(suche(mit("erledigt"), "einkommensteuer-2026"), undefined);
  const { vorjahr: _, ...fehlt } = datei();
  bricht(fehlt, /vorjahr/);
});

test("Schon ausgeschlagen: rechtzeitig bricht ab, zu spät warnt", () => {
  const mit = (ausschlagungEingang: string | null, rest: object = {}) => datei({ annahme: "ausgeschlagen", ausschlagungEingang, ...rest });
  // Frist bis 12.04.2027
  bricht(mit("2027-04-12"), /rechtzeitig an/);
  const spaet = rechne(mit("2027-04-13"));
  assert.equal(spaet.aufgaben[0]?.id, "ausschlagung");
  assert.match(spaet.aufgaben[0]?.was ?? "", /zu spät/);
  assert.ok(suche(spaet, "anzeige-erbschaft"));
  // Vor der Bekanntgabe eines Testaments läuft noch keine Frist.
  bricht(mit("2027-06-01", { aufenthaltBeiFristbeginn: null, testament: { bekanntgabe: null, eroeffnetUndVerhaeltnisKlar: false } }), /rechtzeitig an/);
  bricht(mit(null), /Wann kam die Erklärung/);
  bricht(datei({ ausschlagungEingang: "2027-04-01" }), /Wann kam die Erklärung/);
});

test("Schulden, Grundbuch und Vermietung", () => {
  const ja = rechne(datei({ ueberschuldet: "ja" }), "2027-03-02");
  assert.deepEqual(ids(ja).slice(0, 2), ["ausschlagung", "schulden"]);
  assert.match(suche(ja, "schulden")?.tun.join(" ") ?? "", /Nachlassinsolvenz[\s\S]*ausschlagen/);
  assert.match(suche(rechne(datei({ ueberschuldet: "unklar" })), "schulden")?.was ?? "", /^Herausfinden/);
  assert.equal(suche(rechne(datei()), "schulden"), undefined);
  // 01.03.2027 + 2 Jahre = 01.03.2029, nicht verschoben
  const haus = rechne(datei({}, { immobilie: true, vermietung: true }));
  assert.equal(frist(haus, "grundbuch"), "2029-03-01");
  assert.ok(hinweis(haus, /§ 11d/));
  assert.equal(suche(rechne(datei({}, { immobilie: true }), "2029-03-02"), "grundbuch")?.dringlichkeit, "ohne-termin");
});

test("Erledigtes steht getrennt, unbekannte Kennungen brechen ab", () => {
  const e = rechne(datei({ erledigt: [{ id: "depot" }, { id: "einkommensteuer-2027" }] }, { depot: true }));
  assert.equal(suche(e, "depot"), undefined);
  assert.equal(suche(e, "einkommensteuer-2027"), undefined);
  assert.equal(e.erledigt.length, 2);
  bricht(datei({ erledigt: [{ id: "depott" }] }), /depott/);
  bricht(datei({ erledigt: [{ id: "ausschlagung" }] }), /annahme/);
});

test("Betrieb melden: weitergeführt, geschlossen, beides oder noch offen", () => {
  const mit = (b: object, rest: object = {}) => rechne(datei(rest, { betrieb: { ...laden, ...b } }));
  const weiter = mit({ fortgefuehrtSeit: "2027-03-01" });
  assert.equal(frist(weiter, "betrieb-weiter"), "2027-04-01");
  assert.match(suche(weiter, "betrieb-weiter")?.tun.join(" ") ?? "", /Gewerbeamt/);
  // 15.04. + 1 Monat = Samstag, dann Pfingstmontag 17.05.2027
  const zu = mit({ geschlossenAm: "2027-04-15" });
  assert.equal(frist(zu, "betrieb-zu"), "2027-05-18");
  assert.equal(suche(zu, "betrieb-haftung"), undefined);
  assert.deepEqual(ids(mit({ fortgefuehrtSeit: "2027-03-01", geschlossenAm: "2027-06-30" })).filter((i) => /weiter|zu$/.test(i)), ["betrieb-weiter", "betrieb-zu"]);
  assert.equal(suche(mit({}), "betrieb-entscheiden")?.dringlichkeit, "ohne-termin");
  const praxis = mit({ art: "freiberuf", fortgefuehrtSeit: "2027-03-01" });
  assert.match(suche(praxis, "betrieb-weiter")?.tun.join(" ") ?? "", /beim Finanzamt[\s\S]*gilt der Betrieb ab dann als Gewerbe/);
  assert.equal(suche(praxis, "betrieb-haftung"), undefined);
});

test("Haftung nach § 27 HGB: drei Monate, nicht verschoben, nie vor dem Ende der Ausschlagung", () => {
  const n = { betrieb: laden };
  // 06.03. + 3 Monate = Sonntag, 06.06.2027. Das Programm nennt den sicheren Tag.
  assert.equal(frist(rechne(am("2027-03-06", { annahme: "angenommen" }, n)), "betrieb-haftung"), "2027-06-06");
  const ausland = { aufenthaltBeiFristbeginn: "ausland-wohnsitz" };
  assert.equal(frist(rechne(am("2027-03-01", ausland, n)), "betrieb-haftung"), "2027-09-01");
  assert.equal(frist(rechne(am("2027-03-01", { ...ausland, annahme: "angenommen" }, n)), "betrieb-haftung"), "2027-06-01");
});

test("Mehrere Erben: gemeinsame Erklärung je Jahr bis zur Aufteilung", () => {
  const n = { immobilie: true, vermietung: true };
  const jahre = (d: object, heute = HEUTE) => rechne(d, heute).aufgaben.filter((a) => a.id.startsWith("gemeinsame-erklaerung-")).map((a) => [a.id.slice(-4), a.frist]);
  assert.deepEqual(jahre(am("2026-05-04", { erben: 3 }, n)), [["2026", "2027-08-02"], ["2027", "2028-07-31"]]);
  assert.deepEqual(jahre(am("2026-05-04", { erben: 3, aufteilung: { am: "2026-12-15", rueckwirkend: false } }, n)), [["2026", "2027-08-02"]]);
  assert.deepEqual(jahre(am("2026-05-04", { erben: 1 }, n)), []);
  assert.deepEqual(jahre(am("2026-05-04", { erben: 3 }, { immobilie: true })), []);
  const spaeter = rechne(am("2026-05-04", { erben: 3, aufteilung: { am: "2029-02-01", rueckwirkend: false } }, n), "2029-06-01");
  assert.ok(hinweis(spaeter, /Jahre 2028 bis 2029/));
});

test("Mehrere Erben: rückwirkende Aufteilung genau bis sechs Monate nach dem Tod", () => {
  const n = { immobilie: true, vermietung: true };
  const mit = (tag: string, rueckwirkend = true) => rechne(am("2026-08-31", { erben: 2, aufteilung: { am: tag, rueckwirkend } }, n));
  // 31.08.2026 + 6 Monate = 28.02.2027
  assert.equal(suche(mit("2027-02-28"), "gemeinsame-erklaerung")?.dringlichkeit, "klaeren");
  assert.equal(frist(mit("2027-03-01"), "gemeinsame-erklaerung-2026"), "2027-08-02");
  assert.equal(frist(mit("2027-02-28", false), "gemeinsame-erklaerung-2026"), "2027-08-02");
  const offen = am("2026-08-31", { erben: 2 }, n);
  assert.equal(frist(rechne(offen, "2027-02-28"), "aufteilung"), "2027-02-28");
  assert.equal(suche(rechne(offen, "2027-03-01"), "aufteilung"), undefined);
  assert.ok(hinweis(rechne(offen, "2027-03-01"), /sechs Monate für eine rückwirkende Aufteilung sind vorbei/));
});

test("Depot, Firmenanteile und Ehepartner", () => {
  const e = rechne(datei({ erben: 2, verheiratet: true }, { depot: true, firmenanteile: true }));
  assert.match(suche(e, "depot")?.tun.join(" ") ?? "", /Freistellungsauftrag endet/);
  assert.match(suche(e, "firmenanteile")?.tun.join(" ") ?? "", /Liste der Gesellschafter/);
  assert.equal(suche(e, "gemeinsame-kapitalertraege")?.dringlichkeit, "klaeren");
  assert.ok(hinweis(e, /Im Jahr 2028 gilt für die verwitwete Person/));
  assert.equal(suche(rechne(datei()), "depot"), undefined);
});

test("Fehlende Einnahmen: Beginn und frühestes Ende der Frist", () => {
  const mit = (jahre: object[], ausserhalbEuEfta = false) => rechne(datei({ unversteuert: { selbstBeteiligt: false, verfahrenOderPruefung: false, ausserhalbEuEfta, jahre } })).nacherklaerung;
  const [a, b, c] = mit([{ jahr: 2018, abgegebenIn: 2019 }, { jahr: 2019, abgegebenIn: 2024 }, { jahr: 2020, abgegebenIn: null }]);
  assert.deepEqual(a, { jahr: 2018, art: "berichtigen", beginn: 2019, ende: { normal: 2023, leichtfertig: 2024, hinterzogen: 2029 } });
  // Erst fünf Jahre später abgegeben: Beginn spätestens nach drei Jahren, Ende 2022
  assert.deepEqual(b, { jahr: 2019, art: "berichtigen", beginn: 2022, ende: { normal: 2026, leichtfertig: 2027, hinterzogen: 2032 } });
  assert.deepEqual(c, { jahr: 2020, art: "nachholen", beginn: 2023, ende: { normal: 2027, leichtfertig: 2028, hinterzogen: 2033 } });
  // Außerhalb von EU und EFTA: Beginn spätestens Ende 2028
  assert.equal(mit([{ jahr: 2018, abgegebenIn: 2019 }], true)[0]?.ende.hinterzogen, 2038);
});

test("Fälle außerhalb brechen ab", () => {
  for (const [frage, text] of Object.entries(ERBFALL_AUSSCHLUESSE)) bricht(datei({ ausschluss: { ...ohne, [frage]: true } }), new RegExp(`${text.slice(0, 30)}[\\s\\S]*Fristen laufen trotzdem`));
  const u = { selbstBeteiligt: false, verfahrenOderPruefung: false, ausserhalbEuEfta: false, jahre: [{ jahr: 2024, abgegebenIn: 2025 }] };
  bricht(datei({ unversteuert: { ...u, selbstBeteiligt: true } }), /Schreib noch nichts/);
  bricht(datei({ unversteuert: { ...u, verfahrenOderPruefung: true } }), /prüft oder ermittelt/);
  bricht(datei({ unversteuert: { ...u, jahre: [] } }), /leer/);
  bricht(datei({ unversteuert: { ...u, jahre: [{ jahr: 2024, abgegebenIn: 2023 }] } }), /kann nicht schon 2023/);
  bricht(am("2024-12-31"), /2024/);
  bricht(am("2028-01-01"), /2028/, "2028-02-01");
});

test("Widersprüche und Lücken in der Datei brechen ab", () => {
  bricht(datei(), /Zukunft/, "2027-02-28");
  bricht(datei({ bekanntSeit: "2027-02-28" }), /vor dem Todestag/);
  bricht(datei({ bekanntSeit: "2027-04-01" }), /in der Zukunft/, "2027-03-31");
  bricht(datei({ aufteilung: { am: "2027-04-01", rueckwirkend: true } }), /nur einem Erben/);
  bricht(datei({}, { vermietung: true }), /immobilie/);
  bricht(datei({}, { betrieb: { ...laden, fortgefuehrtSeit: "2027-05-01", geschlossenAm: "2027-04-01" } }), /vor „fortgefuehrtSeit“/);
  bricht(datei({ offeneJahre: [{ jahr: 2027 }] }), /jahr/);
  bricht(datei({ offeneJahre: [{ jahr: 2026 }] }), /gehört nicht in „offeneJahre“/);
  bricht(datei({ offeneJahre: [{ jahr: 2025 }, { jahr: 2025 }] }), /doppelt/);
  bricht(datei({ extra: 1 }), /extra/);
  const { testament: _, ...fehlt } = datei();
  bricht(fehlt, /„testament“ fehlt/);
});
