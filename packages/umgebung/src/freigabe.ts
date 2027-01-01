import { realpathSync } from "node:fs";
import { basename, dirname } from "node:path";
import { Lesefehler, liesBytes, liesText, nachbarnamen } from "./ordner.ts";
import { eingabepfad } from "./pfad.ts";

/** Der MCP-Server setzt diese Variable für jeden Aufruf. Dann lesen die Befehle nur noch in diesem Ordner. */
export const NUR_ORDNER = "STEUERN_NUR_ORDNER";

/** null: keine Einschränkung. Sonst der Inhalt, oder ein Lesefehler, wenn die Datei nicht freigegeben ist. */
export function ausFreigabe(datei: string, maxBytes: number): Buffer | null {
  const wurzel = process.env[NUR_ORDNER];
  if (wurzel === undefined) return null;
  pruefePfad(datei);
  return liesBytes(wurzel, datei, maxBytes).bytes;
}

function pruefePfad(datei: string): void {
  const teile = datei.split("/");
  if (/^([\\/~]|[A-Za-z]:)/.test(datei) || teile.includes("..")) throw new Lesefehler("Gelesen wird nur im freigegebenen Ordner. Bitte den Pfad ab diesem Ordner angeben, z. B. „2026/buchungen-2026.json“.");
  if (teile.some((t) => t.startsWith("."))) throw new Lesefehler("Versteckte Dateien und Ordner werden nicht gelesen.");
}

/** Liest Dateien mit passendem Namen aus demselben Ordner. Der Name ist der Pfad, wie der Mensch ihn kennt. */
export function liesNachbarn(datei: string, muster: RegExp): { name: string; text: string }[] {
  const wurzel = process.env[NUR_ORDNER];
  if (wurzel !== undefined) {
    pruefePfad(datei);
    return nachbarnamen(wurzel, datei, muster).map((name) => ({ name, text: liesText(wurzel, name).text }));
  }
  const pfad = eingabepfad(datei);
  let ordner: string;
  try {
    ordner = realpathSync(dirname(pfad));
  } catch {
    throw new Lesefehler("Der Ordner lässt sich nicht lesen.");
  }
  return nachbarnamen(ordner, basename(pfad), muster).map((name) => {
    try {
      return { name, text: liesText(ordner, name).text };
    } catch (fehler) {
      throw fehler instanceof Lesefehler ? new Lesefehler(`„${name}“: ${fehler.message}`) : fehler;
    }
  });
}
