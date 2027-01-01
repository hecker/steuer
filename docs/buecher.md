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
| `--zeige pruefung` | nur die Prüfungen, dafür alle |
| `--stand 2026-09` | Zwischenstand am Ende dieses Monats |
| `--vorjahr <datei>` | Dateien des Vorjahres, bei GmbH und UG zweimal: Buchungsdatei und Abschlussdatei |
| `--json` | dasselbe zur Weiterverarbeitung |

Dasselbe zeigt die App (`pnpm app <ordner>`) unter „Bücher“. Dort führt ein Klick von der Zahl zum Konto, zur Buchung und zum Beleg. Die App ändert keine Datei. Die Abschlussdatei nennt keine Firma. Deshalb gehört jede Firma in einen eigenen Ordner, mit Buchungsdatei und Abschlussdatei nebeneinander. Liegt dort mehr als eine Datei, die passen könnte, rät die App nicht. Aus anderen Ordnern nimmt sie keine. Woher Anfangsbestand und Abschluss stammen, steht über den Zahlen.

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
| Belege | ob jede Buchung einen nennt. Ob er passt, prüft nur ein Mensch |

Jede Prüfung ist **passt**, **passt nicht**, **offen** (nicht geprüft, mit Grund) oder **ohne Konto** (die Zahl kommt z. B. aus einem Bescheid). Den Kontostand trägst du aus dem Kontoauszug ein. Zeile für Zeile vergleicht ihn [`konto`](kontoabgleich.md).

**Der Jahresabschluss bricht ab, weil der Kontostand am 31.12. nicht passt?** `--stand 2026-12` zeigt trotzdem alle Konten und den Unterschied. Mit Kontoständen an mehreren Monatsenden siehst du, ab wann er entsteht.

## Was nicht geht

- Die Umsatzsteuer auf den Konten vergleicht das Programm nicht mit den Voranmeldungen. Sie steht als offen da.
- Die Dateien lassen sich jederzeit ändern. Das Gesetz verlangt, dass Änderungen an Büchern erkennbar bleiben (§ 239 Abs. 3 HGB, § 146 Abs. 4 AO). **Dieses Programm leistet das nicht**, und es schreibt keine Verfahrensdokumentation. Dafür brauchst du etwas anderes.
- Offene Rechnungen und Geld stehen je auf einem Konto, nicht getrennt nach Kunde oder Bank.
- Das Jahr der Gründung geht noch nicht, auch nicht mit `--vorjahr`. Den Abschluss dafür rechnen `gmbh` und `holding`.
- Ein Export von Journal und Konten für die Betriebsprüfung fehlt. Die Buchungsdatei gibt `export` als CSV aus, siehe [Steuerordner](steuerordner.md).

Die ganze Liste zeigt `pnpm steuern umfang`.

## Quellen

- Bücher und Nachvollziehbarkeit: [§ 238](https://www.gesetze-im-internet.de/hgb/__238.html) und [§ 239 HGB](https://www.gesetze-im-internet.de/hgb/__239.html), [§ 145](https://www.gesetze-im-internet.de/ao_1977/__145.html) und [§ 146 AO](https://www.gesetze-im-internet.de/ao_1977/__146.html)
- Anfang gleich Schluss des Vorjahres: [§ 252 Abs. 1 Nr. 1 HGB](https://www.gesetze-im-internet.de/hgb/__252.html)
- Vorjahr neben jeder Zahl: [§ 265 Abs. 2 HGB](https://www.gesetze-im-internet.de/hgb/__265.html)
- Aufbewahren: [§ 257 HGB](https://www.gesetze-im-internet.de/hgb/__257.html), [§ 147 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)
- Belege, Journal, Konten, Zwischenstand: [GoBD](https://esth.bundesfinanzministerium.de/ao/2025/Anhaenge/BMF-Schreiben-und-gleichlautende-Laendererlasse/Anhang-33/inhalt.html), Rz. 32, 33, 61, 71 bis 73, 82, 83, 92, 94 und 96
