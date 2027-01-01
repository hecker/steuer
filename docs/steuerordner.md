# Steuerordner prüfen, Stände festhalten, Buchungen exportieren

Drei Befehle, damit du später zeigen kannst, was du abgegeben hast und womit du es belegst. Keiner davon ändert eine deiner Dateien oder sendet etwas.

## `ordner`: Fehlt etwas?

```sh
pnpm steuern ordner ~/Steuern/2026/buchungen-2026.json
```

Geprüft wird der Ordner, in dem die Datei liegt, mit allen Unterordnern:

- Buchungen ohne `beleg`, und Belege, die genannt sind, aber nicht im Ordner liegen
- Belege im Ordner, die in keiner Buchung stehen
- ein Beleg in mehreren Buchungen, und gleicher Inhalt unter verschiedenen Namen
- gleiche Art, gleicher Betrag und gleicher Tag in mehreren Buchungen
- doppelte Nummern deiner eigenen Rechnungen. Dafür trägst du bei `einnahme` die [`rechnungsnummer`](buchungsdatei.md) ein
- mit `--stand`: was sich seit der Abgabe geändert hat

Das Programm vergleicht Dateinamen, Beträge, Tage und Prüfsummen. Ob ein Beleg zur Buchung passt, sieht es nicht. Nicht alles, was es nennt, ist ein Fehler: Ein Beleg mit zwei Steuersätzen braucht zwei Buchungen.

Bei anderen Dateien dieses Programms, z. B. einer Holdingdatei, prüft es nur die Belege und die festgehaltenen Stände.

## `festhalten`: den abgegebenen Stand sichern

Direkt nach der Abgabe:

```sh
pnpm -s steuern festhalten ~/Steuern/2026/buchungen-2026.json --fuer "Umsatzsteuer 2026-Q3" --am 2026-10-08 > ~/Steuern/2026/stand-2026-Q3.json
```

`--am` ist der Tag, an dem du abgegeben hast. Die neue Datei enthält die ganze Buchungsdatei, eine Prüfsumme (SHA-256) für jeden gefundenen Beleg und eine über alles. Die Belege selbst stehen nicht darin. Nimm für jeden Stand einen neuen Namen, `>` überschreibt ohne Nachfrage.

Später vergleichen, auch mit mehreren Ständen:

```sh
pnpm steuern ordner ~/Steuern/2026/buchungen-2026.json --stand ~/Steuern/2026/stand-2026-Q3.json
```

**Was die Prüfsumme kann und was nicht:** Ändert jemand den Stand, passt sie nicht mehr, und das Programm sagt es. Wer die Datei hat, kann aber alles neu erzeugen. Schreib die Prüfsumme deshalb an eine zweite Stelle, z. B. in eine E-Mail an dich selbst. Auch dann gilt eine Datei in einem normalen Ordner allein nicht als unveränderbar ([GoBD](https://ao.bundesfinanzministerium.de/ao/2026/Anhaenge/BMF-Schreiben-und-gleichlautende-Laendererlasse/Anhang-33/inhalt.html) Rz. 110). Leg sie zusätzlich auf einen Speicher, der alte Fassungen behält, und heb das Übertragungsprotokoll von ELSTER auf.

Hat sich nach der Abgabe etwas geändert, rechne die Meldung neu. War sie falsch, musst du sie berichtigen. Bei einer Voranmeldung gibst du eine berichtigte Voranmeldung ab. Bei einer Jahreserklärung hilft [`pruefung`](pruefungsdatei.md#berichtigung).

## `export`: Buchungen für eine Außenprüfung

Bei einer Außenprüfung kann das Finanzamt deine Daten in einer Form verlangen, die sein Programm auswerten kann ([§ 147 Abs. 6 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)). Drei Dateien gehören zusammen:

```sh
pnpm -s steuern export ~/Steuern/2026/buchungen-2026.json > ~/Steuern/2026/buchungen.csv
pnpm -s steuern export ~/Steuern/2026/buchungen-2026.json --teil stammdaten > ~/Steuern/2026/stammdaten.csv
pnpm -s steuern export ~/Steuern/2026/buchungen-2026.json --teil felder > ~/Steuern/2026/felder.csv
```

- **buchungen**: jede Buchung mit jeder Angabe, nichts ist weggelassen oder zusammengefasst
- **stammdaten**: die Angaben zu Betrieb und Jahr
- **felder**: was jede Spalte bedeutet

Die CSV-Dateien haben UTF-8, Semikolon, Dezimalkomma und Anführungszeichen um jede Angabe. Öffne sie nicht in einer Tabellenkalkulation, um sie danach wieder zu speichern: Dabei ändern sich oft Nummern und Tage.

Frag die prüfende Person vorher, welches Format sie möchte. Eine `index.xml` für die Prüfsoftware der Finanzämter erzeugt das Programm nicht. In einer Außenprüfung ausprobiert ist der Export noch nicht. Übergeben musst du die Dateien selbst. Nimm nur die Jahre, die in der Prüfungsanordnung stehen.
