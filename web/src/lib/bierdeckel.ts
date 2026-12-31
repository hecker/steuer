/*! Enthält Teile von Hairline, Copyright (c) 2026 Lucas Marques, MIT-Lizenz: /lizenzen.txt */
/**
 * Hairline-Figur: ein Bierdeckel mit Strichliste und einer kurzen Rechnung, darauf ein Bierkrug. Unter dem
 * Zeiger hebt sich der Krug, und die Summe erscheint.
 */
import { Cam, circ, facing, fillet, fit, hull, open, poly, prism, proj, r2, ringAt, rrect, run, seg, type Ring, type Vec2 } from '../hairline/iso'
import { reducedMotion, spring, stepS } from '../hairline/motion'
import { pointer, register } from '../hairline/stage'

const SEITE = 124
const DICKE = 5
const KRUG = { x: 76, y: 42, radius: 20, hoehe: 48 }
const HUB = 44

const kamera = Cam(29, 0.6, 1.98)
fit(kamera, [[0, 0, 0], [SEITE, SEITE, 0], [SEITE, 0, 0], [0, SEITE, 0]], 200, 204)
const punkt = proj(kamera)
const vorn = facing(kamera)

/** Ziffern als Kurvenzüge auf 10 × 16 Einheiten: Befehl und Punkte. */
const ZEICHEN: Record<string, [string, ...number[]][]> = {
  '0': [['M', 5, 0], ['C', 1, 0, 0, 4, 0, 8], ['C', 0, 12, 1, 16, 5, 16], ['C', 9, 16, 10, 12, 10, 8], ['C', 10, 4, 9, 0, 5, 0]],
  '1': [['M', 2, 4], ['L', 6, 0], ['L', 6, 16]],
  '2': [['M', 0.5, 4], ['C', 1, 1, 3, 0, 5, 0], ['C', 8, 0, 9.5, 2, 9.5, 4.5], ['C', 9.5, 8, 3, 11, 0, 16], ['L', 10, 16]],
  '3': [['M', 0.5, 2.5], ['C', 2, 0.5, 3.5, 0, 5, 0], ['C', 8, 0, 9.3, 1.8, 9.3, 4], ['C', 9.3, 6.3, 7.5, 7.6, 4, 7.6], ['C', 8, 7.6, 10, 9.3, 10, 11.8], ['C', 10, 14.5, 8, 16, 5, 16], ['C', 3, 16, 1, 15.2, 0, 13.3]],
  '7': [['M', 0, 0], ['L', 10, 0], ['L', 4, 16]],
  '8': [['M', 5, 7.5], ['C', 2.5, 7.5, 1, 6, 1, 3.8], ['C', 1, 1.5, 2.5, 0, 5, 0], ['C', 7.5, 0, 9, 1.5, 9, 3.8], ['C', 9, 6, 7.5, 7.5, 5, 7.5], ['C', 2, 7.5, 0, 9, 0, 11.7], ['C', 0, 14.5, 2, 16, 5, 16], ['C', 8, 16, 10, 14.5, 10, 11.7], ['C', 10, 9, 8, 7.5, 5, 7.5]],
  '−': [['M', 1, 8.5], ['L', 8, 8.5]],
}
const ZIFFER = 0.8
const SCHRITT = 13.2 * ZIFFER

const auf = (x: number, y: number) => punkt(x, y, DICKE)

/** Schreibt rechtsbündig auf den Deckel. */
const schreibe = (text: string, rechts: number, oben: number) =>
  [...text]
    .flatMap((z, i) => {
      const links = rechts - (text.length - i) * SCHRITT
      return ZEICHEN[z]!.map(([befehl, ...zahlen]) => {
        let d = befehl
        for (let k = 0; k < zahlen.length; k += 2) {
          d += auf(links + zahlen[k]! * ZIFFER, oben + zahlen[k + 1]! * ZIFFER).map(r2).join(' ') + ' '
        }
        return d
      })
    })
    .join('')

const RECHTS = 108
const zeile = (n: number) => 14 + n * 20.5

const block = (ab: number) =>
  [0, 1, 2, 3].map((i) => seg(auf(9, ab + i * 5), auf(20, ab + 0.6 + i * 5))).join('') + seg(auf(11, ab + 18.5), auf(18, ab - 3.5))

const wand: Ring = circ(KRUG.radius, 72).map((q) => ({ ...q, u: q.u + KRUG.x, v: q.v + KRUG.y }))
const sichtbar = run(wand, vorn)
const FACETTEN = [0.2, 0.4, 0.6, 0.8].map((t) => sichtbar[Math.round(t * (sichtbar.length - 1))]!)

/** Radius des Krugs in Bildpunkten. */
const R = KRUG.radius * kamera.S

type Bogen = [x: number, y: number, rundung: number]
/**
 * Umriss der Schaumkrone in Krugradien um die Mitte des Rands, im Uhrzeigersinn ab links unten.
 * Wenige, ungleich breite und flache Bögen; vorn läuft der Schaum an einer Stelle über.
 */
