import { expect, test, type Page } from '@playwright/test'
import { logos } from '../src/lib/logos'

/** Heller und dunkler Modus: genug Kontrast, dieselben Rollen, sofortiges Umschalten. */
const SEITEN = ['/', '/en', '/ratgeber', '/ratgeber/euer-selber-machen', '/fristen', '/vorlagen', '/vorlagen/rechnung-mit-umsatzsteuer', '/warum', '/design', '/impressum', '/datenschutz', '/gibt-es-nicht']
/** Logos anderer Anbieter behalten deren Schwarz und Weiß. */
const LOGOS = Object.values(logos).flatMap((l) => l.farben).filter((f) => f.startsWith('#'))
const ROLLEN = ['grund', 'text', 'leise', 'linie', 'akzent', 'strich', 'strich-leise', 'kontur']

/** Kleinster Kontrast von sichtbarem Text zum Hintergrund und alle benutzten Farben, die keiner Rolle gehören. Die Farbfelder auf /design (`.feld`) zeigen beide Modi und zählen nicht. */
const messen = ([rollen, logos]: [string[], string[]]) => {
  const zahlen = (f: string) => (f.match(/[\d.]+/g) ?? []).map(Number)
  const hell = (f: string) => {
    const [r, g, b] = zahlen(f).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const kontrast = (a: string, b: string) => {
    const [x, y] = [hell(a), hell(b)].sort((p, q) => q - p) as [number, number]
    return (x + 0.05) / (y + 0.05)
  }
  const probe = document.body.appendChild(document.createElement('i'))
  const farbe = Object.fromEntries(rollen.map((r) => [r, ((probe.style.color = `var(--${r})`), getComputedStyle(probe).color)]))
  const logofarben = new Set(logos.map((f) => ((probe.style.color = f), getComputedStyle(probe).color)))
  probe.remove()
  const erlaubt = new Set(Object.values(farbe))
  const fremd = new Set<string>()
  let kleinster = { wert: 99, text: '' }
  for (const e of document.querySelectorAll<HTMLElement>('body, body *')) {
    const s = getComputedStyle(e)
    const svg = e instanceof SVGElement
    for (const f of svg ? [s.stroke, s.fill] : [s.color, s.backgroundColor])
      if (f.startsWith('rgb') && !/, 0\)$/.test(f) && !erlaubt.has(f) && !(logofarben.has(f) && e.closest('.logo')) && !e.matches('.feld') && e.tagName !== 'svg' && e.tagName !== 'g') fremd.add(`${e.tagName}.${e.getAttribute('class')} ${f}`)
    if (svg || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || ['SCRIPT', 'STYLE'].includes(e.tagName)) continue
    let dahinter: Element | null = e
    while (dahinter && /, 0\)$/.test(getComputedStyle(dahinter).backgroundColor)) dahinter = dahinter.parentElement
    const wert = kontrast(s.color, dahinter ? getComputedStyle(dahinter).backgroundColor : farbe.grund!)
    if (wert < kleinster.wert) kleinster = { wert, text: e.textContent!.trim().slice(0, 40) }
  }
  return {
    kleinster,
    fremd: [...fremd],
    grund: getComputedStyle(document.documentElement).colorScheme && farbe.grund,
    rollen: Object.fromEntries(rollen.map((r) => [r, +kontrast(farbe[r]!, farbe.grund!).toFixed(2)])),
  }
}

for (const colorScheme of ['light', 'dark'] as const)
  test(`Kontrast und Farben ${colorScheme}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'chromium-computer', 'nur einmal')
    await page.emulateMedia({ colorScheme })
    for (const pfad of SEITEN) {
      await page.goto(pfad)
      const w = await page.evaluate(messen, [ROLLEN, LOGOS] as [string[], string[]])
      if (process.env.ZEIGEN) console.log(colorScheme, pfad, JSON.stringify(w))
      expect(w.kleinster.wert, `${pfad}: ${w.kleinster.text}`).toBeGreaterThanOrEqual(4.5)
      expect(w.fremd, `${pfad}: Farben ohne Rolle`).toEqual([])
      // Fokus und Zeichnung brauchen 3:1
      expect(w.rollen.akzent).toBeGreaterThanOrEqual(4.5)
      expect(w.rollen.strich).toBeGreaterThanOrEqual(3)
    }
  })

const alleFarben = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('html, body, body *')].map((e) => {
      const s = getComputedStyle(e)
      return [e.tagName, s.color, s.backgroundColor, s.borderTopColor, s.stroke, s.fill, s.filter, s.textDecorationColor].join(' ')
    }),
  )

test('Umschalten bei offener Seite', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  // Auch Striche, die erst eine Drehung erzeugt, müssen mitwechseln.
  const knopf = page.locator('.figur button:visible')
  await knopf.click()
  await page.waitForTimeout(1_500)
  const hell = await alleFarben(page)
  await page.emulateMedia({ colorScheme: 'dark' })
  const dunkel = await alleFarben(page)
  expect(dunkel).not.toEqual(hell)
  await page.emulateMedia({ colorScheme: 'light' })
  expect(await alleFarben(page)).toEqual(hell)

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await knopf.click()
  await page.waitForTimeout(1_500)
  expect(await alleFarben(page), 'umgeschaltet sieht aus wie frisch geladen').toEqual(dunkel)
})

test('Gedruckt wird hell und ohne die Frage zur Statistik', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/fristen')
  await expect(page.locator('.statistik')).toBeVisible()
  await page.emulateMedia({ colorScheme: 'dark', media: 'print' })
  await expect(page.locator('.statistik')).toBeHidden()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(27, 27, 31)')
})

test('Bild der App passt zum Modus, geladen wird nur eins', async ({ page }) => {
  const geladen: string[] = []
  page.on('request', (a) => void (/\/app-/.test(a.url()) && geladen.push(a.url())))
  const bild = page.locator('.bild')
  const quelle = () => bild.evaluate((b: HTMLImageElement) => b.currentSrc)
  const groesse = () => bild.evaluate((b) => [b.clientWidth, b.clientHeight])
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.goto('about:blank')
    geladen.length = 0
    await page.emulateMedia({ colorScheme })
    await page.goto('/')
    await bild.scrollIntoViewIfNeeded()
    await expect.poll(() => bild.evaluate((b: HTMLImageElement) => b.complete && b.naturalWidth > 0)).toBe(true)
    expect((await quelle()).includes('dunkel')).toBe(colorScheme === 'dark')
    expect([...new Set(geladen)]).toEqual([await quelle()])
  }
  // Umschalten bei offener Seite tauscht das Bild, ohne dass sich etwas verschiebt
  const vorher = await groesse()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(quelle).not.toContain('dunkel')
  expect(await groesse()).toEqual(vorher)
})
