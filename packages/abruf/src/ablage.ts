/** Schreibt nur in den Ordner, den der Mensch nennt. Ein Auszug, der schon da ist, wird nie durch einen anderen ersetzt. */
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { SteuernFehler } from "@steuern/rechenkern";
import { eingabepfad, enthaelt, oeffneOrdner } from "@steuern/umgebung";

const PROGRAMM = resolve(import.meta.dirname, "../../..");

export function oeffneZiel(eingabe: string): string {
  const pfad = eingabepfad(eingabe);
  let ziel: string;
  try {
    ziel = oeffneOrdner(pfad);
  } catch {
    throw new SteuernFehler(`„${pfad}“ ist kein Ordner. Leg ihn zuerst an, z. B. ~/Steuerunterlagen/2026/konto.`);
  }
  if (enthaelt(PROGRAMM, ziel)) throw new SteuernFehler("Der Ordner liegt im Programm selbst. Echte Daten gehören in einen Ordner außerhalb, z. B. ~/Steuerunterlagen/2026/konto.");
  return ziel;
}

function unterordner(ziel: string, relativ: string): void {
  let pfad = ziel;
  for (const teil of dirname(relativ).split("/").filter((t) => t !== ".")) {
    pfad = join(pfad, teil);
    if (!existsSync(pfad)) mkdirSync(pfad, { mode: 0o700 });
    if (!lstatSync(pfad).isDirectory()) throw new SteuernFehler(`„${pfad}“ ist kein Ordner, sondern etwas anderes, z. B. ein Verweis. Es wird nichts hineingeschrieben.`);
  }
}

/** Erst unter anderem Namen, dann umbenennen: So bleibt bei einem Abbruch keine halbe Datei liegen. */
export function schreibe(ziel: string, relativ: string, inhalt: string | Uint8Array): void {
  unterordner(ziel, relativ);
  const voll = join(ziel, relativ);
  const vorlaeufig = `${voll}.${process.pid}.teil`;
  try {
    writeFileSync(vorlaeufig, inhalt, { flag: "wx", mode: 0o600 });
    renameSync(vorlaeufig, voll);
  } catch {
    rmSync(vorlaeufig, { force: true });
    throw new SteuernFehler(`„${voll}“ lässt sich nicht schreiben.`);
  }
}

export function vorhanden(ziel: string, relativ: string): string | null {
  const voll = join(ziel, relativ);
  if (!existsSync(voll)) return null;
  if (!lstatSync(voll).isFile()) throw new SteuernFehler(`„${voll}“ ist keine normale Datei.`);
  return readFileSync(voll, "utf8");
}

/** Ein schon geladener Beleg. Seine Endung steht erst nach dem Laden fest. */
export function vorhandenerBeleg(ziel: string, ohneEndung: string): string | undefined {
  const ordner = join(ziel, dirname(ohneEndung));
  if (!existsSync(ordner)) return undefined;
  const name = ohneEndung.slice(dirname(ohneEndung).length + 1);
  const datei = readdirSync(ordner).find((d) => [`${name}.pdf`, `${name}.png`, `${name}.jpg`].includes(d));
  return datei && `${dirname(ohneEndung)}/${datei}`;
}

/** Vergleicht zwei Auszugsdateien ohne ihre Belege. Belege kommen oft später dazu, Umsätze nicht. */
export function gleicherAuszug(a: string, b: string): boolean {
  const ohneBelege = (text: string): string => JSON.stringify(JSON.parse(text), (feld, wert) => (feld === "belege" ? undefined : wert));
  try {
    return ohneBelege(a) === ohneBelege(b);
  } catch {
    return false;
  }
}
