import { Resvg } from '@resvg/resvg-js'
import type { APIRoute, GetStaticPaths } from 'astro'
import { readFileSync } from 'node:fs'
import satori from 'satori'
import { config } from '../../config'
import { endbild } from '../../lib/bierdeckel'
import { ratgeber } from '../../lib/seiten'

/** Vorschaubilder für geteilte Links, je Seite eines. Entstehen beim Bauen aus Überschrift und Figur. */
export const getStaticPaths = (async () => [
  { params: { bild: 'start' }, props: { titel: 'Steuern, so einfach wie auf dem Bierdeckel.' } },
  { params: { bild: 'fristen' }, props: { titel: 'Steuerfristen 2027' } },
  { params: { bild: 'warum' }, props: { titel: 'Warum steuern.dev' } },
  { params: { bild: 'ratgeber' }, props: { titel: 'Ratgeber: Steuern selbst machen' } },
  ...(await ratgeber()).map(({ id, data }) => ({ params: { bild: id }, props: { titel: data.titel } })),
]) satisfies GetStaticPaths

const schrift = readFileSync('node_modules/@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff')

const pfad = (d: string, farbe: string, breite = 1.1, flaeche = 'none') =>
  `<path d="${d}" fill="${flaeche}" stroke="${farbe}" stroke-width="${breite}" stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd"/>`

const { deckel, striche, zeilen, summe, krug } = endbild
const figur = [
  pfad(deckel.sil, '#1b1b1f', 1.7, '#fff'),
  pfad(deckel.crease, '#dcdce1'),
  ...[striche, ...zeilen].map((d) => pfad(d, '#66666f')),
  pfad(summe, '#1b1b1f', 1.7),
  pfad(krug.henkel, '#66666f', 1.1, '#fff'),
  pfad(krug.wand, '#66666f', 1.1, '#fff'),
  pfad(krug.kante, '#dcdce1'),
  pfad(krug.schaum, '#66666f', 1.1, '#fff'),
  pfad(krug.falten, '#dcdce1'),
].join('')

export const GET: APIRoute<{ titel: string }> = async ({ props }) => {
  const text = await satori(
    {
      type: 'div',
      props: {
        style: { display: 'flex', flexDirection: 'column', width: 610, height: 630, padding: '64px 0 64px 80px', color: '#1b1b1f' },
        children: [
          { type: 'div', props: { style: { fontSize: 32 }, children: config.name } },
          {
            type: 'div',
            props: {
              style: {
                display: 'flex',
                flexGrow: 1,
                alignItems: 'center',
                fontSize: props.titel.length > 45 ? 54 : 66,
                lineHeight: 1.1,
                letterSpacing: '-0.03em',
              },
              // Feste Breite, sonst bricht satori den Text nicht um.
              children: { type: 'div', props: { style: { width: 520 }, children: props.titel } },
            },
          },
        ],
      },
    } as unknown as Parameters<typeof satori>[0],
    { width: 610, height: 630, fonts: [{ name: 'Geist', data: schrift, weight: 500, style: 'normal' }] },
  )
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#fff"/><svg x="600" y="75" width="600" height="480" viewBox="0 0 400 320">${figur}</svg>${text}</svg>`
  return new Response(new Uint8Array(new Resvg(svg).render().asPng()), { headers: { 'Content-Type': 'image/png' } })
}
