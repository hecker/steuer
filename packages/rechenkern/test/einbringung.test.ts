import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EINBRINGUNG_AUSSCHLUESSE, berechneEinbringung } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

const HEUTE = "2027-01-02";
const BEISPIEL = readFileSync(join(import.meta.dirname, "../../../beispiel/einbringung-2027.json"), "utf8");
// Die Tests ändern einzelne Felder der rohen Datei.
type Roh = ReturnType<typeof JSON.parse>;
const beispiel = (aendere: (d: Roh) => void = () => {}): Roh => {
  const d = JSON.parse(BEISPIEL);
  aendere(d);
  return d;
};
const rechne = (d: Roh, heute = HEUTE) => berechneEinbringung(JSON.stringify(d), heute);
const ding = (name: string, art: string, buchwert: string, wert: string | null, wesentlich = "ja") => ({ name, art, buchwert, wert, wesentlich });

/** Nur die Einbringung, mit Bilanz, einem Gerät und ohne Steuer. Buchwert und Wert in Euro */
const schlicht = (buchwert: number, wert: number, aendere: (d: Roh) => void = () => {}): Roh => beispiel((d) => {
  Object.assign(d, { gewinnermittlung: "bilanz", dinge: [ding("Maschine", "anlage", `${buchwert},00`, `${buchwert},00`)], schulden: [], einzeln: null, steuer: null, holding: null });
  Object.assign(d.einbringung, { weg: "sachkapitalerhoehung", neueAnteile: "1000,00", wertBetrieb: `${wert},00`, kosten: "0,00", bleibt: [], alteAnteile: "25000,00" });
  for (const feld of ["imSelbenSchritt", "neueGmbh", "bareinlage"]) delete d.einbringung[feld];
  aendere(d);
});
const einbringung = (d: Roh, heute = HEUTE) => {
  const { einbringung: r } = rechne(d, heute);
  assert.ok(r);
  return r;
};
/** Tage der Einbringung setzen */
const tage = (stichtag: string, vertragAm: string, uebergangAm: string) => (d: Roh) => Object.assign(d.einbringung, { stichtag, vertragAm, uebergangAm });

test("Einbringung: Beispiel zum Buchwert", () => {
  const { buchwert: b, reservenCent } = einbringung(beispiel());
  // Die Anteile kosten den Buchwert und 25.000 Bareinlage.
  // 6.000 + 11.900 + 15.000 - 1.900 - 1.400. Das Lastenrad bleibt, Software, Domain und Kunden stehen mit 0 da.
  assert.equal(b.buchwertCent, 2_960_000);
  assert.deepEqual([b.ansatzCent, b.aufstockungCent, b.aufstockungWegen, b.anschaffungskostenCent], [2_960_000, 0, null, 5_460_000]);
  // Übergang 11.900 - 1.400 - 1.900 = 8.600, Lastenrad 1.500 - 500 = 1.000, Kosten -5.000
  assert.deepEqual(b.sofort.map((z) => z.betragCent), [1_190_000, -140_000, -190_000, 100_000, -500_000]);
  assert.equal(b.sofortCent, 460_000);
  // Tarif 2026: 60.000 → 14.233, 64.600 → 16.044. Kein Soli unter 20.350.
  assert.deepEqual(b.steuer, { einkommensteuerCent: 181_100, soliCent: 0, gesamtCent: 181_100 });
  // 181.600 - 29.600 - 5.000
  assert.equal(reservenCent, 14_700_000);
});

test("Einbringung: Beispiel mit vollem Wert, Freibetrag und beiden Steuersätzen", () => {
  const { voll } = einbringung(beispiel());
  assert.ok(voll);
  // 181.600 - 29.600 - 5.000 + 1.000 Lastenrad. Freibetrag 45.000 - (148.000 - 136.000). Laufend nur der Übergang
  assert.deepEqual([voll.gewinnCent, voll.freibetragCent, voll.nachFreibetragCent, voll.laufendCent], [14_800_000, 3_300_000, 11_500_000, 860_000]);
  assert.deepEqual(voll.varianten, [
    // 68.600 → 17.679. Plus ein Fünftel, 91.600 → 27.336. 17.679 + 5 × 9.657 = 65.964. Soli 5,5 % = 3.628,02
    { satz: "fuenftelregelung", steuer: { einkommensteuerCent: 5_173_100, soliCent: 362_802, gesamtCent: 5_535_902 } },
    // 183.600 → 65.976. 115.000 × 65.976 / 183.600 × 56 % = 23.141,90. Zusammen 40.820,90, Soli 2.245,14
    { satz: "ermaessigt", steuer: { einkommensteuerCent: 2_658_790, soliCent: 224_514, gesamtCent: 2_883_304 } },
  ]);
});

