import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SCHLUESSEL, WEGE } from '../src/lib/statistik/wahl.ts'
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
const senden = (kopf: Record<string, string>, pfad = '/m/weitere?compression=gzip-js', host = 'steuer.so') =>
  new Request(`https://${host}${pfad}`, { method: 'POST', body: 'x', headers: kopf })

test('Mit Ja geht nur der Inhalt weiter, ohne Cookies, IP-Adresse, Browserkennung und Herkunft', async () => {
  const { raus, holen } = empfang()
  const antwort = await weiterleiten(
    senden({
      Cookie: `a=b; ${JA}`, 'Content-Type': 'text/plain', 'CF-Connecting-IP': '192.0.2.1', 'X-Forwarded-For': '192.0.2.1', 'X-Real-IP': '192.0.2.1',
      'User-Agent': 'Test', Referer: 'https://steuer.so/warum', 'Accept-Language': 'de', 'Sec-Fetch-Site': 'same-origin',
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
  for (const host of ['localhost', 'steuern.dev', 'www.steuer.so']) assert.equal((await weiterleiten(senden({ Cookie: JA }, '/m/erste', host), holen)).status, 403, host)
  assert.deepEqual(raus, [])
})

test('Nur die nötigen Wege, nur das eigene Projekt', async () => {
  const { raus, holen } = empfang()
  for (const pfad of ['/m/', '/m/flags/', '/m/static/array.js', '/m/api/projects', '/m/erste/../api', '/m/e/', '/m/i/v0/e/', '/m/einstellungen'])
    assert.equal((await weiterleiten(senden({ Cookie: JA }, pfad), holen)).status, 404, pfad)
  const lesen = (pfad: string) => weiterleiten(new Request(`https://steuer.so${pfad}`, { headers: { Cookie: JA } }), holen)
  assert.equal((await lesen('/m/array/phc_fremd/config')).status, 404)
  assert.equal((await lesen('/m/erste')).status, 404)
  assert.deepEqual(raus, [])
  assert.equal((await lesen('/m/einstellungen')).status, 200)
  for (const pfad of ['/m/erste', '/m/weitere', '/m/aufzeichnung']) assert.equal((await weiterleiten(senden({ Cookie: JA }, pfad), holen)).status, 200, pfad)
  assert.deepEqual(raus.map((r) => r.url), [
    `https://eu-assets.i.posthog.com/array/${SCHLUESSEL}/config`,
    'https://eu.i.posthog.com/e/',
    'https://eu.i.posthog.com/i/v0/e/',
    'https://eu.i.posthog.com/s/',
  ])
})

test('Kein Weg sieht aus wie einer von PostHog, sonst sperren ihn Werbeblocker', () => {
  for (const name of Object.values(WEGE)) assert.match(name, /^\/[a-z]{5,}$/)
})

test('Alles andere liefern die statischen Dateien', async () => {
  const ASSETS = { fetch: async () => new Response('Seite') }
  assert.equal(await (await worker.fetch(new Request('https://steuer.so/gibt-es-nicht'), { ASSETS })).text(), 'Seite')
})
