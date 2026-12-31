import type { Blatt, Stil, Zelle, Zeile } from './modell.ts'

export type Art = 'steuer' | 'kleinunternehmer' | 'eu'

export interface Position {
  text: string
  menge: number
  einheit: string
  /** Cent, netto */
  preis: number
  /** Prozent */
  satz?: 7 | 19
}

/** Auch unvollständig, um die Warnungen zu prüfen */
type Eingabe = Pick<Position, 'text' | 'satz'> & { menge?: number | string; einheit?: string; preis?: number }

export interface Rechnung {
  absender: string[]
  empfaenger: string[]
  felder: Zeile[]
  vermerke: string[]
  zahlung: string
  fuss: string[]
}

const POSITIONEN = 10
const EURO = '#,##0.00\\ [$€-407]'
const UNVOLLSTAENDIG = 'unvollständig'

/** Netto in Cent, oder was in der Zeile fehlt. Dieselbe Reihenfolge wie in der Formel. */
function zeilenbetrag({ menge, preis, satz }: Eingabe, mitSteuer: boolean): number | string {
  if (typeof menge !== 'number') return menge ? 'Menge ist Text' : 'Menge fehlt'
  if (preis === undefined) return 'Preis fehlt'
  if (mitSteuer && !satz) return 'USt prüfen'
  return Math.round(menge * preis)
}

