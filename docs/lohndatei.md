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
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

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

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `ausland` | Die Person wohnt oder arbeitet im Ausland. |
| `besonderePerson` | Ausbildung oder Praktikum, auch während eines Studiums, oder die Person ist unter 18 Jahre alt. |
| `angehoerige` | Die Person ist mit dir oder einem Gesellschafter verheiratet, verwandt oder verschwägert oder lebt mit ihm zusammen. Das eigene Gehalt als Gesellschafter ist nicht gemeint. |
| `kurzfristig` | Die Arbeit ist von vornherein auf höchstens drei Monate oder 70 Arbeitstage im Jahr begrenzt und soll als kurzfristige Beschäftigung frei von Beiträgen sein. |
| `privathaushalt` | Die Person arbeitet in deinem Privathaushalt, nicht im Betrieb. |
| `leiharbeit` | Du verleihst die Person an andere Firmen, oder sie kommt von einer Zeitarbeitsfirma. |
| `weitereMinijobs` | Die Person hat noch einen anderen Minijob oder mehrere Arbeitsverhältnisse bei dir. Minijobs werden zusammengezählt (§ 8 Abs. 2 SGB IV). Ein normaler Hauptjob woanders ist nicht gemeint. |
| `mehrAlsFestesGehalt` | Es gibt mehr als einen festen, jeden Monat gleichen Betrag: z. B. Weihnachtsgeld, Provision, Tantieme, Pension, Firmenwagen, Zuschläge oder bezahlte Überstunden. Nur den Wert eines Firmenwagens rechnet der Befehl „firmenwagen“. |

Dazu bei `angestellt` und `geschaeftsfuehrung`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `studiumOderRente` | Die Person studiert oder bekommt eine Rente oder Pension. Dann gelten über der Minijob-Grenze andere Beiträge. |

Dazu bei `geschaeftsfuehrung`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `nichtSelbstBeteiligt` | Die Person hält ihre Anteile nicht selbst, sondern z. B. über eine Holding, oder sie ist gar nicht beteiligt. |
| `besondereStimmrechte` | Die Stimmen richten sich nicht nach den Anteilen, oder es gibt Treuhand, Vollmachten, Absprachen über Stimmen oder ein Vetorecht außerhalb des Gesellschaftsvertrags. |
| `schonGearbeitet` | Das Gehalt soll auch für Arbeit gelten, die vor dem Vertrag lag. |

<!-- fragen:ende -->
