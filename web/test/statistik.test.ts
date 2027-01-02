import { gunzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'

/** Vor einem Ja und nach einem Nein passiert nichts. Alles an den Messpfad bleibt im Test, PostHog bekommt davon nichts. */

interface Ereignis {
  event: string
  properties: Record<string, any>
}

/** Einstellungen wie die des echten Projekts */
const EINSTELLUNGEN = {
  analytics: { endpoint: '/i/v0/e/' }, autocaptureExceptions: true, autocapture_opt_out: false, capturePerformance: { web_vitals: true }, hasFeatureFlags: false,
  heatmaps: true, sessionRecording: { endpoint: '/s/', recorderVersion: 'v2', version: 1 }, siteApps: [], supportedCompression: ['gzip', 'gzip-js'], surveys: false,
}

/**
 * PostHog nimmt für Ereignisse den Weg `/m/erste`, bis die Einstellungen da sind, danach `/m/weitere`.
 * Mit `einstellungenSpaeter` kommen sie erst nach dem ersten Ereignis, sonst entscheidet der Zufall über den Weg.
 */
async function mitschreiben(page: Page, { einstellungenSpaeter = false } = {}) {
  // PostHog verwirft Ereignisse aus ferngesteuerten Browsern. Hier soll es sie senden.
  await page.context().addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
    if ('userAgentData' in navigator) Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined })
  })
  const anfragen: string[] = []
  const ereignisse: Ereignis[] = []
  const erstes = Promise.withResolvers<void>()
  if (!einstellungenSpaeter) erstes.resolve()
  page.context().on('request', (a) => {
    const { pathname } = new URL(a.url())
    if (pathname.startsWith('/m/') || pathname.includes('posthog')) anfragen.push(pathname)
  })
  await page.context().route('**/m/**', async (weg) => {
    const a = weg.request()
    if (a.method() === 'GET') {
      await erstes.promise
      return weg.fulfill({ json: EINSTELLUNGEN })
    }
    const roh = a.postDataBuffer()
    if (roh?.length) {
      const text = (roh[0] === 0x1f ? gunzipSync(roh) : roh).toString()
      const daten = JSON.parse(text.startsWith('data=') ? Buffer.from(decodeURIComponent(text.slice(5)), 'base64').toString() : text)
      ereignisse.push(...(Array.isArray(daten) ? daten : daten.batch ?? [daten]))
    }
    await weg.fulfill({ json: { status: 1 } })
    if (new URL(a.url()).pathname === '/m/erste') erstes.resolve()
  })
  return { anfragen, ereignisse, namen: () => ereignisse.map((e) => e.event) }
}

const gespeichert = (page: Page) =>
  page.evaluate(() => ({ cookies: document.cookie.split('; ').filter(Boolean).map((c) => c.split('=')[0]), ablage: [...Object.keys(localStorage), ...Object.keys(sessionStorage)] }))

const frage = (page: Page) => page.getByRole('region', { name: 'Statistik' })
const antworten = (page: Page, wort: 'Ja' | 'Nein') => frage(page).getByRole('button', { name: wort, exact: true }).click()
const schalter = (page: Page) => page.locator('.statistik-schalter')

async function benutzen(page: Page) {
  await page.locator('.figur button:visible').click()
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await page.waitForTimeout(4_000)
}

test('Ohne Antwort: keine Anfrage, nichts gespeichert', async ({ page }) => {
  const m = await mitschreiben(page)
  await page.goto('/')
  await expect(frage(page)).toBeVisible()
  await benutzen(page)
  expect(m.anfragen).toEqual([])
  expect(await gespeichert(page)).toEqual({ cookies: [], ablage: [] })
})

test('Englische Seite: keine Frage und keine Messung, auch nicht nach einem Ja auf einer deutschen Seite', async ({ page }) => {
  const m = await mitschreiben(page)
  const still = async () => {
    await page.goto('/en')
    await expect(page.locator('.statistik, .statistik-schalter')).toHaveCount(0)
    await benutzen(page)
    expect(m.anfragen).toEqual([])
  }
  await still()
  expect(await gespeichert(page)).toEqual({ cookies: [], ablage: [] })
  await page.goto('/')
  await antworten(page, 'Ja')
  await expect.poll(() => m.namen()).toContain('$pageview')
  // Was die deutsche Seite beim Verlassen noch sendet, zählt hier nicht
  await page.goto('/favicon.svg')
  await page.waitForTimeout(1_000)
  m.anfragen.length = 0
  await still()
  expect((await gespeichert(page)).cookies).toContain('statistik')
})

