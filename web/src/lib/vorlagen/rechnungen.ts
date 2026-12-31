import { euro, type Angabe, type Block, type Vorlage, type Zeile } from './modell.ts'
import { rechnungsblatt, type Art, type Position, type Rechnung } from './rechnungsblatt.ts'

/* Alle Namen, Nummern und Beträge sind erfunden. */
const studio = ['Studio Beispiel', 'Mara Muster', 'Lindenweg 12', '20095 Hamburg']
const kunde = ['Beispiel Verlag GmbH', 'Marktstraße 3', '50667 Köln']
const konto = 'Bank: Musterbank, IBAN DE89 3704 0044 0532 0130 00'

const absenderLeer = ['[Dein vollständiger Name oder Firmenname]', '[Straße, Hausnummer]', '[PLZ, Ort]']
const empfaengerLeer = ['[Vollständiger Name oder Firmenname des Kunden]', '[Straße, Hausnummer]', '[PLZ, Ort]']
const fussLeer = ['[freiwillig: Bank, IBAN, E-Mail]', '[nur GmbH und UG: Rechtsform, Sitz, Registergericht, HRB-Nummer, alle Geschäftsführer]', '[nur eingetragene Kaufleute: Firma mit „e. K.“, Ort, Registergericht, Registernummer]']
const zahlungLeer = '[freiwillig: Bitte überweise den Betrag bis zum TT.MM.JJJJ.]'

/** Beträge für das ausgefüllte Beispiel, in Cent */
export function summen(positionen: Position[], art: Art): Zeile[] {
  const netto = (satz?: number) => positionen.filter((p) => !satz || p.satz === satz).reduce((s, p) => s + Math.round(p.menge * p.preis), 0)
  if (art !== 'steuer') return [['Gesamtbetrag', euro(netto())]]
  const zeilen = ([19, 7] as const)
    .filter((satz) => positionen.some((p) => p.satz === satz))
    .map((satz) => ({ satz, netto: netto(satz), steuer: Math.round((netto(satz) * satz) / 100) }))
  return [
    ...zeilen.flatMap(({ satz, netto, steuer }): Zeile[] => [
      [`Netto zu ${satz} %`, euro(netto)],
      [`Umsatzsteuer ${satz} %`, euro(steuer)],
    ]),
    ['Gesamtbetrag', euro(zeilen.reduce((s, z) => s + z.netto + z.steuer, 0))],
  ]
}

const LEERE_ZEILE = ['1', '[Leistung oder Ware genau bezeichnen]', '[Zahl, Einheit]', '[0,00 €]', '[0,00 €]']

function dokument(art: Art, r: Rechnung, positionen: Position[]): Block[] {
  const mitSteuer = art === 'steuer'
  const satz = (zeile: string[], wert: string) => (mitSteuer ? zeile.toSpliced(4, 0, wert) : zeile)
  const leereSummen: Zeile[] = mitSteuer
    ? [
        ['Netto zu 19 %', '[0,00 €]'],
        ['Umsatzsteuer 19 %', '[0,00 €]'],
        ['[nur bei 7 %: Netto zu 7 %]', '[0,00 €]'],
        ['[nur bei 7 %: Umsatzsteuer 7 %]', '[0,00 €]'],
        ['Gesamtbetrag', '[0,00 €]'],
      ]
    : [['Gesamtbetrag', '[0,00 €]']]
  return [
    { art: 'anschrift', name: 'Absender', zeilen: r.absender },
    { art: 'anschrift', name: 'Empfänger', zeilen: r.empfaenger },
    { art: 'titel', text: 'Rechnung' },
    { art: 'felder', zeilen: r.felder },
    {
      art: 'tabelle',
      name: 'Positionen',
      kopf: satz(['Pos.', 'Leistung', 'Menge', mitSteuer ? 'Einzelpreis netto' : 'Einzelpreis', mitSteuer ? 'Betrag netto' : 'Betrag'], 'USt'),
      zeilen: positionen.length
        ? positionen.map((p, i) =>
            satz([String(i + 1), p.text, `${String(p.menge).replace('.', ',')} ${p.einheit}`, euro(p.preis), euro(Math.round(p.menge * p.preis))], `${p.satz} %`),
          )
        : [satz(LEERE_ZEILE, '[19 %]')],
      breiten: mitSteuer ? [6, 36, 16, 16, 9, 17] : [6, 41, 19, 17, 17],
      rechts: mitSteuer ? [3, 4, 5] : [3, 4],
    },
    { art: 'summen', zeilen: positionen.length ? summen(positionen, art) : leereSummen },
    ...[...r.vermerke, r.zahlung].map((text) => ({ art: 'absatz', text }) as const),
    ...r.fuss.map((text) => ({ art: 'absatz', text, klein: true }) as const),
  ]
}

