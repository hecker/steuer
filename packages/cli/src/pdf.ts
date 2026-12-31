/**
 * Holt die eingebetteten Rechnungsdaten (ZUGFeRD, Factur-X) aus einer PDF. Liest nur die Liste der Anhänge.
 * Text, Bilder, Skripte und Verweise bleiben unberührt. Ist die PDF beschädigt, wird nichts geraten oder repariert.
 */
import { inflateSync } from "node:zlib";
import { SteuernFehler } from "@steuern/rechenkern";

export const PDF_GRENZEN = { bytes: 50_000_000, entpackt: 60_000_000, tiefe: 40, objekte: 500_000, abschnitte: 200, anhaenge: 200 } as const;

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

/** Liest einzelne Werte ab einer Stelle */
class Zeiger {
  readonly b: Buffer;
  i: number;
  constructor(b: Buffer, i: number) { this.b = b; this.i = i; }

  leer(): void {
    for (; this.i < this.b.length; this.i++) {
      const c = this.b[this.i] ?? 0;
      if (c === 0x25) while (this.i < this.b.length && this.b[this.i] !== 10 && this.b[this.i] !== 13) this.i++;
      else if (!LEER.has(c)) return;
    }
  }

  wort(): string {
    this.leer();
    const start = this.i;
    while (this.i < this.b.length && this.i - start < 200 && !LEER.has(this.b[this.i] ?? 0) && !TRENNER.has(this.b[this.i] ?? 0)) this.i++;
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
      return new Name(this.b.toString("latin1", start, this.i).replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16))));
    }
    if (this.steht("(")) return this.#text();
    if (this.steht("<")) {
      const ende = this.b.indexOf(0x3e, this.i);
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
    const aus: number[] = [];
    for (let klammern = 1; ;) {
      const c = this.b[this.i++];
      if (c === undefined) throw kaputt();
      if (c === 0x28) klammern++;
      if (c === 0x29 && --klammern === 0) return Buffer.from(aus);
      if (c !== 0x5c) { aus.push(c); continue; }
      const oktal = /^[0-7]{1,3}/.exec(this.b.toString("latin1", this.i, this.i + 3))?.[0];
      if (oktal) { aus.push(Number.parseInt(oktal, 8) & 0xff); this.i += oktal.length; continue; }
      const f = this.b[this.i++] ?? 0;
      if (f === 13 && this.b[this.i] === 10) this.i++;
      if (f !== 10 && f !== 13) aus.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 } as Record<string, number>)[String.fromCharCode(f)] ?? f);
    }
  }
}

type Eintrag = { art: "stelle"; stelle: number; generation: number } | { art: "strom"; strom: number; index: number } | { art: "frei" };

class Pdf {
  readonly #b: Buffer;
  readonly #tabelle = new Map<number, Eintrag>();
  readonly #offen = new Set<number>();
  readonly #stroeme = new Map<number, Map<number, Wert>>();
  #entpackt = 0;
  readonly kopf: Verzeichnis = new Map();

  constructor(b: Buffer) {
    this.#b = b;
    const ende = b.lastIndexOf("startxref");
    if (ende < 0) throw kaputt();
    this.#leseTabellen(new Zeiger(b, ende + 9).ganzzahl());
    if (this.kopf.has("Encrypt")) throw unsicher("Sie ist verschlüsselt oder mit Rechten geschützt.");
  }

