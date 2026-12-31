/**
 * Kleiner XML-Leser für Dateien der Bank. Er kennt nur, was CAMT braucht, und lehnt alles andere ab:
 * keine DOCTYPE, also auch keine eigenen oder externen Entitäten, keine Verarbeitungsanweisungen mit Wirkung.
 */
import { SteuernFehler } from "@steuern/rechenkern";

export interface Element {
  /** ohne Präfix */
  name: string;
  attribute: Readonly<Record<string, string>>;
  kinder: Element[];
  text: string;
}

const TIEFE = 50;
const ELEMENTE = 1_000_000;
/** Kontoauszüge haben höchstens ein paar Attribute je Element. Ohne Grenze stürzt das Muster bei Millionen davon ab. */
const ATTRIBUTE = 50;
const ENTITAETEN: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const kaputt = (grund: string): SteuernFehler => new SteuernFehler(`Die XML-Datei ist beschädigt oder nicht vollständig: ${grund}`);

function entschluessle(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&([^;&\s]{0,12};)?/g, (_, rest: string | undefined) => {
    const name = rest?.slice(0, -1) ?? "";
    const benannt = Object.hasOwn(ENTITAETEN, name) ? ENTITAETEN[name] : undefined;
    if (benannt !== undefined) return benannt;
    const m = /^#(?:x([0-9a-f]{1,6})|(\d{1,7}))$/i.exec(name);
    const zahl = m ? (m[1] ? parseInt(m[1], 16) : Number(m[2])) : 0;
    if (zahl === 0 || zahl > 0x10ffff || (zahl >= 0xd800 && zahl <= 0xdfff)) throw kaputt("Ein Zeichen mit „&“ ist nicht erlaubt.");
    return String.fromCodePoint(zahl);
  });
}

export function leseXml(eingabe: string): Element {
  const s = eingabe.replace(/^\uFEFF/, "");
  const wurzel: Element = { name: "", attribute: {}, kinder: [], text: "" };
  const stapel: { element: Element; roh: string }[] = [{ element: wurzel, roh: "" }];
  const oben = (): Element => (stapel.at(-1) as { element: Element }).element;
  const start = new RegExp(`<([A-Za-z_][\\w.:-]*)((?:\\s+[A-Za-z_][\\w.:-]*\\s*=\\s*(?:"[^"<]*"|'[^'<]*')){0,${ATTRIBUTE}})\\s*(\\/?)>`, "y");
  const schluss = /<\/([A-Za-z_][\w.:-]*)\s*>/y;
  let anzahl = 0;
  let pos = 0;
  const anhaengen = (text: string): void => {
    if (text === "") return;
    if (stapel.length === 1) {
      if (text.trim() !== "") throw kaputt("Außerhalb des ersten Elements steht Text.");
    } else oben().text += text;
  };
  const bis = (ende: string, ab: number): number => {
    const i = s.indexOf(ende, ab);
    if (i < 0) throw kaputt("Das Ende fehlt.");
    return i;
  };
  while (pos < s.length) {
    const auf = s.indexOf("<", pos);
    anhaengen(entschluessle(s.slice(pos, auf < 0 ? s.length : auf)));
    if (auf < 0) break;
    if (s.startsWith("<!--", auf)) pos = bis("-->", auf + 4) + 3;
    else if (s.startsWith("<![CDATA[", auf)) {
      const ende = bis("]]>", auf);
      anhaengen(s.slice(auf + 9, ende));
      pos = ende + 3;
    } else if (s.startsWith("<!", auf)) throw new SteuernFehler("Die XML-Datei enthält eine DOCTYPE-Angabe. Kontoauszüge brauchen keine, aus Sicherheitsgründen wird sie nicht gelesen.");
    else if (s.startsWith("<?", auf)) {
      const ende = bis("?>", auf);
      const zeichensatz = /^<\?xml\s[^>]*encoding\s*=\s*["']([^"']*)["']/.exec(s.slice(auf, ende))?.[1];
      if (zeichensatz !== undefined && !/^utf-?8$/i.test(zeichensatz)) throw new SteuernFehler("Die XML-Datei gibt einen anderen Zeichensatz als UTF-8 an. Das wird nicht unterstützt.");
      pos = ende + 2;
    } else if (s.startsWith("</", auf)) {
      schluss.lastIndex = auf;
      const m = schluss.exec(s);
      const zu = stapel.length > 1 ? stapel.pop() : undefined;
      if (!m || zu?.roh !== m[1]) throw kaputt("Die Elemente sind nicht richtig verschachtelt.");
      pos = schluss.lastIndex;
    } else {
      start.lastIndex = auf;
      const m = start.exec(s);
      if (!m) throw kaputt("Ein Element ist nicht lesbar.");
      if (++anzahl > ELEMENTE) throw new SteuernFehler("Die XML-Datei hat zu viele Einträge. Bitte für kürzere Zeiträume herunterladen.");
      if (stapel.length > TIEFE) throw kaputt("Die Elemente sind zu tief verschachtelt.");
      if (stapel.length === 1 && wurzel.kinder.length > 0) throw kaputt("Es gibt mehr als ein äußeres Element.");
      const roh = m[1] as string;
      const attribute: Record<string, string> = Object.create(null) as Record<string, string>;
      for (const a of (m[2] ?? "").matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        const name = a[1] as string;
        if (name in attribute) throw kaputt("Ein Attribut steht doppelt.");
        attribute[name] = entschluessle(a[2] ?? a[3] ?? "");
      }
      const element: Element = { name: roh.slice(roh.indexOf(":") + 1), attribute, kinder: [], text: "" };
      oben().kinder.push(element);
      if (m[3] !== "/") stapel.push({ element, roh });
      pos = start.lastIndex;
    }
  }
  const erstes = wurzel.kinder[0];
  if (stapel.length > 1 || !erstes) throw kaputt("Das Ende fehlt.");
  const praefix = /^<([\w.-]+):/.exec(s.slice(s.search(/<[A-Za-z_]/)))?.[1];
  return { ...erstes, attribute: { ...erstes.attribute, namensraum: erstes.attribute[praefix ? `xmlns:${praefix}` : "xmlns"] ?? "" } };
}

export const kinder = (e: Element | undefined, name: string): Element[] => e?.kinder.filter((k) => k.name === name) ?? [];

/** Folgt einem Weg wie „Acct/Id/IBAN“, je Stufe zum ersten passenden Element. */
export function finde(e: Element | undefined, weg: string): Element | undefined {
  let da = e;
  for (const name of weg.split("/")) da = da?.kinder.find((k) => k.name === name);
  return da;
}

export const textVon = (e: Element | undefined, weg: string): string => finde(e, weg)?.text.trim() ?? "";
