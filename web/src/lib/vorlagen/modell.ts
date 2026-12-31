/**
 * Eine Vorlage steht einmal hier im Repo. Daraus entstehen beim Bauen Seite, Vorschau, Word, Excel, Markdown und PDF.
 * Platzhalter stehen in eckigen Klammern. Was damit beginnt wie „[freiwillig: …]“ oder „[nur …: …]“, ist keine Pflicht für jeden.
 */
import type { QuelleId } from './quellen.ts'

export type Zeile = [name: string, wert: string]

export type Block =
  | { art: 'anschrift'; name: 'Absender' | 'Empfänger'; zeilen: string[] }
  | { art: 'titel'; text: string }
  | { art: 'abschnitt'; text: string }
  | { art: 'absatz'; text: string; klein?: boolean }
  | { art: 'felder'; zeilen: Zeile[] }
  | { art: 'tabelle'; name: string; kopf: string[]; zeilen: string[][]; /** Anteile an der Seitenbreite */ breiten: number[]; /** Spalten mit Zahlen */ rechts: number[] }
  /** Die letzte Zeile ist das Ergebnis. */
  | { art: 'summen'; zeilen: Zeile[] }
  | { art: 'unterschrift'; ortDatum: string; name: string }

/** Fundstelle: Text des Verweises und die Quelle dahinter */
export type Stelle = [text: string, quelle: QuelleId]

export interface Angabe {
  name: string
  text: string
  stellen: Stelle[]
}

export interface Vorlage {
  slug: string
  name: string
  suchtitel: string
  beschreibung: string
  /** Zwei, drei Sätze: wofür die Vorlage ist */
  kurz: string
  nichtFuer: string
  leer: Block[]
  beispiel: Block[]
  word: boolean
  excel?: Blatt
  pflicht: Angabe[]
  freiwillig: Angabe[]
  /** Reicht eine Word- oder PDF-Datei noch, oder muss es eine E-Rechnung sein? */
  eRechnung?: Angabe[]
  fehler: Angabe[]
  /** Quellen, die in keiner Fundstelle stehen */
  weitereQuellen?: QuelleId[]
  /** Passende Ratgeber, Dateinamen ohne Endung */
  ratgeber?: string[]
}

export interface Stil {
  fett?: boolean
  groesse?: number
  grau?: boolean
  rechts?: boolean
  umbruch?: boolean
  /** Abstand links, für Text direkt neben einer Zahl */
  einzug?: boolean
  /** Zu langer einzeiliger Text wird kleiner statt abgeschnitten. */
  passend?: boolean
  linie?: 'duenn' | 'dick'
  format?: string
}

export interface Zelle {
  /** Bei einer Formel der gespeicherte Wert, den Programme ohne eigene Rechnung anzeigen */
  wert?: string | number
  formel?: string
  stil?: Stil
}

export interface Blatt {
  name: string
  spalten: number[]
  zellen: Record<string, Zelle>
  hoehen?: Record<number, number>
  verbunden?: string[]
  /** Letzte Spalte und Zeile, die gedruckt werden. Rechts davon stehen Hinweise. `seiten: 0` heißt beliebig viele. */
  druck: { spalte: string; zeile: number; seiten: number; kopfzeile?: number }
  /** Zellen, für die die Formel zutrifft, werden rot und fett. */
  warnung?: { bereich: string; formel: string }
  pruefungen?: { bereich: string; formel: string; fehler: string }[]
}

export const STAND = '2026-12-31'

export const euro = (cent: number): string => {
  const [ganz, rest] = [Math.floor(Math.abs(cent) / 100), Math.abs(cent) % 100]
  return `${cent < 0 ? '−' : ''}${String(ganz).replace(/\B(?=(\d{3})+$)/g, '.')},${String(rest).padStart(2, '0')}\u00a0€`
}
