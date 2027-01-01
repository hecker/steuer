# Die Feststellungsdatei

Für gemeinsame Einkünfte 2025 oder 2026: eine GbR mit Gewerbe oder freiem Beruf, oder eine vermietete Wohnung, die mehreren gehört. Das Programm teilt Gewinn oder Überschuss auf und zeigt, was in die Erklärung zur gesonderten und einheitlichen Feststellung gehört.

Was allen gemeinsam gehört, steht in einer zweiten Datei:

| Gemeinsame Einkünfte | Zweite Datei |
| --- | --- |
| Betrieb | [Buchungsdatei](buchungsdatei.md) mit `"rechtsform": "gbr"` |
| Vermietung | [Vermietungsdatei](vermietungsdatei.md) mit `"miteigentum": true` |

```sh
pnpm steuern feststellung <feststellungsdatei> --anlage <zweite datei>          # Anteile, Frist, Formularzeilen
pnpm steuern feststellung <feststellungsdatei> --anlage <zweite datei> --json   # zur Weiterverarbeitung
```

Fertige Beispiele, der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md):

- [`gbr-feststellung-2025.json`](../beispiel/gbr-feststellung-2025.json) mit [`gbr-2025.json`](../beispiel/gbr-2025.json): drei Beteiligte mit Vorabgewinn, Vergütung und eigenen Kosten
- [`vermietung-feststellung-2025.json`](../beispiel/vermietung-feststellung-2025.json) mit [`vermietung-gemeinsam-2025.json`](../beispiel/vermietung-gemeinsam-2025.json): Wohnung zu 3/4 und 1/4

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Jedes Feld ist Pflicht**, außer `keineVerguetung`. Gibt es nichts, `"0,00"`, `0`, `[]` oder `null` eintragen, so wie im Beispiel.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-feststellung/1"` |
| `jahr` | 2025 oder 2026, wie in der zweiten Datei |
| `name` | genau wie `name` der Firma in der Buchungsdatei oder `objekt` in der Vermietungsdatei |
| `art` | `gewerblich`, `freiberuflich` oder `vermietung`. Ob es ein Gewerbe ist, entscheidet das Finanzamt, nicht dieses Programm |
| `gemeinschaft` | `gbr`, oder bei Vermietung `miteigentum`: Ihr steht zusammen im Grundbuch und tretet nicht als GbR auf |
| `beteiligte` | alle Beteiligten, siehe unten |
| `keineVerguetung` | freiwillig, nur mit Betrieb: Liste der `id` von Ausgaben, die eine beteiligte Person nennen, aber nicht ihre Arbeit bezahlen, z. B. erstattete Auslagen |
| `gewerbesteuer` | nur bei `gewerblich`, siehe unten. Sonst `null` |
| `paarZusammen` | nur bei `vermietung`: `true`, wenn ihr genau zwei seid und zusammen eine Einkommensteuererklärung abgebt. Ohne Feststellungserklärung ist für euch die [Datei für mehrere Objekte](vermietungsdatei.md#mehrere-objekte) einfacher. Nehmt für eine Wohnung nur einen der beiden Wege |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Welche Fragen es gibt, hängt von `art` ab. Die Namen stehen in den Beispielen, die Bedeutung in [`format.ts`](../packages/rechenkern/src/feststellung/format.ts) |

**Eigener Laptop, Telefon, Auto:** Zu mehr als der Hälfte beruflich genutzt gehören sie steuerlich zum Betrieb ([R 4.2 EStR](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-4/inhalt.html)). Dann ist `eigeneWirtschaftsgueter` `true`, und das Programm bricht ab. Bei höchstens der Hälfte bleibt es `false`. Kosten für das Gerät selbst setzt dann niemand ab. Homeoffice geht, solange der Raum auch privat genutzt wird.

Bei `freiberuflich` kommen zwei Fragen dazu: `nichtAlleFreiberuflich` und `auchGewerblich`.

## `beteiligte`

| Feld | Bedeutung |
| --- | --- |
| `name` | Name der Person, in der Einkommensteuerdatei genau gleich |
| `anteil` | Anteil als Bruch: `{ "zaehler": 1, "nenner": 3 }`. Alle Anteile zusammen müssen genau ein Ganzes ergeben |
| `vorabgewinn` | fester Teil des Gewinns, den die Person vor der Verteilung bekommt. Er ist keine Ausgabe der GbR. Nur mit Betrieb |
| `verguetungen` | Liste der `id` von Ausgaben in der Buchungsdatei, mit denen die GbR die Arbeit dieser Person bezahlt hat. Nennt eine andere Ausgabe ihren Namen, warnen `feststellung`, `gewerbesteuer` und `est`, und `abgabe` sagt Nein, bis die Ausgabe hier oder unter `keineVerguetung` steht. Nur mit Betrieb |
| `eigeneKosten` | was die Person selbst für die Gemeinschaft bezahlt und nicht erstattet bekommen hat: `text`, `betrag`, `datum` der Zahlung und mit Betrieb `art` |
| `kilometer` | Kilometer für die Gemeinschaft mit dem privaten Auto |
| `homeofficeTage` | Tage im Homeoffice für die GbR. Nur mit Betrieb |

`art` ist eine dieser Kostenarten: `telekommunikation`, `reise`, `fortbildung`, `beratung`, `beitraege`, `edv`, `arbeitsmittel`, `uebrige`.

**Vorabgewinn oder Vergütung?** Entscheidend ist der Vertrag ([H 15.8 (3) EStH](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/b-Gewerbebetrieb-15-17/Paragraf-15/inhalt.html)):

- **Vergütung:** Die GbR zahlt für die Arbeit, auch wenn kein Gewinn da ist. Sie steht als Ausgabe in der Buchungsdatei. Das Programm rechnet sie bei der Person wieder dazu.
- **Vorabgewinn:** Die Person bekommt nur mehr vom Gewinn. In der Buchungsdatei ist die Auszahlung `privatentnahme`.

Ist der Vorabgewinn höher als der Gewinn, bricht das Programm ab.

## `gewerbesteuer`

Am besten aus beiden Bescheiden der GbR:

```json
"gewerbesteuer": { "messbetrag": "1662,00", "zuZahlen": "6814,20" }
```

Gibt es sie noch nicht, schätzt das Programm mit dem Hebesatz der Gemeinde:

```json
"gewerbesteuer": { "hebesatz": 410, "hinzurechnungenOderKuerzungen": false }
```

Das geht nur ohne Hinzurechnungen und Kürzungen, z. B. hohe Zinsen und Mieten, eigene Grundstücke oder alte Verluste. Dann schreib, dass die Steuer noch offen ist:

```json
"gewerbesteuer": { "offen": true }
```

Läuft die Frist vor den Bescheiden ab, trag `messbetrag` und `zuZahlen` aus der Gewerbesteuererklärung der GbR ein. Die Steuer und die Gewerbesteuererklärung der GbR rechnet der Befehl `gewerbesteuer` mit dieser Datei hinter `--anlage` ([Gewerbesteuerdatei](gewerbesteuerdatei.md)). Solange sie offen ist, bricht der Befehl `est` ab.

Solange die Steuer offen oder nur geschätzt ist, sagt `abgabe` zur Feststellungserklärung Nein. Eine Schätzung von 0 € hält nichts auf. Passen die Werte hier nicht zur Gewerbesteuerdatei, bricht `gewerbesteuer` ab und nennt beide.

## So rechnet das Programm

1. Gewinn laut EÜR oder Überschuss aus der Vermietung, minus Vorabgewinne. Der Rest wird nach den Anteilen verteilt.
2. Je Person: Anteil, plus Vorabgewinn, plus Vergütung, minus eigene Kosten, Kilometer (0,30 €) und Homeoffice (6 € am Tag, höchstens 1.260 €) ([§ 15 Abs. 1 Nr. 2](https://www.gesetze-im-internet.de/estg/__15.html), [§ 18 Abs. 4 EStG](https://www.gesetze-im-internet.de/estg/__18.html)).
3. Messbetrag und gezahlte Gewerbesteuer nur nach den festen Anteilen, in Prozent mit zwei Nachkommastellen ([§ 35 Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__35.html)).

**Offen:** Geht die Teilung nicht auf, bekommen die größten Reste den übrigen Cent, bei Gleichstand die Person, die zuerst in der Datei steht. Wie das Finanzamt das macht, ist nicht belegt. Für die gemeinsame Wohnung sind die Zeilen der Anlage FE-V-Objekt offen, für 2026 auch die Kennzahlen der Anlage FE-S.

## Weiter zur Einkommensteuer

Jede Person trägt den Namen in ihre [Einkommensteuerdatei](einkommensteuerdatei.md) ein, z. B. `"beteiligungen": ["Webwerk Beispiel GbR (erfunden)"]`, und hängt beide Dateien an:

```sh
pnpm steuern est <einkommensteuerdatei> --anlage <feststellungsdatei> --anlage <zweite datei>
```

Gültig ist am Ende der Feststellungsbescheid, auch wenn er von dieser Rechnung abweicht ([§ 182 Abs. 1 AO](https://www.gesetze-im-internet.de/ao_1977/__182.html)).
