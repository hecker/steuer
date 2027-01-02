# Die Vorjahrdatei

Für den Umstieg: Werte aus dem letzten Jahr übernehmen, statt sie im neuen Jahr abzutippen. Jeder Wert trägt seine Fundstelle, also Datei und Seite. Was nicht aufgeht, bricht ab.

Es gibt zwei Arten:

| `art` | Wofür | Beispiel |
| --- | --- | --- |
| `"abschluss"` | Jahresabschluss einer GmbH, UG oder Holding übernehmen | [`vorjahr-gmbh-2025.json`](../beispiel/vorjahr-gmbh-2025.json) |
| `"erklaerung"` | Anlage EÜR, V, N oder KAP mit dem neuen Jahr vergleichen | [`vorjahr-euer-2025.json`](../beispiel/vorjahr-euer-2025.json) |

```sh
pnpm steuern vorjahr beispiel/vorjahr-gmbh-2025.json                                        # Abschluss übernehmen
pnpm steuern vorjahr beispiel/vorjahr-euer-2025.json --anlage beispiel/abgang-2026.json     # Erklärung vergleichen
```

Mit `--json` kommt das Ergebnis zur Weiterverarbeitung. Das Programm liest keine PDF. Die Werte überträgt dein KI-Agent oder du, das Programm prüft sie.

## Grundregeln

- **`jahr`** ist das alte Jahr. Übernommen wird in das Jahr danach.
- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **`quelle`** gehört zu jedem Wert: `{"datei": "abschluss-2025.pdf", "seite": 3}`. Gemeint ist die Seite der Datei, nicht die gedruckte Nummer.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Abschluss

| Feld | Bedeutung |
| --- | --- |
| `format`, `art`, `jahr` | `"steuern-vorjahr/1"`, `"abschluss"`, z. B. `2025` |
| `firma`, `rechtsform` | Name, `"gmbh"` oder `"ug"` |
| `fuer` | `"gmbh"` für die [Abschlussdatei](abschlussdatei.md), `"holding"` für die [Holdingdatei](holdingdatei.md) |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |
| `bilanz` | `aktiva`, `summeAktiva`, `passiva`, `summePassiva` |
| `guv` | Zeilen der Gewinn- und Verlustrechnung ohne Zwischensummen: `art`, `text`, `betrag`, `quelle` |
| `jahresergebnis` | wie gedruckt, Verlust negativ |
| `einstellungRuecklage` | was aus dem Ergebnis in die gesetzliche Rücklage der UG ging, sonst `null` |
| `weitere` | Werte aus Bescheiden und Anhang, siehe unten |

### Bilanz

Jede Zeile hat `posten`, `text`, `betrag`, `quelle` und `konten`. Die Konten stehen im Kontennachweis oder in der Summen- und Saldenliste. Jedes hat `konto` und `name` wie im alten Abschluss, `ziel` für das Konto in diesem Programm, `betrag` und `quelle`.

`posten` wählst du nach dem **Namen**, nicht nach der gedruckten Nummer. Viele Programme zählen neu durch, wenn ein Posten fehlt. Zeigt die Bilanz nur Buchstaben, reicht der Buchstabe.

| Aktiva | | Passiva | |
| --- | --- | --- | --- |
| `A.I` | Immaterielle Vermögensgegenstände | `A.I` | Gezeichnetes Kapital |
| `A.II` | Sachanlagen | `A.II` | Kapitalrücklage |
| `A.III` | Finanzanlagen | `A.III` | Gewinnrücklagen |
| `B.I` | Vorräte | `A.IV` | Gewinnvortrag oder Verlustvortrag |
| `B.II` | Forderungen und sonstige Vermögensgegenstände | `A.V` | Jahresüberschuss oder Jahresfehlbetrag |
| `B.III` | Wertpapiere | `B` | Rückstellungen |
| `B.IV` | Kasse und Bank | `C` | Verbindlichkeiten |
| `C` | Rechnungsabgrenzung | `D` | Rechnungsabgrenzung |

- **Bilanzgewinn** statt Gewinnvortrag und Jahresergebnis: `posten` ist `A`. Teil den Betrag auf 2020 und 2030 auf, die Aufteilung steht im Abschluss.
- Hat eine Zeile kein eigenes Konto, z. B. der Jahresüberschuss, nimm die Zeile selbst und schreib bei `konto` `"GuV"`.
- Negativ sind nur Verluste auf 2020 und 2030 und nicht eingefordertes Stammkapital auf 2005.
- **Stammkapital noch nicht ganz gezahlt:** Auf 2000 gehört das ganze Stammkapital, auf 2005 mit Minus, was nicht eingefordert ist. Beides steht im Posten `A.I`. Was eingefordert und nicht gezahlt ist, gehört auf 1350 im Posten `B.II`.

### GuV

`art` ist `umsatz`, `ertrag`, `aufwand` oder `rohergebnis`. Aufwendungen trägst du ohne Minus ein. Manche Abschlüsse zeigen statt des Umsatzes nur ein Rohergebnis (§ 276 HGB). Dann bleibt der Umsatz offen. Mit `fuer: "gmbh"` bleibt er auch offen, wenn keine Zeile `umsatz` da ist. Gab es wirklich keinen, trag die Zeile mit `"0,00"` ein.

### `weitere`

`verlustvortragKoerperschaftsteuer`, `verlustvortragGewerbesteuer`, `einlagekonto` und `arbeitnehmer`. Steht bei einer Holding etwas auf 1600, kommt `abgrenzungNurHandelsbilanz` dazu.

