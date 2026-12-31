/**
 * Einziger Zugriff auf Dateien des Nutzers. Nur lesen, nur im gewählten Ordner, nie über symbolische Links.
 * Der Browser nennt nie einen Pfad, der geöffnet wird: Er wählt nur aus dem, was `durchsuche` gefunden hat.
 */
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";

const MAX_TIEFE = 6;
const MAX_EINTRAEGE = 20_000;
export const MAX_BYTES = 5_000_000;

export interface Inhalt {
  /** Pfade relativ zum Ordner, immer mit „/“ */
  dateien: string[];
  /** Übergangene symbolische Links */
  links: number;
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

export function durchsuche(wurzel: string): Inhalt {
  const inhalt: Inhalt = { dateien: [], links: 0, vollstaendig: true, gesperrt: [] };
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
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      if (++gesehen > MAX_EINTRAEGE) return { ...inhalt, vollstaendig: false };
      const pfad = ordner.pfad ? `${ordner.pfad}/${e.name}` : e.name;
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

export interface Gelesen {
  text: string;
  geaendert: Date;
}

export function liesText(wurzel: string, relativ: string): Gelesen {
  let datei: number | undefined;
  try {
    const voll = echterPfad(wurzel, relativ);
    datei = openSync(voll, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const stand = fstatSync(datei);
    // Noch einmal nach dem Öffnen: Wurde inzwischen ein Ordner gegen einen Link getauscht, ist es eine andere Datei.
    const jetzt = lstatSync(echterPfad(wurzel, relativ));
    if (!stand.isFile() || jetzt.ino !== stand.ino || jetzt.dev !== stand.dev) throw new Lesefehler("Das ist keine normale Datei.");
    if (stand.size > MAX_BYTES) throw new Lesefehler("Die Datei ist zu groß (über 5 MB).");
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(datei)), geaendert: stand.mtime };
  } catch (fehler) {
    if (fehler instanceof Lesefehler) throw fehler;
    throw new Lesefehler(fehler instanceof TypeError ? "Die Datei ist nicht als UTF-8 gespeichert." : "Die Datei lässt sich nicht lesen.");
  } finally {
    if (datei !== undefined) closeSync(datei);
  }
}
