---
titel: "Aktien privat oder in der Holding kaufen?"
suchtitel: "Aktien privat oder in der Holding? Mit Rechnung"
beschreibung: "Aktien in der Holding: Kursgewinne sind zu 95 % steuerfrei, Dividenden meist nicht. Was am Ende privat ankommt, durchgerechnet über zehn Jahre."
kurz: "In einer Holding sind Gewinne aus dem Verkauf von Aktien zu 95 % steuerfrei, privat kosten sie 25 % plus Soli. Willst du das Geld am Ende privat haben, kommt die Steuer auf die Ausschüttung und der Aufwand für die Holding dazu. In unserem Beispiel über zehn Jahre bleibt deshalb auf dem privaten Weg mehr übrig."
reihe: 21
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-02"
geprueft: "2027-01-01"
lage: [geldanlage, gmbh-holding]
stichworte: [geldanlage, holding, ausschuettung]
quellen:
  - text: "§ 8b KStG: Gewinne und Dividenden in der GmbH"
    url: https://www.gesetze-im-internet.de/kstg_1977/__8b.html
  - text: "§ 23 KStG: Steuersatz bis 2032"
    url: https://www.gesetze-im-internet.de/kstg_1977/__23.html
  - text: "§ 8 GewStG: Hinzurechnung von Dividenden"
    url: https://www.gesetze-im-internet.de/gewstg/__8.html
  - text: "§ 9 GewStG: Grenze von 15 %"
    url: https://www.gesetze-im-internet.de/gewstg/__9.html
  - text: "§ 20 EStG: Aktien privat, Verluste, Sparer-Pauschbetrag"
    url: https://www.gesetze-im-internet.de/estg/__20.html
  - text: "§ 32d EStG: 25 % auf Kapitalerträge"
    url: https://www.gesetze-im-internet.de/estg/__32d.html
  - text: "§ 17 EStG: Beteiligung ab 1 %"
    url: https://www.gesetze-im-internet.de/estg/__17.html
  - text: "§ 4 SolzG: Solidaritätszuschlag"
    url: https://www.gesetze-im-internet.de/solzg_1995/__4.html
  - text: "§ 27 KStG: Rückzahlung von Einlagen"
    url: https://www.gesetze-im-internet.de/kstg_1977/__27.html
---

## Beispiel mit erfundenen Zahlen

Mara hat privat 200.000 Euro und legt sie von 2027 bis 2036 in Aktien an. Angenommen sind jedes Jahr 2&nbsp;% Dividende und 5&nbsp;% Kursgewinn. Die Holding kostet 1.500 Euro zum Start und 2.000 Euro im Jahr, der Hebesatz ist 410&nbsp;%. Ende 2036 verkauft Mara alles.

| In Euro | Privat | Holding |
| --- | --- | --- |
| Steuern bis zum Verkauf | 47.387,71 | 9.819,77 |
| Kosten der Holding | 0,00 | 21.500,00 |
| Geld nach dem Verkauf | 342.281,48 | 350.357,31 |
| Steuer auf die Aus&shy;schüttung | 0,00 | 39.392,99 |
| **Am Ende privat** | **342.281,48** | **310.964,32** |

Nach dem Verkauf liegt in diesem Beispiel in der Holding etwas mehr. Holt Mara alles heraus, hat sie privat 31.317,16 Euro weniger.

So sieht es mit anderen Annahmen aus, sonst ist alles gleich. Bei +2&nbsp;% und −3&nbsp;% liegt auch in der Holding nach dem Verkauf weniger als privat.

| Annahme | Am Ende privat: privater Weg | über die Holding |
| --- | --- | --- |
| Kurs +2&nbsp;% im Jahr | 272.031,65&nbsp;€ | 245.576,89&nbsp;€ |
| Kurs −3&nbsp;% im Jahr | 173.930,05&nbsp;€ | 156.463,87&nbsp;€ |
| 2&nbsp;Mio.&nbsp;€ statt 200.000&nbsp;€ | 3.392.505,08&nbsp;€ | 3.255.382,75&nbsp;€ |

