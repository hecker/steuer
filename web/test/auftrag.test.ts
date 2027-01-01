import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { agenten } from '../src/lib/agenten'

const text = readFileSync('src/lib/auftrag.txt', 'utf8').replaceAll('\r\n', '\n').trim()

/** Steht vor dem Skript der Seite und merkt sich, was kopiert und geteilt würde. So hängt der Test nicht an den Rechten des Browsers. */
const ablage = (geht: boolean) => {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (t: string) => (geht ? void ((window as any).kopiert = t) : Promise.reject(new Error('nein'))) },
  })
  Object.defineProperty(navigator, 'share', { value: async (d: ShareData) => void ((window as any).geteilt = d) })
  // Der Test soll keinen Agenten starten
  addEventListener('click', (e) => (e.target as Element).closest('[data-agent]') && e.preventDefault())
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
  const links = page.locator('[data-agent]')
  await expect(links).toHaveCount(agenten.length)
  for (const [i, a] of agenten.entries()) {
    await expect(links.nth(i)).toHaveAttribute('href', a.link(text))
    await links.nth(i).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.auftrag [role=status]')).toContainText(`Öffnet sich ${a.name}?`)
    await expect(page.locator('.auftrag [role=status]')).toContainText('schon kopiert')
    await expect(page.locator('[data-fertig]')).toHaveAttribute('data-agent', a.name)
  }
  expect(await kopiert(page)).toBe(text)
})

test('Das Wort „Prompt“ zeigt den Auftrag und kopiert ihn, auch mit der Tastatur', async ({ page }) => {
  test.skip(amHandy(), 'am Handy ohne Prompt')
  await page.addInitScript(ablage, true)
  await page.goto('/')
  const wort = page.getByRole('button', { name: 'Prompt ansehen und kopieren' })
  await expect(wort).toHaveText('Prompt')
  await expect(page.locator('[data-auftrag]')).toBeHidden()
  await wort.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-auftrag]')).toBeVisible()
  await expect(wort).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.auftrag [role=status]')).toContainText('Kopiert.')
  await expect(page.locator('.auftrag [role=status]')).toContainText('füg den Prompt ein')
  expect(await kopiert(page)).toBe(text)
})

test('Ohne Zwischenablage wird der Auftrag gezeigt und markiert', async ({ page }) => {
  test.skip(amHandy(), 'am Handy ohne Prompt')
  await page.addInitScript(ablage, false)
  await page.goto('/')
  await expect(page.locator('[data-auftrag]')).toBeHidden()
  // Der Klick auf einen Agenten zeigt den Prompt zum Kopieren von Hand
  await page.locator('[data-agent]').first().click()
  await expect(page.locator('.auftrag [role=status]')).toContainText('Sonst kopier ihn von hier.')
  await expect(page.locator('[data-fertig]')).toHaveCount(0)
  await expect(page.locator('[data-auftrag]')).toBeVisible()
  await page.locator('.kopieren').click()
  await expect(page.locator('.auftrag [role=status]')).toContainText('markiert')
  expect((await page.evaluate(() => getSelection()!.toString())).replace(/\n+/g, '\n').trim()).toBe(text)
})

test('Am Handy: teilen statt toter Links', async ({ page }) => {
  await page.addInitScript(ablage, true)
  await page.goto('/')
  const senden = page.getByRole('button', { name: 'An deinen Rechner schicken' })
  // Firefox kennt die Medienabfrage für Finger im Test nicht
  if (!(await page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches))) return expect(senden).toBeHidden()
  await expect(page.locator('.agenten')).toBeHidden()
  await expect(page.locator('.kopieren')).toBeHidden()
  await expect(page.locator('.reihe .logo')).toHaveCount(5)
  await expect(page.locator('.reihe')).toBeVisible()
  // groß genug für den Finger
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    for (const e of await page.locator('.kopf a:visible, .auftrag button:visible').all()) expect((await e.boundingBox())!.height).toBeGreaterThanOrEqual(43.5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    // Name und Menü in einer Zeile
    expect((await page.locator('.kopf').boundingBox())!.height).toBeLessThan(110)
  }
  await senden.click()
  expect(await page.evaluate(() => (window as any).geteilt.url)).toMatch(/\/#ausprobieren$/)
})

test('Nichts auf der Startseite ist abgeschnitten', async ({ page }) => {
  for (const width of [1440, 768, 430, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    if (!amHandy()) await page.locator('.auftrag .kopieren').click()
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
    await expect(page.locator('[data-agent]').first()).toHaveAttribute('href', /^claude-cli:/)
    await expect(page.locator('[data-auftrag]')).toContainText('AGENTS.md')
    await expect(page.locator('[data-auftrag]')).toBeVisible()
  }
  await page.close()
})
