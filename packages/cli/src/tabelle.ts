/** Schreibt ein Ergebnis als Excel-Datei oder CSV. Der einzige Weg für alle Befehle mit --tabelle. Überschreibt nie etwas. */
import { closeSync, existsSync, openSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { type Mappe, SteuernFehler, alsCsv, xlsxTeile } from "@steuern/rechenkern";
import { NUR_ORDNER, eingabepfad, enthaelt, packeZip } from "@steuern/umgebung";

const PROGRAMM = realpathSync(resolve(import.meta.dirname, "../../.."));
const UMLAUTE: Readonly<Record<string, string>> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };
/** Ende des Dateinamens, lesbar auf jedem System und leicht im Terminal anzugeben */
const kurzname = (name: string): string => name.toLowerCase().replace(/[äöüß]/g, (z) => UMLAUTE[z] ?? "").replaceAll(" ", "-");
const ENDUNG = /\.(xlsx|csv)$/i;

export const istTabellenname = (pfad: string): boolean => ENDUNG.test(pfad);

function dateien(pfad: string, m: Mappe): { pfad: string; inhalt: string | Buffer }[] {
  if (/\.xlsx$/i.test(pfad)) return [{ pfad, inhalt: packeZip(xlsxTeile(m)) }];
  // Eine CSV-Datei hat nur eine Tabelle.
  return m.tabellen.map((t) => ({ pfad: pfad.replace(ENDUNG, `-${kurzname(t.name)}.csv`), inhalt: alsCsv(m, t) }));
}

/** Nennt die geschriebenen Dateien */
export function schreibeTabelle(eingabe: string, m: Mappe): string[] {
  if (process.env[NUR_ORDNER] !== undefined) throw new SteuernFehler("Hier wird nur gelesen. Eine Tabelle schreibt das Programm nur im Terminal.");
  const ziel = eingabepfad(eingabe);
  let ordner: string;
  try {
    ordner = realpathSync(dirname(ziel));
  } catch {
    throw new SteuernFehler(`Den Ordner „${dirname(ziel)}“ gibt es nicht.`);
  }
  if (enthaelt(PROGRAMM, ordner)) throw new SteuernFehler("Der Ordner gehört zum Programm. Deine Daten gehören nach außerhalb, z. B. nach ~/Steuerunterlagen/2026.");
  if (/^\.(xlsx|csv)$/i.test(basename(ziel))) throw new SteuernFehler("Der Datei fehlt ein Name, z. B. euer.xlsx.");
  const liste = dateien(join(ordner, basename(ziel)), m);
  const da = liste.filter((d) => existsSync(d.pfad));
  if (da.length > 0) throw new SteuernFehler(da.map((d) => `„${d.pfad}“ gibt es schon. Nimm einen anderen Namen, das Programm überschreibt nichts.`));
  const fertig: string[] = [];
  for (const d of liste) {
    try {
      const griff = openSync(d.pfad, "wx", 0o600);
      fertig.push(d.pfad);
      try {
        writeFileSync(griff, d.inhalt);
      } finally {
        closeSync(griff);
      }
    } catch {
      // Nur die eigenen Dateien von eben, damit kein halbes Ergebnis liegen bleibt
      for (const p of fertig) unlinkSync(p);
      throw new SteuernFehler(`„${d.pfad}“ lässt sich nicht schreiben. Ist der Speicher voll oder der Ordner gesperrt?`);
    }
  }
  return fertig;
}

export function tabelleText(pfade: readonly string[], m: Mappe): string {
  return [
    m.titel, "", ...(m.vorlaeufig.length > 0 ? [`VORLÄUFIG, NICHT ABGEBEN: ${m.vorlaeufig.join(" ")}`, ""] : []),
    "Geschrieben:", ...pfade.map((p) => `- ${p}`), "",
    "Darin stehen deine Steuerdaten. Gib die Datei nur weiter, wenn du es willst. Dieses Programm sendet nichts.", "",
  ].join("\n");
}
