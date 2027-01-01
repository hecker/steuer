---
titel: "Darlehen in der Familie: Zinsen, Vertrag und Schenkung"
suchtitel: "Darlehen in der Familie: Zinsen, Vertrag, Steuer"
beschreibung: "Geld an Kinder oder Geschwister leihen: Wann ein zinsloses Darlehen als Schenkung zählt, was in den Vertrag gehört und wer die Zinsen versteuert."
kurz: "Du darfst Geld in der Familie mit wenig oder ganz ohne Zinsen verleihen. Der Zinsvorteil kann aber als Schenkung zählen, und dann ist er innerhalb von drei Monaten beim Finanzamt anzuzeigen. Steuer fällt erst an, wenn der Freibetrag überschritten ist, bei Kindern 400.000 Euro, bei Geschwistern 20.000 Euro in zehn Jahren."
reihe: 22
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
lage: [familie-erbe]
stichworte: [schenkung, darlehen]
quellen:
  - text: "Bundesfinanzhof, II R 20/22: zu niedrig verzinstes Darlehen unter Geschwistern"
    url: https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202410203/
  - text: "§ 15 BewG: 5,5 %, wenn kein anderer Wert feststeht"
    url: https://www.gesetze-im-internet.de/bewg/__15.html
  - text: "§ 13 BewG und Anlage 9a: Wert über mehrere Jahre"
    url: https://www.gesetze-im-internet.de/bewg/__13.html
  - text: "Anlage 9a BewG: Faktoren je Laufzeit"
    url: https://www.gesetze-im-internet.de/bewg/anlage_9a.html
  - text: "§ 7 ErbStG: Was als Schenkung zählt"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__7.html
  - text: "§ 14 ErbStG: Schenkungen aus zehn Jahren zählen zusammen"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__14.html
  - text: "§ 15 ErbStG: Steuerklassen"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__15.html
  - text: "§ 16 ErbStG: Freibeträge"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__16.html
  - text: "§ 19 ErbStG: Steuersätze"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__19.html
  - text: "§ 30 ErbStG: Anzeige in drei Monaten"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__30.html
  - text: "§ 32d EStG: Steuer auf private Zinsen"
    url: https://www.gesetze-im-internet.de/estg/__32d.html
  - text: "§ 20 EStG: Zinsen und Sparer-Pauschbetrag"
    url: https://www.gesetze-im-internet.de/estg/__20.html
  - text: "§ 488 BGB: Darlehen und Kündigung"
    url: https://www.gesetze-im-internet.de/bgb/__488.html
  - text: "BMF-Schreiben zu Darlehen zwischen Angehörigen"
    url: https://esth.bundesfinanzministerium.de/esth/2025/B-Anhaenge/Anhang-02/I/inhalt.html
---

## Beispiel mit erfundenen Zahlen

Jule leiht ihrem Bruder Tim am 1. Februar 2027 60.000 Euro. Er zahlt alles am 31. Januar 2037 zurück. Ein üblicher Zins ist nicht belegt, deshalb vergleicht das Finanzamt mit 5,5&nbsp;%.

| Zins im Vertrag | 0&nbsp;% | 3&nbsp;% |
| --- | --- | --- |
| Tim zahlt im Jahr | 0&nbsp;€ | 1.800&nbsp;€ |
| Vorteil im Jahr | 3.300&nbsp;€ | 1.500&nbsp;€ |
| Wert der Schenkung, höchstens | 25.558,50&nbsp;€ | 11.617,50&nbsp;€ |
| Freibetrag unter Geschwistern | 20.000&nbsp;€ | 20.000&nbsp;€ |
| **Schenkung&shy;steuer** | **825&nbsp;€** | **0&nbsp;€** |

Das Gesetz rechnet den Vorteil aus zehn Jahren auf einen Wert von heute um. Deshalb sind es weniger als zehnmal 3.300 Euro. Gerechnet ist ohne frühere Geschenke. Anzeigen müssen Jule und Tim in beiden Fällen, hier bis zum 3. Mai 2027.

