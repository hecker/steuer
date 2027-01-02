# Ergebnisse als Excel-Datei, CSV oder PDF

Mit `--tabelle` schreibt das Programm ein Ergebnis in eine Datei, z. B. für deine Unterlagen oder für eine Steuerberatung. Es sind dieselben Zahlen wie in der Ausgabe. Gerechnet wird dabei nichts neu.

```sh
pnpm steuern euer ~/Steuerunterlagen/2026/buchungen-2026.json --tabelle ~/Steuerunterlagen/2026/euer.xlsx
```

| Befehl | Was in der Datei steht |
| --- | --- |
| `euer` | EÜR mit Zeilen und Kennzahlen, Anschaffungen, Autos und Arbeitszimmer, wenn vorhanden |
| `ustva` | Voranmeldung, dazu die Buchungen je Kennzahl |
| `gmbh`, `holding` | Bilanz, Gewinn und Verlust, Journal, Ausfüllhilfe |
| `buecher` | Bilanz, Gewinn und Verlust, Saldenliste, Kontoblätter, Journal, Belege und Prüfungen, auch als Zwischenstand mit `--stand` |
| `belege` | jede Buchung mit Beleg und Stand |
| `anlage-v` | Objekte mit Einnahmen, Kosten, Ergebnis und Summe, auch je Person, die Zeilen der Anlage V je Objekt, bei Untervermietung die Zeile der Anlage V-Sonstige, und der Rechenweg. Dazu, wenn vorhanden: Angaben zur Ferienwohnung, erhöhte Abschreibung, verteilte Reparaturen, Mieten im Vergleich und das Vorjahr |
| `export` | alle Buchungen mit jeder Angabe, nur als `.xlsx`. Die CSV dafür gibt es ohne `--tabelle`, siehe [Steuerordner](steuerordner.md#export-buchungen-für-eine-außenprüfung) |

Hinweise, Schätzungen und nicht unterstützte Fälle stehen auf einem eigenen Blatt.

- **`.xlsx`** ist eine Datei mit einem Blatt je Tabelle. Beträge und Tage sind echte Zahlen und Tage, du kannst also damit weiterrechnen.
- **`.csv`** ergibt eine Datei je Tabelle, z. B. `euer-euer.csv` und `euer-hinweise.csv`. Sie haben UTF-8, Semikolon und Dezimalkomma, wie Excel mit deutschen Einstellungen es erwartet.
- **PDF:** Öffne die App (`pnpm app <ordner>`) und druck die Seite als PDF. Menüs und Knöpfe fallen dabei weg. Lange Listen wie das Journal stehen in der App auf mehreren Seiten zu je 100 Einträgen, gedruckt wird nur die geöffnete. Alles auf einmal steht in der Excel-Datei. In der App lädst du EÜR, Voranmeldung, Bücher und den Abschluss einer Holding auch als Excel-Datei.

## Gut zu wissen

- **Vorläufig:** Ist der Zeitraum noch nicht vorbei, eine Angabe geschätzt oder etwas offen, auch eine Frage in einer „offene-punkte….md“ daneben, steht „VORLÄUFIG, NICHT ABGEBEN“ mit dem Grund über jeder Tabelle. Steht es nicht da, heißt das nicht, dass alles stimmt. Vor der Abgabe prüft das [`abgabe`](abgabe.md).
- **Kopie:** Änderst du etwas in der Datei, ändert sich die Rechnung nicht. Das Programm liest sie nicht wieder ein.
- **Nichts wird überschrieben.** Gibt es die Datei schon, bricht das Programm ab. In den Ordner des Programms schreibt es auch nicht.
- **Formeln:** Texte aus Belegen und Kontoauszügen schreiben Fremde. In der Excel-Datei sind sie fest als Text gespeichert. In der CSV steht ein `'` davor, wenn ein Text mit `=`, `+`, `-` oder `@` beginnt. So führt ihn kein Programm als Formel aus. Die Dateien enthalten keine Formeln, keine Makros und keine Verweise ins Netz.
- **Steuerdaten:** Die Datei enthält deine Zahlen. Ob du sie weitergibst, entscheidest du. Das Programm sendet nichts.
- **Kein amtliches Format:** Zum Abgeben sind die Dateien nicht gedacht. Dafür gibt es `--xml`, `--csv` und `--ebilanz`, siehe [Abgabe](abgabe.md).
- **Für die Kanzlei:** Einen Buchungsstapel im DATEV-Format schreibt ein eigener Befehl, siehe [DATEV](datev.md).

## Womit ausprobiert

Die Excel-Dateien folgen dem offenen Standard. Geöffnet wurden sie auf macOS mit Numbers 16.0 und LibreOffice 26.8.4: ohne Warnung, Beträge, Tage und Umlaute stimmten. Den Abstand zwischen den Spalten gibt es erst seitdem, angesehen ist er nur in LibreOffice. Dort blieb ein Text, der mit `=` beginnt, auch nach dem Speichern Text.

**Nicht ausprobiert:** Microsoft Excel selbst und das neue Aussehen in Numbers. Zeigt dein Programm eine Warnung, [melde es](https://github.com/hecker/steuer/issues/new/choose) ohne echte Daten.

## Quellen

Geprüft am 02.01.2027.

- Excel-Datei: [ECMA-376, Office Open XML](https://ecma-international.org/publications-and-standards/standards/ecma-376/), Teil 1, Kapitel 18 (SpreadsheetML)
- CSV: [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180)
- Formeln in CSV: [OWASP, CSV Injection](https://owasp.org/www-community/attacks/CSV_Injection)
