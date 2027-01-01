import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { type Holdingabschluss, berechneAusschuettung, berechneHolding, bereiteOffenlegungVor, leseHolding, umfang } from "../src/index.ts";
import { erstelleEBilanz } from "../src/holding/ebilanz.ts";
import { bricht } from "./hilfe.ts";

// Jeder Erwartungswert ist von Hand gerechnet, der Rechenweg steht im Kommentar. Alle Namen und Zahlen sind erfunden.

type Datei = any;
const json = (name: string): Datei => JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../beispiel", name), "utf8"));
const saldo = (a: Holdingabschluss, konto: string): number => a.saldenliste.find((s) => s.konto === konto)?.saldoCent ?? 0;

/** Ada 15.000 €, Ben und Cleo je 5.000 € von 25.000 € Stammkapital */
function datei(aendern: (d: Datei) => void = () => {}): Datei {
  const d = json("holding-gesellschafter-2026.json");
  aendern(d);
  return d;
}
const rechne = (aendern?: (d: Datei) => void): Holdingabschluss => berechneHolding(leseHolding(JSON.stringify(datei(aendern))));
const vorgang = (d: Datei, art: string, nr = 0): Datei => d.vorgaenge.filter((v: Datei) => v.art === art)[nr];

test("Drei Gesellschafter: Beispiel von Hand gerechnet", () => {
  const a = rechne();
  // Dividende 20.000 − Beratung 500 − Konto 120 − Abschluss 1.500 − Zinsen 1.000 + Abrundung der Kapitalertragsteuer 0,74
  assert.equal(a.jahresergebnisCent, 16_880_74);
  // 16.880,74 − 20.000 + 5 % davon 1.000. Bei 30 % Beteiligung gilt das auch für die Gewerbesteuer.
  assert.equal(a.koerperschaftsteuer.zuVersteuerndesEinkommen, -2_119_26);
  assert.equal(a.koerperschaftsteuer.erstattungKoerperschaftsteuer, 5_000_00);
  assert.equal(a.koerperschaftsteuer.erstattungSolidaritaetszuschlag, 275_00);
  assert.equal(a.gewerbesteuer.verlustvortragJahresende, 2_119_26);
  // Beteiligung 50.000 + Forderung 5.275 + Bank 66.605,74
  assert.equal(a.bilanz.summeCent, 121_880_74);
  // 30.000 + 3.600 + 1.200 + 1.200. Die 12.500 kommen ganz aus dem Gewinn: 30.000 + 35.000 − 30.000 = 35.000 wären möglich.
  assert.equal(a.steuerlichesEinlagekontoCent, 36_000_00);
  assert.equal(a.bilanz.davonVerbindlichkeitenGegenueberGesellschafterCent, 20_000_00);
  // Ben hält 20 %: eigenes Konto für die E-Bilanz
  assert.deepEqual([saldo(a, "4300"), saldo(a, "4305"), saldo(a, "2400")], [0, 1_000_00, 0]);
  assert.ok(a.hinweise.some((h) => h.includes("jeder Euro Anteil ist eine Stimme")));
});

