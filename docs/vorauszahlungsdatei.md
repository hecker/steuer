# Die Vorauszahlungsdatei

Eine JSON-Datei je Jahr, für 2026 und 2027. Sie enthält deine Annahmen für das Jahr und die Vorauszahlungen aus den Bescheiden. Fertige Beispiele: [`vorauszahlungen-2027.json`](../beispiel/vorauszahlungen-2027.json) mit eigenem Gewinn und [`vorauszahlungen-atelier-2026.json`](../beispiel/vorauszahlungen-atelier-2026.json) mit Gewinn aus der Buchungsdatei.

```sh
pnpm steuern vorauszahlungen <datei>                             # Steuern schätzen, Zahlungstage, Betrag je Monat
pnpm steuern vorauszahlungen <datei> --anlage <buchungsdatei>    # Gewinn und Umsatzsteuer aus den Buchungen
pnpm steuern vorauszahlungen <datei> --schreiben                 # Vorlage für die Anträge
pnpm steuern vorauszahlungen <datei> --json                      # zur Weiterverarbeitung
```

**Das Ergebnis ist eine Schätzung.** Sie ist nur so gut wie deine Annahmen. Die Steuer setzen Finanzamt und Gemeinde fest. Das Programm sendet nichts.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **Trifft ein Teil nicht zu,** schreib `null`. Weglassen bricht ab.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-vorauszahlungen/1"` |
| `jahr` | 2026 oder 2027 |
| `art` | `"person"` für Freiberufler und Einzelunternehmen, `"gesellschaft"` für GmbH und UG |
| `betrieb` | Name. Mit Buchungsdatei genau wie dort |
| `stand` | Tag, für den deine Angaben gelten, meist heute. Ab diesem Monat rechnet der Betrag zum Zurücklegen |
| `beginn` | Tag, an dem die Tätigkeit in diesem Jahr begann, sonst `null` |
| `finanzamt` | Name, für den Brief |
| `steuernummer` | für den Brief oder `null`, dann bleibt ein Platzhalter |
| `grund` | ein bis zwei Sätze, warum der Gewinn niedriger ist, oder `null` |
| `ruecklage` | So viel liegt für Steuern schon auf der Seite |
| `weitereZahlungen` | Liste mit `was`, `betrag`, `faellig`: andere Steuern, z. B. eine Nachzahlung für ein früheres Jahr, auch Umsatzsteuer aus der Jahreserklärung, Kirchensteuer oder die Sondervorauszahlung. Ist etwas schon überfällig, trag `stand` als Tag ein. Sonst `[]` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen). Ohne Gewerbesteuer dürfen `mehrereGemeinden`, `grundbesitz` und `hoheFinanzierungskosten` fehlen, bei GmbH und UG `weitererBetrieb`, `vermietungNeu`, `sondertarif` und `verlustAnderesJahr` |

## `gewinn`

| Feld | Bedeutung |
| --- | --- |
| `bis` | letzter Tag des Monats, bis zu dem alles gebucht ist. Noch nichts gebucht: `null` |
| `bisher` | Gewinn bis dahin: Einnahmen minus Kosten, **ohne Umsatzsteuer** und **ohne Einkommensteuer, Körperschaftsteuer und Gewerbesteuer abzuziehen**. Auch gezahlte Vorauszahlungen sind keine Kosten (§ 4 Abs. 5b und § 12 Nr. 3 EStG, § 10 Nr. 2 KStG). Hast du sie schon abgezogen, rechne sie wieder dazu, sonst sind alle Steuern zu niedrig. `null` heißt: aus der Buchungsdatei. Das geht nur für `"person"` und nur für Jahre mit EÜR, im Moment 2026 |
| `rest` | Gewinn für die Monate danach, gerechnet wie `bisher`. Ein eigener Betrag oder `"hochrechnen"`: so viel je Monat wie bisher im Durchschnitt. Einen Verlust rechnet das Programm nicht hoch, dann ist ein eigener Betrag nötig. Bei weniger als drei Monaten warnt es |

Aus der Buchungsdatei zählt das Programm den Gewinn ohne Umsatzsteuer. Beträge für das ganze Jahr, z. B. die Abschreibung, rechnet es nicht hoch. Ist das ganze Jahr gebucht, gilt der Gewinn der EÜR.

