# Die Datei für die Anlage N

Für Angestellte, 2025 und 2026: Lohn laut Lohnsteuerbescheinigung, Werbungskosten und der Vergleich mit dem Arbeitnehmer-Pauschbetrag. Auch für Pensionen und Betriebsrenten, für die es eine Lohnsteuerbescheinigung gibt. Die gesetzliche Rente gehört in die [Datei für die Anlage R](anlage-r-datei.md). Je Person eine Datei. Die Einkommensteuer selbst rechnet `est`, mit dieser Datei als `--anlage`, siehe [Einkommensteuerdatei](einkommensteuerdatei.md).

Fertiges Beispiel: [`anlage-n-2026.json`](../beispiel/anlage-n-2026.json). Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

```sh
pnpm steuern anlage-n <datei>          # zum Lesen
pnpm steuern anlage-n <datei> --json   # zur Weiterverarbeitung
```

Beträge stehen in Anführungszeichen, z. B. `"1234,56"`, Tage als `JJJJ-MM-TT`. Jedes Feld ist Pflicht, wenn nicht anders gesagt. Alles Unbekannte bricht ab. Gibt es in einer Liste nichts, schreib `[]`, bei Beträgen `"0,00"`.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format`, `jahr` | `"steuern-anlage-n/1"`, 2025 oder 2026 |
| `name` | Name für die Überschrift |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen) |

## `lohnsteuerbescheinigungen`

Je Bescheinigung ein Eintrag. Die Nummern stehen auf der Bescheinigung.

| Feld | Bedeutung |
| --- | --- |
| `arbeitgeber`, `steuerklasse` | Name und 1 bis 6 |
| `bruttoarbeitslohn` | Nr. 3 |
| `lohnsteuer`, `solidaritaetszuschlag`, `kirchensteuer` | Nr. 4, 5 und 6 |
| `lohnersatz` | Nr. 15: Kurzarbeitergeld, Zuschuss zum Mutterschaftsgeld und Ähnliches |
| `fahrtkostenSteuerfrei`, `fahrtkostenPauschal` | Nr. 17 und 18: Zuschüsse zum Arbeitsweg. Sie mindern die Entfernungspauschale |
| `versorgung` | darf fehlen: nur bei einer Pension oder Betriebsrente, siehe unten |

### `versorgung`

Für Pension, Betriebsrente und andere Versorgungsbezüge vom früheren Arbeitgeber. Auf der Bescheinigung steht dann etwas bei Nr. 8. Der Betrag ist in Nr. 3 schon enthalten.

```json
"versorgung": { "betrag": "4800,00", "bemessungsgrundlage": "4800,00", "jahr": 2018 }
```

| Feld | Bedeutung |
| --- | --- |
| `betrag` | Nr. 8 |
| `bemessungsgrundlage` | Nr. 29 |
| `jahr` | Nr. 30: Jahr, in dem die Zahlung begann |
| `ersterMonat`, `letzterMonat` | Nr. 31, nur wenn dort etwas steht: 1 bis 12, wenn nicht das ganze Jahr gezahlt wurde. Im ersten Jahr Pflicht |

Davon gehen der Versorgungsfreibetrag, ein Zuschlag und 102 € Pauschbetrag ab ([§ 19 Abs. 2](https://www.gesetze-im-internet.de/estg/__19.html) und [§ 9a EStG](https://www.gesetze-im-internet.de/estg/__9a.html)). Wie viel, hängt vom Jahr des Beginns ab und bleibt für immer gleich. Bei mehreren Pensionen gilt zusammen höchstens der Betrag für die älteste. Die 1.230 € für Angestellte gelten nur für Lohn aus einem Job.

Wurde nur in einem Teil des Jahres gezahlt, sinken Freibetrag und Zuschlag um ein Zwölftel für jeden Monat, in dem es gar keine Pension gab ([BMF-Schreiben](https://lsth.bundesfinanzministerium.de/lsth/2025/B-Anhaenge/Anhang-03/II/inhalt.html), Rz. 176).

Steht etwas bei Nr. 9 oder 32, oder endete eine Pension, bevor die andere begann, bricht das Programm ab.

## `arbeitswege`

Je Arbeitsstätte ein Eintrag. Fährst du einen Teil des Jahres anders, z. B. erst Auto, dann Bahn, mach zwei Einträge mit demselben Namen.

| Feld | Bedeutung |
| --- | --- |
| `name`, `tage` | Arbeitsstätte und Tage, an denen du wirklich dort warst. Urlaub, Krankheit und Homeoffice zählen nicht |
| `kilometer` | **einfache** Entfernung, kürzeste Straßenverbindung, abgerundet auf volle Kilometer |
| `davonAuto` | Teil davon mit eigenem Auto oder Firmenwagen. Als Mitfahrer `0` |
| `kostenOeffentliche` | was Bus und Bahn im ganzen Jahr gekostet haben. Zählt nur, wenn es mehr ist als die Pauschale |

2025 gibt es 0,30 € für die ersten 20 Kilometer und 0,38 € ab dem 21., 2026 0,38 € ab dem ersten. Ohne Auto zählen höchstens 4.500 € im Jahr.

## `homeoffice`

| Feld | Bedeutung |
| --- | --- |
| `tageOhneBetrieb` | Tage, an denen du überwiegend zu Hause gearbeitet hast und **nicht** im Betrieb warst |
| `tageOhneAnderenArbeitsplatz` | nur, wenn dir für diese Arbeit **dauerhaft** kein anderer Platz zur Verfügung steht, z. B. Lehrkräfte. Dann zählen auch Tage, an denen du im Betrieb warst. Ein geteilter Schreibtisch reicht nicht |
| `tageAndereTaetigkeit` | freiwillig: **andere** Tage, die du schon bei einer anderen Tätigkeit abziehst, z. B. im eigenen Betrieb. Fehlt es, gilt `0` |
| `zeitraum` | nur nötig, wenn du im Betrieb für einen Teil des Jahres ein Arbeitszimmer abziehst: `{"von": "2026-01-01", "bis": "2026-03-31"}`. In dieser Zeit liegen alle Tage aus den ersten beiden Feldern |

Jeder Tag steht nur in einem der Felder. 6 € je Tag, höchstens 1.260 € im Jahr, für alle Tätigkeiten zusammen. Das Programm zieht die Tage der anderen Tätigkeit zuerst ab. Beispiel: 150 Tage im Betrieb und 100 andere Tage für die Anstellung. Im Betrieb sind das 900 €, hier bleiben 360 €, also 60 Tage. `est` prüft, ob die Zahl zur Buchungsdatei passt.

## `arbeitsmittel`

| Feld | Bedeutung |
| --- | --- |
| `name`, `datum` | was und Tag des Kaufs |
| `preis` | mit Umsatzsteuer |
| `preisNetto` | ohne Umsatzsteuer. Nur nötig bei `sofort` mit einem `preis` über 800 €, sonst weglassen. Ist er niedriger, als es zu 19 % Umsatzsteuer passt, bricht das Programm ab |
| `beruflich` | beruflicher Anteil in Prozent, ohne Anführungszeichen |
| `abzug` | `sofort`: bis 800 € ohne Umsatzsteuer, ganz im Jahr des Kaufs. `digital`: Computer, Zubehör und Software, ganz im Jahr des Kaufs. `verteilen`: auf die Nutzungsdauer |
| `nutzungsdauer` | nur bei `verteilen`: Jahre laut amtlicher AfA-Tabelle. Im ersten Jahr zählt ab dem Monat des Kaufs. Auch in den Folgejahren eintragen |

## `telefon`

Nur mit Rechnung und nur, wenn du beruflich telefonierst oder das Internet nutzt. Je Monat ein Eintrag mit `monat` (1 bis 12), `betrag` (alle Rechnungen des Monats) und `ersetzt` (vom Arbeitgeber steuerfrei). Es zählen 20 %, höchstens 20 € je Monat.

## `reisen`

Dienstreisen im Inland, je Reise ein Eintrag.

| Feld | Bedeutung |
| --- | --- |
| `name` | Anlass und Ort |
| `fahrzeug`, `kilometer` | `auto`, `anderes-motorfahrzeug` (z. B. Motorrad) oder `keines`, dazu die **gefahrenen** Kilometer hin und zurück. Mit Firmenwagen `keines` und `0` |
| `fahrkarten`, `uebernachtung`, `nebenkosten` | tatsächliche Kosten. Das Frühstück gehört nicht in `uebernachtung` |
| `tage` | je Kalendertag `art` (`ueber-8-stunden`, `an-oder-abreise`, `24-stunden`) und `mahlzeiten`, die der Arbeitgeber gestellt hat (`fruehstueck`, `mittagessen`, `abendessen`) |
| `ersetztReisekosten`, `ersetztVerpflegung` | vom Arbeitgeber steuerfrei ersetzt |

## Der Rest

| Feld | Bedeutung |
| --- | --- |
| `fortbildungen`, `berufsverbaende`, `weitere` | je Eintrag `name` und `betrag`. Nur tatsächliche, selbst bezahlte Kosten |
| `gewerkschaft` | Beitrag im Jahr. Ab 2026 zählt er zusätzlich zum Pauschbetrag, 2025 nicht |
| `versorgungWerbungskosten` | darf fehlen: Kosten, die nur zur Pension oder Betriebsrente gehören. Ohne Gewerkschaft |
| `versorgungGewerkschaft` | darf fehlen: Beitrag zur Gewerkschaft im Ruhestand. Ab 2026 zählt er zusätzlich zu den 102 €. Nur an einer Stelle eintragen |

Gibt es nur Pension oder Betriebsrente und keinen Job, bleiben alle anderen Kosten leer. Sonst bricht das Programm ab.

Für `weitere` gibt es keine Pauschalen: Manche Programme setzen z. B. 16 € für das Konto an. Dafür haben wir keine amtliche Quelle gefunden.

## Ergebnis

`abzug` sagt, ob Werbungskosten oder Pauschbetrag zählen, `einkuenfteCent` sind die Einkünfte aus nichtselbständiger Arbeit. Die Zeilen für 2025 stammen aus einem Nachdruck des amtlichen Vordrucks. Für 2026 haben wir ihn noch nicht gefunden, dort steht „offen“. Bei einer Pension steht der Rechenweg unter `versorgung`.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `versorgungsbezuege` | Versorgungsbezüge mit einem Betrag bei Nr. 9 oder 32 der Lohnsteuerbescheinigung (Nachzahlung für mehrere Jahre, Sterbegeld, Kapitalauszahlung), mit mehreren Werten bei Nr. 29 bis 31 oder mit einer neuen Berechnung des Freibetrags im Jahr. Eine laufende Pension oder Betriebsrente mit Nr. 8, 29 und 30 gehört in „versorgung“ und ist hier kein Ja. |
| `abfindung` | Abfindung, Entschädigung oder Lohn für mehrere Jahre (Nr. 10 der Lohnsteuerbescheinigung). |
| `lohnOhneSteuerabzug` | Lohn, von dem keine Lohnsteuer einbehalten wurde und der in keiner Lohnsteuerbescheinigung steht, z. B. von Arbeitgebern im Ausland. Ein pauschal versteuerter Minijob zählt nicht dazu. |
| `ausland` | Arbeit im Ausland mit steuerfreiem Lohn, Grenzgänger oder Wohnsitz im Ausland. |
| `behinderung` | Grad der Behinderung von mindestens 70, oder mindestens 50 mit Merkzeichen „G“. Statt der Entfernungspauschale sind dann die tatsächlichen Kosten möglich. |
| `doppelteHaushaltsfuehrung` | Zweite Wohnung am Arbeitsort (doppelte Haushaltsführung). |
| `arbeitszimmer` | Häusliches Arbeitszimmer als Mittelpunkt der gesamten Arbeit, bei der Anstellung abgezogen mit den tatsächlichen Kosten oder der Jahrespauschale. |
| `homeofficeAndereTaetigkeit` | Dieselben Kalendertage aus „homeoffice“ werden auch bei einer anderen Tätigkeit abgezogen, z. B. bei einer Selbständigkeit. Jeder Tag zählt nur einmal. Stehen dort andere Tage, trag hier false ein und ihre Zahl unter „homeoffice“ bei „tageAndereTaetigkeit“. |
| `einzelneWege` | An manchen Tagen wurde nur der Hinweg oder nur der Rückweg gefahren. Dann zählt nur die halbe Pauschale. |
| `mehrereStaettenOhneRueckkehr` | An einem Tag mehrere erste Tätigkeitsstätten, ohne dazwischen nach Hause zu fahren. |
| `faehreFlugSammelbefoerderung` | Arbeitsweg mit Fähre oder Flugzeug oder kostenlos mit dem Sammeltransport des Arbeitgebers. |
| `ersteAusbildung` | Kosten für die erste Ausbildung oder das erste Studium ohne Arbeitsvertrag. Das sind keine Werbungskosten. |
| `auslandsreisen` | Dienstreisen ins Ausland. Dort gelten andere Verpflegungspauschalen. |
| `langeAuswaertstaetigkeit` | Länger als drei Monate an demselben auswärtigen Einsatzort. Die Verpflegungspauschale endet dann. |

<!-- fragen:ende -->
