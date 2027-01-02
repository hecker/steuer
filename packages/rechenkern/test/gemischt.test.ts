import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { berechneEuer, berechneVoranmeldung, leseBuchhaltung } from "../src/index.ts";
import { IST, KLEIN, anlage, ausgabe, bricht, datei, euer, kz, kzEuer, ustva } from "./hilfe.ts";

type Felder = Record<string, unknown>;
const nutzung = (rest: Felder): Felder => ({ gegenstand: "geraet", betrieblichProzent: 60, einkommensteuer: "betrieb", umsatzsteuer: "ganz", ...rest });
const laptop = (tag: string, g: Felder, rest: Felder = {}): Felder =>
  anlage(tag, { netto: "1200,00", steuer: "228,00", abschreibung: "digital-1-jahr", gemischteNutzung: nutzung(g), ...rest });
const vertrag = (prozent: number, rest: Felder = {}): Felder =>
  ausgabe("inland-19", "2026-03-10", { netto: "40,00", steuer: "7,60", kategorie: "telekommunikation", gemischteNutzung: { gegenstand: "vertrag", betrieblichProzent: prozent }, ...rest });

test("Laptop ganz zugeordnet: volle Vorsteuer, Privatnutzung je Monat versteuert, Entnahme in der EÜR", () => {
  const kauf = [laptop("2026-02-10", { verteilungJahre: 5 })];
  // Privat 40 % von 1.200 = 480, verteilt auf 60 Monate = 8 je Monat. Im 1. Quartal Februar und März.
  assert.deepEqual(kz(ustva("2026-Q1", IST, kauf)), { 81: "16", 66: "228,00", 83: "-224,96" });
  assert.deepEqual(kz(ustva("2026-Q2", IST, kauf)), { 81: "24", 83: "4,56" });
  assert.match(ustva("2026-Q2", IST, kauf).hinweise.join(), /24,00 € für die private Nutzung/);
  // 11 Monate * 8 = 88, davon 19 % = 16,72. Entnahme 480 + 16,72.
  const e = euer(2026, IST, kauf);
  const werte = kzEuer(e);
  assert.deepEqual([werte["108"], werte["140"], werte["122"], werte["130"], werte["185"]], ["480,00", "16,72", "496,72", "1200,00", "228,00"]);
  assert.equal(e.gewinnCent, 48000 + 1672 - 120000 - 22800);
  assert.equal(e.einnahmen.find((p) => p.kennzahl === "108")?.zeile, 21);
});

test("Laptop ganz zugeordnet: im zweiten Jahr nur noch die Umsatzsteuer, mit dem Anteil dieses Jahres", () => {
  const alt = [laptop("2025-02-10", { verteilungJahre: 5, betrieblichProzent: 70 })];
  // 30 % von 1.200 = 360, je Monat 6, zwölf Monate 72, davon 19 % = 13,68
  assert.deepEqual(kz(ustva("2026-Q1", IST, alt)), { 81: "18", 83: "3,42" });
  const werte = kzEuer(euer(2026, IST, alt));
  assert.deepEqual([werte["108"], werte["140"], werte["122"], werte["130"]], [undefined, "13,68", "13,68", undefined]);
  // Verteilung über ein Jahr: Februar 2025 bis Januar 2026
  assert.equal(kz(ustva("2026-Q1", IST, [laptop("2025-02-10", { verteilungJahre: 1 })]))["81"], "40");
});

test("Verteilung beginnt nach § 45 UStDV: Kauf bis zum 16. mit dem Kaufmonat, sonst einen Monat später", () => {
  const grundlage = (tag: string) => kz(ustva("2026-Q1", IST, [laptop(tag, { verteilungJahre: 5 })]))["81"];
  assert.equal(grundlage("2026-02-16"), "16");
  assert.equal(grundlage("2026-02-17"), "8");
});

test("Unter 500 € netto wird nicht verteilt", () => {
  const handy = (rest: Felder = {}) => anlage("2026-02-10", { netto: "400,00", steuer: "76,00", abschreibung: "gwg", gemischteNutzung: nutzung({ betrieblichProzent: 75, ...rest }) });
  assert.deepEqual(kz(ustva("2026-Q1", IST, [handy()])), { 81: "100", 66: "76,00", 83: "-57,00" });
  assert.equal(kz(ustva("2026-Q2", IST, [handy()]))["81"], undefined);
  const werte = kzEuer(euer(2026, IST, [handy()]));
  assert.deepEqual([werte["132"], werte["108"], werte["140"], werte["122"]], ["400,00", "100,00", "19,00", "119,00"]);
  bricht(() => ustva("2026-Q1", IST, [handy({ verteilungJahre: 5 })]), /erst ab 500,00 €/);
});

