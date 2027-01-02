# Buchungen der Kanzlei lesen und vergleichen

Viele Steuerkanzleien arbeiten mit DATEV und können deine Buchungen als Buchungsstapel im DATEV-Format ausgeben (eine CSV-Datei, deren erste Zeile mit `"EXTF"` oder `"DTVF"` beginnt). Der Befehl `datev-lesen` liest sie. Das hilft, wenn du von der Kanzlei zum Selbermachen wechselst oder einen Abschluss nachprüfen willst.

Er zeigt:

- die Summen je Konto der Kanzlei, auf Wunsch verglichen mit ihrer Saldenliste (der Übersicht aller Konten mit Endbetrag)
- welche Buchung bei dir fehlt, welche bei der Kanzlei fehlt und welche abweicht
- die Anfangswerte für das neue Jahr bei GmbH, UG und Holding

Buchungen, die sich aus der Datei nicht sicher verstehen lassen, stehen einzeln mit Grund da und in keiner Summe. Das Programm rät nicht, ändert keine Datei und sendet nichts.

**Mit echten Dateien aus einer Kanzlei haben wir es nicht ausprobiert,** nur mit den öffentlichen Musterdaten von DATEV und mit eigenen Dateien. Lass dir deshalb immer die Saldenliste dazu geben.

## So geht es

1. **Die Kanzlei bitten** um den Buchungsstapel des ganzen Jahres im DATEV-Format, auch mit Anfangswerten und Abschlussbuchungen, um die Kontenbeschriftungen im selben Format und um die Summen- und Saldenliste zum 31.12. Öffne die Dateien nicht in Excel, um sie dort zu speichern: Das verändert Nummern, Tage und Beträge.
2. **Vorlage holen.** Ohne `--kanzlei` kommt eine Datei mit allen Konten und Steuerschlüsseln, die vorkommen. Mit `--eigene` stehen auch deine Konten darin:

   ```sh
   pnpm -s steuern datev-lesen ~/Steuerunterlagen/2026/stapel.csv --eigene ~/Steuerunterlagen/2026/buchungen-2026.json > ~/Steuerunterlagen/2026/datev-zuordnung.json
   ```

   Gibt es die Datei schon, nimm einen anderen Namen: `>` überschreibt ohne Frage.
3. **Einmal ausfüllen,** siehe unten. Was Konten und Steuerschlüssel bedeuten, weiß nur die Kanzlei. `null` heißt: noch offen. Fehlt eine Antwort, die gebraucht wird, bricht das Programm ab und nennt alle offenen Fragen zusammen.
4. **Vergleichen:**

   ```sh
   pnpm steuern datev-lesen ~/Steuerunterlagen/2026/stapel.csv --kanzlei ~/Steuerunterlagen/2026/datev-zuordnung.json --eigene ~/Steuerunterlagen/2026/buchungen-2026.json
   ```

Zum Ausprobieren mit eingebauten Abweichungen: `pnpm steuern datev-lesen beispiel/datev/kanzlei-2026-q1.csv --kanzlei beispiel/datev/zuordnung-2026.json --eigene beispiel/atelier-2026.json`

| Zusatz | Was er macht |
| --- | --- |
| `--anlage <datei>` | weiterer Buchungsstapel oder die Kontenbeschriftungen, mehrmals möglich |
| `--kanzlei <datei>` | deine ausgefüllte Zuordnung. Ohne sie kommt die Vorlage |
| `--eigene <datei>` | deine Buchungsdatei oder Holdingdatei, für den Vergleich |
| `--angaben <datei>` | deine Abschlussdatei, nur zusammen mit `--eigene` bei GmbH und UG |
| `--json` | das Ergebnis zur Weiterverarbeitung, ohne Kürzung langer Listen |

## Die Zuordnung

