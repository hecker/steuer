/** Alle Beträge sind von Hand gerechnet. Namen und Zahlen sind erfunden. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import {
  type Gesamtbild, berechneAusschuettung, berechneEinkommensteuer, berechneGesamtbild, berechneGewerbesteuererklaerung, berechneGmbh, berechneHolding, berechneVoranmeldung, leseAbschlussangaben, leseBuchhaltung,
  leseEinkommensteuer, leseGewerbesteuerangaben, leseHolding,
} from "../src/index.ts";

type Objekt = Record<string, any>;
const HEUTE = "2027-01-02";
const ICH = "Tilda Kranichfeld (erfunden)", MOEBEL = "Kranichfeld Möbelbau (erfunden)", HOLDING = "Kranichfeld Holding GmbH (erfunden)", GMBH = "Moorlicht Werkstatt GmbH (erfunden)";
const wurzel = new URL("../../../beispiel/gesamtbild-steuern/", import.meta.url);
const inhalt = (pfad: string): string => readFileSync(new URL(pfad, wurzel), "utf8");
const pfade = (readdirSync(wurzel, { recursive: true }) as string[]).map((p) => p.replaceAll("\\", "/")).filter((p) => p.endsWith(".json"));

/** Das Beispiel, mit Änderungen je Datei. null nimmt sie heraus, ein neuer Pfad kommt dazu. */
function rechne(anders: Record<string, null | ((d: Objekt) => void) | string> = {}, heute = HEUTE): Gesamtbild {
  const dateien = [...new Set([...pfade, ...Object.keys(anders)])].flatMap((pfad) => {
    const wie = anders[pfad];
    if (wie === null) return [];
    if (typeof wie === "string") return [{ pfad, text: wie }];
    const d = JSON.parse(inhalt(pfad)) as Objekt;
    wie?.(d);
    return [{ pfad, text: JSON.stringify(d) }];
  });
  return berechneGesamtbild(dateien, heute, 2026);
}
const zeilen = (g: Gesamtbild) => g.steuern.zeilen.map((z) => [z.akte, z.steuer, z.betragCent]);
const offen = (g: Gesamtbild): string => g.steuern.offen.map((o) => `${o.akte} | ${o.steuer} | ${o.grund}`).join("\n");
const bild = (d: Objekt): Objekt => d["gesamtbild"] as Objekt;

test("Gehalt, Gewerbe, Holding und GmbH: jede Steuer einmal, Person und Firmen getrennt", () => {
  const { steuern } = rechne();
  assert.deepEqual(steuern.offen, []);
  assert.deepEqual(zeilen(rechne()), [
    // Lohn 30.000 - 1.230, Gewinn 52.000 - 14.000. Ab: Rente 2.790, Krankenkasse 96 % von 2.500, Pflege 700, Pauschbetrag 36. Zu versteuern 60.844.
    // § 32a EStG 2026: z = 4,3045; (173,10 z + 2.397) z + 1.034,87 = 14.560. Ab: 4 x 472 nach § 35 EStG.
    [ICH, "Einkommensteuer", 12_672_00],
    [ICH, "Solidaritätszuschlag", 0],
    // (38.000 - 24.500) x 3,5 % = 472, x 400 %
    [MOEBEL, "Gewerbesteuer", 1_888_00],
    // 8.000 x 25 % = 2.000, davon 5,5 % = 110
    [ICH, `Kapitalertragsteuer und Soli auf die Ausschüttung von ${HOLDING}`, 2_110_00],
    // 5 % von 20.000 - 600 = 400. Die einbehaltenen 5.275 der GmbH stehen nirgends, sie sind nur angerechnet.
    [HOLDING, "Körperschaftsteuer", 60_00],
    [HOLDING, "Solidaritätszuschlag", 3_30],
    [HOLDING, "Gewerbesteuer", 56_00],
    // 60.000 - 12.000 - 2.000 - 6.000 = 40.000. Die Ausschüttung ist kein Aufwand.
    [GMBH, "Körperschaftsteuer", 6_000_00],
    [GMBH, "Solidaritätszuschlag", 330_00],
    [GMBH, "Gewerbesteuer", 5_600_00],
  ]);
  assert.deepEqual([steuern.person, steuern.firmen, steuern.gesamt].map((t) => [t.summeCent, t.bisherCent]), [[16_670_00, 16_670_00], [12_049_30, 12_049_30], [28_719_30, 28_719_30]]);
  assert.deepEqual(steuern.vorlaeufig, []);
  assert.match(steuern.nichtEnthalten.join("\n"), /Umsatzsteuer.*\nVorauszahlungen, Lohnsteuer/);
});