/** Dieselben Angaben für Word, PDF und Excel. `ausgefuellt` ist auch die Excel-Fassung des Beispiels, sie dient nur zum Prüfen. */
const fassungen = (art: Art, leer: Rechnung, beispiel: Rechnung, positionen: Position[]) => ({
  leer: dokument(art, leer, []),
  beispiel: dokument(art, beispiel, positionen),
  excel: rechnungsblatt(art, leer),
  excelBeispiel: rechnungsblatt(art, beispiel, positionen),
})

const namen: Angabe = {
  name: 'Name und Anschrift von dir und deinem Kunden',
  text: 'Beide vollständig. Es genügt, wenn sich Name und Anschrift eindeutig feststellen lassen.',
  stellen: [
    ['§ 14 Abs. 4 Satz 1 Nr. 1 UStG', 'ustg14'],
    ['§ 31 Abs. 2 UStDV', 'ustdv31'],
  ],
}
const datumNummer: Angabe[] = [
  { name: 'Rechnungsdatum', text: 'Der Tag, an dem du die Rechnung ausstellst.', stellen: [['§ 14 Abs. 4 Satz 1 Nr. 3 UStG', 'ustg14']] },
  { name: 'Rechnungsnummer', text: 'Fortlaufend und nur einmal vergeben. Mehrere Nummernkreise sind erlaubt.', stellen: [['§ 14 Abs. 4 Satz 1 Nr. 4 UStG', 'ustg14']] },
]
const leistung: Angabe = {
  name: 'Was du geleistet hast',
  text: 'Menge und Art der Ware oder Umfang und Art der Leistung, so genau, dass man sie wiedererkennt.',
  stellen: [
    ['§ 14 Abs. 4 Satz 1 Nr. 5 UStG', 'ustg14'],
    ['UStAE Abschnitt 14.5 Abs. 15', 'ustae'],
  ],
}
const zeitpunkt: Angabe = {
  name: 'Zeitpunkt der Leistung',
  text: 'Auch dann, wenn er dem Rechnungsdatum entspricht. Der Kalendermonat genügt.',
  stellen: [
    ['§ 14 Abs. 4 Satz 1 Nr. 6 UStG', 'ustg14'],
    ['§ 31 Abs. 4 UStDV', 'ustdv31'],
  ],
}
const gmbh: Angabe = {
  name: 'Nur bei Firmen im Handelsregister',
  text: 'GmbH und UG: Rechtsform, Sitz, Registergericht, HRB-Nummer und alle Geschäftsführer mit Nachnamen und einem ausgeschriebenen Vornamen. Eingetragene Kaufleute: Firma mit dem Zusatz „e. K.“, Ort, Registergericht und Registernummer. Das verlangt das Gesetz auf Geschäftsbriefen.',
  stellen: [
    ['§ 35a Abs. 1 GmbHG', 'gmbhg35a'],
    ['§ 37a Abs. 1 HGB', 'hgb37a'],
  ],
}
const zahlungFreiwillig: Angabe = { name: 'Bankverbindung und Zahlungsziel', text: 'Steuerlich nicht verlangt, aber ohne sie weiß dein Kunde nicht, wohin er zahlen soll.', stellen: [] }
const wort: Angabe = {
  name: 'Das Wort „Rechnung“',
  text: 'Üblich, aber kein Pflichtwort.',
  stellen: [['UStAE Abschnitt 14.1 Abs. 1', 'ustae']],
}

const eRechnungPflicht: Angabe[] = [
  {
    name: 'Wer eine E-Rechnung braucht',
    text: 'Diese Vorlage ergibt eine Word-, Excel- oder PDF-Datei. Das ist keine E-Rechnung. Eine E-Rechnung ist ein Datensatz, zum Beispiel XRechnung oder ZUGFeRD. Sie ist Pflicht, wenn du und dein Kunde Unternehmer in Deutschland seid.',
    stellen: [['§ 14 Abs. 1 und Abs. 2 Satz 2 Nr. 1 UStG', 'ustg14']],
  },
  {
    name: 'Ab 1. Januar 2027',
    text: 'Die Pflicht gilt für dich, wenn dein Gesamtumsatz 2026 über 800.000 € lag. Lag er darunter oder genau dort, darfst du für Leistungen aus 2027 noch bis 31. Dezember 2027 Papier oder PDF verwenden.',
    stellen: [['§ 27 Abs. 38 Satz 1 Nr. 2 UStG', 'ustg27']],
  },
  { name: 'Ab 1. Januar 2028', text: 'Die Pflicht gilt für alle, die nicht ausgenommen sind.', stellen: [['§ 27 Abs. 38 UStG', 'ustg27']] },
  {
    name: 'Leistungen bis Ende 2026',
    text: 'Das Gesetz erlaubt Papier und PDF dafür bis 31. Dezember 2026. Das Bundesfinanzministerium lässt sie in seinen Antworten auch noch zu, wenn du die Rechnung bis 30. Juni 2027 verschickst. Im Gesetz steht das nicht.',
    stellen: [
      ['§ 27 Abs. 38 Satz 1 Nr. 1 UStG', 'ustg27'],
      ['Antworten des BMF', 'faqERechnung'],
    ],
  },
  {
    name: 'Hier genügt weiter Papier oder PDF',
    text: 'Bei Rechnungen an Privatkunden und bei Rechnungen bis 250 € brutto. Für Behörden gelten eigene Regeln.',
    stellen: [
      ['UStAE Abschnitt 14.1 Abs. 6', 'ustae'],
      ['§ 33 UStDV', 'ustdv33'],
    ],
  },
  {
    name: 'PDF nur mit Zustimmung',
    text: 'Dein Kunde muss mit einer PDF-Rechnung einverstanden sein. Das geht formlos, auch indem er sie ohne Widerspruch annimmt.',
    stellen: [
      ['§ 14 Abs. 1 Satz 5 UStG', 'ustg14'],
      ['UStAE Abschnitt 14.1 Abs. 7', 'ustae'],
    ],
  },
]

