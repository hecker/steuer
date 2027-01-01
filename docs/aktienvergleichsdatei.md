# Die Datei für den Aktienvergleich

Kleine Aktienpakete privat halten oder in einer eigenen Holding-GmbH? Das Programm rechnet beide Wege mit deinen Annahmen, Jahr für Jahr. Fertiges Beispiel: [`beispiel/aktienvergleich-2027.json`](../beispiel/aktienvergleich-2027.json).

```sh
pnpm steuern aktienvergleich <datei>
pnpm steuern aktienvergleich <datei> --json   # zur Weiterverarbeitung
```

**Es ist eine Rechnung mit Annahmen, keine Empfehlung.** Niemand kennt künftige Kurse, Dividenden und Gesetze.

## Felder

Beträge und Prozentsätze stehen in Anführungszeichen: `"200000,00"`, `"4,5"`. Alles Unbekannte bricht ab.

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-aktienvergleich/1"` |
| `name` | Name der Person |
| `startjahr` | erstes Jahr, zurzeit nur `2027` |
| `jahre` | Dauer in Jahren, 1 bis 40. Am Ende wird alles verkauft. |
| `anlagebetrag` | eigenes, schon versteuertes Geld zu Beginn, höchstens 10 Millionen € |
| `hoechsteBeteiligung` | größter Anteil an einer einzelnen Firma in Prozent. Ab 1 % bricht das Programm ab. |
| `dividende` | Annahme: Dividende je Jahr in Prozent vom Wert am Jahresanfang |
| `kursentwicklung` | Annahme: Kursänderung je Jahr in Prozent, auch mit Minus |
| `holding.hebesatz` | Hebesatz der Gewerbesteuer am Sitz der Holding, mindestens 280 |
| `holding.laufendeKosten` | Kosten je Jahr, z. B. Buchhaltung, Abschluss, IHK, Konto |
| `holding.gruendungskosten` | einmalige Kosten. Gibt es die Holding schon, `"0,00"`. |
| `freierPauschbetrag` | Teil des Sparer-Pauschbetrags einer Person, den andere Geldanlagen nicht brauchen, höchstens `"1000,00"` |
| `ausschluss` | Fragen mit `true` oder `false`. Bei `true` bricht das Programm ab. |

Die Fragen unter `ausschluss`: `fonds`, `auslaendischeAktien`, `keineAktien`, `finanzunternehmen`, `andereEinkuenfteHolding`, `geldAusEigenerGmbh`, `kredit`, `kirchensteuer`, `andereVerluste`, `wegzug`. Die genaue Bedeutung zeigt `pnpm steuern umfang`.

## So rechnet das Programm

**Gleiches Geld auf beiden Wegen.** Die Holding bekommt das Geld als Einlage. Reicht ihre Dividende nicht für Kosten und Steuern, legt der Gesellschafter nach. Privat wird dann gleich viel zusätzlich angelegt.

| | Privat | Holding |
| --- | --- | --- |
| Dividende | 25 % und Solidaritätszuschlag nach dem Pauschbetrag | voll steuerpflichtig für Körperschaftsteuer und Gewerbesteuer, weil die Beteiligung unter 10 % liegt ([§ 8b Abs. 4 KStG](https://www.gesetze-im-internet.de/kstg_1977/__8b.html)) |
| Gewinn aus dem Verkauf | 25 % und Solidaritätszuschlag nach dem Pauschbetrag | nur 5 % sind steuerpflichtig (§ 8b Abs. 2 und 3 KStG) |
| Verlust aus dem Verkauf | mindert nur Gewinne aus Aktien | mindert keine Steuer |
| Laufende Kosten | keine | abziehbar. Ein Verlust geht ins nächste Jahr. |

Die Körperschaftsteuer sinkt nach geltendem Recht von 15 % (2027) auf 14, 13, 12, 11 und ab 2032 auf 10 % ([§ 23 KStG](https://www.gesetze-im-internet.de/kstg_1977/__23.html)). Stand ist der 01.01.2027.

**Zwei Ergebnisse für die Holding:**

- **Bleibt in der Holding:** Das Geld liegt nach dem Verkauf in der Firma und kann dort neu angelegt werden.
- **Am Ende privat:** Die Holding zahlt alles aus. Der Gewinn wird mit 25 % und Solidaritätszuschlag versteuert. Die Einlagen kommen steuerfrei zurück, wenn sie im Einlagekonto festgestellt sind ([§ 27 KStG](https://www.gesetze-im-internet.de/kstg_1977/__27.html)).

Vergleich privat immer mit „Am Ende privat“. „Bleibt in der Holding“ ist noch nicht dein eigenes Geld.

**Rundung:** Werte und Dividenden kaufmännisch auf Cent. Körperschaftsteuer und Messbetrag werden auf volle Euro abgerundet, der Gewerbeertrag auf volle 100 €.

## Nicht gerechnet

Liegt das Geld noch in einer eigenen GmbH, kommt es bei einer Ausschüttung an eine Holding mit mindestens 15 % Anteil fast ohne Steuer an, privat erst nach Steuer. Das verschiebt das Ergebnis stark. Das Programm rechnet diesen Fall nicht und bricht ab. Ebenso fehlen Fonds, ausländische Aktien mit Quellensteuer und alles, was `pnpm steuern umfang` nennt.
