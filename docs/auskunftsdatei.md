# Die Auskunftsdatei

Eine JSON-Datei je Antrag auf verbindliche Auskunft (§ 89 Abs. 2 AO). Damit fragst du das Finanzamt **vor** einem großen Schritt, wie es ihn besteuert. Seine Antwort bindet, wenn du den Schritt genau so machst. Fertiges Beispiel: [`beispiel/auskunft-2027.json`](../beispiel/auskunft-2027.json).

```sh
pnpm steuern auskunft <datei>               # geht es, was kostet es, was fehlt noch
pnpm steuern auskunft <datei> --json        # zur Weiterverarbeitung
pnpm steuern auskunft <datei> --schreiben   # Vorlage für den Antrag
```

Das Programm prüft nicht, ob deine Ansicht stimmt, und erfindet keinen Text. Es sendet nichts.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **Texte** sind Listen, ein Eintrag je Absatz. Fehlt ein Text noch, schreib `[]`. Die Gebühr siehst du dann schon, die Vorlage erst, wenn alles da ist.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-auskunft/1"` |
| `vorhaben` | kurzer Titel |
| `eingang` | Tag, an dem der Antrag beim Finanzamt ankommen soll oder angekommen ist, 2026 oder 2027 |
| `umsetzungAb` | Tag, ab dem der Schritt frühestens passieren soll. Ist er erreicht, gibt es keine Vorlage mehr |
| `einbringung` | `true`, wenn jemand Anteile oder einen Betrieb gegen neue Anteile in eine GmbH, UG oder AG einbringt (§§ 20, 21 UmwStG). Dann stellen alle den Antrag gemeinsam |
| `antragsteller` | Liste mit `name` und `art`: `"person"` oder `"gesellschaft"`. Ohne Einbringung genau ein Eintrag. Mit Einbringung alle Beteiligten, je mit `rolle`: `"einbringend"` oder `"uebernehmend"` |
| `empfangsbevollmaechtigt` | nur bei einer Einbringung: wer die Briefe für alle bekommt |
| `steuerarten` | Liste: `einkommensteuer`, `koerperschaftsteuer`, `gewerbesteuer`, `umsatzsteuer`, `schenkungsteuer`, `grunderwerbsteuer` |
| `gewerbesteuer` | `"betroffen"`, `"nicht-betroffen"` oder `"ausgenommen"`. Ausgenommen heißt: Sie wäre betroffen, du fragst aber ausdrücklich nicht danach. Das steht dann auch im Antrag. Bei einer GmbH, UG oder AG ist sie meist betroffen |
| `zeitraum` | `null`, wenn sich der Schritt einmal auswirkt, z. B. bei einem Verkauf, einer Schenkung oder einem Hauskauf. Wirkt er sich jedes Jahr aus, `von` und `bis`: die Jahre, für die die Auskunft gelten soll |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen) |

## Deine Texte

Alle sind Pflicht im Antrag (§ 1 Abs. 1 StAuskV). Nur du kennst den Fall.

| Feld | Was hineingehört |
| --- | --- |
| `sachverhalt` | Was du vorhast: wer, was, wann, mit wem, zu welchem Preis. Vollständig, auch was dagegen spricht. Nur was hier steht, ist später gedeckt |
| `interesse` | Warum die Antwort für deine Steuer wichtig ist |
| `rechtsproblem` | Was unklar ist, mit der Vorschrift |
| `rechtsstandpunkt` | Deine eigene Ansicht, ausführlich begründet |
| `rechtsfragen` | Genaue Fragen zu diesem Fall. „Welche Steuern fallen an?“ reicht nicht. Jeder weitere Sachverhalt ist ein eigener Antrag mit eigener Gebühr (AEAO zu § 89 AO, Nr. 4.1.2) und braucht eine eigene Datei |

## `gegenstandswert`

Er bestimmt die Gebühr: die Steuer nach deiner Ansicht gegen die Steuer, wenn das Finanzamt das Gegenteil annimmt.

| Feld | Bedeutung |
| --- | --- |
| `art` | `"steuerunterschied"`, oder `"nicht-bestimmbar"`, wenn sich der Betrag weder ausrechnen noch schätzen lässt |
| `auswirkungen` | nur bei `"steuerunterschied"`: je Steuer ein Eintrag mit `steuer`, `eigeneAnsicht` und `gegenansicht`, mit `zeitraum` auch `jahr` und dann für jedes Jahr einer |
| `erlaeuterung` | wie du auf die Beträge kommst, oder warum es keine gibt |

