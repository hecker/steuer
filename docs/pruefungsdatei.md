# Die Prüfungsdatei

Eine JSON-Datei für alles, was nach der Abgabe kommt: Unterlagen aufbewahren, eine Nachfrage des Finanzamts, eine Außenprüfung, ein Fehler in einer alten Erklärung und die Verfahrensdokumentation. Fertiges Beispiel: [`beispiel/pruefung-2026.json`](../beispiel/pruefung-2026.json).

```sh
pnpm steuern pruefung <datei>                    # Fristen, Pflichten und was noch fehlt
pnpm steuern pruefung <datei> --json             # zur Weiterverarbeitung, mit allen Vorlagen
pnpm steuern pruefung <datei> --vorlage antwort  # eine Vorlage
```

Das Programm sagt nicht, was du antworten sollst, und erfindet keinen Text. Es sendet nichts. Den Steuerordner selbst prüfst du mit [`ordner`](steuerordner.md) und [`belege`](belegablage.md).

## Grundregeln

- **Tage** haben die Form `JJJJ-MM-TT`.
- **Jeder Abschnitt ist freiwillig.** Mindestens einer muss da sein. Was du nicht brauchst, lässt du ganz weg.
- **In einem Abschnitt ist jedes Feld Pflicht.** Gibt es etwas nicht oder noch nicht, schreib `null`.
- **`ausschluss`**: jede Frage mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen).
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-pruefung/1"` |
| `name` | dein Name oder der des Betriebs, steht in den Vorlagen |
| `ausschluss` | [Fragen](#ausschlussfragen) |

## `aufbewahrung`

Liste, ein Eintrag je Unterlage oder Ordner. Das Ergebnis ist der erste Tag, an dem die Unterlage aus Sicht der Steuer weg darf.

| Feld | Bedeutung |
| --- | --- |
| `was` | Name, den du wiedererkennst |
| `art` | siehe unten |
| `jahr` | Jahr, in dem die Frist beginnt: letzte Eintragung im Buch, Abschluss aufgestellt, Beleg entstanden, Brief verschickt oder bekommen, letzte Lohnzahlung im Lohnkonto |
| `steuerjahr` | letztes Steuerjahr, für das die Unterlage wichtig ist. Bei einer Kamera, die du bis 2033 abschreibst, ist das 2033. `null` nur bei `handwerker-privat`, wenn die Rechnung in keiner Erklärung steht |
| `abgegebenIm` | Jahr, in dem du die letzte Erklärung für dieses Steuerjahr abgegeben hast. `null`: noch nicht |
| `nochOffen` | `true`, wenn für dieses Jahr noch ein Einspruch, eine Klage oder eine Außenprüfung läuft oder der Bescheid in einem Punkt vorläufig ist. Ein Bescheid nur „unter dem Vorbehalt der Nachprüfung“ zählt nicht dazu |

| `art` | Was gehört dazu? | Jahre |
| --- | --- | ---: |
| `buecher` | Bücher, Aufzeichnungen, EÜR, Jahresabschluss, Inventar, Verfahrensdokumentation und die Buchungsdatei | 10 |
| `belege` | Rechnungen, Quittungen, Kontoauszüge | 8 |
| `briefe` | Geschäftsbriefe, auch E-Mails, und sonstige Unterlagen, die für die Steuer wichtig sind | 6 |
| `lohnkonto` | Lohnkonten deiner Angestellten | 6 |
| `handwerker-privat` | Rechnung über Arbeiten an Haus oder Grundstück, die du privat bezahlt hast | 2 |

Gezählt wird ab dem Ende des Jahres ([§ 147 Abs. 3 und 4 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)). Kann das Finanzamt das Steuerjahr dann noch ändern, musst du länger aufheben. Das rechnet das Programm mit.

## `anfrage`

Für einen Brief, in dem das Finanzamt etwas wissen oder sehen will.

| Feld | Bedeutung |
| --- | --- |
| `betreff`, `aktenzeichen` | wie im Brief |
| `schreibenVom` | Datum oben im Brief |
| `zugang` | wie der Brief kam, wie in der [Bescheiddatei](bescheiddatei.md) |
| `frist` | der Tag aus dem Brief, z. B. `"2027-01-15"`, oder eine Dauer, z. B. `{"wochen": 4}`. `null`: keine Frist genannt |
| `fragen` | Liste mit `frage` (wie im Brief), `antwort` (deine Worte oder `null`) und `anlagen` (Namen oder `[]`) |
| `verlaengerung` | `null`, oder `{"bis": "2027-02-01", "grund": "…"}`, wenn du mehr Zeit brauchst |

Nennt der Brief einen festen Tag, nimmt das Programm genau diesen, auch an einem Wochenende.

## `aussenpruefung`

| Feld | Bedeutung |
| --- | --- |
| `ausschluss` | [Fragen](#ausschlussfragen) |
| `anordnungVom`, `zugang` | Datum der Prüfungsanordnung, und wie sie kam. Nur ab 2025 |
| `rechtsbehelfsbelehrung` | `true`, wenn in der Anordnung steht, wie du Einspruch einlegst |
| `aktenzeichen`, `steuern`, `zeitraum` | wie in der Anordnung |
| `beginn` | angekündigter erster Tag |
| `grossbetrieb` | `true`, wenn das Finanzamt dich als Großbetrieb führt. Dann sind vier statt zwei Wochen Vorlauf üblich |
| `verschiebung` | `null`, oder `{"bis": "…", "grund": "…"}`, wenn du einen späteren Beginn beantragen willst |
| `mitwirkungsverlangen` | `null`, oder `vom`, `zugang` und `erfuelltAm` (Tag oder `null`). Nur für ein „qualifiziertes Mitwirkungsverlangen“ nach [§ 200a AO](https://www.gesetze-im-internet.de/ao_1977/__200a.html). So muss es im Schreiben stehen. Eine normale Bitte um Unterlagen gehört nicht hierher |

Verlangt schon die Prüfungsanordnung Unterlagen vor dem Beginn ([§ 197 Abs. 3 AO](https://www.gesetze-im-internet.de/ao_1977/__197.html)), gilt dafür der Tag aus dem Brief. Das Programm rechnet ihn nicht.

Nach der Prüfung kann eine weitere Pflicht kommen: Steckt derselbe Sachverhalt auch in einer Erklärung, die nicht geprüft wurde, musst du sie unter Umständen berichtigen ([§ 153 Abs. 4 AO](https://www.gesetze-im-internet.de/ao_1977/__153.html)). Das Programm erinnert daran, prüft es aber nicht.

## `berichtigung`

Du merkst nach der Abgabe, dass deine Erklärung falsch war.

| Feld | Bedeutung |
| --- | --- |
| `ausschluss` | [Fragen](#ausschlussfragen). Bei einem Ja hilft kein Programm: **Sprich zuerst mit einer Steuerberatung oder einem Anwalt, bevor du etwas schickst** |
| `steuer` | `einkommensteuer`, `koerperschaftsteuer`, `gewerbesteuer` oder `umsatzsteuer` (Jahreserklärung) |
| `jahr`, `abgegebenAm` | Steuerjahr und Tag der Abgabe |
| `abgabepflicht` | `false`, wenn du die Erklärung freiwillig abgegeben hast |
| `erkanntAm` | Tag, an dem du den Fehler bemerkt hast |
| `steuerWar` | durch den Fehler: `"zu-niedrig"`, `"zu-hoch"` oder `"unklar"` |
| `fehlerVon` | `"erklaerung"`, oder `"finanzamt"`, wenn deine Erklärung richtig war und nur der Bescheid falsch ist |
| `falsch`, `richtig` | was in der Erklärung stand und was richtig ist, mit Beträgen |
| `angezeigtAm` | Tag, an dem deine Anzeige beim Finanzamt ankam, oder `null` |

## `verfahren`

Beschreibt, wie du mit Belegen und Buchungen umgehst. Das Finanzamt kann danach fragen (GoBD Rz. 151).

| Feld | Bedeutung |
| --- | --- |
| `ausschluss` | [Fragen](#ausschlussfragen) |
| `gueltigAb` | erster Tag, ab dem es so läuft |
| `antworten` | deine Texte, siehe unten. `null` steht in der Vorlage als „offen“ |
| `programme` | Liste mit `name`, `version` und `wofuer` |
| `aenderungen` | Liste mit `am` und `was` |

| `antworten` | Frage |
| --- | --- |
| `taetigkeit` | Was macht der Betrieb, und wer arbeitet mit? |
| `zustaendig` | Wer sammelt Belege, wer bucht, wer prüft und wer gibt die Erklärungen ab? |
| `rechnungenSchreiben` | Womit entstehen eigene Rechnungen, und wie werden die Nummern vergeben? |
| `belegeEmpfangen` | Auf welchen Wegen kommen Belege an? |
| `belegeAblegen` | Wo liegen die Belege, und wie heißen die Dateien? |
| `papierbelege` | Was passiert mit Papier? Wird es gescannt, und was passiert mit dem Original? |
| `buchen` | Wie oft und wonach wird gebucht? Wie findet man von der Buchung zum Beleg und zurück? |
| `aendern` | Was passiert, wenn eine Buchung falsch war? |
| `kontrolle` | Wie wird geprüft, ob alles erfasst ist? |
| `sichern` | Wo und wie oft wird gesichert, und wer hat Zugriff? |
| `aufbewahren` | Wo liegen alte Jahre, und wie bleiben sie lesbar? |

Schreib auf, was wirklich passiert, nicht, was gut klingt. Ändert sich etwas, heb die alte Fassung auf.

## Vorlagen

| `--vorlage` | Braucht |
| --- | --- |
| `antwort` | `anfrage`, mit einer Antwort auf jede Frage |
| `fristverlaengerung` | `anfrage` mit `frist` und `verlaengerung` |
| `verschiebung` | `aussenpruefung` mit `verschiebung`, vor dem angekündigten Beginn |
| `anzeige` | `berichtigung`, wenn eine Anzeige nötig ist |
| `verfahrensdokumentation` | `verfahren` |

Passt eine Vorlage nicht, bricht der Befehl ab und nennt den Grund. In eckigen Klammern steht, was du selbst ergänzt.

Eine Bitte um mehr Zeit verlängert noch nichts. Erst wenn das Finanzamt zustimmt, gilt der neue Tag.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

Im Kopf:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `bank` | Der Betrieb ist eine Bank, eine Versicherung oder ein Wertpapierinstitut. Für Belege gelten dort andere Fristen (Art. 97 § 19a Abs. 3 EGAO). |
| `strafverfahren` | Es läuft ein Straf- oder Bußgeldverfahren wegen Steuern, oder die Steuerfahndung hat sich gemeldet. |
| `drittstaat` | Es geht um Kapitalerträge aus Ländern außerhalb von EU und EFTA oder um eine beherrschte Gesellschaft dort. Die Frist des Finanzamts beginnt dann oft später (§ 170 Abs. 6 und 7 AO). |

Unter `aussenpruefung`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `verrechnungspreise` | Es gibt Geschäfte mit eigenen oder nahestehenden Firmen im Ausland. Für diese Unterlagen gilt eine eigene Frist von 30 Tagen (§ 90 Abs. 4 AO). |

Unter `berichtigung`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `absicht` | Die falsche Angabe könnte Absicht oder grob leichtsinnig gewesen sein, oder es fehlten bewusst Einnahmen. Dann geht es um eine Selbstanzeige (§§ 371, 378 AO). |
| `pruefung` | Für diese Steuer und dieses Jahr ist eine Außenprüfung angekündigt oder läuft schon. |

Unter `verfahren`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `kasse` | Der Betrieb nutzt eine Registrierkasse, ein Kassenprogramm oder eine offene Ladenkasse. Dafür gelten eigene Regeln (§§ 146, 146a AO). |

<!-- fragen:ende -->
