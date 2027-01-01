/*! Enthält Teile von Hairline, Copyright (c) 2026 Lucas Marques, MIT-Lizenz: /lizenzen.txt */
/** Der Deckel lehnt am Glas, auf dem Handy allein, auf großen Schirmen mitten auf dem Tresen. Er dreht sich nur bei einem bewussten Klick, Tipp oder Tastendruck um, sonst bewegt er sich nie. */
import { Cam, clamp, proj, rad, type Camera } from '../../hairline/iso'
import { bezier, reducedMotion } from '../../hairline/motion'
import { register } from '../../hairline/stage'
import { abdruck, deckel, glas, offen, rechnung, RECHNUNGEN, schreibe, strichliste, zug, type Lage, type Schriftzug } from './raum'

/** Von wo man das Paar sieht. */
export interface Blick {
  az: number
  k: number
  s: number
  ox: number
  oy: number
  /** Höhe der Unterlage in Millimetern */
  boden: number
}

export const FELD = { b: 520, h: 590 }
export const ALLEIN: Blick = { az: -9, k: 0.29, s: 3.2, ox: 372, oy: 530, boden: 0 }

const zuege = [0, 1, 2].map((n) => rechnung(n))
const liste = zug(strichliste(27, -39))

const kamera = (v: Blick): Camera => {
  const C = Cam(v.az, v.k, v.s)
  C.ox = v.ox
  C.oy = v.oy
  return C
}

/** Der Deckel steht vor dem Glas auf der Kante und lehnt oben am Bauch. dreh läuft in halben Umdrehungen. */
function anlehnen(v: Blick, dreh: number): Lage {
  const w = dreh * Math.PI, cw = Math.cos(w), sw = Math.sin(w)
  // beim Umdrehen kommt er dem Betrachter entgegen und hebt kurz ab
  const weg = Math.abs(sw)
  const neig = rad(13 * (1 - weg * 0.75)), cn = Math.cos(neig), sn = Math.sin(neig)
  // in Ruhe liegt die Unterkante im Bild waagerecht
  const dz = rad(-v.az), cz = Math.cos(dz), sz = Math.sin(dz)
  return (u, v0, d) => {
    const x = u * cw + d * sw, t = -u * sw + d * cw // Drehung um die eigene Hochachse
    const h = 47 - v0
    const y = t * cn - h * sn, z = h * cn + t * sn
    const y2 = 53 + weg * 40 + y
    return [-50 + x * cz - y * sz * 0.2, y2 + x * sz, z + weg * 9 + 0.8 + v.boden]
  }
}

export interface Bild {
  glas: ReturnType<typeof glas>
  sil: string
  rand: string
  ring: string
  liste: string
  zug: string[]
}

export function bild(v: Blick, dreh = 0, karte = 0): Bild {
  const C = kamera(v), P = proj(C)
  const eigen = anlehnen(v, dreh)
  // Schrift steht immer auf der Seite, die man gerade sieht: hinten ist u gespiegelt
  const L: Lage = offen(P, eigen) ? eigen : (u, v, w) => eigen(-u, v, -w)
  const u = deckel(P, eigen)
  return {
    glas: glas(C, P(0, 0, v.boden), 0.9),
    sil: u.sil,
    rand: u.rand,
    ring: abdruck(P, L, -27, -57, 33.4) + abdruck(P, L, -27, -57, 32, 20, 130),
    liste: schreibe(P, L, liste),
    // genau von der Seite gesehen wäre die Schrift nur ein Knäuel
    zug: zuege[karte]!.striche.map((s) => Math.abs(Math.cos(dreh * Math.PI)) < 0.16 ? '' : schreibe(P, L, { striche: [{ ...s, ab: 0, bis: s.bis - s.ab }], laenge: s.bis - s.ab })),
  }
}

/** Kürzt die Pfade im HTML auf eine Nachkommastelle, das ist weniger als ein Zehntel Pixel. */
export const knapp = (d: string) => d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(+n * 10) / 10))