const positionenSteuer: Position[] = [
  { text: 'Website „Nordlicht“: Startseite und Kontaktseite umgesetzt', menge: 14, einheit: 'Stunden', preis: 8500, satz: 19 },
  { text: 'Einweisung in die Pflege der Inhalte', menge: 2.5, einheit: 'Stunden', preis: 8500, satz: 19 },
]

const mitUmsatzsteuer = {
  slug: 'rechnung-mit-umsatzsteuer',
  name: 'Rechnung mit Umsatzsteuer',
  suchtitel: 'Rechnung mit Umsatzsteuer: Vorlage für Word und Excel',
  beschreibung:
    'Kostenlose Rechnungsvorlage mit 19 % und 7 % Umsatzsteuer für Word, Excel und Markdown. Mit Pflichtangaben, Beispiel und den Fristen zur E-Rechnung.',
  kurz: 'Für Rechnungen an Kunden in Deutschland, wenn du Umsatzsteuer ausweist. Die Excel-Fassung rechnet Netto, Umsatzsteuer und Summe selbst aus.',
  nichtFuer: 'Nicht für Kleinunternehmer, steuerfreie Leistungen, Kunden im Ausland (in der EU und außerhalb) und Leistungen, für die dein Kunde die Steuer schuldet (§ 13b UStG). Auch nicht für Anzahlungen, Abschläge und Schlussrechnungen. An Firmen in Deutschland reicht sie nur noch übergangsweise, siehe E-Rechnung.',
  word: true,
  ...fassungen(
    'steuer',
    {
      absender: absenderLeer,
      empfaenger: empfaengerLeer,
      felder: [
        ['Rechnungsnummer', '[fortlaufende Nummer]'],
        ['Rechnungsdatum', '[TT.MM.JJJJ]'],
        ['Leistung erbracht', '[Tag, Zeitraum oder Monat]'],
        ['Steuernummer oder USt-IdNr.', '[eine von beiden]'],
      ],
      vermerke: [
        '[nur wenn vereinbart: Skonto, Rabatt oder Bonus]',
        '[nur bei Arbeiten an Grundstücken für Privatkunden: Bitte bewahre diese Rechnung zwei Jahre auf.]',
      ],
      zahlung: zahlungLeer,
      fuss: fussLeer,
    },
    {
      absender: studio,
      empfaenger: kunde,
      felder: [
        ['Rechnungsnummer', '2027-014'],
        ['Rechnungsdatum', '05.03.2027'],
        ['Leistung erbracht', 'Februar 2027'],
        ['Steuernummer', '12/345/67890'],
      ],
      vermerke: [],
      zahlung: 'Bitte überweise den Betrag bis zum 19.03.2027.',
      fuss: [konto],
    },
    positionenSteuer,
  ),
  pflicht: [
    namen,
    { name: 'Steuernummer oder USt-IdNr.', text: 'Eine von beiden reicht.', stellen: [['§ 14 Abs. 4 Satz 1 Nr. 2 UStG', 'ustg14']] },
    ...datumNummer,
    leistung,
    zeitpunkt,
    {
      name: 'Netto, Steuersatz und Steuerbetrag',
      text: 'Nach Steuersätzen getrennt. Vereinbarte Rabatte oder Skonto gehören auch auf die Rechnung.',
      stellen: [['§ 14 Abs. 4 Satz 1 Nr. 7 und 8 UStG', 'ustg14']],
    },
    {
      name: 'Nur bei Privatkunden und Arbeiten an Grundstücken',
      text: 'Hinweis, dass der Kunde die Rechnung zwei Jahre aufbewahren muss.',
      stellen: [
        ['§ 14 Abs. 4 Satz 1 Nr. 9 UStG', 'ustg14'],
        ['§ 14b Abs. 1 Satz 5 UStG', 'ustg14b'],
      ],
    },
    gmbh,
  ],
  freiwillig: [
    wort,
    zahlungFreiwillig,
    {
      name: 'Bis 250 € brutto reicht weniger',
      text: 'Dein Name mit Anschrift, Datum, Leistung, Bruttobetrag und Steuersatz. Kundenname, Nummer und Leistungszeitpunkt darfst du dann weglassen.',
      stellen: [['§ 33 UStDV', 'ustdv33']],
    },
  ],
  eRechnung: eRechnungPflicht,
  fehler: [
    {
      name: 'Kein Leistungszeitpunkt',
      text: 'Das Rechnungsdatum allein genügt nicht. Schreib den Monat oder den Satz „Leistungsdatum entspricht Rechnungsdatum“ dazu.',
      stellen: [['UStAE Abschnitt 14.5 Abs. 16', 'ustae']],
    },
    {
      name: 'Zu ungenaue Leistung',
      text: '„Beratung“ oder „Diverses“ ist zu ungenau. Dein Kunde kann dann die Vorsteuer verlieren.',
      stellen: [['UStAE Abschnitt 14.5 Abs. 15', 'ustae']],
    },
    {
      name: 'Zu viel Steuer ausgewiesen',
      text: 'Was als Umsatzsteuer auf der Rechnung steht, schuldest du auch dann, wenn es zu viel ist, bis du die Rechnung berichtigst. Das passiert zum Beispiel bei 19 % auf eine Leistung, die im Ausland zu versteuern ist.',
      stellen: [
        ['§ 14c Abs. 1 UStG', 'ustg14c'],
        ['UStAE Abschnitt 14c.1 Abs. 1', 'ustae'],
      ],
    },
    {
      name: 'Für Anzahlung oder Schlussrechnung benutzt',
      text: 'Eine Anzahlungsrechnung muss zeigen, dass du die Leistung erst noch erbringst. In der Schlussrechnung ziehst du bezahlte Teilbeträge und ihre Umsatzsteuer ab. Beides sieht diese Vorlage nicht vor.',
      stellen: [
        ['§ 14 Abs. 5 UStG', 'ustg14'],
        ['UStAE Abschnitt 14.8 Abs. 1, 4 und 7', 'ustae'],
      ],
    },
  ],
  weitereQuellen: ['bmfERechnung'],
} satisfies Vorlage & { excelBeispiel: unknown }

