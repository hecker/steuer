/** Nimmt Belege in eine nummerierte Ablage auf und verbindet sie mit Buchungen und Kontoumsätzen. Nur `nimmAuf` schreibt, und nur in die Ablage. */
import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, futimesSync, lstatSync, mkdirSync, openSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import {
  type Ablagebeleg, type Ablageplan, BELEGE_NICHT_UNTERSTUETZT, BELEGLISTE_DATEI, BELEGLISTE_FORMAT, type Belegdatei, type Belegliste, SteuernFehler, type Tag, type Verknuepfung,
  belegkennung, leseBelegliste, leseBuchhaltung, planeAblage, verknuepfe,
} from "@steuern/rechenkern";
import { type Inhalt, Lesefehler, MAX_BYTES, NUR_ORDNER, belegsuche, durchsuche, eingabepfad, enthaelt, genannteBelege, istBelegdatei, liesBytes, liesText, oeffneOrdner } from "@steuern/umgebung";
import { gleicheDateienAb } from "./konto/dateien.ts";
import { saeubere } from "./konto/text.ts";

const SPERRE = `${BELEGLISTE_DATEI}.neu`;
const LEER: Belegliste = { format: BELEGLISTE_FORMAT, belege: [] };

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");
const istCode = (fehler: unknown, code: string): boolean => fehler instanceof Error && (fehler as NodeJS.ErrnoException).code === code;
/** Der Name verrät nicht jeden Kontoauszug, der Anfang der Datei schon. */
const istKontoauszug = (bytes: Buffer): boolean => /camt\.05[234]\./.test(bytes.subarray(0, 2000).toString("latin1"));

/** null, wenn sich die Datei nicht lesen lässt */
function liesMitDatum(ordner: string, pfad: string): { bytes: Buffer; geaendert: Date } | null {
  try {
    return liesBytes(ordner, pfad, MAX_BYTES);
  } catch (fehler) {
    if (fehler instanceof Lesefehler) return null;
    throw fehler;
  }
}

const lies = (ordner: string, pfad: string): Buffer | null => liesMitDatum(ordner, pfad)?.bytes ?? null;

const ganzGelesen = ({ vollstaendig, gesperrt, links }: Inhalt): boolean => vollstaendig && gesperrt.length + links === 0;
function ordnerhinweise({ vollstaendig, gesperrt, links, versteckt }: Inhalt): string[] {
  return [
    ...(vollstaendig ? [] : ["Der Ordner ist zu groß oder zu tief. Ein Teil der Dateien wurde nicht angesehen."]),
    ...(gesperrt.length > 0 ? [`Diese Unterordner lassen sich nicht öffnen: ${gesperrt.map((p) => saeubere(p, 300)).join(", ")}.`] : []),
    ...(links > 0 ? [links === 1 ? "1 symbolischer Link wurde übergangen." : `${links} symbolische Links wurden übergangen.`] : []),
    ...(versteckt.length > 0 ? [`Versteckt und deshalb übergangen: ${versteckt.map((p) => saeubere(p, 300)).join(", ")}.`] : []),
  ];
}

