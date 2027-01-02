/** Buchungsstapel im DATEV-Format. Die Erwartungen kommen aus der Beschreibung auf developer.datev.de und aus von Hand gerechneten Summen. Alle Zahlen sind erfunden. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { type Stapelquelle, type Stapelwahl, SteuernFehler, ausBuechern, ausEuer, berechneBuecher, berechneEuer, datevVorlage, erstelleDatevstapel, leseBuchhaltung, leseDatevangaben, leseJahresdateien } from "../src/index.ts";
import { SPALTEN, belegfeld, datevText } from "../src/datev/stapel.ts";

const lies = (name: string): string => readFileSync(resolve(import.meta.dirname, "../../../beispiel", name), "utf8");
const bricht = (fn: () => unknown, muster: RegExp): void => assert.throws(fn, (f) => f instanceof SteuernFehler && muster.test(f.message) || assert.fail(`Andere Meldung: ${String(f)}`));
const ERZEUGT = "20270102123456789";
const ganz = (jahr = 2026, abschluss = false): Stapelwahl => ({ von: `${jahr}-01-01`, bis: `${jahr}-12-31`, bezeichnung: String(jahr), abschluss });

/** Eigener Leser, unabhängig vom Programm: Zeilen mit CRLF, Felder mit Semikolon, Texte in Anführungszeichen */
function parse(inhalt: Uint8Array): { kopf: string[]; namen: string[]; saetze: string[][] } {
  const text = Buffer.from(inhalt).toString("latin1");
  assert.ok(text.endsWith("\r\n"));
  assert.equal(text.replaceAll("\r\n", "").search(/[\r\n]/), -1);
  const zeilen = text.slice(0, -2).split("\r\n").map((z) => {
    const felder = [""];
    let innen = false;
    for (const c of z) {
      if (c === '"') innen = !innen;
      if (c === ";" && !innen) felder.push("");
      else felder[felder.length - 1] += c;
    }
    assert.equal(innen, false);
    return felder;
  });
  const [kopf = [], namen = [], ...saetze] = zeilen;
  return { kopf, namen, saetze };
}
const summen = (saetze: readonly string[][]): Record<string, [number, number]> => {
  const s: Record<string, [number, number]> = {};
  for (const z of saetze) {
    const cent = Number((z[0] ?? "").replace(",", ""));
    const soll = z[1] === '"S"';
    (s[z[6] ?? ""] ??= [0, 0])[soll ? 0 : 1] += cent;
    (s[z[7] ?? ""] ??= [0, 0])[soll ? 1 : 0] += cent;
  }
  return s;
};

const angaben = JSON.parse(lies("datev-angaben-2026.json"));
const atelier = (aendere: (d: any) => void = () => {}): Stapelquelle => { const d = JSON.parse(lies("atelier-2026.json")); aendere(d); return ausEuer(leseBuchhaltung(JSON.stringify(d)).buchhaltung); };
const gmbh = (aendere: (d: any) => void = () => {}, stand: string | null = null): Stapelquelle => {
  const roh = JSON.parse(lies("gmbh-2026.json"));
  aendere(roh);
  const d = leseJahresdateien([JSON.stringify(roh), lies("gmbh-abschluss-2026.json")], { laufend: stand !== null });
  return ausBuechern(berechneBuecher(d, { stand }), d);
};
/** Jedes Konto bekommt eine eigene Nummer ohne Automatik. */
const zuordnung = (q: Stapelquelle, mehr: object = {}) => {
  const v = JSON.parse(datevVorlage(q));
  Object.values(v.konten).forEach((k: any, i) => { k.konto = String(9001 + i); k.automatik = false; });
  return leseDatevangaben(JSON.stringify({ ...v, beraternummer: 1001, mandantennummer: 1, kontenrahmen: "anderer", sachkontenlaenge: 4, ...mehr }), q.jahr);
};
const stapel = (q: Stapelquelle, a = leseDatevangaben(JSON.stringify(angaben), q.jahr), w = ganz(q.jahr), vorlaeufig: string[] = []) => {
  const e = erstelleDatevstapel(q, a, w, { erzeugt: ERZEUGT, vorlaeufig });
  return { ...e, ...parse(e.inhalt) };
};

