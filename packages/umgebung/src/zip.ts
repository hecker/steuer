/**
 * ZIP-Dateien packen und lesen, nur mit dem, was Node mitbringt. Aufbau: PKWARE APPNOTE 6.3.10, Kapitel 4.
 * Gelesen wird streng: Verschlüsseltes, geteilte Archive, ZIP64 und alles, was entpackt zu groß ist, wird abgelehnt.
 */
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

export class Zipfehler extends Error {}

/** 1.1.1980, der früheste Tag im Format. So sind gleiche Inhalte gleiche Dateien, und die Uhrzeit steht nicht darin. */
const DATUM = 0x21;
const UTF8 = 0x800;

export function packeZip(teile: readonly { name: string; inhalt: string }[]): Buffer {
  const koerper: Buffer[] = [];
  const verzeichnis: Buffer[] = [];
  let ort = 0;
  for (const t of teile) {
    const name = Buffer.from(t.name);
    const roh = Buffer.from(t.inhalt);
    const klein = deflateRawSync(roh);
    const gemeinsam = Buffer.alloc(26);
    gemeinsam.writeUInt16LE(20, 0);
    gemeinsam.writeUInt16LE(UTF8, 2);
    gemeinsam.writeUInt16LE(8, 4);
    gemeinsam.writeUInt16LE(DATUM, 8);
    gemeinsam.writeUInt32LE(crc32(roh), 10);
    gemeinsam.writeUInt32LE(klein.length, 14);
    gemeinsam.writeUInt32LE(roh.length, 18);
    gemeinsam.writeUInt16LE(name.length, 22);
    const ende = Buffer.alloc(14);
    ende.writeUInt32LE(ort, 10);
    koerper.push(Buffer.from("PK\x03\x04"), gemeinsam, name, klein);
    verzeichnis.push(Buffer.from("PK\x01\x02\x14\x00"), gemeinsam, ende, name);
    ort += 30 + name.length + klein.length;
  }
  const mitte = Buffer.concat(verzeichnis);
  const schluss = Buffer.alloc(22);
  schluss.write("PK\x05\x06", "latin1");
  schluss.writeUInt16LE(teile.length, 8);
  schluss.writeUInt16LE(teile.length, 10);
  schluss.writeUInt32LE(mitte.length, 12);
  schluss.writeUInt32LE(ort, 16);
  return Buffer.concat([...koerper, mitte, schluss]);
}

const HOECHSTENS_DATEIEN = 2000;
const KAPUTT = "Die Datei ist beschädigt oder nicht vollständig.";

interface Eintrag { methode: number; verschluesselt: boolean; crc: number; klein: number; gross: number; ort: number }

export interface Zip {
  namen: string[];
  /** null: gibt es nicht. Zusammen entpackt `lies` höchstens die Bytes, die `leseZip` bekommen hat. */
  lies: (name: string) => Buffer | null;
}

export function leseZip(eingabe: Uint8Array, hoechstens: number): Zip {
  const b = Buffer.from(eingabe.buffer, eingabe.byteOffset, eingabe.byteLength);
  // Hinter dem Schluss darf ein Kommentar stehen, höchstens 65.535 Bytes lang. Er muss genau bis zum Ende reichen.
  let s = b.length - 22;
  for (; s >= Math.max(0, b.length - 22 - 65_535); s--) if (b.readUInt32LE(s) === 0x06054b50 && s + 22 + b.readUInt16LE(s + 20) === b.length) break;
  if (s < Math.max(0, b.length - 22 - 65_535)) throw new Zipfehler(KAPUTT);
  const anzahl = b.readUInt16LE(s + 10);
  const laenge = b.readUInt32LE(s + 12);
  const start = b.readUInt32LE(s + 16);
  if (b.readUInt16LE(s + 4) !== 0 || b.readUInt16LE(s + 6) !== 0 || b.readUInt16LE(s + 8) !== anzahl) throw new Zipfehler("Die Datei ist auf mehrere Teile verteilt.");
  if (anzahl === 0xffff || start === 0xffffffff || anzahl > HOECHSTENS_DATEIEN) throw new Zipfehler("Die Datei enthält zu viele oder zu große Teile.");
  if (start + laenge > s) throw new Zipfehler(KAPUTT);
  const liste = new Map<string, Eintrag>();
  let p = start;
  for (let i = 0; i < anzahl; i++) {
    if (p + 46 > s || b.readUInt32LE(p) !== 0x02014b50) throw new Zipfehler(KAPUTT);
    const [n, extra, kommentar] = [b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32)];
    const name = b.toString("utf8", p + 46, p + 46 + n);
    if (liste.has(name)) throw new Zipfehler("Ein Name kommt in der Datei doppelt vor.");
    liste.set(name, { verschluesselt: (b.readUInt16LE(p + 8) & 1) === 1, methode: b.readUInt16LE(p + 10), crc: b.readUInt32LE(p + 16), klein: b.readUInt32LE(p + 20), gross: b.readUInt32LE(p + 24), ort: b.readUInt32LE(p + 42) });
    p += 46 + n + extra + kommentar;
  }
  if (p !== start + laenge) throw new Zipfehler(KAPUTT);
  let rest = hoechstens;
  const lies = (name: string): Buffer | null => {
    const e = liste.get(name);
    if (!e) return null;
    if (e.verschluesselt) throw new Zipfehler("Die Datei ist mit einem Passwort geschützt.");
    // Die Größe im Verzeichnis kann gelogen sein. Deshalb gilt die Grenze auch beim Entpacken selbst.
    if (e.gross > rest) throw new Zipfehler("Entpackt ist die Datei zu groß.");
    if (e.ort + 30 > start || b.readUInt32LE(e.ort) !== 0x04034b50) throw new Zipfehler(KAPUTT);
    const ab = e.ort + 30 + b.readUInt16LE(e.ort + 26) + b.readUInt16LE(e.ort + 28);
    if (ab + e.klein > start) throw new Zipfehler(KAPUTT);
    const roh = b.subarray(ab, ab + e.klein);
    let inhalt: Buffer;
    if (e.methode === 0) inhalt = roh;
    else if (e.methode === 8) {
      try {
        inhalt = inflateRawSync(roh, { maxOutputLength: e.gross + 1 });
      } catch {
        throw new Zipfehler(KAPUTT);
      }
    } else throw new Zipfehler("Die Datei ist auf eine Art gepackt, die das Programm nicht kennt.");
    if (inhalt.length !== e.gross || crc32(inhalt) !== e.crc) throw new Zipfehler(KAPUTT);
    rest -= inhalt.length;
    return inhalt;
  };
  return { namen: [...liste.keys()], lies };
}
