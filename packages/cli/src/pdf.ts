/**
 * Holt die eingebetteten Rechnungsdaten (ZUGFeRD, Factur-X) aus einer PDF. Liest nur die Liste der Anhänge.
 * Text, Bilder, Skripte und Verweise bleiben unberührt. Ist die PDF beschädigt, wird nichts geraten oder repariert.
 */
import { inflateSync } from "node:zlib";
import { SteuernFehler } from "@steuern/rechenkern";

/** `entpackt`, `gelesen`, `werte` und `sekunden` gelten für die ganze Datei zusammen, nicht je Objekt. Rechnungen brauchen einen Bruchteil davon. */
export const PDF_GRENZEN = { bytes: 50_000_000, entpackt: 60_000_000, gelesen: 30_000_000, werte: 300_000, sekunden: 20, tiefe: 40, objekte: 500_000, abschnitte: 200, anhaenge: 200 } as const;

/** Namen nach ZUGFeRD und Factur-X */
const RECHNUNGSNAMEN = /^(factur-x|xrechnung|zugferd-invoice)\.xml$/i;

const unsicher = (grund: string): SteuernFehler =>
  new SteuernFehler(`Datei nicht lesbar: Die PDF ist nicht sicher lesbar. ${grund} Öffne sie in einem PDF-Programm, speichere den Anhang mit den Rechnungsdaten (XML) und gib die XML-Datei an.`);
const kaputt = (): SteuernFehler => unsicher("Ihr Aufbau ist beschädigt.");

class Name {
  readonly wert: string;
  constructor(wert: string) { this.wert = wert; }
}
class Verweis {
  readonly nummer: number;
  readonly generation: number;
  constructor(nummer: number, generation: number) { this.nummer = nummer; this.generation = generation; }
}
class Strom {
  readonly kopf: Verzeichnis;
  readonly daten: Buffer;
  constructor(kopf: Verzeichnis, daten: Buffer) { this.kopf = kopf; this.daten = daten; }
}
type Verzeichnis = Map<string, Wert>;
type Wert = null | boolean | number | Buffer | Name | Verweis | Strom | Verzeichnis | Wert[];

const LEER = new Set([0, 9, 10, 12, 13, 32]);
const TRENNER = new Set([...Buffer.from("()<>[]{}/%")]);

/** Zählt den Aufwand für die ganze Datei. Viele kleine oder immer wieder dieselben Teile zählen so viel wie ein großer. */
class Aufwand {
  #gelesen = 0;
  #werte = 0;
  #entpackt = 0;
  readonly #ende = performance.now() + PDF_GRENZEN.sekunden * 1000;

