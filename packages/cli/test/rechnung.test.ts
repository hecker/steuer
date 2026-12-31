import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { SteuernFehler } from "@steuern/rechenkern";
import { EINFACH, cii, ubl } from "../../rechenkern/test/rechnunghilfe.ts";
import { PDF_GRENZEN, rechnungsdatenAusPdf as ausPdf } from "../src/pdf.ts";
import { xmlAlsText } from "../src/xmltext.ts";

const wurzel = resolve(import.meta.dirname, "../../..");
const ordner = mkdtempSync(join(tmpdir(), "steuern-rechnung-"));

function cli(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(wurzel, "packages/cli/src/main.ts"), "rechnung", ...args], { encoding: "utf8", cwd: wurzel });
  return { status, stdout, stderr };
}
function lege(name: string, inhalt: string | Buffer): string {
  const pfad = join(ordner, name);
  writeFileSync(pfad, inhalt);
  return pfad;
}
const bricht = (fn: () => unknown, muster: RegExp) => assert.throws(fn, (f) => f instanceof SteuernFehler && muster.test(f.message) || assert.fail(String(f)));

interface Anhang { name: string; daten: Buffer; kopf?: string; roh?: boolean }

/** Kleine PDF mit Anhängen. `modern` legt Verzeichnisse in gepackte Objektströme, wie es neue Programme tun. */
function pdf(anhaenge: Anhang[], { modern = false, trailer = "", names = "" } = {}): Buffer {
  const objekte = new Map<number, string | Buffer>();
  const strom = (kopf: string, daten: Buffer): Buffer => Buffer.concat([Buffer.from(`<< ${kopf} /Length ${daten.length} >>\nstream\r\n`), daten, Buffer.from("\nendstream")]);
  const liste = anhaenge.map((a, i) => {
    const daten = a.roh ? a.daten : deflateSync(a.daten);
    objekte.set(11 + 2 * i, strom(a.kopf ?? "/Type /EmbeddedFile /Filter /FlateDecode", daten));
    objekte.set(10 + 2 * i, `<< /Type /Filespec /F (${a.name}) /UF (${a.name}) /EF << /F ${11 + 2 * i} 0 R >> >>`);
    return `(${a.name}) ${10 + 2 * i} 0 R`;
  });
  objekte.set(1, `<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles 3 0 R >> ${anhaenge.length > 0 ? "/AF [10 0 R]" : ""} >>`);
  objekte.set(2, "<< /Type /Pages /Kids [] /Count 0 >>");
  objekte.set(3, names || `<< /Names [${liste.join(" ")}] >>`);
  const stellen = new Map<number, [number, number, number]>();
  if (modern) {
    const klein = [...objekte].filter((o): o is [number, string] => typeof o[1] === "string");
    let inhalt = "";
    const kopf = klein.map(([n, text], i) => { const stelle = inhalt.length; inhalt += `${text} `; stellen.set(n, [2, 5, i]); objekte.delete(n); return `${n} ${stelle}`; }).join(" ");
    objekte.set(5, strom(`/Type /ObjStm /N ${klein.length} /First ${kopf.length + 1} /Filter /FlateDecode`, deflateSync(Buffer.from(`${kopf} ${inhalt}`, "latin1"))));
  }
  const teile: Buffer[] = [Buffer.from("%PDF-1.7\n")];
  let laenge = teile[0]?.length ?? 0;
  const schreibe = (b: Buffer): void => { teile.push(b); laenge += b.length; };
  for (const [n, o] of objekte) {
    stellen.set(n, [1, laenge, 0]);
    schreibe(Buffer.concat([Buffer.from(`${n} 0 obj\n`), Buffer.from(o as Buffer), Buffer.from("\nendobj\n")]));
  }
  const start = laenge;
  const groesse = 60;
  if (modern) {
    // Mit PNG-Vorhersage „oben“, wie üblich
    let vorher: Buffer = Buffer.alloc(6);
    const zeilen = Array.from({ length: groesse }, (_, n) => {
      const [art, x, y] = n === 4 ? [1, start, 0] : stellen.get(n) ?? [0, 0, 0];
      const z = Buffer.from([art, (x >> 24) & 255, (x >> 16) & 255, (x >> 8) & 255, x & 255, y]);
      const aus = Buffer.from([2, ...z.map((b, i) => (b - (vorher[i] ?? 0)) & 255)]);
      vorher = z;
      return aus;
    });
    schreibe(Buffer.concat([Buffer.from("4 0 obj\n"), strom(`/Type /XRef /Size ${groesse} /W [1 4 1] /Root 1 0 R /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 6 >> ${trailer}`, deflateSync(Buffer.concat(zeilen))), Buffer.from("\nendobj\n")]));
  } else {
    const zeilen = Array.from({ length: groesse }, (_, n) => { const s = stellen.get(n); return s ? `${String(s[1]).padStart(10, "0")} 00000 n \n` : "0000000000 65535 f \n"; });
    schreibe(Buffer.from(`xref\n0 ${groesse}\n${zeilen.join("")}trailer\n<< /Size ${groesse} /Root 1 0 R ${trailer} >>\n`));
  }
  schreibe(Buffer.from(`startxref\n${start}\n%%EOF\n`));
  return Buffer.concat(teile);
}

