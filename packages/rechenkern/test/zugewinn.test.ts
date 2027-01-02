import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { berechneZugewinnausgleich } from "../src/index.ts";
import { bricht } from "./hilfe.ts";

const HEUTE = "2027-01-02";
const BEISPIEL = readFileSync(join(import.meta.dirname, "../../../beispiel/zugewinn-2027.json"), "utf8");
// Die Tests ändern einzelne Felder der rohen Datei.
type Roh = ReturnType<typeof JSON.parse>;
const beispiel = (aendere: (d: Roh) => void = () => {}): Roh => {
  const d = JSON.parse(BEISPIEL);
  aendere(d);
  return d;
};
/** Ohne Geschenke und Zahlungen, Preise um 24,5 % gestiegen: A hat 800.000 €, B 100.000 € Zugewinn */
const einfach = (aendere: (d: Roh) => void = () => {}): Roh => beispiel((d) => {
  d.personen[1].ende = "124900,00";
  Object.assign(d, { geschenke: [], vereinbart: null, zahlungen: [], stundung: null });
  aendere(d);
});
const rechne = (d: Roh, heute = HEUTE) => berechneZugewinnausgleich(JSON.stringify(d), heute);
const immobilie = (aendere: (z: Roh) => void): Roh => beispiel((d) => aendere(d.zahlungen[1]));
const anteile = (aendere: (z: Roh) => void): Roh => beispiel((d) => aendere(d.zahlungen[2]));

test("Zugewinn: Anspruch mit Preisanpassung", () => {
  // A: 849.800 - 40.000 × 1,245 = 800.000. B: 124.900 - 20.000 × 1,245 = 100.000. Hälfte von 700.000.
  const e = rechne(einfach());
  assert.deepEqual(e.zugewinnCent, [80_000_000, 10_000_000]);
  assert.equal(e.forderungCent, 35_000_000);
  assert.deepEqual([e.zahlt, e.bekommt, e.begrenzt, e.offenCent], ["Lena Sommer", "Jonas Sommer", false, 35_000_000]);
  // Andere Reihenfolge, gleiches Ergebnis
  const um = rechne(einfach((d) => d.personen.reverse()));
  assert.deepEqual([um.zahlt, um.forderungCent], ["Lena Sommer", 35_000_000]);
});

test("Zugewinn: Beispiel mit Geschenk, Geld, Wohnung und Anteilen", () => {
  const e = rechne(beispiel());
  // (800.000 + 60.000 - 100.000) / 2 - 60.000
  assert.equal(e.forderungCent, 32_000_000);
  assert.deepEqual([e.bezahltCent, e.offenCent, e.ueberAnspruchCent, e.verzichtCent], [30_000_000, 2_000_000, 0, 0]);
  // 150.000 - 110.000 + 14.000 - 1.000
  assert.equal(e.immobilien[0]?.verkauf?.gewinnCent, 5_300_000);
  // 50.000 - 2.500 - 500, davon 60 %
  assert.deepEqual([e.anteile[0]?.nach, e.anteile[0]?.gewinnCent, e.anteile[0]?.steuerpflichtigCent], ["§ 17", 4_700_000, 2_820_000]);
  assert.equal(e.geschenke?.aenderungBis, null);
});

test("Zugewinn: amtliches Beispiel zu § 1380 BGB (H E 5.1 (5) ErbStH)", () => {
  const d = (steuer: string) => einfach((x) => {
    x.personen = [{ name: "A", anfang: "0,00", dazu: [], ende: "2200000,00" }, { name: "B", anfang: "0,00", dazu: [], ende: "700000,00" }];
    x.geschenke = [{ was: "Geld", von: "A", am: "2022-04-01", wert: "300000,00", nochDa: "200000,00", steuer }];
    delete x.preisindexEnde;
  });
  const e = rechne(d("0,00"));
  assert.deepEqual(e.zugewinnCent, [250_000_000, 50_000_000]);
  assert.equal(e.forderungCent, 70_000_000);
  // Die Steuer erlischt 2027, Änderung bis Ende 2031
  assert.deepEqual([rechne(d("4711,00")).geschenke?.steuerCent, rechne(d("4711,00")).geschenke?.aenderungBis], [471_100, "2031-12-31"]);
});

