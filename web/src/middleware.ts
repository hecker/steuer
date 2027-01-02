import { defineMiddleware } from 'astro:middleware'
import { wortGanz, zusammenhalten } from './lib/zusammenhalten'

/** Läuft beim Bauen für jede Seite. „E-Bilanz“ bricht nirgends um. Im Ratgeber sollen Zahl und Einheit nicht in zwei Zeilen stehen, und breite Tabellen rollen am Handy zur Seite. */
export const onRequest = defineMiddleware(async ({ url }, next) => {
  const antwort = await next()
  if (!antwort.headers.get('content-type')?.startsWith('text/html')) return antwort
  const html = wortGanz(await antwort.text())
  if (!/^\/ratgeber(\/|\.html|$)/.test(url.pathname)) return new Response(html, antwort)
  return new Response(zusammenhalten(html).replace(/<table>[^]*?<\/table>/g, '<div class="rollen">$&</div>'), antwort)
})