const befreit = 'Steuerfrei nach § 19 UStG (Steuerbefreiung für Kleinunternehmer).'

const kleinunternehmer = {
  slug: 'rechnung-kleinunternehmer',
  name: 'Rechnung als Kleinunternehmer',
  suchtitel: 'Rechnung Kleinunternehmer: Vorlage für Word und Excel',
  beschreibung:
    'Kostenlose Rechnungsvorlage für Kleinunternehmer nach § 19 UStG, mit dem Hinweis zur Steuerbefreiung seit 2025. Für Word, Excel und Markdown, mit Beispiel.',
  kurz: 'Für Rechnungen ohne Umsatzsteuer nach § 19 UStG. Seit 2025 sind diese Umsätze steuerfrei, und auf der Rechnung ist weniger Pflicht als früher.',
  nichtFuer: 'Nicht, wenn du auf die Kleinunternehmerregelung verzichtet hast oder über der Grenze liegst: 25.000 € im Vorjahr oder 100.000 € im laufenden Jahr. Im Jahr der Gründung sind es 25.000 €. Auch nicht für Firmenkunden im Ausland, Anzahlungen, Abschläge und Schlussrechnungen.',
  word: true,
  ...fassungen(
    'kleinunternehmer',
    {
      absender: absenderLeer,
      empfaenger: empfaengerLeer,
      felder: [
        ['Rechnungsdatum', '[TT.MM.JJJJ]'],
        ['Steuernummer', '[oder USt-IdNr. oder Kleinunternehmer-IdNr.]'],
        ['Rechnungsnummer', '[freiwillig: fortlaufende Nummer]'],
        ['Leistung erbracht', '[freiwillig: Tag, Zeitraum oder Monat]'],
      ],
      vermerke: [befreit],
      zahlung: zahlungLeer,
      fuss: fussLeer,
    },
    {
      absender: ['Jona Beispiel', 'Texte und Lektorat', 'Gartenstraße 8', '04109 Leipzig'],
      empfaenger: ['Töpferei Übermut', 'Inhaberin Greta Grün', 'Ringstraße 21', '99084 Erfurt'],
      felder: [
        ['Rechnungsdatum', '12.04.2027'],
        ['Steuernummer', '123/456/78901'],
        ['Rechnungsnummer', '2027-07'],
        ['Leistung erbracht', 'März 2027'],
      ],
      vermerke: [befreit],
      zahlung: 'Bitte überweise den Betrag bis zum 26.04.2027.',
      fuss: [konto],
    },
    [
      { text: 'Texte für fünf Seiten der Website', menge: 5, einheit: 'Seiten', preis: 9000 },
      { text: 'Korrektur des Werkstattkatalogs', menge: 3.5, einheit: 'Stunden', preis: 4800 },
    ],
  ),
  pflicht: [
    { ...namen, stellen: [['§ 34a Satz 1 Nr. 1 UStDV', 'ustdv34a']] },
    { name: 'Steuernummer', text: 'Oder USt-IdNr. oder Kleinunternehmer-Identifikationsnummer.', stellen: [['§ 34a Satz 1 Nr. 2 UStDV', 'ustdv34a']] },
    { name: 'Rechnungsdatum', text: 'Der Tag, an dem du die Rechnung ausstellst.', stellen: [['§ 34a Satz 1 Nr. 3 UStDV', 'ustdv34a']] },
    { name: 'Was du geleistet hast', text: 'Menge und Art der Ware oder Umfang und Art der Leistung.', stellen: [['§ 34a Satz 1 Nr. 4 UStDV', 'ustdv34a']] },
    {
      name: 'Betrag in einer Summe mit Hinweis',
      text: 'Der Hinweis muss sagen, dass die Steuerbefreiung für Kleinunternehmer gilt. Eine verständliche Formulierung wie „steuerfreier Kleinunternehmer“ genügt.',
      stellen: [
        ['§ 34a Satz 1 Nr. 5 UStDV', 'ustdv34a'],
        ['UStAE Abschnitt 14.7a', 'ustae'],
      ],
    },
    gmbh,
  ],
  freiwillig: [
    {
      name: 'Rechnungsnummer',
      text: 'Für Kleinunternehmer nicht mehr vorgeschrieben. Nimm trotzdem eine, dann findest du Rechnung und Zahlung leichter wieder.',
      stellen: [['§ 34a UStDV', 'ustdv34a']],
    },
    {
      name: 'Zeitpunkt der Leistung',
      text: 'Ebenfalls nicht mehr vorgeschrieben, hilft aber dir und deinem Kunden bei der Zuordnung zum richtigen Jahr.',
      stellen: [['§ 34a UStDV', 'ustdv34a']],
    },
    wort,
    zahlungFreiwillig,
  ],
  eRechnung: [
    {
      name: 'Schreiben: Papier oder PDF reicht',
      text: 'Als Kleinunternehmer musst du keine E-Rechnung ausstellen, auch nicht ab 2027 oder 2028 und auch nicht an Firmen. Für ein PDF brauchst du die formlose Zustimmung deines Kunden.',
      stellen: [
        ['§ 34a UStDV', 'ustdv34a'],
        ['UStAE Abschnitt 14.1 Abs. 6 und 7', 'ustae'],
      ],
    },
    {
      name: 'Empfangen: musst du können',
      text: 'Andere Firmen dürfen dir schon seit 2025 E-Rechnungen schicken. Ein E-Mail-Postfach reicht dafür.',
      stellen: [
        ['UStAE Abschnitt 14.1 Abs. 5', 'ustae'],
        ['Antworten des BMF', 'faqERechnung'],
      ],
    },
    {
      name: 'Wenn du kein Kleinunternehmer mehr bist',
      text: 'Dann brauchst du die Vorlage mit Umsatzsteuer. An Firmen in Deutschland gelten ab 1. Januar 2027 oder 2028 die Regeln zur E-Rechnung.',
      stellen: [['§ 27 Abs. 38 UStG', 'ustg27']],
    },
  ],
  fehler: [
    {
      name: 'Umsatzsteuer trotzdem ausgewiesen',
      text: 'Schreib keinen Steuerbetrag und keinen Steuersatz auf die Rechnung, auch nicht „inkl. 19 %“. Sonst kannst du die Steuer schulden.',
      stellen: [
        ['§ 14c UStG', 'ustg14c'],
        ['UStAE Abschnitt 14c.1', 'ustae'],
      ],
    },
    {
      name: 'Alter Hinweissatz',
      text: '„Umsatzsteuer wird nicht erhoben“ stammt aus der Zeit vor 2025. Heute ist der Umsatz steuerfrei, und genau das muss der Hinweis sagen.',
      stellen: [
        ['§ 19 Abs. 1 UStG', 'ustg19'],
        ['§ 34a Satz 1 Nr. 5 UStDV', 'ustdv34a'],
      ],
    },
    {
      name: 'Grenze übersehen',
      text: 'Über 100.000 € im laufenden Jahr endet die Befreiung sofort. Schon der Umsatz, mit dem du darüber kommst, ist nicht mehr steuerfrei. Im Jahr der Gründung gilt dafür nicht 100.000 €, sondern 25.000 €.',
      stellen: [
        ['§ 19 Abs. 1 UStG', 'ustg19'],
        ['UStAE Abschnitt 19.1 Abs. 3', 'ustae'],
      ],
    },
    {
      name: 'Hinweis auch bei Firmen im EU-Ausland benutzt',
      text: 'Die Befreiung gilt nur für Umsätze in Deutschland. Schuldet dein Kunde die Steuer in seinem Land, gehört „Steuerschuldnerschaft des Leistungsempfängers“ auf die Rechnung.',
      stellen: [
        ['§ 19 Abs. 1 UStG', 'ustg19'],
        ['§ 14a Abs. 1 Satz 1 UStG', 'ustg14a'],
      ],
    },
  ],
} satisfies Vorlage & { excelBeispiel: unknown }