test("Einbringung: Was bei dir bleibt, zählt beim vollen Wert für Grenze und Steuersatz mit", () => {
  const { voll } = einbringung(beispiel((d) => {
    d.dinge[4] = ding("Auto", "anlage", "0,00", "40000,00", "nein");
    d.dinge[1].wert = "40000,00";
    Object.assign(d.einbringung, { wertBetrieb: "165600,00", bleibt: [{ name: "Auto" }] });
    d.einzeln = null;
  }));
  // 165.600 - 29.600 - 5.000 + 40.000 = 171.000. Freibetrag 45.000 - 35.000
  assert.deepEqual([voll?.gewinnCent, voll?.freibetragCent, voll?.nachFreibetragCent], [17_100_000, 1_000_000, 16_100_000]);
  assert.deepEqual(voll?.varianten.map((v) => v.steuer.gesamtCent), [7_574_162, 3_975_481]);
});

test("Einbringung: bestehende GmbH, alte Anteile können mitgesperrt sein (§ 22 Abs. 7 UmwStG)", () => {
  const d = schlicht(100_000, 170_000);
  assert.equal(einbringung(d).alteAnteileCent, 2_500_000);
  const n = rechne(d, "2028-02-01").schreiben?.nachweis;
  assert.match(n?.brief ?? "", /1\.000,00 €\. Schon vorher hatte ich Anteile im Nennbetrag von zusammen 25\.000,00 €\..*§ 22 Abs\. 7 UmwStG/);
  assert.match(n?.bestaetigung ?? "", /zusammen 26\.000,00 €\. Davon stammen 1\.000,00 € aus der Einbringung/);
  // Beim Aufgeld einer neuen GmbH gibt es keine alten Anteile, bei einer bestehenden schon.
  assert.equal(einbringung(beispiel()).alteAnteileCent, 0);
  const alt = beispiel((x) => Object.assign(x.einbringung, { neueGmbh: false, alteAnteile: "25000,00", neueAnteile: "100,00", bareinlage: "300,00" }));
  assert.deepEqual([einbringung(alt).alteAnteileCent, einbringung(alt).buchwert.anschaffungskostenCent], [2_500_000, 2_990_000]);
  bricht(() => rechne(beispiel((x) => { x.einbringung.neueGmbh = false; })), /alteAnteile/);
});

test("Einbringung: Verkauf in der Sperrfrist, je Jahr ein Siebtel weniger", () => {
  const { jahre } = einbringung(beispiel());
  assert.deepEqual(jahre.map((j) => j.gewinnCent), [14_700_000, 12_600_000, 10_500_000, 8_400_000, 6_300_000, 4_200_000, 2_100_000]);
  assert.deepEqual([jahre[0]?.von, jahre[0]?.bis, jahre[6]?.von, jahre[6]?.bis], ["2027-01-01", "2027-12-31", "2033-01-01", "2033-12-31"]);
  // Die Kosten wandern zum Einbringungsgewinn: 69.600 + 147.000 = 216.600 → 79.836, vorher 16.044. Soli 4.390,98
  assert.deepEqual(jahre[0]?.steuer, { einkommensteuerCent: 6_379_200, soliCent: 439_098, gesamtCent: 6_818_298 });
});

test("Einbringung: Siebtel wie im Umwandlungssteuererlass", () => {
  // Rn. 22.04: Wert 170.000, Buchwert 100.000. Im zweiten Jahr 60.000
  const rn2204 = einbringung(schlicht(100_000, 170_000)).jahre;
  assert.deepEqual([rn2204[0]?.gewinnCent, rn2204[1]?.gewinnCent], [7_000_000, 6_000_000]);
  // Rn. 22.25: nach zwei vollen Jahren 50.000
  assert.equal(rn2204[2]?.gewinnCent, 5_000_000);
  // Rn. 20.09: 140.000, nach zwei vollen Jahren 100.000
  assert.equal(einbringung(schlicht(60_000, 200_000)).jahre[2]?.gewinnCent, 10_000_000);
});