test('Nach Nein: nur die Entscheidung gespeichert, keine Anfrage, keine neue Frage', async ({ page }) => {
  const m = await mitschreiben(page)
  await page.goto('/')
  await antworten(page, 'Nein')
  await expect(frage(page)).toBeHidden()
  await benutzen(page)
  await page.goto('/fristen')
  await expect(schalter(page)).toHaveText('Statistik')
  await expect(frage(page)).toBeHidden()
  await page.waitForTimeout(2_000)
  expect(m.anfragen).toEqual([])
  expect(await gespeichert(page)).toEqual({ cookies: ['statistik'], ablage: [] })
  expect((await page.context().cookies())[0]!.value).toMatch(/^nein\.\d+\.\d+$/)
})

test('Nach Ja: Seitenaufruf, eigene Ereignisse und Aufzeichnung, nach dem Widerruf ist Schluss', async ({ page }) => {
  const m = await mitschreiben(page, { einstellungenSpaeter: true })
  await page.goto('/')
  await antworten(page, 'Ja')
  await expect(frage(page)).toBeHidden()
  await expect.poll(m.namen, { timeout: 15_000 }).toContain('$pageview')
  // Die Aufzeichnung beginnt mit den Einstellungen und geht raus, sobald jemand die Seite benutzt. Danach nehmen Ereignisse den zweiten Weg.
  await expect.poll(async () => (await page.locator('h1').click(), m.namen()), { timeout: 15_000 }).toContain('$snapshot')
  await page.locator('.figur button:visible').click()
  await expect.poll(m.namen, { timeout: 15_000 }).toContain('bierdeckel_gedreht')

  const aufruf = m.ereignisse.find((e) => e.event === '$pageview')!.properties
  expect(aufruf).toMatchObject({ $process_person_profile: false, $geoip_disable: true, test: true })
  expect(m.ereignisse.filter((e) => /identify|\$set/.test(e.event))).toEqual([])
  // Andere Wege lässt der Worker nicht durch, und die üblichen von PostHog sperren Werbeblocker.
  expect([...new Set(m.anfragen.filter((a) => a.startsWith('/m/')))].sort()).toEqual(['/m/aufzeichnung', '/m/einstellungen', '/m/erste', '/m/weitere'])
  // Die Kennung bleibt im Browser und reist nie als Cookie mit.
  expect((await gespeichert(page)).cookies).toEqual(['statistik'])

  await expect(schalter(page)).toHaveText('Statistik ausschalten')
  await page.locator('.figur button:visible').click()
  await schalter(page).click()
  await expect(schalter(page)).toHaveText('Statistik ist aus')
  const danach = { cookies: ['statistik'], ablage: [] }
  expect(await gespeichert(page)).toEqual(danach)
  const bisher = m.anfragen.length
  await benutzen(page)
  expect(await gespeichert(page)).toEqual(danach)
  await page.goto('/warum')
  await page.waitForTimeout(3_000)
  expect(m.anfragen.slice(bisher)).toEqual([])
  expect(await gespeichert(page)).toEqual(danach)
  await expect(frage(page)).toBeHidden()
})

test('Eigene Ereignisse mit sprechenden Namen', async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: 'statistik', value: `ja.1.${Math.floor(Date.now() / 864e5)}`, url: baseURL! }])
  const m = await mitschreiben(page)
  // Jeweils abwarten: Was erst beim Verlassen der Seite rausgeht, kann Playwright nicht lesen.
  const kommt = (event: string, properties = {}) => expect.poll(() => m.ereignisse, { timeout: 15_000 }).toContainEqual(expect.objectContaining({ event, properties: expect.objectContaining(properties) }))
  const bereit = (pfad: string) => expect.poll(() => m.ereignisse.some((e) => e.event === '$pageview' && new URL(e.properties.$current_url).pathname === pfad), { timeout: 15_000 }).toBe(true)
  // Links sollen nur zählen, nicht wegführen
  const bleiben = () => page.evaluate(() => addEventListener('click', (k) => (k.target as Element).closest('a') && k.preventDefault()))

  // Teilen gibt es nicht in jedem Browser, und das Fenster dazu soll nicht aufgehen
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: async () => {}, configurable: true }))
  await page.goto('/')
  await bereit('/')
  await bleiben()
  // Am Handy gibt es das Wort zum Kopieren nicht.
  const wort = page.locator('.auftrag .kopieren')
  if (await wort.isVisible()) {
    await wort.click()
    await kommt('prompt_kopiert')
  }
  // Am Handy gibt es statt der Links den Knopf zum Teilen, aber nur, wenn der Browser teilen kann.
  const senden = page.getByRole('button', { name: 'An deinen Rechner schicken' })
  for (const [ort, stelle] of [['.start', 'oben'], ['.auftrag', 'unten']] as const) {
    const agent = page.locator(`${ort} [data-agent]:visible`).first()
    const ziel = (await agent.getAttribute('data-cloud')) === null ? 'rechner' : 'cloud'
    await agent.click()
    await kommt('agent_angeklickt', { agent: 'Claude Code', stelle, ziel })
  }
  if (await senden.isVisible()) {
    await senden.click()
    await kommt('an_rechner_geschickt', { stelle: 'unten' })
    await page.locator('.start [data-senden]').first().click()
    await kommt('an_rechner_geschickt', { stelle: 'oben', agent: 'Codex' })
  }
  // Der Link zum Plugin fehlt am Handy. Das gemeldete Ziel zeigt, welcher Link es war.
  const github = page.locator('main a[href^="https://github.com/hecker/steuer"]:visible').first()
  const ziel = (await github.getAttribute('href'))!
  await github.click()
  await kommt('github_angeklickt', { ziel })
  // Klicks melden nie den Text des Prompts, auch nicht verschlüsselt aus den Links.
  const klicks = m.ereignisse.filter((e) => e.event !== '$snapshot').map((e) => decodeURIComponent(JSON.stringify(e).replaceAll('%"', '')))
  expect(klicks.filter((e) => e.includes('Sende nichts ab') || e.includes('AGENTS.md'))).toEqual([])
  await page.goto('/vorlagen/rechnung-mit-umsatzsteuer')
  await bereit('/vorlagen/rechnung-mit-umsatzsteuer')
  await bleiben()
  await page.locator('.downloads a').first().click()
  await kommt('vorlage_heruntergeladen', { datei: expect.stringMatching(/^rechnung-mit-umsatzsteuer.*\.\w+$/) })
  await page.goto('/warum')
  await bereit('/warum')
  await page.locator('[aria-controls$="-karikatur"]').focus()
  await page.keyboard.press('Enter')
  await page.locator('[aria-controls$="-karikatur"]').click()
  await kommt('merz_kopf_angesehen')
})