| Lage | So eintragen |
| --- | --- |
| Der Wert steht in einer Datei | `{"betrag": "1200,00", "quelle": {…}}`, bei `arbeitnehmer` `{"anzahl": 2, "quelle": {…}}` |
| Es ist sicher 0, aber steht nirgends | `{"betrag": "0,00", "grund": "2025 gegründet"}` |
| Noch nicht bekannt | `null`. Der Wert fehlt dann in der Ausgabe und steht unter „Noch offen“ |

Für Verlustvorträge und Einlagekonto zählt der Bescheid, nicht die Bilanz (§ 10d Abs. 4 EStG, § 10a Satz 6 GewStG, § 27 Abs. 2 KStG).

### Was das Programm prüft

- Die Konten ergeben den Posten, die Posten die gedruckte Summe, beide Seiten dieselbe Summe.
- Jedes Konto liegt auf der richtigen Seite und im richtigen Posten.
- Erträge minus Aufwendungen ergeben das Jahresergebnis, und das steht auf 2030.
- Stammkapital, Rücklage der UG und Eigenkapital sind möglich.

Ein Cent Unterschied bricht ab: Der Anfangsbestand muss genau die Schlussbilanz sein (§ 252 Abs. 1 Nr. 1 HGB). Ein Konto, das im richtigen Posten falsch zugeordnet ist, erkennt das Programm **nicht**.

Die Ausgabe nennt zuerst unter „Noch offen“, was noch fehlt, und enthält den Abschnitt `vorjahr` für die Datei des neuen Jahres. Die einzelnen Prüfungen zeigt `--json`. `stammkapitalLautVertrag` steht dort immer: Diese Zahl kommt aus dem Gesellschaftsvertrag oder dem Handelsregister.

## Erklärung

| Feld | Bedeutung |
| --- | --- |
| `format`, `art`, `jahr` | `"steuern-vorjahr/1"`, `"erklaerung"`, zurzeit nur `2025` |
| `anlage` | `"euer"`, `"anlage-v"`, `"anlage-n"` oder `"anlage-kap"` |
| `name` | genau wie in der Datei des neuen Jahres: Firma, Objekt oder Person |
| `ausschluss` | wie oben, mit eigenen [Fragen](#ausschlussfragen) |
| `zeilen` | jede ausgefüllte Zeile: `zeile`, `kennzahl`, `betrag`, `quelle` |

- Zeile **und** Kennzahl müssen zum Formular des alten Jahres passen. Eine Zeile, die das Programm nicht kennt, bricht ab.
- Hat eine Zeile keine Kennzahl, schreib `""`.
- Für die Anlage AVEÜR kommt `"formular": "Anlage AVEÜR"` dazu.
- In der Anlage N stehen Tage, Kilometer und Steuerklasse als `"anzahl": 180` statt `betrag`.
- **Summen gehören dazu.** Pflicht sind bei der EÜR die Zeilen 23, 75 und 97, bei der Anlage V die Zeilen 32, 83 und 85 (Formulare 2025). Die Anlagen N und KAP haben keine Summe über alle Zeilen, dort prüft das Programm die Übertragung nicht.

`--anlage` ist die Datei des neuen Jahres: [Buchungsdatei](buchungsdatei.md), [Vermietungsdatei](vermietungsdatei.md), [Anlage N](anlage-n-datei.md) oder [Anlage KAP](anlage-kap-datei.md).

### Was auffällt

Genannt wird eine Zeile, wenn sie

- um mindestens 500 € **und** mehr als 25 % abweicht, bei Tagen und Kilometern um mindestens 10 und mehr als 25 %
- mit mindestens 500 € neu ist oder wegfällt
- von Plus zu Minus wechselt oder umgekehrt
- eine andere Steuerklasse zeigt

Diese Grenzen hat das Programm selbst gewählt. Ab wann das Finanzamt nachfragt, ist nicht veröffentlicht (§ 88 Abs. 5 Satz 4 AO). Eine Abweichung ist kein Fehler.

Außerdem prüft das Programm den Anschluss: Restwerte der Geräte am 31.12. und am 1.1. müssen gleich sein, sonst bricht es ab. Bei verteilten Reparaturen fragt es nach.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

Bei `abschluss`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `entwurf` | Der Abschluss des Vorjahres ist nur ein Entwurf oder wird noch geändert. |
| `geaendert` | Das Finanzamt hat für das Vorjahr andere Werte in der Bilanz angesetzt, oder sie wurden nach einer Prüfung geändert. |
| `andereSteuerwerte` | Für das Vorjahr gibt es eine eigene Steuerbilanz oder Überleitung mit anderen Werten. Bei einer Holding nicht gemeint: kleine Beträge auf Konto 1600, die nur steuerlich schon abgezogen sind. |
| `abweichendesWirtschaftsjahr` | Das Geschäftsjahr endete nicht am 31.12. |
| `gerundet` | Die Beträge in Bilanz oder Kontenliste sind auf volle Euro gerundet. |
| `ueberschuldet` | In der Bilanz steht ein „nicht durch Eigenkapital gedeckter Fehlbetrag“. |
| `einlageOffen` | Stammkapital aus einer Kapitalerhöhung war noch nicht voll eingezahlt. Nicht gemeint ist offenes Stammkapital aus der Gründung: Das geht mit den Konten 1350 und 2005. |
| `andereRuecklagen` | Es gibt Gewinnrücklagen, die keine gesetzliche Rücklage einer UG sind. |
| `kontoImMinus` | Ein Bankkonto war am 31.12. im Minus. |

Bei `erklaerung`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `nichtAbgegeben` | Die Werte stammen aus einem Entwurf und nicht aus der Erklärung, die beim Finanzamt liegt. |
| `zusammengefasst` | In den Zeilen stecken mehrere Betriebe, Personen oder Objekte zusammen. |

<!-- fragen:ende -->
