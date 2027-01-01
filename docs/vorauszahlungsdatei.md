# Die Vorauszahlungsdatei

Eine JSON-Datei je Jahr, für 2026 und 2027. Sie enthält deine Annahmen für das Jahr und die Vorauszahlungen aus den Bescheiden. Fertige Beispiele: [`vorauszahlungen-2027.json`](../beispiel/vorauszahlungen-2027.json) mit eigenem Gewinn und [`vorauszahlungen-atelier-2026.json`](../beispiel/vorauszahlungen-atelier-2026.json) mit Gewinn aus der Buchungsdatei.

```sh
pnpm steuern vorauszahlungen <datei>                             # Steuern schätzen, Zahlungstage, Betrag je Monat
pnpm steuern vorauszahlungen <datei> --anlage <buchungsdatei>    # Gewinn und Umsatzsteuer aus den Buchungen
pnpm steuern vorauszahlungen <datei> --schreiben                 # Vorlage für die Anträge
pnpm steuern vorauszahlungen <datei> --json                      # zur Weiterverarbeitung
```

**Das Ergebnis ist eine Schätzung.** Sie ist nur so gut wie deine Annahmen. Die Steuer setzen Finanzamt und Gemeinde fest. Das Programm sendet nichts.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **Trifft ein Teil nicht zu,** schreib `null`. Weglassen bricht ab.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-vorauszahlungen/1"` |
| `jahr` | 2026 oder 2027 |
| `art` | `"person"` für Freiberufler und Einzelunternehmen, `"gesellschaft"` für GmbH und UG |
| `betrieb` | Name. Mit Buchungsdatei genau wie dort |
| `stand` | Tag, für den deine Angaben gelten, meist heute. Ab diesem Monat rechnet der Betrag zum Zurücklegen |
| `beginn` | Tag, an dem die Tätigkeit in diesem Jahr begann, sonst `null` |
| `finanzamt` | Name, für den Brief |
| `steuernummer` | für den Brief oder `null`, dann bleibt ein Platzhalter |
| `grund` | ein bis zwei Sätze, warum der Gewinn niedriger ist, oder `null` |
| `ruecklage` | So viel liegt für Steuern schon auf der Seite |
| `weitereZahlungen` | Liste mit `was`, `betrag`, `faellig`: andere Steuern, z. B. eine Nachzahlung für das Vorjahr, Kirchensteuer oder die Sondervorauszahlung. Ist etwas schon überfällig, trag `stand` als Tag ein. Sonst `[]` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

## `gewinn`

| Feld | Bedeutung |
| --- | --- |
| `bis` | letzter Tag des Monats, bis zu dem alles gebucht ist. Noch nichts gebucht: `null` |
| `bisher` | Gewinn bis dahin. `null` heißt: aus der Buchungsdatei. Das geht nur für `"person"` und nur für Jahre mit EÜR, im Moment 2026. Bei GmbH und UG: Gewinn **vor** Körperschaft- und Gewerbesteuer |
| `rest` | Gewinn für die Monate danach. Ein eigener Betrag oder `"hochrechnen"`: so viel je Monat wie bisher im Durchschnitt |

Aus der Buchungsdatei zählt das Programm den Gewinn ohne Umsatzsteuer. Beträge für das ganze Jahr, z. B. die Abschreibung, rechnet es nicht hoch. Ist das ganze Jahr gebucht, gilt der Gewinn der EÜR.

## `einkommensteuer`

Nur bei `"person"`, sonst `null`. Viele Werte stehen im letzten Einkommensteuerbescheid. Prüfe, ob sie dieses Jahr noch passen.

| Feld | Bedeutung |
| --- | --- |
| `veranlagung` | `"einzeln"` oder `"zusammen"` |
| `weitereEinkuenfte` | Liste mit `was` und `betrag`: alles außer dem Betrieb, auch vom Partner. Lohn nach Abzug der Werbungskosten, Vermietung als Überschuss. Ohne Kapitalerträge, für die schon 25 % einbehalten sind. Sonst `[]` |
| `abzuege` | alles, was danach noch abgeht: Krankenversicherung, Altersvorsorge, Spenden, Kirchensteuer und so weiter. Im Bescheid ist das der Unterschied zwischen der Summe der Einkünfte und dem Einkommen. Ohne Kinderfreibeträge |
| `davonSpendenUndAehnliches` | der Teil davon für Spenden, Kirchensteuer, Kinderbetreuung, Schulgeld, erste Ausbildung, Unterhalt und außergewöhnliche Belastungen. Bis 600 € zählt er bei den Vorauszahlungen nicht (§ 37 Abs. 3 Satz 4 EStG) |
| `lohnsteuer`, `soliVomLohn` | was der Arbeitgeber im ganzen Jahr einbehält, bei `"zusammen"` von beiden |
| `kirchensteuerpflichtig` | `true` oder `false`. Das Programm berechnet keine Kirchensteuer, weist dann aber darauf hin |
| `festgesetzt`, `soliFestgesetzt` | siehe unten |

