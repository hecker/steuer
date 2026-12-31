/*! Enthält Teile von Hairline, Copyright (c) 2026 Lucas Marques, MIT-Lizenz: /lizenzen.txt */
/** Der Tresen im Build: alle Formen und Schriften. Im Browser läuft nur feld.ts. */
import { facing, open, proj, r2, ringAt, rrect, run } from '../../hairline/iso'
import { C, DICKE, RASTER } from './feld'
import { abdruck, DECKEL, deckel, lage, rechnung, schreibe, strichliste, zug } from './raum'

const P = proj(C)
const O = P(0, 0, 0)

/** Niemand legt Deckel genau aus: jeder ist einer von fünf leicht verdrehten. */
const DREHUNG = [-8, -3.5, 0, 4, 9]
const innen = rrect(-DECKEL / 2 + 2, -DECKEL / 2 + 2, DECKEL / 2 - 2, DECKEL / 2 - 2, 7, 10)
export const FORMEN = DREHUNG.map((w) => {
  const L = lage(0, 0, DICKE / 2, w), g = (w * Math.PI) / 180, vorn = facing(C)
  const gedreht = innen.map((q) => ({
    u: q.u * Math.cos(g) - q.v * Math.sin(g), v: q.u * Math.sin(g) + q.v * Math.cos(g),
    nu: q.nu * Math.cos(g) - q.nv * Math.sin(g), nv: q.nu * Math.sin(g) + q.nv * Math.cos(g),
  }))
  return { sil: deckel(P, L, DICKE).sil, rand: open(ringAt(P, run(gedreht, vorn), DICKE)) }
})

let saat = 5
const zufall = () => {
  saat = (saat * 16807) % 2147483647
  return saat / 2147483647
}

export interface Stapel {
  i: number
  j: number
  x: number
  y: number
  /** Form jedes Deckels von unten nach oben */
  formen: number[]
  /** trägt Glas und Deckel */
  fest: boolean
  marke: string
  art: 'tinte' | 'bleistift' | 'innen'
}

const huegel = (s: number, t: number) =>
  4 * Math.exp(-((s - 4) ** 2 / 1.2 + (t - 0) ** 2 / 1.2)) + 5 * Math.exp(-((s + 3.6) ** 2 / 1.4 + (t + 0.2) ** 2 / 1.2))

export const STAPEL: Stapel[] = []
for (let t = -1; t <= 3; t++) {
  for (let s = -9; s <= 9; s++) {
    if ((s + t) % 2) continue
    const i = (s + t) / 2, j = (t - s) / 2, haupt = t === 2 && Math.abs(s) === 2
    const fest = (s === 0 && t === 0) || (s === -1 && t === 1), ruhig = haupt || fest
    const q = P(i * RASTER + (ruhig ? 0 : zufall() * 9 - 4.5), j * RASTER + (ruhig ? 0 : zufall() * 9 - 4.5), 0)
    const n = ruhig ? 1 : 1 + Math.round(huegel(s, t))
    const formen = Array.from({ length: n }, () => Math.floor(zufall() * 5))
    if (haupt) formen[0] = s < 0 ? 1 : 3
    const auf = lage(0, 0, 0, -90 + DREHUNG[formen.at(-1)!]!)
    const st: Stapel = { i, j, x: r2(q[0] - O[0]), y: r2(q[1] - O[1]), formen, fest, marke: '', art: 'innen' }
    if (haupt) {
      st.marke = schreibe(P, auf, rechnung(s < 0 ? 1 : 2), 1, DICKE)
      st.art = 'tinte'
    } else if ((s === -3 && t === 1) || (s === 6 && t === 2)) {
      const L: typeof auf = (a, b) => auf(a, b, DICKE)
      st.marke = abdruck(P, L, 9, -10, 33.4) + abdruck(P, L, 9, -10, 32, 20, 250)
    } else if (s === 3 && t === 1) {
      st.marke = schreibe(P, auf, zug([...strichliste(-33, -33, 1.6), ...strichliste(-10, -33, 1.6).slice(0, 2)]), 1, DICKE)
      st.art = 'bleistift'
    }
    STAPEL.push(st)
  }
}
