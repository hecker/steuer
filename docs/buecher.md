# Bücher: jede Zahl bis zum Beleg

Für GmbH, UG und kleine Holdings, 2025 bis 2027. Der Befehl `buecher` zeigt, woher jede Zahl im Abschluss kommt: Zeile der Bilanz, Konto, Buchung, Beleg. Auch mitten im Jahr.

Eine eigene Eingabedatei gibt es nicht. Gelesen werden dieselben Dateien wie beim Jahresabschluss: [Holdingdatei](holdingdatei.md), oder [Buchungsdatei](buchungsdatei.md) und [Abschlussdatei](abschlussdatei.md).

```sh
pnpm steuern buecher <buchungsdatei> --angaben <abschlussdatei>   # GmbH oder UG
pnpm steuern buecher <holdingdatei>                               # Holding
```

| Zusatz | Was er zeigt |
| --- | --- |
| ohne | Bilanz, Gewinn und Verlust mit Vorjahr, Konten je Zeile, Prüfungen |
| `--zeige saldenliste` | jedes Konto mit Anfang, Soll, Haben und Ende |
| `--konto 1500` | ein Kontoblatt mit laufendem Saldo |
| `--zeige journal` | alle Buchungssätze nach Datum, mit Beleg |
| `--zeige belege` | alle Belege und wo sie gebucht sind, auch fehlende |
| `--zeige umsatzsteuer` | Voranmeldungen und Jahreserklärung gegen die Konten, je Zeitraum |
| `--zeige pruefung` | nur die Prüfungen, dafür alle |
| `--stand 2026-09` | Zwischenstand am Ende dieses Monats |
| `--vorjahr <datei>` | Dateien des Vorjahres, bei GmbH und UG zweimal: Buchungsdatei und Abschlussdatei |
| `--tabelle <datei.xlsx>` | alles davon als Excel-Datei, oder mit `.csv` als CSV, siehe [Tabellen](tabellen.md) |
| `--json` | dasselbe zur Weiterverarbeitung |

Dasselbe zeigt die App (`pnpm app <ordner>`) unter „Bücher“. Dort führt ein Klick von der Zahl zum Konto, zur Buchung und zum Beleg. Die App ändert keine Datei. Die Abschlussdatei nennt keine Firma. Deshalb gehört jede Firma in einen eigenen Ordner, mit Buchungsdatei und Abschlussdatei nebeneinander. Liegt dort mehr als eine Datei, die passen könnte, rät die App nicht. Auch eine JSON-Datei ohne richtige Zeile `format` zählt, wenn sie Felder einer Buchungs- oder Abschlussdatei enthält. Andere JSON-Dateien, z. B. ein Export deiner Bank, stören nicht. Aus anderen Ordnern nimmt sie keine. Woher Anfangsbestand und Abschluss stammen, steht über den Zahlen.

## Soll und Haben

Jeder Betrag steht auf zwei Konten, einmal im Soll und einmal im Haben. Bei Saldenliste und Kontoblatt steht Soll ohne Zeichen und Haben mit Minus. Geld auf der Bank ist also positiv, Schulden sind negativ.

## Zwischenstand

Mit `--stand` dürfen Werte zum 31.12. in der Datei noch fehlen. Der Zwischenstand zeigt, was bis zu dem Tag gebucht ist. Er ist **keine Bilanz im Sinne des Gesetzes**: Es fehlen Abschreibungen, Inventur, Abgrenzungen, neue Rückstellungen und die Steuern des Jahres. Was genau fehlt, steht über den Zahlen. Ein vorläufiges Ergebnis kann deshalb viel zu hoch oder zu niedrig sein.

Damit er stimmt, braucht die Datei Tage statt nur Jahreswerte:

- **Darlehen und Kautionen** einer GmbH: jede Auszahlung und Tilgung unter `bewegungen`. Fehlen sie und hat sich der Stand geändert, bricht der Zwischenstand ab.
- **Depot einer Holding:** Käufe, Verkäufe und Erträge zählen bis zu dem Tag. `ende` darf fehlen, denn Kurse vom Jahresende gehören erst in den Abschluss.
- **Kontostände:** je Geldkonto unter `staende`, bei der Holding unter `kontostaende`. Dann vergleicht das Programm sie mit den Buchungen und nennt den Auszug aus `beleg`.

