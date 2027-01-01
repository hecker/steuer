---
titel: "Freibetrag bei Schenkung und Erbschaft: Tabelle und die zehn Jahre"
suchtitel: "Schenkungsteuer: Freibetrag, Tabelle und 10 Jahre"
beschreibung: "Freibeträge und Steuersätze für Kinder, Enkel, Ehepartner, Geschwister und Freunde, dazu die Zehn-Jahres-Frist mit Rechenbeispiel. Stand 1. Januar 2027."
kurz: "Steuerfrei bleiben beim Ehepartner 500.000 Euro, bei einem Kind 400.000 Euro, bei einem Enkel 200.000 Euro und bei Geschwistern, Nichten, Neffen und Freunden 20.000 Euro. Der Freibetrag gilt je Schenker und je Beschenktem. Alles, was dieselbe Person dir in zehn Jahren schenkt oder vererbt, zählt zusammen. Danach ist er wieder voll da."
reihe: 32
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
lage: [familie-erbe]
stichworte: [schenkung, erbschaft, freibetrag]
quellen:
  - text: "§ 13 ErbStG: übliche Geschenke"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__13.html
  - text: "§ 14 ErbStG: Erwerbe aus zehn Jahren"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__14.html
  - text: "§ 15 ErbStG: Steuerklassen"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__15.html
  - text: "§ 16 ErbStG: Freibeträge"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__16.html
  - text: "§ 17 ErbStG: zusätzlicher Freibetrag im Erbfall"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__17.html
  - text: "§ 19 ErbStG: Steuersätze"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__19.html
  - text: "Erbschaftsteuer-Handbuch zu § 7 ErbStG: Weitergabe an Dritte"
    url: https://erbsth.bundesfinanzministerium.de/erbsth/2020/A-ErbStG-ErbStDV-BewG/ErbStG/I-Steuerpflicht/Paragraf-7/inhalt.html
  - text: "§ 30 ErbStG: Anzeige"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__30.html
  - text: "§ 31 ErbStG: Steuererklärung nur auf Aufforderung"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__31.html
---

## Die Freibeträge

| Du bekommst etwas als | Freibetrag | Klasse |
| --- | --- | --- |
| Ehe- oder Lebens&shy;partner | 500.000&nbsp;€ | I |
| Kind, Stief- oder Adoptiv&shy;kind | 400.000&nbsp;€ | I |
| Enkel, wenn der Elternteil tot ist | 400.000&nbsp;€ | I |
| Enkel sonst | 200.000&nbsp;€ | I |
| Urenkel | 100.000&nbsp;€ | I |
| Eltern, Großeltern im Erbfall | 100.000&nbsp;€ | I |
| Eltern, Großeltern bei einer Schenkung | 20.000&nbsp;€ | II |
| Geschwister, Nichte, Neffe, Schwieger&shy;kind | 20.000&nbsp;€ | II |
| Schwieger&shy;eltern, Stief&shy;eltern, geschiedener Ehepartner | 20.000&nbsp;€ | II |
| Alle anderen, auch Partner ohne Trauschein | 20.000&nbsp;€ | III |

Ein Kind kann also von Mutter und Vater je 400.000 Euro bekommen. Bekommt es Geld von den Großeltern, gilt dafür ein eigener Freibetrag.

**Im [Erbfall](/ratgeber/erbfall-finanzamt-fristen)** kommt für Ehepartner bis zu 256.000 Euro dazu, für Kinder bis 27 je nach Alter 10.300 bis 52.000 Euro. Renten für Hinterbliebene kürzen diesen Betrag.

## Die Steuersätze

Der Satz gilt für den ganzen Betrag nach Abzug des Freibetrags. Liegst du knapp über einer Grenze, mildert das Gesetz den Sprung.

| Zu versteuern bis | I | II | III |
| --- | --- | --- | --- |
| 75.000&nbsp;€ | 7 % | 15 % | 30 % |
| 300.000&nbsp;€ | 11 % | 20 % | 30 % |
| 600.000&nbsp;€ | 15 % | 25 % | 30 % |
| 6 Mio.&nbsp;€ | 19 % | 30 % | 30 % |
| 13 Mio.&nbsp;€ | 23 % | 35 % | 50 % |
| 26 Mio.&nbsp;€ | 27 % | 40 % | 50 % |
| darüber | 30 % | 43 % | 50 % |

## Beispiel mit erfundenen Zahlen

Eine Mutter schenkt ihrer Tochter am 15. Juni 2019 300.000 Euro und am 1. März 2027 noch einmal 200.000 Euro.

| Posten | Betrag |
| --- | --- |
| Schenkung 2019 | 300.000&nbsp;€ |
| Schenkung 2027 | 200.000&nbsp;€ |
| Freibetrag, nur einmal | −400.000&nbsp;€ |
| Zu versteuern | 100.000&nbsp;€ |
| **Steuer, 11 %** | **11.000&nbsp;€** |

2019 fiel keine Steuer an, deshalb gibt es nichts anzurechnen. Die erste Schenkung zählt ab dem 15. Juni 2029 nicht mehr mit. Käme die zweite erst dann, bliebe sie steuerfrei.

Jede Schenkung hat ihre eigene Frist. Die 200.000 Euro von 2027 zählen noch bis zum März 2037 mit.

**Mit deinen Zahlen rechnen:** `pnpm steuern schenkung beispiel/schenkung-2026.json` zeigt einen Fall mit Tante und Nichte. In deiner eigenen Datei trägst du alte Geschenke unter `fruehere` ein. So ist die [Datei aufgebaut](https://github.com/hecker/steuern/blob/main/docs/schenkungsdatei.md). Was das Programm nicht kann, steht in [Was geht nicht](https://github.com/hecker/steuern/blob/main/docs/was-geht-nicht.md).

## Muss das Finanzamt davon wissen?

Ja, auch unter dem Freibetrag. Ihr habt beide **drei Monate** Zeit, ein formloser Brief reicht. Hat ein deutscher Notar die Schenkung beurkundet, entfällt das. Übliche Geschenke zum Geburtstag oder zur Hochzeit sind steuerfrei.

Eine Steuererklärung gibst du erst ab, wenn das Finanzamt dich dazu auffordert.

## Häufige Fehler

- **Nur die neue Schenkung ansehen.** Auch was du erbst, zählt mit den Geschenken derselben Person zusammen.
- **Geschenk der Eltern als eines sehen.** Mutter und Vater sind zwei Schenker. Es kommt darauf an, wem das Geld gehörte.
- **Über das Kind an den Enkel.** Steht von Anfang an fest, dass das Kind alles weitergibt, kann das Finanzamt es als Geschenk der Großeltern an den Enkel werten.
- **Ohne Trauschein mit 500.000 Euro rechnen.** Es sind 20.000 Euro, und die Steuer beginnt bei 30 %.
- **Den Tag falsch zählen.** Bei Geld zählt meist, wann es auf dem Konto ankommt.

## Wann du Hilfe holen solltest

Bei [Immobilien](/ratgeber/haus-ueberschreiben-niessbrauch), [Firmenanteilen](/ratgeber/gmbh-anteile-verschenken-vererben), Vermögen im Ausland und wenn eine frühere Schenkung nie angezeigt wurde. Im letzten Fall geh zuerst zu einer Kanzlei, bevor du dem Finanzamt schreibst.