test("Die Summe stimmt mit den einzelnen Rechnungen überein", () => {
  const est = berechneEinkommensteuer(leseEinkommensteuer(inhalt("tilda/einkommensteuer-2026.json")), ["tilda/anlage-n-2026.json", "moebelbau/buchungen-2026.json", "moebelbau/gewerbesteuer-2026.json"].map(inhalt), HEUTE);
  const gewst = berechneGewerbesteuererklaerung(leseBuchhaltung(inhalt("moebelbau/buchungen-2026.json")).buchhaltung, leseGewerbesteuerangaben(inhalt("moebelbau/gewerbesteuer-2026.json")));
  const [ausschuettung] = berechneAusschuettung(inhalt("holding/ausschuettung-2026.json"), HEUTE).gesellschafter;
  const firmen = [berechneHolding(leseHolding(inhalt("holding/holding-2026.json"))), berechneGmbh(leseBuchhaltung(inhalt("moorlicht/buchungen-2026.json")).buchhaltung, leseAbschlussangaben(inhalt("moorlicht/abschluss-2026.json")))];
  const person = est.einkommensteuerCent + est.solidaritaetszuschlagCent + gewst.gewerbesteuerCent + ausschuettung!.kapitalertragsteuerCent + ausschuettung!.solidaritaetszuschlagCent + ausschuettung!.kirchensteuerCent;
  const firma = firmen.reduce((s, f) => s + f.koerperschaftsteuer.koerperschaftsteuer + f.koerperschaftsteuer.solidaritaetszuschlag + f.gewerbesteuer.gewerbesteuer, 0);
  const { steuern } = rechne();
  assert.deepEqual([steuern.person.summeCent, steuern.firmen.summeCent, steuern.gesamt.summeCent], [person, firma, person + firma]);
});

test("Geldflüsse: je Richtung und Art eine Zeile, jede Zahlung einmal", () => {
  const fluesse = (g: Gesamtbild) => g.geldfluesse.map((f) => [f.von, f.an, f.art, f.anzahl, f.summeCent]);
  const g = rechne();
  assert.deepEqual(fluesse(g), [
    [HOLDING, ICH, "ausschuettung", 1, 5_890_00], [MOEBEL, ICH, "entnahme", 1, 18_000_00], [GMBH, MOEBEL, "rechnung", 1, 2_380_00], [GMBH, HOLDING, "ausschuettung", 1, 14_725_00],
  ]);
  assert.match(g.geldfluesse[1]!.folge, /du selbst, keine Steuer/);
  // Nur der Empfänger hat sie eingetragen, und zwei Zahlungen werden eine Zeile.
  const nurEmpfaenger = rechne({ "moorlicht/akte.json": (d) => { d["zahlungen"] = d["zahlungen"].filter((z: Objekt) => z["art"] !== "rechnung"); }, "moebelbau/akte.json": (d) => { d["zahlungen"].push({ ...d["zahlungen"][0], am: "2026-08-03", betrag: "119,00" }); } });
  assert.deepEqual(fluesse(nurEmpfaenger).find((f) => f[2] === "rechnung"), [GMBH, MOEBEL, "rechnung", 2, 2_499_00]);
  // Gezahlt am 31.12.2026, angekommen am 02.01.2027: Es zählt der Tag des Zahlers.
  const wechsel = rechne({ "moebelbau/akte.json": (d) => { d["zahlungen"][1].am = "2026-12-31"; }, "tilda/akte.json": (d) => { d["zahlungen"][1].am = "2027-01-02"; } });
  assert.equal(fluesse(wechsel).filter((f) => f[2] === "entnahme").length, 1);
});

