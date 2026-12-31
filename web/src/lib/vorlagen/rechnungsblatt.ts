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

/** Rechnung als Tabelle, die Beträge rechnet sie selbst. `positionen` füllt sie aus, sonst bleibt nur die erste Zeile als Platzhalter. */
export function rechnungsblatt(art: Art, rechnung: Rechnung, positionen: Position[] = []): Blatt {
  const mitSteuer = art === 'steuer'
  const betrag = mitSteuer ? 'G' : 'F'
  const zellen: Record<string, Zelle> = {}
  const verbunden: string[] = []
  const hoehen: Record<number, number> = {}
  let zeile = 1

  const block = (texte: string[], stil?: Stil) => {
    for (const wert of texte) {
      zellen[`A${zeile}`] = { wert, stil }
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
    zellen[`C${zeile}`] = { wert }
    verbunden.push(`A${zeile}:B${zeile}`, `C${zeile}:${betrag}${zeile++}`)
  }
  zeile++

  const kopf = ['Pos.', 'Leistung', 'Menge', 'Einheit', mitSteuer ? 'Einzelpreis netto' : 'Einzelpreis', ...(mitSteuer ? ['USt'] : []), mitSteuer ? 'Betrag netto' : 'Betrag']
  const kopfzeile = zeile++
  kopf.forEach((wert, i) => {
    zellen[`${'ABCDEFG'[i]}${kopfzeile}`] = { wert, stil: { fett: true, umbruch: true, linie: 'dick', rechts: i === 2 || i > 3, einzug: i === 3 } }
  })
  hoehen[kopfzeile] = mitSteuer ? 28 : 16

  const [von, bis] = [zeile, zeile + POSITIONEN - 1]
  const summe = { 7: 0, 19: 0, alle: 0 }
  for (let i = 0; i < POSITIONEN; i++, zeile++) {
    const p = positionen[i]
    const netto = p && Math.round(p.menge * p.preis)
    if (p && netto !== undefined) {
      summe.alle += netto
      if (p.satz) summe[p.satz] += netto
    }
    const text = p?.text ?? (i === 0 && !positionen.length ? '[Leistung oder Ware genau bezeichnen]' : undefined)
    zellen[`A${zeile}`] = { formel: `IF(B${zeile}="","",ROW()-${kopfzeile})`, wert: text ? i + 1 : '', stil: { linie: 'duenn', format: '0' } }
    zellen[`B${zeile}`] = { wert: text, stil: { linie: 'duenn', umbruch: true } }
    zellen[`C${zeile}`] = { wert: p?.menge, stil: { linie: 'duenn', rechts: true } }
    zellen[`D${zeile}`] = { wert: p?.einheit, stil: { linie: 'duenn', umbruch: true, einzug: true } }
    zellen[`E${zeile}`] = { wert: p && p.preis / 100, stil: { linie: 'duenn', rechts: true, format: EURO } }
    if (mitSteuer) zellen[`F${zeile}`] = { wert: p?.satz && p.satz / 100, stil: { linie: 'duenn', rechts: true, format: '0%' } }
    zellen[`${betrag}${zeile}`] = {
      formel: `IF(AND(ISNUMBER(C${zeile}),ISNUMBER(E${zeile})),ROUND(C${zeile}*E${zeile},2),"")`,
      wert: netto === undefined ? '' : netto / 100,
      stil: { linie: 'duenn', rechts: true, format: EURO },
    }
    hoehen[zeile] = 28
  }

  const bereich = `${betrag}${von}:${betrag}${bis}`
  const summenzeile = (name: Zelle, wert: Zelle, letzte = false) => {
    const stil: Stil = letzte ? { fett: true, linie: 'dick' } : {}
    for (const spalte of letzte ? (mitSteuer ? 'DEF' : 'DE') : 'D') zellen[`${spalte}${zeile}`] = { stil }
    zellen[`D${zeile}`] = { ...name, stil }
    verbunden.push(`D${zeile}:${mitSteuer ? 'F' : 'E'}${zeile}`)
    zellen[`${betrag}${zeile++}`] = { ...wert, stil: { ...stil, rechts: true, format: EURO } }
  }
  if (mitSteuer) {
    const anfang = zeile
    for (const satz of [7, 19] as const) {
      const [anzahl, netto] = [`COUNTIF(F${von}:F${bis},${satz / 100})`, `SUMIF(F${von}:F${bis},${satz / 100},${bereich})`]
      const da = positionen.some((p) => p.satz === satz)
      const zelle = (text: string) => ({ formel: `IF(${anzahl}>0,"${text}","")`, wert: da ? text : '' })
      summenzeile(zelle(`Netto zu ${satz} %`), { formel: `IF(${anzahl}>0,ROUND(${netto},2),"")`, wert: da ? summe[satz] / 100 : '' })
      const steuer = Math.round((summe[satz] * satz) / 100)
      summenzeile(zelle(`Umsatzsteuer ${satz} %`), { formel: `IF(${anzahl}>0,ROUND(${netto}*${satz / 100},2),"")`, wert: da ? steuer / 100 : '' })
      summe[satz] += steuer
    }
    // Eine Position ohne Steuersatz fehlte sonst still in der Summe.
    summenzeile(
      { wert: 'Gesamtbetrag' },
      {
        formel: `IF(ROUND(SUM(${bereich})-SUM(G${anfang},G${anfang + 2}),2)<>0,"Steuersatz fehlt",SUM(G${anfang}:G${anfang + 3}))`,
        wert: (summe[7] + summe[19]) / 100,
      },
      true,
    )
  } else summenzeile({ wert: 'Gesamtbetrag' }, { formel: `SUM(${bereich})`, wert: summe.alle / 100 }, true)

  zeile++
  for (const text of rechnung.vermerke) absatz(text, 2)
  absatz(rechnung.zahlung, 2)
  zeile++
  for (const text of rechnung.fuss) absatz(text, 2, { grau: true })

  const hinweis = betrag === 'G' ? 'I' : 'H'
  zellen[`${hinweis}${kopfzeile}`] = { wert: 'Hinweise (werden nicht gedruckt)', stil: { fett: true } }
  zellen[`${hinweis}${von}`] = {
    wert: [
      'Ersetze alles in eckigen Klammern. Was du nicht brauchst, löschst du.',
      mitSteuer
        ? 'Trag Menge, Einzelpreis und Steuersatz (19 % oder 7 %) ein. Beträge, Umsatzsteuer und Summe rechnet die Tabelle.'
        : 'Trag Menge und Einzelpreis ein. Beträge und Summe rechnet die Tabelle.',
      'Reichen zehn Zeilen nicht, füge neue zwischen der ersten und letzten Position ein und kopiere die Formeln der Spalten Pos. und Betrag.',
      'Verschick die Rechnung als PDF, nicht als Excel-Datei.',
    ].join('\n\n'),
    stil: { grau: true, umbruch: true },
  }
  verbunden.push(`${hinweis}${von}:${hinweis}${bis}`)

  return {
    name: 'Rechnung',
    spalten: [6, 34, 9, 12, 13, ...(mitSteuer ? [7] : []), 14, 3, 52],
    zellen,
    hoehen,
    verbunden,
    druck: { spalte: betrag, zeile: zeile - 1, seiten: 1 },
    pruefungen: mitSteuer
      ? [{ bereich: `F${von}:F${bis}`, formel: `OR(ROUND(F${von},4)=0.19,ROUND(F${von},4)=0.07)`, fehler: 'Diese Vorlage kennt nur 19 % und 7 %.' }]
      : [],
  }
}
