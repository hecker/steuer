/** Prüft die Vorlagen und die Dateien, die daraus entstehen. Alle erwarteten Beträge sind von Hand gerechnet. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { excel } from '../src/lib/vorlagen/excel.ts'
import { dateien, nutzung, quellenVon, vorlagen } from '../src/lib/vorlagen/index.ts'
import { markdown } from '../src/lib/vorlagen/markdown.ts'
import { euro, type Blatt, type Block, type Vorlage } from '../src/lib/vorlagen/modell.ts'
import { nutzungsblatt } from '../src/lib/vorlagen/nutzung.ts'
import { pdf } from '../src/lib/vorlagen/pdf.ts'
import { quellen } from '../src/lib/vorlagen/quellen.ts'
import { rechnungsblatt, type Rechnung } from '../src/lib/vorlagen/rechnungsblatt.ts'
import { word } from '../src/lib/vorlagen/word.ts'

const vorlage = (slug: string): Vorlage => vorlagen.find((v) => v.slug === slug)!
const text = (bloecke: Block[]) => JSON.stringify(bloecke).replaceAll('\u00a0', ' ')
const texte = (x: unknown): string[] => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(texte) : [])
const angaben = (v: Vorlage) => [...v.pflicht, ...v.freiwillig, ...(v.eRechnung ?? []), ...v.fehler]

for (const v of vorlagen) {
  test(`${v.slug}: Angaben zur Seite`, () => {
    assert.ok(v.suchtitel.length <= 60, `suchtitel ${v.suchtitel.length}`)
    assert.ok(v.beschreibung.length >= 80 && v.beschreibung.length <= 165, `beschreibung ${v.beschreibung.length}`)
    assert.ok(v.fehler.length >= 2 && v.fehler.length <= 4)
    for (const a of v.pflicht) assert.ok(a.stellen.length, `Pflicht ohne Quelle: ${a.name}`)
  })

  test(`${v.slug}: leere Vorlage hat Platzhalter, Beispiel keine`, () => {
    assert.match(text(v.leer), /\[TT\.MM\.JJJJ/)
    assert.deepEqual(texte(v.beispiel).filter((t) => t.includes('[')), [])
  })

  test(`${v.slug}: Dateien ohne Makros, Verweise nach außen und persönliche Metadaten, zweimal erzeugt gleich`, async () => {
    const pakete = [...(v.word ? [() => word(v.name, v.leer)] : []), ...(v.excel ? [() => excel(v.name, v.excel!)] : [])]
    assert.equal(pakete.length, dateien(v).length - 2)
    for (const paket of pakete) {
      const eins = paket()
      assert.deepEqual(eins, paket())
      const teile = Object.entries(unzipSync(eins)).map(([pfad, inhalt]) => [pfad, strFromU8(inhalt)] as const)
      for (const [pfad, inhalt] of teile) {
        assert.match(pfad, /\.(xml|rels)$/)
        assert.doesNotMatch(inhalt, /TargetMode|vbaProject|macroEnabled|creator|lastModifiedBy|dcterms|\/Users\/|\/home\//i, pfad)
        assert.doesNotMatch(inhalt, /undefined|NaN/, pfad)
      }
    }
    const beispiel = await pdf(v.name, v.beispiel)
    assert.deepEqual(beispiel, await pdf(v.name, v.beispiel))
    const roh = Buffer.from(beispiel).toString('latin1')
    assert.match(roh, /\/Marked true/)
    assert.match(roh, /\/Lang \(de-DE\)/)
    assert.doesNotMatch(roh, /\/Author|\/JavaScript|\/URI|\/Users\/|\/home\//)
  })

  test(`${v.slug}: Markdown enthält Vorlage, Beispiel und alle Quellen`, () => {
    const md = markdown(v, 'https://steuern.dev')
    for (const teil of ['## Vorlage', '## Pflicht', '## Freiwillig', '## Ausgefülltes Beispiel', '## Nutzung', 'Rechtsstand']) assert.ok(md.includes(teil), teil)
    for (const { url } of quellenVon(v)) assert.ok(md.includes(url), url)
    assert.doesNotMatch(md, /undefined|NaN/)
  })
}

test('Quellen sind amtlich und jede wird gebraucht', () => {
  const gebraucht = new Set(vorlagen.flatMap(quellenVon).map((q) => q.url))
  for (const { url } of Object.values(quellen)) {
    assert.match(new URL(url).hostname, /^www\.gesetze-im-internet\.de$|(^|\.)bundesfinanzministerium\.de$/)
    assert.ok(gebraucht.has(url), `unbenutzt: ${url}`)
  }
})

test('E-Rechnung: Rechnungsvorlagen nennen die Regel, die für sie gilt', () => {
  for (const slug of ['rechnung-mit-umsatzsteuer', 'rechnungskorrektur']) {
    const alles = JSON.stringify(vorlage(slug).eRechnung)
    for (const teil of ['1. Januar 2027', '1. Januar 2028', '800.000 €', '250 €', '30. Juni 2027']) assert.ok(alles.includes(teil), `${slug}: ${teil}`)
  }
  assert.match(vorlage('rechnung-kleinunternehmer').eRechnung![0]!.text, /keine E-Rechnung/)
  assert.match(vorlage('rechnung-eu-ausland').eRechnung![0]!.text, /beide Firmen in Deutschland/)
})

test('Pflichthinweise stehen auf den Rechnungen', () => {
  for (const seite of ['leer', 'beispiel'] as const) {
    const klein = text(vorlage('rechnung-kleinunternehmer')[seite])
    assert.match(klein, /Steuerfrei nach § 19 UStG \(Steuerbefreiung für Kleinunternehmer\)/)
    assert.doesNotMatch(klein, /19 %|7 %|Umsatzsteuer/)
    const eu = text(vorlage('rechnung-eu-ausland')[seite])
    assert.match(eu, /Steuerschuldnerschaft des Leistungsempfängers/)
    assert.match(eu, /Meine USt-IdNr\..*USt-IdNr\. des Kunden/)
    assert.doesNotMatch(eu, /19 %|7 %/)
  }
})

test('Der Gesellschafterbeschluss enthält keine Entlastung', () => {
  const v = vorlage('gesellschafterbeschluss-jahresabschluss')
  assert.doesNotMatch(text(v.leer) + text(v.beispiel), /ntlast/)
})

test('Euro', () => {
  assert.equal(euro(123456789), '1.234.567,89\u00a0€')
  assert.equal(euro(-5), '−0,05\u00a0€')
})

/* Beispiel mit beiden Steuersätzen, von Hand gerechnet:
   3 × 99,99 = 299,97 und 0,5 × 80,01 = 40,005, gerundet 40,01. Netto 19 % 339,98, Steuer 64,5962, gerundet 64,60.
   2 × 12,35 = 24,70 zu 7 %, Steuer 1,729, gerundet 1,73. Zusammen 339,98 + 64,60 + 24,70 + 1,73 = 431,01. */
