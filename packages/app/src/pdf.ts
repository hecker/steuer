/**
 * Prüft, ob ein PDF nur zum Ansehen ist. PDFs können Skripte, Formulare und Startbefehle enthalten, und die
 * Betrachter in Chrome und Firefox führen Skripte aus, auch bei strenger Content Security Policy.
 *
 * Im Zweifel lautet die Antwort „nein“. Der Aufbau wird Zeichen für Zeichen gelesen, und was nicht genau passt,
 * führt zur Ablehnung. So sehen App und Betrachter dieselben Objekte:
 * - Jedes Objekt beginnt mit „9 0 obj“. Steht so etwas in einem Text, einem Kommentar oder den Daten eines Stroms,
 *   könnte der Betrachter dort ein Objekt lesen, das hier unsichtbar ist. Dasselbe gilt für „trailer“.
 * - Gepackte Objekte liegen nur in Objektströmen. Jeder wird entpackt und durchsucht.
 */
import { inflateSync } from "node:zlib";

const MAX_ENTPACKT = 40_000_000;
/** So viele Fassungen eines Objekts hat kein echtes PDF. */
const MAX_FASSUNGEN = 20;

const VERBOTEN = /\/(JavaScript|Launch|SubmitForm|ImportData|Rendition|RichMedia|Movie|GoToR|GoToE|GoTo3DView|XFA)(?![A-Za-z0-9])/;
const URI = /\/URI(?![A-Za-z0-9])/;
const WOERTER = new Set(["obj", "endobj", "stream", "endstream", "xref", "trailer", "startxref", "R", "true", "false", "null", "n", "f"]);
const ZAHL = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/** Ein Objektstrom darf nur diese Angaben haben, jede höchstens einmal. */
const LEER = "[\\0\\t\\n\\f\\r ]*";
const ANGABE = ["Type\\s*/ObjStm", "N\\s+\\d+", "First\\s+\\d+", "Length\\s+\\d+(?:\\s+\\d+\\s+R)?", "Extends\\s+\\d+\\s+\\d+\\s+R", "Filter\\s*(?:/FlateDecode|\\[\\s*/FlateDecode\\s*\\])", "DecodeParms\\s+null"];
const OBJEKTSTROM = new RegExp(`^<<${LEER}(?:/(?:${ANGABE.join("|").replaceAll("\\s", "[\\0\\t\\n\\f\\r ]")})${LEER})+>>$`);

/** „/J#61vaScript“ ist dasselbe wie „/JavaScript“. */
const namenKlar = (text: string): string => text.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

const istLeer = (z: number): boolean => z === 32 || z === 10 || z === 13 || z === 0 || z === 9 || z === 12;
const istZiffer = (z: number): boolean => z >= 48 && z <= 57;
/** ( ) < > [ ] { } / % */
const istTrenner = (z: number): boolean => z === 40 || z === 41 || z === 60 || z === 62 || z === 91 || z === 93 || z === 123 || z === 125 || z === 47 || z === 37;

/** Könnte ein Betrachter mitten in diesem Stück den Anfang eines Objekts lesen? */
function verstecktObjekt(text: string): boolean {
  if (text.includes("trailer")) return true;
  let zeilen = 0;
  for (let i = text.indexOf("obj"); i >= 0; i = text.indexOf("obj", i + 3)) {
    let k = i - 1;
    while (k >= 0 && istLeer(text.charCodeAt(k))) k--;
    if (k >= 0 && istZiffer(text.charCodeAt(k))) {
      while (k >= 0 && istZiffer(text.charCodeAt(k))) k--;
      if (k < 0 || istLeer(text.charCodeAt(k))) return true;
    } else if (k < i - 1 && k >= 0) {
      // „9 0 % Kommentar“ und in der nächsten Zeile „obj“
      if (++zeilen > 1000) return true; // kommt in echten Dateien nicht vor und wäre langsam
      const davor = text.slice(Math.max(0, k - 1000), k + 1);
      if (/%[^\r\n]*$/.test(davor.slice(Math.max(davor.lastIndexOf("\n"), davor.lastIndexOf("\r")) + 1))) return true;
    }
  }
  return false;
}

interface Aufbau {
  /** Alles außer den Daten der Ströme */
  offen: string;
  stroeme: { kopf: string; beginn: number; ende: number }[];
}