```json
{
  "format": "datevzuordnung/1",
  "jahr": 2026,
  "sachkontenlaenge": 4,
  "fuer": "gmbh",
  "vortragskonten": ["9000"],
  "sammelkonten": {"debitoren": "1400", "kreditoren": "1600"},
  "konten": {
    "1200": {"name": "Bank", "steuer": "nie", "eigenes": ["1500"]},
    "1576": {"name": "Vorsteuer 19 %", "steuer": "nie", "eigenes": ["2410-vorsteuer-19"]},
    "1776": {"name": "Umsatzsteuer 19 %", "steuer": "nie", "eigenes": ["2410-umsatzsteuer-19"]},
    "4930": {"name": "Bürobedarf", "steuer": "schluessel", "eigenes": ["6400"]},
    "8400": {"name": "Erlöse 19 %", "steuer": "automatik", "satz": 19, "steuerkonto": "1776", "eigenes": ["4000"]}
  },
  "schluessel": {
    "9": {"art": "steuer", "satz": 19, "steuerkonto": "1576", "generalumkehr": false}
  },
  "saldenliste": {
    "bis": "2026-12-31",
    "quelle": "Summen- und Saldenliste, Seite 1",
    "konten": {"1200": {"saldo": "1234,56"}, "1776": {"saldo": "-190,00"}}
  }
}
```

Die Nummern hier sind nur ein Beispiel. Nimm nie Nummern von hier, sondern die der Kanzlei.

| Feld | Bedeutung |
| --- | --- |
| `jahr`, `sachkontenlaenge` | stehen schon in der Vorlage. Für das nächste Jahr kopierst du die Datei und änderst `jahr` |
| `wirtschaftsjahrAb` | nur im Jahr der Gründung: der erste Tag, z. B. `"2026-04-15"`. Du bestätigst damit, dass das Wirtschaftsjahr am 31. Dezember endet. Die Vorlage fragt danach, wenn der Stapel nicht am 1. Januar beginnt |
| `fuer` | `euer`, `gmbh` (auch UG) oder `holding`. Nur für Anfangswerte nötig, mit `--eigene` schon ausgefüllt |
| `vortragskonten` | Konten, gegen die die Kanzlei die Anfangswerte bucht. Gibt es keine, `[]` |
| `sammelkonten` | Konto für alle Kunden (`debitoren`) und alle Lieferanten (`kreditoren`). Ihre einzelnen Konten haben eine Ziffer mehr |
| `steuer` | `automatik`: Das Konto rechnet die Umsatzsteuer selbst aus dem Betrag heraus. `schluessel`: nur, wenn bei der Buchung ein Steuerschlüssel steht. `nie`: z. B. Bank, Steuerkonten, Kapital. `andere`: Steuerfunktion, die hier nicht geht |
| `satz`, `steuerkonto` | Steuersatz in Prozent und das Konto, auf das DATEV die Steuer bucht. Nur bei `automatik` und bei Schlüsseln mit `steuer` |
| `eigenes` | deine Konten, die zusammen diesem Konto entsprechen, aus `eigeneKonten` in der Vorlage. Kein Gegenstück: `[]` |
| `schluessel` | je Steuerschlüssel `art`: `steuer` (Steuer steckt im Betrag), `aufhebung` (schaltet die Automatik ab), `nichts` (ändert an der Steuer nichts) oder `andere` (geht hier nicht). `generalumkehr`: Nimmt der Schlüssel eine Buchung zurück? Den Schlüssel 40 füllt die Vorlage aus |
| `saldenliste` | freiwillig. `saldo` ist im Soll Plus, im Haben Minus. Auch möglich: `anfang`, `soll`, `haben`. `bis` muss das Ende des letzten Stapels sein |

## Was verglichen wird

- **Zuerst** Buchungen mit gleichem Tag, gleichen Konten und Beträgen. Was du netto und mit Steuer getrennt hast, zählt zusammen wie eine Buchung der Kanzlei.
- **Dann** gleiche Beträge an einem anderen Tag, höchstens 31 Tage entfernt, und gleiche Belege mit anderen Beträgen oder Konten. „Beleg“ ist bei der Kanzlei das Belegfeld 1, bei dir die Kennung der Buchung.
- **Danach** derselbe Tag mit einem gleichen Betrag oder gleichen Konten, aber nur, wenn es an dem Tag genau ein Paar gibt. Das kann dieselbe Buchung sein, vergleich die Belege.
- **Der Rest** fehlt auf einer Seite.