const SCHAUM: Bogen[] = [
  [-1.05, 0.26, 0],
  [-0.98, -0.2, 0.62],
  [-0.3, -0.62, 0.84],
  [0.52, -0.55, 0.86],
  [1.0, -0.16, 0.8],
  [1.05, 0.24, 0.64],
  [0.42, 0.66, 0.92],
  [-0.22, 0.72, 0.95],
  [-0.56, 0.86, 0.54],
  [-0.68, 0.58, 0.9],
  [-1.05, 0.26, 0.8],
]
/** Feine Bögen auf dem Schaum, jeweils Anfang und Ende. */
const FALTEN: [Bogen, Bogen][] = [
  [[-0.6, -0.02, 0], [-0.06, -0.2, 0.72]],
  [[0.24, 0.2, 0], [0.68, 0.08, 0.72]],
]

const boegen = ([mx, my]: Vec2, punkte: Bogen[]) =>
  punkte
    .map(([x, y, rundung], i) => {
      const ziel = `${r2(mx + x * R)} ${r2(my + y * R)}`
      if (i === 0) return `M${ziel}`
      const [vx, vy] = punkte[i - 1]!
      const r = r2(Math.hypot(x - vx, y - vy) * R * rundung)
      return `A${r} ${r} 0 0 1 ${ziel}`
    })
    .join('')

/** Henkel in der Bildebene, links, damit die Rechnung frei bleibt. */
function henkel([mx, my]: Vec2) {
  const form = (x: number, oben: number, unten: number, rund: number) =>
    fillet([[-R + 6, -unten], [-R - x, -unten], [-R - x, -oben], [-R + 6, -oben]], [0.1, rund, rund, 0.1], 8)
      .map(([x, y]): Vec2 => [mx + x, my + y])
  return poly(form(25, 68, 11, 18)) + poly(form(16, 59, 20, 10))
}

function krug(hub: number) {
  const z = DICKE + hub
  const oben = z + KRUG.hoehe
  const rand = punkt(KRUG.x, KRUG.y, oben)
  return {
    henkel: henkel(punkt(KRUG.x, KRUG.y, z)),
    wand: poly(hull(ringAt(punkt, wand, z).concat(ringAt(punkt, wand, oben)))),
    kante: FACETTEN.map((q) => seg(punkt(q.u, q.v, z + 8), punkt(q.u, q.v, oben - 4))).join('') + open(ringAt(punkt, sichtbar, z + 4)),
    schaum: boegen(rand, SCHAUM) + 'Z',
    falten: FALTEN.map((f) => boegen(rand, f)).join(''),
  }
}

/** Das ruhende Bild. Steht fertig im HTML, damit die Figur auch ohne JavaScript da ist. */
export const ruhebild = {
  deckel: prism(punkt, vorn, rrect(0, 0, SEITE, SEITE, 17, 9), rrect(1.5, 1.5, SEITE - 1.5, SEITE - 1.5, 15.5, 9), 0, DICKE),
  striche: block(58) + block(86),
  zeilen: [
    schreibe('1200', RECHTS, zeile(0)),
    schreibe('−300', RECHTS, zeile(1)),
    schreibe('−120', RECHTS, zeile(2)),
    schreibe('−80', RECHTS, zeile(3)) + seg(auf(RECHTS - 52, zeile(4) - 2), auf(RECHTS, zeile(4) - 2)),
  ],
  summe: schreibe('700', RECHTS, zeile(4) + 3),
  krug: krug(0),
}

/** Die Figur im gehobenen Zustand, für die Vorschaubilder. */
export const endbild = { ...ruhebild, krug: krug(HUB) }

export function beleben(buehne: HTMLElement) {
  const teile = ['henkel', 'wand', 'kante', 'schaum', 'falten'] as const
  const pfade = teile.map((t) => buehne.querySelector(`[data-teil=${t}]`)!)
  const hub = spring(0)

  const schleife = register(buehne, (dt) => {
    const vorher = hub.x
    const bewegt = stepS(hub, dt)
    if (hub.x !== vorher) {
      const neu = krug(hub.x)
      teile.forEach((t, i) => pfade[i]!.setAttribute('d', neu[t]))
    }
    return bewegt
  })

  const hebe = (oben: boolean) => {
    if (oben === buehne.classList.contains('oben')) return
    buehne.classList.toggle('oben', oben)
    hub.t = oben ? HUB : 0
    schleife.wake()
  }

  if (!matchMedia('(hover: none)').matches) {
    pointer(buehne, { move: () => hebe(true), leave: () => hebe(false) })
    return
  }
  buehne.addEventListener('click', () => hebe(!buehne.classList.contains('oben')))
  if (reducedMotion()) return
  // Ohne Mauszeiger hebt sich der Krug einmal von selbst, sobald die Figur zu sehen ist.
  const beobachter = new IntersectionObserver(
    ([eintrag]) => {
      if (!eintrag?.isIntersecting) return
      beobachter.disconnect()
      setTimeout(() => hebe(true), 900)
    },
    { threshold: 0.6 },
  )
  beobachter.observe(buehne)
}
