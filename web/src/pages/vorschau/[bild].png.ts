import { Resvg } from '@resvg/resvg-js'
import type { APIRoute, GetStaticPaths } from 'astro'
import { config } from '../../config'
import { FELD } from '../../lib/kopf/paar'
import { farben, figur, satz } from '../../lib/marke'
import { gruppen, ratgeber } from '../../lib/seiten'
import { vorlagen } from '../../lib/vorlagen'

/** Vorschaubilder für geteilte Links, je Seite eines. Entstehen beim Bauen aus Überschrift und Figur. */
export const getStaticPaths = (async () => [
  { params: { bild: 'start' }, props: { titel: 'Steuern, so einfach wie auf dem Bierdeckel.' } },
  { params: { bild: 'en' }, props: { titel: 'Do your German taxes with your AI agent.' } },
  { params: { bild: 'fristen' }, props: { titel: 'Steuerfristen 2027' } },
  { params: { bild: 'warum' }, props: { titel: `Warum ${config.name}` } },
  { params: { bild: 'design' }, props: { titel: `Gestaltung von ${config.name}` } },
  { params: { bild: 'ratgeber' }, props: { titel: 'Ratgeber: Steuern selbst machen' } },
  { params: { bild: 'vorlagen' }, props: { titel: 'Kostenlose Vorlagen' } },
  ...(await gruppen()).filter((g) => g.pfad).map((g) => ({ params: { bild: g.lage as string }, props: { titel: g.titel } })),
  ...vorlagen.map((v) => ({ params: { bild: v.slug }, props: { titel: `Vorlage: ${v.name}` } })),
  ...(await ratgeber()).map(({ id, data }) => ({ params: { bild: id }, props: { titel: data.titel } })),
]) satisfies GetStaticPaths

export const GET: APIRoute<{ titel: string }> = async ({ props }) => {
  const text = await satz(
    {
      type: 'div',
      props: {
        style: { display: 'flex', flexDirection: 'column', width: 610, height: 630, padding: '64px 0 64px 80px', color: farben.hell.text },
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
    },
    610,
    630,
  )
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="${farben.hell.grund}"/><svg x="640" y="45" width="476" height="540" viewBox="0 0 ${FELD.b} ${FELD.h}">${figur(farben.hell)}</svg>${text}</svg>`
  return new Response(new Uint8Array(new Resvg(svg).render().asPng()), { headers: { 'Content-Type': 'image/png' } })
}
