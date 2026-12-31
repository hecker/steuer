/*! Enthält Teile von Hairline, Copyright (c) 2026 Lucas Marques, MIT-Lizenz: /lizenzen.txt */
/** Gegenstände für den Kopfbereich, alle in Millimetern und in einer gemeinsamen Parallelprojektion. */
import { hull, open, poly, r2, rrect, type Camera, type Projector, type Vec2, type Vec3 } from '../../hairline/iso'
import { glyphen } from './glyphen'

export const DECKEL = 94
export const DICKE = 1.6

/** Liegt der Punkt u, v auf der Oberseite, sagt die Lage, wo er im Raum ist. */
export type Lage = (u: number, v: number, w: number) => Vec3

/** Liegender Deckel mit Mitte x, y in der Höhe z, um dreh Grad gedreht. */
export function lage(x: number, y: number, z: number, dreh = 0): Lage {
  const g = Math.PI / 180, c = Math.cos(dreh * g), s = Math.sin(dreh * g)
  return (u, v, w) => [x + u * c - v * s, y + u * s + v * c, z + w]
}

export interface Umriss {
  sil: string
  rand: string
}

const RING = rrect(-DECKEL / 2, -DECKEL / 2, DECKEL / 2, DECKEL / 2, 9, 12)

/** Zeigt die Oberseite zum Betrachter? */
export function offen(P: Projector, L: Lage) {
  const a = P(...L(0, 0, 0)), b = P(...L(1, 0, 0)), c = P(...L(0, 1, 0))
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0
}

export function deckel(P: Projector, L: Lage, dicke = DICKE, ring = RING): Umriss {
  const oben = ring.map((q) => P(...L(q.u, q.v, dicke / 2)))
  const unten = ring.map((q) => P(...L(q.u, q.v, -dicke / 2)))
  return { sil: poly(hull(oben.concat(unten))), rand: poly(offen(P, L) ? oben : unten) }
}

/* ---------- Umdrehungskörper ---------- */

/** Radius und Höhe, von unten nach oben. */
export type Profil = readonly (readonly [r: number, z: number])[]

/** Feine Stützpunkte durch ein grobes Profil (Catmull-Rom). */
export function glatt(p: Profil, n = 5): Profil {
  const out: [number, number][] = []
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(p.length - 1, i + 2)]!
    for (let k = 0; k < n; k++) {
      const t = k / n
      const f = (j: 0 | 1) =>
        0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)
      out.push([Math.max(0, f(0)), f(1)])
    }
  }
  out.push([p.at(-1)![0], p.at(-1)![1]])
  return out
}

const kreis = (C: Camera, m: Vec2, r: number, z: number, von = 0, bis = 360, n = 72): Vec2[] => {
  const zf = Math.sqrt(1 - C.k * C.k)
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((von + ((bis - von) * i) / n) * Math.PI) / 180
    return [m[0] + C.S * r * Math.cos(a), m[1] + C.S * (r * C.k * Math.sin(a) - z * zf)]
  })
}

/** Ein Kreis um die Achse, vorn (0 bis 180) oder ganz. */
export const reif = (C: Camera, m: Vec2, r: number, z: number, von = 0, bis = 180) => {
  const p = kreis(C, m, r, z, von, bis)
  return bis - von >= 360 ? poly(p) : open(p)
}

/**
 * Umriss eines Umdrehungskörpers als eine Linie. Alle Ringe haben ihre Mitte auf der Achse, deshalb genügt je Bildzeile
 * der breiteste Ring. Die Zeilen liegen dicht, wo der Umriss umbiegt: am obersten und untersten Ring und am Fuß.
 */
