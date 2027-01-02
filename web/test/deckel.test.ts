import { expect, test, type Page } from '@playwright/test'

/**
 * Der Deckel dreht sich nur bei einem bewussten Klick, Tipp oder Tastendruck.
 * Gezählt wird am gezeichneten Bild: Wie oft steht der Deckel schmal zum Betrachter, und wie oft wechselt die Rechnung?
 */
const LANGE = !!process.env.LANG_FAELLE
const RUHE = LANGE ? 60_000 : 4_000
const istHandy = () => test.info().project.name.endsWith('handy')
const browser = () => test.info().project.name.split('-')[0]

interface Zaehler {
  wechsel: number
  kanten: number
  bewegt: number
}

const figur = (page: Page) => page.locator(istHandy() ? '.allein' : '.tresen')
const knopf = (page: Page) => figur(page).locator('button')

async function start(page: Page) {
  await page.goto('/')
  await expect(knopf(page)).toBeVisible()
  await page.evaluate(() => {
    const z = { wechsel: 0, kanten: 0, bewegt: 0 }
    ;(window as any).z = z
    for (const f of document.querySelectorAll('.figur')) {
      const sil = f.querySelector('.haupt')!
      const breite = () => {
        const b = (sil as SVGPathElement).getBBox()
        return b.width / b.height
      }
      let schmal = false
      const voll = breite()
      new MutationObserver(() => z.wechsel++).observe(f.querySelector('[data-t=zug]')!, { childList: true })
      new MutationObserver(() => {
        z.bewegt++
        const b = breite() / voll
        if (!schmal && b < 0.6) {
          schmal = true
          z.kanten++
        } else if (b > 0.75) schmal = false
      }).observe(sil, { attributes: true, attributeFilter: ['d'] })
    }
  })
}

/** Wartet eine Drehung ab, damit auch Nachlaufendes zählt, und schreibt die Zahl in den Bericht. */
async function drehungen(page: Page): Promise<Zaehler> {
  await page.waitForTimeout(2_200)
  const z: Zaehler = await page.evaluate(() => (window as any).z)
  console.log(`DREHUNGEN ${test.info().project.name} | ${test.info().title} | ${z.wechsel} (Kanten ${z.kanten}, Bilder ${z.bewegt})`)
  return z
}
const keine = async (page: Page) => expect(await drehungen(page)).toEqual({ wechsel: 0, kanten: 0, bewegt: 0 })
/** Jede Drehung wechselt genau einmal die Rechnung. Die Kante kann bei wenigen Bildern je Sekunde wie in der CI zwischen zwei Bilder fallen. */
const passt = (z: Zaehler) => (LANGE ? expect(z.kanten).toBe(z.wechsel) : expect(z.kanten).toBeLessThanOrEqual(z.wechsel))
const genau = async (page: Page, n: number) => {
  const z = await drehungen(page)
  expect(z.wechsel).toBe(n)
  passt(z)
}

const mitte = async (page: Page) => {
  const b = (await knopf(page).boundingBox())!
  return { ...b, x0: b.x + b.width / 2, y0: b.y + b.height / 2 }
}

/** Rollt mit dem Mausrad. WebKit kann das mit Berührung nicht, dort rollt die Seite selbst. */
async function rolle(page: Page, dy: number) {
  if (istHandy()) await page.evaluate((y) => scrollBy(0, y), dy)
  else await page.mouse.wheel(0, dy)
}

const tippe = async (page: Page) => {
  const m = await mitte(page)
  if (istHandy()) await page.touchscreen.tap(m.x0, m.y0)
  else await page.mouse.click(m.x0, m.y0)
}

test('nichts tun', async ({ page }) => {
  await start(page)
  await page.waitForTimeout(RUHE)
  await keine(page)
})

test('langsam rollen', async ({ page }) => {
  await start(page)
  // Der Zeiger bleibt stehen, die Seite läuft darunter durch.
  if (!istHandy()) await page.mouse.move(720, 620)
  const n = LANGE ? 60 : 25
  for (const dy of [40, -40]) for (let i = 0; i < n; i++) {
    await rolle(page, dy)
    await page.waitForTimeout(60)
  }
  await keine(page)
})

test('schnell rollen', async ({ page }) => {
  await start(page)
  if (!istHandy()) await page.mouse.move(720, 620)
  for (let i = 0; i < (LANGE ? 12 : 4); i++) {
    await rolle(page, i % 2 ? -2500 : 2500)
    await page.waitForTimeout(250)
  }
  await keine(page)
})

