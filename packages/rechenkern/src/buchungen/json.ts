import { SteuernFehler } from "../gemeinsam/fehler.ts";

/**
 * JSON.parse verwirft doppelte Felder still. In einer Buchungsdatei wäre das ein falsches Ergebnis,
 * deshalb wird vorher danach gesucht.
 */
export function leseJson(text: string): unknown {
  let daten: unknown;
  try {
    daten = JSON.parse(text);
  } catch (fehler) {
    throw new SteuernFehler(`Die Datei ist kein gültiges JSON: ${(fehler as Error).message}`);
  }
  const offen: (Set<string> | null)[] = [];
  const zeichen = /"(?:[^"\\]|\\.)*"|[{}[\]]/g;
  for (let m = zeichen.exec(text); m; m = zeichen.exec(text)) {
    const t = m[0];
    if (t === "{") offen.push(new Set());
    else if (t === "[") offen.push(null);
    else if (t === "}" || t === "]") offen.pop();
    else if (istFeldname(text, zeichen.lastIndex)) {
      const feld = JSON.parse(t) as string;
      const felder = offen.at(-1);
      if (felder?.has(feld)) {
        const zeile = text.slice(0, m.index).split("\n").length;
        throw new SteuernFehler(`Zeile ${zeile}: Das Feld „${feld}“ steht doppelt im selben Eintrag.`);
      }
      felder?.add(feld);
    }
  }
  return daten;
}

function istFeldname(text: string, ab: number): boolean {
  const doppelpunkt = /\s*:/y;
  doppelpunkt.lastIndex = ab;
  return doppelpunkt.test(text);
}