/** Millimeter je Sekunde, die der Stift schreibt */
const TEMPO = 210

/** Beginn und Dauer eines Strichs in Millisekunden. Je Strich eine Animation, damit sich der Deckel dabei weiter bewegen kann. */
const takt = (z: Schriftzug, i: number) => {
  const s = z.striche[i]!
  return { ab: (s.ab / TEMPO) * 1000, dauer: Math.max(60, ((s.bis - s.ab) / TEMPO) * 1000) }
}

export const zeiten = (karte: number) => zuege[karte]!.striche.map((_, i) => takt(zuege[karte]!, i))

/** Was der Knopf vorliest: die Rechnung, die gerade zu sehen ist. */
export const ansage = (karte: number, sprache: string) => {
  const rechnung = RECHNUNGEN[karte]!.map(([name, betrag]) => `${name} ${String(betrag).replace('-', 'minus ')}`).join(', ')
  return sprache === 'en' ? `Sum on the beer coaster, in German: ${rechnung}. Show the next one` : `Rechnung auf dem Bierdeckel: ${rechnung}. Nächste Rechnung zeigen`
}

const WENDE = bezier(0.6, 0, 0.12, 1)
const NS = 'http://www.w3.org/2000/svg'

const DAUER = 900

export function beleben(buehne: HTMLElement, v: Blick) {
  const q = (s: string) => [...buehne.querySelectorAll<SVGPathElement>(s)]
  const teile = (['sil', 'rand', 'ring', 'liste'] as const).map((k) => [k, q(`[data-t=${k}]`)] as const)
  const schriftgruppe = buehne.querySelector<SVGGElement>('[data-t=zug]')!
  let striche = [...schriftgruppe.children] as SVGPathElement[]
  /** halbe Umdrehungen: Vorder- oder Rückseite */
  let dreh = 0
  let karte = 0
  let wende: { t0: number; neu: number } | null = null

  const setzeKarte = (n: number) => {
    karte = n
    schriftgruppe.replaceChildren(
      ...zeiten(n).map(({ ab, dauer }) => {
        const p = document.createElementNS(NS, 'path')
        p.setAttribute('class', 'tinte strich')
        p.setAttribute('pathLength', '1')
        p.style.animationDelay = `${Math.round(ab * 0.6)}ms`
        p.style.animationDuration = `${Math.round(dauer * 0.6)}ms`
        return p
      }),
    )
    striche = [...schriftgruppe.children] as SVGPathElement[]
  }

  // Der Build hat das erste Bild schon gezeichnet, neu gerechnet wird nur während einer Drehung.
  const schleife = register(buehne, (_, now) => {
    if (!wende) return false
    const t = reducedMotion() ? 1 : clamp((now - wende.t0) / DAUER, 0, 1)
    const weg = WENDE(t)
    if (weg >= 0.5 && karte !== wende.neu) setzeKarte(wende.neu)
    const neu = bild(v, dreh + weg, karte)
    for (const [k, els] of teile) els.forEach((e) => e.setAttribute('d', neu[k]))
    striche.forEach((e, i) => e.setAttribute('d', neu.zug[i]!))
    if (t < 1) return true
    dreh = (dreh + 1) % 2
    wende = null
    return false
  })

  const knopf = buehne.querySelector('button')!
  knopf.hidden = false
  // Der Klick ist der einzige Auslöser. Während einer Drehung zählt kein weiterer, so läuft nie eine nach.
  knopf.addEventListener('click', () => {
    if (wende) return
    wende = { t0: performance.now(), neu: (karte + 1) % RECHNUNGEN.length }
    knopf.setAttribute('aria-label', ansage(wende.neu, document.documentElement.lang))
    schleife.wake()
  })
  // Gehaltenes Enter löst sonst immer neue Klicks aus.
  knopf.addEventListener('keydown', (e) => e.repeat && e.key === 'Enter' && e.preventDefault())
}