const schuldner = 'Steuerschuldnerschaft des Leistungsempfängers (Reverse charge)'

const euAusland = {
  slug: 'rechnung-eu-ausland',
  name: 'Rechnung an Firmen im EU-Ausland',
  suchtitel: 'Rechnung EU-Ausland: Vorlage Reverse Charge',
  beschreibung:
    'Kostenlose Vorlage für Rechnungen an Firmen im EU-Ausland mit Steuerschuldnerschaft des Leistungsempfängers. Für Word, Excel und Markdown, mit Beispiel.',
  kurz: 'Für Dienstleistungen an Firmen in anderen EU-Ländern. Du berechnest keine Umsatzsteuer, dein Kunde versteuert die Leistung in seinem Land.',
  nichtFuer:
    'Nicht für Waren, Privatkunden, Kunden außerhalb der EU, Kleinunternehmer, Anzahlungen, Abschläge und Schlussrechnungen. Auch nicht für Leistungen mit eigenem Ort, zum Beispiel an Grundstücken, in Restaurants oder als Eintritt zu Veranstaltungen.',
  word: true,
  ...fassungen(
    'eu',
    {
      absender: absenderLeer,
      empfaenger: [...empfaengerLeer, '[Land]'],
      felder: [
        ['Rechnungsnummer', '[fortlaufende Nummer]'],
        ['Rechnungsdatum', '[TT.MM.JJJJ]'],
        ['Leistung erbracht', '[Tag, Zeitraum oder Monat]'],
        ['Meine USt-IdNr.', '[DE und neun Ziffern]'],
        ['USt-IdNr. des Kunden', '[Länderkürzel und Nummer]'],
      ],
      vermerke: [schuldner],
      zahlung: zahlungLeer,
      fuss: fussLeer,
    },
    {
      absender: studio,
      empfaenger: ['Musterhaus Verlag GmbH', 'Beispielgasse 5', '1010 Wien', 'Österreich'],
      felder: [
        ['Rechnungsnummer', '2027-021'],
        ['Rechnungsdatum', '08.06.2027'],
        ['Leistung erbracht', 'Mai 2027'],
        ['Meine USt-IdNr.', 'DE123456789'],
        ['USt-IdNr. des Kunden', 'ATU12345678'],
      ],
      vermerke: [schuldner],
      zahlung: 'Bitte überweise den Betrag bis zum 22.06.2027.',
      fuss: [konto],
    },
    [
      { text: 'Produktseiten für den Onlineshop umgesetzt', menge: 6, einheit: 'Seiten', preis: 24000 },
      { text: 'Anpassungen nach Rückmeldung', menge: 4.25, einheit: 'Stunden', preis: 8500 },
    ],
  ),
  pflicht: [
    {
      name: '„Steuerschuldnerschaft des Leistungsempfängers“',
      text: 'Der Hinweis ist vorgeschrieben. Die amtliche Bezeichnung in einer anderen EU-Sprache geht auch, auf Englisch „Reverse charge“.',
      stellen: [
        ['§ 14a Abs. 1 Satz 1 UStG', 'ustg14a'],
        ['UStAE Abschnitt 14a.1 Abs. 6', 'ustae'],
      ],
    },
    { name: 'Beide USt-IdNr.', text: 'Deine und die deines Kunden. Die Steuernummer reicht hier nicht.', stellen: [['§ 14a Abs. 1 Satz 3 UStG', 'ustg14a']] },
    namen,
    ...datumNummer,
    leistung,
    zeitpunkt,
    { name: 'Nettobetrag, keine Umsatzsteuer', text: 'Weder Steuersatz noch Steuerbetrag.', stellen: [['§ 14 Abs. 4 Satz 1 Nr. 7 UStG', 'ustg14'], ['§ 3a Abs. 2 UStG', 'ustg3a']] },
    {
      name: 'Frist',
      text: 'Stell die Rechnung bis zum 15. des Monats aus, der auf die Leistung folgt.',
      stellen: [['§ 14a Abs. 1 Satz 2 UStG', 'ustg14a']],
    },
    gmbh,
  ],
  freiwillig: [wort, { name: '„Reverse charge“ zusätzlich', text: 'Der deutsche Hinweis reicht. Der englische hilft deinem Kunden.', stellen: [] }, zahlungFreiwillig],
  eRechnung: [
    {
      name: 'Papier oder PDF reicht',
      text: 'Die deutsche Pflicht zur E-Rechnung gilt nur, wenn beide Firmen in Deutschland ansässig sind. Das ändert sich auch 2027 und 2028 nicht. Für ein PDF brauchst du die formlose Zustimmung deines Kunden.',
      stellen: [
        ['§ 14 Abs. 2 Satz 2 Nr. 1 UStG', 'ustg14'],
        ['UStAE Abschnitt 14.1 Abs. 6 Satz 3', 'ustae'],
      ],
    },
    {
      name: 'Kunde mit Sitz in Deutschland',
      text: 'Dann ist das nicht deine Vorlage. Du brauchst die Rechnung mit Umsatzsteuer, und ab 1. Januar 2027 oder 2028 eine E-Rechnung.',
      stellen: [['§ 27 Abs. 38 UStG', 'ustg27']],
    },
  ],
  fehler: [
    {
      name: 'USt-IdNr. nicht geprüft',
      text: 'Prüf die Nummer deines Kunden vor der Rechnung beim Bundeszentralamt für Steuern und heb das Ergebnis auf. Sie zeigt, dass er als Firma einkauft.',
      stellen: [['UStAE Abschnitt 3a.2 Abs. 9', 'ustae']],
    },
    {
      name: 'Zusammenfassende Meldung vergessen',
      text: 'Den Umsatz meldest du zusätzlich zur Voranmeldung, bei Dienstleistungen bis zum 25. nach Ende des Quartals.',
      stellen: [['§ 18a Abs. 2 UStG', 'ustg18a']],
    },
    {
      name: 'Deutsche Umsatzsteuer berechnet',
      text: 'Dann schuldest du sie, obwohl die Leistung hier nicht steuerbar ist, bis du die Rechnung berichtigst.',
      stellen: [['§ 14c Abs. 1 UStG', 'ustg14c']],
    },
  ],
  weitereQuellen: ['ustg19'],
} satisfies Vorlage & { excelBeispiel: unknown }

