# Die Buchungsdatei

Eine JSON-Datei je Firma und Kalenderjahr. Du kannst sie von Hand schreiben oder von deinem KI-Agenten anlegen lassen. Fertige Beispiele liegen in [`beispiel/`](../beispiel/).

```json
{
  "format": "steuern-buchungen/1",
  "jahr": 2026,
  "firma": {
    "name": "Atelier Beispiel (erfunden)",
    "rechtsform": "freiberufler",
    "umsatzsteuer": "ist",
    "voranmeldung": "quartal"
  },
  "buchungen": [
    {
      "id": "e01", "art": "einnahme", "text": "Logo für Bäckerei",
      "steuerfall": "regel-19", "netto": "1000,00", "steuer": "190,00",
      "rechnungsdatum": "2026-02-01", "leistungsdatum": "2026-01-30", "zahlungsdatum": "2026-02-14"
    }
  ]
}
```

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit genau zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **Alles Unbekannte bricht ab.** Ein Tippfehler im Feldnamen führt zu einer Meldung, nicht zu einem falschen Ergebnis.
- **Rund um den Jahreswechsel** gehört eine Buchung in beide Dateien, wenn Leistung, Rechnung oder Zahlung in verschiedenen Jahren liegen. Das Programm zählt sie nur dort, wo sie hingehört. Auch die Umsatzsteuer für das letzte Quartal, die du im Januar zahlst, kommt in beide Dateien.
- **Anlagegüter** stehen jedes Jahr wieder in der Datei, bis sie abgeschrieben sind, mit 1 € Erinnerungswert bis sie weg sind. Ein Verkauf gehört auch danach hinein. Siehe [Verkauft, entnommen, kaputt](#verkauft-entnommen-kaputt-abgang).

## `firma`

| Feld | Bedeutung |
| --- | --- |
| `name` | frei |
| `steuernummer` | nur für die XML-Datei der Voranmeldung ([`ustva … --xml`](abgabe.md#4-dateien-zum-abgeben)): die 13-stellige Nummer aus „Mein ELSTER“, nur Ziffern, die fünfte ist 0. Sonst weglassen. |
| `rechtsform` | `einzelunternehmen`, `freiberufler`, `gbr`, `ug`, `gmbh`. Bei einer GbR gehört nur hinein, was alle gemeinsam betrifft. Anteile, Homeoffice, Kilometer und eigene Kosten der Beteiligten stehen in der [Feststellungsdatei](feststellungsdatei.md). Für UG und GmbH geht nur die Umsatzsteuer. `vermieter` ist für die Umsatzsteuer einer privaten Ferienwohnung, siehe [unten](#ferienwohnung-vermieter-und-uebernachtung). |
| `weitereTaetigkeit` | nur bei `vermieter`, dann Pflicht: `true`, wenn du noch anders selbständig bist oder noch etwas vermietest, das nicht in dieser Datei steht. Dann bricht das Programm ab: Für die Umsatzsteuer zählt alles zusammen. Mit eigenem Betrieb hilft [`bereich`](#betrieb-und-ferienwohnung-bereich) |
| `umsatzsteuer` | `ist`: Steuer zählt, wenn der Kunde zahlt. `soll`: Steuer zählt, wenn du geleistet hast. `kleinunternehmer`: keine Umsatzsteuer auf deinen Rechnungen. `soll` ist der Normalfall. `ist` muss das Finanzamt genehmigt haben. |
| `voranmeldung` | `monat`, `quartal` oder `befreit`. Kleinunternehmer tragen `quartal` ein. Weißt du es nicht, trag vorläufig `quartal` ein und ruf `pnpm steuern fristen` auf. |
| `dauerfristverlaengerung` | `true`, wenn du einen Monat mehr Zeit beantragt hast. Sonst weglassen. |
| `sondervorauszahlung` | nur bei Monat mit Dauerfristverlängerung: der angemeldete Betrag. Er wird im Dezember abgezogen, bei früherem Ende im letzten Monat mit Verlängerung. |
| `dauerfristverlaengerungBis` | nur wenn die Verlängerung während des Jahres endete, weil du darauf verzichtet hast oder das Finanzamt sie widerrufen hat: letzter Monat, für den sie galt, z. B. `"2026-06"`. `dauerfristverlaengerung` bleibt dabei `true`. |
| `gesamtumsatzVorjahr` | Pflicht für Kleinunternehmer |
| `gruendung` | Tag, an dem die Tätigkeit begann, Vorbereitungen zählen mit. Kleinunternehmer brauchen ihn im Gründungsjahr statt `gesamtumsatzVorjahr`, alle anderen für `fristen` und `sondervorauszahlung`. |
| `umsatzsteuerSeit` | Seit wann du durchgehend Kleinunternehmer bist oder durchgehend normal besteuert wirst: `immer`, wenn du nie gewechselt hast, egal wann du angefangen hast, sonst der erste Tag nach dem Wechsel, z. B. `2026-01-01`. Ein Wechsel zwischen `ist` und `soll` zählt hier nicht. Das Programm fragt danach, wenn Vorsteuer davon abhängt. Siehe [Wechsel](#kleinunternehmer-geworden-oder-nicht-mehr). |
| `ende` | nur wenn die Tätigkeit endet: letzter Tag. Sie endet erst, wenn alles abgewickelt ist, auch späte Verkäufe und Zahlungen. Danach verlangt das Programm keine Voranmeldung mehr. Was beim Aufhören zu rechnen ist, steht in der [Aufgabedatei](aufgabedatei.md). |

## `umsatzsteuerangaben`

Nur nötig für `pnpm steuern fristen` und `pnpm steuern sondervorauszahlung`. Fehlt etwas, sagt das Programm, was. Alle Befehle und die App vergleichen diese Angaben mit den Buchungen. Bei einem klaren Widerspruch brechen sie ab, sonst steht „Bitte klären“ in den Hinweisen. Beispiel: [`monatlich-2027.json`](../beispiel/monatlich-2027.json).

| Feld | Bedeutung |
| --- | --- |
| `steuerVorjahr` | Umsatzsteuer des Vorjahres nach Abzug der Vorsteuer, bei Überschuss mit Minus |
| `erwarteteSteuer` | nur bei Beginn in diesem Jahr: erwartete Umsatzsteuer vom Beginn bis Dezember, nach Abzug der Vorsteuer. Ab 2027 zählt sie nur noch für `sondervorauszahlung`. |
| `nurSteuerfreieUmsaetze` | bei Beginn in diesem oder im letzten Jahr: `true`, wenn du nur steuerfreie Umsätze ohne Vorsteuerabzug machst, sonst `false`. Mit Einnahmen zu 19 oder 7 % oder abgezogener Vorsteuer bricht das Programm bei `true` ab. Schuldest du trotzdem Steuer, z. B. nach § 13b UStG, bleibt `true` richtig. |
| `sonderfall` | Pflicht für UG und GmbH: `keiner`, `vorratsgesellschaft`, `firmenmantel`, `umwandlung` oder `organschaft`. `fristen` und `sondervorauszahlung` rechnen nur mit `keiner`, `ustva` rechnet und warnt, bei `organschaft` bricht es ab, auch bei Kleinunternehmern. |
| `voranmeldungenVorjahr` | Kennzahl 83 je Voranmeldung, z. B. `{"2026-01": "120,00", "2026-02": "-15,00"}` oder `{"2026-Q1": "300,00"}`. Alle Zeiträume ab Beginn, auch Nullmeldungen. Fehlende Zeiträume und solche vor dem Beginn nennt das Programm. |
| `sondervorauszahlungVorjahr` | Kennzahl 39 aus dem Vorjahr, meist aus dem Dezember, `"0,00"` wenn es keine gab |

## `zusammenfassendeMeldung`

Nur nötig, wenn du Waren an Firmen in anderen EU-Ländern verkaufst. Steht neben `firma`. Das Programm fragt danach, wenn es die Angaben braucht.

```json
"zusammenfassendeMeldung": {
  "warenVorjahr": {"2025-Q1": "0,00", "2025-Q2": "0,00", "2025-Q3": "12000,00", "2025-Q4": "50000,00"}
}
```

| Feld | Bedeutung |
| --- | --- |
| `warenVorjahr` | Summe der Waren in andere EU-Länder je Quartal des Vorjahres, ohne Dienstleistungen, nach Abzug von Gutschriften. Es zählt die Summe am Ende des Quartals. Lag eines der vier vorigen Quartale über 50.000 €, meldest du je Monat. Quartale aus diesem Jahr rechnet das Programm aus den Buchungen, ohne Buchungen gelten sie als 0. |
| `warenMonatlich` | nur wenn du freiwillig je Monat meldest: erster Monat, z. B. `{"seit": "2026-01"}`, nach einem Widerruf auch der letzte als `bis` |
| `leistungenMonatlich` | nur wenn du Waren je Monat meldest und Dienstleistungen im eigenen Monat statt im letzten Monat des Quartals: `{"seit": "2026-01"}` |

## `umsatzsteuerjahr`

Nur nötig für `pnpm steuern ust-jahr`, die Umsatzsteuer-Jahreserklärung für 2026 und 2027. Beispiel: [`jahreserklaerung-2026.json`](../beispiel/jahreserklaerung-2026.json).

```json
"umsatzsteuerjahr": {
  "voranmeldungen": {"2026-Q1": {"betrag": "380,00", "abgegeben": "2026-04-08", "kennzahlen": {"81": "2500", "66": "95,00"}}, "2026-Q2": "475,00", "2026-Q3": "0,00", "2026-Q4": "323,00"},
  "trifftZu": {"einfuhr": false, "vorsteuerberichtigung": false, "entnahmen": false, "wechsel": false, "geschaeftsveraeusserung": false, "steuerausweis": false, "sonderregelungen": false}
}
```

| Feld | Bedeutung |
| --- | --- |
| `voranmeldungen` | je Zeitraum die zuletzt **gemeldete oder festgesetzte** Kennzahl 83, Erstattungen mit Minus. Nicht der gezahlte Betrag. Nullmeldung: `"0,00"`. Weder gemeldet noch festgesetzt: `null`. Fehlt ein nötiger Zeitraum, bricht das Programm ab und nennt ihn. Mit mehr Angaben: `{"betrag": …, "abgegeben": …, "kennzahlen": {…}}`. Die Sondervorauszahlung steht in `firma` und zählt von allein mit. |
| `kennzahlen` | bei jeder Voranmeldung möglich und empfohlen: **alle** ausgefüllten Kennzahlen außer 83. Volle Euro dürfen ohne Nachkommastellen stehen. Nullmeldung: `{}`. Nur damit findet das Programm Fehler, die sich im selben Zeitraum aufheben. Ohne sie vergleicht es nur Kennzahl 83 und sagt das. |
| `trifftZu` | Fragen, je `true` oder `false`, [unten](#ausschlussfragen). Fehlt eine, nennt das Programm sie. Bei `true` bricht es ab, weil es den Fall nicht rechnet. Kleinunternehmer brauchen nur `wechsel`, `geschaeftsveraeusserung`, `steuerausweis` und `sonderregelungen`, nach einem Wechsel der Besteuerung auch `vorsteuerberichtigung`. |
| `festgesetzt` | nur wenn das Finanzamt die Umsatzsteuer für das ganze Jahr schon festgesetzt hat. Eine abgegebene Jahreserklärung gilt selbst als Festsetzung, bei einer Erstattung erst nach Zustimmung des Finanzamts (§ 168 AO). Der Betrag ersetzt Voranmeldungen und Sondervorauszahlung. |
| `eingang` | Tag, an dem die Jahreserklärung beim Finanzamt eingeht. Dann nennt das Programm, wann die Abschlusszahlung fällig ist. |
| `befreiungBestaetigt` | `true`, wenn du von Voranmeldungen befreit bist und eine Mitteilung des Finanzamts hast. Nur nötig, wenn das Programm danach fragt. |
| `keineSondervorauszahlung` | `true`, wenn es das ganze Jahr keine Dauerfristverlängerung gab. Nur nötig, wenn das Programm danach fragt. |
| `abgeben` | nur Kleinunternehmer: `true`, wenn das Finanzamt die Erklärung verlangt oder du sie freiwillig abgibst |

## Jede Buchung

`id` (eindeutig), `art` und `text` sind Pflicht. `beleg` (z. B. Dateiname) und `notiz` sind freie Zusatzangaben.

## Offene Punkte

Was noch unklar ist, steht nicht in der Buchungsdatei, sondern daneben in `offene-punkte-<jahr>.md`. Jede Frage ist eine Zeile:

```md
- [ ] Abbuchung am 24.08.2026: Wofür war das?
- [x] Kamera: nur betrieblich genutzt, ja.
```

`[x]` heißt beantwortet. Die lokale App zeigt die offenen Fragen an, und `pnpm steuern abgabe` sagt Nein, solange eine offen ist.

Fehlt ein Beleg und du willst die Zahl bis dahin schätzen, markier sie mit `schaetzungen`. Wie das geht, steht in [Vor der Abgabe prüfen](abgabe.md).

## `einnahme`, `ausgabe` und `anlage`

| Feld | Bedeutung |
| --- | --- |
| `steuerfall` | siehe unten |
| `netto`, `steuer` | wie auf der Rechnung. Statt beidem geht auch nur `brutto`. Bei Steuerfällen ohne deutsche Steuer nur `netto`. |
| `rechnungsnummer` | nur bei `einnahme`, freiwillig: die Nummer deiner Rechnung. Rechnet nicht mit. [`ordner`](steuerordner.md) findet damit doppelte Nummern. |
| `rechnungsdatum`, `leistungsdatum` | bei Leistungen über einen Zeitraum: der letzte Tag |
| `zahlungsdatum` | Tag auf dem Kontoauszug, oder `null`, wenn noch offen |
| `korrektur` | `true` bei Gutschrift oder Rückzahlung, dann ist der Betrag negativ. `leistungsdatum` ist der Tag der Änderung, siehe [Nachlässe und Gutschriften](#nachlässe-und-gutschriften). |
| `zahlungAlsKleinunternehmer` | nur bei `einnahme`, wenn das Geld in einem früheren Jahr kam als die Leistung: Warst du am Tag der Zahlung Kleinunternehmer? `true` oder `false`. Siehe [Anzahlungen](#teilzahlungen-und-anzahlungen). Mit `umsatzsteuerSeit` bei der Firma meist nicht nötig. |
| `kaufAlsKleinunternehmer` | nur bei `ausgabe` und `anlage`, wenn der Kauf in einem früheren Jahr liegt, und bei Gutschriften: Warst du beim Kauf Kleinunternehmer? `true` oder `false`. Nur nötig, wenn `umsatzsteuerSeit` bei der Firma nicht reicht. Siehe [Wechsel](#kleinunternehmer-geworden-oder-nicht-mehr). |
| `rechnungBezahlt` | nur bei `korrektur`: `true`, wenn du Geld zurückzahlst oder zurückbekommst, `false`, wenn die Rechnung noch offen war |
| `negativerTeil` | nur bei `ausgabe`: `true` für Pfand oder Rabatt mit eigenem Steuersatz **in derselben Rechnung**, dann ist der Betrag negativ. Alle drei Tage, `vorsteuerabzug`, `kaufAlsKleinunternehmer`, `gemischteNutzung` und `wiederkehrend` sind wie beim Rest der Rechnung, und zusammen darf nichts Negatives herauskommen. Sonst bricht das Programm mit einer Frage ab. Haben mehrere Ausgaben dieselben Tage, trag bei allen Teilen einer Rechnung denselben `beleg` ein. Bei `bewirtung`, `geschenke` und `nichtAbziehbar` ist auch die `kategorie` gleich. Einen Rabatt auf ein Anlagegut ziehst du dort vom Anschaffungspreis ab, statt ihn eigens zu buchen. Nicht zusammen mit `korrektur`. |
| `wiederkehrend` | nur bei regelmäßigen Zahlungen (z. B. Miete) vom 22.12. bis 10.01.: `{"gehoertZuJahr": 2025, "faelligkeit": "2026-01-05"}` |

Enthält eine Rechnung 19 % und 7 %, lege je Satz eine Buchung an.

### Teilzahlungen und Anzahlungen

Wird eine Rechnung in mehreren Teilen bezahlt, lege **je Zahlung eine Buchung** an:

- `rechnungsdatum` und `leistungsdatum` sind überall gleich, `zahlungsdatum` ist der Tag der jeweiligen Zahlung.
- Gib nur `brutto` an, also den gezahlten Teil. Das Programm rechnet die Steuer heraus. Bei Steuerfällen ohne deutsche Steuer nimm `netto`.
- Der offene Rest ist eine eigene Buchung mit `"zahlungsdatum": null`.
- Alle Teile zusammen müssen den Rechnungsbetrag ergeben. Weicht die Summe der Steuer um einen Cent ab, trag beim letzten Teil `netto` und `steuer` als Rest ein.

**Geld in einem früheren Jahr als die Leistung:** Bist du dazwischen Kleinunternehmer geworden oder nicht mehr, gehört die Buchung in die Dateien beider Jahre. Für die Umsatzsteuer zählt der Tag der Leistung ([Umsatzsteuer-Anwendungserlass](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.pdf?__blob=publicationFile), Abschnitt 19.7). In der Datei für das Jahr der Leistung fragt das Programm deshalb nach `zahlungAlsKleinunternehmer`. Nach einem Wechsel brechen die Voranmeldung für den Zeitraum der Leistung und die Jahreserklärung ab, die EÜR nicht.

Beispiel: Rechnung über 1.190,00 €, davon 500,00 € im März und 690,00 € im April bezahlt:

```json
{"id": "e02-1", "art": "einnahme", "text": "Website, Teil 1", "steuerfall": "regel-19", "brutto": "500,00", "rechnungsdatum": "2026-02-10", "leistungsdatum": "2026-02-09", "zahlungsdatum": "2026-03-02"},
{"id": "e02-2", "art": "einnahme", "text": "Website, Teil 2", "steuerfall": "regel-19", "brutto": "690,00", "rechnungsdatum": "2026-02-10", "leistungsdatum": "2026-02-09", "zahlungsdatum": "2026-04-15"}
```

Eine eigene Anzahlungsrechnung ist eine eigene Buchung mit ihrem eigenen `rechnungsdatum`. Anlagegüter (`anlage`) nicht aufteilen, sonst stimmen GWG-Grenze und Abschreibung nicht. Ratenkauf wird dort nicht unterstützt.

### Nachlässe und Gutschriften

Für die Voranmeldung zählt, wann sich der Betrag ändert, nicht das Datum der Gutschrift (§ 17 Abs. 1 Satz 8 UStG):

- **Rechnung noch offen** (`"rechnungBezahlt": false`): der Tag, an dem ihr den Nachlass vereinbart, also `leistungsdatum`. `zahlungsdatum` ist der Tag, an dem der gekürzte Betrag bezahlt wird, wie bei der Rechnung selbst. Dann stimmt auch die EÜR.
- **Rechnung schon bezahlt** (`"rechnungBezahlt": true`): der Tag, an dem das Geld zurückfließt, also `zahlungsdatum` (Umsatzsteuer-Anwendungserlass Abschnitt 17.1 Abs. 2). Das ist nicht der Tag, an dem die Rechnung bezahlt wurde. Solange es `null` ist, zählt die Gutschrift nicht. Liegt es vor `leistungsdatum` in einem anderen Zeitraum, fragt das Programm nach.
- **Gutschrift wird verrechnet:** Zieht ihr sie von einer anderen Rechnung ab, statt Geld zu überweisen, ist `zahlungsdatum` der Tag, an dem die Verrechnung erklärt wird (Abschnitt 13.6 Abs. 1 Satz 12). Die andere Rechnung buchst du ungekürzt.
- **Rechnung zum Teil bezahlt:** Ist der Nachlass höchstens so hoch wie der offene Rest, gilt er als offen. Sonst lege zwei Buchungen an, eine für den offenen Rest und eine für die Rückzahlung.
- **Nachlass, bevor die Rechnung da ist:** Zieh ihn gleich in der Buchung der Rechnung ab und lege keine eigene Buchung an. Vorher gibt es keine Vorsteuer, die sinken könnte.
- Für die Zusammenfassende Meldung gelten dieselben Tage.
- Bei Ist-Versteuerung zählt für deine Einnahmen mit 19 % oder 7 % immer `zahlungsdatum`.

Fehlt die Angabe und hängt der Zeitraum davon ab, fragt das Programm danach.

```json
{"id": "a07-1", "art": "ausgabe", "kategorie": "edv", "text": "Nachlass auf offene Rechnung", "steuerfall": "inland-19", "netto": "-1000,00", "steuer": "-190,00", "korrektur": true, "rechnungBezahlt": false, "rechnungsdatum": "2026-07-03", "leistungsdatum": "2026-06-25", "zahlungsdatum": "2026-07-10"}
```

### Steuerfälle bei Einnahmen

| Wert | Wann |
| --- | --- |
| `regel-19`, `regel-7` | normale Rechnung mit 19 % oder 7 % |
| `kleinunternehmer` | Rechnung als Kleinunternehmer |
| `eu-leistung` | Dienstleistung an ein Unternehmen im EU-Ausland. Braucht `ustIdKunde`. |
| `eu-lieferung` | Ware an ein Unternehmen im EU-Ausland. Braucht `ustIdKunde`. |
| `ausland` | Leistung, die in Deutschland nicht steuerbar ist, z. B. Beratung für ein Unternehmen in der Schweiz |
| `steuerfrei-mit-vorsteuer` | z. B. Ausfuhr von Waren in Länder außerhalb der EU |
| `steuerfrei-ohne-vorsteuer` | z. B. Heilbehandlung, bestimmter Unterricht |
| `13b-kunde-schuldet` | der Kunde in Deutschland schuldet die Steuer, z. B. Bauleistung an einen Bauunternehmer |
| `kein-umsatz` | Einnahme ohne Gegenleistung, z. B. Zuschuss. Zählt nur in der EÜR. |

**Steuerfreie Umsätze** brauchen für die Jahreserklärung zusätzlich `vorschrift`, den Grund der Befreiung. Davon hängt die Zeile ab. Die Voranmeldung rechnet auch ohne.

- `steuerfrei-mit-vorsteuer`: `ausfuhr`, `lohnveredelung` (Bearbeitung von Waren für die Ausfuhr), `nato`, `eu-verordnung` oder die Nummer, z. B. `§ 4 Nr. 3`. Alle Nummern: 2, 3, 4, 4b, 4c, 5, 6, 7, 8 a bis g, 10, 11
- `steuerfrei-ohne-vorsteuer`: die Nummer, z. B. `§ 4 Nr. 12` (Vermietung), `§ 4 Nr. 14` (Heilbehandlung), `§ 4 Nr. 21` (Unterricht). Alle Nummern: 8 a bis i, 9 a, 9 b, 10, 11, 11b, 12 bis 29 mit 15a, 15b, 15c und 18a
- Bei § 4 Nr. 8 a bis h, 9 a und 10 dazu `hilfsumsatz`: `true` für ein Nebengeschäft, `false`, wenn es dein eigentliches Geschäft ist

### Steuerfälle bei Ausgaben und Anlagen

| Wert | Wann |
| --- | --- |
| `inland-19`, `inland-7` | Rechnung mit deutscher Umsatzsteuer |
| `ohne-umsatzsteuer` | Rechnung ohne Umsatzsteuer, z. B. Versicherung oder Kleinunternehmer. Auch für ausländische Steuer: dann den vollen Betrag als `netto`. |
| `13b-eu-19`, `13b-eu-7` | Dienstleistung von einem Unternehmen im EU-Ausland, z. B. Software aus Irland |
| `13b-drittland-19`, `13b-drittland-7` | Dienstleistung von einem Unternehmen außerhalb der EU, z. B. aus den USA |
| `eu-erwerb-19`, `eu-erwerb-7` | Ware von einem Unternehmen im EU-Ausland |

Zusätzliche Felder:

- `vorsteuerabzug`: `false`, wenn du die Vorsteuer nicht abziehen darfst, z. B. weil die Rechnung nicht reicht.
- `zahlbetrag`: bei Fremdwährung der abgebuchte Eurobetrag. `netto` ist dann der Betrag nach dem amtlichen Monatskurs. Den veröffentlicht das Bundesfinanzministerium. Bei `korrektur` sind beide negativ.

Einfuhrumsatzsteuer für Waren von außerhalb der EU wird nicht unterstützt.

## Nur bei `ausgabe`: `kategorie`

Die Kategorie bestimmt die Zeile in der Anlage EÜR.

| Wert | Inhalt |
| --- | --- |
| `waren`, `fremdleistungen`, `personal` | Waren und Material; Leistungen von Subunternehmern; [Löhne](#löhne-buchen) |
| `miete`, `grundstueck` | Miete für Räume außerhalb der Wohnung, kein [häusliches Arbeitszimmer](#häusliches-arbeitszimmer-arbeitszimmer); sonstige Kosten für betriebliche Räume, z. B. Strom |
| `mieteBeweglich`, `reparatur` | Miete und Leasing von Geräten (nicht Autos); Reparaturen |
| `telekommunikation`, `edv`, `arbeitsmittel` | Telefon und Internet; Software-Abos und Hosting; Bürobedarf und Fachbücher |
| `reise`, `fahrtkosten` | Hotel und Nebenkosten; Bahn, Taxi, Flug, mit `fahrzeug` auch Tanken, Strom und Werkstatt |
| `kfzLeasing`, `kfzSteuernVersicherung` | nur mit `fahrzeug`: Leasing; Kfz-Steuer, Versicherung und Maut, siehe [Auto im Betrieb](#auto-im-betrieb-fahrzeuge) |
| `arbeitszimmer` | Kosten der Wohnung für ein [häusliches Arbeitszimmer](#häusliches-arbeitszimmer-arbeitszimmer), voller Betrag |
| `fortbildung`, `beratung` | Kurse; Steuerberatung, Anwalt, Buchführung |
| `beitraege` | Versicherungen, Kammer, Gebühren |
| `werbung`, `verpackungTransport`, `entsorgung` | Werbung; Porto und Versand; Abfall |
| `schuldzinsenAnlage`, `schuldzinsenUebrige` | Zinsen für gekaufte Anlagegüter; andere Zinsen |
| `geschenke` | bis 50 € je Person und Jahr. Braucht `empfaenger`. |
| `bewirtung` | Geschäftsessen. Voller Betrag, das Programm teilt 70/30. |
| `nichtAbziehbar` | z. B. Gewerbesteuer oder Bußgelder. Wird angegeben, mindert den Gewinn aber nicht. Bei GmbH und UG steht die Gewerbesteuer nicht hier, sondern in der [Abschlussdatei](abschlussdatei.md). |
| `uebrige` | alles andere |

`gemischteNutzung` teilt laufende Kosten, die betrieblich und privat sind. Siehe [unten](#betrieblich-und-privat-gemischtenutzung).

### Löhne buchen

Die Abrechnung kommt aus einem Lohnprogramm oder Lohnbüro. Gebucht wird jede Überweisung, mit `"kategorie": "personal"` und `"steuerfall": "ohne-umsatzsteuer"`:

| Zahlung | Betrag |
| --- | --- |
| an die Person | Nettolohn |
| an das Finanzamt | Lohnsteuer, Soli und Kirchensteuer laut Anmeldung. Schreib „Lohnsteuer“ in `text`. Bei GmbH und UG bricht das Programm sonst ab und fragt, welche Steuer es war |
| an Krankenkasse oder Minijob-Zentrale | der ganze Betrag: Abzug der Person und dein Anteil |
| an die Berufsgenossenschaft | Beitrag für die Beschäftigten |

Zusammen sind das Bruttolohn und dein Anteil. Buch den Bruttolohn deshalb nicht noch einmal. Beispiel: 2.600,00 € brutto, 1.800,00 € netto, 250,00 € Lohnsteuer, 1.096,00 € an die Krankenkasse. Kosten: 3.146,00 €, davon 546,00 € dein Anteil.

- **EÜR:** Es zählt der Tag der Zahlung. Wird Lohn für Dezember bis zum 10. Januar fällig und gezahlt, gehört er mit `wiederkehrend` noch in das alte Jahr (§ 11 Abs. 2 EStG). Ob das auch für Lohnsteuer und Sozialabgaben gilt, haben wir nicht amtlich belegt. Was nach dem 10. Januar gezahlt wird, zählt immer im neuen Jahr (H 11 EStH).
- **GmbH und UG:** Was am 31.12. offen ist, steht ohne Zahlungsdatum in der Datei. Deinen Anteil an den Sozialabgaben nennst du in der [Abschlussdatei](abschlussdatei.md) unter `sozialabgaben`.
- **An dich selbst** zahlst du als Einzelunternehmer oder Freiberufler keinen Lohn. Das sind Privatentnahmen.

Was vor der ersten Anstellung zu tun ist: [Lohndatei](lohndatei.md). Lohnsteuer anmelden: [Lohnsteuerdatei](lohnsteuerdatei.md).

## Nur bei `anlage`: Dinge, die du länger nutzt

| Feld | Bedeutung |
| --- | --- |
| `gruppe` | `buero` (Computer, Möbel), `andere` (Maschinen, Werkzeug), `immateriell` (gekaufte Software), `kfz` (Auto, mit `fahrzeug`) |
| `abschreibung` | `gwg`: bis 800 € netto und allein nutzbar, sofort abziehbar. `digital-1-jahr`: Computer und Software, sofort abziehbar. `linear`: über mehrere Jahre. |
| `nutzungsdauerJahre` | Pflicht bei `linear`. Bei `gwg` nur für Geräte mit `umsatzsteuer`: `ganz` ab 500 € netto. Steht in der [amtlichen AfA-Tabelle](https://www.bundesfinanzministerium.de/Content/DE/Standardartikel/Themen/Steuern/Weitere_Steuerthemen/Betriebspruefung/AfA-Tabellen/Ergaenzende-AfA-Tabellen/AfA-Tabelle_AV.pdf?__blob=publicationFile), z. B. Handy 5 Jahre (Nr. 6.13.2.2). |
| `buchwertVorjahr` | optional: Restwert zum 31.12. des Vorjahres aus deinem bisherigen Verzeichnis. Ein altes Gerät mit 1 € Erinnerungswert bekommt `"1,00"`, auch bei `digital-1-jahr`. Der Euro zählt erst als Ausgabe, wenn das Gerät weg ist. Mehr darf nach Ende der Nutzungsdauer nicht übrig sein. Bei `gwg` gibt es das Feld nicht. |
| `kaufAlsKleinunternehmer` | wie oben. Ohne Angabe rechnet das Programm mit dem Stand von heute und sagt das. Kommt die Rechnung erst in diesem Jahr, bricht die Voranmeldung für diesen Zeitraum ab. Mit `abgang` ist die Angabe Pflicht, wenn das Ergebnis davon abhängt. Betrifft sie nur die EÜR, rechnet die Voranmeldung auch ohne. Siehe [Wechsel](#kleinunternehmer-geworden-oder-nicht-mehr). |
| `gemischteNutzung` | nur bei Geräten, die du auch privat nutzt, siehe unten |
| `abgang` | nur wenn du das Gut verkauft, privat übernommen, verschrottet oder verloren hast |

`leistungsdatum` ist der Tag, an dem du das Gerät bekommen hast.

Bei Anzeichen für ein Fahrzeug, ein Gebäude oder Raten steht eine Frage bei der Buchung. Sie ändert nichts am Ergebnis. Ein Auto gehört in den Abschnitt [`fahrzeuge`](#auto-im-betrieb-fahrzeuge), die anderen Fälle sind nicht unterstützt.

### Kleinunternehmer geworden oder nicht mehr

Der Stand beim Kauf und der Stand heute zählen getrennt. Beim Kauf gilt der Tag der Lieferung oder Leistung, bei Vorauszahlung der Tag der Zahlung. Wann die Rechnung kam, ist sonst egal ([Umsatzsteuer-Anwendungserlass](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.pdf?__blob=publicationFile), Abschnitt 15.1 Abs. 5 und 6, Abschnitt 15.3 Abs. 2).

Trag bei der Firma einmal `umsatzsteuerSeit` ein. Daraus leitet das Programm den Stand für das ganze Jahr davor ab. Für noch ältere Käufe und für Gutschriften trag `kaufAlsKleinunternehmer` bei der Buchung ein. Bei Gutschriften zählt der ursprüngliche Kauf.

**Ausgaben rund um den Wechsel:**

| Fall | Voranmeldung |
| --- | --- |
| Leistung als Kleinunternehmer, Rechnung danach | keine Vorsteuer, die Umsatzsteuer gehört zu den Kosten |
| Bezahlt als Kleinunternehmer, Leistung danach | keine Vorsteuer. Kam auch die Rechnung erst nach dem Wechsel, sagt ein Hinweis, dass das nicht eindeutig geregelt ist. Über 1.000 € kommt ein Hinweis auf § 15a UStG, über 6.000 € bricht der Zeitraum der Leistung ab. Die Jahreserklärung bricht schon über 1.000 € ab. |
| Bezahlt mit normaler Besteuerung, Leistung als Kleinunternehmer, Rechnung erst nach dem nächsten Wechsel | keine Vorsteuer. Vor der Leistung fehlte die Rechnung, deshalb zählt der Tag der Leistung. |
| Bezahlt als Kleinunternehmer, Leistung mit normaler Besteuerung, Rechnung erst wieder als Kleinunternehmer | bricht ab, das ist nicht eindeutig geregelt |
| § 13b-Steuer, Leistung als Kleinunternehmer, Rechnung danach | die Steuer ist zu zahlen, Vorsteuer gibt es nicht |
| Waren aus dem EU-Ausland, geliefert oder berechnet als Kleinunternehmer | bricht ab |
| Leistung mit normaler Besteuerung, Rechnung oder Gutschrift erst als Kleinunternehmer | bricht ab. Die Vorsteuer ist noch abziehbar oder zurückzuzahlen. |

Es bricht nur der betroffene Zeitraum ab.

Die Grenzen von 1.000 € und 6.000 € gelten je Lieferung oder Leistung ([§ 44 UStDV](https://www.gesetze-im-internet.de/ustdv_1980/__44.html)). Welche Zahlungen zusammengehören, weiß das Programm nicht. Für den Hinweis zählt es deshalb alle vor dem Wechsel bezahlten Ausgaben mit demselben `leistungsdatum` zusammen. Ob es eine Lieferung ist, entscheidest du. Eine Restzahlung nach dem Wechsel zählt das Programm nicht mit, für die Grenzen gehört sie aber dazu: Bei 900 € Vorsteuer in der Anzahlung und 900 € in der Restzahlung sind es 1.800 €, auch wenn kein Hinweis kommt. Die Voranmeldung bricht nur bei mehr als 6.000 € in einer Buchung ab, die Jahreserklärung bei mehr als 1.000 €. Kommen mehrere Zahlungen für dieselbe Lieferung zusammen über 6.000 €, gehört die Berichtigung trotzdem schon in die Voranmeldung.

**Ware und Material für die Jahreserklärung:** Gekauft oder angezahlt, als du anders besteuert wurdest als jetzt, und erst dieses Jahr geliefert, verkauft oder verbraucht? Bei mehr als 1.000 € Umsatzsteuer je Gegenstand ist die Vorsteuer in diesem Jahr zu berichtigen ([§ 15a Abs. 2 UStG](https://www.gesetze-im-internet.de/ustg_1980/__15a.html), [§ 44 Abs. 1 UStDV](https://www.gesetze-im-internet.de/ustdv_1980/__44.html)). Das Programm sieht nicht, wann du etwas verbrauchst. Deshalb fragt `vorsteuerberichtigung` danach, und bei Ja bricht die Jahreserklärung ab.

**Anlagegüter:**

| Beim Kauf | Heute | Kosten | Verkauf | Entnahme |
| --- | --- | --- | --- | --- |
| Kleinunternehmer | normale Besteuerung | mit Umsatzsteuer | mit Umsatzsteuer | ohne Umsatzsteuer |
| normale Besteuerung | Kleinunternehmer | ohne Umsatzsteuer | ohne Umsatzsteuer | ohne Umsatzsteuer |

Standen beim Kauf mehr als 1.000 € Umsatzsteuer auf der Rechnung, kann nach dem Wechsel ein Teil der Vorsteuer zu berichtigen sein, meist fünf Jahre lang ([§ 15a UStG](https://www.gesetze-im-internet.de/ustg_1980/__15a.html), [§ 44 UStDV](https://www.gesetze-im-internet.de/ustdv_1980/__44.html)). Bis 6.000 € je Gut und Jahr gehört das in die Umsatzsteuererklärung, darüber schon in die Voranmeldung. Das rechnet das Programm nicht. Beim Verkauf bricht es dann ab, bei der Entnahme nur, wenn du früher Vorsteuer abgezogen hast. Sonst weist es darauf hin.

Hast du vor dem Wechsel verkauft und das Geld erst danach bekommen, zählt für die Umsatzsteuer der Tag des Verkaufs. Trag den Steuerfall von damals ein.

Kam das Geld in einem früheren Jahr als der Verkauf, fragt das Programm nach `zahlungAlsKleinunternehmer`. Lag dazwischen ein Wechsel, bricht die Voranmeldung für den Zeitraum des Verkaufs ab, in der Datei des Vorjahres die für den Zeitraum der Zahlung. Auch die Jahreserklärung bricht ab. Die EÜR rechnet. Der Grund: Der Verkauf richtet sich nach dem neuen Stand, die Zahlung wurde aber nach dem alten behandelt ([Umsatzsteuer-Anwendungserlass](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.pdf?__blob=publicationFile), Abschnitt 19.7).

## Verkauft, entnommen, kaputt: `abgang`

Die Buchung des Kaufs bleibt, wie sie ist. `abgang` kommt dazu:

```json
"abgang": {"art": "verkauf", "datum": "2026-05-31", "steuerfall": "regel-19", "netto": "900,00", "steuer": "171,00", "zahlungsdatum": "2026-06-03"}
"abgang": {"art": "entnahme", "datum": "2026-05-31", "teilwert": "1000,00", "einkaufspreis": "1000,00"}
"abgang": {"art": "verschrottung", "datum": "2026-05-31"}
"abgang": {"art": "verlust", "datum": "2026-05-31", "beiPrivaterNutzung": false}
```

| Feld | Bedeutung |
| --- | --- |
| `art` | `verkauf`, `entnahme` (gehört jetzt dir privat, auch wenn du es privat verschenkst), `verschrottung`, `verlust` (zerstört, gestohlen, verloren) |
| `datum` | Tag der Übergabe, der Entnahme oder des Verlusts |
| `steuerfall` | Verkauf: wie bei [Einnahmen](#steuerfälle-bei-einnahmen), auch mit `ustIdKunde`. Kleinunternehmer: `kleinunternehmer`. Geräte mit `umsatzsteuer`: `keine` trotz möglicher Vorsteuer: `kein-umsatz`. |
| `netto`, `steuer` oder `brutto` | Verkauf: der ganze Preis. Bei Geräten mit `umsatzsteuer`: `anteilig` nur `brutto`, das Programm teilt. |
| `zahlungsdatum` | Verkauf: Tag, an dem das Geld kam, oder `null` |
| `zahlungAlsKleinunternehmer` | Verkauf: nur wenn das Geld in einem früheren Jahr kam als der Verkauf. Warst du am Tag der Zahlung Kleinunternehmer? `true` oder `false`. |
| `rechnungsdatum` | Verkauf: nur bei `eu-lieferung` nötig, für Voranmeldung und Zusammenfassende Meldung |
| `vorschrift` | Verkauf mit `steuerfrei-mit-vorsteuer`: warum er steuerfrei ist, wie bei Einnahmen. Nur für die Jahreserklärung nötig. |
| `keineVorsteuerWeil` | Verkauf und Entnahme bei `vorsteuerabzug`: `false`, nur wenn das Programm danach fragt. `rechnung`: Die Kaufrechnung reichte nicht. `andere-gruende`: z. B. steuerfreie Umsätze. Beim Verkauf bricht es dann ab (§ 15a UStG). Warst du beim Kauf Kleinunternehmer, passt stattdessen `kaufAlsKleinunternehmer`: `true`. |
| `teilwert` | Entnahme: Was ist das Gut an diesem Tag für den Betrieb wert? Durftest du beim Kauf Vorsteuer abziehen, ohne Umsatzsteuer. |
| `einkaufspreis` | Entnahme: Was würde ein gleiches, gleich altes Gut an diesem Tag im Einkauf kosten, mit Nebenkosten wie Versand, ohne Umsatzsteuer? Nur nötig, wenn du beim Kauf Vorsteuer abziehen durftest. |
| `beiPrivaterNutzung` | Verlust: `true`, wenn es während einer privaten Nutzung passiert ist |

Was das Programm daraus macht:

- **Abschreibung** bis zum Monat des Abgangs, dieser zählt voll. Der Rest ist der Restbuchwert und eine Ausgabe (Kennzahl 135). Bei `gwg` und `digital-1-jahr` gibt es keinen.
- **Verkauf:** Der Preis ist Einnahme, wenn das Geld kommt (Kennzahl 102). Bei auch privat genutzten Geräten des Betriebs zählt er ganz.
- **Entnahme:** Der Teilwert ist Einnahme. Durftest du beim Kauf Vorsteuer abziehen, fällt Umsatzsteuer auf den heutigen Einkaufspreis an. Reichte nur die Rechnung nicht, ist das amtlich nicht geklärt. Das Programm rechnet ohne Umsatzsteuer und nennt den möglichen Betrag.
- **Verlust bei privater Nutzung:** Der Restbuchwert mindert den Gewinn nicht.
- **Privates Gerät** (`einkommensteuer`: `privat`): Preis und Restbuchwert zählen nicht, Umsatzsteuer schon.
- **Geld auf dem Privatkonto:** Buch den Betrag zusätzlich als `privatentnahme`. Bei privaten Geräten nennt `euer` den Betrag.
- **Versicherung oder Schadensersatz** ist eine eigene `einnahme` mit `kein-umsatz`.

Liegen Verkauf und Zahlung in verschiedenen Jahren, gehört das Gut mit `abgang` in beide Dateien.

**Nicht unterstützt:** Fahrräder und andere Fahrzeuge außer Autos, Gebäude, Raten, Tausch, nachträglicher Preisnachlass, Verkauf unter Wert an Angehörige und die Entnahme von Software mit Vorsteuer.

## Betrieblich und privat: `gemischteNutzung`

Trag immer den **vollen** Rechnungsbetrag ein. Das Programm teilt.

### Laufende Kosten (`ausgabe`)

```json
"gemischteNutzung": {"gegenstand": "vertrag", "betrieblichProzent": 50}
```

- `gegenstand`: `vertrag` (Handyvertrag, Internet, Software-Abo mit deutscher Umsatzsteuer) oder `geraet` (z. B. Reparatur, Versicherung).
- `betrieblichProzent`: ganze Zahl von 1 bis 99.
- Geht bei den Kategorien `telekommunikation`, `edv`, `arbeitsmittel`, `reparatur`, `mieteBeweglich`, `beitraege`, `uebrige`.
- Vorsteuer und Kosten zählen nur für den betrieblichen Teil. Liegt der private Teil unter 10 %, zählen die Kosten ganz, die Vorsteuer trotzdem nur anteilig. Unter 10 % betrieblich bricht das Programm ab: Dann ist nichts abziehbar.
- Den privaten Teil nennt nur `euer` in den Hinweisen, nicht `pruefen` oder `ustva`. Ging er vom Geschäftskonto ab, gehört er als `privatentnahme` in die Datei, je Rechnung eine, mit ihrem Zahlungstag. Dann passt auch der Kontoabgleich.

### Geräte (`anlage`)

```json
"gemischteNutzung": {"gegenstand": "geraet", "betrieblichProzent": 60, "einkommensteuer": "betrieb", "umsatzsteuer": "ganz", "verteilungJahre": 5}
```

| Feld | Bedeutung |
| --- | --- |
| `gegenstand` | `geraet` |
| `betrieblichProzent` | betrieblicher Anteil **in diesem Jahr**, 1 bis 99 |
| `einkommensteuer` | `betrieb`: Das Gerät gehört ganz zum Betrieb. Pflicht bei mehr als 50 %. `privat`: Pflicht bei weniger als 10 %. Dazwischen hast du die Wahl. |
| `umsatzsteuer` | `ganz`: volle Vorsteuer, die private Nutzung wird versteuert. `anteilig`: Vorsteuer nur für den betrieblichen Teil. `keine`: keine Vorsteuer. Pflicht bei Kleinunternehmern, bei weniger als 10 % im Jahr des Kaufs und bei Rechnungen ohne abziehbare Umsatzsteuer. |
| `verteilungJahre` | nur bei `ganz` und ab 500 € netto: Über so viele Jahre wird die private Nutzung versteuert. Es ist die Nutzungsdauer, höchstens 5, auch beim Sofortabzug als `gwg`. Ob bei `digital-1-jahr` ein Jahr gilt, ist nicht amtlich geklärt. Deshalb fragt das Programm. |
| `umsatzsteuerProzent` | nur bei `anteilig` und nur in den Jahren nach dem Kauf: der beim Kauf zugeordnete Teil |

Was das Programm daraus macht:

- **`betrieb`:** volle Abschreibung oder `gwg`. Der private Teil steht als Einnahme (Kennzahl 108) und als Entnahme in der EÜR.
- **`privat`:** Nur der betriebliche Teil der Abschreibung zählt, ohne Anlage AVEÜR, dazu eine Einlage. `gwg` geht hier nicht. Bei weniger als 10 % zieht das Programm nichts ab. Ob das richtig ist, ist amtlich nicht eindeutig.
- **`ganz`:** Der private Teil des Nettopreises kommt Monat für Monat in Kennzahl 81 der Voranmeldung. Lass das Gerät in der Datei, bis die Jahre um sind, auch wenn es längst abgeschrieben ist. Das gilt auch, wenn du es später zu weniger als 10 % betrieblich nutzt: Stell nicht auf `keine` um. Unter 500 € netto steht alles im Kaufmonat.
- **Beginn:** Bei einem Kauf bis zum 16. zählt der Kaufmonat schon mit, danach geht es im Folgemonat los ([§ 45 UStDV](https://www.gesetze-im-internet.de/ustdv_1980/__45.html)).
- **Privates Gerät vom Geschäftskonto bezahlt:** `euer` nennt den Betrag, der als `privatentnahme` in die Datei gehört, mit dem Zahlungstag des Kaufs.

`digital-1-jahr` gilt für Computer, auch für Notebooks und Tablets ab 9 Zoll. Handys nennt das [BMF-Schreiben](https://esth.bundesfinanzministerium.de/esth/2022/C-Anhaenge/Anhang-01/V/anhang-1-V.html) nicht. Für sie passt `linear`, oder `gwg` bis 800 € netto, wenn sie zum Betrieb gehören.

**Nicht unterstützt** und mit klarer Meldung abgelehnt: `fahrzeug` (für Autos gibt es [`fahrzeuge`](#auto-im-betrieb-fahrzeuge), Fahrrad und E-Bike gehen nicht), `arbeitszimmer` (dafür gibt es einen [eigenen Abschnitt](#häusliches-arbeitszimmer-arbeitszimmer)), Rechnungen mit § 13b-Steuer oder aus dem EU-Ausland, UG und GmbH, Software mit `ganz`. Das Programm sieht nur, was du einträgst: Ein Fahrrad als `geraet` erkennt es nicht, das Ergebnis wäre falsch.

## Auto im Betrieb: `fahrzeuge`

Für ein Auto, das du beruflich und privat fährst. Der Abschnitt steht neben `firma`. Beispiel: [`auto-2026.json`](../beispiel/auto-2026.json). Geht für Einzelunternehmen und freie Berufe, für UG und GmbH siehe [Firmenwagen](#firmenwagen-in-ug-und-gmbh), in der EÜR für 2025 und 2026, in der Voranmeldung auch für 2027.

**Wem gehört das Auto?** Es zählen alle Fahrten für den Betrieb, auch die Wege zwischen Wohnung und Betrieb ([BMF-Schreiben vom 18.11.2009](https://esth.bundesfinanzministerium.de/esth/2025/B-Anhaenge/Anhang-16/III/inhalt.html), Rn. 1).

| Fahrten für den Betrieb | `zuordnung` | `privatnutzung` |
| --- | --- | --- |
| mehr als 50 % | `betrieb`, Pflicht | `pauschal` (1-%-Regel) oder `fahrtenbuch` |
| 10 bis 50 % | `betrieb` oder `privat`, du wählst | `fahrtenbuch` oder `anteil`, keine 1-%-Regel |
| weniger als 10 % | `privat` | keine |

### Auto des Betriebs

```json
"fahrzeuge": [
  {"id": "auto", "text": "Elektro-Kombi", "zuordnung": "betrieb", "antrieb": "elektro", "listenpreis": "48560,00", "privatnutzung": "pauschal",
    "kilometer": {"gesamt": 16000, "privat": 4000}, "wege": {"entfernung": 15, "tage": 90}, "umsatzsteuer": "ganz", "umsatzsteuerWert": "pauschal"}
]
```

| Feld | Bedeutung |
| --- | --- |
| `id`, `text` | frei. Die `id` darf keine Buchung haben |
| `antrieb` | `verbrenner`, `elektro` oder `hybrid` (lädt an der Steckdose) |
| `hybrid` | nur bei `hybrid`: `{"co2": 45, "reichweite": 60}`, Gramm je Kilometer und elektrische Kilometer aus den Fahrzeugpapieren |
| `listenpreis` | Preis des Herstellers am Tag der ersten Zulassung, mit Sonderausstattung und Umsatzsteuer. Nicht der Kaufpreis, auch nicht bei einem gebrauchten Auto |
| `privatnutzung` | `pauschal`: 1 % vom Listenpreis je Monat. `fahrtenbuch`: nach den Kilometern aus einem Fahrtenbuch. `anteil`: nach geschätzten Kilometern, nur bis 50 % betrieblich |
| `kilometer` | dieses Jahr: `gesamt` und `privat`. Bei `fahrtenbuch` und `anteil` auch `wege`: Kilometer zwischen Wohnung und Betrieb. Sie zählen nicht zu `privat` |
| `wege` | Wege zwischen Wohnung und Betrieb: `entfernung` (volle Kilometer, einfache Strecke), `tage`, freiwillig `monate`. Ohne `monate` zählen alle, in denen es das Auto gab. Gibt es keine Wege: `null` |
| `leasing` | nur bei Leasing: `{"beginn": "2026-01-01", "ende": "2028-12-31", "sonderzahlung": null}`. Mit Sonderzahlung: `{"kosten": "5000,00", "bezahltAm": "2026-01-01"}`, ohne abziehbare Vorsteuer. Steht ein Rest davon im Abschluss einer GmbH unter `abgegrenzt`, braucht jedes Auto einen eigenen Eintrag |
| `umsatzsteuer` | `ganz`: Vorsteuer wird abgezogen, private Fahrten werden versteuert. `keine`: nie Vorsteuer, auch nicht beim Tanken. Pflicht bei Kleinunternehmern |
| `umsatzsteuerWert` | nur bei `ganz`. `pauschal`: 80 % vom Wert der 1-%-Regel. `kilometer`: privater Anteil an den Kosten mit Vorsteuer, vor Jahresende nach geschätzten Kilometern, ohne `schaetzungen`. Pflicht bei `fahrtenbuch` und `anteil` und wenn es beim Kauf keine Vorsteuer gab |

**Die Kosten** sind normale Buchungen mit `"fahrzeug": "auto"`:

| Was | Buchung |
| --- | --- |
| Kauf | `anlage` mit `"gruppe": "kfz"` und `linear`. Ein neuer Pkw hat 6 Jahre Nutzungsdauer ([AfA-Tabelle](https://www.bundesfinanzministerium.de/Content/DE/Standardartikel/Themen/Steuern/Weitere_Steuerthemen/Betriebspruefung/AfA-Tabellen/Ergaenzende-AfA-Tabellen/AfA-Tabelle_AV.pdf?__blob=publicationFile), Nr. 4.2.1) |
| Leasingraten, auch die Sonderzahlung | `ausgabe`, `kfzLeasing` |
| Kfz-Steuer, Versicherung, Maut | `ausgabe`, `kfzSteuernVersicherung` |
| Tanken, Strom, Werkstatt, Parken | `ausgabe`, `fahrtkosten` |
| Zinsen für den Autokredit | `ausgabe`, `schuldzinsenAnlage` |

Ohne `fahrzeug` zählt `fahrtkosten` als Bahn, Taxi oder Flug. Verkauf und Entnahme stehen wie bei anderen Gütern als [`abgang`](#verkauft-entnommen-kaputt-abgang) beim Kauf.

Was das Programm daraus macht:

- **1-%-Regel:** 1 % vom Listenpreis je angefangenen Monat ist Einnahme. Für Wege zum Betrieb sinken die Ausgaben um 0,03 % je Kilometer und Monat.
- **Fahrtenbuch oder Anteil:** Die echten Kosten werden nach Kilometern geteilt.
- **Entfernungspauschale:** Für die Wege zum Betrieb zählt sie in jedem Fall als Ausgabe, auch wenn der 0,03-%-Wert kleiner ist ([R 4.12 Abs. 1 Satz 2 EStR](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-4/inhalt.html)).
- **Elektroauto:** Listenpreis, Abschreibung und beim Fahrtenbuch auch Leasingraten zählen nur zu einem Viertel, über der Preisgrenze zur Hälfte. Die Grenze hängt vom Tag der Lieferung ab: 60.000 € bis Ende 2023, 70.000 € bis 30.06.2025, danach 100.000 €.
- **Hybrid:** die Hälfte, wenn er höchstens 50 g CO2 ausstößt oder weit genug elektrisch fährt: 40 km bei Kauf bis 2021, 60 km bis 2024, 80 km ab 2025. Sonst zählt bei Kauf ab 2023 alles.
- **Deckelung:** Sind 1-%-Regel und Wege zusammen höher als die echten Kosten, zählen nur die Kosten. Fehlen Kosten in der Datei, ist das Ergebnis falsch.
- **Umsatzsteuer:** Private Fahrten stehen mit 19 % in Kennzahl 81. Die Kürzung für Elektroautos gilt hier nicht. Greift die Deckelung, brechen `euer` und `ust-jahr` bei `pauschal` ab: Dann brauchst du `kilometer` und prüfst deine Voranmeldungen. Mit einer Sonderzahlung beim Leasing geht das nicht, dieser Fall ist nicht unterstützt ([Umsatzsteuer-Anwendungserlass](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.pdf?__blob=publicationFile), Abschnitt 15.23 Abs. 5).
- **Autowechsel im Monat:** Der Monat zählt nur für das Auto, das an mehr Tagen da war. Zwei Autos zur selben Zeit zählen beide.

### Privates Auto

```json
{"id": "auto", "text": "Kleinwagen", "zuordnung": "privat", "kilometer": {"gesamt": 12000, "privat": 9000}, "wege": {"entfernung": 12, "tage": 100}}
```

Betriebliche Fahrten stehen als Buchung `kilometer` in der Datei, 0,30 € je Kilometer. Die Wege zum Betrieb gehören nicht dazu, für sie rechnet das Programm die Entfernungspauschale. Sind mehr Kilometer gebucht, als nach `fahrzeuge` für den Betrieb übrig bleiben, bricht `euer` ab. `ustva` und `ust-jahr` zeigen nur einen Hinweis, denn die Umsatzsteuer ändert sich dadurch nicht. Andere Kosten des Autos zählen in der EÜR nicht.

**Vorsteuer aus Tanken und Werkstatt:** Ein Teil davon kann abziehbar sein, auch wenn das Auto privat bleibt. Nötig ist eine Rechnung mit Umsatzsteuer, bis 250 € brutto reicht der normale Kassenbon ([§ 33 UStDV](https://www.gesetze-im-internet.de/ustdv_1980/__33.html)). Kleinunternehmer ziehen nichts ab. Buch die Kosten als `ausgabe` mit `fahrtkosten`, `fahrzeug` und `privatauto`:

```json
{"id": "tanken-04", "text": "Tanken April", "art": "ausgabe", "kategorie": "fahrtkosten", "fahrzeug": "auto", "privatauto": "tanken", "steuerfall": "inland-19", "netto": "60,00", "steuer": "11,40", "rechnungsdatum": "2026-04-10", "leistungsdatum": "2026-04-10", "zahlungsdatum": "2026-04-10"}
```

| `privatauto` | Wofür | Vorsteuer |
| --- | --- | --- |
| `tanken` | Kraftstoff oder Strom an der Ladesäule für alle Fahrten | Anteil nach Kilometern |
| `tanken-betriebsfahrt` | nur, was allein auf Fahrten für den Betrieb verbraucht wird | ganz |
| `werkstatt` | Wartung, Pflege, Reparatur wegen Verschleiß | Anteil nach Kilometern |
| `teile` | gekaufte Teile, z. B. Reifen | Anteil nach Kilometern, unter 10 % nichts |
| `leasing` | laufende Raten, mit `kfzLeasing` statt `fahrtkosten` | Anteil nach Kilometern |
| `unfall-betriebsfahrt` | Reparatur nach einem Schaden auf einer Fahrt für den Betrieb | ganz |

- **Anteil:** alle Kilometer des Jahres außer den rein privaten, geteilt durch `gesamt`. Wege zum Betrieb zählen mit. Im Beispiel oben 3.000 von 12.000 km, also 2,85 € von 11,40 €. Vor Jahresende schätzt du, z. B. nach dem Vorjahr. Das ist erlaubt und kommt **nicht** unter `schaetzungen`. Trag vor der Jahreserklärung die echten Kilometer ein, sie gleicht den Unterschied aus (Abschnitt 15.2c Abs. 2 Satz 5).
- **Nachweis:** Aufzeichnungen über einen typischen Zeitraum mit Zielen und Kilometern. Ohne sie schätzt das Finanzamt.
- **Nicht beides:** `tanken` und `tanken-betriebsfahrt` im selben Jahr brechen für dasselbe Auto ab, sonst zählen Fahrten doppelt.
- **EÜR:** Die Kosten zählen dort nicht, dafür gibt es die 0,30 €. Gezahlte Vorsteuer ist sonst eine Ausgabe (H 9b EStH). Ob das auch neben den 0,30 € gilt, ist amtlich offen. Das Programm lässt sie weg und nennt den Betrag, der Gewinn ist dadurch eher zu hoch.
- **Vom Geschäftskonto bezahlt?** Buch den Betrag zusätzlich als `privatentnahme`. `konto` sucht nur diese auf dem Auszug, nicht die Kosten des Autos.
- **Parken und Maut** auf einer Fahrt für den Betrieb sind mit den 0,30 € nicht abgegolten (H 9.5 LStH, Park- und Straßenbenutzungsgebühren). Buch sie ohne `fahrzeug` als `reise`.
- **Um den Jahreswechsel:** Liegt die Leistung im anderen Jahr, lass die Buchung weg. Dann fehlt nur diese Vorsteuer.
- **Geliehenes oder kurz gemietetes Auto:** Bei einem geliehenen zählt Tanken nur mit `tanken-betriebsfahrt` und nur, wenn du es selbst für den Betrieb bezahlst. Einen Mietwagen allein für eine Geschäftsreise buchst du ohne `fahrzeug` als `reise`. Ein kurz gemietetes Auto, das du auch privat fährst, ist nicht unterstützt.

Quellen: [Umsatzsteuer-Anwendungserlass](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.pdf?__blob=publicationFile), Abschnitt 15.2c Abs. 3 und Abschnitt 15.23 Abs. 2, 4, 5 und 7, [§ 15 UStG](https://www.gesetze-im-internet.de/ustg_1980/__15.html).

**Nicht unterstützt:** Autos in einer GbR, ein privates Auto in den Betrieb einlegen, Kauf im Ausland, Elektroautos von vor 2019, degressive Abschreibung und die 75 % im ersten Jahr, Lastwagen, Motorräder und Fahrräder. Volle Monate ohne private Fahrten zieht das Programm bei der 1-%-Regel nicht ab. Die ganze Liste zeigt `pnpm steuern umfang`.

## Firmenwagen in UG und GmbH

Für ein Auto der Gesellschaft, das eine angestellte Person laut Vertrag auch privat fahren darf. Das gilt auch für dich selbst in der Geschäftsführung deiner eigenen UG oder GmbH. Beispiel: [`firmenwagen-2026.json`](../beispiel/firmenwagen-2026.json). Geht für 2025 bis 2027.

Du trägst das Auto einmal ein. `ustva` und `ust-jahr` rechnen daraus die Umsatzsteuer, `pnpm steuern firmenwagen` zeigt je Monat die Werte für das Lohnprogramm. `gmbh`, `buecher` und `offenlegung` buchen Kosten, Lohn und Umsatzsteuer daraus.

```json
"fahrzeuge": [
  {"id": "wagen", "text": "Elektro-Kombi", "zuordnung": "ueberlassen", "antrieb": "elektro", "listenpreis": "45990,00",
    "ueberlassung": {"person": "R. Milan", "gesellschafter": true, "vereinbartAm": "2026-02-20", "von": "2026-03-16", "bis": null, "ersteUeberlassung": "2026-03-16", "imLohn": true, "wege": {"entfernung": 12}, "ausschluss": {"fahrtenbuch": false}}}
]
```

`antrieb`, `hybrid`, `listenpreis` und `leasing` sind dieselben Felder wie beim [Auto des Betriebs](#auto-des-betriebs), auch die Kosten buchst du wie dort. Dazu kommt `ueberlassung`:

| Feld | Bedeutung |
| --- | --- |
| `person` | Name oder Kürzel, bei allen Autos derselben Person gleich geschrieben |
| `gesellschafter` | `true`, wenn die Person an der Gesellschaft beteiligt ist, auch über eine Holding |
| `vereinbartAm` | Tag, an dem die private Nutzung im Vertrag vereinbart wurde, spätestens an `von`. Ohne Vereinbarung `null` |
| `von`, `bis` | erster und letzter Tag, an dem die Person das Auto privat fahren darf. Läuft es weiter, ist `bis` `null` |
| `ersteUeberlassung` | Nur bei Elektroautos und Hybriden nötig: Tag, an dem die Gesellschaft dieses Auto zum ersten Mal jemandem zur privaten Nutzung überlassen hat. Auch eine andere Person oder die Zeit eines Leasings zählt. Sonst derselbe Tag wie `von` |
| `imLohn` | `true`, wenn die private Nutzung jeden Monat in der Lohnabrechnung steht und der Vertrag auch sonst eingehalten wird |
| `wege` | `entfernung` zwischen Wohnung und erster Tätigkeitsstätte: volle Kilometer, kürzeste Strecke. Gibt es keine solchen Wege oder sind sie kürzer als 1 km: `null`. Auch wer selten fährt, trägt sie ein |
| `ausschluss` | Fragen, jede mit `true` oder `false`. Bei `true` bricht das Programm ab. Alle stehen unten bei den [Ausschlussfragen](#ausschlussfragen), das Beispiel zeigt nur eine |

**Keine Vereinbarung?** Dann bricht das Programm ab. Fahren Gesellschafter das Auto ohne klare Vereinbarung privat, oder steht es nicht in der Lohnabrechnung, ist das in der Regel eine verdeckte Gewinnausschüttung ([BMF-Schreiben vom 03.04.2012](https://lsth.bundesfinanzministerium.de/lsth/2026/B-Anhaenge/Anhang-24/IV/IV-3/inhalt.html)). Datier nie einen Vertrag zurück.

Was das Programm daraus macht:

- **Lohn:** 1 % vom Listenpreis je Monat, dazu 0,03 % je Kilometer zur Arbeit. Jeder angefangene Monat zählt ganz, auch bei Beginn am 16. Bei Elektroautos zählt ein Viertel oder die Hälfte des Listenpreises ([R 8.1 Abs. 9 LStR](https://lsth.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/4-Ueberschuss-d-Einnahmen-ueber-die-Werbungsk-8-9a/Paragraf-8/inhalt.html), [BMF-Schreiben vom 03.03.2022](https://lsth.bundesfinanzministerium.de/lsth/2026/B-Anhaenge/Anhang-24/IV/IV-1/inhalt.html)).
- **Umsatzsteuer:** Die Überlassung ist ein Umsatz gegen Arbeit. Es zählen dieselben Prozentsätze, aber immer vom vollen Listenpreis. Die 19 % sind in diesem Wert schon enthalten. Der Umsatz steht am Monatsende in Kennzahl 81, auch wenn es beim Kauf keine Vorsteuer gab. Die Vorsteuer aus Kauf und Kosten zählt ganz ([Umsatzsteuer-Anwendungserlass](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.pdf?__blob=publicationFile), Abschnitt 15.23 Abs. 8 bis 11).
- **Autowechsel im Monat:** Der Monat zählt nur für das Auto, das die Person an mehr Tagen hatte. Bei gleich vielen Tagen bricht das Programm ab.
- **Erst geleast, dann gekauft:** Trag `leasing` und den Kauf als `anlage` beim selben Fahrzeug ein. Der Kauf muss am letzten Tag des Leasings oder am Tag danach sein. Lass `leasing` auch in den Jahren danach stehen.
- **Kürzung bei Elektroautos:** Es zählt der Tag der ersten Überlassung ([BMF-Schreiben vom 05.11.2021](https://lsth.bundesfinanzministerium.de/lsth/2026/B-Anhaenge/Anhang-24/IV/IV-6/inhalt.html), Rn. 22). Die Grenze von 100.000 € gilt nur, wenn auch der Kauf oder der Beginn des Leasings nach dem 30.06.2025 liegt, die von 70.000 € nur nach dem 31.12.2023. Ergeben Beginn des Leasings und späterer Kauf etwas anderes, bricht das Programm ab.

**Im Jahresabschluss** ([`firmenwagen-abschluss-2026.json`](../beispiel/firmenwagen-abschluss-2026.json)):

| Was | Wo es steht |
| --- | --- |
| Gekauftes Auto | Konto 1025, Abschreibung wie bei anderen Anlagen |
| Leasingraten | Konto 6396, sie zählen für die Gewerbesteuer bei Zinsen und Mieten mit |
| Tanken, Strom, Werkstatt, Steuer, Versicherung | Konto 6397. Bei Fahrtkosten nur, wenn `fahrzeug` dabeisteht |
| Wert der privaten Nutzung | Konto 6005 als Lohn, derselbe Betrag wie in `firmenwagen`. Dafür Konto 2410 (Umsatzsteuer) und Konto 4105 (Ertrag, der Rest) |

- Den Gewinn mindern die echten Kosten und die Umsatzsteuer auf die private Nutzung. Lohn und Ertrag heben sich sonst auf.
- **Buch den Wert der privaten Nutzung nicht selbst**, auch nicht unter `personal`. Dort steht nur, was wirklich überwiesen wurde.
- **Sonderzahlung beim Leasing:** eine eigene Buchung, dazu der Eintrag unter `abgrenzungen` in der Abschlussdatei mit `beginn` und `ende` des Leasings. In den Jahren danach steht der Rest unter `vorjahr.abgegrenzt`. Das geht auch, wenn das Leasing erst im Jahr nach der Zahlung beginnt. Ist sie dagegen erst in einem späteren Jahr bezahlt als dem, in dem das Leasing begann, bricht der Abschluss ab.
- **Versicherung und Kfz-Steuer über den 31.12. hinaus** gehören auch unter `abgrenzungen`.
- Im Jahr der Gründung darf die Überlassung erst beginnen, wenn die Gesellschaft eingetragen oder schon nach außen tätig ist.

**Nicht gerechnet:** Kostendeckelung (sind die echten Kosten kleiner, ist der Lohn hier zu hoch), Pauschalsteuer von 15 %, Lohnsteuer und Beiträge. Alles andere, was nicht geht, zeigt `pnpm steuern umfang --thema firmenwagen`.

## Häusliches Arbeitszimmer: `arbeitszimmer`

Für einen eigenen Raum in deiner Wohnung, der fast nur der Arbeit dient und der Mittelpunkt deiner **gesamten** Arbeit ist, auch neben einer Anstellung. Der Abschnitt steht neben `firma`. Beispiel: [`arbeitszimmer-2026.json`](../beispiel/arbeitszimmer-2026.json). Geht für Einzelunternehmen und freie Berufe, in der EÜR für 2025 und 2026, die Vorsteuer auch für 2027.

| Dein Fall | Weg |
| --- | --- |
| Platz in einem anderen Raum, oder die Arbeit spielt sich im Kern woanders ab | Tagespauschale: Buchung `homeoffice`, 6 € am Tag, höchstens 1.260 € |
| eigenes Zimmer, Mittelpunkt der ganzen Arbeit | du wählst: `"abzug": "jahrespauschale"` (1.260 €, ohne Belege) oder `"abzug": "kosten"`. Statt beidem geht auch die Tagespauschale, dann ohne diesen Abschnitt |

**Welche Tage zählen für die Tagespauschale?** Tage, an denen du mehr als die Hälfte der Arbeitszeit zu Hause gearbeitet und deine Räume außerhalb der Wohnung nicht aufgesucht hast. Hast du für die Arbeit dauerhaft keinen anderen Platz, z. B. als freier Musiker, zählt jeder Tag, an dem du auch zu Hause gearbeitet hast (BMF-Schreiben, Rn. 27, 31 und 36).

```json
"arbeitszimmer": {
  "abzug": "kosten",
  "raeume": [{"id": "zimmer", "text": "Arbeitszimmer", "von": "2026-04-01", "bis": null, "wohnen": "miete", "flaeche": "16,00", "wohnflaeche": "80,00", "allein": true}],
  "auchAndereTaetigkeit": false,
  "ausschluss": {"auchPrivat": false}
}
```

| Feld | Bedeutung |
| --- | --- |
| `abzug` | gilt für das ganze Jahr und alle Räume |
| `raeume` | einer, nach einem Umzug zwei. Zwei Räume zugleich gehen nicht |
| `von`, `bis` | Zeit, in der das Zimmer der Mittelpunkt war, nicht die Zeit der Miete. `von` darf in einem früheren Jahr liegen. `bis` ist `null`, wenn es so weitergeht |
| `wohnen` | `miete` oder `eigentum` |
| `flaeche`, `wohnflaeche` | Zimmer und ganze Wohnung mit dem Zimmer, in m² nach Mietvertrag oder Grundriss. Nötig bei `kosten`, bei `eigentum` die `flaeche` immer |
| `allein` | `true`, wenn nur du im Mietvertrag stehst oder die Wohnung und der Kredit nur deine sind. Nötig für Miete, Zinsen, Hauskosten und Reparaturen |
| `mitmieter` | nur bei `miete` und `"allein": false`: `ehepartner` (auch eingetragene Lebenspartnerschaft) oder `partner` (unverheiratet), wenn der Vertrag nur auf euch zwei läuft, sonst `andere` |
| `mieteZurHaelfte` | nur bei `partner`: `true`, wenn du mindestens die Hälfte der Miete trägst, selbst oder über ein gemeinsames Konto |
| `auchAndereTaetigkeit` | Du arbeitest dort auch für etwas anderes, z. B. eine Anstellung. Das Programm zieht dann alles hier ab, bei der anderen Tätigkeit nichts |
| `vorjahrMitKosten` | freiwillig: `true`, wenn du auch im Vorjahr die tatsächlichen Kosten abgezogen hast. Nur dann zählt z. B. die Nachzahlung für das Vorjahr |
| `ausschluss` | Fragen, jede mit `true` oder `false`. Bei `true` bricht das Programm ab. Alle stehen unten bei den [Ausschlussfragen](#ausschlussfragen), das Beispiel zeigt nur eine |

**Nur bei `eigentum`:**

| Feld | Bedeutung |
| --- | --- |
| `nieBetriebsvermoegen` | `true`, wenn das Zimmer nie im Anlageverzeichnis stand |
| `wert` | nur über 30 m²: Wert des Zimmers mit Anteil am Grundstück. Bis 40.000 € darf es privat bleiben ([§ 8 EStDV](https://www.gesetze-im-internet.de/estdv_1955/__8.html)), darüber bricht das Programm ab |
| `gebaeude` | nur 2025 mit `kosten`: `{"kosten": "240000,00", "fertigstellungsjahr": 1995, "uebergang": "2015-05-01"}`, Kaufpreis ohne Boden. Daraus kommt die Abschreibung |

**Die Kosten** buchst du mit dem vollen Betrag, das Programm teilt:

```json
{"id": "a1", "art": "ausgabe", "text": "Miete April", "kategorie": "arbeitszimmer", "arbeitszimmer": {"raum": "zimmer", "kosten": "miete", "zeitraum": {"von": "2026-04-01", "bis": "2026-04-30"}}, "steuerfall": "ohne-umsatzsteuer", "netto": "900,00", "rechnungsdatum": "2026-04-01", "leistungsdatum": "2026-04-30", "zahlungsdatum": "2026-04-01"}
```

| `kosten` | Was | Geteilt |
| --- | --- | --- |
| `miete` | Miete, auch mit Nebenkosten | Fläche und Tage |
| `energie`, `reinigung` | Strom, Heizung, Wasser; Putzen | Fläche und Tage |
| `hauskosten`, `reparatur` | Grundsteuer, Versicherung, Müll; Reparatur am ganzen Haus | Fläche und Tage |
| `zinsen` | nur Eigentum: Zinsen für Kauf oder Bau, nicht die Tilgung | Fläche und Tage |
| `renovierung` | nur für dieses Zimmer, z. B. Maler | gar nicht, ohne `zeitraum` |
| `ausstattung` | Tapete, Teppich, Lampe, Vorhang, bis 800 € netto | gar nicht, ohne `zeitraum` |

- **Schreibtisch, Stuhl, Regal, Computer** sind Arbeitsmittel. Sie gehören als `anlage` in die Datei und zählen auch neben einer Pauschale. Telefon und Internet bleiben bei `telekommunikation`.
- **Nur ein Teil des Jahres:** Die Jahrespauschale sinkt um 105 € für jeden vollen Monat ohne Mittelpunkt. Für diese Monate geht die Tagespauschale, mit `zeitraum`.
- **Eigenes Haus ab 2026:** Bleibt das Zimmer privat, zählen nur noch `energie` und `reinigung`. Zinsen, Grundsteuer, Reparaturen und Abschreibung nicht mehr (§ 8 Satz 2 EStDV). Ob die Jahrespauschale dann noch geht, ist offen. Das Programm zieht sie ab und weist darauf hin. Sicher ist die Tagespauschale, ab 210 Tagen ist sie gleich hoch.
- **Umsatzsteuer:** Die Vorsteuer hängt nicht am Weg in der Einkommensteuer. Auch neben der Jahrespauschale rechnen `ustva` und `ust-jahr` sie aus den Buchungen, nach Fläche und Tagen. Die Miete einer Wohnung hat meist keine. Im eigenen Haus geht das neben der Jahrespauschale auch für Reparaturen, obwohl sie ab 2026 den Gewinn nicht mindern.
- **Ausgezogen, Abrechnung kommt später:** Lass den Raum mit seinem `bis` stehen und buch die Nachzahlung mit `"abzug": "kosten"` und `vorjahrMitKosten`.
- **Mietwohnung zu zweit:** Nutzt du das Zimmer allein, zählt sein Teil der Miete ganz, höchstens aber die halbe Miete. Buch die volle Miete, auch wenn ihr sie teilt. Bei unverheirateten Paaren ist das nicht höchstrichterlich entschieden, das Programm weist darauf hin.
- **Wohngemeinschaft oder Haus, das dir nicht allein gehört:** nur `energie` und `reinigung` oder die Jahrespauschale. Die gilt je Person.

Die Regeln stehen in [§ 4 Abs. 5 Satz 1 Nr. 6b und 6c EStG](https://www.gesetze-im-internet.de/estg/__4.html) und im [BMF-Schreiben vom 15.08.2023](https://lsth.bundesfinanzministerium.de/lsth/2025/B-Anhaenge/Anhang-19/I/inhalt.html).

## Weitere Arten

| `art` | Felder |
| --- | --- |
| `umsatzsteuer` | Zahlung an das Finanzamt oder zurück: `richtung` (`gezahlt`, `erstattet`), `betrag`, `zahlungsdatum`, `fuer` (`2026-03`, `2026-Q1`, `2026-jahr`, `2026-sondervorauszahlung`), `lastschrift` (`true` bei Einzug durch das Finanzamt). `davonVermietung` nur neben einer [Ferienwohnung](#betrieb-und-ferienwohnung-bereich) |
| `privatentnahme`, `privateinlage` | `betrag`, `zahlungsdatum` |
| `homeoffice` | `tage`: Zahl der Tage im Jahr. `zeitraum` (`von`, `bis`): nur neben einem [Arbeitszimmer](#häusliches-arbeitszimmer-arbeitszimmer) nötig |
| `kilometer` | `kilometer`: betriebliche Fahrten mit dem privaten Auto im Jahr, ohne Wege zwischen Wohnung und Betrieb |

Einkommensteuer, Krankenkasse und andere private Zahlungen vom Geschäftskonto sind `privatentnahme`.

## Ferienwohnung: `vermieter` und `uebernachtung`

Wer eine Ferienwohnung privat vermietet, hat keine EÜR. Den Überschuss rechnet `anlage-v` aus der [Vermietungsdatei](vermietungsdatei.md#ferienwohnung). Die Buchungsdatei mit `"rechtsform": "vermieter"` ist nur für die Umsatzsteuer: `ustva`, `ust-jahr`, `fristen` und `abgabe`. Gehört die Wohnung euch gemeinsam und vermietet ihr sie zusammen, ist die Gemeinschaft der Unternehmer und hat eine eigene Datei. Beispiele: [`ferienwohnung-buchungen-2025.json`](../beispiel/ferienwohnung-buchungen-2025.json) für Kleinunternehmer, [`ferienwohnung-buchungen-2026.json`](../beispiel/ferienwohnung-buchungen-2026.json) mit normaler Umsatzsteuer.

**Normale Umsatzsteuer:** Die Übernachtung hat 7 %, Extras haben 19 %, auch wenn der Gast dafür nichts extra zahlt (§ 12 Abs. 2 Nr. 11 UStG). `"art": "uebernachtung"` teilt den Preis auf. Zusätzlich zu `text`, `rechnungsdatum`, `leistungsdatum` (letzter Tag des Aufenthalts) und `zahlungsdatum`:

| Feld | Bedeutung |
| --- | --- |
| `brutto` | dein Preis für den Aufenthalt, bevor das Portal deine Gebühr abzieht. Eine Gebühr, die der Gast zusätzlich an das Portal zahlt, gehört nicht dazu |
| `enthalten` | Extras im Preis: `internet`, `parkplatz` (nur ein Stellplatz für Gäste. Parkplätze, die allen frei und kostenlos offenstehen, lässt du weg), `sauna`, `fitness`, `waesche` (Kleidung der Gäste waschen), `transport`, `sportgeraete`, `andere`. Keine: `[]`. Strom, Bettwäsche, Handtücher und Endreinigung gehören zur Übernachtung |
| `anteilExtras` | nur mit Extras: `"pauschale"` oder ein Betrag mit Umsatzsteuer, den du geschätzt hast. Die Pauschale ist 20 % des Preises, ab Aufenthalten 2026 15 % (UStAE Abschnitt 12.16 Abs. 12). Sie gilt nicht für `sportgeraete` und `andere` |

Zahlt der Gast ein Extra eigens, ist das eine `einnahme` mit `regel-19`. Behältst du Geld nach einer Stornierung, ist das meist Schadenersatz ohne Umsatzsteuer (Abschnitt 12.16 Abs. 6): `kein-umsatz`. In der Vermietungsdatei ist es trotzdem eine Einnahme. Kleinunternehmer nehmen für alles `einnahme` mit `kleinunternehmer`.

**Gebühr des Portals:** Sitzt das Portal im EU-Ausland und steht auf der Rechnung keine deutsche Umsatzsteuer, nimm `13b-eu-19`, sonst im Ausland `13b-drittland-19`. Bei normaler Umsatzsteuer hebt sich das auf. Kleinunternehmer zahlen die 19 % und geben dafür eine Voranmeldung ab.

**Noch eine fest vermietete Wohnung?** Bei normaler Umsatzsteuer kommt ihre Miete als `einnahme` mit `steuerfrei-ohne-vorsteuer` in dieselbe Datei, und `weitereTaetigkeit` bleibt `false`. Aus Kosten dafür gibt es keine Vorsteuer. Bei Kleinunternehmern geht das nicht.

### Betrieb und Ferienwohnung: `bereich`

Hast du allein einen Betrieb und vermietest allein eine Ferienwohnung, ist das für die Umsatzsteuer ein Unternehmen ([§ 2 Abs. 1 UStG](https://www.gesetze-im-internet.de/ustg_1980/__2.html), UStAE Abschnitt 2.7 Abs. 1). Es gibt eine Voranmeldung, eine Jahreserklärung und eine Grenze für Kleinunternehmer. Nimm die Buchungsdatei des Betriebs (`einzelunternehmen` oder `freiberufler`) und trag bei jeder Buchung der Wohnung `"bereich": "vermietung"` ein. Beispiel: [`betrieb-ferienwohnung-2026.json`](../beispiel/betrieb-ferienwohnung-2026.json). Für ein [einzelnes Zimmer](vermietungsdatei.md#zimmer-in-der-eigenen-wohnung) an Gäste gilt dasselbe, ebenso für eine fest vermietete Wohnung: Ihre Miete ist eine `einnahme` mit `steuerfrei-ohne-vorsteuer`, und aus Kosten dafür gibt es keine Vorsteuer.

- **Erlaubt** bei `einnahme`, `uebernachtung`, `ausgabe` und `anlage`. Ohne das Feld gehört die Buchung zum Betrieb. Damit keine fehlt, nennen `euer` und `ustva` die Buchungen der Vermietung und ihre Summen. Vergleich sie mit der Vermietungsdatei.
- **`ustva`, `ust-jahr`, `zm` und `fristen`** rechnen alles zusammen. `gesamtumsatzVorjahr` meint auch beides.
- **`euer`, `gewerbesteuer`, `est`, `vorauszahlungen` und `datev`** nehmen daraus nur den Betrieb. Den Überschuss der Wohnung rechnet `anlage-v` aus der [Vermietungsdatei](vermietungsdatei.md#ferienwohnung).
- **`davonVermietung`** ist bei jeder Zahlung `umsatzsteuer` Pflicht: der Teil, der zur Wohnung gehört. `ustva` und `ust-jahr` nennen ihn. Ginge das Geld für die Wohnung andersherum, hat er ein Minus. In der EÜR zählt nur der Rest, der Teil der Wohnung gehört in die Vermietungsdatei. Bei `sondervorauszahlung` trägst du `"0,00"` ein, sie bleibt samt ihrem Abzug beim Betrieb. Steht in diesem Jahr keine Buchung der Wohnung mehr in der Datei, fragt das Programm nicht danach. Betrifft eine Zahlung noch das Vorjahr mit Wohnung, trag das Feld trotzdem ein.
- **Kontoabgleich, `belege`, `ordner` und `export`** nehmen alle Buchungen. Lief etwas für die Wohnung über dein privates Konto, bestätige es in den [Kontoangaben](kontoabgleich.md) als `anderes-konto`.
- **Eine Rechnung für beides** sind zwei Buchungen mit demselben `beleg`.
- **Nicht möglich** in der Vermietung: `gemischteNutzung`, `fahrzeug`, `privatauto` und `arbeitszimmer`. `aufgabe` bricht mit einer solchen Datei ab.
- **Gehört die Wohnung mehreren**, auch als Ehepaar, und vermietet ihr sie zusammen? Dann ist die Gemeinschaft ein anderer Unternehmer mit eigener Datei und `vermieter`.

**Noch offen:** Wie sich eine gemeinsame Zahlung auf EÜR und Anlage V verteilt, regelt keine amtliche Quelle, die wir gefunden haben. Das Programm rechnet den Teil der Wohnung aus ihren eigenen Umsätzen und ihrer Vorsteuer.

### Offene Fragen zur Ferienwohnung

**Internet:** Ob kostenloses Internet immer eine eigene Leistung zu 19 % ist, hat der BFH am 21.05.2026 (V R 11/26) nicht entschieden. Es kann darauf ankommen, ob es nur Gästen offensteht. Das Programm folgt dem Anwendungserlass.

**Parkplatz:** Im selben Urteil sagt der BFH, dass Parkplätze, die auch allen anderen frei und kostenlos offenstehen, keine bezahlte Leistung sind (Leitsatz 1). Der Anwendungserlass nennt noch ein älteres Urteil (Abschnitt 12.16 Abs. 8).

## Später

Das Format ist für die einfache Buchführung gedacht. Für den Jahresabschluss einer GmbH oder UG kommt die [Abschlussdatei](abschlussdatei.md) dazu. Für kleine Holdings mit doppelter Buchführung und Bilanz gibt es ein eigenes: [`holdingdatei.md`](holdingdatei.md). Die Umsatzsteuer-Voranmeldung nimmt schon heute Vorgänge aus jeder Quelle an (`ausVorgaengen` im Rechenkern).

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

Unter `trifftZu`, für die Umsatzsteuer-Jahreserklärung:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `einfuhr` | Hast du beim Zoll Umsatzsteuer für Waren aus Ländern außerhalb der EU bezahlt (Einfuhrumsatzsteuer) und willst du sie als Vorsteuer zurückholen? |
| `vorsteuerberichtigung` | Trifft einer von zwei Fällen zu? Erstens: Nutzt du etwas, das du in den letzten fünf Jahren gekauft hast (Gebäude: zehn Jahre), jetzt für andere Umsätze als damals? Beispiel: Mit der Kamera hast du erst Fotos mit Umsatzsteuer verkauft, jetzt gibst du damit steuerfreien Unterricht (§ 15a UStG). Verkäufe und Entnahmen mit „abgang“ zählen hier nicht, die prüft das Programm selbst. Zweitens: Hast du in diesem Jahr Ware, Material oder Leistungen bekommen, verkauft oder verbraucht, die du gekauft oder angezahlt hast, als du anders besteuert wurdest als jetzt, also als Kleinunternehmer statt normal oder umgekehrt? Dann kann Vorsteuer zurückzuzahlen oder nachträglich abziehbar sein (§ 15a UStG). An-, Teil- und Restzahlungen für dieselbe Lieferung zählen zusammen. Geräte und andere Anlagegüter mit „art“: „anlage“ zählen hier nicht, die prüft das Programm selbst |
| `entnahmen` | Hast du Waren oder Leistungen deiner Firma privat verbraucht, verschenkt oder beim Aufhören behalten, oder ein Firmenfahrzeug privat gefahren? Antworte mit Nein, wenn es nur um diese Fälle geht: Geräte und Verträge, bei denen „gemischteNutzung“ eingetragen ist. Geräte und andere Anlagegüter, bei denen „abgang“ eingetragen ist. Autos, die unter „fahrzeuge“ stehen. Kleine Geschenke für Kunden, Warenmuster und alles, wofür du beim Kauf keine Vorsteuer abziehen durftest |
| `wechsel` | Hat sich in diesem Jahr geändert, wie du Umsatzsteuer zahlst? Das sind zwei Fälle: Du bist Kleinunternehmer geworden oder bist es nicht mehr. Oder du zahlst die Steuer jetzt erst, wenn der Kunde bezahlt hat (Ist), und vorher schon mit der Leistung (Soll), oder umgekehrt. War der Wechsel genau am 1. Januar, antworte nur mit Ja, wenn du freiwillig kein Kleinunternehmer mehr bist oder am 1. Januar noch Rechnungen oder Anzahlungen von vorher offen waren |
| `geschaeftsveraeusserung` | Hast du einen ganzen Betrieb oder einen selbständigen Teil davon gekauft, verkauft, geschenkt bekommen oder abgegeben? |
| `steuerausweis` | Stand auf einer deiner eigenen Rechnungen zu viel Umsatzsteuer, oder Umsatzsteuer, obwohl keine hingehört (§ 14c UStG)? |
| `sonderregelungen` | Trifft mindestens eins davon zu? Du hast an Privatleute in anderen EU-Ländern verkauft und die Umsatzsteuer dort bezahlt, z. B. über das OSS-Verfahren. Du hast Solaranlagen mit 0 % Umsatzsteuer verkauft. Du handelst mit Gebrauchtem und versteuerst nur den Gewinn (Differenzbesteuerung). Du verkaufst eigene Reisen. Du hast einen Hof mit Pauschalsteuer (§ 24 UStG). Du hast ein neues Fahrzeug aus einem anderen EU-Land gekauft oder dorthin verkauft. Ware ging über drei Firmen in drei EU-Ländern direkt an die letzte (Dreiecksgeschäft). Du hast Waren in einem Umsatzsteuerlager. Du berechnest freiwillig Umsatzsteuer auf etwas, das sonst steuerfrei ist, z. B. Vermietung (§ 9 UStG). Deine Firma sitzt im Ausland. Du hast ein Grundstück gekauft und musst die Umsatzsteuer dafür selbst an das Finanzamt zahlen |

Je Firmenwagen unter `ueberlassung`, im Abschnitt `ausschluss`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `ohneBeschluss` | Die Person ist in der Geschäftsführung, und die Gesellschafter haben der privaten Nutzung nicht zugestimmt, oder erst nachdem sie begonnen hat. |
| `nahestehend` | Die Person ist selbst nicht beteiligt, aber mit einem Gesellschafter verheiratet, verwandt, verschwägert oder steht ihm sonst nahe, oder sie lebt mit ihm zusammen. |
| `fahrtenbuch` | Die private Nutzung soll mit einem Fahrtenbuch und den echten Kosten gerechnet werden. |
| `zuzahlung` | Die Person zahlt etwas für das Auto: ein Entgelt an die Firma, einen Teil des Kaufpreises oder der Raten, oder Tanken, Strom und andere Kosten ohne Erstattung. |
| `festerWert` | Im Vertrag steht ein fester Geldwert für die private Nutzung, oder die Person verzichtet dafür auf einen Teil ihres Gehalts. |
| `mehrerePersonen` | Im Jahr der Datei darf auch eine andere Person das Auto privat fahren, zugleich oder nacheinander, oder es gehört zu einem Pool. |
| `weitererFirmenwagen` | Die Person darf zur selben Zeit noch ein anderes Auto der Firma privat fahren. |
| `nurGelegentlich` | Das Auto wird nur für einzelne Anlässe überlassen, an höchstens fünf Tagen im Monat. |
| `monateOhneAuto` | Zwischen Beginn und Ende der Überlassung gibt es einen vollen Kalendermonat, in dem die Person das Auto nicht privat fahren durfte. |
| `einzelneFahrten` | Die Wege zur Arbeit sollen nach einzelnen Tagen gerechnet werden (0,002 % je Fahrt) statt mit 0,03 % je Monat, oder die Entfernung hat sich in diesem Jahr geändert. |
| `doppelterHaushalt` | Die Person hat wegen der Arbeit eine zweite Wohnung und fährt mit dem Auto nach Hause (doppelte Haushaltsführung). |
| `fahrer` | Die Firma stellt auch einen Fahrer. |
| `ausland` | Die Person wohnt oder arbeitet im Ausland. |
| `minijob` | Die Person ist in einem Minijob angestellt. |

Unter `arbeitszimmer`, im Abschnitt `ausschluss`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `auchPrivat` | Nutzt du den Raum auch privat, zu 10 % oder mehr, oder ist es nur ein Platz in einem anderen Raum? Beispiele: Schreibtisch im Schlafzimmer, Arbeitsecke im Wohnzimmer, Raum mit Gästebett, Flur. Das ist kein Arbeitszimmer. Dafür gibt es nur die Tagespauschale (Art „homeoffice“) |
| `mittelpunktWoanders` | Machst du das, was deine Arbeit im Kern ausmacht, in der eingetragenen Zeit vor allem woanders, z. B. beim Kunden oder im Außendienst? Es zählt deine ganze Arbeit, auch eine Anstellung. Dann ist das Zimmer nicht der Mittelpunkt, und es gibt nur die Tagespauschale |
| `keinBuero` | Ist es Praxis mit Publikumsverkehr, Laden, Werkstatt, Studio oder Lager, oder liegt es nicht in deiner Wohnung oder deinem Haus? Für solche Räume gelten die Grenzen des Arbeitszimmers nicht. Gemietete Räume außerhalb der Wohnung gehören in die Kategorie „miete“ |
| `zweitwohnung` | Liegt das Zimmer in einer zweiten Wohnung am Arbeitsort, deren Kosten du schon als doppelte Haushaltsführung abziehst? |
| `ersatz` | Bekommst du für das Zimmer Geld, z. B. Miete oder einen Zuschuss von Auftraggeber, Arbeitgeber oder eigener GmbH, oder hast du es untervermietet? |

Dazu unter `arbeitszimmer` bei `kosten`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `weitereNutzer` | Arbeitet noch jemand in dem Zimmer, z. B. dein Partner? Dann zählt nur dein Anteil an Nutzung und Kosten. Die Jahrespauschale kann dagegen jede Person für sich abziehen, die dort ihren Mittelpunkt hat |
| `nebenraum` | Liegt das Zimmer im Keller oder unter dem Dach außerhalb der Wohnfläche, oder sind es mehrere Räume zugleich? Dann passt die Teilung nach Wohnfläche nicht |

<!-- fragen:ende -->
