import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import {
  AUSSCHUETTUNG_AUSSCHLUESSE, type Ausschuettungsergebnis, berechneAusschuettung, berechneGmbh, erstelleGmbhEBilanz, kapitalertragsteuern, leseAbschlussangaben, leseBuchhaltung,
} from "../src/index.ts";
import { SALDEN, VORJAHR, angaben, rechne as rechneGmbh } from "./gmbh-hilfe.ts";
import { ausgabe, bricht, werte } from "./hilfe.ts";

// Jeder Erwartungswert ist von Hand gerechnet, der Rechenweg steht im Kommentar. Alle Namen und Zahlen sind erfunden.

type Datei = Record<string, any>;
const beispiel = (name: string): string => readFileSync(resolve(import.meta.dirname, "../../../beispiel", name), "utf8");
const HEUTE = "2027-01-01";

function rechne(aendere: (d: Datei) => void = () => {}, heute = HEUTE): Ausschuettungsergebnis {
  const d = JSON.parse(beispiel("ausschuettung-2026.json")) as Datei;
  aendere(d);
  return berechneAusschuettung(JSON.stringify(d), heute);
}
const am = (auszahlung: string) => (d: Datei) => { d.beschluss.auszahlungAm = auszahlung; d.ausgezahltAm = null; };
const allein = (rest: Datei) => (d: Datei) => { d.gesellschafter = [{ ...d.gesellschafter[1], anteil: "25000,00", privat: undefined, ...rest }]; };
const holding = { art: "gmbh", name: "Dach Holding GmbH (erfunden)", vertretenDurch: "Ben Muster, Geschäftsführer", kirchensteuer: undefined, kirchenabfrage: undefined };

test("Kapitalertragsteuer wie in den Beispielen des BMF (Rn. 183a)", () => {
  // 138.879,46 / 4,09 = 33.955,857, 5,5 % davon 1.867,572, 9 % davon 3.056,027
  assert.deepEqual(kapitalertragsteuern(138_879_46, "9", 2026), { kapitalertragsteuerCent: 33_955_86, solidaritaetszuschlagCent: 1_867_57, kirchensteuerCent: 3_056_03 });
  // 135.823,43 × 25 % = 33.955,8575
  assert.deepEqual(kapitalertragsteuern(135_823_43, "keine", 2026), { kapitalertragsteuerCent: 33_955_86, solidaritaetszuschlagCent: 1_867_57, kirchensteuerCent: 0 });
  // 10.000 / 4,08 = 2.450,980, 5,5 % davon 134,804, 8 % davon 196,078
  assert.deepEqual(kapitalertragsteuern(10_000_00, "8", 2027), { kapitalertragsteuerCent: 2_450_98, solidaritaetszuschlagCent: 134_80, kirchensteuerCent: 196_08 });
});

test("Zwei Gesellschafter, einer mit Kirchensteuer", () => {
  const e = rechne();
  const [anna, ben] = e.gesellschafter;
  // 60 % von 20.000 = 12.000. 12.000 / 4,09 = 2.933,985, Soli 161,369 ohne Bruchteile, 9 % = 264,059
  assert.deepEqual([anna?.bruttoCent, anna?.kapitalertragsteuerCent, anna?.solidaritaetszuschlagCent, anna?.kirchensteuerCent, anna?.auszahlungCent], [12_000_00, 2_933_99, 161_36, 264_06, 8_640_59]);
  // 40 % = 8.000, 25 % = 2.000, Soli 110, bleiben 5.890
  assert.deepEqual([ben?.bruttoCent, ben?.kapitalertragsteuerCent, ben?.solidaritaetszuschlagCent, ben?.kirchensteuerCent, ben?.auszahlungCent], [8_000_00, 2_000_00, 110_00, 0, 5_890_00]);
  // 4.933,99 abgerundet 4.933, dazu 271,36 und 264,06
  assert.equal(e.anmeldung.kapitalertragsteuerCent, 4_933_99);
  assert.equal(e.anmeldung.abzufuehrendeKapitalertragsteuerCent, 4_933_00);
  assert.equal(e.anmeldung.zuZahlenCent, 5_468_42);
  assert.equal(e.anmeldung.faelligAm, "2026-06-15");
  // 31.000 + 4.000 − 20.000
  assert.equal(e.neuerVortragCent, 15_000_00);
  assert.match(e.protokoll, /Anna Beispiel: 12\.000,00 €/);
  assert.match(e.protokoll, /Vortrag auf neue Rechnung: 15\.000,00 €/);
});

test("Zwei Mitglieder derselben Religionsgemeinschaft stehen in einer Summe", () => {
  const e = rechne((d) => { Object.assign(d.gesellschafter[1], { kirchensteuer: "9", religionsgemeinschaft: d.gesellschafter[0].religionsgemeinschaft, privat: undefined }); });
  // 8.000 / 4,09 = 1.955,990, 9 % = 176,039. Zusammen 264,06 + 176,04
  assert.deepEqual(e.anmeldung.kirchensteuerJe.map((k) => k.betragCent), [440_10]);
});

test("Frist: Tag der Auszahlung, am Wochenende und Feiertag der nächste Werktag", () => {
  const frist = (t: string) => rechne(am(t)).anmeldung;
  assert.deepEqual([frist("2026-06-12").faelligAm, frist("2026-06-12").verschobenWegen], ["2026-06-12", null]); // Freitag
  assert.deepEqual([frist("2026-06-13").faelligAm, frist("2026-06-13").verschobenWegen], ["2026-06-15", "Samstag"]);
  assert.equal(frist("2026-06-14").faelligAm, "2026-06-15");
  // 3. Oktober 2026 ist ein Samstag, also Montag, der 5.
  assert.equal(frist("2026-10-03").faelligAm, "2026-10-05");
  // 25.12. Freitag, 26.12. Samstag, 27.12. Sonntag
  assert.equal(frist("2026-12-25").faelligAm, "2026-12-28");
  const ostern = (d: Datei) => { d.abschluss.festgestelltAm = "2026-03-02"; d.beschluss.beschlossenAm = "2026-03-03"; am("2026-04-03")(d); };
  assert.equal(rechne(ostern).anmeldung.faelligAm, "2026-04-07"); // Karfreitag bis Ostermontag
  // Fronleichnam gilt nicht überall: keine Verschiebung, aber ein Hinweis
  const f = rechne(am("2026-06-04"));
  assert.equal(f.anmeldung.faelligAm, "2026-06-04");
  assert.match(f.hinweise.join(" "), /Fronleichnam/);
});

