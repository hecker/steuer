/** Kontoauszug aus Excel. Die Dateien entstehen hier Teil für Teil, wie Banken und Excel sie schreiben. Alle Zahlen sind erfunden. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { type ExcelAngaben, SteuernFehler, leseKontoangaben } from "@steuern/rechenkern";
import { packeZip } from "@steuern/umgebung";
import { istXlsx, leseXlsx } from "../src/konto/xlsx.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const beispiel = (name: string): string => join(wurzel, "packages/cli/beispiel/konto", name);
const ordner = mkdtempSync(join(tmpdir(), "steuern-xlsx-"));
const cli = (...args: string[]) => spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), ...args], { encoding: "utf8", cwd: wurzel });
const bricht = (fn: () => unknown, muster: RegExp): void => assert.throws(fn, (f) => f instanceof SteuernFehler && muster.test(f.message) || assert.fail(`Andere Meldung: ${String(f)}`));

const N = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const P = "http://schemas.openxmlformats.org/package/2006";
/** Nummern der Formate: 0 Standard, 1 Datum, 2 Betrag, dann die eigenen ab 3 */
const FORMATE = ['"$"#,##0.00', "0.00%", '#,##0.00\\ "€";[Red]\\-#,##0.00\\ "€"', '#,##0.00\\ "S"', "yyyy\\-mm\\-dd", "[h]:mm", "#,##0.00\\ [$€-407]", "#,##0.00\\ [$USD]", "#,##0.00,"];

type Zelle = string | number | { v: string | number; s?: number; t?: string } | { roh: string } | null;
interface Mehr { blaetter?: string[]; workbookPr?: string; nach?: string; teile?: Record<string, string>; zeile?: Record<number, string>; typ?: string; ziel?: string }
const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function xlsx(zeilen: readonly (readonly Zelle[])[], mehr: Mehr = {}): Buffer {
  const texte: string[] = [];
  const zelle = (z: Zelle, ort: string): string => {
    if (z === null) return "";
    if (typeof z === "number") return `<c r="${ort}"><v>${z}</v></c>`;
    if (typeof z === "string") return `<c r="${ort}" t="s"><v>${texte.push(z) - 1}</v></c>`;
    if ("roh" in z) return z.roh.replace("ORT", ort);
    return `<c r="${ort}"${z.s === undefined ? "" : ` s="${z.s}"`}${z.t === undefined ? "" : ` t="${z.t}"`}><v>${z.v}</v></c>`;
  };
  const daten = zeilen.map((r, i) => `<row r="${i + 1}"${mehr.zeile?.[i + 1] ?? ""}>${r.map((z, j) => zelle(z, `${String.fromCharCode(65 + j)}${i + 1}`)).join("")}</row>`).join("");
  const blaetter = mehr.blaetter ?? ["Umsätze"];
  const blatt = `<worksheet ${N}><sheetData>${daten}</sheetData>${mehr.nach ?? ""}</worksheet>`;
  const teile: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${P}/content-types"><Override PartName="/xl/workbook.xml" ContentType="${mehr.typ ?? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"}"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook ${N} xmlns:r="${R}">${mehr.workbookPr ?? ""}<sheets>${blaetter.map((b, i) => `<sheet name="${b}" sheetId="${i + 1}" r:id="b${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${P}/relationships">${blaetter.map((_, i) => `<Relationship Id="b${i + 1}" Type="${R}/worksheet" Target="${i === 0 ? mehr.ziel ?? "worksheets/sheet1.xml" : `worksheets/sheet${i + 1}.xml`}"/>`).join("")}<Relationship Id="s" Type="${R}/styles" Target="/xl/styles.xml"/><Relationship Id="t" Type="${R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet ${N}><numFmts>${FORMATE.map((f, i) => `<numFmt numFmtId="${200 + i}" formatCode="${esc(f).replace(/"/g, "&quot;")}"/>`).join("")}</numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="4"/>${FORMATE.map((_, i) => `<xf numFmtId="${200 + i}"/>`).join("")}</cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": blatt,
    ...Object.fromEntries(blaetter.slice(1).map((_, i) => [`xl/worksheets/sheet${i + 2}.xml`, `<worksheet ${N}><sheetData/></worksheet>`])),
    "xl/sharedStrings.xml": `<sst ${N}>${texte.map((t) => `<si><t>${esc(t)}</t></si>`).join("")}</sst>`,
    ...mehr.teile,
  };
  return packeZip(Object.entries(teile).map(([name, inhalt]) => ({ name, inhalt: `<?xml version="1.0" encoding="UTF-8"?>${inhalt}` })));
}