export interface Ablageergebnis extends Ablageplan {
  art: "ablage";
  eingang: string;
  ablage: string;
  /** false: nur angesehen, nichts geschrieben */
  aufgenommen: boolean;
  /** Belege in der Ablage, nach dem Aufnehmen */
  anzahl: number;
  uebergangen: { pfad: string; grund: string }[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

function oeffne(pfad: string, was: string): string {
  try {
    return oeffneOrdner(pfad);
  } catch {
    throw new SteuernFehler(`${was} „${pfad}“ lässt sich nicht öffnen. Gibt es den Ordner?`);
  }
}

/** Was schon in der Ablage liegt, muss zur Belegliste passen. Sonst wird nichts aufgenommen. */
function pruefeAblage(ablage: string, liste: Belegliste): string[] {
  const fehler: string[] = [];
  for (const b of liste.belege) {
    const bytes = lies(ablage, b.datei);
    if (bytes === null) fehler.push(`„${b.datei}“ steht in der Belegliste, fehlt aber in der Ablage oder lässt sich nicht lesen. Hol die Datei aus einer Sicherung zurück.`);
    else if (sha256(bytes) !== b.sha256) fehler.push(`„${b.datei}“ wurde nach dem Aufnehmen verändert. Hol die Datei aus einer Sicherung zurück.`);
  }
  if (fehler.length > 0) throw new SteuernFehler(fehler);
  const bekannt = new Set(liste.belege.map((b) => b.datei));
  return durchsuche(ablage).dateien.map((p) => p.normalize("NFC")).filter((p) => /^Beleg\d{4,}_/.test(p) && !bekannt.has(p));
}

function liesListe(ablage: string): string | null {
  const pfad = join(ablage, BELEGLISTE_DATEI);
  if (!existsSync(pfad)) return null;
  try {
    return liesText(ablage, BELEGLISTE_DATEI).text;
  } catch (fehler) {
    if (fehler instanceof Lesefehler) throw new SteuernFehler(`„${pfad}“: ${fehler.message}`);
    throw fehler;
  }
}

/** Schreibt eine neue Datei, überschreibt nie. Liegt dort schon derselbe Inhalt, ist ein früherer Lauf abgebrochen. */
function kopiere(ablage: string, { datei, sha256: soll }: Ablagebeleg, { bytes, geaendert }: { bytes: Buffer; geaendert: Date }): void {
  const ziel = join(ablage, datei);
  const gescheitert = (): SteuernFehler => new SteuernFehler(`„${datei}“ lässt sich nicht in die Ablage schreiben. Ist der Speicher voll oder der Ordner gesperrt?`);
  let griff: number | null = null;
  try {
    griff = openSync(ziel, "wx");
  } catch (fehler) {
    if (!istCode(fehler, "EEXIST")) throw gescheitert();
  }
  if (griff !== null) {
    let fertig = false;
    try {
      writeFileSync(griff, bytes);
      futimesSync(griff, geaendert, geaendert); // Das Dateidatum des Originals bleibt
      fsyncSync(griff);
      fertig = true;
    } catch {
      throw gescheitert();
    } finally {
      closeSync(griff);
      if (!fertig) unlinkSync(ziel); // nur die eigene, halb geschriebene Kopie
    }
  }
  const da = lies(ablage, datei);
  if (da === null || sha256(da) !== soll) throw new SteuernFehler(`„${datei}“ liegt schon in der Ablage, hat aber einen anderen Inhalt. Nichts wurde überschrieben.`);
}

function schreibe(quelle: string, ablage: string, vorher: string | null, liste: Belegliste, plan: Ablageplan): void {
  const sperre = join(ablage, SPERRE);
  let griff: number;
  try {
    griff = openSync(sperre, "wx");
  } catch (fehler) {
    if (!istCode(fehler, "EEXIST")) throw new SteuernFehler(`In „${ablage}“ lässt sich nicht schreiben.`);
    throw new SteuernFehler(`„${SPERRE}“ liegt schon in der Ablage. Entweder nimmt gerade ein anderer Lauf Belege auf, oder einer wurde abgebrochen. Läuft keiner mehr, lösche diese eine Datei und starte neu.`);
  }
  let fertig = false;
  try {
    if (liesListe(ablage) !== vorher) throw new SteuernFehler("Die Belegliste hat sich gerade geändert. Bitte noch einmal starten.");
    for (const { quelle: pfad, ...beleg } of plan.neu) {
      const original = liesMitDatum(quelle, pfad);
      if (original === null || sha256(original.bytes) !== beleg.sha256) throw new SteuernFehler(`„${pfad}“ hat sich während des Aufnehmens geändert. Bitte noch einmal starten.`);
      kopiere(ablage, beleg, original);
    }
    const belege = [...liste.belege, ...plan.neu.map(({ nummer, datei, original, sha256, aufgenommenAm }) => ({ nummer, datei, original, sha256, aufgenommenAm }))];
    writeFileSync(griff, `${JSON.stringify({ format: BELEGLISTE_FORMAT, belege }, null, 2)}\n`);
    fsyncSync(griff);
    closeSync(griff);
    renameSync(sperre, join(ablage, BELEGLISTE_DATEI));
    fertig = true;
  } finally {
    if (!fertig) {
      try {
        closeSync(griff);
      } catch {
        // schon geschlossen
      }
      unlinkSync(sperre);
    }
  }
}

export function nimmAuf(eingang: string, nach: string, { aufnehmen, heute }: { aufnehmen: boolean; heute: Tag }): Ablageergebnis {
  if (process.env[NUR_ORDNER] !== undefined) throw new SteuernFehler("„ablage“ gibt es hier nicht, der Befehl schreibt Dateien. Der Mensch führt ihn im Terminal aus.");
  const quelle = oeffne(eingabepfad(eingang), "Der Eingang");
  const ziel = eingabepfad(nach);
  const neu = lstatSync(ziel, { throwIfNoEntry: false }) === undefined;
  const ablage = neu ? join(oeffne(dirname(ziel), "Der Ordner über der Ablage"), basename(ziel)) : oeffne(ziel, "Die Ablage");
  const programm = resolve(import.meta.dirname, "../../..");
  if (aufnehmen && enthaelt(programm, neu ? dirname(ablage) : ablage)) throw new SteuernFehler("Die Ablage läge im Ordner des Programms. Echte Belege gehören in einen eigenen Ordner, z. B. ~/Steuerunterlagen/2026/belege.");
  if (!neu && enthaelt(ablage, quelle)) throw new SteuernFehler("Der Eingang ist die Ablage selbst oder liegt darin. Leg neue Belege in einen eigenen Ordner, z. B. „eingang“.");

  const vorher = neu ? null : liesListe(ablage);
  const liste = vorher === null ? LEER : leseBelegliste(vorher);
  const fremd = neu ? [] : pruefeAblage(ablage, liste);

  const fund = durchsuche(quelle);
  const hinweise = ordnerhinweise(fund);
  const innen = relative(quelle, ablage).split(sep).join("/");
  const uebergangen: Ablageergebnis["uebergangen"] = [];
  const belege: { pfad: string; sha256: string }[] = [];
  for (const pfad of fund.dateien.filter((p) => !p.startsWith(`${innen}/`))) {
    if (!istBelegdatei(basename(pfad))) {
      uebergangen.push({ pfad, grund: "sieht nach Name oder Endung nicht nach einem einzelnen Beleg aus" });
      continue;
    }
    const bytes = lies(quelle, pfad);
    if (bytes === null) uebergangen.push({ pfad, grund: `nicht lesbar oder größer als ${MAX_BYTES / 1_000_000} MB` });
    else if (bytes.length === 0) uebergangen.push({ pfad, grund: "leer" });
    else if (istKontoauszug(bytes)) uebergangen.push({ pfad, grund: "Kontoauszug, gehört zu „konto“" });
    else belege.push({ pfad, sha256: sha256(bytes) });
  }

  const plan = planeAblage(liste, belege, heute);
  const geplant = new Map(plan.neu.map((b) => [b.datei, b.sha256]));
  const stoert = fremd.filter((p) => {
    const bytes = lies(ablage, p);
    return bytes === null || geplant.get(p) !== sha256(bytes);
  });
  if (stoert.length > 0) throw new SteuernFehler(`In der Ablage liegen Dateien mit Belegnummer, die nicht in „${BELEGLISTE_DATEI}“ stehen: ${stoert.join(", ")}. Vielleicht wurde ein Lauf abgebrochen, oder die Liste ist alt. Prüf die Dateien und verschieb sie aus der Ablage, oder hol die richtige Liste aus einer Sicherung zurück.`);

  if (fremd.length > 0) hinweise.push(`${fremd.length === 1 ? "Eine Datei lag" : `${fremd.length} Dateien lagen`} schon mit der richtigen Nummer in der Ablage, standen aber nicht in der Belegliste, z. B. nach einem abgebrochenen Lauf. Als Tag der Aufnahme gilt heute. Hast du eine ältere Belegliste, hol lieber sie zurück.`);

  if (aufnehmen && plan.neu.length > 0) {
    try {
      if (neu) mkdirSync(ablage);
    } catch (fehler) {
      // Ein zweiter Lauf war schneller. Ob er noch schreibt oder fertig ist, sieht „schreibe“ an Sperre und Liste.
      if (!istCode(fehler, "EEXIST")) throw new SteuernFehler(`Der Ordner „${ablage}“ lässt sich nicht anlegen.`);
    }
    schreibe(quelle, ablage, vorher, liste, plan);
  }
  return {
    art: "ablage", eingang: quelle, ablage, aufgenommen: aufnehmen, ...plan,
    anzahl: liste.belege.length + (aufnehmen ? plan.neu.length : 0),
    uebergangen, hinweise, nichtUnterstuetzt: BELEGE_NICHT_UNTERSTUETZT,
  };
}

export interface Belegverbindung extends Verknuepfung {
  art: "belege";
  datei: string;
  /** false bei Holding und Anteilstausch: Dort gibt es keine Buchungen, nur genannte Belege. */
  istBuchungsdatei: boolean;
  anzahlGenannt: number;
  anzahlAuszuege: number;
  /** In einer Buchung genannt, aber nicht gefunden. `vielleicht`: So heißt ein Beleg mit diesem alten Namen in der Ablage. */
  /** buchung null: Die Datei ist keine Buchungsdatei. */
  nichtGefunden: { buchung: string | null; beleg: string; vielleicht: string[] }[];
  /** Der Name passt auf mehrere Dateien mit verschiedenem Inhalt. Dann wird nichts verbunden. */
  mehrdeutig: { buchung: string | null; beleg: string; pfade: string[] }[];
  /** Ein Beleg, mehrere Buchungen. Auch wenn sie ihn unter verschiedenen Namen nennen */
  mehrfach: { beleg: string; buchungen: string[] }[];
  ablageVeraendert: string[];
  ablageFehlt: string[];
  /** false: Ein Teil des Ordners wurde nicht gelesen, siehe Hinweise. Dann kann mehr fehlen, als hier steht. */
  allesGelesen: boolean;
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

/** null: kein lesbares JSON oder ohne Format. Dann steht höchstens ein Beleg zu viel in der Liste, nie einer zu wenig. */
function formatVon(text: string): string | null {
  try {
    const daten: unknown = JSON.parse(text);
    const format = typeof daten === "object" && daten !== null ? (daten as Record<string, unknown>)["format"] : null;
    return typeof format === "string" ? format : null;
  } catch {
    return null;
  }
}
const einheitlich = (name: string): string => name.trim().normalize("NFC").replaceAll("\\", "/").toLowerCase();
/** Nur diese Dateien haben ein Feld „beleg“, das einen Beleg wirklich zuordnet. Eine Liste aus einem Abruf nennt Belege auch, gebucht sind sie damit nicht. */
const NENNT_BELEGE = /^steuern-(buchungen|holding|anteilstausch)\//;
const ordnerVon = (pfad: string): string => pfad.slice(0, pfad.lastIndexOf("/") + 1);

export function verbinde(datei: string, inhalt: string, auszuege: readonly string[], angaben: string | undefined): Belegverbindung {
  const format = formatVon(inhalt) ?? "";
  // Holding und Anteilstausch nennen Belege ohne einzelne Buchung. Dann geht es nur um: genannt, gefunden, übrig.
  const istBuchungsdatei = !/^steuern-(holding|anteilstausch)\//.test(format);
  if (!istBuchungsdatei && auszuege.length > 0) throw new SteuernFehler("--auszug geht nur mit einer Buchungsdatei.");
  const buchungen = istBuchungsdatei ? leseBuchhaltung(inhalt).buchhaltung.buchungen : [];
  const genannt: { id: string | null; beleg: string | null }[] = istBuchungsdatei ? [...buchungen] : [...new Set(genannteBelege(inhalt))].map((beleg) => ({ id: null, beleg }));
  const konto = auszuege.length > 0 ? gleicheDateienAb(inhalt, auszuege, angaben) : null;
  const frei = process.env[NUR_ORDNER];
  const voll = (pfad: string): string => (frei === undefined ? eingabepfad(pfad) : join(frei, pfad));
  const ordner = oeffneOrdner(dirname(voll(datei)));
  const fund = durchsuche(ordner);
  const suche = belegsuche(ordner, fund);
  const hinweise = ordnerhinweise(fund);
  let allesGelesen = ganzGelesen(fund);

  const inhalte = new Map<string, string | null>();
  const abdruck = (pfad: string): string | null => {
    const da = inhalte.get(pfad);
    if (da !== undefined) return da;
    const bytes = lies(ordner, pfad);
    const s = bytes && sha256(bytes);
    inhalte.set(pfad, s);
    return s;
  };

  // 1. Nummern aus jeder Ablage im Ordner
  const listen = fund.dateien.filter((p) => basename(p) === BELEGLISTE_DATEI).map((p) => ({ dort: ordnerVon(p), liste: leseBelegliste(liesListe(join(ordner, ordnerVon(p))) ?? "") }));
  const registriert = listen.flatMap(({ dort, liste }) => liste.belege.map((b) => ({ ...b, pfad: dort + b.datei, kennung: (listen.length > 1 ? dort : "") + belegkennung(b.nummer) })));
  const nummer = new Map<string, string>();
  const ablageVeraendert: string[] = [];
  const ablageFehlt: string[] = [];
  const vorhanden = new Map(fund.dateien.map((p) => [p.normalize("NFC"), p]));
  for (const b of registriert) {
    const pfad = vorhanden.get(b.pfad.normalize("NFC"));
    const s = pfad === undefined ? null : abdruck(pfad);
    if (s === null) ablageFehlt.push(b.pfad);
    else if (s !== b.sha256) ablageVeraendert.push(b.pfad);
    else if (!nummer.has(s)) nummer.set(s, b.kennung);
  }

  // 2. Dateien mit gleichem Inhalt sind ein Beleg
  const istAuszug = new Set(auszuege.map((a) => realpathSync(voll(a))));
  const erster = new Map<string, string>();
  const kennung = (pfad: string): string => {
    const s = abdruck(pfad);
    return (s !== null && (nummer.get(s) ?? erster.get(s))) || pfad;
  };
  const gruppen = new Map<string, string[]>();
  const nimm = (pfad: string): string => {
    const s = abdruck(pfad);
    if (s !== null && !erster.has(s)) erster.set(s, pfad);
    const k = kennung(pfad);
    const liste = gruppen.get(k) ?? [];
    if (!liste.includes(pfad)) gruppen.set(k, [...liste, pfad]);
    return k;
  };
  for (const pfad of fund.dateien.filter((p) => istBelegdatei(basename(p)) && !istAuszug.has(join(ordner, p)))) {
    const bytes = /\.xml$/i.test(pfad) ? lies(ordner, pfad) : null;
    if (bytes && istKontoauszug(bytes)) continue;
    if (abdruck(pfad) === null) {
      hinweise.push(`„${saeubere(pfad, 300)}“ lässt sich nicht lesen oder ist zu groß. Ob es den Beleg doppelt gibt, ist nicht geprüft.`);
      allesGelesen = false;
    }
    nimm(pfad);
  }

  // 3. Was die Buchungen nennen
  const jeBuchung = new Map<string, string[]>();
  const nichtGefunden: Belegverbindung["nichtGefunden"] = [];
  const mehrdeutig: Belegverbindung["mehrdeutig"] = [];
  const anderswo = new Set<string>();
  for (const { id, beleg } of genannt) {
    if (beleg === null) continue;
    const teile = beleg.split(/[,;]/).map((t) => t.trim()).filter((t) => t !== "");
    // Ein Dateiname darf selbst ein Komma enthalten.
    const ganz = suche(beleg, "").pfade.some((p) => einheitlich(p).endsWith(einheitlich(beleg)));
    const einzeln = !ganz && teile.length > 1 && teile.some((t) => suche(t, "").pfade.length > 0) ? teile : [beleg];
    for (const name of einzeln) {
      const { pfade, stand } = suche(name, "");
      const kennungen = [...new Set(pfade.map(nimm))];
      if (kennungen.length > 1) mehrdeutig.push({ buchung: id, beleg: name, pfade: [...pfade] });
      else if (kennungen[0] !== undefined && id === null) anderswo.add(kennungen[0]);
      else if (kennungen[0] !== undefined && id !== null) jeBuchung.set(id, [...new Set([...(jeBuchung.get(id) ?? []), kennungen[0]])]);
      else if (stand !== "nur-text") {
        const alt = basename(einheitlich(name));
        nichtGefunden.push({ buchung: id, beleg: name, vielleicht: registriert.filter((b) => einheitlich(b.original) === alt).map((b) => b.datei) });
      }
    }
  }

  // 4. Belege, die andere Dateien nennen, z. B. die Buchungen des Vorjahres oder der Holding
  for (const pfad of fund.dateien.filter((p) => p.toLowerCase().endsWith(".json") && p !== basename(datei))) {
    try {
      const { text } = liesText(ordner, pfad);
      if (!NENNT_BELEGE.test(formatVon(text) ?? "")) continue;
      for (const b of genannteBelege(text)) for (const p of suche(b, ordnerVon(pfad)).pfade) anderswo.add(kennung(p));
    } catch (fehler) {
      if (!(fehler instanceof Lesefehler)) throw fehler;
      hinweise.push(`„${saeubere(pfad, 300)}“ lässt sich nicht lesen. Ob die Datei Belege nennt, ist nicht geprüft.`);
      allesGelesen = false;
    }
  }

  const verkauft = buchungen.filter((b) => b.art === "anlage" && b.abgang?.art === "verkauf").map((b) => b.id);
  if (verkauft.length > 0) hinweise.push(`Verkaufte Anlagegüter brauchen zwei Belege, für Kauf und Verkauf. Ob beide da sind, prüft das Programm nicht: ${verkauft.join(", ")}.`);
  const belege = [...gruppen].map(([k, pfade]): Belegdatei => ({ kennung: k, pfade, andereDatei: anderswo.has(k) }));
  if (!istBuchungsdatei) hinweise.push("Das ist keine Buchungsdatei. Geprüft ist nur, ob genannte Belege da sind und welche niemand nennt. Wo ein Beleg fehlt, aber nicht genannt ist, sieht das Programm nicht.");
  else if (konto === null) hinweise.push("Ohne Kontoauszug sind nur Buchungen und Belege verbunden. Mit --auszug kommen die Umsätze auf dem Konto dazu.");
  if (konto !== null) {
    hinweise.push(...konto.hinweise);
    if (konto.ergebnis !== "alles-erklaert") hinweise.push("Der Kontoabgleich ist noch nicht fertig. Vorschläge bestätigst du wie bei „konto“ in den Kontoangaben.");
  }
  const verknuepft = verknuepfe(buchungen, belege, jeBuchung, konto);
  return {
    art: "belege", datei: basename(datei), istBuchungsdatei, anzahlGenannt: genannt.filter((g) => g.beleg !== null).length, anzahlAuszuege: auszuege.length,
    ...verknuepft,
    nichtGefunden, mehrdeutig, mehrfach: verknuepft.belege.filter((b) => b.buchungen.length > 1).map((b) => ({ beleg: b.kennung, buchungen: b.buchungen })), ablageVeraendert, ablageFehlt, allesGelesen, hinweise, nichtUnterstuetzt: BELEGE_NICHT_UNTERSTUETZT,
  };
}