Ein überzogenes Konto ist im Zwischenstand kein Fehler. Es steht mit Minus beim Vermögen, dazu kommt ein Hinweis.

## Prüfungen

| Prüfung | Was verglichen wird |
| --- | --- |
| Soll gleich Haben | Journal und Kontoblätter, getrennt gerechnet |
| Vermögen gleich Kapital und Schulden | beide Seiten der Bilanz |
| Anfang gleich Schluss des Vorjahres | jedes Konto, nur mit `--vorjahr`. Weicht eines ab, bricht der Befehl ab |
| Geld | Kontostand laut Datei und Konto 1500, an jedem eingetragenen Tag |
| Steuererklärung | jede Zeile der Ausfüllhilfe, die auf Konten beruht, noch einmal aus den Konten gerechnet |
| Umsatzsteuer | jede Voranmeldung, die Jahreserklärung und die Zahlungen gegen die Konten 1430 und 2410, siehe unten |
| Belege | ob jede Buchung einen nennt. Ob er passt, prüft nur ein Mensch |

Jede Prüfung ist **passt**, **Summe stimmt** (Fehler können sich darin aufheben), **passt nicht**, **offen** (nicht geprüft, mit Grund) oder **ohne Konto** (die Zahl kommt z. B. aus einem Bescheid). Den Kontostand trägst du aus dem Kontoauszug ein. Zeile für Zeile vergleicht ihn [`konto`](kontoabgleich.md).

**Der Jahresabschluss bricht ab, weil der Kontostand am 31.12. nicht passt?** `--stand 2026-12` zeigt trotzdem alle Konten und den Unterschied. Mit Kontoständen an mehreren Monatsenden siehst du, ab wann er entsteht.

## Umsatzsteuer

Für jeden Zeitraum stehen drei Beträge nebeneinander: was auf den Konten steht, was nach den Buchungen zu melden war, und was du gemeldet hast. Plus heißt, du zahlst an das Finanzamt.

**Was du eintragen musst:** die gemeldeten Beträge (Kennzahl 83) unter `voranmeldungen`. Bei GmbH und UG steht das Feld in der [Buchungsdatei](buchungsdatei.md) unter `umsatzsteuerjahr`, bei der Holding in der [Holdingdatei](holdingdatei.md) unter `umsatzsteuer`. Ohne sie bleibt der Vergleich offen. Die Jahreserklärung bleibt offen, bis dort unter `festgesetzt` der Betrag für das ganze Jahr steht. Ohne Bescheid zählt der Betrag aus der abgegebenen Erklärung, denn sie gilt selbst als Festsetzung unter Vorbehalt der Nachprüfung, bei einer Erstattung erst nach Zustimmung des Finanzamts (§ 168 AO).

**Trag am besten auch die `kennzahlen` ein.** Nur damit vergleicht das Programm Steuer und Vorsteuer einzeln und sagt „passt“:

```json
"2026-Q1": { "betrag": "152,00", "kennzahlen": { "81": "1000", "66": "38,00" } }
```

Ist nur der Betrag bekannt, steht beim Zeitraum „Summe stimmt“ und einmal darüber, was das heißt. Zwei Fehler können sich dann aufheben, z. B. eine vergessene Einnahme und eine vergessene Ausgabe mit gleich viel Steuer. Gibt es solche Paare, nennt das Programm einige davon. Auch Steuer nach § 13b mit vollem Abzug ist an der Summe nicht zu sehen. Für den festgesetzten Betrag des Jahres gilt dasselbe: Vergleich Steuer und Vorsteuer selbst mit dem Bescheid oder der abgegebenen Erklärung.

**Unterschiede mit Grund** nennt das Programm einzeln, mit Betrag, Buchung und Beleg:

| Grund | Was passiert |
| --- | --- |
| Ist-Versteuerung | Auf dem Konto steht die Steuer mit der Leistung, gemeldet wird sie mit der Zahlung |
| Anzahlung | Die Steuer zählt ab der Zahlung, nicht erst ab der Leistung |
| Rechnung kommt später | Vorsteuer zählt erst, wenn Leistung und Rechnung da sind |
| Gutschrift oder Nachlass | zählt, wenn sich der Preis ändert oder Geld zurückfließt |
| Runden | Die Meldung rechnet mit vollen Euro, das Konto mit Cent |
| Sondervorauszahlung | wird in der letzten Meldung abgezogen |

