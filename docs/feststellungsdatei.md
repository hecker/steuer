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
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Welche Fragen es gibt, hängt von `art` ab. Die Fragen stehen [unten](#ausschlussfragen) |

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

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `andereGesellschaft` | Es geht um eine KG, GmbH & Co. KG, OHG, Partnerschaftsgesellschaft, stille Gesellschaft, Erbengemeinschaft oder eine Gesellschaft nach ausländischem Recht. |
| `andereBeteiligte` | Beteiligt ist jemand, der minderjährig ist, im Ausland wohnt, seinen Anteil für andere hält oder keine natürliche Person ist, z. B. eine GmbH oder eine andere GbR. |
| `wechsel` | Im Jahr kam jemand dazu, ging oder starb, oder die Anteile haben sich geändert. Habt ihr die Gemeinschaft erst im Jahr gegründet und seid seitdem alle dabei, ist das kein Wechsel. |
| `andereVerteilung` | Gewinn und Verlust werden nicht alle nach demselben festen Anteil verteilt, z. B. nach Umsatz, Gewinnstufen oder mit verzinstem Kapital, oder Verluste trägt nur ein Teil von euch. Ein fester Vorabgewinn in einer GbR mit Betrieb zählt hier nicht. |
| `rueckwirkend` | Die Verteilung wurde erst nach Beginn des Jahres für das ganze Jahr vereinbart oder geändert (H 15.8 (3) EStH). |
| `anteilUebernommen` | Jemand hat seinen Anteil gekauft, geerbt, geschenkt bekommen oder dafür etwas anderes als Geld eingebracht, z. B. einen Betrieb, ein Auto oder Geräte. |
| `besondereEinkuenfte` | Die Gemeinschaft hatte Kapitalerträge, Spenden, Einkünfte aus dem Ausland, Anteile an anderen Firmen oder einbehaltene Steuern. |

Dazu bei `freiberuflich` und `gewerblich`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `angehoerige` | Beteiligte sind miteinander verwandt, z. B. Eltern und Kinder oder Geschwister. Dann prüft das Finanzamt, ob die Verteilung angemessen ist (H 15.9 EStH). Ehe- und Lebenspartner zählen hier nicht. |
| `eigeneWirtschaftsgueter` | Jemand überlässt der GbR eigene Räume, Grundstücke, Fahrzeuge, Geräte oder Rechte, hat ihr Geld geliehen oder seinen Anteil mit einem Kredit bezahlt. Auch kostenlos. Nicht gemeint sind ein eigener Laptop, ein Telefon oder ein Auto, die höchstens zur Hälfte beruflich genutzt werden (R 4.2 (1) und (2) EStR), und Homeoffice in einem Raum, der auch privat genutzt wird. |
| `besondereKosten` | Jemand will eigene Kosten für die GbR absetzen, für die es eigene Regeln gibt: Auto im Betrieb, Arbeitszimmer, Geräte und Möbel, Zinsen, Essen auf Reisen, Bewirtung, Geschenke oder Wege zwischen Wohnung und Betrieb. |

Dazu bei `freiberuflich`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `nichtAlleFreiberuflich` | Nicht alle Beteiligten arbeiten selbst in einem freien Beruf und eigenverantwortlich in der GbR mit. Dann hat die ganze GbR ein Gewerbe (H 15.6 EStH). |
| `auchGewerblich` | Die GbR hatte auch gewerbliche Umsätze, z. B. aus dem Verkauf von Waren, auch kleine. Ob dann alles gewerblich ist, hängt von Grenzen ab (H 15.8 (5) EStH). |

Dazu bei `vermietung`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `auchBetrieb` | Die Gemeinschaft hat neben der Vermietung einen Betrieb. |
| `mehrereObjekte` | Der Gemeinschaft gehören weitere vermietete Häuser oder Wohnungen. |
| `selbstGenutzt` | Jemand von euch wohnt im Haus oder mietet dort etwas, auch nur einen Teil. |
| `verschiedenErworben` | Ihr habt eure Anteile zu verschiedenen Zeiten oder zu verschiedenen Preisen bekommen. Dann hat jeder eine eigene Abschreibung. |
| `verwaltungBezahlt` | Jemand von euch bekommt Geld dafür, dass er die Vermietung verwaltet. |

<!-- fragen:ende -->
