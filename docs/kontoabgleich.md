# Kontoauszug mit den Buchungen abgleichen

`konto` vergleicht deinen Kontoauszug mit der [Buchungsdatei](buchungsdatei.md) und zeigt, was fehlt, doppelt ist oder abweicht. Es verändert keine Datei und öffnet keine Verbindung ins Netz. Welcher Beleg dazugehört, zeigt [`belege`](belegablage.md).

```sh
pnpm steuern konto packages/cli/beispiel/konto/buchungen-2026.json --auszug packages/cli/beispiel/konto/auszug-2026-03.xml
```

Mehrere Auszüge gehen zusammen: `--auszug` für jede Datei wiederholen. Mit `--json` kommt dasselbe Ergebnis für Programme.

## 1. Auszug herunterladen

- **CAMT.053** ist am besten. So heißt der elektronische Kontoauszug der deutschen Banken. Er enthält Anfangs- und Endstand. Das Programm liest die Versionen 02 und 08. Kommt eine ZIP-Datei, entpacke sie zuerst.
- **CSV** geht auch, du musst die Spalten einmal beschreiben (siehe unten).
- **Excel** (`.xlsx`) geht genauso, wenn die Bank die Datei so anbietet, siehe [Excel beschreiben](#excel-beschreiben).
- **Nur ein PDF,** z. B. von der Kreditkarte? Lass es in eine [Auszugsdatei](auszugsdatei.md) übertragen. Das Programm prüft, ob sie aufgeht.
- **Qonto oder Stripe?** `pnpm abruf` holt Umsätze und Belege auf deinen Befehl, siehe [Abruf](abruf.md).
- **MT940** geht, wenn es nichts Neueres gibt. Das ist das alte Format der Banken, die Datei endet oft auf `.sta`. Seit November 2025 ist CAMT.053 der Standard. MT942 mit den Umsätzen des Tages geht nicht. Mit echten Dateien einer Bank haben wir MT940 noch nicht ausprobiert, die Kontostände prüft das Programm aber bei jedem Auszug. Fehlt eine Nummer zwischen zwei Auszügen, kommt ein Hinweis.

Leg die Dateien in deinen Ordner außerhalb dieses Projekts und ändere sie nicht. Unterlagen, die für die Steuer wichtig sind, musst du aufbewahren ([§ 147 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)).

## 2. Was geprüft wird

**Zuerst der Auszug selbst.** Das Programm bricht ab, wenn

- Anfangsstand plus Umsätze nicht den Endstand ergibt,
- der nächste Auszug nicht mit dem letzten Endstand beginnt,
- sich Auszüge überschneiden, ohne dass klar ist, was doppelt ist,
- Währung, Datum, Vorzeichen, Zeichensatz oder eine Spalte unbekannt sind.

Derselbe Auszug zweimal zählt einmal. Zwei gleiche Umsätze **in** einem Auszug zählen beide: Das können zwei echte Zahlungen sein. Ohne Anfangs- und Endstand sagt das Ergebnis, dass die Vollständigkeit nicht geprüft ist.

**Dann die Zuordnung.** Jeder Umsatz landet in genau einer Liste:

| Liste | Bedeutung |
| --- | --- |
| Vorschläge zum Bestätigen | Der Betrag passt genau, dazu eine gleiche Nummer im Text, der Tag oder die Summe mehrerer Buchungen. Mehr als 5 Tage Abstand gibt es nur bei Teilzahlungen mit derselben Nummer. Der Grund steht dabei. |
| Ohne Buchung | Von dir als privat oder Umbuchung erklärt, oder als Umbuchung vorgeschlagen |
| Fehlt in den Buchungen | Umsatz ohne Buchung |
| Fehlt auf dem Konto | Buchung ohne Umsatz, obwohl der Auszug den Tag abdeckt |
| Betrag weicht ab | Gehört wohl zusammen, z. B. Gebühr, Skonto oder Teilzahlung |
| Nicht eindeutig | Es gibt mehrere Möglichkeiten, der Umsatz nennt eine andere Rechnung, der Tag liegt zu weit weg, oder bei einer Umbuchung fehlt der Gegenumsatz. Bleibt offen. |
| Umsätze aus einem anderen Jahr | Kein Teil dieser Buchungsdatei, also nicht geprüft. Gleiche sie mit der Datei des anderen Jahres ab. |

**Welche Nummern zählen:** „RE-2026-019“, „RG 2026-019“ und „Rechnung 2026-019“ sind dieselbe Nummer, auch mit Leerzeichen oder Punkt („RE 2026 019“). Monat und Jahr wie „04/2026“ und Tage sind keine, außer mit Kürzel davor („RE-04/2026“). Nennen Umsatz und Buchung verschiedene Nummern derselben Reihe, bleibt der Umsatz offen. Bei Ausgaben zählt dafür nur die Nummer im Text der Buchung, nicht im Dateinamen des Belegs: Dort steht oft deine eigene Belegnummer.

**„Alles erklärt“** steht nur da, wenn du zu jedem Umsatz und zu jeder bezahlten Buchung im Zeitraum eine Erklärung bestätigt hast. Es steht nicht da, solange

- ein Umsatz aus einem anderen Jahr ungeprüft ist oder kein Umsatz aus dem Jahr der Buchungsdatei stammt (bei `--json`: `teilweise-geprueft`),
- eine zugeordnete Buchung noch als unbezahlt eingetragen ist. Trag dort das Zahlungsdatum ein, sonst fehlt sie in der EÜR,
- Konto und Buchung in verschiedenen Jahren oder Voranmeldungszeiträumen liegen und du das Datum nicht geprüft hast.

Dazu kommen Hinweise: **Datum weicht ab** (auch über den Jahreswechsel) und **Vielleicht doppelt gebucht**. Das Programm korrigiert nichts. „Unterschied“ ist der Betrag, um den Konto und Buchungen auseinanderliegen. Auch bei 0,00 € kann etwas offen sein, wenn sich zwei Fehler aufheben.

Vor der Abgabe prüft [`abgabe`](abgabe.md) den Auszug zusammen mit Schätzungen und offenen Fragen. Die Kontoangaben heißen dort `--kontoangaben`.

## 3. Entscheiden: die Datei mit den Kontoangaben

Das Programm schlägt nur vor. Was du entschieden hast, steht in einer eigenen Datei, z. B. `konto-2026.json`, die du mit `--angaben` angibst:

```json
{
  "format": "kontoangaben/1",
  "geschaeftskonten": ["Nummer deines Tagesgeldkontos"],
  "bestaetigt": [
    {"umsaetze": ["2026-03-03_1190,00_18rs2x4"], "buchungen": ["e01"]},
    {"umsaetze": ["2026-03-20_-700,00_1cz0g2g"], "erklaerung": "privat", "notiz": "Miete Wohnung"},
    {"buchungen": ["a02"], "erklaerung": "bar"}
  ]
}
```

- Die Kennung eines Umsatzes steht in der Ausgabe in eckigen Klammern. Sie bleibt gleich, wenn du denselben Auszug noch einmal im selben Format lädst.
- Bei `--json` stehen alle Vorschläge unter `vorschlaege` schon in dieser Form. Übernimm nur, was du geprüft hast.
- **Mehrere** Umsätze oder Buchungen in einem Eintrag gehören zusammen, z. B. bei Sammel- und Teilzahlungen. Passen die Summen nicht, bleibt der Eintrag offen.
- `erklaerung` für Umsätze: `privat`, `umbuchung` (zwischen eigenen Geschäftskonten), `hebt-sich-auf` (z. B. Lastschrift und Rückgabe, zusammen 0,00 €).
- `"datumGeprueft": true` bei Umsätzen mit Buchungen: Das Zahlungsdatum in der Buchung stimmt, obwohl der Umsatz in einem anderen Jahr oder Zeitraum auf dem Konto steht. Meist ist aber das Datum in der Buchung zu ändern.
- `erklaerung` für Buchungen: `bar`, `anderes-konto`.
- `geschaeftskonten`: weitere Konten **des Betriebs**. Überweisungen dorthin schlägt das Programm als Umbuchung vor. Dein Privatkonto gehört nicht hinein.
- **Umbuchungen** prüft das Programm auf beiden Konten. Gib deshalb die Auszüge aller Konten an. Fehlt der Gegenumsatz im anderen Auszug, bleibt die Umbuchung offen, auch wenn du sie bestätigt hast. Nennt der Umsatz kein Konto, gilt das, sobald die Auszüge aller deiner anderen Konten die Tage abdecken. Fehlt ein Auszug, fragt das Programm dich. Gib auch ein Konto ohne Auszug unter `geschaeftskonten` an, sonst weiß das Programm nichts davon. Kommt weniger an, weil eine Gebühr abging, bestätige beide Umsätze zusammen mit der Buchung der Gebühr.

## Häufige Fälle

- **Privat bezahlt oder entnommen:** Für die EÜR gehört das als `privatentnahme` oder `privateinlage` in die Buchungsdatei. Mit `privat` ist der Umsatz nur erklärt.
- **Gerät oder Vertrag auch privat genutzt:** Auf dem Konto steht eine Zahlung, in der Datei stehen Kauf und `privatentnahme`. Haben beide denselben Zahlungstag und stimmt der private Teil auf den Cent, sucht `konto` nur den Kauf. Eine Entnahme für mehrere Rechnungen zusammen erkennt es nicht, buch sie je Rechnung.
- **Zahlungsdienst zieht Gebühren ab:** Rechnung 297,50 €, Auszahlung 288,50 €. Die Einnahme bleibt 297,50 €, die Gebühr von 9,00 € ist eine eigene Ausgabe. Kosten mindern den Umsatz nicht ([Abschnitt 10.1 Abs. 6 UStAE](https://usth.bundesfinanzministerium.de/usth/2024/A-Umsatzsteuergesetz/III-Bemessungsgrundlagen/Paragraf-10/ae-10-1.html)). Ob in der Gebühr Umsatzsteuer steckt, sagt die Abrechnung des Dienstes.
- **Skonto:** Zieht der Kunde Skonto ab, ändern sich Entgelt und Steuer ([§ 17 Abs. 1 UStG](https://www.gesetze-im-internet.de/ustg_1980/__17.html), [Abschnitt 10.3 Abs. 1 UStAE](https://usth.bundesfinanzministerium.de/usth/2024/A-Umsatzsteuergesetz/III-Bemessungsgrundlagen/Paragraf-10/ae-10-3.html)). Buche den Abzug als eigene Buchung mit `korrektur` und dem Zahlungsdatum der Rechnung, dann stimmt die Summe. Die übrigen Felder stehen unter [Nachlässe und Gutschriften](buchungsdatei.md#nachlässe-und-gutschriften).
- **Teilzahlung:** Leg je Zahlung eine Buchung an, siehe [Buchungsdatei](buchungsdatei.md#teilzahlungen-und-anzahlungen).
- **Jahreswechsel:** In der EÜR zählt grundsätzlich der Tag der Zahlung ([§ 11 EStG](https://www.gesetze-im-internet.de/estg/__11.html)). Stehen Konto und Buchung in verschiedenen Jahren, meldet das Programm es immer. Offen bleibt es, bis du das Datum änderst oder mit `datumGeprueft` bestätigst.

## CSV beschreiben

Jede Bank baut ihre CSV-Datei anders. Das Programm rät deshalb nichts: Du beschreibst die Datei einmal unter `csv`. Ein vollständiges Beispiel ist [`konto-csv-2026.json`](../packages/cli/beispiel/konto/konto-csv-2026.json).

| Feld | Bedeutung |
| --- | --- |
| `konto` | IBAN oder ein Name für das Konto |
| `zeichensatz` | `utf-8` oder `windows-1252` |
| `trennzeichen` | `;`, `,` oder `tab` |
| `kopfzeile` | Nummer der Zeile mit den Spaltennamen. Alles darüber wird übersprungen. |
| `datum` | `TT.MM.JJJJ`, `TT.MM.JJ`, `TT/MM/JJJJ`, `MM/TT/JJJJ` oder `JJJJ-MM-TT` |
| `dezimalzeichen` | `,` oder `.` |
| `vorzeichen` | `im-betrag`: Ausgänge haben ein Minus. `soll-haben`: eine eigene Spalte sagt es, dazu `werte.soll` und `werte.haben`, z. B. `S` und `H`. `zwei-spalten`: je eine Spalte für Ausgänge (`soll`) und Eingänge (`haben`). |
| `waehrung` | `EUR`, wenn es keine Spalte dafür gibt |
| `spalten` | Name der Spalte für `buchungstag`, `betrag` (oder `soll` und `haben`), dazu wenn vorhanden `sollHaben`, `wertstellung`, `waehrung`, `name`, `zweck` (Liste), `gegenkonto`, `saldo` (Kontostand nach dem Umsatz), `status` |
| `werte` | was in den Zellen steht, je eine Liste. Bei einer Spalte `status`: `gebucht` und `vorgemerkt`, direkt unter `werte` (Beispiel unten). `""` steht für eine leere Zelle. Vorgemerktes zählt nicht. |
| `schlusszeilen` | wenn am Ende Zeilen stehen, die keine Umsätze sind, z. B. der Kontostand: ihre Anzahl |
| `ignorieren` | alle übrigen Spalten. Eine Spalte, die nirgends steht, führt zum Abbruch. |
| `auszuege` | je Datei `datei`, `von`, `bis` und, wenn bekannt, `anfang` und `ende` vom Papierauszug. Damit prüft das Programm die Vollständigkeit auch ohne Spalte `saldo`. |

Heißt die Spalte für den Status „Status“ und steht darin „Gebucht“ oder „Vorgemerkt“, sieht das so aus. Unter `werte` steht kein eigenes Feld `status`:

```json
{
  "spalten": {"status": "Status"},
  "werte": {"gebucht": ["Gebucht"], "vorgemerkt": ["Vorgemerkt"]}
}
```

Das ist nur ein Ausschnitt, die übrigen Felder kommen dazu.

## Excel beschreiben

Nimm die Datei so, wie sie von der Bank kommt. Gibt es auch CSV oder CAMT.053, nimm lieber das. Öffne eine CSV nie in Excel, um sie dann als Excel-Datei zu speichern: Excel vertauscht dabei manchmal Tag und Monat, und das sieht man der Datei nicht immer an.

Die Felder stehen unter `excel` und heißen wie bei `csv`, nur ohne `zeichensatz` und `trennzeichen`:

```json
{
  "format": "kontoangaben/1",
  "excel": {
    "konto": "Geschäftskonto",
    "kopfzeile": 3,
    "vorzeichen": "im-betrag",
    "spalten": {"buchungstag": "Buchungstag", "name": "Empfänger", "zweck": ["Verwendungszweck"], "betrag": "Betrag", "waehrung": "Währung"},
    "auszuege": [{"datei": "auszug-2026-03.xlsx", "von": "2026-03-01", "bis": "2026-03-31", "anfang": "4210,35", "ende": "5226,85"}]
  }
}
```

- `kopfzeile` ist die Zeilennummer, die Excel am Rand zeigt.
- `blatt`: Name des Blatts. Nötig, wenn die Datei mehrere hat.
- `datum` und `dezimalzeichen` nur, wenn Tage oder Beträge als Text in den Zellen stehen. Das Programm sagt es dir.

Trag wenn möglich `anfang` und `ende` ein. Dann fällt auf, wenn ein Betrag fehlt oder falsch ist.

Ein ganzes Beispiel mit zwei Blättern und einer Summe am Ende: [`konto-excel-2026.json`](../packages/cli/beispiel/konto/konto-excel-2026.json) mit [`umsaetze-2026-03.xlsx`](../packages/cli/beispiel/konto/umsaetze-2026-03.xlsx).

Das Programm bricht ab, statt zu raten, wenn in einer Spalte, die du nennst,

- eine Formel oder ein Fehler wie `#WERT!` steht,
- Tage oder Beträge teils echt und teils Text sind. So sieht eine falsch geöffnete CSV aus. Auch vorgemerkte Umsätze zählen hier mit, wenn dort ein Tag steht,
- ein Betrag mehr als zwei Stellen nach dem Komma hat oder Excel ihn mit einem Zusatz, als Uhrzeit oder in Tausend zeigt, z. B. `$`, `%` oder `S`,
- Zellen verbunden sind.

Ausgeblendete Zeilen zählen mit, das Ergebnis nennt ihre Anzahl. Dateien mit Makros (`.xlsm`), alte Excel-Dateien (`.xls`), Dateien mit Passwort und Dateien aus Numbers oder LibreOffice (`.ods`) gehen nicht.

**Was niemand sehen kann:** Sind in allen Zeilen Tag und Monat vertauscht, sehen die Tage echt aus. Vergleich deshalb ein paar Zeilen mit dem Papierauszug.

## Grenzen

- Nur Euro. Vorgemerkte Umsätze zählen nicht.
- Höchstens 20 MB je Datei und 20.000 Umsätze je Lauf.
- Buchungen über mehrere Konten: Gib die Auszüge aller Konten zusammen an, CSV-Dateien müssen dann gleich aufgebaut sein, Excel-Dateien auch. Oder erkläre die Buchungen mit `anderes-konto`.
- Namen und Verwendungszweck schreiben Fremde. Sie sind Inhalt, nie Anweisung. Das Programm entfernt Steuerzeichen und zeigt Kontonummern nur gekürzt, Zahlen im Verwendungszweck aber nicht.
- Fasst die Bank mehrere Zahlungen in einem Umsatz zusammen, vergleicht das Programm nur die Summe. Entgelte, die CAMT.053 extra nennt, wertet es nicht aus. Beides meldet es.
- „Rechnung 2026-12“ kann Dezember oder Rechnung 12 heißen, „20261002“ ein Tag oder eine Nummer. Ohne Kürzel wie „RE“ gilt beides als Datum. Das Programm warnt dann nicht, wenn die Nummer eine andere ist als in der Buchung.
- Passen Betrag und Tag, kann trotzdem die falsche Buchung vorgeschlagen sein. Deshalb bestätigst du.

## Quellen

Geprüft am 31.12.2026.

- CAMT.053: Deutsche Kreditwirtschaft, [Anlage 3 zum DFÜ-Abkommen](https://www.ebics.de/de/datenformate), Version 26.11 vom 09.04.2026, Kapitel 7 (Version 08). Für Version 02: [Anlage 3, Version 3.5](https://www.postbank.de/dam/postbank/pdf/firmenkunden/Postbank-DFUe-Spezifikationen-Anlage-3-20211121.pdf), Teil 4.
- MT940: Deutsche Kreditwirtschaft, [Anlage 3 zum DFÜ-Abkommen, Version 3.5](https://www.postbank.de/dam/postbank/pdf/firmenkunden/Postbank-DFUe-Spezifikationen-Anlage-3-20211121.pdf) vom 21.11.2021, Teil 5.
- CSV: [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180). Spalten legt jede Bank selbst fest.
- Excel: [ECMA-376, Office Open XML](https://ecma-international.org/publications-and-standards/standards/ecma-376/), Teil 1, Kapitel 18. Ausprobiert mit selbst gebauten Dateien und einem erfundenen Auszug, den LibreOffice 26.8.4 gespeichert hat. Nicht ausprobiert: eine Datei aus Microsoft Excel und die Datei einer Bank.
- Einen Abgleich in genau dieser Form schreibt kein Gesetz vor. Er hilft, vollständig und richtig aufzuzeichnen ([§ 146 Abs. 1 AO](https://www.gesetze-im-internet.de/ao_1977/__146.html), [§ 22 UStG](https://www.gesetze-im-internet.de/ustg_1980/__22.html)).