const korrekturFelder = (nummer: string, datum: string, neu: string, steuer: string, freiwillig: string): Zeile[] => [
  ['Zur Rechnung Nr.', nummer],
  ['Rechnungsdatum', datum],
  ['Datum der Korrektur', neu],
  ['Steuernummer oder USt-IdNr.', steuer],
  ['Nummer der Korrektur', freiwillig],
]

const vergleich = (zeilen: string[][]): Block => ({
  art: 'tabelle',
  name: 'Bisher und richtig',
  kopf: ['Angabe', 'Bisher', 'Richtig'],
  zeilen,
  breiten: [30, 35, 35],
  rechts: [],
})

const korrektur: Vorlage = {
  slug: 'rechnungskorrektur',
  name: 'Rechnungskorrektur und Storno',
  suchtitel: 'Rechnungskorrektur und Storno: Vorlage für Word',
  beschreibung:
    'Kostenlose Vorlage, um eine Rechnung zu berichtigen oder zu stornieren. Mit eindeutigem Bezug zur alten Rechnung, Beispiel und amtlichen Quellen, für Word.',
  kurz: 'Für Rechnungen, die schon beim Kunden sind und einen Fehler haben. Fall A berichtigt einzelne Angaben, Fall B hebt die ganze Rechnung auf.',
  nichtFuer:
    'Nicht nötig bei Skonto, einem nachträglichen Rabatt oder wenn der Auftrag nachträglich geplatzt ist und die Rechnung richtig war. Nicht für Umsatzsteuer, die nie auf die Rechnung gehört hätte, etwa ohne Leistung: Dafür brauchst du einen Antrag beim Finanzamt.',
  word: true,
  leer: [
    { art: 'anschrift', name: 'Absender', zeilen: absenderLeer },
    { art: 'anschrift', name: 'Empfänger', zeilen: empfaengerLeer },
    { art: 'titel', text: 'Rechnungskorrektur' },
    { art: 'felder', zeilen: korrekturFelder('[Nummer der alten Rechnung]', '[Datum der alten Rechnung]', '[TT.MM.JJJJ]', '[eine von beiden]', '[freiwillig: eigene Nummer]') },
    { art: 'absatz', text: '[Lösch den Fall, der nicht passt.]' },
    { art: 'abschnitt', text: 'Fall A: Angaben berichtigen' },
    { art: 'absatz', text: 'Ich berichtige die oben genannte Rechnung in diesen Punkten. Alle anderen Angaben gelten weiter.' },
    vergleich([
      ['[falsche oder fehlende Angabe]', '[so stand es da]', '[so ist es richtig]'],
      ['[nur wenn sich Beträge ändern: Netto]', '[0,00 €]', '[0,00 €]'],
      ['[nur wenn sich Beträge ändern: Umsatzsteuer … %]', '[0,00 €]', '[0,00 €]'],
      ['[nur wenn sich Beträge ändern: Gesamtbetrag]', '[0,00 €]', '[0,00 €]'],
    ]),
    { art: 'abschnitt', text: 'Fall B: Rechnung stornieren' },
    { art: 'absatz', text: 'Ich storniere die oben genannte Rechnung vollständig. Netto [0,00 €], Umsatzsteuer [0,00 €] und Gesamtbetrag [0,00 €] entfallen. Grund: [kurz beschreiben].' },
    { art: 'absatz', text: '[nur wenn schon gezahlt: Den zu viel gezahlten Betrag von 0,00 € überweise ich dir bis zum TT.MM.JJJJ zurück.]' },
    ...fussLeer.map((text) => ({ art: 'absatz', text, klein: true }) as const),
  ],
  beispiel: [
    { art: 'anschrift', name: 'Absender', zeilen: studio },
    { art: 'anschrift', name: 'Empfänger', zeilen: kunde },
    { art: 'titel', text: 'Rechnungskorrektur' },
    { art: 'felder', zeilen: korrekturFelder('2027-014', '05.03.2027', '11.03.2027', '12/345/67890', 'K-2027-01') },
    { art: 'absatz', text: 'Ich berichtige die oben genannte Rechnung in diesen Punkten. Alle anderen Angaben gelten weiter.' },
    vergleich([
      ['Position 1, Menge', '14 Stunden', '12 Stunden'],
      ['Position 1, Betrag netto', euro(119000), euro(102000)],
      ['Netto zu 19 %', euro(140250), euro(123250)],
      ['Umsatzsteuer 19 %', euro(26648), euro(23418)],
      ['Gesamtbetrag', euro(166898), euro(146668)],
    ]),
    { art: 'absatz', text: `Den zu viel gezahlten Betrag von ${euro(20230)} überweise ich dir bis zum 18.03.2027 zurück.` },
    { art: 'absatz', text: konto, klein: true },
  ],
  pflicht: [
    {
      name: 'Eindeutiger Bezug zur alten Rechnung',
      text: 'Die alte Rechnungsnummer genügt regelmäßig. Das Datum daneben schützt vor Verwechslung.',
      stellen: [
        ['§ 31 Abs. 5 Satz 2 UStDV', 'ustdv31'],
        ['UStAE Abschnitt 14.11 Abs. 1', 'ustae'],
      ],
    },
    { name: 'Die richtigen Angaben', text: 'Nur was fehlte oder falsch war, musst du nennen.', stellen: [['§ 31 Abs. 5 Satz 2 UStDV', 'ustdv31']] },
    {
      name: 'Dieselben Anforderungen wie bei Rechnungen',
      text: 'Für Form und Inhalt gelten die Regeln der §§ 14 und 14a UStG. Deshalb stehen beide Anschriften, Datum und Steuernummer auf der Vorlage.',
      stellen: [['§ 31 Abs. 5 Satz 3 UStDV', 'ustdv31']],
    },
    { name: 'Nur du selbst', text: 'Berichtigen darf nur, wer die Rechnung ausgestellt hat. Dein Kunde darf nicht selbst darauf ändern.', stellen: [['UStAE Abschnitt 14.11 Abs. 2', 'ustae']] },
    gmbh,
  ],
  freiwillig: [
    { name: 'Eigene Nummer für die Korrektur', text: 'Nicht nötig, hilft aber beim Ablegen.', stellen: [['UStAE Abschnitt 14.11 Abs. 1 Satz 5', 'ustae']] },
    { name: 'Grund', text: 'Nicht vorgeschrieben. Ein kurzer Satz erspart Rückfragen.', stellen: [] },
    { name: 'Alte Rechnung zurückverlangen', text: 'Musst du nicht.', stellen: [['UStAE Abschnitt 14.11 Abs. 1', 'ustae']] },
  ],
  eRechnung: [
    {
      name: 'War die alte Rechnung eine Pflicht-E-Rechnung?',
      text: 'Dann musst du auch die Korrektur als E-Rechnung schicken. Diese Word- oder PDF-Vorlage reicht dafür nicht.',
      stellen: [['UStAE Abschnitt 14.11 Abs. 1 Satz 7 bis 9', 'ustae']],
    },
    ...eRechnungPflicht.slice(1),
  ],
  fehler: [
    {
      name: 'Neue Rechnung ohne Bezug zur alten',
      text: 'Dann gibt es zwei Rechnungen für eine Leistung, und du kannst die Umsatzsteuer doppelt schulden.',
      stellen: [['UStAE Abschnitt 14c.1 Abs. 4', 'ustae']],
    },
    {
      name: '„Gutschrift“ darüber geschrieben',
      text: 'Im Umsatzsteuerrecht heißt so eine Rechnung, die der Kunde ausstellt. Nenn deine Korrektur Rechnungskorrektur oder Storno.',
      stellen: [
        ['§ 14 Abs. 2 Satz 5 UStG', 'ustg14'],
        ['UStAE Abschnitt 14c.1 Abs. 3', 'ustae'],
      ],
    },
    {
      name: 'Steuer zu früh gekürzt',
      text: 'War zu viel Umsatzsteuer ausgewiesen, wirkt die Korrektur erst in dem Zeitraum, in dem du sie ausstellst. Hat dein Kunde schon gezahlt, musst du ihm den Betrag auch zurückgeben.',
      stellen: [
        ['§ 14c Abs. 1 UStG', 'ustg14c'],
        ['UStAE Abschnitt 14c.1 Abs. 5', 'ustae'],
      ],
    },
  ],
}

export const rechnungen = [mitUmsatzsteuer, kleinunternehmer, euAusland, korrektur]
