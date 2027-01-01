# Die Schenkungsdatei

Eine JSON-Datei je Schenkung oder Erbfall und je Person, die etwas bekommt. Fertiges Beispiel: [`beispiel/schenkung-2026.json`](../beispiel/schenkung-2026.json).

```sh
pnpm steuern schenkung <datei>               # Steuer, Freibetrag, Frist für die Anzeige
pnpm steuern schenkung <datei> --json        # zur Weiterverarbeitung
pnpm steuern schenkung <datei> --schreiben   # Vorlage für die Anzeige an das Finanzamt
```

Auch eine geplante Schenkung lässt sich so durchrechnen: `am` darf dann in der Zukunft liegen.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`. Möglich sind Erwerbe von 2025 bis 2027.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-schenkung/1"` |
| `art` | `"schenkung"` oder `"erbfall"` |
| `von`, `an` | Schenker oder verstorbene Person, und wer etwas bekommt |
| `am` | Tag, an dem die Schenkung ausgeführt war, bei Geld meist der Eingang auf dem Konto. Im Erbfall der Todestag |
| `bekanntSeit` | Tag, an dem du davon erfahren hast. Im Erbfall Pflicht, bei einer Schenkung sonst derselbe Tag wie `am` |
| `verhaeltnis` | Was `an` für `von` ist, siehe unten |
| `urkunde` | `"keine"`, `"deutscher-notar"`, `"deutsches-nachlassgericht"` (Testament dort eröffnet) oder `"ausland"` (Notar oder Gericht im Ausland) |
| `auslandsvermoegen` | `true`, wenn etwas davon im Ausland liegt, z. B. ein Konto |
| `positionen` | Liste mit `was` und `betrag`: der Wert am Tag `am` |
| `abzuege` | Liste mit `was` und `betrag`, sonst `[]`. Bei einer Schenkung Gegenleistungen und Kosten für Notar oder Register, die du trägst. Im Erbfall Schulden, Vermächtnisse und geltend gemachte Pflichtteile |
| `fruehere` | frühere Schenkungen derselben Person, sonst `[]` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

Mögliche Werte für `verhaeltnis`: `ehepartner`, `kind` (auch Stief- und Adoptivkind), `enkel`, `enkel-elternteil-verstorben`, `urenkel`, `eltern-grosseltern`, `geschwister`, `nichte-neffe`, `stiefelternteil`, `schwiegerkind`, `schwiegereltern`, `frueherer-ehepartner`, `sonstige`. Großnichte, Großneffe, Cousin und Partner ohne Trauschein sind `sonstige`.

## Nur im Erbfall

| Feld | Bedeutung |
| --- | --- |
| `erbfallkosten` | `nachgewiesen`: Beerdigung, Grab und Abwicklung laut Belegen. `pauschale`: dein Anteil an den 15.000 €, die es ohne Belege einmal je Erbfall gibt. Das Programm nimmt den höheren Betrag |
| `geburtstag` | nur bei `kind`: Geburtstag des Kindes, für den Freibetrag bis 27 Jahre |
| `versorgungsbezuege` | bei `kind` und `ehepartner`: `true` bei Witwen-, Witwer- oder Waisenrente. Das bricht ab, weil der Wert der Rente einen Freibetrag kürzt |

## `fruehere`

Alles, was dieselbe Person derselben Person in den letzten zehn Jahren geschenkt hat.

| Feld | Bedeutung |
| --- | --- |
| `am` | Tag der früheren Schenkung |
| `wert` | Wert damals, vor dem persönlichen Freibetrag |
| `steuer` | Steuer, die dafür zu zahlen war, sonst `"0,00"` |
| `gleichesVerhaeltnis` | `false`, wenn das Verhältnis damals ein anderes war, z. B. noch nicht verheiratet |
| `davorNochMehr` | `true`, wenn es in den zehn Jahren vor dieser Schenkung weitere gab, die hier nicht stehen |
| `freibetragVerbraucht` | Freibetrag aus dem damaligen Bescheid. Pflicht bei `gleichesVerhaeltnis: false` oder `davorNochMehr: true` |