**Was danach übrig bleibt, ist ungeklärt** und heißt „passt nicht“. Dazu stehen die Buchungen, deren Steuer genau diesen Betrag ergibt: vergessen, doppelt oder im falschen Zeitraum gemeldet. Auch die Datei kann falsch sein, z. B. durch eine doppelte oder fehlende Buchung. Passt keine, stehen alle Buchungen des Zeitraums da. Das sind Hinweise, kein Beweis. Das Programm ändert nichts und gleicht nichts an.

War eine Meldung falsch und die Steuer zu niedrig, musst du das unverzüglich anzeigen und richtigstellen (§ 153 AO).

## Was nicht geht

- Fehler finden, die sich in derselben Kennzahl genau aufheben.
- Zahlungen für frühere Jahre einzeln prüfen. Verglichen ist nur ihre Summe mit dem Anfangswert.
- Zahlungen einer Holding je Zeitraum zuordnen. Ihre Datei nennt nur das Jahr.
- Die Dateien lassen sich jederzeit ändern. Das Gesetz verlangt, dass Änderungen an Büchern erkennbar bleiben (§ 239 Abs. 3 HGB, § 146 Abs. 4 AO). **Dieses Programm leistet das nicht**, und es schreibt keine Verfahrensdokumentation. Dafür brauchst du etwas anderes.
- Offene Rechnungen und Geld stehen je auf einem Konto, nicht getrennt nach Kunde oder Bank.
- Das Jahr der Gründung geht noch nicht, auch nicht mit `--vorjahr`. Im Jahr danach lass `--vorjahr` weg, dann gelten die Anfangswerte aus `vorjahr`, ohne Vergleich mit dem Abschluss davor. Den Abschluss dafür rechnen `gmbh` und `holding`.
- Ein Export von Journal und Konten für die Betriebsprüfung fehlt. Die Buchungsdatei gibt `export` als CSV aus, siehe [Steuerordner](steuerordner.md).

Die ganze Liste zeigt `pnpm steuern umfang`.

## Quellen

- Bücher und Nachvollziehbarkeit: [§ 238](https://www.gesetze-im-internet.de/hgb/__238.html) und [§ 239 HGB](https://www.gesetze-im-internet.de/hgb/__239.html), [§ 145](https://www.gesetze-im-internet.de/ao_1977/__145.html) und [§ 146 AO](https://www.gesetze-im-internet.de/ao_1977/__146.html)
- Anfang gleich Schluss des Vorjahres: [§ 252 Abs. 1 Nr. 1 HGB](https://www.gesetze-im-internet.de/hgb/__252.html)
- Vorjahr neben jeder Zahl: [§ 265 Abs. 2 HGB](https://www.gesetze-im-internet.de/hgb/__265.html)
- Umsatzsteuer: Aufzeichnungen [§ 22](https://www.gesetze-im-internet.de/ustg_1980/__22.html), Zeitraum [§ 13](https://www.gesetze-im-internet.de/ustg_1980/__13.html), [§ 13b](https://www.gesetze-im-internet.de/ustg_1980/__13b.html), [§ 15](https://www.gesetze-im-internet.de/ustg_1980/__15.html) und [§ 17](https://www.gesetze-im-internet.de/ustg_1980/__17.html), Meldungen [§ 18 UStG](https://www.gesetze-im-internet.de/ustg_1980/__18.html), Erklärung als Festsetzung [§ 168 AO](https://www.gesetze-im-internet.de/ao_1977/__168.html), Berichtigung [§ 153 AO](https://www.gesetze-im-internet.de/ao_1977/__153.html)
- Aufbewahren: [§ 257 HGB](https://www.gesetze-im-internet.de/hgb/__257.html), [§ 147 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)
- Belege, Journal, Konten, Zwischenstand: [GoBD](https://esth.bundesfinanzministerium.de/ao/2025/Anhaenge/BMF-Schreiben-und-gleichlautende-Laendererlasse/Anhang-33/inhalt.html), Rz. 32, 33, 61, 71 bis 73, 82, 83, 92, 94 und 96
