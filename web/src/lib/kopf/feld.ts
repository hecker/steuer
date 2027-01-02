/*! Enthält Teile von Hairline, Copyright (c) 2026 Lucas Marques, MIT-Lizenz: /lizenzen.txt */
/** Ein Tresen voller Bierdeckel für große Schirme. Unter dem Zeiger fächern sich die Stapel ruhig auf, von allein bewegt sich nichts, in der Mitte steht das Glas. */
import { Cam, r2, unproj } from '../../hairline/iso'
import { reducedMotion, spring, stepS } from '../../hairline/motion'
import { register } from '../../hairline/stage'
import type { Blick } from './paar'

export const FELD = { b: 3600, h: 712 }
export const RASTER = 116, DICKE = 1.6, ENGE = 3.4
const S = 2.5

export const C = Cam(45, 0.5, S)
C.ox = FELD.b / 2 + 56
C.oy = 386
/** Das Paar steht auf demselben Tresen, nur ist sein Raum nicht mit den Deckeln gedreht. */
export const MITTE: Blick = { az: 0, k: 0.5, s: S, ox: C.ox, oy: C.oy, boden: DICKE }
/** Verschiebung nach oben je Millimeter Höhe. */
const HOCH = S * Math.sqrt(0.75)
export const hoehe = (z: number) => r2(-z * HOCH)

export function beleben(buehne: HTMLElement) {
  const svg = buehne.querySelector('svg')!
  const kante = buehne.querySelector<SVGElement>('[data-t=kante]')!
  const gruppen = [...buehne.querySelectorAll<SVGGElement>('[data-t=turm]')]
  const tuerme = gruppen.map((g) => {
    const [i, j, n, form] = g.dataset.ort!.split(' ').map(Number) as [number, number, number, number]
    const s = { i, j, n, form, fest: g.hasAttribute('data-fest') }
    return { s, g, deckel: [...g.querySelectorAll<SVGElement>('[data-d]')], auf: g.querySelector<SVGElement>('[data-auf]'), sp: spring(0, { k: 40, c: 13, eps: 0.004 }), alt: 0 }
  })
  let ort: [number, number] | null = null, gewaehlt = -1

  const setze = () => {
    let nah = -1, best = 0.72
    tuerme.forEach((t, n) => {
      // worauf das Glas steht, das bleibt liegen
      if (t.s.fest) return
      const d = ort ? Math.hypot(ort[0] - t.s.i * RASTER, ort[1] - t.s.j * RASTER) / RASTER : 99
      t.sp.t = d > 3 ? 0 : Math.exp(-(d * d) / 1.5)
      if (d < best) {
        best = d
        nah = n
      }
    })
    if (nah !== gewaehlt) {
      gewaehlt = nah
      kante.style.display = nah < 0 ? 'none' : ''
      if (nah < 0) return
      const t = tuerme[nah]!
      t.deckel.at(-1)!.after(kante)
      kante.setAttribute('href', `#umriss${t.s.form}`)
      t.alt = NaN
    }
  }

  const schleife = register(buehne, (dt) => {
    let lauf = false
    for (const t of tuerme) {
      if (stepS(t.sp, dt)) lauf = true
      if (t.sp.x === t.alt) continue
      t.alt = t.sp.x
      const n = t.s.n, a = t.sp.x
      // hohe Stapel fächern auf, einzelne Deckel heben ab
      const luecke = ENGE + a * (n > 1 ? 46 / (n + 1.5) : 0), sockel = a * (n > 1 ? 3 : 15)
      t.deckel.forEach((e, k) => e.setAttribute('transform', `translate(0 ${hoehe(k ? sockel + k * luecke : sockel)})`))
      const oben = `translate(0 ${hoehe(sockel + (n - 1) * luecke)})`
      t.auf?.setAttribute('transform', oben)
      if (kante.parentNode === t.g) kante.setAttribute('transform', oben)
    }
    return lauf
  })

  const zeige = (x: number, y: number) => {
    // bei weniger Bewegung wandert auch die Kante nicht mit
    if (reducedMotion()) return
    const m = svg.getScreenCTM()
    if (!m) return
    ort = unproj(C, (x - m.e) / m.a, (y - m.f) / m.d + 10, 0)
    setze()
    schleife.wake()
  }
  let los = 0
  const folge = (e: PointerEvent) => {
    clearTimeout(los)
    // über dem Deckel am Glas bleibt der Tresen ruhig
    if ((e.target as Element).closest('button')) {
      ort = null
      setze()
      schleife.wake()
    } else zeige(e.clientX, e.clientY)
  }
  buehne.addEventListener('pointermove', folge)
  buehne.addEventListener('pointerdown', folge)
  buehne.addEventListener('pointerleave', (e) => {
    los = window.setTimeout(
      () => {
        ort = null
        setze()
        schleife.wake()
      },
      e.pointerType === 'mouse' ? 0 : 1400,
    )
  })
}
