import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import {
  type Gmbhabschluss, type Holdingabschluss, berechneGmbh, berechneHolding, bereiteOffenlegungVor, erstelleEBilanz, erstelleGmbhEBilanz, leseAbschlussangaben, leseBuchhaltung, leseHolding,
} from "../src/index.ts";
import { bricht, verschoben } from "./hilfe.ts";

// Testdaten werden frei verändert, auch zu ungültigen Dateien.
type Datei = any;
const json = (name: string): Datei => JSON.parse(readFileSync(join(resolve(import.meta.dirname, "../../.."), "beispiel", name), "utf8"));
const posten = (p: { posten: string; betragCent: number }[]) => Object.fromEntries(p.map((x) => [x.posten, x.betragCent]));

interface Gmbh { b: Datei; a: Datei }
function gmbh(aendern: (d: Gmbh) => void = () => {}): Gmbhabschluss {
  const d = { b: json("gmbh-gruendung-2026.json"), a: json("gmbh-gruendung-abschluss-2026.json") };
  aendern(d);
  return berechneGmbh(leseBuchhaltung(JSON.stringify(d.b)).buchhaltung, leseAbschlussangaben(JSON.stringify(d.a)));
}
function holding(aendern: (d: Datei) => void = () => {}): Holdingabschluss {
  const d = json("holding-gruendung-2026.json");
  aendern(d);
  return berechneHolding(leseHolding(JSON.stringify(d)));
}
const buchung = (d: Gmbh, id: string): Datei => d.b.buchungen.find((x: Datei) => x.id === id) ?? assert.fail(id);
/** Andere Kosten ändern den Kontostand, der am Ende stimmen muss. */
const bank = (d: Gmbh, stand: string): void => { d.a.geldkonten[0].jahresende = stand; };

test("GmbH im Gründungsjahr: Beispiel von Hand gerechnet", () => {
  const a = gmbh();
  // Umsatz 25.000 − Notar 1.200 − Register 150 − Miete 500 − Miete 3.500 − Abschluss 1.500 − Laptop 1.800/36 × 9 = 450 → 17.700
  assert.equal(a.ergebnisVorSteuernCent, 1770000);
  // KSt 15 % = 2.655, Soli 5,5 % = 146,02
  assert.equal(a.koerperschaftsteuer.koerperschaftsteuer, 265500);
  assert.equal(a.koerperschaftsteuer.solidaritaetszuschlag, 14602);
  // Gewerbesteuer ab 18.05.: davor Notar 1.200 + Register 150 (Gründung) + Miete Mai 500 + Abschreibung April 50 = 1.900
  assert.equal(a.gewerbesteuer.kostenVorBeginn, 190000);
  // 19.600 × 3,5 % = 686, × 410 % = 2.812,60. Ohne Freibetrag, den haben nur Personen.
  assert.equal(a.gewerbesteuer.messbetrag, 68600);
  assert.equal(a.gewerbesteuer.gewerbesteuer, 281260);
  // 17.700 − 2.655 − 146,02 − 2.812,60
  assert.equal(a.jahresergebnisCent, 1208638);
  // Laptop 1.350 + Forderung 5.950 + Bank 41.650
  assert.equal(a.bilanz.summeCent, 4895000);
  assert.deepEqual(a.gruendung, {
    beginn: "2026-04-10", eintragung: "2026-05-18", gewerbesteuerBeginn: "2026-05-18", gruendungskostenCent: 157800,
    eroeffnungsbilanz: {
      aktiva: [{ posten: "B.II.5", text: "Eingeforderte, noch nicht eingezahlte Einlagen", betragCent: 1250000 }],
      passiva: [{ posten: "A.I", text: "Eingefordertes Kapital", betragCent: 1250000 }],
      summeCent: 1250000, gezeichnetesKapitalCent: 2500000, nichtEingefordertCent: 1250000,
    },
  });
  assert.equal(a.saldenliste.find((s) => s.konto === "1350"), undefined);
});

