# Die Bescheiddatei

Für einen Steuerbescheid vom Finanzamt mit Datum 2025, 2026 oder 2027. Das Programm vergleicht ihn mit deiner Erklärung und rechnet, bis wann ein Einspruch möglich ist. Ob er sich lohnt, sagt es nicht.

Fertiges Beispiel: [`bescheid-2025.json`](../beispiel/bescheid-2025.json). Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

```sh
pnpm steuern bescheid <bescheiddatei>         # zum Lesen
pnpm steuern bescheid <bescheiddatei> --json  # zur Weiterverarbeitung
```

Je Bescheid eine Datei. Stehen Einkommensteuer und Soli in einem Bescheid, gehören beide in dieselbe.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format`, `name` | `"steuern-bescheid/1"`, Name für die Ausgabe |
| `jahr` | Steuerjahr, nicht das Jahr des Bescheids |
| `bescheiddatum` | Datum oben im Bescheid, z. B. `"2026-09-14"` |
| `bekanntgabe` | wie der Bescheid kam, siehe unten |
| `rechtsbehelfsbelehrung` | `true`, wenn im Bescheid steht, wie, wo und bis wann du Einspruch einlegen kannst. Meist am Ende |
| `steuern` | je Steuer: `steuer`, `erklaert`, `festgesetzt`, `bezahlt`, freiwillig `restLautBescheid` |
| `positionen` | einzelne Werte zum Vergleichen: `text`, `erklaert`, `festgesetzt`. Sonst `[]` |

Beträge stehen in Anführungszeichen, z. B. `"1234,56"`.

### `bekanntgabe`

Die Frist beginnt nicht mit dem Datum des Bescheids, sondern wenn er als bekannt gegeben gilt.

| `weg` | Dazu angeben | Gilt als bekannt gegeben |
| --- | --- | --- |
| `post-inland` | `aufgabeZurPost`: Poststempel, oder `null` | am vierten Tag nach der Aufgabe zur Post ([§ 122 Abs. 2 AO](https://www.gesetze-im-internet.de/ao_1977/__122.html)) |
| `post-ausland` | `aufgabeZurPost` | einen Monat danach |
| `elektronisch`, Bescheid aus 2025 | `benachrichtigt`: Tag der E-Mail über den Bescheid | am vierten Tag nach der Benachrichtigung |
| `elektronisch`, Bescheid ab 2026 | `bereitgestellt`: Tag, an dem er im Postfach lag | am vierten Tag nach der Bereitstellung ([§ 122a Abs. 4 AO](https://www.gesetze-im-internet.de/ao_1977/__122a.html)) |

Fällt dieser Tag auf ein Wochenende oder einen bundesweiten Feiertag, gilt der nächste Werktag. Für das Ende der Frist gilt dasselbe.

Kam der Brief später an, trag freiwillig `angekommen` ein. Das Programm bleibt beim sicheren Tag und nennt den möglichen späteren im Hinweis.

Weißt du nicht, wie der Bescheid kam, oder kam er im gelben Umschlag, bricht das Programm ab und fragt nach.

**Ab 2027** soll das Finanzamt Bescheide zu elektronisch abgegebenen Erklärungen in der Regel im Postfach bereitstellen, außer du hast die Post beantragt (§ 122a Abs. 1 und 2 AO). Sieh dort regelmäßig nach: Die Frist läuft auch, wenn du den Bescheid nicht öffnest.

### `steuern`

| Feld | Bedeutung |
| --- | --- |
| `steuer` | `einkommensteuer`, `koerperschaftsteuer`, `solidaritaetszuschlag`, `umsatzsteuer`, `gewerbesteuermessbetrag` |
| `erklaert` | was du erklärt oder das Programm vorher gerechnet hat, z. B. mit `est`, `holding`, `gmbh` oder `ust-jahr` |
| `festgesetzt` | laut Bescheid |
| `bezahlt` | Vorauszahlungen und einbehaltene Steuer laut Abrechnung im Bescheid. Beim Messbetrag weglassen |
| `restLautBescheid` | „noch zu zahlen“ laut Bescheid, eine Erstattung mit Minus. Passt es nicht zu den anderen Werten, kommt ein Hinweis |

Zu viel gezahlte Umsatzsteuer steht mit Minus. Eine Nachzahlung ist einen Monat nach der Bekanntgabe fällig. Nennt der Bescheid einen anderen Tag, gilt der.