const leer: Rechnung = { absender: [], empfaenger: [], felder: [], vermerke: [], zahlung: '', fuss: [] }
const werte = (blatt: Blatt, spalte: string) =>
  Object.entries(blatt.zellen)
    .filter(([a, z]) => a.startsWith(spalte) && z.formel)
    .map(([, z]) => z.wert)
    .filter((w) => w !== '')

test('Excel-Rechnung mit zwei Steuersätzen', () => {
  const blatt = rechnungsblatt('steuer', leer, [
    { text: 'A', menge: 3, einheit: 'Stück', preis: 9999, satz: 19 },
    { text: 'B', menge: 0.5, einheit: 'Stunden', preis: 8001, satz: 19 },
    { text: 'C', menge: 2, einheit: 'Stück', preis: 1235, satz: 7 },
  ])
  assert.deepEqual(werte(blatt, 'G'), [299.97, 40.01, 24.7, 24.7, 1.73, 339.98, 64.6, 431.01])
})

test('Excel-Rechnungen ohne Umsatzsteuer', () => {
  for (const art of ['kleinunternehmer', 'eu'] as const) {
    const blatt = rechnungsblatt(art, leer, [{ text: 'A', menge: 4.25, einheit: 'Stunden', preis: 8500 }])
    assert.deepEqual(werte(blatt, 'F'), [361.25, 361.25])
    assert.ok(!JSON.stringify(blatt.zellen).includes('SUMIF'))
  }
})