  lies(bytes: number): void {
    this.#gelesen += bytes;
    if (this.#gelesen > PDF_GRENZEN.gelesen) throw unsicher("Sie ist zu aufwendig zu lesen.");
  }
  wert(): void {
    if (++this.#werte > PDF_GRENZEN.werte) throw unsicher("Sie enthält zu viele Teile.");
    if (performance.now() > this.#ende) throw unsicher("Das Lesen dauert zu lange.");
  }
  get rest(): number { return PDF_GRENZEN.entpackt - this.#entpackt; }
  entpacke(bytes: number): void {
    this.#entpackt += bytes;
    if (this.rest < 0) throw unsicher("Entpackt ist sie zu groß.");
  }
}

/** Liest einzelne Werte ab einer Stelle */
class Zeiger {
  readonly b: Buffer;
  i: number;
  readonly aufwand: Aufwand;
  constructor(b: Buffer, i: number, aufwand: Aufwand) { this.b = b; this.i = i; this.aufwand = aufwand; }

  leer(): void {
    const start = this.i;
    for (; this.i < this.b.length; this.i++) {
      const c = this.b[this.i] ?? 0;
      if (c === 0x25) while (this.i < this.b.length && this.b[this.i] !== 10 && this.b[this.i] !== 13) this.i++;
      else if (!LEER.has(c)) break;
    }
    this.aufwand.lies(this.i - start);
  }

  wort(): string {
    this.leer();
    const start = this.i;
    while (this.i < this.b.length && this.i - start < 200 && !LEER.has(this.b[this.i] ?? 0) && !TRENNER.has(this.b[this.i] ?? 0)) this.i++;
    this.aufwand.lies(this.i - start);
    return this.b.toString("latin1", start, this.i);
  }

  ganzzahl(): number {
    const w = this.wort();
    if (!/^\d{1,10}$/.test(w)) throw kaputt();
    return Number(w);
  }

  steht(text: string): boolean {
    this.leer();
    if (this.b.toString("latin1", this.i, this.i + text.length) !== text) return false;
    this.i += text.length;
    return true;
  }

  wert(tiefe = 0): Wert {
    if (tiefe > PDF_GRENZEN.tiefe) throw unsicher("Sie ist zu tief verschachtelt.");
    this.aufwand.wert();
    this.leer();
    if (this.i >= this.b.length) throw kaputt();
    if (this.steht("<<")) {
      const v: Verzeichnis = new Map();
      while (!this.steht(">>")) {
        const k = this.wert(tiefe + 1);
        if (!(k instanceof Name) || v.has(k.wert)) throw kaputt();
        v.set(k.wert, this.wert(tiefe + 1));
      }
      return v;
    }
    if (this.steht("[")) {
      const liste: Wert[] = [];
      while (!this.steht("]")) liste.push(this.wert(tiefe + 1));
      return liste;
    }
    if (this.steht("/")) {
      const start = this.i;
      while (this.i < this.b.length && !LEER.has(this.b[this.i] ?? 0) && !TRENNER.has(this.b[this.i] ?? 0)) this.i++;
      this.aufwand.lies(this.i - start);
      return new Name(this.b.toString("latin1", start, this.i).replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16))));
    }
    if (this.steht("(")) return this.#text();
    if (this.steht("<")) {
      const ende = this.b.indexOf(0x3e, this.i);
      this.aufwand.lies(Math.max(ende - this.i, 0));
      const hex = ende < 0 ? "" : this.b.toString("latin1", this.i, ende).replace(/\s/g, "");
      if (ende < 0 || !/^[0-9a-fA-F]*$/.test(hex)) throw kaputt();
      this.i = ende + 1;
      return Buffer.from(hex.length % 2 ? `${hex}0` : hex, "hex");
    }
    const w = this.wort();
    if (w === "true" || w === "false") return w === "true";
    if (w === "null") return null;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) throw kaputt();
    const nach = this.i;
    if (/^\d{1,10}$/.test(w)) {
      const generation = this.wort();
      if (/^\d{1,5}$/.test(generation) && this.wort() === "R") return new Verweis(Number(w), Number(generation));
      this.i = nach;
    }
    return Number(w);
  }

  #text(): Buffer {
    const start = this.i;
    for (let klammern = 1; klammern > 0; this.i++) {
      const c = this.b[this.i];
      if (c === undefined) throw kaputt();
      if (c === 0x5c) this.i++;
      else if (c === 0x28) klammern++;
      else if (c === 0x29) klammern--;
    }
    const roh = this.b.subarray(start, this.i - 1);
    this.aufwand.lies(roh.length);
    const aus = Buffer.alloc(roh.length);
    let n = 0;
    for (let i = 0; i < roh.length; i++) {
      const c = roh[i] ?? 0;
      if (c !== 0x5c) { aus[n++] = c; continue; }
      const oktal = /^[0-7]{1,3}/.exec(roh.toString("latin1", i + 1, i + 4))?.[0];
      if (oktal) { aus[n++] = Number.parseInt(oktal, 8) & 0xff; i += oktal.length; continue; }
      const f = roh[++i] ?? 0;
      if (f === 13 && roh[i + 1] === 10) i++;
      if (f !== 10 && f !== 13) aus[n++] = ({ n: 10, r: 13, t: 9, b: 8, f: 12 } as Record<string, number>)[String.fromCharCode(f)] ?? f;
    }
    return aus.subarray(0, n);
  }
}

