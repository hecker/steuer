import { expect, test } from '@playwright/test'

/** Was Suchmaschinen und KI-Dienste lesen. Braucht keinen Browser, deshalb einmal. */
test.beforeEach(() => test.skip(test.info().project.name !== 'chromium-computer', 'nur einmal'))

const WEBSITE = 'https://steuer.so'
const TAG = /^\d{4}-\d\d-\d\d$/
const finde = (html: string, muster: RegExp) => [...html.matchAll(muster)].map((m) => m[1]!)

test('Seiten, Verweise, strukturierte Daten und Markdown passen zusammen', async ({ request }) => {
  const hole = async (pfad: string) => {
    const antwort = await request.get(pfad)
    expect(antwort.status(), pfad).toBe(200)
    return antwort.text()
  }
  const karte = await hole('/sitemap.xml')
  const pfade = finde(karte, /<loc>(.*?)<\/loc>/g).map((a) => new URL(a).pathname)
  const llms = await hole('/llms.txt')
  const seiten = new Map<string, string>()
  for (const pfad of pfade) seiten.set(pfad, await hole(pfad))
  for (const pfad of ['/impressum', '/datenschutz']) seiten.set(pfad, await hole(pfad))

  const titel = new Map<string, string>()
  const verlinkt = new Set<string>()
  for (const [pfad, html] of seiten) {
    const [t] = finde(html, /<title>(.*?)<\/title>/g)
    expect(titel.get(t!), `${pfad}: Titel doppelt`).toBeUndefined()
    titel.set(t!, pfad)
    expect(finde(html, /<(h1)\b/g), `${pfad}: h1`).toHaveLength(1)
    for (const ziel of finde(html, /<a\b[^>]*?href="([/#][^"]*)"/g)) {
      const { pathname, hash } = new URL(ziel, WEBSITE + pfad)
      if (pathname !== pfad) verlinkt.add(pathname)
      if (!seiten.has(pathname)) expect((await request.head(pathname)).status(), `${pfad} verweist auf ${ziel}`).toBe(200)
      else if (hash) expect(seiten.get(pathname), `${pfad} verweist auf ${ziel}`).toContain(`id="${decodeURIComponent(hash.slice(1))}"`)
    }
  }

  for (const pfad of pfade) {
    const html = seiten.get(pfad)!
    expect(finde(html, /rel="canonical" href="(.*?)"/g), pfad).toEqual([WEBSITE + pfad])
    expect(verlinkt, `${pfad}: kein Verweis dorthin`).toContain(pfad)
    const [bild] = finde(html, /property="og:image" content="(.*?)"/g)
    await hole(new URL(bild!).pathname)

    const graph: any[] = finde(html, /<script type="application\/ld\+json">(.*?)<\/script>/g).flatMap((t) => JSON.parse(t)['@graph'])
    const art = (name: string) => graph.filter((g) => g['@type'] === name)
    // Nur Unterseiten haben einen Rückweg, und die Daten nennen dieselbe Ebene.
    const [, oben] = /^(\/[^/]+)\/./.exec(pfad) ?? []
    expect(finde(html, /class="rueckweg[^>]*>\s*<a href="(.*?)"/g), `${pfad}: Rückweg`).toEqual(oben ? [oben] : [])
    expect(art('BreadcrumbList').map((b) => b.itemListElement.map((l: any) => [l.position, l.item])), `${pfad}: Brotkrumen`).toEqual(
      oben ? [[[1, WEBSITE + oben], [2, WEBSITE + pfad]]] : [],
    )
    // Nur die Startseite gibt es auf Englisch, und nur beide zusammen nennen die andere Sprache.
    const englisch = pfad === '/en'
    expect(finde(html, /<html lang="(.*?)"/g), pfad).toEqual([englisch ? 'en' : 'de'])
    expect(finde(html, /property="og:locale" content="(.*?)"/g), pfad).toEqual([englisch ? 'en_US' : 'de_DE'])
    expect([...html.matchAll(/rel="alternate" hreflang="(.*?)" href="(.*?)"/g)].map((m) => [m[1], m[2]]), pfad).toEqual(
      englisch || pfad === '/' ? [['de', `${WEBSITE}/`], ['en', `${WEBSITE}/en`], ['x-default', `${WEBSITE}/`]] : [],
    )
    if (englisch) {
      expect(art('WebPage')).toMatchObject([{ inLanguage: 'en', url: WEBSITE + pfad }])
      for (const [link, ziel] of [...html.matchAll(/<a\b[^>]*?href="(\/[^"]*)"[^>]*>/g)].map((m) => [m[0], m[1]!] as const))
        if (!ziel.startsWith('/en')) expect(link, 'Link zu einer deutschen Seite').toContain('hreflang="de"')
      expect(llms, 'llms.txt').toContain(`${WEBSITE}/en.md`)
    }
    if (pfad === '/') {
      const [programm] = art('SoftwareApplication')
      const sichtbar = /<main[\s\S]*<\/main>/.exec(html)![0]
      for (const system of programm.operatingSystem.split(', ')) expect(sichtbar, 'Betriebssystem nicht sichtbar').toContain(system)
      expect(await hole('/index.md'), 'Kosten am Handy').toContain('bezahltes Claude-Abo')
    }

    const [md] = finde(html, /rel="alternate" type="text\/markdown" href="(.*?)"/g)
    const text = await hole(md!)
    // design.md ist DESIGN.md aus dem Hauptordner, mit Werten davor
    expect(text.replace(/^---\n[^]*?\n---\n+/, ''), md).toMatch(/^# \S/)
    expect(text, md).toContain(WEBSITE + pfad)
    expect(text.replace(/```[\s\S]*?```/g, ''), `${md}: Reste aus HTML`).not.toMatch(/<\/?[a-z]+[ >]|&[a-z]+;|\u00ad|\[\]\(|\]\([/#]/)

    const artikel = art('Article')[0]
    if (!artikel) continue
    expect(artikel, pfad).toMatchObject({ datePublished: expect.stringMatching(TAG), dateModified: expect.stringMatching(TAG), author: { '@type': 'Person', name: expect.any(String) } })
    expect(artikel.citation.length, `${pfad}: Quellen`).toBeGreaterThan(0)
    expect(karte).toContain(`<loc>${WEBSITE}${pfad}</loc><lastmod>${artikel.dateModified}</lastmod>`)
    expect(html, `${pfad}: Datum nicht sichtbar`).toContain(`<time datetime="${artikel.dateModified}">`)
    expect(html, `${pfad}: Link zur Gruppe`).toMatch(/<a href="\/ratgeber\/[a-z-]+">Alle Ratgeber: /)
    expect(llms, 'llms.txt').toContain(`${WEBSITE}${pfad}.md`)
    const weiter = finde(/>Weiterlesen<[\s\S]*?<\/ul>/.exec(html)![0], /href="(\/ratgeber\/[^"]+)">(?!Alle Ratgeber)/g)
    expect(weiter.length, `${pfad}: Weiterlesen`).toBeGreaterThanOrEqual(2)
    expect(weiter.length, `${pfad}: Weiterlesen`).toBeLessThanOrEqual(4)
  }
})