const spalten = { buchungstag: "Tag", betrag: "Betrag", zweck: ["Zweck"] };
const angaben = (mehr: object = {}): ExcelAngaben => {
  const a = leseKontoangaben(JSON.stringify({ format: "kontoangaben/1", excel: { konto: "Konto", kopfzeile: 1, vorzeichen: "im-betrag", waehrung: "EUR", spalten, auszuege: [{ datei: "a.xlsx", von: "2026-01-01", bis: "2026-12-31" }], ...mehr } })).excel;
  assert.ok(a);
  return a;
};
const KOPF = ["Tag", "Zweck", "Betrag"];
/** 46084 ist der 03.03.2026: 46023 ist der 01.01.2026, plus 31 + 28 + 2 Tage. */
const TAG = { v: 46084, s: 1 };
const lies = (zeilen: readonly (readonly Zelle[])[], a: object = {}, mehr: Mehr = {}) => leseXlsx(xlsx(zeilen, mehr), angaben(a), "a.xlsx");
const werte = (zeilen: readonly (readonly Zelle[])[], a: object = {}, mehr: Mehr = {}) => lies(zeilen, a, mehr).umsaetze.map((u) => [u.buchungstag, u.betragCent, u.zweck]);

test("Echte Tage und Zahlen: Excel speichert 1190 und 46084, gemeint sind 1.190,00 € am 03.03.2026", () => {
  assert.deepEqual(werte([KOPF, [TAG, "RE-1", { v: 1190, s: 2 }], [TAG, "Porto", -59.5], [{ v: 46084.75, s: 7 }, "Uhrzeit fällt weg", { v: "-0.07", s: 5 }], [TAG, "Euro", { v: 12, s: 9 }]]), [
    ["2026-03-03", 119_000, "RE-1"], ["2026-03-03", -5_950, "Porto"], ["2026-03-03", -7, "Uhrzeit fällt weg"], ["2026-03-03", 1_200, "Euro"],
  ]);
  // So sehen Rechenreste in der Datei aus: 0,1 + 0,2
  assert.deepEqual(werte([KOPF, [TAG, "", 0.30000000000000004]]), [["2026-03-03", 30, ""]]);
  // Zählung ab 1904: dieselbe Zahl ist 1.462 Tage später, also 44622 statt 46084
  assert.deepEqual(werte([KOPF, [{ v: 44622, s: 1 }, "", 1]], {}, { workbookPr: '<workbookPr date1904="1"/>' }), [["2026-03-03", 100, ""]]);
  assert.deepEqual(werte([KOPF, [{ v: "2026-03-03T00:00:00", t: "d" }, "", 1]]), [["2026-03-03", 100, ""]]);
});

test("Texte als Tag und Betrag gehen nur mit der Angabe, wie sie geschrieben sind", () => {
  const z = [KOPF, ["03.04.2026", "x", "-1.234,50"]];
  bricht(() => lies(z), /„datum“/);
  bricht(() => lies(z, { datum: "TT.MM.JJJJ" }), /„dezimalzeichen“/);
  assert.deepEqual(werte(z, { datum: "TT.MM.JJJJ", dezimalzeichen: "," }), [["2026-04-03", -123_450, "x"]]);
  bricht(() => lies(z, { datum: "TT.MM.JJJJ", dezimalzeichen: "." }), /Zeile 2/);
});