export function umriss(C: Camera, m: Vec2, p: Profil) {
  const zf = Math.sqrt(1 - C.k * C.k)
  const ringe: [r: number, h: number][] = []
  for (let i = 0; i < p.length - 1; i++) {
    const [r0, z0] = p[i]!, [r1, z1] = p[i + 1]!
    // zwischen den Stützpunkten so fein, dass sich benachbarte Ringe weit überdecken
    const n = Math.max(1, Math.ceil(Math.hypot(r1 - r0, z1 - z0) / Math.max(0.35, r0 * C.k * 0.12)))
    for (let k = 0; k < n; k++) ringe.push([r0 + ((r1 - r0) * k) / n, (z0 + ((z1 - z0) * k) / n) * zf])
  }
  ringe.push([p.at(-1)![0], p.at(-1)![1] * zf])
  const breit = ringe.reduce((q, r) => (r[1] < 9 && r[0] > q[0] ? r : q))
  const zeilen: number[] = []
  for (const [r, h] of [ringe[0]!, breit, ringe.at(-1)!]) {
    for (let g = 0; g <= 90; g += 5) {
      const d = r * C.k * Math.cos((g * Math.PI) / 180)
      zeilen.push(d - h, -d - h)
    }
  }
  const unten = Math.max(...ringe.map(([r, h]) => r * C.k - h)), oben = Math.min(...ringe.map(([r, h]) => -r * C.k - h))
  const schritte = Math.ceil((unten - oben) / 2)
  for (let i = 0; i <= schritte; i++) zeilen.push(oben + ((unten - oben) * i) / schritte)
  // wo der Stiel in den Fuß übergeht, biegt der Umriss eng
  for (let y = -26 * zf; y < -2; y += 0.5) zeilen.push(y)
  zeilen.sort((x, y) => x - y)
  const rechts: Vec2[] = []
  let vor = -Infinity
  for (const y of zeilen) {
    if (y - vor < 0.12) continue
    vor = y
    let x = 0
    for (const [r, h] of ringe) {
      const q = (y + h) / (r * C.k)
      if (q > -1 && q < 1) x = Math.max(x, r * Math.sqrt(1 - q * q))
    }
    rechts.push([x, y])
  }
  const an = (v: 1 | -1) => ([x, y]: Vec2): Vec2 => [m[0] + C.S * x * v, m[1] + C.S * y]
  return poly(rechts.map(an(1)).concat(rechts.map(an(-1)).reverse()))
}

/** Umriss eines Körpers ohne Einbuchtung, die Achse darf wandern. */
const gewoelbt = (C: Camera, m: Vec2, p: readonly (readonly [r: number, z: number, x?: number])[]) =>
  poly(hull(p.flatMap(([r, z, x = 0]) => kreis(C, [m[0] + x * C.S, m[1]], r, z))))

/* ---------- Schrift ---------- */

export type Strich = Vec2[]
type Zeichen = [number, ...number[][]]
const MINUS: Zeichen = [560, [40, 262, 230, 270, 430, 292]]
const UE: Zeichen = [...glyphen.U!, [330, 790, 322, 720], [520, 800, 512, 730]]
const zeichen = (z: string): Zeichen => (z === '-' ? MINUS : z === 'Ü' ? UE : glyphen[z]!)

/** Punkte eines Strichs weich verbinden, damit auch groß keine Ecken zu sehen sind. */
function weich(p: Strich, n = 3): Strich {
  if (p.length < 3) return p
  const out: Strich = []
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(p.length - 1, i + 2)]!
    for (let k = 0; k < n; k++) {
      const t = k / n
      const f = (j: 0 | 1) =>
        b[j] + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j])))
      out.push([f(0), f(1)])
    }
  }
  out.push(p.at(-1)!)
  return out
}

/** Buchstabenpaare, die in dieser Schrift sonst ineinanderlaufen */
const LUFT: Record<string, number> = { US: 190, St: 90, Vo: 130, sg: 110, ga: 110, ng: 130, 'EÜ': 90, 'ÜR': 110 }

const breite = (text: string, groesse: number) =>
  [...text].reduce((b, z, i) => b + (zeichen(z)[0] + (LUFT[z + (text[i + 1] ?? '')] ?? 0)) * (groesse / 1000), 0)

/** Text als Striche in Millimetern, x ist links oder bei `rechts` der rechte Rand, y die Grundlinie. */
export function schrift(text: string, x: number, y: number, groesse: number, rechts = false): Strich[] {
  const s = groesse / 1000
  let ab = rechts ? x - breite(text, groesse) : x
  const out: Strich[] = []
  for (const [i, z] of [...text].entries()) {
    // ein Minus, kein Bindestrich
    const [weite, ...striche] = zeichen(z)
    for (const st of striche) {
      const p: Strich = []
      for (let i = 0; i < st.length; i += 2) p.push([ab + st[i]! * s, y - st[i + 1]! * s])
      out.push(weich(p))
    }
    ab += (weite + (LUFT[z + (text[i + 1] ?? '')] ?? 0)) * s
  }
  return out
}