test("Kopfzeile: 31 Felder, jedes wie in der Beschreibung", () => {
  const { kopf } = stapel(atelier());
  const regeln = [/^"EXTF"$/, /^700$/, /^21$/, /^"Buchungsstapel"$/, /^13$/, /^20\d{15}$/, /^$/, /^""$/, /^""$/, /^""$/, /^1001$/, /^1$/, /^20260101$/, /^4$/, /^20260101$/, /^20261231$/, /^"EUER 2026"$/, /^""$/, /^1$/, /^0$/, /^0$/, /^"EUR"$/, /^$/, /^""$/, /^$/, /^$/, /^"03"$/, /^$/, /^$/, /^""$/, /^""$/];
  assert.equal(kopf.length, 31);
  regeln.forEach((r, i) => assert.match(kopf[i] ?? "", r, `Feld ${i + 1}`));
});

test("Felder je Buchung: 125, Nummern an ihrer Stelle, leere Texte in Anführungszeichen", () => {
  const { namen, saetze } = stapel(atelier());
  assert.deepEqual(namen, SPALTEN);
  assert.ok(saetze.every((z) => z.length === 125));
  for (const [nr, name] of [[1, "Umsatz (ohne Soll/Haben-Kz)"], [7, "Konto"], [9, "BU-Schlüssel"], [10, "Belegdatum"], [14, "Buchungstext"], [21, "Beleginfo - Art 1"], [48, "Zusatzinformation - Art 1"], [114, "Festschreibung"], [125, "Abw. Skontokonto"]] as const) {
    assert.equal(namen[nr - 1], name);
  }
  // 900,00 Bank an Erlöse. Die Umsatzsteuer steht als eigene Buchung daneben.
  const [netto = [], steuer = []] = saetze.filter((z) => z[10] === '"e07"');
  assert.deepEqual(netto.slice(0, 15), ["900,00", '"S"', '"EUR"', "", "", '""', "1200", "8400", '"40"', "0801", '"e07"', '""', "", '"Weihnachtskarten für Bäckerei Krume"', ""]);
  assert.deepEqual(steuer.slice(0, 10), ["171,00", '"S"', '"EUR"', "", "", '""', "1200", "1776", '""', "0801"]);
  assert.equal(netto[113], "0");
});

test("EÜR: Summen je Konto von Hand gerechnet", () => {
  const { saetze, stapel: s } = stapel(atelier());
  // Ein: 900 + 171 + 4.000 + 760 = 5.831. Aus: 620 + 750 + 142,50 + 610 + 115,90 = 2.238,40. Vorsteuer: 142,50 + 115,90 = 258,40.
  assert.deepEqual(summen(saetze), { 1200: [583_100, 223_840], 8400: [0, 490_000], 1776: [0, 93_100], 4806: [62_000, 0], 4210: [75_000, 0], 1576: [25_840, 0], 3100: [61_000, 0] });
  assert.deepEqual([s.buchungen, s.summeCent], [9, 806_940]);
  // Die Abschreibung ist keine Zahlung: 1.300 in 13 Jahren
  assert.deepEqual(s.fehlt.map((f) => [f.betragCent, f.ids]), [[10_000, ["g03"]]]);
});

