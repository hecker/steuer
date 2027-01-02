# Die Aktendatei

Eine JSON-Datei je Person, Betrieb oder Gesellschaft, am besten mit dem Namen `akte.json`. Aus allen Akten zusammen entsteht eine Liste mit allen Fristen. Beispiel: [`beispiel/fristen/`](../beispiel/fristen) mit einer Person, ihrem Betrieb und zwei GmbHs.

```sh
pnpm steuern uebersicht <ordner>                              # alle Fristen, Überfälliges oben
pnpm steuern uebersicht <ordner> --ics > steuerfristen.ics    # Kalenderdatei
pnpm steuern uebersicht <ordner> --json                       # zur Weiterverarbeitung
pnpm steuern gesamtbild <ordner> --jahr 2026                  # ein Jahr für Person, Betriebe und Firmen zusammen
pnpm app <ordner>                                             # im Browser unter „Alle Fristen“
```

Das Programm liest nur. Ob etwas abgegeben oder bezahlt ist, weiß es allein aus der Akte.

## Ordner

Jede Person und Firma bekommt einen eigenen Ordner:

```text
Steuerunterlagen/
  mira/akte.json
  mira/2026/schenkung.json
  beratung/akte.json
  beratung/2026/buchungen.json
  gmbh/akte.json
```

Diese Dateien wertet die Übersicht mit aus. Sie gehören zur nächsten Akte weiter oben im Ordner:

| Datei | Was daraus kommt |
| --- | --- |
| [Anteilstauschdatei](anteilstauschdatei.md) | jährlicher Nachweis zur Sperrfrist |
| [Schenkungsdatei](schenkungsdatei.md) | Anzeige beim Finanzamt |
| [Bescheiddatei](bescheiddatei.md) | Ende der Einspruchsfrist und Nachzahlung |
| [Buchungsdatei](buchungsdatei.md) | keine Frist. Das Programm meldet, wenn Rhythmus oder Dauerfristverlängerung anders sind als in der Akte, und schlägt gebuchte Zahlungen zum Eintragen vor |

Eine [Verspätungsdatei](verspaetungsdatei.md) wertet die Übersicht nicht aus. Liegt eine im Ordner, steht das unter „Bitte klären“.

