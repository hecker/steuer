# Die Datei für Geld von den Eltern

Eltern wollen Geld in die Holding ihres Kindes geben. Das Programm rechnet vier Wege mit deinen Annahmen nebeneinander:

1. Darlehen an die Holding
2. Darlehen an das Kind, das es an die Holding weitergibt
3. Schenkung an das Kind, das es in die Holding einlegt
4. Geld direkt an die Holding, ohne Rückzahlung

Fertiges Beispiel: [`beispiel/finanzierungsvergleich-2027.json`](../beispiel/finanzierungsvergleich-2027.json).

```sh
pnpm steuern finanzierungsvergleich <datei>
pnpm steuern finanzierungsvergleich <datei> --json   # mit jedem Rechenschritt und allen Quellen
```

**Es ist eine Rechnung mit Annahmen, keine Empfehlung.** Ist das Geld schon geflossen, nimm [`darlehen`](darlehensdatei.md) oder [`schenkung`](schenkungsdatei.md).

## Felder

Beträge und Prozentsätze stehen in Anführungszeichen: `"60000,00"`, `"4,5"`. Alles Unbekannte bricht ab.

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-finanzierungsvergleich/1"` |
| `name` | Name für den Vergleich |
| `auszahlung` | Tag, an dem das Geld fließt, zurzeit nur im Jahr 2027 |
| `eltern` | ein oder zwei Einträge, je Elternteil das eigene Geld |
| `eltern[].betrag` | höchstens 10 Millionen € |
| `eltern[].steuersatz` | Annahme: Steuer auf den letzten verdienten Euro, mit Soli, in Prozent |
| `eltern[].freierPauschbetrag` | Teil des Sparer-Pauschbetrags, den andere Geldanlagen nicht brauchen, höchstens `"1000,00"` |
| `eltern[].nahestehend` | `ja`, `nein` oder `unklar`, siehe unten |
| `eltern[].fruehere` | frühere Schenkungen dieses Elternteils an das Kind, wie in der [Schenkungsdatei](schenkungsdatei.md). Ohne: `[]` |
| `kind.steuersatz` | Annahme wie bei den Eltern. Zählt nur, wenn das Kind der Holding Geld leiht. |
| `holding.hebesatz` | Hebesatz der Gewerbesteuer am Sitz, mindestens 280 |
| `holding.gewinn` | Annahme: zu versteuernder Gewinn je Jahr, **ohne die neuen Zinsen**, höchstens 1 Million €. Steuerfreie Teile von Dividenden und Verkäufen gehören nicht hinein. |
| `holding.gewerbeertrag` | dasselbe für die Gewerbesteuer |
| `holding.andereFinanzierungskosten` | Zinsen und ähnliche Kosten je Jahr, die es schon gibt, vor dem Freibetrag nach [§ 8 Nr. 1 GewStG](https://www.gesetze-im-internet.de/gewstg/__8.html) |
| `darlehen.laufzeit` | 1 bis 30 Jahre |
| `darlehen.zinssatz` | Zins an die Eltern. Zinslos: `"0"` |
| `darlehen.tilgung` | `endfaellig`, `gleiche-tilgung` oder `gleiche-rate` |
| `darlehen.vergleichszins` | Zins, den ein Fremder verlangt hätte, mit `satz`, `quelle` und `vom`. Ohne Beleg `null` |
| `weitergabe.art` | Was das Kind mit dem geliehenen Geld macht: `einlage` oder `darlehen` |
| `weitergabe.zinssatz` | nur bei `darlehen`: Zins, den die Holding dem Kind zahlt, mindestens so hoch wie der Zins an die Eltern |
| `kirchensteuer` | Zahlt ein Elternteil oder das Kind Kirchensteuer? Bei `true` fehlen die Darlehen, bei denen jemand Zinsen versteuert. Zinslose Darlehen und Schenkungen rechnet das Programm weiter. |
| `ausschluss` | Fragen mit `true` oder `false`. Bei `true` bricht das Programm ab. Die Fragen stehen [unten](#ausschlussfragen) |

**`nahestehend`:** Gemeint ist, ob einer den anderen beherrscht, z. B. weil das Kind ganz vom Geld der Eltern lebt. Verwandtschaft allein reicht nicht ([BMF-Schreiben vom 14.05.2025](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Abgeltungsteuer/2025-05-14-einzelfragen-zur-abgeltungsteuer.pdf?__blob=publicationFile&v=2), Rz. 136). Bei `unklar` zeigt das Programm beide Steuern und nimmt in der Übersicht die höhere.

## So rechnet das Programm

**Zinsen** nach der Methode 30/360. Zahltage sind jeder 31.12. und der letzte Tag der Laufzeit. Mit Tilgung gibt es deshalb meist eine Zahlung mehr, als die Laufzeit Jahre hat.

| | Steuer der Eltern auf die Zinsen | Steuer der Holding |
| --- | --- | --- |
| Darlehen an die Holding | 25 % und Soli, bei `ja` der persönliche Satz ohne Pauschbetrag ([§ 32d Abs. 2 Nr. 1 EStG](https://www.gesetze-im-internet.de/estg/__32d.html)) | Zinsen mindern den Gewinn. Gewerbesteuer: über 200.000 € Finanzierungskosten wird ein Viertel wieder dazugerechnet |
| Darlehen an das Kind, dann Einlage | 25 % und Soli, denn das Kind zieht die Zinsen nicht ab ([§ 20 Abs. 9 EStG](https://www.gesetze-im-internet.de/estg/__20.html)) | keine Änderung |
| Darlehen an das Kind, dann Darlehen | bei `nein` 25 % und Soli, sonst die höhere von beiden Steuern. Die Rechtslage ist offen | wie beim Darlehen an die Holding. Das Kind versteuert seinen Überschuss mit dem persönlichen Satz |

Sind die Zinsen höher als der Gewinn, macht die Holding Verlust:

- **Körperschaftsteuer:** Der Verlust mindert zuerst den Gewinn des Vorjahres, dann den des Jahres davor ([§ 10d Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__10d.html)). Der Rest geht ins nächste Jahr. Die Ersparnis steht in dem Jahr, dessen Gewinn sinkt.
- **Gewerbesteuer:** Der Verlust geht nur ins nächste Jahr ([§ 10a GewStG](https://www.gesetze-im-internet.de/gewstg/__10a.html)).

Gewinne vor dem Jahr der Auszahlung kennt das Programm nicht. Könnte ein Verlust dorthin zurückgehen, steht das in den Hinweisen. Dort steht auch, was am Ende übrig bleibt.

**Wenig oder keine Zinsen:** Der Vorteil kann eine Schenkung sein. Das Programm vergleicht mit 5,5 % ([§ 15 BewG](https://www.gesetze-im-internet.de/bewg/__15.html)) und mit deinem Vergleichszins. Beide Steuern stehen nebeneinander, auch wenn dein Vergleichszins keinen Vorteil ergibt. In „Mehr oder weniger als vorher“ zählt die höhere. Beim Darlehen an die Holding ist das Kind beschenkt, soweit seine Anteile mehr wert werden ([§ 7 Abs. 8 ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__7.html)).

**Schenkungsteuer** rechnet das Programm wie der Befehl `schenkung`, je Elternteil mit eigenem Freibetrag. Beim Geld direkt an die Holding nimmt es an, dass die Anteile um den ganzen Betrag mehr wert werden. Mehr kann es nicht sein. Daneben steht die Steuer für den Fall, dass die Holding selbst als beschenkt gilt: Steuerklasse III mit 20.000 € Freibetrag.

**„Mehr oder weniger als vorher“** vergleicht das Ende der Laufzeit mit dem Tag vor der Auszahlung, getrennt für Eltern, Kind und Holding. Was die Holding mit dem Geld verdient, ist auf allen Wegen gleich und fehlt deshalb.

## Nicht gerechnet

- Holt das Kind Geld aus der Holding, z. B. um die Eltern zu bezahlen, kann Steuer anfallen. Sie fehlt hier.
- Erbschaftsteuer im Todesfall. Das Programm nennt nur, wie viel vom Darlehen noch offen wäre und was dann gilt.
- Verlustrücktrag in Jahre vor der Auszahlung, und der Verzicht auf den Rücktrag.
- Kirchensteuer auf Zinsen.
- Ist ein Zins höher als dein Vergleichszins, bricht das Programm ab.

Alle Fälle zeigt `pnpm steuern umfang`.

Quellen geprüft am 01.01.2027. Alle Fundstellen stehen in [`wissen/2027/finanzierungsvergleich.json`](../packages/rechenkern/wissen/2027/finanzierungsvergleich.json).

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `andereGesellschafter` | Neben dem Kind hat noch jemand Anteile an der Holding, z. B. ein Elternteil. Dann kann ein Vorteil bei mehreren ankommen |
| `minderjaehrig` | Das Kind ist minderjährig |
| `geldUnklar` | Es ist unklar, wem das Geld gehört, z. B. bei einem gemeinsamen Konto der Eltern, oder es kommt von jemand anderem |
| `bank` | Eine Bank oder ein anderer Dritter leiht der Holding Geld, und die Eltern haben dort Geld angelegt oder geben eine Sicherheit (§ 32d Abs. 2 Nr. 1 Buchst. c EStG) |
| `besondererVertrag` | Rangrücktritt, Verzicht, Zinsen nach Gewinn, stille Beteiligung oder Umwandlung in Anteile |
| `ausfall` | Es ist schon jetzt zweifelhaft, ob das Geld zurückkommt |
| `betriebsvermoegen` | Geld, Darlehen oder Anteile gehören zu einem Betrieb der Eltern oder des Kindes |
| `steuerUebernommen` | Die Eltern zahlen die Schenkungsteuer |
| `gegenleistung` | Zur Schenkung gehören eine Gegenleistung, eine Auflage, ein Nießbrauch oder ein Recht auf Rückgabe |
| `immobilie` | Das Geld ist für eine bestimmte Immobilie oder deren Kredit bestimmt |
| `ausland` | Jemand wohnt im Ausland, oder die Holding hat dort Sitz oder Leitung |
| `alteVerluste` | Die Holding hat Verluste aus früheren Jahren, macht ohne diese Zinsen Verlust oder gehört zu einer Organschaft |
| `wirtschaftsjahr` | Das Geschäftsjahr der Holding ist nicht das Kalenderjahr |

<!-- fragen:ende -->
