import { euro, type Block, type Vorlage, type Zeile } from './modell.ts'

interface Fall {
  gesellschaft: Zeile[]
  feststellung: string
  rechnung: Zeile[]
  auszahlung: string
  ortDatum: string
  name: string
}

const dokument = (f: Fall): Block[] => [
  { art: 'titel', text: 'Niederschrift über einen Gesellschafterbeschluss' },
  { art: 'felder', zeilen: f.gesellschaft },
  { art: 'absatz', text: 'Ich halte alle Geschäftsanteile der Gesellschaft. Ich halte eine Gesellschafterversammlung ab, verzichte auf Form und Frist der Einberufung und beschließe:' },
  { art: 'abschnitt', text: '1. Jahresabschluss' },
  { art: 'absatz', text: f.feststellung },
  { art: 'abschnitt', text: '2. Verwendung des Ergebnisses' },
  { art: 'absatz', text: 'Das Ergebnis wird so verwendet:' },
  { art: 'summen', zeilen: f.rechnung },
  { art: 'absatz', text: f.auszahlung },
  { art: 'unterschrift', ortDatum: f.ortDatum, name: f.name },
]

/* Erfundene Gesellschaft und erfundene Beträge, in Cent */
const beispiel = { ueberschuss: 1840000, vortrag: 210000, ausschuettung: 1000000 }
const rest = beispiel.ueberschuss + beispiel.vortrag - beispiel.ausschuettung

