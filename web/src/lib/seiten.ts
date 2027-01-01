import { getCollection } from 'astro:content'
import { config } from '../config'
import { lagen, LAGEN, MINDESTENS } from './lagen'

/** Feste Seiten mit dem Tag der letzten inhaltlichen Änderung. Daraus entstehen Sitemap und llms.txt. */
export const feste = {
  start: {
    pfad: '/',
    name: 'Startseite',
    titel: 'Steuern selbst machen, als Selbstständiger oder kleine Firma | steuern.dev',
    beschreibung:
      'Ein Werkzeug für Selbstständige, UG und GmbH: Eine KI liest deine Belege, feste Regeln rechnen, du gibst in ELSTER ab. Für Voranmeldung, EÜR und kleine Holding.',
    geaendert: '2027-01-01',
  },
  ratgeber: {
    pfad: '/ratgeber',
    name: 'Ratgeber',
    titel: 'Ratgeber: Steuern selbst machen, Schritt für Schritt | steuern.dev',
    beschreibung:
      'Anleitungen für Selbstständige, UG und GmbH: Voranmeldung, § 13b, EÜR, Holding, Offenlegung. Mit Beispielrechnung, häufigen Fehlern und amtlichen Quellen.',
    geaendert: '2027-01-01',
  },
  vorlagen: {
    pfad: '/vorlagen',
    name: 'Vorlagen',
    titel: 'Kostenlose Vorlagen für Rechnung, Beleg, Beschluss | steuern.dev',
    beschreibung:
      'Kostenlose Vorlagen für Selbstständige, UG und GmbH: Rechnung, Korrektur, Eigenbeleg, Bewirtung und mehr. Word, Excel, Markdown, mit amtlichen Quellen.',
    geaendert: '2026-12-31',
  },
  fristen: {
    pfad: '/fristen',
    name: 'Steuerfristen 2027',
    titel: 'Steuerfristen 2027 für Selbstständige, UG und GmbH | steuern.dev',
    beschreibung:
      'Wichtige Steuertermine 2027: Umsatzsteuer-Voranmeldung, Vorauszahlungen, Steuererklärungen für 2026 und Offenlegung. Mit Wochenenden, Feiertagen und amtlichen Quellen.',
    geaendert: '2026-12-31',
  },
  warum: {
    pfad: '/warum',
    name: 'Warum steuern.dev',
    titel: 'Warum steuern.dev: die Idee vom Bierdeckel',
    beschreibung:
      '2003 sollte ein Bierdeckel reichen, um die eigene Steuer auszurechnen. Das Steuerrecht ist kompliziert geblieben. steuern.dev macht das Erledigen einfacher.',
    geaendert: '2026-12-31',
  },
} as const

export const ratgeber = async () => (await getCollection('ratgeber')).sort((a, b) => a.data.reihe - b.data.reihe)

/** Die Ratgeber je Lebenslage. `zuerst` sind die, deren erste Lage es ist, auf der eigenen Seite folgen die übrigen. `pfad` fehlt, solange es für eine eigene Seite zu wenige sind. */
export async function gruppen() {
  const artikel = await ratgeber()
  return LAGEN.map((lage) => {
    const zuerst = artikel.filter(({ data }) => data.lage[0] === lage)
    const alle = [...zuerst, ...artikel.filter(({ data }) => data.lage.slice(1).includes(lage))]
    return {
      lage,
      ...lagen[lage],
      alle,
      zuerst,
      pfad: alle.length >= MINDESTENS ? `/ratgeber/${lage}` : undefined,
    }
  }).filter(({ alle }) => alle.length > 0)
}

/** Übersichten ändern sich mit ihren Artikeln. */
export const zuletzt = (...tage: string[]) => tage.sort().at(-1)!

export const adresse = (pfad: string) => new URL(pfad, import.meta.env.SITE).href

/* Strukturierte Daten. Nur Angaben, die auch sichtbar auf der Seite stehen. */

const personId = adresse('/warum#autor')

export const autor = { '@type': 'Person', '@id': personId, name: config.kontakt.name, url: personId } as const

export const website = {
  '@type': 'WebSite',
  '@id': adresse('/#website'),
  name: config.name,
  url: adresse('/'),
  inLanguage: 'de',
  publisher: autor,
} as const

export const brotkrumen = (stufen: { name: string; pfad: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: stufen.map(({ name, pfad }, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name,
    item: adresse(pfad),
  })),
})