test("Gründung: Jeder Satz nennt seine Angabe, Einzahlungen auch den Beleg", () => {
  type Abschluss = Gmbhabschluss | Holdingabschluss;
  const einzahlungen = (a: Abschluss) => a.buchungen.filter((s) => s.herkunft.id.startsWith("gruendung.")).map((s) => [s.datum, s.soll, s.haben, s.betragCent, s.herkunft]);
  const angabe = (nr: number, beleg: string | null) => ({ art: "angabe", id: `gruendung.einzahlungen Nr. ${nr}`, text: "Einzahlung der Einlage", beleg });
  const [g, h] = [gmbh(), holding()];
  assert.deepEqual(einzahlungen(g), [["2026-04-20", "1500", "1350", 12_500_00, angabe(1, "belege/auszug-04.pdf")], ["2026-09-01", "1500", "1350", 12_500_00, angabe(2, "belege/auszug-09.pdf")]]);
  assert.deepEqual(einzahlungen(h), [["2026-08-10", "1500", "1350", 50_000_00, angabe(1, "auszug-08.pdf")]]);
  // Notar und Handelsregister führen zur Buchung, bei der Holding zum Vorgang.
  assert.deepEqual(["a01", "a02"].map((id) => g.buchungen.find((s) => s.herkunft.id === id)?.herkunft.art), ["buchung", "buchung"]);
  assert.ok(json("holding-gruendung-2026.json").vorgaenge.every((v: Datei, i: number) => h.buchungen.some((s) => s.herkunft.art === "vorgang" && s.herkunft.id === String(i + 1) && s.herkunft.text === v.text)));
  // Alles andere bildet das Programm oder es steht in der Datei. Kein Satz ist ohne Kennung.
  for (const a of [g, h]) assert.ok(a.buchungen.every((s) => s.herkunft.art === "programm" || s.herkunft.id !== ""));
  // Ohne „beleg“ rechnet das Programm gleich und nennt keinen.
  for (const beleg of [undefined, null]) {
    const ohne = gmbh((d) => { for (const z of d.a.gruendung.einzahlungen) z.beleg = beleg; });
    assert.deepEqual(einzahlungen(ohne).map((z) => z[4]), [angabe(1, null), angabe(2, null)]);
    assert.deepEqual([ohne.ergebnisVorSteuernCent, ohne.saldenliste], [g.ergebnisVorSteuernCent, g.saldenliste]);
  }
  assert.throws(() => gmbh((d) => { d.a.gruendung.einzahlungen[0].beleg = ""; }), /„beleg“ fehlt oder ist leer/);
});

test("UG-Holding im Gründungsjahr: Beispiel von Hand gerechnet", () => {
  const a = holding();
  // Notar 357 + Konto 20 + Register 150 + Konto 40 + Abschluss 400 = 967 Verlust
  assert.equal(a.jahresergebnisCent, -96700);
  assert.equal(a.koerperschaftsteuer.verlustvortragJahresende, 96700);
  // Vor dem 07.09.: Notar 357 + Konto August 20 + Register 150 (Gründung) = 527, also 967 − 527 = 440
  assert.equal(a.gewerbesteuer.kostenVorBeginn, 52700);
  assert.equal(a.gewerbesteuer.verlustvortragJahresende, 44000);
  // Anteile 30.000 + Bank 19.433 = Stammkapital 1.000 + Rücklage 49.000 − 967 + Rückstellung 400
  assert.equal(a.bilanz.summeCent, 4943300);
  assert.equal(a.steuerlichesEinlagekontoCent, 4900000);
  assert.deepEqual(posten(a.gruendung?.eroeffnungsbilanz.passiva ?? []), { "A.I": 100000, "A.II": 4900000 });
  assert.ok(!a.hinweise.some((h) => h.includes("festgestellt ist")));
});

test("Gewerbesteuer beginnt mit der früheren der beiden Zeiten", () => {
  // Tätigkeit schon ab dem Notartermin: nichts liegt davor. 17.700 × 3,5 % = 619,50, abgerundet 619, × 410 % = 2.537,90
  const sofort = gmbh((d) => { d.a.gruendung.geschaeftsbeginn = "2026-04-10"; });
  assert.equal(sofort.gewerbesteuer.kostenVorBeginn, 0);
  assert.equal(sofort.gewerbesteuer.gewerbesteuer, 253790);
  // Beginn am 02.05.: Die Miete vom selben Tag zählt schon, der Laptop hat im April einen Monat davor. 1.200 + 150 + 50
  assert.equal(gmbh((d) => { d.a.gruendung.geschaeftsbeginn = "2026-05-02"; }).gewerbesteuer.kostenVorBeginn, 140000);
  // Einen Tag später liegt die Miete davor
  assert.equal(gmbh((d) => { d.a.gruendung.geschaeftsbeginn = "2026-05-03"; }).gewerbesteuer.kostenVorBeginn, 190000);
  // Eintragung am 20.04., noch keine Tätigkeit: davor nur die Gründungskosten, der Laptop vom selben Monat zählt ganz
  assert.equal(gmbh((d) => { d.a.gruendung.eintragung = "2026-04-20"; d.a.gruendung.geschaeftsbeginn = null; }).gewerbesteuer.kostenVorBeginn, 135000);
});

