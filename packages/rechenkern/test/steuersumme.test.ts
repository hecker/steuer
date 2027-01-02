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

/** Ein Widerspruch: steht als offen da, und es gibt keine Summe. */
function widerspruch(anders: Parameters<typeof rechne>[0], muster: RegExp): void {
  const g = rechne(anders);
  assert.match(offen(g), muster);
  assert.equal(g.steuern.gesamt.summeCent, null, String(muster));
}
type Anders = Parameters<typeof rechne>[0];
/** Mehrere Änderungen zusammen, auch an derselben Datei */
function und(...teile: Anders[]): Anders {
  const alle: NonNullable<Anders> = {};
  for (const [pfad, neu] of teile.flatMap((t) => Object.entries(t ?? {}))) {
    const alt = alle[pfad];
    alle[pfad] = typeof alt === "function" && typeof neu === "function" ? (d) => { alt(d); neu(d); } : neu;
  }
  return alle;
}
/** Trägt Erklärungen in die Akte von Tilda ein: von, an, art, wo, Betrag */
const erklaere = (...liste: [string, string, string, string, string][]): Anders => ({ "tilda/akte.json": (d) => { bild(d)["erklaerungen"] = liste.map(([von, an, art, wo, betrag]) => ({ jahr: 2026, von, an, art, wo, betrag, grund: "Erfundener Grund" })); } });
/** Ohne Erklärung offen, mit ihr gibt es die Summe, und die Erklärung steht da. Ein Cent daneben bleibt offen. */
function erklaerbar(anders: Anders, muster: RegExp, [von, an, art, wo, betrag]: [string, string, string, string, string], summeCent: number): void {
  widerspruch(anders, muster);
  const g = rechne(und(anders, erklaere([von, an, art, wo, betrag])));
  assert.deepEqual([offen(g), g.steuern.gesamt.summeCent, g.steuern.erklaert.length], ["", summeCent, 1]);
  assert.match(g.steuern.erklaert[0]!, /Grund: Erfundener Grund/);
  const daneben = betrag.replace(/\d$/, (z) => String((Number(z) + 1) % 10));
  assert.equal(rechne(und(anders, erklaere([von, an, art, wo, daneben]))).steuern.gesamt.summeCent, null, daneben);
}
const ohneArt = (art: string) => (d: Objekt): void => { d["zahlungen"] = d["zahlungen"].filter((z: Objekt) => z["art"] !== art); };

test("Private Ausschüttung nur in den Büchern der Holding, oder dort gar nicht", () => {
  const ohneAkten = { "tilda/akte.json": ohneArt("ausschuettung"), "holding/akte.json": (d: Objekt) => { d["zahlungen"].pop(); } };
  widerspruch({ ...ohneAkten, "holding/ausschuettung-2026.json": null }, /Holding GmbH \(erfunden\) bucht 2026 8\.000,00 € Ausschüttung\. Die Ausschüttungsdatei fehlt.*Wer hat das Geld bekommen/);
  widerspruch(ohneAkten, /bekommst du 2026 5\.890,00 €, in den Akten stehen 0,00 €/);
  // Umgekehrt: Akten und Ausschüttungsdatei kennen sie, die Holding bucht sie nicht. Bank 16.125 + 5.890 + 2.110.
  widerspruch({ "holding/holding-2026.json": (d) => { d["vorgaenge"] = d["vorgaenge"].filter((v: Objekt) => !["ausschuettung", "steuerzahlung"].includes(v["art"])); d["jahresende"].bank = "24125,00"; } }, /schüttet .* 8\.000,00 € aus, ihre Bücher nennen 0,00 €/);
});

