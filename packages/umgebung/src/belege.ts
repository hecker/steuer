/** Findet zu den Belegen, die in einer Datei genannt sind, die Dateien im Ordner. Für App und Befehlszeile. */
import type { Inhalt } from "./ordner.ts";

export type Belegstand = "gefunden" | "nicht-gefunden" | "nur-text" | "fehlt" | "unbekannt";

export interface Belegfund {
  stand: Belegstand;
  /** Gefundene Dateien im Ordner. Mehrere, wenn die Buchung mehrere nennt oder der Name mehrfach vorkommt. */
  pfade: readonly string[];
}

/** Alle Werte von „beleg“ in einer JSON-Datei, auch wenn sie sonst fehlerhaft ist */
export const genannteBelege = (text: string): string[] => [...text.matchAll(/"beleg"\s*:\s*("(?:[^"\\\n]|\\.)*")/g)].flatMap(([, wert = '""']) => {
  try {
    return [JSON.parse(wert) as string];
  } catch {
    return [];
  }
});

/** Belege haben Namen wie diese. Kontoauszüge und Tabellen gehören nicht zu einer einzelnen Buchung. */
const BELEGARTIG = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "tif", "tiff", "txt", "xml", "html", "htm", "eml", "msg", "doc", "docx"]);
const KEIN_BELEG = /konto-?ausz|kontoumsa|umsätze|(ü|ue)bertragungsprotokoll/i;
/** Auch Firmen heißen Elster. Eine Rechnung von ihnen ist ein Beleg. */
const VON_ELSTER = /^(?!.*(rechnung|quittung)).*elster/i;

/** macOS speichert Umlaute anders als andere Systeme, und oft zählt Groß und Klein nicht. Deshalb eine gemeinsame Schreibweise. */
const einheitlich = (name: string): string => name.normalize("NFC").replaceAll("\\", "/").toLowerCase();

/** Vergleicht nur Namen. Der Beleg selbst wird nicht geöffnet. */
export function belegsuche(wurzel: string, inhalt: Inhalt): (beleg: string | null, nahe: string) => Belegfund {
  const stamm = `${einheitlich(wurzel)}/`;
  // „a/b/c.pdf“ ist auch als „b/c.pdf“ und „c.pdf“ zu finden.
  const bekannt = new Map<string, string[]>();
  for (const pfad of inhalt.dateien) {
    for (let rest = einheitlich(pfad); ; rest = rest.slice(rest.indexOf("/") + 1)) {
      const liste = bekannt.get(rest);
      if (liste) liste.push(pfad);
      else bekannt.set(rest, [pfad]);
      if (!rest.includes("/")) break;
    }
  }
  const finde = (name: string, nahe: string): string[] => {
    const voll = einheitlich(name.trim());
    const alle = bekannt.get(voll.startsWith(stamm) ? voll.slice(stamm.length) : voll.replace(/^\.\//, "")) ?? [];
    const naheliegend = alle.filter((p) => p.startsWith(nahe));
    return naheliegend.length > 0 ? naheliegend : alle;
  };
  // Eine Endung enthält einen Buchstaben, „24.08.2026“ ist keine.
  const dateiname = (name: string): boolean => /\.(?=\d*[a-z])[a-z0-9]{2,5}$/i.test(name.trim());
  return (beleg, nahe) => {
    if (beleg === null) return { stand: "fehlt", pfade: [] };
    const ganz = finde(beleg, nahe);
    if (ganz.length > 0) return { stand: "gefunden", pfade: ganz };
    const teile = beleg.split(/[,;]/).map((t) => finde(t, nahe));
    const pfade = [...new Set(teile.flat())];
    if (teile.length > 1 && teile.every((t) => t.length > 0)) return { stand: "gefunden", pfade };
    if (!dateiname(beleg)) return { stand: "nur-text", pfade };
    return { stand: inhalt.vollstaendig && inhalt.gesperrt.length === 0 ? "nicht-gefunden" : "unbekannt", pfade };
  };
}

/** Sieht der Name nach einem einzelnen Beleg aus? */
export const istBelegdatei = (name: string): boolean => BELEGARTIG.has(/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "") && ![KEIN_BELEG, VON_ELSTER].some((muster) => muster.test(name.normalize("NFC")));
