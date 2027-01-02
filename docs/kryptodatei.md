# Die Kryptodatei

Eine JSON-Datei je Person mit allen Bewegungen ihrer privaten Kryptowerte, vom ersten Kauf an. Fertiges Beispiel: [`beispiel/krypto-2026.json`](../beispiel/krypto-2026.json).

```sh
pnpm steuern krypto <datei> --jahr 2026          # auch 2025
pnpm steuern krypto <datei> --jahr 2026 --json   # zur Weiterverarbeitung
```

Grundlage sind [§ 22 Nr. 3](https://www.gesetze-im-internet.de/estg/__22.html) und [§ 23 EStG](https://www.gesetze-im-internet.de/estg/__23.html) und das [BMF-Schreiben vom 06.03.2025](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.html).

**Ab 2027 bricht `krypto` ab.** Das Bundesfinanzministerium will die Haltefrist für neu gekaufte Kryptowerte abschaffen. Nach Stand 01.01.2027 ist das ein [Entwurf](https://www.bundesfinanzministerium.de/Content/DE/Gesetzestexte/Gesetze_Gesetzesvorhaben/Abteilungen/Abteilung_IV/21_Legislaturperiode/2026-09-30-Reform-Besteuerung-Kryptowerte-PV/0-Gesetz.html), kein Gesetz. Einen Vergleich mit Annahmen, privat oder in der Holding, rechnet [`aktienvergleich`](aktienvergleichsdatei.md) nach geltendem Recht.

**Viele Käufe und Verkäufe?** [`depotimport`](depotimport.md) macht aus einer CSV der Börse die Einträge für `bewegungen`.

## Grundregeln

- **Beträge** in Euro stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Mengen** stehen in Anführungszeichen, mit höchstens 18 Nachkommastellen: `"0,025"`. Das Programm rundet sie nie.
- **Tage** haben die Form `JJJJ-MM-TT`. Es gilt der Zeitpunkt, den die Börse oder die Wallet zeigt.
- **Reihenfolge:** Die Bewegungen stehen nach Zeit geordnet, auch innerhalb eines Tages.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen. Fehlt zu einem Verkauf der Kauf, gibt es kein Ergebnis.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-krypto/1"` |
| `name` | Name der Person |
| `methode` | `"fifo"`: Zuerst Gekauftes gilt als zuerst verkauft. `"durchschnitt"`: Die Kosten sind der Durchschnitt des Bestands, die Haltefrist folgt trotzdem FiFo (Rn. 61). Die Methode gilt für die ganze Datei. |
| `aeltesteBestaetigt` | freiwillig, nur `true`: gilt für alle Umbuchungen eines Teils, siehe [unten](#so-rechnet-das-programm) |
| `jahre` | Angaben je Steuerjahr, siehe unten |
| `bewegungen` | alle Käufe, Verkäufe und so weiter |
| `ausschluss` | Fragen mit `true` oder `false`. Bei `true` bricht das Programm ab. Die Fragen stehen [unten](#ausschlussfragen) |

## `jahre`

Die Freigrenzen gelten für alles zusammen, nicht nur für Krypto. Deshalb braucht das Programm für das gefragte Jahr:

| Feld | Bedeutung |
| --- | --- |
| `jahr` | Steuerjahr |
| `andereVeraeusserungen` | Gewinn oder Verlust aus allen anderen steuerbaren privaten Verkäufen, z. B. Gold innerhalb eines Jahres oder eine Immobilie ([Immobilienverkaufsdatei](immobilienverkaufsdatei.md)). Ein Verlust steht mit Minus da. |
| `andereLeistungen` | Überschuss aus anderen Leistungen nach § 22 Nr. 3 EStG, z. B. einer gelegentlichen Vermittlung |
| `werbungskostenZufluesse` | Kosten, die direkt zu Staking oder Lending gehören |

## `bewegungen`

Jede Bewegung hat `art`, `am`, `wallet`, `wert` (Kürzel wie `"BTC"`) und `menge`. Dazu kommt:

| `art` | Weitere Felder |
| --- | --- |
| `kauf` | `kaufpreis` in Euro, `gebuehr` |
| `verkauf` | `erloes` in Euro vor Gebühr, `gebuehr` |
| `zahlung` | mit Krypto bezahlt: `entgelt` ist der vereinbarte Preis in Euro, `gebuehr` |
| `gebuehr` | in Krypto bezahlte Gebühr: `marktwert` der hingegebenen Menge |
| `tausch` | `bekommenWert`, `bekommenMenge`, `marktwertGegeben`, `marktwertBekommen` (oder `null`, wenn er sich nicht ermitteln lässt), `gebuehrVerkauf`, `gebuehrKauf` |
| `umbuchung` | `nach`: die andere eigene Wallet. `menge` ist, was dort ankommt. |
| `zufluss` | `quelle`: `staking`, `lending` oder `airdrop-mit-leistung`, und `marktwert` am Tag des Zugangs |

**Gebühren in Krypto** sind selbst eine Veräußerung, denn du bezahlst damit eine Leistung (Rn. 54 und 60). Trag sie als eigene Bewegung `gebuehr` ein. Gehört die Gebühr zu einem Verkauf, steht ihr Wert in Euro zusätzlich dort bei `gebuehr`.

**Staking:** Als Tag des Zugangs darfst du den Tag nehmen, an dem du die Belohnung abrufst. Was am 31. Dezember noch nicht abgerufen ist, zählt an diesem Tag (Rn. 48a).

## So rechnet das Programm

- **Haltefrist:** Sie endet am Jahrestag des Kaufs. „Steuerfrei ab“ ist der Tag danach.
- **Tausch:** Erlös ist der Marktwert dessen, was du bekommst (Rn. 58). Die neuen Kryptowerte kosten den Marktwert dessen, was du gibst, plus `gebuehrKauf` (Rn. 59).
- **Runden:** Kosten, Erlös und Gebühren werden nach Menge aufgeteilt, kaufmännisch auf Cent. Gerundet wird die laufende Summe, deshalb geht kein Cent verloren.
- **Umbuchung eines Teils:** Lag in der Wallet nur ein Kauf, ist klar, was mitgeht. Bei mehreren nimmt das Programm die ältesten mit: In der neuen Wallet liegt danach, was du zuerst gekauft hast, in der alten bleibt das später Gekaufte. Das BMF-Schreiben regelt diesen Fall nicht. Das Ergebnis nennt ihn als offen, und `abgabe` sagt Nein. Willst du so rechnen, trag oben in der Datei einmal `"aeltesteBestaetigt": true` ein.
- **Zeilen der Anlage SO** nennt das Programm nicht. Sie sind nicht am amtlichen Vordruck geprüft.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `gewerblich` | Handel, der gewerblich sein kann, z. B. sehr häufig, mit Kredit oder für andere |
| `betriebsvermoegen` | Kryptowerte, die zu einer Firma gehören |
| `blockerstellung` | Mining, Forging, eigener Validator oder Masternode |
| `termingeschaefte` | Futures, Optionen, Hebel- oder Margin-Handel, Leerverkäufe |
| `defi` | Liquiditätspools, verpackte Kryptowerte (Wrapping), geliehene Kryptowerte |
| `andereToken` | NFT, Utility-Token, Wertpapier-Token oder Kryptowerte aus einem ICO |
| `hardFork` | Kryptowerte aus einem Hard Fork, oder ein Hard Fork bei deinem Bestand |
| `geschenktOderGeerbt` | Geschenkte, verschenkte, geerbte, gestohlene oder verlorene Kryptowerte |
| `airdropOhneLeistung` | Airdrop, für den du nichts getan hast |
| `einzelzuordnung` | Verkäufe, die du einzeln bestimmten Käufen zuordnen willst |
| `wohnsitzAusland` | Wohnsitz in den Jahren der Datei ganz oder zeitweise im Ausland |

<!-- fragen:ende -->