type Eintrag = { art: "stelle"; stelle: number; generation: number } | { art: "strom"; strom: number; index: number } | { art: "frei" };

class Pdf {
  readonly #b: Buffer;
  readonly #tabelle = new Map<number, Eintrag>();
  readonly #offen = new Set<number>();
  /** Entpackte Objektströme mit der Stelle jedes Objekts darin */
  readonly #stroeme = new Map<number, { daten: Buffer; stellen: Map<number, number> }>();
  readonly #aufwand = new Aufwand();
  readonly kopf: Verzeichnis = new Map();

  constructor(b: Buffer) {
    this.#b = b;
    const ende = b.lastIndexOf("startxref");
    if (ende < 0) throw kaputt();
    this.#leseTabellen(this.#zeiger(b, ende + 9).ganzzahl());
    if (this.kopf.has("Encrypt")) throw unsicher("Sie ist verschlüsselt oder mit Rechten geschützt.");
  }

  #zeiger(b: Buffer, stelle: number): Zeiger {
    return new Zeiger(b, stelle, this.#aufwand);
  }

  /** Neueste Tabelle zuerst: Was schon da ist, gilt. */
  #leseTabellen(start: number): void {
    const gesehen = new Set<number>();
    const stapel = [start];
    for (let stelle = stapel.pop(); stelle !== undefined; stelle = stapel.pop()) {
      if (gesehen.has(stelle) || gesehen.size >= PDF_GRENZEN.abschnitte || stelle >= this.#b.length) throw kaputt();
      gesehen.add(stelle);
      const z = this.#zeiger(this.#b, stelle);
      const kopf = z.steht("xref") ? this.#alteTabelle(z) : this.#tabellenstrom(stelle);
      for (const [k, v] of kopf) if (!this.kopf.has(k)) this.kopf.set(k, v);
      const [vorher, strom] = [kopf.get("Prev"), kopf.get("XRefStm")];
      for (const s of [vorher, strom]) {
        if (s === undefined) continue;
        if (typeof s !== "number" || !Number.isInteger(s) || s < 0) throw kaputt();
        stapel.push(s);
      }
    }
  }

  #merke(nummer: number, e: Eintrag): void {
    if (this.#tabelle.has(nummer)) return;
    if (this.#tabelle.size >= PDF_GRENZEN.objekte) throw unsicher("Sie enthält zu viele Teile.");
    this.#tabelle.set(nummer, e);
  }

  #alteTabelle(z: Zeiger): Verzeichnis {
    while (!z.steht("trailer")) {
      const [erste, anzahl] = [z.ganzzahl(), z.ganzzahl()];
      for (let n = 0; n < anzahl; n++) {
        const [stelle, generation, art] = [z.ganzzahl(), z.ganzzahl(), z.wort()];
        if (art !== "n" && art !== "f") throw kaputt();
        this.#merke(erste + n, art === "n" ? { art: "stelle", stelle, generation } : { art: "frei" });
      }
    }
    const kopf = z.wert();
    if (!(kopf instanceof Map)) throw kaputt();
    return kopf;
  }