Kommt derselbe Betrag regelmäßig vor, z. B. die Miete, verbindet das Programm die nächstliegenden Tage. Liegen sie weiter auseinander als der halbe übliche Abstand, bei wöchentlichen Zahlungen also mehr als 3 Tage, stehen beide einzeln da. Liegen gleiche Beträge höchstens 10 Tage auseinander, kann auch eine Buchung daneben fehlen. Das steht dann in der Ausgabe. Vergleich dort alle Tage, bevor du etwas nachträgst.

Steht dieselbe Zeile in zwei Dateien, nennt die Ausgabe sie mit Datei und Zeile vor den Summen. Sie zählt trotzdem mehrfach, denn es können zwei echte Buchungen sein.

Bucht die Kanzlei Rechnung und Zahlung getrennt und du nur die Zahlung, wie in der EÜR, passen die einzelnen Buchungen nicht zusammen. Dann helfen nur die Summen je Konto.

## Anfangswerte für das neue Jahr

Sie kommen nur, wenn die Stapel das ganze Wirtschaftsjahr abdecken, keine Buchung unklar ist, die Saldenliste auf den Cent passt und jedes Konto der Bilanz genau ein eigenes Konto hat. Sonst sagt die Ausgabe, was fehlt. Die Werte trägst du in die [Vorjahrdatei](vorjahrdatei.md) ein und vergleichst sie dort mit dem fertigen Abschluss. Für die EÜR gibt es keine Anfangswerte.

## Grenzen

- Aus dem Stapel wird keine Buchungsdatei und keine Steuererklärung. Dafür fehlen ihm die Belege und der Steuerfall.
- Unklar und deshalb einzeln genannt: Skonto in derselben Zeile, Anzahlungen mit eigener Steuerfunktion, § 13b UStG und EU-Käufe über Schlüssel, Steuersätze anderer Länder, Schlüssel 49, fremde Währung ohne Eurobetrag, Beträge ohne Nachkommastellen, Tage außerhalb des Stapels.
- Steuer, die das Programm herausrechnet, rundet es je Buchung auf den Cent. Wie DATEV rundet, ist nicht öffentlich beschrieben. Einzelne Cent Unterschied zur Saldenliste können daher kommen.
- Buchungsstapel in den Formatversionen 7 bis 13 mit Kopfzeile 700, nur Wirtschaftsjahre bis 31. Dezember, nur Euro als Währung der Buchführung. Den Vergleich mit deinen Büchern gibt es für 2025 bis 2027, Summen auch für andere Jahre. Nur 2020 geht nicht: Von Juli bis Dezember galten andere Steuersätze ([§ 28 UStG](https://www.gesetze-im-internet.de/ustg_1980/__28.html)).
- Andere Arten des Formats erkennt das Programm und bricht ab: Kunden und Lieferanten, Zahlungsbedingungen, Adressen, wiederkehrende Buchungen, Textschlüssel, Natural-Stapel.
- Stapel nur für Steuerbilanz oder nur für Handelsbilanz gehen nicht.

## Quellen

Geprüft am 02.01.2027. Öffentliche Beschreibung des DATEV-Formats der DATEV eG: [Aufbau](https://developer.datev.de/de/file-formats/details/datev-format/format-description), [Kopfzeile](https://developer.datev.de/de/file-formats/details/datev-format/format-description/header), [Buchungsstapel](https://developer.datev.de/de/file-formats/details/datev-format/format-description/booking-batch), [Zeichensatz](https://developer.datev.de/de/file-formats/details/datev-format/character-set), [Änderungen](https://developer.datev.de/de/file-formats/details/datev-format/changelog). Die Feldzahlen der älteren Formatversionen stehen im [Prüfprogramm von DATEV](https://developer.datev.de/assets/Datev_Format_Pruefprogramm_2_2_3_0_76439824cb.zip). Eine Generalumkehr lesen wir so, wie sie in den [Musterdaten](https://developer.datev.de/assets/Musterdaten_DATEV_Format_0_7f9322b9cc.zip) steht.

DATEV ist eine Marke der DATEV eG. Dieses Projekt gehört nicht zu DATEV und ist dort nicht geprüft.