test("Kosten vor der Gewerbesteuer: GWG, Bewirtung, nicht Abziehbares und Abgrenzung", () => {
  // GWG 300 im April, ganz davor: 1.900 + 300. Bank 41.650 − 357
  assert.equal(gmbh((d) => {
    d.b.buchungen.push({ ...buchung(d, "g01"), id: "g02", text: "Drucker", netto: "300,00", steuer: "57,00", abschreibung: "gwg", nutzungsdauerJahre: undefined });
    d.b.buchungen.find((x: Datei) => x.id === "u01").betrag = "627,00";
    bank(d, "41350,00");
  }).gewerbesteuer.kostenVorBeginn, 220000);
  // Statt Miete 500: Bewirtung 500 ohne Steuer, davon zählen 70 % = 350. 1.400 + 350
  assert.equal(gmbh((d) => { Object.assign(buchung(d, "a03"), { kategorie: "bewirtung", text: "Essen mit einem Kunden" }); }).gewerbesteuer.kostenVorBeginn, 175000);
  // Bußgeld 500: mindert auch die Körperschaftsteuer nicht, nichts hinzuzurechnen
  const bussgeld = gmbh((d) => { Object.assign(buchung(d, "a03"), { kategorie: "nichtAbziehbar", text: "Bußgeld" }); });
  assert.equal(bussgeld.gewerbesteuer.kostenVorBeginn, 140000);
  assert.equal(bussgeld.gewerbesteuer.ertragVorVerlustabzug, 1960000);
  // Versicherung 500 für Mai 2026 bis April 2027: 8/12 = 333,33 im Jahr. Davon 01.05. bis 17.05., 17 von 245 Tagen = 23,13. 1.400 + 23,13
  assert.equal(gmbh((d) => {
    Object.assign(buchung(d, "a03"), { kategorie: "beitraege", text: "Versicherung" });
    d.a.abgrenzungen = [{ buchung: "a03", von: "2026-05-01", bis: "2027-04-30" }];
  }).gewerbesteuer.kostenVorBeginn, 142313);
});

test("Anlage im Gründungsjahr gekauft und wieder abgegangen", () => {
  const laptop = (abgang: Datei, stand: string, eintragung = "2026-09-01") => () => gmbh((d) => {
    Object.assign(buchung(d, "g01"), { netto: "18000,00", steuer: "3420,00", abgang });
    Object.assign(d.a.gruendung, { eintragung, geschaeftsbeginn: null });
    bank(d, stand);
  });
  const verkauf = { art: "verkauf", datum: "2026-10-20", steuerfall: "regel-19", netto: "15000,00", steuer: "2850,00", zahlungsdatum: "2026-10-20" };
  // 18.000/36 × 7 Monate (April bis Oktober) = 3.500, davon April bis August 5/7 = 2.500. Davor auch: 1.350 + Miete 500 + 3.500.
  // Bank 41.650 − 19.278 (Laptop teurer) + 17.850
  const a = laptop(verkauf, "40222,00")();
  assert.equal(a.gewerbesteuer.kostenVorBeginn, 785000);
  // Gewinn 25.000 − 6.850 − 3.500 + (15.000 − 14.500) = 15.150. 23.000 × 3,5 % = 805, × 410 % = 3.300,50
  assert.equal(a.ergebnisVorSteuernCent, 1515000);
  assert.equal(a.gewerbesteuer.gewerbesteuer, 330050);
  // Am Tag des Beginns verkauft geht, einen Tag später beginnen nicht
  assert.equal(laptop(verkauf, "40222,00", "2026-10-20")().gewerbesteuer.kostenVorBeginn, 1350 * 100 + 50000 + 350000 + 300000);
  bricht(laptop(verkauf, "40222,00", "2026-10-21"), /„g01“: Ein Verkauf vor dem 21\.10\.2026.*geschaeftsbeginn/);
  // Im August kaputt: 5 Monate 2.500 und der Rest 15.500, alles davor
  const kaputt = { art: "verschrottung", datum: "2026-08-15" };
  assert.equal(laptop(kaputt, "22372,00")().gewerbesteuer.kostenVorBeginn, 535000 + 1800000);
  // Beginn am 01.08.: April bis Juli 4/5 von 2.500 = 2.000, der Rest fällt danach weg. Die Miete ab Juni liegt weiter davor
  assert.equal(laptop(kaputt, "22372,00", "2026-08-01")().gewerbesteuer.kostenVorBeginn, 535000 + 200000);
  // Kaputt am 15.08., Beginn am 20.08. im selben Monat: Da war sie schon weg, also zählen alle 18.000 davor
  assert.equal(laptop(kaputt, "22372,00", "2026-08-20")().gewerbesteuer.kostenVorBeginn, 535000 + 1800000);
  // Kaputt am Tag des Beginns: nur April bis Juli, der Rest gehört schon dazu
  assert.equal(laptop(kaputt, "22372,00", "2026-08-15")().gewerbesteuer.kostenVorBeginn, 535000 + 200000);
});

