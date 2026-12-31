import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { type Tauschergebnis, TAUSCH_AUSSCHLUESSE, berechneAnteilstausch } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

type Felder = Record<string, unknown>;

/** Handrechnung: 170.000 − 2.000 − 28.000 = 140.000 €, ein Siebtel sind 20.000 €. */
const EINBRINGUNG: Felder = {
  vertrag: "2026-03-01", uebergang: "2026-03-01", nennbetrag: "20000,00", stimmrechteDanach: "80", neueAnteile: "ja", anschaffungskosten: "28000,00",
  sonstigeGegenleistung: "0,00", antragGestellt: "2026-06-01", schlussbilanzAbgegeben: "2026-06-01", gemeinerWert: "170000,00", kosten: "2000,00",
};
const datei = (einbringung: Felder = {}, rest: Felder = {}): string => JSON.stringify({
  format: "steuern-anteilstausch/1", gruender: "A (erfunden)", holding: "H GmbH (erfunden)", gesellschaft: "G GmbH (erfunden)", stammkapital: "25000,00",
  einbringung: { ...EINBRINGUNG, ...einbringung }, nachweise: [], schritte: [], ausschluss: Object.fromEntries(Object.keys(TAUSCH_AUSSCHLUESSE).map((k) => [k, false])), ...rest,
});
const rechne = (einbringung: Felder = {}, rest: Felder = {}, heute = "2026-12-31"): Tauschergebnis => berechneAnteilstausch(datei(einbringung, rest), heute);
const schritt = (s: Felder, einbringung: Felder = {}, heute = "2026-12-31") => {
  const [p] = rechne(einbringung, { schritte: [s] }, heute).schritte;
  assert.ok(p);
  return p;
};
const verkauf = (am: string, nennbetrag = "20000,00"): Felder => ({ art: "verkauf-gesellschaft", am, nennbetrag });
/** Übergang an einem anderen Tag, ohne Angaben, die dazu nicht passen */
const am = (uebergang: string): Felder => ({ vertrag: uebergang, uebergang, antragGestellt: null, schlussbilanzAbgegeben: null });

test("Sperrfrist: Beginn, Ende und Siebtel je Jahr", () => {
  const t = rechne();
  // Wie im Umwandlungssteuererlass Rn. 22.28: Einbringung am 1.3., Zeitraum 2.3. bis 1.3.
  assert.deepEqual([t.sperrfrist?.beginn, t.sperrfrist?.ende, t.sperrfrist?.stand], ["2026-03-02", "2033-03-01", "laeuft"]);
  assert.deepEqual(t.jahre.map((j) => [j.von, j.bis, j.siebtel]).filter((_, i) => i === 0 || i === 1 || i === 6), [["2026-03-02", "2027-03-01", 7], ["2027-03-02", "2028-03-01", 6], ["2032-03-02", "2033-03-01", 1]]);
  assert.deepEqual(t.jahre.map((j) => j.gewinn?.gewinnCent), [14_000_000, 12_000_000, 10_000_000, 8_000_000, 6_000_000, 4_000_000, 2_000_000]);
  // 60 % von 140.000 = 84.000 €, 60 % von 20.000 = 12.000 €
  assert.deepEqual([t.jahre[0]?.gewinn?.steuerpflichtigCent, t.jahre[6]?.gewinn?.steuerpflichtigCent], [8_400_000, 1_200_000]);
});

test("Grenztage: Tag vor, am und nach dem Jahrestag und dem Ende", () => {
  const siebtel = (tag: string) => schritt(verkauf(tag)).gewinn?.gewinnCent;
  assert.deepEqual(["2026-03-01", "2027-02-28", "2027-03-01", "2027-03-02"].map(siebtel), [14_000_000, 14_000_000, 14_000_000, 12_000_000]);
  // Der 01.03.2033 ist ein Dienstag, also ohne Zweifel wegen des Wochenendes.
  assert.deepEqual(["2033-02-28", "2033-03-01", "2033-03-02"].map((tag) => schritt(verkauf(tag)).urteil), ["schaedlich", "schaedlich", "unschaedlich"]);
  assert.equal(schritt(verkauf("2033-03-01")).gewinn?.gewinnCent, 2_000_000);
  assert.equal(schritt(verkauf("2033-03-02")).gewinn, null);
  assert.deepEqual(["2026-02-28", "2026-03-01", "2033-03-01", "2033-03-02"].map((heute) => rechne(am("2026-03-01"), {}, heute).sperrfrist?.stand), ["geplant", "laeuft", "laeuft", "vorbei"]);
});

test("Ende am Wochenende: bis zum nächsten Werktag vorher klären", () => {
  // 30.04.2033 ist ein Samstag, 01.05. ein Sonntag, 02.05. ein Montag.
  const e = am("2026-04-30");
  assert.equal(rechne(e).sperrfrist?.sicherFreiAb, "2033-05-03");
  assert.deepEqual(["2033-04-30", "2033-05-01", "2033-05-02", "2033-05-03"].map((tag) => schritt(verkauf(tag), e).urteil), ["schaedlich", "vorher-klaeren", "vorher-klaeren", "unschaedlich"]);
  assert.ok(rechne(e).offeneRechtsfragen.some((f) => /kein Werktag/.test(f)));
});

test("29. Februar: Jahrestag ist der 28., im Schaltjahr der 29.", () => {
  const t = rechne(am("2028-02-29"));
  assert.deepEqual(t.nachweise.map((n) => n.stichtag), ["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29", "2033-02-28", "2034-02-28", "2035-02-28"]);
  assert.deepEqual([t.nachweise[1]?.von, t.nachweise[1]?.sonstVeraeussertAm, t.nachweise[4]?.sonstVeraeussertAm], ["2029-03-01", "2029-03-01", "2032-03-01"]);
  // Einbringung am 28.02.2027: Der Folgetag ist der 1. März, auch im Schaltjahr 2028.
  assert.equal(rechne(am("2027-02-28")).nachweise[1]?.sonstVeraeussertAm, "2028-03-01");
});