test("Einbringung: zu hohe Gegenleistung wie im Umwandlungssteuererlass Rn. 20.19a", () => {
  const mit = (buchwert: number, gegenleistung: string) => einbringung(schlicht(buchwert, 5_000_000, (d) => { d.einbringung.sonstigeGegenleistung = gegenleistung; })).buchwert;
  const a = mit(3_000_000, "1000000,00");
  assert.deepEqual([a.erlaubteGegenleistungCent, a.ansatzCent, a.aufstockungCent, a.aufstockungWegen, a.anschaffungskostenCent], [75_000_000, 310_000_000, 10_000_000, "gegenleistung", 210_000_000]);
  const b = mit(100_000, "1000000,00");
  assert.deepEqual([b.erlaubteGegenleistungCent, b.ansatzCent, b.aufstockungCent, b.anschaffungskostenCent], [10_000_000, 100_000_000, 90_000_000, 0]);
});

test("Einbringung: Gegenleistung genau an der Grenze und einen Cent darüber", () => {
  const mit = (buchwert: number, gegenleistung: string) => einbringung(schlicht(buchwert, 9_000_000, (d) => { d.einbringung.sonstigeGegenleistung = gegenleistung; })).buchwert;
  // 25 % von 3.000.000, 500.000 als fester Betrag, höchstens der Buchwert
  for (const [buchwert, grenze] of [[3_000_000, 750_000], [1_000_000, 500_000], [400_000, 400_000]] as const) {
    const genau = mit(buchwert, `${grenze},00`);
    assert.deepEqual([genau.erlaubteGegenleistungCent, genau.aufstockungCent], [grenze * 100, 0]);
    assert.ok(mit(buchwert, `${grenze},01`).aufstockungCent > 0);
  }
});

test("Einbringung: Schulden höher als das Vermögen", () => {
  // Am Stichtag 20.000 - 30.000 = -10.000. Ansatz mindestens 0, also 10.000 Gewinn
  const am = einbringung(schlicht(20_000, 50_000, (d) => { d.schulden = [{ name: "Kredit", art: "kredit", betrag: "30000,00" }]; })).buchwert;
  assert.deepEqual([am.buchwertCent, am.ansatzCent, am.aufstockungCent, am.aufstockungWegen, am.anschaffungskostenCent], [-1_000_000, 0, 1_000_000, "schulden", 0]);
  // Danach 50.000 entnommen bei 30.000 Buchwert: Ansatz 50.000, Gewinn 20.000, Anteile 0
  const danach = einbringung(schlicht(30_000, 90_000, (d) => { d.einbringung.entnahmen = "50000,00"; })).buchwert;
  assert.deepEqual([danach.ansatzCent, danach.aufstockungCent, danach.anschaffungskostenCent], [5_000_000, 2_000_000, 0]);
  bricht(() => rechne(schlicht(30_000, 40_000, (d) => { d.einbringung.entnahmen = "50000,00"; })), /aber nur 40\.000,00 € wert/);
  bricht(() => rechne(schlicht(30_000, 90_000, (d) => { Object.assign(d.einbringung, { entnahmen: "50000,00", sonstigeGegenleistung: "1,00" }); })), /keine amtliche Rechnung/);
});

test("Einbringung: acht Monate nach dem Stichtag, auf den Tag", () => {
  const am = (stichtag: string, vertrag: string, uebergang: string) => () => rechne(schlicht(100_000, 170_000, tage(stichtag, vertrag, uebergang)));
  am("2026-12-31", "2027-08-31", "2027-08-31")();
  bricht(am("2026-12-31", "2027-09-01", "2027-09-01"), /Vertrag .* muss höchstens 8 Monate/);
  // Beides muss passen: Vertrag rechtzeitig, Übergang zu spät
  bricht(am("2026-12-31", "2027-08-31", "2027-09-01"), /Übergang .* bis 31\.08\.2027/);
  // Ende Februar, und ein Samstag als letzter Tag verlängert nicht
  am("2026-06-30", "2027-02-28", "2027-02-28")();
  bricht(am("2026-06-30", "2027-03-01", "2027-03-01"), /bis 28\.02\.2027/);
  bricht(am("2027-04-02", "2027-04-01", "2027-04-01"), /nach dem Übergang/);
  bricht(am("2027-04-02", "2027-04-01", "2027-04-03"), /nach dem Vertrag und vor dem Übergang/);
});

test("Einbringung: Ausgliederung, es zählt die Anmeldung zum Handelsregister", () => {
  const aus = (anmeldungAm: string, imHandelsregister = true) => schlicht(100_000, 170_000, (d) => {
    Object.assign(d.einbringung, { weg: "ausgliederung", vertragAm: "2027-08-01", uebergangAm: "2027-10-15", anmeldungAm, imHandelsregister, neueGmbh: false });
  });
  const schritt = rechne(aus("2027-08-31")).schritte[0]?.schritte.find((s) => s.was.startsWith("Zum Handelsregister"));
  assert.equal(schritt?.bis, "2027-08-31");
  bricht(() => rechne(aus("2027-09-01")), /Anmeldung zum Handelsregister .* 8 Monate/);
  bricht(() => rechne(aus("2027-08-31", false)), /§ 152 UmwG/);
});

