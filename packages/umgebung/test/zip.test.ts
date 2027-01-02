import assert from "node:assert/strict";
import { test } from "node:test";
import { Zipfehler, leseZip, packeZip } from "../src/index.ts";

const MB = 1024 * 1024;
const zip = (): Buffer => packeZip([{ name: "a.xml", inhalt: "Grüße" }, { name: "b/c.xml", inhalt: "x".repeat(5000) }]);
/** Stellen im Verzeichnis am Ende der Datei, von dort zählt `leseZip` */
const verzeichnis = (b: Buffer): number => b.readUInt32LE(b.length - 6);
const mit = (aendere: (b: Buffer, v: number) => void): Buffer => { const b = zip(); aendere(b, verzeichnis(b)); return b; };
const bricht = (b: Uint8Array, muster: RegExp, hoechstens = MB): void => assert.throws(() => { const z = leseZip(b, hoechstens); for (const n of z.namen) z.lies(n); }, (f) => f instanceof Zipfehler && muster.test(f.message) || assert.fail(String(f)));

test("Packen und lesen: gleicher Inhalt, gleiche Eingabe ergibt dieselbe Datei", () => {
  const z = leseZip(zip(), MB);
  assert.deepEqual(z.namen, ["a.xml", "b/c.xml"]);
  assert.equal(z.lies("a.xml")?.toString(), "Grüße");
  assert.equal(z.lies("b/c.xml")?.length, 5000);
  assert.equal(z.lies("fehlt"), null);
  assert.deepEqual(zip(), zip());
});

test("Zu große Dateien werden nicht entpackt, auch wenn die Angabe im Verzeichnis lügt", () => {
  bricht(zip(), /zu groß/, 5000);
  const bombe = packeZip([{ name: "a", inhalt: "0".repeat(50 * MB) }]);
  assert.ok(bombe.length < MB);
  bricht(bombe, /zu groß/);
  bricht(mit((b, v) => b.writeUInt32LE(10, v + 46 + 5 + 24)), /beschädigt/);
  // Die Grenze gilt für alle Teile zusammen.
  bricht(packeZip([1, 2, 3].map((n) => ({ name: String(n), inhalt: "x".repeat(400) }))), /zu groß/, 1000);
});

test("Passwort, unbekannte Art, mehrere Teile, doppelte Namen und Schäden brechen ab", () => {
  bricht(mit((b, v) => b.writeUInt16LE(1, v + 8)), /Passwort/);
  bricht(mit((b, v) => b.writeUInt16LE(99, v + 10)), /nicht kennt/);
  bricht(mit((b) => b.writeUInt16LE(1, b.length - 18)), /mehrere Teile/);
  bricht(mit((b, v) => b.writeUInt32LE(1, v + 16)), /beschädigt/);
  bricht(mit((b, v) => b.writeUInt32LE(0xfffffff0, v + 42)), /beschädigt/);
  bricht(packeZip([{ name: "a", inhalt: "1" }, { name: "a", inhalt: "2" }]), /doppelt/);
  bricht(zip().subarray(0, -1), /beschädigt/);
  bricht(Buffer.from("PK\x03\x04x"), /beschädigt/);
  bricht(Buffer.alloc(0), /beschädigt/);
});
