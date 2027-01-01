/** Die Entscheidung zur Statistik. Browser und Worker lesen denselben Cookie: Ohne „ja“ lädt nichts, und der Worker leitet nichts weiter. */

/** Pfad auf der eigenen Domain, den nur der Worker beantwortet */
export const PFAD = '/m'
/** Öffentlicher Schlüssel des Projekts, damit lässt sich nur senden, nicht lesen */
export const SCHLUESSEL = 'phc_BGMK24YwByoZQnoiaXquW8KV2f5AcFvNhbJYESWuDD6D'

/**
 * Eigene Namen für die Wege zu PostHog. Werbeblocker sperren dessen übliche Pfade wie `/i/v0/e/` auch auf der eigenen Domain,
 * dann fehlen trotz Ja fast alle Ereignisse. Der Browser benennt um, der Worker übersetzt zurück.
 */
export const WEGE: Record<string, string> = {
  '/e/': '/erste',
  '/i/v0/e/': '/weitere',
  '/s/': '/aufzeichnung',
  [`/array/${SCHLUESSEL}/config`]: '/einstellungen',
}

const COOKIE = 'statistik'
/** So lange gilt die Entscheidung, danach fragt die Seite neu. */
const TAGE = 180
/** Erhöhen, wenn sich Zweck, Anbieter oder Umfang ändern: Ein altes Ja gilt dafür nicht, ein Nein schon. */
const FASSUNG = 1

export type Wahl = 'ja' | 'nein'

const heute = () => Math.floor(Date.now() / 864e5)

/** Der Cookie enthält nur Entscheidung, Fassung und Tag, zum Beispiel `ja.1.20818`. */
function lesen(cookies: string) {
  const [, art, fassung, tag] = cookies.match(/(?:^|; ?)statistik=(ja|nein)\.(\d+)\.(\d+)(?:;|$)/) ?? []
  const rest = Number(tag) + TAGE - heute()
  if (!art || rest <= 0 || rest > TAGE || (art === 'ja' && Number(fassung) !== FASSUNG)) return
  return { art: art as Wahl, tag: Number(tag), rest }
}

export const wahlAus = (cookies: string): Wahl | undefined => lesen(cookies)?.art

const schreiben = (wert: string, tage: number) =>
  void (document.cookie = `${COOKIE}=${wert}; Path=/; Max-Age=${tage * 86400}; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`)

export const merken = (art: Wahl) => schreiben(`${art}.${FASSUNG}.${heute()}`, TAGE)

/** Safari löscht Cookies aus Skripten nach sieben Tagen. Bei jedem Besuch neu gesetzt, bleibt die Frist die alte. */
export function auffrischen() {
  const w = lesen(document.cookie)
  if (w) schreiben(`${w.art}.${FASSUNG}.${w.tag}`, w.rest)
}

/** „Do Not Track“ und „Global Privacy Control“ gelten als Nein. */
export const abgelehnt = () => {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean }
  return n.globalPrivacyControl === true || n.doNotTrack === '1' || n.doNotTrack === 'yes'
}

export const erlaubt = () => !abgelehnt() && wahlAus(document.cookie) === 'ja'

const WIDERRUF = 'statistik-widerruf'

/** Sagt anderen offenen Tabs Bescheid. Der Cookie allein reicht nicht: Safari meldet Änderungen am Speicher oft, bevor der neue Cookie dort zu lesen ist. */
export function widerrufMelden() {
  localStorage.setItem(WIDERRUF, '1')
  localStorage.removeItem(WIDERRUF)
}
export const istWiderruf = (e: StorageEvent) => e.key === WIDERRUF

/** Löscht alles, was PostHog auf dem Gerät abgelegt hat. */
export function aufraeumen() {
  const seine = (name: string) => /^(__)?ph_|posthog/i.test(name)
  for (const ablage of [localStorage, sessionStorage]) Object.keys(ablage).filter(seine).forEach((k) => ablage.removeItem(k))
  for (const c of document.cookie.split('; ')) {
    const name = c.split('=')[0]!
    if (seine(name)) document.cookie = `${name}=; Path=/; Max-Age=0`
  }
}
