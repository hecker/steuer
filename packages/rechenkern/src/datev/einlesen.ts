/**
 * Liest Dateien im DATEV-Format, die von der Kanzlei kommen: Buchungsstapel und Kontenbeschriftungen. Grundlage ist die öffentliche
 * Beschreibung auf developer.datev.de, siehe Wissen „datev“. Was davon abweicht, bricht ab: Eine verschobene Spalte sähe sonst aus wie eine Buchung.
 */
import { type Tag, istTag } from "../gemeinsam/datum.ts";
import { SteuernFehler } from "../gemeinsam/fehler.ts";
import { unterstuetzteJahre, ladeWissen } from "../gemeinsam/wissen.ts";

/** Schon in Text umgewandelt. Den Zeichensatz bestimmt, wer die Datei von der Festplatte liest. */
export interface DatevDatei {
  name: string;
  text: string;
}

export interface Stapelzeile {
  /** Zeile in der Datei, ab 1 gezählt */
  zeile: number;
  /** Feldnummer nach der Beschreibung, ab 1. Fehlt das Feld in einer alten Formatversion, ist es leer */
  feld: (nr: number) => string;
}

export interface Kanzleistapel {
  datei: string;
  beraternummer: number;
  mandantennummer: number;
  jahr: number;
  /** Beginn des Wirtschaftsjahres. Im Jahr der Gründung nicht der 1. Januar */
  beginn: Tag;
  sachkontenlaenge: number;
  von: Tag;
  bis: Tag;
  bezeichnung: string;
  /** true: Buchungstyp 2 der Kopfzeile, Abschlussbuchungen */
  abschluss: boolean;
  formatversion: number;
  zeilen: Stapelzeile[];
}

/** Eine Buchung, die genauso schon in einer anderen Datei steht */
export interface DoppelteZeile { datei: string; zeile: number; wieDatei: string; wieZeile: number; datum: string; betrag: string; konto: string; gegenkonto: string; beleg: string; text: string }

export interface Kanzleidateien {
  stapel: Kanzleistapel[];
  /** Kontonummer ohne Nullen am Anfang zu Name, aus Dateien mit Kontenbeschriftungen */
  namen: ReadonlyMap<string, string>;
  /** Paare von Stapeln mit gemeinsamen Tagen */
  ueberschneidungen: string[];
  doppelt: DoppelteZeile[];
}

/** Für das Lesen zählt die neueste Beschreibung, nicht das Jahr der Buchungen. */
const wissenDatev = () => ladeWissen("datev", Math.max(...unterstuetzteJahre("datev")));

const KATEGORIEN: Readonly<Record<string, string>> = {
  "16": "Debitoren und Kreditoren (Stammdaten von Kunden und Lieferanten)", "44": "Textschlüssel", "46": "Zahlungsbedingungen", "48": "Diverse Adressen", "65": "Wiederkehrende Buchungen", "66": "Natural-Stapel",
};

/** Text von Fremden: unsichtbare Zeichen raus, und nichts, was ein Zitat in der Ausgabe beendet */
const sauber = (text: string): string => text.replace(/[„“”‟«»]/g, '"').replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, " ").trim();

interface Rohzeile { zeile: number; felder: { text: string; zitat: boolean }[] }

function zerlege({ name, text }: DatevDatei): Rohzeile[] {
  if (!/^"?(EXTF|DTVF)"?;/.test(text)) throw new SteuernFehler(`„${name}“: Das ist keine Datei im DATEV-Format. Die erste Zeile beginnt dort mit "EXTF" oder "DTVF". Bitte die Kanzlei um den Buchungsstapel im DATEV-Format, nicht um eine Liste oder ein PDF.`);
  const falsch = (zeile: number, was: string): SteuernFehler => new SteuernFehler(`„${name}“, Zeile ${zeile}: ${was} Ist die Datei in einer Tabellenkalkulation gespeichert oder abgeschnitten worden? Nimm die Datei so, wie sie aus DATEV kam.`);
  return text.split(/\r\n|\n/).flatMap((roh, i): Rohzeile[] => {
    if (roh === "") return [];
    const zeile = i + 1;
    if (/[\u0000-\u001f\u007f-\u009f]/.test(roh)) throw falsch(zeile, "Dort steht ein Steuerzeichen oder ein Zeichen, das der Zeichensatz nicht kennt.");
    const felder: Rohzeile["felder"] = [];
    const muster = /(?:"((?:[^"]|"")*)"|([^";]*))(;|$)/y;
    for (;;) {
      const m = muster.exec(roh);
      if (!m) throw falsch(zeile, "Die Anführungszeichen passen nicht zusammen.");
      felder.push(m[1] === undefined ? { text: (m[2] ?? "").trim(), zitat: false } : { text: m[1].replaceAll('""', '"'), zitat: true });
      if (m[3] === "") return [{ zeile, felder }];
    }
  });
}

