import { euro, type Vorlage } from './modell.ts'

/* Alle Namen und Beträge sind erfunden. */
const bewirtung: Vorlage = {
  slug: 'bewirtungsbeleg',
  ratgeber: ['belege-aufbewahren'],
  name: 'Bewirtungsbeleg',
  suchtitel: 'Bewirtungsbeleg: kostenlose Vorlage für Word und PDF',
  beschreibung:
    'Kostenlose Vorlage für den Bewirtungsbeleg: Anlass, Teilnehmer, Tag, Ort und Betrag. Mit Beispiel und den Regeln für die Rechnung des Restaurants.',
  kurz: 'Für Geschäftsessen mit Kunden oder Partnern. Der Beleg gehört zur Rechnung des Restaurants. Ohne ihn erkennt das Finanzamt die Kosten nicht an.',
  nichtFuer: 'Nicht für Essen nur mit eigenen Mitarbeitern, nicht für dein Essen allein auf Reisen und nicht für Kaffee und Gebäck bei einer Besprechung.',
  word: true,
  leer: [
    { art: 'titel', text: 'Bewirtungsbeleg' },
    {
      art: 'felder',
      zeilen: [
        ['Tag der Bewirtung', '[TT.MM.JJJJ]'],
        ['Ort', '[Name und Anschrift des Restaurants]'],
        ['Anlass', '[konkretes Thema oder Projekt, nicht nur „Arbeitsessen“]'],
      ],
    },
    { art: 'abschnitt', text: 'Teilnehmer' },
    {
      art: 'tabelle',
      name: 'Teilnehmer',
      kopf: ['Name', 'Firma oder Rolle'],
      zeilen: [
        ['[Dein Name]', '[Gastgeber]'],
        ['[Vor- und Nachname]', '[freiwillig: Firma oder Rolle]'],
        ['[Vor- und Nachname]', '[freiwillig: Firma oder Rolle]'],
      ],
      breiten: [50, 50],
      rechts: [],
    },
    { art: 'abschnitt', text: 'Kosten' },
    {
      art: 'summen',
      zeilen: [
        ['Betrag laut Rechnung', '[0,00 €]'],
        ['[nur wenn gezahlt: Trinkgeld]', '[0,00 €]'],
        ['Gesamt', '[0,00 €]'],
      ],
    },
    { art: 'absatz', text: 'Die Rechnung des Restaurants liegt bei.' },
    { art: 'unterschrift', ortDatum: '[Ort, TT.MM.JJJJ]', name: '[Dein Name]' },
  ],
  beispiel: [
    { art: 'titel', text: 'Bewirtungsbeleg' },
    {
      art: 'felder',
      zeilen: [
        ['Tag der Bewirtung', '18.03.2027'],
        ['Ort', 'Gasthaus Zur Übung, Hafenstraße 4, 20457 Hamburg'],
        ['Anlass', 'Angebot für die neue Website des Beispiel Verlags: Umfang und Zeitplan'],
      ],
    },
    { art: 'abschnitt', text: 'Teilnehmer' },
    {
      art: 'tabelle',
      name: 'Teilnehmer',
      kopf: ['Name', 'Firma oder Rolle'],
      zeilen: [
        ['Mara Muster', 'Studio Beispiel, Gastgeberin'],
        ['Tom Probe', 'Beispiel Verlag GmbH, Vertrieb'],
        ['Käthe Groß', 'Beispiel Verlag GmbH, Marketing'],
      ],
      breiten: [50, 50],
      rechts: [],
    },
    { art: 'abschnitt', text: 'Kosten' },
    {
      art: 'summen',
      zeilen: [
        ['Betrag laut Rechnung', euro(12460)],
        ['Trinkgeld, auf der Rechnung quittiert', euro(1040)],
        ['Gesamt', euro(13500)],
      ],
    },
    { art: 'absatz', text: 'Die Rechnung des Restaurants liegt bei.' },
    { art: 'unterschrift', ortDatum: 'Hamburg, 18.03.2027', name: 'Mara Muster' },
  ],
  pflicht: [
    {
      name: 'Anlass',
      text: 'So konkret, dass man den Bezug zum Betrieb erkennt.',
      stellen: [
        ['§ 4 Abs. 5 Satz 1 Nr. 2 EStG', 'estg4'],
        ['H 4.10 (5–9) EStH', 'h410'],
      ],
    },
    {
      name: 'Alle Teilnehmer mit Namen',
      text: 'Auch du selbst.',
      stellen: [
        ['§ 4 Abs. 5 Satz 1 Nr. 2 EStG', 'estg4'],
        ['R 4.10 Abs. 9 EStR', 'r410'],
      ],
    },
    {
      name: 'Tag, Ort und Betrag',
      text: 'Im Restaurant stehen sie schon auf der Rechnung. Sonst musst du sie selbst aufschreiben. Auf der Vorlage stehen sie immer, damit Beleg und Rechnung zusammenfinden.',
      stellen: [['§ 4 Abs. 5 Satz 1 Nr. 2 EStG', 'estg4']],
    },
    { name: 'Rechnung des Restaurants', text: 'Maschinell erstellt und elektronisch aufgezeichnet, mit einzeln aufgeführten Speisen und dem Tag der Bewirtung. Hat das Restaurant eine elektronische Kasse, muss sie die Rechnung mit einer Sicherheitseinrichtung (TSE) absichern. Du erkennst das an einer Transaktionsnummer, einer Seriennummer oder einem QR-Code.', stellen: [['BMF, Rn. 1, 6, 7, 13 und 14', 'bmfBewirtung']] },
    {
      name: 'Getrennt aufzeichnen',
      text: 'Buch jede Bewirtung einzeln und getrennt von deinen anderen Ausgaben, zum Beispiel auf ein eigenes Konto. Sonst zählt sie gar nicht, auch mit gutem Beleg.',
      stellen: [['§ 4 Abs. 7 EStG', 'estg4']],
    },
    { name: 'Deine Unterschrift, zeitnah', text: 'Füll den Beleg am besten noch am selben Tag aus.', stellen: [['BMF, Rn. 1', 'bmfBewirtung']] },
    {
      name: 'Nur über 250 €',
      text: 'Dann müssen auf der Rechnung des Restaurants auch dessen Steuernummer oder USt-IdNr., eine Rechnungsnummer und dein Name stehen.',
      stellen: [['BMF, Rn. 9 bis 12', 'bmfBewirtung']],
    },
  ],
  freiwillig: [
    { name: 'Firma oder Rolle der Gäste', text: 'Hilft, den Anlass zu verstehen.', stellen: [] },
    { name: 'Trinkgeld', text: 'Nur, wenn du es absetzen willst. Lass es dir auf der Rechnung quittieren.', stellen: [['BMF, Rn. 8', 'bmfBewirtung']] },
  ],
  fehler: [
    { name: 'Anlass zu allgemein', text: '„Arbeitsgespräch“, „Infogespräch“ oder „Hintergrundgespräch“ genügt nicht.', stellen: [['H 4.10 (5–9) EStH', 'h410']] },
    { name: 'Nur der Kartenbeleg', text: 'Er zeigt nicht, was ihr gegessen habt. „Speisen und Getränke“ mit einer Summe reicht auch nicht.', stellen: [['BMF, Rn. 6', 'bmfBewirtung']] },
    {
      name: 'Nur 70 % gebucht',
      text: 'Von den angemessenen Kosten zählen 70 % als Betriebsausgabe, die Vorsteuer darauf aber ganz. Buch deshalb den vollen Betrag und lass ihn beim Rechnen aufteilen.',
      stellen: [
        ['§ 4 Abs. 5 Satz 1 Nr. 2 EStG', 'estg4'],
        ['§ 15 Abs. 1a Satz 2 UStG', 'ustg15'],
      ],
    },
  ],
  weitereQuellen: ['r4105', 'r4106'],
}

