import { SteuernFehler } from "@steuern/rechenkern";

/** Zeichensätze, die in Rechnungen vorkommen. Andere werden abgelehnt, statt Umlaute zu verfälschen. */
const ZEICHENSAETZE: Readonly<Record<string, string>> = { "utf-8": "utf-8", "utf8": "utf-8", "us-ascii": "utf-8", "utf-16": "utf-16", "iso-8859-1": "windows-1252", "iso-8859-15": "iso-8859-15", "windows-1252": "windows-1252" };

export function xmlAlsText(b: Buffer): string {
  const bom = b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : null;
  const genannt = /^(?:\xef\xbb\xbf)?<\?xml[^>]*?\sencoding\s*=\s*["']([\w.-]+)["']/.exec(b.toString("latin1", 0, 200))?.[1]?.toLowerCase() ?? "utf-8";
  const satz = bom ?? ZEICHENSAETZE[genannt];
  try {
    if (!satz || satz === "utf-16") throw new TypeError();
    return new TextDecoder(satz, { fatal: true }).decode(b);
  } catch {
    throw new SteuernFehler("Datei nicht lesbar: Der Zeichensatz ist unbekannt oder passt nicht zum Inhalt.");
  }
}
