import { existsSync } from "node:fs";
import * as pfade from "node:path";

/**
 * Der ganze Ordner „plugins“ von Claude Code, aus dem Ort des Programms. Darin liegen auch Marktplätze und Daten, und Claude Code löscht dort selbst.
 * Er lässt sich verlegen und anders nennen. Erkannt wird er deshalb an der Liste der Marktplätze, der Name „plugins“ allein reicht nicht. null: kein solcher Ordner.
 */
export function pluginsOrdner(programm: string, istDa: (pfad: string) => boolean = existsSync, p: pfade.PlatformPath = pfade): string | null {
  for (let ordner = p.dirname(programm); ; ordner = p.dirname(ordner)) {
    if (/[\\/]\.claude[\\/]plugins$/i.test(ordner) || istDa(p.join(ordner, "known_marketplaces.json"))) return ordner;
    if (p.dirname(ordner) === ordner) return null;
  }
}
