import type { Blatt, Block, Stil, Vorlage, Zelle } from './modell.ts'

/** Stunden je Tag: Laptop betrieblich, Laptop privat, Handy betrieblich, Handy privat */
type Tag = [number, number, number, number, string?]

const TAGE = 92
const ZEITRAUM = '01.03.2027 bis 31.05.2027'

/* Erfunden: eine Woche von Montag bis Sonntag, die sich wiederholt. */
const WOCHE: Tag[] = [
  [6.5, 0.5, 1, 1.25, 'Website Beispiel Verlag'],
  [7, 0.25, 0.75, 1.5, 'Website Beispiel Verlag'],
  [5.5, 0.5, 1.5, 1, 'Angebote, Telefonate'],
  [6, 1, 1, 1.25, 'Website Töpferei Übermut'],
  [4.5, 0.75, 0.5, 1.5, 'Buchhaltung'],
  [0, 2, 0, 2.25],
  [0.5, 1.5, 0, 2, 'Website gewartet'],
]
/* Karfreitag, Ostermontag, Himmelfahrt und Pfingstmontag */
const FREI = new Set(['26.03.2027', '29.03.2027', '06.05.2027', '17.05.2027'])

const datum = (i: number) => {
  const d = new Date(Date.UTC(2027, 2, 1 + i))
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`
}
const tage = Array.from({ length: TAGE }, (_, i) => {
  const [lb, lp, hb, hp, notiz] = FREI.has(datum(i)) ? [0, 1.5, 0, 2, 'Feiertag'] satisfies Tag : WOCHE[i % 7]!
  return { datum: datum(i), stunden: [lb, lp, hb, hp] as const, notiz: notiz ?? '' }
})

const zahl = (n: number, stellen = 2) => n.toFixed(stellen).replace('.', ',')
const summe = (spalte: 0 | 1 | 2 | 3) => tage.reduce((s, t) => s + t.stunden[spalte], 0)
const geraete = (['Laptop', 'Handy'] as const).map((name, i) => {
  const [betrieblich, privat] = i ? [summe(2), summe(3)] : [summe(0), summe(1)]
  return { name, betrieblich, privat, anteil: betrieblich / (betrieblich + privat) }
})

const KOPF = ['Tag', 'Laptop betrieblich', 'Laptop privat', 'Handy betrieblich', 'Handy privat', 'Woran gearbeitet']
const HALB = 'mehr als 50 %'
const WAHL = '10 % bis 50 %'
const WENIG = 'weniger als 10 %'
const stufe = (anteil: number) => (anteil > 0.5 ? HALB : anteil >= 0.1 ? WAHL : WENIG)

const auswertung = (zeilen: string[][]): Block => ({
  art: 'tabelle',
  name: 'Ergebnis',
  kopf: ['Gerät', 'Betrieblich (Std.)', 'Privat (Std.)', 'Betrieblicher Anteil', 'Einordnung'],
  zeilen,
  breiten: [16, 20, 18, 22, 24],
  rechts: [1, 2, 3],
})
const tagebuch = (zeilen: string[][]): Block => ({ art: 'tabelle', name: 'Aufzeichnung', kopf: KOPF, zeilen, breiten: [14, 14, 13, 14, 13, 32], rechts: [1, 2, 3, 4] })

const HERKUNFT = {
  leer: 'So sind die Stunden entstanden: [nur was stimmt: täglich notiert, aus der Bildschirmzeit übernommen oder nachträglich geschätzt]',
  beispiel: 'So sind die Stunden entstanden: täglich notiert.',
}

const KOPFZEILE = 16
const PRUEFEN = 'prüfen'

/** `ausgefuellt` dient nur zum Prüfen der Formeln. */
export function nutzungsblatt(ausgefuellt: boolean): Blatt {
  const zellen: Record<string, Zelle> = {}
  const [von, bis] = [KOPFZEILE + 1, KOPFZEILE + TAGE]
  const linie: Stil = { linie: 'duenn' }
  const kopf: Stil = { fett: true, umbruch: true, linie: 'dick' }
  zellen.A1 = { wert: 'Nachweis der beruflichen Nutzung von Laptop und Handy', stil: { fett: true, groesse: 16 } }
  const felder: [string, string, string][] = [
    ['Name', '[Dein Name]', 'Mara Muster'],
    ['Zeitraum', '[TT.MM.JJJJ bis TT.MM.JJJJ]', ZEITRAUM],
    ['Laptop', '[Modell, Kaufdatum]', 'Notebook 14 Zoll, gekauft am 12.02.2027'],
    ['Handy', '[Modell, Kaufdatum]', 'Smartphone, gekauft am 03.09.2026'],
  ]
  felder.forEach(([name, leer, beispiel], i) => {
    zellen[`A${3 + i}`] = { wert: name }
    zellen[`B${3 + i}`] = { wert: ausgefuellt ? beispiel : leer }
  })
  ;['Gerät', 'Betrieblich (Std.)', 'Privat (Std.)', 'Betrieblicher Anteil', 'Gerundet', 'Einordnung'].forEach((wert, i) => {
    zellen[`${'ABCDEF'[i]}8`] = { wert, stil: { ...kopf, rechts: i > 0 && i < 5, einzug: i === 5 } }
  })
  // Stunden mit Text wie „2 Std.“ fehlten sonst still in der Summe.
  const summenformel = (s: string) => `IF(COUNTA(${s}${von}:${s}${bis})>COUNT(${s}${von}:${s}${bis}),"${PRUEFEN}",SUM(${s}${von}:${s}${bis}))`
  geraete.forEach((g, i) => {
    const z = 9 + i
    const [b, p] = i ? ['D', 'E'] : ['B', 'C']
    const da = ausgefuellt
    zellen[`A${z}`] = { wert: g.name, stil: linie }
    zellen[`B${z}`] = { formel: summenformel(b), wert: da ? g.betrieblich : 0, stil: { ...linie, rechts: true, format: '0.00' } }
    zellen[`C${z}`] = { formel: summenformel(p), wert: da ? g.privat : 0, stil: { ...linie, rechts: true, format: '0.00' } }
    zellen[`D${z}`] = { formel: `IF(COUNT(B${z}:C${z})<2,"${PRUEFEN}",IF(B${z}+C${z}=0,"",B${z}/(B${z}+C${z})))`, wert: da ? g.anteil : '', stil: { ...linie, rechts: true, format: '0.0%' } }
    zellen[`E${z}`] = { formel: `IF(ISNUMBER(D${z}),ROUND(D${z},2),"")`, wert: da ? Math.round(g.anteil * 100) / 100 : '', stil: { ...linie, rechts: true, fett: true, format: '0%' } }
    zellen[`F${z}`] = { formel: `IF(ISNUMBER(D${z}),IF(D${z}>0.5,"${HALB}",IF(D${z}>=0.1,"${WAHL}","${WENIG}")),"")`, wert: da ? stufe(g.anteil) : '', stil: { ...linie, einzug: true } }
  })
  zellen.A12 = { wert: ausgefuellt ? HERKUNFT.beispiel : HERKUNFT.leer, stil: { umbruch: true } }
  zellen.A14 = { wert: 'Aufzeichnung in Stunden, 15 Minuten sind 0,25', stil: { fett: true } }
  KOPF.forEach((wert, i) => {
    zellen[`${'ABCDEF'[i]}${KOPFZEILE}`] = { wert, stil: { ...kopf, rechts: i > 0 && i < 5, einzug: i === 5 } }
  })
  for (let i = 0; i < TAGE; i++) {
    const t = ausgefuellt ? tage[i] : undefined
    zellen[`A${von + i}`] = { wert: t?.datum ?? (i ? undefined : '[TT.MM.JJJJ]'), stil: { ...linie, format: 'dd.mm.yyyy' } }
    for (const s of [0, 1, 2, 3] as const) zellen[`${'BCDE'[s]}${von + i}`] = { wert: t?.stunden[s], stil: { ...linie, rechts: true, format: '0.00' } }
    zellen[`F${von + i}`] = { wert: t?.notiz, stil: { ...linie, umbruch: true, einzug: true } }
  }
  zellen.H3 = { wert: 'Hinweise (werden nicht gedruckt)', stil: { fett: true } }
  zellen.H4 = {
    wert: [
      'Ersetze alles in eckigen Klammern. Schreib je Tag eine Zeile, auch an Tagen ohne Arbeit.',
      'Anteil und Einordnung rechnet die Tabelle. Steht dort „prüfen“, ist eine Stundenzahl Text statt Zahl.',
      'Reicht der Platz nicht, füge Zeilen vor der letzten ein. Dann zählen sie mit.',
    ].join('\n\n'),
    stil: { grau: true, umbruch: true },
  }
  return {
    name: 'Nachweis',
    spalten: [13, 13, 12, 13, 12, 34, 3, 52],
    zellen,
    hoehen: { 1: 24, 8: 28, [KOPFZEILE]: 28, 12: 28 },
    verbunden: ['A1:F1', 'B3:F3', 'B4:F4', 'B5:F5', 'B6:F6', 'A12:F12', 'A14:F14', 'H4:H14'],
    druck: { spalte: 'F', zeile: bis, seiten: 0, kopfzeile: KOPFZEILE },
    warnung: { bereich: 'B9:D10', formel: 'B9="prüfen"' },
    pruefungen: [{ bereich: `B${von}:E${bis}`, formel: `AND(ISNUMBER(B${von}),B${von}>=0,B${von}<=24)`, fehler: 'Bitte Stunden zwischen 0 und 24 eintragen, zum Beispiel 1,5.' }],
  }
}

const nutzung: Vorlage & { excelBeispiel: Blatt } = {
  slug: 'nutzungsnachweis-laptop-handy',
  ratgeber: ['laptop-handy-privat-geschaeftlich'],
  name: 'Nachweis der beruflichen Nutzung von Laptop und Handy',
  suchtitel: 'Berufliche Nutzung Laptop und Handy: Vorlage (Excel)',
  beschreibung:
    'Kostenlose Excel-Vorlage, um die betriebliche Nutzung von Laptop und Handy aufzuzeichnen. Rechnet den Anteil aus, mit Beispiel und amtlichen Quellen.',
  kurz: 'Für Geräte, die du betrieblich und privat nutzt. Du notierst eine Zeit lang die Stunden, die Tabelle rechnet den betrieblichen Anteil aus.',
  nichtFuer: 'Nicht für Autos. Und nicht für Angestellte, die Werbungskosten absetzen: Für sie gelten andere Regeln.',
  word: false,
  excel: nutzungsblatt(false),
  excelBeispiel: nutzungsblatt(true),
  leer: [
    { art: 'titel', text: 'Nachweis der beruflichen Nutzung von Laptop und Handy' },
    {
      art: 'felder',
      zeilen: [
        ['Name', '[Dein Name]'],
        ['Zeitraum', '[TT.MM.JJJJ bis TT.MM.JJJJ]'],
        ['Laptop', '[Modell, Kaufdatum]'],
        ['Handy', '[Modell, Kaufdatum]'],
      ],
    },
    { art: 'abschnitt', text: 'Ergebnis' },
    auswertung(['Laptop', 'Handy'].map((g) => [g, '[Summe]', '[Summe]', '[0 %]', '[Einordnung]'])),
    { art: 'absatz', text: HERKUNFT.leer },
    { art: 'abschnitt', text: 'Aufzeichnung in Stunden' },
    tagebuch([['[TT.MM.JJJJ]', '[0,00]', '[0,00]', '[0,00]', '[0,00]', '[kurz, eine Zeile je Tag]']]),
  ],
  beispiel: [
    { art: 'titel', text: 'Nachweis der beruflichen Nutzung von Laptop und Handy' },
    {
      art: 'felder',
      zeilen: [
        ['Name', 'Mara Muster'],
        ['Zeitraum', ZEITRAUM],
        ['Laptop', 'Notebook 14 Zoll, gekauft am 12.02.2027'],
        ['Handy', 'Smartphone, gekauft am 03.09.2026'],
      ],
    },
    { art: 'abschnitt', text: 'Ergebnis' },
    auswertung(geraete.map((g) => [g.name, zahl(g.betrieblich), zahl(g.privat), `${zahl(g.anteil * 100, 1)} %`, stufe(g.anteil)])),
    { art: 'absatz', text: HERKUNFT.beispiel },
    { art: 'abschnitt', text: 'Aufzeichnung in Stunden' },
    tagebuch(tage.map((t) => [t.datum, ...t.stunden.map((s) => zahl(s)), t.notiz])),
  ],
  pflicht: [
    {
      name: 'Kein amtliches Formular',
      text: 'Wir haben für Selbstständige weder ein vorgeschriebenes Muster noch eine Pauschale gefunden. Abziehen darfst du aber nur den betrieblichen Teil. Diese Tabelle ist unser Vorschlag, wie du ihn belegst.',
      stellen: [['R 4.7 EStR', 'r47']],
    },
    {
      name: 'Betrieblicher Anteil je Gerät',
      text: 'Er entscheidet, ob das Gerät zum Betrieb gehört: über 50 % immer, von 10 % bis 50 % nach deiner Wahl, darunter nicht.',
      stellen: [['R 4.2 Abs. 1 EStR', 'r42']],
    },
    { name: 'Umsatzsteuer', text: 'Unter 10 % betrieblicher Nutzung bekommst du beim Kauf keine Vorsteuer.', stellen: [['§ 15 Abs. 1 Satz 2 UStG', 'ustg15']] },
  ],
  freiwillig: [
    {
      name: 'Wie lange aufzeichnen?',
      text: 'Für Selbstständige ist kein Zeitraum festgelegt. Für Telefonkosten von Arbeitnehmern erkennt die Verwaltung drei typische Monate an. Daran orientiert sich die Tabelle mit 92 Zeilen.',
      stellen: [['R 9.1 Abs. 5 LStR', 'lstr91']],
    },
    { name: 'Woher die Stunden stammen', text: 'Lass nur stehen, was stimmt. Hast du geschätzt, schreib das auch so.', stellen: [] },
    { name: 'Woran gearbeitet', text: 'Ein Stichwort macht die Stunden glaubwürdig.', stellen: [] },
    { name: 'Bildschirmzeit', text: 'Ein Foto der Auswertung im Gerät ist ein guter zusätzlicher Nachweis.', stellen: [] },
  ],
  fehler: [
    {
      name: '20 % oder 20 € im Monat angesetzt',
      text: 'Diese Vereinfachung steht in den Lohnsteuer-Richtlinien und gilt für Arbeitnehmer. Für deinen Betrieb brauchst du einen eigenen Anteil.',
      stellen: [['R 9.1 Abs. 5 LStR', 'lstr91']],
    },
    { name: '100 % ohne Aufzeichnung', text: 'Bei einem einzigen Handy für alles ist das kaum glaubhaft. Private Kosten darfst du nicht abziehen.', stellen: [['R 4.7 EStR', 'r47']] },
    { name: 'Untypische Wochen', text: 'Wähl keine Zeit mit langem Urlaub oder einem Großprojekt. Ändert sich deine Nutzung deutlich, zeichne neu auf.', stellen: [] },
  ],
}

export const nutzungsnachweise = [nutzung]