/** null: Der Aufbau ist nicht eindeutig. */
function leseAufbau(t: string, beginn: number): Aufbau | null {
  const stroeme: Aufbau["stroeme"] = [];
  const offen: string[] = [];
  const klammern: string[] = [];
  let stueck = beginn;
  let kopfVon = -1;
  /** Ende des äußeren Verzeichnisses, solange danach nichts anderes kam */
  let kopfBis = -1;
  let zahlen = 0;
  let i = beginn;
  while (i < t.length) {
    const z = t.charCodeAt(i);
    if (istLeer(z)) { i++; continue; }
    const von = i;
    if (z === 37) {
      while (i < t.length && t.charCodeAt(i) !== 10 && t.charCodeAt(i) !== 13) i++;
      if (verstecktObjekt(t.slice(von, i))) return null;
      continue;
    }
    const bisherZahlen = zahlen;
    const bisherKopf = kopfBis;
    zahlen = 0;
    kopfBis = -1;
    if (z === 40) {
      for (let tiefe = 1; tiefe > 0;) {
        if (++i >= t.length) return null;
        const c = t.charCodeAt(i);
        if (c === 92) i++;
        else if (c === 40) tiefe++;
        else if (c === 41) tiefe--;
      }
      i++;
      if (verstecktObjekt(t.slice(von, i))) return null;
    } else if (z === 60 && t.charCodeAt(i + 1) === 60) {
      if (klammern.length === 0) kopfVon = i;
      klammern.push("<");
      i += 2;
    } else if (z === 60) {
      i = t.indexOf(">", i) + 1;
      if (i === 0 || !/^<[0-9A-Fa-f\0\t\n\f\r ]*>$/.test(t.slice(von, i))) return null;
    } else if (z === 62) {
      if (t.charCodeAt(i + 1) !== 62 || klammern.pop() !== "<") return null;
      i += 2;
      if (klammern.length === 0) kopfBis = i;
    } else if (z === 91) { klammern.push("["); i++; }
    else if (z === 93) { if (klammern.pop() !== "[") return null; i++; }
    else if (z === 47) {
      i++;
      while (i < t.length && !istLeer(t.charCodeAt(i)) && !istTrenner(t.charCodeAt(i))) i++;
    } else if (istTrenner(z)) return null;
    else {
      while (i < t.length && !istLeer(t.charCodeAt(i)) && !istTrenner(t.charCodeAt(i))) i++;
      const wort = t.slice(von, i);
      if (ZAHL.test(wort)) { zahlen = bisherZahlen + 1; continue; }
      if (!WOERTER.has(wort)) return null;
      if (wort === "obj" && bisherZahlen < 2) return null;
      if (["obj", "endobj", "endstream", "trailer", "xref", "startxref"].includes(wort) && klammern.length > 0) return null;
      if (wort === "endstream") return null; // gehört immer zu einem Strom und wird unten mitgelesen
      if (wort !== "stream") continue;
      if (bisherKopf < 0) return null;
      const daten = t.startsWith("\r\n", i) ? i + 2 : t[i] === "\n" ? i + 1 : -1;
      if (daten < 0) return null;
      const kopf = t.slice(kopfVon, bisherKopf);
      // Stimmt die Länge, darf „endstream“ auch in den Daten vorkommen, sonst zählt das erste.
      const laenge = Number(/\/Length\s+(\d+)(?!\d|\s+\d+\s+R)/.exec(kopf)?.[1] ?? NaN);
      const nachLaenge = /^\s{0,2}endstream/.exec(t.slice(daten + laenge, daten + laenge + 12));
      const ende = nachLaenge ? daten + laenge : t.indexOf("endstream", daten);
      if (ende < 0) return null;
      stroeme.push({ kopf, beginn: daten, ende });
      offen.push(t.slice(stueck, daten));
      i = ende + (nachLaenge ? nachLaenge[0].length : "endstream".length);
      stueck = i;
      kopfVon = -1;
    }
  }
  if (klammern.length > 0) return null;
  offen.push(t.slice(stueck));
  return { offen: offen.join("\n"), stroeme };
}