test("Nachweisfristen: 31. Mai, Wochenende und Feiertag", () => {
  const fristen = (tag: string) => rechne(am(tag)).nachweise.map((n) => n.frist);
  // 31.05.2027 Montag, 2028 Mittwoch, 2029 Donnerstag (Fronleichnam), 2030 Freitag, 2031 Samstag mit Pfingstmontag am 2.6., 2032 Montag, 2033 Dienstag
  assert.deepEqual(fristen("2026-03-01"), ["2027-05-31", "2028-05-31", "2029-05-31", "2030-05-31", "2031-06-03", "2032-05-31", "2033-05-31"]);
  const n = rechne().nachweise;
  assert.equal(n[4]?.verschobenWegen, "Samstag");
  assert.equal(n[2]?.landesfeiertag, "Fronleichnam");
  // 31.05.2026 ist ein Sonntag.
  assert.equal(rechne({ ...am("2025-03-01") }).nachweise[0]?.frist, "2026-06-01");
});

test("Erster Nachweis: Das Zeitjahr muss vor dem 31. Mai enden", () => {
  const erste = (tag: string) => rechne(am(tag)).nachweise[0]?.gesetzlich;
  assert.deepEqual(["2026-05-30", "2026-05-31", "2026-06-01", "2026-12-31"].map(erste), ["2027-05-31", "2028-05-31", "2028-05-31", "2028-05-31"]);
  const spaet = rechne(am("2026-06-01"));
  // Letzter Stichtag 01.06.2033, fällig 31.05.2034: das achte Kalenderjahr
  assert.deepEqual(spaet.nachweise.map((n) => n.nichtEindeutig), [false, false, false, false, false, false, true]);
  assert.ok(spaet.offeneRechtsfragen.some((f) => /achten Kalenderjahr/.test(f)));
  assert.ok(!rechne().nachweise.some((n) => n.nichtEindeutig));
});

test("Nachweis: Tag vor, am und nach Stichtag und Frist", () => {
  const stand = (heute: string) => rechne({}, {}, heute).nachweise[0]?.stand;
  assert.deepEqual(["2027-02-28", "2027-03-01", "2027-03-02", "2027-05-31", "2027-06-01"].map(stand), ["kuenftig", "kuenftig", "faellig", "faellig", "fehlt"]);
  const mit = (eingegangen: string) => rechne({}, { nachweise: [{ stichtag: "2027-03-01", eingegangen }] }, "2027-07-01");
  assert.deepEqual(["2027-03-01", "2027-03-02", "2027-05-31", "2027-06-01"].map((tag) => mit(tag).nachweise[0]?.stand), ["zu-frueh", "erbracht", "erbracht", "verspaetet"]);
  assert.equal(mit("2027-05-31").versaeumnis, null);
  assert.equal(mit("2027-03-01").versaeumnis?.faelle[0]?.nr, 1);
  // Frist auf Dienstag, 03.06.2031 verschoben: An diesem Tag ist noch Zeit.
  assert.deepEqual(["2031-06-03", "2031-06-04"].map((heute) => rechne({}, {}, heute).nachweise[4]?.stand), ["faellig", "fehlt"]);
});

test("Fehlender Nachweis wie im Erlass Rn. 22.28: Nachweis zum 1.3. des zweiten Jahres fehlt", () => {
  const nachweise = [{ stichtag: "2027-03-01", eingegangen: "2027-05-31" }];
  const v = rechne({}, { nachweise }, "2028-06-01").versaeumnis;
  const [f, ...weitere] = v?.faelle ?? [];
  assert.deepEqual([v?.sicher, f?.nr, f?.stichtag, f?.veraeussertAm, weitere.length], [true, 2, "2028-03-01", "2027-03-02", 0]);
  // Ein volles Jahr ist vorbei: 6/7 von 140.000 = 120.000 €, davon 60 % = 72.000 €
  assert.deepEqual([f?.gewinn?.gewinnCent, f?.gewinn?.steuerpflichtigCent, f?.gewinn?.abbauCent], [12_000_000, 7_200_000, 2_000_000]);
  assert.deepEqual([v?.gewinn, v?.steuerpflichtig], [{ von: 12_000_000, bis: 12_000_000 }, { von: 7_200_000, bis: 7_200_000 }]);
  assert.match(v?.nochMoeglich.join(" ") ?? "", /nachreichen[\s\S]*Klageverfahrens[\s\S]*§ 110 AO/);
  // Fehlen mehrere, zählt der früheste.
  assert.equal(rechne({}, {}, "2029-06-01").versaeumnis?.faelle.map((x) => x.veraeussertAm).join(), "2026-03-02");
  assert.equal(rechne({ gemeinerWert: null }, {}, "2027-06-01").versaeumnis?.gewinn, null);
});

test("Teilverkauf und Rundung", () => {
  // 5.000 von 20.000 = ein Viertel: 35.000 €, nach zwei Jahren 5/7 = 25.000 €, 60 % = 15.000 €
  assert.deepEqual(schritt(verkauf("2028-03-02", "5000,00")).gewinn, { abgelaufeneJahre: 2, vorAbbauCent: 3_500_000, abbauCent: 1_000_000, gewinnCent: 2_500_000, steuerpflichtigCent: 1_500_000 });
  // 30.100,00 − 2.000 − 28.000 = 100,00 €. Ein Drittel davon (6.666,67 von 20.000): 33,33 €. Davon 6/7: 28,571… = 28,57 €, 60 % = 17,142 = 17,14 €
  assert.deepEqual(schritt(verkauf("2027-03-02", "6666,67"), { gemeinerWert: "30100,00" }).gewinn, { abgelaufeneJahre: 1, vorAbbauCent: 3333, abbauCent: 476, gewinnCent: 2857, steuerpflichtigCent: 1714 });
  // Kosten höher als der Wertzuwachs: kein Gewinn, kein Verlust
  assert.equal(schritt(verkauf("2027-01-02"), { gemeinerWert: "29000,00" }).gewinn?.gewinnCent, 0);
  assert.equal(schritt(verkauf("2027-01-02"), { gemeinerWert: null }).gewinn, null);
});