test("Einbringung: Fristen der Nachweise am Wochenende und an Pfingsten", () => {
  const { nachweise } = einbringung(beispiel());
  // 31.05.2031 ist Pfingstsamstag, der 02.06.2031 Pfingstmontag
  assert.deepEqual(nachweise.map((n) => n.frist), ["2028-05-31", "2029-05-31", "2030-05-31", "2031-06-03", "2032-05-31", "2033-05-31", "2034-05-31"]);
  // Rn. 22.28: Einbringung zum 01.03., erster Nachweis zum 01.03. des nächsten Jahres bis 31.05.
  const [erster] = einbringung(schlicht(100_000, 170_000, tage("2025-03-01", "2025-03-01", "2025-03-01"))).nachweise;
  assert.deepEqual([erster?.stichtag, erster?.frist], ["2026-03-01", "2026-06-01"]);
});

test("Einbringung: Anzeige beim Finanzamt am Feiertag und Wochenende", () => {
  const e = rechne(beispiel());
  const schritte = e.schritte[0]?.schritte ?? [];
  const anmeldung = (d: Roh, weg = 0) => rechne(d).schritte[weg]?.schritte.find((s) => s.was === "GmbH beim Finanzamt anmelden")?.bis;
  // Alter Betrieb: Übergang 01.04.2027, ein Monat danach ist Samstag und 1. Mai
  assert.equal(schritte.find((s) => s.was === "Ende des alten Betriebs beim Finanzamt anzeigen")?.bis, "2027-05-03");
  // Neue GmbH: ein Monat ab dem Notartermin 15.03.2027 (§ 137 Abs. 2 AO), auf beiden Wegen
  assert.deepEqual([anmeldung(beispiel()), anmeldung(beispiel(), 1)], ["2027-04-15", "2027-04-15"]);
  const sach = (vertragAm: string) => schlicht(100_000, 170_000, (d) => { tage("2026-12-31", vertragAm, "2027-04-01")(d); delete d.einbringung.alteAnteile; Object.assign(d.einbringung, { weg: "sachgruendung", neueAnteile: "25000,00" }); });
  // 26.02. → 26.03.2027 ist Karfreitag, also Dienstag nach Ostern
  assert.deepEqual([anmeldung(sach("2027-03-15")), anmeldung(sach("2027-02-26"))], ["2027-04-15", "2027-03-30"]);
  // Bestehende GmbH oder Tag offen: kein Datum
  assert.equal(anmeldung(schlicht(100_000, 170_000)), null);
  assert.equal(anmeldung(beispiel((d) => { d.einzeln.gruendungAm = null; }), 1), null);
  assert.equal(schritte.find((s) => s.was === "Vertrag beurkunden")?.wer, "Notariat");
  assert.ok(schritte.every((s) => s.wer && s.wann && s.quellen.length > 0));
  assert.ok(!schritte.some((s) => s.was === "Beschäftigte informieren"));
  assert.ok(rechne(beispiel((d) => { d.beschaeftigte = true; })).schritte[0]?.schritte.some((s) => s.was === "Beschäftigte informieren"));
});

test("Einbringung: Sachen erst übergeben, dann beim Handelsregister anmelden", () => {
  const folge = (d: Roh) => (rechne(d).schritte[0]?.schritte ?? []).map((s) => s.was).filter((w) => w === "Betrieb übergeben" || w === "Zum Handelsregister anmelden");
  // § 7 Abs. 3, § 56a GmbHG. Ein Aufgeld muss vor der Anmeldung noch nicht übergeben sein.
  assert.deepEqual(folge(schlicht(100_000, 170_000)), ["Betrieb übergeben", "Zum Handelsregister anmelden"]);
  assert.deepEqual(folge(beispiel()), ["Zum Handelsregister anmelden", "Betrieb übergeben"]);
});

test("Einbringung: Der Antrag nennt die Bilanz für das Jahr des Stichtags", () => {
  const antrag = (d: Roh) => rechne(d).schritte[0]?.schritte.find((s) => s.was.startsWith("Antrag"))?.text ?? "";
  assert.match(antrag(beispiel()), /beim Kalenderjahr die für 2026/);
  assert.match(antrag(beispiel(tage("2027-04-01", "2027-03-15", "2027-04-01"))), /beim Kalenderjahr die für 2027/);
});

