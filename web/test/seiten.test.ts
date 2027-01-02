import { expect, test, type Page } from '@playwright/test'

/** Alle Seiten: gleiches Raster, kein Überlauf, klein genug zum Laden. Einmal in Chromium reicht. */
test.beforeEach(() => test.skip(test.info().project.name !== 'chromium-computer', 'nur einmal'))

const BREITEN = [1440, 1024, 768, 390, 320]
const FEST = ['/impressum', '/datenschutz', '/gibt-es-nicht']

async function alleSeiten(page: Page) {
  const karte = await (await page.request.get('/sitemap.xml')).text()
  return [...[...karte.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => new URL(m[1]!).pathname), ...FEST]
}

/** Kanten und Abstände in ganzen Pixeln. Die Startseite hat ihren eigenen Kopfbereich. */
const messen = () => {
  const eins = (n: number) => Math.round(n)
  const kasten = (e: Element) => e.getBoundingClientRect()
  const links = (wahl: string) => [...new Set([...document.querySelectorAll(wahl)].map((e) => eins(kasten(e).left)))]
  const stil = (wahl: string, name: string) => [...new Set([...document.querySelectorAll(wahl)].map((e) => getComputedStyle(e).getPropertyValue(name)))]
  const h1 = document.querySelector('main:not(:has(.auftakt)) h1')
  return {
    ueberlauf: document.documentElement.scrollWidth - innerWidth,
    tabelleImRand: [...document.querySelectorAll('table:not(.rollen > *), .rollen')].some((t) => kasten(t).right > kasten(t.parentElement!).right + 1),
    befehlImRand: [...document.querySelectorAll('.text code')].some((c) => kasten(c).right > kasten(c.closest('.text > *')!).right + 1),
    rueckwegImTitel: h1 ? [...document.querySelectorAll('.rueckweg')].some((e) => kasten(e).bottom > kasten(h1).top + 4) : false,
    linkeKante: [...new Set([...links('.kopf > a, main section, main section h2, .text > h2, .liste h2, .fuss, .fuss p'), ...(h1 ? [eins(kasten(h1).left)] : [])])],
    zweiteSpalte: links('main section > .inhalt, .text > p, .liste p'),
    kleinsteSchrift: Math.min(
      ...[...document.querySelectorAll('body *')]
        .filter((e) => e.getClientRects().length && !['SCRIPT', 'STYLE'].includes(e.tagName) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
        .map((e) => parseFloat(getComputedStyle(e).fontSize)),
    ),
    ueberschriftOben: h1 ? eins(kasten(h1).top) : null,
    h1: h1 ? getComputedStyle(h1).fontSize : null,
    h2: stil('main h2', 'font-size'),
    oben: stil('main section', 'padding-top'),
    unten: stil('main section', 'padding-bottom'),
  }
}

for (const width of BREITEN)
  test(`Raster bei ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const werte: Record<string, ReturnType<typeof messen>> = {}
    for (const pfad of await alleSeiten(page)) {
      await page.goto(pfad)
      werte[pfad] = await page.evaluate(messen)
    }
    const verschieden = (name: keyof ReturnType<typeof messen>) => [...new Set(Object.values(werte).map((w) => w[name]).flat())].filter((w) => w !== null)
    if (process.env.ZEIGEN) console.log(width, JSON.stringify(Object.fromEntries(Object.keys(werte['/']!).map((n) => [n, verschieden(n as any)]))))
    expect(verschieden('ueberlauf')).toEqual([0])
    expect(Object.keys(werte).filter((p) => werte[p]!.tabelleImRand)).toEqual([])
    expect(Object.keys(werte).filter((p) => werte[p]!.kleinsteSchrift < 13), 'Schrift unter 13 px').toEqual([])
    expect(Object.keys(werte).filter((p) => werte[p]!.befehlImRand)).toEqual([])
    expect(Object.keys(werte).filter((p) => werte[p]!.rueckwegImTitel)).toEqual([])
    for (const name of ['linkeKante', 'zweiteSpalte', 'ueberschriftOben', 'h1', 'h2', 'oben', 'unten'] as const)
      expect(verschieden(name), `${name}: ${JSON.stringify(Object.entries(werte).map(([p, w]) => [p, w[name]]))}`).toHaveLength(1)
  })

test('Ratgeber: Zahl und %, € oder Euro bleiben in einer Zeile', async ({ page }) => {
  for (const pfad of (await alleSeiten(page)).filter((p) => p.startsWith('/ratgeber'))) {
    await page.goto(pfad)
    const text = await page.locator('main').evaluate((m) => {
      m.querySelectorAll('code').forEach((c) => c.remove())
      return m.textContent
    })
    expect(text, pfad).not.toMatch(/\d[ \n]+(%|€|Euro\b)/)
  }
})

test('Handy: was allein steht, ist groß genug zum Tippen', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  for (const pfad of ['/ratgeber/gmbh-aufloesen', '/vorlagen/rechnung-mit-umsatzsteuer', '/design', '/en']) {
    await page.goto(pfad)
    const hoehen = await page.locator('.kopf a:visible, .rueckweg a, .uebersicht summary, .downloads a, .verweis, a[href="/design.md"], .fuss > a').evaluateAll((e) => e.map((x) => [x.textContent!.trim(), x.getBoundingClientRect().height] as const))
    expect(hoehen.filter(([, h]) => h < 44), pfad).toEqual([])
  }
  await page.close()
})

test('Fuß: alle Links und „Statistik“ einer Zeile auf einer Höhe', async ({ browser, baseURL }) => {
  for (const hasTouch of [true, false]) {
    const page = await browser.newPage({ baseURL, hasTouch, isMobile: hasTouch, viewport: { width: 390, height: 844 } })
    await page.goto('/warum')
    await page.locator('.statistik button[value=nein]').click()
    await expect(page.locator('.statistik-schalter')).toBeVisible()
    const mitten = await page.locator('.fuss > a, .fuss button').evaluateAll((e) => e.map((x) => { const k = x.getBoundingClientRect(); return k.top + k.height / 2 }))
    const zeilen = mitten.filter((m, i) => !mitten.slice(0, i).some((n) => Math.abs(n - m) < 12))
    for (const m of mitten) expect(zeilen.some((z) => Math.abs(z - m) < 0.6), `Touch ${hasTouch}: ${mitten}`).toBe(true)
    await page.close()
  }
})

/** Jede Seite lädt das kleine Skript der Frage zur Statistik. PostHog selbst darf hier nie auftauchen. */
/** Grenzen in Kilobyte, unkomprimiert. Der Server liefert Text komprimiert, die Zahl hängt so nicht vom Server ab. */
const GRENZEN = { html: 43, skripte: 4, bilder: 0, schrift: 35, anfragen: 4 }
/** Zeichen und Schriftzug für beide Modi, dazu der Bierdeckel */
const DESIGN = { ...GRENZEN, bilder: 40, anfragen: 9 }
/** Nur hier kommt das Skript der Karikatur dazu. */
const WARUM = { ...GRENZEN, skripte: 6, anfragen: 5 }
/** Die Links zu den Agenten tragen je den ganzen Prompt und stehen im Kopf und im Abschnitt, damit sie auch ohne JavaScript gehen. */
const STARTSEITE = { html: 150, skripte: 30, bilder: 70, schrift: 35, anfragen: 10 }
/** Der englische Prompt ist länger als der deutsche, und er steht in jedem Link. */
const ENGLISCH = { ...STARTSEITE, html: 160 }

test('Größe, eigene Dateien und ruhiges Laden', async ({ page: erste, browser, baseURL }) => {
  for (const pfad of await alleSeiten(erste)) {
    // jede Seite wie beim ersten Besuch, ohne Zwischenspeicher
    const page = await browser.newPage({ baseURL })
    const kb = { html: 0, skripte: 0, bilder: 0, schrift: 0, anfragen: 0 }
    const fremd: string[] = []
    const arten = { document: 'html', script: 'skripte', image: 'bilder', font: 'schrift' } as const
    const laden: Promise<void>[] = []
    const zaehle = (a: import('@playwright/test').Response) => {
      const art = arten[a.request().resourceType() as keyof typeof arten]
      if (new URL(a.url()).host !== new URL(page.url() === 'about:blank' ? a.url() : page.url()).host) fremd.push(a.url())
      if (!art || (a.status() >= 300 && a.status() < 400) || a.url().endsWith('favicon.svg')) return
      kb.anfragen++
      laden.push(a.body().then((b) => void (kb[art] += b.length / 1024)))
    }
    page.on('response', zaehle)
    await page.goto(pfad)
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await page.waitForLoadState('networkidle')
    page.off('response', zaehle)
    await Promise.all(laden)
    const verschoben = await page.evaluate(
      () => new Promise<number>((fertig) => {
        let summe = 0
        new PerformanceObserver((l) => l.getEntries().forEach((e: any) => (summe += e.value))).observe({ type: 'layout-shift', buffered: true })
        setTimeout(() => fertig(summe), 100)
      }),
    )
    if (process.env.ZEIGEN) console.log(pfad, JSON.stringify(Object.fromEntries(Object.entries(kb).map(([k, v]) => [k, +v.toFixed(1)]))), 'CLS', verschoben.toFixed(3))
    expect(fremd, `${pfad}: fremde Adressen`).toEqual([])
    expect(verschoben, `${pfad}: Verschiebung beim Laden`).toBeLessThan(0.02)
    const grenzen = pfad === '/' ? STARTSEITE : pfad === '/en' ? ENGLISCH : pfad === '/warum' ? WARUM : pfad === '/design' ? DESIGN : GRENZEN
    for (const [name, grenze] of Object.entries(grenzen)) expect(kb[name as keyof typeof kb], `${pfad}: ${name}`).toBeLessThanOrEqual(grenze)
    await page.close()
  }
})
