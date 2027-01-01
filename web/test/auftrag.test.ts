import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { agenten, jeLogo } from '../src/lib/agenten'

const lies = (datei: string) => readFileSync(datei, 'utf8').replaceAll('\r\n', '\n').trim()
const textHandy = lies('src/lib/auftrag-handy.txt')
const text = lies('src/lib/auftrag.txt')

/** Steht vor dem Skript der Seite und merkt sich, was kopiert und geteilt würde. So hängt der Test nicht an den Rechten des Browsers. */
const ablage = (geht: boolean) => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (t: string) => (geht ? void ((window as any).kopiert = t) : Promise.reject(new Error('nein'))) },
  })
  Object.defineProperty(navigator, 'share', { value: async (d: ShareData) => void ((window as any).geteilt = d) })
  // Der Test soll keinen Agenten starten
  addEventListener('click', (e) => (e.target as Element).closest('[data-agent]:not([data-cloud])') && e.preventDefault())
}
const kopiert = (page: Page) => page.evaluate(() => (window as any).kopiert)
const amHandy = () => test.info().project.name.endsWith('handy')

test('Jeder Link trägt genau den Auftrag, mit dem Protokoll des Agenten', async () => {
  test.skip(test.info().project.name !== 'chromium-computer', 'nur einmal')
  const PROTOKOLL: Record<string, string> = { 'Claude Code': 'claude-cli:', 'Claude Desktop': 'claude:', Codex: 'codex:', 'Grok Build': 'cursor:', Antigravity: 'antigravity:', 'VS Code': 'vscode:' }
  expect(agenten.map((a) => a.name)).toEqual(Object.keys(PROTOKOLL))
  for (const a of agenten) {
    const link = new URL(a.link(text))
    expect(link.protocol).toBe(PROTOKOLL[a.name])
    // Nur der Text, nichts zum Ausführen und kein Ordner
    expect([...link.searchParams.values()], a.name).toEqual([text])
    // die engste Grenze der Anbieter
    expect(a.link(text).length, a.name).toBeLessThan(5_000)
    if (a.web) {
      const web = new URL(a.web(text))
      expect(web.protocol).toBe('https:')
      const [wert] = [...web.searchParams.values()]
      expect(wert === text || wert === a.link(text), a.name).toBe(true)
    }
  }
})

test('Agent anklicken: Der Auftrag ist auch kopiert, und da steht, was zu tun ist', async ({ page }) => {
  test.skip(amHandy(), 'am Handy ohne Links')
  await page.addInitScript(ablage, true)
  await page.goto('/')
  const links = page.locator('.agenten [data-agent]')
  await expect(links).toHaveCount(agenten.length)
  for (const [i, a] of agenten.entries()) {
    await expect(links.nth(i)).toHaveAttribute('href', a.link(text))
    await links.nth(i).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.auftrag .meldung')).toContainText(`Öffnet sich ${a.name}?`)
    await expect(page.locator('.auftrag .meldung')).toContainText('schon kopiert')
    await expect(page.locator('[data-fertig]')).toHaveAttribute('data-agent', a.name)
  }
  expect(await kopiert(page)).toBe(text)
})

test('Logos im Kopf: öffnen denselben Agenten wie unten, mit Namen, groß genug und mit Meldung daneben', async ({ page }) => {
  test.skip(amHandy(), 'am Handy ohne Links')
  await page.addInitScript(ablage, true)
  await page.goto('/')
  const reihe = page.locator('.start')
  await expect(reihe.getByRole('link')).toHaveCount(5)
  await expect(page.locator('[data-cloud]:visible, [data-senden]:visible')).toHaveCount(0)
  expect(jeLogo.map((a) => a.name)).toEqual(['Claude Code', 'Codex', 'Grok Build', 'Antigravity', 'VS Code'])
  for (const a of jeLogo) {
    const logo = reihe.getByRole('link', { name: `In ${a.name} öffnen`, exact: true })
    await expect(logo).toHaveAttribute('title', `In ${a.name} öffnen`)
    await expect(logo).toHaveAttribute('href', (await page.locator(`.agenten [data-agent="${a.name}"]`).getAttribute('href'))!)
    await logo.focus()
    await page.keyboard.press('Enter')
    await expect(reihe.locator('.meldung')).toContainText(`Öffnet sich ${a.name}?`)
    await expect(reihe.locator('.meldung')).toContainText('schon kopiert')
    await expect(page.locator('.auftrag .meldung')).toHaveText('')
  }
  expect(await kopiert(page)).toBe(text)
  // Der Text davor ist kein Link.
  const vorher = page.url()
  await reihe.getByText('Mit deinem KI-Agenten starten').click()
  expect(page.url()).toBe(vorher)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const kaesten = await Promise.all((await reihe.getByRole('link').all()).map(async (e) => (await e.boundingBox())!))
    for (const [i, k] of kaesten.entries()) {
      expect(Math.min(k.width, k.height)).toBeGreaterThanOrEqual(43.9)
      expect(k.y).toBeCloseTo(kaesten[0]!.y, 0)
      if (i) expect(k.x).toBeGreaterThanOrEqual(kaesten[i - 1]!.x + 43.9)
    }
  }
})