Lässt sich eine davon nicht auswerten, steht das unter „Bitte klären“. Ist eine **Akte** falsch, bricht das Programm ganz ab. Eine Liste, in der eine Firma fehlt, wäre gefährlich.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-akte/1"` |
| `art` | `"person"`, `"betrieb"` (Einzelunternehmen, Freiberufler) oder `"gesellschaft"` (GmbH, UG) |
| `name` | Name für Liste und Kalender, ohne Steuernummer und Beträge. Eine einzelne Zahl mit vier Ziffern darf darin stehen |
| `seit` | Tag, an dem Betrieb oder Gesellschaft begann. `null`, wenn das vor 2025 war, und bei Personen |
| `jahre` | je Jahr ein Eintrag, siehe unten. 2025 bis 2027 |
| `allesErledigtBis` | Bis zu diesem Tag sind alle fälligen Meldungen abgegeben und bezahlt und alle Vorauszahlungen bezahlt, z. B. `"2026-09-30"`. Spart das Abhaken alter Monate. `null`, wenn das niemand sicher weiß. Erklärungen, Bescheide, Nachweise und Anzeigen hakt das nicht ab |
| `abgaben` | je Meldung, was abgegeben und was bezahlt ist, siehe unten |
| `erledigt` | andere abgehakte Fristen, z. B. Vorauszahlungen: `{ "frist": "vorauszahlung-einkommensteuer-2026-Q4", "am": "2026-12-08" }`. Die Kennung steht in der Übersicht |
| `weitere` | eigene Fristen: `{ "was": "…", "bis": "2026-11-30" }`, später mit `erledigtAm`. Ohne Beträge und lange Nummern, denn sie stehen im Kalender. Tage mit Punkt am Ende: `30.11.` |
| `zahlungen` | Zahlungen an oder von einer anderen Akte, siehe unten |
| `gesamtbild` | freiwillig und nur bei der Person: was ihr gehört und wie es zusammenhängt, siehe [unten](#gesamtbild) |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

Alle anderen Felder sind nötig, leere Listen als `[]`. Unbekannte Felder brechen ab, auch Tippfehler.

### Abgegeben und bezahlt

Voranmeldung, Sondervorauszahlung und Lohnsteuer-Anmeldung haben zwei Schritte mit eigenem Tag. Erledigt sind sie erst, wenn beide getan sind. Bei der Zusammenfassenden Meldung reicht die Abgabe.

```json
{ "frist": "voranmeldung-2026-Q3", "abgegebenAm": "2026-10-08", "transferticket": "…", "ergebnis": "angenommen", "betrag": "476,92", "bezahltAm": "2026-10-09" }
```

Nur `frist` ist Pflicht, alles andere ist freiwillig:

| Feld | Bedeutung |
| --- | --- |
| `frist` | Kennung aus der Übersicht |
| `abgegebenAm` | Tag der Übertragung |
| `transferticket` | Nummer aus dem Übertragungsprotokoll. Sie kommt nicht in den Kalender |
| `ergebnis` | `"angenommen"` oder `"abgelehnt"`. **Abgelehnt gilt als nicht abgegeben** |
| `betrag` | angemeldeter Betrag, eine Erstattung mit Minus. Bei 0 € oder einer Erstattung ist nichts zu zahlen |
| `bezahltAm` | Tag der Abbuchung auf deinem Kontoauszug. Für das Finanzamt zählt der Tag, an dem es das Geld bekommt ([§ 224 AO](https://www.gesetze-im-internet.de/ao_1977/__224.html)). Der kann später sein |
| `lastschrift` | `true`, wenn das Finanzamt selbst abbucht. Das zählt als bezahlt. Ob wirklich abgebucht wurde, siehst du nur auf dem Konto |

**Abgegeben, aber nicht bezahlt** bleibt in der Liste, mit demselben letzten Tag. Steht im selben Ordner eine Buchungsdatei mit einer Zahlung für diesen Zeitraum, schlägt das Programm sie vor. Eintragen musst du sie selbst.

Eine Lohnsteuer-Anmeldung vor dem Ende des Monats zählt nur mit `"ergebnis": "angenommen"`. Das Gesetz nennt nur den letzten Tag ([§ 41a EStG](https://www.gesetze-im-internet.de/estg/__41a.html)).

**Nachzahlung laut Umsatzsteuererklärung:** Sie ist einen Monat nach der Abgabe fällig, ohne Bescheid ([§ 18 Abs. 4 UStG](https://www.gesetze-im-internet.de/ustg_1980/__18.html)). Steht `umsatzsteuer` auf `abgegeben`, erscheint sie mit der Kennung `zahlung-umsatzsteuer-<jahr>` und bleibt, bis hier Zahltag, Lastschrift oder ein Betrag von 0 € oder weniger steht. Die Abgabe selbst steht unter `stand`:

```json
{ "frist": "zahlung-umsatzsteuer-2025", "betrag": "84,20", "bezahltAm": "2026-09-09" }
```

`allesErledigtBis` hakt sie nicht ab.

### Ein Jahr

| Feld | Bedeutung |
| --- | --- |
| `jahr` | das Steuerjahr |
| `steuerberatung` | Macht eine Steuerberatung **alle** Erklärungen dieser Akte? Dann ist die Frist länger |
| `einkommensteuerPflicht` | nur bei Personen: Ist die Steuererklärung Pflicht? Ohne Pflicht bleiben vier Jahre. Im Zweifel `true` |
| `stand` | für jeden Punkt der Tabelle unten ein Eintrag |
| `meldungen` | nicht bei Personen: `voranmeldung` (`monat`, `quartal`, `keine`), `dauerfristverlaengerung`, `zusammenfassendeMeldung` (`monat`, `quartal`, `keine`), `lohnsteuer` (`monat`, `quartal`, `jahr`, `keine`). Freiwillig: `nurSteuerfreieUmsaetze`, siehe unten |
| `vorauszahlungen` | je Steuer die Quartale, für die ein Bescheid eine Zahlung nennt, z. B. `{ "einkommensteuer": [1, 2, 3, 4] }`, sonst `[]`. Person: `einkommensteuer`. Betrieb: `gewerbesteuer`. Gesellschaft: `koerperschaftsteuer` und `gewerbesteuer` |

Wer 2026 oder 2027 begonnen hat, meldet 2027 die Umsatzsteuer jeden Monat ([§ 18 Abs. 2 Satz 4 UStG](https://www.gesetze-im-internet.de/ustg_1980/__18.html)). Steht dort etwas anderes, meldet das Programm es unter „Bitte klären“. Ausnahme: nur steuerfreie Umsätze ohne Vorsteuerabzug, auch als Kleinunternehmer. Dann `"nurSteuerfreieUmsaetze": true` eintragen.

### Der Stand

| Art | Punkte | Möglicher `stand` |
| --- | --- | --- |
| Person | `einkommensteuer` | `fehlt`, `in-arbeit`, `abgegeben`, `bescheid-da`, `nicht-noetig` |
| Betrieb | `umsatzsteuer`, `gewerbesteuer` | dieselben |
| Betrieb | `euer` | dieselben ohne `bescheid-da` |
| Gesellschaft | `koerperschaftsteuer`, `gewerbesteuer`, `umsatzsteuer` | wie bei der Person |
| Gesellschaft | `ebilanz` | dieselben ohne `bescheid-da` |
| Gesellschaft | `abschluss`, `feststellung` | `fehlt`, `in-arbeit`, `erledigt` |
| Gesellschaft | `offenlegung` | `fehlt`, `in-arbeit`, `offengelegt` |

- `am`: Tag, an dem es geschehen ist. Nötig bei `abgegeben`, `erledigt` und `offengelegt`. Bei `bescheid-da` das Datum des Bescheids.
- `transferticket` und `ergebnis`: freiwillig bei Steuererklärungen, EÜR und E-Bilanz, wie oben. Eine abgelehnte Erklärung gilt als nicht abgegeben.
- `bis`: nur wenn das Finanzamt eine andere Frist gesetzt oder sie verlängert hat.
- `grund`: nötig bei `nicht-noetig`, z. B. `"Freiberuflich, kein Gewerbe"`.
- `geprueft`: nur bei `bescheid-da`. `true` heißt: geprüft und bezahlt, es braucht keine Bescheiddatei. Liegt sie im Ordner, sind Einspruch und Nachzahlung damit erledigt.

### Zahlungen zwischen den eigenen Akten

`{ "am": "2026-07-01", "richtung": "an", "partner": "…", "art": "darlehen", "betrag": "15000,00" }`

- Jede Zahlung steht in **beiden** Akten: beim Zahler mit `an`, beim Empfänger mit `von`. `am` ist der Tag auf dem eigenen Kontoauszug, `betrag` das, was dort wirklich steht.
- `partner` ist der `name` der anderen Akte.
- `art`: `ausschuettung`, `darlehen`, `darlehen-rueckzahlung`, `zinsen`, `gehalt`, `miete`, `rechnung`, `einlage`, `entnahme` oder `sonstiges`.
- Zwischen dir und deinem Einzelbetrieb oder zwei eigenen Betrieben gibt es kein Gehalt, keine Miete und kein Darlehen. Geld aus dem Betrieb ist `entnahme`, Geld hinein `einlage`.

Gleich heißt: derselbe Betrag und dieselbe Art, höchstens sieben Tage auseinander. Diese sieben Tage sind eine Festlegung des Programms, keine Steuerregel. Alles andere zeigt es als Abweichung. Ob eine Zahlung zwischen den Firmen steuerlich in Ordnung ist, prüft es nicht.

## Gesamtbild

Kommen Job, Betrieb, Holding oder Firmen zusammen, trag in der Akte der Person ein, was es gibt. `pnpm steuern gesamtbild <ordner> --jahr 2026` zeigt dann für die Person und jede Gesellschaft: was abzugeben ist, bis wann, mit welchem Skill, welche Datei fehlt und was das Programm nicht kann. Dazu kommen Hinweise, wo sich zwei Dinge berühren, und die [Summe der Steuern](#summe-der-steuern). Beispiel: [`beispiel/gesamtbild/`](../beispiel/gesamtbild).

```json
"gesamtbild": {
  "einkuenfte": ["lohn"],
  "anderes": [],
  "betriebe": [{ "akte": "Grafikbüro", "taetigkeit": "freier-beruf", "gleichesFinanzamt": true }],
  "firmen": [{ "akte": "Muster Holding UG", "art": "holding" }, { "akte": "Muster GmbH", "art": "laufend" }],
  "beteiligungen": [{ "von": "Kim Muster", "an": "Muster Holding UG", "anteil": "100" }, { "von": "Muster Holding UG", "an": "Muster GmbH", "anteil": "60" }],
  "darlehen": [{ "von": "Kim Muster", "an": "Muster Holding UG", "zinsen": false }]
}
```

| Feld | Bedeutung |
| --- | --- |
| `einkuenfte` | Was die Person im gefragten Jahr neben den Betrieben hatte: `lohn`, `rente`, `vermietung`, `kapital`, `krypto`, `gbr`. Gehalt von der eigenen GmbH ist auch `lohn` |
| `anderes` | Was in keine Liste passt, in eigenen Worten und ohne Beträge. Das Programm zeigt es als ungeklärt |
| `betriebe` | jeder Betrieb mit dem `name` seiner Akte. `taetigkeit`: `freier-beruf` oder `gewerbe`, so wie das Finanzamt es führt. `gleichesFinanzamt`: `false`, wenn für den Betrieb ein anderes Finanzamt zuständig ist als für deine Wohnung |
| `firmen` | jede GmbH oder UG. `art`: `holding`, wenn sie nur Anteile oder Geldanlagen hält, sonst `laufend` |
| `beteiligungen` | Wer hält wie viel Prozent an wem? Andere Gesellschafter brauchen keinen Eintrag |
| `darlehen` | Darlehen zwischen der Person oder ihrem Betrieb und den Firmen, auch zwischen zwei Firmen. `zinsen`: Sind welche vereinbart? |
| `erklaerungen` | freiwillig: [richtige Unterschiede](#unterschiede-erklären) zwischen zwei Seiten, mit Betrag und Grund |

- Alle Namen sind die aus den Akten. Fehlt eine Akte oder passt etwas nicht zusammen, bricht das Programm ab.
- **Kleine Beteiligung**, z. B. 5 % an einem Startup, und du machst die Steuern dieser Firma nicht: Lass sie weg. Gehört sie dir selbst, kommen Dividenden daraus unter `einkuenfte` als `kapital`.
- **Mehrere Betriebe, eine Umsatzsteuer:** Für die Umsatzsteuer sind alle Betriebe einer Person ein Unternehmen ([§ 2 Abs. 1 UStG](https://www.gesetze-im-internet.de/ustg_1980/__2.html)). Trag sie nur in der Akte des Betriebs ein, der zuerst begann. Sonst fehlen Voranmeldungen. In den anderen steht `umsatzsteuer` auf `nicht-noetig`, und `voranmeldung` und `zusammenfassendeMeldung` auf `keine`.
- **Betrieb und Vermietung:** Was du allein vermietest, gehört in dieselbe Umsatzsteuer wie dein Betrieb, auch steuerfreie Mieten von festen Mietern ([§ 4 Nr. 12 UStG](https://www.gesetze-im-internet.de/ustg_1980/__4.html)). Bei Gewerberäumen prüf, ob du auf die Steuerbefreiung verzichtet hast ([§ 9 UStG](https://www.gesetze-im-internet.de/ustg_1980/__9.html)). Trag `vermietung` unter `einkuenfte` ein. Die Fristen stehen beim Betrieb, die Buchungen mit `"bereich": "vermietung"` in seiner [Buchungsdatei](buchungsdatei.md#betrieb-und-ferienwohnung-bereich).
- **Kleinunternehmer mit mehreren Betrieben:** Die Grenzen gelten für alle Umsätze zusammen ([§ 19 UStG](https://www.gesetze-im-internet.de/ustg_1980/__19.html)). Dann steht `umsatzsteuer` in jeder Akte auf `nicht-noetig` mit dem Grund `"Kleinunternehmer"`.
- **Abhaken:** Kapitalertragsteuer, gesonderte Feststellung und die Feststellung der GbR kennt nur das Gesamtbild. Es zeigt ihre Kennung, z. B. `kapitalertragsteuer-2026-11-12`. Trag sie wie jede andere unter `erledigt` ein, in der Akte, die dabei steht.
- Das Gesamtbild gilt für eine Person. Die Angaben gelten für das gefragte Jahr. Hat sich seitdem etwas geändert, passt die Liste für das andere Jahr nicht.
- Eine Steuernummer fragt das Programm nicht ab. Es sagt, wer eine eigene hat.

### Geld zwischen dir und deinen Firmen

Aus `zahlungen` in allen Akten zählt das Gesamtbild je Richtung und Art zusammen, was im Jahr floss, und sagt, was das in der Regel für die Steuer bedeutet. Steht eine Zahlung in beiden Akten, zählt sie einmal, mit Tag und Betrag des Zahlers.

### Summe der Steuern

Liegen die Dateien der einzelnen Befehle im Ordner der jeweiligen Akte, zählt das Gesamtbild deren Ergebnisse zusammen. Es rechnet keine Steuer neu. Beispiel: [`beispiel/gesamtbild-steuern/`](../beispiel/gesamtbild-steuern).

| Steuer | Befehl | Dateien |
| --- | --- | --- |
| Einkommensteuer und Soli | `est` | Einkommensteuerdatei und alle Anlagen für das Jahr, auch aus dem Ordner des Betriebs |
| Gewerbesteuer des Betriebs | `gewerbesteuer` | Buchungsdatei und Gewerbesteuerdatei. Ohne sie zählt der Wert aus `est` |
| Steuer auf Ausschüttungen an dich | `ausschuettung` | Ausschüttungsdatei im Ordner der Firma |
| Körperschaftsteuer, Soli und Gewerbesteuer der Firma | `holding` oder `gmbh` | Holdingdatei, oder Buchungsdatei und Abschlussdatei |

- **Fehlt etwas oder bricht ein Befehl ab**, steht die Steuer unter „offen“, nie als 0 €. Dann gibt es keine Summe, nur „bisher“.
- **Person und Firmen** stehen getrennt. Die Steuer einer Firma steht ganz da, auch wenn dir nur ein Teil gehört.
- **Nichts doppelt:** Lohnsteuer und Vorauszahlungen sind nur schon gezahlt und stehen nicht extra ([§ 36 Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__36.html)). Ebenso die Kapitalertragsteuer, die eine Firma für deine Holding einbehält ([§ 31 KStG](https://www.gesetze-im-internet.de/kstg_1977/__31.html)). Die Einkommensteuer ist schon um die Anrechnung der Gewerbesteuer kleiner ([§ 35 EStG](https://www.gesetze-im-internet.de/estg/__35.html)), deshalb zählt die Gewerbesteuer voll.
- **Ausschüttung an dich:** Die Steuer darauf schuldest du, auch wenn die Firma sie überweist ([§ 44 Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__44.html)). Der Name in der Ausschüttungsdatei muss zu deiner Akte passen, und der Betrag nach Steuern zu den `zahlungen`. Ausschüttungen an die Holding vergleicht das Programm mit der Holdingdatei und den Büchern der Firma, die zahlt.
- **Beide Seiten:** Was zwischen dir, deinen Betrieben und Firmen fließt, muss überall gleich stehen: in den Akten, in den Büchern des Zahlers und beim Empfänger. Das Programm vergleicht je Paar und Art die Summen des Jahres, auf den Cent. Gehen sie nicht auf, ist es offen, mit allen Beträgen. Dann trag nach, was fehlt, oder [erklär den Unterschied](#unterschiede-erklären).
- **Namen in den Büchern:** Bei Rechnungen, Mieten und Zinsen zählt nur, was die andere Seite im Text nennt, z. B. „Miete an Kim Muster“. Die drei vergleicht das Programm zusammen, denn in den Büchern ist die Art nicht sicher zu erkennen. Im Betrieb zählt, was im Jahr bezahlt wurde, in der GmbH oder UG jede Rechnung in ihrer Buchungsdatei.
- **Gehalt:** Die Löhne der Firma für das Jahr ohne Sozialabgaben müssen so hoch sein wie dein Brutto von ihr in der Anlage N. Das Netto in den Akten darf nicht höher sein.
- **Nicht dabei:** Umsatzsteuer, denn du gibst sie nur weiter, Lohnsteuer für Angestellte, Grunderwerbsteuer, Erbschaft- und Schenkungsteuer.
- **Immer offen:** Kirchensteuer und Zinsen, die dir deine eigene Firma zahlt. Die rechnet kein Befehl. Ebenso Gehalt der eigenen GmbH ohne Rentenversicherung, denn dann bricht `est` ab.

#### Unterschiede erklären

Manche Unterschiede sind richtig. Dann trag in `gesamtbild` den Betrag und den Grund ein. Die Summe gibt es nur, wenn danach alles auf den Cent passt. Die Erklärung steht in der Ausgabe. Ob der Grund stimmt, prüft das Programm nicht.

```json
"erklaerungen": [
  { "jahr": 2026, "von": "Muster GmbH", "an": "Kim Muster", "art": "miete", "wo": "empfaenger", "betrag": "-500,00", "grund": "Miete für Januar 2027, am 30. Dezember bezahlt" }
]
```

| Feld | Bedeutung |
| --- | --- |
| `jahr` | das Jahr, in dem der Unterschied steht |
| `von`, `an` | wer zahlt und wer bekommt, mit den Namen der Akten |
| `art` | `rechnung`, `miete`, `zinsen`, `gehalt`, `darlehen` oder `sonstiges` |
| `wo` | die Stelle, an der der Betrag abweicht: `akten`, `zahler` (Bücher des Zahlers) oder `empfaenger` (Bücher des Empfängers, bei dir Anlage N oder Vermietungsdatei) |
| `betrag` | was dort zu viel steht. Fehlt es dort, mit Minus |
| `grund` | warum das richtig ist, in eigenen Worten |

| Fall | `art` | `wo` | `betrag` |
| --- | --- | --- | --- |
| Miete für Januar, Ende Dezember bezahlt | `miete` | `empfaenger` | `-500,00` |
| Letztes Gehalt für das Vorjahr, im Januar bekommen | `gehalt` | `akten` | das Netto |
| Löhne für andere Angestellte | `gehalt` | `zahler` | ihr Brutto |
| Pauschal versteuerter Minijob bei der eigenen GmbH | `gehalt` | `empfaenger` | der Lohn, mit Minus |
| Firmenwagen der eigenen GmbH, auch privat gefahren | `gehalt` | `empfaenger` | der Wert der privaten Nutzung im Brutto (geldwerter Vorteil) |
| Auslagen, die dir die Firma erstattet | `sonstiges` | `akten` | die Erstattung |
| Rechnung in der GmbH gebucht, im Betrieb erst im nächsten Jahr bezahlt | `rechnung` | `zahler` | der Rechnungsbetrag |
| Darlehen eines anderen Gesellschafters | `darlehen` | `empfaenger` | der höchste Betrag in der Abschlussdatei: Vorjahr, Jahresende oder Summe der Auszahlungen |

Bei `darlehen` steht unter `von` der Name des anderen Gesellschafters. Er hat keine Akte. Ein Darlehen von dir oder deiner Holding gehört unter `darlehen`.

## Wie die Tage entstehen

- **Meldungen, Erklärungen und Vorauszahlungen:** Fällt der letzte Tag auf Samstag, Sonntag oder einen bundesweiten Feiertag, zählt der nächste Werktag. Bei einem Feiertag nur in einzelnen Ländern bleibt der frühere Tag stehen, mit Hinweis.
- **Abschluss aufstellen, feststellen und offenlegen:** Das Programm verschiebt nicht, weil das nicht belegt ist. Es gibt einen Hinweis.
- **EÜR und E-Bilanz:** Ein eigener Tag steht nicht im Gesetz. Das Programm nimmt die Frist der Steuererklärung, zu der sie gehören.
- **Einspruch und freiwillige Erklärung** sind keine Pflicht. Ist der Tag vorbei, gelten sie nicht als überfällig.

## Kalender

`--ics` schreibt alles Offene und Überfällige als ganztägige Termine, am letzten Tag der Frist und ohne Erinnerung. Ist nichts offen, gibt es keine Datei. Im Kalender stehen Namen, Fristen und Tage, aber keine Beträge, Steuernummern und Transfertickets. Legst du ihn bei einem Anbieter wie Google oder Apple ab, sieht der diese Angaben.

Die Datei ändert sich nicht von selbst. Hast du etwas erledigt, schreib sie neu. Dieselbe Frist behält ihre Kennung, damit ein Kalender sie wiedererkennt. Ob er beim erneuten Import alte Termine ersetzt oder löscht, hängt vom Kalender ab. Am einfachsten ist ein eigener Kalender nur für Steuern, den du vorher leerst. Zum Abonnieren muss die Datei an einem Ort liegen, den dein Kalender lesen kann. Das Programm lädt sie nirgends hoch.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `anderesWirtschaftsjahr` | Das Wirtschaftsjahr ist nicht das Kalenderjahr. Dann gelten andere Tage. |
| `beendet` | Der Betrieb oder die Gesellschaft ist beendet, in Auflösung oder insolvent, oder die Person ist verstorben oder ins Ausland gezogen. |
| `landwirtschaft` | Einkünfte aus Land- und Forstwirtschaft. |
| `personengesellschaft` | Es geht um eine Personengesellschaft, z. B. GbR, OHG oder KG. |
| `nichtKlein` | Die Gesellschaft ist mittelgroß oder groß (§ 267 HGB), an der Börse, eine Bank oder eine Versicherung. |
| `wechselImJahr` | Meldungen begannen, endeten oder wechselten mitten im Jahr zwischen Monat und Quartal, oder die Dauerfristverlängerung galt nur für einen Teil des Jahres. Das meint nicht den Beginn der Tätigkeit, der steht unter „seit“. |

<!-- fragen:ende -->