test("Fehlt ein Ergebnis, steht es als offen da und nie als 0", () => {
  for (const [datei, muster, akte] of [
    ["tilda/einkommensteuer-2026.json", /Einkommensteuerdatei 2026 fehlt/, ICH], ["tilda/anlage-n-2026.json", /fehlt im Ordner: die Datei für die Anlage N/, ICH], ["moebelbau/buchungen-2026.json", /die Buchungsdatei von Kranichfeld Möbelbau/, ICH],
    ["holding/holding-2026.json", /Die Holdingdatei 2026 fehlt/, HOLDING], ["moorlicht/abschluss-2026.json", /Die Abschlussdatei 2026 fehlt/, GMBH], ["holding/ausschuettung-2026.json", /5\.890,00 € bekommen, die Ausschüttungsdatei/, ICH],
  ] as const) {
    const g = rechne({ [datei]: null });
    assert.match(offen(g), muster, datei);
    assert.equal(g.steuern.gesamt.summeCent, null, datei);
    assert.ok(g.steuern.gesamt.bisherCent > 0 && g.steuern.gesamt.bisherCent < 28_719_30, datei);
    assert.equal(akte === ICH ? g.steuern.person.summeCent : g.steuern.firmen.summeCent, null, datei);
    // Die andere Seite bleibt vollständig.
    assert.equal(akte === ICH ? g.steuern.firmen.summeCent : g.steuern.person.summeCent, akte === ICH ? 12_049_30 : 16_670_00, datei);
  }
  const g = rechne({ "moorlicht/abschluss-2026.json": (d) => { d["ausschluss"].liquidation = true; } });
  assert.match(offen(g), /„gmbh“ bricht ab: /);
  assert.match(offen(rechne({ "moebelbau/gewerbesteuer-2026.json": null })), /Einkommensteuer und Soli \| „est“ bricht ab.*\n.*Gewerbesteuer \| Die Gewerbesteuerdatei 2026 fehlt/);
  assert.match(offen(rechne({ "holding/kopie.json": inhalt("holding/holding-2026.json") })), /mehrere Dateien dieser Art für 2026/);
  assert.match(offen(rechne({ "holding/ausschuettung-2026.json": "{ \"format\": \"steuern-ausschuettung/1\", " })), /kein gültiges JSON/);
});

test("Gewerbesteuer: aus Hebesatz oder Bescheid, und Widerspruch zwischen zwei Dateien", () => {
  const mit = (gewerbesteuer: Objekt, datei = false): Gesamtbild => rechne({ "tilda/einkommensteuer-2026.json": (d) => { d["personen"][0].gewerbesteuer = gewerbesteuer; }, ...(datei ? {} : { "moebelbau/gewerbesteuer-2026.json": null }) });
  const geschaetzt = mit({ hebesatz: 400, hinzurechnungenOderKuerzungen: false });
  assert.deepEqual([geschaetzt.steuern.zeilen[2]!.betragCent, geschaetzt.steuern.zeilen[2]!.befehl, geschaetzt.steuern.person.summeCent], [1_888_00, "est", 16_670_00]);
  assert.match(geschaetzt.steuern.vorlaeufig.join("\n"), /nur aus dem Hebesatz geschätzt/);
  const g = mit({ hebesatz: 410, hinzurechnungenOderKuerzungen: false }, true);
  // 472 x 410 %
  assert.match(offen(g), /Zwei Werte: 1\.935,20 € in der Einkommensteuer, 1\.888,00 € laut/);
  const frei = rechne({ "tilda/akte.json": (d) => { bild(d)["betriebe"][0].taetigkeit = "freier-beruf"; }, "moebelbau/akte.json": (d) => { for (const j of d["jahre"]) j.stand.gewerbesteuer = { stand: "nicht-noetig", grund: "Freier Beruf" }; } });
  assert.match(offen(frei), /im Gesamtbild steht aber kein Gewerbe/);
});

test("Ausschüttungen müssen zu den Akten passen, und fremde Gesellschafter zählen nicht", () => {
  const betrag = (pfad: string, i: number, wert: string) => ({ [pfad]: (d: Objekt) => { d["zahlungen"][i].betrag = wert; } });
  assert.match(offen(rechne({ ...betrag("tilda/akte.json", 0, "5000,00"), ...betrag("holding/akte.json", 1, "5000,00") })), /bekommst du 2026 5\.890,00 €, in den Akten stehen 5\.000,00 €/);
  assert.match(offen(rechne({ ...betrag("holding/akte.json", 0, "14000,00"), ...betrag("moorlicht/akte.json", 1, "14000,00") })), /In den Akten stehen 14\.000,00 €, in der Holdingdatei kommen 14\.725,00 € an/);
  assert.match(offen(rechne({ "holding/ausschuettung-2026.json": (d) => { d["gesellschafter"][0].name = "Ole Fremd"; } })), /kein Gesellschafter mit dem Namen Tilda/);
  // Zwei zu gleichen Teilen: 4.000 für Tilda, davon 1.000 und 55
  const geteilt = rechne({
    "holding/ausschuettung-2026.json": (d) => { const [g] = d["gesellschafter"]; d["gesellschafter"] = [{ ...g, anteil: "12500,00", kirchenabfrage: "abgefragt" }, { ...g, name: "Ole Fremd", anteil: "12500,00", kirchenabfrage: "offen" }]; },
    ...betrag("tilda/akte.json", 0, "2945,00"), ...{ "holding/akte.json": (d: Objekt) => { d["zahlungen"][1].betrag = "2945,00"; } },
  });
  assert.equal(geteilt.steuern.zeilen.find((z) => z.befehl === "ausschuettung")?.betragCent, 1_055_00);
});