test("Einbringung: nächster Schritt mit Tag", () => {
  const am = (heute: string, d = beispiel()) => rechne(d, heute).naechsterSchritt;
  assert.match(am("2027-03-15"), /vor dem Notartermin am 15\.03\.2027/);
  assert.match(am("2027-03-16"), /^Betrieb übergeben, geplant am 01\.04\.2027/);
  assert.match(am("2027-04-02"), /^Antrag auf den Buchwert.* für 2026\. Außerdem: GmbH beim Finanzamt anmelden, letzter Tag 15\.04\.2027/);
  const gestellt = beispiel((d) => { d.einbringung.antragGestellt = "2027-05-10"; });
  assert.match(am("2027-06-01", gestellt), /^Jedes Jahr nachweisen.*letzter Tag 31\.05\.2028/);
  assert.match(am("2028-06-01", gestellt), /^Den Nachweis zum 31\.12\.2027 sofort nachholen, letzter Tag war der 31\.05\.2028/);
  const nurEinzeln = beispiel((d) => Object.assign(d, { einbringung: null, holding: null }));
  assert.match(am("2027-03-01", nurEinzeln), /^GmbH oder UG gründen, Notartermin am 15\.03\.2027/);
  assert.match(am("2027-03-20", nurEinzeln), /vor der Übergabe am 01\.04\.2027/);
});

test("Einbringung: eine Frist vor dem geplanten Termin kommt zuerst", () => {
  const am = (heute: string, d: Roh) => rechne(d, heute).naechsterSchritt;
  const danach = (termin: string) => new RegExp(`^GmbH beim Finanzamt anmelden, letzter Tag 15\\.04\\.2027, falls noch nicht geschehen\\. Danach: ${termin}`);
  // Notartermin 15.03.2027, also Anmeldung beim Finanzamt bis 15.04.2027. „einzeln“ im Beispiel ist nur der Vergleich
  const spaeter = beispiel((d) => { d.einbringung.uebergangAm = "2027-07-01"; });
  assert.match(am("2027-04-01", spaeter), danach("Betrieb übergeben, geplant am 01\\.07\\.2027"));
  assert.match(am("2027-04-15", spaeter), danach("Betrieb übergeben"));
  assert.match(am("2027-04-16", spaeter), /^Betrieb übergeben/);
  const ausgliederung = beispiel((d) => {
    Object.assign(d.einbringung, { weg: "ausgliederung", imHandelsregister: true, anmeldungAm: "2027-06-01", uebergangAm: "2027-07-01" });
    for (const feld of ["imSelbenSchritt", "bareinlage"]) delete d.einbringung[feld];
  });
  assert.match(am("2027-04-01", ausgliederung), danach("Zum Handelsregister anmelden, geplant am 01\\.06\\.2027"));
  const einzeln = beispiel((d) => { Object.assign(d, { einbringung: null, holding: null }); d.einzeln.am = "2027-07-01"; });
  assert.match(am("2027-04-01", einzeln), danach("Bewertung und Verträge mit der GmbH, vor der Übergabe am 01\\.07\\.2027"));
  einzeln.einzeln.uebertragungen = [];
  assert.match(am("2027-04-01", einzeln), danach("Start der GmbH am 01\\.07\\.2027"));
});

test("Einbringung: nur die passenden Quellen", () => {
  const titel = (d: Roh) => rechne(d).quellen.map((q) => q.titel).join("\n");
  assert.doesNotMatch(titel(beispiel()), /UmwG|613a|§ 56/);
  assert.match(titel(schlicht(100_000, 170_000, (d) => { d.beschaeftigte = true; })), /§ 56a GmbHG[\s\S]*613a/);
  assert.doesNotMatch(titel(beispiel((d) => { Object.assign(d, { einbringung: null, holding: null }); })), /UmwStG|Umwandlungssteuererlass/);
});

