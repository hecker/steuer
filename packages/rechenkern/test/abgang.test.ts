import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { berechneEuer, berechneVoranmeldung, berechneZusammenfassendeMeldung, leseBuchhaltung, offeneZahlungen, monatsverlauf, SteuernFehler } from "../src/index.ts";
import { IST, KLEIN, am, anlage, bricht, datei, einnahme, euer, kz, kzEuer, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;

/** Kamera für 3.600 € netto, Januar 2025, 3 Jahre: 100 € Abschreibung im Monat, Buchwert Ende 2025 2.400 €. */
const kamera = (abgang: Felder | undefined, rest: Felder = {}): Felder =>
  anlage("2025-01-15", { gruppe: "andere", netto: "3600,00", steuer: "684,00", abschreibung: "linear", nutzungsdauerJahre: 3, kaufAlsKleinunternehmer: false, ...rest, ...(abgang ? { abgang } : {}) });
const verkauf = (rest: Felder = {}): Felder => ({ art: "verkauf", datum: "2026-05-31", steuerfall: "regel-19", netto: "900,00", steuer: "171,00", zahlungsdatum: "2026-05-31", ...rest });
const entnahme = (rest: Felder = {}): Felder => ({ art: "entnahme", datum: "2026-05-31", teilwert: "1000,00", einkaufspreis: "1000,00", ...rest });
const weg = (art: string, rest: Felder = {}): Felder => ({ art, datum: "2026-05-31", ...rest });
const gemischt = (rest: Felder = {}): Felder => ({ gemischteNutzung: { gegenstand: "geraet", betrieblichProzent: 60, einkommensteuer: "betrieb", umsatzsteuer: "ganz", verteilungJahre: 3, ...rest } });
const hinweise = (jahr: number, firma: Felder, buchungen: Felder[]): string => {
  const { buchhaltung, hinweise: lesen } = leseBuchhaltung(datei(jahr, firma, buchungen));
  return [...lesen, ...berechneEuer(buchhaltung).hinweise].join("\n");
};

describe("#19: Anlagegut verkaufen, entnehmen, verschrotten", () => {
  it("Verkauf: 5 Monate Abschreibung, Restbuchwert 1.900 €, Erlös 900 €", () => {
    const e = euer(2026, IST, [kamera(verkauf())]);
    // 2.400 − 5 × 100 = 1.900. Ohne Umsatzsteuer: 900 − 500 − 1.900 = −1.500.
    assert.equal(e.gewinnCent - 171_00, -1500_00);
    const k = kzEuer(e);
    assert.deepEqual([k["102"], k["135"], k["130"], k["140"], k["425"]], ["900,00", "1900,00", "500,00", "171,00", "1900,00"]);
    assert.deepEqual(e.anlageverzeichnis.map((a) => [a.buchwertAnfangCent, a.afaCent, a.abgangCent, a.buchwertEndeCent]), [[2400_00, 500_00, 1900_00, 0]]);
    // 2025: −1.200 Abschreibung, −684 Vorsteuer. Beide Jahre ohne Umsatzsteuer: −2.700 = 900 − 3.600.
    assert.equal(euer(2025, IST, [kamera(verkauf())]).gewinnCent + 684_00, -1200_00);
    assert.equal(kz(ustva("2026-Q2", IST, [kamera(verkauf())]))["81"], "900");
  });

  it("Verschrottung und betrieblicher Verlust: 500 + 1.900 = 2.400 €, keine Umsatzsteuer", () => {
    for (const a of [weg("verschrottung"), weg("verlust", { beiPrivaterNutzung: false })]) {
      const e = euer(2026, IST, [kamera(a)]);
      assert.equal(e.gewinnCent, -2400_00);
      assert.equal(kzEuer(e)["102"], undefined);
      assert.equal(ustva("2026-Q2", IST, [kamera(a)]).nullmeldung, true);
    }
  });

  it("Entnahme: Teilwert 1.000 €, Umsatzsteuer 190 € auf den heutigen Einkaufspreis", () => {
    const e = euer(2026, IST, [kamera(entnahme())]);
    const k = kzEuer(e);
    assert.deepEqual([k["102"], k["140"], k["135"], k["122"]], ["1000,00", "190,00", "1900,00", "1190,00"]);
    // 1.000 + 190 − 500 − 1.900
    assert.equal(e.gewinnCent, -1210_00);
    assert.equal(kz(ustva("2026-Q2", IST, [kamera(entnahme())]))["81"], "1000");
  });

  it("GWG: 2025 voll abgezogen, Verkauf 2026 ist ganz Einnahme", () => {
    const b = anlage("2025-03-10", { netto: "500,00", steuer: "95,00", abschreibung: "gwg", abgang: verkauf({ netto: "100,00", steuer: "19,00" }) });
    const e = euer(2026, IST, [b]);
    assert.deepEqual([kzEuer(e)["102"], kzEuer(e)["135"], e.gewinnCent], ["100,00", undefined, 119_00]);
  });

  it("Computer mit einjähriger Nutzungsdauer: Kaufjahr voll, danach kein Restbuchwert", () => {
    const b = anlage("2026-02-10", { netto: "1200,00", steuer: "228,00", abschreibung: "digital-1-jahr", abgang: verkauf() });
    const e = euer(2026, IST, [b]);
    // 900 + 171 − 1.200 − 228
    assert.equal(e.gewinnCent, -357_00);
    assert.equal(kzEuer(e)["135"], undefined);
  });

  it("Angefangener Monat zählt voll, die offene Frage steht dabei", () => {
    const e = euer(2026, IST, [kamera(verkauf({ datum: "2026-05-10" }))]);
    assert.equal(kzEuer(e)["130"], "500,00");
    assert.match(e.hinweise.join(), /angefangene Monat.*100,00 € weniger Abschreibung.*Der Gewinn bleibt gleich/);
    assert.doesNotMatch(euer(2026, IST, [kamera(verkauf())]).hinweise.join(), /angefangene Monat/);
  });

  it("Kauf und Verkauf im selben Jahr und im selben Monat", () => {
    const b = (datum: string): Felder => anlage("2026-03-05", { netto: "3600,00", steuer: "684,00", abschreibung: "linear", nutzungsdauerJahre: 3, abgang: verkauf({ datum }) });
    // März bis Mai: 300. März allein: 100.
    assert.deepEqual([kzEuer(euer(2026, IST, [b("2026-05-31")]))["135"], kzEuer(euer(2026, IST, [b("2026-03-20")]))["135"]], ["3300,00", "3500,00"]);
    assert.match(euer(2026, IST, [b("2026-03-20")]).hinweise.join(), /100,00 € weniger/);
  });

  it("Buchwert aus dem alten Anlageverzeichnis und voll abgeschriebenes Gut", () => {
    // Rest 2.300 auf 24 Monate, 5 davon: 479,17. Restbuchwert 1.820,83.
    assert.equal(kzEuer(euer(2026, IST, [kamera(verkauf(), { buchwertVorjahr: "2300,00" })]))["135"], "1820,83");
    const alt = anlage("2020-01-15", { netto: "3600,00", steuer: "684,00", abschreibung: "linear", nutzungsdauerJahre: 3, abgang: verkauf() });
    assert.equal(euer(2026, IST, [alt]).gewinnCent, 1071_00);
  });

  it("Verkauf 2025, Geld 2026: Restbuchwert 2025, Erlös 2026, Umsatzsteuer je nach Besteuerung", () => {
    const b = kamera(verkauf({ datum: "2025-12-31", zahlungsdatum: "2026-01-20" }));
    // 2025: −1.200 − 2.400 − 684 Vorsteuer. 2026: 900 + 171.
    assert.equal(euer(2025, IST, [b]).gewinnCent, -4284_00);
    const e = euer(2026, IST, [b]);
    assert.equal(e.gewinnCent, 1071_00);
    assert.deepEqual(e.anlageverzeichnis, []);
    assert.equal(kz(ustva("2026-Q1", IST, [b]))["81"], "900");
    assert.equal(kz(ustva("2025-Q4", { ...IST, umsatzsteuer: "soll" }, [b]))["81"], "900");
    assert.equal(ustva("2026-Q1", { ...IST, umsatzsteuer: "soll" }, [b]).nullmeldung, true);
  });

  it("Unbezahlter Verkauf ist offen, der Restbuchwert zählt schon", () => {
    const b = kamera(verkauf({ zahlungsdatum: null }));
    assert.equal(euer(2026, IST, [b]).gewinnCent, -2400_00);
    assert.deepEqual(offeneZahlungen(leseBuchhaltung(datei(2026, IST, [b])).buchhaltung).map((o) => [o.richtung, o.betragCent]), [["eingang", 1071_00]]);
  });

  it("Kleinunternehmer: Bruttokosten, Erlös in Zeile 19, zählt nicht zur Umsatzgrenze", () => {
    const alsKlein = { kaufAlsKleinunternehmer: true };
    const b = kamera(verkauf({ steuerfall: "kleinunternehmer", netto: "900,00", steuer: undefined }), alsKlein);
    // 4.284 / 36 = 119 im Monat. 5 × 119 = 595, Rest 4.284 − 17 × 119 = 2.261.
    const k = kzEuer(euer(2026, KLEIN, [b]));
    assert.deepEqual([k["102"], k["130"], k["135"], k["111"], k["140"]], ["900,00", "595,00", "2261,00", undefined, undefined]);
    assert.match(hinweise(2026, KLEIN, [b]), /Zeile 19[\s\S]*nicht eindeutig/);
    leseBuchhaltung(datei(2026, KLEIN, [einnahme("kleinunternehmer", "2026-02-01", { netto: "99000,00" }), kamera(verkauf({ steuerfall: "kleinunternehmer", netto: "2000,00", steuer: undefined }), alsKlein)]));
    bricht(() => euer(2026, KLEIN, [kamera(verkauf())]), /passt nicht zu Kleinunternehmern/);
    // Keine Umsatzsteuer auf die Entnahme.
    assert.equal(kzEuer(euer(2026, KLEIN, [kamera(entnahme({ einkaufspreis: undefined }), alsKlein)]))["122"], "1000,00");
  });

  it("Gemischt, ganz zugeordnet: voller Erlös, Privatnutzung bis Mai", () => {
    const b = kamera(verkauf(), gemischt());
    const e = euer(2026, IST, [b]);
    // Privat 40 %: 1.440 € auf 36 Monate = 40 im Monat, 5 Monate = 200, darauf 38 €. Abschreibung 500, davon 200 privat.
    const k = kzEuer(e);
    assert.deepEqual([k["102"], k["135"], k["108"], k["140"], k["122"]], ["900,00", "1900,00", "200,00", "209,00", "238,00"]);
    assert.equal(kz(ustva("2026-Q2", IST, [b]))["81"], "980"); // 900 + 2 × 40
    assert.equal(ustva("2026-Q3", IST, [b]).nullmeldung, true);
    assert.match(hinweise(2026, IST, [b]), /einschließlich 05\/2026 versteuert.*Ausdrücklich geregelt ist es nicht/);
    // Vor dem 16. zählt der Monat des Verkaufs nicht mehr.
    assert.equal(kz(ustva("2026-Q2", IST, [kamera(verkauf({ datum: "2026-05-15" }), gemischt())]))["81"], "940");
    assert.equal(kz(ustva("2026-Q2", IST, [kamera(verkauf({ datum: "2026-05-16" }), gemischt())]))["81"], "980");
  });

  it("Gemischt, anteilig zugeordnet: Nur der zugeordnete Teil des Preises ist ein Umsatz", () => {
    const b = kamera(verkauf({ netto: undefined, steuer: undefined, brutto: "1190,00" }), gemischt({ umsatzsteuer: "anteilig", umsatzsteuerProzent: 60, verteilungJahre: undefined }));
    // 60 % von 1.190 = 714, darin 114 Steuer. Einnahme 600 + 476 = 1.076.
    const k = kzEuer(euer(2026, IST, [b]));
    assert.deepEqual([k["102"], k["140"]], ["1076,00", "114,00"]);
    assert.equal(kz(ustva("2026-Q2", IST, [b]))["81"], "600");
    bricht(() => euer(2026, IST, [kamera(verkauf(), gemischt({ umsatzsteuer: "anteilig", umsatzsteuerProzent: 60, verteilungJahre: undefined }))]), /nur „brutto“/);
    const e = kamera(entnahme(), gemischt({ umsatzsteuer: "anteilig", umsatzsteuerProzent: 60, verteilungJahre: undefined }));
    assert.equal(kz(ustva("2026-Q2", IST, [e]))["81"], "600");
    for (const x of [b, e]) assert.match(hinweise(2026, IST, [x]), /ausdrücklich nur für Grundstücke/);
  });

  it("Gemischt, in der Umsatzsteuer privat: Verkauf ist kein Umsatz", () => {
    const keine = gemischt({ umsatzsteuer: "keine", verteilungJahre: undefined });
    const b = kamera(verkauf({ steuerfall: "kein-umsatz", netto: undefined, steuer: undefined, brutto: "1000,00" }), keine);
    assert.equal(kzEuer(euer(2026, IST, [b]))["102"], "1000,00");
    assert.equal(ustva("2026-Q2", IST, [b]).nullmeldung, true);
    bricht(() => euer(2026, IST, [kamera(verkauf(), keine)]), /§ 14c/);
    bricht(() => euer(2026, IST, [kamera(verkauf({ steuerfall: "kein-umsatz", netto: "900,00", steuer: undefined }))]), /passt nur zu Geräten/);
  });

  it("Privates Gerät mit Vorsteuer: Erlös zählt nicht, die Umsatzsteuer schon", () => {
    const privat = gemischt({ betrieblichProzent: 40, einkommensteuer: "privat" });
    const e = euer(2026, IST, [kamera(verkauf(), privat)]);
    const k = kzEuer(e);
    // Privatnutzung 60 %: 2.160 / 36 = 60 im Monat, 300 bis Mai, darauf 57 €. 57 + 171 = 228. Abschreibung 40 % von 500 = 200.
    assert.deepEqual([k["102"], k["135"], k["140"], e.gewinnCent], [undefined, undefined, "228,00", 28_00]);
    assert.match(e.hinweise.join(), /900,00 € als „privateinlage“/);
    assert.equal(kzEuer(euer(2026, IST, [kamera(entnahme({ teilwert: undefined }), privat)]))["140"], "247,00"); // 57 + 190
  });

  it("Verlust bei privater Nutzung mindert den Gewinn nicht", () => {
    const e = euer(2026, IST, [kamera(weg("verlust", { beiPrivaterNutzung: true }))]);
    const k = kzEuer(e);
    assert.deepEqual([k["108"], k["135"], k["122"], e.gewinnCent], ["1900,00", "1900,00", "1900,00", -500_00]);
    bricht(() => euer(2026, IST, [kamera(weg("verlust"))]), /„beiPrivaterNutzung“ fehlt/);
  });

  it("Verschrottung eines gemischten Geräts: ganzer Restbuchwert, offene Frage sichtbar", () => {
    const e = euer(2026, IST, [kamera(weg("verschrottung"), gemischt())]);
    assert.equal(kzEuer(e)["135"], "1900,00");
    assert.match(e.hinweise.join(), /1\.900,00 € ist ganz abgezogen.*keine ausdrückliche Aussage/);
  });

  it("Kauf ohne Vorsteuer: Entnahme ohne Umsatzsteuer", () => {
    const b = anlage("2025-01-15", { steuerfall: "ohne-umsatzsteuer", netto: "3600,00", abschreibung: "linear", nutzungsdauerJahre: 3, abgang: entnahme({ einkaufspreis: undefined }) });
    assert.equal(kzEuer(euer(2026, IST, [b]))["140"], undefined);
    assert.match(hinweise(2026, IST, [b]), /§ 3 Abs\. 1b Satz 2/);
  });

  it("§ 13b und EU-Erwerb beim Kauf: Recht auf Vorsteuer, also Umsatzsteuer auf die Entnahme", () => {
    const b = anlage("2025-01-15", { steuerfall: "eu-erwerb-19", kaufAlsKleinunternehmer: false, netto: "3600,00", abschreibung: "linear", nutzungsdauerJahre: 3, abgang: entnahme() });
    assert.equal(kz(ustva("2026-Q2", IST, [b]))["81"], "1000");
  });

  it("Verkauf ins EU-Ausland und Ausfuhr", () => {
    const eu = kamera(verkauf({ steuerfall: "eu-lieferung", steuer: undefined, ustIdKunde: "ATU12345678", rechnungsdatum: "2026-06-02" }));
    assert.equal(kz(ustva("2026-Q2", IST, [eu]))["41"], "900");
    bricht(() => ustva("2026-Q2", IST, [kamera(verkauf({ steuerfall: "eu-lieferung", steuer: undefined }))]), /USt-IdNr[\s\S]*„rechnungsdatum“ nötig/);
    assert.equal(kz(ustva("2026-Q2", IST, [kamera(verkauf({ steuerfall: "steuerfrei-mit-vorsteuer", steuer: undefined }))]))["43"], "900");
  });

  it("Verkauf ins EU-Ausland steht in der Zusammenfassenden Meldung, gleich Kennzahl 41 und 21", () => {
    const vorjahr = Object.fromEntries([1, 2, 3, 4].map((q) => [`2025-Q${q}`, "0,00"]));
    const zm = (zeitraum: string, b: Felder[], firma: Felder = IST) => {
      const roh = JSON.parse(datei(2026, firma, b)) as Felder;
      return berechneZusammenfassendeMeldung(leseBuchhaltung(JSON.stringify({ ...roh, zusammenfassendeMeldung: { warenVorjahr: vorjahr } })).buchhaltung, zeitraum);
    };
    const eu = (rest: Felder = {}): Felder => verkauf({ steuerfall: "eu-lieferung", steuer: undefined, ustIdKunde: "ATU12345678", rechnungsdatum: "2026-06-02", ...rest });
    const zeilen = (z: ReturnType<typeof zm>): unknown[] => z.meldungen.flatMap((m) => m.zeilen.map((x) => [x.ustId, x.art, x.betragCent, x.buchungen]));
    // Kamera 900 € und andere Ware 100 € an denselben Kunden: 1.000 €
    const z = zm("2026-Q2", [kamera(eu()), einnahme("eu-lieferung", "2026-04-10", { netto: "100,00", ustIdKunde: "ATU12345678" })]);
    assert.deepEqual(zeilen(z), [["ATU12345678", "ware", 1000_00, ["b2", "b1"].sort()]]);
    assert.deepEqual(z.abgleich.map((a) => [a.kennzahl, a.meldungCent, a.voranmeldungCent, a.stimmt]), [["41", 1000_00, 1000_00, true]]);
    // Software ist eine Leistung.
    const software = zm("2026-Q2", [kamera(eu({ steuerfall: "eu-leistung" }), { gruppe: "immateriell" })]);
    assert.deepEqual([zeilen(software), software.abgleich.map((a) => [a.kennzahl, a.stimmt])], [[["ATU12345678", "leistung", 900_00, ["b1"]]], [["21", true]]]);
    // Das verkaufte Gut zählt für die Grenze von 50.000 € mit.
    assert.equal(zm("2026-Q2", [kamera(eu({ netto: "50000,01" }))]).rhythmusWaren, "quartal");
    assert.equal(zm("2026-Q2", [kamera(eu({ netto: "50000,01", datum: "2026-04-10", rechnungsdatum: "2026-04-10" }))]).rhythmusWaren, "monat");
    assert.deepEqual(zeilen(zm("2026-Q2", [kamera(verkauf()), kamera(weg("verschrottung"))])), []);
    // Verkauf im Dezember 2025, Rechnung im Januar 2026: beides zählt 2026 (§ 18a Abs. 8, § 18b UStG).
    const spaet = kamera(eu({ datum: "2025-12-20", zahlungsdatum: "2025-12-20", rechnungsdatum: "2026-01-05" }));
    assert.deepEqual([zeilen(zm("2026-Q1", [spaet])).length, kz(ustva("2026-Q1", IST, [spaet]))["41"]], [1, "900"]);
    assert.doesNotMatch(hinweise(2026, IST, [spaet]), /kann aus dieser Datei/);
    bricht(() => zm("2026-Q1", [spaet], KLEIN), /vor der Kleinunternehmerregelung/);
    assert.equal(zm("2026-Q2", [spaet], KLEIN).abgabe.noetig, false);
  });

  it("§ 15a UStG: mehr als 1.000 € nicht abgezogene Vorsteuer bricht ab, außer die Rechnung war der Grund", () => {
    const teuer = (abgang: Felder, rest: Felder = {}): Felder => kamera(abgang, { netto: "10000,00", steuer: "1900,00", vorsteuerabzug: false, ...rest });
    bricht(() => euer(2026, IST, [teuer(verkauf())]), /„keineVorsteuerWeil“ fehlt/);
    bricht(() => euer(2026, IST, [teuer(verkauf({ keineVorsteuerWeil: "andere-gruende" }))]), /§ 15a Abs\. 8/);
    euer(2026, IST, [teuer(verkauf({ keineVorsteuerWeil: "rechnung" }))]);
    // Bis 1.000 € (hier 684 €), nach dem Zeitraum und bei steuerfreiem Verkauf gibt es nichts zu berichtigen.
    euer(2026, IST, [kamera(verkauf(), { vorsteuerabzug: false })]);
    euer(2026, IST, [teuer(verkauf({ steuerfall: "steuerfrei-ohne-vorsteuer", steuer: undefined }))]);
    euer(2026, IST, [teuer(verkauf(), { rechnungsdatum: "2022-01-15", leistungsdatum: "2022-01-15", zahlungsdatum: "2022-01-15" })]);
    bricht(() => euer(2026, IST, [kamera(verkauf({ keineVorsteuerWeil: "rechnung" }))]), /passt nur, wenn/);
    bricht(() => euer(2026, IST, [kamera(verkauf({ steuerfall: "steuerfrei-ohne-vorsteuer", steuer: undefined }))]), /§ 4 Nr\. 28/);
  });

  it("Widersprüche und fehlende Angaben brechen ab", () => {
    const faelle: [Felder, RegExp][] = [
      [kamera(verkauf({ datum: "2025-01-10" })), /liegt vor dem Kauf/],
      [kamera(entnahme({ teilwert: undefined })), /„teilwert“ fehlt/],
      [kamera(entnahme({ einkaufspreis: undefined })), /„einkaufspreis“ fehlt/],
      [kamera(entnahme({ teilwert: "-1,00" })), /nicht negativ/],
      [kamera(entnahme(), { gruppe: "immateriell" }), /Entnahme von Software/],
      [kamera(verkauf({ zahlungsdatum: undefined })), /„zahlungsdatum“ fehlt/],
      [kamera(verkauf({ teilwert: "1,00" })), /„teilwert“ gibt es hier nicht/],
      [kamera(verkauf({ steuer: "17,10" })), /passt nicht zu 19 %/],
      [kamera({ art: "tausch", datum: "2026-05-31" }), /„tausch“ und wird nicht unterstützt/],
      [kamera(verkauf({ datum: "2025-05-31", zahlungsdatum: "2025-05-31" }), { buchwertVorjahr: "2400,00" }), /Beides zusammen geht nicht/],
      [kamera(entnahme({ einkaufspreis: undefined }), gemischt({ betrieblichProzent: 40, einkommensteuer: "privat", umsatzsteuer: "keine", verteilungJahre: undefined })), /schon privat/],
    ];
    for (const [b, muster] of faelle) bricht(() => euer(2026, IST, [b]), muster);
    bricht(() => leseBuchhaltung(datei(2026, { ...IST, rechtsform: "ug" }, [kamera(entnahme())])), /UG und GmbH/);
    assert.equal(kz(ustva("2026-Q2", { ...IST, rechtsform: "ug" }, [kamera(verkauf())]))["81"], "900");
  });

  /** Maschine vom 10.07.2025, 5 Jahre: 60 Monate */
  const maschine = (netto: string, steuer: string, damals: boolean | undefined, abgang?: Felder, rest: Felder = {}): Felder => anlage("2025-07-10", {
    gruppe: "andere", netto, steuer, abschreibung: "linear", nutzungsdauerJahre: 5, ...(damals === undefined ? {} : { kaufAlsKleinunternehmer: damals }), ...(abgang ? { abgang } : {}), ...rest,
  });
  const imMaerz = (rest: Felder): Felder => verkauf({ datum: "2026-03-31", zahlungsdatum: "2026-03-31", ...rest });
  const ohneSteuer = (netto: string, rest: Felder = {}): Felder => imMaerz({ steuerfall: "kleinunternehmer", netto, steuer: undefined, ...rest });

  it("Als Kleinunternehmer gekauft, jetzt nicht mehr: Kosten mit Umsatzsteuer, Entnahme ohne", () => {
    const zahlen = (b: Felder): unknown[] => { const e = euer(2026, IST, [b]); return [kzEuer(e)["130"], kzEuer(e)["135"], e.gewinnCent]; };
    const v = imMaerz({ netto: "4500,00", steuer: "855,00" });
    // 5.950 / 60 = 99,1667. 3 Monate: 297,50. Rest 5.950 − 9 Monate (892,50) = 5.057,50. Gewinn 4.500 + 855 − 297,50 − 5.057,50 = 0.
    assert.deepEqual(zahlen(maschine("5000,00", "950,00", true, v)), ["297,50", "5057,50", 0]);
    // Mit Vorsteuer: 5.000 / 60 × 3 = 250. Rest 4.250.
    assert.deepEqual(zahlen(maschine("5000,00", "950,00", false, v)), ["250,00", "4250,00", 855_00]);
    bricht(() => euer(2026, IST, [maschine("5000,00", "950,00", undefined, v)]), /„kaufAlsKleinunternehmer“ fehlt: Warst du beim Kauf am 10\.07\.2025 Kleinunternehmer/);
    bricht(() => euer(2026, IST, [maschine("6000,00", "1140,00", true, imMaerz({ netto: "5500,00", steuer: "1045,00" }))]), /1\.140,00 € Umsatzsteuer vom Kauf nachträglich abziehbar.*§ 15a Abs\. 8/);

    const e = { art: "entnahme", datum: "2026-03-31", teilwert: "4000,00", einkaufspreis: "4000,00" };
    assert.equal(ustva("2026-Q1", IST, [maschine("6000,00", "1140,00", true, e)]).vorauszahlungCent, 0);
    assert.equal(ustva("2026-Q1", IST, [maschine("6000,00", "1140,00", false, e)]).vorauszahlungCent, 760_00);
    bricht(() => ustva("2026-Q1", IST, [maschine("6000,00", "1140,00", undefined, e)]), /„kaufAlsKleinunternehmer“ fehlt/);
  });

  it("Mit Vorsteuer gekauft, jetzt Kleinunternehmer: Kosten ohne Umsatzsteuer, über 1.000 € Abbruch", () => {
    // 54 von 60 Monaten als Kleinunternehmer: 1.710 € wären zurückzuzahlen.
    const b = (damals?: boolean): Felder => maschine("10000,00", "1900,00", damals, ohneSteuer("8000,00"));
    bricht(() => euer(2026, KLEIN, [b(false)]), /1\.900,00 € Vorsteuer abziehen, jetzt bist du Kleinunternehmer.*an das Finanzamt zurück.*nicht unterstützt/);
    bricht(() => euer(2026, KLEIN, [b()]), /„kaufAlsKleinunternehmer“ fehlt/);
    assert.equal(kzEuer(euer(2026, KLEIN, [b(true)]))["135"], "10115,00"); // 11.900 − 9 × 198,33
    const k = kzEuer(euer(2026, KLEIN, [maschine("5000,00", "950,00", false, ohneSteuer("4500,00"))]));
    assert.deepEqual([k["102"], k["130"], k["135"]], ["4500,00", "250,00", "4250,00"]);
    const teil = { gemischteNutzung: { gegenstand: "geraet", betrieblichProzent: 60, einkommensteuer: "betrieb", umsatzsteuer: "ganz", verteilungJahre: 5 } };
    // Die Privatnutzung versteuert ein Kleinunternehmer nicht mehr.
    assert.equal(kzEuer(euer(2026, KLEIN, [maschine("5000,00", "950,00", false, undefined, teil)]))["140"], undefined);
    bricht(() => euer(2026, KLEIN, [maschine("5000,00", "950,00", undefined, undefined, teil)]), /„kaufAlsKleinunternehmer“: false/);
  });

  it("Statuswechsel ohne Abgang: Abschreibung nach dem Stand beim Kauf, sonst ein Hinweis", () => {
    const afa = (firma: Felder, damals?: boolean): string | undefined => kzEuer(euer(2026, firma, [maschine("6000,00", "1140,00", damals)]))["130"];
    assert.deepEqual([afa(IST), afa(IST, false), afa(IST, true)], ["1200,00", "1200,00", "1428,00"]);
    assert.deepEqual([afa(KLEIN), afa(KLEIN, true), afa(KLEIN, false)], ["1428,00", "1428,00", "1200,00"]);
    assert.match(hinweise(2026, IST, [maschine("6000,00", "1140,00", undefined)]), /„b1“ ist so gerechnet, als durftest du beim Kauf Vorsteuer abziehen/);
    assert.doesNotMatch(hinweise(2026, IST, [maschine("6000,00", "1140,00", false)]), /beim Kauf/);
    // Jedes Jahr nach dem Wechsel kann § 15a UStG greifen, aber nur über 1.000 €.
    assert.match(hinweise(2026, IST, [maschine("6000,00", "1140,00", true)]), /nachträglich abziehbar.*Umsatzsteuererklärung für 2026/);
    assert.match(hinweise(2026, KLEIN, [maschine("6000,00", "1140,00", false)]), /an das Finanzamt zurückgehen.*Umsatzsteuererklärung für 2026/);
    assert.doesNotMatch(hinweise(2026, KLEIN, [maschine("5000,00", "950,00", false)]), /§ 15a/);
    bricht(() => euer(2025, IST, [maschine("5000,00", "950,00", true)]), /Wechsel während des Jahres/);
    bricht(() => euer(2026, IST, [maschine("5000,00", "0,00", true, undefined, { steuerfall: "eu-erwerb-19", steuer: undefined })]), /als Kleinunternehmer gekauft/);
    // Vor dem Wechsel gezahlt, danach geliefert: Die Vorsteuer aus der Vorauszahlung war nicht abziehbar (UStAE 15.3 Abs. 2).
    const voraus = anlage("2026-01-10", { gruppe: "andere", netto: "5000,00", steuer: "950,00", abschreibung: "linear", nutzungsdauerJahre: 5, rechnungsdatum: "2025-12-10", zahlungsdatum: "2025-12-10", kaufAlsKleinunternehmer: true });
    assert.equal(kzEuer(euer(2026, IST, [voraus]))["130"], "1190,00");
  });

  it("Verkauf vor und Zahlung nach dem Wechsel: Es zählt der Tag des Verkaufs", () => {
    const alt = { datum: "2025-11-20", zahlungsdatum: "2026-01-20" };
    const alsKlein = maschine("5000,00", "950,00", true, ohneSteuer("3000,00", alt));
    assert.equal(euer(2026, IST, [alsKlein]).gewinnCent, 3000_00);
    assert.equal(ustva("2026-Q1", IST, [alsKlein]).nullmeldung, true);
    assert.match(hinweise(2026, IST, [alsKlein]), /beim Verkauf 2025 Kleinunternehmer/);
    const alsRegel = maschine("5000,00", "950,00", false, imMaerz({ netto: "3000,00", steuer: "570,00", ...alt }));
    assert.equal(euer(2026, KLEIN, [alsRegel]).gewinnCent, 3570_00);
    bricht(() => ustva("2026-Q1", KLEIN, [alsRegel]), /Umsatz vor der Kleinunternehmerregelung/);
    assert.equal(ustva("2026-Q2", KLEIN, [alsRegel]).abgabe.noetig, false);
    // Vorauszahlung im alten Stand, Verkauf im neuen
    const voraus = [maschine("5000,00", "950,00", undefined, ohneSteuer("3000,00", { datum: "2026-01-10", zahlungsdatum: "2025-12-20" }))];
    bricht(() => ustva("2025-Q4", IST, voraus), /dazwischen ein Wechsel/);
    assert.equal(ustva("2025-Q3", IST, voraus).abgabe.noetig, true);
    assert.equal(euer(2025, IST, voraus).summeEinnahmen.betragCent, 3000_00);
    // Kauf davor, Rechnung danach
    bricht(() => ustva("2026-Q1", KLEIN, [maschine("5000,00", "950,00", false, undefined, { rechnungsdatum: "2026-01-05" })]), /Kauf vor der Kleinunternehmerregelung/);
  });

  it("Geld vor dem Wechsel, Verkauf danach: Frage, dann Abbruch in beide Richtungen", () => {
    // Kauf 2024 als Kleinunternehmer, Geld am 20.12.2025 noch als Kleinunternehmer, Übergabe am 10.02.2026: 1.000 € × 19 % = 190 € fehlen.
    const b = (abgang: Felder, damals = true): Felder => anlage("2024-07-10", { gruppe: "andere", netto: "3000,00", steuer: "570,00", abschreibung: "linear", nutzungsdauerJahre: 5, kaufAlsKleinunternehmer: damals, abgang });
    const v = (rest: Felder = {}): Felder => verkauf({ datum: "2026-02-10", zahlungsdatum: "2025-12-20", netto: "1000,00", steuer: "190,00", ...rest });
    const klein = (rest: Felder = {}): Felder => v({ steuerfall: "kleinunternehmer", steuer: undefined, ...rest });
    for (const firma of [IST, { ...IST, umsatzsteuer: "soll" }]) {
      bricht(() => ustva("2026-Q1", firma, [b(v())]), /„zahlungAlsKleinunternehmer“ fehlt: Das Geld kam schon am 20\.12\.2025/);
      bricht(() => ustva("2026-Q1", firma, [b(v({ zahlungAlsKleinunternehmer: true }))]), /voll steuerpflichtig: 190,00 € Umsatzsteuer/);
      // Kein Wechsel seit der Zahlung: Die Steuer war 2025 fällig.
      assert.equal(ustva("2026-Q1", firma, [b(v({ zahlungAlsKleinunternehmer: false }))]).nullmeldung, true);
      assert.equal(ustva("2025-Q4", firma, [b(v({ zahlungAlsKleinunternehmer: false }))]).vorauszahlungCent, 190_00);
    }
    // Gegenrichtung: 2025 versteuert, Verkauf erst als Kleinunternehmer.
    bricht(() => ustva("2026-Q1", KLEIN, [b(klein(), false)]), /„zahlungAlsKleinunternehmer“ fehlt/);
    bricht(() => ustva("2026-Q1", KLEIN, [b(klein({ zahlungAlsKleinunternehmer: false }), false)]), /bekommst du die Umsatzsteuer zurück/);
    assert.equal(euer(2026, KLEIN, [b(klein({ zahlungAlsKleinunternehmer: true }))]).gewinnCent, -2499_00); // 3.570 − 18 × 59,50, das Geld zählte 2025
    // Nur der Zeitraum mit dem Verkauf bricht ab. Andere Zeiträume und die EÜR hängen nicht davon ab: Das Geld zählte 2025.
    for (const abgang of [v(), v({ zahlungAlsKleinunternehmer: true })]) {
      assert.equal(ustva("2026-Q2", IST, [b(abgang)]).nullmeldung, true);
      assert.equal(euer(2026, IST, [b(abgang)]).gewinnCent, -2499_00);
    }
    // In der Datei des Vorjahres bricht der Zeitraum der Zahlung ab, bei einer falschen Angabe alles.
    bricht(() => ustva("2025-Q4", KLEIN, [b(v())]), /dazwischen ein Wechsel/);
    bricht(() => ustva("2025-Q4", IST, [b(v({ zahlungAlsKleinunternehmer: true }))]), /passt nicht zur Firma/);
    bricht(() => ustva("2026-Q1", IST, [b(v({ zahlungsdatum: null, zahlungAlsKleinunternehmer: true }))]), /passt nur zu einem „zahlungsdatum“/);
    // Ohne deutsche Steuer und bei Zahlung im selben Jahr ist nichts zu fragen.
    assert.equal(kz(ustva("2026-Q1", IST, [b(v({ steuerfall: "ausland", steuer: undefined }))]))["45"], "1000");
    assert.equal(ustva("2026-Q1", IST, [b(v({ zahlungsdatum: "2026-01-20" }))]).vorauszahlungCent, 190_00);
  });

  it("Fehlt der Stand beim Kauf nur für die EÜR, rechnet die Voranmeldung trotzdem", () => {
    const stuhl = maschine("600,00", "114,00", undefined, imMaerz({ netto: "100,00", steuer: "19,00" }));
    assert.equal(ustva("2026-Q1", IST, [stuhl]).vorauszahlungCent, 19_00);
    assert.match(leseBuchhaltung(datei(2026, IST, [stuhl])).hinweise.join(), /„kaufAlsKleinunternehmer“ fehlt.*Ohne die Angabe gibt es keine EÜR/);
    bricht(() => euer(2026, IST, [stuhl]), /„kaufAlsKleinunternehmer“ fehlt.*Restbuchwert in der EÜR/);
  });

  it("Computer und GWG: Die Annahme zum Stand beim Kauf steht dabei, wenn sie zählt", () => {
    const laptop = (rest: Felder = {}): Felder => anlage("2025-12-20", { netto: "2000,00", steuer: "380,00", abschreibung: "digital-1-jahr", rechnungsdatum: "2026-01-05", zahlungsdatum: "2026-01-05", ...rest });
    const annahme = /„b1“ ist so gerechnet, als durftest du beim Kauf Vorsteuer abziehen/;
    // Rechnung erst im neuen Jahr: 380 € Vorsteuer hängen an der Antwort.
    bricht(() => ustva("2026-Q1", IST, [laptop()]), /Seit wann gilt für dich die normale Besteuerung/);
    for (const firma of [{ ...IST, umsatzsteuerSeit: "immer" }, { ...IST, umsatzsteuerSeit: "2025-12-20" }]) assert.equal(ustva("2026-Q1", firma, [laptop()]).vorauszahlungCent, -380_00);
    assert.equal(ustva("2026-Q1", { ...IST, umsatzsteuerSeit: "2026-01-01" }, [laptop()]).vorauszahlungCent, 0);
    for (const abschreibung of ["digital-1-jahr", "gwg"]) assert.match(hinweise(2026, IST, [laptop({ abschreibung, netto: "700,00", steuer: "133,00" })]), /Seit wann.*bricht ab/);
    assert.equal(ustva("2026-Q1", IST, [laptop({ kaufAlsKleinunternehmer: true })]).vorauszahlungCent, 0);
    // Mit Verkauf im selben Jahr hängen 380 € Vorsteuer an der Antwort.
    bricht(() => ustva("2026-Q1", IST, [laptop({ abgang: imMaerz({}) })]), /„kaufAlsKleinunternehmer“ fehlt/);
    // 2025 fertig bezahlt: Nur über 1.000 € kann noch § 15a UStG kommen.
    const alt = { rechnungsdatum: "2025-12-20", zahlungsdatum: "2025-12-20" };
    assert.doesNotMatch(hinweise(2026, IST, [laptop(alt)]), annahme);
    assert.match(hinweise(2026, IST, [laptop({ ...alt, netto: "6000,00", steuer: "1140,00" })]), annahme);
  });

  it("§ 44 Abs. 3 UStDV: über 6.000 € im Jahr gehört die Berichtigung in die Voranmeldung", () => {
    // 31.000 / 5 = 6.200 € im vollen Jahr, 30.000 / 5 = 6.000 €. Im Jahr des Endes nur 6 von 12 Monaten: 3.100 €.
    const b = (netto: string, steuer: string, tag = "2025-07-10"): Felder => maschine(netto, steuer, false, undefined, am(tag));
    const text = (gut: Felder): string => leseBuchhaltung(datei(2026, KLEIN, [gut])).hinweise.join("\n");
    assert.match(text(b("163157,89", "31000,00")), /2026 mehr als 6\.000,00 € sein.*Voranmeldung/);
    assert.match(text(b("157894,74", "30000,00")), /gehört in die Umsatzsteuererklärung für 2026/);
    assert.match(text(b("163157,89", "31000,00", "2021-07-10")), /gehört in die Umsatzsteuererklärung für 2026/);
  });

  it("Entnahme nach mangelhafter Rechnung: offen, mit möglichem Betrag", () => {
    const b = (rest: Felder, kauf: Felder = {}): Felder => maschine("4000,00", "760,00", undefined, { art: "entnahme", datum: "2026-03-31", teilwert: "3000,00", ...rest }, { vorsteuerabzug: false, ...kauf });
    bricht(() => euer(2026, IST, [b({})]), /„keineVorsteuerWeil“ fehlt/);
    const mangel = b({ keineVorsteuerWeil: "rechnung", einkaufspreis: "3000,00" });
    assert.equal(ustva("2026-Q1", IST, [mangel]).vorauszahlungCent, 0);
    assert.match(hinweise(2026, IST, [mangel]), /Offen ist.*570,00 € sein, 19 % vom Einkaufspreis/);
    assert.match(hinweise(2026, IST, [b({ keineVorsteuerWeil: "rechnung" })]), /19 % vom heutigen Einkaufspreis/);
    assert.match(hinweise(2026, IST, [b({ keineVorsteuerWeil: "andere-gruende" })]), /kostet keine Umsatzsteuer/);
    assert.match(hinweise(2026, IST, [b({}, { kaufAlsKleinunternehmer: true })]), /kostet keine Umsatzsteuer/);
  });

  it("§ 15a UStG am Ende des Zeitraums und bei einjähriger Nutzungsdauer", () => {
    const kauf = (tag: string, rest: Felder): Felder => anlage(tag, { netto: "10000,00", steuer: "1900,00", vorsteuerabzug: false, kaufAlsKleinunternehmer: false, abschreibung: "linear", nutzungsdauerJahre: 5, ...rest });
    const am = (datum: string, rest: Felder = {}): Felder => ({ abgang: verkauf({ datum, zahlungsdatum: datum, keineVorsteuerWeil: "andere-gruende", ...rest }) });
    // Zeitraum 01/2021 bis 12/2025. Verkauf im Dezember: 1 von 12 Monaten, also 8,3 %, und 1.900 / 60 = 31,67 €. Im November sind es 16,7 %.
    euer(2025, IST, [kauf("2021-01-10", am("2025-12-20"))]);
    bricht(() => euer(2025, IST, [kauf("2021-01-10", am("2025-11-20"))]), /§ 15a Abs\. 8/);
    // Nach einem Wechsel ist das ganze Jahr geändert.
    bricht(() => euer(2025, IST, [kauf("2021-01-10", { ...am("2025-12-20", { keineVorsteuerWeil: undefined }), kaufAlsKleinunternehmer: true })]), /§ 15a Abs\. 8/);
    // Ein Jahr Nutzungsdauer: 1 von 12 Monaten, aber 13.300 / 12 = 1.108 € sind mehr als 1.000 €.
    bricht(() => euer(2025, IST, [kauf("2025-01-10", { ...am("2025-12-20"), netto: "70000,00", steuer: "13300,00", nutzungsdauerJahre: 1 })]), /§ 15a Abs\. 8/);
    const digital = (tag: string): Felder => kauf(tag, { ...am("2026-01-20"), abschreibung: "digital-1-jahr", nutzungsdauerJahre: undefined });
    assert.match(hinweise(2026, IST, [digital("2022-01-10")]), /Offen: .*fünf Jahre/);
    bricht(() => euer(2026, IST, [digital("2025-03-10")]), /§ 15a Abs\. 8/);
    assert.match(hinweise(2026, IST, [kauf("2021-01-10", am("2026-05-20"))]), /beginnt mit der ersten Nutzung/);
  });

  it("Verschrottung: Der strittige Betrag steht dabei", () => {
    const b = maschine("6000,00", "1140,00", false, { art: "verschrottung", datum: "2026-03-31" }, gemischt({ verteilungJahre: 5 }));
    assert.match(euer(2026, IST, [b]).hinweise.join(), /5\.100,00 € ist ganz abgezogen.*2\.040,00 € \(40 %\)/);
  });

  it("Fahrzeuge, Gebäude, Raten: Frage an der Buchung, kein Abbruch", () => {
    const fragen = (text: string, rest: Felder = {}, abgang?: Felder): string =>
      hinweise(2026, IST, [maschine("5000,00", "950,00", false, abgang, { text, ...rest })]).split("\n").filter((h) => /nichts zu tun/.test(h)).join("\n");
    for (const text of ["VW Caddy", "Pkw", "Lieferwagen", "E-Bike", "Elektroauto", "Anhänger 750 kg", "Gabelstapler", "Lastenrad", "Golf", "E-Scooter", "VW-Bus", "Mercedes-Benz C 200", "Pkw-Kauf", "Kfz-Anschaffung", "Auto-Kauf", "Audi-A4", "VW-T6"]) assert.match(fragen(text), /ein Fahrzeug/, text);
    for (const text of ["Lagerhalle", "Garage", "Grundstück am Hafen", "Gartenhaus", "Haus-Kauf", "Halle-Nord", "Garagen-Neubau"]) assert.match(fragen(text), /ein Gebäude/, text);
    for (const text of ["Fräse, 2. Rate", "Kamera auf Raten", "Drucker, Anzahlung", "Fräse, Raten-Zahlung"]) assert.match(fragen(text), /Raten bezahlt/, text);
    for (const text of ["Kamera", "Servierwagen", "Werkstattwagen", "Rollcontainer", "Autoradio", "Laptop", "PC-Gehäuse", "Laborwaage", "Druckerei-Presse", "Vanille-Rührer", "Generator", "Operationsleuchte", "Kombi-Drucker", "Auto-Fokus-Objektiv", "USB-Bus-Adapter", "Haus-Alarmanlage"]) assert.equal(fragen(text), "", text);
    // Ohne passendes Wort zählen Betrag und Nutzungsdauer.
    assert.match(fragen("Kauf Autohaus Muster", { netto: "30000,00", steuer: "5700,00", nutzungsdauerJahre: 6 }), /ein Gebäude|ein Fahrzeug/);
    assert.match(fragen("Kauf Nr. 7", { netto: "30000,00", steuer: "5700,00", nutzungsdauerJahre: 6 }), /ein Fahrzeug/);
    for (const nutzungsdauerJahre of [5, 8, 12]) assert.equal(fragen("Fräse", { netto: "30000,00", steuer: "5700,00", nutzungsdauerJahre }), "");
    assert.match(fragen("Objekt Nr. 7", { nutzungsdauerJahre: 33 }), /ein Gebäude/);
    assert.match(fragen("Kamera", {}, imMaerz({ zahlungsdatum: "2026-08-31" })), /mehreren Teilen oder Raten/);
    assert.match(fragen("Kamera", {}, imMaerz({ netto: "20000,00", steuer: "3800,00" })), /mehreren Teilen oder Raten/);
    assert.equal(fragen("Kamera", {}, imMaerz({ zahlungsdatum: "2026-04-15" })), "");
  });

  it("2027: Voranmeldung mit Verkauf, Entnahme und Statuswechsel", () => {
    const im = { datum: "2027-02-20", zahlungsdatum: "2027-02-25" };
    assert.equal(ustva("2027-Q1", IST, [kamera(verkauf(im))]).vorauszahlungCent, 171_00);
    // Für die Voranmeldung ist der Teilwert nicht nötig, der Einkaufspreis schon.
    const e = { art: "entnahme", datum: "2027-02-20", einkaufspreis: "1000,00" };
    assert.equal(ustva("2027-Q1", IST, [kamera(e)]).vorauszahlungCent, 190_00);
    assert.equal(ustva("2027-Q1", IST, [kamera(e, { kaufAlsKleinunternehmer: true })]).vorauszahlungCent, 0);
    bricht(() => ustva("2027-Q1", IST, [maschine("6000,00", "1140,00", true, verkauf(im))]), /§ 15a Abs\. 8/);
    bricht(() => ustva("2027-Q1", IST, [maschine("6000,00", "1140,00", undefined, verkauf(im))]), /„kaufAlsKleinunternehmer“ fehlt/);
    bricht(() => ustva("2027-Q1", { ...KLEIN, gesamtumsatzVorjahr: "10000,00" }, [maschine("6000,00", "1140,00", false, { ...ohneSteuer("3000,00"), ...im })]), /Finanzamt zurück/);
  });

  it("Monatsverlauf: Erlös, Entnahme und Restbuchwert stehen im richtigen Monat", () => {
    const { buchhaltung } = leseBuchhaltung(datei(2026, IST, [kamera(verkauf({ zahlungsdatum: "2026-06-03" })), kamera(entnahme({ datum: "2026-08-31" }))]));
    const v = monatsverlauf(buchhaltung, berechneEuer(buchhaltung));
    // Mai: Restbuchwert 1.900. Juni: 1.071. August: Entnahme 1.190, Restbuchwert 2.400 − 800. Ohne Monat: Abschreibung 500 + 800.
    assert.deepEqual([4, 5, 7].map((m) => v.monate[m]), [{ einnahmenCent: 0, ausgabenCent: 1900_00 }, { einnahmenCent: 1071_00, ausgabenCent: 0 }, { einnahmenCent: 1190_00, ausgabenCent: 1600_00 }]);
    assert.deepEqual(v.ohneMonat, { einnahmenCent: 0, ausgabenCent: 1300_00 });
  });

  it("Beispiel Filmwerkstatt", () => {
    const { buchhaltung } = leseBuchhaltung(readFileSync(resolve(import.meta.dirname, "../../../beispiel/abgang-2026.json"), "utf8"));
    assert.equal(berechneEuer(buchhaltung).gewinnCent, 1940_00);
    assert.deepEqual([1, 2, 3, 4].map((q) => berechneVoranmeldung(buchhaltung, `2026-Q${q}`).vorauszahlungCent), [760_00, 171_00, 76_00, 0]);
  });

  it("alle Kombinationen: Abbruch mit Meldung oder stimmige Rechnung über alle Jahre", () => {
    const formen: Felder[] = [{ abschreibung: "linear", nutzungsdauerJahre: 3 }, { abschreibung: "digital-1-jahr" }, { abschreibung: "gwg", nutzungsdauerJahre: 3 }];
    const nutzungen: (Felder | null)[] = [null, ...["betrieb", "privat"].flatMap((einkommensteuer) => ["ganz", "anteilig", "keine"].map((umsatzsteuer) => ({
      gegenstand: "geraet", betrieblichProzent: einkommensteuer === "betrieb" ? 60 : 40, einkommensteuer, umsatzsteuer,
    })))];
    const faelle = ["regel-19", "regel-7", "steuerfrei-mit-vorsteuer", "steuerfrei-ohne-vorsteuer", "eu-lieferung", "eu-leistung", "ausland", "13b-kunde-schuldet", "kleinunternehmer", "kein-umsatz"];
    const satz: Record<string, number> = { "regel-19": 19, "regel-7": 7 };
    const kaufdaten = ["2025-01-15", "2026-03-20"];
    const abgangsdaten = ["2025-12-31", "2026-03-20", "2026-05-10", "2027-02-01"];
    let gerechnet = 0;
    let abgebrochen = 0;
    for (const besteuerung of ["ist", "soll", "kleinunternehmer"]) for (const form of formen) for (const nutzung of nutzungen)
    for (const kauffall of ["inland-19", "inland-7", "ohne-umsatzsteuer", "eu-erwerb-19"]) for (const vorsteuerabzug of kauffall.startsWith("inland") ? [true, false] : [true])
    for (const kauf of kaufdaten) for (const datum of abgangsdaten) {
      if (datum < kauf || (vorsteuerabzug === false && nutzung !== null && nutzung["umsatzsteuer"] !== "keine")) continue;
      const kaufsteuer = kauffall === "inland-19" ? 133_00 : kauffall === "inland-7" ? 49_00 : 0;
      const verteilung = nutzung?.["umsatzsteuer"] === "ganz" ? { verteilungJahre: 3 } : {};
      const abgaenge: Felder[] = [
        ...faelle.flatMap((f) => (f === "regel-19" ? ["2025-12-31", "2026-06-30", null] : ["2026-06-30"]).map((zahlungsdatum) => {
          const s = satz[f] ?? 0;
          const beleg = nutzung?.["umsatzsteuer"] === "anteilig" ? { brutto: "238,00" } : { netto: "200,00", ...(s > 0 ? { steuer: `${s * 2},00` } : {}) };
          return { art: "verkauf", datum, steuerfall: f, ...beleg, zahlungsdatum, ...(f.startsWith("eu-") ? { ustIdKunde: "ATU12345678", rechnungsdatum: datum } : {}) };
        })),
        { art: "entnahme", datum, teilwert: "300,00", einkaufspreis: "310,00" },
        { art: "verschrottung", datum },
        { art: "verlust", datum, beiPrivaterNutzung: true },
        { art: "verlust", datum, beiPrivaterNutzung: false },
      ];
      for (const abgang of abgaenge) {
        for (const jahr of [2025, 2026]) {
          const anteil = nutzung?.["umsatzsteuer"] === "anteilig" && Number(kauf.slice(0, 4)) < jahr ? { umsatzsteuerProzent: 40 } : {};
          const b = anlage(kauf, { gruppe: "buero", steuerfall: kauffall, netto: "700,00", ...(kaufsteuer ? { steuer: `${kaufsteuer / 100},00` } : {}), vorsteuerabzug, kaufAlsKleinunternehmer: besteuerung === "kleinunternehmer", ...form, ...(nutzung ? { gemischteNutzung: { ...nutzung, ...verteilung, ...anteil } } : {}), abgang });
          const firma = { ...IST, umsatzsteuer: besteuerung, umsatzsteuerSeit: "immer", ...(besteuerung === "kleinunternehmer" ? { gesamtumsatzVorjahr: "1000,00" } : {}) };
          const fall = JSON.stringify({ besteuerung, ...b });
          let gelesen;
          try {
            gelesen = leseBuchhaltung(datei(jahr, firma, [b])).buchhaltung;
          } catch (f) {
            assert.ok(f instanceof SteuernFehler && f.meldungen.length > 0, fall);
            abgebrochen++;
            continue;
          }
          const e = berechneEuer(gelesen);
          gerechnet++;
          const gut = e.anlageverzeichnis[0];
          if (gut) assert.equal((gut.zugangCent || gut.buchwertAnfangCent) - gut.afaCent - gut.abgangCent, gut.buchwertEndeCent, fall);
          for (const a of [gut?.afaCent, gut?.abgangCent, gut?.buchwertEndeCent]) assert.ok(a === undefined || a >= 0, fall);
          if (gut && Number(datum.slice(0, 4)) <= jahr) assert.equal(gut.buchwertEndeCent, 0, fall);
          const c = (s: string): number => [...e.einnahmen, ...e.ausgaben].find((p) => p.schluessel === s)?.betragCent ?? 0;
          const imBetrieb = nutzung?.["einkommensteuer"] !== "privat";
          if (!imBetrieb || Number(datum.slice(0, 4)) !== jahr) assert.equal(c("restbuchwerte"), 0, fall);
          if (abgang["art"] === "verlust" && abgang["beiPrivaterNutzung"]) assert.ok(c("nutzungsentnahme") >= c("restbuchwerte"), fall);
          const andererStand = abgang["art"] === "verkauf" && Number(datum.slice(0, 4)) !== jahr;
          if (besteuerung === "kleinunternehmer" && !andererStand) assert.equal(c("vereinnahmteUmsatzsteuer"), 0, fall);
          // Dieselbe Umsatzsteuer in EÜR und Voranmeldungen, wenn beide im selben Jahr entstehen.
          const sofort = abgang["art"] !== "verkauf" || besteuerung === "ist";
          // Bezahlt vor und verkauft nach einem Wechsel: Der Zeitraum der Zahlung bricht ab.
          const wechsel = abgang["steuerfall"] === "kleinunternehmer" && jahr === 2026 && datum > "2027";
          if (sofort && besteuerung !== "kleinunternehmer" && !wechsel) {
            const summe = [1, 2, 3, 4].flatMap((q) => berechneVoranmeldung(gelesen, `${jahr}-Q${q}`).positionen)
              .filter((p) => p.kennzahl === "81" || p.kennzahl === "86").reduce((x, p) => x + p.summeAnteileCent * (p.kennzahl === "81" ? 0.19 : 0.07), 0);
            assert.ok(Math.abs(summe - c("vereinnahmteUmsatzsteuer")) <= 2, `${fall} ${jahr}: ${summe} statt ${c("vereinnahmteUmsatzsteuer")}`);
          }
        }
      }
    }
    assert.ok(gerechnet > 1000 && abgebrochen > 1000, `${gerechnet} gerechnet, ${abgebrochen} abgebrochen`);
  });
});
