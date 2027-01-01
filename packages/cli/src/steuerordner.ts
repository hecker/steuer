/** Prüft den Ordner rund um eine Datei und hält abgegebene Stände fest. Liest nur, schreibt und ändert nichts. */
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { type Aenderung, type Buchungspruefung, FORMAT, PRUEFUNG_NICHT_UNTERSTUETZT, SteuernFehler, type Tag, istTag, leseBuchhaltung, pruefeBuchungen, tagAlsText, tageZwischen, vergleicheStaende } from "@steuern/rechenkern";
import { Lesefehler, MAX_BYTES, NUR_ORDNER, belegsuche, durchsuche, eingabepfad, genannteBelege, istBelegdatei, liesBytes, liesText, oeffneOrdner } from "@steuern/umgebung";

const STAND_FORMAT = "steuern-stand/1";

interface Fingerabdruck { pfad: string; sha256: string }

export interface Stand {
  format: typeof STAND_FORMAT;
  /** Was abgegeben wurde, z. B. "Umsatzsteuer 2026-Q3" */
  fuer: string;
  abgegebenAm: Tag;
  festgehaltenAm: Tag;
  datei: string;
  programm: string;
  /** Voller Text der Datei */
  inhalt: string;
  sha256: string;
  belege: Fingerabdruck[];
  /** Über alle Felder davor */
  pruefsumme: string;
}

interface Genannt { buchung: string | null; beleg: string }

export interface Standvergleich {
  datei: string;
  fuer: string;
  abgegebenAm: Tag;
  pruefsumme: string;
  /** false: Inhalt und Prüfsumme passen nicht zusammen. Dann wird nichts verglichen. */
  unversehrt: boolean;
  aenderungen: Aenderung[];
  belegeGeaendert: string[];
  belegeFehlen: string[];
}

export interface Ordnerpruefung {
  art: "ordner";
  datei: string;
  /** null, wenn es keine Buchungsdatei ist. Dann werden nur Belege und Stände geprüft. */
  anzahlBuchungen: number | null;
  ohneBeleg: string[];
  nichtGefunden: Genannt[];
  /** Die Angabe ist kein Dateiname, z. B. „Kassenbon“ */
  nurText: Genannt[];
  mehrfachGenutzt: { beleg: string; buchungen: string[] }[];
  gleicherInhalt: string[][];
  nichtZugeordnet: string[];
  buchungen: Buchungspruefung | null;
  staende: Standvergleich[];
  hinweise: string[];
  nichtUnterstuetzt: readonly string[];
}

const sha256 = (inhalt: string | Buffer): string => createHash("sha256").update(inhalt).digest("hex");

const summe = ({ format, fuer, abgegebenAm, festgehaltenAm, datei, programm, inhalt, sha256, belege }: Omit<Stand, "pruefsumme">): string =>
  createHash("sha256").update(JSON.stringify([format, fuer, abgegebenAm, festgehaltenAm, datei, programm, inhalt, sha256, belege.map((b) => [b.pfad, b.sha256])])).digest("hex");

/** Ordner, in dem die Datei liegt. Beim MCP-Server immer unter dem freigegebenen Ordner. */
function ordnerZu(datei: string): string {
  const frei = process.env[NUR_ORDNER];
  return oeffneOrdner(dirname(frei === undefined ? eingabepfad(datei) : join(frei, datei)));
}

/** null, wenn sich die Datei nicht lesen lässt */
function abdruck(ordner: string, pfad: string): string | null {
  try {
    return sha256(liesBytes(ordner, pfad, MAX_BYTES).bytes);
  } catch (fehler) {
    if (fehler instanceof Lesefehler) return null;
    throw fehler;
  }
}

function alsObjekt(text: string, name: string): Record<string, unknown> {
  let daten: unknown;
  try {
    daten = JSON.parse(text);
  } catch {
    throw new SteuernFehler(`„${name}“ ist keine gültige JSON-Datei.`);
  }
  if (typeof daten !== "object" || daten === null || Array.isArray(daten)) throw new SteuernFehler(`„${name}“ muss ein JSON-Objekt enthalten.`);
  return daten as Record<string, unknown>;
}

function pruefeFormat(daten: Record<string, unknown>, name: string): string {
  const { format } = daten;
  if (typeof format !== "string" || !format.startsWith("steuern-") || format.startsWith("steuern-stand/")) throw new SteuernFehler(`„${name}“ ist keine Datei dieses Programms, z. B. eine Buchungsdatei. „format“ ist „${String(format)}“.`);
  return format;
}

