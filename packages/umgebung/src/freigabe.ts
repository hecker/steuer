import { Lesefehler, liesBytes } from "./ordner.ts";

/** Der MCP-Server setzt diese Variable für jeden Aufruf. Dann lesen die Befehle nur noch in diesem Ordner. */
export const NUR_ORDNER = "STEUERN_NUR_ORDNER";

/** null: keine Einschränkung. Sonst der Inhalt, oder ein Lesefehler, wenn die Datei nicht freigegeben ist. */
export function ausFreigabe(datei: string, maxBytes: number): Buffer | null {
  const wurzel = process.env[NUR_ORDNER];
  if (wurzel === undefined) return null;
  const teile = datei.split("/");
  if (/^([\\/~]|[A-Za-z]:)/.test(datei) || teile.includes("..")) throw new Lesefehler("Gelesen wird nur im freigegebenen Ordner. Bitte den Pfad ab diesem Ordner angeben, z. B. „2026/buchungen-2026.json“.");
  if (teile.some((t) => t.startsWith("."))) throw new Lesefehler("Versteckte Dateien und Ordner werden nicht gelesen.");
  return liesBytes(wurzel, datei, maxBytes).bytes;
}