test("Einlagekonto: Zahlen aus dem Beispiel im Erlass Rn. 22.24", () => {
  const e = { ...am("2025-12-31"), gemeinerWert: "240000,00", anschaffungskosten: "100000,00", kosten: "0,00" };
  // Das Jahr im Erlass steht für ein beliebiges. Hier: Einbringung 31.12.2025, Zahlung im Juni 2027, ein Jahr vorbei.
  const zahlung = (betrag: string, buchwertVorher = "100000,00", wert: Felder = {}) => schritt({ art: "einlagenrueckgewaehr", am: "2027-06-15", betrag, nennbetragHolding: "20000,00", buchwertVorher }, { ...e, ...wert });
  // 275.000 − 100.000 = 175.000, davon 6/7 = 150.000, höchstens (240.000 − 100.000) × 6/7 = 120.000
  assert.equal(zahlung("275000,00").gewinn?.gewinnCent, 12_000_000);
  // 170.000 − 100.000 = 70.000, davon 6/7 = 60.000
  assert.equal(zahlung("170000,00").gewinn?.gewinnCent, 6_000_000);
  assert.deepEqual(["100000,00", "100000,01"].map((b) => zahlung(b).urteil), ["vorher-klaeren", "schaedlich"]);
  assert.equal(zahlung("275000,00", "100000,00", { gemeinerWert: null }).gewinn, null);
});

test("Schritte: klar schädlich, klar unschädlich oder vorher klären", () => {
  const tag = { am: "2028-01-10" };
  const n = { nennbetrag: "20000,00" };
  const weiter = { art: "weitereinbringung", in: "kapitalgesellschaft", zumBuchwert: "ja", gegenNeueAnteile: "ja", gegenleistungInGrenzen: "ja", ...n };
  const runde = { art: "kapitalerhoehung", neueZahlenVollenWert: "ja", holdingVerkauftRechteOderAnteile: "nein" };
  const faelle: [string, Felder][] = [
    ["schaedlich", { art: "verkauf-gesellschaft", ...n }],
    ["unschaedlich", { art: "verkauf-holding", zumVollenWert: "ja" }],
    ["vorher-klaeren", { art: "verkauf-holding", zumVollenWert: "nein" }],
    ["vorher-klaeren", { art: "verkauf-holding", zumVollenWert: "unklar" }],
    ["unschaedlich", { art: "schenkung-holding", an: "person-inland" }],
    ["vorher-klaeren", { art: "schenkung-holding", an: "person-ausland" }],
    ["vorher-klaeren", { art: "schenkung-holding", an: "gesellschaft-oder-stiftung" }],
    ["vorher-klaeren", { art: "schenkung-holding", an: "unklar" }],
    ["unschaedlich", { art: "erbfall", an: "person-inland" }],
    ["schaedlich", { art: "schenkung-gesellschaft", an: "kapitalgesellschaft", ...n }],
    ["vorher-klaeren", { art: "schenkung-gesellschaft", an: "person-inland", ...n }],
    ["unschaedlich", weiter],
    ["schaedlich", { ...weiter, zumBuchwert: "nein" }],
    ["schaedlich", { ...weiter, gegenleistungInGrenzen: "nein", zumBuchwert: "unklar" }],
    ["vorher-klaeren", { ...weiter, gegenNeueAnteile: "unklar" }],
    ["schaedlich", { ...weiter, in: "personengesellschaft" }],
    ["schaedlich", { art: "liquidation", wer: "gesellschaft" }],
    ["vorher-klaeren", { art: "liquidation", wer: "holding" }],
    ["unschaedlich", { art: "gewinnausschuettung", ausEinlagekonto: "nein" }],
    ["vorher-klaeren", { art: "gewinnausschuettung", ausEinlagekonto: "ja" }],
    ["vorher-klaeren", { art: "gewinnausschuettung", ausEinlagekonto: "unklar" }],
    ["schaedlich", { art: "verschmelzung", wie: "gesellschaft-auf-holding" }],
    ...["gesellschaft-auf-andere", "holding-auf-andere", "andere-auf-gesellschaft", "andere-auf-holding", "unklar"].map((wie): [string, Felder] => ["vorher-klaeren", { art: "verschmelzung", wie }]),
    ["schaedlich", { art: "formwechsel", wer: "gesellschaft", in: "personengesellschaft" }],
    ["schaedlich", { art: "formwechsel", wer: "holding", in: "personengesellschaft" }],
    ["vorher-klaeren", { art: "formwechsel", wer: "gesellschaft", in: "kapitalgesellschaft" }],
    ["unschaedlich", { art: "insolvenz", wer: "gesellschaft", verfahren: "eroeffnet" }],
    ["vorher-klaeren", { art: "insolvenz", wer: "gesellschaft", verfahren: "mangels-masse-abgelehnt" }],
    ["vorher-klaeren", { art: "insolvenz", wer: "gesellschaft", verfahren: "unklar" }],
    ["vorher-klaeren", { art: "insolvenz", wer: "holding", verfahren: "eroeffnet" }],
    ["vorher-klaeren", { art: "insolvenz", wer: "holding", verfahren: "mangels-masse-abgelehnt" }],
    ...["loeschung", "spaltung", "darlehensverzicht", "verpfaendung"].flatMap((art) => ["gesellschaft", "holding"].map((wer): [string, Felder] => ["vorher-klaeren", { art, wer }])),
    ["unschaedlich", { art: "kapitalerhoehung-holding", neueZahlenVollenWert: "ja", gruenderVerkauftRechteOderAnteile: "nein" }],
    ["vorher-klaeren", { art: "kapitalerhoehung-holding", neueZahlenVollenWert: "nein", gruenderVerkauftRechteOderAnteile: "nein" }],
    ["vorher-klaeren", { art: "kapitalerhoehung-holding", neueZahlenVollenWert: "ja", gruenderVerkauftRechteOderAnteile: "ja" }],
    ["unschaedlich", { art: "kapitalerhoehung-aus-ruecklagen" }],
    ["vorher-klaeren", { art: "anderer-schritt", text: "Optionen für das Team" }],
    ["unschaedlich", runde],
    ["vorher-klaeren", { ...runde, neueZahlenVollenWert: "nein" }],
    ["vorher-klaeren", { ...runde, holdingVerkauftRechteOderAnteile: "unklar" }],
    ["schaedlich", { ...runde, holdingVerkauftRechteOderAnteile: "ja" }],
    ["unschaedlich", { art: "umzug", wer: "holding", wohin: "inland" }],
    ["vorher-klaeren", { art: "umzug", wer: "holding", wohin: "eu-ewr" }],
    ["schaedlich", { art: "umzug", wer: "holding", wohin: "drittstaat" }],
    ["unschaedlich", { art: "umzug", wer: "gruender", wohin: "inland" }],
    ["vorher-klaeren", { art: "umzug", wer: "gruender", wohin: "eu-ewr" }],
    ["vorher-klaeren", { art: "umzug", wer: "gruender", wohin: "drittstaat" }],
  ];
  for (const [urteil, s] of faelle) {
    const p = schritt({ ...tag, ...s });
    assert.equal(p.urteil, urteil, JSON.stringify(s));
    assert.ok(p.quellen.length > 0 && p.quellen.every((q) => q.url.startsWith("https://")), JSON.stringify(s));
    if (urteil !== "schaedlich") assert.equal(p.gewinn, null);
  }
  // Nach einem vollen Jahr 6/7 von 140.000 €
  for (const s of [{ art: "liquidation", wer: "gesellschaft" }, { art: "umzug", wer: "holding", wohin: "drittstaat" }]) assert.equal(schritt({ ...tag, ...s }).gewinn?.gewinnCent, 12_000_000);
});

