# Die Datei für die Anlage AV

Für Riester-Verträge und das neue Altersvorsorgedepot, 2025 bis 2027. Das Programm rechnet die Zulagen, den nötigen eigenen Beitrag und was sich bei der Steuer abziehen lässt. Eine Datei gilt für die ganze Steuererklärung, bei Paaren stehen beide darin. Ob Zulage oder Abzug besser ist, rechnet für 2025 und 2026 `est` mit dieser Datei als `--anlage`, siehe [Einkommensteuerdatei](einkommensteuerdatei.md). Beamte rechnet `est` nicht. Trag dann `zuVersteuerndesEinkommen` ein.

Fertige Beispiele, der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md):

- [`anlage-av-2025.json`](../beispiel/anlage-av-2025.json): Paar mit zwei Kindern, eine Person selbst und eine nur über den Partner gefördert
- [`anlage-av-2027.json`](../beispiel/anlage-av-2027.json): Selbständige Person mit einem neuen Vertrag ab 2027

```sh
pnpm steuern anlage-av <datei>          # zum Lesen
pnpm steuern anlage-av <datei> --json   # zur Weiterverarbeitung
pnpm steuern est beispiel/familie-einkommensteuer-2025.json --anlage beispiel/familie-anlage-n-2025.json --anlage beispiel/atelier-2025.json --anlage beispiel/vermietung-2025.json --anlage beispiel/anlage-av-2025.json
```

Beträge stehen in Anführungszeichen, z. B. `"1234,56"`, Tage als `JJJJ-MM-TT`. Jedes Feld ist Pflicht. Alles Unbekannte bricht ab. Gibt es in einer Liste nichts, schreib `[]`.

## Welches Recht gilt?

| Jahr und Vertrag | Recht |
| --- | --- |
| 2025 und 2026 | altes Recht (Riester) |
| ab 2027, nur Verträge aus der Zeit vor 2027 | weiter altes Recht |
| ab 2027, mindestens ein neuer Vertrag | neues Recht, auch für die alten Verträge |
| ab 2027, alte Verträge und dem Anbieter erklärt, dass neues Recht gelten soll | neues Recht, ein Weg zurück ist nicht vorgesehen |

