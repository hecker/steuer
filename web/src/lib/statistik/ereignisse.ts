/** Eigene Ereignisse. Die Skripte der Seite wissen davon nichts: Hier steht nur, woran man die Stellen erkennt. */

type Melden = (name: string, angaben?: Record<string, string>) => void

/** Der erste Treffer zählt. */
const KLICKS: [wahl: string, name: string, angaben?: (e: HTMLElement) => Record<string, string>][] = [
  ['[data-agent]', 'agent_angeklickt', (e) => ({ agent: e.dataset.agent! })],
  ['.auftrag .senden', 'an_rechner_geschickt'],
  ['.auftrag button', 'prompt_kopiert'],
  ['a[href^="/vorlagen/"]:is([download], [href$=".pdf"])', 'vorlage_heruntergeladen', (e) => ({ datei: e.getAttribute('href')!.split('/').pop()! })],
  ['a[href^="https://github.com/hecker/steuern"]', 'github_angeklickt', (e) => ({ ziel: e.getAttribute('href')! })],
  ['.figur button', 'bierdeckel_gedreht'],
]

/** Wer schneller unten ist, ist gesprungen und hat nicht gelesen. */
const LESEZEIT = 30_000

export function beobachten(melden: Melden) {
  addEventListener(
    'click',
    (k) => {
      for (const [wahl, name, angaben] of KLICKS) {
        const e = (k.target as Element).closest?.<HTMLElement>(wahl)
        if (e) return melden(name, angaben?.(e))
      }
    },
    { capture: true },
  )

  // „toggle“ steigt nicht auf, deshalb direkt am Element
  document.querySelector<HTMLDetailsElement>('.auftrag details')?.addEventListener('toggle', (e) => (e.target as HTMLDetailsElement).open && melden('prompt_angesehen'))

  const merz = document.querySelector('[aria-controls$="-karikatur"]')
  if (merz)
    new MutationObserver(() => merz.getAttribute('aria-expanded') === 'true' && melden('merz_kopf_angesehen')).observe(merz, { attributeFilter: ['aria-expanded'] })

  const ende = location.pathname.startsWith('/ratgeber/') && document.getElementById('quellen')
  if (ende) {
    let unten = false
    const waechter = new IntersectionObserver(([e]) => {
      unten = e!.isIntersecting
      pruefen()
    })
    const pruefen = () => {
      if (!unten || performance.now() < LESEZEIT) return
      waechter.disconnect()
      melden('ratgeber_gelesen', { ratgeber: location.pathname.split('/').pop()! })
    }
    waechter.observe(ende)
    setTimeout(pruefen, LESEZEIT - performance.now())
  }
}