test("Ausschüttung der GmbH an die Holding nur auf einer Seite", () => {
  const ohneAkten = { "moorlicht/akte.json": ohneArt("ausschuettung"), "holding/akte.json": (d: Objekt) => { d["zahlungen"].shift(); } };
  // Bank 16.125 - 14.725
  const ohneHolding = { "holding/holding-2026.json": (d: Objekt) => { d["vorgaenge"].shift(); d["jahresende"].bank = "1400,00"; } };
  widerspruch({ ...ohneAkten, ...ohneHolding }, /Laut Ausschüttungsdatei bekommt Kranichfeld Holding .* 20\.000,00 € vor Steuern, in der Holdingdatei stehen 0,00 €/);
  widerspruch({ ...ohneAkten, ...ohneHolding, "moorlicht/ausschuettung-2026.json": null }, /bucht 20\.000,00 € Ausschüttung, in der Holdingdatei stehen 0,00 €/);
  // Umgekehrt: Die GmbH bucht sie nicht. Bank 80.000 + 20.000.
  const ohneGmbh = { "moorlicht/abschluss-2026.json": (d: Objekt) => { d["ausschuettungen"] = []; d["geldkonten"][0].jahresende = "100000,00"; } };
  widerspruch({ ...ohneGmbh, "moorlicht/ausschuettung-2026.json": null }, /bucht 0,00 € Ausschüttung, in der Holdingdatei stehen 20\.000,00 €/);
  widerspruch(ohneGmbh, /20\.000,00 € aus, ihre Bücher nennen 0,00 €/);
  // Stimmt alles, braucht es die Ausschüttungsdatei der GmbH nicht.
  assert.equal(rechne({ "moorlicht/ausschuettung-2026.json": null }).steuern.gesamt.summeCent, 28_719_30);
});

/** 24.000 brutto von der eigenen GmbH, 18.000 netto. `wo` lässt Stellen weg. */
function gehalt({ akten = true, anlageN = "24000,00" as string | null, kosten = "24000,00" as string | null } = {}): Record<string, (d: Objekt) => void> {
  const zahlung = (richtung: string, partner: string) => ({ am: "2026-11-30", richtung, partner, art: "gehalt", betrag: "18000,00" });
  return {
    ...(akten ? { "tilda/akte.json": (d) => { d["zahlungen"].push(zahlung("von", GMBH)); }, "moorlicht/akte.json": (d) => { d["zahlungen"].push(zahlung("an", ICH)); } } : {}),
    ...(anlageN === null ? {} : { "tilda/anlage-n-2026.json": (d) => { const [b] = d["lohnsteuerbescheinigungen"]; d["lohnsteuerbescheinigungen"].push({ ...b, arbeitgeber: "Moorlicht Werkstatt GmbH", steuerklasse: 6, bruttoarbeitslohn: anlageN }); } }),
    ...(kosten === null ? {} : {
      "moorlicht/buchungen-2026.json": (d) => { d["buchungen"].push({ id: "g01", art: "ausgabe", text: "Löhne", kategorie: "personal", steuerfall: "ohne-umsatzsteuer", netto: kosten, steuer: "0,00", rechnungsdatum: "2026-11-30", leistungsdatum: "2026-11-30", zahlungsdatum: "2026-11-30" }); },
      "moorlicht/abschluss-2026.json": (d) => { d["geldkonten"][0].jahresende = `${80_000 - Number(kosten.replace(",", "."))},00`; },
    }),
  };
}