Echte Kurse schwanken, und Gesetze ändern sich in zehn Jahren. Die Rechnung zeigt nur, was aus diesen Annahmen folgt.

**Mit deinen Zahlen rechnen:** Das Beispiel kommt aus `pnpm steuern aktienvergleich beispiel/aktienvergleich-2027.json`. Betrag, Jahre, Dividende, Kurs und Kosten änderst du in der Datei. So ist die [Datei aufgebaut](https://github.com/hecker/steuer/blob/main/docs/aktienvergleichsdatei.md). Was das Programm nicht kann, steht in [Was geht nicht](https://github.com/hecker/steuer/blob/main/docs/was-geht-nicht.md). Mit einer KI im Terminal hilft die [Anleitung zur Geldanlage](https://github.com/hecker/steuer/blob/main/.agents/skills/geldanlage/SKILL.md).

## Welche Steuer wo anfällt

Gerechnet für Aktien, von denen du nur einen kleinen Teil der Firma hältst, unter 1&nbsp;%:

| | Privat | Holding |
| --- | --- | --- |
| Gewinn beim Verkauf | 25&nbsp;% plus Soli | zu 95&nbsp;% steuerfrei |
| Dividende | 25&nbsp;% plus Soli | voll steuer&shy;pflichtig |
| Verlust beim Verkauf | nur gegen Gewinne mit Aktien | zählt nicht |
| Frei im Jahr | 1.000&nbsp;€ | nichts |

Auf den steuerpflichtigen Teil zahlt die Holding Körperschaftsteuer, Soli und Gewerbesteuer. Die Körperschaftsteuer beträgt 2027 noch 15&nbsp;%. Ab 2028 sinkt sie jedes Jahr um einen Prozentpunkt auf 10&nbsp;% ab 2032.

Dividenden werden in der Holding erst ab 10&nbsp;% Anteil bei der Körperschaftsteuer zu 95&nbsp;% frei, bei der Gewerbesteuer ab 15&nbsp;%. Mit Aktien von der Börse erreicht das kaum jemand. Für deine eigene GmbH steht das im [Ratgeber zur Ausschüttung an die Holding](/ratgeber/ausschuettung-an-holding).

## Worauf es ankommt

- **Wo liegt das Geld heute?** Das Beispiel beginnt mit privatem Geld. Liegt es schon in der Holding, kostet der private Weg zuerst die [Steuer auf die Ausschüttung](/ratgeber/gewinn-aus-gmbh-ausschuetten). Auch das rechnet der Befehl: Mit `"herkunft": "holding"` in der Datei zeigt er, was privat bleibt, was in der Holding bleibt und was herauskommt, wenn du ausschüttest und wieder einlegst.
- **Brauchst du es privat?** Die zweite Steuer fällt erst an, wenn die Holding ausschüttet. Eingezahltes Geld kann steuerfrei zurückkommen, wenn das Finanzamt es als Einlage festgestellt hat.
- **Kosten:** Eine Holding braucht jedes Jahr Buchhaltung, Abschluss und Steuererklärungen, auch in schlechten Jahren. Was dazugehört, steht im [Ratgeber zum Jahresabschluss der Holding](/ratgeber/holding-jahresabschluss-selber-machen).

## Häufige Fehler

- **Nur auf die 95&nbsp;% schauen.** Sie gelten für den Gewinn in der Holding. Der Weg zu dir kostet noch einmal Steuer.
- **Fonds und ETFs genauso behandeln.** Für sie gelten [eigene Regeln](/ratgeber/aktien-etf-bitcoin-in-gmbh). Das Beispiel oben passt nur für einzelne deutsche Aktien. Für einen Aktien-ETF gibt es ein eigenes: `pnpm steuern aktienvergleich beispiel/aktienvergleich-etf-2027.json`.
- **Mit Verlusten planen.** Verkauft die Holding Aktien mit Verlust, senkt das ihre Steuer nicht.

## Wann du Hilfe holen solltest

Bevor du eine Holding nur für Aktien gründest, bei einem Anteil ab 1&nbsp;%, bei ausländischen Aktien, einem Kredit, geplantem Umzug ins Ausland oder wenn du mit der Holding häufig handelst.