  #tabellenstrom(stelle: number): Verzeichnis {
    const strom = this.#objektAn(stelle, null);
    if (!(strom instanceof Strom) || !istName(strom.kopf.get("Type"), "XRef")) throw kaputt();
    const breiten = strom.kopf.get("W");
    const bereiche = strom.kopf.get("Index") ?? [0, strom.kopf.get("Size") ?? 0];
    if (!Array.isArray(breiten) || breiten.length < 3 || !Array.isArray(bereiche)) throw kaputt();
    const [w0, w1, w2] = breiten.map((w) => (typeof w === "number" && Number.isInteger(w) && w >= 0 && w <= 6 ? w : -1)) as [number, number, number];
    if (w0 < 0 || w1 < 1 || w2 < 0) throw kaputt();
    const daten = this.entpacke(strom);
    let i = 0;
    const zahl = (breite: number, sonst: number): number => {
      if (breite === 0) return sonst;
      if (i + breite > daten.length) throw kaputt();
      i += breite;
      return daten.readUIntBE(i - breite, breite);
    };
    for (let b = 0; b < bereiche.length; b += 2) {
      const [erste, anzahl] = [bereiche[b], bereiche[b + 1]];
      if (typeof erste !== "number" || typeof anzahl !== "number") throw kaputt();
      for (let n = 0; n < anzahl; n++) {
        const [art, x, y] = [zahl(w0, 1), zahl(w1, 0), zahl(w2, 0)];
        this.#merke(erste + n, art === 1 ? { art: "stelle", stelle: x, generation: y } : art === 2 ? { art: "strom", strom: x, index: y } : { art: "frei" });
      }
    }
    return strom.kopf;
  }

  #objektAn(stelle: number, erwartet: { nummer: number; generation: number } | null): Wert {
    const z = this.#zeiger(this.#b, stelle);
    const [nummer, generation] = [z.ganzzahl(), z.ganzzahl()];
    if (!z.steht("obj") || (erwartet && (erwartet.nummer !== nummer || erwartet.generation !== generation))) throw kaputt();
    const wert = z.wert();
    if (!(wert instanceof Map) || !z.steht("stream")) return wert;
    if (this.#b[z.i] === 13) z.i++;
    if (this.#b[z.i] !== 10) throw kaputt();
    const start = z.i + 1;
    if (wert.has("F")) throw unsicher("Sie verweist auf eine andere Datei. Aus Sicherheitsgründen wird nichts nachgeladen.");
    const laenge = this.wert(wert.get("Length"));
    if (typeof laenge !== "number" || !Number.isInteger(laenge) || laenge < 0 || start + laenge > this.#b.length) throw kaputt();
    if (!this.#zeiger(this.#b, start + laenge).steht("endstream")) throw kaputt();
    return new Strom(wert, this.#b.subarray(start, start + laenge));
  }

  /** Löst Verweise auf. Kreise brechen ab. */
  wert(w: Wert | undefined): Wert {
    if (!(w instanceof Verweis)) return w ?? null;
    const e = this.#tabelle.get(w.nummer);
    if (!e || e.art === "frei") return null;
    if (this.#offen.has(w.nummer)) throw kaputt();
    if (this.#offen.size >= PDF_GRENZEN.tiefe) throw unsicher("Sie ist zu tief verschachtelt.");
    this.#offen.add(w.nummer);
    try {
      return this.wert(e.art === "stelle" ? this.#objektAn(e.stelle, w) : this.#ausStrom(e.strom, w.nummer));
    } finally {
      this.#offen.delete(w.nummer);
    }
  }

  /** Liest nur das gesuchte Objekt, nicht den ganzen Objektstrom. */
  #ausStrom(strom: number, nummer: number): Wert {
    let inhalt = this.#stroeme.get(strom);
    if (!inhalt) {
      if (this.#tabelle.get(strom)?.art !== "stelle") throw kaputt();
      const s = this.wert(new Verweis(strom, 0));
      if (!(s instanceof Strom) || !istName(s.kopf.get("Type"), "ObjStm")) throw kaputt();
      const [anzahl, erstes] = [this.wert(s.kopf.get("N")), this.wert(s.kopf.get("First"))];
      if (typeof anzahl !== "number" || typeof erstes !== "number" || anzahl > PDF_GRENZEN.objekte) throw kaputt();
      const daten = this.entpacke(s);
      const z = this.#zeiger(daten, 0);
      const stellen = new Map<number, number>();
      for (let n = 0; n < anzahl; n++) stellen.set(z.ganzzahl(), erstes + z.ganzzahl());
      inhalt = { daten, stellen };
      this.#stroeme.set(strom, inhalt);
    }
    const stelle = inhalt.stellen.get(nummer);
    if (stelle === undefined) throw kaputt();
    return this.#zeiger(inhalt.daten, stelle).wert();
  }

  entpacke(s: Strom): Buffer {
    const einzeln = (w: Wert): Wert => (Array.isArray(w) ? (w.length > 1 ? undefined : this.wert(w[0])) ?? null : w);
    const roh = this.wert(s.kopf.get("Filter"));
    if (Array.isArray(roh) && roh.length > 1) throw unsicher("Der Anhang ist mehrfach gepackt.");
    const filter = einzeln(roh);
    if (filter === null) return s.daten;
    if (!istName(filter, "FlateDecode") && !istName(filter, "Fl")) throw unsicher("Der Anhang ist in einer Art gepackt, die das Programm nicht kennt.");
    // Auch wer viel liest und wenig auspackt, verbraucht Zeit.
    this.#aufwand.entpacke(s.daten.length);
    let daten: Buffer;
    try {
      daten = inflateSync(s.daten, { maxOutputLength: Math.max(this.#aufwand.rest, 1) });
    } catch (fehler) {
      if (fehler instanceof RangeError) throw unsicher("Entpackt ist sie zu groß.");
      throw kaputt();
    }
    this.#aufwand.entpacke(daten.length);
    const angaben = einzeln(this.wert(s.kopf.get("DecodeParms")));
    return angaben instanceof Map ? this.#ohneVorhersage(daten, angaben) : daten;
  }

  /** PNG-Vorhersage, üblich bei Tabellenströmen */
  #ohneVorhersage(daten: Buffer, angaben: Verzeichnis): Buffer {
    const zahl = (name: string, sonst: number): number => {
      const w = this.wert(angaben.get(name)) ?? sonst;
      if (typeof w !== "number" || !Number.isInteger(w) || w < 1 || w > 10_000) throw kaputt();
      return w;
    };
    const art = zahl("Predictor", 1);
    if (art === 1) return daten;
    if (art < 10 || zahl("Colors", 1) !== 1 || zahl("BitsPerComponent", 8) !== 8) throw unsicher("Der Anhang ist in einer Art gepackt, die das Programm nicht kennt.");
    const breite = zahl("Columns", 1);
    if (daten.length % (breite + 1) !== 0) throw kaputt();
    const zeilen = daten.length / (breite + 1);
    const aus = Buffer.alloc(zeilen * breite);
    for (let z = 0; z < zeilen; z++) {
      const filter = daten[z * (breite + 1)] ?? 0;
      if (filter > 4) throw kaputt();
      for (let i = 0; i < breite; i++) {
        const links = i > 0 ? aus[z * breite + i - 1] ?? 0 : 0;
        const oben = z > 0 ? aus[(z - 1) * breite + i] ?? 0 : 0;
        let dazu = filter === 1 ? links : filter === 2 ? oben : filter === 3 ? (links + oben) >> 1 : 0;
        if (filter === 4) {
          const schraeg = i > 0 && z > 0 ? aus[(z - 1) * breite + i - 1] ?? 0 : 0;
          const [a, b, c] = [Math.abs(oben - schraeg), Math.abs(links - schraeg), Math.abs(links + oben - 2 * schraeg)];
          dazu = a <= b && a <= c ? links : b <= c ? oben : schraeg;
        }
        aus[z * breite + i] = ((daten[z * (breite + 1) + 1 + i] ?? 0) + dazu) & 0xff;
      }
    }
    return aus;
  }
}

const istName = (w: Wert | undefined, name: string): boolean => w instanceof Name && w.wert === name;

function text(w: Wert): string {
  if (!Buffer.isBuffer(w)) return "";
  if (w[0] === 0xfe && w[1] === 0xff) return new TextDecoder("utf-16be").decode(w);
  return w.toString(w[0] === 0xef && w[1] === 0xbb ? "utf8" : "latin1").replace(/^\uFEFF/, "");
}

/** Alle Anhänge der PDF: aus der Namensliste und aus den zugeordneten Dateien (AF) */
function anhaenge(pdf: Pdf): { name: string; daten: () => Buffer }[] {
  const katalog = pdf.wert(pdf.kopf.get("Root"));
  if (!(katalog instanceof Map)) throw kaputt();
  const dateien: Wert[] = [];
  let besucht = 0;
  const baum = (w: Wert | undefined, tiefe: number): void => {
    const knoten = pdf.wert(w);
    if (!(knoten instanceof Map) || tiefe > PDF_GRENZEN.tiefe || ++besucht > PDF_GRENZEN.anhaenge) throw kaputt();
    const [namen, kinder] = [pdf.wert(knoten.get("Names")), pdf.wert(knoten.get("Kids"))];
    if (Array.isArray(namen)) for (let i = 1; i < namen.length; i += 2) dateien.push(namen[i] ?? null);
    if (Array.isArray(kinder)) for (const k of kinder) baum(k, tiefe + 1);
  };
  const namen = pdf.wert(katalog.get("Names"));
  if (namen instanceof Map && namen.has("EmbeddedFiles")) baum(namen.get("EmbeddedFiles"), 0);
  const zugeordnet = pdf.wert(katalog.get("AF"));
  if (Array.isArray(zugeordnet)) for (const z of zugeordnet) dateien.push(z);
  if (dateien.length > PDF_GRENZEN.anhaenge) throw unsicher("Sie hat zu viele Anhänge.");
  return dateien.flatMap((d) => {
    const angabe = pdf.wert(d);
    if (!(angabe instanceof Map)) throw kaputt();
    const ef = pdf.wert(angabe.get("EF"));
    if (!(ef instanceof Map)) return []; // nur ein Verweis nach außen
    return [{
      name: text(pdf.wert(angabe.get("UF"))) || text(pdf.wert(angabe.get("F"))),
      daten: () => {
        const strom = pdf.wert(ef.get("UF") ?? ef.get("F"));
        if (!(strom instanceof Strom)) throw kaputt();
        return pdf.entpacke(strom);
      },
    }];
  });
}

export const istPdf = (b: Buffer): boolean => b.subarray(0, 1024).includes("%PDF-");

export interface Rechnungsdaten {
  daten: Buffer;
  /** Zahl der XML-Anhänge, die nicht die Rechnungsdaten sind. Sie bleiben ungelesen. */
  weitereXml: number;
}

/** null: Die PDF ist lesbar, hat aber keine Rechnungsdaten. */
export function rechnungsdatenAusPdf(b: Buffer): Rechnungsdaten | null {
  if (b.length > PDF_GRENZEN.bytes) throw unsicher("Sie ist zu groß.");
  // Manche Dateien haben Bytes vor dem Anfang. Alle Stellen zählen ab „%PDF-“.
  const alle = anhaenge(new Pdf(b.subarray(b.indexOf("%PDF-"))));
  const benannt = alle.filter((a) => RECHNUNGSNAMEN.test(a.name.trim()));
  const xml = alle.filter((a) => /\.xml$/i.test(a.name.trim()));
  const auswahl = (benannt.length > 0 ? benannt : xml).map((a) => a.daten());
  const [daten] = auswahl;
  if (!daten) return null;
  if (auswahl.some((a) => !a.equals(daten))) throw unsicher("Sie enthält mehrere verschiedene Rechnungsdaten. Es ist nicht eindeutig, welche gelten.");
  return { daten, weitereXml: benannt.length > 0 ? new Set(xml.filter((a) => !benannt.includes(a)).map((a) => a.name)).size : 0 };
}
