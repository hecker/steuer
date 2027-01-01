import { readFileSync } from 'node:fs'
import PDFDocument from 'pdfkit'
import { NAME } from '../../adresse.ts'
import type { Block } from './modell.ts'

const MM = 72 / 25.4
const RAND = { links: 25 * MM, rechts: 20 * MM, oben: 20 * MM, unten: 22 * MM }
const TEXT = '#1b1b1f'
const LEISE = '#55555e'
const LINIE = '#c8c8ce'

const schrift = (staerke: number) => readFileSync(`node_modules/@fontsource/geist-sans/files/geist-sans-latin-${staerke}-normal.woff`)

/** Ausgefülltes Beispiel als PDF mit Struktur für Vorleseprogramme (PDF/UA). */
export async function pdf(titel: string, bloecke: Block[]): Promise<Uint8Array> {
  const fest = new Date(Date.UTC(2026, 11, 31))
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: RAND.oben, right: RAND.rechts, bottom: 0, left: RAND.links },
    lang: 'de-DE',
    displayTitle: true,
    tagged: true,
    pdfVersion: '1.7',
    subset: 'PDF/UA',
    autoFirstPage: false,
    bufferPages: true,
    info: { Title: titel, Creator: NAME, Producer: NAME, CreationDate: fest, ModDate: fest },
    // Die Typen kennen PDF/UA noch nicht.
  } as unknown as PDFKit.PDFDocumentOptions)
  const stuecke: Buffer[] = []
  doc.on('data', (s: Buffer) => stuecke.push(s))
  const fertig = new Promise<void>((ja, nein) => doc.on('end', ja).on('error', nein))

  doc.registerFont('normal', schrift(400))
  doc.registerFont('fett', schrift(600))
  doc.addPage()
  const breite = doc.page.width - RAND.links - RAND.rechts
  const unten = doc.page.height - RAND.unten
  const wurzel = doc.struct('Document')
  doc.addStructure(wurzel)
  let y = RAND.oben

  const platz = (hoehe: number) => {
    if (y + hoehe <= unten) return
    doc.addPage()
    y = RAND.oben
  }
  const schreibe = (text: string, x: number, b: number, groesse: number, art: 'normal' | 'fett', farbe: string, align: 'left' | 'right' = 'left') =>
    doc.font(art).fontSize(groesse).fillColor(farbe).text(text, x, y, { width: b, align, lineGap: 2 })
  const hoehe = (text: string, b: number, groesse: number, art: 'normal' | 'fett') => doc.font(art).fontSize(groesse).heightOfString(text || ' ', { width: b, lineGap: 2 })
  const zeichnung = (malen: () => void) => {
    doc.markContent('Artifact', { type: 'Layout' })
    malen()
    doc.endMarkedContent()
  }
  const strich = (x1: number, x2: number, farbe: string, dicke: number) =>
    zeichnung(() => doc.moveTo(x1, y).lineTo(x2, y).lineWidth(dicke).strokeColor(farbe).stroke())

  const absatz = (tag: string, text: string, { groesse = 10, art = 'normal', farbe = TEXT, danach = 9, davor = 0 }: { groesse?: number; art?: 'normal' | 'fett'; farbe?: string; danach?: number; davor?: number } = {}) => {
    const h = hoehe(text, breite, groesse, art)
    // Eine Überschrift soll nicht allein unten stehen.
    platz(davor + h + (tag.startsWith('H') ? 60 : 0))
    y += davor
    wurzel.add(doc.struct(tag, {}, () => void schreibe(text, RAND.links, breite, groesse, art, farbe)))
    y += h + danach
  }

  const tabelle = (t: { breiten: number[]; zeilen: string[][]; rechts?: number[]; kopf?: string[]; zeilenkopf?: boolean; ergebnis?: boolean; linien?: boolean }) => {
    const { zeilen, rechts = [], kopf, zeilenkopf, ergebnis, linien = true } = t
    const summe = t.breiten.reduce((a, b) => a + b, 0)
    const spalten = t.breiten.map((b) => (b / summe) * breite)
    const luft = 8
    const tabelle = doc.struct('Table')
    wurzel.add(tabelle)
    const hoeheVon = (z: string[], art: 'normal' | 'fett') => Math.max(...z.map((text, i) => hoehe(text, spalten[i]! - luft, 9.5, art)))
    const zeile = (zellen: string[], ist: 'kopf' | 'ergebnis' | 'normal', echt = true) => {
      const art = ist === 'normal' ? 'normal' : 'fett'
      const h = hoeheVon(zellen, art)
      if (ist === 'ergebnis') strich(RAND.links, RAND.links + breite, TEXT, 1)
      y += linien ? 5 : 2
      // Ein Element ohne Platz im Baum würde das Dokument nie fertig werden lassen.
      const tr = echt ? doc.struct('TR') : undefined
      let x = RAND.links
      zellen.forEach((text, i) => {
        const [links, b] = [x, spalten[i]! - (i === zellen.length - 1 ? 0 : luft)]
        x += spalten[i]!
        const setzen = () => void schreibe(text, links, b, 9.5, art, TEXT, rechts.includes(i) ? 'right' : 'left')
        if (!tr) return zeichnung(setzen)
        const th = ist === 'kopf' || (zeilenkopf && i === 0)
        tr.add(doc.struct(th ? 'TH' : 'TD', (th ? { scope: ist === 'kopf' ? 'Column' : 'Row' } : {}) as PDFKit.Mixins.StructureElementOptions, text ? setzen : []))
      })
      if (tr) tabelle.add(tr)
      y += h + (linien ? 4 : 2)
      if (ist === 'kopf') strich(RAND.links, RAND.links + breite, TEXT, 1)
      else if (linien && ist === 'normal') strich(RAND.links, RAND.links + breite, LINIE, 0.5)
    }
    if (ergebnis) platz(zeilen.reduce((s, z) => s + hoeheVon(z, 'fett') + 10, 0))
    if (kopf) {
      // Der Kopf soll nicht ohne die erste Zeile unten stehen.
      platz(hoeheVon(kopf, 'fett') + (zeilen[0] ? hoeheVon(zeilen[0], 'fett') : 0) + 20)
      zeile(kopf, 'kopf')
    }
    zeilen.forEach((z, i) => {
      const h = hoeheVon(z, 'fett') + 10
      if (y + h > unten) {
        platz(h)
        // Kopf auf jeder Seite wiederholen. Vorleseprogramme kennen ihn schon.
        if (kopf) zeile(kopf, 'kopf', false)
      }
      zeile(z, ergebnis && i === zeilen.length - 1 ? 'ergebnis' : 'normal')
    })
    tabelle.end()
    y += 14
  }

  for (const b of bloecke) {
    switch (b.art) {
      case 'anschrift':
        absatz('P', b.zeilen.join('\n'), { danach: 26 })
        break
      case 'titel':
        absatz('H1', b.text, { groesse: 18, art: 'fett', danach: 12 })
        break
      case 'abschnitt':
        absatz('H2', b.text, { groesse: 11.5, art: 'fett', danach: 5, davor: 4 })
        break
      case 'absatz':
        absatz('P', b.text, b.klein ? { groesse: 9, farbe: LEISE, davor: 6 } : {})
        break
      case 'felder':
        tabelle({ breiten: [36, 64], zeilen: b.zeilen, zeilenkopf: true, linien: false })
        break
      case 'summen':
        tabelle({ breiten: [72, 28], zeilen: b.zeilen, rechts: [1], zeilenkopf: true, ergebnis: true })
        break
      case 'tabelle':
        tabelle(b)
        break
      case 'unterschrift':
        platz(100)
        absatz('P', b.ortDatum, { davor: 14, danach: 42 })
        strich(RAND.links, RAND.links + breite * 0.55, TEXT, 0.75)
        y += 5
        absatz('P', `Unterschrift ${b.name}`, { groesse: 9 })
    }
  }

  const { start, count } = doc.bufferedPageRange()
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i)
    y = doc.page.height - 14 * MM
    const text = `Ausgefülltes Beispiel mit erfundenen Daten. Vorlage von ${NAME}.${count > 1 ? ` Seite ${i + 1} von ${count}` : ''}`
    if (i === start) wurzel.add(doc.struct('P', {}, () => void schreibe(text, RAND.links, breite, 8, 'normal', LEISE)))
    else zeichnung(() => void schreibe(text, RAND.links, breite, 8, 'normal', LEISE))
  }
  wurzel.end()
  doc.end()
  await fertig
  return new Uint8Array(Buffer.concat(stuecke))
}