## `koerperschaftsteuer`

Nur bei `"gesellschaft"`, sonst `null`.

| Feld | Bedeutung |
| --- | --- |
| `nichtAbziehbareKosten` | Kosten, die den Gewinn in der Buchhaltung senken, aber nicht die Steuer, z. B. 30 % der Bewirtung. Für das ganze Jahr, ohne Körperschaft- und Gewerbesteuer |
| `verlustvortrag` | laut Bescheid zum Ende des Vorjahres |
| `festgesetzt`, `soliFestgesetzt` | siehe unten |

## `gewerbesteuer`

`null` nur bei freien Berufen. Ob du ein Gewerbe hast, entscheidet das Finanzamt.

| Feld | Bedeutung |
| --- | --- |
| `gemeinde` | Name, für den Brief |
| `hebesatz` | Prozentsatz der Gemeinde in diesem Jahr, z. B. `400` |
| `verlustvortrag` | Gewerbeverlust laut Bescheid zum Ende des Vorjahres |
| `festgesetzt` | siehe unten |

## `festgesetzt` und `soliFestgesetzt`

| Feld | Bedeutung |
| --- | --- |
| `raten` | genau vier Beträge aus dem letzten Bescheid über die Vorauszahlungen, in der Reihenfolge der Zahlungstage. Nichts festgesetzt: viermal `"0,00"` |
| `gezahlt` | was davon für dieses Jahr schon bezahlt ist |

Einkommensteuer, Körperschaftsteuer und Soli sind am 10. März, Juni, September und Dezember fällig, Gewerbesteuer am 15. Februar, Mai, August und November. Fällt der Tag auf ein Wochenende oder einen Feiertag, gilt der nächste Werktag.

## `umsatzsteuer`

`null`, wenn du keine Voranmeldungen abgibst.

| Feld | Bedeutung |
| --- | --- |
| `voranmeldung` | `"monat"` oder `"quartal"` |
| `dauerfristverlaengerung` | `true` oder `false` |
| `erwartet` | Liste mit `zeitraum` (`2027-Q3` oder `2027-07`) und `betrag`: Umsatzsteuer nach Abzug der Vorsteuer. Erwartest du eine Erstattung, mit Minus. Nötig ist jeder Zeitraum, dessen Zahlungstag noch kommt. Mit Buchungsdatei kommen die gebuchten Zeiträume von dort |

## So rechnet das Programm den Betrag je Monat

- Zurückgelegt wird am Anfang jedes Monats, zum ersten Mal im Monat von `stand`.
- Der Betrag reicht für jede Zahlung an ihrem Tag. Eine hohe Zahlung im nächsten Monat macht ihn also größer.
- Nachzahlungen nach dem Steuerbescheid und Umsatzsteuer, die erst im neuen Jahr fällig ist, sollen Ende Dezember da sein.
- Es zählen die Vorauszahlungen, die jetzt festgesetzt sind. Auch nach einem Antrag gelten sie, bis ein neuer Bescheid da ist.
- Erstattungen zieht das Programm nicht ab.

## Der Antrag

Eine Vorlage gibt es nur für Vorauszahlungen, die nach deiner Schätzung zu hoch sind. Bei der Einkommensteuer und Körperschaftsteuer geht sie an das Finanzamt, bei der Gewerbesteuer an Gemeinde und Finanzamt. In „Mein ELSTER“ gibt es dafür auch das Formular „Antrag auf Anpassung von Vorauszahlungen“. Seinen Inhalt haben wir nicht geprüft.

Möglich ist die Anpassung bis 15 Monate nach Ende des Jahres (§ 37 Abs. 3 Satz 3 EStG, § 19 Abs. 3 GewStG). Ob Finanzamt und Gemeinde dem Antrag folgen, entscheiden sie.
