/** Belege ansehen. Gezeigt wird nur, was sicher nichts ausführt. Alles andere nennt die App mit Grund und Ort. */
import { Lesefehler, liesBytes } from "@steuern/umgebung";
import { pdfGrund } from "./pdf.ts";

const MB = 1_000_000;
const GRENZE: Readonly<Record<string, number>> = { text: MB, bild: 20 * MB, pdf: 20 * MB };

/** Die Endung entscheidet, was versucht wird. Der Inhalt muss dann dazu passen. */
const ENDUNG: Readonly<Record<string, "text" | "bild" | "pdf">> = {
  txt: "text", csv: "text", md: "text", xml: "text", eml: "text", pdf: "pdf", png: "bild", jpg: "bild", jpeg: "bild", gif: "bild", webp: "bild",
};
const ERKLAERT: Readonly<Record<string, string>> = {
  svg: "SVG-Dateien können Skripte enthalten. Die App zeigt sie deshalb nicht.",
  html: "Webseiten können Skripte enthalten. Die App zeigt sie deshalb nicht.",
  heic: "Dieses Bildformat zeigen die meisten Browser nicht.",
  tif: "Dieses Bildformat zeigen die meisten Browser nicht.",
};
const WIE: Readonly<Record<string, string>> = { htm: "html", xhtml: "html", svgz: "svg", heif: "heic", tiff: "tif" };

export type Beleg =
  | { art: "text"; text: string }
  /** Mit dem Typ, der wirklich in der Datei steht */
  | { art: "bild"; typ: string; bytes: Buffer }
  | { art: "pdf"; typ: string; bytes: Buffer }
  | { art: "nicht"; grund: string };

export const endungVon = (pfad: string): string => /\.([a-z0-9]+)$/i.exec(pfad)?.[1]?.toLowerCase() ?? "";

function bildtyp(b: Buffer): string | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (/^GIF8[79]a/.test(b.toString("latin1", 0, 6))) return "image/gif";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function alsText(bytes: Buffer): string | null {
  // Windows schreibt manche Textdateien in UTF-16 und kennzeichnet sie am Anfang.
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes); // ältere Programme und viele Bankexporte
  }
}

/** `pfad` muss aus `durchsuche` stammen. */
export function liesBeleg(wurzel: string, pfad: string): Beleg {
  const endung = endungVon(pfad);
  const art = ENDUNG[endung];
  const nicht = (grund: string): Beleg => ({ art: "nicht", grund });
  if (!art) return nicht(ERKLAERT[WIE[endung] ?? endung] ?? "Diese Art von Datei zeigt die App nicht.");
  let bytes: Buffer;
  try {
    bytes = liesBytes(wurzel, pfad, GRENZE[art] ?? 0).bytes;
  } catch (fehler) {
    if (fehler instanceof Lesefehler) return nicht(fehler.message);
    throw fehler;
  }
  if (bytes.length === 0) return nicht("Die Datei ist leer.");
  if (art === "text") {
    const text = alsText(bytes);
    return text === null ? nicht("Der Inhalt ist kein Text.") : { art, text: text.replaceAll(/\r\n?/g, "\n") };
  }
  if (art === "bild") {
    const typ = bildtyp(bytes);
    return typ ? { art, typ, bytes } : nicht("Der Inhalt passt nicht zur Endung. Ein Bild ist es nicht.");
  }
  const grund = pdfGrund(bytes);
  return grund ? nicht(grund) : { art, typ: "application/pdf", bytes };
}