const laenge = (p: Strich) => p.reduce((l, q, i) => (i ? l + Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0)

export interface Schriftzug {
  striche: { p: Strich; ab: number; bis: number }[]
  laenge: number
}

/** Reihenfolge und Zeit: zwischen zwei Strichen hebt der Stift kurz ab. */
export function zug(striche: Strich[], luft = 2.5): Schriftzug {
  let t = 0
  return {
    striche: striche.map((p) => {
      const l = laenge(p), s = { p, ab: t, bis: t + l }
      t += l + luft
      return s
    }),
    laenge: t,
  }
}

/** Offener Linienzug in Zehnteln und mit Abständen statt Orten: Schrift hat viele Punkte und steht im HTML. */
function knapp(p: readonly Vec2[]) {
  let [x, y] = p[0]!.map((n) => Math.round(n * 10)) as [number, number]
  let d = `M${x / 10} ${y / 10}l`
  for (const q of p.slice(1)) {
    const a = Math.round(q[0] * 10), b = Math.round(q[1] * 10)
    if (a === x && b === y) continue
    for (const n of [a - x, b - y]) d += (n < 0 || d.endsWith('l') ? '' : ' ') + String(n / 10).replace(/^(-?)0\./, '$1.')
    x = a
    y = b
  }
  return d.endsWith('l') ? `${d}0 0` : d
}

/** Der Schriftzug bis zur Stelle t (0 bis 1) auf einem Deckel. */
export function schreibe(P: Projector, L: Lage, z: Schriftzug, t = 1, w = DICKE / 2): string {
  const bis = t * z.laenge
  let d = ''
  for (const s of z.striche) {
    if (bis <= s.ab) break
    let rest = Math.min(bis, s.bis) - s.ab
    const p: Vec2[] = [P(...L(s.p[0]![0], s.p[0]![1], w))]
    for (let i = 1; i < s.p.length && rest > 0; i++) {
      const a = s.p[i - 1]!, b = s.p[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1])
      const f = l ? Math.min(1, rest / l) : 1
      p.push(P(...L(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, w)))
      rest -= l
    }
    d += knapp(p)
  }
  return d
}

/** Kreis auf dem Deckel, für den Abdruck eines Glases. */
export function abdruck(P: Projector, L: Lage, x: number, y: number, r: number, von = 0, bis = 360, halb = DECKEL / 2) {
  let d = '', an = false
  for (let i = 0; i <= 120; i++) {
    const a = ((von + ((bis - von) * i) / 120) * Math.PI) / 180
    const u = x + r * Math.cos(a), v = y + r * Math.sin(a)
    // an der runden Ecke endet auch der Abdruck
    const eu = Math.max(0, Math.abs(u) - halb + 9), ev = Math.max(0, Math.abs(v) - halb + 9)
    if (Math.hypot(eu, ev) > 8.4) {
      an = false
      continue
    }
    const q = P(...L(u, v, DICKE / 2))
    d += (an ? 'L' : 'M') + r2(q[0]) + ' ' + r2(q[1])
    an = true
  }
  return d
}

/* ---------- Das Glas: eine Pilstulpe ---------- */

const TULPE = glatt([[33, 0], [34, 1.5], [31, 4], [21, 7], [12.5, 10.6], [7.4, 15.6], [4.9, 24], [5, 36], [9, 44], [20, 56], [29, 74], [33.5, 98], [34.5, 122], [33.5, 148], [32.5, 162]], 6)
/** Das Bier darin, um die Wandstärke kleiner. */
const BIER = glatt([[0, 50], [8, 51], [17.4, 58], [26.2, 75], [30.8, 98], [31.9, 122], [31.2, 145]], 6)
/** Der Schaum wölbt sich genau aus dem Glasrand heraus, so gibt es dort nur eine Linie. Oben sitzt er nicht ganz gerade. */
const SCHAUM: readonly (readonly [r: number, z: number, x: number])[] = glatt([[32.5, 162], [31.4, 164.8], [27.8, 168.2], [21, 171], [12, 172.6], [0, 173]], 6).map(([r, z]) => [r, z, (z - 162) * 0.12])
/** Bläschen obenauf: Abstand von der Mitte, Winkel, Größe */
const OBEN = [[17, 35, 1.2], [21, 62, 0.7], [12, 150, 0.8], [20, 128, 1], [23, 108, 0.6]] as const
const BLASEN = [[52, 154.4, 1.3], [61, 150.8, 0.8], [70, 155.4, 0.7], [112, 152.8, 1.1], [121, 156, 0.6], [92, 150.6, 0.6], [134, 151.6, 0.8]] as const

/** Perlen, die im Bier aufsteigen: seitlich, Höhe, Größe */
const PERLEN = [[13, 119, 1.1], [16.5, 109, 0.8], [12, 98, 0.9], [15, 88, 0.6], [-14, 121, 0.8], [-17, 111, 1], [-13.5, 101, 0.6], [3, 124, 0.7]] as const