test("Laptop anteilig zugeordnet: Vorsteuer nur betrieblich, der Rest gehört zu den Kosten", () => {
  const kauf = [laptop("2026-02-10", { umsatzsteuer: "anteilig" })];
  assert.deepEqual(kz(ustva("2026-Q1", IST, kauf)), { 66: "136,80", 83: "-136,80" }); // 60 % von 228
  // Kosten 1.200 + 91,20 = 1.291,20, davon 40 % privat = 516,48
  const werte = kzEuer(euer(2026, IST, kauf));
  assert.deepEqual([werte["130"], werte["108"], werte["122"], werte["185"], werte["140"]], ["1291,20", "516,48", "516,48", "136,80", undefined]);
  // Im Folgejahr zählt für die Kosten der beim Kauf zugeordnete Teil
  const alt = (g: Felder) => laptop("2025-01-05", { umsatzsteuer: "anteilig", ...g }, { abschreibung: "linear", nutzungsdauerJahre: 3 });
  assert.equal(kzEuer(euer(2026, IST, [alt({ umsatzsteuerProzent: 60, betrieblichProzent: 75 })]))["108"], "107,60"); // 430,40 * 25 %
  bricht(() => euer(2026, IST, [alt({})]), /umsatzsteuerProzent/);
  bricht(() => euer(2026, IST, [alt({ umsatzsteuerProzent: 60, betrieblichProzent: 55 })]), /nicht unterstützt/);
});

test("Gerät bleibt privat: nur der betriebliche Teil der Abschreibung zählt, ohne Anlage AVEÜR", () => {
  const geraet = (g: Felder, rest: Felder = {}) => anlage("2026-07-01", { netto: "900,00", steuer: "171,00", abschreibung: "linear", nutzungsdauerJahre: 3, gemischteNutzung: nutzung({ betrieblichProzent: 30, einkommensteuer: "privat", umsatzsteuer: "anteilig", ...g }), ...rest });
  // Vorsteuer 30 % von 171 = 51,30. Kosten 1.019,70, AfA 6 von 36 Monaten = 169,95, davon 30 % = 50,985
  const e = euer(2026, IST, [geraet({})]);
  assert.deepEqual(kzEuer(e), { 183: "50,99", 185: "51,30", 123: "50,99" });
  assert.equal(e.anlageverzeichnis.length, 0);
  assert.deepEqual(kzEuer(euer(2026, IST, [geraet({ umsatzsteuer: "keine" })])), { 183: "53,55", 123: "53,55" }); // 1.071 / 6 * 30 %
  const kaum = euer(2026, IST, [geraet({ betrieblichProzent: 9, umsatzsteuer: "keine" })]);
  assert.deepEqual(kzEuer(kaum), {});
  assert.match(kaum.hinweise.join(), /weniger als 10 %/);
});

test("Kleinunternehmer: Kosten brutto, keine Umsatzsteuer auf die Privatnutzung", () => {
  const werte = kzEuer(euer(2026, KLEIN, [laptop("2026-02-10", { umsatzsteuer: "keine" }), vertrag(50)]));
  assert.deepEqual(werte, { 108: "571,20", 130: "1428,00", 280: "23,80", 122: "571,20", 412: "1428,00", 414: "1428,00", 490: "1428,00" });
  bricht(() => euer(2026, KLEIN, [laptop("2026-02-10", { verteilungJahre: 5 })]), /Kleinunternehmer ziehen keine Vorsteuer ab/);
});

test("Laufende Kosten: Vorsteuer und Kosten nur betrieblich, unter 10 % privat zählen die Kosten ganz", () => {
  assert.deepEqual(kz(ustva("2026-Q1", IST, [vertrag(50)])), { 66: "3,80", 83: "-3,80" });
  const e = euer(2026, IST, [vertrag(50)]);
  assert.deepEqual(kzEuer(e), { 280: "20,00", 185: "3,80" });
  assert.match(e.hinweise.join(), /beträgt 23,80 €/); // 47,60 − 20,00 − 3,80
  assert.deepEqual(kzEuer(euer(2026, IST, [vertrag(95)])), { 280: "40,38", 185: "7,22" });
  assert.deepEqual(kzEuer(euer(2026, IST, [vertrag(90)])), { 280: "36,00", 185: "6,84" });
  assert.deepEqual(kzEuer(euer(2026, IST, [vertrag(50, { vorsteuerabzug: false })])), { 280: "23,80" });
  bricht(() => euer(2026, IST, [vertrag(9)]), /nicht abziehbar/);
  bricht(() => euer(2026, IST, [vertrag(50, { kategorie: "miete" })]), /Kategorie „miete“ nicht unterstützt/);
  bricht(() => euer(2026, IST, [vertrag(50, { steuerfall: "13b-eu-19", steuer: "0,00" })]), /§ 13b Abs\. 5/);
});

