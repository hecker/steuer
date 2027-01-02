# Die Verspätungsdatei

Für alles, was zu spät ist: Steuererklärungen, Steuerzahlungen und die Offenlegung eines Jahresabschlusses. Fertiges Beispiel: [`beispiel/verspaetet-2024.json`](../beispiel/verspaetet-2024.json).

```sh
pnpm steuern verspaetet <datei>                       # Termine, Zuschläge, Zinsen, Stand heute
pnpm steuern verspaetet <datei> --json                # zur Weiterverarbeitung, mit allen Vorlagen
pnpm steuern verspaetet <datei> --vorlage einspruch   # Brief zum Ausfüllen
```

Vorlagen: `einspruch`, `aussetzung`, `stundung`, `erlass` (nur für Säumniszuschläge), `fristverlaengerung`. Passt eine nicht, nennt das Programm den Grund. Ob ein Antrag Erfolg hat, sagt es nicht.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **`null` heißt: noch nicht geschehen.** Das Feld wegzulassen bricht ab, damit nichts vergessen wird.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-verspaetet/1"` |
| `name` | Person oder Firma |
| `erklaerungen` | je Steuer und Jahr ein Eintrag, sonst `[]` |
| `zahlungen` | je verspäteter oder offener Zahlung ein Eintrag, sonst `[]` |
| `offenlegung` | nur bei GmbH und UG, sonst `null` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

## `erklaerungen`

| Feld | Bedeutung |
| --- | --- |
| `steuer` | `einkommensteuer`, `koerperschaftsteuer`, `umsatzsteuer` (Jahreserklärung), `gewerbesteuermessbetrag` |
| `jahr` | Steuerjahr, 2020 bis 2026 |
| `abgabepflicht` | `true`, wenn du diese Erklärung abgeben musstest, sonst `false`. Nicht geklärt: `null`. Siehe unten |
| `frist` | woher der Abgabetag kommt, siehe unten |
| `fristBis` | Abgabetag laut Finanzamt. Nur bei `angeordnet`, `verlaengert` und `aufgefordert` |
| `eingegangenAm` | Tag, an dem die Erklärung beim Finanzamt einging, oder `null` |
| `festgesetzt` | Steuer laut Bescheid, bei einer Schätzung die geschätzte. Ohne Bescheid das Ergebnis von `est`, `ust-jahr`, `holding` oder `gmbh`. Unbekannt: `null`. Ohne Soli und Kirchensteuer |
| `vorauszahlungen` | festgesetzte Vorauszahlungen für dieses Jahr. Bei der Umsatzsteuer die Summe der Voranmeldungen, mit Minus bei Erstattung |
| `abzugsbetraege` | einbehaltene Lohnsteuer und Kapitalertragsteuer, die angerechnet wird. Bei der Umsatzsteuer weglassen |
| `vorabGezahlt` | `true`, wenn du vor dem Bescheid freiwillig gezahlt hast. Zinsen sind dann nur ein Höchstbetrag |
| `bescheid` | erster Bescheid für dieses Jahr, oder `null` |

Beim Messbetrag `festgesetzt`, `vorauszahlungen`, `abzugsbetraege` und `vorabGezahlt` weglassen.

| `frist` | Wann |
| --- | --- |
| `gesetzlich` | du machst die Erklärung selbst |
| `steuerberatung` | eine Steuerberatung oder ein Lohnsteuerhilfeverein ist mit der Erklärung beauftragt |
| `angeordnet` | das Finanzamt hat die Erklärung von einer Steuerberatung früher angefordert (§ 149 Abs. 4 AO) |
| `verlaengert` | das Finanzamt hat die Frist verlängert |
| `aufgefordert` | du konntest davon ausgehen, keine Erklärung abgeben zu müssen, und wurdest dann dazu aufgefordert |

Nicht möglich sind Tage, die das Gesetz nicht zulässt: eine Verlängerung oder Aufforderung, die nicht über die gesetzliche Frist hinausgeht, und eine Anordnung vor dieser Frist.

Eine Erinnerung an eine Erklärung, die du ohnehin abgeben musst, ist keine dieser Arten. Dann gilt `gesetzlich`.

### `abgabepflicht`

