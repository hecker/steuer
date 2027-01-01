/**
 * Zugriff von App und MCP-Server auf Dateien des Nutzers. Nur lesen, nur im gewählten Ordner, nie über symbolische Links.
 * In der App nennt der Browser nie einen Pfad, der geöffnet wird: Er wählt nur aus dem, was `durchsuche` gefunden hat.
 */
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, parse, relative, sep } from "node:path";

const MAX_TIEFE = 6;
const MAX_EINTRAEGE = 50_000;
/** Eine Buchungsdatei mit 20.000 Buchungen hat etwa 5 MB. */
export const MAX_BYTES = 20_000_000;

export interface Inhalt {
  /** Pfade relativ zum Ordner, immer mit „/“ */
  dateien: string[];
  /** Übergangene symbolische Links */
  links: number;
  /** Übergangene Dateien und Ordner mit Punkt am Anfang, ohne die, die macOS selbst anlegt */
  versteckt: string[];
  /** false: Der Ordner ist zu groß oder zu tief, es fehlt etwas */
  vollstaendig: boolean;
  /** Unterordner, die sich nicht öffnen lassen */
  gesperrt: string[];
}

export class Lesefehler extends Error {}

export function oeffneOrdner(pfad: string): string {
  const wurzel = realpathSync(pfad);
  if (!lstatSync(wurzel).isDirectory()) throw new Lesefehler("Das ist kein Ordner.");
  return wurzel;
}

/**
 * Ist `innen` derselbe Ordner wie `aussen` oder liegt er darin? Verglichen wird der Ordner auf der Platte, nicht sein Name:
 * Mac und Windows öffnen „/users/ich“ und „/Users/ich“ gleich, und manche Ordner sind auch auf einem zweiten Weg erreichbar.
 */
export function enthaelt(aussen: string, innen: string): boolean {
  const kennung = (pfad: string): string | null => {
    try {
      const s = statSync(pfad, { bigint: true });
      return `${s.dev}-${s.ino}`;
    } catch {
      return null;
    }
  };
  const voll = realpathSync.native(innen);
  const gesucht = kennung(voll);
  const teile = relative(parse(voll).root, voll).split(sep).filter((t) => t !== "");
  // Auf dem Mac liegen die Ordner der Nutzer zusätzlich unter „/System/Volumes/Data“.
  const wege = process.platform === "darwin" ? [teile, ["System", "Volumes", "Data", ...teile]] : [teile];
  return gesucht !== null && wege.some((weg) => Array.from({ length: weg.length + 1 }, (_, ab) => join(aussen, ...weg.slice(ab))).some((pfad) => kennung(pfad) === gesucht));
}

export function durchsuche(wurzel: string): Inhalt {
  const inhalt: Inhalt = { dateien: [], links: 0, versteckt: [], vollstaendig: true, gesperrt: [] };
  let gesehen = 0;
  const offen: { pfad: string; tiefe: number }[] = [{ pfad: "", tiefe: 0 }];
  for (let ordner = offen.shift(); ordner; ordner = offen.shift()) {
    let eintraege;
    try {
      eintraege = readdirSync(echterPfad(wurzel, ordner.pfad), { withFileTypes: true });
    } catch {
      inhalt.gesperrt.push(ordner.pfad || ".");
      continue;
    }
    for (const e of eintraege.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const pfad = ordner.pfad ? `${ordner.pfad}/${e.name}` : e.name;
      if (e.name.startsWith(".") && !/^\.(_|DS_Store$|localized$)/.test(e.name)) inhalt.versteckt.push(pfad);
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      if (++gesehen > MAX_EINTRAEGE) return { ...inhalt, vollstaendig: false };
      if (e.isSymbolicLink()) inhalt.links++;
      else if (e.isFile()) inhalt.dateien.push(pfad);
      else if (e.isDirectory()) {
        if (ordner.tiefe < MAX_TIEFE) offen.push({ pfad, tiefe: ordner.tiefe + 1 });
        else inhalt.vollstaendig = false;
      }
    }
  }
  return inhalt;
}

/** Voller Pfad, aber nur wenn auf dem ganzen Weg kein symbolischer Link liegt. */
function echterPfad(wurzel: string, relativ: string): string {
  const teile = relativ === "" ? [] : relativ.split("/");
  if (teile.some((t) => t === "" || t === "." || t === ".." || t.includes("\0") || t.includes(sep))) throw new Lesefehler("Dieser Pfad ist nicht erlaubt.");
  const voll = join(wurzel, ...teile);
  if (realpathSync(voll) !== voll) throw new Lesefehler("Symbolische Links werden nicht geöffnet.");
  return voll;
}

/** Ändert sich, sobald sich die Datei ändert. null, wenn sie sich nicht öffnen lässt. */
export function dateistand(wurzel: string, relativ: string): string | null {
  try {
    const s = lstatSync(echterPfad(wurzel, relativ), { bigint: true });
    return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join("-");
  } catch {
    return null;
  }
}

export function liesBytes(wurzel: string, relativ: string, maxBytes: number): { bytes: Buffer; geaendert: Date } {
  let datei: number | undefined;
  try {
    const voll = echterPfad(wurzel, relativ);
    datei = openSync(voll, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const stand = fstatSync(datei);
    // Noch einmal nach dem Öffnen: Wurde inzwischen ein Ordner gegen einen Link getauscht, ist es eine andere Datei.
    const jetzt = lstatSync(echterPfad(wurzel, relativ));
    if (!stand.isFile() || jetzt.ino !== stand.ino || jetzt.dev !== stand.dev) throw new Lesefehler("Das ist keine normale Datei.");
    if (stand.size > maxBytes) throw new Lesefehler(`Die Datei ist zu groß (über ${maxBytes / 1_000_000} MB).`);
    return { bytes: readFileSync(datei), geaendert: stand.mtime };
  } catch (fehler) {
    if (fehler instanceof Lesefehler) throw fehler;
    throw new Lesefehler("Die Datei lässt sich nicht lesen.");
  } finally {
    if (datei !== undefined) closeSync(datei);
  }
}

export interface Gelesen {
  text: string;
  geaendert: Date;
}

export function liesText(wurzel: string, relativ: string): Gelesen {
  const { bytes, geaendert } = liesBytes(wurzel, relativ, MAX_BYTES);
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), geaendert };
  } catch {
    throw new Lesefehler("Die Datei ist nicht als UTF-8 gespeichert.");
  }
}

/** Namen der Dateien neben dieser Datei, die zum Muster passen. Auch Links: Sie still zu übergehen, würde etwas verstecken. */
export function nachbarnamen(wurzel: string, relativ: string, muster: RegExp): string[] {
  try {
    const teile = relativ.split("/").slice(0, -1);
    return readdirSync(echterPfad(wurzel, teile.join("/")), { withFileTypes: true }).filter((e) => !e.isDirectory() && muster.test(e.name)).map((e) => [...teile, e.name].join("/")).sort();
  } catch (fehler) {
    if (fehler instanceof Lesefehler) throw fehler;
    throw new Lesefehler("Der Ordner lässt sich nicht lesen.");
  }
}
