/**
 * Meldet geänderte Adressen an IndexNow (Bing und Dienste, die Bing nutzen). Google macht dort nicht mit.
 *
 *   pnpm indexnow            vor dem Veröffentlichen: vergleicht dist/ mit der Website und merkt sich die Unterschiede
 *   pnpm indexnow --alle     nur nach einem Umzug: merkt sich alle Adressen aus dist/, ohne zu vergleichen
 *   pnpm indexnow --senden   danach: prüft, dass der neue Stand live ist, und meldet die gemerkten Adressen
 *
 * Verglichen wird der Text der .md-Dateien. Änderungen nur am Aussehen oder unter „Weiterlesen“ zählen deshalb nicht.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { ADRESSE } from '../src/adresse.ts'

const EMPFANG = 'https://api.indexnow.org/indexnow'

export interface Lage {
  website: string
  dist: string
  /** Hier stehen die Adressen zwischen den beiden Läufen. */
  merkzettel: string
  schluessel: string
  holen?: typeof fetch
}

const adressen = (sitemap: string) => [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]!)
const textpfad = (adresse: string) => (new URL(adresse).pathname.replace(/\/$/, '') || '/index') + '.md'

const inhalt = (text?: string) => text?.split('\n## Weiterlesen\n')[0]

async function jede<T, E>(liste: T[], tun: (x: T) => Promise<E>): Promise<E[]> {
  const ergebnis: E[] = []
  for (let i = 0; i < liste.length; i += 5) ergebnis.push(...(await Promise.all(liste.slice(i, i + 5).map(tun))))
  return ergebnis
}

/** Text der Seite auf der Website, `undefined` wenn es ihn nicht gibt. Andere Fehler brechen ab, sonst gälte alles als geändert. */
async function live({ website, holen = fetch }: Lage, pfad: string) {
  const antwort = await holen(website + pfad, { headers: { 'Cache-Control': 'no-cache' } })
  if (antwort.status === 404) return undefined
  if (!antwort.ok) throw new Error(`${pfad}: ${antwort.status}`)
  return antwort.text()
}

const neu = ({ dist }: Lage, pfad: string) => readFileSync(dist + pfad, 'utf8')

export async function vergleichen(lage: Lage): Promise<string[]> {
  const jetzt = adressen(neu(lage, '/sitemap.xml'))
  const vorher = adressen((await live(lage, '/sitemap.xml')) ?? '')
  const anders = await jede(jetzt, async (a) => inhalt(await live(lage, textpfad(a))) !== inhalt(neu(lage, textpfad(a))))
  const geaendert = [...jetzt.filter((_, i) => anders[i]), ...vorher.filter((a) => !jetzt.includes(a))]
  writeFileSync(lage.merkzettel, JSON.stringify(geaendert, null, 2) + '\n')
  return geaendert
}

export async function alle(lage: Lage): Promise<string[]> {
  const liste = adressen(neu(lage, '/sitemap.xml'))
  writeFileSync(lage.merkzettel, JSON.stringify(liste, null, 2) + '\n')
  return liste
}

export async function senden(lage: Lage): Promise<string[]> {
  if (!existsSync(lage.merkzettel)) throw new Error('Nichts gemerkt. Vor dem Veröffentlichen „pnpm indexnow“ ausführen.')
  const liste: string[] = JSON.parse(readFileSync(lage.merkzettel, 'utf8'))
  const da = adressen(neu(lage, '/sitemap.xml'))
  const alt = await jede(liste, async (a) => inhalt(await live(lage, textpfad(a))) !== inhalt(da.includes(a) ? neu(lage, textpfad(a)) : undefined))
  if (alt.some(Boolean)) throw new Error(`Noch nicht veröffentlicht: ${liste.filter((_, i) => alt[i]).join(', ')}`)
  if (liste.length) {
    if ((await live(lage, `/${lage.schluessel}.txt`))?.trim() !== lage.schluessel) throw new Error('Die Schlüsseldatei ist nicht erreichbar.')
    const antwort = await (lage.holen ?? fetch)(EMPFANG, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(lage.website).host, key: lage.schluessel, keyLocation: `${lage.website}/${lage.schluessel}.txt`, urlList: liste }),
    })
    if (!antwort.ok) throw new Error(`IndexNow antwortet mit ${antwort.status}: ${await antwort.text()}`)
  }
  rmSync(lage.merkzettel)
  return liste
}

if (import.meta.main) {
  const ordner = fileURLToPath(new URL('..', import.meta.url))
  const schluessel = readdirSync(`${ordner}public`).find((d) => /^[0-9a-f]{32}\.txt$/.test(d))!.slice(0, 32)
  const lage = { website: ADRESSE, dist: `${ordner}dist`, merkzettel: `${ordner}.indexnow.json`, schluessel }
  const { values } = parseArgs({ options: { senden: { type: 'boolean', default: false }, alle: { type: 'boolean', default: false } } })
  const liste = await (values.senden ? senden : values.alle ? alle : vergleichen)(lage)
  console.log([`${liste.length} ${liste.length === 1 ? 'Adresse' : 'Adressen'} ${values.senden ? 'gemeldet' : values.alle ? 'gemerkt, noch' : 'geändert, noch nichts gemeldet'}`, ...liste].join('\n'))
}