const XML = Buffer.from(cii(EINFACH));
const rechnungsdatenAusPdf = (b: Buffer): Buffer | null => ausPdf(b)?.daten ?? null;

test("Rechnungsdaten aus der PDF: alte und neue Bauart, Name egal in welcher Schreibweise", () => {
  for (const modern of [false, true]) {
    for (const name of ["factur-x.xml", "ZUGFeRD-invoice.xml", "xrechnung.xml", "daten.xml"]) assert.ok(rechnungsdatenAusPdf(pdf([{ name, daten: XML }], { modern }))?.equals(XML));
    assert.equal(rechnungsdatenAusPdf(pdf([], { modern })), null);
    assert.equal(rechnungsdatenAusPdf(pdf([{ name: "agb.txt", daten: XML }], { modern })), null);
    const zwei = [{ name: "factur-x.xml", daten: XML }, { name: "lieferschein.xml", daten: Buffer.from("<a/>") }];
    assert.ok(rechnungsdatenAusPdf(pdf(zwei, { modern }))?.equals(XML));
  }
  assert.ok(rechnungsdatenAusPdf(Buffer.concat([Buffer.from("Vorspann\n"), pdf([{ name: "factur-x.xml", daten: XML }])]))?.equals(XML));
});

test("Unklare oder bösartige PDF: klare Meldung statt Raten", () => {
  const x = (daten: Buffer) => ({ name: "factur-x.xml", daten });
  bricht(() => rechnungsdatenAusPdf(pdf([x(XML), { name: "xrechnung.xml", daten: Buffer.from(cii({ ...EINFACH, nummer: "R-2" })) }])), /mehrere verschiedene/);
  bricht(() => rechnungsdatenAusPdf(pdf([x(XML)], { trailer: "/Encrypt << /Filter /Standard >>" })), /verschlüsselt/);
  bricht(() => rechnungsdatenAusPdf(pdf([x(Buffer.alloc(PDF_GRENZEN.entpackt + 1))])), /zu groß/);
  bricht(() => rechnungsdatenAusPdf(pdf([{ ...x(Buffer.from("kein deflate")), roh: true }])), /beschädigt/);
  bricht(() => rechnungsdatenAusPdf(pdf([{ ...x(XML), kopf: "/Filter /LZWDecode" }])), /nicht kennt/);
  bricht(() => rechnungsdatenAusPdf(pdf([{ ...x(XML), kopf: "/Filter [/FlateDecode /FlateDecode]" }])), /mehrfach gepackt/);
  bricht(() => rechnungsdatenAusPdf(pdf([{ ...x(XML), kopf: "/F (https://example.org/rechnung.xml)" }])), /nichts nachgeladen/);
  bricht(() => rechnungsdatenAusPdf(pdf([], { names: "<< /Kids [3 0 R 3 0 R] >>" })), /beschädigt/);
  for (const names of ["3 0 R", "null", "<< /Names [(factur-x.xml) 40 0 R] >>"]) bricht(() => rechnungsdatenAusPdf(pdf([], { names })), /beschädigt/);
  bricht(() => rechnungsdatenAusPdf(pdf([], { names: "[".repeat(5000) })), /zu tief/);
  const gut = pdf([x(XML)]);
  const kreis = Number(/startxref\n(\d+)/.exec(gut.toString("latin1"))?.[1]);
  bricht(() => rechnungsdatenAusPdf(pdf([x(XML)], { trailer: `/Prev ${kreis}` })), /beschädigt/);
  bricht(() => rechnungsdatenAusPdf(Buffer.from("%PDF-1.7\nohne Inhalt")), /beschädigt/);
  bricht(() => rechnungsdatenAusPdf(Buffer.from("%PDF-1.7\nstartxref\n9999999999\n%%EOF")), /beschädigt/);
});

