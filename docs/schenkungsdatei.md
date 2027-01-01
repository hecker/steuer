# Die Schenkungsdatei

Eine JSON-Datei je Schenkung oder Erbfall und je Person, die etwas bekommt. Fertiges Beispiel: [`beispiel/schenkung-2026.json`](../beispiel/schenkung-2026.json), mit GmbH-Anteil: [`beispiel/schenkung-firmenanteil-2026.json`](../beispiel/schenkung-firmenanteil-2026.json).

```sh
pnpm steuern schenkung <datei>               # Steuer, Freibetrag, Frist für die Anzeige
pnpm steuern schenkung <datei> --json        # zur Weiterverarbeitung
pnpm steuern schenkung <datei> --schreiben   # Vorlage für die Anzeige an das Finanzamt
```

Auch eine geplante Schenkung lässt sich so durchrechnen: `am` darf dann in der Zukunft liegen.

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
| `am` | Tag, an dem die Schenkung ausgeführt war, bei Geld meist der Eingang auf dem Konto. Im Erbfall der Todestag |
| `bekanntSeit` | Tag, an dem `an` davon erfahren hat. Im Erbfall Pflicht. Bei einer Schenkung nur nötig, wenn das später war als `am`. Dann haben Schenker und Beschenkter verschiedene Fristen für die Anzeige |
| `verhaeltnis` | Was `an` für `von` ist, siehe unten |
| `urkunde` | Bei einer Schenkung `"deutscher-notar"`, wenn ein deutscher Notar sie beurkundet hat. Im Erbfall `"testament-eroeffnet"`, wenn ein deutsches Gericht, ein deutscher Notar oder ein deutscher Konsul ein Testament oder einen Erbvertrag eröffnet hat und `an` daraus erbt. Ein Notar, der nur den Erbschein beantragt hat, zählt nicht. `"ausland"` bei Notar oder Gericht im Ausland, sonst `"keine"` |
| `auslandsvermoegen` | `true`, wenn etwas davon im Ausland liegt, z. B. ein Konto |
| `positionen` | Liste mit `was` und `betrag`: der Wert am Tag `am`. `[]` nur, wenn es allein um einen Firmenanteil geht |
| `firmenanteil` | nur bei einem Anteil an einer GmbH oder UG, siehe [unten](#firmenanteil) |
| `abzuege` | Liste mit `was` und `betrag`, sonst `[]`. Bei einer Schenkung Gegenleistungen und Kosten für Notar oder Register, die du trägst. Im Erbfall Schulden, Vermächtnisse und geltend gemachte Pflichtteile. Mit `firmenanteil` braucht jeder Eintrag auch `art`, siehe [unten](#art-bei-abzuege) |
| `fruehere` | frühere Schenkungen derselben Person, sonst `[]` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

Mögliche Werte für `verhaeltnis`: `ehepartner`, `kind` (auch Stief- und Adoptivkind), `enkel` (auch Stief- und Adoptivkind eines Kindes oder Stiefkindes), `enkel-elternteil-verstorben`, `urenkel`, `eltern-grosseltern`, `geschwister`, `nichte-neffe` (Kind, Stief- oder Adoptivkind von Bruder oder Schwester), `stiefelternteil`, `schwiegerkind` (auch Ehepartner eines Stiefkindes), `schwiegereltern`, `frueherer-ehepartner`, `sonstige`. Großnichte, Großneffe, Cousin und Partner ohne Trauschein sind `sonstige`.

Offen: Lebt das Kind nicht mehr und geht es um sein Stiefkind, ist uns keine amtliche Aussage bekannt, ob der Freibetrag 200.000 € oder 400.000 € beträgt. Kläre das mit einer Steuerberatung.

## Nur im Erbfall

| Feld | Bedeutung |
| --- | --- |
| `erbfallkosten` | `nachgewiesen`: Beerdigung, Grab und Abwicklung laut Belegen. `pauschale`: dein Anteil an den 15.000 €, die es ohne Belege einmal je Erbfall gibt. Das Programm nimmt den höheren Betrag |
| `geburtstag` | nur bei `kind`: Geburtstag des Kindes, für den Freibetrag bis 27 Jahre |
| `versorgungsbezuege` | bei `kind` und `ehepartner`: `true`, wenn es wegen des Todes irgendeine Versorgung gibt: Witwen-, Witwer- oder Waisenrente, auch für das Sterbevierteljahr, Beamtenversorgung, Rente aus einem Versorgungswerk, Betriebsrente für Hinterbliebene oder eine einmalige Zahlung wie Sterbegeld. Das bricht ab, weil ihr Wert einen Freibetrag kürzt. Nur bei einem Kind ab 27 rechnet das Programm weiter, denn dort gibt es diesen Freibetrag nicht |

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
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) unter „Firmenanteil“ |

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

### `art` bei `abzuege`

Der Firmenanteil ist zum Teil steuerfrei. Deshalb zählen Schulden nur gekürzt (§ 10 Abs. 6a ErbStG), und das Programm muss wissen, wozu ein Abzug gehört:

| Wert | Bedeutung |
| --- | --- |
| `kosten` | nur bei einer Schenkung: Notar, Handelsregister und Hilfe bei der Steuererklärung. Nie gekürzt (R E 7.4 Abs. 4). Beratung vor der Schenkung zählt nicht |
| `allgemein` | nur im Erbfall: gehört zu keinem einzelnen Gegenstand, z. B. letzte Rechnungen, Steuerschulden, Vermächtnis in Geld oder Pflichtteil. Das Programm kürzt |
| `position` | gehört zu etwas unter `positionen`, z. B. der Kredit für ein Auto |

Schulden, die zum Firmenanteil selbst gehören, gehen nicht.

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

## `fruehere`

Alles, was dieselbe Person derselben Person in den letzten zehn Jahren geschenkt hat. Nicht dazu gehören steuerfreie Zuwendungen: übliche Gelegenheitsgeschenke, z. B. zum Geburtstag, und Geld für angemessenen Unterhalt oder Ausbildung (§ 13 Abs. 1 Nr. 12 und 14 ErbStG). Ist unklar, ob ein Geschenk noch üblich war, kläre das vorher.

| Feld | Bedeutung |
| --- | --- |
| `am` | Tag der früheren Schenkung |
| `wert` | Wert damals, vor dem persönlichen Freibetrag |
| `steuer` | Steuer, die dafür zu zahlen war, sonst `"0,00"` |
| `gleichesVerhaeltnis` | `false`, wenn das Verhältnis damals ein anderes war, z. B. noch nicht verheiratet |
| `davorNochMehr` | `true`, wenn es in den zehn Jahren vor dieser Schenkung weitere gab, die hier nicht stehen |
| `freibetragVerbraucht` | Freibetrag, der für diese Schenkung noch übrig war und verbraucht wurde, laut damaligem Bescheid oder Steuerberatung. War nichts mehr übrig: `"0,00"`. Pflicht bei `gleichesVerhaeltnis: false` oder `davorNochMehr: true`, und auch, wenn eine Schenkung in der Liste steht, die heute nicht mehr mitzählt, aber in den zehn Jahren vor dieser lag |