**Mit deinen Zahlen rechnen:** Den Vorteil und den Zahlungsplan zeigt `pnpm steuern darlehen beispiel/darlehen-zinslos-2027.json --jahr 2027`, mit 3&nbsp;% die Datei `darlehen-familie-2027.json`. Die Steuer rechnet danach `pnpm steuern schenkung beispiel/schenkung-zinsvorteil-2027.json`, mit `--schreiben` kommt ein Entwurf für die Anzeige dazu. So sind die Dateien für [Darlehen](https://github.com/hecker/steuern/blob/main/docs/darlehensdatei.md) und [Schenkung](https://github.com/hecker/steuern/blob/main/docs/schenkungsdatei.md) aufgebaut. Mit einer KI im Terminal hilft die [Anleitung zum Darlehen](https://github.com/hecker/steuern/blob/main/.agents/skills/darlehen/SKILL.md).

## Welcher Zins ist üblich?

Eine amtliche Tabelle dafür kennen wir nicht. Steht fest, dass vergleichbare Darlehen weniger als 5,5&nbsp;% kosten, zählt dieser niedrigere Zins. So hat es der Bundesfinanzhof 2024 entschieden. Wären im Beispiel ohne Zinsen 4&nbsp;% belegt, läge der Wert bei höchstens 18.588 Euro und damit unter dem Freibetrag.

Hol am Tag des Vertrags Angebote von Banken ein, mit gleichem Betrag, gleicher Laufzeit und gleicher Sicherheit, und heb sie auf.

## Wie viel steuerfrei bleibt

| Das Geld geht an | Freibetrag |
| --- | --- |
| Ehepartner | 500.000&nbsp;€ |
| Kinder | 400.000&nbsp;€ |
| Enkel | 200.000&nbsp;€ |
| Eltern, Geschwister, Partner ohne Trauschein | 20.000&nbsp;€ |

Alle Geschenke derselben Person aus zehn Jahren [zählen zusammen](/ratgeber/freibetrag-schenkung-erbschaft), auch das geschenkte Auto von vor acht Jahren. Ist dein Kind gestorben, gelten für dessen Kinder 400.000 Euro.

## Was in den Vertrag gehört

- Namen, Betrag und Tag der Auszahlung
- Zins und Tage, an denen er fällig ist
- Laufzeit und Rückzahlung
- Sicherheit, zum Beispiel eine Grundschuld, oder der Grund, warum es keine gibt

Steht kein Ende im Vertrag, können beide mit drei Monaten Frist kündigen. Sind auch keine Zinsen vereinbart, darf das Geld jederzeit ohne Kündigung zurückgezahlt werden. Unterschreibt beide, bevor das Geld fließt, und überweist jede Zahlung pünktlich von Konto zu Konto.

Besonders genau schaut das Finanzamt hin, wenn jemand die Zinsen von der Steuer abziehen will, zum Beispiel für eine vermietete Wohnung. Dann muss der Vertrag so sein und so gelebt werden wie unter Fremden.

## Wer versteuert die Zinsen?

Wer das Geld verleiht. Bei einem privaten Darlehen sind es meist 25&nbsp;% plus Soli, oberhalb des Sparer-Pauschbetrags von 1.000 Euro im Jahr für alle Kapitalerträge zusammen. Bei Familie behält niemand die Steuer ein. Jule muss die 1.800 Euro deshalb selbst in ihrer Steuererklärung angeben. Tim kann Zinsen für private Ausgaben nicht abziehen.

## Häufige Fehler

- **Nichts anzeigen, weil keine Steuer anfällt.** Die Anzeige hängt nicht am Freibetrag. Sie entfällt, wenn die Schenkung notariell beurkundet ist.
- **Die Rückzahlung einschlafen lassen.** Wer auf das Geld verzichtet, verschenkt es. Dann zählt der erlassene Betrag.
- **Den Vertrag nachträglich schreiben.** Er wirkt nicht zurück.

## Wann du Hilfe holen solltest

Bei Minderjährigen, hohen Beträgen, einem Haus als Sicherheit, Geld aus einer Firma oder wenn die Zinsen abgezogen werden sollen. Geht das Geld an deine GmbH, lies den [Ratgeber zum Darlehen an die eigene GmbH](/ratgeber/darlehen-an-eigene-gmbh). Geben dir die Eltern Geld für deine Holding, hilft der [Vergleich von Darlehen und Schenkung](/ratgeber/geld-von-eltern-fuer-holding).