const alsTag = (ziffern: string): Tag | null => {
  const t = ziffern.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  return istTag(t) ? t : null;
};

function leseKopf(datei: string, kopf: Rohzeile | undefined): { kategorie: string; version: number; feld: (nr: number) => string } {
  const fehler = (text: string): SteuernFehler => new SteuernFehler(`„${datei}“: ${text}`);
  // Dass die Datei mit dem Kennzeichen beginnt, hat `zerlege` schon geprüft.
  if (!kopf?.felder[0]?.zitat) throw fehler("Die Anführungszeichen fehlen. Die Datei wurde wohl in einer Tabellenkalkulation geöffnet und gespeichert. Dabei gehen Nullen und Nachkommastellen verloren. Nimm die Datei so, wie sie aus DATEV kam.");
  const feld = (nr: number): string => kopf.felder[nr - 1]?.text ?? "";
  const wissen = wissenDatev();
  if (feld(2) !== String(wissen.wert("kopfVersion"))) throw fehler(`Die Kopfzeile hat die Version ${sauber(feld(2)) || "(leer)"}. Öffentlich beschrieben ist nur ${wissen.wert("kopfVersion")}. Bitte die Kanzlei um einen neuen Export.`);
  if (kopf.felder.length < 22 || kopf.felder.length > 31) throw fehler(`Die Kopfzeile hat ${kopf.felder.length} Felder statt 31.`);
  return { kategorie: feld(3), version: Number(feld(5)), feld };
}

/** Welche Feldzahlen eine Formatversion haben darf. Bei 10 widersprechen sich Änderungsliste (120) und Prüfprogramm (121). */
function feldzahlen(version: number): number[] {
  const wissen = wissenDatev();
  if (version === wissen.wert("formatversion")) return [wissen.wert("felder")];
  if (!Number.isInteger(version) || version < wissen.wert("formatversionAb") || version > wissen.wert("formatversion")) return [];
  return version === 10 ? [wissen.wert("felderV9"), wissen.wert("felderV10")] : [wissen.wert(`felderV${version}`)];
}

/** Stichproben der Überschriften. Stehen sie woanders, ist die Datei anders aufgebaut, als ihre Kopfzeile sagt. */
const UEBERSCHRIFTEN: readonly (readonly [number, RegExp])[] = [
  [1, /^Umsatz/i], [2, /^Soll/i], [5, /^Basis/i], [7, /^Konto$/i], [8, /^Gegenkonto/i], [9, /^BU/i], [10, /^Belegdatum/i], [13, /^Skonto/i], [43, /L\+L/i], [96, /^Buchungstyp/i], [118, /^Generalumkehr/i], [119, /^Steuersatz/i],
];