test("Einbringung: fehlender Nachweis warnt mit dem Betrag des Jahres", () => {
  const d = schlicht(100_000, 170_000, (x) => {
    tage("2025-03-01", "2025-03-01", "2025-03-01")(x);
    Object.assign(x.einbringung, { antragGestellt: "2026-01-10", schlussbilanzAbgegeben: "2026-01-10" });
  });
  // Erster Nachweis fehlt: verkauft am 02.03.2025, also alle sieben Siebtel
  assert.match(rechne(d).hinweise[0] ?? "", /^ACHTUNG: Der Nachweis zum 01\.03\.2026 fehlt .* am 02\.03\.2025 als verkauft, und der Einbringungsgewinn I ist 70\.000,00 €/);
  // Umwandlungssteuererlass Rn. 22.28: der erste ist da, der zweite fehlt. Verkauft am 02.03. des zweiten Jahres, sechs Siebtel
  d.einbringung.nachweise = [{ stichtag: "2026-03-01", eingegangen: "2026-04-02" }];
  assert.match(rechne(d, "2027-06-01").hinweise[0] ?? "", /^ACHTUNG: Der Nachweis zum 01\.03\.2027 fehlt .*Frist war der 31\.05\.2027.* am 02\.03\.2026 als verkauft, und der Einbringungsgewinn I ist 60\.000,00 €/);
  assert.ok(!rechne(d, "2027-05-31").hinweise.some((h) => h.startsWith("ACHTUNG")));
});

test("Einbringung: Freibetrag an den Grenzen", () => {
  const frei = (gewinn: number, geburtstag = "1960-01-01", rest: Roh = {}) => einbringung(schlicht(100_000, 100_000 + gewinn, (d) => {
    d.steuer = { einkommen: "30000,00", zusammen: false, geburtstag, dauerndBerufsunfaehig: false, freibetragGenutzt: false, ermaessigterSatzGenutzt: false, ...rest };
  })).voll;
  assert.deepEqual([40_000, 136_000, 136_001, 180_999, 181_000].map((g) => frei(g)?.freibetragCent), [4_000_000, 4_500_000, 4_499_900, 100, 0]);
  assert.equal(frei(50_000, "1960-01-01", { freibetragGenutzt: true })?.freibetragCent, 0);
  // Stichtag 31.12.2026: an diesem Tag 55, erst beim Übergang 55, erst danach 55
  assert.equal(frei(50_000, "1971-12-31")?.freibetragCent, 4_500_000);
  assert.match(frei(50_000, "1972-02-01")?.freibetragGrund ?? "", /^Offen/);
  assert.match(frei(50_000, "1972-06-01")?.freibetragGrund ?? "", /^Erst ab 55/);
  assert.equal(frei(50_000, "1990-06-01", { dauerndBerufsunfaehig: true })?.freibetragCent, 4_500_000);
  assert.deepEqual(frei(200_000, "1990-06-01")?.varianten.map((v) => v.satz), ["fuenftelregelung"]);
});

test("Einbringung: Mindestsatz von 14 % beim ermäßigten Satz", () => {
  // 10.000 + 55.000 - 45.000 = 20.000 → 1.570,27, abgerundet: 1.570. 56 % des Satzes wären 4,4 %. 14 % von 10.000 = 1.400
  const { voll } = einbringung(schlicht(100_000, 155_000, (d) => {
    d.steuer = { einkommen: "10000,00", zusammen: false, geburtstag: "1960-01-01", dauerndBerufsunfaehig: false, freibetragGenutzt: false, ermaessigterSatzGenutzt: false };
  }));
  assert.equal(voll?.varianten.find((v) => v.satz === "ermaessigt")?.steuer.gesamtCent, 140_000);
});

test("Einbringung: Stichtag 2027 mit weitergeltendem Tarif", () => {
  const d = beispiel(tage("2027-04-01", "2027-03-15", "2027-04-01"));
  assert.equal(einbringung(d).buchwert.steuer?.gesamtCent, 181_100);
  assert.ok(rechne(d).hinweise.some((h) => /Steuertarif von 2026 gilt auch für 2027/.test(h)));
});

test("Einbringung: fehlende Werte bleiben offen", () => {
  const e = rechne(beispiel((d) => { d.einbringung.wertBetrieb = null; d.dinge[4].wert = null; d.dinge[1].wert = null; d.einzeln.einkommen = null; }));
  assert.deepEqual([e.einbringung?.voll, e.einbringung?.reservenCent, e.einbringung?.buchwert.sofortCent, e.einbringung?.buchwert.steuer], [null, null, null, null]);
  assert.ok(e.einbringung?.jahre.every((j) => j.gewinnCent === null && j.steuer === null));
  assert.deepEqual([e.einzeln?.gewinnCent, e.einzeln?.steuer], [null, null]);
  assert.match(e.offeneAngaben.join("\n"), /„wertBetrieb“ fehlt[\s\S]*Lastenrad[\s\S]*Einkommen 2027/);
  const voll = einbringung(beispiel((d) => { d.dinge[4].wert = null; })).voll;
  assert.deepEqual([voll?.gewinnCent, voll?.nachFreibetragCent, voll?.varianten], [null, null, []]);
  // Nach Kunden und nach selbst Geschaffenem wird getrennt gefragt
  const fragen = (d: Roh) => rechne(d).offeneAngaben.join("\n");
  assert.match(fragen(schlicht(100_000, 170_000)), /fehlen Kunden und Ruf[\s\S]*fehlt selbst Geschaffenes/);
  const ohne = (art: string) => fragen(beispiel((d) => { d.einzeln = null; d.dinge = d.dinge.filter((x: Roh) => x.art !== art); }));
  assert.match(ohne("kunden"), /fehlen Kunden/);
  assert.doesNotMatch(ohne("kunden"), /selbst Geschaffenes/);
  assert.match(ohne("selbst-geschaffen"), /fehlt selbst Geschaffenes/);
  assert.doesNotMatch(ohne("selbst-geschaffen"), /fehlen Kunden/);
});