/** PDF aus einzelnen Objekten. `strom` legt Einträge in einen gepackten Objektstrom: [Nummer, Stelle im Inhalt]. */
function roh(objekte: Record<number, string>, strom?: { eintraege: [number, number][]; inhalt: string }): Buffer {
  const teile: Buffer[] = [Buffer.from("%PDF-1.7\n")];
  const lage = (): number => teile.reduce((n, t) => n + t.length, 0);
  const gepackt = (kopf: string, daten: Buffer): Buffer => { const d = deflateSync(daten); return Buffer.concat([Buffer.from(`<< ${kopf} /Filter /FlateDecode /Length ${d.length} >>\nstream\n`), d, Buffer.from("\nendstream\nendobj\n")]); };
  const eintraege: [number, number, number, number][] = [];
  for (const [n, o] of Object.entries(objekte)) { eintraege.push([Number(n), 1, lage(), 0]); teile.push(Buffer.from(`${n} 0 obj\n${o}\nendobj\n`)); }
  if (strom) {
    const kopf = strom.eintraege.map((e) => e.join(" ")).join(" ");
    strom.eintraege.forEach(([n], i) => eintraege.push([n, 2, 9000, i]));
    eintraege.push([9000, 1, lage(), 0]);
    teile.push(Buffer.from("9000 0 obj\n"), gepackt(`/Type /ObjStm /N ${strom.eintraege.length} /First ${kopf.length + 1}`, Buffer.from(`${kopf} ${strom.inhalt}`)));
  }
  const start = lage();
  const index = eintraege.map(([n]) => `${n} 1`).join(" ");
  const zeilen = Buffer.concat(eintraege.map(([, art, x, y]) => { const b = Buffer.alloc(9); b.writeUInt8(art, 0); b.writeUInt32BE(x, 1); b.writeUInt32BE(y, 5); return b; }));
  teile.push(Buffer.from("9001 0 obj\n"), gepackt(`/Type /XRef /Size 9002 /W [1 4 4] /Index [${index}] /Root 1 0 R`, zeilen), Buffer.from(`startxref\n${start}\n%%EOF\n`));
  return Buffer.concat(teile);
}

/** Dauer in Sekunden und zusätzlicher Speicher in MB, in einem eigenen Prozess gemessen */
function miss(name: string, inhalt: Buffer): { sekunden: number; mb: number; fehler: string } {
  const pfad = lege(name, inhalt);
  const start = performance.now();
  const lauf = spawnSync(process.execPath, ["--max-old-space-size=300", "--import", "data:text/javascript,process.on('exit',()=>process.stderr.write('\\nMB '+Math.round(process.resourceUsage().maxRSS/1024)))", join(wurzel, "packages/cli/src/main.ts"), "rechnung", pfad, "--json"], { encoding: "utf8", cwd: wurzel });
  assert.equal(lauf.status, 1, lauf.stderr);
  return { sekunden: (performance.now() - start) / 1000, mb: Number(/MB (\d+)/.exec(lauf.stderr)?.[1]), fehler: JSON.parse(lauf.stdout).fehler[0] };
}

