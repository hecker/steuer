# Die Datei für das Altersvorsorgedepot

Ab 2027 fördert der Staat neue Verträge für ein Altersvorsorgedepot mit Zulagen und einem Steuerabzug. Das Programm rechnet die Förderung je Jahr und vergleicht mit einem normalen Depot, mit deinen Annahmen. Fertiges Beispiel: [`beispiel/altersvorsorgedepot-2027.json`](../beispiel/altersvorsorgedepot-2027.json).

```sh
pnpm steuern altersvorsorgedepot <datei>
pnpm steuern altersvorsorgedepot <datei> --json   # zur Weiterverarbeitung
```

**Es ist eine Rechnung mit Annahmen, keine Empfehlung und kein Versprechen.** Das Depot hat keine Garantie. Rechne auch mit niedriger und negativer Rendite.

## Felder

Beträge und Prozentsätze stehen in Anführungszeichen: `"1200,00"`, `"4,5"`. Alles Unbekannte bricht ab.

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-altersvorsorgedepot/1"` |
| `name`, `geburtstag` | Name und Geburtstag (`JJJJ-MM-TT`) |
| `foerdergruppe` | Warum du gefördert wirst, siehe unten |
| `startjahr` | erstes Jahr mit Beitrag, zurzeit nur `2027` |
| `auszahlungVon` | erstes Jahr der Auszahlung. Am 1. Januar musst du 65 sein und noch nicht 70. |
| `auszahlungBis` | letztes Jahr der Auszahlung. Der Plan läuft mindestens bis zum 85. Geburtstag. |
| `beitrag` | eigener Beitrag je Jahr in vollen Euro, höchstens `"1800,00"` |
| `bonusSchonErhalten` | `true`, wenn es den Bonus von 200 € schon gab |
| `kinder` | je Kind `kindergeldVon` und `kindergeldBis` (Jahre). Nur Kinder, deren Zulage du bekommst. Sonst `[]`. |
| `steuersatzHeute` | Annahme: Einkommensteuer auf den letzten verdienten Euro in Prozent, beim Sparen |
| `steuersatzAuszahlung` | Annahme: Einkommensteuer auf die Auszahlung in Prozent, im Alter |
| `renditeAnsparen`, `renditeAuszahlung` | Annahme: Rendite vor Kosten je Jahr in Prozent, auch mit Minus |
| `kostenVorsorgedepot`, `kostenNormalesDepot` | laufende Kosten je Jahr in Prozent, für Depot und Fonds zusammen |
| `aktienfonds` | `true`, wenn das normale Depot Aktienfonds im Sinn des Gesetzes enthält |
| `freierPauschbetrag` | freier Teil des Sparer-Pauschbetrags im Alter, höchstens `"1000,00"` |
| `ausschluss` | Fragen mit `true` oder `false`. Bei `true` bricht das Programm ab. Die Fragen stehen [unten](#ausschlussfragen) |

| `foerdergruppe` | Für wen ([§ 10a Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__10a.html)) |
| --- | --- |
| `pflichtversichert` | pflichtversichert in der gesetzlichen Rentenversicherung |
| `besoldung` | Beamte, Richter, Soldaten und ähnliche, mit Einwilligung in die Datenübermittlung |
| `selbststaendig` | Gewinn aus Gewerbe oder selbständiger Arbeit, mit Steuererklärung, unter 67 |
| `versorgungswerk` | angestellt und Pflichtmitglied eines Versorgungswerks, mit Einwilligung, unter 67 |

Passt keine Gruppe, gibt es keine eigene Förderung, und das Programm hilft nicht weiter.

## So rechnet das Programm

**Zulagen** ([§§ 84](https://www.gesetze-im-internet.de/estg/__84.html), [85](https://www.gesetze-im-internet.de/estg/__85.html) und [86 EStG](https://www.gesetze-im-internet.de/estg/__86.html)):

- Grundzulage: 50 % der ersten 360 € und 25 % des Beitrags darüber bis 1.800 €. Das sind höchstens 540 €.
- Kinderzulage: je Kind so viel wie der eigene Beitrag, höchstens 300 €.
- Bonus: einmalig 200 €, wenn du zu Beginn des Jahres noch nicht 25 bist.
- Unter 120 € eigenem Beitrag im Jahr gibt es nichts.

**Steuervorteil** (§ 10a Abs. 2 EStG): Steuersatz × (Beitrag + Zulage) − Zulage. Ist das mehr als 0, erstattet das Finanzamt es zusätzlich. Der Bonus zählt dabei nicht mit.

**Auszahlung:** Beim Altersvorsorgedepot ist alles mit dem eigenen Steuersatz zu versteuern, auch Beiträge und Zulagen ([§ 22 Nr. 5 Satz 1 EStG](https://www.gesetze-im-internet.de/estg/__22.html)). Beim normalen Depot ist nur der Gewinn zu versteuern, mit 25 % und Solidaritätszuschlag nach dem Pauschbetrag. Bei Aktienfonds sind 30 % des Gewinns frei ([§ 20 InvStG](https://www.gesetze-im-internet.de/invstg_2018/__20.html)). Zuerst Gekauftes gilt als zuerst verkauft.

**Reihenfolge im Jahr:** Beitrag am Jahresanfang, dann Rendite minus Kosten, dann Zulage und Steuererstattung. Die Erstattung geht in ein normales Depot. Gerundet wird kaufmännisch auf Cent.

## Nicht gerechnet

Die Vorabpauschale hängt vom Zins jedes künftigen Jahres ab und fehlt. Das normale Depot sieht dadurch etwas besser aus. Alles Weitere zeigt `pnpm steuern umfang`.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `alterVertrag` | Ein Riester-Vertrag oder anderer geförderter Vertrag aus der Zeit vor 2027. Für ihn gilt altes Recht, und ein neuer Vertrag stellt ihn auf neues Recht um (§ 52 Abs. 50a EStG) |
| `weitererVertrag` | Beiträge zu einem weiteren geförderten Vertrag, auch über den Betrieb |
| `ehepartnerMitVertrag` | Ehe- oder Lebenspartner mit eigenem geförderten Vertrag, oder Förderung nur über den Partner |
| `eigenheim` | Geld aus dem Vertrag für ein Haus oder eine Wohnung |
| `fruehereAuszahlung` | Kündigung, Auszahlung vor der Rente oder ein Todesfall. Dann sind Zulagen und Steuervorteile meist zurückzuzahlen (§ 93 EStG) |
| `ausland` | Wohnsitz oder Steuerpflicht außerhalb Deutschlands, jetzt oder später |
| `fruehstartrente` | Übertragung aus einer Frühstartrente |
| `kirchensteuer` | Kirchensteuer |

<!-- fragen:ende -->