test("Einlagekonto: erst der Gewinn, dann die Einlagen (§ 27 Abs. 1 KStG)", () => {
  const mit = (einlagekonto: string, frueher = "0,00", betrag = "20000,00") => rechne((d) => {
    d.vorjahresende.einlagekonto = einlagekonto;
    d.fruehereAusschuettungen = frueher;
    d.beschluss.betrag = betrag;
  });
  // Gewinn 60.000 − 25.000 − 20.000 = 15.000, also 5.000 aus Einlagen, davon 60 % und 40 %
  const e = mit("20000,00");
  assert.deepEqual(e.einlagekonto, { ausschuettbarerGewinnCent: 15_000_00, verwendetCent: 5_000_00, bestandDanachCent: 15_000_00 });
  assert.deepEqual(e.gesellschafter.map((g) => g.ausEinlagekontoCent), [3_000_00, 2_000_00]);
  // Ben: (8.000 − 2.000) × 25 % = 1.500, Soli 82,50
  assert.deepEqual([e.gesellschafter[1]?.kapitalertragsteuerCent, e.gesellschafter[1]?.solidaritaetszuschlagCent, e.gesellschafter[1]?.auszahlungCent], [1_500_00, 82_50, 6_417_50]);
  assert.match(e.bescheinigungen?.[1]?.text ?? "", /Nr\. 1 EStG: 6\.000,00 €[^]*Einlagekonto \(§ 27 Abs\. 1 – 7 KStG\): 2\.000,00 €/);
  // Genau an der Grenze nichts aus Einlagen, fünf Cent darüber fünf Cent
  assert.equal(mit("20000,00", "0,00", "15000,00").einlagekonto.verwendetCent, 0);
  assert.equal(mit("20000,00", "0,00", "15000,05").einlagekonto.verwendetCent, 5);
  // Früher im Jahr 10.000: vom Gewinn bleiben 5.000, also 15.000 aus Einlagen
  assert.deepEqual(mit("20000,00", "10000,00").einlagekonto, { ausschuettbarerGewinnCent: 15_000_00, verwendetCent: 15_000_00, bestandDanachCent: 5_000_00 });
  // Gewinn 60.000 − 25.000 − 35.000 = 0: keine Steuer, aber eine Anmeldung mit Grund
  const ganz = mit("35000,00");
  assert.equal(ganz.anmeldung.zuZahlenCent, 0);
  assert.match(ganz.schritte.join(" "), /Anmeldung ist trotzdem Pflicht, mit dem Grund/);
});

test("Eine GmbH als Gesellschafterin: Steuer wird trotzdem einbehalten, keine Kirchensteuer", () => {
  const e = rechne(allein(holding));
  // 20.000 × 25 % = 5.000, Soli 275
  assert.equal(e.anmeldung.zuZahlenCent, 5_275_00);
  assert.equal(e.gesellschafter[0]?.auszahlungCent, 14_725_00);
  assert.match(e.protokoll, /Alleiniger Gesellschafter: Dach Holding GmbH \(erfunden\), vertreten durch Ben Muster/);
  bricht(() => rechne(allein({ ...holding, kirchensteuer: "9" })), /„kirchensteuer“ gibt es nur bei/);
});

test("Privat: fester Satz, Günstigerprüfung und Teileinkünfteverfahren", () => {
  const wege = (aendere: (p: Datei) => void, anteil?: [string, string, string]) => rechne((d) => {
    aendere(d.gesellschafter[1].privat);
    if (anteil) [d.gesellschafter[0].anteil, d.gesellschafter[1].anteil, d.beschluss.betrag] = anteil;
  }).gesellschafter[1]?.vergleich ?? [];
  // Tarif 2026 mit z = (x − 17.799) / 10.000: (173,10 z + 2.397) z + 1.034,87, abgerundet.
  // 30.000: 4.217. 34.500: 5.520. 37.000: 6.275
  // fest: 7.000 × 25 % = 1.750, Soli 96,25. Teileinkünfte: 8.000 × 60 % − 500 × 60 % = 4.500, 5.520 − 4.217 = 1.303
  const [fest, tarif, teil] = wege(() => {});
  assert.deepEqual([fest?.zaehltCent, fest?.steuerCent, fest?.erstattungCent], [7_000_00, 1_846_25, 263_75]);
  assert.equal(tarif?.steuerCent, 2_058_00);
  assert.match(tarif?.gehtNicht ?? "", /nicht günstiger/);
  assert.deepEqual([teil?.zaehltCent, teil?.steuerCent, teil?.erstattungCent, teil?.gehtNicht], [4_500_00, 1_303_00, 807_00, null]);
  // Ohne anderes Einkommen bleiben 7.000 unter dem Grundfreibetrag: alles kommt zurück, 2.000 + 110
  const ohne = wege((p) => { p.zuVersteuerndesEinkommen = "0,00"; });
  assert.deepEqual([ohne[1]?.steuerCent, ohne[1]?.erstattungCent, ohne[1]?.gehtNicht], [0, 2_110_00, null]);
  // Genau 25 % reicht ohne Tätigkeit, 24,996 % nicht. Genau 1 % reicht mit Tätigkeit, 0,996 % nicht.
  const moeglich = (taetig: boolean, ...anteil: [string, string, string]) => wege((p) => { p.taetigMitEinfluss = taetig; }, anteil)[2]?.gehtNicht === null;
  assert.equal(moeglich(false, "18750,00", "6250,00", "20000,00"), true);
  assert.equal(moeglich(false, "18751,00", "6249,00", "25000,00"), false);
  assert.equal(moeglich(true, "24750,00", "250,00", "20000,00"), true);
  assert.equal(moeglich(true, "24751,00", "249,00", "25000,00"), false);
});