test("Hinweis auf Kosten, die nachträglich für die Zeit vor der Gewerbesteuer abgerechnet sind", () => {
  const hinweis = (a: Gmbhabschluss | Holdingabschluss): string | undefined => a.hinweise.find((h) => h.includes("Rechnet eine davon auch Tage davor nach"));
  assert.match(hinweis(gmbh()) ?? "", /zur Zeit danach: „a04“/);
  assert.match(hinweis(holding()) ?? "", /zur Zeit danach: „/);
  // Gründungskosten und Kosten vor dem Beginn stehen nicht dabei
  assert.doesNotMatch(hinweis(gmbh()) ?? "", /„a0[123]“/);
  // Beginn schon am Notartermin: Davor gibt es nichts
  assert.ok(!hinweis(gmbh((d) => { d.a.gruendung.geschaeftsbeginn = "2026-04-10"; })));
});

test("Im Voraus bezahlt: Der Zeitraum teilt die Kosten auch innerhalb des Gründungsjahres", () => {
  const miete = (abgrenzungen: Datei[], rest: Datei = {}, stand = "41650,00") => () => gmbh((d) => {
    Object.assign(buchung(d, "a04"), { leistungsdatum: "2026-05-02", rechnungsdatum: "2026-05-02", zahlungsdatum: "2026-05-02", ...rest });
    d.a.abgrenzungen = abgrenzungen;
    bank(d, stand);
  });
  const juni = { buchung: "a04", von: "2026-06-01", bis: "2026-12-31" };
  // Juni bis Dezember liegt ganz nach dem 18.05.: wie im Beispiel 1.900 und 2.812,60
  const a = miete([juni])();
  assert.equal(a.gewerbesteuer.kostenVorBeginn, 190000);
  assert.equal(a.gewerbesteuer.gewerbesteuer, 281260);
  assert.deepEqual(a.folgejahr.vorjahr.abgegrenzt, []);
  assert.ok(!a.hinweise.some((h) => h.includes("„a04“")));
  // Ohne Zeitraum zählt der Tag der Leistung: 1.900 + 3.500, der Hinweis nennt die Buchung
  const ohne = miete([])();
  assert.equal(ohne.gewerbesteuer.kostenVorBeginn, 540000);
  assert.ok(ohne.hinweise.some((h) => h.startsWith("Ganz zur Zeit vor dem 18.05.2026 zählen: „a03“ (500,00 €), „a04“ (3.500,00 €)")), ohne.hinweise.join("\n"));
  // Mai bis Dezember: 17 von 245 Tagen = 242,86
  assert.equal(miete([{ ...juni, von: "2026-05-01" }])().gewerbesteuer.kostenVorBeginn, 214286);
  // Am Jahresende offen: geht, weil nichts ins nächste Jahr reicht
  assert.equal(miete([juni], { zahlungsdatum: null }, "45150,00")().gewerbesteuer.kostenVorBeginn, 190000);
  bricht(miete([{ ...juni, von: "2026-04-09" }]), /Der Zeitraum beginnt vor dem Notartermin/);
  bricht(miete([{ ...juni, buchung: "e01" }]), /„e01“ ist eine Einnahme.*nichts zu verteilen/);
  bricht(miete([juni], { leistungsdatum: "2027-01-02" }), /der Tag der Leistung liegt aber später/);
});

