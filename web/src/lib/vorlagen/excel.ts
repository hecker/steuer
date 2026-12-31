import type { Blatt, Stil, Zelle } from './modell.ts'
import { packe, xml } from './ooxml.ts'

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'

const spaltennummer = (adresse: string) => [...adresse.replace(/\d+/g, '')].reduce((n, b) => n * 26 + b.charCodeAt(0) - 64, 0)
const zeilennummer = (adresse: string) => Number(adresse.replace(/\D+/g, ''))

/** Sammelt gleiche Einträge und gibt ihre Nummer zurück. */
function sammlung(...anfang: string[]) {
  const liste = [...anfang]
  return {
    liste,
    nummer(eintrag: string) {
      const i = liste.indexOf(eintrag)
      return i < 0 ? liste.push(eintrag) - 1 : i
    },
  }
}

function stile() {
  const schriftart = (s: Stil) =>
    `<font>${s.fett ? '<b/>' : ''}<sz val="${s.groesse ?? 10}"/><color rgb="FF${s.grau ? '55555E' : '1B1B1F'}"/><name val="Arial"/><family val="2"/></font>`
  const rahmen = (linie?: Stil['linie']) =>
    `<border><left/><right/><top/><bottom${linie ? ` style="${linie === 'dick' ? 'medium' : 'thin'}"><color rgb="FF${linie === 'dick' ? '1B1B1F' : 'C8C8CE'}"/></bottom>` : '/>'}<diagonal/></border>`
  const schriften = sammlung(schriftart({}))
  const linien = sammlung(rahmen())
  const formate = sammlung()
  const xf = (s: Stil) => {
    const format = s.format ? 164 + formate.nummer(s.format) : 0
    return `<xf numFmtId="${format}" fontId="${schriften.nummer(schriftart(s))}" fillId="0" borderId="${linien.nummer(rahmen(s.linie))}" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${s.rechts ? 'right' : 'left'}" vertical="top"${s.umbruch ? ' wrapText="1"' : ''}${s.einzug ? ' indent="1"' : ''}${s.passend ? ' shrinkToFit="1"' : ''}/></xf>`
  }
  const zellen = sammlung(xf({}))
  return {
    nummer: (s: Stil = {}) => zellen.nummer(xf(s)),
    xml: () =>
      `<styleSheet ${NS}><numFmts count="${formate.liste.length}">${formate.liste.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join('')}</numFmts><fonts count="${schriften.liste.length}">${schriften.liste.join('')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="${linien.liste.length}">${linien.liste.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${zellen.liste.length}">${zellen.liste.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><font><b/><color rgb="FFB3261E"/></font></dxf></dxfs></styleSheet>`,
  }
}

function zelle(adresse: string, { wert, formel, stil }: Zelle, nummer: (s?: Stil) => number): string {
  const s = ` s="${nummer(stil)}"`
  if (formel !== undefined) {
    const text = typeof wert === 'string'
    return `<c r="${adresse}"${s}${text ? ' t="str"' : ''}><f>${xml(formel)}</f><v>${text ? xml(wert) : wert}</v></c>`
  }
  if (wert === undefined) return `<c r="${adresse}"${s}/>`
  if (typeof wert === 'number') return `<c r="${adresse}"${s}><v>${wert}</v></c>`
  return `<c r="${adresse}"${s} t="inlineStr"><is><t>${xml(wert)}</t></is></c>`
}

export function excel(titel: string, blatt: Blatt): Uint8Array {
  const { nummer, xml: stilXml } = stile()
  const { spalte, zeile, seiten, kopfzeile } = blatt.druck
  const zeilen = Map.groupBy(Object.entries(blatt.zellen), ([adresse]) => zeilennummer(adresse))
  const daten = [...zeilen]
    .sort(([a], [b]) => a - b)
    .map(([nr, zellen]) => {
      const hoehe = blatt.hoehen?.[nr]
      const inhalt = zellen.sort(([a], [b]) => spaltennummer(a) - spaltennummer(b)).map(([a, z]) => zelle(a, z, nummer))
      return `<row r="${nr}"${hoehe ? ` ht="${hoehe}" customHeight="1"` : ''}>${inhalt.join('')}</row>`
    })
  const { verbunden = [], pruefungen = [], warnung } = blatt
  const inhalt = `<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols>${blatt.spalten
    .map((b, i) => `<col min="${i + 1}" max="${i + 1}" width="${b}" customWidth="1"/>`)
    .join('')}</cols><sheetData>${daten.join('')}</sheetData>${
    verbunden.length ? `<mergeCells count="${verbunden.length}">${verbunden.map((v) => `<mergeCell ref="${v}"/>`).join('')}</mergeCells>` : ''
  }${
    warnung ? `<conditionalFormatting sqref="${warnung.bereich}"><cfRule type="expression" dxfId="0" priority="1"><formula>${xml(warnung.formel)}</formula></cfRule></conditionalFormatting>` : ''
  }${
    pruefungen.length
      ? `<dataValidations count="${pruefungen.length}">${pruefungen
          .map((p) => `<dataValidation type="custom" allowBlank="1" showErrorMessage="1" errorTitle="Bitte prüfen" error="${xml(p.fehler)}" sqref="${p.bereich}"><formula1>${xml(p.formel)}</formula1></dataValidation>`)
          .join('')}</dataValidations>`
      : ''
  }<pageMargins left="0.8" right="0.6" top="0.7" bottom="0.7" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="${seiten}"/><headerFooter><oddFooter>&amp;C&amp;8Seite &amp;P von &amp;N</oddFooter></headerFooter></worksheet>`

  const bereiche = [
    `<definedName name="_xlnm.Print_Area" localSheetId="0">${blatt.name}!$A$1:$${spalte}$${zeile}</definedName>`,
    ...(kopfzeile ? [`<definedName name="_xlnm.Print_Titles" localSheetId="0">${blatt.name}!$${kopfzeile}:$${kopfzeile}</definedName>`] : []),
  ]
  const mappe = `<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${blatt.name}" sheetId="1" r:id="rId1"/></sheets><definedNames>${bereiche.join('')}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`
  const typ = (art: string) => `application/vnd.openxmlformats-officedocument.spreadsheetml.${art}+xml`
  return packe(titel, { pfad: 'xl/workbook.xml', typ: typ('sheet.main'), inhalt: mappe }, [
    { pfad: 'xl/worksheets/sheet1.xml', typ: typ('worksheet'), inhalt },
    { pfad: 'xl/styles.xml', typ: typ('styles'), inhalt: stilXml() },
  ])
}