test("Private Angaben: Grenzen und was nicht geht", () => {
  const mit = (rest: Datei, nr = 1) => () => rechne((d) => { d.gesellschafter[nr].privat = { ...d.gesellschafter[1].privat, ...rest }; });
  bricht(mit({ freierPauschbetrag: "1000,01" }), /höchstens 1\.000,00 €/);
  assert.ok(mit({ freierPauschbetrag: "2000,00", zusammenveranlagung: true })());
  bricht(mit({ andereKapitalertraege: true }), /anderen Kapitalerträgen/);
  bricht(mit({ besonderheiten: true }), /Lohnersatz/);
  bricht(mit({}, 0), /Mit Kirchensteuer geht der Vergleich/);
});

test("Jahr 2027: rechnet, auch den privaten Vergleich", () => {
  const jahr27 = (d: Datei) => {
    Object.assign(d.abschluss, { jahr: 2026, festgestelltAm: "2027-04-05" });
    Object.assign(d.beschluss, { beschlossenAm: "2027-04-06", auszahlungAm: "2027-04-07" });
    d.ausgezahltAm = null;
  };
  // Dieselben Zahlen wie 2026, von Hand gerechnet im Test „fester Satz, Günstigerprüfung und Teileinkünfteverfahren“
  const mit = rechne(jahr27, "2027-05-01");
  assert.deepEqual(mit.gesellschafter[1]?.vergleich?.map((x) => x.steuerCent), [1_846_25, 2_058_00, 1_303_00]);
  assert.ok(mit.hinweise.some((h) => h.includes("Steuertarif von 2026")));
  assert.ok(!rechne().hinweise.some((h) => h.includes("Steuertarif von")));
  assert.equal(rechne((d) => { jahr27(d); delete d.gesellschafter[1].privat; }, "2027-05-01").anmeldung.zuZahlenCent, 5_468_42);
  bricht(() => rechne((d) => { d.beschluss.auszahlungAm = "2028-01-10"; }), /2028 wird nicht unterstützt/);
});

test("Steuerbescheinigung erst nach Auszahlung und Abfrage, und erst ab 2026", () => {
  assert.match(rechne().bescheinigungen?.[0]?.text ?? "", /am 15\.06\.2026 \(Zahlungstag\) für 2025 \(Zeitraum\)[^]*Kirchensteuer zur Kapitalertragsteuer: 264,06 €\nkirchensteuererhebende/);
  assert.doesNotMatch(rechne().bescheinigungen?.[1]?.text ?? "", /Kirchensteuer zur|Einlagekonto/);
  const vorher = rechne((d) => { d.ausgezahltAm = null; });
  assert.equal(vorher.bescheinigungen, null);
  assert.match(vorher.bescheinigungFehlt.join(" "), /noch nicht ausgezahlt/);
  const offen = rechne((d) => { d.gesellschafter[1].kirchenabfrage = "offen"; });
  assert.equal(offen.bescheinigungen, null);
  assert.match(offen.hinweise[0] ?? "", /^Vorläufig/);
  const jahr25 = rechne((d) => {
    Object.assign(d.abschluss, { jahr: 2024, festgestelltAm: "2025-05-05" });
    Object.assign(d.beschluss, { beschlossenAm: "2025-06-02", auszahlungAm: "2025-06-02" });
    d.ausgezahltAm = "2025-06-02";
  });
  assert.equal(jahr25.bescheinigungen, null);
  assert.match(jahr25.bescheinigungFehlt.join(" "), /2025 ist das amtliche Muster hier nicht geprüft/);
});

test("Kirchensteuer nur mit Antwort auf die Abfrage", () => {
  bricht(() => rechne((d) => { d.gesellschafter[0].kirchenabfrage = "offen"; }), /nennt nur die Antwort/);
  bricht(() => rechne((d) => { delete d.gesellschafter[0].religionsgemeinschaft; }), /religionsgemeinschaft/);
  bricht(() => rechne((d) => { d.gesellschafter[1].kirchenabfrage = "kein-mitglied"; }), /einzigen Gesellschafter/);
  assert.ok(rechne(allein({ kirchenabfrage: "kein-mitglied" })).bescheinigungen);
});

test("UG: ein Viertel des Gewinns muss in der Gesellschaft bleiben", () => {
  const ug = (ruecklage: string, betrag: string) => () => rechne((d) => {
    Object.assign(d, { rechtsform: "ug", stammkapital: "1000,00" });
    allein({})(d);
    d.gesellschafter[0].anteil = "1000,00";
    Object.assign(d.abschluss, { jahresergebnis: "10000,00", vortrag: "-2000,00", gesetzlicheRuecklage: ruecklage });
    Object.assign(d.vorjahresende, { eigenkapital: "9000,00" });
    d.beschluss.betrag = betrag;
  });
  // (10.000 − 2.000) / 4 = 2.000, also höchstens 10.000 − 2.000 − 2.000 = 6.000
  const e = ug("2000,00", "6000,00")();
  assert.equal(e.neuerVortragCent, 0);
  assert.match(e.protokoll, /Gesetzliche Rücklage nach § 5a Abs\. 3 GmbHG: -2\.000,00 €/);
  bricht(ug("1999,99", "6000,00"), /mindestens 2\.000,00 €/);
  bricht(ug("2000,00", "6000,01"), /höchstens 6\.000,00 €/);
  bricht(() => rechne((d) => { d.abschluss.gesetzlicheRuecklage = "100,00"; }), /nur bei einer UG/);
});