test("Gehalt von der eigenen GmbH: Akten, Anlage N und Personalkosten", () => {
  // Zu versteuern 84.844: 42 % - 11.135,63 = 24.498, ab 1.888 = 22.610, Soli 268,94. Gewerbesteuer 1.888, Ausschüttung 2.110. GmbH 16.000: 2.400 + 132 + 2.240. Holding 119,30.
  const g = rechne(gehalt());
  assert.deepEqual([offen(g), g.steuern.vorlaeufig, g.steuern.gesamt.summeCent], ["", [], 31_768_24]);
  widerspruch(gehalt({ anlageN: null }), /Gehalt 2026 von Moorlicht.* an Tilda.*: 18\.000,00 € netto laut Akten, 24\.000,00 € Löhne.*, 0,00 € brutto in deiner Anlage N\. Das passt nicht/);
  widerspruch(gehalt({ kosten: null }), /18\.000,00 € netto laut Akten, 0,00 € Löhne/);
  widerspruch(gehalt({ akten: false, kosten: null }), /0,00 € netto laut Akten, 0,00 € Löhne .*, 24\.000,00 € brutto/);
  widerspruch(gehalt({ akten: false }), /0,00 € netto laut Akten, 24\.000,00 € Löhne/);
  // Netto kann nie mehr sein als brutto.
  widerspruch(gehalt({ anlageN: "17000,00", kosten: "17000,00" }), /18\.000,00 € netto laut Akten, 17\.000,00 € Löhne/);
  widerspruch({ "tilda/anlage-n-2026.json": (d) => { d["lohnsteuerbescheinigungen"][0].arbeitgeber = "Kranichfeld Holding GmbH"; } }, /Mit Gehalt rechnet „holding“ nicht/);
  // Andere Angestellte: 2.000 von 26.000 Löhnen. GmbH 14.000: 2.100 + 115,50 + 1.960 statt 4.772.
  erklaerbar(gehalt({ kosten: "26000,00" }), /26\.000,00 € Löhne/, [GMBH, ICH, "gehalt", "zahler", "2000,00"], 31_171_74);
  // Pauschal versteuerter Minijob: Er steht in keiner Lohnsteuerbescheinigung. Person wie im Beispiel 16.670, GmbH 4.772, Holding 119,30.
  erklaerbar(gehalt({ anlageN: null }), /0,00 € brutto/, [GMBH, ICH, "gehalt", "empfaenger", "-24000,00"], 21_561_30);
  assert.match(rechne(und(gehalt({ anlageN: null }), erklaere([GMBH, ICH, "gehalt", "empfaenger", "-24000,00"]))).steuern.erklaert[0]!, /Gehalt: 24\.000,00 € fehlen in deiner Anlage N\. Grund/);
});

test("Rechnung zwischen Betrieb und GmbH muss bei beiden in den Büchern stehen", () => {
  const ohneBetrieb = { "moebelbau/buchungen-2026.json": (d: Objekt) => { d["buchungen"].shift(); } };
  const ohneAkten = { "moebelbau/akte.json": ohneArt("rechnung"), "moorlicht/akte.json": ohneArt("rechnung") };
  widerspruch(ohneBetrieb, /Möbelbau \(erfunden\) \| .*2\.380,00 € laut Akten, 2\.380,00 € in den Büchern von Moorlicht.*, 0,00 € in den Büchern von Kranichfeld Möbelbau/);
  widerspruch({ ...ohneBetrieb, ...ohneAkten }, /0,00 € laut Akten, 2\.380,00 € in den Büchern von Moorlicht/);
  // Bank 80.000 + 2.380
  const ohneGmbh = { "moorlicht/buchungen-2026.json": (d: Objekt) => { d["buchungen"] = d["buchungen"].filter((b: Objekt) => b["id"] !== "a02"); }, "moorlicht/abschluss-2026.json": (d: Objekt) => { d["geldkonten"][0].jahresende = "82380,00"; } };
  widerspruch(ohneGmbh, /2\.380,00 € laut Akten, 0,00 € in den Büchern von Moorlicht/);
  widerspruch({ ...ohneGmbh, ...ohneAkten }, /0,00 € in den Büchern von Moorlicht.*, 2\.380,00 € in den Büchern von Kranichfeld Möbelbau/);
  // Nur eine Akte nennt sie, oder der Text nennt den Namen nicht.
  assert.equal(rechne({ "moebelbau/akte.json": ohneArt("rechnung") }).steuern.gesamt.summeCent, 28_719_30);
  widerspruch({ "moebelbau/buchungen-2026.json": (d) => { d["buchungen"][0].text = "Regal"; } }, /zählt nur, was die andere Seite im Text nennt/);
  // Beide Bücher stimmen, die Akten schweigen: nachtragen oder erklären
  erklaerbar(ohneAkten, /0,00 € laut Akten, 2\.380,00 €/, [GMBH, MOEBEL, "rechnung", "akten", "-2380,00"], 28_719_30);
  // Die GmbH bucht die Rechnung schon, bezahlt ist sie erst im neuen Jahr. Möbelbau: Gewinn 35.620, Gewerbesteuer 11.100 x 3,5 % = 388, x 400 % = 1.552.
  // Zu versteuern 58.464, z = 4,0665: 13.644 - 1.552 = 12.092. Beides zusammen 13.644 statt 14.560 im Beispiel.
  erklaerbar(und(ohneAkten, ohneBetrieb, { "moorlicht/buchungen-2026.json": (d) => { d["buchungen"].find((b: Objekt) => b["id"] === "a02").zahlungsdatum = null; }, "moorlicht/abschluss-2026.json": ohneGmbh["moorlicht/abschluss-2026.json"] }),
    /2\.380,00 € in den Büchern von Moorlicht/, [GMBH, MOEBEL, "rechnung", "zahler", "2380,00"], 27_803_30);
});