test("Holding: Zeitraum innerhalb des Gründungsjahres", () => {
  // Konto 20 für September: 6 von 30 Tagen vor dem 07.09. = 4. 527 − 20 + 4
  const a = holding((d) => { d.vorgaenge.find((v: Datei) => v.betrag === "20,00").zeitraum = { von: "2026-09-01", bis: "2026-09-30" }; });
  assert.equal(a.gewerbesteuer.kostenVorBeginn, 51100);
  assert.ok(!a.hinweise.some((h) => h.startsWith("Ganz zur Zeit")));
  assert.ok(holding().hinweise.some((h) => h.startsWith("Ganz zur Zeit vor dem 07.09.2026")));
});

test("GmbH: Mindesteinzahlung vor der Eintragung", () => {
  const ein = (vorher: string, nachher: string, stammkapital = "25000,00", stand = "41650,00") => () => gmbh((d) => {
    Object.assign(d.a.gruendung, { stammkapital, einzahlungen: [{ datum: "2026-05-18", betrag: vorher }, { datum: "2026-09-01", betrag: nachher }] });
    bank(d, stand);
  });
  assert.equal(ein("12500,00", "12500,00")().bilanz.summeCent, 4895000);
  bricht(ein("12499,99", "12500,01"), /mindestens 12\.500,00.*§ 7 Abs\. 2 GmbHG/);
  // Ein Viertel von 60.000 ist mehr als 12.500
  assert.equal(ein("15000,00", "45000,00", "60000,00", "76650,00")().bilanz.summeCent, 8395000);
  bricht(ein("14999,99", "45000,01", "60000,00", "76650,00"), /mindestens 15\.000,00/);
});

test("Eintragung erst im nächsten Jahr: keine Gewerbesteuer, kein Verlustvortrag dafür", () => {
  const ohneEinnahmen = (d: Gmbh): void => {
    d.b.buchungen = d.b.buchungen.filter((x: Datei) => x.art !== "einnahme");
    Object.assign(d.a.gruendung, { eintragung: "2027-01-12", geschaeftsbeginn: null });
    bank(d, "17850,00");
  };
  // 41.650 − 23.800. Verlust 17.700 − 25.000 = −7.300
  const a = gmbh(ohneEinnahmen);
  assert.equal(a.koerperschaftsteuer.verlustvortragJahresende, 730000);
  assert.equal(a.gewerbesteuer.ertragVorVerlustabzug, 0);
  assert.equal(a.gewerbesteuer.verlustvortragJahresende, 0);
  // Am 31.12. eingetragen: ein Tag Gewerbesteuer. Davor: 1.200 + 150 + 500 + 3.500 + Laptop 8 Monate 400 = 5.750, Rest −1.550 (Dezember 50, Abschluss 1.500)
  assert.equal(gmbh((d) => { ohneEinnahmen(d); d.a.gruendung.eintragung = "2026-12-31"; }).gewerbesteuer.verlustvortragJahresende, 155000);
});