test('Maus kreuz und quer über Karte, Glas und Aufgaben', async ({ page }) => {
  test.skip(istHandy(), 'keine Maus')
  await start(page)
  const m = await mitte(page)
  for (let i = 0; i < (LANGE ? 60 : 15); i++)
    await page.mouse.move(m.x0 + Math.sin(i * 2.4) * 260, m.y0 + Math.cos(i * 1.7) * 160, { steps: 6 })
  for (const zeile of await page.locator('main > section:first-of-type .paare > div').all()) {
    await zeile.scrollIntoViewIfNeeded()
    await zeile.hover()
    await page.waitForTimeout(200)
  }
  await keine(page)
})

test('Maus steht am Kartenrand', async ({ page }) => {
  test.skip(istHandy(), 'keine Maus')
  await start(page)
  const m = await mitte(page)
  for (const x of [m.x + 1, m.x + m.width - 1]) {
    await page.mouse.move(x, m.y0)
    await page.waitForTimeout(LANGE ? 10_000 : 1_500)
  }
  await keine(page)
})

test('Tab im Hintergrund und zurück', async ({ page, context }) => {
  await start(page)
  for (let i = 0; i < 2; i++) {
    const andere = await context.newPage()
    await andere.bringToFront()
    await andere.waitForTimeout(LANGE ? 5_000 : 500)
    await andere.close()
    await page.bringToFront()
    // Ohne Fenster meldet der Browser den Wechsel nicht zuverlässig selbst.
    await page.evaluate(() => {
      for (const n of ['visibilitychange']) document.dispatchEvent(new Event(n))
      for (const n of ['blur', 'pagehide', 'pageshow', 'focus']) dispatchEvent(new Event(n))
    })
  }
  await keine(page)
})

test('Fenster und Handy drehen', async ({ page }) => {
  await start(page)
  const groessen = istHandy()
    ? [[844, 390], [390, 844], [844, 390], [390, 844]]
    : [[1000, 800], [600, 900], [820, 1180], [1180, 820], [1440, 900]]
  for (const [width, height] of groessen) {
    await page.setViewportSize({ width: width!, height: height! })
    await page.waitForTimeout(500)
  }
  await keine(page)
})

test('ein Klick, eine Drehung', async ({ page }) => {
  await start(page)
  const vorher = await knopf(page).getAttribute('aria-label')
  await tippe(page)
  await genau(page, 1)
  expect(await knopf(page).getAttribute('aria-label')).not.toBe(vorher)
})

test('20 schnelle Klicks', async ({ page }) => {
  await start(page)
  const m = await mitte(page)
  const t0 = Date.now()
  for (let i = 0; i < 20; i++) {
    if (istHandy()) await page.touchscreen.tap(m.x0, m.y0)
    else await page.mouse.click(m.x0, m.y0)
    await page.waitForTimeout(80)
  }
  const dauer = Date.now() - t0
  const beimEnde = await page.evaluate(() => (window as any).z.wechsel)
  const z = await drehungen(page)
  // Klicks während einer Drehung zählen nicht, danach läuft nur die angefangene zu Ende.
  passt(z)
  expect(z.wechsel).toBeGreaterThanOrEqual(1)
  expect(z.wechsel).toBeLessThanOrEqual(Math.ceil(dauer / 900))
  expect(z.wechsel - beimEnde).toBeLessThanOrEqual(1)
})

test('Wischen über die Karte', async ({ page, context }) => {
  test.skip(!istHandy(), 'nur mit Berührung')
  await start(page)
  const m = await mitte(page)
  const wege = [[0, -160], [120, 0], [-90, -90]] as const
  if (browser() === 'chromium') {
    // echte Berührung, der Browser entscheidet selbst über Rollen oder Tippen
    const cdp = await context.newCDPSession(page)
    for (const [dx, dy] of wege) {
      const punkt = (k: number) => [{ x: m.x0 + dx * k, y: m.y0 + dy * k }]
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: punkt(0) })
      for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punkt(i / 10) })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(400)
      await page.evaluate(() => scrollTo(0, 0))
    }
  } else {
    // Playwright kann hier nicht wischen: nachgestellte Ereignisse und die Bewegung der Seite dazu
    for (const [dx, dy] of wege) {
      await knopf(page).evaluate(async (el, [x, y, dx, dy]) => {
        const sende = (typ: string, k: number) =>
          el.dispatchEvent(new PointerEvent(typ, { bubbles: true, pointerType: 'touch', pointerId: 7, clientX: x + dx * k, clientY: y + dy * k }))
        sende('pointerover', 0)
        sende('pointerenter', 0)
        sende('pointerdown', 0)
        for (let i = 1; i <= 10; i++) {
          sende('pointermove', i / 10)
          scrollBy(0, -dy / 10)
          await new Promise(requestAnimationFrame)
        }
        sende('pointercancel', 1)
        sende('pointerleave', 1)
      }, [m.x0, m.y0, dx, dy] as const)
      await page.waitForTimeout(400)
      await page.evaluate(() => scrollTo(0, 0))
    }
  }
  await keine(page)
})

