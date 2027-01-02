# Die Krisendatei

**Kann die Firma Rechnungen nicht mehr bezahlen, oder hat sie mehr Schulden als Vermögen? Hol dir sofort rechtlichen Rat, bevor du etwas unterschreibst oder zurückzahlst.** Für den Insolvenzantrag gibt es kurze Fristen (§ 15a InsO). Das Programm stellt nie fest, dass keine Insolvenz vorliegt.

Eine JSON-Datei je Darlehen und Ereignis: jemand verzichtet, tritt im Rang zurück, oder das Geld ist verloren. Schuldnerin ist immer eine GmbH oder UG. Beispiele: [Verzicht](../beispiel/darlehenskrise-verzicht-2026.json), [Ausfall bei der Holding](../beispiel/darlehenskrise-holding-2026.json), [Rangrücktritt](../beispiel/darlehenskrise-rangruecktritt-2027.json).

```sh
pnpm steuern darlehenskrise <datei>          # Folgen für Gesellschaft und Geldgeber
pnpm steuern darlehenskrise <datei> --json   # zur Weiterverarbeitung
```

Möglich sind Ereignisse von 2025 bis 2027. Verzicht und Rangrücktritt dürfen geplant sein.

Beträge stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`. Tage haben die Form `JJJJ-MM-TT`. Unbekannte Felder brechen ab.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-darlehenskrise/1"` |
| `gesellschaft`, `darlehen` | Namen, genauso wie in der Abschlussdatei oder Holdingdatei |
| `ereignis` | `verzicht`, `rangruecktritt` oder `ausfall` |
| `datum` | Tag des Ereignisses. Beim Ausfall der Tag, an dem feststand, dass nichts mehr kommt |
| `gewaehrtAm` | Tag der Auszahlung |
| `offenVorher` | offener Betrag kurz davor, ohne Zinsen |
| `betrag` | der Teil, um den es geht. Beim Ausfall gleich `offenVorher` |
| `geldgeber` | siehe unten |
| `krise` | nur beim Gesellschafter ab 1 % Anteil mit `mittelbar`: `false`, nicht beim Rangrücktritt, siehe unten |
| `verzicht`, `rangruecktritt`, `ausfall` | der Abschnitt zum Ereignis, siehe unten |
| `ausschluss` | Fragen mit `true` oder `false`, siehe [unten](#ausschlussfragen) |

### `geldgeber`

Immer `name` und `art`:

| `art` | Wer | Weitere Felder |
| --- | --- | --- |
| `gesellschafter` | Privatperson mit eigenen Anteilen | `hoechsterAnteil`: höchster direkter Anteil in den letzten fünf Jahren, in Prozent. `mittelbar`, siehe unten |
| `nahestehende-person` | Privatperson ohne direkte Anteile, z. B. Ehepartner eines Gesellschafters | `zinslos`, `mittelbar` |
| `holding` | GmbH oder UG mit Anteilen an der Gesellschaft | `hoechsterAnteil`: der höchste Anteil, den sie je hatte, direkt und über andere Firmen zusammen. Bis 25 % auch `nahestehend`: Steht sie jemandem nahe, der mehr als 25 % hält oder hielt? |

`mittelbar`: Hat oder hatte die Person in den letzten fünf Jahren auch Anteile über eine andere Firma, z. B. die eigene Holding? Bei `true` rechnet das Programm die Gesellschaft, nennt beim Geldgeber aber keinen Betrag und sagt, warum.

`gegenbeweis` braucht eine Holding über 25 % oder mit `nahestehend`: `true`. `ja`, `nein` oder `unklar`: Kannst du nachweisen, dass auch ein Fremder das Darlehen so gegeben oder noch nicht zurückverlangt hätte (§ 8b Abs. 3 Satz 7 KStG)?

### `krise`

| `art` | Bedeutung |
| --- | --- |
| `stehen-gelassen` | vor der Krise gegeben und in der Krise nicht zurückverlangt. Dazu `wert`: was der Betrag beim Eintritt der Krise noch wert war |
| `in-der-krise-gegeben` | erst in der Krise ausgezahlt |
| `fuer-die-krise-zugesagt` | vorher vereinbart, dass es auch in der Krise stehen bleibt |
| `teil-der-gruendungsfinanzierung` | von Anfang an wie Eigenkapital eingeplant |
| `keine` | nichts davon |
| `unklar` | dann gibt es beim Geldgeber keinen Betrag |

Außer bei `keine` und `unklar` gehört `zwischendurchErholt` dazu. Nur `false` wird unterstützt.

### `verzicht`

| Feld | Bedeutung |
| --- | --- |
| `werthaltig` | Was der Betrag an diesem Tag noch wert ist. `null`, wenn du es nicht weißt. Dann nennt das Programm nur den höchsten möglichen Gewinn |
| `nachweis` | woher der Wert kommt, z. B. Zwischenbilanz und Planung |
| `kapitalruecklage` | Geht der werthaltige Teil in die Kapitalrücklage? |
| `besserungsschein` | Lebt die Schuld wieder auf, wenn es der Gesellschaft besser geht? |
| `besserungAm` | freiwillig, der Tag, an dem sie wieder auflebte |

### `rangruecktritt`

`zahltAus` sagt, woraus die Gesellschaft nach dem Text zurückzahlen muss:

| Wert | Bedeutung | Steuerbilanz |
| --- | --- | --- |
| `auch-freies-vermoegen` | auch aus sonstigem freien Vermögen | Schuld bleibt |
| `nur-rang` | nur die Reihenfolge ändert sich, von Gewinnen steht nichts da | Schuld bleibt |
| `nur-gewinne-oder-ueberschuesse` | nur aus künftigen Gewinnen oder Überschüssen, auch aus einem Liquidationsüberschuss (was bei der Auflösung übrig bleibt) | Schuld fällt weg, der nicht werthaltige Teil ist Gewinn. Dazu `werthaltig` und `nachweis` |
| `unklar` | der Wortlaut ist nicht klar | kein Ergebnis |

### `ausfall`

`grund`:

| Wert | Zählt der Verlust schon? |
| --- | --- |
| `mangels-masse-abgelehnt`: Das Gericht hat die Insolvenz abgelehnt, weil das Geld nicht für die Kosten reicht | ja |
| `masseunzulaenglich`: Dem Insolvenzgericht ist angezeigt, dass das Geld nicht für alle Kosten reicht (§ 208 InsO) | ja |
| `beendet-ohne-rueckzahlung`: Insolvenz oder Auflösung ist beendet, die Firma macht nicht weiter | ja |
| `insolvenz-eroeffnet` | noch nicht |
| `zahlt-nicht` | noch nicht |

## Jahresabschluss

Am Ende nennt das Programm den Eintrag für die [Abschlussdatei](abschlussdatei.md#verzicht) der Gesellschaft oder für `vorgaenge` in der [Holdingdatei](holdingdatei.md). Geht das nicht, steht der Grund da.

## Ausschlussfragen

Ein `true` bricht ab.

<!-- fragen:anfang -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `sanierung` | Auch andere verzichten, z. B. Bank, Lieferanten oder Vermieter, oder der Verzicht gehört zu einem Plan, der die Firma retten soll. Dann kann der Gewinn steuerfrei sein, dafür gehen alte Verluste verloren (§ 3a EStG). |
| `geschaeftlich` | Der Verzicht hat einen geschäftlichen Grund, den auch ein Fremder gehabt hätte, z. B. eine Lieferbeziehung. Dann ist er keine Einlage. |
| `zinsen` | Der Geldgeber verzichtet auch auf offene Zinsen. Der Teil, der noch etwas wert ist, gilt bei ihm als zugeflossen (H 8.9 KStH). |
| `nichtAusgezahlt` | Der Geldgeber hat den Betrag nicht selbst in Geld ausgezahlt, z. B. weil Gehalt, Kaufpreis oder Miete stehen blieb oder er die Forderung gekauft, geerbt oder geschenkt bekommen hat. |
| `frueher` | Dasselbe Darlehen wurde früher schon ganz oder teilweise abgeschrieben, erlassen oder mit einem Rangrücktritt geändert. |
| `umwandelbar` | Es ist ein Wandeldarlehen, ein SAFE oder eine stille Beteiligung, oder Zins oder Rückzahlung hängen vom Gewinn ab. |
| `betriebsvermoegen` | Der private Geldgeber hält das Darlehen oder seine Anteile in einem Betrieb, oder es gibt eine Betriebsaufspaltung (Firma und Geldgeber teilen sich z. B. ein Grundstück und dieselben Eigentümer). |
| `sicherheit` | Es gibt eine Sicherheit, eine Bürgschaft oder jemanden, der für die Schuld einsteht. |
| `ausland` | Jemand der Beteiligten wohnt oder sitzt nicht in Deutschland. |
| `fremdwaehrung` | Das Darlehen lautet auf eine fremde Währung. |
| `andereBeteiligte` | Geldgeber oder Gesellschafter ist eine GbR, KG, Stiftung oder ein Verein, oder die Anteile liegen ganz oder zum Teil bei einem Treuhänder. |
| `anteileUebertragen` | Der Geldgeber hat seine Anteile an der Gesellschaft schon verkauft oder verschenkt, ganz oder zum Teil, oder er hat sie selbst geschenkt bekommen. |
| `finanzunternehmen` | Die Holding handelt beruflich mit Anteilen oder gehört zu einer Bank (§ 8b Abs. 7 KStG). |

<!-- fragen:ende -->