/* 2 × 100 zu 19 % sind 238 €. Die Pauschale über 500 € darf dabei nicht still fehlen, richtig wären 700 + 133 = 833 €. */
test('Excel-Rechnung: Fehlende Mengen, Preise und Steuersätze stehen in Zeile und Summe', () => {
  const eins = { text: 'A', menge: 2, einheit: 'Stück', preis: 10000, satz: 19 } as const
  const pauschale = { text: 'Pauschale', preis: 50000, satz: 19 } as const
  const zeileUndSumme = (p: object) => {
    const w = werte(rechnungsblatt('steuer', leer, [eins, { ...pauschale, ...p }]), 'G')
    return [w[1], ...w.slice(2)]
  }
  const offen = ['unvollständig', 'unvollständig', 'unvollständig']
  assert.deepEqual(zeileUndSumme({}), ['Menge fehlt', ...offen])
  assert.deepEqual(zeileUndSumme({ menge: '3 Std.' }), ['Menge ist Text', ...offen])
  assert.deepEqual(zeileUndSumme({ menge: 1, preis: undefined }), ['Preis fehlt', ...offen])
  assert.deepEqual(zeileUndSumme({ menge: 1, satz: undefined }), ['USt prüfen', ...offen])
  assert.deepEqual(zeileUndSumme({ menge: 1 }), [500, 700, 133, 833])
  for (const art of ['kleinunternehmer', 'eu'] as const)
    assert.deepEqual(werte(rechnungsblatt(art, leer, [eins, pauschale]), 'F'), [200, 'Menge fehlt', 'unvollständig'])
})

test('Excel-Rechnung: Positionen ohne Steuersatz, die sich aufheben, bleiben sichtbar', () => {
  const w = werte(rechnungsblatt('steuer', leer, [{ text: 'A', menge: 1, preis: 5000 }, { text: 'B', menge: 1, preis: -5000 }]), 'G')
  assert.deepEqual(w, ['USt prüfen', 'USt prüfen', 'unvollständig'])
})

test('Excel-Rechnung: Zeilen für Positionen wachsen mit dem Text und eingefügte zählen mit', () => {
  for (const art of ['steuer', 'kleinunternehmer', 'eu'] as const) {
    const { zellen, hoehen } = rechnungsblatt(art, leer)
    const kopf = Number(Object.keys(zellen).find((a) => zellen[a]!.wert === 'Pos.')!.slice(1))
    for (let z = kopf + 1; z <= kopf + 10; z++) assert.equal(hoehen![z], undefined)
    const summe = Object.values(zellen).findLast((z) => z.formel)!.formel!
    // Kopfzeile, zehn Positionen und die leere Zeile darunter
    assert.ok(summe.includes(`${art === 'steuer' ? 'G' : 'F'}${kopf}:${art === 'steuer' ? 'G' : 'F'}${kopf + 11}`), summe)
  }
})

test('Die Nutzungserlaubnis steht überall gleich', () => {
  for (const datei of ['LICENSE-VORLAGEN.md', 'README.md']) assert.ok(readFileSync(new URL(`../../${datei}`, import.meta.url), 'utf8').includes(nutzung), datei)
})

