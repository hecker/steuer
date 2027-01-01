import type { APIRoute, GetStaticPaths } from 'astro'
import { alsPng, alsSvg, MOTIVE, type Modus, type Motiv } from '../../lib/marke'

/** Zeichen, Schriftzug und Bierdeckel zum Herunterladen, verlinkt auf /design und in design.md. */
export const getStaticPaths = (() =>
  (Object.keys(MOTIVE) as Motiv[]).flatMap((motiv) =>
    (['hell', 'dunkel'] as Modus[]).flatMap((modus) => ['svg', 'png'].map((format) => ({ params: { datei: `${motiv}-${modus}.${format}` }, props: { motiv, modus, format } }))),
  )) satisfies GetStaticPaths

export const GET: APIRoute<{ motiv: Motiv; modus: Modus; format: string }> = async ({ props: { motiv, modus, format } }) =>
  format === 'svg'
    ? new Response(await alsSvg(motiv, modus), { headers: { 'Content-Type': 'image/svg+xml' } })
    : new Response(await alsPng(motiv, modus), { headers: { 'Content-Type': 'image/png' } })
