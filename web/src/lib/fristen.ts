/** Bundesweite Feiertage 2027 und Neujahr 2028. Ostersonntag 2027 ist der 28. März. */
const FEIERTAGE = new Set([
  '2027-01-01',
  '2027-03-26',
  '2027-03-29',
  '2027-05-01',
  '2027-05-06',
  '2027-05-17',
  '2027-10-03',
  '2027-12-25',
  '2027-12-26',
  '2028-01-01',
])

const iso = (tag: Date) => tag.toISOString().slice(0, 10)

/** § 108 Abs. 3 AO: Samstag, Sonntag oder Feiertag verschiebt das Fristende auf den nächsten Werktag. */
export function fristende(gesetzlich: string): string {
  const tag = new Date(`${gesetzlich}T00:00:00Z`)
  while (tag.getUTCDay() === 0 || tag.getUTCDay() === 6 || FEIERTAGE.has(iso(tag))) {
    tag.setUTCDate(tag.getUTCDate() + 1)
  }
  return iso(tag)
}

export function datum(wert: string, mitJahr = false): string {
  return new Intl.DateTimeFormat('de-DE', {
    day: 'numeric',
    month: 'long',
    ...(mitJahr && { year: 'numeric' }),
    timeZone: 'UTC',
  })
    .format(new Date(`${wert}T00:00:00Z`))
    .replace('. ', '.\u00a0')
}

const MONATE = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

/** Der 10. eines Monats, gezählt ab Januar 2027 (0). */
const zehnter = (monat: number) =>
  fristende(`${2027 + Math.floor(monat / 12)}-${String((monat % 12) + 1).padStart(2, '0')}-10`)

export const voranmeldungen = MONATE.map((_, i) => {
  const vormonat = (i + 11) % 12
  return {
    zeitraum: `${MONATE[vormonat]}${i === 0 ? ' 2026' : ''}`,
    quartal: i % 3 === 0 ? `${i === 0 ? 4 : i / 3}. Quartal` : undefined,
    frist: zehnter(i),
    verlaengert: zehnter(i + 1),
  }
})

export const einkommensteuer = ['2027-03-10', '2027-06-10', '2027-09-10', '2027-12-10'].map(fristende)
export const gewerbesteuer = ['2027-02-15', '2027-05-15', '2027-08-15', '2027-11-15'].map(fristende)
export const zusammenfassendeMeldung = ['2027-01-25', '2027-04-25', '2027-07-25', '2027-10-25'].map(fristende)
/** § 22 Abs. 3 UmwStG: Nachweis nach einem Anteilstausch */
export const anteilsnachweis = fristende('2027-05-31')
export const jahreserklaerungen = fristende('2027-07-31')

const gesetz = (pfad: string) => `https://www.gesetze-im-internet.de/${pfad}.html`

export const quellen = {
  steuerkalender: 'https://www.steuern.sachsen.de/steuerkalender-4058.html',
  ao108: gesetz('ao_1977/__108'),
  ao149: gesetz('ao_1977/__149'),
  ustg18: gesetz('ustg_1980/__18'),
  ustg18a: gesetz('ustg_1980/__18a'),
  ustg19: gesetz('ustg_1980/__19'),
  ustg27: gesetz('ustg_1980/__27'),
  ustdv33: gesetz('ustdv_1980/__33'),
  ustdv34a: gesetz('ustdv_1980/__34a'),
  ustdv46: gesetz('ustdv_1980/__46'),
  ustdv47: gesetz('ustdv_1980/__47'),
  ustdv48: gesetz('ustdv_1980/__48'),
  estg37: gesetz('estg/__37'),
  kstg31: gesetz('kstg_1977/__31'),
  gewstg19: gesetz('gewstg/__19'),
  umwstg21: gesetz('umwstg_2006/__21'),
  umwstg22: gesetz('umwstg_2006/__22'),
  hgb264: gesetz('hgb/__264'),
  hgb325: gesetz('hgb/__325'),
  hgb326: gesetz('hgb/__326'),
}
