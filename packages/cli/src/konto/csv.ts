/**
 * Liest Umsätze aus einer CSV-Datei der Bank. Aufbau nach RFC 4180, https://www.rfc-editor.org/rfc/rfc4180.
 * Banken benennen ihre Spalten verschieden, einen Standard gibt es nicht. Deshalb beschreibt der Mensch die Datei,
 * und jede Spalte, die er nicht nennt, führt zum Abbruch.
 */
import { type CsvAngaben, type Kontoauszug, SteuernFehler, type Umsatzangabe } from "@steuern/rechenkern";
import { istKalendertag } from "./tag.ts";
import { HOECHSTENS_ZWECK, saeubere, zuLang } from "./text.ts";

export interface Zeile {
  nummer: number;
  felder: string[];
  /** Nur bei Excel: Diese Zeile ist nicht sicher zu lesen. Das zählt erst, wenn sie ein gebuchter Umsatz ist. */
  fehler?: string | undefined;
}

/** Steht vor einem Tag, der in Excel ein echtes Datum ist. Dann gilt kein Format. In einem Text kommt das Zeichen nie vor. */
export const ECHTER_TAG = "\u0000";
/** Steht am Ende etwas, das kein Umsatz ist, fehlt meist nur diese Angabe. */
export const SCHLUSSZEILE = "Ist das kein Umsatz, sondern z. B. eine Summe oder der Kontostand? Dann trag unter „schlusszeilen“ ein, wie viele solche Zeilen am Ende stehen.";
export type Spaltenangaben = Omit<CsvAngaben, "zeichensatz" | "trennzeichen">;

/** Zerlegt CSV mit Anführungszeichen. `ab` ist die Nummer der ersten Zeile von `text`. */
export function zerlege(text: string, trenner: string, ab: number, fehler: (zeile: number, text: string) => SteuernFehler): Zeile[] {
  const zeilen: Zeile[] = [];
  let nummer = ab;
  let zeile: Zeile = { nummer, felder: [] };
  let pos = 0;
  while (pos <= text.length) {
    let feld: string;
    if (text[pos] === '"') {
      const teile: string[] = [];
      let von = pos + 1;
      for (;;) {
        const zu = text.indexOf('"', von);
        if (zu < 0) throw fehler(zeile.nummer, "Ein Anführungszeichen wird nicht geschlossen.");
        teile.push(text.slice(von, zu));
        von = zu + 1;
        if (text[von] !== '"') break;
        teile.push('"');
        von++;
      }
      feld = teile.join("");
      nummer += feld.split("\n").length - 1;
      pos = von;
      if (pos < text.length && text[pos] !== trenner && text[pos] !== "\n") throw fehler(zeile.nummer, "Nach einem Anführungszeichen steht weiterer Text.");
    } else {
      const start = pos;
      while (pos < text.length && text[pos] !== trenner && text[pos] !== "\n") pos++;
      feld = text.slice(start, pos);
    }
    zeile.felder.push(feld.trim());
    if (text[pos] === trenner) {
      pos++;
      continue;
    }
    zeilen.push(zeile);
    pos++;
    zeile = { nummer: ++nummer, felder: [] };
    if (pos >= text.length) break;
  }
  return zeilen;
}

export function dekodiere(bytes: Uint8Array, zeichensatz: CsvAngaben["zeichensatz"], quelle: string): string {
  let utf8: string | null = null;
  try {
    utf8 = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // kein UTF-8
  }
  if (zeichensatz === "utf-8") {
    if (utf8 === null) throw new SteuernFehler(`${quelle}: Die Datei ist nicht in UTF-8 gespeichert. Oft passt "zeichensatz": "windows-1252".`);
    return utf8;
  }
  if (utf8 !== null && bytes.some((b) => b > 127)) throw new SteuernFehler(`${quelle}: Die Datei ist in UTF-8 gespeichert, angegeben ist „windows-1252“. Umlaute würden falsch gelesen.`);
  return new TextDecoder("windows-1252").decode(bytes);
}

function leseTag(text: string, format: CsvAngaben["datum"]): string | null {
  if (text.startsWith(ECHTER_TAG)) return istKalendertag(text.slice(1)) ? text.slice(1) : null;
  const trenner = format.includes(".") ? "." : format.includes("/") ? "/" : "-";
  const muster = format.split(trenner);
  const teile = text.split(trenner);
  if (teile.length !== 3 || teile.some((t, i) => t.length !== muster[i]?.length || !/^\d+$/.test(t))) return null;
  const teil = (name: string): string => teile[muster.findIndex((m) => m[0] === name)] ?? "";
  const tag = `${teil("J").padStart(4, "20")}-${teil("M")}-${teil("T")}`;
  return istKalendertag(tag) ? tag : null;
}

