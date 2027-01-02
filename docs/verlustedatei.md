# Die Verlustdatei

Für einen Verlust bei Einkommensteuer, Körperschaftsteuer oder Gewerbesteuer. Der Befehl zeigt drei Dinge: was aus den beiden Jahren davor zurückkommt, was ein Verzicht darauf bringt, und ob ein Verlust aus dem Bescheid in der nächsten Erklärung fehlt. Für Verluste aus 2025 bis 2027.

```sh
pnpm steuern verluste <verlustdatei>                         # Rücktrag und Verzicht im Vergleich
pnpm steuern verluste <verlustdatei> --anlage <erklärung>    # dazu der Vergleich mit dem Bescheid, --anlage mehrmals möglich
pnpm steuern verluste <verlustdatei> --json                  # zur Weiterverarbeitung
```

Fertige Beispiele: [`verluste-2026.json`](../beispiel/verluste-2026.json) (Person), [`verluste-gmbh-2026.json`](../beispiel/verluste-gmbh-2026.json) (GmbH) und [`verluste-bescheid-2025.json`](../beispiel/verluste-bescheid-2025.json) (nur Vergleich, mit `--anlage beispiel/holding-2026.json`).

## Die Regel

| | Einkommensteuer | Körperschaftsteuer | Gewerbesteuer |
| --- | --- | --- | --- |
| **Zurück** (Rücktrag) | ins Jahr davor, der Rest ins vorletzte, zusammen höchstens 1 Mio. €, bei gemeinsamer Erklärung 2 Mio. € | ebenso, 1 Mio. € | gibt es nicht |
| **Nach vorn** (Vortrag) | bis 1 Mio. € Einkünfte im Jahr voll, darüber zu 70 %, bei gemeinsamer Erklärung ab 2 Mio. € | bis 1 Mio. € voll, darüber zu 70 % | bis 1 Mio. € voll, darüber zu 60 % |
| Gesetz | [§ 10d EStG](https://www.gesetze-im-internet.de/estg/__10d.html) | [§ 8 Abs. 1 KStG](https://www.gesetze-im-internet.de/kstg_1977/__8.html) | [§ 10a GewStG](https://www.gesetze-im-internet.de/gewstg/__10a.html) |

- **Ohne Antrag** geht der Verlust zurück. Verzichten geht nur ganz.
- **Alte Bescheide** ändert das Finanzamt dafür auch dann, wenn kein Einspruch mehr geht.
- **Der Verlust geht vor den Sonderausgaben ab.** Drückt er das Einkommen unter den Grundfreibetrag, ist ein Teil ohne Wirkung verbraucht.
- **Abgezogen wird später nur, was festgestellt ist.** Der Betrag steht im Bescheid über den verbleibenden Verlust.

## Felder

Beträge stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`. Alles Unbekannte bricht ab.

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-verluste/1"` |
| `name` | Person, Paar oder Gesellschaft |
| `art` | `person` oder `gesellschaft` (GmbH, UG, Holding) |
| `festgestellt` | Bescheide über Verluste, siehe unten, oder `[]` |
| `ruecktrag` | das Verlustjahr, siehe unten, oder `null`, wenn es nur um den Vergleich geht |

### `festgestellt`

Je Bescheid ein Eintrag. Mit `--anlage` vergleicht das Programm ihn mit der Erklärung des nächsten Jahres: mit Einkommensteuerdatei, Gewerbesteuerdatei, Abschlussdatei oder Holdingdatei.

| Feld | Bedeutung |
| --- | --- |
| `steuer` | `einkommensteuer`, `koerperschaftsteuer` oder `gewerbesteuer` |
| `person` | nur bei der Einkommensteuer: Name wie in der Einkommensteuerdatei. Bei Paaren hat jede Person ihren eigenen Verlust |
| `zumEnde` | Jahr, zu dessen Ende der Verlust festgestellt ist, z. B. `2025` für „zum 31.12.2025“ |
| `betrag`, `bescheidVom` | aus dem Bescheid |

### `ruecktrag`

| Feld | Bedeutung |
| --- | --- |
| `verlustjahr` | 2025 bis 2027 |
| `veranlagung` | nur bei Personen: `einzeln` oder `zusammen`, in allen Jahren gleich |
| `verlust` | Person: so weit liegt der Gesamtbetrag der Einkünfte unter null, in der Ausgabe von `est` „neuerVerlustCent“. Gesellschaft: „Einkommen vor Verlustabzug“ aus dem Abschluss, ohne Minus. Steuern der Gesellschaft sind dort schon wieder hinzugerechnet, auch die für frühere Jahre |
| `vortragJahresbeginn` | schon festgestellter Verlust am Anfang des Verlustjahres, sonst `"0,00"` |
| `gewerbe` | `verlust` und `vortragJahresbeginn` bei der Gewerbesteuer, oder `null` |
| `vorjahre` | die beiden Jahre vor dem Verlust, aus den Steuerbescheiden |
| `erwartet` | deine Annahmen für spätere Jahre bis 2027: `jahr`, `gesamtbetrag`, `zuVersteuern`, jeweils ohne Verlust. Ohne Annahme `[]`. Dann rechnet das Programm nur den Rücktrag und sagt, ab wann sich der Verzicht lohnt |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

**Je Vorjahr:**

| Feld | Bedeutung |
| --- | --- |
| `jahr`, `bescheidVom` | Datum des Steuerbescheids. Fehlt er noch, `null` |
| `gesamtbetrag` | Gesamtbetrag der Einkünfte |
| `abgezogeneVerluste` | dort schon abgezogene Verluste, sonst `"0,00"` |
| `zuVersteuern` | zu versteuerndes Einkommen |
| `steuer`, `solidaritaetszuschlag` | festgesetzt, nicht was noch zu zahlen war |
| `ermaessigungHaushalt` | nur bei Personen: Abzug für Hilfe im Haushalt und Handwerker |

Das Programm rechnet die Steuer jedes Vorjahres nach. Kommt etwas anderes heraus als im Bescheid, bricht es ab: Dann steckt dort etwas, das der Rücktrag mit verändert, z. B. Elterngeld oder angerechnete Gewerbesteuer.

## Was das Programm annimmt

- **Der Höchstbetrag gilt einmal für beide Vorjahre zusammen.** Ausdrücklich steht das nicht im Gesetz.
- **Zwei Verluste in einem Vorjahr:** Ist dort schon einer abgezogen und hat der neue nicht ganz Platz, bricht es ab. Welcher zuerst zählt, haben wir amtlich nicht gefunden.
- **Erwartete Jahre** rechnet es nach dem Tarif, der heute gilt.

Was aus Verlusten wird, wenn sich die Gesellschafter ändern, rechnet die [Beteiligungsdatei](beteiligungsdatei.md), beim Verkauf die [Verkaufsdatei](verkaufsdatei.md), bei der Auflösung die [Liquidationsdatei](liquidationsdatei.md).

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `eigeneVerrechnung` | Im Verlust steckt einer mit eigenen Regeln: aus Kapitalerträgen, privaten Verkäufen wie Krypto oder Immobilien, sonstigen Leistungen, Termingeschäften, Steuerstundungsmodellen oder dem Ausland. Er darf nur mit Gewinnen derselben Art verrechnet werden und gehört nicht hierher. |
| `weitererVerlust` | In einem der Vorjahre soll noch ein anderer Verlust abgezogen werden, der nicht im Bescheid steht. |

Dazu bei `person`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `veranlagungGewechselt` | Ihr habt in den Jahren der Datei geheiratet oder euch getrennt, ein Partner ist gestorben, oder ihr wart nicht in jedem Jahr gleich veranlagt (§ 62d EStDV). |
| `kapitalImBescheid` | In einem der Jahre stehen Kapitalerträge im Steuerbescheid. Hat die Bank die Steuer einbehalten und stehen sie nicht im Bescheid, ist die Antwort false. |
| `freibetragOderRiester` | In einem der Vorjahre hat das Finanzamt Kinderfreibeträge oder Riester-Beiträge vom Einkommen abgezogen. |

Dazu bei `gesellschaft`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `gesellschafterwechsel` | Seit Beginn des ersten Jahres in der Datei oder in den fünf Jahren davor sind zusammen mehr als 50 % der Anteile übergegangen oder neu ausgegeben worden. Was dann wegfällt, rechnet der Befehl „beteiligungswechsel“ (§ 8c KStG). |
| `aufloesung` | Die Gesellschaft ist aufgelöst. Dafür gibt es den Befehl „liquidation“. |
| `sonderfall` | Es gibt einen Gewinnabführungsvertrag, eine Umwandlung, ein Geschäftsjahr, das nicht das Kalenderjahr ist, oder einen Verlustvortrag nach § 8d KStG. |

<!-- fragen:ende -->