test("Ausschüttung: Die Steuer kommt unverändert aus dem Befehl „ausschuettung“", () => {
  const x = json("ausschuettung-2026.json");
  const person = (name: string, anteil: string, kirche: string) => ({ name, anschrift: "Musterweg 1, 12345 Musterstadt", anteil, art: "privat", kirchensteuer: kirche, kirchenabfrage: "abgefragt", ...(kirche === "keine" ? {} : { religionsgemeinschaft: "Evangelische Kirche (Beispiel)" }) });
  Object.assign(x, {
    firma: "Muster Fjordblick Beteiligungen GmbH", sitz: "Musterstadt",
    abschluss: { ...x.abschluss, festgestelltAm: "2026-05-04", jahresergebnis: "35000,00", vortrag: "0,00" },
    vorjahresende: { eigenkapital: "90000,00", nichtEingefordert: "0,00", einlagekonto: "30000,00" },
    gesellschafter: [person("Ada Beispiel", "15000,00", "9"), person("Ben Muster", "5000,00", "keine"), person("Cleo Probe", "5000,00", "keine")],
  });
  Object.assign(x.beschluss, { betrag: "12500,00", ort: "Musterstadt" });
  const { fuerAbschluss: f } = berechneAusschuettung(JSON.stringify(x), "2027-01-01");
  // Ada: 7.500 / 4,09 = 1.833,741, Soli 100,855, Kirchensteuer 9 % = 165,037. Ben und Cleo je 2.500: 625 und 34,375
  // Summe 3.083,74, Soli 100,85 + 2 × 34,37 = 169,59. Zu zahlen: 3.083 + 169,59 + 165,04
  assert.deepEqual([f.kapitalertragsteuer, f.solidaritaetszuschlag, f.kirchensteuer, f.steuerGezahlt], ["3083,74", "169,59", "165,04", "3417,63"]);
  const v = vorgang(datei(), "ausschuettung");
  assert.deepEqual([v.betrag, v.kapitalertragsteuer, v.solidaritaetszuschlag, v.kirchensteuer, vorgang(datei(), "steuerzahlung").betrag], [f.betrag, f.kapitalertragsteuer, f.solidaritaetszuschlag, f.kirchensteuer, f.steuerGezahlt]);
});

test("Anteile am Stammkapital lauten auf volle Euro (§ 5 Abs. 2 GmbHG)", () => {
  const anteile = (ada: string, ben: string) => () => rechne((d) => { d.gesellschaft.gesellschafter[0].anteil = ada; d.gesellschaft.gesellschafter[1].anteil = ben; });
  bricht(anteile("14999,50", "5000,50"), /auf volle Euro lauten/);
  bricht(anteile("14999,99", "5000,01"), /auf volle Euro lauten/);
});

test("Nicht abgeführte Steuer: Kirchensteuer wird nur genannt, wenn sie einbehalten ist", () => {
  const offen = (aendern: (d: Datei) => void) => rechne((d) => { aendern(d); }).hinweise.find((h) => h.includes("noch nicht abgeführt")) ?? "";
  assert.match(offen((d) => { vorgang(d, "steuerzahlung").betrag = "3317,63"; d.jahresende.bank = "66705,74"; }), /^100,74 € .* mit Soli und Kirchensteuer sind/);
  // Ohne Kirchensteuer: 12.500 × 25 % = 3.125, davon 5,5 % = 171,87. Einbehalten 3.296,87, gezahlt 3.196,87, offen 100
  assert.match(offen((d) => {
    d.gesellschaft.kirchensteuer = false;
    Object.assign(vorgang(d, "ausschuettung"), { kapitalertragsteuer: "3125,00", solidaritaetszuschlag: "171,87", kirchensteuer: "0,00" });
    vorgang(d, "steuerzahlung").betrag = "3196,87";
    // 66.605,74 − 121,50 mehr ausgezahlt (3.418,37 − 3.296,87) + 220,76 weniger gezahlt (3.417,63 − 3.196,87)
    d.jahresende.bank = "66705,00";
  }), /^100,00 € .* mit Soli sind/);
});

test("Ausschüttung: andere Verteilung, falsche oder fehlende Steuer brechen ab", () => {
  const aus = (rest: Datei) => () => rechne((d) => { Object.assign(vorgang(d, "ausschuettung"), rest); });
  bricht(aus({ nachAnteilen: false }), /nicht nach den Anteilen/);
  bricht(aus({ nachAnteilen: undefined }), /„nachAnteilen“ fehlt/);
  bricht(aus({ kirchensteuer: undefined }), /pnpm steuern ausschuettung/);
  // 25 % von 12.500 wären 3.125, dann aber ohne Kirchensteuer
  bricht(aus({ kapitalertragsteuer: "3125,00", solidaritaetszuschlag: "171,87" }), /Die Steuer passt nicht zu 12\.500,00 €/);
  bricht(() => rechne((d) => { d.gesellschaft.kirchensteuer = false; }), /gesellschaft\.kirchensteuer ist false/);
  // Zu viel gezahlt: höchstens 20 Cent über den einbehaltenen 3.418,37
  const zahlung = (betrag: string, bank: string) => () => rechne((d) => { vorgang(d, "steuerzahlung").betrag = betrag; d.jahresende.bank = bank; });
  assert.equal(saldo(zahlung("3418,57", "66604,80")(), "2400"), 0);
  bricht(zahlung("3418,58", "66604,79"), /Einbehalten sind nur 3\.418,37/);
  // 100 € zu wenig gezahlt: bleibt als Schuld stehen
  assert.equal(saldo(zahlung("3317,63", "66705,74")(), "2400"), -100_74);
});