test("Zugewinn: Schulden am Anfang und Grenze nach § 1378 Abs. 2 BGB", () => {
  const stand = (ende: string) => einfach((d) => { d.personen = [{ name: "A", anfang: "-200000,00", dazu: [], ende }, { name: "B", anfang: "0,00", dazu: [], ende: "0,00" }]; });
  // Zugewinn 50.000 + 249.000 = 299.000, Hälfte 149.500, aber nur 50.000 da
  assert.deepEqual([rechne(stand("50000,00")).zugewinnCent[0], rechne(stand("50000,00")).forderungCent, rechne(stand("50000,00")).begrenzt], [29_900_000, 5_000_000, true]);
  // Genau an der Grenze: (x + 249.000) / 2 = x bei x = 249.000
  assert.deepEqual([rechne(stand("249000,00")).forderungCent, rechne(stand("249000,00")).begrenzt], [24_900_000, false]);
  // Weniger Schulden als am Anfang ist ein Zugewinn, aber ohne Vermögen gibt es nichts zu zahlen
  assert.equal(rechne(stand("-10000,00")).forderungCent, 0);
});

test("Zugewinn: Verlust zählt als null, gleicher Zugewinn ergibt keinen Anspruch", () => {
  const verlust = rechne(einfach((d) => { d.personen[1].ende = "-5000,00"; }));
  assert.deepEqual([verlust.zugewinnCent[1], verlust.forderungCent], [0, 40_000_000]);
  const gleich = rechne(einfach((d) => { d.personen[1].ende = "824900,00"; }));
  assert.deepEqual([gleich.zahlt, gleich.forderungCent], [null, 0]);
  bricht(() => rechne(einfach((d) => { d.personen[1].ende = "824900,00"; d.vereinbart = "1000,00"; })), /keinen Anspruch.*Schenkung/);
});

test("Zugewinn: Bei der Scheidung zählt der Tag des Antrags, auch für die Preise", () => {
  const e = rechne(einfach((d) => {
    d.beginn = "2015-06-05";
    d.ende = { durch: "scheidung", stichtag: "2024-11-04", beendetAm: "2026-02-10" };
    d.personen = [{ name: "A", anfang: "94500,00", dazu: [], ende: "319300,00" }, { name: "B", anfang: "0,00", dazu: [], ende: "0,00" }];
    delete d.preisindexEnde;
  }));
  // Index 2015 94,5 und 2024 119,3: Anfang 119.300, Zugewinn 200.000
  assert.equal(e.forderungCent, 10_000_000);
  assert.equal(e.jahr, 2026);
  assert.match(e.hinweise.join(" "), /nur mit Notar oder vor Gericht/);
  assert.doesNotMatch(e.hinweise.join(" "), /geplant|noch nicht rechtskräftig/);
  bricht(() => rechne(einfach((d) => { d.ende = { durch: "scheidung", stichtag: "2027-03-15", beendetAm: "2027-03-15" }; })), /rechtskräftig/);
});