test("Beträge und Anteile, die nicht passen, brechen ab", () => {
  bricht(() => rechne((d) => { d.beschluss.betrag = "35000,05"; }), /höchstens 35\.000,00 €/);
  bricht(() => rechne((d) => { d.beschluss.betrag = "20000,01"; }), /auf den Cent genau/);
  bricht(() => rechne((d) => { d.gesellschafter[0].anteil = "14000,00"; }), /ergeben 24\.000,00 €/);
  bricht(() => rechne((d) => { d.gesellschafter[1].name = "Anna Beispiel"; }), /denselben Namen/);
  bricht(() => rechne((d) => { d.vorjahresende.eigenkapital = "59999,99"; }), /passt nicht zum Abschluss/);
  // 60.000 − 25.000 − 15.000,05 = 19.999,95
  bricht(() => rechne((d) => { d.fruehereAusschuettungen = "15000,05"; }), /nur 19\.999,95 €/);
});

test("Tage, die nicht passen, brechen ab", () => {
  const tage = (rest: Datei, ausgezahltAm: string | null = null) => () => rechne((d) => { Object.assign(d.beschluss, rest); d.ausgezahltAm = ausgezahltAm; });
  bricht(tage({ beschlossenAm: "2026-05-10" }), /vor der Feststellung/);
  bricht(tage({ auszahlungAm: "2026-05-31" }), /vor dem Beschluss/);
  bricht(() => rechne((d) => { Object.assign(d.beschluss, { beschlossenAm: "2026-12-30", auszahlungAm: "2027-01-04" }); d.abschluss.spaeterAusgeschuettet = "0,00"; d.ausgezahltAm = null; delete d.gesellschafter[1].privat; }), /verschiedenen Jahren/);
  bricht(tage({}, "2026-06-12"), /vor dem beschlossenen Tag/);
  bricht(() => rechne((d) => { d.ausgezahltAm = "2027-01-04"; }, "2027-02-01"), /erst nach dem Jahr des Beschlusses/);
  bricht(() => rechne(() => {}, "2026-06-14"), /in der Zukunft/);
  bricht(() => rechne((d) => { d.abschluss.festgestelltAm = "2025-12-31"; }), /Vorabausschüttungen/);
  bricht(() => rechne((d) => { delete d.ausgezahltAm; }), /„ausgezahltAm“ fehlt/);
  // Geplanter Beschluss: rechnet, aber noch ohne Bescheinigung
  assert.equal(rechne((d) => { d.ausgezahltAm = null; }, "2026-05-20").bescheinigungen, null);
  assert.match(rechne((d) => { d.ausgezahltAm = null; }).hinweise.join(" "), /schon vorbei/);
});

test("Später ausgezahlt als beschlossen: Steuer und Frist bleiben, aber keine Bescheinigung (§ 44 Abs. 2 EStG)", () => {
  const e = rechne((d) => { d.ausgezahltAm = "2026-06-16"; });
  assert.deepEqual([e.anmeldung.faelligAm, e.anmeldung.zuZahlenCent], ["2026-06-15", 5_468_42]);
  assert.equal(e.bescheinigungen, null);
  assert.match(e.bescheinigungFehlt.join(" "), /später als beschlossen/);
  assert.match(e.hinweise.join(" "), /erst am 16\.06\.2026\. Die Steuer war trotzdem am beschlossenen Tag fällig, dem 15\.06\.2026/);
  assert.deepEqual([e.fuerAbschluss["ausgezahltAm"], e.fuerAbschluss["steuerGezahltAm"]], ["2026-06-16", "2026-06-15"]);
});

// Was seit dem Ende des Geschäftsjahres schon ausgeschüttet ist, steht im Abschluss noch im Vortrag.

interface Stand { jahresergebnis: string; vortrag: string; ruecklage?: string; eigenkapital: string; frueher: string; betrag: string }
const stand = (s: Stand) => (d: Datei): void => {
  Object.assign(d.abschluss, { jahresergebnis: s.jahresergebnis, vortrag: s.vortrag, gesetzlicheRuecklage: s.ruecklage ?? "0,00" });
  d.vorjahresende.eigenkapital = s.eigenkapital;
  d.fruehereAusschuettungen = s.frueher;
  d.beschluss.betrag = s.betrag;
};
const alsUg = (d: Datei): void => {
  allein({ anteil: "1000,00" })(d);
  Object.assign(d, { rechtsform: "ug", stammkapital: "1000,00" });
};

test("Frühere Ausschüttung, UG: die gesetzliche Rücklage bleibt in der Gesellschaft", () => {
  // Eigenkapital: 1.000 + 4.000 alte Rücklage + 10.000 + 8.000 = 23.000. Rücklage 8.000 / 4 = 2.000
  // Frei: 8.000 + 10.000 − 2.000 − 10.000 = 6.000
  const ug = (betrag: string) => rechne((d) => { alsUg(d); stand({ jahresergebnis: "8000,00", vortrag: "10000,00", ruecklage: "2000,00", eigenkapital: "23000,00", frueher: "10000,00", betrag })(d); });
  assert.equal(ug("6000,00").neuerVortragCent, 0);
  bricht(() => ug("6000,01"), /höchstens 6\.000,00 €.*abzüglich 10\.000,00 €/);
  bricht(() => ug("12000,00"), /höchstens 6\.000,00 €/);
});