test("Ein Gesellschafter mit Kirchensteuer: mit den Beträgen aus „ausschuettung“", () => {
  const allein = (steuer: Datei) => rechne((d) => {
    Object.assign(d.gesellschaft, { gesellschafter: "Ada Beispiel" });
    d.ausschluss.mehrereGesellschafter = false;
    for (const x of [...d.darlehen, ...d.vorgaenge]) for (const feld of ["gesellschafter", "ueber25Prozent", "nachAnteilen"]) delete x[feld];
    // 12.500 / 4,09 = 3.056,235, Soli 168,092, Kirchensteuer 275,061. Zu zahlen 3.056 + 168,09 + 275,06
    Object.assign(vorgang(d, "ausschuettung"), { kapitalertragsteuer: "3056,23", solidaritaetszuschlag: "168,09", kirchensteuer: "275,06" }, steuer);
    vorgang(d, "steuerzahlung").betrag = "3499,15";
    // 66.605,74 + 0,74 − 0,23: nur die Abrundung bleibt auf der Bank
    d.jahresende.bank = "66605,23";
  });
  const a = allein({});
  assert.equal(a.jahresergebnisCent, 16_880_23);
  // Dem einzigen Gesellschafter gehören mehr als 25 %
  assert.equal(saldo(a, "4300"), 1_000_00);
  bricht(() => allein({ kirchensteuer: undefined }), /Kirchensteuer fehlen/);
});

test("Anteile: Summe, Namen, Art und die Frage nach mehreren Gesellschaftern müssen passen", () => {
  const g = (aendern: (liste: Datei[], d: Datei) => void) => () => rechne((d) => { aendern(d.gesellschaft.gesellschafter, d); });
  bricht(g((l) => { l[0].anteil = "15001,00"; }), /zusammen 25\.001,00 €, das Stammkapital beträgt 25\.000,00 €/);
  bricht(g((l) => { l[2].name = "Ben Muster"; }), /mehrfach bei den Gesellschaftern/);
  bricht(g((l) => { l[2].art = "gesellschaft"; }), /Nur Privatpersonen/);
  bricht(g((l) => { l.length = 1; }), /mindestens zwei Personen/);
  bricht(g((_, d) => { d.ausschluss.mehrereGesellschafter = false; }), /unter „gesellschafter“ stehen aber mehrere/);
  bricht(g((_, d) => { delete d.ausschluss.mehrereGesellschafter; }), /„mehrereGesellschafter“ fehlt/);
  bricht(g((_, d) => { d.gesellschaft.gesellschafter = "Ada Beispiel"; }), /braucht „gesellschafter“ eine Liste/);
});

test("Zuzahlung: nur nach Anteilen, auf einen Cent genau (§ 7 Abs. 8 ErbStG)", () => {
  const einlage = (ada: string, bank: string) => () => rechne((d) => { vorgang(d, "einlage").betrag = ada; d.jahresende.bank = bank; });
  // 6.000,01 × 60 % = 3.600,006 → 3.600,01
  assert.equal(einlage("3600,01", "66605,75")().steuerlichesEinlagekontoCent, 36_000_01);
  // 6.100 × 60 % = 3.660, gezahlt 3.700
  bricht(einlage("3700,00", "66705,74"), /Ada Beispiel hat in diesem Jahr 3\.700,00 €.*wären es 3\.660,00 €/);
  bricht(() => rechne((d) => { delete vorgang(d, "einlage").gesellschafter; }), /gesellschafter/);
  bricht(() => rechne((d) => { vorgang(d, "einlage").gesellschafter = "Dana Fremd"; }), /„Dana Fremd“ steht nicht bei den Gesellschaftern/);
});