test("Grenzen der Zuordnung: 50 %, 10 % und die Folgen für das Betriebsvermögen", () => {
  const pruefe = (g: Felder, rest: Felder = {}, tag = "2026-02-10") => leseBuchhaltung(datei(2026, IST, [laptop(tag, { umsatzsteuer: "keine", ...g }, rest)]));
  bricht(() => pruefe({ betrieblichProzent: 51, einkommensteuer: "privat" }), /gehört das Gerät ganz zum Betrieb/);
  for (const einkommensteuer of ["privat", "betrieb"]) for (const betrieblichProzent of [10, 50]) pruefe({ betrieblichProzent, einkommensteuer });
  assert.match(pruefe({ betrieblichProzent: 50 }).hinweise.join(), /Zuordnung zum Betrieb freiwillig/);
  bricht(() => pruefe({ betrieblichProzent: 9 }), /bleibt das Gerät in der Einkommensteuer privat/);
  pruefe({ betrieblichProzent: 9 }, {}, "2025-02-10"); // später gesunken: bleibt im Betrieb
  bricht(() => pruefe({ betrieblichProzent: 9, einkommensteuer: "privat", umsatzsteuer: "anteilig" }), /aus dem Kauf keine Vorsteuer/);
  bricht(() => pruefe({ betrieblichProzent: 30, einkommensteuer: "privat" }, { netto: "700,00", steuer: "133,00", abschreibung: "gwg" }), /Sofortabzug/);
});

test("Gemischte Nutzung: nicht unterstützte und unvollständige Angaben brechen ab", () => {
  const mit = (g: Felder, rest: Felder = {}, firma: Felder = IST) => () => leseBuchhaltung(datei(2026, firma, [laptop("2026-02-10", g, rest)]));
  bricht(mit({ gegenstand: "fahrzeug" }), /Fahrzeuge werden nicht unterstützt/);
  bricht(mit({ gegenstand: "arbeitszimmer" }), /Räume werden hier nicht unterstützt/);
  bricht(() => leseBuchhaltung(datei(2026, IST, [vertrag(50, { gemischteNutzung: { gegenstand: "fahrzeug", betrieblichProzent: 50 } })])), /Fahrzeuge werden nicht unterstützt/);
  bricht(mit({}), /„verteilungJahre“ fehlt/);
  bricht(mit({ verteilungJahre: 5 }, { abschreibung: "linear", nutzungsdauerJahre: 3 }), /muss 3 sein/);
  bricht(mit({ verteilungJahre: 5, betrieblichProzent: 100 }), /1 bis 99/);
  bricht(mit({ verteilungJahre: 5 }, { gruppe: "immateriell" }), /Software/);
  bricht(mit({ verteilungJahre: 5 }, { steuerfall: "ohne-umsatzsteuer", steuer: "0,00" }), /Ohne abziehbare Vorsteuer/);
  bricht(mit({ umsatzsteuer: "anteilig", umsatzsteuerProzent: 60 }), /erst in den Jahren nach dem Kauf/);
  bricht(mit({ verteilungJahre: 5 }, {}, { ...IST, rechtsform: "gmbh" }), /nur bei Einzelunternehmen/);
  bricht(mit({ einkommensteuer: undefined, verteilungJahre: 5 }), /„einkommensteuer“ ist nicht angegeben/);
});

test("Beispiel mit gemischter Nutzung: Ergebnisse wie in beispiel/README.md", () => {
  const { buchhaltung } = leseBuchhaltung(readFileSync(resolve(import.meta.dirname, "../../../beispiel/gemischt-2026.json"), "utf8"));
  const v = berechneVoranmeldung(buchhaltung, "2026-Q1");
  assert.deepEqual(kz(v), { 81: "5016", 66: "285,00", 83: "668,04" });
  const e = berechneEuer(buchhaltung);
  // Privates Handy: 833,00 brutto - 53,20 Vorsteuer = 779,80
  assert.ok(e.hinweise.some((h) => /„a02“.*779,80 €.*privatentnahme/.test(h)));
  assert.deepEqual([e.summeEinnahmen.eingabe, e.summeAusgaben.eingabe, e.gewinnCent], ["6446,72", "1556,99", 488973]);
});