function leseStapel(datei: string, zeilen: Rohzeile[], kopf: ReturnType<typeof leseKopf>): Kanzleistapel {
  const fehler = (text: string): SteuernFehler => new SteuernFehler(`„${datei}“: ${text}`);
  const wissen = wissenDatev();
  const erlaubt = feldzahlen(kopf.version);
  if (erlaubt.length === 0) throw fehler(`Der Buchungsstapel hat die Formatversion ${sauber(kopf.feld(5)) || "(leer)"}. Lesen geht für ${wissen.wert("formatversionAb")} bis ${wissen.wert("formatversion")}. Bitte die Kanzlei um einen neuen Export.`);
  const [, ueberschrift, ...rest] = zeilen;
  const anzahl = ueberschrift?.felder.length ?? 0;
  if (!ueberschrift || !erlaubt.includes(anzahl)) throw fehler(`Formatversion ${kopf.version} hat ${erlaubt.join(" oder ")} Felder, in der Zeile mit den Überschriften stehen ${anzahl}.`);
  const verschoben = UEBERSCHRIFTEN.find(([nr, muster]) => nr <= anzahl && !muster.test(ueberschrift.felder[nr - 1]?.text ?? ""));
  if (verschoben) throw fehler(`Das Feld ${verschoben[0]} heißt „${sauber(ueberschrift.felder[verschoben[0] - 1]?.text ?? "")}“. Nach der Beschreibung steht dort etwas anderes.`);
  const schief = rest.find((z) => z.felder.length !== anzahl);
  if (schief) throw fehler(`Zeile ${schief.zeile} hat ${schief.felder.length} Felder statt ${anzahl}.`);
  if (rest.length === 0) throw fehler("Der Stapel enthält keine Buchungen.");

  const zahl = (nr: number, name: string, min: string, max: string): number => {
    const wert = kopf.feld(nr);
    if (!/^\d+$/.test(wert) || Number(wert) < wissen.wert(min) || Number(wert) > wissen.wert(max)) throw fehler(`Kopfzeile, Feld ${nr}: ${name} „${sauber(wert)}“ ist ungültig.`);
    return Number(wert);
  };
  const tag = (nr: number, name: string): Tag => {
    const t = alsTag(kopf.feld(nr));
    if (t === null) throw fehler(`Kopfzeile, Feld ${nr}: ${name} „${sauber(kopf.feld(nr))}“ ist kein Tag.`);
    return t;
  };
  const beginn = tag(13, "Beginn des Wirtschaftsjahres");
  const jahr = Number(beginn.slice(0, 4));
  // § 28 Abs. 1 und 2 UStG. Dasselbe Konto rechnet in diesem Jahr mit zwei Sätzen, die Zuordnung kennt nur einen.
  if (jahr === wissen.wert("regelJahr2020")) throw fehler("Das Jahr 2020 geht nicht. Von Juli bis Dezember galten andere Umsatzsteuersätze, und Automatikkonten haben im selben Jahr mit beiden gerechnet.");
  const [von, bis] = [tag(15, "Beginn des Stapels"), tag(16, "Ende des Stapels")];
  if (von > bis || von < beginn || bis > `${jahr}-12-31`) throw fehler(`Der Zeitraum des Stapels passt nicht zum Wirtschaftsjahr ${jahr}. Es muss am 31. Dezember enden. Buchungen haben dort nur Tag und Monat, das Jahr wäre geraten.`);
  if (!["", "1", "2"].includes(kopf.feld(19))) throw fehler(`Kopfzeile, Feld 19: Den Buchungstyp „${sauber(kopf.feld(19))}“ gibt es nicht.`);
  if (!["", "0"].includes(kopf.feld(20))) throw fehler("Der Stapel gilt nur für einen Zweck, z. B. nur für die Steuerbilanz oder nur für die Handelsbilanz (Kopfzeile, Feld 20). Zusammen mit anderen Stapeln ergäbe das falsche Summen. Das wird nicht unterstützt.");
  if (!["", "EUR"].includes(kopf.feld(22))) throw fehler(`Der Stapel ist in ${sauber(kopf.feld(22))} geführt. Unterstützt wird nur Euro.`);
  return {
    datei, jahr, beginn, von, bis, beraternummer: zahl(11, "Beraternummer", "beraterMin", "beraterMax"), mandantennummer: zahl(12, "Mandantennummer", "mandantMin", "mandantMax"), sachkontenlaenge: zahl(14, "Länge der Sachkonten", "laengeMin", "laengeMax"),
    bezeichnung: sauber(kopf.feld(17)), abschluss: kopf.feld(19) === "2", formatversion: kopf.version,
    zeilen: rest.map(({ zeile, felder }) => ({ zeile, feld: (nr) => sauber(felder[nr - 1]?.text ?? "") })),
  };
}

function leseNamen(datei: string, zeilen: Rohzeile[], namen: Map<string, string>): void {
  const [, ueberschrift, ...rest] = zeilen;
  if (!/^Konto/i.test(ueberschrift?.felder[0]?.text ?? "") || !/beschriftung/i.test(ueberschrift?.felder[1]?.text ?? "")) throw new SteuernFehler(`„${datei}“: Die Überschriften passen nicht zu Kontenbeschriftungen.`);
  for (const { zeile, felder } of rest) {
    const [konto, name, sprache] = felder.map((f) => sauber(f.text));
    if (!konto || !/^\d{1,9}$/.test(konto)) throw new SteuernFehler(`„${datei}“, Zeile ${zeile}: „${konto ?? ""}“ ist keine Kontonummer.`);
    if (name && (sprache ?? "").startsWith("en") === false) namen.set(String(Number(konto)), name);
  }
}