test("Buchwert: Mehrheit, Antrag, neue Anteile und Gegenleistung an der Grenze", () => {
  const ergebnis = (e: Felder) => rechne(e).buchwert.ergebnis;
  assert.deepEqual(["50", "50,000001", "unklar"].map((stimmrechteDanach) => ergebnis({ stimmrechteDanach })), ["nicht-moeglich", "moeglich", "offen"]);
  assert.deepEqual(["ja", "nein", "unklar"].map((neueAnteile) => ergebnis({ neueAnteile })), ["moeglich", "nicht-moeglich", "offen"]);
  // Bilanz am 01.06.2026
  assert.deepEqual(["2026-05-31", "2026-06-01", "2026-06-02", null, "unklar"].map((antragGestellt) => ergebnis({ antragGestellt })), ["moeglich", "moeglich", "nicht-moeglich", "nicht-moeglich", "offen"]);
  assert.equal(ergebnis({ antragGestellt: null, schlussbilanzAbgegeben: null }), "offen");
  assert.equal(ergebnis({ schlussbilanzAbgegeben: null }), "moeglich");
  assert.equal(ergebnis({ schlussbilanzAbgegeben: "unklar" }), "offen");
  const grenze = (anschaffungskosten: string, sonstigeGegenleistung: string) => ergebnis({ anschaffungskosten, sonstigeGegenleistung, gemeinerWert: "9000000,00" });
  // Buchwert 28.000: Grenze ist der Buchwert. 1.000.000: 500.000. 4.000.000: 25 % = 1.000.000.
  assert.deepEqual([grenze("28000,00", "28000,00"), grenze("28000,00", "28000,01")], ["moeglich", "nur-zum-teil"]);
  assert.deepEqual([grenze("1000000,00", "500000,00"), grenze("1000000,00", "500000,01")], ["moeglich", "nur-zum-teil"]);
  assert.deepEqual([grenze("4000000,00", "1000000,00"), grenze("4000000,00", "1000000,01")], ["moeglich", "nur-zum-teil"]);
  assert.deepEqual([ergebnis({ gemeinerWert: "28000,00" }), ergebnis({ gemeinerWert: "27999,99" })], ["moeglich", "nicht-moeglich"]);
  assert.equal(ergebnis({ gemeinerWert: null }), "moeglich");
});

test("Ohne Buchwert keine Fristen und keine Rechnung", () => {
  const t = rechne({ neueAnteile: "nein" }, { schritte: [verkauf("2028-01-10")] });
  assert.deepEqual([t.sperrfrist, t.jahre, t.nachweise, t.schritte, t.schreiben, t.werte], [null, [], [], [], null, null]);
  assert.match(t.hinweise.join(" "), /schon im Jahr der Einbringung zu versteuern/);
  // Vielleicht hat die Holding trotzdem den Buchwert angesetzt: Nachweise vorsichtshalber weiter, mit der nächsten Frist
  assert.match(t.hinweise.join(" "), /vorsichtshalber weiter[\s\S]*01\.03\.2027[\s\S]*31\.05\.2027/);
  assert.doesNotMatch(t.hinweise.join(" "), /Sperrfrist gibt es dafür nicht/);
});

test("Schreiben: offene Stichtage, und keine Vorlage, wenn sie nicht stimmt", () => {
  const t = rechne({}, {}, "2027-04-01");
  assert.deepEqual([t.schreiben?.stichtage, t.schreiben?.fruehestens, t.schreiben?.spaetestens], [["2027-03-01"], "2027-03-02", "2027-05-31"]);
  assert.match(t.schreiben?.brief ?? "", /§ 22 Abs\. 3 UmwStG zum Stichtag 01\.03\.2027[\s\S]*20\.000,00 €[\s\S]*Mit Ablauf des 01\.03\.2027/);
  assert.deepEqual(rechne({}, {}, "2028-04-01").schreiben?.stichtage, ["2027-03-01", "2028-03-01"]);
  const mit = (s: Felder) => rechne({}, { schritte: [s] }, "2027-04-01");
  assert.equal(mit(verkauf("2027-03-15", "100,00")).schreiben, null);
  assert.equal(mit({ art: "umzug", am: "2027-03-15", wer: "gruender", wohin: "eu-ewr" }).schreiben, null);
  assert.ok(mit(verkauf("2027-04-02")).schreiben);
  assert.ok(mit({ art: "gewinnausschuettung", am: "2027-03-15", ausEinlagekonto: "nein" }).schreiben);
  const alle = t.nachweise.map((n) => ({ stichtag: n.stichtag, eingegangen: n.frist }));
  assert.equal(rechne({}, { nachweise: alle }, "2033-07-01").schreiben, null);
});