export function halteFest(datei: string, inhalt: string, angaben: { fuer: string; am: Tag; heute: Tag; programm: string }): { stand: Stand; hinweise: string[] } {
  const { fuer, am, heute, programm } = angaben;
  const name = basename(datei);
  pruefeFormat(alsObjekt(inhalt, name), name);
  if (!istTag(am)) throw new SteuernFehler("--am muss ein gültiges Datum der Form JJJJ-MM-TT sein.");
  if (am > heute) throw new SteuernFehler(`Der ${tagAlsText(am)} liegt in der Zukunft. Halte den Stand erst fest, wenn du wirklich abgegeben hast.`);
  const ordner = ordnerZu(datei);
  const suche = belegsuche(ordner, durchsuche(ordner));
  const genannt = [...new Set(genannteBelege(inhalt))].map((b) => suche(b, ""));
  const hinweise: string[] = [];
  const belege: Fingerabdruck[] = [];
  for (const pfad of [...new Set(genannt.flatMap((f) => f.pfade))].sort()) {
    const s = abdruck(ordner, pfad);
    if (s === null) hinweise.push(`Der Beleg „${pfad}“ lässt sich nicht lesen und hat keine Prüfsumme.`);
    else belege.push({ pfad, sha256: s });
  }
  const fehlend = genannt.filter((f) => f.stand !== "gefunden").length;
  if (fehlend > 0) hinweise.push(`Ohne Prüfsumme, weil nicht als Datei in diesem Ordner gefunden: ${fehlend} der genannten Belege. Welche, zeigt „ordner“.`);
  if (am < heute) hinweise.push(`Festgehalten ${tageZwischen(am, heute)} Tage nach der Abgabe. Der Stand zeigt die Datei von heute. Nur wenn du sie seitdem nicht geändert hast, ist es der abgegebene Stand.`);
  const ohne = { format: STAND_FORMAT, fuer, abgegebenAm: am, festgehaltenAm: heute, datei: name, programm, inhalt, sha256: sha256(inhalt), belege } as const;
  return { stand: { ...ohne, pruefsumme: summe(ohne) }, hinweise };
}

function leseStand(name: string, text: string): Stand {
  const d = alsObjekt(text, name);
  if (d["format"] !== STAND_FORMAT) throw new SteuernFehler(`„${name}“ ist kein festgehaltener Stand. Erwartet wird "format": "${STAND_FORMAT}".`);
  const texte = ["fuer", "abgegebenAm", "festgehaltenAm", "datei", "programm", "inhalt", "sha256", "pruefsumme"].every((f) => typeof d[f] === "string");
  const belege = Array.isArray(d["belege"]) && d["belege"].every((b: unknown) => typeof b === "object" && b !== null && typeof (b as Fingerabdruck).pfad === "string" && typeof (b as Fingerabdruck).sha256 === "string");
  if (!texte || !belege || !istTag(String(d["abgegebenAm"]))) throw new SteuernFehler(`„${name}“ ist unvollständig. Nimm die Datei, wie „festhalten“ sie geschrieben hat.`);
  return d as unknown as Stand;
}

function vergleiche(name: string, stand: Stand, jetzt: { inhalt: string; daten: Record<string, unknown>; ordner: string }): Standvergleich {
  const { fuer, abgegebenAm, pruefsumme } = stand;
  const kopf = { datei: name, fuer, abgegebenAm, pruefsumme };
  if (stand.sha256 !== sha256(stand.inhalt) || pruefsumme !== summe(stand)) return { ...kopf, unversehrt: false, aenderungen: [], belegeGeaendert: [], belegeFehlen: [] };
  const damals = alsObjekt(stand.inhalt, name);
  if (damals["format"] !== jetzt.daten["format"] || damals["jahr"] !== jetzt.daten["jahr"]) throw new SteuernFehler(`Der Stand „${name}“ gehört zu einer anderen Datei („${stand.datei}“): Format oder Jahr sind verschieden.`);
  const abdruecke = stand.belege.map((b) => ({ ...b, heute: abdruck(jetzt.ordner, b.pfad) }));
  return {
    ...kopf, unversehrt: true,
    aenderungen: stand.inhalt === jetzt.inhalt ? [] : vergleicheStaende(damals, jetzt.daten),
    belegeGeaendert: abdruecke.filter((b) => b.heute !== null && b.heute !== b.sha256).map((b) => b.pfad),
    belegeFehlen: abdruecke.filter((b) => b.heute === null).map((b) => b.pfad),
  };
}

const mehrere = <T>(karte: Map<string, T[]>): [string, T[]][] => [...karte].filter(([, liste]) => liste.length > 1);
function sammle<T>(karte: Map<string, T[]>, schluessel: string, wert: T): void {
  karte.set(schluessel, [...(karte.get(schluessel) ?? []), wert]);
}

