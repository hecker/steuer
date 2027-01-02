# Die Datei für die Anlage KAP

Zinsen, Dividenden, Aktien und Fonds von Privatpersonen, 2025 und 2026. Das Programm rechnet deutsche Steuerbescheinigungen und ausländische Depots zusammen: 25 % Steuer, Solidaritätszuschlag und, wenn du in der Kirche bist, Kirchensteuer, minus was schon bezahlt ist.

Fertige Beispiele: [`anlage-kap-2026.json`](../beispiel/anlage-kap-2026.json), mit Kirchensteuer [`anlage-kap-kirche-2026.json`](../beispiel/anlage-kap-kirche-2026.json) und mit Fonds im ausländischen Depot [`anlage-kap-inv-2025.json`](../beispiel/anlage-kap-inv-2025.json). Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

```sh
pnpm steuern anlage-kap <datei>          # zum Lesen
pnpm steuern anlage-kap <datei> --json   # zur Weiterverarbeitung
```

Beträge stehen in Anführungszeichen, z. B. `"1234,56"`, Tage als `JJJJ-MM-TT`. Jedes Feld ist Pflicht, wenn nicht anders gesagt. Alles Unbekannte bricht ab. Gibt es in einer Liste nichts, schreib `[]`, bei Beträgen `"0,00"`.

**Viele Geschäfte im ausländischen Depot?** [`depotimport`](depotimport.md) macht aus einer CSV den Eintrag für `auslandsdepots`.