const beschluss: Vorlage = {
  slug: 'gesellschafterbeschluss-jahresabschluss',
  ratgeber: ['holding-jahresabschluss-selber-machen', 'jahresabschluss-offenlegen-oder-hinterlegen', 'ausschuettung-an-holding'],
  name: 'Gesellschafterbeschluss: Jahresabschluss und Gewinn',
  suchtitel: 'Gesellschafterbeschluss Jahresabschluss: Vorlage GmbH, UG',
  beschreibung:
    'Kostenlose Vorlage für GmbH und UG mit einem Gesellschafter: Jahresabschluss feststellen und über den Gewinn beschließen. Mit Beispiel, Fristen und Grenzen.',
  kurz: 'Für GmbH und UG mit genau einem Gesellschafter. Du stellst den Jahresabschluss fest, entscheidest über den Gewinn und hältst beides unterschrieben fest.',
  nichtFuer:
    'Nicht für mehrere Gesellschafter, prüfungspflichtige Gesellschaften, Vorabausschüttungen, Kapitalmaßnahmen oder Satzungsänderungen. Lies vorher deinen Gesellschaftsvertrag: Er kann andere Regeln enthalten, und dann passt dieses Muster nicht.',
  word: true,
  leer: dokument({
    gesellschaft: [
      ['Gesellschaft', '[Firma mit GmbH oder UG (haftungsbeschränkt)]'],
      ['Sitz', '[Ort]'],
      ['Handelsregister', '[Registergericht, HRB-Nummer]'],
      ['Alleiniger Gesellschafter', '[Name; bei einer Firma: Firma, vertreten durch …]'],
      ['Ort und Tag des Beschlusses', '[Ort, TT.MM.JJJJ]'],
    ],
    feststellung: 'Der Jahresabschluss für das Geschäftsjahr [JJJJ] zum [TT.MM.JJJJ] mit einer Bilanzsumme von [0,00 €] und einem [Jahresüberschuss oder Jahresfehlbetrag] von [0,00 €] wird festgestellt.',
    rechnung: [
      ['[Jahresüberschuss, oder Jahresfehlbetrag mit Minus]', '[0,00 €]'],
      ['[nur wenn vorhanden: Gewinnvortrag, oder Verlustvortrag mit Minus]', '[0,00 €]'],
      ['[nur UG: gesetzliche Rücklage, mit Minus]', '[0,00 €]'],
      ['[nur wenn beschlossen: Einstellung in Gewinnrücklagen, mit Minus]', '[0,00 €]'],
      ['[nur wenn beschlossen: Ausschüttung an den Gesellschafter, mit Minus]', '[0,00 €]'],
      ['Vortrag auf neue Rechnung', '[0,00 €]'],
    ],
    auszahlung: '[nur bei Ausschüttung: Die Ausschüttung wird am TT.MM.JJJJ ausgezahlt.]',
    ortDatum: '[Ort, TT.MM.JJJJ]',
    name: '[Name des Gesellschafters]',
  }),
  beispiel: dokument({
    gesellschaft: [
      ['Gesellschaft', 'Beispielwerk GmbH'],
      ['Sitz', 'Hamburg'],
      ['Handelsregister', 'Amtsgericht Hamburg, HRB 000000'],
      ['Alleiniger Gesellschafter', 'Mara Muster'],
      ['Ort und Tag des Beschlusses', 'Hamburg, 14.05.2027'],
    ],
    feststellung: `Der Jahresabschluss für das Geschäftsjahr 2026 zum 31.12.2026 mit einer Bilanzsumme von ${euro(6215000)} und einem Jahresüberschuss von ${euro(beispiel.ueberschuss)} wird festgestellt.`,
    rechnung: [
      ['Jahresüberschuss', euro(beispiel.ueberschuss)],
      ['Gewinnvortrag', euro(beispiel.vortrag)],
      ['Ausschüttung an den Gesellschafter', euro(-beispiel.ausschuettung)],
      ['Vortrag auf neue Rechnung', euro(rest)],
    ],
    auszahlung: 'Die Ausschüttung wird am 01.06.2027 ausgezahlt.',
    ortDatum: 'Hamburg, 14.05.2027',
    name: 'Mara Muster',
  }),
  pflicht: [
    {
      name: 'Aufschreiben und unterschreiben',
      text: 'Gehören dir alle Anteile, musst du den Beschluss sofort danach schriftlich festhalten und unterschreiben. Weitere Angaben schreibt das Gesetz dafür nicht vor.',
      stellen: [['§ 48 Abs. 3 GmbHG', 'gmbhg48']],
    },
    {
      name: 'Beide Entscheidungen',
      text: 'Feststellung des Jahresabschlusses und Verwendung des Ergebnisses sind Aufgabe der Gesellschafter.',
      stellen: [['§ 46 Nr. 1 GmbHG', 'gmbhg46']],
    },
    {
      name: 'Frist',
      text: 'Acht Monate nach Ende des Geschäftsjahrs, bei kleinen Gesellschaften elf. Der Gesellschaftsvertrag darf das nicht verlängern.',
      stellen: [['§ 42a Abs. 2 GmbHG', 'gmbhg42a']],
    },
    {
      name: 'Nur UG: gesetzliche Rücklage',
      text: 'Ein Viertel des Jahresüberschusses, vorher um einen Verlustvortrag gemindert, kommt in die Rücklage und darf nicht ausgeschüttet werden. Sie steht schon in der Bilanz.',
      stellen: [['§ 5a Abs. 3 GmbHG', 'gmbhg5a']],
    },
  ],
  freiwillig: [
    {
      name: 'Gewinn vortragen oder in Rücklagen stellen',
      text: 'Beides darfst du beschließen, wenn der Gesellschaftsvertrag nichts anderes bestimmt.',
      stellen: [['§ 29 Abs. 2 GmbHG', 'gmbhg29']],
    },
    {
      name: 'Tag der Auszahlung',
      text: 'Nenn ihn bei einer Ausschüttung. Sonst gilt steuerlich der Tag nach dem Beschluss.',
      stellen: [['§ 44 Abs. 2 EStG', 'estg44']],
    },
    {
      name: 'Verzicht auf Form und Frist der Einberufung',
      text: 'Bist du als einziger Gesellschafter da, kannst du auch ohne förmliche Einladung beschließen. Der Satz stellt das klar.',
      stellen: [['§ 51 Abs. 3 GmbHG', 'gmbhg51']],
    },
  ],
  fehler: [
    {
      name: 'Dich selbst entlastet',
      text: 'Bist du auch Geschäftsführer, darfst du über deine eigene Entlastung nicht abstimmen. Deshalb fehlt sie in der Vorlage.',
      stellen: [['§ 47 Abs. 4 GmbHG', 'gmbhg47']],
    },
    {
      name: 'Kapitalertragsteuer vergessen',
      text: 'Bei einer Ausschüttung behält die Gesellschaft 25 % Kapitalertragsteuer und darauf 5,5 % Solidaritätszuschlag ein. Anmelden und zahlen muss sie am Tag der Auszahlung.',
      stellen: [
        ['§ 43a Abs. 1 EStG', 'estg43a'],
        ['§ 44 Abs. 1 EStG', 'estg44'],
        ['§ 4 SolzG', 'solzg4'],
      ],
    },
    {
      name: 'Zu viel ausgeschüttet',
      text: 'Das Vermögen, das für das Stammkapital nötig ist, darf nicht an dich fließen. Stehen selbst geschaffene immaterielle Werte wie eigene Software oder aktive latente Steuern in der Bilanz, ist auch ein Teil des Gewinns gesperrt.',
      stellen: [
        ['§ 30 Abs. 1 GmbHG', 'gmbhg30'],
        ['§ 268 Abs. 8 HGB', 'hgb268'],
      ],
    },
    {
      name: 'Abschluss nicht unterschrieben',
      text: 'Der Beschluss ersetzt das nicht. Der Geschäftsführer unterschreibt den Jahresabschluss mit Datum. Danach muss er noch offengelegt werden.',
      stellen: [
        ['§ 245 HGB', 'hgb245'],
        ['§ 325 HGB', 'hgb325'],
      ],
    },
  ],
}

export const beschluesse = [beschluss]
