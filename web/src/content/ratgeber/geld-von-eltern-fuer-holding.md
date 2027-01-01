---
titel: "Geld der Eltern für die eigene Holding: Darlehen oder Schenkung?"
suchtitel: "Geld der Eltern für die GmbH: Darlehen oder Schenkung?"
beschreibung: "Vier Wege, wie Geld der Eltern in deine Holding kommt: Zinsen, Steuern, Schenkungsteuer und Anzeige im Vergleich, mit erfundenem Beispiel."
kurz: "Beim Darlehen bekommen die Eltern ihr Geld zurück und versteuern die Zinsen, die Holding zieht die Zinsen ab. Bei einer Schenkung bleibt das Geld bei dir, und dein Freibetrag von 400.000 Euro je Elternteil in zehn Jahren wird kleiner. Zahlen die Eltern direkt an die Holding, sollte vorher schriftlich feststehen, warum."
reihe: 42
veroeffentlicht: "2027-01-02"
geaendert: "2027-01-02"
geprueft: "2027-01-02"
lage: [gmbh-holding, familie-erbe]
stichworte: [holding, darlehen, schenkung, freibetrag]
quellen:
  - text: "§ 7 ErbStG: Schenkung, auch über höhere Werte von Anteilen"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__7.html
  - text: "§ 14 ErbStG: zehn Jahre zusammenzählen"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__14.html
  - text: "§ 16 ErbStG: Freibeträge"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__16.html
  - text: "§ 30 ErbStG: Anzeige in drei Monaten"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__30.html
  - text: "§ 15 BewG: Zinsvorteil mit 5,5 %"
    url: https://www.gesetze-im-internet.de/bewg/__15.html
  - text: "BFH, Urteil vom 31.07.2024, II R 20/22: zu niedrige Zinsen als Schenkung"
    url: https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202410203/
  - text: "Erbschaftsteuer-Handbuch 2020, R E 7.5: Geld an eine Kapitalgesellschaft"
    url: https://erbsth.bundesfinanzministerium.de/erbsth/2020/A-ErbStG-ErbStDV-BewG/ErbStG/I-Steuerpflicht/Paragraf-7/inhalt.html
  - text: "§ 32d EStG: Steuersatz auf Zinsen"
    url: https://www.gesetze-im-internet.de/estg/__32d.html
  - text: "§ 8 KStG: Einlagen und verdeckte Gewinnausschüttung"
    url: https://www.gesetze-im-internet.de/kstg_1977/__8.html
  - text: "§ 528 BGB: Rückforderung, wenn die Eltern verarmen"
    url: https://www.gesetze-im-internet.de/bgb/__528.html
  - text: "§ 2325 BGB: Pflichtteil und Schenkungen"
    url: https://www.gesetze-im-internet.de/bgb/__2325.html
---

## Beispiel mit erfundenen Zahlen

Mika gehört eine Holding allein. Mutter Hedwig gibt 60.000 Euro, Vater Ansgar 40.000 Euro. Die Darlehen laufen vom 1. April 2027 bis zum 1. April 2032 mit 4&nbsp;% Zinsen. Leiht Mika das Geld weiter, zahlt die Holding 4,5&nbsp;%. Vom Vater hat Mika in den letzten Jahren schon viel bekommen, deshalb sind von seinem Freibetrag nur noch 10.000 Euro übrig.

| In Euro | Darlehen an die Holding | Darlehen an Mika | Schenkung an Mika |
| --- | --- | --- | --- |
| Zinsen an die Eltern | 20.000,00 | 20.000,00 | 0,00 |
| Steuer der Eltern | 5.565,00 | 5.565,00 | 0,00 |
| Steuer von Mika auf Zinsen | 0,00 | 1.000,00 | 0,00 |
| Schenkung&shy;steuer | 0,00 | 0,00 | 2.100,00 |
| Steuer, die die Holding spart | 5.560,25 | 6.279,17 | 0,00 |
| **Alle zusammen, mehr oder weniger** | **−4,75** | **−285,83** | **−2.100,00** |

Die letzte Zeile zeigt nur Steuern, denn Zinsen wandern innerhalb der Familie. Nach fünf Jahren haben die Eltern bei den Darlehen ihre 100.000 Euro zurück. Bei der Schenkung bleibt das Geld in der Holding. Zahlen die Eltern direkt an die Holding, kommen hier dieselben Zahlen heraus wie bei der Schenkung an Mika.