test("EÜR: Stapel und „Nicht im Stapel“ ergeben zusammen jede Zeile, bei allen Beispielen", () => {
  for (const name of ["atelier-2025", "atelier-2026", "auto-2026", "eu-kunden-2026", "fotostudio-2026", "gbr-2025", "gemischt-2026", "kleinunternehmer-2026", "maklerin-2025", "abgang-2026", "arbeitszimmer-2026"]) {
    const { buchhaltung } = leseBuchhaltung(lies(`${name}.json`));
    const euer = berechneEuer(buchhaltung);
    const q = ausEuer(buchhaltung, euer);
    const { saetze } = stapel(q, zuordnung(q));
    const geld = summen(saetze)["9001"] ?? [0, 0];
    const wert = (p: readonly { betragCent: number }[]): number => p.reduce((a, x) => a + x.betragCent, 0);
    const ohne = (namen: readonly { text: string }[]): number => wert(q.fehlt.filter((f) => namen.some((p) => p.text === f.name)));
    // Auch nicht abziehbare Bewirtung ist bezahlt. Sie steht wie die Entnahmen unter den weiteren Angaben.
    const einlagen = euer.nachrichtlich.filter((p) => p.schluessel === "einlagen"), entnahmen = euer.nachrichtlich.filter((p) => !["einlagen", "davonNichtSteuerbar"].includes(p.schluessel));
    const anlagen = q.konten.filter((k) => k.konto.startsWith("anlagen-")).reduce((a, k) => a + k.sollCent - k.habenCent, 0);
    const soll = wert(euer.einnahmen) - ohne(euer.einnahmen) + wert(einlagen) - ohne(einlagen) - (wert(euer.ausgaben) - ohne(euer.ausgaben)) - (wert(entnahmen) - ohne(entnahmen)) - anlagen;
    assert.equal(geld[0] - geld[1], soll, name);
  }
});

test("Arbeitszimmer: 16 von 80 m² sind ein Fünftel, von 2.700 € Miete stehen 540 € im Stapel", () => {
  const datei = JSON.parse(lies("arbeitszimmer-2026.json")) as { arbeitszimmer: { ausschluss: Record<string, boolean> } };
  const q = ausEuer(leseBuchhaltung(JSON.stringify(datei)).buchhaltung);
  const von = (k: typeof q, id: string): [string, number][] => k.saetze.filter((s) => s.id === id).map((s) => [s.soll, s.betragCent]);
  assert.deepEqual(von(q, "a01"), [["arbeitszimmer", 54_000]]);
  // Strom 730,00 € × 1/5 × 275/365 = 110,00 €, darin 116,55 € × 1/5 × 275/365 = 17,56 € Vorsteuer
  assert.deepEqual(von(q, "a04").sort(), [["arbeitszimmer", 9_244], ["vorsteuer-19", 1_756]]);
  assert.ok(q.hinweise.some((h) => h.endsWith("bezahlt wurde mehr: a01, a02, a03, a04.")));
  // 1.260 € minus 3 volle Monate zu 105 € = 945 €. Die echten Kosten sind trotzdem bezahlt.
  const { weitereNutzer: _w, nebenraum: _n, ...ausschluss } = datei.arbeitszimmer.ausschluss;
  const pauschal = ausEuer(leseBuchhaltung(JSON.stringify({ ...datei, arbeitszimmer: { ...datei.arbeitszimmer, abzug: "jahrespauschale", ausschluss } })).buchhaltung);
  assert.deepEqual(pauschal.fehlt.filter((f) => f.ids.includes("zimmer")).map((f) => [f.betragCent, f.grund]), [[94_500, "Jahrespauschale oder Abschreibung, keine Zahlung"]]);
  assert.deepEqual(von(pauschal, "a01"), [["arbeitszimmerNichtAbziehbar", 54_000]]);
});