test("Eine Sammelzahlung verdeckt keine fehlende Rechnung", () => {
  const sammel: Anders = { "moebelbau/buchungen-2026.json": (d) => { const [e] = d["buchungen"]; Object.assign(e, { netto: "1000,00", steuer: "190,00" }); d["buchungen"].push({ ...e, id: "e09" }); } };
  const zwei = rechne(sammel);
  assert.deepEqual([offen(zwei), zwei.steuern.gesamt.summeCent], ["", 28_719_30]);
  const tag = "2026-09-01", netto = { netto: "5000,00", steuer: "950,00", rechnungsdatum: tag, leistungsdatum: tag, zahlungsdatum: tag };
  // Bank 80.000 - 5.950
  const nurGmbh = und(sammel, { "moorlicht/buchungen-2026.json": (d) => { d["buchungen"].push({ id: "a09", art: "ausgabe", text: "Theke von Kranichfeld Möbelbau", kategorie: "waren", steuerfall: "inland-19", ...netto }); }, "moorlicht/abschluss-2026.json": (d) => { d["geldkonten"][0].jahresende = "74050,00"; } });
  widerspruch(nurGmbh, /2\.380,00 € laut Akten, 8\.330,00 € in den Büchern von Moorlicht.*, 2\.380,00 € in den Büchern von Kranichfeld Möbelbau/);
  const beide = und(nurGmbh, { "moebelbau/buchungen-2026.json": (d) => { d["buchungen"].push({ id: "e10", art: "einnahme", text: "Theke für Moorlicht Werkstatt GmbH", steuerfall: "regel-19", ...netto }); } });
  widerspruch(beide, /2\.380,00 € laut Akten, 8\.330,00 € .*, 8\.330,00 €/);
  // Gewinn 38.000 + 5.950: Gewerbesteuer 679 x 4 = 2.716, zu versteuern 66.794: 16.934 - 2.716 = 14.218. GmbH 35.000: 5.250 + 288,75 + 4.900. Dazu 2.110 und 119,30.
  const richtig = rechne(und(beide, { "moebelbau/akte.json": (d) => { d["zahlungen"].push({ am: tag, richtung: "von", partner: GMBH, art: "rechnung", betrag: "5950,00" }); } }));
  assert.deepEqual([offen(richtig), richtig.steuern.gesamt.summeCent], ["", 29_602_05]);
});

