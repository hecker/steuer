import { defineMiddleware } from 'astro:middleware'
import { zusammenhalten } from './lib/zusammenhalten'

/** Läuft beim Bauen für jede Seite. Im Ratgeber sollen Zahl und Einheit nicht in zwei Zeilen stehen. */
export const onRequest = defineMiddleware(async ({ url }, next) => {
  const antwort = await next()
  if (!/^\/ratgeber(\/|\.html|$)/.test(url.pathname) || !antwort.headers.get('content-type')?.startsWith('text/html')) return antwort
  return new Response(zusammenhalten(await antwort.text()), antwort)
})