test("GmbH und Holding: laufende Buchungen und Abschluss ergeben zusammen jedes Konto der Saldenliste", () => {
  for (const dateien of [["gmbh-2026.json", "gmbh-abschluss-2026.json"], ["firmenwagen-2026.json", "firmenwagen-abschluss-2026.json"], ["holding-2026.json"], ["holding-depot-2026.json"]]) {
    const d = leseJahresdateien(dateien.map(lies));
    const b = berechneBuecher(d, { stand: null });
    const q = ausBuechern(b, d);
    const a = zuordnung(q);
    const alle = [false, true].flatMap((abschluss) => q.saetze.some((s) => s.abschluss === abschluss) ? stapel(q, a, ganz(2026, abschluss)).saetze : []);
    const s = summen(alle);
    for (const k of b.konten) {
      // 1430 und 2410 sind im Stapel geteilt. Zusammen ergeben die Teile wieder das Konto.
      const teile: [number, number][] = [...a.konten].filter(([eigenes]) => eigenes === k.konto || eigenes.startsWith(`${k.konto}-`)).map(([, z]) => s[z.konto] ?? [0, 0]);
      assert.deepEqual(teile.reduce<[number, number]>((x, y) => [x[0] + y[0], x[1] + y[1]], [0, 0]), [k.sollCent, k.habenCent], `${dateien[0]} ${k.konto}`);
    }
    assert.equal(alle.length, b.journal.length);
  }
  const q = gmbh();
  const ab = stapel(q, zuordnung(q), ganz(2026, true));
  assert.equal(ab.kopf[18], "2");
  assert.ok(ab.saetze.every((z) => z[9] === "3112"));
  assert.match(stapel(q, zuordnung(q)).stapel.hinweise.join("\n"), /Abschlussbuchungen zum 31\.12\. fehlen hier/);
});

test("GmbH: Umsatzsteuer, Vorsteuer und Zahlungen an das Finanzamt stehen auf eigenen Konten", () => {
  const teile = (q: Stapelquelle): Record<string, [number, number]> => Object.fromEntries(q.konten.filter((k) => k.konto.startsWith("2410")).map((k) => [k.konto, [k.sollCent, k.habenCent]]));
  // Umsatzsteuer: 11.400 + 228 + 950 + 380 = 12.958. Vorsteuer: 19 + 342 + 4.560 + 285 + 57 = 5.263. Gezahlt: 190 + 6.213 = 6.403, erstattet: 19 + 57 = 76.
  const q = gmbh();
  assert.deepEqual(teile(q), { "2410-umsatzsteuer-19": [0, 1_295_800], "2410-vorsteuer-19": [526_300, 0], "2410-zahlung": [640_300, 7_600] });
  // Abschluss und laufende Buchungen zusammen: 11.666,00 im Soll, 13.034,00 im Haben, wie in der Saldenliste
  const a = zuordnung(q);
  const nr = (k: string): string => a.konten.get(k)?.konto ?? "";
  const s = summen(stapel(q, a).saetze);
  assert.deepEqual([s[nr("2410-umsatzsteuer-19")], s[nr("2410-vorsteuer-19")], s[nr("2410-zahlung")]], [[0, 1_295_800], [526_300, 0], [640_300, 7_600]]);
});

test("Firmenwagen und Holding: jede Steuer hat ihr Konto", () => {
  const konten = (namen: string[]): string[] => {
    const d = leseJahresdateien(namen.map(lies));
    return ausBuechern(berechneBuecher(d, { stand: null }), d).konten.map((k) => k.konto).filter((k) => /^(1430|2410)/.test(k));
  };
  assert.ok(konten(["firmenwagen-2026.json", "firmenwagen-abschluss-2026.json"]).includes("2410-firmenwagen"));
  for (const name of ["holding-2026.json", "holding-depot-2026.json", "holding-gesellschafter-2026.json"]) assert.ok(konten([name]).every((k) => k.includes("-")), `${name}: ${konten([name]).join()}`);
});

