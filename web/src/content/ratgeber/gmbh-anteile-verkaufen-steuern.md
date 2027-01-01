---
titel: "GmbH-Anteile verkaufen: Steuern privat und mit Holding"
suchtitel: "GmbH-Anteile verkaufen: Steuern privat oder Holding"
beschreibung: "Wie viel Steuern kostet der Verkauf von GmbH-Anteilen? Beispiel mit 500.000 Euro Kaufpreis, privat und über eine Holding, mit Sperrfrist. Stand 2027."
kurz: "Verkaufst du privat und hattest in den letzten fünf Jahren mindestens 1 %, sind 60 % des Gewinns mit deinem normalen Steuersatz zu versteuern. Verkauft eine Holding, sind meist nur 5 % des Gewinns steuerpflichtig, das Geld liegt dann aber in der Holding. Holst du es dort heraus, kommt deine eigene Steuer dazu."
reihe: 25
lage: [gmbh-holding]
stichworte: [beteiligung, holding, gesellschafter]
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
quellen:
  - text: "§ 17 EStG: Verkauf ab 1 % Beteiligung, Freibetrag"
    url: https://www.gesetze-im-internet.de/estg/__17.html
  - text: "§ 3 Nr. 40 EStG: 40 % steuerfrei"
    url: https://www.gesetze-im-internet.de/estg/__3.html
  - text: "§ 3c EStG: Kosten zählen zu 60 %"
    url: https://www.gesetze-im-internet.de/estg/__3c.html
  - text: "§ 34 EStG: Kein ermäßigter Steuersatz"
    url: https://www.gesetze-im-internet.de/estg/__34.html
  - text: "§ 32a EStG: Steuertarif"
    url: https://www.gesetze-im-internet.de/estg/__32a.html
  - text: "§ 8b KStG: Verkauf durch eine Holding"
    url: https://www.gesetze-im-internet.de/kstg_1977/__8b.html
  - text: "§ 7 GewStG: Gewerbesteuer der Holding"
    url: https://www.gesetze-im-internet.de/gewstg/__7.html
  - text: "§ 22 UmwStG: Sperrfrist nach dem Einbringen"
    url: https://www.gesetze-im-internet.de/umwstg_2006/__22.html
  - text: "Einkommensteuer-Handbuch 2025, R 17 und H 17"
    url: https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/b-Gewerbebetrieb-15-17/Paragraf-17/inhalt.html
  - text: "§ 149 AO: Abgabefrist"
    url: https://www.gesetze-im-internet.de/ao_1977/__149.html
---

## Ein Verkauf, zwei Rechnungen

Erfunden: Alle Anteile der Birkenblatt Software GmbH gehen am 30. September 2026 für 500.000 Euro an einen Käufer. Beratung und Notar kosten 10.000 Euro, die Anteile haben bei der Gründung 25.000 Euro gekostet. Der Gewinn ist 465.000 Euro.

| | privat | Holding, von Anfang an |
| --- | --- | --- |
| steuer&shy;pflichtig | 60&nbsp;%: 279.000&nbsp;€ | 5&nbsp;%: 23.250&nbsp;€ |
| Steuer | 127.177,78&nbsp;€ | 7.007,98&nbsp;€ |
| **es bleiben** | **362.822,22&nbsp;€ bei dir** | **482.992,02&nbsp;€ in der Holding** |

Privat ist mit 80.000 Euro übrigem Einkommen gerechnet, die Holding mit Hebesatz 410&nbsp;%. Kirchensteuer fehlt.

**Die beiden Zahlen sind nicht direkt vergleichbar.** Schüttet die Holding den ganzen Gewinn aus, kommen davon 337.196,62 Euro bei dir an. Die 25.000 Euro Einsatz liegen dann noch in der Holding. Der Vorteil der Holding ist also vor allem, dass mehr Geld für [neue Anlagen](/ratgeber/aktien-privat-oder-holding) bleibt, solange du es nicht privat brauchst.

**Selbst nachrechnen:** `pnpm steuern firmenverkauf beispiel/firmenverkauf-2026.json` zeigt die private Seite. `pnpm steuern firmenverkauf beispiel/firmenverkauf-holding-2027.json --anlage beispiel/anteilstausch-2026.json` zeigt eine Holding, mit anderen Zahlen und einer verletzten Sperrfrist. So ist die [Datei aufgebaut](https://github.com/hecker/steuern/blob/main/docs/verkaufsdatei.md). Verluste, Raten und Preise, die vom späteren Erfolg abhängen, rechnet das Programm nicht.

## Was privat gilt

- **Ab 1&nbsp;%:** Es reicht, wenn du irgendwann in den letzten fünf Jahren mindestens 1&nbsp;% hattest. Lagst du immer darunter, gilt die Steuer auf Kapitalerträge.
- **Freibetrag:** Bei 100&nbsp;% der Anteile höchstens 9.060 Euro. Er schrumpft ab 36.100 Euro Gewinn und ist bei größeren Verkäufen weg. Für kleinere Anteile gilt er nur anteilig.
- **Kein ermäßigter Steuersatz:** Die „Fünftelregelung“ gibt es für diesen Gewinn nicht.
- **Welches Jahr?** Es zählt der Tag, an dem die Anteile übergehen. Wann das Geld kommt, ist meistens egal.
- **Erklärung:** Für einen Verkauf 2026 bis zum 2. August 2027, ohne Steuerberatung.

Ganz steuerfrei ist ein Verkauf mit Gewinn privat also selten.

## Noch schnell eine Holding gründen?

Das hilft kurz vor dem Verkauf in der Regel nicht.

- **Anteile an die Holding verkaufen** ist selbst ein Verkauf. Du versteuerst den Gewinn sofort.
- **Anteile steuerfrei einbringen** geht unter Bedingungen, startet aber eine Sperrfrist von sieben Jahren. Verkauft die Holding vorher, versteuerst du den damaligen Wertzuwachs rückwirkend. Je volles Jahr fällt ein Siebtel weg.

Im zweiten Beispiel des Programms verkauft eine Holding elf Monate nach dem Einbringen. Sie zahlt 13.461,21 Euro. Zusätzlich muss der Gründer rückwirkend 700.000 Euro Gewinn versteuern, zu 60&nbsp;%. Mehr dazu steht in [Anteile in die Holding einbringen](/ratgeber/gmbh-anteile-in-holding-einbringen).

## Anteile für 1 Euro abgeben

Auch das ist ein Verkauf. Sind die Anteile mehr wert, klär die Folgen vorher, vor allem unter Angehörigen. Ist die GmbH wirklich nichts mehr wert, entsteht ab 1&nbsp;% ein Verlust, der privat zu 60&nbsp;% zählen kann.

## Häufige Fehler

- **Mit dem Kaufpreis statt dem Gewinn rechnen.** Anschaffung und Verkaufskosten gehen ab.
- **Das Geld ganz ausgeben.** Die Steuer wird oft erst im Jahr danach fällig. Leg sie [zurück](/ratgeber/steuervorauszahlungen-senken-ruecklage).
- **Alte Verluste der GmbH mitverkaufen wollen.** Wechselt mehr als die Hälfte, [fallen sie meist weg](/ratgeber/verlustvortrag-gmbh-gesellschafterwechsel).

## Wann du Hilfe holen solltest

Vor der Unterschrift, bei jedem größeren Betrag. Immer bei Raten, Earn-out, Rückbeteiligung, [geschenkten oder geerbten Anteilen](/ratgeber/gmbh-anteile-verschenken-vererben), [Wegzug ins Ausland](/ratgeber/wegzugsteuer-gmbh-anteile) und laufender Sperrfrist.