- Soli und Kirchensteuer zählen nicht mit. Lass sie weg.
- Wirkt sich der Fall jedes Jahr aus, zählt der Durchschnitt eines Jahres. Eine einmalige Steuer zählt ganz. Kommt beides zusammen oder gibt es in einem Jahr keinen Unterschied, bricht das Programm ab.
- Steigt eine Steuer und sinkt dafür eine andere, bricht es auch ab, z. B. bei „Freiberufler oder Gewerbe?“.
- Unter 10.000 € gibt es keine Gebühr. Bei genau 10.000 € sind es 283 €, bei 100.000 € 1.198 €, bei 30 Millionen € und mehr 128.038 €.
- Ohne bestimmbaren Wert kostet jede angefangene halbe Stunde 50 €. Unter zwei Stunden kostet es nichts.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `verwirklicht` | Der Schritt ist im Wesentlichen schon passiert, lässt sich nicht mehr anders machen oder muss passieren, bevor das Finanzamt entschieden hat. Dann ist eine verbindliche Auskunft ausgeschlossen (AEAO zu § 89 AO, Nr. 3.5.2). Ein Antrag kann trotzdem Gebühr kosten. Die Frage klärt sich erst mit der Steuererklärung und dem Bescheid. |
| `varianten` | Es ist noch nicht ernsthaft geplant, oder das Finanzamt soll mehrere Varianten vergleichen. Eine Auskunft gibt es nur für einen bestimmten, ernsthaft geplanten Schritt (AEAO zu § 89 AO, Nr. 3.4.2 und 3.5.1). Entscheide dich zuerst für einen Weg. |
| `steuervorteil` | Es geht vor allem darum, einen Steuervorteil zu erzielen, z. B. mit einem Steuersparmodell. Dass du Steuern sparst, reicht dafür nicht. Dann soll das Finanzamt keine Auskunft geben (AEAO zu § 89 AO, Nr. 3.5.4). |
| `fremdeSteuer` | Es geht um die Steuer einer anderen Person oder Firma, die es schon gibt. Den Antrag kann nur stellen, um wessen Steuer es geht (AEAO zu § 89 AO, Nr. 3.2.2 und 3.4.3). |
| `bereitsBeantragt` | Für denselben Fall ist schon bei einem anderen Finanzamt oder beim Bundeszentralamt für Steuern eine Auskunft beantragt. Im Antrag musst du erklären, dass das nicht so ist (§ 1 Abs. 1 Nr. 6 StAuskV). |
| `nochNichtGegruendet` | Der Schritt soll durch eine Firma passieren, die es noch nicht gibt. Dafür gelten eigene Regeln, wer den Antrag stellen darf (§ 1 Abs. 4 StAuskV). Das wird nicht unterstützt. |
| `gemeinsamerAntrag` | Mehrere müssten den Antrag gemeinsam stellen, oder eine Firma wird umgewandelt: GbR, andere Personengesellschaft, Erbengemeinschaft, Organschaft, Verschmelzung, Spaltung, Formwechsel, Einbringung in eine Personengesellschaft. Die Einbringung in eine GmbH, UG oder AG ist nicht gemeint. Dafür gelten teils eigene Regeln, wer den Antrag stellt und wo (§ 1 Abs. 2 und 3 StAuskV). Das wird nicht unterstützt. |
| `ausland` | Für den Antragsteller ist bei einer der Steuern noch kein deutsches Finanzamt zuständig, z. B. weil er im Ausland lebt. Dann ist oft das Bundeszentralamt für Steuern zuständig (§ 89 Abs. 2 Satz 3 AO). Das wird nicht unterstützt. |
| `verrechnungspreise` | Es geht um Preise zwischen verbundenen Firmen in verschiedenen Ländern oder um den Gewinn einer Betriebsstätte im Ausland. Dafür gibt es ein eigenes Verfahren (§ 89a AO). Eine verbindliche Auskunft soll es dann nicht geben (AEAO zu § 89 AO, Nr. 3.5.4). |

<!-- fragen:ende -->
