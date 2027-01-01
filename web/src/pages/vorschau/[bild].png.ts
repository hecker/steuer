import { Resvg } from '@resvg/resvg-js'
import type { APIRoute, GetStaticPaths } from 'astro'
import { readFileSync } from 'node:fs'
import satori from 'satori'
import { config } from '../../config'
import { ALLEIN, bild, FELD } from '../../lib/kopf/paar'
import { gruppen, ratgeber } from '../../lib/seiten'
import { vorlagen } from '../../lib/vorlagen'

/** Vorschaubilder für geteilte Links, je Seite eines. Entstehen beim Bauen aus Überschrift und Figur. */
export const getStaticPaths = (async () => [
  { params: { bild: 'start' }, props: { titel: 'Steuern, so einfach wie auf dem Bierdeckel.' } },
  { params: { bild: 'fristen' }, props: { titel: 'Steuerfristen 2027' } },
  { params: { bild: 'warum' }, props: { titel: `Warum ${config.name}` } },
  { params: { bild: 'ratgeber' }, props: { titel: 'Ratgeber: Steuern selbst machen' } },
  { params: { bild: 'vorlagen' }, props: { titel: 'Kostenlose Vorlagen' } },
  ...(await gruppen()).filter((g) => g.pfad).map((g) => ({ params: { bild: g.lage as string }, props: { titel: g.titel } })),
  ...vorlagen.map((v) => ({ params: { bild: v.slug }, props: { titel: `Vorlage: ${v.name}` } })),
  ...(await ratgeber()).map(({ id, data }) => ({ params: { bild: id }, props: { titel: data.titel } })),
]) satisfies GetStaticPaths

const schrift = readFileSync('node_modules/@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff')

const pfad = (d: string, farbe: string, breite = 1.3, flaeche = 'none') =>
  `<path d="${d}" fill="${flaeche}" stroke="${farbe}" stroke-width="${breite}" stroke-linecap="round" stroke-linejoin="round"/>`

const { glas, sil, ring, liste, zug } = bild(ALLEIN)
const figur = [
  pfad(glas.huelle, '#93939c', 1.3, '#fff'),
  pfad(glas.bier, '#d6d6dc', 1.3, '#fff'),
  pfad(glas.linien, '#d6d6dc'),
  pfad(glas.spiegel, '#93939c'),
  pfad(glas.schaum, 'none', 0, '#fff'),
  pfad(glas.rand, '#d6d6dc'),
  pfad(glas.kuppe, '#93939c'),
  pfad(glas.obenauf, '#d6d6dc'),
  pfad(sil, '#1b1b1f', 1.7, '#fff'),
  pfad(ring, '#d6d6dc'),
  pfad(liste, '#66666f', 1.4),
  ...zug.map((d) => pfad(d, '#3150c8', 1.9)),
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#fff"/><svg x="640" y="45" width="476" height="540" viewBox="0 0 ${FELD.b} ${FELD.h}">${figur}</svg>${text}</svg>`
  return new Response(new Uint8Array(new Resvg(svg).render().asPng()), { headers: { 'Content-Type': 'image/png' } })
}
