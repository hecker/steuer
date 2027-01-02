# Die Schenkungsdatei

Eine JSON-Datei je Schenkung oder Erbfall und je Person, die etwas bekommt. Fertige Beispiele: [Geld](../beispiel/schenkung-2026.json), [Mietshaus mit Nießbrauch](../beispiel/schenkung-immobilie-2027.json), [GmbH-Anteil](../beispiel/schenkung-firmenanteil-2026.json), [GmbH-Anteil, später verkauft](../beispiel/schenkung-nachsteuer-2025.json), [Erbe des Ehepartners mit Hausrat und Zugewinn](../beispiel/erbfall-ehepartner-2025.json), [dasselbe mit GmbH-Anteil](../beispiel/erbfall-firmenanteil-2025.json), [Erbe mit Witwenrente und Ferienhaus in Spanien](../beispiel/erbfall-ausland-2026.json) und [Erbe nach einer Adoption, mit den Zeilen der Steuererklärung](../beispiel/erbfall-erklaerung-2026.json).

```sh
pnpm steuern schenkung <datei>               # Steuer, Freibetrag, Frist für die Anzeige
pnpm steuern schenkung <datei> --json        # zur Weiterverarbeitung
pnpm steuern schenkung <datei> --schreiben   # Vorlage für die Anzeige an das Finanzamt
```