test("Fehlende und widersprüchliche Angaben brechen ab", () => {
  const ohne = (feld: string) => { const d = JSON.parse(datei()); delete d.einbringung[feld]; return JSON.stringify(d); };
  for (const feld of Object.keys(EINBRINGUNG)) bricht(() => berechneAnteilstausch(ohne(feld), "2026-12-31"), new RegExp(feld));
  bricht(() => rechne({ vertrag: "2026-03-02" }), /Rückwirkend geht ein Anteilstausch nicht/);
  bricht(() => rechne(am("2014-12-31")), /vor 2015/);
  assert.ok(rechne(am("2015-01-01")).sperrfrist);
  bricht(() => rechne({ nennbetrag: "25000,01" }), /Stammkapital/);
  bricht(() => rechne({ nennbetrag: "249,99" }), /weniger als 1 %/);
  assert.ok(rechne({ nennbetrag: "250,00" }).sperrfrist);
  bricht(() => rechne({ antragGestellt: "2027-01-01" }), /Zukunft/);
  bricht(() => rechne({ schlussbilanzAbgegeben: "2026-02-01" }), /vor dem Übergang/);
  const n = (stichtag: string, eingegangen: string) => ({ stichtag, eingegangen });
  bricht(() => rechne({}, { nachweise: [n("2027-03-02", "2027-04-01")] }, "2027-07-01"), /Diesen Stichtag gibt es nicht/);
  bricht(() => rechne({}, { nachweise: [n("2027-03-01", "2027-04-01")] }), /Eingang .* Zukunft/);
  bricht(() => rechne({}, { nachweise: [n("2027-03-01", "2027-04-01"), n("2027-03-01", "2027-04-02")] }, "2027-07-01"), /mehrfach/);
  bricht(() => rechne({}, { schritte: [verkauf("2026-02-28")] }), /vor der Einbringung/);
  bricht(() => rechne({}, { schritte: [verkauf("2028-01-10", "15000,00"), verkauf("2029-01-10", "5000,01")] }), /zusammen/);
  bricht(() => rechne({}, { schritte: [{ art: "gibt-es-nicht", am: "2028-01-10" }] }), /gibt-es-nicht/);
  bricht(() => rechne({}, { schritte: [{ ...verkauf("2028-01-10"), preis: "1,00" }] }), /preis/);
  for (const frage of Object.keys(TAUSCH_AUSSCHLUESSE)) {
    const ausschluss = JSON.parse(datei()).ausschluss;
    bricht(() => rechne({}, { ausschluss: { ...ausschluss, [frage]: true } }), /Nicht unterstützt/);
    bricht(() => rechne({}, { ausschluss: { ...ausschluss, [frage]: undefined } }), new RegExp(frage));
  }
});

test("Zu hohe Gegenleistung: Zwischenwert, Sperrfrist und Nachweise bleiben", () => {
  const t = rechne({ sonstigeGegenleistung: "60000,00" });
  assert.equal(t.buchwert.ergebnis, "nur-zum-teil");
  // Über der Grenze: 60.000 − 28.000 = 32.000. Anteiliger Buchwert: 28.000 × 138.000 / 170.000 = 22.729,41.
  // 22.729,41 + 32.000 = 54.729,41, mindestens aber die Gegenleistung: 60.000. Sofort: 32.000, nach Kosten 30.000, davon 60 %.
  assert.deepEqual(t.zwischenwert, {
    gegenleistungCent: 6_000_000, erlaubtCent: 2_800_000, uebersteigendCent: 3_200_000, buchwertanteilCent: 2_272_941, ansatzCent: 6_000_000,
    sofortVorKostenCent: 3_200_000, sofortNachKostenCent: 3_000_000, sofortSteuerpflichtigVorKostenCent: 1_920_000, sofortSteuerpflichtigNachKostenCent: 1_800_000,
  });
  // Rest: 170.000 − 2.000 − 60.000 = 108.000
  assert.deepEqual([t.werte?.vorAbbauCent, t.jahre[0]?.gewinn?.gewinnCent, t.jahre[6]?.gewinn?.gewinnCent], [10_800_000, 10_800_000, 1_542_857]);
  assert.deepEqual([t.sperrfrist?.ende, t.nachweise.length, t.naechste?.frist], ["2033-03-01", 7, "2027-05-31"]);
  assert.ok(t.schreiben && !t.schreiben.brief.includes("zum Buchwert"));
  assert.ok(rechne().schreiben?.brief.includes("zum Buchwert"));

  // Ein Cent zu viel: 28.000 × 169.999,99 / 170.000 = 28.000,00 gerundet, plus 0,01
  const knapp = rechne({ sonstigeGegenleistung: "28000,01" });
  assert.deepEqual([knapp.zwischenwert?.ansatzCent, knapp.werte?.vorAbbauCent, knapp.nachweise.length], [2_800_001, 13_999_999, 7]);
});

test("Zwischenwert: Beispiel aus dem Erlass Rn. 20.19a mit Abwandlung", () => {
  const z = (anschaffungskosten: string) => rechne({ anschaffungskosten, sonstigeGegenleistung: "1000000,00", gemeinerWert: "5000000,00", kosten: "0,00" }).zwischenwert;
  // 25 % von 3 Mio. = 750.000, darüber 250.000. 95 % × 3.000.000 + 250.000 = 3.100.000
  assert.deepEqual([z("3000000,00")?.uebersteigendCent, z("3000000,00")?.ansatzCent, z("3000000,00")?.sofortVorKostenCent], [25_000_000, 310_000_000, 10_000_000]);
  // 82 % × 100.000 + 900.000 = 982.000, mindestens die Gegenleistung: 1.000.000
  assert.deepEqual([z("100000,00")?.buchwertanteilCent, z("100000,00")?.ansatzCent, z("100000,00")?.sofortVorKostenCent], [8_200_000, 100_000_000, 90_000_000]);
});

test("Zu hohe Gegenleistung ohne Wert, mit fehlendem Antrag und über dem Wert", () => {
  const zuViel = { sonstigeGegenleistung: "60000,00" };
  const ohneWert = rechne({ ...zuViel, gemeinerWert: null });
  assert.deepEqual([ohneWert.zwischenwert, ohneWert.werte, ohneWert.nachweise.length], [null, null, 7]);
  const offen = rechne({ ...zuViel, antragGestellt: null, schlussbilanzAbgegeben: null });
  assert.deepEqual([offen.buchwert.ergebnis, offen.zwischenwert?.ansatzCent, offen.nachweise.length], ["offen", 6_000_000, 7]);
  assert.equal(rechne({ ...zuViel, neueAnteile: "nein" }).buchwert.ergebnis, "nicht-moeglich");
  for (const sonstigeGegenleistung of ["170000,00", "200000,00"]) {
    const t = rechne({ sonstigeGegenleistung });
    assert.deepEqual([t.zwischenwert, t.werte, t.nachweise.length], [null, null, 7]);
    assert.match(t.hinweise.join(" "), /mindestens so hoch wie der Wert/);
  }
});

