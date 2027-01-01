/** Findet passende Artikel aus deren Feldern, damit niemand Listen von Hand pflegt. */
export interface Artikel {
  id: string
  lage: readonly string[]
  stichworte: readonly string[]
  /** Adressen der Quellen. Gleiche Paragrafen heißt oft gleiches Thema. */
  quellen: readonly string[]
  /** Text mit den Links auf andere Ratgeber */
  text: string
}

const HOECHSTENS = 4
const MINDESTENS = 2
/** Darunter passt ein Artikel nur ungefähr. Solche füllen höchstens auf zwei auf. */
const SCHWELLE = 3

/** Seltenes zählt mehr: Ein Stichwort, das fast jeder Artikel hat, verbindet nichts. */
function gemeinsam(a: readonly string[], b: readonly string[], alle: readonly (readonly string[])[]) {
  return [...new Set(a)].filter((x) => b.includes(x)).reduce((summe, x) => summe + Math.log(alle.length / alle.filter((l) => l.includes(x)).length), 0)
}

const verlinkt = (von: Artikel, nach: Artikel) => new RegExp(`/ratgeber/${nach.id}(?![a-z0-9-])`).test(von.text)

export function verwandte(id: string, alle: readonly Artikel[]): string[] {
  const artikel = alle.find((a) => a.id === id)!
  const punkte = (b: Artikel) =>
    2 * gemeinsam(artikel.stichworte, b.stichworte, alle.map((a) => a.stichworte)) +
    0.5 * gemeinsam(artikel.quellen, b.quellen, alle.map((a) => a.quellen)) +
    (verlinkt(artikel, b) ? 2 : 0) +
    (verlinkt(b, artikel) ? 1 : 0) +
    (artikel.lage[0] === b.lage[0] ? 1 : 0)
  return alle
    .filter((b) => b.id !== artikel.id)
    .map((b) => ({ id: b.id, punkte: punkte(b) }))
    .sort((a, b) => b.punkte - a.punkte || a.id.localeCompare(b.id))
    .filter(({ punkte }, i) => i < MINDESTENS || (i < HOECHSTENS && punkte >= SCHWELLE))
    .map(({ id }) => id)
}
