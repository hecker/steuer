import { dateien, hinweis, nutzung, quellenVon } from './index.ts'
import { STAND, type Angabe, type Block, type Vorlage, type Zeile } from './modell.ts'
import { quellen } from './quellen.ts'

/** Zeichen, die in Markdown eine Tabelle oder Formatierung öffnen würden */
const roh = (text: string) => text.replace(/[|*_<>]/g, '\\$&')

const tabelle = (kopf: string[], zeilen: string[][], rechts: number[]) =>
  [kopf, kopf.map((_, i) => (rechts.includes(i) ? '---:' : '---')), ...zeilen.map((z) => z.map(roh))].map((z) => `| ${z.join(' | ')} |`).join('\n')

const paare = (kopf: [string, string], zeilen: Zeile[], rechts: number[] = []) => tabelle(kopf, zeilen, rechts)

function block(b: Block): string {
  switch (b.art) {
    // Zwei Leerzeichen am Ende erzwingen in Markdown den Zeilenumbruch.
    case 'anschrift':
      return b.zeilen.map(roh).join('  \n')
    case 'titel':
      return `### ${b.text}`
    case 'abschnitt':
      return `#### ${b.text}`
    case 'absatz':
      return roh(b.text)
    case 'felder':
      return paare(['Angabe', 'Wert'], b.zeilen)
    case 'summen':
      return paare(['Summe', 'Betrag'], b.zeilen, [1])
    case 'tabelle': {
      const gekuerzt = b.zeilen.length > AUSZUG
      return tabelle(b.kopf, gekuerzt ? b.zeilen.slice(0, 7) : b.zeilen, b.rechts) + (gekuerzt ? `\n\nAuszug, 7 von ${b.zeilen.length} Zeilen.` : '')
    }
    case 'unterschrift':
      return `${roh(b.ortDatum)}\n\nUnterschrift: ____________________  \n${roh(b.name)}`
  }
}

/** Längere Tabellen zeigen Seite und Markdown nur als Auszug. */
export const AUSZUG = 20

const angaben = (liste: Angabe[]) =>
  liste
    .map(({ name, text, stellen }) => {
      const stelle = stellen.map(([t, id]) => `[${t}](${quellen[id].url})`).join(', ')
      return `- **${name}:** ${text}${stelle ? ` (${stelle})` : ''}`
    })
    .join('\n')

/** Alles in einer Datei, damit ein KI-Agent nur sie lesen muss. */
export function markdown(v: Vorlage, seite: string): string {
  const [jahr, monat, tag] = STAND.split('-')
  const teile = [
    `# Vorlage: ${v.name}`,
    `${v.kurz}\n\n${v.nichtFuer}`,
    `- Rechtsstand: ${tag}.${monat}.${jahr}\n- Seite mit Erklärung: ${new URL(`/vorlagen/${v.slug}`, seite).href}\n${dateien(v)
      .filter((d) => d.format !== 'md')
      .map((d) => `- ${d.text}: ${new URL(d.pfad, seite).href}`)
      .join('\n')}`,
    '## So füllst du sie aus',
    '- Ersetze alles in eckigen Klammern.\n- Was mit „freiwillig“ oder „nur“ beginnt, löschst du, wenn du es nicht brauchst oder es nicht zutrifft.\n- Fehlt eine Pflichtangabe, frag nach. Erfinde nichts.\n- Beträge aus der Buchhaltung oder einer Tabelle übernehmen, nicht im Kopf rechnen.',
    '## Vorlage',
    ...v.leer.map(block),
    '## Pflicht',
    angaben(v.pflicht),
    '## Freiwillig',
    angaben(v.freiwillig),
    ...(v.eRechnung ? ['## E-Rechnung', angaben(v.eRechnung)] : []),
    '## Häufige Fehler',
    angaben(v.fehler),
    '## Ausgefülltes Beispiel',
    'Alle Namen, Nummern und Beträge sind erfunden.',
    ...v.beispiel.map(block),
    '## Quellen',
    quellenVon(v)
      .map(({ text, url }) => `- [${text}](${url})`)
      .join('\n'),
    '## Nutzung',
    `${nutzung}\n\n${hinweis}`,
  ]
  return `${teile.join('\n\n')}\n`
}