test("Ganz zugeordnet, später unter 10 % betrieblich: Die Zuordnung bleibt, die Privatnutzung wird weiter versteuert", () => {
  for (const einkommensteuer of ["betrieb", "privat"]) {
    // Kauf 2025 mit 40 %, 2026 nur noch 9 %. Privat 91 % von 1.200 = 1.092, je Monat 18,20. Im Quartal 54,60, im Jahr 218,40, davon 19 % = 41,50.
    const alt = [laptop("2025-02-10", { verteilungJahre: 5, betrieblichProzent: 9, einkommensteuer })];
    assert.equal(kz(ustva("2026-Q1", IST, alt))["81"], "54");
    const e = euer(2026, IST, alt);
    assert.deepEqual([kzEuer(e)["140"], kzEuer(e)["122"]], ["41,50", "41,50"]);
    assert.match(leseBuchhaltung(datei(2026, IST, alt)).hinweise.join(), /im Jahr des Kaufs mindestens 10 %/);
  }
  // Beim Kauf gilt die Grenze.
  bricht(() => ustva("2026-Q1", IST, [laptop("2026-02-10", { verteilungJahre: 5, betrieblichProzent: 9, einkommensteuer: "privat" })]), /aus dem Kauf keine Vorsteuer/);
  bricht(() => ustva("2026-Q1", IST, [laptop("2025-02-10", { umsatzsteuer: "anteilig", umsatzsteuerProzent: 9, betrieblichProzent: 9, einkommensteuer: "privat" })]), /aus dem Kauf keine Vorsteuer/);
});

test("Privates Gerät, ganz zugeordnet: Die Umsatzsteuer auf die Privatnutzung ist auch ohne Abschreibung eine Entnahme", () => {
  // Privat 60 % von 1.200 = 720, je Monat 12, zwölf Monate 144, davon 19 % = 27,36
  const e = euer(2026, IST, [laptop("2025-02-10", { verteilungJahre: 5, betrieblichProzent: 40, einkommensteuer: "privat" })]);
  assert.deepEqual(kzEuer(e), { 140: "27,36", 122: "27,36" });
  assert.equal(e.gewinnCent, 2736);
  assert.doesNotMatch(e.hinweise.join(), /keine Entnahmen und Einlagen/);
});

test("Handy als GWG: Der Sofortabzug verkürzt die Verteilung der Privatnutzung nicht", () => {
  const handy = (verteilungJahre: number, rest: Felder) => [anlage("2026-01-10", { netto: "700,00", steuer: "133,00", abschreibung: "gwg", gemischteNutzung: nutzung({ verteilungJahre }), ...rest })];
  bricht(() => euer(2026, IST, handy(1, {})), /„nutzungsdauerJahre“ fehlt.*Sofortabzug.*6\.13\.2\.2/);
  bricht(() => euer(2026, IST, handy(1, { nutzungsdauerJahre: 5 })), /muss 5 sein/);
  // Privat 40 % von 700 = 280, auf fünf Jahre 56 je Jahr, davon 19 % = 10,64. Sofortabzug 700, Privatanteil 280.
  const werte = kzEuer(euer(2026, IST, handy(5, { nutzungsdauerJahre: 5 })));
  assert.deepEqual([werte["132"], werte["108"], werte["140"], werte["122"]], ["700,00", "280,00", "10,64", "290,64"]);
  assert.equal(kz(ustva("2026-Q1", IST, handy(5, { nutzungsdauerJahre: 5 })))["81"], "14"); // 4,67 je Monat, zusammen 14,00
});

test("Privates Gerät unter 10 %: Seite und Programm nennen die offene Frage", () => {
  // Laptop 1.000 netto, 9 %: Das Programm zieht nichts ab. Nach R 4.7 Abs. 1 Satz 2 EStR wären es 9 % von 1.190 = 107,10.
  const e = euer(2026, IST, [laptop("2026-02-10", { betrieblichProzent: 9, einkommensteuer: "privat", umsatzsteuer: "keine" }, { netto: "1000,00", steuer: "190,00" })]);
  assert.deepEqual(kzEuer(e), {});
  assert.match(e.hinweise.join(), /amtlich nicht eindeutig/);
  for (const jahr of [2025, 2026]) {
    const seite = readFileSync(resolve(import.meta.dirname, `../../../docs/steuerwissen/laptop-handy-privat-und-geschaeftlich-${jahr}.md`), "utf8");
    assert.match(seite, /\*\*Offen:\*\* Unter 10 %.*nicht eindeutig.*zieht dann nichts ab/);
  }
});
