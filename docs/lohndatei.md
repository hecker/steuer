# Die Lohndatei

Eine JSON-Datei je geplanter Anstellung, mit Beginn im Jahr 2027: Minijob, normale Anstellung oder Gehalt an dich selbst als Gesellschafter in der Geschäftsführung einer GmbH oder UG. Das Programm zeigt, was vorher zu klären ist, was bis wann zu tun ist und was ein Minijob kostet. Fertige Beispiele: [`lohn-minijob-2027.json`](../beispiel/lohn-minijob-2027.json) und [`lohn-geschaeftsfuehrung-2027.json`](../beispiel/lohn-geschaeftsfuehrung-2027.json).

```sh
pnpm steuern lohn <datei>          # zum Lesen
pnpm steuern lohn <datei> --json   # zur Weiterverarbeitung
```

**Es rechnet keinen Lohn ab und meldet nichts.** Nettolohn, Beiträge und Meldungen zur Sozialversicherung macht ein zugelassenes Lohnprogramm oder ein Lohnbüro. Die Werte daraus kommen in die [Lohnsteuerdatei](lohnsteuerdatei.md).

## Grundregeln

- **Beträge und Stunden** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`, `"10,50"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-lohn/1"` |
| `arbeitgeber` | Name des Betriebs oder der Firma |
| `rechtsform` | `"einzelunternehmen"`, `"freiberufler"`, `"gmbh"` oder `"ug"` |
| `beginn` | erster Arbeitstag |
| `bereitsArbeitgeber` | `true`, wenn es schon Beschäftigte und eine Betriebsnummer gibt |
| `sofortmeldung` | `true` in diesen Branchen: Bau, Gaststätten und Hotels, Personenbeförderung, Spedition, Transport, Logistik und Lieferdienste, Schausteller, Gebäudereinigung, Messebau, Fleischwirtschaft (nicht das Fleischerhandwerk, z. B. eine Metzgerei), Prostitution, Wachdienste, Friseur und Kosmetik ([§ 28a Abs. 4 SGB IV](https://www.gesetze-im-internet.de/sgb_4/__28a.html)) |
| `beschaeftigung` | siehe unten |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

## `beschaeftigung`: Minijob und Anstellung

| Feld | Bedeutung |
| --- | --- |
| `art` | `"minijob"` oder `"angestellt"` |
| `monatslohn` | fester Bruttolohn im Monat |
| `wochenstunden` | vereinbarte Stunden in der Woche |
| `gesetzlichKrankenversichert` | nur bei `"minijob"`: Ist die Person gesetzlich versichert, auch über die Familie? |

- **Minijob-Grenze 2027:** 14,60 € Mindestlohn × 130 ÷ 3, aufgerundet 633 € im Monat ([§ 8 Abs. 1a SGB IV](https://www.gesetze-im-internet.de/sgb_4/__8.html)).
- **Mindestlohn:** Eine Stunde in der Woche zählt als 13/3 Stunden im Monat. Liegt der Lohn darunter, bricht das Programm ab.
- **Studium und Rente:** Im Minijob zahlst du dieselben Beiträge, das geht. Bei `"angestellt"` und `"geschaeftsfuehrung"` bricht es ab (`studiumOderRente`).
- **Kosten im Minijob:** Krankenversicherung, Rentenversicherung und 2 % Pauschsteuer. Umlagen und Berufsgenossenschaft kommen dazu.

## `beschaeftigung`: Gehalt in der eigenen GmbH oder UG

| Feld | Bedeutung |
| --- | --- |
| `art` | `"geschaeftsfuehrung"` |
| `monatsgehalt` | festes Gehalt im Monat |
| `weitereGehaelter` | Gehälter anderer Gesellschafter in der Geschäftsführung, zusammen je Monat, sonst `"0,00"` |
| `beschlussAm` | Tag des Beschlusses der Gesellschafter, `null`, solange es keinen gibt |
| `vertragAm` | Tag der Unterschrift unter dem Anstellungsvertrag, `null`, solange es keinen gibt |
| `anteil` | dein Anteil an der Firma in Prozent, z. B. `"60"` |
| `sperrminoritaet` | Kannst du laut Gesellschaftsvertrag Beschlüsse verhindern? `"keine"`, `"teilweise"` (nur manche) oder `"umfassend"` (alle). Andere Absprachen zählen nicht |
| `befreiung181` | nur bei `"100"`: Erlaubt die Satzung Verträge mit dir selbst, und steht das im Handelsregister? |
| `gewinnVorGehalt` | erwarteter Gewinn eines ganzen Jahres vor diesen Gehältern und vor Steuern, `null`, wenn er noch nicht abzusehen ist |

Beschluss und Vertrag müssen **vor** dem Beginn liegen. Sonst bricht das Programm ab: Ein rückwirkendes Gehalt gilt bei beherrschenden Gesellschaftern als verdeckte Gewinnausschüttung (R 8.5 Abs. 2 KStR).

Ob das Gehalt angemessen ist, sagt das Programm nicht. Es zeigt nur die Faustregel der Finanzverwaltung: Bleibt nach allen Gehältern mindestens genauso viel Gewinn, spricht das im Regelfall dafür. Zahlt die Firma Sozialabgaben, nennt es, wie hoch ihr Anteil dafür höchstens sein darf ([BMF-Schreiben vom 14.10.2002](https://ksth.bundesfinanzministerium.de/ksth/2026/B-Anlagen/Anlage-17/II/inhalt.html), Rn. 16).

Zur Sozialversicherung nennt es nur die Regel: ab 50 % der Anteile oder mit umfassender Sperrminorität meist keine Pflicht. Sicher ist es erst mit der Feststellung der Deutschen Rentenversicherung Bund ([§ 7a SGB IV](https://www.gesetze-im-internet.de/sgb_4/__7a.html)).

## Offen

Die Umlagen für 2027 und eine mögliche neuere Fassung des Rundschreibens zur Sozialversicherung sind nicht belegt. Beides steht in der Ausgabe. Noch keine Steuerberatung hat diesen Teil gegengelesen.
