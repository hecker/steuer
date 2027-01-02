# CSV von Depot, Broker oder Börse einlesen

`depotimport` liest Käufe, Verkäufe und Erträge aus einer CSV-Datei. Du bekommst zuerst eine Vorschau und dazu den fertigen Abschnitt für die [Anlage KAP](anlage-kap-datei.md), die [Kryptodatei](kryptodatei.md) oder das Depot der [Holding](holdingdatei.md). Der Befehl ändert keine Datei und geht nicht ins Netz. Einfügen tust du selbst.

```sh
pnpm steuern depotimport beispiel/depotimport/auslandsdepot-2026.json --auszug beispiel/depotimport/auslandsdepot-2026.csv
```

Mehrere Dateien gehen zusammen: `--auszug` für jede wiederholen. Mit `--json` kommt dasselbe Ergebnis für Programme, der Abschnitt steht dort unter `abschnitt`.

**Jede Zeile zählt.** Das Ergebnis nennt jede Zeile der CSV genau einmal: übernommen, nicht nötig (mit Grund) oder von Hand (mit deinem Grund). Ist eine Spalte, eine Buchungsart oder ein Wertpapier unbekannt, gibt es kein Ergebnis, sondern eine Liste mit allem, was fehlt.

## Welche Dateien gehen?

