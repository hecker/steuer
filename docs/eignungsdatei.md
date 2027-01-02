# Eignungsdatei

Die Antworten auf die Frage „Kann ich das selbst machen?“. `pnpm steuern eignung <datei>` macht daraus je Thema eine von drei Stufen:

| Stufe | Wann |
| --- | --- |
| **Geht hier** | Kein Sonderfall trifft zu, und es kommt weder ein Steuerbetrag noch eine Erklärung heraus. Das sind zurzeit nur Abgabefristen, E-Rechnung, Kontoabgleich, Abruf und Belegablage |
| **Geht mit Vorsicht** | Kein Sonderfall trifft zu, aber noch keine Steuerberatung hat die Rechnung gegengelesen, oder das Ergebnis hängt an Annahmen |
| **Lass es prüfen** | Ein Sonderfall trifft zu, du weißt eine Antwort nicht, das Jahr fehlt, der Befehl bricht ab oder warnt, oder ein Thema, das Zahlen dafür liefert, geht nicht |

Die Fälle stehen in [Was geht nicht](was-geht-nicht.md). Zuerst kommen wenige einfache Fragen, jede mit dem, was sie abdeckt. Erst nach einem Ja zeigt das Programm die einzelnen Fälle dahinter. Themen für einen einzelnen Zweck, z. B. eine Schenkung, fragen gleich nach ihren Fällen. Für Fälle ohne kurze Frage zeigt das Programm den Satz von dort. Nach bloßen Hinweisen, bei denen das Ergebnis trotzdem stimmt, fragt es nicht, z. B. nach der Höhe der Kirchensteuer auf dein übriges Einkommen. Sie stehen in der Ausgabe von `pnpm steuern umfang`.

Zinsen, Dividenden und Kursgewinne, von denen die Bank Steuer und bei Mitgliedern einer Kirche auch Kirchensteuer abgezogen hat, gehören in der Regel nicht in die Erklärung (§ 43 Abs. 5, § 51a Abs. 3 EStG). Dafür brauchst du `anlage-kap` nicht. Anders ist es ohne Abzug (§ 32d Abs. 3, § 51a Abs. 2d und 2e EStG) oder wenn du zu viel abgezogene Steuer zurückwillst (§ 32d Abs. 4 EStG). Dann rechnet `anlage-kap` auch die Kirchensteuer und Fonds oder ETFs im Depot im Ausland. Für Beiträge zu Riester oder Altersvorsorgedepot nimm `anlage-av` zusammen mit `est`.

Für gesetzliche Rente, Versorgungswerk und Basisrente nimm `anlage-r` zusammen mit `est`, für Pension und Betriebsrente mit Lohnsteuerbescheinigung `anlage-n` zusammen mit `est`. Private Renten und Geld aus Riester, Pensionskasse oder Direktversicherung gehen nicht. Ein Auto im eigenen Betrieb gehört zu `euer`, mit Umsatzsteuer auch zu `ustva` und `ust-jahr`. Die CSV von Depot, Broker oder Börse liest `depotimport`, die Steuer rechnen danach `anlage-kap`, `krypto` oder `holding`.

## Vorlage holen

```sh
pnpm steuern eignung                              # Schritt 1: Worum geht es? Zeigt, welche Themen du brauchst
pnpm steuern eignung --thema euer --thema est     # Schritt 2: wenige einfache Fragen, mit Datei zum Ausfüllen
pnpm steuern eignung --thema euer --thema est --ja <Kennung>   # Schritt 3: nur nach einem Ja, die Einzelheiten dazu, --ja auch mehrmals
```

Schritt 1 nennt auch die Vergleiche für Fragen wie „Lohnt sich das?“ oder „Privat oder Firma?“, mit den Angaben, die das Ergebnis am ehesten ändern, und häufige Fragen ohne Vergleich. Eine Eignungsdatei brauchst du dafür nicht.

Wer keine Besonderheiten hat, ist nach Schritt 2 fertig. Angestellte beantworten dafür nach der Auswahl der Themen zehn einfache Fragen und nennen das Jahr.

Ein vollständiges Beispiel mit erfundenen Angaben: [`beispiel/eignung-2025.json`](../beispiel/eignung-2025.json). Die Kennungen der Fragen hängen von den gewählten Themen ab. Nimm deshalb immer die Vorlage aus der Ausgabe.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `jahr` | Steuerjahr für alle Themen in der Datei. Bei `bescheid` das Jahr aus dem Datum des Bescheids, nicht das Steuerjahr. Bei `pruefung` ist es egal, gerechnet wird ab heute. Bei `auskunft` das Jahr, in dem der Antrag ankommt, beim Erbfall das Todesjahr, beim Hauskauf das Jahr des Kaufvertrags, bei `vorjahr` und `vorjahr-vergleich` das neue Jahr. Schritt 2 zeigt es je Thema. Für ein anderes Jahr nimm eine eigene Datei |
| `themen` | je Thema ein Eintrag |
| `antworten` | je Frage eine Antwort, siehe unten |
| `anderes` | was du sonst brauchst und in keiner Liste findest, als kurze Texte. Es gilt immer: Lass es prüfen |

Antworten:

| Wert | Bedeutung |
| --- | --- |
| `"nein"` | nichts davon trifft zu. Nur bei einfachen Fragen mit „Ja, wenn“ |
| `"weiß nicht"` | offen. Alle Themen, zu denen die Frage gehört, bekommen: Lass es prüfen |
| `["a", "c?"]` | nach einem Ja oder bei einer Liste: die Buchstaben, die zutreffen, mit Fragezeichen bei Unsicherheit. `[]` heißt: Keiner davon passt |
| `"ja"` | die Einzelheiten fehlen noch. Das Programm bricht ab und nennt den Aufruf, der sie zeigt |
| `null` | noch nicht gefragt. Das Programm bricht ab |

Ändert sich mit einer neuen Version eine Frage oder ein Fall dahinter, ändert sich die Kennung. Nur diese Frage ist dann neu zu beantworten.

**Ältere Dateien** mit `"format": "steuern-eignung/1"` haben andere Fragen. Das Programm erkennt sie, rechnet nicht damit und nennt den Aufruf für die neuen Fragen. Setz `format` auf `steuern-eignung/2` und ersetz alles unter `antworten`. Jahr, Themen, `rechnung`, `fragen` und `belege` können bleiben.

Je Thema:

| Feld | Bedeutung |
| --- | --- |
| `thema` | Name des Themas aus der Ausgabe, meist der Name des Befehls. `vorjahr-vergleich` gehört zum Befehl `vorjahr` mit `--anlage` |
| `name` | freiwillig, um zwei Einträge zum selben Thema zu unterscheiden, z. B. zwei Wohnungen. Die Antworten gelten für beide. Trifft ein Punkt nur auf eine Wohnung zu, nimm für sie eine eigene Datei |
| `rechnung` | freiwillig: womit der Befehl rechnen soll, siehe unten |
| `fragen` | freiwillig: Fragen an die Steuerberatung, als Texte |
| `belege` | freiwillig: Liste mit `was` und `vorhanden` (`true` oder `false`) |

`rechnung` hat `datei` und, wenn der Befehl sie braucht, `zeitraum` (`ustva`, `zm`, `lohnsteuer`), `angaben` (`gmbh`, `buecher`, `gewerbesteuer`, `aufgabe`, `konto`), `anlagen` (`est`, `feststellung`, `offenlegung` und andere, die `--anlage` kennen) und `auszuege` (`konto`). Pfade gelten ab dem Ordner der Eignungsdatei:

```json
"rechnung": {"datei": "buchungen-2026.json", "zeitraum": "2026-Q1"}
```

Bei `abgabe`, `belege`, `datev`, `datev-lesen`, `abruf`, `uebersicht` und `gesamtbild` gibt es `rechnung` nicht. Ihre Ausgabe nennt einzelne Umsätze oder fremde Akten. Starte sie selbst.

## Unterlagen für eine einmalige Prüfung

```sh
pnpm steuern eignung ~/Steuerunterlagen/2026/eignung-2026.json --paket > ~/Steuerunterlagen/2026/pruefung-2026.md
```

Das Dokument enthält Zusammenfassung, offene Fragen, Rechenweg, Belege und Grenzen. Der Rechenweg ist die Ausgabe des jeweiligen Befehls. Sind Zahlen geschätzt, steht das darüber. Beim Kontoabgleich stehen dort nur Ergebnis und Anzahl, keine einzelnen Umsätze, weil auch private dabei sein können. Gib die genannten Dateien mit, z. B. die Buchungsdatei, sonst kann niemand die einzelnen Angaben nachprüfen. Bei „Lass es prüfen“ steht dort kein Ergebnis, denn es wäre falsch. Das Dokument enthält deine Daten: Lies es, fülle die eckigen Klammern aus und gib es selbst weiter.

## Längere Frist mit Steuerberatung

Steuererklärungen für ein Jahr sind ohne Steuerberatung bis Ende Juli des nächsten Jahres fällig (§ 149 Abs. 2 AO). Ist jemand mit Befugnis beauftragt, sie zu erstellen, gilt der letzte Tag im Februar des übernächsten Jahres (§ 149 Abs. 3 AO). Fällt der Tag auf ein Wochenende oder einen Feiertag, zählt der nächste Werktag (§ 108 Abs. 3 AO).

| Jahr | ohne Steuerberatung | mit Auftrag zur Erstellung |
| --- | --- | --- |
| 2025 | 31.07.2026 | 01.03.2027 |
| 2026 | 02.08.2027 | 29.02.2028 |
| 2027 | 31.07.2028 | 28.02.2029 |

- Das gilt für Einkommen-, Körperschaft-, Gewerbe- und Umsatzsteuererklärungen und Feststellungserklärungen für das Jahr, nicht für Voranmeldungen, Offenlegung, Schenkung oder Einspruch.
- Das Finanzamt kann einen früheren Tag verlangen (§ 149 Abs. 4 AO).
- Für freiwillige Erklärungen von Angestellten gelten diese Tage nicht.
- **Offen:** Ob die längere Frist auch gilt, wenn eine Steuerberatung eine fertige Erklärung nur prüft, und ob ein Auftrag noch hilft, wenn die kürzere Frist schon vorbei ist. Das Programm verlässt sich auf beides nicht.
