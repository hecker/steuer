import type { Block } from './modell.ts'
import { packe, xml } from './ooxml.ts'

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
/** Nutzbare Breite in Twips: A4 abzüglich 2,5 cm links und 2 cm rechts */
const BREITE = 11906 - 1417 - 1134

interface Absatz {
  stil?: string
  rechts?: boolean
  fett?: boolean
  mitNaechstem?: boolean
}

const lauf = (text: string, fett = false) => `<w:r>${fett ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`

const absatz = (text: string, { stil, rechts, fett, mitNaechstem }: Absatz = {}) =>
  `<w:p><w:pPr>${stil ? `<w:pStyle w:val="${stil}"/>` : ''}${mitNaechstem ? '<w:keepNext/>' : ''}${rechts ? '<w:jc w:val="right"/>' : ''}</w:pPr>${text ? lauf(text, fett) : ''}</w:p>`

interface Tabelle {
  name: string
  /** Anteile in Prozent */
  breiten: number[]
  zeilen: string[][]
  rechts?: number[]
  kopf?: string[]
  /** Letzte Zeile als Ergebnis hervorheben, alle Zeilen auf einer Seite halten */
  ergebnis?: boolean
  linien?: boolean
}

function tabelle({ name, breiten, zeilen, rechts = [], kopf, ergebnis, linien = true }: Tabelle): string {
  const summe = breiten.reduce((a, b) => a + b, 0)
  const twips = breiten.map((b) => Math.round((b / summe) * BREITE))
  const zeile = (zellen: string[], art?: 'kopf' | 'ergebnis', mitNaechstem = false) =>
    `<w:tr><w:trPr><w:cantSplit/>${art === 'kopf' ? '<w:tblHeader/>' : ''}</w:trPr>${zellen
      .map(
        (text, i) =>
          `<w:tc><w:tcPr><w:tcW w:w="${twips[i]}" w:type="dxa"/>${
            art ? `<w:tcBorders><w:${art === 'kopf' ? 'bottom' : 'top'} w:val="single" w:sz="8" w:space="0" w:color="1B1B1F"/></w:tcBorders>` : ''
          }</w:tcPr>${absatz(text, { stil: 'Tabelle', rechts: rechts.includes(i), fett: !!art, mitNaechstem })}</w:tc>`,
      )
      .join('')}</w:tr>`
  return `<w:tbl><w:tblPr><w:tblW w:w="${BREITE}" w:type="dxa"/>${
    linien ? '<w:tblBorders><w:bottom w:val="single" w:sz="4" w:space="0" w:color="C8C8CE"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="C8C8CE"/></w:tblBorders>' : ''
  }<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="113" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0${kopf ? '4A' : '48'}0" w:firstRow="${kopf ? 1 : 0}" w:lastRow="${ergebnis ? 1 : 0}" w:firstColumn="1" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/><w:tblCaption w:val="${xml(name)}"/></w:tblPr><w:tblGrid>${twips
    .map((b) => `<w:gridCol w:w="${b}"/>`)
    .join('')}</w:tblGrid>${kopf ? zeile(kopf, 'kopf', true) : ''}${zeilen.map((z, i) => zeile(z, ergebnis && i === zeilen.length - 1 ? 'ergebnis' : undefined, ergebnis && i < zeilen.length - 1)).join('')}</w:tbl>${absatz('', { stil: 'Abstand' })}`
}

function block(b: Block): string {
  switch (b.art) {
    case 'anschrift':
      return b.zeilen.map((z) => absatz(z, { stil: 'Anschrift' })).join('') + absatz('', { stil: 'Anschrift' }) + absatz('', { stil: 'Anschrift' })
    case 'titel':
      return absatz(b.text, { stil: 'Heading1' })
    case 'abschnitt':
      return absatz(b.text, { stil: 'Heading2' })
    case 'absatz':
      return absatz(b.text, { stil: b.klein ? 'Klein' : undefined })
    case 'felder':
      return tabelle({ name: 'Angaben', breiten: [36, 64], zeilen: b.zeilen, linien: false })
    case 'summen':
      return tabelle({ name: 'Summen', breiten: [72, 28], zeilen: b.zeilen, rechts: [1], ergebnis: true })
    case 'tabelle':
      return tabelle(b)
    case 'unterschrift':
      return absatz(b.ortDatum, { stil: 'Unterschrift', mitNaechstem: true }) + absatz(`Unterschrift ${b.name}`, { stil: 'Linie' })
  }
}

const schrift = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>'
const stil = (id: string, name: string, absatz: string, zeichen = '', basis = 'Normal') =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${basis}"/><w:qFormat/><w:pPr>${absatz}</w:pPr><w:rPr>${zeichen}</w:rPr></w:style>`

const STILE = `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${schrift}<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="de-DE" w:eastAsia="de-DE" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[
  stil('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="240" w:after="200" w:line="240" w:lineRule="auto"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="34"/><w:szCs w:val="34"/>'),
  stil('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/>', '<w:b/><w:sz w:val="23"/><w:szCs w:val="23"/>'),
  stil('Anschrift', 'Anschrift', '<w:spacing w:after="0"/>'),
  stil('Tabelle', 'Tabelle', '<w:spacing w:before="50" w:after="50" w:line="252" w:lineRule="auto"/>', '<w:sz w:val="20"/><w:szCs w:val="20"/>'),
  stil('Abstand', 'Abstand', '<w:spacing w:after="60" w:line="160" w:lineRule="exact"/>', '<w:sz w:val="8"/>'),
  stil('Klein', 'Klein', '<w:spacing w:after="60"/>', '<w:color w:val="55555E"/><w:sz w:val="18"/><w:szCs w:val="18"/>'),
  stil('Unterschrift', 'Unterschriftsort', '<w:keepNext/><w:spacing w:before="320" w:after="840"/>'),
  stil('Linie', 'Unterschriftszeile', '<w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="1B1B1F"/></w:pBdr><w:ind w:right="4200"/>', '<w:sz w:val="18"/><w:szCs w:val="18"/>'),
].join('')}</w:styles>`

const feld = (name: string) => `<w:fldSimple w:instr=" ${name} "><w:r><w:t>1</w:t></w:r></w:fldSimple>`
const FUSS = `<w:ftr ${NS}><w:p><w:pPr><w:pStyle w:val="Klein"/><w:jc w:val="center"/></w:pPr>${lauf('Seite ')}${feld('PAGE')}${lauf(' von ')}${feld('NUMPAGES')}</w:p></w:ftr>`

export function word(titel: string, bloecke: Block[]): Uint8Array {
  const dokument = `<w:document ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${bloecke
    .map(block)
    .join('')}<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1417" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`
  const typ = (art: string) => `application/vnd.openxmlformats-officedocument.wordprocessingml.${art}+xml`
  return packe(titel, { pfad: 'word/document.xml', typ: typ('document.main'), inhalt: dokument }, [
    { pfad: 'word/styles.xml', typ: typ('styles'), inhalt: STILE },
    // Kompatibilität 15, sonst öffnet Word die Datei im Kompatibilitätsmodus.
    {
      pfad: 'word/settings.xml',
      typ: typ('settings'),
      inhalt: `<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="de-DE"/></w:settings>`,
    },
    // Dritter Eintrag, deshalb rId3
    { pfad: 'word/footer1.xml', typ: typ('footer'), inhalt: FUSS },
  ])
}
