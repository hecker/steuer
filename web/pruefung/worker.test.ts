import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SCHLUESSEL } from '../src/lib/statistik/wahl.ts'
import worker, { weiterleiten } from '../src/worker.ts'

/** Merkt sich, was an PostHog ginge. Ins Netz geht hier nichts. */
function empfang() {
  const raus: { url: string; kopf: Headers; inhalt: string }[] = []
  const holen = (async (url: string, init: RequestInit) => {
    raus.push({ url, kopf: new Headers(init.headers), inhalt: init.body ? new TextDecoder().decode(init.body as ArrayBuffer) : '' })
    return new Response('{"status":1}', { headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'fremd=1' } })
  }) as typeof fetch
  return { raus, holen }
}

const heute = Math.floor(Date.now() / 864e5)
const JA = `statistik=ja.1.${heute}`
const senden = (kopf: Record<string, string>, pfad = '/m/i/v0/e/?compression=gzip-js', host = 'steuern.dev') =>
  new Request(`https://${host}${pfad}`, { method: 'POST', body: 'x', headers: kopf })

test('Mit Ja geht nur der Inhalt weiter, ohne Cookies, IP-Adresse, Browserkennung und Herkunft', async () => {
  const { raus, holen } = empfang()
  const antwort = await weiterleiten(
    senden({
      Cookie: `a=b; ${JA}`, 'Content-Type': 'text/plain', 'CF-Connecting-IP': '192.0.2.1', 'X-Forwarded-For': '192.0.2.1', 'X-Real-IP': '192.0.2.1',
      'User-Agent': 'Test', Referer: 'https://steuern.dev/warum', 'Accept-Language': 'de', 'Sec-Fetch-Site': 'same-origin',
    }),
    holen,
  )
  assert.equal(antwort.status, 200)
  assert.equal(antwort.headers.get('Set-Cookie'), null)
  assert.equal(raus.length, 1)
  assert.equal(raus[0]!.url, 'https://eu.i.posthog.com/i/v0/e/?compression=gzip-js')
  assert.deepEqual([...raus[0]!.kopf], [['content-type', 'text/plain']])
  assert.equal(raus[0]!.inhalt, 'x')
})

test('Ohne gültiges Ja, mit Signal gegen Tracking oder von fremden Seiten geht nichts raus', async () => {
  const { raus, holen } = empfang()
  const faelle: Record<string, string>[] = [
    {}, { Cookie: `statistik=nein.1.${heute}` }, { Cookie: 'statistik=ja' }, { Cookie: `statistik=ja.1.${heute - 180}` }, { Cookie: `statistik=ja.0.${heute}` },
    { Cookie: `statistik=ja.1.${heute + 9}` }, { Cookie: `xstatistik=ja.1.${heute}` }, { Cookie: JA, DNT: '1' }, { Cookie: JA, 'Sec-GPC': '1' }, { Cookie: JA, 'Sec-Fetch-Site': 'cross-site' },
  ]
  for (const kopf of faelle) assert.equal((await weiterleiten(senden(kopf), holen)).status, 403, JSON.stringify(kopf))
  assert.equal((await weiterleiten(senden({ Cookie: JA }, '/m/e/', 'localhost'), holen)).status, 403)
  assert.deepEqual(raus, [])
})

test('Nur die nötigen Wege, nur das eigene Projekt', async () => {
  const { raus, holen } = empfang()
  for (const pfad of ['/m/', '/m/flags/', '/m/static/array.js', '/m/api/projects', '/m/e/../api'])
    assert.equal((await weiterleiten(senden({ Cookie: JA }, pfad), holen)).status, 404, pfad)
  const lesen = (schluessel: string) => weiterleiten(new Request(`https://steuern.dev/m/array/${schluessel}/config`, { headers: { Cookie: JA } }), holen)
  assert.equal((await lesen('phc_fremd')).status, 404)
  assert.equal((await lesen(SCHLUESSEL)).status, 200)
  assert.deepEqual(raus.map((r) => new URL(r.url).host), ['eu-assets.i.posthog.com'])
})

test('Alles andere liefern die statischen Dateien', async () => {
  const ASSETS = { fetch: async () => new Response('Seite') }
  assert.equal(await (await worker.fetch(new Request('https://steuern.dev/gibt-es-nicht'), { ASSETS })).text(), 'Seite')
})
