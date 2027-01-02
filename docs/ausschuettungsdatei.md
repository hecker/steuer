# Die Ausschüttungsdatei

Eine JSON-Datei je Ausschüttung einer GmbH oder UG, auch einer Holding. Auszahlung 2025 bis 2027. Beispiel: [`ausschuettung-2026.json`](../beispiel/ausschuettung-2026.json), Rechenweg in [`beispiel/README.md`](../beispiel/README.md).

```sh
pnpm steuern ausschuettung <datei>                  # Steuer, Frist, Anmeldung, private Folgen
pnpm steuern ausschuettung <datei> --protokoll      # Vorlage für den Beschluss
pnpm steuern ausschuettung <datei> --bescheinigung  # Steuerbescheinigung je Gesellschafter, nach der Auszahlung
pnpm steuern ausschuettung <datei> --json           # zur Weiterverarbeitung
```

Das Programm meldet nichts an und überweist nichts. Ob sich eine Ausschüttung lohnt, entscheidet ihr selbst.

## Reihenfolge

1. Der Jahresabschluss ist fertig und festgestellt. Soll beides in einer Versammlung geschehen, nimm [`offenlegung --protokoll`](offenlegungsdatei.md). Danach trägst du beides hier ein. Einen zweiten Beschluss braucht es nicht.
2. Kirchensteuer beim Bundeszentralamt für Steuern (BZSt) abfragen, je privatem Gesellschafter.
3. Rechnen, Beschluss fassen.
4. Am Tag der Auszahlung anmelden, Steuer zahlen und den Rest überweisen. Alles am selben Tag.
5. `ausgezahltAm` eintragen, Steuerbescheinigungen ausgeben.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`. Tage als `"JJJJ-MM-TT"`.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-ausschuettung/1"` |
| `firma`, `sitz`, `registergericht`, `registernummer` | genau wie im Handelsregister |
| `anschrift` | der Gesellschaft, für die Steuerbescheinigung |
| `rechtsform`, `stammkapital` | `gmbh` oder `ug`, ganzes Stammkapital laut Vertrag |
| `abschluss` | der festgestellte Abschluss, aus dem ausgeschüttet wird, siehe unten |
| `vorjahresende` | Werte am 31.12. vor dem Jahr der Auszahlung, siehe unten |
| `fruehereAusschuettungen` | was im Jahr der Auszahlung schon ausgeschüttet wurde, vor Steuern, sonst `"0,00"`. Es zählt für die Grenze und den neuen Vortrag |
| `beschluss` | siehe unten |
| `ausgezahltAm` | Tag der Überweisung, bis dahin `null`. Liegt er nach dem beschlossenen Tag, rechnet das Programm Steuer und Frist, gibt aber keine Steuerbescheinigung aus. Davor oder erst im nächsten Jahr bricht ab |
| `gesellschafter` | alle Gesellschafter, siehe unten |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen) |

### `abschluss`

| Feld | Bedeutung |
| --- | --- |
| `jahr`, `festgestelltAm` | Geschäftsjahr und Tag der Feststellung |
| `jahresergebnis`, `vortrag` | Verluste mit Minus |
| `gesetzlicheRuecklage` | nur UG unter 25.000 € Stammkapital: was aus diesem Ergebnis in die Rücklage geht. Sonst `"0,00"` |
| `spaeterAusgeschuettet` | nur wenn der Abschluss nicht der letzte vor dem Jahr der Auszahlung ist, dann Pflicht: was nach seinem Ende bis zum 31.12. vor dem Jahr der Auszahlung ausgeschüttet wurde, vor Steuern |
| `spaetererVerlust` | nur UG unter 25.000 € Stammkapital mit einem solchen älteren Abschluss, dann Pflicht: Verluste im selben Zeitraum, alle Verlustjahre zusammen, ohne Minus. Den Verlust deckt zuerst der Gewinnvortrag, so viel ist nicht mehr frei |

Ausgeschüttet werden kann höchstens Jahresergebnis und Vortrag, ohne die gesetzliche Rücklage und ohne das, was seit dem Ende dieses Geschäftsjahres schon ausgeschüttet wurde.

### `vorjahresende`

| Feld | Bedeutung |
| --- | --- |
| `eigenkapital` | ganzes Eigenkapital laut Bilanz: Stammkapital, Rücklagen, Vortrag und Jahresergebnis |
| `nichtEingefordert` | Teil des Stammkapitals, den die Gesellschafter noch nicht eingefordert hatten, sonst `"0,00"`. Er ist im Eigenkapital laut Bilanz schon abgezogen |
| `einlagekonto` | steuerliches Einlagekonto laut Feststellungsbescheid. Ohne frühere Einlagen `"0,00"` |

Daraus rechnet das Programm, ob ein Teil Rückzahlung von Einlagen ist (§ 27 KStG). Zuerst gilt immer der Gewinn als ausgeschüttet. Wählen lässt sich das nicht.

Ist Stammkapital nicht eingefordert, rechnet das Programm nur, wenn das Eigenkapital nach der Ausschüttung noch das ganze Stammkapital deckt. Dann ist die Grenze aus § 30 Abs. 1 GmbHG sicher eingehalten.

### `beschluss`

| Feld | Bedeutung |
| --- | --- |
| `ort`, `beschlossenAm` | auch ein geplanter Tag |
| `auszahlungAm` | im selben Jahr wie der Beschluss, am besten ein Werktag. An diesem Tag ist die Steuer fällig |
| `betrag` | alle zusammen, vor Steuern. Er muss nach Anteilen auf den Cent aufgehen |
| `alleAnwesend` | muss `true` sein |
| `besondereRegeln` | muss `false` sein: Der Gesellschaftsvertrag regelt Stimmen oder Gewinn nicht anders als das Gesetz |