const eigenbeleg: Vorlage = {
  slug: 'eigenbeleg',
  ratgeber: ['belege-aufbewahren', 'euer-selber-machen'],
  name: 'Eigenbeleg',
  suchtitel: 'Eigenbeleg: kostenlose Vorlage für Word und PDF',
  beschreibung:
    'Kostenlose Vorlage für einen Eigenbeleg, wenn Quittung oder Rechnung fehlt. Mit den Angaben aus den GoBD, ausgefülltem Beispiel und häufigen Fehlern.',
  kurz: 'Für betriebliche Ausgaben, zu denen du keinen Beleg bekommen kannst oder den du verloren hast. Versuch zuerst, eine Kopie der Rechnung zu bekommen.',
  nichtFuer: 'Ersetzt keine Rechnung für die Umsatzsteuer: Vorsteuer bekommst du mit einem Eigenbeleg nicht.',
  word: true,
  leer: [
    { art: 'titel', text: 'Eigenbeleg' },
    {
      art: 'felder',
      zeilen: [
        ['Belegnummer', '[eindeutige Nummer]'],
        ['Datum des Belegs', '[TT.MM.JJJJ]'],
        ['Tag der Ausgabe', '[TT.MM.JJJJ]'],
        ['Betrag', '[0,00 €]'],
        ['Empfänger', '[Name und Anschrift]'],
        ['Wofür', '[was du gekauft oder bezahlt hast]'],
        ['Betrieblicher Grund', '[wozu du es im Betrieb brauchst]'],
        ['Warum ein Beleg fehlt', '[kurzer Grund]'],
        ['Bezahlt mit', '[freiwillig: bar, Karte, Überweisung]'],
        ['Nachweise', '[freiwillig: Kontoauszug, Foto, E-Mail]'],
      ],
    },
    { art: 'unterschrift', ortDatum: '[Ort, TT.MM.JJJJ]', name: '[Dein Name]' },
  ],
  beispiel: [
    { art: 'titel', text: 'Eigenbeleg' },
    {
      art: 'felder',
      zeilen: [
        ['Belegnummer', 'E-2027-03'],
        ['Datum des Belegs', '22.04.2027'],
        ['Tag der Ausgabe', '22.04.2027'],
        ['Betrag', euro(450)],
        ['Empfänger', 'Parkhaus Musterplatz, Musterplatz 1, 28195 Bremen'],
        ['Wofür', 'Parkgebühr, 10:05 bis 12:40 Uhr'],
        ['Betrieblicher Grund', 'Termin beim Kunden Töpferei Übermut zur Abnahme der Website'],
        ['Warum ein Beleg fehlt', 'Der Automat hat keine Quittung gedruckt'],
        ['Bezahlt mit', 'Bar, aus eigener Tasche'],
        ['Nachweise', 'Foto vom Parkschein, Einladung zum Termin'],
      ],
    },
    { art: 'unterschrift', ortDatum: 'Hamburg, 22.04.2027', name: 'Mara Muster' },
  ],
  pflicht: [
    {
      name: 'Belegnummer, Datum und Betrag',
      text: 'Diese drei verlangt die Finanzverwaltung auf jedem Beleg. Bei fremder Währung gehört der Kurs dazu.',
      stellen: [['GoBD Rz. 77', 'gobd']],
    },
    {
      name: 'Empfänger',
      text: 'Fragt das Finanzamt nach und du kannst ihn nicht nennen, erkennt es die Ausgabe regelmäßig nicht an.',
      stellen: [['§ 160 Abs. 1 AO', 'ao160']],
    },
    {
      name: 'Wofür und warum betrieblich',
      text: 'Der Beleg muss den Vorgang klar und nachvollziehbar zeigen. Ein festes Formular gibt es dafür nicht.',
      stellen: [
        ['GoBD Rz. 61 und 62', 'gobd'],
        ['§ 145 AO', 'ao145'],
      ],
    },
    {
      name: 'Bald nach der Ausgabe',
      text: 'Aufzeichnungen müssen vollständig, richtig und zeitgerecht sein.',
      stellen: [['§ 146 Abs. 1 AO', 'ao146']],
    },
  ],
  freiwillig: [
    { name: 'Warum ein Beleg fehlt', text: 'Steht in keiner Vorschrift, ist aber die erste Frage bei einer Prüfung.', stellen: [] },
    { name: 'Unterschrift', text: 'Für den Eigenbeleg haben wir keine Vorschrift gefunden, die sie verlangt. Sie zeigt, wer für die Angaben einsteht.', stellen: [] },
    { name: 'Zahlungsart und Nachweise', text: 'Ein Kontoauszug oder ein Foto macht den Beleg glaubwürdiger.', stellen: [] },
  ],
  fehler: [
    { name: 'Vorsteuer abgezogen', text: 'Dafür brauchst du eine Rechnung. Trag den ganzen Betrag als Ausgabe ein, ohne Vorsteuer.', stellen: [['§ 15 Abs. 1 Satz 1 Nr. 1 UStG', 'ustg15']] },
    { name: 'Eigenbeleg aus Bequemlichkeit', text: 'Er ist für den Fall gedacht, dass es keinen fremden Beleg gibt. Bei vielen oder hohen Beträgen wird das Finanzamt nachfragen.', stellen: [['GoBD Rz. 61', 'gobd']] },
    { name: 'Nachträglich geändert', text: 'Streich Fehler sichtbar durch oder schreib einen neuen Beleg. Das Ursprüngliche muss erkennbar bleiben.', stellen: [['§ 146 Abs. 4 AO', 'ao146']] },
  ],
}

export const belege = [bewirtung, eigenbeleg]