**Geht nicht:** Kirchensteuer nur für einen Teil des Jahres, Anleihen und Optionen in ausländischen Depots, Aktien von vor 2009 und Fonds von vor 2018 dort. In einem **deutschen** Depot sind Fonds kein Problem, die Bank hat sie schon abgerechnet.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format`, `jahr` | `"steuern-anlage-kap/1"`, 2025 oder 2026 |
| `name` | Name für die Überschrift |
| `veranlagung` | `einzeln` oder `zusammen`. Bei `zusammen` gilt der Pauschbetrag von 2.000 € statt 1.000 €. Das geht nur, wenn eine Person allein alle Kapitalerträge hat |
| `kirchensteuer` | `null`, wenn die Person in keiner Kirche ist, die Kirchensteuer erhebt. Sonst `{ "land": "NW", "ganzesJahr": true }`, siehe unten |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Ausnahme: `fondsImAuslandsdepot` sagt nur, dass es `fonds` gibt. Die Fragen stehen [unten](#ausschlussfragen) |
| `fondsAusschluss` | nur wenn `fondsImAuslandsdepot` unter `ausschluss` `true` ist: weitere Fragen zu Fonds, die Fragen stehen [unten](#ausschlussfragen). Auch hier bricht ein `true` ab |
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

Depots und Konten bei Anbietern, die keine deutsche Steuer einbehalten. Je Depot ein Eintrag mit `name`, `wertpapiere`, `ertraege` und, wenn es Fonds gibt, `fonds`.

**`wertpapiere`**, je Aktie ein Eintrag:

| Feld | Bedeutung |
| --- | --- |
| `name`, `sitz` | Name der Firma und ob sie ihren Sitz im `inland` (Deutschland) oder `ausland` hat |
| `kaeufe`, `verkaeufe` | **alle** seit dem ersten Kauf, auch aus früheren Jahren. Nur so stimmt, welche Stücke verkauft sind: Je Depot gelten die ältesten zuerst als verkauft |

Jeder Kauf und Verkauf:

| Feld | Bedeutung |
| --- | --- |
| `datum` | Handelstag, nicht der Tag der Abrechnung |
| `stueck` | Anzahl in Anführungszeichen, bis zu sechs Nachkommastellen, z. B. `"0,5"`. Nennt die Abrechnung mehr, runde auf sechs |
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

## `fonds` im ausländischen Depot

Fonds und ETFs gehören in die Anlage KAP-INV. Trag sie nie unter `wertpapiere` oder `ertraege` ein. Je Fonds ein Eintrag:

| Feld | Bedeutung |
| --- | --- |
| `name`, `isin` | stehen auf jeder Abrechnung |
| `fondsart` | `aktienfonds`, `mischfonds`, `immobilienfonds`, `auslands-immobilienfonds` oder `sonstiger-fonds`. Davon hängt ab, welcher Teil steuerfrei ist: 30, 15, 60, 80 oder 0 % |
| `nachweisFondsart` | wo die Fondsart steht, z. B. Verkaufsprospekt oder Jahresbericht. Der Name des Fonds reicht nicht |
| `kaeufe`, `verkaeufe` | wie bei Aktien: **alle** seit dem ersten Kauf |
| `ausschuettungen` | je Ausschüttung des Jahres `datum`, `betrag` vor Abzug der Steuer, `quellensteuer`, `erstattungsanspruch`, `waehrung`, `kurs` |
| `vorjahr` | Preise des Vorjahres für die Vorabpauschale. `null`, wenn am 31.12. des Vorjahres nichts mehr oder noch nichts da war |
| `fruehereVorabpauschalen` | was in noch früheren Jahren schon angesetzt war. Nötig beim Verkauf, sonst `[]` |

**Vorabpauschale:** Auch wenn ein Fonds wenig oder nichts ausschüttet, ist ein kleiner Betrag zu versteuern. Die Vorabpauschale für 2024 zählt am ersten Werktag 2025, gehört also in die Erklärung 2025. Das Programm rechnet sie aus diesen Angaben unter `vorjahr`:

| Feld | Bedeutung |
| --- | --- |
| `preisAnfang`, `preisEnde` | erster und letzter Rücknahmepreis des Vorjahres für **einen** Anteil, sonst der Börsenpreis. Jeweils `jeAnteil`, `waehrung` und bei fremder Währung `kurs`. Ist der Fonds erst im Vorjahr entstanden, zählt sein erster Preis |
| `ausschuettungen` | alle Ausschüttungen des Vorjahres für **einen** Anteil: `datum`, `jeAnteil`, `waehrung`, `kurs`. Auch solche vor deinem Kauf |

Bei fremder Währung gelten hier die Referenzkurse der Europäischen Zentralbank. Sie stehen auch bei der Deutschen Bundesbank.

**Frühere Vorabpauschalen** mindern beim Verkauf den Gewinn. Je Jahr ein Eintrag für alle Anteile dieses Fonds zusammen:

| Feld | Bedeutung |
| --- | --- |
| `jahr` | das Jahr, **für** das sie berechnet ist, nicht das Jahr danach. Das direkte Vorjahr rechnet das Programm selbst |
| `betrag` | in Euro, vor der Teilfreistellung, so wie in der alten Anlage KAP-INV. Gab es keine, `"0,00"` |
| `versteuert` | `erklaert`: stand in der Steuererklärung. `unter-pauschbetrag`: alle Kapitalerträge des Jahres lagen unter dem Sparer-Pauschbetrag. `nein`: keins von beiden, dann zählt sie nicht |

Fehlt beim Verkauf ein Jahr, in dem du die Anteile am 31.12. hattest, bricht das Programm ab. Für 2021 und 2022 gab es keine Vorabpauschale, diese Jahre darfst du weglassen.

## So wird gerechnet

1. Aktienverluste des Jahres zählen nur gegen Aktiengewinne.
2. Andere Verluste zählen gegen alles.
3. Dann Aktienverluste aus Vorjahren gegen den Rest der Aktiengewinne, danach andere Verluste aus Vorjahren.
4. Erst zuletzt der Sparer-Pauschbetrag. Ausgaben wie Depotgebühren zählen nicht zusätzlich.
5. Ausländische Steuer zählt je Ertrag bis 25 % und zusammen höchstens so viel, wie Steuer anfällt. Der Rest verfällt.
6. Mit Kirchensteuer ist die Steuer niedriger: (zu versteuern − 4 × angerechnete ausländische Steuer) / 4,08 oder 4,09 (§ 32d Abs. 1 EStG). Darauf kommen 8 oder 9 % Kirchensteuer.

Hat die Bank Kapitalertragsteuer, aber keine Kirchensteuer einbehalten, musst du das erklären. Die Ausgabe nennt dann die Felder zum Auswählen.

**Fonds:** Gewinn ist Erlös minus Gebühren, Kaufpreis und angesetzte Vorabpauschalen. Die ältesten Anteile gelten zuerst als verkauft. Von Ausschüttungen, Vorabpauschalen und Gewinnen bleibt dann der Teil frei, der zur Fondsart gehört, von Verlusten zählt entsprechend weniger. Verluste aus Fonds zählen gegen alles, nicht nur gegen Aktien. Ausländische Steuer zählt bis 25 % des steuerpflichtigen Teils.

## Ergebnis

`nachzahlungCent` ist positiv bei einer Nachzahlung und negativ bei einer Erstattung. `rechnung` enthält jeden Zwischenschritt und die Verluste für kommende Jahre, `kirchensteuer` Satz, Betrag und was schon einbehalten ist, `auswahl` die Felder zum Ankreuzen, `verkaeufe` jeden Aktienverkauf mit den zugehörigen Käufen. `fonds` ist `null` oder enthält die Ausfüllhilfe für die Anlage KAP-INV und je Fonds die Nebenrechnungen. Unter `vorabpauschale.jeAnteil` und `teile` stehen die Beträge je Anteil in Euro, so wie sie in den Vordruck gehören. In die Anlage KAP-INV gehören Beträge **vor** der Teilfreistellung. Die Zeilen für 2025 stammen aus einem Nachdruck des amtlichen Vordrucks. Für 2026 haben wir ihn noch nicht gefunden, dort steht „offen“.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `andereWertpapiereImAuslandsdepot` | Anleihen, Zertifikate, Optionen, CFDs, Futures oder anderes außer Aktien und Fonds in einem ausländischen Depot, auch Hinterlegungsscheine wie ADRs. |
| `fremdwaehrungskonto` | Geld auf einem verzinsten Fremdwährungskonto, das du umgetauscht oder ausgegeben hast. Der Kursgewinn kann steuerpflichtig sein. |
| `kapitalmassnahmen` | Bei Aktien im ausländischen Depot gab es Aktiensplit, Abspaltung, Fusion, Umtausch, Bezugsrechte oder Dividende in Aktien. |
| `geerbtGeschenktUebertragen` | Aktien im ausländischen Depot sind geerbt, geschenkt, vom Arbeitgeber oder aus einem anderen Depot übertragen. |
| `beteiligung` | Du hattest in den letzten fünf Jahren mindestens 1 % an einer der Gesellschaften. |
| `nahestehende` | Zinsen oder Gewinnanteile von Angehörigen, von der eigenen GmbH oder von jemandem, mit dem ihr verflochten seid, auch Darlehen an andere Privatpersonen. |
| `betrieb` | Konten oder Depots gehören zu einem Betrieb oder zu einer Vermietung. |
| `ausland` | Du hattest im Jahr deinen Wohnsitz nicht durchgehend in Deutschland oder auch einen in einem anderen Land. |
| `partnerMitKapitalertraegen` | Ihr gebt eine gemeinsame Steuererklärung ab, und beide haben Kapitalerträge oder ein gemeinsames Konto oder Depot. |
| `deutscheDividendeImAuslandsdepot` | Dividende einer deutschen Firma im ausländischen Depot. Für die deutsche Steuer darauf gibt es eigene Nachweise. |
| `besondereZeilen` | Auf einer Steuerbescheinigung steht ein Betrag zu Zeile 10, 11, 14 oder 15 der Anlage KAP oder ein Hinweis auf § 36a EStG oder auf Erträge, die der tariflichen Steuer unterliegen. |
| `steuerOhneAbkommen` | Ausländische Steuer aus einem Land ohne Doppelbesteuerungsabkommen mit Deutschland oder fiktive Quellensteuer. |

Unter `fondsAusschluss`, nur bei Fonds im ausländischen Depot:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `fondsartGewechselt` | Ein Fonds hat seit deinem Kauf die Art gewechselt, z. B. vom Mischfonds zum Aktienfonds. Dann gelten die Anteile als verkauft und neu gekauft. |
| `fondsAufgeloest` | Ein Fonds wird oder wurde aufgelöst. Ausschüttungen können dann Rückzahlung deines eigenen Geldes sein. |
| `fondsMassnahmen` | Bei einem Fonds gab es eine Verschmelzung, einen Anteilssplit, einen Umtausch oder neue Anteile statt Geld. |
| `fondsUebertragen` | Fondsanteile sind geerbt, geschenkt oder aus einem anderen Depot übertragen, auch aus einem deutschen. |
| `besondererFonds` | Ein Fonds ist ein Spezialfonds, ein geschlossener Fonds oder eine Personengesellschaft (Anlage KAP-BET). |
| `hoehereFreistellung` | Du willst für einen Fonds eine höhere Teilfreistellung einzeln nachweisen oder hast das früher getan. |

<!-- fragen:ende -->