test("Das zweite Jahr schließt an", () => {
  const erstes = gmbh();
  const zweites = berechneGmbh(
    leseBuchhaltung(JSON.stringify({
      format: "steuern-buchungen/1", jahr: 2027, firma: { ...json("gmbh-gruendung-2026.json").firma, voranmeldung: "monat" },
      buchungen: [
        { ...json("gmbh-gruendung-2026.json").buchungen.find((x: Datei) => x.id === "g01") },
        { ...json("gmbh-gruendung-2026.json").buchungen.find((x: Datei) => x.id === "e02"), zahlungsdatum: "2027-01-10" },
        { id: "u1", art: "umsatzsteuer", text: "Umsatzsteuer 4. Quartal 2026", richtung: "gezahlt", betrag: "4750,00", zahlungsdatum: "2027-01-11", fuer: "2026-Q4" },
      ],
    })).buchhaltung,
    leseAbschlussangaben(JSON.stringify({
      ...json("gmbh-gruendung-abschluss-2026.json"), jahr: 2027, gruendung: undefined, vorjahr: { ...erstes.folgejahr.vorjahr, steuernErledigt: false },
      // 41.650 + 5.950 − 4.750
      geldkonten: [{ name: "Geschäftskonto", jahresende: "42850,00" }],
      rueckstellungen: [{ name: "Jahresabschluss", art: "uebrige", vorjahr: "1500,00", verbraucht: "0,00", aufgeloest: "0,00", jahresende: "1500,00" }],
    })),
  );
  // Nur ein volles Jahr Abschreibung: 1.800 / 3
  assert.equal(zweites.jahresergebnisCent, -60000);
  assert.equal(zweites.gruendung, null);
  assert.equal(zweites.gewerbesteuer.kostenVorBeginn, 0);

  const ug = holding();
  const danach = json("holding-gruendung-2026.json");
  Object.assign(danach, { jahr: 2027, gruendung: undefined, vorjahr: { ...ug.folgejahr.vorjahr, feststellung: "2027-05-03" }, vorgaenge: [] });
  danach.beteiligungen[0].anteilJahresbeginn = "5";
  danach.jahresende.rueckstellungAbschluss = "0,00";
  const zwei = berechneHolding(leseHolding(JSON.stringify(danach)));
  assert.equal(zwei.koerperschaftsteuer.verlustvortragJahresende, 96700);
  assert.equal(zwei.gewerbesteuer.verlustvortragJahresende, 44000);
  assert.equal(zwei.steuerlichesEinlagekontoCent, 4900000);
});

test("Alle drei Jahre rechnen", () => {
  for (const jahr of [-1, 0, 1]) {
    const a = gmbh((d) => {
      d.b = verschoben(d.b, jahr);
      d.b.buchungen.find((x: Datei) => x.id === "u01").fuer = `${2026 + jahr}-Q2`;
      d.a = verschoben(d.a, jahr);
      if (jahr === 1) {
        d.b.firma.voranmeldung = "monat";
        d.b.buchungen.find((x: Datei) => x.id === "u01").fuer = "2027-04";
      }
    });
    assert.equal(a.ergebnisVorSteuernCent, 1770000, String(2026 + jahr));
  }
});

test("Gründung: Was nicht sicher geht, bricht ab", () => {
  const g = (rest: Datei) => () => gmbh((d) => { Object.assign(d.a.gruendung, rest); });
  bricht(g({ einzahlungen: [{ datum: "2026-04-20", betrag: "12500,00" }] }), /noch 12\.500,00 € fehlen, ist bei einer GmbH erlaubt.*„eingefordert“/);
  bricht(g({ einzahlungen: [{ datum: "2026-04-20", betrag: "25000,01" }] }), /Der Rest ist Aufgeld oder ein Darlehen/);
  bricht(g({ einzahlungen: [{ datum: "2026-04-09", betrag: "25000,00" }] }), /Einzahlung liegt vor „vertrag“/);
  bricht(g({ einzahlungen: [{ datum: "2027-01-02", betrag: "25000,00" }] }), /nur Einzahlungen aus 2026/);
  bricht(g({ nurGeld: false }), /Sacheinlage/);
  bricht(g({ sofortFaellig: "25000,01" }), /höher als/);
  bricht(g({ vertrag: "2025-12-30" }), /nicht in 2026/);
  bricht(g({ eintragung: "2026-04-09" }), /„eintragung“ liegt vor „vertrag“/);
  bricht(g({ geschaeftsbeginn: "2026-04-09" }), /Vor dem Notartermin/);
  bricht(g({ geschaeftsbeginn: undefined }), /„geschaeftsbeginn“ fehlt/);
  bricht(g({ kosten: ["a99"] }), /„a99“.*keine Ausgabe/);
  bricht(g({ kosten: ["a01", "a01"] }), /mehrfach/);
  // 1.428 + 150 = 1.578: auf den Cent erlaubt, einen Cent darunter nicht
  assert.equal(g({ kostenLautVertrag: "1578,00" })().gruendung?.gruendungskostenCent, 157800);
  bricht(g({ kostenLautVertrag: "1577,99" }), /verdeckte Gewinnausschüttung/);
  bricht(() => gmbh((d) => { d.a.vorjahr = json("gmbh-abschluss-2026.json").vorjahr; }), /nur „gruendung“ oder nur „vorjahr“/);
  bricht(() => gmbh((d) => { d.a.vorjahr = json("gmbh-abschluss-2026.json").vorjahr; delete d.a.gruendung; }), /Abschnitt „gruendung“ statt „vorjahr“/);
  bricht(() => gmbh((d) => { d.b.firma.gruendung = "2026-04-09"; }), /passt nicht zum Notartermin/);
  bricht(() => gmbh((d) => { Object.assign(buchung(d, "a03"), { leistungsdatum: "2026-04-09" }); }), /„a03“.*vor dem Notartermin/);
  bricht(() => gmbh((d) => { Object.assign(buchung(d, "e01"), { leistungsdatum: "2026-05-17" }); }), /„e01“.*schon nach außen tätig/);
  bricht(() => gmbh((d) => { d.a.steuern = [{ steuer: "gewerbesteuer", fuerJahr: 2025, betrag: "1,00", datum: "2026-06-01" }]; }), /2025 gab es die Gesellschaft noch nicht/);
});