### `gesellschafter`

| Feld | Bedeutung |
| --- | --- |
| `name`, `anschrift`, `anteil` | Anteil am Stammkapital in Euro |
| `vertretenDurch` | bei einer Firma Pflicht, sonst nur bei Vertretung |
| `art` | `privat` oder `gmbh` (auch UG) |
| `kirchensteuer` | nur privat: `keine`, `8` oder `9`, laut Antwort des BZSt |
| `kirchenabfrage` | nur privat: `abgefragt`, `offen`, oder `kein-mitglied`. Das letzte gilt nur für den einzigen Gesellschafter, der die Geschäfte selbst führt und sicher keiner Religionsgemeinschaft mit Kirchensteuer angehört |
| `religionsgemeinschaft` | nur mit Kirchensteuer |
| `privat` | freiwillig, für den Vergleich der privaten Steuer |

Mit `offen` ist das Ergebnis vorläufig, und es gibt keine Steuerbescheinigung.

### `privat`

Vergleicht drei Wege: fester Satz von 25 %, Günstigerprüfung und Teileinkünfteverfahren. Nur ohne Kirchensteuer. Für 2027 gilt nach heutigem Gesetz der Tarif von 2026. Ein Entwurf im Bundestag kann das noch ändern, das Programm weist darauf hin.

| Feld | Bedeutung |
| --- | --- |
| `zusammenveranlagung` | gemeinsame Steuererklärung als Paar |
| `zuVersteuerndesEinkommen` | des ganzen Jahres, ohne diese Ausschüttung |
| `freierPauschbetrag` | noch freier Teil des Sparer-Pauschbetrags |
| `werbungskosten` | Kosten für diesen Anteil, z. B. Zinsen für den Kauf. Sie zählen nur beim Teileinkünfteverfahren |
| `taetigMitEinfluss` | arbeitet für die Gesellschaft und hat maßgeblichen Einfluss |
| `andereKapitalertraege`, `besonderheiten` | müssen `false` sein. `besonderheiten` meint Kinder, Lohnersatz wie Elterngeld, besondere Steuersätze und Steuerermäßigungen |

## Danach: Jahresabschluss

Bei einer GmbH oder UG mit laufendem Geschäft kommt `fuerAbschluss` aus `--json` in die [Abschlussdatei](abschlussdatei.md#ausschuettungen) für das Jahr der Auszahlung. Prüf vorher, ob die Steuer wirklich an diesem Tag und in dieser Höhe gezahlt wurde. Eine Holding trägt die Ausschüttung als Vorgang in die [Holdingdatei](holdingdatei.md) ein. Dort stehen auch die Felder für mehrere Gesellschafter und Kirchensteuer.

## Was nicht belegt ist

- Ob die Ausschüttung in Zeile 22 oder 23 der Anmeldung gehört. Lies im Formular den Text daneben.
- Ob das Formular den Soli aus der abgerundeten Kapitalertragsteuer rechnet. Weicht es um wenige Cent ab, gilt das Formular.
- Das Muster der Steuerbescheinigung für Auszahlungen 2025.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `zahlungsprobleme` | Nach der Auszahlung kann die Gesellschaft in den nächsten 24 Monaten vielleicht nicht alles bezahlen, oder sie ist vielleicht überschuldet. Dann darf sie nicht einfach ausschütten, und die Geschäftsführung haftet. |
| `vorab` | Ausgeschüttet wird Gewinn eines Jahres, dessen Abschluss noch nicht festgestellt ist (Vorabausschüttung). |
| `schonVerwendet` | Über den Gewinn aus diesem Abschluss gibt es schon einen anderen Beschluss. |
| `ruecklagen` | Ausgeschüttet wird auch Geld aus der Kapitalrücklage, aus anderen Rücklagen oder aus einer Herabsetzung des Stammkapitals. |
| `nichtNachAnteilen` | Die Gesellschafter bekommen nicht genau so viel, wie ihrem Anteil am Stammkapital entspricht, oder die Gesellschaft hält eigene Anteile. |
| `keinGeld` | Statt Geld gibt es Sachwerte, oder die Ausschüttung wird gestundet, verrechnet oder in Raten gezahlt. |
| `steuerUebernommen` | Die Gesellschaft zahlt den vollen Betrag aus und trägt die Steuer der Gesellschafter selbst. |
| `andereEmpfaenger` | Ein Gesellschafter wohnt oder sitzt im Ausland, ist eine Personengesellschaft, ein Verein oder eine Stiftung, hält den Anteil in einem Betrieb, zusammen mit anderen oder für andere, oder jemand hat ein Recht am Gewinn (Nießbrauch, Pfand). |
| `befreiung` | Ein Gesellschafter hat eine Bescheinigung vom Finanzamt, nach der keine oder weniger Kapitalertragsteuer abgezogen wird. |
| `anteilswechsel` | Zwischen dem Ende des Geschäftsjahres und der Auszahlung wurden Anteile verkauft, verschenkt, vererbt, eingebracht oder neu ausgegeben. |
| `ausschuettungssperre` | In der Bilanz stehen selbst entwickelte Software oder andere selbst geschaffene Werte, aktive latente Steuern oder Vermögen für Betriebsrenten, oder es gibt Rückstellungen für Betriebsrenten. |
| `steuerbilanz` | Die Steuerbilanz weicht von der Handelsbilanz ab, oder das Geschäftsjahr ist nicht das Kalenderjahr. |
| `umwandlung` | Die Gesellschaft ist durch Umwandlung oder Einbringung entstanden, hat eine andere aufgenommen, hat einen Gewinnabführungsvertrag oder ist aufgelöst. |

<!-- fragen:ende -->