test("Kleine PDF mit riesigem Aufwand: schneller Abbruch, wenig Speicher", () => {
  const liste = `[${"1 ".repeat(20_000)}]`;
  const nummern = Array.from({ length: 3_000 }, (_, i) => i + 100);
  const katalog = (namen: string) => ({ 1: `<< /Type /Catalog /Names << /EmbeddedFiles << /Names [${namen}] >> >> >>` });
  const faelle: Record<string, Buffer> = {
    // 3.000 Einträge zeigen auf dieselbe Liste. Gelesen wird nur, was gebraucht wird.
    "gleiche-liste": roh(katalog(`(factur-x.xml) ${nummern[0]} 0 R`), { eintraege: nummern.map((n) => [n, 0]), inhalt: liste }),
    // 150 Anhänge, jeder eine eigene Zahl von Werten: Die Grenze gilt für alle zusammen.
    "viele-listen": roh(katalog(nummern.slice(0, 150).map((n) => `(a.xml) ${n} 0 R`).join(" ")), { eintraege: nummern.map((n) => [n, 0]), inhalt: `<< /EF << >> /X ${liste} >>` }),
    // 200.000 kleine Objekte in einer Namensliste
    "viele-kleine": roh(katalog("(a.xml) << /EF << /F 5 0 R >> >> ".repeat(200_000))),
    "lange-liste-af": roh({ 1: `<< /Type /Catalog /AF [${"1 ".repeat(300_000)}] >>` }),
    "lange-texte": roh(katalog(nummern.slice(0, 150).map((n) => `(a.xml) ${n} 0 R`).join(" ")), { eintraege: nummern.map((n) => [n, 0]), inhalt: `<< /EF << >> /X (${"a".repeat(5_000_000)}) >>` }),
    kette: roh({ 1: "<< /Type /Catalog /Names 100 0 R >>", ...Object.fromEntries(Array.from({ length: 6_000 }, (_, i) => [i + 100, `${i + 101} 0 R`])) }),
  };
  for (const [name, inhalt] of Object.entries(faelle)) {
    assert.ok(inhalt.length < 8_000_000, name);
    const m = miss(`${name}.pdf`, inhalt);
    assert.match(m.fehler, /^Datei nicht lesbar/, name);
    assert.ok(m.sekunden < 10 && m.mb < 400, `${name}: ${JSON.stringify(m)}`);
  }
});

test("Weitere XML neben den Rechnungsdaten: gezählt, nicht geöffnet", () => {
  const zwei = pdf([{ name: "factur-x.xml", daten: XML }, { name: "rechnung.xml", daten: Buffer.from("<a/>") }, { name: "agb.txt", daten: XML }]);
  assert.equal(ausPdf(zwei)?.weitereXml, 1);
  assert.match(cli(lege("zwei.pdf", zwei)).stdout, /noch eine XML-Datei/);
  assert.equal(ausPdf(pdf([{ name: "factur-x.xml", daten: XML }]))?.weitereXml, 0);
});

test("Zerstörte PDF: jede Stelle führt zu Daten oder zu einer Meldung, nie zum Absturz", () => {
  for (const modern of [false, true]) {
    const gut = pdf([{ name: "factur-x.xml", daten: XML }], { modern });
    for (let i = 0; i < gut.length; i += 3) {
      for (const b of [Buffer.concat([gut.subarray(0, i), gut.subarray(i + 1)]), Buffer.from(gut).fill(0x39, i, i + 1), gut.subarray(0, i)]) {
        if (!b.includes("%PDF-")) continue;
        try { ausPdf(b); } catch (f) { if (!(f instanceof SteuernFehler)) assert.fail(`Stelle ${i}: ${String(f)}`); }
      }
    }
  }
});

test("Zeichensätze: Umlaute bleiben richtig oder es gibt eine Meldung", () => {
  const latin = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><a>Müller</a>', "latin1");
  assert.match(xmlAlsText(latin), /Müller/);
  assert.match(xmlAlsText(Buffer.from("\ufeff<a>Müller</a>", "utf16le")), /Müller/);
  bricht(() => xmlAlsText(Buffer.from("<a>Müller</a>", "latin1")), /Zeichensatz/);
  bricht(() => xmlAlsText(Buffer.from('<?xml version="1.0" encoding="EBCDIC-XY"?><a/>')), /Zeichensatz/);
});

test("Befehl „rechnung“: Text und JSON, das Original bleibt gleich", () => {
  for (const [name, inhalt] of [["r.xml", ubl(EINFACH)], ["r.pdf", pdf([{ name: "factur-x.xml", daten: XML }], { modern: true })]] as const) {
    const pfad = lege(name, inhalt);
    const vorher = readFileSync(pfad);
    const text = cli(pfad);
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /Rechenfehler: keine gefunden[\s\S]*Fehlende Pflichtangaben: keine gefunden[\s\S]*netto 100,00 €, Steuer 19,00 €, Steuerfall inland-19[\s\S]*Vorsteuer in diesem Vorschlag: 19,00 €[\s\S]*sendet nichts/);
    assert.equal(name === "r.pdf", /Das Bild der PDF liest das Programm nicht/.test(text.stdout));
    assert.equal(JSON.parse(cli(pfad, "--json").stdout).vorsteuerVorschlagCent, 1900);
    assert.ok(readFileSync(pfad).equals(vorher));
  }
  const anders = cli(join(ordner, "r.pdf"), "--bild-brutto", "191,00");
  assert.equal(anders.status, 0);
  assert.match(anders.stdout, /Unterschied 72,00 €[\s\S]*noch keiner/);
});

