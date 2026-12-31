import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const text = readFileSync('src/lib/auftrag.txt', 'utf8').replaceAll('\r\n', '\n').trim()

/** Steht vor dem Skript der Seite und merkt sich, was kopiert würde. So hängt der Test nicht an den Rechten des Browsers. */
const ablage = (geht: boolean) =>
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (t: string) => (geht ? void ((window as any).kopiert = t) : Promise.reject(new Error('nein'))) },
  })

test('Auftrag kopieren mit der Tastatur, mit Rückmeldung', async ({ page }) => {
  await page.addInitScript(ablage, true)
  await page.goto('/')
  const kasten = page.getByRole('group', { name: 'Auftrag für deinen KI-Agenten' })
  const knopf = kasten.getByRole('button', { name: 'Kopieren' })
  await knopf.focus()
  await page.keyboard.press('Enter')
  await expect(kasten.getByRole('button')).toHaveText('Kopiert')
  await expect(kasten.getByRole('status')).toHaveText('Jetzt in deinen KI-Agenten einfügen.')
  expect(await page.evaluate(() => (window as any).kopiert)).toBe(text)
  await expect(knopf).toBeVisible({ timeout: 8_000 })
})

test('Ohne Zwischenablage wird der Auftrag markiert', async ({ page }) => {
  await page.addInitScript(ablage, false)
  await page.goto('/')
  await page.locator('.auftrag button').click()
  await expect(page.locator('.auftrag [role=status]')).toContainText('markiert')
  expect((await page.evaluate(() => getSelection()!.toString())).replace(/\n+/g, '\n').trim()).toBe(text)
})

test('Nichts auf der Startseite ist abgeschnitten', async ({ page }) => {
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const zuBreit = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main section, main section *')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => `${e.tagName}.${e.className}`),
    )
    expect(zuBreit, `${width} px`).toEqual([])
  }
})

test('Ohne JavaScript fehlt der Knopf, der Auftrag bleibt', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false })
  await page.goto('/')
  await expect(page.locator('.auftrag')).toContainText('AGENTS.md')
  await expect(page.locator('.auftrag button')).toBeHidden()
  await page.close()
})
