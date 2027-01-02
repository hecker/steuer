# Die Datei für die Anlage KAP

Zinsen, Dividenden und Aktien von Privatpersonen, 2025 und 2026. Das Programm rechnet deutsche Steuerbescheinigungen und ausländische Depots zusammen: 25 % Steuer, Solidaritätszuschlag und, wenn du in der Kirche bist, Kirchensteuer, minus was schon bezahlt ist.

Fertige Beispiele: [`anlage-kap-2026.json`](../beispiel/anlage-kap-2026.json) und mit Kirchensteuer [`anlage-kap-kirche-2026.json`](../beispiel/anlage-kap-kirche-2026.json). Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

```sh
pnpm steuern anlage-kap <datei>          # zum Lesen
pnpm steuern anlage-kap <datei> --json   # zur Weiterverarbeitung
```

Beträge stehen in Anführungszeichen, z. B. `"1234,56"`, Tage als `JJJJ-MM-TT`. Jedes Feld ist Pflicht, wenn nicht anders gesagt. Alles Unbekannte bricht ab. Gibt es in einer Liste nichts, schreib `[]`, bei Beträgen `"0,00"`.

**Geht nicht:** Kirchensteuer nur für einen Teil des Jahres, Fonds und ETFs in ausländischen Depots, Anleihen und Optionen dort, Aktien von vor 2009. In einem **deutschen** Depot sind Fonds kein Problem, die Bank hat sie schon abgerechnet.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format`, `jahr` | `"steuern-anlage-kap/1"`, 2025 oder 2026 |
| `name` | Name für die Überschrift |
| `veranlagung` | `einzeln` oder `zusammen`. Bei `zusammen` gilt der Pauschbetrag von 2.000 € statt 1.000 €. Das geht nur, wenn eine Person allein alle Kapitalerträge hat |
| `kirchensteuer` | `null`, wenn die Person in keiner Kirche ist, die Kirchensteuer erhebt. Sonst `{ "land": "NW", "ganzesJahr": true }`, siehe unten |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Namen stehen im Beispiel, die Bedeutung in [`format.ts`](../packages/rechenkern/src/anlage-kap/format.ts) |
| `sparerPauschbetragAnderswo` | Teil des Pauschbetrags, den Banken verbraucht haben, deren Bescheinigung **nicht** in dieser Datei steht |
| `verlustvortrag` | `aktien` und `sonstige`: Verluste aus Vorjahren laut Bescheid des Finanzamts, ohne Minus. Den Verlusttopf deiner Bank nicht eintragen |
| `kursquelle` | woher die Wechselkurse stammen. Nur bei fremder Währung Pflicht |

### `kirchensteuer`

Es zählt die Person, der die Kapitalerträge gehören, nicht der Ehepartner.

| Feld | Bedeutung |
| --- | --- |
| `land` | Bundesland des Wohnsitzes als Kürzel: `BW`, `BY`, `BE`, `BB`, `HB`, `HH`, `HE`, `MV`, `NI`, `NW`, `RP`, `SL`, `SN`, `ST`, `SH`, `TH`. In Baden-Württemberg und Bayern sind es 8 %, sonst 9 % |
| `ganzesJahr` | `true`, wenn du das ganze Jahr in der Kirche warst und der Satz gleich blieb. Bei Eintritt, Austritt oder Umzug in ein Land mit anderem Satz bricht das Programm ab |
| `badWimpfenKatholisch` | nur wenn es zutrifft: `true` für römisch-katholische Kirchenmitglieder in Bad Wimpfen. Dort sind es 9 % |

Ältere Dateien ohne dieses Feld gelten weiter, wenn unter `ausschluss` steht: `"kirchensteuer": false`.

## `steuerbescheinigungen`

Je deutscher Bank ein Eintrag mit den Beträgen der **Jahressteuerbescheinigung**. Dort steht, in welche Zeile der Anlage KAP ein Betrag gehört. Fehlt ein Betrag, `"0,00"`.

| Feld | Zeile | Bedeutung |
| --- | ---: | --- |
| `bank` | | Name |
| `kapitalertraege` | 7 | Höhe der Kapitalerträge |
| `aktiengewinne` | 8 | davon Gewinn aus Aktienverkäufen |
| `aktiengewinneVorVerrechnung` | | nachrichtlich: derselbe Gewinn vor Verrechnung mit sonstigen Verlusten. Steht er nicht da, den Betrag aus Zeile 8 |
| `verlusteOhneAktien` | 12 | nicht ausgeglichene Verluste ohne Aktien, ohne Minus |
| `verlusteAktien` | 13 | nicht ausgeglichene Verluste aus Aktien, ohne Minus |
| `sparerPauschbetrag` | 16 | in Anspruch genommener Sparer-Pauschbetrag |
| `kapitalertragsteuer`, `solidaritaetszuschlag` | 37, 38 | einbehaltene Steuern |
| `kirchensteuer` | 39 | einbehaltene Kirchensteuer. Pflicht, wenn du in der Kirche bist. Hat die Bank keine einbehalten, z. B. wegen eines Sperrvermerks, `"0,00"` |
| `auslaendischeSteuerAngerechnet` | 40 | ausländische Steuer, schon von der Bank angerechnet |
| `auslaendischeSteuerNichtAngerechnet` | 41 | ausländische Steuer, noch nicht angerechnet |

## `auslandsdepots`

Depots und Konten bei Anbietern, die keine deutsche Steuer einbehalten. Je Depot ein Eintrag mit `name`, `wertpapiere` und `ertraege`.

**`wertpapiere`**, je Aktie ein Eintrag:

| Feld | Bedeutung |
| --- | --- |
| `name`, `sitz` | Name der Firma und ob sie ihren Sitz im `inland` (Deutschland) oder `ausland` hat |
| `kaeufe`, `verkaeufe` | **alle** seit dem ersten Kauf, auch aus früheren Jahren. Nur so stimmt, welche Stücke verkauft sind: Je Depot gelten die ältesten zuerst als verkauft |

Jeder Kauf und Verkauf:

| Feld | Bedeutung |
| --- | --- |
| `datum` | Handelstag, nicht der Tag der Abrechnung |
| `stueck` | Anzahl in Anführungszeichen, bis zu sechs Nachkommastellen, z. B. `"0,5"` |
| `betrag` | Kurswert ohne Gebühren |
| `gebuehren` | Gebühren in derselben Währung |
| `gebuehrenEuro` | nur wenn Gebühren in Euro dazukamen, sonst weglassen |
| `waehrung` | Kürzel, z. B. `EUR` oder `USD` |
| `kurs` | nur bei fremder Währung: wie viel davon **ein Euro** an diesem Tag gekostet hat, z. B. `"1,0812"`. Gibt deine Bank den Kurs andersherum an, nimm eine Quelle in dieser Richtung |

Käufe und Verkäufe werden jeweils mit ihrem eigenen Tageskurs umgerechnet. So zählt auch der Kursgewinn der Währung.

**`ertraege`**, je Dividende oder Zinszahlung ein Eintrag, nur aus dem Jahr:

| Feld | Bedeutung |
| --- | --- |
| `datum`, `art`, `name` | Tag der Gutschrift, `dividende` oder `zinsen`, wofür |
| `betrag` | **vor** Abzug der ausländischen Steuer |
| `quellensteuer` | im Ausland einbehalten |
| `erstattungsanspruch` | Teil davon, den du dir im anderen Land zurückholen kannst oder der über dem erlaubten Satz des Abkommens liegt. Er wird nicht angerechnet. Die Sätze stehen in der [Liste des Bundeszentralamts für Steuern](https://www.bzst.de/SharedDocs/Downloads/DE/EU_OECD/anrechenbare_ausl_quellensteuer_2026.pdf) |
| `waehrung`, `kurs` | wie oben |

## So wird gerechnet

1. Aktienverluste des Jahres zählen nur gegen Aktiengewinne.
2. Andere Verluste zählen gegen alles.
3. Dann Aktienverluste aus Vorjahren gegen den Rest der Aktiengewinne, danach andere Verluste aus Vorjahren.
4. Erst zuletzt der Sparer-Pauschbetrag. Ausgaben wie Depotgebühren zählen nicht zusätzlich.
5. Ausländische Steuer zählt je Ertrag bis 25 % und zusammen höchstens so viel, wie Steuer anfällt. Der Rest verfällt.
6. Mit Kirchensteuer ist die Steuer niedriger: (zu versteuern − 4 × angerechnete ausländische Steuer) / 4,08 oder 4,09 (§ 32d Abs. 1 EStG). Darauf kommen 8 oder 9 % Kirchensteuer.

Hat die Bank Kapitalertragsteuer, aber keine Kirchensteuer einbehalten, musst du das erklären. Die Ausgabe nennt dann die Felder zum Auswählen.

## Ergebnis

`nachzahlungCent` ist positiv bei einer Nachzahlung und negativ bei einer Erstattung. `rechnung` enthält jeden Zwischenschritt und die Verluste für kommende Jahre, `kirchensteuer` Satz, Betrag und was schon einbehalten ist, `auswahl` die Felder zum Ankreuzen, `verkaeufe` jeden Aktienverkauf mit den zugehörigen Käufen. Die Zeilen für 2025 stammen aus einem Nachdruck des amtlichen Vordrucks. Für 2026 haben wir ihn noch nicht gefunden, dort steht „offen“.