test('Ein Ratgeber gilt erst nach einer halben Minute und unten als gelesen', async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: 'statistik', value: `ja.1.${Math.floor(Date.now() / 864e5)}`, url: baseURL! }])
  const m = await mitschreiben(page)
  await page.clock.install()
  await page.goto('/ratgeber/euer-selber-machen#quellen')
  await expect.poll(m.namen, { timeout: 15_000 }).toContain('$pageview')
  await page.clock.runFor(15_000)
  await page.waitForTimeout(500)
  expect(m.namen()).not.toContain('ratgeber_gelesen')
  await page.clock.runFor(20_000)
  await expect.poll(m.namen, { timeout: 15_000 }).toContain('ratgeber_gelesen')
  expect(m.ereignisse.find((e) => e.event === 'ratgeber_gelesen')!.properties.ratgeber).toBe('euer-selber-machen')
})

test('Widerruf wirkt auch in anderen offenen Tabs', async ({ page }) => {
  const m = await mitschreiben(page)
  await page.goto('/')
  await antworten(page, 'Ja')
  await expect.poll(m.namen, { timeout: 15_000 }).toContain('$pageview')
  const zweiter = await page.context().newPage()
  await zweiter.goto('/fristen')
  await expect.poll(() => m.namen().filter((n) => n === '$pageview').length, { timeout: 15_000 }).toBe(2)
  await zweiter.locator('.statistik-schalter').click()
  await page.waitForTimeout(500)
  const bisher = m.anfragen.length
  await benutzen(page)
  expect(m.anfragen.slice(bisher)).toEqual([])
  expect((await gespeichert(page)).ablage).toEqual([])
})

test('Widerruf wirkt in anderen Tabs auch, wenn der neue Cookie dort erst später zu lesen ist', async ({ page }) => {
  // Jeder Tab läuft in einem eigenen Prozess. WebKit meldet die Änderung am Speicher manchmal, bevor der Cookie ankommt.
  await page.addInitScript(() => {
    const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!
    let alt: string | undefined
    addEventListener('storage', () => {
      if (!cookie.get!.call(document).includes('statistik=nein')) return
      alt ??= cookie.get!.call(document).replace('statistik=nein', 'statistik=ja')
    }, { capture: true })
    Object.defineProperty(document, 'cookie', { get: () => alt ?? cookie.get!.call(document), set: (wert) => cookie.set!.call(document, wert) })
  })
  const m = await mitschreiben(page)
  await page.goto('/')
  await antworten(page, 'Ja')
  await expect.poll(m.namen, { timeout: 15_000 }).toContain('$pageview')
  const zweiter = await page.context().newPage()
  await zweiter.goto('/fristen')
  await expect.poll(() => m.namen().filter((n) => n === '$pageview').length, { timeout: 15_000 }).toBe(2)
  // Das liegt beim Widerruf noch in der Warteschlange und darf nicht mehr raus.
  await page.locator('.figur button:visible').click()
  await zweiter.locator('.statistik-schalter').click()
  const bisher = m.anfragen.length
  await benutzen(page)
  expect(m.anfragen.slice(bisher)).toEqual([])
  expect(m.namen()).not.toContain('bierdeckel_gedreht')
  expect((await gespeichert(page)).ablage).toEqual([])
})