test("Miete für Januar am 30. Dezember: offen, bis der Mensch sie erklärt", () => {
  const monate = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-02`);
  const miete = (d: Objekt, am: string): void => { d["zahlungen"].push({ am, richtung: "an", partner: ICH, art: "miete", betrag: "500,00" }); };
  const grund = JSON.parse(readFileSync(new URL("../vermietung-2025.json", wurzel), "utf8")) as Objekt;
  const vermietung = {
    ...grund, jahr: 2026, gebaeude: { ...grund["gebaeude"], bisherAbgeschrieben: "4800,00" }, wohnungen: [{ ...grund["wohnungen"][0], vereinbarteWarmmiete: "500,00", ortsueblicheWarmmiete: "500,00" }], ausgaben: [], fahrten: [], erhaltung: [], erhaltungFrueher: [],
    einnahmen: [{ text: "Miete", art: "miete", betrag: "500,00", vonMonat: 1, bisMonat: 12 }],
  };
  // Der Text in der Vermietungsdatei muss die GmbH nennen.
  const mit = (...einnahmen: Objekt[]): string => JSON.stringify({ ...vermietung, einnahmen: [{ ...vermietung.einnahmen[0], text: "Miete Moorlicht Werkstatt GmbH" }, ...einnahmen] });
  const zwoelf: Anders = {
    "tilda/akte.json": (d) => { bild(d)["einkuenfte"].push("vermietung"); }, "tilda/einkommensteuer-2026.json": (d) => { d["personen"][0].anlagen.vermietung = [grund["objekt"]]; }, "tilda/vermietung-2026.json": mit(),
    "moorlicht/akte.json": (d) => { for (const am of monate) miete(d, am); }, "moorlicht/buchungen-2026.json": (d) => { d["buchungen"].find((b: Objekt) => b["id"] === "a03").text = "Miete an Tilda Kranichfeld"; },
  };
  // 6.000 - 2 % von 160.000 = 2.800. Zu versteuern 63.644, z = 4,5845: 15.662, 1.102 mehr als im Beispiel.
  assert.deepEqual([offen(rechne(zwoelf)), rechne(zwoelf).steuern.gesamt.summeCent], ["", 29_821_30]);
  widerspruch({ ...zwoelf, "tilda/vermietung-2026.json": JSON.stringify(vermietung) }, /6\.000,00 € laut Akten, 6\.000,00 € in den Büchern von Moorlicht.*, 0,00 € in deiner Vermietungsdatei/);
  const dreizehn = { ...und(zwoelf, {
    "moorlicht/akte.json": (d) => { miete(d, "2026-12-30"); },
    "moorlicht/buchungen-2026.json": (d) => { const a = d["buchungen"].find((b: Objekt) => b["id"] === "a03"); d["buchungen"].push({ ...a, id: "a13", netto: "500,00", rechnungsdatum: "2026-12-30", leistungsdatum: "2026-12-30", zahlungsdatum: "2026-12-30" }); },
    "moorlicht/abschluss-2026.json": (d) => { d["geldkonten"][0].jahresende = "79500,00"; d["abgrenzungen"] = [{ buchung: "a13", von: "2027-01-01", bis: "2027-01-31" }]; },
  }), "tilda/vermietung-2026.json": mit({ text: "Miete Januar 2027 Moorlicht Werkstatt GmbH", art: "miete", betrag: "500,00", datum: "2026-12-30", gehoertZuJahr: 2027, faelligkeit: "2027-01-03" }) };
  erklaerbar(dreizehn, /6\.500,00 € laut Akten, 6\.500,00 € .*, 6\.000,00 € in deiner Vermietungsdatei/, [GMBH, ICH, "miete", "empfaenger", "-500,00"], 29_821_30);
});

test("Letztes Gehalt aus dem Vorjahr: offen, bis der Mensch es erklärt", () => {
  const letztes: Anders = {
    "tilda/akte.json": (d) => { d["zahlungen"].push({ am: "2026-01-04", richtung: "von", partner: GMBH, art: "gehalt", betrag: "1500,00" }); },
    // Die Verbindlichkeit stand schon in der Bilanz 2025: Bank 60.000 + 1.500, am Jahresende wieder 80.000.
    "moorlicht/buchungen-2026.json": (d) => { d["buchungen"].push({ id: "g01", art: "ausgabe", text: "Gehalt Dezember 2025", kategorie: "personal", steuerfall: "ohne-umsatzsteuer", netto: "1500,00", steuer: "0,00", rechnungsdatum: "2025-12-31", leistungsdatum: "2025-12-31", zahlungsdatum: "2026-01-04" }); },
    "moorlicht/abschluss-2026.json": (d) => { Object.assign(d["vorjahr"].salden, { 1500: "61500,00", 2430: "1500,00" }); },
  };
  erklaerbar(letztes, /1\.500,00 € netto laut Akten, 0,00 € Löhne .*, 0,00 € brutto/, [GMBH, ICH, "gehalt", "akten", "1500,00"], 28_719_30);
  // Auch wer 2026 sonst keinen Lohn hat, kommt zu einer Antwort.
  const ohneJob: Anders = { "tilda/akte.json": (d) => { bild(d)["einkuenfte"] = []; }, "tilda/anlage-n-2026.json": null, "tilda/einkommensteuer-2026.json": (d) => { d["personen"][0].anlagen.lohn = false; } };
  const mit = rechne(und(letztes, erklaere([GMBH, ICH, "gehalt", "akten", "1500,00"]), ohneJob));
  assert.doesNotMatch(offen(mit), /[Gg]ehalt/);
  assert.match(offen(rechne(und(letztes, ohneJob))), /das Gehalt von Moorlicht.*„lohn“/);
});

test("Darlehen eines Mitgesellschafters: offen, bis der Mensch es erklärt", () => {
  const zahlung = (i: number) => (d: Objekt): void => { d["zahlungen"][i].betrag = "8835,00"; };
  // 60 % der Holding, 40 % Ole Fremd. 12.000 - 3.000 - 165 = 8.835. Bank der Holding 16.125 - 14.725 + 8.835. 5 % von 12.000 - 600 = 0, also 119,30 weniger.
  const geteilt: Anders = {
    "tilda/akte.json": (d) => { bild(d)["beteiligungen"][1].anteil = "60"; }, "holding/akte.json": zahlung(0), "moorlicht/akte.json": zahlung(1),
    "holding/holding-2026.json": (d) => { Object.assign(d["vorgaenge"][0], { betrag: "12000,00", kapitalertragsteuer: "3000,00", solidaritaetszuschlag: "165,00" }); d["beteiligungen"][0].anteilJahresbeginn = "60"; d["jahresende"].bank = "10235,00"; },
    "moorlicht/ausschuettung-2026.json": (d) => { const [g] = d["gesellschafter"]; d["gesellschafter"] = [{ ...g, anteil: "15000,00" }, { name: "Ole Fremd", anschrift: g.anschrift, anteil: "10000,00", art: "privat", kirchensteuer: "keine", kirchenabfrage: "abgefragt" }]; },
  };
  assert.deepEqual([offen(rechne(geteilt)), rechne(geteilt).steuern.gesamt.summeCent], ["", 28_600_00]);
  const geliehen = und(geteilt, { "moorlicht/abschluss-2026.json": (d) => { Object.assign(d["vorjahr"].salden, { 1500: "65000,00", 2300: "5000,00" }); d["geldkonten"][0].jahresende = "85000,00"; d["darlehen"] = [{ name: "Darlehen Ole", art: "gesellschafter", vorjahr: "5000,00", jahresende: "5000,00" }]; } });
  erklaerbar(geliehen, /steht ein Darlehen von Gesellschaftern: „Darlehen Ole“, 5\.000,00 €/, ["Ole Fremd", GMBH, "darlehen", "empfaenger", "5000,00"], 28_600_00);
  // Ein Darlehen von dir oder deiner Holding lässt sich so nicht wegerklären.
  for (const von of [HOLDING, "Kranichfeld Holding GmbH"]) assert.throws(() => rechne(und(geliehen, erklaere([von, GMBH, "darlehen", "empfaenger", "5000,00"]))), /hat eine Akte\. Ein Darlehen von dort gehört unter „darlehen“/);
  // Zwei gleich hohe: Es zählt das mit dem Namen im Text, nicht das erste.
  const zwei = und(geliehen, { "moorlicht/abschluss-2026.json": (d) => { Object.assign(d["vorjahr"].salden, { 1500: "70000,00", 2300: "10000,00" }); d["geldkonten"][0].jahresende = "90000,00"; d["darlehen"].unshift({ ...d["darlehen"][0], name: "Darlehen Pia" }); } }, erklaere(["Ole Fremd", GMBH, "darlehen", "empfaenger", "5000,00"]));
  assert.match(rechne(zwei).steuern.erklaert.join(), /^Ole Fremd an .*, Darlehen „Darlehen Ole“/);
  widerspruch(zwei, /steht ein Darlehen von Gesellschaftern: „Darlehen Pia“, 5\.000,00 €/);
});

test("Heißt die GmbH wie die Person, nennt ihr eigener Name in ihren Büchern nicht die Person", () => {
  const wieIch = Object.fromEntries(pfade.map((p) => [p, inhalt(p).replaceAll("Moorlicht Werkstatt GmbH", "Tilda Kranichfeld GmbH").replace("Material vom Großhandel", "Website Tilda Kranichfeld GmbH")]));
  assert.deepEqual([offen(rechne(wieIch)), rechne(wieIch).steuern.gesamt.summeCent], ["", 28_719_30]);
  // Steht der Name der Person für sich da, zählt er weiter.
  widerspruch({ ...wieIch, "moorlicht/buchungen-2026.json": wieIch["moorlicht/buchungen-2026.json"]!.replace("Website Tilda Kranichfeld GmbH", "Miete an Tilda Kranichfeld für Tilda Kranichfeld GmbH") }, /14\.280,00 € in den Büchern von Tilda Kranichfeld GmbH/);
});

test("Die Grenze der Summe steht dabei, sobald es eigene Firmen gibt", () => {
  assert.match(rechne().steuern.grenze!, /^Fehlt eine Zahlung zwischen dir und deinen Firmen in den Akten .* merkt das Programm es nicht/);
});

test("Eine Erklärung, die zu nichts passt, bleibt offen", () => {
  widerspruch(erklaere([GMBH, ICH, "miete", "empfaenger", "-500,00"]), /Die Erklärung über -500,00 € \(„Erfundener Grund“\) passt zu keinem Unterschied/);
  widerspruch(erklaere([GMBH, MOEBEL, "rechnung", "akten", "100,00"]), /Auch mit deiner Erklärung geht das nicht auf/);
  assert.throws(() => rechne(erklaere([GMBH, "Gibt es nicht", "rechnung", "akten", "100,00"])), /Gibt es nicht/);
  assert.throws(() => rechne(erklaere([GMBH, MOEBEL, "rechnung", "akten", "0,00"])), /darf nicht 0 sein/);
});

test("Miete, Zinsen und Darlehen in beide Richtungen", () => {
  const zahlung = (art: string, betrag: string, von: string, an: string) => ({ [von]: (d: Objekt) => { d["zahlungen"].push({ am: "2026-06-01", richtung: "an", partner: an, art, betrag }); } });
  // Die GmbH bucht 6.000 Miete. Floss sie an Tilda, fehlen Einkünfte aus Vermietung.
  widerspruch(zahlung("miete", "6000,00", "moorlicht/akte.json", ICH), /die Miete von Moorlicht.*Unter „einkuenfte“ fehlt „vermietung“/);
  widerspruch({ "moorlicht/buchungen-2026.json": (d) => { d["buchungen"].find((b: Objekt) => b["id"] === "a03").text = "Miete Halle an Tilda Kranichfeld"; } }, /Tilda Kranichfeld \(erfunden\) \| Einkommensteuer \| .*0,00 € laut Akten, 6\.000,00 € in den Büchern von Moorlicht/);
  widerspruch(zahlung("miete", "500,00", "moorlicht/akte.json", MOEBEL), /2\.880,00 € laut Akten, 2\.380,00 € /);

  // Zinsen zwischen den Firmen: Die Holding hat kein Darlehen, die GmbH keine Zinsen.
  const zinsen = zahlung("zinsen", "300,00", "moorlicht/akte.json", HOLDING);
  widerspruch(zinsen, /300,00 € laut Akten, 0,00 € in den Büchern von Moorlicht.*, 0,00 € in den Büchern von Kranichfeld Holding/);
  widerspruch(zahlung("darlehen", "5000,00", "moorlicht/akte.json", ICH), /im Gesamtbild fehlt unter „darlehen“ der Eintrag von Moorlicht.* an Tilda.*Gibt es dafür Zinsen/);
  widerspruch(zahlung("darlehen-rueckzahlung", "5000,00", "holding/akte.json", ICH), /der Eintrag von Tilda.* an Kranichfeld Holding/);
  for (const [von, an, muster] of [[HOLDING, GMBH, /in der Holdingdatei nicht/], [HOLDING, GMBH, /in der Abschlussdatei keines von Gesellschaftern/], [ICH, HOLDING, /in der Holdingdatei nicht/]] as const) {
    widerspruch({ "tilda/akte.json": (d) => { bild(d)["darlehen"] = [{ von, an, zinsen: false }]; } }, muster);
  }
  // Nur in der Abschlussdatei: 5.000 von Gesellschaftern, schon im Vorjahr da
  const nurAbschluss = { "moorlicht/abschluss-2026.json": (d: Objekt) => { Object.assign(d["vorjahr"].salden, { 1500: "65000,00", 2300: "5000,00" }); d["geldkonten"][0].jahresende = "85000,00"; d["darlehen"] = [{ name: "Darlehen Holding", art: "gesellschafter", vorjahr: "5000,00", jahresende: "5000,00" }]; } };
  widerspruch(nurAbschluss, /In der Abschlussdatei steht ein Darlehen von Gesellschaftern/);
});

test("Entnahme, Einlage, Sonstiges und falsche Empfänger", () => {
  const flie = (art: string, von: string, an: string) => ({ [von]: (d: Objekt) => { d["zahlungen"].push({ am: "2026-08-03", richtung: "an", partner: an, art, betrag: "700,00" }); } });
  widerspruch(flie("entnahme", "moorlicht/akte.json", ICH), /gibt es keine Entnahme\. War es Gehalt/);
  widerspruch(flie("gehalt", "moorlicht/akte.json", HOLDING), /Eine Firma bekommt kein Gehalt/);
  widerspruch(flie("gehalt", "moorlicht/akte.json", MOEBEL), /Das bekommst du selbst, nicht dein Betrieb/);
  widerspruch(flie("ausschuettung", "moorlicht/akte.json", MOEBEL), /Das bekommst du selbst, nicht dein Betrieb/);
  widerspruch(flie("rechnung", "moorlicht/akte.json", ICH), /Zu welcher Tätigkeit gehört sie/);
  widerspruch(flie("einlage", "tilda/akte.json", HOLDING), /In der Holdingdatei steht keine Einlage/);
  erklaerbar(flie("sonstiges", "moorlicht/akte.json", ICH), /Wofür war das/, [GMBH, ICH, "sonstiges", "akten", "700,00"], 28_719_30);
  // Die zwei Akten nennen verschiedene Gründe.
  widerspruch({ "moebelbau/akte.json": (d) => { d["zahlungen"][0].art = "darlehen"; } }, /Der Grund ist verschieden/);
  // Gezahlt am 31.12.2026, angekommen 2027: Dazu kommt die Frage nach dem richtigen Jahr.
  const wechsel = rechne({ "moorlicht/akte.json": (d) => { d["zahlungen"].push({ am: "2026-12-31", richtung: "an", partner: ICH, art: "sonstiges", betrag: "700,00" }); }, "tilda/akte.json": (d) => { d["zahlungen"].push({ am: "2027-01-02", richtung: "von", partner: GMBH, art: "sonstiges", betrag: "700,00" }); } });
  assert.match(wechsel.steuern.vorlaeufig.join("\n"), /im richtigen Jahr/);
});

test("Dateien einer anderen Person oder Firma ergeben keine Summe", () => {
  widerspruch({ "tilda/einkommensteuer-2026.json": (d) => { d["personen"][0].name = "Ole Fremd"; }, "tilda/anlage-n-2026.json": (d) => { d["name"] = "Ole Fremd"; } }, /In der Einkommensteuerdatei steht Ole Fremd/);
  widerspruch({ "moorlicht/buchungen-2026.json": (d) => { d["firma"].name = "Andere GmbH"; } }, /steht die Firma „Andere GmbH“/);
});