test("Freibetrag für Mieten und Zinsen: Grenze auf die Tage der Gewerbesteuer gekürzt", () => {
  // 18.05. bis 31.12. sind 228 Tage: 200.000 × 228 / 365 = 124.931,51
  const miete = (netto: string, stand: string) => () => gmbh((d) => {
    Object.assign(buchung(d, "a04"), { netto });
    Object.assign(buchung(d, "e01"), { netto: "200000,00", steuer: "38000,00" });
    bank(d, stand);
  });
  // Die Miete für Mai liegt davor und zählt nicht. Bank 41.650 − 23.800 + 238.000 + 3.500 − Miete
  assert.equal(miete("124931,51", "134418,49")().gewerbesteuer.hinzurechnungFinanzierung, 0);
  bricht(miete("124931,52", "134418,48"), /anteilig nur 124\.931,51/);
});

test("UG: ganzes Stammkapital vor der Eintragung, ab 25.000 € gelten die Regeln der GmbH", () => {
  bricht(() => holding((d) => { d.gruendung.einzahlungen = [{ datum: "2026-08-10", betrag: "999,99" }, { datum: "2026-09-08", betrag: "49000,01" }]; }), /§ 5a Abs\. 2 GmbHG/);
  assert.equal(holding((d) => { d.gruendung.einzahlungen = [{ datum: "2026-09-07", betrag: "1000,00" }, { datum: "2026-09-08", betrag: "49000,00" }]; }).bilanz.summeCent, 4943300);
  bricht(() => holding((d) => { d.gruendung.sofortFaellig = "1000,00"; }), /Aufgeld und ein Stammkapital/);
});

test("Holding: Darlehen des Gesellschafters vor der Eintragung", () => {
  const a = holding((d) => {
    d.darlehen = [{ konto: "2300", name: "Darlehen von Kim Muster", art: "vom-gesellschafter", zinssatz: "6", zinsmethode: "30/360", zinsenJahresbeginn: "0,00", vorherSchriftlich: true, marktueblich: true }];
    d.vorgaenge.splice(1, 0, { art: "darlehen-auszahlung", datum: "2026-08-06", text: "Darlehen von Kim Muster", darlehen: "Darlehen von Kim Muster", betrag: "12000,00" });
    d.jahresende.bank = "31433,00";
  });
  // 12.000 × 6 % = 2 € am Tag. 06.08. bis 06.09. sind 25 + 6 = 31 Tage = 62 €, dazu 527
  assert.equal(a.gewerbesteuer.kostenVorBeginn, 58900);
});

test("Holding: Geschäfte vor dem Beginn, Dividende ab 10 % und Angaben aus dem Vorjahr brechen ab", () => {
  bricht(() => holding((d) => { Object.assign(d.gruendung, { eintragung: "2026-10-02", geschaeftsbeginn: null }); }), /mehr als eine Vorbereitung/);
  bricht(() => holding((d) => { d.beteiligungen[0].anteilJahresbeginn = "5"; }), /muss im Gründungsjahr "0" sein/);
  bricht(() => holding((d) => { d.vorgaenge[0].datum = "2026-08-02"; d.vorgaenge[0].zahlungsdatum = "2026-08-02"; }), /vor dem Notartermin/);
  bricht(() => holding((d) => { d.gruendung.kostenLautVertrag = "506,99"; }), /höchstens 506,99/);
  bricht(() => holding((d) => {
    d.vorgaenge.splice(4, 0, { art: "dividende", datum: "2026-12-01", text: "Dividende", beteiligung: "Nebelkrähe GmbH", betrag: "1000,00", kapitalertragsteuer: "250,00", solidaritaetszuschlag: "13,75", ausEinlagekonto: "0,00", steuerbescheinigung: true });
    d.vorgaenge[3].anteil = "10";
    d.jahresende.bank = "20169,25";
  }), /§ 9 Nr\. 2a GewStG/);
  const alt = json("holding-2026.json");
  alt.vorgaenge[0].gruendungskosten = true;
  bricht(() => berechneHolding(leseHolding(JSON.stringify(alt))), /nur im Jahr der Gründung/);
});