  /** Neueste Tabelle zuerst: Was schon da ist, gilt. */
  #leseTabellen(start: number): void {
    const gesehen = new Set<number>();
    const stapel = [start];
    for (let stelle = stapel.pop(); stelle !== undefined; stelle = stapel.pop()) {
      if (gesehen.has(stelle) || gesehen.size >= PDF_GRENZEN.abschnitte || stelle >= this.#b.length) throw kaputt();
      gesehen.add(stelle);
      const z = new Zeiger(this.#b, stelle);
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
    const z = new Zeiger(this.#b, stelle);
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
    if (!new Zeiger(this.#b, start + laenge).steht("endstream")) throw kaputt();
    return new Strom(wert, this.#b.subarray(start, start + laenge));
  }

  /** Löst Verweise auf. Kreise brechen ab. */
  wert(w: Wert | undefined): Wert {
    if (!(w instanceof Verweis)) return w ?? null;
    const e = this.#tabelle.get(w.nummer);
    if (!e || e.art === "frei") return null;
    if (this.#offen.has(w.nummer)) throw kaputt();
    this.#offen.add(w.nummer);
    try {
      return this.wert(e.art === "stelle" ? this.#objektAn(e.stelle, w) : this.#ausStrom(e.strom, w.nummer));
    } finally {
      this.#offen.delete(w.nummer);
    }
  }

  #ausStrom(strom: number, nummer: number): Wert {
    let inhalt = this.#stroeme.get(strom);
    if (!inhalt) {
      if (this.#tabelle.get(strom)?.art !== "stelle") throw kaputt();
      const s = this.wert(new Verweis(strom, 0));
      if (!(s instanceof Strom) || !istName(s.kopf.get("Type"), "ObjStm")) throw kaputt();
      const [anzahl, erstes] = [this.wert(s.kopf.get("N")), this.wert(s.kopf.get("First"))];
      if (typeof anzahl !== "number" || typeof erstes !== "number" || anzahl > PDF_GRENZEN.objekte) throw kaputt();
      const daten = this.entpacke(s);
      const z = new Zeiger(daten, 0);
      const stellen = Array.from({ length: anzahl }, () => [z.ganzzahl(), z.ganzzahl()] as const);
      inhalt = new Map(stellen.map(([n, stelle]) => [n, new Zeiger(daten, erstes + stelle).wert()]));
      this.#stroeme.set(strom, inhalt);
    }
    if (!inhalt.has(nummer)) throw kaputt();
    return inhalt.get(nummer) ?? null;
  }

  entpacke(s: Strom): Buffer {
    const einzeln = (w: Wert): Wert => (Array.isArray(w) ? (w.length > 1 ? undefined : this.wert(w[0])) ?? null : w);
    const roh = this.wert(s.kopf.get("Filter"));
    if (Array.isArray(roh) && roh.length > 1) throw unsicher("Der Anhang ist mehrfach gepackt.");
    const filter = einzeln(roh);
    const rest = PDF_GRENZEN.entpackt - this.#entpackt;
    if (filter === null) return s.daten;
    if (!istName(filter, "FlateDecode") && !istName(filter, "Fl")) throw unsicher("Der Anhang ist in einer Art gepackt, die das Programm nicht kennt.");
    let daten: Buffer;
    try {
      daten = inflateSync(s.daten, { maxOutputLength: Math.max(rest, 1) });
    } catch (fehler) {
      if (fehler instanceof RangeError) throw unsicher("Entpackt ist sie zu groß.");
      throw kaputt();
    }
    this.#entpackt += daten.length;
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
      for (let i = 0; i < breite; i++) {
        const links = i > 0 ? aus[z * breite + i - 1] ?? 0 : 0;
        const oben = z > 0 ? aus[(z - 1) * breite + i] ?? 0 : 0;
        const schraeg = i > 0 && z > 0 ? aus[(z - 1) * breite + i - 1] ?? 0 : 0;
        const [a, b, c] = [Math.abs(oben - schraeg), Math.abs(links - schraeg), Math.abs(links + oben - 2 * schraeg)];
        const dazu = [0, links, oben, (links + oben) >> 1, a <= b && a <= c ? links : b <= c ? oben : schraeg][filter];
        if (dazu === undefined) throw kaputt();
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
  if (Array.isArray(zugeordnet)) dateien.push(...zugeordnet);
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

/** Die Rechnungsdaten als Bytes. null: Die PDF ist lesbar, hat aber keine. */
export function rechnungsdatenAusPdf(b: Buffer): Buffer | null {
  if (b.length > PDF_GRENZEN.bytes) throw unsicher("Sie ist zu groß.");
  // Manche Dateien haben Bytes vor dem Anfang. Alle Stellen zählen ab „%PDF-“.
  const alle = anhaenge(new Pdf(b.subarray(b.indexOf("%PDF-"))));
  const benannt = alle.filter((a) => RECHNUNGSNAMEN.test(a.name.trim()));
  const auswahl = (benannt.length > 0 ? benannt : alle.filter((a) => /\.xml$/i.test(a.name.trim()))).map((a) => a.daten());
  const [erste] = auswahl;
  if (!erste) return null;
  if (auswahl.some((a) => !a.equals(erste))) throw unsicher("Sie enthält mehrere verschiedene Rechnungsdaten. Es ist nicht eindeutig, welche gelten.");
  return erste;
}
