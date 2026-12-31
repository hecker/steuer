/** Belege ansehen: nur aus dem Ordner, nur was nichts ausführt */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { liesBeleg } from "../src/beleg.ts";
import { pdfGrund } from "../src/pdf.ts";
import { hole, neuerOrdner, starte } from "./hilfe.ts";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const SKRIPT = `<script>alert(1)</script><svg xmlns="http://www.w3.org/2000/svg" onload="alert(2)"/>`;

/** Ein kleines PDF. `mehr` kommt in den Katalog, `strom` als eigenes Objekt dazu. */
const pdf = (mehr = "", strom: string | Buffer = ""): Buffer => Buffer.concat([
  Buffer.from(`%PDF-1.7\n1 0 obj<</Type/Catalog/Pages 2 0 R${mehr}>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/Contents 4 0 R>>endobj\n4 0 obj<</Length 9>>stream\nBT (a) ET\nendstream endobj\n`, "latin1"),
  Buffer.from(strom), Buffer.from("\ntrailer<</Root 1 0 R>>\n%%EOF"),
]);
const strom = (kopf: string, inhalt: Buffer): Buffer => Buffer.concat([Buffer.from(`9 0 obj<<${kopf}/Length ${inhalt.length}>>stream\n`), inhalt, Buffer.from("\nendstream endobj\n")]);
const JS = "7 0 <</S/JavaScript/JS(app.alert\\(1\\))>>";

const buchung = (id: string, beleg: string) => ({ id, art: "ausgabe", text: id, kategorie: "uebrige", steuerfall: "ohne-umsatzsteuer", netto: "1,00", rechnungsdatum: "2026-01-05", leistungsdatum: "2026-01-05", zahlungsdatum: "2026-01-05", beleg });
const schreibe = (o: string, belege: string[]) => writeFileSync(join(o, "buchungen-2026.json"), JSON.stringify({
  format: "steuern-buchungen/1", jahr: 2026, firma: { name: "Test (erfunden)", rechtsform: "freiberufler", umsatzsteuer: "ist", voranmeldung: "quartal" }, buchungen: belege.map((b, i) => buchung(`b${i}`, b)),
}));
const roh = (pfad: string): string => `/belegdatei?pfad=${encodeURIComponent(pfad)}`;
const seite = (id: string): string => `/buchung?datei=buchungen-2026.json&id=${id}`;

test("Text, Bild und PDF: ansehen aus der Buchung, mit strengen Kopfzeilen", async (t) => {
  const o = neuerOrdner();
  mkdirSync(join(o, "belege"));
  writeFileSync(join(o, "belege/a.txt"), Buffer.from("B\xfcro <b>19 %</b>\r\nZeile 2", "latin1"));
  writeFileSync(join(o, "belege/b.png"), PNG);
  writeFileSync(join(o, "belege/u.txt"), Buffer.from("\ufeffBüro 19 €", "utf16le"));
  assert.deepEqual(liesBeleg(o, "belege/u.txt"), { art: "text", text: "Büro 19 €" });
  writeFileSync(join(o, "belege/c.pdf"), pdf());
  schreibe(o, ["a.txt", "b.png", "belege/c.pdf"]);
  const app = await starte(t, o);
  assert.match((await app.seite(seite("b0"))).text, /<pre class="belegtext"[^>]*>Büro &lt;b&gt;19 %&lt;\/b&gt;\nZeile 2<\/pre>/);
  assert.match((await app.seite(seite("b1"))).text, /<img class="belegbild" src="\.\/belegdatei\?pfad=belege%2Fb\.png"/);
  assert.match((await app.seite(seite("b2"))).text, /<a href="\.\/belegdatei\?pfad=belege%2Fc\.pdf" target="_blank" rel="noopener">PDF/);
  for (const [pfad, typ] of [["belege/b.png", "image/png"], ["belege/c.pdf", "application/pdf"]] as const) {
    const { status, kopf } = await app.seite(roh(pfad));
    assert.equal(status, 200);
    assert.equal(kopf["content-type"], typ);
    assert.equal(kopf["content-security-policy"], "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox");
    assert.equal(kopf["x-content-type-options"], "nosniff");
    assert.equal(kopf["x-frame-options"], "DENY");
    assert.equal(kopf["cross-origin-resource-policy"], "same-origin");
    assert.equal(kopf["cache-control"], "no-store");
  }
  // Text kommt nie als eigene Datei, nur eingesetzt in eine Seite
  assert.equal((await app.seite(roh("belege/a.txt"))).status, 404);
});