/** „1.234,56“, „-20“, „20-“ oder „12,5 €“ mit dem angegebenen Dezimalzeichen. Passt der Aufbau nicht genau, gibt es null. */
function leseCent(text: string, dezimal: "," | "."): number | null {
  const [d, t] = dezimal === "," ? [",", "\\."] : ["\\.", ","];
  const m = new RegExp(`^([+\\-\u2212]?)\\s?(\\d{1,3}(?:${t}\\d{3}){1,3}|\\d{1,11})(?:${d}(\\d{1,2}))?\\s?([+\\-\u2212]?)(?:\\s?(?:€|EUR))?$`).exec(text);
  if (!m || (m[1] !== "" && m[4] !== "")) return null;
  const vorzeichen = `${m[1]}${m[4]}`;
  const cent = Number(`${(m[2] ?? "").replace(/\D/g, "")}${(m[3] ?? "").padEnd(2, "0")}`);
  return vorzeichen !== "" && vorzeichen !== "+" && cent !== 0 ? -cent : cent;
}

interface MitSaldo extends Umsatzangabe {
  saldo: number | null;
}

/** Anfang und Ende aus der Spalte mit dem Kontostand. Ob die Datei auf- oder absteigend ist, entscheiden die Beträge. */
function ausSalden(umsaetze: readonly MitSaldo[], melde: (text: string) => SteuernFehler): { anfang: number; ende: number } | null {
  if (umsaetze.length === 0) return null;
  const kette = (liste: readonly MitSaldo[]): { anfang: number; ende: number } | null => {
    const erster = liste[0] as MitSaldo;
    const anfang = (erster.saldo as number) - erster.betragCent;
    let stand = anfang;
    for (const u of liste) {
      stand += u.betragCent;
      if (stand !== u.saldo) return null;
    }
    return { anfang, ende: stand };
  };
  // Manche Banken schreiben die Tage absteigend, die Umsätze eines Tages aber aufsteigend, oder umgekehrt.
  const tage: MitSaldo[][] = [];
  for (const u of umsaetze) {
    if (tage.at(-1)?.[0]?.buchungstag === u.buchungstag) tage.at(-1)?.push(u);
    else tage.push([u]);
  }
  const absteigend = [...tage].reverse().flat();
  const wege = [umsaetze, [...umsaetze].reverse(), absteigend, [...absteigend].reverse()]
    .flatMap((liste) => { const k = kette(liste); return k ? [{ ...k, zeitlich: (liste[0]?.buchungstag ?? "") < (liste.at(-1)?.buchungstag ?? "") }] : []; });
  if (wege.length === 0) throw melde("Die Kontostände passen nicht zu den Beträgen. Es fehlt ein Umsatz, die Reihenfolge ist durcheinander, oder Vorzeichen oder Spalten stimmen nicht.");
  const zeitlich = wege.filter((w) => w.zeitlich);
  const [erster, ...weitere] = zeitlich.length > 0 ? zeitlich : wege;
  if (!erster || weitere.some((w) => w.anfang !== erster.anfang || w.ende !== erster.ende)) return null;
  return { anfang: erster.anfang, ende: erster.ende };
}

export function leseCsv(bytes: Uint8Array, a: CsvAngaben, quelle: string): Kontoauszug {
  const melde = (text: string): SteuernFehler => new SteuernFehler(`${quelle}: ${text}`);
  const inZeile = (zeile: number, text: string): SteuernFehler => melde(`Zeile ${zeile}: ${text}`);
  const zeilenweise = dekodiere(bytes, a.zeichensatz, quelle).replace(/\r\n?/g, "\n").split("\n");
  if (zeilenweise.length < a.kopfzeile) throw melde(`Die Datei hat keine Zeile ${a.kopfzeile} mit Spaltennamen.`);
  return ausZeilen(zerlege(zeilenweise.slice(a.kopfzeile - 1).join("\n"), a.trennzeichen, a.kopfzeile, inZeile), a, quelle);
}