test("Zugewinn: Geplante Scheidung zählt das Vermögen am Tag der Zustellung, Geld davor kann eine Schenkung sein", () => {
  const scheidung = (stichtag: string, zahlungen: Roh[] = []) => rechne(einfach((d) => {
    Object.assign(d, { ende: { durch: "scheidung", stichtag, beendetAm: "2027-03-15" }, zahlungen });
    if (stichtag < "2026") delete d.preisindexEnde;
  }));
  const zugestellt = scheidung("2025-11-10", [{ art: "geld", betrag: "50000,00" }]);
  assert.equal(zugestellt.geplant, true);
  const text = zugestellt.hinweise.join(" ");
  assert.match(text, /Tag, an dem der Antrag zugestellt wird \(§ 1384 BGB\), hier der 10\.11\.2025\./);
  assert.doesNotMatch(text, /genau an diesem Tag|Auch er ist erst geplant/);
  assert.match(text, /erst, wenn die Scheidung rechtskräftig ist.*Geld, das vorher fließt, kann zuerst eine Schenkung sein/);
  assert.ok(zugestellt.quellen.some((q) => q.titel.startsWith("§ 29 Abs. 1 Nr. 3 ErbStG")));
  assert.match(scheidung("2027-02-01").hinweise.join(" "), /hier der 01\.02\.2027\. Auch er ist erst geplant/);
  const vertrag = rechne(einfach()).hinweise.join(" ");
  assert.match(vertrag, /genau an diesem Tag/);
  assert.doesNotMatch(vertrag, /§ 1384|rechtskräftig/);
});

test("Zugewinn: Preisindex fehlt, ist schon bekannt oder passt nicht", () => {
  bricht(() => rechne(einfach((d) => { delete d.preisindexEnde; })), /„preisindexEnde“ fehlt/);
  bricht(() => rechne(einfach((d) => { d.preisindexEnde = "2,1"; })), /preisindexEnde/);
  bricht(() => rechne(einfach((d) => { d.ende.stichtag = d.ende.beendetAm = "2025-03-17"; })), /weglassen/);
  // Den Jahreswert 2026 gibt es noch nicht, das Programm rät ihn nicht.
  bricht(() => rechne(einfach((d) => { d.personen[1].dazu = [{ am: "2026-05-04", betrag: "1000,00" }]; })), /Jahreswert der Verbraucherpreise für 2026/);
  bricht(() => rechne(einfach((d) => { d.ende.stichtag = d.ende.beendetAm = "2028-03-15"; })), /2028 wird nicht unterstützt/);
});

test("Zugewinn: mehr oder weniger vereinbart als der Anspruch", () => {
  const mehr = rechne(einfach((d) => { d.vereinbart = "350000,01"; }));
  assert.deepEqual([mehr.ueberAnspruchCent, mehr.verzichtCent], [1, 0]);
  const weniger = rechne(einfach((d) => { d.vereinbart = "0,00"; }));
  assert.deepEqual([weniger.ueberAnspruchCent, weniger.verzichtCent], [0, 35_000_000]);
  assert.match(mehr.hinweise.join(" "), /grundsätzlich keine Schenkung.*in erster Linie um das Erbe/);
  assert.match(weniger.hinweise.join(" "), /grundsätzlich keine Schenkung.*schon geltend gemacht/);
  bricht(() => rechne(beispiel((d) => { d.vereinbart = "320000,01"; })), /vielleicht geschenkt oder ein Verzicht/);
  bricht(() => rechne(beispiel((d) => { d.zahlungen[0].betrag = "120000,01"; })), /höher als der Ausgleich/);
  bricht(() => rechne(beispiel((d) => { d.zahlungen[0].betrag = "120000,00"; })), /bleibt nichts offen/);
});

test("Zugewinn: Zehn Jahre enden am Samstag vor Pfingsten", () => {
  // Kauf 15.05.2017: Ende Samstag, 15.05.2027. Pfingstmontag ist der 17.05., der nächste Werktag also der 18.05. Sicher frei ist erst der 19.05.
  const am = (tag: string) => rechne(immobilie((z) => {
    z.objekt.erwerb.vertragAm = "2017-05-15";
    Object.assign(z, { vertragAm: tag, uebergangAm: "2027-06-01" });
  })).immobilien[0]?.verkauf;
  assert.deepEqual([am("2027-05-14")?.stand, am("2027-05-14")?.gewinnCent], ["steuerpflichtig", 5_300_000]);
  for (const tag of ["2027-05-16", "2027-05-17", "2027-05-18"]) bricht(() => am(tag), /Wochenende oder Feiertag/);
  assert.deepEqual([am("2027-05-19")?.stand, am("2027-05-19")?.gewinnCent], ["frist-vorbei", 0]);
});