test('Tastatur', async ({ page }) => {
  await start(page)
  await knopf(page).focus()
  await page.waitForTimeout(500)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('ArrowDown')
  await genau(page, 0)
  await knopf(page).focus()
  await page.keyboard.press('Enter')
  await genau(page, 1)
  await page.keyboard.press('Space')
  await genau(page, 2)
})

test('Enter gehalten', async ({ page }) => {
  await start(page)
  await knopf(page).focus()
  for (let i = 0; i < 40; i++) {
    await page.keyboard.down('Enter')
    await page.waitForTimeout(40)
  }
  await page.keyboard.up('Enter')
  await genau(page, 1)
})

test('weniger Bewegung', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await start(page)
  const alles = () => figur(page).locator('svg').evaluate((e) => e.innerHTML)
  const vorher = await alles()
  if (!istHandy()) {
    await aufStapel(page)
    await page.waitForTimeout(300)
    expect(await alles()).toBe(vorher)
  }
  await rolle(page, 300)
  await page.waitForTimeout(500)
  await rolle(page, -300)
  if (!istHandy()) await page.mouse.move(5, 5)
  await keine(page)
  expect(await alles()).toBe(vorher)
  // Die nächste Rechnung erscheint ohne Übergang.
  await tippe(page)
  expect(await drehungen(page)).toMatchObject({ wechsel: 1, kanten: 0, bewegt: 1 })
})

/** Ein hoher Stapel abseits des Glases und die beiden, auf denen Glas und Deckel stehen. */
const stapel = (page: Page) => page.locator('.tresen [data-t=turm][data-ort^="-2 2 "]')
const orte = (page: Page) => page.locator('.tresen [data-t=turm]').evaluateAll((g) => g.map((t) => [...t.querySelectorAll('[data-d]')].map((d) => d.getAttribute('transform') ?? '')))
const hub = async (page: Page) => Number(/ (-?[\d.]+)\)/.exec((await stapel(page).locator('[data-d]').last().getAttribute('transform'))!)![1])
const aufStapel = async (page: Page) => {
  const b = (await stapel(page).locator('[data-d]').first().boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 })
}

test('Stapel fächert unter dem Zeiger auf und legt sich wieder', async ({ page }) => {
  test.skip(istHandy(), 'keine Maus')
  await start(page)
  const vorher = await hub(page), fest = page.locator('.tresen [data-fest]')
  const lage = () => page.locator('h1, .start').evaluateAll((e) => e.map((x) => JSON.stringify(x.getBoundingClientRect())))
  const text = await lage(), unterGlas = await fest.evaluateAll((e) => e.map((x) => x.innerHTML))
  await aufStapel(page)
  await expect.poll(() => hub(page)).toBeLessThan(vorher - 30)
  await expect(fest).toHaveCount(2)
  expect(await fest.evaluateAll((e) => e.map((x) => x.innerHTML))).toEqual(unterGlas)
  expect(await lage()).toEqual(text)
  // Steht der Zeiger still, kommt auch der Tresen zur Ruhe.
  await expect(async () => {
    const still = await orte(page)
    await page.waitForTimeout(300)
    expect(await orte(page)).toEqual(still)
  }).toPass({ timeout: 10_000, intervals: [0] })
  await page.mouse.move(5, 5)
  await expect.poll(() => hub(page), { timeout: 10_000 }).toBe(vorher)
  // Der Deckel am Glas hat sich dabei nicht gedreht, ein Klick dreht ihn weiter.
  await keine(page)
  await tippe(page)
  await genau(page, 1)
})