test("Einbringung: was den Buchwert ausschließt, bricht ab", () => {
  const ohneAufgeld = (d: Roh) => { for (const feld of ["imSelbenSchritt", "neueGmbh", "bareinlage"]) delete d.einbringung[feld]; };
  const ab = (muster: RegExp, aendere: (d: Roh) => void) => bricht(() => rechne(beispiel(aendere)), muster);
  ab(/Domain“ ist wesentlich und soll bei dir bleiben/, (d) => d.einbringung.bleibt.push({ name: "Domain" }));
  ab(/§ 5a Abs\. 2 und 5 GmbHG[\s\S]*"weg": "sachkapitalerhoehung"/, (d) => { d.rechtsform = "ug"; });
  ab(/mindestens 25\.000,00 € Stammkapital/, (d) => { Object.assign(d.einbringung, { neueAnteile: "24999,99" }); });
  ab(/So wenig hat nur eine UG/, (d) => { Object.assign(d.einbringung, { neueGmbh: false, alteAnteile: "1000,00", neueAnteile: "23999,99" }); });
  ab(/„bareinlage“ ist kleiner/, (d) => { d.einbringung.bareinlage = "24999,99"; });
  ab(/„gruendungAm“ liegt nach/, (d) => { d.einzeln.gruendungAm = "2027-04-02"; });
  ab(/Rn\. 01\.44/, (d) => { d.einbringung.imSelbenSchritt = false; });
  ab(/Dann gilt der volle Wert/, (d) => { d.einbringung.schlussbilanzAbgegeben = "2027-01-01"; });
  ab(/Untergrenze/, (d) => { d.einbringung.wertBetrieb = "176599,99"; });
  ab(/hat keinen Buchwert/, (d) => { d.dinge[1].buchwert = "1,00"; });
  ab(/mindestens 25\.000,00 € Stammkapital/, (d) => { Object.assign(d.einbringung, { weg: "sachgruendung", neueAnteile: "24999,99" }); ohneAufgeld(d); });
  ab(/§ 9 GmbHG/, (d) => { Object.assign(d.einbringung, { weg: "sachgruendung", neueAnteile: "181600,01" }); ohneAufgeld(d); });
  ab(/ohne Sperrfrist prüft der Befehl/, (d) => { d.einbringung = null; });
  for (const [frage, text] of Object.entries(EINBRINGUNG_AUSSCHLUESSE)) bricht(() => rechne(beispiel((d) => { d.ausschluss[frage] = true; })), new RegExp(text.slice(0, 20).replace(/[.*+?()]/g, "\\$&")));
});

test("Einbringung: danach in die Holding, in der ersten Sperrfrist und danach", () => {
  const h = (am: string | null) => rechne(beispiel((d) => { d.holding.am = am; }));
  const drin = h("2033-12-31");
  assert.equal(drin.holding?.inErsterSperrfrist, true);
  // Sieben Jahre ab dem Tausch, unabhängig von der ersten Frist
  assert.deepEqual([h("2028-02-01").holding?.sperrfrist?.beginn, h("2028-02-01").holding?.sperrfrist?.ende], ["2028-02-02", "2035-02-01"]);
  assert.match(drin.holding?.regeln.join("\n") ?? "", /§ 22 Abs\. 1 Satz 6 Nr\. 2 UmwStG/);
  assert.match(drin.hilfe.join("\n"), /in der Sperrfrist/);
  const danach = h("2034-01-01");
  assert.equal(danach.holding?.inErsterSperrfrist, false);
  assert.doesNotMatch(danach.hilfe.join("\n"), /in der Sperrfrist/);
  assert.equal(h(null).holding?.sperrfrist, null);
});