test("Verspäteter Nachweis: Folgen und Spanne, solange das Finanzamt nicht entschieden hat", () => {
  const n = (stichtag: string, eingegangen: string, rest: Felder = {}) => ({ stichtag, eingegangen, beleg: null, ...rest });
  // Frist 31.05.2027, angekommen am 01.08.2027: Vielleicht zählt er, sonst Verkauf am 02.03.2026 mit vollen 140.000 €.
  const nur = rechne({}, { nachweise: [n("2027-03-01", "2027-08-01")] }, "2027-09-01").versaeumnis;
  assert.deepEqual([nur?.sicher, nur?.gewinn, nur?.steuerpflichtig], [false, { von: 0, bis: 14_000_000 }, { von: 0, bis: 8_400_000 }]);
  assert.deepEqual(nur?.faelle.map((f) => [f.nr, f.stand, f.veraeussertAm]), [[1, "verspaetet", "2026-03-02"]]);
  assert.match(nur?.nochMoeglich.join(" ") ?? "", /Hol dir jetzt Hilfe[\s\S]*§ 110 AO[\s\S]*Einspruch/);

  // Der erste zu spät, der zweite fehlt: 6/7 = 120.000 €, wenn der erste zählt, sonst 140.000 €
  const beide = rechne({}, { nachweise: [n("2027-03-01", "2027-08-01")] }, "2028-06-01").versaeumnis;
  assert.deepEqual([beide?.sicher, beide?.gewinn, beide?.steuerpflichtig], [true, { von: 12_000_000, bis: 14_000_000 }, { von: 7_200_000, bis: 8_400_000 }]);
  assert.deepEqual(beide?.faelle.map((f) => [f.nr, f.stand]), [[1, "verspaetet"], [2, "fehlt"]]);

  // Der erste fehlt: Was danach zu spät kam, ändert nichts mehr.
  assert.deepEqual(rechne({}, { nachweise: [n("2028-03-01", "2028-06-02")] }, "2028-07-01").versaeumnis?.faelle.map((f) => f.nr), [1]);

  const mit = (vomFinanzamtBeruecksichtigt: string) => rechne({}, { nachweise: [n("2027-03-01", "2027-08-01", { vomFinanzamtBeruecksichtigt })] }, "2027-09-01");
  assert.deepEqual([mit("ja").versaeumnis, mit("ja").nachweise[0]?.stand], [null, "anerkannt"]);
  assert.deepEqual([mit("nein").versaeumnis?.sicher, mit("nein").versaeumnis?.gewinn], [true, { von: 14_000_000, bis: 14_000_000 }]);
  assert.equal(mit("unklar").versaeumnis?.sicher, false);
  bricht(() => rechne({}, { nachweise: [n("2027-03-01", "2027-05-31", { vomFinanzamtBeruecksichtigt: "ja" })] }, "2027-09-01"), /nur bei Nachweisen, die nach der Frist/);
});

test("Prüffall: Übergang 02.03.2024, erster Nachweis zu spät, zweiter fehlt", () => {
  const d = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../beispiel/anteilstausch-2026.json"), "utf8"));
  Object.assign(d.einbringung, { vertrag: "2024-02-16", uebergang: "2024-03-02", antragGestellt: "2024-06-10" });
  Object.assign(d, { nachweise: [{ stichtag: "2025-03-02", eingegangen: "2025-07-01", beleg: null }], schritte: [] });
  const v = berechneAnteilstausch(JSON.stringify(d), "2026-12-31").versaeumnis;
  assert.deepEqual([v?.gewinn, v?.steuerpflichtig], [{ von: 60_000_000, bis: 70_000_000 }, { von: 36_000_000, bis: 42_000_000 }]);
  assert.deepEqual(v?.faelle.map((f) => f.veraeussertAm), ["2024-03-03", "2025-03-03"]);
});

test("Verkaufte Anteile zählen beim fehlenden Nachweis und bei späteren Schritten nicht noch einmal", () => {
  // 5.000 von 20.000 im ersten Jahr verkauft. Der Rest: 3/4 von 140.000 = 105.000 €
  const teil = rechne({}, { schritte: [verkauf("2026-10-01", "5000,00")] }, "2027-06-01");
  assert.deepEqual([teil.nachweise[0]?.stand, teil.versaeumnis?.gewinn?.bis], ["fehlt", 10_500_000]);
  // Danach Auflösung im dritten Jahr: 105.000 × 5/7 = 75.000 €
  const danach = rechne({}, { schritte: [verkauf("2026-10-01", "5000,00"), { art: "liquidation", am: "2028-06-01", wer: "gesellschaft" }] });
  assert.deepEqual(danach.schritte.map((s) => s.gewinn?.gewinnCent), [3_500_000, 7_500_000]);
  // Alles verkauft: kein Nachweis fehlt mehr, aber zu klären bleibt er.
  const alles = rechne({}, { schritte: [verkauf("2026-10-01")] }, "2027-06-01");
  assert.deepEqual([alles.versaeumnis, [...new Set(alles.nachweise.map((n) => n.stand))], alles.naechste?.stichtag], [null, ["abgegeben"], "2028-03-01"]);
  assert.match(alles.hinweise.join(" "), /an wen und wie sie übertragen wurden/);
  // Ein nur geplanter Verkauf ändert an den Nachweisen nichts.
  assert.equal(rechne({}, { schritte: [verkauf("2028-10-01")] }, "2027-06-01").nachweise[0]?.stand, "fehlt");
});