/** Umsatz, S oder H, Währung, Konten, Schlüssel, Tag, Beleg, Text und Umkehr. Merkmale wie die Festschreibung ändern sich von Export zu Export. */
const gleicheZeile = (z: Stapelzeile): string => JSON.stringify([1, 2, 3, 7, 8, 9, 10, 11, 14, 118].map((nr) => ([7, 8, 10].includes(nr) ? z.feld(nr).replace(/^0+/, "") : z.feld(nr))));

/** Zählt je Datei: Zwei gleiche Zeilen in derselben Datei sind zwei Buchungen, erst die in einer anderen Datei ist verdächtig. */
function findeDoppelte(stapel: readonly Kanzleistapel[]): DoppelteZeile[] {
  const bisher = new Map<string, { datei: string; zeile: number }[]>();
  return stapel.flatMap((s) => {
    const hier = new Map<string, { datei: string; zeile: number }[]>();
    const doppelt = s.zeilen.flatMap((z): DoppelteZeile[] => {
      const k = gleicheZeile(z);
      const liste = hier.get(k) ?? [];
      hier.set(k, [...liste, { datei: s.datei, zeile: z.zeile }]);
      const wie = bisher.get(k)?.[liste.length];
      return wie ? [{ datei: s.datei, zeile: z.zeile, wieDatei: wie.datei, wieZeile: wie.zeile, datum: z.feld(10), betrag: `${z.feld(1)} ${z.feld(2)}`, konto: z.feld(7), gegenkonto: z.feld(8), beleg: z.feld(11), text: z.feld(14) }] : [];
    });
    for (const [k, liste] of hier) if (liste.length > (bisher.get(k)?.length ?? 0)) bisher.set(k, liste);
    return doppelt;
  });
}

/** Alle Dateien zusammen. Sie müssen zu demselben Mandanten und demselben Jahr gehören. */
export function leseKanzleidateien(dateien: readonly DatevDatei[]): Kanzleidateien {
  const stapel: Kanzleistapel[] = [];
  const namen = new Map<string, string>();
  dateien.forEach((d, i) => {
    const gleich = dateien.slice(0, i).find((x) => x.text === d.text);
    if (gleich) throw new SteuernFehler(`„${d.name}“ und „${gleich.name}“ haben denselben Inhalt. Jede Buchung würde doppelt zählen.`);
    const zeilen = zerlege(d);
    const kopf = leseKopf(d.name, zeilen[0]);
    if (kopf.kategorie === "21") stapel.push(leseStapel(d.name, zeilen, kopf));
    else if (kopf.kategorie === "20") leseNamen(d.name, zeilen, namen);
    else throw new SteuernFehler(`„${d.name}“ enthält ${KATEGORIEN[kopf.kategorie] ?? `die Kategorie ${sauber(kopf.kategorie) || "(leer)"}`}. Lesen geht nur für Buchungsstapel (Kategorie 21) und Kontenbeschriftungen (Kategorie 20).`);
  });
  const [erster] = stapel;
  if (!erster) throw new SteuernFehler("Es ist kein Buchungsstapel dabei. Kontenbeschriftungen allein enthalten keine Buchungen.");
  for (const s of stapel) {
    if (s.jahr !== erster.jahr) throw new SteuernFehler(`„${s.datei}“ gehört zu ${s.jahr}, „${erster.datei}“ zu ${erster.jahr}. Bitte jedes Jahr einzeln.`);
    if (s.beginn !== erster.beginn) throw new SteuernFehler(`In „${s.datei}“ und „${erster.datei}“ beginnt das Wirtschaftsjahr an verschiedenen Tagen.`);
    if (s.beraternummer !== erster.beraternummer || s.mandantennummer !== erster.mandantennummer) throw new SteuernFehler(`„${s.datei}“ und „${erster.datei}“ gehören zu verschiedenen Mandanten (${s.beraternummer}/${s.mandantennummer} und ${erster.beraternummer}/${erster.mandantennummer}).`);
    if (s.sachkontenlaenge !== erster.sachkontenlaenge) throw new SteuernFehler(`„${s.datei}“ und „${erster.datei}“ haben verschieden lange Kontonummern.`);
  }
  const ueberschneidungen = stapel.flatMap((s, i) => {
    const vorher = stapel.slice(0, i).find((x) => x.abschluss === s.abschluss && x.von <= s.bis && s.von <= x.bis);
    return vorher ? [`„${s.datei}“ und „${vorher.datei}“ überschneiden sich im Zeitraum. Frag die Kanzlei, ob Buchungen in beiden stehen. Sie zählen hier dann doppelt.`] : [];
  });
  return { stapel, namen, ueberschneidungen, doppelt: findeDoppelte(stapel) };
}
