/**
 * Kleiner, strenger XML-Leser für Dateien von Fremden. Er lädt nichts nach und kennt keine eigenen Entitäten:
 * Ein DOCTYPE bricht ab, damit gibt es weder externe Entitäten noch sich vervielfachende Texte.
 */
import { SteuernFehler } from "../gemeinsam/fehler.ts";

export interface Element {
  /** Name ohne Präfix */
  name: string;
  namensraum: string;
  attribute: ReadonlyMap<string, string>;
  kinder: Element[];
  /** Text direkt in diesem Element, ohne den der Kinder */
  text: string;
}

export const XML_GRENZEN = { zeichen: 20_000_000, tiefe: 50, elemente: 200_000, attribute: 100, namensraeume: 1_000 } as const;

const NAME = String.raw`[\p{L}_][\p{L}\p{N}_.\-]*(?::[\p{L}_][\p{L}\p{N}_.\-]*)?`;
const START = new RegExp(`<(${NAME})`, "uy");
const ATTRIBUT = new RegExp(String.raw`\s+(${NAME})\s*=\s*("[^"<]*"|'[^'<]*')`, "uy");
const START_ENDE = /\s*(\/?)>/y;
const ENDE = new RegExp(String.raw`</(${NAME})\s*>`, "uy");
/** In XML 1.0 nicht erlaubt */
const VERBOTEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;
const FEST: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const unlesbar = (grund: string): SteuernFehler => new SteuernFehler(`Datei nicht lesbar: ${grund}`);

function entschluessle(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&([^;&\s]{1,10};)?/g, (_, roh: string | undefined) => {
    const name = roh?.slice(0, -1) ?? "";
    if (Object.hasOwn(FEST, name)) return FEST[name] ?? "";
    const zahl = /^#(?:x([0-9a-fA-F]{1,6})|(\d{1,7}))$/.exec(name);
    const code = zahl ? (zahl[1] ? Number.parseInt(zahl[1], 16) : Number(zahl[2])) : -1;
    if (code < 1 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw unlesbar("Sie enthält eine unbekannte Entität. Aus Sicherheitsgründen wird nichts ersetzt oder nachgeladen.");
    const zeichen = String.fromCodePoint(code);
    if (VERBOTEN.test(zeichen)) throw unlesbar("Sie enthält ein Zeichen, das in XML verboten ist.");
    return zeichen;
  });
}

export function leseXml(eingabe: string): Element {
  const xml = eingabe.startsWith("\uFEFF") ? eingabe.slice(1) : eingabe;
  if (xml.length > XML_GRENZEN.zeichen) throw unlesbar("Sie ist zu groß.");
  if (VERBOTEN.test(xml)) throw unlesbar("Sie enthält Zeichen, die in XML verboten sind.");
  const kaputt = (): SteuernFehler => unlesbar("Das XML ist beschädigt oder unvollständig.");

  interface Offen { element: Element; roh: string; text: string[]; raeume: ReadonlyMap<string, string> }
  const offen: Offen[] = [];
  let wurzel: Element | null = null;
  let anzahl = 0;
  let raumzahl = 0;
  let i = 0;
  const trifft = (muster: RegExp): RegExpExecArray | null => {
    muster.lastIndex = i;
    const m = muster.exec(xml);
    if (m) i = muster.lastIndex;
    return m;
  };
  const bisNach = (ende: string, ab: number): string => {
    const j = xml.indexOf(ende, ab);
    if (j < 0) throw kaputt();
    i = j + ende.length;
    return xml.slice(ab, j);
  };

  while (i < xml.length) {
    const aktuell = offen.at(-1);
    if (xml[i] !== "<") {
      const j = xml.indexOf("<", i);
      const text = xml.slice(i, j < 0 ? xml.length : j);
      i += text.length;
      if (aktuell) aktuell.text.push(entschluessle(text));
      else if (text.trim() !== "") throw kaputt();
    } else if (xml.startsWith("<!--", i)) bisNach("-->", i + 4);
    else if (xml.startsWith("<?", i)) bisNach("?>", i + 2);
    else if (xml.startsWith("<![CDATA[", i)) {
      if (!aktuell) throw kaputt();
      aktuell.text.push(bisNach("]]>", i + 9));
    } else if (xml.startsWith("<!", i)) {
      throw unlesbar("Sie enthält eine DOCTYPE-Angabe. Die gehört nicht in eine E-Rechnung und wird aus Sicherheitsgründen nicht gelesen.");
    } else if (xml.startsWith("</", i)) {
      const ende = trifft(ENDE);
      if (!ende || !aktuell || ende[1] !== aktuell.roh) throw kaputt();
      aktuell.element.text = aktuell.text.join("");
      offen.pop();
    } else {
      const start = trifft(START);
      if (!start || (wurzel && !aktuell)) throw kaputt();
      if (++anzahl > XML_GRENZEN.elemente) throw unlesbar("Sie enthält zu viele Einträge.");
      if (offen.length >= XML_GRENZEN.tiefe) throw unlesbar("Sie ist zu tief verschachtelt.");
      const roh = start[1] ?? "";
      const attribute = new Map<string, string>();
      for (let a = trifft(ATTRIBUT); a; a = trifft(ATTRIBUT)) {
        const name = a[1] ?? "";
        if (attribute.has(name)) throw kaputt();
        if (attribute.size >= XML_GRENZEN.attribute) throw unlesbar("Sie enthält zu viele Einträge.");
        attribute.set(name, entschluessle((a[2] ?? "").slice(1, -1)));
      }
      const zu = trifft(START_ENDE);
      if (!zu) throw kaputt();
      let raeume: ReadonlyMap<string, string> = aktuell?.raeume ?? new Map([["xml", "http://www.w3.org/XML/1998/namespace"]]);
      const neue = [...attribute].filter(([n]) => n === "xmlns" || n.startsWith("xmlns:"));
      raumzahl += neue.length;
      if (raumzahl > XML_GRENZEN.namensraeume) throw unlesbar("Sie enthält zu viele Einträge.");
      if (neue.length > 0) raeume = new Map([...raeume, ...neue.map(([n, w]): [string, string] => [n === "xmlns" ? "" : n.slice(6), w])]);
      const [praefix, name] = roh.includes(":") ? roh.split(":") as [string, string] : ["", roh];
      const namensraum = raeume.get(praefix);
      if (praefix !== "" && !namensraum) throw kaputt();
      const element: Element = { name, namensraum: namensraum ?? "", attribute, kinder: [], text: "" };
      if (aktuell) aktuell.element.kinder.push(element);
      else wurzel = element;
      if (zu[1] !== "/") offen.push({ element, roh, text: [], raeume });
    }
  }
  if (!wurzel || offen.length > 0) throw kaputt();
  return wurzel;
}