test("Schenkung und Erbfall: Die Steuer trifft weiter den Gründer oder seine Erben", () => {
  const folgen = (art: string, an = "person-inland") => { const p = schritt({ art, am: "2028-01-01", an }); return [p.folgen.join(" "), p.quellen.map((q) => q.text).join(" ")].join(" "); };
  for (const an of ["person-inland", "person-ausland", "unklar"]) assert.match(folgen("schenkung-holding", an), /den ursprünglichen Gründer, nicht den Beschenkten[\s\S]*Vertrag[\s\S]*X R 8\/24/);
  assert.match(folgen("erbfall"), /zahlen die Erben des Gründers[\s\S]*Vermächtnis[\s\S]*X R 8\/24/);
});

test("Vorher klären: Obergrenze, wenn ein Einbringungsgewinn II droht", () => {
  const h = (s: Felder) => schritt({ am: "2028-01-10", ...s }).hoechstens?.gewinnCent;
  // Nach einem vollen Jahr 6/7 von 140.000 €
  for (const s of [{ art: "loeschung", wer: "gesellschaft" }, { art: "insolvenz", wer: "gesellschaft", verfahren: "mangels-masse-abgelehnt" }, { art: "insolvenz", wer: "holding", verfahren: "eroeffnet" }, { art: "spaltung", wer: "holding" }, { art: "verpfaendung", wer: "gesellschaft" }, { art: "liquidation", wer: "holding" }, { art: "anderer-schritt", text: "Etwas Neues" }]) {
    assert.equal(h(s), 12_000_000, JSON.stringify(s));
  }
  assert.equal(h({ art: "darlehensverzicht", wer: "gesellschaft" }), undefined);
  assert.equal(h({ art: "verkauf-gesellschaft", nennbetrag: "100,00" }), undefined);
  assert.equal(schritt({ art: "anderer-schritt", am: "2028-01-10", text: "Optionen für das Team" }).titel, "Optionen für das Team");
  assert.equal(schritt({ art: "loeschung", am: "2028-01-10", wer: "gesellschaft" }, { gemeinerWert: null }).hoechstens, null);
});

test("Einlagekonto: Nur der Teil für die eingebrachten Anteile zählt", () => {
  const zahlung = (rest: Felder) => ({ art: "einlagenrueckgewaehr", am: "2026-12-01", betrag: "98000,00", nennbetragHolding: "20000,00", buchwertVorher: "28000,00", ...rest });
  // Alles eingebracht: 98.000 − 28.000 = 70.000. Zur Hälfte: 49.000 − 28.000 = 21.000, im ersten Jahr ohne Abbau.
  assert.equal(schritt(zahlung({})).gewinn?.gewinnCent, 7_000_000);
  const haelfte = schritt(zahlung({ nennbetragHolding: "40000,00" }));
  assert.deepEqual([haelfte.gewinn?.gewinnCent, haelfte.hoechstens?.gewinnCent], [2_100_000, 4_900_000]);
  // Auf die eingebrachten entfallen genau 28.000: nach dem Erlass kein Gewinn
  assert.deepEqual([schritt(zahlung({ nennbetragHolding: "70000,00" })).urteil, schritt(zahlung({ nennbetragHolding: "70000,00" })).hoechstens?.gewinnCent], ["vorher-klaeren", 2_800_000]);
  bricht(() => schritt(zahlung({ nennbetragHolding: "19999,99" })), /kann nicht kleiner sein/);
  bricht(() => rechne({}, { schritte: [verkauf("2026-10-01"), zahlung({})] }), /keine eingebrachten Anteile mehr/);
  bricht(() => rechne({}, { schritte: [{ art: "kapitalerhoehung-aus-ruecklagen", am: "2027-01-10" }, verkauf("2028-01-10")] }), /Kapitalerhöhung aus Rücklagen/);
});

test("Ein Jahr ohne geprüftes Recht: neuestes Recht mit Hinweis", () => {
  assert.equal(rechne().rechtsstand, 2026);
  assert.ok(!rechne({}, {}, "2027-01-01").hinweise.some((h) => /Recht von/.test(h)));
  const t = rechne({}, {}, "2030-01-01");
  assert.equal(t.rechtsstand, 2027);
  assert.match(t.hinweise.join(" "), /Recht von 2027/);
});

/** Von Hand gerechnet, siehe beispiel/README.md */
test("Beispiel 2026: 700.000 € Wertzuwachs, Teilverkauf im vierten Jahr", () => {
  const t = berechneAnteilstausch(readFileSync(resolve(import.meta.dirname, "../../../beispiel/anteilstausch-2026.json"), "utf8"), "2026-12-31");
  assert.equal(t.werte?.vorAbbauCent, 70_000_000);
  assert.deepEqual(t.schritte.map((s) => s.urteil), ["unschaedlich", "schaedlich", "vorher-klaeren"]);
  assert.deepEqual([t.schritte[1]?.gewinn?.gewinnCent, t.schritte[1]?.gewinn?.steuerpflichtigCent], [8_000_000, 4_800_000]);
});

test("Kosten beim Zwischenwert: Erlass Rn. 22.14 mit 22.09", () => {
  const t = rechne({ sonstigeGegenleistung: "60000,00" });
  const z = t.zwischenwert;
  // Zuerst mindern die 2.000 € den sofortigen Gewinn: 60.000 − 28.000 − 2.000 = 30.000. Zieht sie später der Einbringungsgewinn II ab, steigt er auf 32.000.
  assert.deepEqual([z?.sofortNachKostenCent, z?.sofortVorKostenCent], [3_000_000, 3_200_000]);
  // 32.000 + 108.000 = 140.000 = 170.000 − 2.000 − 28.000: Die Kosten sind genau einmal abgezogen.
  assert.equal((z?.sofortVorKostenCent ?? 0) + (t.jahre[0]?.gewinn?.gewinnCent ?? 0), 14_000_000);
  const text = t.hinweise.join(" ");
  assert.match(text, /steigt der sofortige Gewinn nachträglich[\s\S]*Rn\. 22\.09 und 22\.14/);
  assert.doesNotMatch(text, /Offen ist, wie weit/);
});

const einlage = (am: string, betrag = "150000,00"): Felder => ({ art: "einlagenrueckgewaehr", am, betrag, nennbetragHolding: "20000,00", buchwertVorher: "0,00" });