/** Alle Linien des Glases mit Fuß bei m. Die Reihenfolge ist die Malreihenfolge, groesse 1 ist ein Glas für 0,3 Liter. */
export function glas(kamera: Camera, m: Vec2, groesse = 1) {
  const C = { ...kamera, S: kamera.S * groesse }
  const zf = Math.sqrt(1 - C.k * C.k)
  const punkt = (r: number, w: number, z: number): Vec2 => [m[0] + C.S * r * Math.cos(w), m[1] + C.S * (r * C.k * Math.sin(w) - z * zf)]
  // Grenze zwischen Bier und Schaum, von Hand leicht unruhig
  const spiegel = open(
    Array.from({ length: 61 }, (_, i) => {
      const w = (i / 60) * Math.PI
      return punkt(31.4, w, 146.4 + Math.sin(w * 5 + 0.6) * 0.7 + Math.sin(w * 11) * 0.35)
    }),
  )
  const blase = ([x, y]: Vec2, r: number) => {
    const q = r2(r * C.S)
    return `M${r2(x - q)} ${r2(y)}a${q} ${q} 0 1 0 ${r2(2 * q)} 0a${q} ${q} 0 1 0 ${r2(-2 * q)} 0`
  }
  const blasen = BLASEN.map(([w, z, r]) => blase(punkt(31.2, (w * Math.PI) / 180, z), r)).join('') +
    PERLEN.map(([x, z, r]) => blase([m[0] + C.S * x, m[1] - C.S * z * zf], r)).join('')
  const [rx, ry] = punkt(0, 0, 162)
  const winkel = (q: Vec2) => Math.atan2(ry - q[1], q[0] - rx)
  const kuppe = hull(SCHAUM.flatMap(([r, z, x]) => kreis(C, [m[0] + x * C.S, m[1]], r, z)))
    .filter((q) => q[1] <= ry + 0.01)
    .sort((a, b) => winkel(a) - winkel(b))
  return {
    huelle: umriss(C, m, TULPE),
    bier: gewoelbt(C, m, [...BIER, [31.1, 157]]),
    linien: reif(C, m, 28.6, 3.6, 14, 166) + reif(C, m, 4.7, 32) + blasen,
    spiegel,
    schaum: gewoelbt(C, m, SCHAUM),
    // oben die Kuppe kräftig, vorn der Glasrand leise, sonst sieht der Schaum aus wie ein Deckel
    kuppe: open(kuppe),
    rand: reif(C, m, 32.5, 162, 0, 180),
    obenauf: OBEN.map(([d, w, r]) => blase(punkt(d, (w * Math.PI) / 180, 173 - (d * d) / 85), r)).join(''),
  }
}
export type GlasPfade = ReturnType<typeof glas>

/* ---------- Rechnungen ---------- */

/** Die drei Rechnungen, eine je Aufgabe. Das Ergebnis wird gerechnet, damit es immer stimmt. */
type Zeile = [name: string, betrag: number]
const rechne = (a: Zeile, b: Zeile, ergebnis: string): Zeile[] => [a, b, [ergebnis, a[1] + b[1]]]
export const RECHNUNGEN = [
  rechne(['Umsatzsteuer', 380], ['Vorsteuer', -95], 'zu zahlen'),
  rechne(['Einnahmen', 4200], ['Ausgaben', -1350], 'Gewinn'),
  // § 8b Abs. 1 und 5 KStG: 95 % der Dividende bleiben ab 10 % Beteiligung im Ergebnis steuerfrei
  rechne(['Dividende', 1000], ['steuerfrei', -950], 'bleiben'),
]

export function rechnung(n: number, wort = 8.7, zahl = 12.6, links = -39, rechts = 39) {
  const striche: Strich[] = []
  const grund = [-15.5, 3, 29]
  RECHNUNGEN[n]!.forEach(([name, betrag], i) => {
    // eine Hand schreibt nie ganz gerade
    const y = grund[i]!
    striche.push(...schrift(name, links + [0, 0.7, 0.2][i]!, y, wort))
    striche.push(...schrift(String(betrag), rechts - [0, 0.6, 0][i]!, y, zahl, true))
    if (i === 1) striche.push([[links + 1, 13.8], [0, 13.2], [rechts + 1.5, 12.8]])
    if (i === 2) {
      const ab = rechts - breite(String(betrag), zahl)
      striche.push([[ab, 34], [rechts, 33.2]], [[ab + 1.5, 36.4], [rechts - 1, 35.7]])
    }
  })
  // die Zeilen steigen nach rechts leicht an
  return zug(striche.map((s) => s.map(([x, y]): Vec2 => [x, y - x * 0.025])))
}

/** Strichliste am Rand, wie sie die Bedienung macht. */
export const strichliste = (x: number, y: number, g = 1): Strich[] => [
  [[x, y], [x + 0.5, y + 7]],
  [[x + 2.6, y + 0.3], [x + 2.9, y + 7.2]],
  [[x + 5.3, y - 0.2], [x + 5.5, y + 6.9]],
  [[x + 8, y + 0.2], [x + 8, y + 7.3]],
  [[x - 1.6, y + 5.4], [x + 10, y + 1.4]],
].map((s) => s.map(([a, b]): Vec2 => [x + (a! - x) * g, y + (b! - y) * g]))
