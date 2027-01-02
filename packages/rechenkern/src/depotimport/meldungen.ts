import { SteuernFehler } from "../gemeinsam/fehler.ts";

const HOECHSTENS_NUMMERN = 8;

/** Sammelt Meldungen je Datei. Gleiche Meldungen zu vielen Zeilen werden eine. */
export class Zeilenmeldungen {
  private readonly alle = new Map<string, { datei: string; text: string; zeilen: number[] }>();
  /** Gibt es Zeilen, die der Mensch selbst eintragen kann? */
  private ausweg = false;

  melde(datei: string, zeile: number, text: string, selbstMoeglich = false): void {
    const schluessel = `${datei}\n${text}`;
    const m = this.alle.get(schluessel) ?? { datei, text, zeilen: [] };
    if (!m.zeilen.includes(zeile)) m.zeilen.push(zeile);
    this.alle.set(schluessel, m);
    this.ausweg ||= selbstMoeglich;
  }

  wirf(): void {
    if (this.alle.size === 0) return;
    const texte = [...this.alle.values()].map(({ datei, text, zeilen }) => `${datei}, ${zeilenText(zeilen)}: ${text}`);
    if (this.ausweg) texte.push("Zeilen, die das Programm nicht übernehmen kann, nennst du unter „selbst“ mit Datei, Zeile, Datum und Grund. Dann trägst du sie von Hand ein, der Rest wird übernommen. Anleitung: docs/depotimport.md");
    throw new SteuernFehler(texte);
  }
}

/** „Zeile 3“ oder „Zeilen 3, 5 und 8“, bei vielen gekürzt */
export function zeilenText(zeilen: readonly number[]): string {
  if (zeilen.length === 1) return `Zeile ${zeilen[0]}`;
  const gezeigt = zeilen.slice(0, HOECHSTENS_NUMMERN);
  return zeilen.length > HOECHSTENS_NUMMERN ? `Zeilen ${gezeigt.join(", ")} und ${zeilen.length - HOECHSTENS_NUMMERN} weitere` : `Zeilen ${gezeigt.slice(0, -1).join(", ")} und ${gezeigt.at(-1)}`;
}
