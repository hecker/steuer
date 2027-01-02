# Belege ablegen und verbinden

Zwei Befehle bringen Ordnung in deine Belege. `ablage` gibt jedem Beleg eine Nummer. `belege` zeigt, welche Buchung, welcher Beleg und welcher Umsatz auf dem Konto zusammengehören und was noch fehlt.

## Warum eine Nummer?

Belege müssen geordnet aufbewahrt werden, und von jeder Buchung muss der Weg zum Beleg und zurück zu finden sein. Ein bestimmtes System schreibt das Finanzamt nicht vor. Eine laufende Nummer ist eine Möglichkeit ([GoBD](https://ao.bundesfinanzministerium.de/ao/2026/Anhaenge/BMF-Schreiben-und-gleichlautende-Laendererlasse/Anhang-33/inhalt.html) Rz. 69, 71 bis 73, 117 und 122).

## `ablage`: Belege aufnehmen

Sammle neue Belege in einem Ordner, z. B. `~/Steuerunterlagen/eingang`. Sieh dir zuerst an, was passieren würde:

```sh
pnpm steuern ablage ~/Steuerunterlagen/eingang --nach ~/Steuerunterlagen/2026/belege
```

Stimmt es, dann aufnehmen:

```sh
pnpm steuern ablage ~/Steuerunterlagen/eingang --nach ~/Steuerunterlagen/2026/belege --aufnehmen
```

- Jeder neue Beleg wird in die Ablage kopiert und heißt dort z. B. `Beleg0007_miete-maerz.pdf`. Die Nummern laufen weiter und werden nie neu vergeben.
- Dieselbe Datei kommt nur einmal hinein, auch wenn sie anders heißt. Verglichen wird der Inhalt über eine Prüfsumme (SHA-256). Ein Foto und ein PDF desselben Belegs sind zwei verschiedene Dateien.
- Die Originale bleiben unverändert im Eingang. Das Programm löscht und überschreibt nichts.
- Tabellen, Kontoauszüge, leere und versteckte Dateien und Dateien über 20 MB werden übergangen und genannt.

Trag danach bei jeder Buchung den neuen Namen unter [`beleg`](buchungsdatei.md) ein, z. B. `"beleg": "Beleg0007_miete-maerz.pdf"`. Nur dort steht, welcher Beleg zu welcher Buchung gehört.

### Die Belegliste

In der Ablage liegt `belegliste.json`. Sie hält zu jedem Beleg Nummer, Namen, alten Namen, Prüfsumme und den Tag der Aufnahme fest. Das Programm schreibt sie, ändere sie nicht von Hand. Der Tag der Aufnahme ist nicht der Tag, an dem du den Beleg bekommen hast.

`ablage` bricht ab und nimmt nichts auf, wenn

- ein Beleg in der Ablage fehlt oder seit der Aufnahme verändert wurde
- Dateien mit Belegnummer dort liegen, die nicht in der Liste stehen
- die Liste beschädigt ist
- die Ablage im Ordner des Programms läge, auch über einen Link oder anders geschrieben. Liegen dort schon Belege: [so holst du sie heraus](steuerordner.md#belege-liegen-im-ordner-des-programms)
- gerade ein anderer Lauf in dieselbe Ablage schreibt

**Was die Prüfsumme kann und was nicht:** Sie zeigt, dass eine Datei verändert wurde. Verhindern kann sie es nicht, und wer den Ordner hat, kann auch die Liste ändern. Eine Datei in einem normalen Ordner gilt allein nicht als unveränderbar (GoBD Rz. 110). Leg die Ablage zusätzlich auf einen Speicher, der alte Fassungen behält.

**Darfst du die Originale danach löschen?** Das Programm rät nicht dazu. Was elektronisch ankam, musst du in dieser Form aufbewahren (GoBD Rz. 119). Die Kopie in der Ablage hat genau denselben Inhalt. Lösch im Eingang trotzdem nur, was sicher in der Ablage und in einer Sicherung liegt. Steht in der E-Mail selbst etwas Wichtiges, z. B. eine Absprache zur Rechnung, heb auch sie auf, nicht nur den Anhang (GoBD Rz. 121). Ob du Papier nach dem Fotografieren wegwerfen darfst, prüft das Programm nicht.

## `belege`: Was gehört zusammen, was fehlt?

```sh
pnpm steuern belege ~/Steuerunterlagen/2026/buchungen-2026.json --auszug ~/Steuerunterlagen/2026/auszug-2026-03.xml
```

`--auszug` geht mehrmals, bei CSV und Excel kommt `--angaben` dazu, beides wie beim [Kontoabgleich](kontoabgleich.md). Ohne Auszug verbindet der Befehl nur Buchungen und Belege.

Zuerst stehen die Lücken:

- **Buchungen ohne Beleg:** Unter `beleg` steht nichts, oder es gibt keine solche Datei. Umsatzsteuer, Entnahmen, Einlagen, Homeoffice und Fahrten stehen hier nur, wenn sie einen Beleg nennen, der fehlt
- **Belege ohne Buchung:** liegen im Ordner, aber keine Buchung nennt sie. Auch die Buchungen anderer Jahre, eine Holdingdatei und eine Anteilstauschdatei im selben Ordner zählen. Andere Listen zählen nicht, auch wenn sie den Beleg nennen
- **Umsätze ohne Buchung und ohne Beleg:** stehen auf dem Konto, sind aber weder gebucht noch als privat oder Umbuchung bestätigt. Auch ein Umsatz, zu dem mehrere Buchungen passen, steht hier

- **Ein Beleg in mehreren Buchungen:** bei zwei Steuersätzen richtig, sonst vielleicht doppelt gebucht. Das gilt auch, wenn die Buchungen ihn unter verschiedenen Namen nennen

Danach kommen die Verbindungen in beide Richtungen. `(Vorschlag)` heißt: Betrag und Tag oder Nummer passen, aber du hast es noch nicht bestätigt. Bestätigt wird in den Kontoangaben, wie beim Kontoabgleich.

Gesucht wird im Ordner der Buchungsdatei mit allen Unterordnern. Nennt eine Buchung noch den alten Namen und liegt die Datei mit demselben Inhalt auch in der Ablage, zählt beides als ein Beleg. Ist nur noch die Kopie da, nennt das Programm den neuen Namen. Passt ein Name auf mehrere Dateien mit verschiedenem Inhalt, verbindet es nichts. Dann gehört der Ordner dazu, z. B. `"beleg": "maerz/rechnung.pdf"`.

Lässt sich ein Teil des Ordners nicht lesen, steht eine Warnung dabei. Dann kann mehr fehlen.

Bei einer Holdingdatei oder einer Anteilstauschdatei zeigt `belege` nur, welche genannten Belege fehlen und welche Dateien niemand nennt. Andere Dateien lehnt es ab.

Der Befehl speichert nichts. Ob ein Beleg inhaltlich zur Buchung passt, sieht er nicht.