test("§ 13b und EU-Einkäufe: Die Steuer fehlt im Stapel, und die Vorschau nennt jede Buchung", () => {
  const kauf = (id: string, steuerfall: string, netto: string, steuer = "0,00") => ({ id, art: "ausgabe", text: `Kauf ${id}`, kategorie: "edv", steuerfall, netto, steuer, rechnungsdatum: "2026-04-10", leistungsdatum: "2026-04-10", zahlungsdatum: "2026-05-04" });
  const q = atelier((d) => d.buchungen.push(kauf("b1", "13b-eu-19", "1000,00"), kauf("b2", "eu-erwerb-19", "500,00"), kauf("b3", "13b-drittland-7", "100,00"), kauf("b4", "inland-19", "100,00", "19,00")));
  const a = leseDatevangaben(JSON.stringify(angaben), 2026);
  const liste = (w: Stapelwahl) => stapel(q, a, w).stapel.selbstGeschuldet.map((s) => [s.id, s.steuerCent, s.vorsteuerCent, s.datum]);
  // a01 aus dem Beispiel: 19 % von 620 = 117,80. b1: 190, b2: 95, b3: 7 % von 100 = 7. b4 ist ein Einkauf im Inland.
  const neu = [["b1", 19_000, 19_000, "2026-04-10"], ["b2", 9_500, 9_500, "2026-04-10"], ["b3", 700, 700, "2026-04-10"]];
  assert.deepEqual(liste(ganz()), [["a01", 11_780, 11_780, "2026-01-15"], ...neu]);
  // Im April zählt die Steuer, im Mai steht die Zahlung im Stapel. Genannt ist sie beide Male, mit demselben Tag.
  assert.deepEqual(liste({ ...ganz(), von: "2026-04-01", bis: "2026-05-31" }), neu);
  assert.deepEqual(liste({ ...ganz(), von: "2026-05-01", bis: "2026-05-31" }), neu);
  const { saetze, stapel: s } = stapel(q, a);
  assert.deepEqual(saetze.filter((z) => /b[123]/.test(z[10] ?? "")).map((z) => z[0]), ["1000,00", "500,00", "100,00"]);
  assert.match(s.hinweise.join("\n"), /keine Steuerschlüssel ergänzen soll[^\n]*Das gilt nicht für die Buchungen mit selbst geschuldeter Umsatzsteuer/);
  // Ohne solche Einkäufe keine Ausnahme im Satz
  assert.doesNotMatch(stapel(q, a, { ...ganz(), von: "2026-03-01", bis: "2026-03-31" }).stapel.hinweise.join("\n"), /selbst geschuldet/);

  // GmbH, a08: 19 % von 240 = 45,60. Voll abziehbar, deshalb fehlen Steuer und Vorsteuer.
  const g = gmbh();
  assert.deepEqual(stapel(g, zuordnung(g)).stapel.selbstGeschuldet.map((x) => [x.id, x.steuerCent, x.vorsteuerCent]), [["a08", 4_560, 4_560]]);
  assert.deepEqual(stapel(g, zuordnung(g), ganz(2026, true)).stapel.selbstGeschuldet, []);
  // Ohne Abzug bucht die GmbH die Steuer als Kosten. Dann steht sie im Stapel, und nichts fehlt.
  const ohne = gmbh((d) => { d.buchungen.find((b: any) => b.id === "a08").vorsteuerabzug = false; }, "2026-09-30");
  assert.deepEqual(ohne.konten.filter((k) => k.konto === "2410-selbst-geschuldet").map((k) => k.habenCent), [4_560]);
  assert.deepEqual(ohne.selbstGeschuldet, []);

  // Kleinunternehmer schulden die Steuer auch: 19 % von 150 = 28,50, ohne Abzug.
  const klein = ausEuer(leseBuchhaltung(lies("kleinunternehmer-2026.json")).buchhaltung);
  assert.deepEqual(klein.selbstGeschuldet.map((x) => [x.id, x.steuerCent, x.vorsteuerCent]), [["a02", 2_850, 0]]);
});