/** Rechnung als Tabelle, die Beträge rechnet sie selbst. `positionen` füllt sie aus, sonst bleibt nur die erste Zeile als Platzhalter. */
export function rechnungsblatt(art: Art, rechnung: Rechnung, positionen: Eingabe[] = []): Blatt {
  const mitSteuer = art === 'steuer'
  const betrag = mitSteuer ? 'G' : 'F'
  const zellen: Record<string, Zelle> = {}
  const verbunden: string[] = []
  const hoehen: Record<number, number> = {}
  let zeile = 1

  const block = (texte: string[]) => {
    for (const wert of texte) {
      zellen[`A${zeile}`] = { wert, stil: { passend: true } }
      verbunden.push(`A${zeile}:${betrag}${zeile++}`)
    }
  }
  const absatz = (wert: string, zeilen: number, stil?: Stil) => {
    zellen[`A${zeile}`] = { wert, stil: { ...stil, umbruch: true } }
    verbunden.push(`A${zeile}:${betrag}${zeile}`)
    hoehen[zeile++] = zeilen * 14
  }

  block(rechnung.absender)
  zeile += 2
  block(rechnung.empfaenger)
  zeile += 2
  zellen[`A${zeile}`] = { wert: 'Rechnung', stil: { fett: true, groesse: 16 } }
  hoehen[zeile] = 24
  zeile += 2
  for (const [name, wert] of rechnung.felder) {
    zellen[`A${zeile}`] = { wert: name }
    zellen[`C${zeile}`] = { wert, stil: { passend: true } }
    verbunden.push(`A${zeile}:B${zeile}`, `C${zeile}:${betrag}${zeile++}`)
  }
  zeile++

  const kopf = ['Pos.', 'Leistung', 'Menge', 'Einheit', mitSteuer ? 'Einzelpreis netto' : 'Einzelpreis', ...(mitSteuer ? ['USt'] : []), mitSteuer ? 'Betrag netto' : 'Betrag']
  const kopfzeile = zeile++
  kopf.forEach((wert, i) => {
    zellen[`${'ABCDEFG'[i]}${kopfzeile}`] = { wert, stil: { fett: true, umbruch: true, linie: 'dick', rechts: i === 2 || i > 3, einzug: i === 3 } }
  })
  hoehen[kopfzeile] = mitSteuer ? 28 : 16

  const anzahl = Math.max(POSITIONEN, positionen.length)
  const [von, bis] = [zeile, zeile + anzahl - 1]
  const summe = { 7: 0, 19: 0, alle: 0 }
  const letzteEingabe = mitSteuer ? 'F' : 'E'
  let luecke = false
  for (let i = 0; i < anzahl; i++, zeile++) {
    const p = positionen[i]
    const netto = p && zeilenbetrag(p, mitSteuer)
    if (typeof netto === 'number') {
      summe.alle += netto
      if (p?.satz) summe[p.satz] += netto
    } else if (netto) luecke = true
    const text = p?.text ?? (i === 0 && !positionen.length ? '[Leistung oder Ware genau bezeichnen]' : undefined)
    zellen[`A${zeile}`] = { formel: `IF(B${zeile}="","",ROW()-ROW(A$${kopfzeile}))`, wert: text ? i + 1 : '', stil: { linie: 'duenn', format: '0' } }
    zellen[`B${zeile}`] = { wert: text, stil: { linie: 'duenn', umbruch: true } }
    zellen[`C${zeile}`] = { wert: p?.menge, stil: { linie: 'duenn', rechts: true } }
    zellen[`D${zeile}`] = { wert: p?.einheit, stil: { linie: 'duenn', umbruch: true, einzug: true } }
    zellen[`E${zeile}`] = { wert: p?.preis === undefined ? undefined : p.preis / 100, stil: { linie: 'duenn', rechts: true, format: EURO } }
    if (mitSteuer) zellen[`F${zeile}`] = { wert: p?.satz && p.satz / 100, stil: { linie: 'duenn', rechts: true, format: '0%' } }
    // Der Platzhalter allein ist noch keine Position. Danach meldet die Zeile alles, was zum Rechnen fehlt.
    const z = zeile
    const satzPruefen = mitSteuer ? `IF(COUNTIF(F${z},0.19)+COUNTIF(F${z},0.07)=0,"USt prüfen",` : ''
    zellen[`${betrag}${z}`] = {
      formel: `IF(AND(COUNTA(C${z}:${letzteEingabe}${z})=0,OR(B${z}="",LEFT(B${z},1)="[")),"",IF(C${z}="","Menge fehlt",IF(NOT(ISNUMBER(C${z})),"Menge ist Text",IF(E${z}="","Preis fehlt",IF(NOT(ISNUMBER(E${z})),"Preis ist Text",${satzPruefen}ROUND(C${z}*E${z},2)${mitSteuer ? ')' : ''})))))`,
      wert: typeof netto === 'number' ? netto / 100 : (netto ?? ''),
      stil: { linie: 'duenn', rechts: true, passend: true, format: EURO },
    }
  }
  // Leere Zeile am Ende: Summiert wird vom Kopf bis hierher, damit jede eingefügte Zeile mitzählt.
  const ende = zeile++
  hoehen[ende] = 6

  const spalte = (s: string) => `${s}${kopfzeile}:${s}${ende}`
  const bereich = spalte(betrag)
  /** Zeilen mit einer Eingabe, aber ohne Betrag. Auch wenn in einer eingefügten Zeile die Formel fehlt. */
  const offen = `SUMPRODUCT((ROW(${bereich})>ROW(${betrag}${kopfzeile}))*NOT(ISNUMBER(${bereich}))*(((${spalte('B')}<>"")*(LEFT(${spalte('B')},1)<>"[")+${[...'CDEF']
    .filter((s) => s <= letzteEingabe)
    .map((s) => `(${spalte(s)}<>"")`)
    .join('+')})>0))`
  const nurVollstaendig = (formel: string, cent: number): Zelle => ({ formel: `IF(${offen}>0,"${UNVOLLSTAENDIG}",${formel})`, wert: luecke ? UNVOLLSTAENDIG : cent / 100 })
  const summenzeile = (name: Zelle, wert: Zelle, letzte = false) => {
    const stil: Stil = letzte ? { fett: true, linie: 'dick' } : {}
    for (const spalte of letzte ? (mitSteuer ? 'DEF' : 'DE') : 'D') zellen[`${spalte}${zeile}`] = { stil }
    zellen[`D${zeile}`] = { ...name, stil }
    verbunden.push(`D${zeile}:${mitSteuer ? 'F' : 'E'}${zeile}`)
    zellen[`${betrag}${zeile++}`] = { ...wert, stil: { ...stil, rechts: true, passend: true, format: EURO } }
  }
  const anfang = zeile
  if (mitSteuer) {
    const betragZu = (anzahl: string, da: boolean, formel: string, cent: number): Zelle => {
      const z = nurVollstaendig(formel, cent)
      return { formel: `IF(${anzahl}>0,${z.formel},"")`, wert: da ? z.wert : '' }
    }
    for (const satz of [7, 19] as const) {
      const [anzahl, netto] = [`COUNTIF(${spalte('F')},${satz / 100})`, `SUMIF(${spalte('F')},${satz / 100},${bereich})`]
      const da = positionen.some((p) => p.satz === satz)
      const zelle = (text: string) => ({ formel: `IF(${anzahl}>0,"${text}","")`, wert: da ? text : '' })
      summenzeile(zelle(`Netto zu ${satz} %`), betragZu(anzahl, da, `ROUND(${netto},2)`, summe[satz]))
      const steuer = Math.round((summe[satz] * satz) / 100)
      summenzeile(zelle(`Umsatzsteuer ${satz} %`), betragZu(anzahl, da, `ROUND(${netto}*${satz / 100},2)`, steuer))
      summe[satz] += steuer
    }
    summenzeile({ wert: 'Gesamtbetrag' }, nurVollstaendig(`SUM(G${anfang}:G${anfang + 3})`, summe[7] + summe[19]), true)
  } else summenzeile({ wert: 'Gesamtbetrag' }, nurVollstaendig(`SUM(${bereich})`, summe.alle), true)
  const gesamt = zeile - 1

  zeile++
  for (const text of rechnung.vermerke) absatz(text, 3)
  absatz(rechnung.zahlung, 2)
  zeile++
  for (const text of rechnung.fuss) absatz(text, 3, { grau: true })

  const hinweis = betrag === 'G' ? 'I' : 'H'
  zellen[`${hinweis}${kopfzeile}`] = { wert: 'Hinweise (werden nicht gedruckt)', stil: { fett: true } }
  zellen[`${hinweis}${von}`] = {
    wert: [
      'Ersetze alles in eckigen Klammern. Was du nicht brauchst, löschst du.',
      mitSteuer
        ? 'Trag Menge, Einzelpreis und Steuersatz (19 % oder 7 %) ein. Beträge, Umsatzsteuer und Summe rechnet die Tabelle.'
        : 'Trag Menge und Einzelpreis ein. Beträge und Summe rechnet die Tabelle.',
      'Eine Pauschale bekommt die Menge 1. Fehlt eine Menge oder ein Preis, steht das rot in der Zeile und statt der Summe „unvollständig“.',
      'Reichen zehn Zeilen nicht, füge neue zwischen den Positionen ein und kopiere die Formeln der Spalten Pos. und Betrag.',
      'Ist ein Text unter der Summe länger als drei Zeilen, zieh seine Zeile höher. Sonst wird er abgeschnitten.',
      'Verschick die Rechnung als PDF, nicht als Excel-Datei.',
    ].join('\n\n'),
    stil: { grau: true, umbruch: true },
  }
  verbunden.push(`${hinweis}${von}:${hinweis}${zeile - 1}`)

  return {
    name: 'Rechnung',
    spalten: [6, 33, 9, 14, 13, ...(mitSteuer ? [7] : []), 14, 3, 52],
    zellen,
    hoehen,
    verbunden,
    druck: { spalte: betrag, zeile: zeile - 1, seiten: 0, kopfzeile },
    warnung: { bereich: `${betrag}${von}:${betrag}${gesamt}`, formel: `AND(ISTEXT(${betrag}${von}),${betrag}${von}<>"")` },
    pruefungen: mitSteuer
      ? [{ bereich: `F${von}:F${bis}`, formel: `OR(ROUND(F${von},4)=0.19,ROUND(F${von},4)=0.07)`, fehler: 'Diese Vorlage kennt nur 19 % und 7 %.' }]
      : [],
  }
}
