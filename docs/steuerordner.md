# Steuerordner prüfen, Stände festhalten, Buchungen exportieren

**Wohin mit den Unterlagen?** In einen Ordner außerhalb dieses Programms, z. B. `~/Steuerunterlagen/2026/`. Hast du schon einen anderen Ordner außerhalb, behalt ihn. Liegen Belege im Ordner des Programms, steht [unten](#belege-liegen-im-ordner-des-programms), wie du sie herausholst.

Drei Befehle, damit du später zeigen kannst, was du abgegeben hast und womit du es belegst. Keiner davon ändert eine deiner Dateien oder sendet etwas.

## `ordner`: Ist etwas doppelt oder geändert?

```sh
pnpm steuern ordner ~/Steuerunterlagen/2026/buchungen-2026.json
```

Der Befehl nennt:

- gleiche Art, gleicher Betrag und gleicher Tag in mehreren Buchungen
- doppelte Nummern deiner eigenen Rechnungen. Dafür trägst du bei `einnahme` die [`rechnungsnummer`](buchungsdatei.md) ein
- mit `--stand`: was sich seit der Abgabe geändert hat

Nicht alles, was er nennt, ist ein Fehler: Zwei gleiche Einkäufe am selben Tag gibt es wirklich.

**Ob Belege fehlen oder übrig sind, prüft nur [`belege`](belegablage.md).**

Bei anderen Dateien dieses Programms, z. B. einer Holdingdatei, prüft `ordner` nur die festgehaltenen Stände.

## `festhalten`: den abgegebenen Stand sichern

Direkt nach der Abgabe:

```sh
pnpm -s steuern festhalten ~/Steuerunterlagen/2026/buchungen-2026.json --fuer "Umsatzsteuer 2026-Q3" --am 2026-10-08 > ~/Steuerunterlagen/2026/stand-2026-Q3.json
```

`--am` ist der Tag, an dem du abgegeben hast. Die neue Datei enthält die ganze Buchungsdatei, eine Prüfsumme (SHA-256) für jeden gefundenen Beleg und eine über alles. Die Belege selbst stehen nicht darin. Nimm für jeden Stand einen neuen Namen, `>` überschreibt ohne Nachfrage.

Später vergleichen, auch mit mehreren Ständen:

```sh
pnpm steuern ordner ~/Steuerunterlagen/2026/buchungen-2026.json --stand ~/Steuerunterlagen/2026/stand-2026-Q3.json
```

**Was die Prüfsumme kann und was nicht:** Ändert jemand den Stand, passt sie nicht mehr, und das Programm sagt es. Wer die Datei hat, kann aber alles neu erzeugen. Schreib die Prüfsumme deshalb an eine zweite Stelle, z. B. in eine E-Mail an dich selbst. Auch dann gilt eine Datei in einem normalen Ordner allein nicht als unveränderbar ([GoBD](https://ao.bundesfinanzministerium.de/ao/2026/Anhaenge/BMF-Schreiben-und-gleichlautende-Laendererlasse/Anhang-33/inhalt.html) Rz. 110). Leg sie zusätzlich auf einen Speicher, der alte Fassungen behält, und heb das Übertragungsprotokoll von ELSTER auf.

Hat sich nach der Abgabe etwas geändert, rechne die Meldung neu. War sie falsch, musst du sie berichtigen. Bei einer Voranmeldung gibst du eine berichtigte Voranmeldung ab. Bei einer Jahreserklärung hilft [`pruefung`](pruefungsdatei.md#berichtigung).

## `export`: Buchungen für eine Außenprüfung

Bei einer Außenprüfung kann das Finanzamt deine Daten in einer Form verlangen, die sein Programm auswerten kann ([§ 147 Abs. 6 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)). Drei Dateien gehören zusammen:

```sh
pnpm -s steuern export ~/Steuerunterlagen/2026/buchungen-2026.json > ~/Steuerunterlagen/2026/buchungen.csv
pnpm -s steuern export ~/Steuerunterlagen/2026/buchungen-2026.json --teil stammdaten > ~/Steuerunterlagen/2026/stammdaten.csv
pnpm -s steuern export ~/Steuerunterlagen/2026/buchungen-2026.json --teil felder > ~/Steuerunterlagen/2026/felder.csv
```

- **buchungen**: jede Buchung mit jeder Angabe, nichts ist weggelassen oder zusammengefasst
- **stammdaten**: die Angaben zu Betrieb und Jahr
- **felder**: was jede Spalte bedeutet

Die CSV-Dateien haben UTF-8, Semikolon, Dezimalkomma und Anführungszeichen um jede Angabe. Öffne sie nicht in einer Tabellenkalkulation, um sie danach wieder zu speichern: Dabei ändern sich oft Nummern und Tage. Beginnt ein Text mit `=`, `+`, `-` oder `@`, steht ein `'` davor, damit ihn kein Programm als Formel ausführt.

Zum Ansehen in Excel gibt es dieselben Daten mit `--tabelle <datei.xlsx>`, siehe [Tabellen](tabellen.md).

Frag die prüfende Person vorher, welches Format sie möchte. Eine `index.xml` für die Prüfsoftware der Finanzämter erzeugt das Programm nicht. In einer Außenprüfung ausprobiert ist der Export noch nicht. Übergeben musst du die Dateien selbst. Nimm nur die Jahre, die in der Prüfungsanordnung stehen.

## Belege liegen im Ordner des Programms?

Das passiert leicht: Auf Mac und Windows sind `~/steuern` (das Programm) und `~/Steuern` meist derselbe Ordner. Von dort könnten Belege versehentlich auf GitHub landen. Git übergeht Jahresordner wie `2025/` und viele Dateiarten, aber nicht alles. Hol sie deshalb heraus.

Arbeitet ein Agent für dich, kopiert und vergleicht er nur. **Er löscht nichts und überschreibt nichts.** Im Beispiel liegt das Programm in `~/steuern` und die Belege in `~/steuern/2025`.

1. **Nachsehen, ob Git sie schon kennt.** Beide Befehle sollen nichts ausgeben:

   ```sh
   cd ~/steuern
   git ls-files -- 2025
   git log --all --oneline -- 2025
   ```

   Kommt etwas heraus, sind Belege in einem Commit. Lade dann nichts auf GitHub hoch. Löschen allein hilft nicht, denn die Belege bleiben im Verlauf. Kopiere sie mit Schritt 2 und 3, und richte das Programm danach in einem anderen Ordner neu ein. Sind sie schon auf GitHub, stell das Repo dort sofort auf privat oder lösch es. Ist es nicht deins, schreib dem Eigentümer nicht öffentlich, siehe [`SECURITY.md`](../SECURITY.md).
2. **Kopieren**, auf Mac und Linux so. Gibt es `~/Steuerunterlagen/2025` schon, nimm einen anderen Namen:

   ```sh
   mkdir -p ~/Steuerunterlagen
   test -e ~/Steuerunterlagen/2025 || cp -Rp ~/steuern/2025 ~/Steuerunterlagen/2025
   ```

   Unter Windows kopierst du den Ordner im Explorer.
3. **Vergleichen.** Gibt dieser Befehl nichts aus, sind beide Ordner gleich:

   ```sh
   diff -r ~/steuern/2025 ~/Steuerunterlagen/2025
   ```

4. **Ab jetzt nur noch den neuen Ordner nutzen.** Rechne dort einmal neu. Kommt dasselbe heraus wie vorher, legst du selbst den alten Ordner `2025` in den Papierkorb. Leere ihn erst, wenn du eine Sicherung hast.