test("Nie still falsch: Formel, Fehler, gemischte Spalten, verbundene Zellen und fremde Formate brechen ab", () => {
  const mit = (z: Zelle, sonst: readonly Zelle[] = [TAG, "x"]) => [KOPF, [...sonst, z]];
  const formel = { roh: '<c r="ORT"><f>A2*2</f><v>10</v></c>' };
  bricht(() => lies(mit(formel)), /Zeile 2: In der Spalte „Betrag“ steht eine Formel/);
  bricht(() => lies([KOPF, [TAG, { roh: '<c r="ORT" t="str"><f>A1</f><v>x</v></c>' }, 1]]), /„Zweck“ steht eine Formel/);
  bricht(() => lies([["Tag", "Zweck", formel], [TAG, "x", 1]]), /Spaltennamen steht eine Formel/);
  bricht(() => lies(mit({ v: "#REF!", t: "e" })), /Fehler #REF!/);
  bricht(() => lies(mit({ v: 1, s: 3 })), /Zusatz „\$“/);
  bricht(() => lies(mit({ v: 1, s: 4 })), /als|Zusatz „%“/);
  bricht(() => lies(mit({ v: 1, s: 6 })), /Zusatz „S“/);
  bricht(() => lies(mit({ v: 1, s: 10 })), /Zusatz „USD“/);
  bricht(() => lies(mit(TAG)), /Datum statt eines Betrags/);
  bricht(() => lies(mit(1.005)), /mehr als zwei Stellen/);
  bricht(() => lies(mit(1, [46084, "x"])), /nicht als Datum anzeigt/);
  bricht(() => lies(mit(1, [{ v: 60, s: 1 }, "x"])), /unlesbares Datum/);
  bricht(() => lies(mit(1, [null, "x"])), /Zeile 2/);
  // Deutsche CSV in englischem Excel: 03.04. wurde zum 4. März, 25.04. blieb Text.
  bricht(() => lies([KOPF, [TAG, "", 1], ["25.04.2026", "", 2]], { datum: "TT.MM.JJJJ" }), /gemischt.*vertauscht/);
  bricht(() => lies([KOPF, [TAG, "", 1], [TAG, "", "2,50"]], { dezimalzeichen: "," }), /echte Zahlen und Texte gemischt/);
  bricht(() => lies([KOPF, [TAG, "", 1], [TAG, "", 2]], {}, { nach: '<mergeCells><mergeCell ref="B2:B3"/></mergeCells>' }), /Zeile 2: Hier sind Zellen verbunden/);
  bricht(() => lies([KOPF, [TAG, "", 1]], {}, { nach: '<mergeCells><mergeCell ref="A1:B1"/></mergeCells>' }), /Zeile mit den Namen sind Zellen verbunden/);
  bricht(() => lies([[...KOPF, "Neu"], [TAG, "", 1, "x"]]), /Neu/);
  bricht(() => lies([[], KOPF, [TAG, "", 1]]), /Zeile 1 ist leer/);
});

test("Eine Matrixformel steht nur in einer Zelle, zählt aber für alle, in die sie rechnet", () => {
  const matrix = (ref: string): Zelle => ({ roh: `<c r="ORT"><f t="array" ref="${ref}">X1:Y2</f><v>1</v></c>` });
  const kopf = ["Nr", "Tag", "Zweck", "Betrag"];
  const a = { ignorieren: ["Nr"] };
  // Die Formel steht in „Nr“, das nicht zählt, rechnet aber bis „Betrag“.
  bricht(() => lies([kopf, [matrix("A2:D3"), TAG, "x", 1], [2, TAG, "y", 2]], a), /Zeile 2: In der Spalte „Tag“ steht eine Formel/);
  // Sie beginnt über der Zeile mit den Namen.
  bricht(() => lies([[null, null, null, matrix("D1:D3")], kopf, [1, TAG, "x", 5]], { ...a, kopfzeile: 2 }), /Formel/);
  assert.deepEqual(werte([kopf, [matrix("A2:A3"), TAG, "x", 1], [2, TAG, "y", 2]], a), [["2026-03-03", 100, "x"], ["2026-03-03", 200, "y"]]);
});

test("Eine Formel in einer Spalte, die nicht zählt, oder in der Schlusszeile stört nicht", () => {
  const formel = { roh: '<c r="ORT"><f>SUM(C2:C2)</f><v>10</v></c>' };
  assert.deepEqual(werte([[...KOPF, "Notiz"], [TAG, "x", 1, formel], [null, "Summe", formel]], { ignorieren: ["Notiz"], schlusszeilen: 1 }), [["2026-03-03", 100, "x"]]);
});

test("Mehrere Blätter: nur mit Angabe, und das Ergebnis nennt die anderen", () => {
  const z = [KOPF, [TAG, "x", 1]];
  const mehr = { blaetter: ["Umsätze", "Februar"] };
  bricht(() => lies(z, {}, mehr), /mehrere Blätter: „Umsätze“, „Februar“/);
  bricht(() => lies(z, { blatt: "März" }, mehr), /„März“ gibt es nicht/);
  const a = lies(z, { blatt: "Umsätze" }, mehr);
  assert.equal(a.umsaetze.length, 1);
  assert.match(a.hinweise.join(), /nur das Blatt „Umsätze“/);
});

test("Ausgeblendete Zeilen zählen mit, zu lange Nummern gehen nicht still falsch ein", () => {
  const a = lies([[...KOPF, "Konto"], [TAG, "x", 1, 1234567890123456], [TAG, "y", 2, 12345]], { spalten: { ...spalten, gegenkonto: "Konto" } }, { zeile: { 3: ' hidden="1"' } });
  assert.deepEqual(a.umsaetze.map((u) => u.betragCent), [100, 200]);
  assert.match(a.hinweise.join(), /1 ausgeblendete Zeile zählt mit/);
  assert.match(a.hinweise.join(), /letzten Stellen verloren/);
  assert.doesNotMatch(JSON.stringify(a.umsaetze), /1234567890123456/);
});

test("Sicherheit: Makros, Ziele außerhalb der Datei, fremde Verweise und DOCTYPE", () => {
  const z = [KOPF, [TAG, "x", 1]];
  bricht(() => lies(z, {}, { typ: "application/vnd.ms-excel.sheet.macroEnabled.main+xml" }), /Makros/);
  bricht(() => lies(z, {}, { ziel: "../../../../etc/passwd" }), /fehlt ein Teil/);
  bricht(() => lies(z, {}, { ziel: 'http://boese.example/a.xml" TargetMode="External' }), /kein Blatt/);
  bricht(() => lies(z, {}, { teile: { "xl/worksheets/sheet1.xml": '<!DOCTYPE x [<!ENTITY a "b">]><worksheet/>' } }), /DOCTYPE/);
  bricht(() => lies(z, {}, { teile: { "xl/worksheets/sheet1.xml": " ".repeat(61 * 1024 * 1024) } }), /zu groß/);
  assert.equal(istXlsx(packeZip([{ name: "a.xml", inhalt: "x" }])), false);
  assert.equal(lies([KOPF, [TAG, '=HYPERLINK("http://boese.example")_x0041_', 1]]).umsaetze[0]?.zweck, '=HYPERLINK("http://boese.example")A');
});

test("Ein Text, auf den viele Zellen verweisen, macht aus einer kleinen Datei keine riesige", () => {
  const bisFehler = (bytes: Buffer, muster: RegExp): void => {
    const start = performance.now();
    bricht(() => leseXlsx(bytes, angaben(), "a.xlsx"), muster);
    assert.ok(performance.now() - start < 5_000);
  };
  // Die Namen stehen direkt in der Zelle, denn es gibt nur den einen gemeinsamen Text.
  const kopfFest = KOPF.map((k) => ({ roh: `<c r="ORT" t="inlineStr"><is><t>${k}</t></is></c>` }));
  const mitKopf = (zeichen: number, anzahl: number): Buffer => xlsx([kopfFest, ...Array.from({ length: anzahl }, () => [TAG, { v: 0, t: "s" }, 1])], { teile: { "xl/sharedStrings.xml": `<sst ${N}><si><t>${"x".repeat(zeichen)}</t></si></sst>` } });
  bisFehler(mitKopf(750_000, 20_000), /Zeile 2: In einer Zelle steht mehr Text, als Excel erlaubt/);
  // 32.767 Zeichen sind erlaubt, 20.000 mal sind es aber 655 Millionen.
  bisFehler(mitKopf(32_767, 20_000), /zu viel Text/);
  assert.equal(leseXlsx(mitKopf(32_767, 2), angaben(), "a.xlsx").umsaetze.length, 2);
});

test("Summenzeile: Die Meldung nennt die Zeile und „schlusszeilen“, aber nie bei einem Umsatz", () => {
  const z = [KOPF, [TAG, "x", 1], [TAG, "y", 2]];
  const formel = { roh: '<c r="ORT"><f>SUM(C2:C3)</f><v>3</v></c>' };
  for (const letzte of [["Summe", null, 3], ["Kontostand am 31.03.2026", null, 3], [null, "Summe", 3], [null, null, formel]]) {
    bricht(() => lies([...z, letzte]), /Zeile 4(?!\d)[^]*„schlusszeilen“/);
    assert.equal(lies([...z, letzte], { schlusszeilen: 1 }).umsaetze.length, 2);
  }
  bricht(() => lies([...z, ["Summe", null, 3]]), /zuerst in Zeile 4: „Summe“/);
  // Das sind Umsätze. Als Schlusszeile gezählt, würden sie fehlen.
  for (const letzte of [["25.04.2026", "z", 3], [TAG, "z", "3,00"]]) assert.throws(() => lies([...z, letzte], { datum: "TT.MM.JJJJ", dezimalzeichen: "," }), (f: Error) => /gemischt/.test(f.message) && !/schlusszeilen/.test(f.message));
});

test("Vorgemerkte Umsätze ohne Tag stören nicht", () => {
  const mitStatus = { spalten: { ...spalten, status: "Status" }, werte: { gebucht: ["gebucht"], vorgemerkt: ["vorgemerkt"] } };
  const a = lies([[...KOPF, "Status"], [TAG, "x", 1, "gebucht"], ["offen", "y", 2, "vorgemerkt"], [TAG, "z", 3, "gebucht"]], mitStatus);
  assert.deepEqual(a.umsaetze.map((u) => u.betragCent), [100, 300]);
  bricht(() => lies([[...KOPF, "Status"], [TAG, "x", 1, "gebucht"], ["offen", "y", 2, "gebucht"], [TAG, "z", 3, "gebucht"]], mitStatus), /gemischt, zuerst in Zeile 3/);
});

test("Vorgemerkte Umsätze mit Tag als Text verraten vertauschte Tage und Monate", () => {
  const mitStatus = { spalten: { ...spalten, status: "Status" }, werte: { gebucht: ["gebucht"], vorgemerkt: ["vorgemerkt"] } };
  const kopf = [...KOPF, "Status"];
  // Aus 03.04. hat Excel einen echten Tag gemacht, 25.04. gibt es mit Monat 25 nicht und bleibt Text.
  bricht(() => lies([kopf, ["25.04.2026", "y", 2, "vorgemerkt"], [TAG, "x", 1, "gebucht"]], mitStatus), /gemischt, zuerst in Zeile 2: „25\.04\.2026“.*Tag und Monat vertauscht/);
  bricht(() => lies([kopf, [TAG, "x", 1, "gebucht"], ["25.04.2026", "y", 2, "vorgemerkt"]], mitStatus), /gemischt, zuerst in Zeile 3/);
  // Umgekehrt: Nur der vorgemerkte Umsatz wurde umgewandelt.
  bricht(() => lies([kopf, [TAG, "y", 2, "vorgemerkt"], ["25.04.2026", "x", 1, "gebucht"]], { ...mitStatus, datum: "TT.MM.JJJJ" }), /gemischt, zuerst in Zeile 3/);
  // Ohne Tag bleibt die ganze Zeile außen vor, auch ihr Betrag.
  for (const tag of ["offen", "vorgemerkt", null]) assert.deepEqual(lies([kopf, [tag, "y", "2,00", "vorgemerkt"], [TAG, "x", 1, "gebucht"]], mitStatus).umsaetze.map((u) => u.betragCent), [100]);
});

test("Betrag als Uhrzeit oder in Tausend: 0,5 heißt dort 12:00, 1234560 erscheint als 1.234,56", () => {
  for (const nummer of [18, 19, 20, 21, 45, 46, 47]) bricht(() => lies([KOPF, [TAG, "x", { v: 0.5, s: 2 }]], {}, { teile: { "xl/styles.xml": `<styleSheet ${N}><cellXfs><xf/><xf numFmtId="14"/><xf numFmtId="${nummer}"/></cellXfs></styleSheet>` } }), /als Uhrzeit/);
  bricht(() => lies([KOPF, [TAG, "x", { v: 1_234_560, s: 11 }]]), /gekürzt, z\. B\. in Tausend/);
});

test("Verbundene Zellen: auch viele, überlappende und ungeordnete Bereiche", () => {
  const zeilen = [KOPF, ...Array.from({ length: 20_000 }, () => [TAG, "x", 1])];
  const bereiche = (liste: readonly string[]): Mehr => ({ nach: `<mergeCells>${liste.map((r) => `<mergeCell ref="${r}"/>`).join("")}</mergeCells>` });
  const start = performance.now();
  assert.equal(lies(zeilen, {}, bereiche(Array.from({ length: 50_000 }, (_, i) => `A${30_000 + i}:B${30_000 + i}`))).umsaetze.length, 20_000);
  assert.ok(performance.now() - start < 10_000);
  const z = [KOPF, [TAG, "a", 1], [TAG, "b", 1], [TAG, "c", 1], [TAG, "d", 1]];
  bricht(() => lies(z, {}, bereiche(["A5:B5", "A9:B9"])), /Zeile 5: Hier sind Zellen verbunden/);
  bricht(() => lies(z, {}, bereiche(["A4:A4", "A3:B5"])), /Zeile 3: Hier sind Zellen verbunden/);
});

test("Von LibreOffice 26.8.4 gespeichert: jede Zeile wie eingegeben, Formeln nur außerhalb der gelesenen Spalten", () => {
  const roh = readFileSync(beispiel("umsaetze-2026-03.xlsx"));
  const json = JSON.parse(readFileSync(beispiel("konto-excel-2026.json"), "utf8"));
  const lese = (mehr: object = {}) => {
    const a = leseKontoangaben(JSON.stringify({ ...json, excel: { ...json.excel, ...mehr } })).excel;
    assert.ok(a);
    return leseXlsx(roh, a, "umsaetze-2026-03.xlsx");
  };
  const a = lese();
  assert.deepEqual(a.umsaetze.map((u) => [u.buchungstag, u.name, u.zweck, u.betragCent]), [
    ["2026-03-03", "Bäckerei Beispiel", "RE-2026-014", 119_000],
    ["2026-03-05", "Hosting Beispiel", "Hosting März", -5_950],
    ["2026-03-10", "Blumenladen Beispiel", "RE-2026-015 und RE-2026-016", 35_700],
    ["2026-03-13", "Zahlungsdienst Beispiel", "Auszahlung", 28_850],
    ["2026-03-20", "Privatkonto", "Überweisung privat", -70_000],
    ["2026-03-25", "Hosting Beispiel", '=HYPERLINK("https://example.com";"Zusatzpaket für 5 €")', -5_950],
  ]);
  assert.match(a.hinweise.join(), /nur das Blatt „Umsätze“\. Es gibt: „Umsätze“, „Übersicht“/);
  // „Kontostand“ und die Summe darunter sind Formeln.
  bricht(() => lese({ spalten: { ...json.excel.spalten, saldo: "Kontostand" }, ignorieren: [] }), /Zeile 4: In der Spalte „Kontostand“ steht eine Formel/);
  bricht(() => lese({ schlusszeilen: 0 }), /Zeile 10/);
  bricht(() => lese({ blatt: undefined }), /mehrere Blätter/);
});

test("Dasselbe Ergebnis wie aus der CSV: 4.210,35 + 1.835,50 − 819,00 = 5.226,85", () => {
  const [kopf = [], ...rest] = readFileSync(beispiel("auszug-2026-03.csv"), "utf8").trim().split("\n").map((z) => z.split(";"));
  const tag = (t = ""): number => Date.UTC(Number(t.slice(6)), Number(t.slice(3, 5)) - 1, Number(t.slice(0, 2))) / 86_400_000 + 25_569;
  const zeilen = [["Umsätze im März"], [], kopf, ...rest.map(([t, a = "", b = "", c = "", d = ""]) => [{ v: tag(t), s: 1 }, a, b, { v: c.replace(",", "."), s: 2 }, d])];
  writeFileSync(join(ordner, "auszug.xlsx"), xlsx(zeilen));
  const { csv } = JSON.parse(readFileSync(beispiel("konto-csv-2026.json"), "utf8"));
  const { zeichensatz: _z, trennzeichen: _t, datum: _d, dezimalzeichen: _k, ...gemeinsam } = csv;
  writeFileSync(join(ordner, "angaben.json"), JSON.stringify({ format: "kontoangaben/1", excel: { ...gemeinsam, kopfzeile: 3, auszuege: [{ ...csv.auszuege[0], datei: "auszug.xlsx" }] } }));
  const lauf = (auszug: string, a: string) => {
    const { status, stdout, stderr } = cli("konto", beispiel("buchungen-2026.json"), "--auszug", auszug, "--angaben", a, "--json");
    assert.equal(status, 0, stderr);
    return JSON.parse(stdout);
  };
  const excel = lauf(join(ordner, "auszug.xlsx"), join(ordner, "angaben.json"));
  assert.deepEqual(excel, lauf(beispiel("auszug-2026-03.csv"), beispiel("konto-csv-2026.json")));
  const ohne = cli("konto", beispiel("buchungen-2026.json"), "--auszug", join(ordner, "auszug.xlsx"));
  assert.equal(ohne.status, 1);
  assert.match(ohne.stderr, /unter „excel“/);
  writeFileSync(join(ordner, "alt.xls"), Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2]));
  assert.match(cli("konto", beispiel("buchungen-2026.json"), "--auszug", join(ordner, "alt.xls")).stderr, /alte Excel-Datei/);
});