test("Automatikkonto: Der Schlüssel 40 steht vor dem Gegenkonto, auch wenn die Seiten dafür tauschen", () => {
  const q = atelier();
  const mit = (konten: object) => leseDatevangaben(JSON.stringify({ ...angaben, konten: { ...angaben.konten, ...konten } }), 2026);
  // Die Fremdleistung steht im Soll. Getauscht heißt das: Bank im Haben, Gegenkonto 9100 (erfunden).
  const z = stapel(q, mit({ fremdleistungen: { konto: "9100", automatik: true } })).saetze.find((x) => x[0] === "610,00");
  assert.deepEqual(z?.slice(0, 9), ["610,00", '"H"', '"EUR"', "", "", '""', "1200", "9100", '"40"']);
  assert.deepEqual(summen([z ?? []]), { 1200: [0, 61_000], 9100: [61_000, 0] });
  // Fehlt die Angabe, fragt das Programm nach allen Konten auf einmal und nimmt nichts an.
  const offen = mit({ fremdleistungen: { konto: "9100", automatik: null }, miete: { konto: "4210" } });
  bricht(() => stapel(q, offen), /Frag die Kanzlei: Welche dieser Konten berechnen die Umsatzsteuer selbst .*\? 4210, 9100[\s\S]*true für Ja, false für Nein/);
  // Im Januar kommt die Fremdleistung nicht vor. Gefragt ist dann nur nach der Miete.
  bricht(() => stapel(q, offen, { ...ganz(), bis: "2026-01-31" }), /\? 4210\n|\? 4210$/m);
  bricht(() => stapel(q, mit({ miete: { konto: "4806", automatik: true } })), /einmal mit und einmal ohne/);
});

test("Angaben der Kanzlei: nichts wird ergänzt oder geraten", () => {
  const mit = (mehr: object) => () => leseDatevangaben(JSON.stringify({ ...angaben, ...mehr }), 2026);
  bricht(mit({ beraternummer: null }), /„beraternummer“ fehlt/);
  bricht(mit({ beraternummer: 1000 }), /beraternummer/);
  bricht(mit({ mandantennummer: 100_000 }), /mandantennummer/);
  bricht(mit({ kontenrahmen: null }), /Kontenrahmen/);
  bricht(mit({ sachkontenlaenge: 9 }), /sachkontenlaenge/);
  bricht(mit({ sachkontenlaenge: 5 }), /genau 5 Ziffern/);
  bricht(mit({ konten: { x: { konto: "12a0", automatik: false } } }), /genau 4 Ziffern/);
  bricht(mit({ konten: { x: { konto: null, automatik: true } } }), /konto/);
  bricht(mit({ konten: { x: { konto: "1200", automatik: "nein" } } }), /automatik/);
  bricht(mit({ neu: 1 }), /neu/);
  const q = atelier();
  const ohne = { ...angaben.konten, miete: { konto: null, automatik: null } };
  bricht(() => stapel(q, leseDatevangaben(JSON.stringify({ ...angaben, konten: ohne }), 2026)), /fehlt das Konto der Kanzlei/);
  // Bank und Miete auf demselben Konto: Die Buchung höbe sich selbst auf.
  bricht(() => stapel(q, leseDatevangaben(JSON.stringify({ ...angaben, konten: { ...angaben.konten, miete: { konto: "1200", automatik: false } } }), 2026)), /beide auf 1200/);
  // Zwei eigene Konten dürfen auf ein Konto der Kanzlei zeigen: 750 + 620 = 1.370
  const zusammen = leseDatevangaben(JSON.stringify({ ...angaben, konten: { ...angaben.konten, edv: { konto: "4210", automatik: false } } }), 2026);
  assert.deepEqual(summen(stapel(q, zusammen).saetze)["4210"], [137_000, 0]);
  const vorlage = JSON.parse(datevVorlage(q));
  assert.ok(Object.values(vorlage.konten).every((k: any) => k.konto === null && k.automatik === null));
});

