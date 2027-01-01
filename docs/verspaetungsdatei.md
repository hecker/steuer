# Die Verspätungsdatei

Für alles, was zu spät ist: Steuererklärungen, Steuerzahlungen und die Offenlegung eines Jahresabschlusses. Fertiges Beispiel: [`beispiel/verspaetet-2024.json`](../beispiel/verspaetet-2024.json).

```sh
pnpm steuern verspaetet <datei>                       # Termine, Zuschläge, Zinsen, Stand heute
pnpm steuern verspaetet <datei> --json                # zur Weiterverarbeitung, mit allen Vorlagen
pnpm steuern verspaetet <datei> --vorlage einspruch   # Brief zum Ausfüllen
```

Vorlagen: `einspruch`, `aussetzung`, `stundung`, `erlass` (nur für Säumniszuschläge), `fristverlaengerung`. Passt eine nicht, nennt das Programm den Grund. Ob ein Antrag Erfolg hat, sagt es nicht.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **`null` heißt: noch nicht geschehen.** Das Feld wegzulassen bricht ab, damit nichts vergessen wird.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-verspaetet/1"` |
| `name` | Person oder Firma |
| `erklaerungen` | je Steuer und Jahr ein Eintrag, sonst `[]` |
| `zahlungen` | je verspäteter oder offener Zahlung ein Eintrag, sonst `[]` |
| `offenlegung` | nur bei GmbH und UG, sonst `null` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

## `erklaerungen`

| Feld | Bedeutung |
| --- | --- |
| `steuer` | `einkommensteuer`, `koerperschaftsteuer`, `umsatzsteuer` (Jahreserklärung), `gewerbesteuermessbetrag` |
| `jahr` | Steuerjahr, 2020 bis 2026 |
| `frist` | woher der Abgabetag kommt, siehe unten |
| `fristBis` | Abgabetag laut Finanzamt. Nur bei `angeordnet`, `verlaengert` und `aufgefordert` |
| `eingegangenAm` | Tag, an dem die Erklärung beim Finanzamt einging, oder `null` |
| `festgesetzt` | Steuer laut Bescheid, bei einer Schätzung die geschätzte. Ohne Bescheid das Ergebnis von `est`, `ust-jahr`, `holding` oder `gmbh`. Unbekannt: `null`. Ohne Soli und Kirchensteuer |
| `vorauszahlungen` | festgesetzte Vorauszahlungen für dieses Jahr. Bei der Umsatzsteuer die Summe der Voranmeldungen, mit Minus bei Erstattung |
| `abzugsbetraege` | einbehaltene Lohnsteuer und Kapitalertragsteuer, die angerechnet wird. Bei der Umsatzsteuer weglassen |
| `vorabGezahlt` | `true`, wenn du vor dem Bescheid freiwillig gezahlt hast. Zinsen sind dann nur ein Höchstbetrag |
| `bescheid` | erster Bescheid für dieses Jahr, oder `null` |

Beim Messbetrag `festgesetzt`, `vorauszahlungen`, `abzugsbetraege` und `vorabGezahlt` weglassen.

| `frist` | Wann |
| --- | --- |
| `gesetzlich` | du machst die Erklärung selbst |
| `steuerberatung` | eine Steuerberatung oder ein Lohnsteuerhilfeverein ist mit der Erklärung beauftragt |
| `angeordnet` | das Finanzamt hat die Erklärung von einer Steuerberatung früher angefordert (§ 149 Abs. 4 AO) |
| `verlaengert` | das Finanzamt hat die Frist verlängert |
| `aufgefordert` | du konntest davon ausgehen, keine Erklärung abgeben zu müssen, und wurdest dann dazu aufgefordert |

Eine Erinnerung an eine Erklärung, die du ohnehin abgeben musst, ist keine dieser Arten. Dann gilt `gesetzlich`.

### `bescheid`

| Feld | Bedeutung |
| --- | --- |
| `bescheiddatum` | Datum oben im Bescheid, 2025 bis 2027 |
| `bekanntgabe` | wie der Bescheid kam, wie in der [Bescheiddatei](bescheiddatei.md#bekanntgabe) |
| `rechtsbehelfsbelehrung` | `true`, wenn im Bescheid steht, wie und bis wann du Einspruch einlegen kannst |
| `geschaetzt` | `true`, wenn das Finanzamt geschätzt hat, oft mit dem Hinweis „§ 162 AO“ |
| `vorbehalt` | `true`, wenn dort „unter Vorbehalt der Nachprüfung“ oder „§ 164 AO“ steht |
| `einspruchAm` | Tag, an dem dein Einspruch beim Finanzamt einging, oder `null` |

## `zahlungen`

| Feld | Bedeutung |
| --- | --- |
| `steuer` | `einkommensteuer`, `koerperschaftsteuer`, `solidaritaetszuschlag`, `umsatzsteuer`, `lohnsteuer`, `gewerbesteuer` |
| `betrag` | was am Fälligkeitstag offen war, ohne Zuschläge und Zinsen |
| `faelligAm` | Tag laut Bescheid oder Gesetz. Ein Wochenende verschiebt das Programm selbst |
| `grundlage` | `bescheid` oder `anmeldung` (Umsatzsteuer und Lohnsteuer) |
| `angemeldetAm` | nur bei `anmeldung`: Tag, an dem sie beim Finanzamt einging |
| `weg` | `ueberweisung` oder `lastschrift` |
| `gezahltAm` | Tag, an dem das Geld beim Amt einging, nicht der Tag deiner Überweisung. Noch offen: `null` |

## `offenlegung`

| Feld | Bedeutung |
| --- | --- |
| `stichtag` | letzter Tag des Geschäftsjahres |
| `groesse` | `kleinst-hinterlegung` (kleinste Gesellschaft, Bilanz nur hinterlegt), `klein`, `mittel-gross` |
| `offengelegtAm` | Tag, an dem alle Unterlagen vollständig übermittelt waren, oder `null` |
| `androhung` | `zugestelltAm` und `betrag` laut Schreiben des Bundesamts für Justiz, ohne dessen Kosten. Sonst `null` |
| `festsetzung` | `datum` und `zugestelltAm` der Entscheidung über das Ordnungsgeld, sonst `null` |

## Was offen bleibt

- **Muss oder darf:** Bis zu einem festen Tag entscheidet das Finanzamt, ob es einen Verspätungszuschlag gibt. Dann zeigt das Programm 0 € und den Betrag nach dem Gesetz, keinen Wert dazwischen.
- **Monatsende am Wochenende:** Ob ein angefangener Monat dann erst nach dem nächsten Werktag zählt, ist nicht belegt. Das Programm zählt den Monat und weist darauf hin.
- **Voranmeldung zu spät:** Das Gesetz nennt keinen Satz. Der Betrag bleibt offen.
