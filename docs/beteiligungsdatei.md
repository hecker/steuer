# Die Beteiligungsdatei

Für eine deutsche GmbH oder UG, die Investoren aufnimmt oder deren Anteile den Besitzer wechseln. Der Befehl zeigt zwei Dinge: wem danach wie viel gehört, und ob alte Verluste der GmbH wegfallen. Für Wechsel in den Jahren 2025 bis 2027, ältere zählen mit. Fertiges Beispiel: [`beispiel/beteiligungswechsel-2027.json`](../beispiel/beteiligungswechsel-2027.json).

```sh
pnpm steuern beteiligungswechsel <beteiligungsdatei>          # Anteile, Urteil je Schritt, Verluste
pnpm steuern beteiligungswechsel <beteiligungsdatei> --json   # zur Weiterverarbeitung
```

## Die Regel

Bekommt ein Erwerber in fünf Jahren **mehr als 50 %**, fallen alle alten Verluste der GmbH weg ([§ 8c KStG](https://www.gesetze-im-internet.de/kstg_1977/__8c.html), für die Gewerbesteuer [§ 10a GewStG](https://www.gesetze-im-internet.de/gewstg/__10a.html)). Eine Kapitalerhöhung zählt wie ein Kauf. Gehören mehrere Erwerber zusammen, zählen sie als einer. Zwei Dinge können Verluste retten: stille Reserven und der Antrag nach [§ 8d KStG](https://www.gesetze-im-internet.de/kstg_1977/__8d.html).

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Namen** immer genau gleich schreiben.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-beteiligungswechsel/1"` |
| `gesellschaft` | Name der GmbH |
| `gruendung` | Tag des notariellen Gesellschaftsvertrags, `JJJJ-MM-TT` |
| `anfang` | `am` und `gesellschafter` mit `name` und `nennbetrag`: wem die GmbH an diesem Tag gehörte. Am besten der Tag der Gründung, sonst mindestens fünf Jahre vor dem letzten Schritt. Fehlt die Zeit davor und kommt es darauf an, bricht das Programm ab |
| `schritte` | alle Änderungen seit `anfang`, nach Datum sortiert, auch geplante |
| `kreise` | Gruppen von Erwerbern, die zusammengehören, z. B. `[["Anna", "Ben"]]`. Sonst `[]` |
| `weitereAbsprachen` | `"nein"`: Sonst gehört niemand zusammen. `"unklar"`: Das Programm rechnet beides und sagt, ob es darauf ankommt |
| `verluste` | siehe unten, oder `null` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

### Ein Schritt

| `art` | Felder |
| --- | --- |
| `verkauf` | `am` (Tag, an dem die Anteile übergehen), `von`, `an`, `nennbetrag` |
| `kapitalerhoehung` | `am` (Tag der Eintragung im Handelsregister), `neueAnteile` als Liste mit `name` und `nennbetrag` der neuen Anteile |

### Wer gehört zusammen?

Dafür gibt es keine feste Liste. Das BMF nennt Personen und Firmen, die sich nahestehen, und Erwerber mit gleichen Interessen, z. B. wenn sie die GmbH nach einer Absprache gemeinsam führen ([BMF-Schreiben vom 28.11.2017](https://ksth.bundesfinanzministerium.de/ksth/2026/B-Anlagen/Anlage-18/I/inhalt.html), Rn. 25 bis 28). Das Programm entscheidet das nicht.

### `verluste`

Nur für einen Wechsel im Jahr nach dem letzten Bescheid über den Verlust.

| Feld | Bedeutung |
| --- | --- |
| `endeJahr` | Jahr, zu dessen Ende die Verluste festgestellt sind, z. B. 2026 für einen Wechsel in 2027 |
| `vortrag` | `koerperschaftsteuer` und `gewerbesteuer`: Verluste laut Bescheid |
| `bisZumWechsel` | Ergebnis vom 1. Januar bis zum Tag des Wechsels, ebenfalls für beide Steuern. Verlust mit Minus |
| `reserven` | `wertAllerAnteile`: Wert der ganzen GmbH, meist der Preis auf 100 % hochgerechnet. `eigenkapital`: laut Steuerbilanz zum selben Zeitpunkt. `ohneBeteiligungenUndAusland`: `true`, wenn der GmbH keine anderen Firmen und kein Vermögen im Ausland gehören. Nicht bekannt: `null` |
| `fortfuehrung` | sechs Fragen zum Antrag nach § 8d KStG mit `"ja"`, `"nein"` oder `"unklar"`, oder `null` |

Die Fragen in `fortfuehrung` gelten für die Zeit vom Beginn des dritten Jahres vor dem Wechsel, oder seit der Gründung, bis zum Ende des Jahres mit dem Wechsel:

| Feld | Frage |
| --- | --- |
| `nurDieserBetrieb` | Hatte die GmbH nur diesen einen Betrieb? |
| `pausiert` | Wurde er eingestellt, stillgelegt oder verpachtet? |
| `andererZweck` | Gab es einen Wechsel der Branche oder einen zweiten Betrieb? |
| `mitunternehmer` | War oder wird die GmbH an einer Personengesellschaft beteiligt oder hat sie als Mutter einen Gewinnabführungsvertrag? |
| `unterWert` | Hat sie bei einer Umwandlung oder Einbringung etwas unter seinem vollen Wert übernommen? |
| `verlusteVorPause` | Stammt ein Teil der Verluste aus der Zeit vor einer früheren Pause oder aus einem anderen, beendeten Betrieb? Dieser Teil fällt auch mit Antrag weg |

## So rechnet das Programm

1. Anteile vor und nach jedem Schritt. Bei einer Kapitalerhöhung zählt, um wie viele Prozentpunkte ein Anteil wächst.
2. Je Erwerber oder Kreis: alles aus den letzten fünf Jahren zusammen. Wird ein Anteil später kleiner, bleibt der frühere Kauf trotzdem gezählt.
3. Über 50 %: Alte Verluste fallen weg. Ein Gewinn bis zum Tag des Wechsels wird vorher noch verrechnet (Rn. 33 und 34).
4. Stille Reserven retten Verluste in gleicher Höhe, zuerst den des laufenden Jahres (Rn. 61 und 62).

## Was offen ist

- **Ende der fünf Jahre am Wochenende oder Feiertag, auch wenn er nur in manchen Bundesländern gilt:** Ob sich die Frist verschiebt, ist nicht belegt. Kommt es darauf an, bricht das Programm ab.
- **Dieselben Anteile gehen hin und her oder wechseln im selben Kreis:** Ob sie doppelt zählen, ist nicht eindeutig. Kommt es darauf an, bricht das Programm ab.
- **Antrag nach § 8d KStG:** Das Programm prüft nur deine Antworten. Ob das Finanzamt zustimmt und ob sich der Antrag lohnt, sagt es nicht.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `mittelbar` | Bei einem Gesellschafter, der selbst eine Firma ist, hat in den letzten fünf Jahren der Besitzer gewechselt oder wechselt jetzt. Das zählt mit (§ 8c Abs. 1 Satz 1 KStG). |
| `konzern` | Anteile gehen innerhalb derselben Firmengruppe über, z. B. an die eigene Holding. Dafür gibt es eine Ausnahme (§ 8c Abs. 1 Satz 4 KStG). |
| `sanierung` | Der Einstieg soll die GmbH vor der Pleite retten (§ 8c Abs. 1a KStG). |
| `unentgeltlich` | Anteile wurden verschenkt oder vererbt (BMF-Schreiben vom 28.11.2017, Rn. 4). |
| `andereRechte` | Stimmrechte oder Gewinnanteile weichen von den Nennbeträgen ab, z. B. durch Vorzugsanteile, Stimmbindung, Genussrechte oder stille Beteiligungen. |
| `optionen` | Jemand hat eine Option, ein Vorkaufsrecht mit festem Preis oder hält Anteile als Treuhänder. |
| `eigeneAnteile` | Die GmbH hält eigene Anteile, hat Anteile eingezogen oder ihr Kapital herabgesetzt. |
| `umwandlung` | Es gab eine Verschmelzung, Spaltung oder einen Formwechsel der GmbH oder eines Gesellschafters. |
| `organschaft` | Es gibt einen Gewinnabführungsvertrag. |
| `personengesellschaft` | Die GmbH ist an einer GbR, KG oder OHG beteiligt, oder eine solche Gesellschaft hält Anteile an der GmbH. |
| `abweichendesJahr` | Das Geschäftsjahr ist nicht das Kalenderjahr. |
| `andereVerluste` | Es gibt Verluste mit eigenen Regeln: einen Zinsvortrag, Verluste aus dem Ausland oder einen Verlustvortrag, der schon nach § 8d KStG festgestellt ist. |

<!-- fragen:ende -->
