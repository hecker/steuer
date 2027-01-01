import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const HAUPTORDNER = fileURLToPath(new URL('../../', import.meta.url))
const ORDNER = new URL('../src/content/ratgeber/', import.meta.url)
const ablage = mkdtempSync(join(tmpdir(), 'ratgeber-'))
after(() => rmSync(ablage, { recursive: true }))

const artikel = (name: string) => readFileSync(new URL(`${name}.md`, ORDNER), 'utf8').replaceAll('&shy;', '').replaceAll('&nbsp;', ' ')
// pnpm setzt INIT_CWD auf web, das Programm löst Pfade danach auf. Die Befehle im Artikel gelten für den Hauptordner.
const env = { ...process.env, INIT_CWD: HAUPTORDNER }
const steuern = (...angaben: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['packages/cli/src/main.ts', ...angaben], { cwd: HAUPTORDNER, env, encoding: 'utf8' })
  return { status, text: stdout + stderr }
}
/** Ein Beispiel aus dem Hauptordner, für einen Fall aus dem Artikel geändert */
const geaendert = (datei: string, aendere: (d: any) => void) => {
  const daten = JSON.parse(readFileSync(join(HAUPTORDNER, 'beispiel', datei), 'utf8'))
  aendere(daten)
  const pfad = join(ablage, datei)
  writeFileSync(pfad, JSON.stringify(daten))
  return pfad
}

test('Jeder Befehl mit Beispieldatei läuft so, wie er im Artikel steht', () => {
  const befehle = new Map<string, string>()
  for (const datei of readdirSync(ORDNER).filter((d) => d.endsWith('.md')))
    for (const [, befehl] of artikel(datei.slice(0, -3)).matchAll(/`pnpm steuern ([^`<]*beispiel\/[^`<]*)`/g)) befehle.set(befehl!, datei)
  assert.ok(befehle.size > 10)
  for (const [befehl, datei] of befehle) {
    const { status, text } = steuern(...befehl.split(' '))
    assert.equal(status, 0, `${datei}: ${befehl}\n${text.slice(0, 500)}`)
  }
})

test('Verlustvortrag: Zahlen zu den stillen Reserven, und negatives Eigenkapital rechnet das Programm nicht', () => {
  const text = artikel('verlustvortrag-gmbh-gesellschafterwechsel')
  // 750.000 − 50.000 = 700.000 bleiben, 900.000 + 200.000 − 700.000 = 400.000 fallen weg
  for (const zeile of ['| Wert aller Anteile | 750.000 |', '| abzüglich Eigenkapital | 50.000 |', '| **fällt weg** | **400.000** |']) assert.ok(text.includes(zeile), zeile)
  const { verluste } = JSON.parse(readFileSync(join(HAUPTORDNER, 'beispiel/beteiligungswechsel-2027.json'), 'utf8'))
  assert.deepEqual([verluste.reserven.wertAllerAnteile, verluste.reserven.eigenkapital], ['750000,00', '50000,00'])
  assert.match(steuern('beteiligungswechsel', 'beispiel/beteiligungswechsel-2027.json').text, /400\.000,00/)

  assert.match(text, /Ist das Eigenkapital negativ,\*\* reicht der Preis der Anteile nicht/)
  const negativ = steuern('beteiligungswechsel', geaendert('beteiligungswechsel-2027.json', (d) => (d.verluste.reserven.eigenkapital = '-50000,00')))
  assert.equal(negativ.status, 1)
  assert.match(negativ.text, /Bei negativem Eigenkapital reicht der Preis der Anteile nicht/)
})

test('Geschäftsführergehalt: Bei einer bestehenden GmbH ist offen, wie oft sie anmeldet, mit Antwort stimmen die Zeilen', () => {
  const datei = (rhythmus: string | null) =>
    geaendert('lohnsteuer-2027.json', (d) => {
      const [muster] = d.anmeldungen
      for (const feld of Object.keys(muster)) if (typeof muster[feld] === 'string') muster[feld] = '0,00'
      Object.assign(muster, { zeitraum: '2027-04', berichtigt: false, arbeitnehmer: 1, lohnsteuer: '480,00', gesamt: '480,00' })
      Object.assign(d, { betriebSeit: '2024-02-01', lohnSeit: '2027-04-01', lohnsteuerVorjahr: '0,00', lohnsteuerErsterVollerMonat: '480,00', rhythmusLautFinanzamt: rhythmus, anmeldungen: [muster] })
    })
  const offen = steuern('lohnsteuer', datei(null), '--zeitraum', '2027-04')
  assert.equal(offen.status, 1)
  assert.match(offen.text, /Ab dem Betrieb: einmal im Jahr\. Ab dem ersten Lohn: jeden Monat\./)

  const text = artikel('geschaeftsfuehrergehalt-eigene-gmbh')
  assert.match(text, /Hier ist offen, wie oft du anmeldest/)
  const klar = steuern('lohnsteuer', datei('monat'), '--zeitraum', '2027-04')
  assert.equal(klar.status, 0, klar.text)
  assert.match(klar.text, /bis: 10\.05\.2027/)
  const zeilen = [...text.matchAll(/^\| (\d+), Kz (\d+): .* \| ([\d,]+) \|$/gm)]
  assert.equal(zeilen.length, 4)
  for (const [, zeile, kennzahl, wert] of zeilen) assert.match(klar.text, new RegExp(`^${zeile} +${kennzahl} .* ${wert}$`, 'm'))
})