test("Frühere Ausschüttung, GmbH mit Kapitalrücklage: die Rücklage wird nicht still verteilt", () => {
  // Eigenkapital: 25.000 + 20.000 + 4.000 + 31.000 = 80.000. Frei: 31.000 + 4.000 − 4.000 = 31.000
  const gmbhMit = (betrag: string) => rechne(stand({ jahresergebnis: "31000,00", vortrag: "4000,00", eigenkapital: "80000,00", frueher: "4000,00", betrag }));
  assert.equal(gmbhMit("31000,00").neuerVortragCent, 0);
  bricht(() => gmbhMit("31000,05"), /höchstens 31\.000,00 €/);
  bricht(() => gmbhMit("35000,00"), /höchstens 31\.000,00 €/);
  // Beispiel mit 4.000 früher: 31.000 + 4.000 − 4.000 − 20.000 = 11.000, auch im Beschluss
  const e = rechne((d) => { d.fruehereAusschuettungen = "4000,00"; });
  assert.equal(e.neuerVortragCent, 11_000_00);
  assert.match(e.protokoll, /Gewinnvortrag: 4\.000,00 €\n- Seit dem 31\.12\.2025 schon ausgeschüttet: -4\.000,00 €\n- Ausschüttung: -20\.000,00 €\n- Vortrag auf neue Rechnung: 11\.000,00 €/);
  assert.doesNotMatch(rechne().protokoll, /schon ausgeschüttet/);
});

test("Frühere Ausschüttung, Holding: dieselbe Grenze wie im Befehl „holding“", () => {
  // Eigenkapital: 25.000 + 15.000 Kapitalrücklage + 10.000 + 50.000 = 100.000. Frei: 50.000 + 10.000 − 10.000 = 50.000
  const dach = (betrag: string) => rechne((d) => {
    allein({})(d);
    d.firma = "Dach Holding GmbH (erfunden)";
    stand({ jahresergebnis: "50000,00", vortrag: "10000,00", eigenkapital: "100000,00", frueher: "10000,00", betrag })(d);
  });
  assert.equal(dach("50000,00").neuerVortragCent, 0);
  bricht(() => dach("50000,01"), /höchstens 50\.000,00 €/);
});

test("Älterer Abschluss: alles seit seinem Ende zählt, und die Frage danach ist Pflicht", () => {
  const alt = (spaeter: string | null, betrag: string) => () => rechne((d) => {
    Object.assign(d.abschluss, { jahr: 2024, festgestelltAm: "2025-06-02", ...(spaeter === null ? {} : { spaeterAusgeschuettet: spaeter }) });
    d.fruehereAusschuettungen = "2000,00";
    d.beschluss.betrag = betrag;
  });
  // 31.000 + 4.000 − 5.000 (2025) − 2.000 (2026) = 28.000
  assert.equal(alt("5000,00", "28000,00")().neuerVortragCent, 0);
  bricht(alt("5000,00", "28000,05"), /höchstens 28\.000,00 €.*abzüglich 7\.000,00 €/);
  bricht(alt(null, "20000,00"), /vom 01\.01\.2025 bis zum 31\.12\.2025/);
  bricht(() => rechne((d) => { d.abschluss.spaeterAusgeschuettet = "0,00"; }), /gibt es nur, wenn der Abschluss älter ist als 2025/);
});

test("UG, älterer Abschluss: ein späterer Verlust geht zuerst vom Gewinnvortrag ab, nicht von der Rücklage (§ 5a Abs. 3 GmbHG)", () => {
  const ug = (verlust: string | null, betrag: string, eigenkapital: string, frueher = "0,00") => () => rechne((d) => {
    alsUg(d);
    stand({ jahresergebnis: "8000,00", vortrag: "0,00", ruecklage: "2000,00", eigenkapital, frueher, betrag })(d);
    Object.assign(d.abschluss, { jahr: 2024, festgestelltAm: "2025-06-02", spaeterAusgeschuettet: "0,00", ...(verlust === null ? {} : { spaetererVerlust: verlust }) });
  });
  // Mit 4.000 Rücklage aus früheren Jahren: 1.000 + 4.000 + 8.000 − 3.000 = 10.000 Eigenkapital. Frei: 8.000 − 2.000 − 3.000 = 3.000
  assert.ok(ug("3000,00", "3000,00", "10000,00")());
  bricht(ug("3000,00", "3000,01", "10000,00"), /nur noch 3\.000,00 € frei/);
  bricht(ug("3000,00", "6000,00", "10000,00"), /nur noch 3\.000,00 € frei/);
  // Davon 1.000 schon 2026 ausgeschüttet: 2.000
  assert.ok(ug("3000,00", "2000,00", "10000,00", "1000,00")());
  bricht(ug("3000,00", "2000,01", "10000,00", "1000,00"), /nur noch 2\.000,00 € frei/);
  // Verlust größer als der Gewinn: nichts frei
  bricht(ug("7000,00", "0,01", "6000,00"), /nur noch 0,00 € frei/);
  // Ohne Verlust wie bisher 6.000
  assert.ok(ug("0,00", "6000,00", "13000,00")());
  // Ohne alte Rücklage zeigt das Eigenkapital den Verlust: 1.000 + 8.000 − 6.000 = 3.000
  assert.ok(ug("3000,00", "3000,00", "6000,00")());
  bricht(ug("2999,99", "3000,00", "6000,00"), /fehlen mindestens 3\.000,00 €/);
  bricht(ug(null, "3000,00", "10000,00"), /Wie viel Verlust hat die UG vom 01\.01\.2025 bis zum 31\.12\.2025/);
  bricht(() => rechne((d) => { d.abschluss.spaetererVerlust = "0,00"; }), /gibt es nur bei einer UG/);
});

