/** Prüft das Melden an IndexNow ohne Netz: Die Website ist eine Liste von Texten. */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { alle, senden, vergleichen, type Lage } from '../skripte/indexnow.ts'

const W = 'https://steuer.so'
const karte = (...pfade: string[]) => pfade.map((p) => `<loc>${W}${p}</loc>`).join('')

function aufbau(t: TestContext) {
  const ordner = mkdtempSync(join(tmpdir(), 'indexnow-'))
  t.after(() => rmSync(ordner, { recursive: true }))
  mkdirSync(join(ordner, 'ratgeber'))
  const neu: Record<string, string> = { '/sitemap.xml': karte('/', '/ratgeber/a', '/ratgeber/b'), '/index.md': 'Start\n## Weiterlesen\n\n- neu', '/ratgeber/a.md': 'A neu', '/ratgeber/b.md': 'B' }
  for (const [pfad, text] of Object.entries(neu)) writeFileSync(ordner + pfad, text)
  const website: Record<string, string> = { '/sitemap.xml': karte('/', '/ratgeber/a', '/weg'), '/index.md': 'Start\n## Weiterlesen\n\n- alt', '/ratgeber/a.md': 'A alt', '/weg.md': 'Weg' }
  const gesendet: { ziel: string; daten: any }[] = []
  let status = 200
  const holen = (async (ziel: string, o?: RequestInit) => {
    if (o?.method === 'POST') return gesendet.push({ ziel, daten: JSON.parse(o.body as string) }), new Response('', { status })
    const text = website[ziel.slice(W.length)]
    return new Response(text ?? '', { status: text === undefined ? 404 : 200 })
  }) as typeof fetch
  const lage: Lage = { website: W, dist: ordner, merkzettel: join(ordner, 'merk.json'), schluessel: 'k'.repeat(32), holen }
  const veroeffentlichen = () => {
    for (const pfad of Object.keys(website)) delete website[pfad]
    Object.assign(website, neu, { [`/${lage.schluessel}.txt`]: lage.schluessel })
  }
  return { lage, gesendet, veroeffentlichen, antworte: (s: number) => (status = s) }
}

test('meldet nur geänderte, neue und gelöschte Seiten', async (t) => {
  const { lage, gesendet, veroeffentlichen } = aufbau(t)
  const erwartet = [`${W}/ratgeber/a`, `${W}/ratgeber/b`, `${W}/weg`]
  assert.deepEqual(await vergleichen(lage), erwartet)
  assert.equal(gesendet.length, 0)
  veroeffentlichen()
  assert.deepEqual(await senden(lage), erwartet)
  assert.deepEqual(gesendet, [
    { ziel: 'https://api.indexnow.org/indexnow', daten: { host: 'steuer.so', key: lage.schluessel, keyLocation: `${W}/${lage.schluessel}.txt`, urlList: erwartet } },
  ])
  assert.equal(existsSync(lage.merkzettel), false)
})

test('sendet nichts vor dem Veröffentlichen, ohne Vergleich oder ohne Änderung', async (t) => {
  const { lage, gesendet, veroeffentlichen } = aufbau(t)
  await assert.rejects(senden(lage), /Nichts gemerkt/)
  await vergleichen(lage)
  await assert.rejects(senden(lage), /Noch nicht veröffentlicht/)
  veroeffentlichen()
  assert.deepEqual(await vergleichen(lage), [])
  await senden(lage)
  assert.equal(gesendet.length, 0)
})

test('merkt nach einem Umzug alle Adressen, auch wenn sich kein Text unterscheidet', async (t) => {
  const { lage, gesendet, veroeffentlichen } = aufbau(t)
  veroeffentlichen()
  const erwartet = [`${W}/`, `${W}/ratgeber/a`, `${W}/ratgeber/b`]
  assert.deepEqual(await alle(lage), erwartet)
  await senden(lage)
  assert.deepEqual(gesendet[0]!.daten.urlList, erwartet)
})

test('behält die Liste, wenn IndexNow ablehnt', async (t) => {
  const { lage, veroeffentlichen, antworte } = aufbau(t)
  await vergleichen(lage)
  veroeffentlichen()
  antworte(429)
  await assert.rejects(senden(lage), /429/)
  assert.ok(existsSync(lage.merkzettel))
})

test('genau eine Schlüsseldatei, Inhalt gleich Name', () => {
  const dateien = readdirSync(new URL('../public', import.meta.url)).filter((d) => /^[0-9a-f]{32}\.txt$/.test(d))
  assert.equal(dateien.length, 1)
  assert.equal(readFileSync(new URL(`../public/${dateien[0]}`, import.meta.url), 'utf8') + '.txt', dateien[0])
})