## `einkommensteuer`

Nur bei `"person"`, sonst `null`. Viele Werte stehen im letzten Einkommensteuerbescheid. Prüfe, ob sie dieses Jahr noch passen.

| Feld | Bedeutung |
| --- | --- |
| `veranlagung` | `"einzeln"` oder `"zusammen"` |
| `weitereEinkuenfte` | Liste mit `was` und `betrag`: alles außer dem Betrieb, auch vom Partner. Lohn nach Abzug der Werbungskosten, Vermietung als Überschuss. Ohne Kapitalerträge, für die schon 25 % einbehalten sind. Sonst `[]` |
| `abzuege` | alles, was danach noch abgeht: Krankenversicherung, Altersvorsorge ohne Riester, Spenden, Kirchensteuer und so weiter. Im Bescheid ist das der Unterschied zwischen der Summe der Einkünfte und dem Einkommen. Ohne Kinderfreibeträge. Riester und Kinderfreibeträge zählen bei Vorauszahlungen nicht (§ 37 Abs. 3 Satz 6 und 12 EStG) |
| `davonSpendenUndAehnliches` | der Teil davon für Spenden, Kirchensteuer, Kinderbetreuung, Schulgeld, erste Ausbildung, Unterhalt und außergewöhnliche Belastungen. Bis 600 € zählt er bei den Vorauszahlungen nicht (§ 37 Abs. 3 Satz 4 EStG) |
| `lohnsteuer`, `soliVomLohn` | was der Arbeitgeber im ganzen Jahr einbehält, bei `"zusammen"` von beiden |
| `kirchensteuerpflichtig` | `true` oder `false`. Das Programm rechnet sie nicht in den Betrag ein. Es nennt dann nur eine Größenordnung mit 9 % |
| `festgesetzt`, `soliFestgesetzt` | siehe unten |

## `koerperschaftsteuer`

Nur bei `"gesellschaft"`, sonst `null`.

| Feld | Bedeutung |
| --- | --- |
| `nichtAbziehbareKosten` | Kosten, die den Gewinn in der Buchhaltung senken, aber nicht die Steuer, z. B. 30 % der Bewirtung. Für das ganze Jahr, ohne Körperschaft- und Gewerbesteuer |
| `verlustvortrag` | laut Bescheid zum Ende des Vorjahres |
| `festgesetzt`, `soliFestgesetzt` | siehe unten |

## `gewerbesteuer`

`null` nur bei freien Berufen. Ob du ein Gewerbe hast, entscheidet das Finanzamt.

| Feld | Bedeutung |
| --- | --- |
| `gemeinde` | Name, für den Brief |
| `hebesatz` | Prozentsatz der Gemeinde in diesem Jahr, z. B. `400` |
| `verlustvortrag` | Gewerbeverlust laut Bescheid zum Ende des Vorjahres |
| `festgesetzt` | siehe unten |

## `festgesetzt` und `soliFestgesetzt`

| Feld | Bedeutung |
| --- | --- |
| `raten` | genau vier Beträge aus dem letzten Bescheid über die Vorauszahlungen, in der Reihenfolge der Zahlungstage. Nichts festgesetzt: viermal `"0,00"` |
| `gezahlt` | was davon für dieses Jahr schon bezahlt ist |

Einkommensteuer, Körperschaftsteuer und Soli sind am 10. März, Juni, September und Dezember fällig, Gewerbesteuer am 15. Februar, Mai, August und November. Fällt der Tag auf ein Wochenende oder einen Feiertag, gilt der nächste Werktag.

## `umsatzsteuer`

`null`, wenn du keine Voranmeldungen abgibst.

| Feld | Bedeutung |
| --- | --- |
| `voranmeldung` | `"monat"` oder `"quartal"` |
| `dauerfristverlaengerung` | `true` oder `false` |
| `erwartet` | Liste mit `zeitraum` (`2027-Q3` oder `2027-07`) und `betrag`: Umsatzsteuer nach Abzug der Vorsteuer. Erwartest du eine Erstattung, mit Minus. Nötig ist jeder Zeitraum, dessen Zahlungstag noch kommt, am Jahresanfang auch die letzten aus dem Vorjahr. Ist dort nichts mehr offen, `"0,00"`. Mit Buchungsdatei kommen die gebuchten Zeiträume von dort |

