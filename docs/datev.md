# Buchungen für die Kanzlei im DATEV-Format

Viele Steuerkanzleien arbeiten mit DATEV. Der Befehl `datev` schreibt deine Buchungen in eine Datei im DATEV-Format, als Buchungsstapel (eine Liste von Buchungen, die die Kanzlei einlesen kann). Er geht für die EÜR, für GmbH und UG und für kleine Holdings, 2025 bis 2027.

**Wir haben den Import bei DATEV nicht ausprobiert.** Die Datei folgt der öffentlichen Beschreibung von DATEV. Bitte die Kanzlei, zuerst wenige Buchungen in einem Testbestand einzulesen, z. B. einen Monat, und die Summen je Konto mit der Ausgabe hier zu vergleichen.

## So geht es

1. **Vorlage holen.** Der Befehl ohne `--kanzlei` gibt eine Datei mit allen Konten aus, die du brauchst:

   ```sh
   pnpm -s steuern datev ~/Steuerunterlagen/2026/buchungen-2026.json > ~/Steuerunterlagen/2026/datev-angaben.json
   ```

   Gibt es `datev-angaben.json` schon, nimm einen anderen Namen: `>` überschreibt ohne Frage. Bei GmbH und UG kommt `--angaben <abschlussdatei>` dazu, die Holding braucht nur ihre Holdingdatei.
2. **Die Kanzlei fragen.** Nur sie kennt ihre Nummern, und nur sie weiß, welche Konten die Umsatzsteuer selbst berechnen. Das Programm schlägt nichts vor und nimmt nichts an.
3. **Vorschau ansehen.**

   ```sh
   pnpm steuern datev ~/Steuerunterlagen/2026/buchungen-2026.json --kanzlei ~/Steuerunterlagen/2026/datev-angaben.json --zeitraum 2026-01
   ```

4. **Datei schreiben** mit `--nach <Ordner>`. Den Namen vergibt das Programm, er beginnt mit `EXTF_`. Es überschreibt nichts.
5. **Der Kanzlei geben**, am besten mit dem Text der Vorschau. Das machst du selbst, das Programm sendet nichts. Gib jeden Zeitraum nur einmal ab: Überschneiden sich zwei Stapel, sind Buchungen doppelt. Öffne die Datei vorher nicht in Excel, um sie dort zu speichern: Das kann Nummern und Tage ändern.

Zum Ausprobieren: `beispiel/atelier-2026.json` mit [`beispiel/datev-angaben-2026.json`](../beispiel/datev-angaben-2026.json).

| Zusatz | Was er macht |
| --- | --- |
| `--kanzlei <datei>` | Angaben der Kanzlei. Ohne sie kommt die Vorlage |
| `--zeitraum 2026-03` oder `2026-Q1` | nur dieser Monat oder dieses Quartal. Ohne: das ganze Jahr |
| `--stand 2026-09` | GmbH, UG und Holding mitten im Jahr, ohne Abschlussbuchungen |
| `--abschluss` | GmbH, UG und Holding: nur die Abschlussbuchungen, als eigener Stapel |
| `--nach <ordner>` | schreibt die Datei in diesen Ordner außerhalb des Programms |
| `--json` | die Vorschau zur Weiterverarbeitung |

## Angaben der Kanzlei

```json
{
  "format": "datevangaben/1",
  "beraternummer": 1001,
  "mandantennummer": 1,
  "kontenrahmen": "SKR03",
  "sachkontenlaenge": 4,
  "konten": {
    "geld": {"name": "Geldkonto, Bank und Kasse zusammen", "konto": "1200", "automatik": false},
    "einnahmenSteuerpflichtig-19": {"name": "Umsatzsteuerpflichtige Betriebseinnahmen (netto), 19 %", "konto": "8400", "automatik": true}
  }
}
```

| Feld | Bedeutung |
| --- | --- |
| `beraternummer` | Nummer der Kanzlei bei DATEV, 1001 bis 9999999 |
| `mandantennummer` | deine Nummer bei der Kanzlei, 1 bis 99999 |
| `kontenrahmen` | `SKR03`, `SKR04` oder `anderer` (Liste der Konten, nach der die Kanzlei bucht) |
| `sachkontenlaenge` | wie viele Ziffern ihre Konten haben, 4 bis 8 |
| `konten` | links der Name aus der Vorlage, bei GmbH, UG und Holding unsere Kontonummer. `name` ist nur zum Lesen |
| `konto` | Nummer bei der Kanzlei, mit genau so vielen Ziffern |
| `automatik` | `true`, wenn dieses Konto die Umsatzsteuer selbst aus dem Betrag herausrechnet (Automatikkonto), sonst `false`. Das weiß die Kanzlei |

Was in der Vorlage `null` ist, fehlt noch. Gebraucht werden nur die Konten, die im gewählten Zeitraum vorkommen. Fehlt eines davon, bricht das Programm ab und nennt es. Fehlt nur `automatik`, kommt die Frage für die Kanzlei mit allen Konten, die es betrifft.

## Was im Stapel steht