test("Darlehen: Zinsen an kleine Gesellschafter zählen für die Gewerbesteuer genauso", () => {
  const a = rechne((d) => {
    d.vorgaenge = [{ art: "zinszahlung", datum: "2026-12-31", text: "Zinsen", darlehen: "Darlehen von Ben Muster", betrag: "500000,00" }];
    d.vorjahr.salden["2300"] = "10000000,00";
    d.vorjahr.salden["1500"] = "10040000,00";
    d.vorjahr.salden["2030"] = "1035000,00";
    d.vorjahr.salden["1010"] = "1050000,00";
    d.jahresende = { bank: "9540000,00", rueckstellungAbschluss: "0,00", wertminderungen: [] };
  });
  // 10.000.000 × 5 % = 500.000. (500.000 − 200.000) / 4
  assert.equal(saldo(a, "4305"), 500_000_00);
  assert.equal(a.gewerbesteuer.hinzurechnungFinanzierung, 75_000_00);

  bricht(() => rechne((d) => { delete d.darlehen[0].gesellschafter; }), /gesellschafter/);
  bricht(() => rechne((d) => { delete d.darlehen[0].ueber25Prozent; }), /„ueber25Prozent“ fehlt/);
  // Nahestehende Personen dürfen auch mit kleinem Anteil true eintragen
  assert.equal(saldo(rechne((d) => { d.darlehen[0].ueber25Prozent = true; }), "4300"), 1_000_00);
  bricht(() => rechne((d) => { d.darlehen[0].gesellschafter = "Ada Beispiel"; }), /hält mehr als 25 %/);
  // Genau 25 %: 6.250 von 25.000 sind nicht mehr als 25 %
  const genau = (ben: string, cleo: string) => () => rechne((d) => {
    d.gesellschaft.gesellschafter[1].anteil = ben;
    d.gesellschaft.gesellschafter[2].anteil = cleo;
    d.vorgaenge = d.vorgaenge.filter((v: Datei) => v.art !== "einlage");
    d.jahresende.bank = "60605,74";
  });
  assert.equal(saldo(genau("6250,00", "3750,00")(), "4305"), 1_000_00);
  bricht(genau("6251,00", "3749,00"), /hält mehr als 25 %/);

  const zinslos = rechne((d) => {
    Object.assign(d.darlehen[0], { zinssatz: "0", ueber25Prozent: undefined });
    d.vorgaenge = d.vorgaenge.filter((v: Datei) => v.art !== "zinszahlung");
    d.jahresende.bank = "67605,74";
  });
  assert.ok(zinslos.hinweise.some((h) => h.startsWith("Offen: Zinsloses Darlehen „Darlehen von Ben Muster“ von Ben Muster")));
});

test("E-Bilanz: Zinsen an Gesellschafter mit höchstens 25 % stehen im eigenen Feld", () => {
  const h = leseHolding(JSON.stringify(datei((d) => { d.ebilanz = { ...json("holding-2026.json").ebilanz, fruehereAbschreibungen: [] }; })));
  const xml = erstelleEBilanz(h, berechneHolding(h), "2027-06-01");
  assert.match(xml, /PartnersLoans\.other[^>]*>1000\.00</);
  assert.doesNotMatch(xml, /PartnersLoans\.participationOver25pt[^>]*>1000\.00</);
});

