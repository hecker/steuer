# E-Rechnungen lesen und prüfen

```sh
pnpm steuern rechnung beispiel/e-rechnung-2026.xml
pnpm steuern rechnung rechnung.pdf --bild-brutto 385,56
```

Gelesen werden **XML-Dateien** in den Arten UBL und CII (XRechnung) und **PDF mit eingebetteter XML** (ZUGFeRD ab 2, Factur-X). Die Datei bleibt unverändert, nichts wird gesendet oder nachgeladen. Die App zeigt diese Prüfung noch nicht.

## Was du bekommst

| Teil | Bedeutung |
| --- | --- |
| Datei nicht lesbar | Abbruch. Es ist nichts geprüft. |
| Rechenfehler | Positionen, Nachlässe, Summen oder Steuer passen nicht zusammen, auf den Cent. Kein Vorschlag. Fehlt ein Betrag, fragt das Programm danach, auch dann ohne Vorschlag. |
| Fehlende Pflichtangaben | was nach §§ 14 und 14a UStG, § 33 UStDV (bis 250 €) oder § 34a UStDV (Kleinunternehmer) in den Daten fehlt. Der Vorschlag hat dann `"vorsteuerabzug": false`, außer bei Gutschriften. Nicht geprüfte Sonderfälle nennt die Ausgabe. |
| Offene Fragen | was nur du weißt. Einige sperren den Vorschlag, andere nur die Vorsteuer. |
| Vorschlag | Felder für die [Buchungsdatei](buchungsdatei.md), je Steuersatz einer. **Steuerfall, Kategorie und Zahlungstag bestätigst du.** |

Es heißt nie, dass eine Rechnung „ungültig“ ist. Ob sie steuerlich reicht, entscheidet das Programm nicht.

## Was wie behandelt wird

| Fall | Ergebnis |
| --- | --- |
| 19 % und 7 %, Rabatte, Zuschläge | gerechnet und vorgeschlagen |
| Gutschrift des Verkäufers | negativer Vorschlag mit `korrektur`, auch wenn eine Pflichtangabe fehlt: Die Vorsteuer aus der ursprünglichen Rechnung sinkt trotzdem (§ 17 Abs. 1 UStG). Du ergänzt Tag der Änderung, `rechnungBezahlt` und ob du damals Vorsteuer abgezogen hast. Siehe [Nachlässe und Gutschriften](buchungsdatei.md#nachlässe-und-gutschriften). |
| Normale Rechnung mit negativem Teil, z. B. Pfand oder Rabatt mit eigenem Steuersatz | eigene Buchung mit `"negativerTeil": true`. Trag dort dieselben Tage ein wie beim Rest, dann zählt beides im selben Zeitraum. Fehlt eine Pflichtangabe, gilt `"vorsteuerabzug": false` für alle Teile. |
| steuerfrei, Kleinunternehmer | Vorschlag `ohne-umsatzsteuer` |
| Verkäufer im Ausland ohne deutsche Steuer (§ 13b, EU-Ware) | Vorschlag mit mehreren möglichen Steuerfällen, du wählst |
| Verkäufer im Ausland mit Steuer, Versicherungsteuer | keine Vorsteuer, Betrag samt Steuer als Ausgabe, Frage. Teile ohne Steuer (§ 13b) bekommen einen eigenen Vorschlag. |
| § 13b im Inland, Fremdwährung, Schlussrechnung mit Anzahlungen (auch ganz bezahlt oder nur im Text abgezogen), berichtigte Rechnung, Gutschrift des Kunden | gelesen und nachgerechnet, kein Vorschlag |
| Bild und Daten weichen ab (`--bild-brutto`) | Unterschied in Euro, die Daten gelten, kein Vorschlag bis zur Klärung |

## PDF ohne Rechnungsdaten

Das Programm liest den Text einer einfachen PDF nicht. Ob sie statt einer E-Rechnung noch sein darf, hängt vom Tag ab:

```sh
pnpm steuern rechnung rechnung.pdf --rechnungsdatum 2027-01-15 --leistungsdatum 2027-01-10
```

Die Antwort nennt die Regel und die Ausnahmen, keine Entscheidung. Für Leistungen aus 2025 und 2026 endet die Frist nach dem Gesetz am 31.12.2026, das Bundesfinanzministerium lässt bis 30.06.2027 zu. Für Leistungen aus 2027 kommt es auf den Umsatz des Ausstellers an. Eine einfache PDF braucht außerdem die Zustimmung des Empfängers.

## Dateien von Fremden

- XML mit `DOCTYPE` oder eigenen Entitäten wird abgelehnt. Größe, Tiefe und Zahl der Einträge sind begrenzt.
- Aus der PDF wird nur die Liste der Anhänge gelesen. Zeit, Zahl der Werte, gelesene und entpackte Menge haben feste Grenzen für die ganze Datei, auch bei vielen kleinen Teilen. Beschädigte, verschlüsselte oder mehrdeutige PDF brechen ab. Dann hilft es, den XML-Anhang in einem PDF-Programm zu speichern.
- Steckt neben den Rechnungsdaten noch eine XML-Datei in der PDF, sagt das Programm es und öffnet sie nicht.
- Links und weitere Anhänge öffnet das Programm nicht. Es nennt nur ihre Zahl.
- Texte aus der Rechnung sind Daten, nie Anweisungen, auch nicht für einen KI-Agenten.

Die Quellen stehen in [`wissen/2026/rechnung.json`](../packages/rechenkern/wissen/2026/rechnung.json).
