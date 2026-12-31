import { strToU8, zipSync } from 'fflate'

const ZEICHEN: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
export const xml = (text: string) => text.replace(/[&<>"]/g, (z) => ZEICHEN[z]!)

const KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

interface Teil {
  pfad: string
  typ: string
  inhalt: string
}

const beziehungen = (liste: [typ: string, ziel: string][]) =>
  `${KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${liste
    .map(([typ, ziel], i) => `<Relationship Id="rId${i + 1}" Type="${typ}" Target="${ziel}"/>`)
    .join('')}</Relationships>`

/**
 * Packt eine Word- oder Excel-Datei. Die Metadaten enthalten nur Titel und Sprache, kein Name, kein Datum, kein Pfad.
 * Jede Datei im Archiv trägt denselben Zeitpunkt, damit gleiche Vorlagen bytegleiche Dateien ergeben.
 */
export function packe(titel: string, haupt: Teil, weitere: Teil[]): Uint8Array {
  const kern = `${KOPF}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(titel)}</dc:title><dc:language>de-DE</dc:language></cp:coreProperties>`
  const ordner = haupt.pfad.split('/')[0]
  const teile = [haupt, ...weitere]
  const dateien: Record<string, string> = {
    '[Content_Types].xml': `${KOPF}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[
      ...teile,
      { pfad: 'docProps/core.xml', typ: 'application/vnd.openxmlformats-package.core-properties+xml' },
    ]
      .map((t) => `<Override PartName="/${t.pfad}" ContentType="${t.typ}"/>`)
      .join('')}</Types>`,
    '_rels/.rels': beziehungen([
      [`${REL}/officeDocument`, haupt.pfad],
      ['http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'],
    ]),
    [`${ordner}/_rels/${haupt.pfad.split('/')[1]}.rels`]: beziehungen(
      weitere.map((t) => {
        const name = t.pfad.slice(ordner!.length + 1)
        return [`${REL}/${name.startsWith('worksheets/') ? 'worksheet' : name.replace(/\d*\.xml$/, '')}`, name]
      }),
    ),
    'docProps/core.xml': kern,
    ...Object.fromEntries(teile.map((t) => [t.pfad, KOPF + t.inhalt])),
  }
  // Lokale Zeit, weil das Zip-Format keine Zeitzone kennt. Überall entsteht so derselbe Eintrag.
  const mtime = new Date(2026, 11, 31)
  return zipSync(Object.fromEntries(Object.entries(dateien).map(([pfad, text]) => [pfad, [strToU8(text), { mtime }]])), { level: 9 })
}