test("Gründung zu zweit: Jeder zahlt seinen Teil, vor der Anmeldung mindestens ein Viertel (§ 7 Abs. 2 GmbHG)", () => {
  const gruende = (einzahlungen: [string, string, string][], rechtsform = "gmbh", stammkapital = "25000,00", anders: Datei = {}, bank = stammkapital) => () => {
    const d = json("holding-gruendung-2026.json");
    const hundertstel = Number.parseInt(stammkapital, 10) / 100;
    Object.assign(d.gesellschaft, { rechtsform, gesellschafter: [{ name: "Ada Beispiel", anteil: `${hundertstel * 60},00`, art: "privat" }, { name: "Ben Muster", anteil: `${hundertstel * 40},00`, art: "privat" }] });
    d.ausschluss.mehrereGesellschafter = true;
    Object.assign(d.gruendung, { stammkapital, aufgeld: "0,00", sofortFaellig: stammkapital, einzahlungen: einzahlungen.map(([datum, betrag, gesellschafter]) => ({ datum, betrag, gesellschafter })), ...anders });
    d.beteiligungen = [];
    d.vorgaenge = [];
    d.jahresende = { bank, rueckstellungAbschluss: "0,00", wertminderungen: [] };
    return berechneHolding(leseHolding(JSON.stringify(d)));
  };
  // Eintragung am 07.09.2026. Ben schuldet 10.000, ein Viertel sind 2.500. Zusammen sind es 12.500, die Hälfte des Mindestkapitals.
  assert.equal(gruende([["2026-08-10", "10000,00", "Ada Beispiel"], ["2026-08-10", "2500,00", "Ben Muster"], ["2026-10-01", "5000,00", "Ada Beispiel"], ["2026-10-01", "7500,00", "Ben Muster"]])().bilanz.summeCent, 25_000_00);
  bricht(gruende([["2026-08-10", "15000,00", "Ada Beispiel"], ["2026-08-10", "2499,99", "Ben Muster"], ["2026-10-01", "7500,01", "Ben Muster"]]), /muss Ben Muster mindestens 2\.500,00 € eingezahlt haben \(§ 7 Abs\. 2 GmbHG\)/);
  bricht(gruende([["2026-08-10", "16000,00", "Ada Beispiel"], ["2026-08-10", "9000,00", "Ben Muster"]]), /Ada Beispiel hat 16\.000,00 € eingezahlt.*wären es 15\.000,00 €/);
  bricht(gruende([["2026-08-10", "15000,00", "Ada Beispiel"], ["2026-08-10", "10000,00", "Dana Fremd"]]), /Dieser Name steht nicht bei den Gesellschaftern/);
  // UG: das ganze Stammkapital vor der Anmeldung
  assert.equal(gruende([["2026-09-07", "600,00", "Ada Beispiel"], ["2026-09-07", "400,00", "Ben Muster"]], "ug", "1000,00")().bilanz.summeCent, 1_000_00);
  bricht(gruende([["2026-09-07", "600,00", "Ada Beispiel"], ["2026-09-08", "400,00", "Ben Muster"]], "ug", "1000,00"), /muss Ben Muster mindestens 400,00 € eingezahlt haben \(§ 5a Abs\. 2 GmbHG\)/);
  // Halb eingezahlt: Von 12.500 kommen 60 % = 7.500 von Ada und 40 % = 5.000 von Ben. Der Rest ist nicht eingefordert.
  const halb = { sofortFaellig: "12500,00", eingefordert: "12500,00" };
  const a = gruende([["2026-08-10", "7500,00", "Ada Beispiel"], ["2026-08-10", "5000,00", "Ben Muster"]], "gmbh", "25000,00", halb, "12500,00")();
  assert.deepEqual([a.bilanz.summeCent, a.bilanz.gezeichnetesKapitalCent, a.bilanz.nichtEingefordertCent], [12_500_00, 25_000_00, 12_500_00]);
  assert.ok(!a.hinweise.some((h) => h.includes("prüft nur die Summe der Einzahlungen")), "Hier ist jeder Anteil einzeln geprüft");
  bricht(gruende([["2026-08-10", "10000,00", "Ada Beispiel"], ["2026-08-10", "2500,00", "Ben Muster"]], "gmbh", "25000,00", halb, "12500,00"), /Ada Beispiel hat 10\.000,00 € eingezahlt.*wären es 7\.500,00 €/);
  // Eintragung erst 2027: Was danach gezahlt wird, steht noch nicht in der Datei. Alles eingeforderte Geld ist eine Forderung.
  assert.equal(gruende([], "gmbh", "25000,00", { ...halb, eintragung: "2027-01-11", geschaeftsbeginn: null }, "0,00")().bilanz.summeCent, 12_500_00);
});