test("Älterer Abschluss: Ein späterer Verlust fehlt im neuen Vortrag, und das steht da", () => {
  const gmbh = (eigenkapital: string) => rechne((d) => {
    allein({})(d);
    stand({ jahresergebnis: "50000,00", vortrag: "10000,00", eigenkapital, frueher: "0,00", betrag: "20000,00" })(d);
    Object.assign(d.abschluss, { jahr: 2024, festgestelltAm: "2025-06-02", spaeterAusgeschuettet: "5000,00" });
  });
  // 25.000 + 50.000 + 10.000 − 5.000 = 80.000 wären ohne Verlust da. Mit 68.000 fehlen 12.000
  const e = gmbh("68000,00");
  // 50.000 + 10.000 − 5.000 − 20.000
  assert.equal(e.neuerVortragCent, 35_000_00);
  assert.match(e.hinweise.join("\n"), /Seit dem Abschluss 2024 hat die Gesellschaft mindestens 12\.000,00 € Verlust gemacht oder Gewinn in Stammkapital umgewandelt\..*nicht abgezogen/);
  assert.doesNotMatch(gmbh("80000,00").hinweise.join("\n"), /Verlust gemacht/);
});

test("Älterer Abschluss: Nach einer Kapitalerhöhung aus Gewinn behauptet der Hinweis keinen Verlust", () => {
  const e = rechne((d) => {
    allein({ anteil: "45000,00" })(d);
    stand({ jahresergebnis: "50000,00", vortrag: "10000,00", eigenkapital: "85000,00", frueher: "0,00", betrag: "20000,00" })(d);
    // 20.000 des Gewinns wurden zu Stammkapital: aus 25.000 werden 45.000, das Eigenkapital bleibt 25.000 + 50.000 + 10.000 = 85.000
    d.stammkapital = "45000,00";
    Object.assign(d.abschluss, { jahr: 2024, festgestelltAm: "2025-06-02", spaeterAusgeschuettet: "0,00" });
  });
  // 45.000 + 50.000 + 10.000 − 85.000
  assert.match(e.hinweise.join("\n"), /mindestens 20\.000,00 € Verlust gemacht oder Gewinn in Stammkapital umgewandelt\./);
});

test("Jeder Ausschluss bricht ab, und jede Frage braucht eine Antwort", () => {
  for (const feld of Object.keys(AUSSCHUETTUNG_AUSSCHLUESSE)) {
    bricht(() => rechne((d) => { d.ausschluss[feld] = true; }), /Nicht unterstützt/);
    bricht(() => rechne((d) => { delete d.ausschluss[feld]; }), /mit true oder false/);
  }
  bricht(() => rechne((d) => { d.tippfehler = 1; }), /tippfehler/);
  bricht(() => rechne((d) => { d.beschluss.besondereRegeln = true; }), /Gesellschaftsvertrag/);
});

// Jahresabschluss einer GmbH mit Ausschüttung

const AUSSCHUETTUNG = { beschlossenAm: "2026-05-04", ausgezahltAm: "2026-05-05", betrag: "4000,00", kapitalertragsteuer: "1000,00", solidaritaetszuschlag: "55,00", kirchensteuer: "0,00", steuerGezahlt: "1055,00", steuerGezahltAm: "2026-05-05" };
const gmbh = (bank: string, rest: Datei = {}, vorjahr: Datei = {}) => rechneGmbh([], angaben(bank, { ausschuettungen: [{ ...AUSSCHUETTUNG, ...rest }] }, vorjahr));
const saldo = (a: { saldenliste: { konto: string; saldoCent: number }[] }, konto: string): number => a.saldenliste.find((s) => s.konto === konto)?.saldoCent ?? 0;

test("gmbh: Ausschüttung mindert Geld und Gewinnvortrag, nicht das Ergebnis", () => {
  // Bank 30.000 − 2.945 − 1.055, Vortrag 5.000 − 4.000
  const a = gmbh("26000,00");
  assert.equal(a.jahresergebnisCent, 0);
  assert.equal(saldo(a, "2020"), -1_000_00);
  assert.equal(saldo(a, "2400"), 0);
  assert.equal(a.koerperschaftsteuer.einkommenVorVerlustabzug, 0);
  assert.match(a.hinweise.join(" "), /Ausgeschüttet wurden 4\.000,00 €/);
});

test("gmbh: abgerundete Kapitalertragsteuer bleibt als Ertrag", () => {
  // 3.999 × 25 % = 999,75, Soli 54,98. Gezahlt 999 + 54,98. Bank 30.000 − 2.944,27 − 1.053,98 = 26.001,75
  const a = gmbh("26001,75", { betrag: "3999,00", kapitalertragsteuer: "999,75", solidaritaetszuschlag: "54,98", steuerGezahlt: "1053,98" });
  assert.equal(saldo(a, "4100"), -75);
  assert.equal(a.jahresergebnisCent, 75);
  bricht(() => gmbh("26001,75", { betrag: "3999,00", kapitalertragsteuer: "999,75", solidaritaetszuschlag: "54,98", steuerGezahlt: "1054,73" }), /zu zahlen waren 1\.053,98 €/);
});

test("gmbh: wenige Cent Unterschied zum Formular sind Ertrag oder Aufwand", () => {
  // Gerechnet 1.055,00. Gezahlt 1.054,95: Bank 30.000 − 2.945 − 1.054,95 = 26.000,05
  const weniger = gmbh("26000,05", { steuerGezahlt: "1054,95" });
  assert.deepEqual([saldo(weniger, "4100"), saldo(weniger, "2400"), weniger.jahresergebnisCent], [-5, 0, 5]);
  // Gezahlt 1.055,03: Bank 25.999,97
  const mehr = gmbh("25999,97", { steuerGezahlt: "1055,03" });
  assert.deepEqual([saldo(mehr, "6400"), saldo(mehr, "2400"), mehr.jahresergebnisCent], [3, 0, -3]);
  // Genau 20 Cent gehen, 21 nicht
  assert.equal(gmbh("26000,20", { steuerGezahlt: "1054,80" }).jahresergebnisCent, 20);
  bricht(() => gmbh("26000,21", { steuerGezahlt: "1054,79" }), /zu zahlen waren 1\.055,00 €/);
  // Steuer am beschlossenen Tag, Auszahlung einen Tag später
  assert.equal(saldo(gmbh("26000,00", { ausgezahltAm: "2026-05-06" }), "2400"), 0);
});