/** Führt „/OpenAction 5 0 R“ nur zu einer Seite? Dann muss jede Fassung dieses Objekts so ein Sprung sein. */
function nurSprung(nummer: string, offen: string, gepackt: readonly string[]): boolean {
  const fassungen: string[] = [];
  // Das Ende einzeln suchen: Ein Muster bis „endobj“ liefe bei fehlendem Ende von jedem Anfang aus durch die ganze Datei.
  for (const m of offen.matchAll(new RegExp(`(?<!\\d)${nummer}\\s+\\d+\\s+obj`, "g"))) {
    const ab = m.index + m[0].length;
    const ende = offen.indexOf("endobj", ab);
    if (ende < 0 || fassungen.push(offen.slice(ab, ende)) > MAX_FASSUNGEN) return false;
  }
  for (const text of gepackt) {
    const kopf = /^[\d\s\0]*/.exec(text)?.[0] ?? "";
    const zahlen = kopf.split(/[\s\0]+/).filter((x) => x !== "").map(Number);
    for (let i = 0; i + 1 < zahlen.length; i += 2) {
      if (zahlen[i] !== Number(nummer)) continue;
      // Der Anfang der Daten steht in /First. Hier genügt: Kopf, dann Versatz.
      const ab = kopf.length + (zahlen[i + 1] ?? 0);
      const naechster = zahlen[i + 3];
      if (fassungen.push(text.slice(ab, naechster === undefined ? undefined : kopf.length + naechster)) > MAX_FASSUNGEN) return false;
    }
  }
  return fassungen.length > 0 && fassungen.every((f) => /^[\s\0]*\[/.test(f) || (/\/S\s*\/GoTo(?![A-Za-z0-9])/.test(f) && !/\/(URI|Next)(?![A-Za-z0-9])/.test(f)));
}

/** Löst beim Öffnen etwas anderes aus als einen Sprung zu einer Seite. */
function loestAus(texte: readonly string[], offen: string, gepackt: readonly string[]): boolean {
  if (texte.reduce((n, t) => n + t.split("/OpenAction", 20).length - 1, 0) > 10) return true;
  return texte.some((t) => /\/AA(?![A-Za-z0-9])/.test(t) || [...t.matchAll(/\/OpenAction(?![A-Za-z0-9])[\s\0]*(\[|(\d+)\s+\d+\s+R|)/g)].some((m) => m[1] !== "[" && (m[2] === undefined || !nurSprung(m[2], offen, gepackt))));
}

/** null: nur zum Ansehen. Sonst der Grund, warum es nicht gezeigt wird. */
export function pdfGrund(inhalt: Buffer): string | null {
  const unklar = "Die App kann nicht sicher prüfen, ob es aktive Inhalte enthält.";
  const aktiv = "Es enthält aktive Inhalte, z. B. ein Skript oder ein Formular, das etwas senden kann.";
  const roh = inhalt.toString("latin1");
  const beginn = /^[\0\t\n\f\r ]{0,1000}(?=%PDF-)/.exec(roh)?.[0].length;
  if (beginn === undefined) return "Der Inhalt ist kein PDF.";
  // Zusätzlich auch in den Daten suchen: Diese langen Wörter kommen dort nicht zufällig vor.
  if (VERBOTEN.test(namenKlar(roh))) return aktiv;
  const aufbau = leseAufbau(roh, beginn);
  if (!aufbau) return unklar;
  const offen = namenKlar(aufbau.offen);
  if (/\/Encrypt(?![A-Za-z0-9])/.test(offen)) return "Es ist verschlüsselt. Das kann auch so sein, wenn es sich ohne Passwort öffnen lässt. Die App kann es dann nicht prüfen.";

  let entpackt = 0;
  const gepackt: string[] = [];
  for (const { kopf, beginn: von, ende } of aufbau.stroeme) {
    const namen = namenKlar(kopf);
    const objektstrom = /\/ObjStm(?![A-Za-z0-9])/.test(namen) || (/\/First(?![A-Za-z0-9])/.test(namen) && /\/N(?![A-Za-z0-9])/.test(namen));
    if (!objektstrom) {
      if (verstecktObjekt(roh.slice(von, ende))) return unklar;
      continue;
    }
    const angaben = [...kopf.matchAll(/\/(Type|N|First|Length|Extends|Filter|DecodeParms)(?![A-Za-z0-9])/g)].map((m) => m[1]);
    if (!OBJEKTSTROM.test(kopf) || new Set(angaben).size !== angaben.length) return unklar;
    let text: string;
    if (angaben.includes("Filter")) {
      try {
        const bytes = inflateSync(inhalt.subarray(von), { maxOutputLength: MAX_ENTPACKT - entpackt });
        entpackt += bytes.length;
        text = bytes.toString("latin1");
      } catch {
        return unklar;
      }
    } else text = roh.slice(von, ende);
    if (verstecktObjekt(roh.slice(von, ende))) return unklar;
    gepackt.push(namenKlar(text));
  }
  if (gepackt.some((t) => VERBOTEN.test(t))) return aktiv;
  const texte = [offen, ...gepackt];
  if (texte.some((t) => URI.test(t)) && loestAus(texte, offen, gepackt)) return "Es könnte beim Öffnen von selbst eine Internetadresse aufrufen.";
  return null;
}