test('Grenzen der Vorlagen stehen unter „Passt sie?“', () => {
  for (const slug of ['rechnung-mit-umsatzsteuer', 'rechnung-kleinunternehmer', 'rechnung-eu-ausland']) assert.match(vorlage(slug).nichtFuer, /Anzahlungen, Abschläge und Schlussrechnungen/)
  assert.match(vorlage('rechnung-mit-umsatzsteuer').nichtFuer, /Kunden im Ausland/)
  assert.match(vorlage('rechnung-kleinunternehmer').nichtFuer, /Im Jahr der Gründung sind es 25\.000 €\. Auch nicht für Firmenkunden im Ausland/)
  assert.doesNotMatch(JSON.stringify(vorlage('rechnung-mit-umsatzsteuer').eRechnung), /Ausland|§ 4 Nr/)
})

/* Erste Woche von Montag bis Sonntag: Laptop 6,5+7+5,5+6+4,5+0+0,5 = 30 betrieblich und 0,5+0,25+0,5+1+0,75+2+1,5 = 6,5 privat,
   Handy 1+0,75+1,5+1+0,5 = 4,75 betrieblich und 1,25+1,5+1+1,25+1,5+2,25+2 = 10,75 privat.
   13 Wochen und ein Montag, dazu vier Feiertage mit 0 / 1,5 / 0 / 2 statt Freitag, Montag, Donnerstag, Montag:
   Laptop betrieblich 390 + 6,5 − 23,5 = 373, privat 84,5 + 0,5 + 3,25 = 88,25.
   Handy betrieblich 61,75 + 1 − 3,5 = 59,25, privat 139,75 + 1,25 + 2,75 = 143,75. */
test('Excel-Nutzungsnachweis', () => {
  const { zellen } = nutzungsblatt(true)
  assert.deepEqual([zellen.B9, zellen.C9, zellen.B10, zellen.C10].map((z) => z!.wert), [373, 88.25, 59.25, 143.75])
  assert.equal(zellen.E9!.wert, 0.81)
  assert.equal(zellen.E10!.wert, 0.29)
  assert.equal(zellen.F9!.wert, 'mehr als 50 %')
  assert.equal(zellen.F10!.wert, '10 % bis 50 %')
})

test('Beträge der Beispiele', () => {
  const summen = (slug: string) => vorlage(slug).beispiel.flatMap((b) => (b.art === 'summen' ? b.zeilen.map(([, w]) => w.replace('\u00a0', ' ')) : []))
  // 14 × 85 + 2,5 × 85 = 1.402,50, davon 19 % = 266,475
  assert.deepEqual(summen('rechnung-mit-umsatzsteuer'), ['1.402,50 €', '266,48 €', '1.668,98 €'])
  // 5 × 90 + 3,5 × 48
  assert.deepEqual(summen('rechnung-kleinunternehmer'), ['618,00 €'])
  // 6 × 240 + 4,25 × 85
  assert.deepEqual(summen('rechnung-eu-ausland'), ['1.801,25 €'])
  assert.deepEqual(summen('bewirtungsbeleg'), ['124,60 €', '10,40 €', '135,00 €'])
  // 18.400 + 2.100 − 10.000
  assert.deepEqual(summen('gesellschafterbeschluss-jahresabschluss'), ['18.400,00 €', '2.100,00 €', '−10.000,00 €', '10.500,00 €'])
  // 12 statt 14 Stunden: 1.232,50 netto, 19 % = 234,175, zusammen 1.466,68, also 202,30 weniger als 1.668,98
  const korrektur = text(vorlage('rechnungskorrektur').beispiel)
  for (const betrag of ['1.668,98 €', '1.232,50 €', '234,18 €', '1.466,68 €', '202,30 €']) assert.ok(korrektur.includes(betrag), betrag)
})

test('Jede Angabe endet mit einem Satzzeichen', () => {
  for (const v of vorlagen) for (const a of angaben(v)) assert.match(a.text, /[.!?“]$/, `${v.slug}: ${a.name}`)
})