- **Umsatzsteuer und Vorsteuer aus Rechnungen** sind eigene Buchungen auf eigenen Konten, der Rest ist netto. Zahlungen an das Finanzamt haben auch ein eigenes Konto. Steuerschlüssel stehen nicht dabei. Die Kanzlei soll bei diesen Buchungen keine ergänzen, sonst zählt die Steuer doppelt. Voranmeldung und Umsatzsteuer-Jahreserklärung kann sie aus diesem Stapel nicht erstellen.
- **Steuer, die du selbst schuldest,** fehlt im Stapel: bei Leistungen aus dem Ausland und anderen Fällen nach [§ 13b UStG](https://www.gesetze-im-internet.de/ustg_1980/__13b.html) und bei Waren aus anderen EU-Ländern. Die Vorschau nennt jede Buchung mit Steuer, Vorsteuer und dem Tag, an dem sie zählt. Gib der Kanzlei diese Liste, sie muss die Steuer selbst buchen, jede nur einmal. Liegen Steuer und Zahlung in verschiedenen Zeiträumen, steht die Buchung in beiden Vorschauen, mit demselben Tag. Darf eine GmbH oder UG die Steuer nicht als Vorsteuer abziehen, sind das Kosten. Dieser Teil steht im Stapel. Bei der Holding steht alles im Stapel.
- **Automatikkonten** rechnen die Steuer selbst aus dem Betrag heraus. Dort steht der Schlüssel 40, er hebt das für diese Buchung auf. Ob ein Konto eine Automatik hat, prüft das Programm nicht. Es gilt, was die Kanzlei bei `automatik` sagt. Ist die Angabe falsch, ändert DATEV den Betrag, und das fällt hier nicht auf. Vergleicht deshalb die Summen je Konto nach dem Einlesen.
- **Mehr als zwei Konten:** Jede Buchung ist in Paare aus Konto und Gegenkonto geteilt. Am Ende liest das Programm die fertige Datei wieder ein und vergleicht jedes Konto mit der eigenen Saldenliste. Passt ein Cent nicht, gibt es keine Datei.
- **EÜR:** nur Zahlungen, mit einem Geldkonto für Bank und Kasse zusammen. Abschreibungen, Pauschalen und private Nutzung stehen mit Betrag unter „Nicht im Stapel“. Die Kanzlei bucht sie selbst. Diese Beträge gelten immer für das ganze Jahr. Von Miete und Strom für ein Arbeitszimmer steht nur der betriebliche Teil im Stapel, die Vorschau nennt diese Buchungen. Steht eine [Ferienwohnung mit in der Datei](buchungsdatei.md#betrieb-und-ferienwohnung-bereich), fehlt alles, was zu ihr gehört, auch ihr Teil an den Zahlungen der Umsatzsteuer. Die Vorschau nennt es. Steuer, die du für die Wohnung selbst schuldest, steht in der Liste mit dem Zusatz „Vermietung“.
- **GmbH, UG, Holding:** die Buchungen des Jahres ohne Anfangswerte. Die übernimmt die Kanzlei aus dem letzten Abschluss. Frag vor `--abschluss`, ob sie diese Buchungen will oder den Abschluss selbst macht.
- **Nicht festgeschrieben:** Die Kanzlei kann den Stapel nach dem Einlesen ändern oder löschen.
- **Vorläufig:** Enthält der Zeitraum Schätzungen, läuft er noch oder passt eine Prüfung der Bücher nicht, steht „vorlaeufig“ im Namen der Datei, in der Bezeichnung und bei jeder Buchung.

Im Feld „Belegfeld 1“ steht die Kennung der Buchung aus deiner Datei. So findet ihr jede Zeile wieder.

## Grenzen

- Der Zeichensatz kennt nur westeuropäische Zeichen. Andere ersetzt das Programm. Lange Buchungstexte kürzt es auf 60 Zeichen und sagt, wie viele.
- Keine eigenen Konten je Kunde oder Lieferant, keine offenen Posten, keine Kostenstellen, keine Bilder der Belege.
- Buchungen, die von der Kanzlei kommen, liest ein eigener Befehl: [Buchungen der Kanzlei lesen](datev-lesen.md).
- Die Form der Dateien (Kopfzeile, Länge und Art der Felder) haben wir am 02.01.2027 für erfundene Beispiele mit dem Prüfprogramm von DATEV geprüft, ohne Meldung. Es sieht keine Konten, keine Steuer und keine Summen und ersetzt keinen Import.

## Quellen

Geprüft am 02.01.2027.

- DATEV eG, öffentliche Beschreibung des DATEV-Formats: [Einstieg](https://developer.datev.de/de/file-formats/details/datev-format/getting-started), [Aufbau](https://developer.datev.de/de/file-formats/details/datev-format/format-description), [Kopfzeile](https://developer.datev.de/de/file-formats/details/datev-format/format-description/header), [Buchungsstapel](https://developer.datev.de/de/file-formats/details/datev-format/format-description/booking-batch), Formatversion 13.
- Automatikkonten und Schlüssel 40: [Musterdaten von DATEV](https://developer.datev.de/assets/Musterdaten_DATEV_Format_0_7f9322b9cc.zip) und die Erläuterungen im [DATEV-Kontenrahmen SKR 03](https://www.datev.de/content/dam/markenassets/themen-und-produktgruppen/zielgruppen/mandant/unternehmer/branche/bau/11174%20SKR03%20BilrUg.pdf), gültig für 2026.
- Prüfung der Form: [Prüfprogramm DATEV-Format](https://developer.datev.de/assets/Datev_Format_Pruefprogramm_2_2_3_0_76439824cb.zip), Version 2.2.3.0, ein Programm für Windows. Benutzt haben wir seine Prüfregeln unter Linux mit Mono, ohne seine Oberfläche.

DATEV ist eine Marke der DATEV eG. Dieses Projekt gehört nicht zu DATEV und ist dort nicht geprüft.