## So rechnet das Programm den Betrag je Monat

- Zurückgelegt wird zum ersten Mal sofort, danach am Anfang jedes Monats.
- Der Betrag reicht für jede Zahlung an ihrem Tag. Eine hohe Zahlung im nächsten Monat macht ihn also größer.
- Nachzahlungen nach dem Steuerbescheid und Umsatzsteuer, die erst im neuen Jahr fällig ist, sollen Ende Dezember da sein.
- Es zählen die Vorauszahlungen, die jetzt festgesetzt sind. Auch nach einem Antrag gelten sie, bis ein neuer Bescheid da ist.
- Erstattungen zieht das Programm nicht ab.

## Der Antrag

Eine Vorlage gibt es nur für Vorauszahlungen, die nach deiner Schätzung zu hoch sind. Bis 100 € Unterschied im Jahr gilt „passt“, genauer ist keine Schätzung. Bei der Einkommensteuer und Körperschaftsteuer geht sie an das Finanzamt, bei der Gewerbesteuer an Gemeinde und Finanzamt. In „Mein ELSTER“ gibt es dafür auch das Formular „Antrag auf Anpassung von Vorauszahlungen“. Seinen Inhalt haben wir nicht geprüft.

Möglich ist die Anpassung bis 15 Monate nach Ende des Jahres (§ 37 Abs. 3 Satz 3 EStG, § 19 Abs. 3 GewStG). Ob Finanzamt und Gemeinde dem Antrag folgen, entscheiden sie.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `abweichendesWirtschaftsjahr` | Das Geschäftsjahr ist nicht das Kalenderjahr. Dann gelten andere Zahlungstage (§ 31 Abs. 2 KStG, § 19 Abs. 1 Satz 2 GewStG). |
| `mehrereGemeinden` | Bei Gewerbesteuer: Der Betrieb hat Räume, Lager oder andere feste Orte in mehr als einer Gemeinde oder zieht in diesem Jahr um (§ 28 GewStG). |
| `weitererBetrieb` | Du oder dein Partner habt noch einen weiteren Betrieb, oder ihr seid an einer GbR, KG oder OHG beteiligt (§ 35 EStG). |
| `betriebsende` | Der Betrieb oder ein Teil davon wird in diesem Jahr verkauft, verschenkt oder aufgegeben. |
| `ausland` | Es gibt Einkünfte aus dem Ausland, oder du wohnst nicht das ganze Jahr in Deutschland. |
| `beteiligungen` | Zum Betrieb oder zur Gesellschaft gehören Anteile an anderen Firmen, oder sie ist eine Holding. Dividenden und Verkäufe zählen anders (§ 8b KStG, § 9 Nr. 2a GewStG). |
| `grundbesitz` | Bei Gewerbesteuer: Ein eigenes Grundstück oder Gebäude gehört zum Betrieb (§ 9 Nr. 1 GewStG). |
| `hoheFinanzierungskosten` | Bei Gewerbesteuer: Zinsen, Mieten, Leasing und Lizenzen des Betriebs können zusammen über 200.000 € im Jahr liegen (§ 8 Nr. 1 GewStG). |
| `vermietungNeu` | Du erwartest einen Verlust aus einer Wohnung oder einem Haus, das du in diesem Jahr kaufst oder fertig baust. Er zählt bei Vorauszahlungen erst im nächsten Jahr (§ 37 Abs. 3 Satz 8 EStG). |
| `sondertarif` | Du bekommst Elterngeld, Arbeitslosengeld oder anderen Lohnersatz, eine Abfindung oder nutzt eine andere Sonderregel für den Steuersatz (§§ 32b, 34, 34a EStG). |
| `verlustAnderesJahr` | Bei der Einkommensteuer soll ein Verlust aus einem anderen Jahr zählen (§ 10d EStG). |
| `befreiung` | Der Betrieb oder die Gesellschaft kann ganz oder zum Teil von der Steuer befreit sein, z. B. kleine Solaranlagen, Pflege, Unterricht oder Gemeinnützigkeit (§ 3 GewStG, § 5 KStG). |

<!-- fragen:ende -->