test('Logo im Kopf ohne Zwischenablage: Verweis auf den Text unten', async ({ page }) => {
  test.skip(amHandy(), 'am Handy ohne Links')
  await page.addInitScript(ablage, false)
  await page.goto('/')
  await page.locator('.start [data-agent]').first().click()
  await expect(page.locator('.start .meldung')).toContainText('Sonst kopier ihn unter Ausprobieren.')
  await expect(page.locator('[data-auftrag]')).toBeVisible()
  await page.locator('.start .meldung a').click()
  await expect(page).toHaveURL(/#ausprobieren$/)
})

test('Das Wort „Prompt“ kopiert den Auftrag, auch mit der Tastatur', async ({ page }) => {
  test.skip(amHandy(), 'am Handy ohne Prompt')
  await page.addInitScript(ablage, true)
  await page.goto('/')
  const wort = page.getByRole('button', { name: 'Prompt kopieren' })
  await expect(wort).toHaveText('Prompt')
  await expect(page.locator('.blase')).toHaveCSS('opacity', '0')
  await wort.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.blase [role=status]')).toHaveText('kopiert')
  await expect(page.locator('.blase')).toHaveCSS('opacity', '1')
  expect(await kopiert(page)).toBe(text)
  // Der Text bleibt zu, und der Satz springt nicht
  await expect(page.locator('[data-auftrag]')).toBeHidden()
  await expect(page.locator('.blase [role=status]')).toHaveText('', { timeout: 4_000 })
})

test('Ohne Zwischenablage wird der Auftrag gezeigt und markiert', async ({ page }) => {
  test.skip(amHandy(), 'am Handy ohne Prompt')
  await page.addInitScript(ablage, false)
  await page.goto('/')
  await expect(page.locator('[data-auftrag]')).toBeHidden()
  // Der Klick auf einen Agenten zeigt den Prompt zum Kopieren von Hand
  await page.locator('.agenten [data-agent]').first().click()
  await expect(page.locator('.auftrag .meldung')).toContainText('Sonst kopier ihn von hier.')
  await expect(page.locator('[data-fertig]')).toHaveCount(0)
  await expect(page.locator('[data-auftrag]')).toBeVisible()
  await page.locator('.kopieren').click()
  await expect(page.locator('.auftrag .meldung')).toContainText('markiert')
  expect((await page.evaluate(() => getSelection()!.toString())).replace(/\n+/g, '\n').trim()).toBe(text)
})

test('Am Handy: Claude in der Cloud, sonst teilen statt toter Links', async ({ page }) => {
  await page.addInitScript(ablage, true)
  await page.goto('/')
  const senden = page.getByRole('button', { name: 'An deinen Rechner schicken' })
  // Firefox kennt die Medienabfrage für Finger im Test nicht
  if (!(await page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches))) return expect(senden).toBeHidden()
  await expect(page.locator('.agenten')).toBeHidden()
  await expect(page.locator('[data-agent]:not([data-cloud]):visible')).toHaveCount(0)
  const claude = new URL((await page.locator('.start [data-cloud]').getAttribute('href'))!)
  expect(claude.origin + claude.pathname).toBe('https://claude.ai/code/new')
  expect([...claude.searchParams]).toEqual([['repo', 'hecker/steuer'], ['q', textHandy]])
  expect(claude.search).not.toContain('+')
  expect(textHandy).not.toContain('auf meinem Rechner ein')
  await expect(page.locator('.reihe a')).toHaveAttribute('href', claude.href)
  await expect(page.locator('.start li a:visible')).toHaveCount(5)
  for (const a of jeLogo.slice(1)) {
    await page.evaluate(() => delete (window as any).geteilt)
    await page.locator(`.start [data-senden="${a.name}"]`).click()
    expect(await page.evaluate(() => (window as any).geteilt?.url), a.name).toMatch(/\/#ausprobieren$/)
  }
  await expect(page.locator('.kopieren')).toBeHidden()
  await expect(page.locator('.reihe .logo')).toHaveCount(5)
  await expect(page.locator('.reihe')).toBeVisible()
  // groß genug für den Finger
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    for (const e of await page.locator('.kopf a:visible, .auftrag button:visible, .start li a:visible, .reihe a').all()) expect((await e.boundingBox())!.height).toBeGreaterThanOrEqual(43.5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    // Name und Menü in einer Zeile
    expect((await page.locator('.kopf').boundingBox())!.height).toBeLessThan(110)
  }
  await senden.click()
  expect(await page.evaluate(() => (window as any).geteilt.url)).toMatch(/\/#ausprobieren$/)
  // Ein echter Tipp ruft die Adresse auf, oben und unten. Nach außen geht dabei nichts.
  await page.route('https://claude.ai/**', (weg) => weg.fulfill({ contentType: 'text/html', body: 'Claude' }))
  for (const ort of ['.start', '.reihe']) {
    await page.goto('/')
    await page.locator(`${ort} [data-cloud]`).tap()
    await page.waitForURL(claude.href)
  }
})

test('Nichts auf der Startseite ist abgeschnitten', async ({ page }) => {
  for (const width of [1440, 768, 430, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const zuBreit = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main section, main section *')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => `${e.tagName}.${e.className}`),
    )
    expect(zuBreit, `${width} px`).toEqual([])
  }
})

test('Ohne JavaScript bleiben Links und Auftrag, die Knöpfe fehlen', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'An deinen Rechner schicken' })).toBeHidden()
  if (!amHandy()) {
    for (const ort of ['.start', '.agenten']) await expect(page.locator(`${ort} [data-agent]`).first()).toHaveAttribute('href', /^claude-cli:/)
    await expect(page.locator('[data-auftrag]')).toContainText('AGENTS.md')
    await expect(page.locator('[data-auftrag]')).toBeVisible()
  }
  await page.close()
})

