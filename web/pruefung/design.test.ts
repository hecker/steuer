/** Farben und Schriftgrößen stehen nur in den Variablen oben in global.css. DESIGN.md im Hauptordner nennt dieselben Werte. */
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'

const web = resolve(import.meta.dirname, '..')
const lies = (datei: string) => readFileSync(resolve(web, datei), 'utf8')
const GLOBAL = 'src/styles/global.css'

const FARBE = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(|:[^;{]*\b(?:white|black|gr[ae]y|red|blue|green)\b/i
const SCHRIFT = /(?:^|[\s;{"'`])font(?:-size)?:(?!\s*(?:inherit|var\(--schrift-[\w${}-]+\)|\d+ var\(--schrift-))/

/** Ohne Kommentare und ohne die Blöcke :root, in denen die Werte stehen. */
const fest = (css: string) =>
  css
    .replace(/\/\*[^]*?\*\//g, '')
    .replace(/:root \{[^}]*\}/g, '')
    .split('\n')
    .filter((zeile) => FARBE.test(zeile) || SCHRIFT.test(zeile))
    .map((zeile) => zeile.trim())

test('Keine festen Farben und Schriftgrößen außerhalb der Variablen', () => {
  for (const datei of globSync('src/styles/*.css', { cwd: web })) assert.deepEqual(fest(lies(datei)), [], datei)
  for (const datei of globSync('src/**/*.astro', { cwd: web })) {
    const stile = [...lies(datei).matchAll(/<style[^>]*>([^]*?)<\/style>|style=(?:"([^"]*)"|\{`([^`]*)`\})/g)]
    assert.deepEqual(stile.flatMap(([, a, b, c]) => fest(a ?? b ?? c ?? '')), [], datei)
  }
})

test('Der Test erkennt feste Werte', () => {
  for (const css of ['a { color: #fff; }', 'a { fill: rgb(0 0 0); }', 'a { color: white; }', 'a { font-size: 0.9rem; }', 'font: 500 1rem/1 Geist', 'font-size:12px'])
    assert.equal(fest(css).length, 1, css)
  for (const css of ['a { color: var(--text); }', 'a { font: inherit; }', 'font: 400 var(--schrift-text) / 1.6 Geist', ':root { --grund: #ffffff; }', '/* #fff */'])
    assert.deepEqual(fest(css), [], css)
})

test('Keine Schrift ist kleiner als 13 px', () => {
  const groessen = [...lies(GLOBAL).matchAll(/--schrift-[a-z0-9-]+: (?:clamp\()?([\d.]+)rem/g)].map(([, g]) => Number(g) * 16)
  assert.ok(groessen.length > 0)
  assert.deepEqual(groessen.filter((g) => g < 13), [])
})

test('Das Favicon und gezeichnete Bilder nehmen ihre Farben aus den Variablen', () => {
  const rollen = new Set([...lies(GLOBAL).matchAll(/--[a-z-]+: (#[\da-f]{6});/g)].map(([, f]) => f))
  const farben = (datei: string) => [...lies(datei).matchAll(/#([\da-f]{6}|[\da-f]{3})\b/gi)].map(([, f]) => `#${f!.length === 3 ? [...f!].map((z) => z + z).join('') : f}`)
  assert.ok(farben('public/favicon.svg').length > 0)
  assert.deepEqual(farben('public/favicon.svg').filter((f) => !rollen.has(f)), [])
  for (const datei of ['src/lib/marke.ts', 'src/pages/vorschau/[bild].png.ts']) assert.deepEqual(farben(datei), [], datei)
})

type Baum = { [name: string]: Baum | string }

/** Liest den Kopf von DESIGN.md. Er besteht nur aus Namen, Werten und Einrückung. */
function kopf(text: string): Baum {
  const wurzel: Baum = {}
  const ebenen = [wurzel]
  for (const zeile of /^---\n([^]*?)\n---\n/.exec(text)![1]!.split('\n')) {
    const [, rand, name, wert] = /^((?:  )*)([\w-]+):(?: (.+))?$/.exec(zeile)!
    const tiefe = rand!.length / 2
    ebenen[tiefe]![name!] = wert?.replace(/^"(.*)"$/, '$1') ?? (ebenen[tiefe + 1] = {})
  }
  return wurzel
}

/** Alle Variablen aus global.css in der Form, in der DESIGN.md sie nennt. */
function ausCss(css: string) {
  const [hell, dunkel, breit] = [...css.matchAll(/:root \{([^}]*)\}/g)].map(([, b]) => Object.fromEntries([...b!.matchAll(/--([a-z\d-]+): (.*);/g)].map(([, n, w]) => [n!, w!]))) as [Record<string, string>, Record<string, string>, Record<string, string>]
  const px = (w: string) => `${parseFloat(w) * 16}px`
  const grenzen = (w: string) => { const [a, , c] = /^clamp\((.*)\)$/.exec(w)![1]!.split(', '); return [px(a!), px(c!)] }
  const farbig = (v: Record<string, string>) => Object.fromEntries(Object.entries(v).filter(([, w]) => w.startsWith('#')))
  const { 'schrift-h1': h1, 'schrift-start': start, 'schrift-start-breit': startBreit, knapp, haarlinie, ...rest } = hell
  const nimm = (muster: RegExp, wert: (w: string) => unknown) => Object.fromEntries(Object.entries(rest).filter(([n, w]) => muster.test(n) && !w.startsWith('#')).map(([n, w]) => [n.replace('schrift-', ''), wert(w)]))
  const zeit = (w: string) => ({ duration: `${parseFloat(w) * 1000}ms`, timingFunction: w.split(' ')[1] })
  return {
    namen: Object.keys(rest).filter((n) => !/^(schrift-|radius|a\d$|luft$|seite$|lesen$|schnell$|ruhig$)/.test(n) && !rest[n]!.startsWith('#')),
    knapp, haarlinie,
    farben: { light: farbig(hell), dark: farbig(dunkel) },
    schrift: { ...nimm(/^schrift-/, px), sm: { h1: grenzen(h1!)[0], start: grenzen(start!)[0] }, lg: { h1: grenzen(h1!)[1], start: grenzen(startBreit!)[1] } },
    abstand: { ...nimm(/^(a\d|seite|lesen)$/, px), sm: { luft: px(rest.luft!) }, lg: { luft: px(breit.luft!) } },
    rund: nimm(/^radius/, px),
    bewegung: nimm(/^(schnell|ruhig)$/, zeit),
  }
}

test('DESIGN.md nennt dieselben Werte wie die Variablen', () => {
  const design = kopf(lies('../DESIGN.md')) as Record<string, any>
  const css = ausCss(lies(GLOBAL))
  const groesse = (b: Record<string, any>): object => Object.fromEntries(Object.entries(b).map(([n, w]) => [n, w.fontSize ?? groesse(w)]))
  const { primary, ...farben } = design.colors
  assert.equal(primary, '{colors.light.text}')
  assert.deepEqual(farben, css.farben)
  assert.deepEqual(groesse(design.typography), css.schrift)
  for (const art of ['neben', 'klein', 'h2']) assert.equal(design.typography[art].lineHeight, css.knapp, art)
  assert.deepEqual(design.spacing, css.abstand)
  assert.deepEqual(design.rounded, css.rund)
  assert.deepEqual(design.motion, css.bewegung)
  assert.equal(css.haarlinie, `${design.components.trennlinie.height} solid var(--linie)`)
  assert.deepEqual(css.namen, [], 'Variable fehlt in DESIGN.md')
})

test('Die Regel zu Name und Zeichen steht auf /design wie in DESIGN.md', () => {
  const regel = /Wer über steuer\.so schreibt, .*?\./.exec(lies('../DESIGN.md'))![0]
  assert.ok(lies('src/pages/design.astro').replace(/\s+/g, ' ').replaceAll('{config.name}', 'steuer.so').includes(regel), regel)
})

test('Die Farben auf Papier sind in DESIGN.md, CSS und Vorlagen gleich', () => {
  const papier = /@media print \{\s*:root \{([^}]*)\}/.exec(lies(GLOBAL))![1]!.match(/#[\da-f]{6}/g)!
  assert.equal(papier.length, 2)
  for (const datei of ['../DESIGN.md', ...['pdf', 'word', 'excel'].map((d) => `src/lib/vorlagen/${d}.ts`)])
    for (const farbe of papier) assert.ok(lies(datei).toLowerCase().includes(farbe.slice(1)), `${datei}: ${farbe}`)
})
