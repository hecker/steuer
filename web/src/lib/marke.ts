import { Resvg } from '@resvg/resvg-js'
import { readFileSync } from 'node:fs'
import satori from 'satori'
import { config } from '../config'
import { ALLEIN, bild, FELD, knapp } from './kopf/paar'

/** Zeichen, Schriftzug und Bierdeckel als Dateien. Farben kommen aus global.css, das Zeichen aus dem Favicon. */
const css = readFileSync('src/styles/global.css', 'utf8')
const [hell, dunkel] = [...css.matchAll(/:root \{([^}]*)\}/g)].map(([, block]) => Object.fromEntries([...block!.matchAll(/--([a-z-]+): (#[\da-f]{6});/g)].map(([, name, wert]) => [name!, wert!])))
/** Alle Farben je Modus, in der Reihenfolge aus global.css */
export const farben = { hell: hell!, dunkel: dunkel! }
export type Modus = keyof typeof farben

/** Größe einer Variablen in px. Wächst sie mit der Breite, steht da „kleinste bis größte“. */
export const spanne = (name: string) => {
  const px = [...css.matchAll(new RegExp(`--${name}: (.*);`, 'g'))].flatMap(([, wert]) => [...wert!.matchAll(/([\d.]+)rem/g)].map(([, n]) => Number(n) * 16))
  return px.length > 1 ? `${px[0]} bis ${px.at(-1)} px` : `${px[0]} px`
}

const schrift = readFileSync('node_modules/@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff')
/** Setzt Text in Geist 500 und gibt ihn als Pfade zurück. */
export const satz = (inhalt: object, width: number, height: number) =>
  satori(inhalt as Parameters<typeof satori>[0], { width, height, fonts: [{ name: 'Geist', data: schrift, weight: 500, style: 'normal' }] })

/** Der Bierdeckel am Glas wie auf der Startseite, mit festen Farben */
export const figur = (f: Record<string, string>) => {
  const pfad = (d: string, farbe: string, breite = 1.3, flaeche = 'none') =>
    `<path d="${knapp(d)}" fill="${flaeche}" stroke="${farbe}" stroke-width="${breite}" stroke-linecap="round" stroke-linejoin="round"/>`
  const { glas, sil, ring, liste, zug } = bild(ALLEIN)
  return [
    pfad(glas.huelle, f.strich!, 1.3, f.grund),
    pfad(glas.bier, f['strich-leise']!, 1.3, f.grund),
    pfad(glas.linien, f['strich-leise']!),
    pfad(glas.spiegel, f.strich!),
    pfad(glas.schaum, 'none', 0, f.grund),
    pfad(glas.rand, f['strich-leise']!),
    pfad(glas.kuppe, f.strich!),
    pfad(glas.obenauf, f['strich-leise']!),
    pfad(sil, f.kontur!, 1.7, f.grund),
    pfad(ring, f['strich-leise']!),
    pfad(liste, f.leise!, 1.4),
    ...zug.map((d) => pfad(d, f.akzent!, 1.9)),
  ].join('')
}

const svg = (kasten: string, inhalt: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${kasten}">${inhalt}</svg>\n`

const zeichnen = {
  zeichen: (f: Record<string, string>) => {
    const pfade = [...readFileSync('public/favicon.svg', 'utf8').matchAll(/<path d="[^"]+"\/>/g)].join('')
    return svg('0 0 32 32', `<g fill="${f.grund}" stroke="${f.text}" stroke-width="2" stroke-linejoin="round">${pfade}</g>`)
  },
  schriftzug: async (f: Record<string, string>) => {
    const gesetzt = await satz({ type: 'div', props: { style: { fontSize: 100, letterSpacing: '-0.01em', color: f.text }, children: config.name } }, 800, 200)
    const { x, y, width, height } = new Resvg(gesetzt).getBBox()!
    return svg([x, y, width, height].map((n) => n.toFixed(1)).join(' '), [...gesetzt.matchAll(/<path fill=[^>]*>/g)].join('').replaceAll('"></path>', '"/>'))
  },
  bierdeckel: (f: Record<string, string>) => svg(`0 0 ${FELD.b} ${FELD.h}`, figur(f)),
}
export type Motiv = keyof typeof zeichnen
export const MOTIVE = { zeichen: 'Zeichen', schriftzug: 'Schriftzug', bierdeckel: 'Bierdeckel' } satisfies Record<Motiv, string>

export const alsSvg = async (motiv: Motiv, modus: Modus) => zeichnen[motiv](farben[modus])
/** Durchsichtig und breit genug für den Druck */
export const alsPng = async (motiv: Motiv, modus: Modus) => new Uint8Array(new Resvg(await alsSvg(motiv, modus), { fitTo: { mode: 'width', value: 2000 } }).render().asPng())
