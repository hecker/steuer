/** Zeigt die Karikatur zu ihrer Textstelle: bei Maus, Tastaturfokus und Tipp. Escape, Wegbewegen oder ein Tipp daneben schließt sie. */

/** Abstand zum Namen und zum Rand des Fensters */
const LUFT = 10

export function beleben(karte: HTMLElement) {
  const name = document.getElementById(karte.dataset.zu!)
  if (!name) return
  const ort = karte.parentElement!
  const augen = karte.querySelector<SVGGElement>('[data-augen]')!
  const striche = [...karte.querySelectorAll('.striche path')]
  const ruhig = matchMedia('(prefers-reduced-motion: reduce)')
  let offen = false, besuche = 0, warten = 0
  /** Womit zuletzt gedrückt wurde. Leer heißt Tastatur oder Vorlesegerät. */
  let zeiger = ''

  name.tabIndex = 0
  name.setAttribute('role', 'button')
  name.setAttribute('aria-controls', karte.id)
  name.setAttribute('aria-expanded', 'false')

  /** Über dem Namen, damit der Absatz lesbar bleibt. Reicht der Platz nicht, darunter. */
  const setzen = () => {
    const n = name.getBoundingClientRect(), o = ort.getBoundingClientRect()
    const b = karte.offsetWidth, h = karte.offsetHeight
    const rechts = document.documentElement.clientWidth - b - LUFT
    const x = Math.max(LUFT, Math.min(n.left + n.width / 2 - b / 2, rechts))
    const y = n.top - h - LUFT >= 0 ? n.top - h - LUFT : n.bottom + LUFT
    karte.style.left = `${x - o.left}px`
    karte.style.top = `${y - o.top}px`
  }

  const zeigen = (an: boolean) => {
    clearTimeout(warten)
    if (an === offen) return
    offen = an
    if (an) {
      setzen()
      // wie in der Kneipe: je Besuch ein Strich, nach fünf geht es von vorn los
      const n = besuche++ % striche.length
      striche.forEach((s, i) => s.classList.toggle('da', i <= n))
    } else {
      karte.classList.remove('folgt')
      augen.style.transform = ''
    }
    karte.classList.toggle('offen', an)
    name.setAttribute('aria-expanded', String(an))
  }
  const gleich = (an: boolean, ms: number) => {
    clearTimeout(warten)
    warten = window.setTimeout(() => zeigen(an), ms)
  }

  for (const e of [name, karte]) {
    e.addEventListener('pointerenter', (a) => a.pointerType === 'mouse' && gleich(true, 60))
    // die kurze Frist reicht, um vom Namen auf das Kärtchen zu fahren
    e.addEventListener('pointerleave', (a) => a.pointerType === 'mouse' && !name.matches(':focus-visible') && gleich(false, 180))
  }
  name.addEventListener('focus', () => name.matches(':focus-visible') && zeigen(true))
  name.addEventListener('blur', () => zeigen(false))
  name.addEventListener('click', () => {
    zeigen(zeiger === 'mouse' || !offen)
    zeiger = ''
  })
  name.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (!e.repeat) zeigen(!offen)
  })

  document.addEventListener('keydown', (e) => e.key === 'Escape' && zeigen(false))
  document.addEventListener('pointerdown', (e) => {
    const ziel = e.target as Node
    zeiger = name.contains(ziel) ? e.pointerType : ''
    if (!name.contains(ziel) && !karte.contains(ziel)) zeigen(false)
  })
  addEventListener('resize', () => {
    zeigen(false)
    // sonst ragt die unsichtbare Karte nach dem Drehen des Handys aus dem Bild
    karte.style.left = karte.style.top = ''
  })

  document.addEventListener('pointermove', (e) => {
    if (!offen || e.pointerType !== 'mouse' || ruhig.matches) return
    const k = karte.getBoundingClientRect()
    const dx = e.clientX - (k.left + k.width / 2), dy = e.clientY - (k.top + k.height * 0.35)
    const weit = Math.max(60, Math.hypot(dx, dy))
    karte.classList.add('folgt')
    augen.style.transform = `translate(${((dx / weit) * 3.4).toFixed(2)}px, ${((dy / weit) * 2).toFixed(2)}px)`
  })
}