Ohne Pflicht zur Abgabe gibt es keinen Verspätungszuschlag ([§ 152 Abs. 1 AO](https://www.gesetze-im-internet.de/ao_1977/__152.html)). Steht dort `null`, bleibt der Zuschlag offen. Fordert das Finanzamt die Erklärung an, ist sie immer Pflicht.

| Steuer | Oft keine Pflicht |
| --- | --- |
| Einkommensteuer | Nur Lohn mit Lohnsteuer und keiner der Gründe aus [§ 46 Abs. 2 Nr. 1 bis 7 EStG](https://www.gesetze-im-internet.de/estg/__46.html). Gründe für eine Pflicht sind z. B. andere Einkünfte oder Elterngeld über 410 €, mehrere Arbeitgeber zugleich oder Steuerklasse 5 bei einem Paar. Was es aus deinen Angaben erkennt, nennt `est` |
| Umsatzsteuer | Kleinunternehmer nach heutigem Recht ([§ 19 Abs. 1 UStG](https://www.gesetze-im-internet.de/ustg_1980/__19.html)). Ältere Jahre sind nicht geprüft, im Zweifel `null` |
| Gewerbesteuer-Messbetrag | Einzelunternehmen mit höchstens 24.500 € Gewerbeertrag ([§ 25 GewStDV](https://www.gesetze-im-internet.de/gewstdv_1955/__25.html)). Eine GmbH oder UG muss immer abgeben, außer sie ist von der Steuer befreit |

### `bescheid`

| Feld | Bedeutung |
| --- | --- |
| `bescheiddatum` | Datum oben im Bescheid, 2025 bis 2027 |
| `bekanntgabe` | wie der Bescheid kam, wie in der [Bescheiddatei](bescheiddatei.md#bekanntgabe) |
| `rechtsbehelfsbelehrung` | `true`, wenn im Bescheid steht, wie und bis wann du Einspruch einlegen kannst |
| `geschaetzt` | `true`, wenn das Finanzamt geschätzt hat, oft mit dem Hinweis „§ 162 AO“ |
| `vorbehalt` | `true`, wenn dort „unter Vorbehalt der Nachprüfung“ oder „§ 164 AO“ steht |
| `einspruchAm` | Tag, an dem dein Einspruch beim Finanzamt einging, oder `null` |

## `zahlungen`

| Feld | Bedeutung |
| --- | --- |
| `steuer` | `einkommensteuer`, `koerperschaftsteuer`, `solidaritaetszuschlag`, `umsatzsteuer`, `lohnsteuer`, `gewerbesteuer` |
| `betrag` | was am Fälligkeitstag offen war, ohne Zuschläge und Zinsen |
| `faelligAm` | Tag laut Bescheid oder Gesetz. Ein Wochenende verschiebt das Programm selbst |
| `grundlage` | `bescheid` oder `anmeldung` (Umsatzsteuer und Lohnsteuer) |
| `angemeldetAm` | nur bei `anmeldung`: Tag, an dem sie beim Finanzamt einging |
| `weg` | `ueberweisung` oder `lastschrift` |
| `mandatRechtzeitig` | nur bei `lastschrift`: `true`, wenn das Finanzamt das SEPA-Mandat spätestens am Fälligkeitstag hatte, bei späterer Anmeldung spätestens am Tag der Anmeldung. Kam es später oder scheiterte eine Abbuchung, `false`: Dann zählt der Tag, an dem das Geld einging |
| `gezahltAm` | Tag, an dem das Geld beim Amt einging, nicht der Tag deiner Überweisung. Noch offen: `null` |

## `offenlegung`

| Feld | Bedeutung |
| --- | --- |
| `stichtag` | letzter Tag des Geschäftsjahres |
| `groesse` | `kleinst-hinterlegung` (kleinste Gesellschaft, Bilanz nur hinterlegt), `klein`, `mittel-gross` |
| `offengelegtAm` | Tag, an dem alle Unterlagen vollständig übermittelt waren, oder `null` |
| `androhung` | `zugestelltAm` und `betrag` laut Schreiben des Bundesamts für Justiz, ohne dessen Kosten. Sonst `null` |
| `festsetzung` | `datum` und `zugestelltAm` der Entscheidung über das Ordnungsgeld, sonst `null` |

## Was offen bleibt

- **Muss oder darf:** Bis zu einem festen Tag entscheidet das Finanzamt, ob es einen Verspätungszuschlag gibt. Dann zeigt das Programm 0 € und den Betrag nach dem Gesetz, keinen Wert dazwischen.
- **Monatsende am Wochenende:** Ob ein angefangener Monat dann erst nach dem nächsten Werktag zählt, ist nicht belegt. Das Programm zählt den Monat und weist darauf hin.
- **Voranmeldung zu spät:** Das Gesetz nennt keinen Satz. Der Betrag bleibt offen.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `landwirtschaft` | Du hast Einkünfte aus Land- und Forstwirtschaft. Dafür gelten andere Fristen. |
| `geaenderterBescheid` | Der Bescheid ändert einen früheren Bescheid für dasselbe Jahr. Zinsen und Zuschläge werden dann anders gerechnet. |
| `rueckwirkung` | Ein Verlust aus einem späteren Jahr oder ein rückwirkendes Ereignis hat die Steuer geändert, z. B. eine nachträgliche Änderung des Kaufpreises. |
| `spaeteVorauszahlungen` | Das Finanzamt hat Vorauszahlungen erst nach dem Beginn der Zinsen festgesetzt oder geändert. |
| `betriebBeendet` | Die selbstständige Tätigkeit endete im Laufe des Jahres, und es geht um die Umsatzsteuer dieses Jahres. Dann war die Erklärung schon nach einem Monat fällig. |
| `teilzahlung` | Eine Steuer wurde in mehreren Teilen gezahlt oder verrechnet. |
| `stundungGewaehrt` | Das Finanzamt hat schon eine Stundung, Aussetzung der Vollziehung oder Ratenzahlung bewilligt. |
| `steuerstraftat` | Es läuft ein Strafverfahren oder eine Steuerfahndung, oder Einnahmen wurden bewusst verschwiegen. |
| `insolvenz` | Es läuft ein Insolvenzverfahren, oder es ist beantragt. |
| `kapitalmarkt` | Die Gesellschaft ist am Kapitalmarkt notiert, oder es geht um einen Konzernabschluss. |

<!-- fragen:ende -->