test("Ohne Anmeldung und von fremden Seiten gibt es keinen Beleg", async (t) => {
  const o = neuerOrdner();
  writeFileSync(join(o, "b.png"), PNG);
  const app = await starte(t, o);
  assert.equal((await hole(app.port, app.pfad + roh("b.png"))).status, 403);
  assert.equal((await app.seite(roh("b.png"), { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await app.seite(roh("b.png"), { origin: "http://boese.example" })).status, 403);
});

test("Kein Ausbruch aus dem Ordner: Pfade, Links, Verstecktes, Zahlendreher in der Kodierung", { skip: process.platform === "win32" }, async (t) => {
  const [o, fremd] = [neuerOrdner(), neuerOrdner()];
  mkdirSync(join(o, "belege"));
  for (const wo of [join(fremd, "geheim.png"), join(o, ".versteckt.png"), join(o, "belege/da.png")]) writeFileSync(wo, PNG);
  symlinkSync(join(fremd, "geheim.png"), join(o, "link.png"));
  symlinkSync(fremd, join(o, "ordner"));
  const raus = [`${fremd}/geheim.png`, "../geheim.png", `../${fremd.split("/").at(-1)}/geheim.png`, "belege/../../geheim.png", "belege/../belege/da.png", "./belege/da.png", "/belege/da.png", "belege//da.png", "belege\\da.png",
    "belege/da.png\0.txt", "%62elege/da.png", "BELEGE/DA.PNG", ".versteckt.png", "link.png", "ordner/geheim.png", "", "belege", "belege/"];
  schreibe(o, raus.filter((p) => p !== ""));
  const app = await starte(t, o);
  assert.equal((await app.seite(roh("belege/da.png"))).status, 200);
  for (const p of raus) for (const weg of ["/belegdatei", "/beleg"]) assert.equal((await app.seite(`${weg}?pfad=${encodeURIComponent(p)}`)).status, 404, `${weg} ${p}`);
  assert.equal((await app.seite("/belegdatei?pfad=..%2f..%2fetc%2fpasswd")).status, 404);
  assert.equal((await app.seite("/belegdatei")).status, 404);
  // Auch ein Beleg, den die Buchung mit so einem Pfad nennt, führt nicht hinaus.
  for (let i = 0; i < raus.length - 1; i++) assert.doesNotMatch((await app.seite(seite(`b${i}`))).text, /geheim\.png" |pfad=[^"]*(geheim|\.\.|link\.png|versteckt)/);
});

test("Datei nach dem Durchsuchen gegen einen Link getauscht", { skip: process.platform === "win32" }, () => {
  const [o, fremd] = [neuerOrdner(), neuerOrdner()];
  writeFileSync(join(fremd, "geheim.txt"), "GEHEIM");
  symlinkSync(join(fremd, "geheim.txt"), join(o, "a.txt"));
  mkdirSync(join(o, "x"));
  writeFileSync(join(o, "x/geheim.txt"), "eigen");
  assert.deepEqual(liesBeleg(o, "x/geheim.txt"), { art: "text", text: "eigen" });
  renameSync(join(o, "x"), join(o, "alt"));
  symlinkSync(fremd, join(o, "x"));
  for (const p of ["a.txt", "x/geheim.txt"]) assert.equal(liesBeleg(o, p).art, "nicht", p);
  execFileSync("mkfifo", [join(o, "rohr.pdf")]);
  assert.equal(liesBeleg(o, "rohr.pdf").art, "nicht");
});

test("HTML, SVG und falsche Endungen werden nie ausgeliefert", async (t) => {
  const o = neuerOrdner();
  const faelle: [string, string | Buffer, RegExp][] = [
    ["a.html", SKRIPT, /Webseiten können Skripte/], ["b.svg", SKRIPT, /SVG-Dateien können Skripte/], ["c.svgz", SKRIPT, /SVG-Dateien/], ["d.xhtml", SKRIPT, /Webseiten/],
    ["html.png", SKRIPT, /passt nicht zur Endung/], ["svg.jpg", SKRIPT, /passt nicht zur Endung/], ["html.pdf", SKRIPT, /kein PDF/], ["spaet.pdf", Buffer.concat([Buffer.from(SKRIPT), pdf()]), /kein PDF/],
    ["exe.txt", Buffer.from([77, 90, 0, 1]), /kein Text/], ["leer.pdf", "", /leer/], ["f.exe", "MZ", /zeigt die App nicht/], ["ohne", "x", /zeigt die App nicht/], ["g.js", "alert(1)", /zeigt die App nicht/],
  ];
  for (const [name, inhalt] of faelle) writeFileSync(join(o, name), inhalt);
  writeFileSync(join(o, "skript.txt"), SKRIPT);
  schreibe(o, faelle.map(([name]) => name));
  const app = await starte(t, o);
  for (const [name, , grund] of faelle) {
    assert.equal((await app.seite(roh(name))).status, 404, name);
    const { text } = await app.seite(`/beleg?pfad=${encodeURIComponent(name)}`);
    assert.match(text, grund, name);
    assert.doesNotMatch(text, /<script|<svg xmlns|onload="/, name);
  }
  const { text } = await app.seite("/beleg?pfad=skript.txt");
  assert.match(text, /&lt;script&gt;alert/);
  assert.doesNotMatch(text, /<script/);
  // Ein PNG mit der Endung .jpg ist ein Bild. Es zählt der Inhalt, nicht der Name.
  writeFileSync(join(o, "bild.jpg"), PNG);
  assert.equal((await app.seite(roh("bild.jpg"))).kopf["content-type"], "image/png");
});

test("Riesige Dateien werden nicht gelesen", async (t) => {
  const o = neuerOrdner();
  for (const [name, bytes] of [["a.pdf", 5e9], ["b.png", 20_000_001], ["c.txt", 1_000_001]] as const) {
    writeFileSync(join(o, name), "");
    truncateSync(join(o, name), bytes);
  }
  const app = await starte(t, o);
  for (const [name, grenze] of [["a.pdf", 20], ["b.png", 20], ["c.txt", 1]] as const) {
    assert.match((await app.seite(`/beleg?pfad=${name}`)).text, new RegExp(`zu groß \\(über ${grenze} MB\\)`));
    assert.equal((await app.seite(roh(name))).status, 404);
  }
});

test("PDF: Harmloses geht, auch Links, Lesezeichen und angehängte E-Rechnung", () => {
  const gut: [string, Buffer][] = [
    ["einfach", pdf()],
    ["Link zum Anklicken", pdf("", "7 0 obj<</Type/Annot/Subtype/Link/A<</S/URI/URI(https://steuern.dev)>>>>endobj")],
    ["Sprung beim Öffnen", pdf("/OpenAction [3 0 R /Fit]", "7 0 obj<</A<</S/URI/URI(x)>>>>endobj")],
    ["ZUGFeRD-Anhang", pdf("/Names<</EmbeddedFiles 8 0 R>>/AF[7 0 R]", strom("/Type/EmbeddedFile/Subtype/text#2Fxml/Filter/FlateDecode", deflateSync("<xml/>")))],
    ["Lesezeichen", pdf("/Outlines<</First 5 0 R/Last 6 0 R/Count 2>>")],
    ["gepackte Objekte", pdf("", strom("/Type/ObjStm/N 1/First 4/Filter/FlateDecode", deflateSync("7 0 <</A 1>>")))],
    ["Klammern im Text", pdf("/Info(a \\) \\( (b) % c)/ID[<00ff><00>] % Kommentar )\n")],
    ["Leerzeilen am Anfang", Buffer.concat([Buffer.from("\r\n"), pdf()])],
    ["/AA in Bilddaten neben einem Link", pdf("", Buffer.concat([Buffer.from("7 0 obj<</A<</S/URI/URI(x)>>>>endobj\n"), strom("/Subtype/Image/Filter/DCTDecode", Buffer.from("xx/AA /OpenAction (obj"))]))],
    ["Sprung über Verweis, wie LaTeX", pdf("/OpenAction 7 0 R", "7 0 obj<</S/GoTo/D[3 0 R/Fit]>>endobj 8 0 obj<</A<</S/URI/URI(x)>>>>endobj")],
    ["Sprung über Verweis, gepackt", pdf("/OpenAction 7 0 R", strom("/Type/ObjStm/N 2/First 9/Filter/FlateDecode", deflateSync("7 0 8 30 <</S/GoTo/D[3 0 R/Fit]>>      <</A<</S/URI/URI(x)>>>>")))],
    ["Länge über Verweis", pdf("", "9 0 obj<</Length 10 0 R>>stream\r\nabc\r\nendstream\nendobj\n10 0 obj 3 endobj\nxref\n0 1\n0000000000 65535 f \n")],
    ["Querverweise mit Predictor", pdf("", strom("/Type/XRef/W[1 2 1]/Filter/FlateDecode/DecodeParms<</Predictor 12/Columns 4>>", deflateSync("abc")))],
  ];
  for (const [name, inhalt] of gut) assert.equal(pdfGrund(inhalt), null, name);
});

test("PDF: Skripte, Startbefehle und Versteckspiele werden abgelehnt", () => {
  const packung = (kopf: string, inhalt = JS): Buffer => pdf("/OpenAction 7 0 R", strom(kopf, deflateSync(inhalt)));
  const boese: [string, Buffer, RegExp][] = [
    ["Skript beim Öffnen", pdf("/OpenAction<</S/JavaScript/JS(app.alert\\(1\\))>>"), /aktive/],
    ["Name verschleiert", pdf("/OpenAction<</S/J#61va#53cript/JS(x)>>"), /aktive/],
    ["Startbefehl", pdf("/OpenAction<</S/Launch/F(calc.exe)>>"), /aktive/],
    ["Formular sendet", pdf("", "7 0 obj<</AA<</E<</S/SubmitForm/F(http://boese.example)>>>>>>endobj"), /aktive/],
    ["XFA", pdf("/AcroForm<</XFA 7 0 R>>"), /aktive/],
    ["öffnet Adresse", pdf("/OpenAction<</S/URI/URI(http://boese.example)>>"), /Internetadresse/],
    ["öffnet Adresse über Verweis", pdf("/OpenAction 7 0 R", "7 0 obj<</S/URI/URI(http://boese.example)>>endobj"), /Internetadresse/],
    ["verschlüsselt", pdf("/Encrypt 7 0 R"), /verschlüsselt/],
    ["gepackt", packung("/Type/ObjStm/N 1/First 4/Filter/FlateDecode"), /aktive/],
    ["gepackt, Name darin verschleiert", packung("/Type/ObjStm/N 1/First 4/Filter/FlateDecode", JS.replace("Java", "J#61va")), /aktive/],
    ["gepackt ohne Typ", packung("/N 1/First 4/Filter/FlateDecode"), /aktive/],
    ["Typ verschleiert", packung("/Type/Obj#53tm/N 1/F#69rst 4/F#69lter/Flate#44ecode"), /aktive/],
    ["doppelt gepackt", pdf("", strom("/Type/ObjStm/N 1/First 4/Filter[/FlateDecode/FlateDecode]", deflateSync(deflateSync(JS)))), /nicht sicher/],
    ["anderer Filter", packung("/Type/ObjStm/N 1/First 4/Filter[/ASCII85Decode/FlateDecode]"), /nicht sicher/],
    ["Filter über Verweis", packung("/Type/ObjStm/N 1/First 4/Filter 8 0 R"), /nicht sicher/],
    ["Predictor", packung("/Type/ObjStm/N 1/First 4/Filter/FlateDecode/DecodeParms<</Predictor 12>>"), /nicht sicher/],
    ["kaputt gepackt", pdf("", strom("/Type/ObjStm/N 1/First 4/Filter/FlateDecode", Buffer.from("kein zlib"))), /nicht sicher/],
    // Ein Text im Kopf täuscht einen harmlosen Strom vor.
    ["vorgetäuschter Strom", pdf("", Buffer.concat([Buffer.from("9 0 obj<</Type/ObjStm/N 1/First 4/Filter/FlateDecode/X(stream\n"), deflateSync("harmlos"), Buffer.from("endstream)>>stream\n"), deflateSync(JS), Buffer.from("\nendstream endobj")])), /nicht sicher/],
    ["Leerzeichen nach stream", pdf("/OpenAction 7 0 R", Buffer.concat([Buffer.from("9 0 obj<</Type/ObjStm/N 1/First 4/Filter/FlateDecode>>stream \n"), deflateSync(JS), Buffer.from("\nendstream endobj")])), /nicht sicher/],
    ["Objekt in den Daten eines anderen Stroms", pdf("", Buffer.concat([Buffer.from("8 0 obj<</Length 3>>stream\nabc\n9 0 obj<</Type/ObjStm/N 1/First 4/Filter/FlateDecode>> %endstream\nstream\n"), deflateSync(JS), Buffer.from("\nendstream endobj")])), /nicht sicher/],
    ["Objekt in den Daten, Länge stimmt", pdf("", strom("", strom("/Type/ObjStm/N 1/First 4/Filter/FlateDecode", deflateSync(JS)))), /nicht sicher/],
    ["Predictor über Verweis", packung("/Type/ObjStm/N 1/First 4/Filter/FlateDecode/DecodeParms 10 0 R"), /nicht sicher/],
    ["Filter doppelt", packung("/Type/ObjStm/N 1/First 4/Filter/FlateDecode/Filter/FlateDecode"), /nicht sicher/],
    ["Objekt beginnt im Kommentar", pdf("", "8 0 obj<</Predictor 12 %9 0 obj<<\n/Type/ObjStm/N 1/First 4>>stream\n7 0 <<>>\nendstream endobj"), /nicht sicher/],
    ["Objekt beginnt im Text", pdf("", "8 0 obj<</X(9 0 obj<</DecodeParms<</Predictor 12>>%)\n/N 1>>endobj"), /nicht sicher/],
    ["Objektkopf über Kommentar verteilt", pdf("", strom("", Buffer.from("9 0 % x\nobj<</A 1>>"))), /nicht sicher/],
    ["Verzeichnis in den Daten", pdf("", strom("", Buffer.from("xref\n0 0\ntrailer<</Root<<>>>>"))), /nicht sicher/],
    ["Sprung über Verweis öffnet Adresse", pdf("/OpenAction 7 0 R", "7 0 obj<</S/GoTo/D[3 0 R]>>endobj 7 0 obj<</S/URI/URI(x)>>endobj"), /Internetadresse/],
    ["Sprung mit Folgeaktion", pdf("/OpenAction 7 0 R", "7 0 obj<</S/GoTo/D[3 0 R]/Next 8 0 R>>endobj 8 0 obj<</S/URI/URI(x)>>endobj"), /Internetadresse/],
    // 60 MB Nullen in 60 kB
    ["Packbombe", pdf("", strom("/Type/ObjStm/N 1/First 4/Filter/FlateDecode", deflateSync(Buffer.alloc(60_000_000)))), /nicht sicher/],
  ];
  for (const [name, inhalt, grund] of boese) assert.match(pdfGrund(inhalt) ?? "gezeigt", grund, name);
});

test("PDF mit Skript: Die Seite nennt den Grund und den Ort, liefert es aber nicht", async (t) => {
  const o = neuerOrdner();
  writeFileSync(join(o, "a.pdf"), pdf("/OpenAction<</S/JavaScript/JS(x)>>"));
  schreibe(o, ["a.pdf"]);
  const app = await starte(t, o);
  const { text } = await app.seite(seite("b0"));
  assert.match(text, /aktive Inhalte/);
  assert.ok(text.includes(`${o}/a.pdf`));
  assert.doesNotMatch(text, /belegdatei/);
  assert.equal((await app.seite(roh("a.pdf"))).status, 404);
});

/**
 * Zählt die Zeichen, die `arbeit` über Textfunktionen ansieht. Anders als eine Zeit hängt das nicht vom Rechner ab.
 * Wie oft ein Muster innerhalb eines einzigen Aufrufs neu ansetzt, ist so nicht zu sehen. Deshalb kommen die Muster mit zurück.
 */
function gelesen(arbeit: () => unknown): { zeichen: number; muster: Set<string> } {
  const muster = new Set<string>();
  let zeichen = 0;
  const zurueck: (() => void)[] = [];
  const laenge = (x: unknown): number => (x as string).length;
  // Von Hand statt mit t.mock: Das merkt sich jeden der Millionen Aufrufe.
  const zaehle = (ziel: object, name: string, kosten: (selbst: unknown, args: unknown[], ergebnis: unknown) => number) => {
    const echt = Reflect.get(ziel, name) as (...args: unknown[]) => unknown;
    zurueck.push(() => Reflect.set(ziel, name, echt));
    Reflect.set(ziel, name, function (this: unknown, ...args: unknown[]) {
      const ergebnis = Reflect.apply(echt, this, args);
      zeichen += kosten(this, args, ergebnis);
      return ergebnis;
    });
  };
  try {
    zaehle(String.prototype, "charCodeAt", () => 1);
    zaehle(String.prototype, "slice", (_, __, r) => laenge(r));
    zaehle(String.prototype, "startsWith", (_, [wort]) => laenge(wort));
    zaehle(String.prototype, "includes", laenge);
    zaehle(String.prototype, "split", laenge);
    zaehle(String.prototype, "lastIndexOf", laenge);
    zaehle(String.prototype, "indexOf", (text, [, ab = 0], r) => Math.max(0, (Number(r) < 0 ? laenge(text) : Number(r)) - Number(ab)));
    // Darüber laufen auch test, replace, matchAll und split.
    const exec = RegExp.prototype.exec;
    zurueck.push(() => { RegExp.prototype.exec = exec; });
    RegExp.prototype.exec = function (text) {
      const ab = this.global || this.sticky ? this.lastIndex : 0;
      const treffer = Reflect.apply(exec, this, [text]) as RegExpExecArray | null;
      // „sticky“ prüft ohne Treffer nur diese eine Stelle.
      zeichen += treffer ? treffer.index + treffer[0].length - ab : this.sticky ? 1 : text.length - ab;
      muster.add(this.source);
      return treffer;
    };
    arbeit();
  } finally {
    for (const f of zurueck) f();
  }
  return { zeichen, muster };
}

test("Prüfung liest auch ein ungünstiges PDF nur wenige Male", (t) => {
  const link = "8 0 obj<</A<</S/URI/URI(x)>>>>endobj\n";
  const faelle: [string, Buffer, RegExp | null][] = [
    ["Bilder", pdf("", Buffer.concat(Array.from({ length: 150 }, () => strom("/Subtype/Image/Filter/DCTDecode", Buffer.alloc(12_000, 0x28))))), null],
    // Hier muss die Suche nach versteckten Objekten bei jeder Zeile zurückschauen.
    ["Zeilen", pdf("", strom("", Buffer.from("a\nobj".repeat(400_000)))), /nicht sicher/],
    ["Objekte ohne Ende", pdf("/OpenAction 7 0 R", link + "7 0 obj 1 ".repeat(200_000)), /Internetadresse/],
    ["viele Fassungen", pdf("/OpenAction 7 0 R", link + "7 0 obj<</S/GoTo>>endobj ".repeat(80_000)), /Internetadresse/],
    ["viele Fassungen, gepackt", pdf("/OpenAction 7 0 R", link + strom("/Type/ObjStm/N 2/First 9", Buffer.from("7 0 7 200000 ".repeat(70_000) + "/S/GoTo ".repeat(25_000))).toString("latin1")), /Internetadresse/],
    ["Klammern", pdf("", `7 0 obj${"(".repeat(1_000_000)}${")".repeat(1_000_000)}endobj`), null],
  ];
  for (const [name, inhalt, grund] of faelle) {
    let ergebnis: string | null = null;
    const { zeichen, muster } = gelesen(() => { ergebnis = pdfGrund(inhalt); });
    const mal = zeichen / inhalt.length;
    t.diagnostic(`${name}: jedes Zeichen im Schnitt ${mal.toFixed(2)}-mal gelesen`);
    if (grund) assert.match(ergebnis ?? "gezeigt", grund, name);
    else assert.equal(ergebnis, null, name);
    assert.ok(mal <= 20, `${name}: ${mal.toFixed(1)}-mal gelesen, erlaubt ist 20`);
    // „Anfang, dann beliebig viel, dann Ende“ läuft ohne Ende von jedem Anfang aus durch die ganze Datei.
    for (const m of muster) assert.doesNotMatch(m, /(?:\[\\s\\S\]|(?<!\\)\.)[*+]/, `${name}: Das Ende mit indexOf suchen`);
  }
});