test("gmbh: Einlagen zurückgezahlt", () => {
  // Gewinn laut § 27 KStG: 3.000 + 2.000 − 4.000 = 1.000. Von 2.000 kommen 1.000 aus Einlagen. Steuer 250 + 13,75
  const vorjahr = { salden: { "1500": "30000,00", "2000": "25000,00", "2010": "3000,00", "2020": "2000,00" }, einlagekonto: "4000,00" };
  const a = gmbh("28000,00", { betrag: "2000,00", kapitalertragsteuer: "250,00", solidaritaetszuschlag: "13,75", steuerGezahlt: "263,75" }, vorjahr);
  assert.equal(a.steuerlichesEinlagekontoCent, 3_000_00);
  assert.equal(a.folgejahr.vorjahr["einlagekonto"], "3000,00");
  bricht(() => gmbh("28000,00", { betrag: "2000,00", kapitalertragsteuer: "500,00", solidaritaetszuschlag: "27,50", steuerGezahlt: "527,50" }, vorjahr), /passt nicht zu 1\.000,00 €/);
});

test("gmbh: was bei Ausschüttungen abbricht", () => {
  bricht(() => gmbh("24999,00", { betrag: "5001,00" }), /Gewinnvortrag beträgt nur 5\.000,00 €/);
  bricht(() => gmbh("26000,00", { kirchensteuer: "95,00", steuerGezahlt: "1150,00" }), /Die Steuer passt nicht/);
  bricht(() => gmbh("26000,00", { solidaritaetszuschlag: "0,00", steuerGezahlt: "1000,00" }), /Die Steuer passt nicht/);
  bricht(() => gmbh("26000,00", { steuerGezahltAm: "2027-01-04" }), /liegt nicht in 2026/);
  bricht(() => gmbh("26000,00", { beschlossenAm: "2025-12-30" }), /liegt nicht in 2026/);
  bricht(() => rechneGmbh([], angaben("30000,00", {}, { ...VORJAHR, salden: { ...SALDEN, "1500": "31000,00", "2400": "1000,00" } })), /Konto 2400 gibt es hier nicht/);
});

test("gmbh: „fuerAbschluss“ passt ohne Änderung, und die E-Bilanz geht auf", () => {
  // Salden wie im Beispiel der Ausschüttung: 25.000 + 4.000 + 31.000 = 60.000. Steuer 5.468,42, an die Gesellschafter 14.530,59, Rest 0,99
  const { fuerAbschluss } = rechne();
  const a = rechneGmbh([], angaben("40000,99", { ausschuettungen: [fuerAbschluss] }, { salden: { "1500": "60000,00", "2000": "25000,00", "2020": "4000,00", "2030": "31000,00" } }));
  assert.equal(saldo(a, "2020"), -15_000_00);

  // Lampenladen: 6.000 aus 8.070 Vortrag, Steuer 1.500 + 82,50, Konto 40.265 − 6.000
  const daten = JSON.parse(beispiel("gmbh-abschluss-2026.json")) as Datei;
  daten.geldkonten[0].jahresende = "34265,00";
  daten.ausschuettungen = [{ ...AUSSCHUETTUNG, betrag: "6000,00", kapitalertragsteuer: "1500,00", solidaritaetszuschlag: "82,50", steuerGezahlt: "1582,50" }];
  const { buchhaltung } = leseBuchhaltung(beispiel("gmbh-2026.json"));
  const ang = leseAbschlussangaben(JSON.stringify(daten));
  const wert = werte(erstelleGmbhEBilanz(buchhaltung, ang, berechneGmbh(buchhaltung, ang), HEUTE));
  assert.equal(wert("BVV.profitLoss.withdrawalDistrib"), "6000.00");
});

test("gmbh: Eine Einlage nach der Ausschüttung deckt sie nicht", () => {
  // Nach der Ausschüttung bleiben 16.499,99 − 4.000 = 12.499,99 €, ein Cent zu wenig. Der Verzicht bringt 1.000 € Einlage.
  const mit = (datum: string, vortrag = "16499,99", bank = "25999,99") => () => rechneGmbh([], angaben(bank, {
    ausschuettungen: [AUSSCHUETTUNG], einlagen: { eingefordert: "0,00", einzahlungen: [] },
    darlehen: [{ name: "Ada", art: "gesellschafter", vorjahr: "1000,00", jahresende: "0,00", bewegungen: [], verzicht: { datum, betrag: "1000,00", werthaltig: "1000,00", kapitalruecklage: true, besserungsschein: false } }],
  }, { salden: { "1500": vortrag === "16499,99" ? "29999,99" : "30000,00", "2000": "25000,00", "2005": "-12500,00", "2020": vortrag, "2300": "1000,00" } }));
  assert.equal(saldo(mit("2026-05-04")(), "2010"), -1_000_00);
  bricht(mit("2026-05-05"), /bleiben nur 12\.499,99 €/);
  bricht(mit("2026-11-01"), /bleiben nur 12\.499,99 €\. Einlagen ab dem Tag der Ausschüttung zählen nicht mit\./);
  assert.equal(saldo(mit("2026-11-01", "16500,00", "26000,00")(), "2010"), -1_000_00);
});