test('Englische Seite: derselbe Baustein mit englischem Prompt und englischen Meldungen', async ({ page }) => {
  const englisch = lies('src/lib/auftrag-en.txt'), englischHandy = lies('src/lib/auftrag-handy-en.txt')
  for (const a of agenten) expect(a.link(englisch).length, a.name).toBeLessThan(5_000)
  await page.addInitScript(ablage, true)
  await page.goto('/en')
  for (const ort of ['.start', '.reihe']) expect(new URL((await page.locator(`${ort} [data-cloud]`).getAttribute('href'))!).searchParams.get('q')).toBe(englischHandy)
  for (const [i, a] of agenten.entries()) await expect(page.locator('.agenten a').nth(i)).toHaveAttribute('href', a.link(englisch))
  // Was Vorlesegeräte sagen, auch nach dem Umdrehen des Deckels
  const deckel = page.locator('.figur button:visible')
  await expect(deckel).toHaveAccessibleName(/^Sum on the beer coaster, in German: Umsatzsteuer 380/)
  await deckel.click()
  await expect(deckel).toHaveAccessibleName(/^Sum on the beer coaster, in German: Einnahmen 4200/)
  await expect(page.getByRole('region', { name: 'Statistics' }).getByRole('button')).toHaveText(['Yes', 'No'])
  await page.getByRole('button', { name: 'No', exact: true }).click()
  await expect(page.locator('.statistik-schalter')).toHaveText('Statistics')
  await expect(page.locator('.fuss').getByRole('link', { name: 'Deutsch' })).toHaveAttribute('href', '/')
  if (await page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches)) {
    await page.getByRole('button', { name: 'Send to your computer' }).click()
    return expect(await page.evaluate(() => (window as any).geteilt.url)).toMatch(/\/en#try-it$/)
  }
  if (amHandy()) return
  await page.locator('.start').getByRole('link', { name: 'Open in Codex' }).click()
  await expect(page.locator('.start .meldung')).toHaveText('Did Codex open? Then read the prompt and send it. If it did not, paste the prompt yourself. It is already copied.')
  expect(await kopiert(page)).toBe(englisch)
  await page.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(page.locator('.blase [role=status]')).toHaveText('copied')
  await page.evaluate(() => Object.assign(navigator.clipboard, { writeText: () => Promise.reject(new Error('nein')) }))
  await page.locator('.start').getByRole('link', { name: 'Open in Codex' }).click()
  await expect(page.locator('.start .meldung')).toHaveText('Did Codex open? Then read the prompt and send it. If it did not, copy the prompt under Try it.')
  await expect(page.locator('.start .meldung a')).toHaveAttribute('href', '#try-it')
})