test("Zugewinn: nur der halbe Anteil am Haus wird übertragen, selbst bewohnt ist frei", () => {
  const e = rechne(immobilie((z) => { z.objekt.anteil = { zaehler: 1, nenner: 2 }; }));
  // Preis ist der angerechnete Betrag, Kosten für das ganze Objekt je zur Hälfte: 150.000 - 55.000 + 7.000 - 500
  assert.deepEqual([e.immobilien[0]?.verkauf?.preisCent, e.immobilien[0]?.verkauf?.gewinnCent], [15_000_000, 10_150_000]);
  const frei = rechne(immobilie((z) => { z.objekt.teile[0].nutzung = [{ ab: "2019-07-01", art: "eigen" }]; }));
  assert.equal(frei.immobilien[0]?.verkauf?.stand, "selbst-bewohnt");
});

test("Zugewinn: Anteile an der Grenze von 1 % und mit Verlust", () => {
  const mit = (hoechster: string, kosten = "2500,00") => rechne(anteile((z) => Object.assign(z, { nennbetrag: "247,00", hoechsterAnteil: hoechster, anschaffungskosten: kosten }))).anteile[0];
  assert.deepEqual([mit("1")?.nach, mit("1")?.steuerpflichtigCent], ["§ 17", 2_820_000]);
  assert.deepEqual([mit("0,999999")?.nach, mit("0,999999")?.gewinnCent, mit("0,999999")?.steuerpflichtigCent], ["§ 20", 4_700_000, null]);
  assert.deepEqual([mit("1", "60000,00")?.gewinnCent, mit("1", "60000,00")?.steuerpflichtigCent], [-1_050_000, null]);
  bricht(() => rechne(anteile((z) => { z.hoechsterAnteil = "9,99"; })), /kleiner als der übertragene Anteil/);
  // Vor 2009 erworben und unter 1 %: kein Gewinn nach § 20 EStG, sondern Abbruch
  bricht(() => rechne(anteile((z) => { Object.assign(z, { nennbetrag: "247,00", hoechsterAnteil: "0,99" }); z.ausschluss.vor2009 = true; })), /vor dem 01\.01\.2009.*nicht zu den Kapitalerträgen.*§ 52 Abs\. 28 Satz 11/);
});

test("Zugewinn: Stundung und Rückkehr in die Zugewinngemeinschaft", () => {
  assert.match(rechne(beispiel((d) => { d.stundung = "verzinst"; })).hinweise.join(" "), /Zinsen auf den offenen Betrag muss Jonas Sommer versteuern/);
  const zurueck = rechne(einfach((d) => { d.ende.danach = "wieder-zugewinn"; }));
  assert.match(zurueck.hinweise.join(" "), /wirklich beendet.*Missbrauch/);
  assert.match(zurueck.offeneRechtsfragen.join(" "), /Wie lange die Gütertrennung/);
});

test("Zugewinn: Geschenke, die das Programm nicht rechnet", () => {
  const geschenk = (aendere: (d: Roh) => void) => () => rechne(beispiel((d) => { Object.assign(d, { vereinbart: null, zahlungen: [], stundung: null }); aendere(d); }));
  // Hälfte des Unterschieds: (800.000 + G - 100.000) / 2 = G bei G = 700.000
  const hoehe = (wert: string) => geschenk((d) => { Object.assign(d.geschenke[0], { wert, nochDa: "0,00" }); d.personen[1].ende = "124900,00"; });
  assert.equal(hoehe("700000,00")().forderungCent, 0);
  bricht(hoehe("700000,02"), /höher als der Ausgleich/);
  bricht(geschenk((d) => { d.geschenke[0].von = "Jonas Sommer"; }), /höher als der Ausgleich|schuldet keinen/);
  bricht(geschenk((d) => { d.geschenke.push({ ...d.geschenke[0], von: "Jonas Sommer" }); }), /beide Richtungen/);
  bricht(geschenk((d) => { d.geschenke[0].nochDa = "60000,01"; }), /höher als „wert“/);
  bricht(geschenk((d) => { d.geschenke[0].am = "2019-01-01"; }), /nicht zwischen Beginn und Ende/);
  bricht(geschenk((d) => { d.personen[0] = { ...d.personen[0], anfang: "-800000,00", ende: "100000,00" }; }), /und es gibt Geschenke/);
});