Das Programm entscheidet das nach `abgeschlossen` und `erklaerungNeuesRecht` (§ 52 Abs. 50a EStG). Kommt mitten im Jahr ein neuer Vertrag zu einem alten dazu, ist nicht eindeutig geregelt, ob das neue Recht für das ganze Jahr gilt. Das Programm rechnet so und zeigt die Frage als offen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format`, `jahr` | `"steuern-anlage-av/1"`, 2025 bis 2027 |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen) |
| `veranlagung` | `"einzeln"` oder `"zusammen"`, wie in der Steuererklärung |
| `zuVersteuerndesEinkommen` | `null` oder dein zu versteuerndes Einkommen ohne diesen Abzug, für einen einfachen Vergleich. `est` nimmt seinen eigenen, genauen Wert |

## `personen`

Bei `"zusammen"` beide, auch wenn nur eine Person einen Vertrag hat. Mit `est` müssen Namen und Reihenfolge dieselben sein wie in der Einkommensteuerdatei.

| Feld | Bedeutung |
| --- | --- |
| `name`, `geburtstag` | Name und Geburtstag |
| `berechtigung` | siehe unten |
| `vertraege` | je Vertrag `abgeschlossen` (Tag) und `beitrag`: selbst gezahlt im Jahr, **ohne** Zulagen. Bei Wohn-Riester nur die Tilgung |
| `einnahmenVorjahr` | nur bei eigener Förderung nach altem Recht, sonst `null`. `rentenversicherung`: beitragspflichtige Einnahmen des **Vorjahres**, laut Meldung zur Sozialversicherung. `besoldung`: Besoldung des Vorjahres |
| `bonusSchonErhalten` | `true`, wenn es den einmaligen Bonus für junge Sparer unter 25 schon früher gab |
| `erklaerungNeuesRecht` | `true`, wenn dem Anbieter bis zum Ende des Jahres erklärt wurde, dass für alle alten Verträge neues Recht gilt. Erst ab 2027 |

| `berechtigung` | Wer |
| --- | --- |
| `pflichtversichert` | in der gesetzlichen Rentenversicherung pflichtversichert, z. B. Angestellte |
| `besoldung` | Beamte und Gleichgestellte, mit Einwilligung zur Datenübermittlung |
| `selbststaendig`, `versorgungswerk` | erst nach neuem Recht gefördert |
| `mittelbar` | nur über den Partner gefördert, mit eigenem Vertrag und eigenem Mindestbeitrag: 60 € nach altem, 120 € nach neuem Recht |
| `keine` | nicht gefördert, `vertraege` ist dann `[]` |

Bist du unsicher, frag die Deutsche Rentenversicherung.

## `kinder`

| Feld | Bedeutung |
| --- | --- |
| `name`, `geboren` | mit `est` genau wie in der Einkommensteuerdatei, und alle Kinder von dort |
| `zulage` | Name der Person, die die Kinderzulage bekommt, `"andere"` für jemanden außerhalb dieser Datei oder `"keine"` |

Leben Mutter und Vater zusammen, gehört die Kinderzulage der Mutter, außer beide beantragen sie für den Vater. Bei zwei Müttern oder zwei Vätern gehört sie dem, der das Kindergeld bekommt, außer beide beantragen es anders (§ 85 Abs. 2 EStG).

## Ergebnis

- `zulageCent` sind Grund- und Kinderzulagen aller Personen. `bonusCent` steht getrennt, der Bonus zählt beim Steuervergleich nicht mit.
- `mindesteigenbeitragCent` ist nach altem Recht der Beitrag für die volle Zulage. Wurde weniger gezahlt, ist sie im selben Verhältnis gekürzt. Nach neuem Recht ist es nur der Mindestbeitrag von 120 €, darunter gibt es keine Zulage. Die volle Grundzulage gibt es dort ab 1.800 €, die volle Kinderzulage ab 300 €. `fehltCent` ist, was bis `mindesteigenbeitragCent` fehlt.
- `abzugCent` ist der höchste Abzug bei der Steuer.
- `antragBis` ist der letzte Tag für den Zulageantrag beim Anbieter. Ohne Antrag gibt es keine Zulage, auch wenn der Abzug besser ist.

In `est` steht unter `anlageAv`, was besser ist. Ist es der Abzug, mindert er das Einkommen, und die Zulage kommt zur Steuer dazu. Ist es die Zulage, ändert sich die Steuer nicht. Verglichen wird nach allen Ermäßigungen: Wäre die Steuer mit Abzug höher, entfällt er (BFH vom 09.04.2025, X R 11/21). `ermaessigungEntscheidet` ist dann `true`. Hängt das Ergebnis an einer Regel, die nicht amtlich geklärt ist, bricht `est` ab.

Die Zeilen sind für 2025 belegt. Für 2026 haben wir den Vordruck noch nicht gefunden, dort steht „offen“. Für 2027 gibt es ihn noch nicht. Deshalb sagt `abgabe` für 2027 immer Nein.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `partnerOhneAngabe` | Du bist verheiratet oder verpartnert, lebst nicht dauernd getrennt, und dein Partner steht nicht in dieser Datei. Seine Verträge und Zulagen können deinen nötigen Beitrag ändern. |
| `besondereEinnahmen` | Im Vorjahr gab es Arbeitslosengeld, Krankengeld, Kurzarbeitergeld, Altersteilzeit, Lohn für Pflege von Angehörigen, eine Ausbildung mit sehr kleinem Lohn oder einen anderen Fall, in dem die Rentenversicherung mit einem anderen Betrag rechnet als mit dem Lohn. Elterngeld zählt nicht dazu. |
| `landwirtschaft` | Jemand ist in der Alterssicherung der Landwirte versichert. |
| `erwerbsminderung` | Jemand bekommt eine Rente wegen voller Erwerbsminderung oder Geld wegen Dienstunfähigkeit. |
| `ausland` | Jemand wohnte nicht das ganze Jahr in Deutschland, war dort nicht rentenversichert oder arbeitete für eine ausländische oder zwischenstaatliche Stelle. |
| `ueberBetrieb` | Ein geförderter Vertrag läuft über den Arbeitgeber (betriebliche Altersversorgung mit Riester-Förderung). |
| `auszahlung` | Ein Vertrag wurde gekündigt oder wird schon ausgezahlt, oder Geld daraus ging in ein Haus oder eine Wohnung. |
| `abzugVerzichtet` | Für einen Vertrag soll kein Abzug bei der Steuer stattfinden, oder das wurde dem Anbieter früher so erklärt. |
| `einwilligungFehlt` | Jemand mit Besoldung oder im Versorgungswerk hat bis zum Ende des Jahres nicht eingewilligt, dass die zuständige Stelle Daten an die Zulagenstelle meldet. |
| `kindergeldGeaendert` | Das Kindergeld für ein Kind aus dieser Datei wurde für das ganze Jahr zurückgefordert, oder im Lauf des Jahres bekam es erst die eine und dann eine andere Person. |

<!-- fragen:ende -->