test("Kirche, Zinsen der eigenen Firma, Bank und Selbstbeschriebenes bleiben offen", () => {
  const g = rechne({ "tilda/einkommensteuer-2026.json": (d) => { d["personen"][0].kirchensteuerpflichtig = true; }, "tilda/akte.json": (d) => {
    Object.assign(bild(d), { einkuenfte: ["lohn", "kapital"], anderes: ["Preisgeld"], darlehen: [{ von: ICH, an: HOLDING, zinsen: true }] });
  } });
  assert.match(offen(g), /Kirchensteuer \| Die rechnet das Programm nicht/);
  assert.match(offen(g), /Zinsen von Kranichfeld Holding GmbH/);
  assert.match(offen(g), /was die Bank einbehalten hat/);
  assert.match(offen(g), /Steuer auf: Preisgeld/);
  assert.deepEqual([g.steuern.person.summeCent, g.steuern.person.bisherCent], [null, 16_670_00]);
  // Gehalt von der eigenen GmbH, aber kein Lohn angegeben
  const gehalt = rechne({ "tilda/akte.json": (d) => { bild(d)["einkuenfte"] = []; d["zahlungen"].push({ am: "2026-11-30", richtung: "von", partner: GMBH, art: "gehalt", betrag: "900,00" }); } });
  assert.match(offen(gehalt), /das Gehalt von Moorlicht Werkstatt GmbH.*„lohn“/);
});

test("Mehrere Betriebe, Akten ohne Platz, Schätzungen und ein laufendes Jahr", () => {
  const zweiter = JSON.parse(inhalt("moebelbau/akte.json")) as Objekt;
  Object.assign(zweiter, { name: "Zweitbetrieb", zahlungen: [] });
  for (const j of zweiter["jahre"]) { j.stand.umsatzsteuer = { stand: "nicht-noetig", grund: `Steht in der Umsatzsteuer von ${MOEBEL}` }; j.meldungen.voranmeldung = "keine"; }
  const text = JSON.stringify(zweiter);
  assert.match(offen(rechne({ "zweiter/akte.json": text })), /Zweitbetrieb \| Alle Steuern \| Diese Akte steht nicht im Gesamtbild/);
  const zwei = offen(rechne({ "zweiter/akte.json": text, "tilda/akte.json": (d) => { bild(d)["betriebe"].push({ akte: "Zweitbetrieb", taetigkeit: "gewerbe", gleichesFinanzamt: true }); } }));
  assert.match(zwei, /mehr als einem Betrieb rechnet das Programm die Einkommensteuer nicht/);
  assert.equal(zwei.match(/mehr als einem Betrieb rechnet das Programm die Gewerbesteuer nicht/g)?.length, 2);
  const geschaetzt = rechne({ "moorlicht/buchungen-2026.json": (d) => { d["buchungen"][1].schaetzungen = [{ felder: ["netto"], grund: "Rechnung fehlt", grundlage: "Angebot", ersetztDurch: "Rechnung" }]; } });
  assert.match(geschaetzt.steuern.vorlaeufig.join("\n"), /buchungen-2026\.json“ ist etwas geschätzt/);
  assert.equal(geschaetzt.steuern.gesamt.summeCent, 28_719_30);
  // Der 31.12. gehört noch zum Jahr.
  assert.deepEqual([rechne({}, "2026-12-31").steuern.vorlaeufig, rechne({}, "2027-01-01").steuern.vorlaeufig], [["2026 ist noch nicht vorbei."], []]);
});

test("Betrieb mit fest vermieteter Wohnung: Die steuerfreie Miete steht in derselben Voranmeldung", () => {
  const d = JSON.parse(inhalt("moebelbau/buchungen-2026.json")) as Objekt;
  const tag = "2026-05-04";
  d["buchungen"].push({ id: "m01", art: "einnahme", bereich: "vermietung", text: "Miete Wohnung", steuerfall: "steuerfrei-ohne-vorsteuer", vorschrift: "§ 4 Nr. 12", netto: "700,00", rechnungsdatum: tag, leistungsdatum: tag, zahlungsdatum: tag });
  d["buchungen"].find((b: Objekt) => b["id"] === "u01").davonVermietung = "0,00";
  const va = berechneVoranmeldung(leseBuchhaltung(JSON.stringify(d)).buchhaltung, "2026-Q2");
  // Kennzahl 48: steuerfreie Umsätze ohne Vorsteuerabzug. Zu zahlen bleibt 9.880 - 1.900.
  assert.match(JSON.stringify(va), /"48"/);
  assert.match(JSON.stringify(va), /798000/);
});