test("Zugewinn: Sachen vor dem Ende, über den Jahreswechsel und mit falschen Feldern", () => {
  bricht(() => rechne(immobilie((z) => { z.vertragAm = "2027-03-14"; })), /IX R 4\/26/);
  bricht(() => rechne(anteile((z) => { z.vertragAm = z.uebergangAm = "2027-03-14"; })), /IX R 4\/26/);
  bricht(() => rechne(immobilie((z) => { z.uebergangAm = "2028-01-02"; })), /verschiedenen Jahren/);
  bricht(() => rechne(immobilie((z) => { z.objekteInFuenfJahren = 4; })), /gewerblicher Grundstückshandel/);
  bricht(() => rechne(immobilie((z) => { z.objekt.verkauf = null; })), /„verkauf“ weglassen/);
  bricht(() => rechne(beispiel((d) => { d.zahlungen[0].art = "aktien"; })), /nicht unterstützt/);
  bricht(() => rechne(einfach((d) => { d.ende.beendetAm = "2027-04-01"; })), /am Tag der Unterschrift beim Notar/);
  bricht(() => rechne(einfach((d) => { d.beginn = "1957-01-01"; })), /01\.07\.1958/);
  bricht(() => rechne(einfach((d) => { d.personen.pop(); })), /genau zwei/);
  bricht(() => rechne(einfach((d) => { d.tippfehler = 1; })), /tippfehler/);
});

test("Zugewinn: Gerichtsurteile, Geschenke an Kinder und keine doppelten Hinweise", () => {
  bricht(() => rechne(immobilie((z) => { z.vertragAm = "2027-03-14"; })), /FG Niedersachsen.*9 K 170\/24/);
  bricht(() => rechne(immobilie((z) => { z.ausschluss.ohneAnrechnung = true; })), /FG Münster.*8 K 901\/23 E.*IX R 10\/26/);
  bricht(() => rechne(beispiel((d) => { d.ausschluss.vermoegenVermindert = true; })), /ohne dass der andere einverstanden war.*gemeinsam an die Kinder, zählen nicht dazu/);
  const { hinweise } = rechne(beispiel());
  assert.equal(hinweise.filter((h) => h.includes("vor der Unterschrift")).length, 1);
  assert.equal(hinweise.filter((h) => h.includes("nur mit Notar über")).length, 1);
  assert.ok(hinweise.includes("Auch Immobilien (§ 311b BGB) und GmbH-Anteile (§ 15 Abs. 3 GmbHG) gehen nur mit Notar über."));
});

test("Zugewinn: Jeder Ausschluss bricht ab, jede Frage ist Pflicht", () => {
  const orte: ((d: Roh) => Roh)[] = [(d) => d.ausschluss, (d) => d.zahlungen[1].ausschluss, (d) => d.zahlungen[2].ausschluss];
  for (const ort of orte) for (const frage of Object.keys(ort(beispiel()))) {
    bricht(() => rechne(beispiel((d) => { ort(d)[frage] = true; })), /Nicht unterstützt/);
    bricht(() => rechne(beispiel((d) => { delete ort(d)[frage]; })), new RegExp(`„${frage}“ fehlt`));
  }
});