for (const [name, wert] of [['globalPrivacyControl', true], ['doNotTrack', '1']] as const)
  test(`${name} gilt als Nein, ohne Frage`, async ({ page }) => {
    await page.addInitScript(([n, w]) => Object.defineProperty(navigator, n as string, { get: () => w }), [name, wert])
    const m = await mitschreiben(page)
    await page.goto('/')
    await page.waitForTimeout(3_000)
    await expect(frage(page)).toBeHidden()
    await expect(schalter(page)).toBeHidden()
    expect(m.anfragen).toEqual([])
    expect(await gespeichert(page)).toEqual({ cookies: [], ablage: [] })
  })

test('Nach 180 Tagen oder für einen neuen Zweck fragt die Seite wieder, früher nicht', async ({ page, baseURL }) => {
  const heute = Math.floor(Date.now() / 864e5)
  for (const [value, offen] of [[`nein.1.${heute - 179}`, false], [`nein.0.${heute}`, false], [`nein.1.${heute - 180}`, true], [`ja.0.${heute}`, true]] as const) {
    await page.context().clearCookies()
    await page.context().addCookies([{ name: 'statistik', value, url: baseURL! }])
    await page.goto('/fristen')
    // Der Link in der Fußzeile erscheint mit demselben Skript
    await expect(schalter(page)).toBeVisible()
    expect(await frage(page).isVisible(), value).toBe(offen)
  }
})

test('Die Frage ist klein, gleichwertig und verdeckt am Ende nichts', async ({ page }) => {
  const { width: breit } = page.viewportSize()!
  // 550 px hoch: kleines Handy mit eingeblendeter Adressleiste
  for (const [width, height] of breit < 700 ? [[320, 454], [320, 568], [360, 640], [390, 664], [430, 740]] as const : [[1440, 900], [1024, 700], [768, 900]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(frage(page)).toBeVisible()
    const kasten = (await frage(page).boundingBox())!
    const [ja, nein] = await Promise.all((['Ja', 'Nein'] as const).map((n) => frage(page).getByRole('button', { name: n, exact: true }).boundingBox()))
    for (const mass of ['width', 'height', 'y'] as const) expect(ja![mass]).toBeCloseTo(nein![mass], 1)
    const stil = (n: string) => frage(page).getByRole('button', { name: n, exact: true }).evaluate((e) => (({ color, backgroundColor, borderColor, font }) => [color, backgroundColor, borderColor, font])(getComputedStyle(e)))
    expect(await stil('Ja')).toEqual(await stil('Nein'))
    if (process.env.ZEIGEN) console.log(width, height, JSON.stringify(kasten), ja!.width, ja!.height)
    expect(kasten.x).toBeGreaterThanOrEqual(0)
    expect(kasten.x + kasten.width).toBeLessThanOrEqual(width)
    expect(kasten.y + kasten.height).toBeLessThanOrEqual(height)
    expect(kasten.height).toBeLessThanOrEqual(width < 700 ? 130 : 210)
    if (width < 700) expect(ja!.height).toBeGreaterThanOrEqual(44)
    // Jeder Knopf und Link im Abschnitt „Ausprobieren“ bleibt beim Ansteuern frei.
    const verdeckt = await page.locator('.auftrag :is(a, button)').evaluateAll((alle) =>
      alle.filter((e) => (e as HTMLElement).offsetParent).filter((e) => {
        e.scrollIntoView({ block: 'nearest' })
        const k = e.getBoundingClientRect()
        return [k.top + 2, k.bottom - 2].some((y) => !e.contains(document.elementFromPoint(k.left + k.width / 2, y)))
      }).map((e) => e.textContent!.trim()),
    )
    expect(verdeckt, `${width} px`).toEqual([])
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    const letzter = await page.locator('.fuss a, .fuss button').evaluateAll((e) => Math.max(...e.map((x) => x.getBoundingClientRect().bottom)))
    expect(letzter, `${width} px: Fußzeile frei`).toBeLessThanOrEqual((await frage(page).boundingBox())!.y)
  }
})

test('Mit der Tastatur: zuerst erreichbar, danach geht es im Inhalt weiter', async ({ page }) => {
  await page.goto('/fristen')
  await frage(page).getByRole('button', { name: 'Nein' }).focus()
  await page.keyboard.press('Enter')
  await expect(frage(page)).toBeHidden()
  await expect(page.locator('#inhalt')).toBeFocused()
  await schalter(page).focus()
  await page.keyboard.press('Enter')
  await expect(frage(page).getByRole('button', { name: 'Ja' })).toBeFocused()
})