/** Macht aus Zeilen einen Auszug. Die erste enthält die Namen der Spalten. Gilt gleich für CSV und Excel. */
export function ausZeilen([kopf, ...rest]: readonly Zeile[], a: Spaltenangaben, quelle: string): Kontoauszug {
  const melde = (text: string): SteuernFehler => new SteuernFehler(`${quelle}: ${text}`);
  const inZeile = (zeile: number, text: string): SteuernFehler => melde(`Zeile ${zeile}: ${text}`);
  const namen = kopf?.felder ?? [];
  const gefuellt = rest.filter((z) => z.felder.some((f) => f !== ""));
  const daten = gefuellt.slice(0, Math.max(0, gefuellt.length - a.schlusszeilen));
  const tagspalte = namen.indexOf(a.spalten.buchungstag);
  for (const z of gefuellt.slice(daten.length)) {
    if (leseTag(z.felder[tagspalte] ?? "", a.datum) !== null) throw inZeile(z.nummer, "Laut „schlusszeilen“ ist das kein Umsatz, die Zeile beginnt aber wie einer. Bitte die Zahl prüfen.");
  }

  const s = a.spalten;
  const genannt = [s.buchungstag, s.wertstellung, s.betrag, s.sollHaben, s.soll, s.haben, s.waehrung, s.name, ...s.zweck, s.gegenkonto, s.saldo, s.status].filter((n) => n !== null);
  const fehler: string[] = [];
  const zeige = (n: string): string => `„${saeubere(n, 40)}“`;
  const gefunden = `Zeile ${a.kopfzeile} hat die Spalten: ${namen.slice(0, 40).map(zeige).join(", ")}.`;
  for (const n of new Set([...genannt, ...a.ignorieren])) {
    const wieOft = namen.filter((x) => x === n).length;
    if (wieOft === 0) fehler.push(`${quelle}: Die Spalte ${zeige(n)} gibt es nicht. ${gefunden}`);
    if (wieOft > 1 && genannt.includes(n)) fehler.push(`${quelle}: Die Spalte ${zeige(n)} gibt es mehrfach.`);
  }
  namen.forEach((n, i) => {
    if (genannt.includes(n) || a.ignorieren.includes(n) || (n === "" && daten.every((z) => (z.felder[i] ?? "") === ""))) return;
    fehler.push(`${quelle}: Die Spalte ${zeige(n)} ist nicht beschrieben. Ordne sie zu oder nimm sie in „ignorieren“ auf.`);
  });
  if (fehler.length > 0) throw new SteuernFehler(fehler);

  const spalte = (name: string | null): number => (name === null ? -1 : namen.indexOf(name));
  const nr = {
    tag: spalte(s.buchungstag), wert: spalte(s.wertstellung), betrag: spalte(s.betrag), sollHaben: spalte(s.sollHaben), soll: spalte(s.soll), haben: spalte(s.haben),
    waehrung: spalte(s.waehrung), name: spalte(s.name), zweck: s.zweck.map(spalte), gegenkonto: spalte(s.gegenkonto), saldo: spalte(s.saldo), status: spalte(s.status),
  };
  let vorgemerkt = 0;
  let gekuerzt = 0;
  const sollVorzeichen = new Set<boolean>();
  const letzterTag = daten.findLast((z) => leseTag(z.felder[tagspalte] ?? "", a.datum) !== null)?.nummer;
  const umsaetze: MitSaldo[] = daten.flatMap(({ nummer, felder, fehler: unsicher }): MitSaldo[] => {
    if (felder.length !== namen.length) throw inZeile(nummer, `${felder.length} statt ${namen.length} Spalten.`);
    const feld = (i: number): string => felder[i] ?? "";
    if (s.status !== null) {
      if (a.werte.vorgemerkt.includes(feld(nr.status))) {
        vorgemerkt++;
        return [];
      }
      if (!a.werte.gebucht.includes(feld(nr.status))) throw inZeile(nummer, `Der Status ${zeige(feld(nr.status))} ist weder unter „gebucht“ noch unter „vorgemerkt“ angegeben.`);
    }
    // Nach dem letzten Umsatz und ohne Ziffer am Anfang, denn ein falsch geschriebener Tag ist keine Summe.
    const schluss = letzterTag !== undefined && nummer > letzterTag && !/^\d/.test(feld(nr.tag)) ? ` ${SCHLUSSZEILE}` : "";
    if (unsicher !== undefined) throw inZeile(nummer, unsicher + schluss);
    const tag = (i: number, name: string): string => {
      const t = leseTag(feld(i), a.datum);
      if (t === null) throw inZeile(nummer, `${name} ${zeige(feld(i))} passt nicht zum Format ${a.datum}.${schluss}`);
      return t;
    };
    const cent = (i: number, name: string): number => {
      const c = leseCent(feld(i), a.dezimalzeichen);
      if (c === null) throw inZeile(nummer, `${name} ${zeige(feld(i))} ist mit dem Dezimalzeichen „${a.dezimalzeichen}“ nicht lesbar.`);
      return c;
    };
    if (s.waehrung !== null && feld(nr.waehrung) !== "EUR") throw inZeile(nummer, `Währung ${zeige(feld(nr.waehrung))} statt EUR. Fremdwährung wird nicht unterstützt.`);

    let betragCent: number;
    if (a.vorzeichen === "im-betrag") betragCent = cent(nr.betrag, "Der Betrag");
    else if (a.vorzeichen === "soll-haben") {
      betragCent = cent(nr.betrag, "Der Betrag");
      if (betragCent < 0) throw inZeile(nummer, "Der Betrag hat ein Minus und zusätzlich eine Angabe zu Soll oder Haben. Was gilt, ist nicht eindeutig.");
      const richtung = feld(nr.sollHaben);
      if (richtung !== a.werte.soll && richtung !== a.werte.haben) throw inZeile(nummer, `${zeige(richtung)} ist weder Soll noch Haben.`);
      if (richtung === a.werte.soll) betragCent = 0 - betragCent;
    } else {
      // Manche Banken schreiben 0,00 in die Spalte, die nicht gilt.
      const leer = (i: number, andere: number): string => (feld(i) !== "" && feld(andere) !== "" && leseCent(feld(i), a.dezimalzeichen) === 0 ? "" : feld(i));
      const haben = leer(nr.haben, nr.soll);
      const soll = haben === "" ? feld(nr.soll) : leer(nr.soll, nr.haben);
      if ((soll === "") === (haben === "")) throw inZeile(nummer, "Genau eine der Spalten für Soll und Haben muss gefüllt sein.");
      if (soll === "") {
        betragCent = cent(nr.haben, "Der Betrag");
        if (betragCent < 0) throw inZeile(nummer, "In der Spalte für Eingänge steht ein Minus.");
      } else {
        const c = cent(nr.soll, "Der Betrag");
        if (c !== 0) sollVorzeichen.add(c < 0);
        if (sollVorzeichen.size > 1) throw inZeile(nummer, "In der Spalte für Ausgänge stehen Beträge mit und ohne Minus. Was gilt, ist nicht eindeutig.");
        betragCent = 0 - Math.abs(c);
      }
    }
    const zweck = nr.zweck.map(feld).join(" ");
    if (zweck.length > HOECHSTENS_ZWECK) gekuerzt++;
    return [{
      buchungstag: tag(nr.tag, "Der Buchungstag"),
      wertstellung: nr.wert < 0 || feld(nr.wert) === "" ? null : tag(nr.wert, "Die Wertstellung"),
      betragCent,
      name: saeubere(feld(nr.name), 300),
      zweck: saeubere(zweck),
      gegenkonto: saeubere(feld(nr.gegenkonto), 40).replaceAll(" ", "").toUpperCase() || null,
      storno: false,
      rueckgabe: false,
      saldo: nr.saldo < 0 ? null : cent(nr.saldo, "Der Kontostand"),
    }];
  });

  const hinweise = vorgemerkt > 0 ? [`${quelle}: ${vorgemerkt} ${vorgemerkt === 1 ? "vorgemerkter Umsatz zählt" : "vorgemerkte Umsätze zählen"} nicht.`] : [];
  hinweise.push(...zuLang(quelle, gekuerzt));
  if (a.schlusszeilen > 0) hinweise.push(`${quelle}: ${a.schlusszeilen === 1 ? "Die letzte Zeile zählt" : `Die letzten ${a.schlusszeilen} Zeilen zählen`} laut „schlusszeilen“ nicht als Umsatz.`);
  if (umsaetze.length > 1 && a.vorzeichen === "im-betrag" && umsaetze.every((u) => u.betragCent >= 0)) hinweise.push(`${quelle}: Alle Umsätze sind Eingänge. Stimmt das, oder steht die Richtung in einer anderen Spalte?`);
  const tage = umsaetze.map((u) => u.buchungstag).sort();
  const angabe = a.auszuege.filter((x) => saeubere(x.datei, 80) === quelle);
  if (angabe.length > 1) throw melde("Unter „auszuege“ ist die Datei mehrfach beschrieben.");
  const [eigene] = angabe;
  const von = eigene?.von ?? tage[0];
  const bis = eigene?.bis ?? tage.at(-1);
  if (von === undefined || bis === undefined) throw melde("In der Datei steht kein Umsatz. Bitte prüfen, ob es die richtige ist.");
  if ((tage[0] ?? von) < von || (tage.at(-1) ?? bis) > bis) throw melde("Es gibt Umsätze außerhalb des Zeitraums, der unter „auszuege“ steht.");
  const staende = s.saldo === null ? null : ausSalden(umsaetze, melde);
  const anfang = eigene?.anfang ?? staende?.anfang ?? null;
  const ende = eigene?.ende ?? staende?.ende ?? null;
  if (staende && (staende.anfang !== anfang || staende.ende !== ende)) throw melde("Die Kontostände in der Datei und unter „auszuege“ sind verschieden.");
  return {
    quelle, konto: /^[A-Za-z]{2}\d{2}[A-Za-z0-9 ]+$/.test(a.konto) ? a.konto.replaceAll(" ", "").toUpperCase() : a.konto, nummer: null, von, bis, zeitraumBekannt: eigene !== undefined,
    anfangCent: anfang, endeCent: ende, zwischenstand: false,
    umsaetze: umsaetze.map(({ saldo: _, ...u }) => u),
    hinweise,
  };
}
