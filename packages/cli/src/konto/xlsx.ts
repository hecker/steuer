/**
 * Liest Umsätze aus einer Excel-Datei der Bank (Office Open XML, ECMA-376 Teil 1, Kapitel 18).
 * Der Mensch beschreibt die Spalten wie bei einer CSV. Zellen mit echten Tagen und Zahlen liest das Programm genau.
 * Was in Excel anders aussehen kann, als es gespeichert ist, führt zum Abbruch. Formeln rechnet es nicht, Makros und fremde Dateien öffnet es nie.
 */
import { posix } from "node:path";
import { type ExcelAngaben, type Kontoauszug, SteuernFehler, tagAlsText } from "@steuern/rechenkern";
import { type Zip, Zipfehler, leseZip } from "@steuern/umgebung";
import { ECHTER_TAG, SCHLUSSZEILE, type Zeile, ausZeilen } from "./csv.ts";
import { type Element, finde, kinder, leseXml } from "./xml.ts";
import { saeubere } from "./text.ts";

/** Entpackt, für alle Teile zusammen */
const HOECHSTENS_ENTPACKT = 60 * 1024 * 1024;
const HOECHSTENS_SPALTEN = 200;
/** Mehr Zeichen passen in Excel in keine Zelle. */
const HOECHSTENS_ZELLE = 32_767;
/** Zeichen in allen Zellen zusammen. Excel speichert gleiche Texte nur einmal, eine winzige Datei kann so zu vielen GB Text werden. */
const HOECHSTENS_TEXT = 20_000_000;

export function istXlsx(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  try {
    const { namen } = leseZip(bytes, 0);
    return namen.includes("[Content_Types].xml") && namen.some((n) => n.startsWith("xl/"));
  } catch {
    return false; // Dann meldet der Aufrufer eine ZIP-Datei.
  }
}

type Melde = (text: string) => SteuernFehler;
interface Verweis { typ: string; ziel: string; aussen: boolean }

class Paket {
  private readonly zip: Zip;
  private readonly melde: Melde;
  constructor(zip: Zip, melde: Melde) {
    this.zip = zip;
    this.melde = melde;
  }

  xml(name: string): Element {
    const roh = this.zip.lies(name);
    if (roh === null) throw this.melde("In der Excel-Datei fehlt ein Teil. Bitte noch einmal herunterladen.");
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(roh);
    } catch {
      throw this.melde("Die Excel-Datei ist beschädigt.");
    }
    return leseXml(text);
  }

  verweise(von: string): Map<string, Verweis> {
    const name = posix.join(posix.dirname(von), "_rels", `${posix.basename(von)}.rels`);
    return new Map(kinder(this.xml(name), "Relationship").map((r) => {
      const ziel = r.attribute["Target"] ?? "";
      return [r.attribute["Id"] ?? "", { typ: (r.attribute["Type"] ?? "").split("/").at(-1) ?? "", ziel: ziel.startsWith("/") ? ziel.slice(1) : posix.join(posix.dirname(von), ziel), aussen: r.attribute["TargetMode"] === "External" }];
    }));
  }
}

/** „_x000D_“ steht für das Zeichen mit dieser Nummer. */
const entschluessle = (t: string): string => t.replace(/_x([0-9a-f]{4})_/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)));
/** Text einer Zelle, auch aus mehreren Stücken mit verschiedener Schrift. Aussprachehilfen (rPh) zählen nicht. */
const textAus = (e: Element | undefined): string => entschluessle([...kinder(e, "t"), ...kinder(e, "r").flatMap((r) => kinder(r, "t"))].map((t) => t.text).join("")).replace(/[\p{Cc}\s]+/gu, " ").trim();

type Format = { art: "tag" | "zahl" } | { art: "unklar"; grund: string };
/** Eingebaute Formate (Kapitel 18.8.30) und ihre Fassungen für Ostasien */
/** Uhrzeiten und Dauern, z. B. 20 für „h:mm“ */
const UHRZEITEN = new Set([18, 19, 20, 21, 45, 46, 47]);
const TAGE = new Set([14, 15, 16, 17, 22, ...Array.from({ length: 10 }, (_, i) => 27 + i), ...Array.from({ length: 9 }, (_, i) => 50 + i)]);

