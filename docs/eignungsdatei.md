# Eignungsdatei

Die Antworten auf die Frage „Kann ich das selbst machen?“. `pnpm steuern eignung <datei>` macht daraus je Thema eine von drei Stufen:

| Stufe | Wann |
| --- | --- |
| **Geht hier** | Kein Sonderfall trifft zu, und es kommt weder ein Steuerbetrag noch eine Erklärung heraus. Das sind zurzeit nur Abgabefristen, E-Rechnung und Kontoabgleich |
| **Geht mit Vorsicht** | Kein Sonderfall trifft zu, aber noch keine Steuerberatung hat die Rechnung gegengelesen, oder das Ergebnis hängt an Annahmen |
| **Lass es prüfen** | Ein Sonderfall trifft zu, du bist bei einem unsicher, das Jahr fehlt, der Befehl bricht ab oder warnt, oder ein Thema, das Zahlen dafür liefert, geht nicht |

Die Fragen sind genau die Fälle aus [Was geht nicht](was-geht-nicht.md). Eine zweite Liste gibt es nicht.

## Vorlage holen

```sh
pnpm steuern eignung                              # alle Themen
pnpm steuern eignung --thema euer --thema est     # Fragen dazu und Datei zum Ausfüllen
```

Ein vollständiges Beispiel mit erfundenen Angaben: [`beispiel/eignung-2025.json`](../beispiel/eignung-2025.json).

```json
{
  "format": "steuern-eignung/1",
  "ohneBefehl": {"stand": "8ff86eee", "trifftZu": [], "unsicher": []},
  "anderes": [],
  "frist": {"finanzamtNenntTag": false, "landUndForst": false, "taetigkeitBeendet": false},
  "themen": [
    {"thema": "euer", "jahr": 2025, "stand": "86a3dc61", "trifftZu": [], "unsicher": [4]}
  ]
}
```

## Felder

| Feld | Bedeutung |
| --- | --- |
| `ohneBefehl` | Antworten zur Liste der Fälle, für die es gar keinen Befehl gibt |
| `anderes` | was du sonst brauchst und in keiner Liste findest, als kurze Texte. Es gilt immer: Lass es prüfen |
| `frist.finanzamtNenntTag` | das Finanzamt hat dir einen eigenen Tag für die Abgabe genannt |
| `frist.landUndForst` | du hast Einkünfte aus Land- und Forstwirtschaft |
| `frist.taetigkeitBeendet` | du hast deine selbständige Tätigkeit in dem Jahr beendet |
| `themen` | je Thema und Jahr ein Eintrag |

Je Thema:

| Feld | Bedeutung |
| --- | --- |
| `thema`, `jahr` | Name des Befehls und Steuerjahr, bei `auskunft` das Jahr, in dem der Antrag ankommt |
| `name` | freiwillig, um zwei Einträge zum selben Thema zu unterscheiden, z. B. zwei Wohnungen |
| `stand` | Kennung der Liste aus dem Fragebogen. Ändert sich die Liste mit einer neuen Version, bricht das Programm ab, und die Fragen sind neu zu beantworten |
| `trifftZu` | Nummern der Fälle, die zutreffen, oder `[]` |
| `unsicher` | Nummern, bei denen du unsicher bist, oder `[]` |
| `rechnung` | freiwillig: womit der Befehl rechnen soll, siehe unten |
| `fragen` | freiwillig: Fragen an die Steuerberatung, als Texte |
| `belege` | freiwillig: Liste mit `was` und `vorhanden` (`true` oder `false`) |

`rechnung` hat `datei` und, wenn der Befehl sie braucht, `zeitraum` (`ustva`, `zm`), `angaben` (`gmbh`, `gewerbesteuer`, `konto`), `anlagen` (`est`, `offenlegung`) und `auszuege` (`konto`). Pfade gelten ab dem Ordner der Eignungsdatei:

```json
"rechnung": {"datei": "buchungen-2026.json", "zeitraum": "2026-Q1"}
```

## Unterlagen für eine einmalige Prüfung

```sh
pnpm steuern eignung ~/Steuern/2026/eignung-2026.json --paket > ~/Steuern/2026/pruefung-2026.md
```

Das Dokument enthält Zusammenfassung, offene Fragen, Rechenweg, Belege und Grenzen. Der Rechenweg ist die Ausgabe des jeweiligen Befehls. Bei „Lass es prüfen“ steht dort kein Ergebnis, denn es wäre falsch. Das Dokument enthält deine Daten: Lies es, fülle die eckigen Klammern aus und gib es selbst weiter.

## Längere Frist mit Steuerberatung

Steuererklärungen für ein Jahr sind ohne Steuerberatung bis Ende Juli des nächsten Jahres fällig (§ 149 Abs. 2 AO). Ist jemand mit Befugnis beauftragt, sie zu erstellen, gilt der letzte Tag im Februar des übernächsten Jahres (§ 149 Abs. 3 AO). Fällt der Tag auf ein Wochenende oder einen Feiertag, zählt der nächste Werktag (§ 108 Abs. 3 AO).

| Jahr | ohne Steuerberatung | mit Auftrag zur Erstellung |
| --- | --- | --- |
| 2025 | 31.07.2026 | 01.03.2027 |
| 2026 | 02.08.2027 | 29.02.2028 |
| 2027 | 31.07.2028 | 28.02.2029 |

- Das gilt für Einkommen-, Körperschaft-, Gewerbe- und Umsatzsteuererklärungen für das Jahr, nicht für Voranmeldungen, Offenlegung, Schenkung oder Einspruch.
- Das Finanzamt kann einen früheren Tag verlangen (§ 149 Abs. 4 AO).
- Für freiwillige Erklärungen von Angestellten gelten diese Tage nicht.
- **Offen:** Ob die längere Frist auch gilt, wenn eine Steuerberatung eine fertige Erklärung nur prüft, und ob ein Auftrag noch hilft, wenn die kürzere Frist schon vorbei ist. Das Programm verlässt sich auf beides nicht.