export function pruefeOrdner(datei: string, inhalt: string, staende: readonly { name: string; text: string }[]): Ordnerpruefung {
  const name = basename(datei);
  const daten = alsObjekt(inhalt, name);
  const buchhaltung = pruefeFormat(daten, name) === FORMAT ? leseBuchhaltung(inhalt).buchhaltung : null;
  const ordner = ordnerZu(datei);
  const fund = durchsuche(ordner);
  const suche = belegsuche(ordner, fund);
  const hinweise: string[] = [];

  const ohneBeleg = (buchhaltung?.buchungen ?? []).filter((b) => b.beleg === null && (b.art === "einnahme" || b.art === "ausgabe" || b.art === "anlage")).map((b) => b.id);
  const genannt: Genannt[] = buchhaltung ? buchhaltung.buchungen.flatMap((b) => (b.beleg === null ? [] : [{ buchung: b.id, beleg: b.beleg }])) : [...new Set(genannteBelege(inhalt))].map((beleg) => ({ buchung: null, beleg }));
  const nichtGefunden: Genannt[] = [];
  const nurText: Genannt[] = [];
  const genutzt = new Map<string, string[]>();
  for (const g of genannt) {
    const { stand, pfade } = suche(g.beleg, "");
    if (stand === "nicht-gefunden" || stand === "unbekannt") nichtGefunden.push(g);
    if (stand === "nur-text") nurText.push(g);
    for (const p of pfade) sammle(genutzt, p, g.buchung ?? g.beleg);
  }

  // Auch andere Dateien im Ordner nennen Belege, z. B. für die Anlage N. Ihre Belege sind nicht übrig.
  const anderswo = new Set<string>();
  for (const pfad of fund.dateien.filter((p) => p.toLowerCase().endsWith(".json") && p !== name)) {
    try {
      const nahe = pfad.slice(0, pfad.lastIndexOf("/") + 1);
      for (const b of genannteBelege(liesText(ordner, pfad).text)) for (const p of suche(b, nahe).pfade) anderswo.add(p);
    } catch (fehler) {
      if (!(fehler instanceof Lesefehler)) throw fehler;
    }
  }

  const belegdateien = fund.dateien.filter((p) => istBelegdatei(basename(p)));
  const nachInhalt = new Map<string, string[]>();
  for (const pfad of belegdateien) {
    const s = abdruck(ordner, pfad);
    if (s === null) hinweise.push(`„${pfad}“ lässt sich nicht lesen oder ist zu groß und wurde nicht verglichen.`);
    else sammle(nachInhalt, s, pfad);
  }

  if (!fund.vollstaendig) hinweise.push("Der Ordner ist zu groß oder zu tief. Ein Teil der Dateien wurde nicht angesehen, „nicht gefunden“ kann also falsch sein.");
  if (fund.gesperrt.length > 0) hinweise.push(`Diese Unterordner lassen sich nicht öffnen: ${fund.gesperrt.join(", ")}.`);
  if (fund.links > 0) hinweise.push(`${fund.links} symbolische Links wurden übergangen.`);
  if (!buchhaltung) hinweise.push("Das ist keine Buchungsdatei. Geprüft sind nur Belege und festgehaltene Stände, nicht der Inhalt.");
  if (staende.length === 0) hinweise.push("Ohne --stand sieht das Programm nicht, ob sich nach der Abgabe etwas geändert hat. Einen Stand schreibt der Befehl „festhalten“.");

  const verglichen = staende.map((s) => vergleiche(s.name, leseStand(s.name, s.text), { inhalt, daten, ordner }));
  if (verglichen.some((v) => v.aenderungen.length + v.belegeGeaendert.length > 0)) hinweise.push("Nach der Abgabe hat sich etwas geändert. Rechne die Meldung neu und vergleiche sie mit der abgegebenen. War sie falsch, muss sie berichtigt werden.");

  return {
    art: "ordner", datei: name, anzahlBuchungen: buchhaltung?.buchungen.length ?? null,
    ohneBeleg, nichtGefunden, nurText,
    mehrfachGenutzt: mehrere(genutzt).map(([beleg, buchungen]) => ({ beleg, buchungen })),
    gleicherInhalt: mehrere(nachInhalt).map(([, pfade]) => pfade),
    nichtZugeordnet: belegdateien.filter((p) => !genutzt.has(p) && !anderswo.has(p)),
    buchungen: buchhaltung && pruefeBuchungen(buchhaltung.buchungen),
    staende: verglichen, hinweise,
    nichtUnterstuetzt: PRUEFUNG_NICHT_UNTERSTUETZT,
  };
}