test("Zeitraum, Grenzen und Vorläufiges", () => {
  const q = atelier();
  const a = leseDatevangaben(JSON.stringify(angaben), 2026);
  const maerz = stapel(q, a, { von: "2026-03-01", bis: "2026-03-31", bezeichnung: "03/2026", abschluss: false }, ["Der Zeitraum ist noch nicht vorbei."]);
  // e08 netto und Steuer am 06.03., a03 netto und Vorsteuer am 02.03.
  assert.deepEqual(maerz.saetze.map((z) => [z[9], z[0]]), [["0203", "610,00"], ["0203", "115,90"], ["0603", "4000,00"], ["0603", "760,00"]]);
  assert.deepEqual([maerz.kopf[14], maerz.kopf[15], maerz.kopf[16]], ["20260301", "20260331", '"EUER 03/2026 vorlaeufig"']);
  assert.ok(maerz.saetze.every((z) => z[47] === '"Stand"' && z[48] === '"vorlaeufig"'));
  assert.equal(maerz.stapel.dateiname, "EXTF_EUER_03_2026_vorlaeufig.csv");
  assert.ok(stapel(q, a).saetze.every((z) => z[47] === '""'));
  bricht(() => stapel(q, a, { von: "2026-07-01", bis: "2026-09-30", bezeichnung: "Q3/2026", abschluss: false }), /gibt es keine Buchungen/);
  bricht(() => stapel(q, a, ganz(2025)), /muss in 2026 liegen/);
  bricht(() => stapel(q, a, ganz(2026, true)), /keine Abschlussbuchungen/);
  const b = gmbh(() => {}, "2026-09-30");
  bricht(() => stapel(b, zuordnung(b)), /Gebucht ist nur bis 30\.09\.2026/);
  const teil = stapel(b, zuordnung(b), { ...ganz(), bis: "2026-09-30" });
  assert.match(teil.stapel.vorlaeufig.join(), /Zwischenstand/);
});

test("10-Tage-Regel: Eine Zahlung im Januar davor steht nicht im Stapel, sondern bei „Nicht im Stapel“", () => {
  const q = atelier((d) => d.buchungen.push({ id: "a09", art: "ausgabe", text: "Miete Januar 2027", kategorie: "miete", steuerfall: "ohne-umsatzsteuer", netto: "100,00", steuer: "0,00", rechnungsdatum: "2026-12-28", leistungsdatum: "2026-12-31", zahlungsdatum: "2027-01-04", wiederkehrend: { gehoertZuJahr: 2026, faelligkeit: "2027-01-02" } }));
  assert.ok(!stapel(q).saetze.some((z) => z[10] === '"a09"'));
  assert.ok(q.fehlt.some((f) => f.ids.includes("a09") && f.betragCent === 10_000 && /Gezahlt am 04\.01\.2027/.test(f.grund)));
});

test("Texte von Fremden: nie eine Formel, keine Steuerzeichen, nur Zeichen aus ISO-8859-1, höchstens 60", () => {
  assert.equal(datevText("=HYPERLINK(1)", 60), "'=HYPERLINK(1)");
  assert.deepEqual(["+1", "-1", "@x", "\t=1", "\u200b=1", "＝1"].map((t) => datevText(t, 60)), ["'+1", "'-1", "'@x", "'=1", "'=1", "'=1"]);
  assert.equal(datevText("Müller – 5 € „neu“\r\nZeile; 2 “ Łódź 🙂", 60), "Müller - 5 EUR 'neu' Zeile; 2 ' Lódz ?");
  assert.equal(datevText("x".repeat(61), 60).length, 60);
  assert.equal(belegfeld("RE 2026/07 Ä#1", 36), "RE-2026/07-Ae-1");
  assert.equal(belegfeld("-=1", 36), "1");
  const boese = 'a";"S";1\r\n"b';
  const { saetze, stapel: s } = stapel(atelier((d) => { d.buchungen[0].text = boese; d.buchungen[1].text = `=${"ä".repeat(70)}`; }));
  assert.ok(saetze.every((z) => z.length === 125));
  assert.equal(saetze.find((z) => z[10] === '"e07"')?.[13], '"a"";""S"";1 ""b"');
  assert.equal(saetze.find((z) => z[10] === '"e08"')?.[13], `"'=${"ä".repeat(58)}"`);
  assert.match(s.hinweise.join("\n"), /gekürzt/);
});
