import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ladeWissen } from '../../packages/rechenkern/src/gemeinsam/wissen.ts'
import { VERHAELTNISSE, type Verhaeltnis } from '../../packages/rechenkern/src/schenkung/format.ts'
import { einordnung } from '../../packages/rechenkern/src/schenkung/tarif.ts'

const artikel = (name: string) => readFileSync(new URL(`../src/content/ratgeber/${name}.md`, import.meta.url), 'utf8').replaceAll('&shy;', '').replaceAll('&nbsp;', ' ')

/** Wort in der Tabelle je Verhältnis. Ein neues Verhältnis im Rechenkern fällt hier bei den Typen und im Test auf. */
const WORT: Record<Verhaeltnis, string> = {
  ehepartner: 'Ehe- oder Lebenspartner',
  kind: 'Kind, Stief- oder Adoptivkind',
  enkel: 'Enkel sonst',
  'enkel-elternteil-verstorben': 'Enkel, wenn der Elternteil tot ist',
  urenkel: 'Urenkel',
  'eltern-grosseltern': 'Eltern, Großeltern bei einer Schenkung',
  geschwister: 'Geschwister',
  'nichte-neffe': 'Nichte, Neffe',
  stiefelternteil: 'Stiefeltern',
  schwiegerkind: 'Schwiegerkind',
  schwiegereltern: 'Schwiegereltern',
  'frueherer-ehepartner': 'geschiedener Ehepartner',
  sonstige: 'Alle anderen',
}

test('Freibeträge: Jede Person steht mit Betrag und Steuerklasse so im Artikel, wie der Rechenkern rechnet', () => {
  const zeilen = artikel('freibetrag-schenkung-erbschaft').split('\n').filter((z) => /\| (I|II|III) \|$/.test(z))
  const wissen = ladeWissen('schenkung', 2027)
  const pruefe = (wort: string, verhaeltnis: Verhaeltnis, art: 'schenkung' | 'erbfall') => {
    const treffer = zeilen.filter((z) => z.includes(wort))
    assert.equal(treffer.length, 1, wort)
    const { klasse, freibetragCent } = einordnung(verhaeltnis, art, wissen)
    assert.ok(treffer[0]!.endsWith(`| ${(freibetragCent / 100).toLocaleString('de-DE')} € | ${'I'.repeat(klasse)} |`), `${wort}: ${treffer[0]}`)
  }
  for (const v of Object.keys(VERHAELTNISSE) as Verhaeltnis[]) pruefe(WORT[v], v, 'schenkung')
  pruefe('Eltern, Großeltern im Erbfall', 'eltern-grosseltern', 'erbfall')
})