test("Mehrere Ereignisse zusammen: nie mehr als der ganze Gewinn", () => {
  const betraege = (schritte: Felder[]) => rechne({}, { schritte }).schritte.map((s) => s.gewinn?.gewinnCent);
  assert.deepEqual(betraege([einlage("2026-10-01"), einlage("2026-11-01")]), [14_000_000, 0]);
  assert.deepEqual(betraege([einlage("2026-10-01"), verkauf("2026-11-01")]), [14_000_000, 0]);
  // 35.000 € Einlage verbrauchen ein Viertel. Die Hälfte der Anteile trägt danach noch 52.500 €, der Rest auch.
  assert.deepEqual(betraege([einlage("2026-10-01", "35000,00"), verkauf("2026-11-01", "10000,00"), verkauf("2026-12-01", "10000,00")]), [3_500_000, 5_250_000, 5_250_000]);
  // 70.000,01 € in zwei Hälften: 35.000,01 + 35.000,00, nicht zweimal aufgerundet
  const halb = rechne({ gemeinerWert: "100000,01" }, { schritte: [verkauf("2026-10-01", "10000,00"), verkauf("2026-11-01", "10000,00")] });
  assert.deepEqual(halb.schritte.map((s) => s.gewinn?.gewinnCent), [3_500_001, 3_500_000]);
  assert.match(halb.hinweise.join(" "), /zusammen höchstens[\s\S]*70\.000,01 €/);
});

test("Weiter eingebrachte Anteile: Eine Einlagenrückzahlung verbraucht nur, was die Holding noch selbst hält", () => {
  const weiter = { art: "weitereinbringung", am: "2026-10-01", in: "kapitalgesellschaft", zumBuchwert: "ja", gegenNeueAnteile: "ja", gegenleistungInGrenzen: "ja", nennbetrag: "10000,00" };
  const zahlung = (am: string) => ({ ...einlage(am), nennbetragHolding: "10000,00" });
  // Die Hälfte ist weg, selbst gehalten sind 70.000 €. Die Auflösung trifft danach noch die andere Hälfte.
  const t = rechne({}, { schritte: [weiter, zahlung("2026-11-01"), zahlung("2026-11-02"), { art: "liquidation", am: "2026-12-01", wer: "gesellschaft" }] });
  assert.deepEqual(t.schritte.map((s) => s.gewinn?.gewinnCent), [undefined, 7_000_000, 0, 7_000_000]);
});

test("Fehlender Nachweis und späterer Verkauf: Es gilt nur einer der Beträge", () => {
  const nachweise = [{ stichtag: "2028-03-01", eingegangen: "2028-04-03" }];
  const t = rechne({}, { nachweise, schritte: [verkauf("2028-06-01")] }, "2028-12-01");
  assert.deepEqual([t.versaeumnis?.gewinn?.bis, t.schritte[0]?.gewinn?.gewinnCent], [14_000_000, 10_000_000]);
  assert.match(t.schritte[0]?.folgen.join(" ") ?? "", /Es gilt nur einer der Beträge/);
  assert.deepEqual(t.gesamt, { gewinn: { von: 14_000_000, bis: 14_000_000 }, steuerpflichtig: { von: 8_400_000, bis: 8_400_000 } });
  // Kam der erste nur zu spät: 100.000 € aus dem Verkauf, wenn er zählt, sonst 140.000 €
  const spaet = rechne({}, { nachweise: [{ stichtag: "2027-03-01", eingegangen: "2027-07-01" }, ...nachweise], schritte: [verkauf("2028-06-01")] }, "2028-12-01");
  assert.deepEqual(spaet.gesamt?.gewinn, { von: 10_000_000, bis: 14_000_000 });
  // Verkauf vor dem Stichtag: 35.000 € aus dem Verkauf, 105.000 € für den Rest, zusammen 140.000 €
  assert.deepEqual(rechne({}, { schritte: [verkauf("2026-10-01", "5000,00")] }, "2027-06-01").gesamt?.gewinn, { von: 14_000_000, bis: 14_000_000 });
  assert.equal(rechne({}, { schritte: [verkauf("2026-10-01")] }).gesamt, null);
});

test("Mehrere fehlende Nachweise: alle werden genannt", () => {
  const v = rechne({}, { nachweise: [{ stichtag: "2028-03-01", eingegangen: "2028-04-03" }] }, "2029-07-01").versaeumnis;
  assert.deepEqual([v?.faelle.map((f) => f.nr), v?.weitere.map((f) => f.nr)], [[1], [3]]);
  assert.match(v?.nochMoeglich[0] ?? "", /01\.03\.2027, 01\.03\.2029/);
});

test("Gründer hat vorher Holding-Anteile verkauft: Der Betrag kann niedriger sein", () => {
  const vorher = { art: "verkauf-holding", am: "2027-06-01", zumVollenWert: "ja" };
  const t = rechne({}, { nachweise: [1, 2].map((i) => ({ stichtag: `${2026 + i}-03-01`, eingegangen: `${2026 + i}-04-10` })), schritte: [vorher, verkauf("2030-01-10")] }, "2029-07-01");
  assert.match(t.versaeumnis?.folgen.join(" ") ?? "", /kann niedriger sein/);
  assert.match(t.schritte[1]?.folgen.join(" ") ?? "", /kann niedriger sein/);
  // Der angenommene Verkauf liegt hier vor dem Verkauf der Holding-Anteile.
  assert.doesNotMatch(rechne({}, { schritte: [vorher] }, "2027-07-01").versaeumnis?.folgen.join(" ") ?? "", /kann niedriger sein/);
});

test("Texte: Brief ohne sichere neue Anteile, Ausschüttung mit Obergrenze, Investoren in der Holding", () => {
  assert.match(rechne({ neueAnteile: "unklar" }).schreiben?.brief ?? "", /\[gegen neue Anteile/);
  assert.match(rechne().schreiben?.brief ?? "", / gegen neue Anteile zum Buchwert in die/);
  for (const ausEinlagekonto of ["ja", "unklar"]) assert.equal(schritt({ art: "gewinnausschuettung", am: "2028-01-10", ausEinlagekonto }).hoechstens?.gewinnCent, 12_000_000);
  const runde = schritt({ art: "kapitalerhoehung-holding", am: "2028-01-10", neueZahlenVollenWert: "ja", gruenderVerkauftRechteOderAnteile: "ja" });
  assert.doesNotMatch(runde.grund, /weniger als den vollen Wert/);
});