test("Einzelne Dinge: Verkauf, unter Wert, überlassen", () => {
  const e = rechne(beispiel()).einzeln;
  // Laptop 8.000 - 6.000. Software unter Wert verkauft: trotzdem 60.000 - 0
  assert.deepEqual(e?.posten.map((p) => [p.gewinnCent, p.verdeckteEinlageCent]), [[200_000, null], [6_000_000, 4_000_000], [0, null]]);
  assert.equal(e?.gewinnCent, 6_200_000);
  // 122.000 → 40.104 - 14.233, Soli 2.205,72
  assert.deepEqual(e?.steuer, { einkommensteuerCent: 2_587_100, soliCent: 220_572, gesamtCent: 2_807_672 });
  assert.match(e?.posten[1]?.text ?? "", /UNTER WERT: 40\.000,00 €/);
  assert.match(e?.warnungen.join("\n") ?? "", /Firmenwert[\s\S]*Betriebsaufspaltung/);
});

test("Einzelne Dinge: ohne Geld, jung und unter Wert, zu teuer, alles", () => {
  const nur = (uebertragungen: Roh[]) => beispiel((d) => { Object.assign(d, { einbringung: null, holding: null }); d.einzeln.uebertragungen = uebertragungen; });
  const ohneGeld = (name: string, inDreiJahren = "nein") => ({ ding: name, weg: "ohne-geld", inDreiJahren });
  const a = rechne(nur([ohneGeld("Domain")])).einzeln?.posten[0];
  assert.deepEqual([a?.gewinnCent, a?.verdeckteEinlageCent], [500_000, 500_000]);
  for (const jung of ["ja", "unklar"]) assert.equal(rechne(nur([ohneGeld("Domain", jung)])).einzeln?.gewinnCent, null);
  bricht(() => rechne(nur([{ ding: "Domain", weg: "verkauf", preis: "5000,01", inDreiJahren: "nein" }])), /verdeckte Gewinnausschüttung/);
  bricht(() => rechne(nur([ohneGeld("Bankkonto")])), /Einzeln übertragen lassen sich hier nur/);
  const alles = rechne(nur(["Laptop und Kamera", "Kursplattform (eigene Software)", "Domain", "Kunden und Ruf"].map((n) => ohneGeld(n)))).einzeln;
  assert.match(alles?.warnungen.join("\n") ?? "", /sondern der ganze Betrieb/);
});

test("Neu anfangen: auch mit UG, ohne Gewinn, mit Warnung bei gleichen Kunden", () => {
  const neu = (gleicheKunden: string) => rechne(beispiel((d) => { Object.assign(d, { rechtsform: "ug", einbringung: null, holding: null }); Object.assign(d.einzeln, { uebertragungen: [], gleicheKunden }); }));
  const e = neu("nein");
  assert.deepEqual([e.einzeln?.neuanfang, e.einzeln?.gewinnCent, e.einzeln?.warnungen], [true, 0, []]);
  assert.match(e.schritte[0]?.weg ?? "", /^Neu anfangen/);
  // Was die GmbH nutzen könnte, wird trotzdem gefragt. Geld, offene Rechnungen und das Lastenrad nicht
  assert.ok(e.offeneAngaben.some((a) => a.startsWith("Nutzt die GmbH es trotzdem: Laptop und Kamera, Kursplattform (eigene Software), Domain?")));
  assert.ok(!rechne(beispiel()).offeneAngaben.some((a) => a.startsWith("Nutzt")));
  assert.match(neu("ja").einzeln?.warnungen.join("\n") ?? "", /Firmenwert/);
});

test("Vorlagen: Antrag vor der Abgabe, Nachweis erst nach dem Übergang", () => {
  const vorher = rechne(beispiel()).schreiben;
  assert.match(vorher?.antrag ?? "", /mit dem Buchwert anzusetzen\. Er beträgt 29\.600,00 €/);
  assert.match(vorher?.antrag ?? "", /mit Ablauf des 31\.12\.2026/);
  assert.equal(vorher?.nachweis, null);
  const spaeter = rechne(beispiel((d) => { d.einbringung.antragGestellt = "2027-05-10"; d.holding = null; }), "2028-02-01").schreiben;
  assert.equal(spaeter?.antrag, null);
  assert.deepEqual([spaeter?.nachweis?.stichtag, spaeter?.nachweis?.spaetestens], ["2027-12-31", "2028-05-31"]);
  // Muss die GmbH mehr ansetzen, gibt es keine Vorlage
  assert.equal(rechne(schlicht(3_000_000, 5_000_000, (d) => { d.einbringung.sonstigeGegenleistung = "1000000,00"; })).schreiben, null);
});