Auch eine geplante Schenkung lässt sich so durchrechnen: `am` darf dann in der Zukunft liegen. `abgabe` sagt bis zu diesem Tag Nein.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`. Möglich sind Erwerbe von 2025 bis 2027.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-schenkung/1"` |
| `art` | `"schenkung"` oder `"erbfall"` |
| `von`, `an` | Schenker oder verstorbene Person, und wer etwas bekommt |
| `am` | Tag, an dem die Schenkung ausgeführt war, bei Geld meist der Eingang auf dem Konto. Bei einer Immobilie der Tag, an dem beim Notar alles für das Grundbuch erklärt ist, nicht die Eintragung. Im Erbfall der Todestag |
| `bekanntSeit` | Tag, an dem `an` davon erfahren hat. Im Erbfall Pflicht. Bei einer Schenkung nur nötig, wenn das später war als `am`. Dann haben Schenker und Beschenkter verschiedene Fristen für die Anzeige |
| `verhaeltnis` | Was `an` für `von` ist, siehe unten |
| `urkunde` | Bei einer Schenkung `"deutscher-notar"`, wenn ein deutscher Notar sie beurkundet hat. Im Erbfall `"testament-eroeffnet"`, wenn ein deutsches Gericht, ein deutscher Notar oder ein deutscher Konsul ein Testament oder einen Erbvertrag eröffnet hat und `an` daraus erbt. Ein Notar, der nur den Erbschein beantragt hat, zählt nicht. `"ausland"` bei Notar oder Gericht im Ausland, sonst `"keine"` |
| `auslandsvermoegen` | `true`, wenn etwas davon im Ausland liegt, z. B. ein Konto |
| `positionen` | Liste mit `was` und `betrag`: der Wert am Tag `am`. Ohne Immobilien und ohne das, was unter `gegenstaende` steht. Steht hier nichts: `[]`. Bei einer Schenkung kann ein Eintrag `steuerfrei` haben, siehe unten |
| `gegenstaende` | Hausrat, Auto und andere bewegliche Gegenstände, siehe unten. Sonst weglassen |
| `pflege` | Freibetrag für geleistete Pflege, siehe unten. Sonst weglassen |
| `steuerUebernahme` | `true`, wenn der Schenker die ganze Steuer zahlt oder er oder der Verstorbene das einem anderen auferlegt hat. Die Steuer zählt dann selbst zum Erwerb (§ 10 Abs. 2 ErbStG). `steuerUebernommen` unter `ausschluss` bleibt `false`. Mit früheren Schenkungen aus zehn Jahren bricht das ab. Sonst weglassen |
| `immobilien` | Liste der Immobilien in Deutschland, siehe unten. Ohne Immobilie weglassen |
| `firmenanteil` | nur bei einem Anteil an einer GmbH oder UG, siehe [unten](#firmenanteil) |
| `ausland` | Immobilien im Ausland und die Steuer dort, siehe unten. Geht nicht zusammen mit `firmenanteil`. Sonst weglassen |
| `abzuege` | Liste mit `was` und `betrag`, sonst `[]`. Bei einer Schenkung Gegenleistungen und Kosten für Notar oder Register, die du trägst. Im Erbfall Schulden, Vermächtnisse und geltend gemachte Pflichtteile. Mit `immobilien`, `firmenanteil` oder `ausland` braucht jeder Eintrag auch `art`, siehe [unten](#art-bei-abzuege) |
| `fruehere` | frühere Schenkungen derselben Person, sonst `[]` |
| `adoption` | Gab es zwischen beiden eine Adoption: geführte Fragen zum Verhältnis, siehe unten. Sonst weglassen |
| `erklaerung` | Zeigt die Zeilen der amtlichen Steuererklärung, siehe unten. Nur nötig, wenn das Finanzamt sie verlangt |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

Mögliche Werte für `verhaeltnis`: `ehepartner`, `kind` (auch Stief- und Adoptivkind), `enkel` (auch Stief- und Adoptivkind eines Kindes oder Stiefkindes), `enkel-elternteil-verstorben`, `urenkel`, `eltern-grosseltern`, `geschwister`, `nichte-neffe` (Kind, Stief- oder Adoptivkind von Bruder oder Schwester), `stiefelternteil`, `schwiegerkind` (auch Ehepartner eines Stiefkindes), `schwiegereltern`, `frueherer-ehepartner`, `sonstige`. Großnichte, Großneffe, Cousin und Partner ohne Trauschein sind `sonstige`.

Offen: Lebt das Kind nicht mehr und geht es um sein Stiefkind, ist uns keine amtliche Aussage bekannt, ob der Freibetrag 200.000 € oder 400.000 € beträgt. Kläre das mit einer Steuerberatung.

## `adoption`

Das Programm prüft, ob `verhaeltnis` trotz oder wegen einer Adoption gilt. Passt es nicht, bricht es ab und nennt das richtige oder den Grund.

| Feld | Bedeutung |
| --- | --- |
| `wer` | wer adoptiert wurde: `"empfaenger"`, `"geber"` (Schenker oder Verstorbener) oder `"dazwischen"`: jemand, über den beide verwandt sind, z. B. die Mutter bei Oma und Enkel |
| `wirkung` | `"kind"` bei der Adoption eines Minderjährigen, `"erwachsen"` bei einem Erwachsenen, `"erwachsen-stark"`, wenn im Beschluss § 1772 BGB steht |
| `familie` | über welche Familie beide verwandt sind: `"neue"`, in die adoptiert wurde, oder `"bisherige"` |
| `am` | Tag, an dem der Beschluss dem Adoptierenden zugestellt wurde. Ab 1977 |
| `deutschesGericht` | `false` bei einem Gericht oder einer Behörde im Ausland oder in der DDR. Das bricht ab |
| `aufgehoben`, `weitereAdoption` | `true` bricht ab |
| `nurStiefkind` | `true`, wenn das Verhältnis nur über ein Stiefkind besteht. Das bricht ab, wo die Adoption eine solche Verbindung löst oder nicht herstellt. Weiter gerechnet wird bei der Adoption eines Kindes über die neue Familie, bei der eines Erwachsenen über die bisherige und bei `sonstige`. Nötig ist das Feld bei `kind`, `enkel`, `enkel-elternteil-verstorben`, `urenkel` und `nichte-neffe` über die bisherige Familie, außer bei `"erwachsen"`, und bei `"erwachsen"` mit `"neue"` und `"dazwischen"` |
| `mitAdoptierendem` | nur bei `"erwachsen"` und `"neue"`: `true`, wenn `von` oder `an` selbst adoptiert hat |

| Fall | Was gilt |
| --- | --- |
| Kind adoptiert, neue Familie | wie ein leibliches Kind, mit allen Verwandten (§ 1754 BGB) |
| Kind adoptiert, bisherige Familie | Steuerklasse und Freibetrag bleiben für Kinder, Enkel, Eltern, Großeltern, Geschwister, Nichten und Neffen (§ 15 Abs. 1a ErbStG). Bei Stief- und Schwiegerverwandten, auch Stiefkindern, bricht das Programm ab |
| Erwachsener adoptiert, neue Familie | verwandt nur mit dem Adoptierenden, auch die Kinder und Enkel des Adoptierten. Sonst `sonstige` (§ 1770 Abs. 1 BGB) |
| Erwachsener adoptiert, bisherige Familie | bleibt, wie es war (§ 1770 Abs. 2 BGB) |

## `erklaerung`

Geht nicht zusammen mit `firmenanteil`.

`{ "erwerbAls": "…" }` mit `"schenkung"`, im Erbfall mit `"alleinerbe"`, `"miterbe"`, `"vermaechtnis"`, `"vertrag"` (z. B. Lebensversicherung), `"pflichtteil"` oder `"sonstiges"`. Dann nennt das Ergebnis Vordruck, Zeile und Betrag in vollen Euro. Die Zeilen sind an den Vordrucken aus Bayern und Niedersachsen geprüft. Ausfüllen und abgeben musst du selbst.

Damit braucht jeder Eintrag ein Feld `formular`, das sagt, wohin er gehört:

| Wer | `positionen` | `abzuege` |
| --- | --- | --- |
| Schenkung | `wertpapiere`, `bankguthaben`, `bausparen`, `kapitalforderung` (z. B. Darlehen), `zinsen`, `forderung`, `versicherung`, `bargeld`, `edelmetalle`, `rechte`, `anderes` | `nebenkosten`, `steuerberatung`, `schuld`, `gegenleistung` |
| Erbe | dieselben, dazu `steuererstattung`, `vertrag` (Versicherung direkt an dich), bei `miterbe` auch `vermaechtnis` | `darlehen`, `steuerschuld`, `sonstige`, `vermaechtnis`, `pflichtteil` |
| alle anderen | kein Feld, alles steht in einer Zeile | `schuld`, `vermaechtnis` |

Ein Miterbe bekommt für den Nachlass nur die Zeilen ohne Betrag: Dort gehört der Wert des ganzen Nachlasses hin, den die Datei nicht kennt. „offen“ heißt: Die Zeile musst du selbst suchen. Die Anlagen zu Familienheim, vermieteten Wohnungen und Bedarfswerten nennt das Programm nur mit Namen.

## Nur im Erbfall

| Feld | Bedeutung |
| --- | --- |
| `erbfallkosten` | `nachgewiesen`: Beerdigung, Grab und Abwicklung laut Belegen. `pauschale`: dein Anteil an den 15.000 €, die es ohne Belege einmal je Erbfall gibt. Das Programm nimmt den höheren Betrag |
| `geburtstag` | nur bei `kind`: Geburtstag des Kindes, für den Freibetrag bis 27 Jahre |
| `versorgungsbezuege` | bei `kind` und `ehepartner`: `true`, wenn es wegen des Todes irgendeine Versorgung gibt: Witwen-, Witwer- oder Waisenrente, auch für das Sterbevierteljahr, Beamtenversorgung, Rente aus einem Versorgungswerk, Betriebsrente für Hinterbliebene oder eine einmalige Zahlung wie Sterbegeld. Dann ist `versorgung` Pflicht, außer bei einem Kind ab 27 |
| `versorgung` | Renten und Zahlungen wegen des Todes, siehe unten |
| `zugewinn` | nur bei `ehepartner`, siehe unten. Sonst weglassen |

## Was steuerfrei bleibt

Alles hier, `zugewinn` und `steuerUebernahme` gehen auch zusammen mit `firmenanteil`. In Steuerklasse II und III ist bei Pflege und übernommener Steuer offen, wie sie bei der Entlastung für Firmenvermögen zählen (§ 19a Abs. 3 ErbStG). Die Steuer ist dann eine Obergrenze, und das Ergebnis nennt auch den günstigeren Betrag. Eine Nachsteuer rechnet das Programm mit übernommener Steuer nicht, und mit Pflege in Steuerklasse II und III nur, wenn es keine Entlastung gibt. Nicht zusammen mit `firmenanteil` gehen `ausland` und `erklaerung`.

### `gegenstaende`

Nur was `an` davon bekommt, zum Wert am Tag `am`, nicht zum Neupreis (§ 13 Abs. 1 Nr. 1 ErbStG):

| Steuerklasse | Hausrat | andere Gegenstände |
| --- | --- | --- |
| I, z. B. Ehepartner, Kinder, Enkel, im Erbfall auch Eltern | bis 41.000 € frei | bis 12.000 € frei |
| II und III | zusammen bis 12.000 € frei | |

| Feld | Bedeutung |
| --- | --- |
| `hausrat` | Möbel, Geräte, Geschirr, Wäsche, Kleidung, sonst `"0,00"` |
| `andere` | andere bewegliche Gegenstände, z. B. ein Auto, sonst `"0,00"` |
| `nichtBefreites` | `true`, wenn darin Geld, Wertpapiere, Münzen, Edelmetalle, Edelsteine, Perlen oder Gegenstände eines Betriebs stecken. Das bricht ab. Sie gehören unter `positionen`. Ob Schmuck mit Edelsteinen dazugehört, ist offen: im Zweifel auch unter `positionen` |
| `frueherBefreit` | `true`, wenn in den zehn Jahren davor schon Gegenstände von derselben Person steuerfrei blieben. Das bricht ab |

### `pflege`

Hat `an` den Schenker oder Verstorbenen ohne Lohn oder für zu wenig Lohn gepflegt oder unterhalten, bleiben bis zu 20.000 € frei, soweit das ein angemessener Lohn ist (§ 13 Abs. 1 Nr. 9 ErbStG). Das gilt auch für Ehepartner und Kinder (R E 13.5 ErbStR).

| Feld | Bedeutung |
| --- | --- |
| `stunden` | Zahl der Stunden. Das Programm rechnet mit 11 € je Stunde, die das Finanzamt ohne weiteren Nachweis nimmt (H E 7.4 ErbStH) |
| `wert` | statt `stunden`: ein höherer Wert, den du nachweisen kannst |
| `erhalten` | Lohn und Pflegegeld, das die gepflegte Person weitergegeben hat, sonst `"0,00"` |
| `geleistet` | `false`, wenn die Pflege erst später kommen soll. Das bricht ab |
| `vertrag` | `true`, wenn ein Vertrag Lohn für die Pflege vorsieht. Das bricht ab |
| `frueherBefreit` | `true`, wenn dafür schon einmal etwas steuerfrei war. Das bricht ab |

### `steuerfrei` bei `positionen`

Nur bei einer Schenkung:

- `"gelegenheitsgeschenk"`: übliches Geschenk zu einem Anlass, z. B. Hochzeit oder Geburtstag (§ 13 Abs. 1 Nr. 14 ErbStG)
- `"unterhalt-ausbildung"`: Geld für angemessenen Unterhalt oder eine Ausbildung (§ 13 Abs. 1 Nr. 12 ErbStG)

Einen festen Betrag gibt es für beides nicht. Das Programm nennt deshalb auch die Steuer ohne diese Befreiung.

## `versorgung`

Ehepartner haben im Erbfall zusätzlich bis zu 256.000 € frei, Kinder bis 27 Jahre je nach Alter 10.300 bis 52.000 €. Steuerfreie Renten wegen des Todes kürzen diesen Freibetrag um ihren Wert (§ 17 ErbStG). Das Programm rechnet den Wert nach den amtlichen Tabellen.

| Feld | Bedeutung |
| --- | --- |
| `geburtstag`, `geschlecht` | nur bei `ehepartner`: von dem, der erbt. `"mann"` oder `"frau"`, so heißen die Spalten der amtlichen Tabelle |
| `renten` | Liste, sonst `[]` |
| `einmalig` | Liste mit `was` und `betrag`, z. B. Sterbegeld, Abfindung oder die Summe für das Sterbevierteljahr, sonst `[]` |
| `steuerpflichtig` | `true`, wenn eine Rente selbst als Erbe zählt: private Renten- oder Lebensversicherung, Zusage an einen beherrschenden Geschäftsführer oder Gesellschafter, oder mehr als 45 % des letzten Bruttolohns aus einem einzelnen Vertrag. Das bricht ab |
| `aenderungSicher` | `true`, wenn beim Tod schon feststand, dass sich eine Rente später ändert. Das bricht ab |

Jede Rente:

| Feld | Bedeutung |
| --- | --- |
| `was` | Name, z. B. `"Große Witwenrente"` |
| `monatlich` | brutto. Bei der gesetzlichen Rente der Betrag nach dem Sterbevierteljahr und nach Anrechnung des eigenen Einkommens, laut Bescheid |
| `zusatzImJahr` | Sonderzahlungen im Jahr, z. B. ein 13. Monatsbetrag, sonst `"0,00"` |
| `dauer` | `"lebenslang"`, auch wenn die Rente bei neuer Heirat endet. `"befristet"` bei Waisenrente und kleiner Witwenrente auf zwei Jahre |
| `von`, `bis` | nur bei `befristet`: ein Tag im ersten und im letzten Monat. Bei einem Kind das voraussichtliche Ende nach dem Stand am Todestag, z. B. Ende der Ausbildung |

Das Programm zinst nicht dafür ab, dass eine Rente erst nach dem Sterbevierteljahr beginnt. Die Steuer ist dadurch eher etwas zu hoch.

## `zugewinn`

Ehepaare ohne Ehevertrag leben in Zugewinngemeinschaft. Stirbt einer, bleibt beim anderen so viel steuerfrei, wie er bei einer Scheidung als Ausgleich bekäme (§ 5 Abs. 1 ErbStG). Dafür braucht das Programm das Vermögen von beiden am Anfang und am Ende, jeweils nach Abzug der Schulden. Unter null mit Minus: `"-5000,00"`.

Das gilt nur im Todesfall. Für Ehevertrag und Scheidung gibt es den Befehl `zugewinn`, siehe [Zugewinndatei](zugewinndatei.md).

| Feld | Bedeutung |
| --- | --- |
| `zugewinngemeinschaft` | `false` bei Gütertrennung, Gütergemeinschaft oder ausländischem Güterstand. Das bricht ab |
| `erbeOderVermaechtnis` | `false`, wenn der Überlebende nichts erbt und kein Vermächtnis bekommt oder ausgeschlagen hat. Das bricht ab |
| `geschenkeUntereinander` | `true` bei Geschenken zwischen euch über das Übliche hinaus. Das bricht ab, ebenso ein Geschenk unter `fruehere` ab dem Tag `beginn` |
| `vermoegenVermindert` | `true`, wenn einer in den letzten zehn Jahren ohne Zustimmung des anderen viel verschenkt oder verschwendet hat oder ihm schaden wollte. Das bricht ab |
| `beginn` | Tag der Hochzeit. Wurde eine Lebenspartnerschaft in eine Ehe umgewandelt: der Tag, an dem die Lebenspartnerschaft begann. Bei späterem Wechsel in die Zugewinngemeinschaft der Tag des Vertrags. Ehen von vor dem 01.07.1958: dieser Tag. Ehen aus der DDR meist der 03.10.1990. Nicht umgewandelte Lebenspartnerschaften von vor 2005: 01.01.2005, mit dem Vermögen bei ihrem Beginn |
| `verstorbener`, `ueberlebender` | `anfang`: Vermögen am Tag `beginn`. `dazu`: Liste mit `am` und `betrag`, was die Person danach geerbt oder von anderen geschenkt bekam, sonst `[]`. `ende`: Vermögen am Todestag zu Marktpreisen |
| `vertraege` | was der Überlebende am Nachlass vorbei bekommt und versteuern muss, z. B. aus einer Lebensversicherung des Verstorbenen. Nicht in `ende` und `steuerwert` mitzählen, aber auch unter `positionen` eintragen. Sonst `"0,00"` |
| `steuerwert` | `ende` des Verstorbenen noch einmal, aber mit den Werten des Finanzamts, z. B. laut Bescheid für ein Haus. Vor Befreiungen, der ganze Nachlass, auch was andere erben |
| `indexTodesjahr` | nur bei einem Todesfall ab 2026: Jahresdurchschnitt des Verbraucherpreisindex im Todesjahr, 2020 = 100, z. B. `"123,4"`. Das Statistische Bundesamt veröffentlicht ihn im Januar danach. Die Jahre bis 2025 kennt das Programm |

Das Vermögen am Anfang rechnet das Programm in Preise des Todesjahres um. Ist es unbekannt, trag nicht einfach null ein: Das Finanzamt darf nicht vermuten, dass am Anfang nichts da war (§ 5 Abs. 1 Satz 3 ErbStG), und der Abzug wäre zu hoch.

Ist beim Überlebenden etwas steuerfrei, z. B. das Familienheim oder Firmenvermögen, kürzt das den Ausgleich (§ 5 Abs. 1 Satz 6 ErbStG). Auch das rechnet das Programm, nach einem Verstoß beim Firmenanteil mit der neuen Befreiung. Ob auch steuerfreier Hausrat und andere Gegenstände kürzen, ist rechtlich offen. Das Programm kürzt vorsichtshalber. Die Steuer ist dann eine Obergrenze, und das Ergebnis sagt es.

## `immobilien`

| Feld | Bedeutung |
| --- | --- |
| `was` | kurze Bezeichnung, z. B. `"Haus Musterweg 3"` |
| `wert` | Wert der **ganzen** Immobilie am Tag `am`, auch wenn `an` nur einen Anteil bekommt. Schulden und Nießbrauch nicht selbst abziehen |
| `wertLaut` | `"bescheid"` (Bescheid über den Grundbesitzwert), `"gutachten"`, `"kaufpreis"` oder `"erwartet"`. Nur mit einem Bescheid steht der Wert fest |
| `anteil` | was `an` davon bekommt, z. B. `"1/2"`, für alles `"1/1"` |
| `flaechen` | `gesamt`: ganze Wohn- und Nutzfläche. `vermietet`: davon als Wohnung vermietet, auch wenn sie gerade leer steht und wieder vermietet wird. Umsonst überlassen zählt nicht, Gewerbe auch nicht. Garagen, Nebenräume und Nebengebäude nicht mitzählen. In Anführungszeichen mit zwei Nachkommastellen: `"87,50"`. Für ein unbebautes Grundstück `null` |
| `familienheim` | siehe unten, sonst `null` |
| `schulden` | Liste mit `was` und `betrag`, sonst `[]`: nur der Teil, den `an` sofort übernimmt, und Zahlungen für die Immobilie, z. B. an Geschwister. Ein Kredit gehört hierher, wenn er für Kauf, Bau, Umbau oder Erhalt war. Eine Grundschuld allein reicht nicht. Was der Schenker weiter bezahlt, gehört nicht hierher |
| `nutzungsrecht` | siehe unten, sonst `null` |
| `gekauftAm` | Tag des Kaufvertrags des Schenkers oder Verstorbenen. Nicht gekauft oder unbekannt: `null` |
| `weitergabe` | `true`, wenn die Immobilie wegen Testament, Vertrag oder Teilung des Erbes ganz oder teilweise an jemand anderen geht oder `an` dadurch mehr davon bekommt. Das bricht ab |

**Woher kommt der Wert?** Das Finanzamt stellt ihn in einem eigenen Bescheid fest (§ 157 BewG). Eigentumswohnungen, Ein- und Zweifamilienhäuser vergleicht es mit Verkäufen ähnlicher Häuser (Vergleichswert). Bei Mietshäusern geht es von der Miete aus (Ertragswert). Fehlen Vergleiche, zählen Grund und Gebäude (Sachwert). Unbebautes Land rechnet es nach Fläche und Bodenrichtwert (§§ 179, 182 BewG). Ist die Immobilie weniger wert, kannst du das nachweisen: mit einem Gutachten des Gutachterausschusses oder eines anerkannten Sachverständigen oder mit einem Kaufpreis aus dem Jahr davor oder danach (§ 198 BewG). Das Programm ermittelt keinen Wert.

### `familienheim`

Steuerfrei bleibt die selbst bewohnte Hauptwohnung nur in diesen Fällen (§ 13 Abs. 1 Nr. 4a bis 4c ErbStG):

| Wer | Was |
| --- | --- |
| Ehe- oder Lebenspartner, geschenkt | ganz frei, ohne Frist danach |
| Ehe- oder Lebenspartner, geerbt | ganz frei, wenn er einzieht oder bleibt und zehn Jahre dort wohnt |
| Kind oder Enkel, dessen Elternteil nicht mehr lebt, geerbt | höchstens 200 m² frei, sonst dieselben Bedingungen |

| Feld | Bedeutung |
| --- | --- |
| `flaeche` | Wohnfläche dieser Wohnung. Nur eine Immobilie in der Datei kann ein Familienheim haben. Die Grenze von 200 m² rechnet das Programm |
| `lebensmittelpunkt` | `true`, wenn das die Hauptwohnung ist. Bei einer Schenkung: das Paar lebt dort gemeinsam. Im Erbfall: `an` lebt dort oder wird es nach dem Einzug. Eine Ferien- oder Zweitwohnung, auch am Arbeitsort oder fürs Wochenende, ist nicht steuerfrei: dann `familienheim` auf `null` |
| `verstorbenerWohnteDort` | nur im Erbfall: `"bis-zuletzt"`, `"zwingend-verhindert"`, z. B. wegen Pflege im Heim, oder `"nein"` |
| `einzugAm` | nur im Erbfall: Tag, seit dem `an` dort wohnt, auch wenn das schon vorher war. Steht der Einzug noch aus: `null`. Nach sechs Monaten bricht das Programm ab |

### `nutzungsrecht`

Nießbrauch oder Wohnrecht auf Lebenszeit, das `an` dulden muss. Alle Beträge gelten für die **ganze** Immobilie und ein Jahr, den Anteil rechnet das Programm.

| Feld | Bedeutung |
| --- | --- |
| `art` | `"niessbrauch"` oder `"wohnrecht"` |
| `jahresertrag` | Beim Nießbrauch die Miete im Jahr, beim Wohnrecht die übliche Miete dafür. Schwankt sie, der erwartete Durchschnitt |
| `jahreskosten` | Kosten im Jahr, die der Berechtigte selbst trägt und nicht vom Mieter zurückbekommt, sonst `"0,00"` |
| `flaeche` | nur nötig, wenn das Recht nicht für das ganze Haus gilt |
| `lebenslang` | `false` bricht ab |
| `zahltSchuldzinsen` | `true`, wenn der Berechtigte weiter Zinsen für einen Kredit der Immobilie zahlt. Das bricht ab |
| `berechtigte` | eine oder zwei Personen mit `geburtstag` und `geschlecht` (`"mann"` oder `"frau"`). Die amtliche Tabelle kennt nur diese beiden |
| `endet` | nur bei zwei Personen: `"erster-tod"` oder `"letzter-tod"` |
| `imWertEnthalten` | `true`, wenn Gutachten, Kaufpreis oder Bescheid das Recht schon abgezogen haben. Dann zählt es nicht noch einmal |

## `firmenanteil`

Ein Anteil an genau einer GmbH oder UG, auch an einer Holding. `urkunde` muss bei einer Schenkung `"deutscher-notar"` oder `"ausland"` sein. Jeder Eintrag unter `abzuege` braucht eine [`art`](#art-bei-abzuege).

**Achtung:** Das Bundesverfassungsgericht prüft diese Steuerbefreiung (1 BvR 804/22). Gerechnet ist mit dem Gesetz vom 01.01.2027. Ein Urteil kann alles ändern.

| Feld | Bedeutung |
| --- | --- |
| `gesellschaft` | Name |
| `stammkapital`, `beteiligungVorher`, `uebertragen` | Nennbeträge: ganzes Stammkapital, was `von` vorher selbst hielt, was davon übergeht |
| `pool` | nur nötig, wenn `von` nicht mehr als 25 % hielt: `beteiligung` (Nennbetrag aller Mitglieder zusammen), `verfuegung` (alle dürfen nur nach gleichen Regeln oder nur an Mitglieder übertragen), `stimmrecht` (alle stimmen einheitlich), `schriftlichAmStichtag` (`false` bricht ab, weil Finanzamt und Bundesfinanzhof das verschieden sehen). Gewohnheit reicht für `stimmrecht` nicht |
| `verschonung` | `"85"` oder `"100"` Prozent. Für 100 gelten strengere Regeln und sieben statt fünf Jahre |
| `hauptzweckBetrieb` | `true`, wenn die Gesellschaft vor allem ein Gewerbe, einen freien Beruf oder Landwirtschaft betreibt. Bei einer Holding zählen die Töchter. `false`, wenn sie vor allem Vermögen verwaltet |
| `werteFuer` | `"gesellschaft"`, wenn alle Beträge unten für die ganze Gesellschaft gelten, `"anteil"`, wenn sie schon auf den übertragenen Anteil gerechnet sind, wie im Bescheid des Finanzamts |
| `wert` oder `ertragswert` | Wert am Tag `am` aus Bescheid, Gutachten oder Verkauf unter Fremden, oder eigene Zahlen, siehe unten |
| `toechter` | `"keine"`, `"eingerechnet"` oder `"fehlt"` (bricht ab). Bei Beteiligungen an Personengesellschaften und bei mehr als 25 % an Kapitalgesellschaften zählen deren Verwaltungsvermögen, Geld und Schulden mit deiner Quote in die Felder unten. Forderungen und Schulden zwischen den Firmen bleiben weg. Die Beteiligung selbst steht dort nicht |
| `verwaltungsvermoegen` | Liste mit `art`, `was`, `betrag` (Wert am Tag `am`) und `unterZweiJahre` (gehört seit weniger als zwei Jahren zur Firma). `art`: `grundstueck` (anderen überlassen), `kleinbeteiligung` (25 % oder weniger), `sammlung` (Kunst, Gold, Oldtimer), `wertpapiere` |
| `finanzmittel` | Geld, Guthaben und alle Forderungen, auch aus Rechnungen und Darlehen. Kryptowerte gehören dazu |
| `jungeFinanzmittel` | in den letzten zwei Jahren eingelegtes Geld minus Entnahmen und Ausschüttungen, mindestens `"0,00"` |
| `schulden` | alle Schulden und Rückstellungen, ohne solche, die wirtschaftlich nicht belasten |
| `schuldenDurchschnittDreiJahre` | Durchschnitt am Ende der letzten drei Wirtschaftsjahre |
| `schuldenanstiegAusBetrieb` | nur wenn `schulden` höher ist: Kam der Anstieg aus dem laufenden Betrieb? |
| `beschaeftigte` | Köpfe am Tag `am`, Töchter über 25 % mit deiner Quote, aufgerundet. Minijobs und angestellte Geschäftsführer zählen mit. Nicht mit zählen Mutterschutz, Ausbildung, Bezug von Kranken- oder Elterngeld, Saison- und Leiharbeit |
| `ausgangslohnsumme` | ab sechs Beschäftigten: Löhne der letzten fünf Wirtschaftsjahre im Durchschnitt, für die ganze Gesellschaft |
| `wirtschaftsjahrEnde` | z. B. `"12-31"`. Ende Februar ist immer `"02-28"` |
| `stand` | freiwillig, siehe unten |
| `verstoss` | nur wenn der Anteil verkauft oder die Gesellschaft aufgelöst ist, siehe unten |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

### `ertragswert`

Das vereinfachte Verfahren nach §§ 199 bis 203 BewG, immer für die ganze Gesellschaft.

| Feld | Bedeutung |
| --- | --- |
| `jahre` | die letzten drei vollen Wirtschaftsjahre vor `am`, je mit `endetAm`, `gewinn` (laut Steuerbilanz, darf negativ sein), `hinzu` und `ab` |
| `hinzu` | Liste mit `was` und `betrag`: Körperschaft- und Gewerbesteuer, Sonderabschreibungen, Abschreibung auf den Firmenwert, einmalige Verluste, Kosten von Vermögen, das der Betrieb nicht braucht |
| `ab` | ebenso: einmalige Gewinne, erstattete Ertragsteuern, Erträge aus Beteiligungen und aus Vermögen, das der Betrieb nicht braucht, fehlender angemessener Lohn der Geschäftsführung |
| `nichtNotwendig`, `beteiligungen`, `jungeEinlagen` | Werte, die extra dazukommen: Vermögen, das der Betrieb nicht braucht, Beteiligungen, Einlagen der letzten zwei Jahre, jeweils nach Abzug zugehöriger Schulden. Bei Anteilen an Kapitalgesellschaften bleiben die Schulden unberücksichtigt |
| `substanzwert` | Wert aller Gegenstände minus Schulden. Weniger wird nie angesetzt |
| `verkaufImLetztenJahr` | `true` bricht ab: Dann gilt der Preis |
| `verfahrenPasstNicht` | `true` bricht ab. Gemeint sind z. B. Firmen, die neu sind, stark wachsen, in der Krise stecken, die Branche gewechselt haben oder kompliziert verflochten sind |

### `stand`

Für die jährliche Prüfung. Zähl alles ab dem Tag nach `am`. Löhne zählen bis zum Ende der Behaltensfrist, Ausschüttungen nur bis zum Ende des letzten Wirtschaftsjahrs darin. Beide Tage stehen in der Ausgabe. Ein späterer Tag bricht ab.

| Feld | Bedeutung |
| --- | --- |
| `bis` | letzter Tag, den du bei den Löhnen mitzählst |
| `lohnsumme` | gezahlte Löhne der ganzen Gesellschaft seit der Übertragung |
| `ausschuettungenBis` | letzter Tag, den du bei Ausschüttungen, Gewinnen und Einlagen mitzählst |
| `ausschuettungen` | offene und verdeckte Ausschüttungen auf den übertragenen Anteil |
| `gewinneUndEinlagen` | Gewinne, die auf den Anteil entfallen, und Einlagen. Verluste lässt du weg |

Ein Jahr später: `stand` neu ausfüllen, denselben Befehl noch einmal. Alle anderen Angaben bleiben, wie sie am Tag `am` waren.

Steht am Ende fest, dass die Löhne zu niedrig oder die Ausschüttungen zu hoch waren, rechnet das Programm die Nachsteuer.

### `verstoss`

Für einen Verkauf oder eine Auflösung in der Behaltensfrist. Das Programm nennt die Nachsteuer und den letzten Tag für die Anzeige beim Finanzamt. Ist das Recht offen, steht dort eine Spanne und der Grund.

| Feld | Bedeutung |
| --- | --- |
| `verkaeufe` | Liste, sonst `[]`. Je Verkauf `am` (Tag des Kaufvertrags, nicht der Zahlung), `nennbetrag` und `erloesNeuAngelegt` (`true` bricht ab) |
| `vorherGehalten` | Nennbetrag, den `an` schon vor der Übertragung hatte. Er gilt als zuerst verkauft |
| `aufgeloestAm` | Tag der Auflösung oder `null`. Bei einer Insolvenz der Tag, an dem der Betrieb aufgegeben wurde, nicht der Tag des Antrags |

Ist der ganze Anteil weg und gilt eine Mindestlohnsumme, braucht es auch `stand`, mit `bis` am Tag des letzten Verkaufs oder der Auflösung.

**Insolvenz:** Hat die Gesellschaft oder die Insolvenzverwaltung wichtige Teile des Betriebs verkauft, z. B. Maschinen, Kundenstamm oder das Betriebsgrundstück, zählt schon dieser Verkauf als Verstoß (§ 13a Abs. 6 Satz 1 Nr. 4 ErbStG). Die Frist für die Anzeige läuft dann ab diesem Tag. Setz `andererVerstoss` unter `ausschluss` auf `true`. Das Programm bricht ab, weil es diesen Fall nicht rechnet.

Enden die Ausschüttungen in `stand` zu früh, steht das im Ergebnis: Spätere sind dann nicht geprüft.

Verschenkst oder vererbst du den Anteil weiter, ist das kein Verkauf und gehört nicht hierher. Bei einer Schenkung gelten die Fristen aber weiter: Verkauft die nächste Person, verlierst auch du die Befreiung (R E 13a.19 Abs. 5).

## `art` bei `abzuege`

Ein Firmenanteil und manche Immobilien sind ganz oder zum Teil steuerfrei. Dann zählen Schulden nur gekürzt (§ 10 Abs. 6a ErbStG). Dafür muss das Programm wissen, wozu ein Abzug gehört:

| Wert | Bedeutung |
| --- | --- |
| `kosten` | nur bei einer Schenkung: Notar, Grundbuch, Handelsregister und die Hilfe bei der Steuererklärung. Nie gekürzt (R E 7.4 Abs. 4). Beratung vor der Schenkung und Grunderwerbsteuer zählen nicht |
| `allgemein` | gehört zu keinem einzelnen Gegenstand, z. B. letzte Rechnungen, Vermächtnis in Geld, Pflichtteil oder Steuerschulden des Verstorbenen. Mit `firmenanteil` nur im Erbfall |
| `position` | gehört zu etwas unter `positionen`, z. B. der Kredit für ein Auto |

Schulden der Immobilie stehen nur bei der Immobilie, nicht noch einmal hier. Schulden, die zum Firmenanteil selbst gehören, gehen nicht.

## `ausland`

Für Immobilien in einem anderen Staat. Verlangt er selbst Erbschaft- oder Schenkungsteuer, rechnet Deutschland sie an (§ 21 ErbStG): je Staat höchstens den Teil der deutschen Steuer, der auf das Vermögen dort entfällt.

Wohnte der Schenker oder Verstorbene nicht in Deutschland, kommt hierher auch Geld und anderes aus dem Staat, der es besteuert. Alles andere im Ausland steht wie gewohnt unter `positionen`.

| Feld | Bedeutung |
| --- | --- |
| `geberWohnte` | `"deutschland"` oder `"ausland"`: wo der Schenker oder Verstorbene wohnte |
| `empfaengerInDeutschland` | `false` bricht ab |
| `weitererWohnsitz` | `true`, wenn einer von beiden in den letzten zehn Jahren auch in einem anderen Staat eine Wohnung zum Leben hatte oder umgezogen ist. Das bricht ab. Ein Ferienhaus zählt nicht |
| `vermoegen` | Liste, siehe unten |
| `steuern` | Liste, siehe unten. Ohne Steuer dort `[]` |
| `schweizerBuerger` | nur im Erbfall, wenn Vermögen in der Schweiz liegt oder der Verstorbene im Ausland wohnte: `true`, wenn er Schweizer war. Das bricht ab |
| `usBuerger` | nur mit Steuer aus den USA: `true`, wenn der Verstorbene Bürger der USA war. Das bricht ab |

Jeder Eintrag unter `vermoegen`:

| Feld | Bedeutung |
| --- | --- |
| `was`, `staat` | Name und Länderkürzel mit zwei Buchstaben, z. B. `"ES"` für Spanien |
| `art` | `"immobilie"` oder `"anderes"`. `anderes` geht nur mit `geberWohnte` `"ausland"` |
| `wert` | was `an` davon bekommt, zum Marktpreis in Euro, bei einem halben Haus also die Hälfte |
| `schulden` | Liste mit `was` und `betrag`, sonst `[]`: nur was direkt dazu gehört, z. B. der Kredit für den Kauf |
| `vermietet` | nur bei `immobilie`: `"ganz"`, wenn alles als Wohnung vermietet ist, sonst `"nein"`. `"teilweise"` bricht ab. 10 % Abschlag rechnet das Programm nur in EU und EWR |
| `familienheim` | nur bei `immobilie`: `true`, wenn die Befreiung als Familienheim infrage kommt. Das bricht ab |

Jeder Eintrag unter `steuern`, einer je Staat:

| Feld | Bedeutung |
| --- | --- |
| `staat`, `betrag` | Länderkürzel und gezahlte Steuer in Euro |
| `entstandenAm` | Tag, an dem die Steuer dort entstanden ist, meist der Todestag oder Tag der Schenkung. Mehr als fünf Jahre Abstand zu `am`: keine Anrechnung |
| `erbschaftsteuer` | `false` bei anderen Abgaben, z. B. Steuer auf Wertzuwachs, Kataster- oder Stempelsteuer. Das bricht ab |
| `endgueltig` | `false`, solange sie nicht festgesetzt und bezahlt ist oder noch sinken kann. Das bricht ab |
| `nurDafuer` | `false`, wenn der Betrag auch andere Personen oder Sachen betrifft, die nicht unter `vermoegen` stehen. Das bricht ab |

Fremde Währung rechnest du zum amtlichen Briefkurs vom Tag `am` um (R E 21 Abs. 3 ErbStR), auch bei der Steuer.

**Abkommen** zur Erbschaftsteuer gibt es mit Dänemark, Frankreich, Griechenland, der Schweiz und den USA (Stand 01.01.2026). Bei Immobilien führen sie hier zum selben Ergebnis, mit Ausnahmen, die abbrechen: Schweizer Staatsbürger, Bürger der USA, Schenkungsteuer der USA. Das Abkommen mit der Schweiz gilt nur im Erbfall, das mit Griechenland nur für bewegliches Vermögen. Nach dem mit Frankreich kann auch Steuer auf Gegenstände und auf Anteile an Immobiliengesellschaften dort anrechenbar sein. Das rechnet das Programm nicht.

Mit `zugewinn`, `pflege` oder `steuerUebernahme` bricht `steuern` ab. Lass `steuern` dann leer: Das Programm rechnet eine Obergrenze.

## `fruehere`

Alles, was dieselbe Person derselben Person in den letzten zehn Jahren geschenkt hat. Nicht dazu gehören steuerfreie Zuwendungen: übliche Gelegenheitsgeschenke, z. B. zum Geburtstag, und Geld für angemessenen Unterhalt oder Ausbildung (§ 13 Abs. 1 Nr. 12 und 14 ErbStG). Ist unklar, ob ein Geschenk noch üblich war, kläre das vorher.

| Feld | Bedeutung |
| --- | --- |
| `am` | Tag der früheren Schenkung |
| `wert` | Wert damals, vor dem persönlichen Freibetrag. Hat der Schenker damals die Steuer übernommen: mit dieser Steuer. Bei einer Immobilie nach Abschlag, Befreiung und Schulden, laut Bescheid |
| `steuer` | deutsche Steuer, die dafür zu zahlen war, sonst `"0,00"`. Wurde damals ausländische Steuer angerechnet: der Betrag davor |
| `gleichesVerhaeltnis` | `false`, wenn das Verhältnis damals ein anderes war, z. B. noch nicht verheiratet |
| `davorNochMehr` | `true`, wenn es in den zehn Jahren vor dieser Schenkung weitere gab, die hier nicht stehen |
| `freibetragVerbraucht` | Freibetrag, der für diese Schenkung noch übrig war und verbraucht wurde, laut damaligem Bescheid oder Steuerberatung. War nichts mehr übrig: `"0,00"`. Pflicht bei `gleichesVerhaeltnis: false` oder `davorNochMehr: true`, und auch, wenn eine Schenkung in der Liste steht, die heute nicht mehr mitzählt, aber in den zehn Jahren vor dieser lag |

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `immobilie` | Zum Erwerb gehört eine Immobilie, die weder unter „immobilien“ noch unter „ausland“ steht, z. B. mit Erbbaurecht, oder das Geld ist für den Kauf oder Bau einer bestimmten Immobilie oder für deren Kredit bestimmt. |
| `betrieb` | Zum Erwerb gehören ein Betrieb, ein Anteil an einer Personengesellschaft, Aktien einer nicht börsennotierten AG, Land- und Forstwirtschaft oder Anteile an mehr als einer GmbH, oder zu einem früheren Erwerb gehörte Firmenvermögen. Ein Anteil an genau einer GmbH oder UG geht über den Abschnitt „firmenanteil“. |
| `nutzungsrecht` | Jemand behält oder bekommt ein Nutzungsrecht oder eine Rente, die weder bei einer Immobilie unter „nutzungsrecht“ noch unter „versorgung“ steht, z. B. Nießbrauch an Aktien, ein befristetes Recht oder eines, das nach dem Tod auf jemand anderen übergeht. Oder der Erwerb besteht aus einem solchen Recht oder dem Verzicht darauf. |
| `steuerUebernommen` | Der Schenker oder jemand anderes übernimmt die Steuer, und „steuerUebernahme“ steht nicht auf true, oder er übernimmt nur einen Teil. |
| `auslandOhneInland` | Weder der Schenker oder Verstorbene noch der Empfänger wohnt in Deutschland. |
| `auslandssteuer` | Ein anderer Staat verlangt für denselben Erwerb ebenfalls Steuer, und sie steht nicht unter „ausland“. Oder der Schenker oder Verstorbene wohnte in Dänemark, Frankreich, Griechenland, der Schweiz oder den USA oder war dort Staatsbürger, und der Abschnitt „ausland“ fehlt. |
| `nacherbe` | Es geht um eine Vor- oder Nacherbschaft oder um eine Familienstiftung. |
| `schenkerUnklar` | Es ist unklar, wer der Schenker ist, z. B. weil Geld auf Wunsch von jemandem weitergegeben wurde oder von einer Firma kommt. |

Unter `firmenanteil`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `ausland` | Die Gesellschaft hat weder Sitz noch Geschäftsleitung in Deutschland, der EU oder dem EWR. |
| `nichtDirektGehalten` | Der Schenker oder Verstorbene hielt den Anteil nicht selbst, sondern über eine andere Gesellschaft, einen Treuhänder oder eine Unterbeteiligung. |
| `eigeneAnteile` | Die Gesellschaft hält eigene Anteile. |
| `andereVerteilung` | Gewinn, Vermögen oder Stimmen sind anders verteilt als das Stammkapital, oder der Vertrag enthält andere Regeln, die den Wert des Anteils ändern. |
| `gegenleistungOderSchulden` | Der Empfänger zahlt etwas für den Anteil oder übernimmt Schulden, die mit ihm zusammenhängen. |
| `weitergabe` | Der Empfänger muss den Anteil ganz oder teilweise weitergeben, oder Erben teilen ihn anders auf, als er ihnen zusteht. |
| `familienunternehmen` | Es soll der zusätzliche Abschlag für Familienunternehmen gelten (§ 13a Abs. 9 ErbStG). |
| `altersversorgung` | Vermögen der Gesellschaft ist für Betriebsrenten gesichert und dem Zugriff anderer Gläubiger entzogen. |
| `investitionsplan` | Im Erbfall soll Verwaltungsvermögen nach einem Plan des Verstorbenen investiert oder für Löhne verwendet werden (§ 13b Abs. 5 ErbStG). |
| `bankOderVersicherung` | Die Gesellschaft oder eine Tochter ist eine Bank, ein Finanzdienstleister oder eine Versicherung. |
| `andererVerstoss` | Seit der Übertragung ist etwas anderes passiert als ein Verkauf des Anteils oder die Auflösung der Gesellschaft: Stammkapital zurückgezahlt, wichtige Teile des Betriebs verkauft und der Erlös verteilt, wichtige Teile des Betriebs in einer Insolvenz verkauft (auch ohne dass Erlös verteilt wurde), Poolvertrag aufgehoben, Anteil eingebracht, getauscht, zum Teil gegen Geld weitergegeben oder als Abfindung hingegeben. Dann läuft für die Anzeige beim Finanzamt meist nur ein Monat (§ 13a Abs. 7 ErbStG). |

<!-- fragen:ende -->