Hätte Mika beim Vater noch genug Freibetrag, fiele keine Schenkungsteuer an. Mit anderen Steuersätzen, Zinsen oder Gewinnen der Holding sehen auch die Darlehen anders aus.

**Mit deinen Zahlen rechnen:** Das Beispiel kommt aus `pnpm steuern finanzierungsvergleich beispiel/finanzierungsvergleich-2027.json`. Der Befehl zeigt zu jedem Weg Bedingungen, Risiken und was offen ist. So ist die [Datei aufgebaut](https://github.com/hecker/steuer/blob/main/docs/finanzierungsvergleichsdatei.md). Was das Programm nicht kann, steht in [Was geht nicht](https://github.com/hecker/steuer/blob/main/docs/was-geht-nicht.md). Mit einer KI im Terminal hilft die [Anleitung zum Geld der Eltern](https://github.com/hecker/steuer/blob/main/.agents/skills/geld-von-eltern/SKILL.md).

## Darlehen: was stimmen muss

- **Vertrag vorher und schriftlich,** mit Zins, Laufzeit, Rückzahlung und Sicherheit wie unter Fremden. Danach halten sich alle daran. Was hineingehört, steht im [Ratgeber zum Darlehen in der Familie](/ratgeber/darlehen-in-der-familie).
- **Zins nicht zu niedrig:** Liegt er unter dem üblichen Zins, kann der Vorteil eine Schenkung sein. Lässt sich kein üblicher Zins belegen, rechnet das Finanzamt mit 5,5&nbsp;%. Im Beispiel bleibt der Vorteil im Freibetrag, die Anzeige ist trotzdem fällig.
- **Steuer der Eltern:** 25&nbsp;% plus Soli gelten, wenn die Eltern weder dir noch der Holding nahestehen. Sonst gilt ihr persönlicher Steuersatz. Verwandtschaft allein reicht dafür nicht, es kommt darauf an, ob einer den anderen beherrscht. Im Beispiel ist das beim Vater offen, gerechnet ist die höhere Steuer. Die Holding behält keine Steuer ein, die Eltern tragen die Zinsen in ihre Steuererklärung ein.
- **Umweg über dich:** Zahlt die Holding nicht, schuldest du den Eltern das Geld trotzdem.

## Schenkung: was stimmen muss

- **Erst zu dir, dann in die Holding.** Du bekommst das Geld, entscheidest frei darüber und legst es als Einlage ein. Die Holding versteuert die Einlage nicht. Sie gehört in die Erklärung zum Einlagekonto.
- **Direkt an die Holding:** Beschenkt bist in der Regel du, soweit deine Anteile mehr wert werden. Dein [Freibetrag](/ratgeber/freibetrag-schenkung-erbschaft) gilt dann. Wollen die Eltern die Holding selbst bereichern, gilt nur ein kleiner Freibetrag. Im Beispiel wären es dann 18.000 statt 2.100 Euro Steuer.
- **Anzeige:** Du und deine Eltern melden die Schenkung innerhalb von drei Monaten dem Finanzamt, auch wenn keine Steuer anfällt. Im Beispiel ist es der 1. Juli 2027.

## Was später passieren kann

| | Darlehen | Schenkung |
| --- | --- | --- |
| Ein Elternteil stirbt | offener Betrag gehört zum Nachlass | zählt zehn Jahre bei der Erbschaft&shy;steuer mit |
| Die Holding wird insolvent | das Geld der Eltern kann weg sein | es gibt keine Forderung |
| Die Eltern verarmen | sie haben eine Forderung | Rück&shy;forderung bis zehn Jahre möglich, auch über das Sozialamt |
| Geschwister | Forderung wird mit&shy;vererbt | können über den Pflichtteil Geld verlangen |

## Häufige Fehler

- **Erst überweisen, dann überlegen.** Ohne Vertrag ist später schwer zu belegen, was gemeint war.
- **Ein Darlehen ohne Zinsen für kostenlos halten.** Der Vorteil kann eine Schenkung sein.
- **Geld in der Holding als eigenes ansehen.** Holst du es privat heraus, kann Steuer anfallen. Die Wege dafür stehen im [Ratgeber zum Geld aus der GmbH](/ratgeber/geld-aus-gmbh-entnehmen).

## Wann du Hilfe holen solltest

Bei Geld direkt an die Holding, mehreren Gesellschaftern, früheren Schenkungen, Geschwistern mit eigenen Ansprüchen oder wenn die Eltern das Geld im Alter brauchen könnten.