| `quelle` | Datei | Aufbau laut |
| --- | --- | --- |
| `portfolio-performance` | Portfolio Performance, Export der Buchungen eines **Kontos** oder Depots als CSV, deutsch oder englisch | [Handbuch](https://help.portfolio-performance.info/de/reference/file/export/) |
| `kraken-trades` | Kraken, Export „Trades“ | [Hilfeseite](https://support.kraken.com/articles/360001184886-how-to-interpret-trades-history-fields) |
| `spalten` | jede andere CSV. Du ordnest die Spalten einmal zu, die Zuordnung bleibt in deiner Datei | dir |

Für Trade Republic, Scalable Capital, Interactive Brokers, Coinbase und Bitpanda haben wir keine veröffentlichte Liste der Spaltennamen gefunden. Das Programm rät sie nicht, dort nimmst du `spalten`.

PDF und Excel gehen nicht. Excel-Dateien kannst du als CSV speichern.

## Die Depotangaben

Eine JSON-Datei je Depot, Beispiele liegen in [`beispiel/depotimport`](../beispiel/depotimport). Leg sie zu deinen Steuerunterlagen, außerhalb dieses Projekts. Im nächsten Jahr reicht es meist, das Jahr und neue Wertpapiere zu ergänzen. Fang den Dateinamen nicht mit `buchungen`, `holding` oder `anteilstausch` an, sonst hält die App sie für eine andere Datei und meldet einen Fehler.

| Feld | Bedeutung |
| --- | --- |
| `format` | `"depotangaben/1"` |
| `ziel` | `anlage-kap`: ausländisches Depot einer Privatperson. `krypto`: private Kryptowerte. `holding`: Depot der GmbH oder UG. `bescheinigung`: deutsches Depot, nur Vergleich mit der Jahressteuerbescheinigung |
| `quelle` | siehe oben |
| `jahr` | Steuerjahr. Nicht bei `krypto`, dort zählen alle Jahre |
| `depot` | Name des Depots oder der Wallet, so wie er in der Zieldatei stehen soll |
| `wertpapiere` | siehe unten. Nicht bei `kraken-trades` und `bescheinigung` |
| `selbst` | freiwillig: Zeilen, die du von Hand einträgst |

### `wertpapiere`

| Feld | Bedeutung |
| --- | --- |
| `kennung` | ISIN, WKN, Kürzel oder Name, genau wie in der CSV |
| `name` | Name für die Zieldatei. Bei der Holding derselbe wie dort unter `wertpapiere`, bei Krypto das Kürzel, z. B. `BTC` |
| `art` | `aktie`, `fonds` oder `krypto`. Was es ist, entscheidest du, das Programm rät nicht nach dem Namen |
| `sitz` | nur bei Aktien: `inland` oder `ausland`, je nach Sitz der Firma |
| `quellensteuerSatz` | nur bei Aktien und bei der Anlage KAP auch bei Fonds, nötig bei einbehaltener ausländischer Steuer: So viel Prozent erlaubt das Steuerabkommen. Der Satz steht in der [Übersicht des BZSt](https://www.bzst.de/SharedDocs/Downloads/DE/EU_OECD/anrechenbare_ausl_quellensteuer_2026.pdf?__blob=publicationFile) |

### `selbst`

Manche Zeilen kann das Programm nicht sicher übernehmen, z. B. eine Einlieferung oder einen Tausch. Es nennt sie und bricht ab. Trägst du sie selbst in die Zieldatei ein, sag es hier, dann läuft der Rest:

```json
"selbst": [{ "datei": "kraken-trades.csv", "zeile": 5, "datum": "2026-06-10", "grund": "Tausch BTC gegen ETH, trage ich selbst ein" }]
```

Der Tag muss zur Zeile passen, so wie er in der CSV steht. So fällt auf, wenn du später eine neue CSV mit anderen Zeilen nimmst. Bei einem Storno gehören beide Zeilen hierher, das Geschäft und sein Storno.

## Ziel: Anlage KAP

Nur für Depots im Ausland, die **keine** deutsche Steuer einbehalten. Das bestätigst du mit `"deutscheSteuerEinbehalten": false`. Bei einem deutschen Depot zählt die Jahressteuerbescheinigung, nicht das einzelne Geschäft.

- Alle Käufe und Verkäufe seit dem ersten Kauf müssen dabei sein, auch aus früheren Jahren. Dividenden und Zinsen zählen nur aus dem Jahr.
- Liegt die ausländische Steuer über `quellensteuerSatz`, steht der Rest als `erstattungsanspruch` da. Deutschland rechnet ihn nicht an ([§ 32d Abs. 5 EStG](https://www.gesetze-im-internet.de/estg/__32d.html)).
- **Fonds und ETFs** stehen im Abschnitt unter `fonds`, mit Käufen, Verkäufen und Ausschüttungen für die Anlage KAP-INV. Fondsart, Preise des Vorjahres und frühere Vorabpauschalen nennt die CSV nicht. Die trägst du nach, [so geht es](anlage-kap-datei.md#fonds-im-ausländischen-depot). Vorher rechnet `anlage-kap` nicht.
- Laufende Gebühren und gezahlte Zinsen zählen privat nicht extra ([§ 20 Abs. 9 EStG](https://www.gesetze-im-internet.de/estg/__20.html)).
- **Fremde Währung:** Steht kein Kurs in der CSV, trägst du ihn ein: `"kurse": [{"waehrung": "USD", "datum": "2026-05-15", "kurs": "1,10"}]`. `kurs` ist fremdes Geld je Euro. Dazu kommt `kursquelle`. Das Programm holt keine Kurse aus dem Netz.

## Ziel: Krypto

Die Käufe und Verkäufe gehören in die Kryptodatei unter `bewegungen`, nach Zeit geordnet mit denen anderer Wallets. Nur Geschäfte gegen Euro.

Bei Kraken brauchst du zusätzlich:

| Feld | Bedeutung |
| --- | --- |
| `paare` | je Handelspaar `paar` (wie in der CSV), `wert` (was gekauft wird) und `gegen` (womit bezahlt wird), z. B. `{"paar": "XXBTZEUR", "wert": "BTC", "gegen": "EUR"}` |
| `gebuehrInEuroBezahlt` | `true`, wenn die Gebühr in Euro abgezogen wurde. Kraken zeigt sie immer in der Währung des Kurses, auch wenn sie in Krypto bezahlt wurde. Dann bricht das Programm ab |
| `ignorieren` | freiwillig: Spalten, die nicht in der Anleitung von Kraken stehen und die du nicht brauchst |

- **Kraken nennt Weltzeit (UTC).** Spät am Abend ist in Deutschland schon der nächste Tag. Das Programm rechnet um, siehe [Uhrzeit](#uhrzeit).
- Staking, Ein- und Auszahlungen stehen nicht im Export „Trades“. Die trägst du selbst ein.

## Ziel: Holding

Die Zeilen des Jahres werden zu `depot`, `bewegungen`. Nur Euro. Anleihen gehen nicht, weil Stückzinsen eigene Angaben brauchen.

- Wurde deutsche Steuer einbehalten, bestätigst du mit `"steuerbescheinigungVorhanden": true`, dass die Bescheinigung vorliegt. Ohne sie wird nichts angerechnet ([§ 36 Abs. 2 Nr. 2 EStG](https://www.gesetze-im-internet.de/estg/__36.html)).
- Steht in der CSV nur eine Summe, teilt das Programm sie auf: Kapitalertragsteuer ist die Summe geteilt durch 1,055, aufgerundet. Der Rest ist der Solidaritätszuschlag, bei dem Bruchteile eines Cents wegfallen ([§ 4 SolzG](https://www.gesetze-im-internet.de/solzg_1995/__4.html)). Beispiel: 2,63 € sind 2,50 € und 0,13 €. Vergleich die Beträge mit der Bescheinigung. Nur wenn die Bank anders rundet, weichen sie um einen Cent ab.
- Freiwillig: `steuerbescheinigung` mit `kapitalertragsteuer` und `solidaritaetszuschlag`. Dann vergleicht das Programm beides.
- Als `beleg` steht Datei und Zeile der CSV da. Die Abrechnung der Bank ersetzt das nicht, trag ihren Dateinamen ein.
- Es zählt der Handelstag, nicht der Tag der Wertstellung.

## Ziel: Bescheinigung

Für ein deutsches Depot. Trag unter `steuerbescheinigung` ein, was die Bank bescheinigt: `kapitalertragsteuer`, `solidaritaetszuschlag`, `kirchensteuer` und `auslaendischeSteuer` (angerechnete und noch nicht angerechnete zusammen). Das Programm zählt die Steuer aus der CSV und zeigt den Unterschied.

Ein Unterschied heißt nicht, dass die Bescheinigung falsch ist. Oft fehlt eine Zeile, z. B. Steuer auf die Vorabpauschale oder eine Erstattung nach Verlusten. In die Erklärung gehören die Beträge der Bescheinigung. Kapitalerträge und Aktiengewinne (Zeile 7 und 8) rechnet das Programm nicht nach.

## Eigene Zuordnung (`"quelle": "spalten"`)

Das fertige Beispiel ist [`depot-holding-2026.json`](../beispiel/depotimport/depot-holding-2026.json). Öffne die CSV in einem Texteditor und beschreib sie unter `csv`:

| Feld | Bedeutung |
| --- | --- |
| `zeichensatz`, `trennzeichen` | `utf-8` oder `windows-1252`, und `;`, `,` oder `tab` |
| `kopfzeile` | Nummer der Zeile mit den Spaltennamen |
| `schlusszeilen` | freiwillig: so viele Zeilen am Ende sind keine Geschäfte, z. B. eine Summe |
| `datum` | `TT.MM.JJJJ`, `TT/MM/JJJJ`, `MM/TT/JJJJ`, `JJJJ-MM-TT` oder `JJJJMMTT`. Eine Uhrzeit dahinter ist erlaubt |
| `dezimalzeichen` | `,` oder `.` |
| `betragIst` | `vor-abzug`: ohne Gebühren und Steuern. `nach-abzug`: was auf dem Konto ankam oder abging |
| `abzuegeMit` | wie Gebühren und Steuern in der CSV stehen: `plus` oder `minus`. Nur nötig, wenn du eine solche Spalte zuordnest |
| `waehrung` | nur wenn es keine Spalte dafür gibt, z. B. `"EUR"` |
| `zeitzone` | freiwillig: `deutsch` oder `utc`, für Uhrzeiten ohne eigene Zeitzone. Steht sie dabei, z. B. `Z`, `UTC` oder `+01:00`, gilt diese |
| `ausgefuehrt` | nur mit der Spalte `status`: alle Texte, die „ausgeführt“ heißen, z. B. `["Executed"]` |
| `kursrichtung` | nur mit `wechselkurs`: `fremd-je-euro` (1,10 Dollar je Euro) oder `euro-je-fremd` (0,91 Euro je Dollar) |
| `spalten` | welche Spalte was ist, siehe unten |
| `arten` | jeder Text aus der Spalte `art` und was er bedeutet: `kauf`, `verkauf`, `dividende` (auch Ausschüttung), `zinsen`, `gebuehr`, `steuer`, `steuererstattung` oder `geld` (Ein- und Auszahlung) |
| `ignorieren` | Spalten, die du bewusst weglässt |

Unter `spalten` sind `datum`, `art` und `betrag` Pflicht. Dazu kommen, wenn es sie gibt: `uhrzeit`, `kennung`, `stueck`, `preis`, `gebuehren`, `gebuehrenWaehrung`, `waehrung`, `wechselkurs`, `status`, `quellensteuer`, `kapitalertragsteuer`, `solidaritaetszuschlag`, `kirchensteuer`. Gibt es nur eine Spalte für alle Steuern, nimm `steuern`.

**Gibt es eine Spalte für den Status, ordne sie als `status` zu.** Sonst zählt ein stornierter Auftrag wie ein Kauf. Zeilen mit einem anderen Status als in `ausgefuehrt` stehen mit Grund unter „nicht nötig“. Schau sie an: Ein teilweise ausgeführter Auftrag kann fehlen. Eine solche Spalte unter `ignorieren` ergibt einen Hinweis, wenn das Programm sie am Namen oder Inhalt erkennt.

Ein Eurozeichen, ein Minus hinter der Zahl und ein Strich für ein leeres Feld sind erlaubt.

Ordne `preis` zu, wenn es geht: Dann prüft das Programm, ob Stück mal Preis den Betrag ergibt. So fällt eine falsche Zuordnung auf. Geht das nicht, steht „Betrag nicht nachgerechnet“ bei den Hinweisen.

Haben zwei Dateien verschiedene Spalten, wird `csv` eine Liste. Jeder Eintrag nennt dann mit `datei` den Namen seiner CSV.

## Uhrzeit

Es zählt der Tag in deutscher gesetzlicher Zeit, auch für das Steuerjahr und die Haltefrist. Nennt die CSV Weltzeit oder eine andere Zeitzone, rechnet das Programm um: im Winter eine Stunde mehr als Weltzeit, in der Sommerzeit zwei. Ist es dadurch ein anderer Tag, zeigt die Vorschau beide.

Im geschäftlichen Verkehr gilt die gesetzliche Zeit, und das ist die mitteleuropäische ([§ 1 Abs. 2](https://www.gesetze-im-internet.de/me_einhg/__1.html) und [§ 4 EinhZeitG](https://www.gesetze-im-internet.de/me_einhg/__4.html)). Dass sie auch für die Steuer zählt, ist unser Schluss daraus. Ausdrücklich steht es dort nicht, und für Geschäfte mit Staaten außerhalb des Europäischen Wirtschaftsraums gibt es in § 1 Abs. 3 eine Ausnahme. Hängt bei dir viel an einem Tag, frag das Finanzamt.

## Was geprüft wird

- **Vorzeichen:** Ein Kauf mit umgekehrtem Vorzeichen ist oft ein Storno. Das Programm zählt ihn nicht, sondern fragt.
- **Doppelte Geschäfte in zwei Dateien:** Steht dasselbe Geschäft mit demselben Tag in beiden, bricht es ab, auch wenn sie verschieden aufgebaut sind. Verglichen werden Tag, Art, Wertpapier, Stück und Betrag vor Abzügen, die Uhrzeit nur, wenn beide eine nennen.
- **Ähnliche Geschäfte in zwei Dateien** zählen beide und stehen unter „Noch offen“. Das sind zwei Fälle:
  - Am selben Tag passt nur der Betrag oder die Uhrzeit nicht.
  - Art, Wertpapier, Stück und Betrag sind gleich, die Tage liegen aber bis zu sechs Tage auseinander. Manche Dateien nennen den Handelstag oder Zahltag, andere den Tag der Buchung, und über Ostern liegen dazwischen sechs Tage. Ein größerer Abstand fällt nicht auf, sonst wäre jeder wöchentliche Sparplan verdächtig.
- **Zwei gleiche Zeilen in einer Datei** zählen beide, mit Hinweis.
- **Portfolio Performance:** Nimm nur den Export des Kontos, dort stehen auch die Dividenden.
- **Stück mal Preis** und bei fremder Währung Betrag mal Kurs, mit etwas Spielraum für gerundete Anzeigen.
- **„1.234“** kann 1234 oder 1,234 heißen. Zeigt keine andere Zahl der Datei, welches Dezimalzeichen gilt, bricht es ab.
- **Tag und Monat:** Steht das Datum mit Schrägstrichen da und kommt kein Tag nach dem 12. vor, gibt es einen Hinweis. Dann könnten Tag und Monat vertauscht sein.
- **Steuer in einer eigenen Zeile** kommt zur Dividende, wenn es am selben Tag genau eine zum selben Wertpapier gibt. Sonst fragt das Programm.

Notizen, Kontonummern und Nummern der Geschäfte stehen nicht in der Ausgabe.
