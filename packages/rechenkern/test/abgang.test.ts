import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { berechneEuer, berechneVoranmeldung, leseBuchhaltung, offeneZahlungen, monatsverlauf, SteuernFehler } from "../src/index.ts";
import { IST, KLEIN, anlage, bricht, datei, einnahme, euer, kz, kzEuer, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;

/** Kamera für 3.600 € netto, Januar 2025, 3 Jahre: 100 € Abschreibung im Monat, Buchwert Ende 2025 2.400 €. */
const kamera = (abgang: Felder | undefined, rest: Felder = {}): Felder =>
  anlage("2025-01-15", { gruppe: "andere", netto: "3600,00", steuer: "684,00", abschreibung: "linear", nutzungsdauerJahre: 3, ...rest, ...(abgang ? { abgang } : {}) });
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
    const b = kamera(verkauf({ steuerfall: "kleinunternehmer", netto: "900,00", steuer: undefined }));
    // 4.284 / 36 = 119 im Monat. 5 × 119 = 595, Rest 4.284 − 17 × 119 = 2.261.
    const k = kzEuer(euer(2026, KLEIN, [b]));
    assert.deepEqual([k["102"], k["130"], k["135"], k["111"], k["140"]], ["900,00", "595,00", "2261,00", undefined, undefined]);
    assert.match(hinweise(2026, KLEIN, [b]), /Zeile 19[\s\S]*nicht eindeutig/);
    assert.match(hinweise(2026, KLEIN, [b]), /schon beim Kauf Kleinunternehmer/);
    leseBuchhaltung(datei(2026, KLEIN, [einnahme("kleinunternehmer", "2026-02-01", { netto: "99000,00" }), kamera(verkauf({ steuerfall: "kleinunternehmer", netto: "2000,00", steuer: undefined }))]));
    bricht(() => euer(2026, KLEIN, [kamera(verkauf())]), /passt nicht zu Kleinunternehmern/);
    // Keine Umsatzsteuer auf die Entnahme.
    assert.equal(kzEuer(euer(2026, KLEIN, [kamera(entnahme({ einkaufspreis: undefined }))]))["122"], "1000,00");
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
    const b = anlage("2025-01-15", { steuerfall: "eu-erwerb-19", netto: "3600,00", abschreibung: "linear", nutzungsdauerJahre: 3, abgang: entnahme() });
    assert.equal(kz(ustva("2026-Q2", IST, [b]))["81"], "1000");
  });

  it("Verkauf ins EU-Ausland und Ausfuhr", () => {
    const eu = kamera(verkauf({ steuerfall: "eu-lieferung", steuer: undefined, ustIdKunde: "ATU12345678", rechnungsdatum: "2026-06-02" }));
    assert.equal(kz(ustva("2026-Q2", IST, [eu]))["41"], "900");
    bricht(() => ustva("2026-Q2", IST, [kamera(verkauf({ steuerfall: "eu-lieferung", steuer: undefined }))]), /USt-IdNr[\s\S]*„rechnungsdatum“ nötig/);
    assert.equal(kz(ustva("2026-Q2", IST, [kamera(verkauf({ steuerfall: "steuerfrei-mit-vorsteuer", steuer: undefined }))]))["43"], "900");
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
          const b = anlage(kauf, { gruppe: "buero", steuerfall: kauffall, netto: "700,00", ...(kaufsteuer ? { steuer: `${kaufsteuer / 100},00` } : {}), vorsteuerabzug, ...form, ...(nutzung ? { gemischteNutzung: { ...nutzung, ...verteilung, ...anteil } } : {}), abgang });
          const firma = { ...IST, umsatzsteuer: besteuerung, ...(besteuerung === "kleinunternehmer" ? { gesamtumsatzVorjahr: "1000,00" } : {}) };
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
          if (besteuerung === "kleinunternehmer") assert.equal(c("vereinnahmteUmsatzsteuer"), 0, fall);
          // Dieselbe Umsatzsteuer in EÜR und Voranmeldungen, wenn beide im selben Jahr entstehen.
          const sofort = abgang["art"] !== "verkauf" || besteuerung === "ist";
          if (sofort && besteuerung !== "kleinunternehmer") {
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