test("gmbh: nicht eingefordertes Stammkapital, Ausschüttung nur mit voller Deckung (§ 30 Abs. 1 GmbHG)", () => {
  const offen = (anfang: string, vortrag: string, rest: Datei = {}): Datei => ({ salden: { "1500": anfang, "2000": "25000,00", "2005": "-12500,00", "2020": vortrag }, ...rest });
  const NICHTS = { eingefordert: "0,00", einzahlungen: [] };
  const GANZ = { eingefordert: "12500,00", einzahlungen: [{ datum: "2026-01-02", betrag: "12500,00" }] };
  const mit = (bank: string, vorjahr: Datei, einlagen: Datei = NICHTS, anders: Datei = {}, buchungen: Datei[] = []) => rechneGmbh(buchungen, angaben(bank, { ausschuettungen: [{ ...AUSSCHUETTUNG, ...anders }], einlagen }, vorjahr));
  bricht(() => gmbh("13500,00", { }, offen("17500,00", "5000,00")), /„einlagen“ fehlt/);
  // Nach 4.000 müssen 12.500 bleiben: 16.500 Vortrag reichen genau. Bank 12.500 + 16.500 − 4.000
  const a = mit("25000,00", offen("29000,00", "16500,00"));
  assert.deepEqual([saldo(a, "2020"), a.bilanz.summeCent, a.bilanz.nichtEingefordertCent], [-12_500_00, 25_000_00, 12_500_00]);
  bricht(() => mit("24999,99", offen("28999,99", "16499,99")), /ausschuettungen: 05\.05\.2026: .*12\.500,00 € vom Stammkapital nicht eingefordert.*bleiben nur 12\.499,99 €.*§ 30 Abs\. 1 GmbHG/);
  // Im selben Jahr eingefordert und gezahlt: Es zählt der 1. Januar. Bank 25.000 + 12.500
  assert.equal(saldo(mit("37500,00", offen("29000,00", "16500,00"), GANZ), "2005"), 0);
  bricht(() => mit("26000,00", offen("17500,00", "5000,00"), GANZ), /bleiben nur 1\.000,00 €/);
  // Ein Cent Verlust im Jahr: Dann reicht es nicht mehr, mit einem Cent mehr Vortrag schon.
  const verlust = [ausgabe("ohne-umsatzsteuer", "2026-07-01", { netto: "0,01", steuer: "0,00" })];
  bricht(() => mit("24999,99", offen("29000,00", "16500,00"), NICHTS, {}, verlust), /mit dem Ergebnis dieses Jahres.*bleiben nur 12\.499,99 €/);
  assert.equal(mit("25000,00", offen("29000,01", "16500,01"), NICHTS, {}, verlust).jahresergebnisCent, -1);
  // § 27 KStG mit vollem Stammkapital (BMF vom 04.06.2003, Rn. 20): 29.000 − 25.000 − 3.000 = 1.000 aus Gewinn, 3.000 aus Einlagen. Steuer 250 + 13,75
  const e = mit("25000,00", { salden: { "1500": "29000,00", "2000": "25000,00", "2005": "-12500,00", "2010": "3000,00", "2020": "13500,00" }, einlagekonto: "3000,00" }, NICHTS, { kapitalertragsteuer: "250,00", solidaritaetszuschlag: "13,75", steuerGezahlt: "263,75" });
  assert.equal(e.steuerlichesEinlagekontoCent, 0);
  assert.ok(a.nichtUnterstuetzt.some((t) => t.startsWith("Ausschüttungen mit nicht eingefordertem Stammkapital")));
  // Schon am 1. Januar eingefordert: Die Forderung zählt zum Vermögen. Bank 17.500 + 12.500 − 4.000
  const b = rechneGmbh([], angaben("26000,00", { ausschuettungen: [AUSSCHUETTUNG], einlagen: { eingefordert: "0,00", einzahlungen: [{ datum: "2026-01-02", betrag: "12500,00" }] } }, { salden: { "1350": "12500,00", "1500": "17500,00", "2000": "25000,00", "2020": "5000,00" } }));
  assert.deepEqual([saldo(b, "2020"), saldo(b, "1350"), b.bilanz.summeCent], [-1_000_00, 0, 26_000_00]);
});

test("Nicht eingefordertes Stammkapital: Das Eigenkapital muss danach noch das ganze Stammkapital decken", () => {
  // 25.000 − 12.500 + 4.000 + 31.000 = 47.500. Über dem vollen Stammkapital: 22.500
  const mit = (betrag: string, rest: Datei = {}) => () => rechne((d) => {
    Object.assign(d.vorjahresende, { eigenkapital: "47500,00", nichtEingefordert: "12500,00", ...rest });
    d.beschluss.betrag = betrag;
  });
  const e = mit("22500,00")();
  assert.deepEqual([e.einlagekonto.ausschuettbarerGewinnCent, e.einlagekonto.verwendetCent, e.neuerVortragCent], [22_500_00, 0, 12_500_00]);
  assert.match(e.hinweise.join("\n"), /12\.500,00 € vom Stammkapital waren am 31\.12\.2025 nicht eingefordert/);
  bricht(mit("22500,05"), /lagen am 31\.12\.2025 nur 22\.500,00 €/);
  bricht(mit("20000,00", { eigenkapital: "47499,99" }), /ohne den nicht eingeforderten Teil.*schon 47\.500,00 €/);
  bricht(mit("20000,00", { nichtEingefordert: "12500,01" }), /§ 7 Abs\. 2 GmbHG/);
  bricht(mit("20000,00", { nichtEingefordert: undefined }), /„nichtEingefordert“ fehlt: .*31\.12\.2025/);
  bricht(() => rechne((d) => { d.rechtsform = "ug"; d.stammkapital = "20000,00"; d.gesellschafter[0].anteil = "10000,00"; d.vorjahresende.nichtEingefordert = "1,00"; }), /§ 5a Abs\. 2 GmbHG/);
});