test("Offenlegung: Beschluss und Kredite passen zu allen Gesellschaftern", () => {
  const offenlegen = (aendern: (d: Datei, h: Datei) => void = () => {}) => {
    const d = json("offenlegung-holding-2026.json");
    const h = datei();
    const null2 = { jahr: "0,00", vorjahr: "0,00" };
    Object.assign(d, { firma: h.gesellschaft.name, sitz: h.gesellschaft.sitz, geschaeftsfuehrung: ["Ada Beispiel"], forderungenUeberEinJahr: null2, schuldenUeberEinJahr: null2, forderungenGegenGesellschafter: null2, schuldenGegenueberGesellschaftern: { jahr: "20000,00", vorjahr: "20000,00" }, kredite: [] });
    Object.assign(d.anhang, { schuldenUeberFuenfJahre: "0,00", gesicherteSchulden: [] });
    Object.assign(d.beschluss, { ausschuettung: "0,00", gesellschafter: h.gesellschaft.gesellschafter.map((g: Datei) => ({ name: g.name, anteil: g.anteil })), auszahlungAm: undefined });
    aendern(d, h);
    return bereiteOffenlegungVor(JSON.stringify(d), [JSON.stringify(h)], "2027-06-30");
  };
  assert.match(offenlegen().protokoll ?? "", /Ada Beispiel[\s\S]*Ben Muster[\s\S]*Cleo Probe/);
  bricht(() => offenlegen((d) => { d.beschluss.gesellschafter.pop(); }), /„beschluss“ nennt andere Namen oder Anteile/);
  bricht(() => offenlegen((d) => { d.beschluss.gesellschafter[0].anteil = "14000,00"; d.beschluss.gesellschafter[1].anteil = "6000,00"; }), /„beschluss“ nennt andere Namen oder Anteile/);
  // Cleo leiht sich am 31.12.2026 nichts Neues, das Darlehen stammt aus dem Vorjahr: 3.000 zu 6 % = 180 Zinsen, offen
  const kredit = (wer: string) => (d: Datei, h: Datei) => {
    h.darlehen.push({ konto: "1300", name: "Darlehen an Cleo", art: "an-gesellschafter", gesellschafter: "Cleo Probe", zinssatz: "6", zinsmethode: "30/360", zinsenJahresbeginn: "0,00", vorherSchriftlich: true, marktueblich: true });
    h.vorjahr.salden["1300"] = "3000,00";
    h.vorjahr.salden["1500"] = "57000,00";
    h.jahresende.bank = "63605,74";
    d.forderungenGegenGesellschafter = { jahr: "3180,00", vorjahr: "3000,00" };
    d.geschaeftsfuehrung = [wer];
  };
  bricht(() => offenlegen(kredit("Cleo Probe")), /Cleo Probe führt die Geschäfte und schuldet der Gesellschaft 3\.180,00 €/);
  assert.doesNotThrow(() => offenlegen(kredit("Ada Beispiel")));
});

test("Umfang nennt, was mit mehreren Gesellschaftern nicht geht", () => {
  const u = umfang().find((x) => x.titel.startsWith("Jahresabschluss kleine Holding"));
  assert.ok(u?.nichtUnterstuetzt.some((t) => t.startsWith("Mehrere Gesellschafter: eine GmbH")));
  assert.ok(!u?.ausschluesse.some((t) => t.includes("mehr als einen Gesellschafter")));
});
