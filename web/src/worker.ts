/**
 * Reicht Messdaten an PostHog in Frankfurt weiter. Alles andere liefert Cloudflare ohne diesen Worker aus (wrangler.jsonc):
 * So bleiben die Seiten kostenlos und auch dann erreichbar, wenn das Tageskontingent des Workers verbraucht ist.
 */
import { ADRESSE } from './adresse.ts'
import { PFAD, SCHLUESSEL, WEGE, wahlAus } from './lib/statistik/wahl.ts'

interface Umgebung {
  ASSETS: { fetch(anfrage: Request): Promise<Response> }
}

const EMPFANG = 'https://eu.i.posthog.com'
const EINSTELLUNGEN = 'https://eu-assets.i.posthog.com'

/** Nur was die Website braucht: Ereignisse, Aufzeichnungen und die Einstellungen des eigenen Projekts. */
const ZIELE = Object.fromEntries(
  Object.entries(WEGE).map(([weg, name]) =>
    weg === `/array/${SCHLUESSEL}/config` ? [`GET ${name}`, EINSTELLUNGEN + weg] : [`POST ${name}`, EMPFANG + weg],
  ),
)

const kopfzeilen = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }

export async function weiterleiten(anfrage: Request, holen: typeof fetch = fetch): Promise<Response> {
  const { pathname, search, hostname } = new URL(anfrage.url)
  const kopf = anfrage.headers
  const ziel = ZIELE[`${anfrage.method} ${pathname.slice(PFAD.length)}`]
  if (!ziel) return new Response(null, { status: 404, headers: kopfzeilen })
  // Zweite Sicherung neben dem Skript: ohne Ja, mit Signal gegen Tracking, von fremden Seiten oder vom eigenen Rechner geht nichts raus.
  const darf =
    wahlAus(kopf.get('Cookie') ?? '') === 'ja' &&
    kopf.get('DNT') !== '1' &&
    kopf.get('Sec-GPC') !== '1' &&
    ['same-origin', null].includes(kopf.get('Sec-Fetch-Site')) &&
    (hostname === new URL(ADRESSE).hostname || hostname.endsWith('.workers.dev'))
  if (!darf) return new Response(null, { status: 403, headers: kopfzeilen })

  // Neue Kopfzeilen statt der alten: So gehen weder Cookies noch IP-Adresse, Browserkennung oder Herkunft mit.
  const art = kopf.get('Content-Type')
  const antwort = await holen(ziel + search, {
    method: anfrage.method,
    headers: art ? { 'Content-Type': art } : {},
    body: anfrage.method === 'POST' ? await anfrage.arrayBuffer() : undefined,
  })
  return new Response(antwort.body, {
    status: antwort.status,
    headers: { ...kopfzeilen, 'Content-Type': antwort.headers.get('Content-Type') ?? 'application/json' },
  })
}

export default {
  fetch: (anfrage: Request, umgebung: Umgebung) =>
    new URL(anfrage.url).pathname.startsWith(`${PFAD}/`) ? weiterleiten(anfrage) : umgebung.ASSETS.fetch(anfrage),
}
