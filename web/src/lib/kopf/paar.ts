/*! Enthält Teile von Hairline, Copyright (c) 2026 Lucas Marques, MIT-Lizenz: /lizenzen.txt */
/** Der Deckel lehnt am Glas, auf dem Handy allein, auf großen Schirmen mitten auf dem Tresen. Er dreht sich zur nächsten Rechnung um. */
import { Cam, clamp, proj, rad, type Camera } from '../../hairline/iso'
import { bezier, reducedMotion, spring, stepS } from '../../hairline/motion'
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
  /** Folgt der Blick dem Zeiger? */
  folgt: boolean
}

export const FELD = { b: 520, h: 590 }
export const ALLEIN: Blick = { az: -9, k: 0.29, s: 3.2, ox: 372, oy: 530, boden: 0, folgt: true }

const zuege = [0, 1, 2].map((n) => rechnung(n))
const liste = zug(strichliste(27, -39))

const kamera = (v: Blick, nx: number, ny: number): Camera => {
  const f = v.folgt ? 1 : 0
  const C = Cam(v.az + nx * 13 * f, v.k + ny * 0.07 * f, v.s)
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

export function bild(v: Blick, nx = 0, ny = 0, dreh = 0, karte = 0): Bild {
  const C = kamera(v, nx, ny), P = proj(C)
  const eigen = anlehnen(v, dreh + nx * 0.055)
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

/** Millimeter je Sekunde, die der Stift schreibt */
const TEMPO = 210

/** Beginn und Dauer eines Strichs in Millisekunden. Je Strich eine Animation, damit sich der Deckel dabei weiter bewegen kann. */
const takt = (z: Schriftzug, i: number) => {
  const s = z.striche[i]!
  return { ab: (s.ab / TEMPO) * 1000, dauer: Math.max(60, ((s.bis - s.ab) / TEMPO) * 1000) }
}

export const zeiten = (karte: number) => zuege[karte]!.striche.map((_, i) => takt(zuege[karte]!, i))

/** Was der Knopf vorliest: die Rechnung, die gerade zu sehen ist. */
export const ansage = (karte: number) =>
  `Rechnung auf dem Bierdeckel: ${RECHNUNGEN[karte]!.map(([name, betrag]) => `${name} ${String(betrag).replace('-', 'minus ')}`).join(', ')}. Nächste Rechnung zeigen`

const WENDE = bezier(0.6, 0, 0.12, 1)
const NS = 'http://www.w3.org/2000/svg'

export function beleben(buehne: HTMLElement, v: Blick, zeilen: HTMLElement[]) {
  const q = (s: string) => [...buehne.querySelectorAll<SVGPathElement>(s)]
  const einzeln = { sil: q('[data-t=sil]'), rand: q('[data-t=rand]'), ring: q('[data-t=ring]'), liste: q('[data-t=liste]') }
  const glasteile = (['huelle', 'bier', 'linien', 'spiegel', 'schaum', 'rand', 'kuppe', 'obenauf'] as const).map((k) => [k, q(`[data-g=${k}]`)] as const)
  const schriftgruppe = buehne.querySelector<SVGGElement>('[data-t=zug]')!
  let striche = [...schriftgruppe.children] as SVGPathElement[]
  const nx = spring(0, { k: 70, c: 15, eps: 0.001 }), ny = spring(0, { k: 70, c: 15, eps: 0.001 })
  // Über dem Deckel dreht er sich ein Stück auf und verrät, dass es eine Rückseite gibt.
  const auf = spring(0, { k: 120, c: 14, eps: 0.0005 })
  let karte = 0, wunsch = 0, dreh = 0, wende: { von: number; t0: number; neu: boolean } | null = null
  const DAUER = 900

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

  // Der Build hat das erste Bild schon gezeichnet, neu gerechnet wird erst, wenn sich etwas bewegt.
  let gezeichnet = '0 0 0 0'
  const schleife = register(buehne, (dt, now) => {
    const a = stepS(nx, dt), b = stepS(ny, dt), c = stepS(auf, dt)
    if (wende) {
      const t = reducedMotion() ? 1 : clamp((now - wende.t0) / DAUER, 0, 1)
      dreh = wende.von + WENDE(t)
      if (wende.neu && dreh - wende.von >= 0.5) {
        wende.neu = false
        setzeKarte(wunsch)
      }
      if (t === 1) {
        dreh = wende.von + 1
        wende = karte === wunsch ? null : { von: dreh, t0: now, neu: true }
      }
    }
    const stand = `${nx.x} ${ny.x} ${dreh + auf.x} ${karte}`
    if (stand === gezeichnet) return a || b || c || !!wende
    gezeichnet = stand
    const neu = bild(v, nx.x, ny.x, dreh + auf.x, karte)
    for (const [k, els] of glasteile) els.forEach((e) => e.setAttribute('d', neu.glas[k]))
    einzeln.sil.forEach((e) => e.setAttribute('d', neu.sil))
    einzeln.rand.forEach((e) => e.setAttribute('d', neu.rand))
    einzeln.ring.forEach((e) => e.setAttribute('d', neu.ring))
    einzeln.liste.forEach((e) => e.setAttribute('d', neu.liste))
    striche.forEach((e, i) => e.setAttribute('d', neu.zug[i]!))
    return a || b || c || !!wende
  })

  const knopf = buehne.querySelector('button')!
  knopf.hidden = false
  const zeige = (n: number) => {
    if (n === wunsch) return
    wunsch = n
    knopf.setAttribute('aria-label', ansage(n))
    if (!wende) wende = { von: dreh, t0: performance.now(), neu: true }
    schleife.wake()
  }

  const kopf = buehne.closest<HTMLElement>('.auftakt')!
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    kopf.addEventListener('pointermove', (e) => {
      if (reducedMotion()) return
      const r = buehne.getBoundingClientRect()
      nx.t = clamp((e.clientX - r.left - r.width * 0.45) / (r.width * 0.9), -1, 1)
      ny.t = clamp((e.clientY - r.top - r.height * 0.6) / (r.height * 0.8), -1, 1)
      schleife.wake()
    })
    kopf.addEventListener('pointerleave', () => {
      nx.t = ny.t = 0
      schleife.wake()
    })
    // Wer unten über eine Aufgabe fährt, sieht oben ihre Rechnung.
    zeilen.forEach((z, i) => z.addEventListener('pointerenter', () => zeige(i)))
  } else if (!reducedMotion()) {
    // Ohne Zeiger dreht sich der Deckel beim ersten Weiterrollen einmal um.
    const einmal = () => {
      if (scrollY < 90) return
      removeEventListener('scroll', einmal)
      if (wunsch === 0) zeige(1)
    }
    addEventListener('scroll', einmal, { passive: true })
  }
  knopf.addEventListener('click', () => zeige((wunsch + 1) % 3))
  const lupfe = (t: number) => () => {
    auf.t = t
    schleife.wake()
  }
  knopf.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && !reducedMotion() && lupfe(0.09)())
  knopf.addEventListener('pointerleave', lupfe(0))
}