test("Beispiel: 3 × 120 − 36 = 324,00, 19 % = 61,56, brutto 385,56", () => {
  const p = JSON.parse(cli(join(wurzel, "beispiel/e-rechnung-2026.xml"), "--bild-brutto", "385,56", "--json").stdout);
  assert.deepEqual([p.rechenfehler, p.fehlendeAngaben, p.fragen, p.vorsteuerVorschlagCent], [[], [], [], 6156]);
});

test("Befehl „rechnung“: drei Arten von Problemen bleiben getrennt", () => {
  const kaputt = cli(lege("kaputt.xml", "<Invoice"), "--json");
  assert.equal(kaputt.status, 1);
  assert.match(JSON.parse(kaputt.stdout).fehler[0], /^Datei nicht lesbar/);
  const s = EINFACH.summen;
  const falsch = cli(lege("falsch.xml", ubl({ ...EINFACH, summen: { ...s, brutto: "120.00", zahlbar: "120.00" }, verkaeufer: { name: null } })));
  assert.equal(falsch.status, 0);
  assert.match(falsch.stdout, /Rechenfehler:\n- Brutto: .*Unterschied: 1,00 €[\s\S]*Fehlende Pflichtangaben:\n- Name des Verkäufers/);
});

test("PDF ohne Rechnungsdaten: Meldung, mit Tagen die Übergangsregel", () => {
  const pfad = lege("einfach.pdf", pdf([]));
  assert.equal(cli(pfad).status, 1);
  assert.match(cli(pfad).stderr, /keine Rechnungsdaten.*rät keine Beträge/);
  const tage = ["--rechnungsdatum", "2027-01-15", "--leistungsdatum"];
  assert.match(cli(pfad, ...tage, "2026-12-20").stdout, /30\.06\.2027/);
  assert.match(cli(pfad, ...tage, "2027-01-10").stdout, /Gesamtumsatz des Ausstellers 2026/);
  assert.match(cli(pfad, ...tage, "2027-01-10", "--bild-brutto", "250,00").stdout, /immer Papier/);
});

test("Falscher Aufruf: Code 2", () => {
  const pfad = lege("a.xml", ubl(EINFACH));
  for (const args of [[], [pfad, "--bild-brutto", "1.385,56"], [pfad, "--rechnungsdatum", "2027-01-15"], [pfad, "--rechnungsdatum", "2027-01-15", "--leistungsdatum", "2027-01-10"], [pfad, "--zeitraum", "2026-Q1"]]) assert.equal(cli(...args).status, 2, args.join(" "));
  assert.equal(cli(join(ordner, "gibt-es-nicht.xml")).status, 1);
  assert.equal(cli(ordner).status, 1);
});

test("Textausgabe nennt das Feld für einen negativen Teil und für eine Gutschrift", () => {
  // 100,00 zu 19 % = 19,00 und −20,00 zu 7 % = −1,40: netto 80,00, Steuer 17,60
  const gemischt = lege("pfand.xml", cii({
    positionen: [{ preis: "100.00", netto: "100.00" }, { menge: "-1", preis: "20.00", netto: "-20.00", satz: "7" }],
    steuern: [{ netto: "100.00", steuer: "19.00" }, { netto: "-20.00", steuer: "-1.40", satz: "7" }],
    summen: { positionen: "80.00", netto: "80.00", steuer: "17.60", brutto: "97.60", zahlbar: "97.60" },
  }));
  assert.match(cli(gemischt).stdout, /netto -20,00 €, Steuer -1,40 €, Steuerfall inland-7, Teil derselben Rechnung \("negativerTeil": true\)/);
  assert.match(cli(lege("gutschrift.xml", cii({ ...EINFACH, art: "381" }))).stdout, /Gutschrift \("korrektur": true\)/);
});
