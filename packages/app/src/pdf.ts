/**
 * Prüft, ob ein PDF nur zum Ansehen ist. PDFs können Skripte, Formulare und Startbefehle enthalten, und die
 * Betrachter in Chrome und Firefox führen Skripte aus, auch bei strenger Content Security Policy.
 *
 * Im Zweifel lautet die Antwort „nein“. Verboten ist jedes Wort, das eine Aktion auslöst. Solche Wörter stehen
 * entweder offen in der Datei oder in einem gepackten Objektstrom. Deshalb wird jeder Objektstrom entpackt, und
 * lässt er sich nicht sicher lesen, wird das ganze PDF abgelehnt.
 */
import { inflateSync } from "node:zlib";

const MAX_ENTPACKT = 40_000_000;

const VERBOTEN = /\/(JavaScript|Launch|SubmitForm|ImportData|Rendition|RichMedia|Movie|GoToR|GoToE|GoTo3DView|XFA)(?![A-Za-z0-9])/;
const LEER = "[\\x00\\t\\n\\f\\r ]";
/** Beim Öffnen auslösen darf ein PDF nur einen Sprung zu einer Seite. „/URI“ steht sonst bei harmlosen Links. */
const AUSLOESER = new RegExp(`/AA(?![A-Za-z0-9])|/OpenAction(?!${LEER}*\\[)`);
const FILTER = /\/(?:LZW|LZWDecode|A85|ASCII85Decode|AHx|ASCIIHexDecode|RL|RunLengthDecode|BrotliDecode|Crypt|Predictor)(?![A-Za-z0-9])/;

/** „/J#61vaScript“ ist dasselbe wie „/JavaScript“. */
const namenKlar = (text: string): string => text.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

/** Liest Klammern, Texte und Kommentare. false, wenn eine Klammer zu viel oder zu wenig ist: Dann steckt „stream“ in einem Text. */
function ausgewogen(text: string): boolean {
  let tiefe = 0;
  for (let i = 0; i < text.length; i++) {
    const z = text[i];
    if (z === "%") {
      while (i + 1 < text.length && text[i + 1] !== "\n" && text[i + 1] !== "\r") i++;
    } else if (z === "(") {
      let offen = 1;
      while (offen > 0) {
        if (++i >= text.length) return false;
        if (text[i] === "\\") i++;
        else if (text[i] === "(") offen++;
        else if (text[i] === ")") offen--;
      }
    } else if (z === ")") return false;
    else if (z === "<" && text[i + 1] === "<") { tiefe++; i++; }
    else if (z === "<") {
      i = text.indexOf(">", i);
      if (i < 0) return false;
    } else if (z === ">") {
      if (text[i + 1] !== ">" || --tiefe < 0) return false;
      i++;
    }
  }
  return tiefe === 0;
}

/** null: nur zum Ansehen. Sonst der Grund, warum es nicht gezeigt wird. */
export function pdfGrund(inhalt: Buffer): string | null {
  const unklar = "Die App kann nicht sicher prüfen, ob es aktive Inhalte enthält.";
  const roh = inhalt.toString("latin1");
  if (!roh.startsWith("%PDF-")) return "Der Inhalt ist kein PDF.";
  const lesbar = [namenKlar(roh)];
  if (/\/Encrypt(?![A-Za-z0-9])/.test(lesbar[0] ?? "")) return "Es ist verschlüsselt oder mit einem Passwort geschützt.";

  let entpackt = 0;
  let vorher = 0;
  const anfang = /(?<!end)stream(?=[\r\n])\r?\n?/g;
  for (let m = anfang.exec(roh); m; m = anfang.exec(roh)) {
    const abschnitt = roh.slice(vorher, m.index);
    const erster = vorher === 0;
    vorher = anfang.lastIndex;
    // Der Abschnitt beginnt im vorigen Strom. Was nach dessen Ende kommt, ist die Beschreibung dieses Stroms.
    const ende = abschnitt.indexOf("endstream");
    if (!erster && ende < 0) return unklar;
    const kopf = erster ? abschnitt : abschnitt.slice(ende + "endstream".length);
    if (!ausgewogen(kopf)) return unklar;
    const namen = namenKlar(kopf);
    const objektstrom = /\/ObjStm(?![A-Za-z0-9])/.test(namen) || (/\/First(?![A-Za-z0-9])/.test(namen) && /\/N(?![A-Za-z0-9])/.test(namen));
    if (!objektstrom) continue;
    if (!/\/F(ilter)?(?![A-Za-z0-9])/.test(namen)) continue; // ungepackt, steht offen in der Datei
    if (FILTER.test(namen) || [...namen.matchAll(/\/(?:FlateDecode|Fl)(?![A-Za-z0-9])/g)].length !== 1) return unklar;
    try {
      const text = inflateSync(inhalt.subarray(anfang.lastIndex), { maxOutputLength: MAX_ENTPACKT - entpackt });
      entpackt += text.length;
      lesbar.push(namenKlar(text.toString("latin1")));
    } catch {
      return unklar;
    }
  }
  if (lesbar.some((t) => VERBOTEN.test(t))) return "Es enthält aktive Inhalte, z. B. ein Skript oder ein Formular, das etwas senden kann.";
  if (lesbar.some((t) => AUSLOESER.test(t)) && lesbar.some((t) => /\/URI(?![A-Za-z0-9])/.test(t))) return "Es könnte beim Öffnen von selbst eine Internetadresse aufrufen.";
  return null;
}