/** Zeigt Excel neben der Zahl noch etwas an, das ihre Bedeutung ändert, z. B. „$“, „%“ oder „S“ für Soll, ist sie allein nicht sicher. */
function deute(nummer: number, code: string | undefined): Format {
  if (TAGE.has(nummer)) return { art: "tag" };
  if (nummer === 9 || nummer === 10) return { art: "unklar", grund: "als Prozent" };
  if (UHRZEITEN.has(nummer)) return { art: "unklar", grund: "als Uhrzeit" };
  if (code === undefined) return { art: "zahl" };
  const erster = code.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)[0] ?? "";
  const waehrung = [...erster.matchAll(/\[\$([^\]-]*)[^\]]*\]/g)].map((m) => m[1] ?? "");
  const bloss = erster.replace(/\[[^\]]*\]/g, "").replace(/[_*]./g, "");
  const woerter = [...bloss.matchAll(/"([^"]*)"|\\(.)/g)].map((m) => m[1] ?? m[2] ?? "");
  const rest = bloss.replace(/"[^"]*"|\\./g, "");
  if (/[yd]/i.test(rest)) return { art: "tag" };
  if (/[hs]/i.test(rest.replace(/general|standard/gi, ""))) return { art: "unklar", grund: "als Uhrzeit" };
  if (/[0#?],+(?![#0?,])/.test(rest)) return { art: "unklar", grund: "gekürzt, z. B. in Tausend," };
  const zusatz = [...waehrung, ...woerter, ...(rest.match(/[^#0?.,\sEe+/@gGnralstd]/g) ?? [])].map((w) => w.trim()).filter((w) => !["", "€", "EUR", "+"].includes(w));
  if (/\[[<>=]/.test(erster)) zusatz.push("Bedingung");
  return zusatz.length > 0 ? { art: "unklar", grund: `mit dem Zusatz „${saeubere(zusatz.join(" "), 20)}“` } : { art: "zahl" };
}

function formate(stile: Element | null): (stil: string | undefined) => Format {
  const codes = new Map(kinder(finde(stile ?? undefined, "numFmts"), "numFmt").map((f) => [Number(f.attribute["numFmtId"]), f.attribute["formatCode"] ?? ""]));
  const liste = kinder(finde(stile ?? undefined, "cellXfs"), "xf").map((x) => {
    const nummer = Number(x.attribute["numFmtId"] ?? 0);
    return deute(nummer, codes.get(nummer));
  });
  return (stil) => liste[Number(stil ?? 0)] ?? { art: "zahl" };
}

/** „AB12“ → Spalte 27, Zeile 12. Spalten zählen ab 0. */
function ort(text: string): { spalte: number; zeile: number } | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/.exec(text);
  return m ? { spalte: [...(m[1] ?? "")].reduce((n, b) => n * 26 + b.charCodeAt(0) - 64, 0) - 1, zeile: Number(m[2]) } : null;
}

/** 1900: Excel kennt einen 29.02.1900, den es nicht gab. Ab dem 01.03.1900 (61) stimmt die Zählung. Eine Uhrzeit fällt weg. */
function tagAus(wert: number, ab1904: boolean): string | null {
  const n = Math.floor(wert) + (ab1904 ? 1462 : 0);
  return Number.isFinite(wert) && n >= 61 && n < 73_000 ? new Date((n - 25_569) * 86_400_000).toISOString().slice(0, 10) : null;
}

type Zellwert = { art: "leer" } | { art: "text"; text: string } | { art: "tag"; tag: string } | { art: "zahl"; wert: number; grund: string | null } | { art: "fehler"; text: string };

interface Gelesen { zellen: Map<number, Zellwert>; nummer: number; versteckt: boolean }

function leseZelle(c: Element, texte: (nummer: number) => string, format: (stil: string | undefined) => Format, ab1904: boolean): Zellwert {
  const typ = c.attribute["t"] ?? "n";
  const v = finde(c, "v")?.text;
  // Der gespeicherte Wert einer Formel kann veraltet sein, und nachrechnen lässt er sich hier nicht.
  if (finde(c, "f")) return { art: "fehler", text: "eine Formel" };
  if (typ === "inlineStr" || typ === "str" || typ === "s") {
    const text = typ === "s" ? (v === undefined ? "" : texte(Number(v))) : typ === "str" ? entschluessle(v ?? "").trim() : textAus(finde(c, "is"));
    return text === "" ? { art: "leer" } : { art: "text", text };
  }
  if (v === undefined || v.trim() === "") return { art: "leer" };
  if (typ === "e") return { art: "fehler", text: `der Fehler ${saeubere(v, 20)}` };
  if (typ === "b") return { art: "text", text: v.trim() === "1" ? "WAHR" : "FALSCH" };
  if (typ === "d") return /^\d{4}-\d{2}-\d{2}(T|$)/.test(v) ? { art: "tag", tag: v.slice(0, 10) } : { art: "fehler", text: "ein unlesbares Datum" };
  const wert = Number(v);
  if (typ !== "n" || !Number.isFinite(wert)) return { art: "fehler", text: "ein unlesbarer Wert" };
  const f = format(c.attribute["s"]);
  if (f.art !== "tag") return { art: "zahl", wert, grund: f.art === "unklar" ? f.grund : null };
  const tag = tagAus(wert, ab1904);
  return tag === null ? { art: "fehler", text: "ein unlesbares Datum" } : { art: "tag", tag };
}

function leseBlatt(blatt: Element, ab: number, gemeinsam: readonly Element[], format: (stil: string | undefined) => Format, ab1904: boolean, melde: Melde): Gelesen[] {
  const zeilen: Gelesen[] = [];
  const bekannt = new Map<number, string>();
  const texte = (nummer: number): string => {
    let text = bekannt.get(nummer);
    if (text === undefined) bekannt.set(nummer, text = textAus(gemeinsam[nummer]));
    return text;
  };
  /** Eine Matrixformel steht nur in der Zelle links oben. Je Spalte die letzte Zeile, in die eine rechnet. */
  const formelBis: number[] = [];
  const merkeMatrix = (c: Element): void => {
    const ref = finde(c, "f")?.attribute["ref"]?.split(":").map(ort);
    const [von, bis] = [ref?.[0], ref?.[1]];
    if (!von || !bis || !["array", "dataTable"].includes(finde(c, "f")?.attribute["t"] ?? "")) return;
    for (let i = von.spalte; i <= Math.min(bis.spalte, HOECHSTENS_SPALTEN); i++) formelBis[i] = Math.max(formelBis[i] ?? 0, bis.zeile);
  };
  let zeichen = 0;
  let letzte = 0;
  for (const r of kinder(finde(blatt, "sheetData"), "row")) {
    const nummer = r.attribute["r"] === undefined ? letzte + 1 : Number(r.attribute["r"]);
    if (!Number.isSafeInteger(nummer) || nummer <= letzte) throw melde("Die Zeilen der Excel-Datei sind durcheinander.");
    letzte = nummer;
    kinder(r, "c").forEach(merkeMatrix);
    if (nummer < ab) continue;
    const zellen = new Map<number, Zellwert>();
    let naechste = 0;
    for (const c of kinder(r, "c")) {
      const wo = c.attribute["r"] === undefined ? { spalte: naechste, zeile: nummer } : ort(c.attribute["r"]);
      if (!wo || wo.zeile !== nummer || wo.spalte < naechste) throw melde(`Zeile ${nummer}: Die Zellen sind durcheinander.`);
      naechste = wo.spalte + 1;
      const fest = leseZelle(c, texte, format, ab1904);
      if (fest.art === "leer") continue;
      const wert: Zellwert = nummer <= (formelBis[wo.spalte] ?? 0) ? { art: "fehler", text: "eine Formel" } : fest;
      if (wert.art === "text") {
        zeichen += wert.text.length;
        if (wert.text.length > HOECHSTENS_ZELLE) throw melde(`Zeile ${nummer}: In einer Zelle steht mehr Text, als Excel erlaubt. Bitte die Datei der Bank unverändert nehmen.`);
        if (zeichen > HOECHSTENS_TEXT) throw melde("In der Excel-Datei steht zu viel Text. Bitte für kürzere Zeiträume herunterladen.");
      }
      if (wo.spalte >= HOECHSTENS_SPALTEN) throw melde(`Zeile ${nummer}: Es gibt mehr als ${HOECHSTENS_SPALTEN} Spalten.`);
      zellen.set(wo.spalte, wert);
    }
    zeilen.push({ zellen, nummer, versteckt: ["1", "true"].includes(r.attribute["hidden"] ?? "") });
  }
  return zeilen;
}

/** Bis auf Rechenreste ganze Cent, sonst null */
function alsCent(wert: number): number | null {
  const cent = Math.round(wert * 100);
  return Math.abs(wert) < 1e11 && Math.abs(wert - cent / 100) < 1e-6 ? cent : null;
}

function kontoauszug(paket: Paket, a: ExcelAngaben, quelle: string, melde: Melde): Kontoauszug {
  const mappenname = [...paket.verweise("").values()].find((v) => v.typ === "officeDocument" && !v.aussen)?.ziel;
  if (mappenname === undefined || !mappenname.endsWith(".xml")) throw melde("Diese Art von Excel-Datei liest das Programm nicht. Bitte in Excel als .xlsx speichern.");
  const typ = kinder(paket.xml("[Content_Types].xml"), "Override").find((o) => o.attribute["PartName"] === `/${mappenname}`)?.attribute["ContentType"] ?? "";
  if (/macroEnabled/i.test(typ)) throw melde("Die Excel-Datei kann Makros enthalten. Bitte in Excel als .xlsx ohne Makros speichern.");
  const mappe = paket.xml(mappenname);
  const verweise = paket.verweise(mappenname);
  const teil = (art: string): Element | null => {
    const v = [...verweise.values()].find((x) => x.typ === art && !x.aussen);
    return v ? paket.xml(v.ziel) : null;
  };
  const blaetter = kinder(finde(mappe, "sheets"), "sheet").flatMap((s) => {
    const id = Object.entries(s.attribute).find(([k]) => k.endsWith(":id"))?.[1] ?? "";
    const v = verweise.get(id);
    return v?.typ === "worksheet" && !v.aussen ? [{ name: s.attribute["name"] ?? "", ziel: v.ziel, versteckt: (s.attribute["state"] ?? "visible") !== "visible" }] : [];
  });
  const namen = blaetter.map((b) => `„${saeubere(b.name, 40)}“${b.versteckt ? " (ausgeblendet)" : ""}`).join(", ");
  if (blaetter.length === 0) throw melde("In der Excel-Datei ist kein Blatt mit Zellen.");
  if (a.blatt === null && blaetter.length > 1) throw melde(`Die Excel-Datei hat mehrere Blätter: ${namen}. Trag unter „blatt“ ein, auf welchem die Umsätze stehen.`);
  const gewaehlt = a.blatt === null ? blaetter[0] : blaetter.find((b) => b.name.trim() === a.blatt);
  if (!gewaehlt) throw melde(`Das Blatt „${saeubere(a.blatt ?? "", 40)}“ gibt es nicht. Es gibt: ${namen}.`);

  const ab1904 = ["1", "true"].includes(finde(mappe, "workbookPr")?.attribute["date1904"] ?? "");
  const blatt = paket.xml(gewaehlt.ziel);
  const gelesen = leseBlatt(blatt, a.kopfzeile, kinder(teil("sharedStrings") ?? undefined, "si"), formate(teil("styles")), ab1904, melde);
  const [kopf, ...daten] = gelesen[0]?.nummer === a.kopfzeile ? gelesen : [];
  if (!kopf || kopf.zellen.size === 0) throw melde(`Zeile ${a.kopfzeile} ist leer. Dort sollen die Namen der Spalten stehen.`);
  const verbunden = kinder(finde(blatt, "mergeCells"), "mergeCell").flatMap((m) => {
    const [von, bis] = (m.attribute["ref"] ?? "").split(":").map((t) => ort(t)?.zeile);
    return von === undefined || bis === undefined ? [] : [{ von, bis }];
  }).sort((x, y) => x.von - y.von);
  const verbundeneZeilen = new Set<number>();
  let bisher = 0;
  let letzte = 0;
  for (const { nummer } of gelesen) {
    for (let m = verbunden[bisher]; m && m.von <= nummer; m = verbunden[++bisher]) letzte = Math.max(letzte, m.bis);
    if (nummer <= letzte) verbundeneZeilen.add(nummer);
  }
  const istVerbunden = (nummer: number): boolean => verbundeneZeilen.has(nummer);
  if (istVerbunden(a.kopfzeile)) throw melde(`Zeile ${a.kopfzeile}: In der Zeile mit den Namen sind Zellen verbunden. Welcher Name zu welcher Spalte gehört, ist nicht eindeutig.`);

  const breite = gelesen.reduce((m, z) => Math.max(m, ...z.zellen.keys()), 0) + 1;
  const spalten = Array.from({ length: breite }, (_, i) => {
    const z = kopf.zellen.get(i);
    if (z?.art === "fehler") throw melde(`Zeile ${a.kopfzeile}: In einem Spaltennamen steht ${z.text}.`);
    return z === undefined || z.art === "leer" ? "" : z.art === "text" ? z.text : z.art === "tag" ? tagAlsText(z.tag) : String(z.wert);
  });
  const s = a.spalten;
  const tage = new Set([s.buchungstag, s.wertstellung]);
  const betraege = new Set([s.betrag, s.soll, s.haben, s.saldo]);
  const genannt = new Set<string | null>([...tage, ...betraege, s.sollHaben, s.waehrung, s.name, ...s.zweck, s.gegenkonto, s.status]);
  const gefuellt = daten.filter((z) => z.zellen.size > 0);
  const umsatzzeilen = gefuellt.slice(0, Math.max(0, gefuellt.length - a.schlusszeilen));

  // Bei Vorgemerkten steht statt des Tages oft ein Wort, das zählt nicht. Ein Tag als Text zählt: Er verrät vertauschte Tage und Monate in der ganzen Datei.
  const status = s.status === null ? -1 : spalten.indexOf(s.status);
  const tagspalten = spalten.flatMap((name, i) => (name !== "" && tage.has(name) ? [i] : []));
  const mitTag = (w: Zellwert | undefined): boolean => w?.art === "tag" || (w?.art === "text" && /^\d/.test(w.text));
  const zaehlt = (z: (typeof umsatzzeilen)[number], spalte: number): boolean => {
    const w = z.zellen.get(status);
    if (w?.art !== "text" || !a.werte.vorgemerkt.includes(w.text)) return true;
    return (tagspalten.includes(spalte) ? [spalte] : tagspalten).some((i) => mitTag(z.zellen.get(i)));
  };

  // Öffnet jemand eine deutsche CSV in einem englischen Excel, wird aus 03.04. der 4. März, und 25.04. bleibt Text. Dann ist auch das Umgewandelte falsch.
  spalten.forEach((name, i) => {
    const echt = tage.has(name) ? "tag" : betraege.has(name) ? "zahl" : null;
    if (echt === null || name === "") return;
    const geprueft = umsatzzeilen.filter((z) => zaehlt(z, i));
    const text = geprueft.flatMap((z) => { const w = z.zellen.get(i); return w?.art === "text" ? [{ nummer: z.nummer, text: w.text }] : []; })[0];
    const letzteEchte = geprueft.findLast((z) => z.zellen.get(i)?.art === echt)?.nummer;
    if (text === undefined || letzteEchte === undefined) return;
    // Ein Text wie „25.04.2026“ ist ein Umsatz. Ihn als Schlusszeile zu zählen, würde ihn weglassen.
    const schluss = text.nummer > letzteEchte && /^\p{L}/u.test(text.text);
    throw melde(`In der Spalte „${saeubere(name, 40)}“ stehen ${echt === "tag" ? "echte Tage" : "echte Zahlen"} und Texte gemischt, zuerst in Zeile ${text.nummer}: „${saeubere(text.text, 40)}“. ${schluss ? `${SCHLUSSZEILE} Sonst hat Excel vielleicht einen Teil falsch umgewandelt` : "So sieht es aus, wenn Excel einen Teil falsch umgewandelt hat"}, z. B. Tag und Monat vertauscht. ${schluss ? "Dann bitte" : "Bitte"} die Datei der Bank unverändert nehmen.`);
  });

  let gerundet = 0;
  const zeilen = daten.map((z): Zeile => {
    let fehler = istVerbunden(z.nummer) ? "Hier sind Zellen verbunden. Was zu dieser Zeile gehört, ist nicht eindeutig." : undefined;
    const felder = spalten.map((name, i): string => {
      const w = z.zellen.get(i);
      const wichtig = name !== "" && genannt.has(name);
      const an = (text: string): void => { if (wichtig) fehler ??= `In der Spalte „${saeubere(name, 40)}“ ${text}`; };
      if (w === undefined || w.art === "leer") return "";
      if (w.art === "fehler") {
        an(`steht ${w.text}. Das Programm übernimmt nur feste Werte. Bitte die Datei der Bank unverändert nehmen.`);
        return "?";
      }
      if (tage.has(name)) {
        if (w.art === "tag") return ECHTER_TAG + w.tag;
        if (w.art === "zahl") an("steht eine Zahl, die Excel nicht als Datum anzeigt.");
        else if (a.datum === null) an("steht das Datum als Text. Trag unter „datum“ sein Format ein.");
        return w.art === "text" ? w.text : "?";
      }
      if (betraege.has(name)) {
        if (w.art === "tag") an("steht ein Datum statt eines Betrags.");
        if (w.art === "text" && a.dezimalzeichen === null) an("steht der Betrag als Text. Trag unter „dezimalzeichen“ ein, ob Komma oder Punkt vor den Cent steht.");
        if (w.art !== "zahl") return w.art === "text" ? w.text : "?";
        if (w.grund !== null) an(`zeigt Excel den Betrag ${w.grund} an. Was das heißt, ist nicht eindeutig.`);
        const cent = alsCent(w.wert);
        if (cent === null) an("hat der Betrag mehr als zwei Stellen nach dem Komma oder ist zu groß.");
        const text = String(Math.abs(cent ?? 0)).padStart(3, "0");
        return `${(cent ?? 0) < 0 ? "-" : ""}${text.slice(0, -2)}${a.dezimalzeichen ?? ","}${text.slice(-2)}`;
      }
      if (w.art === "text") return w.text;
      if (w.art === "tag") return tagAlsText(w.tag);
      // Excel merkt sich nur 15 Stellen. Eine längere Nummer ist also schon in der Datei falsch.
      if (wichtig && Math.abs(w.wert) >= 1e15) {
        gerundet++;
        return "";
      }
      return String(w.wert);
    });
    return { nummer: z.nummer, felder, fehler };
  });

  const auszug = ausZeilen([{ nummer: a.kopfzeile, felder: spalten }, ...zeilen], { ...a, datum: a.datum ?? "TT.MM.JJJJ", dezimalzeichen: a.dezimalzeichen ?? "," }, quelle);
  const versteckt = umsatzzeilen.filter((z) => z.versteckt).length;
  return {
    ...auszug,
    hinweise: [
      ...auszug.hinweise,
      ...(blaetter.length > 1 ? [`${quelle}: Gelesen ist nur das Blatt „${saeubere(gewaehlt.name, 40)}“. Es gibt: ${namen}.`] : []),
      ...(versteckt > 0 ? [`${quelle}: ${versteckt === 1 ? "1 ausgeblendete Zeile zählt" : `${versteckt} ausgeblendete Zeilen zählen`} mit.`] : []),
      ...(gerundet > 0 ? [`${quelle}: ${gerundet === 1 ? "1 lange Nummer ist" : `${gerundet} lange Nummern sind`} als Zahl gespeichert. Excel hat die letzten Stellen verloren, deshalb ${gerundet === 1 ? "fehlt sie" : "fehlen sie"} beim Abgleich.`] : []),
    ],
  };
}

export function leseXlsx(bytes: Uint8Array, a: ExcelAngaben, quelle: string): Kontoauszug {
  const melde: Melde = (text) => new SteuernFehler(`${quelle}: ${text}`);
  try {
    return kontoauszug(new Paket(leseZip(bytes, HOECHSTENS_ENTPACKT), melde), a, quelle, melde);
  } catch (fehler) {
    if (fehler instanceof Zipfehler) throw melde(fehler.message);
    if (fehler instanceof SteuernFehler) throw new SteuernFehler(fehler.meldungen.map((m) => (m.startsWith(`${quelle}: `) ? m : `${quelle}: ${m}`)));
    throw fehler;
  }
}