test("Holding ab 2027: Gründer melden die Umsatzsteuer jeden Monat", () => {
  const jahr = (status: string, voranmeldung: string) => () => holding((d) => {
    for (const k of Object.keys(d)) d[k] = verschoben({ x: d[k] }, 1).x;
    d.jahr = 2027;
    Object.assign(d.umsatzsteuer, { status, voranmeldung });
  });
  bricht(jahr("vorsteuerabzug", "quartal"), /jeden Monat/);
  assert.equal(jahr("vorsteuerabzug", "monat")().jahresergebnisCent, -96700);
  assert.equal(jahr("nicht-unternehmer", "quartal")().jahresergebnisCent, -96700);
});

test("Größenklasse: Umsatz im kurzen Jahr nicht eindeutig", () => {
  // Kleinst: 450.000 € Bilanzsumme, 900.000 € Umsatz, 10 Arbeitnehmer, zwei davon einhalten. Hier 700.000 € Umsatz und 20 Arbeitnehmer:
  // tatsächlich eingehalten, hochgerechnet 700.000 × 365 / 266 = 960.526 € nicht.
  const a = gmbh((d) => {
    Object.assign(buchung(d, "e01"), { netto: "695000,00", steuer: "132050,00" });
    Object.assign(buchung(d, "a04"), { kategorie: "personal", text: "Löhne", netto: "600000,00" });
    d.a.arbeitnehmer = 20;
    // 41.650 − 23.800 + 827.050 + 3.500 − 600.000
    bank(d, "248400,00");
  });
  assert.equal(a.offenlegung.ergebnis, "nicht-eindeutig");
  assert.ok(a.offenlegung.gruende.some((x) => x.includes("hochgerechnet")));
});

test("Hinweise: nicht gekennzeichnete Gründungskosten und vergessener Notar", () => {
  const ohne = gmbh((d) => { d.a.gruendung.kosten = []; });
  assert.ok(ohne.hinweise.some((h) => h.startsWith("Buchung „a01“") && h.includes("klingt nach Gründungskosten")));
  const nichts = gmbh((d) => {
    d.b.buchungen = d.b.buchungen.filter((x: Datei) => x.id !== "a01" && x.id !== "a02");
    d.a.gruendung.kosten = [];
    buchung(d, "u01").betrag = "342,00";
    bank(d, "43000,00");
  });
  assert.ok(nichts.hinweise.some((h) => h.startsWith("Es gibt keine Gründungskosten")));
});

test("E-Bilanz-Datei und Unterlagen für das Unternehmensregister brechen im Gründungsjahr ab", () => {
  const { buchhaltung } = leseBuchhaltung(JSON.stringify(json("gmbh-gruendung-2026.json")));
  bricht(() => erstelleGmbhEBilanz(buchhaltung, leseAbschlussangaben(JSON.stringify(json("gmbh-gruendung-abschluss-2026.json"))), gmbh(), "2027-03-01"), /E-Bilanz-Datei für das Gründungsjahr/);
  const ug = JSON.stringify(json("holding-gruendung-2026.json"));
  bricht(() => erstelleEBilanz(leseHolding(ug), holding(), "2027-03-01"), /E-Bilanz-Datei für das Gründungsjahr/);
  bricht(() => bereiteOffenlegungVor(JSON.stringify(json("offenlegung-holding-2026.json")), [ug], "2027-03-01"), /für das Gründungsjahr noch nicht/);
  const teile = ["gmbh-gruendung-2026.json", "gmbh-gruendung-abschluss-2026.json"].map((n) => JSON.stringify(json(n)));
  bricht(() => bereiteOffenlegungVor(JSON.stringify(json("offenlegung-gmbh-2026.json")), teile, "2027-03-01"), /für das Gründungsjahr noch nicht/);
});
