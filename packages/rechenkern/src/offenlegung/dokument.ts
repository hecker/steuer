/** Aufbau der Unterlage, ohne Dateiformat. RTF und Textausgabe entstehen aus denselben Blöcken. */
export type Dokumentblock =
  | { art: "titel" | "abschnitt" | "absatz"; text: string }
  /** Erste Zeile ist der Kopf. Spalten ab der zweiten stehen rechts, wenn `betraege` gesetzt ist. */
  | { art: "tabelle"; betraege: boolean; zeilen: { zellen: string[]; fett: boolean }[] };

const texte = (b: Dokumentblock): string[] => (b.art === "tabelle" ? b.zeilen.flatMap((z) => z.zellen) : [b.text]);

/** Sichtbare Zeichen ohne Leerzeichen, danach richtet sich der Preis der Umwandlung */
export const sichtbareZeichen = (bloecke: readonly Dokumentblock[]): number => [...bloecke.flatMap(texte).join("").replace(/\s/gu, "")].length;

/** Alles außerhalb von ASCII wird ersetzt, damit Umlaute in jedem Programm stimmen. */
function rtfText(text: string): string {
  return text.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").split("").map((z) => {
    if (z === "\\" || z === "{" || z === "}") return `\\${z}`;
    const code = z.charCodeAt(0);
    return code < 128 ? z : `\\u${code > 32767 ? code - 65536 : code}?`;
  }).join("");
}

/** Spaltenenden in Twips, nutzbare Breite auf A4 */
const BREITE = 9638;
const BETRAG_BREITE = 1900;

function rtfTabelle(b: Extract<Dokumentblock, { art: "tabelle" }>): string {
  const spalten = b.zeilen[0]?.zellen.length ?? 0;
  const enden = Array.from({ length: spalten }, (_, i) => (b.betraege ? BREITE - (spalten - 1 - i) * BETRAG_BREITE : Math.round((BREITE / spalten) * (i + 1))));
  const zeilen = b.zeilen.map((z) => {
    const zellen = z.zellen.map((t, i) => `\\pard\\intbl${b.betraege && i > 0 ? "\\qr" : "\\ql"} ${z.fett ? `{\\b ${rtfText(t)}}` : rtfText(t)}\\cell`).join("\n");
    return `\\trowd\\trgaph70\\trleft0${enden.map((e) => `\\cellx${e}`).join("")}\n${zellen}\n\\row`;
  });
  return `${zeilen.join("\n")}\n\\pard\\par`;
}

/** Nur was die Nutzungsbedingungen erlauben: echte Tabellen untereinander, keine Kopfzeilen, Felder, Bilder oder Makros. */
export function alsRtf(bloecke: readonly Dokumentblock[]): string {
  const inhalt = bloecke.map((b) => {
    if (b.art === "tabelle") return rtfTabelle(b);
    if (b.art === "titel") return `\\pard\\sa120{\\b\\fs28 ${rtfText(b.text)}}\\par`;
    if (b.art === "abschnitt") return `\\pard\\keepn\\sb160\\sa80{\\b\\fs23 ${rtfText(b.text)}}\\par`;
    return `\\pard\\sa100 ${rtfText(b.text)}\\par`;
  });
  return `{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1{\\fonttbl{\\f0\\fswiss Arial;}}\n\\paperw11906\\paperh16838\\margl1134\\margr1134\\margt1134\\margb1134\\f0\\fs20\n${inhalt.join("\n")}\n}\n`;
}
