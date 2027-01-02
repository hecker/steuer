# Die Datei für den laufenden Betrieb

Du bist schon selbstständig. Was bleibt jedes Jahr übrig, wenn du es bleibst, wenn eine GmbH oder UG den ganzen Betrieb übernimmt, oder wenn diese Firma unter einer Holding hängt? Das Programm rechnet denselben Gewinn auf jedem Weg, zieht bei der GmbH die Kosten des Wechsels ab und sucht die Grenze, ab der ein anderer Weg mehr übrig lässt.

Fertiges Beispiel: [`beispiel/betriebsvergleich-2027.json`](../beispiel/betriebsvergleich-2027.json), dazu [`beispiel/einbringung-2027.json`](../beispiel/einbringung-2027.json) für den Wechsel.

```sh
pnpm steuern betriebsvergleich <datei> --anlage <einbringungsdatei>
pnpm steuern betriebsvergleich <datei>          # ohne Kosten und Steuer des Wechsels
pnpm steuern betriebsvergleich <datei> --json   # mit Quellen
```

**Es ist eine Rechnung mit deinen Annahmen, keine Empfehlung.** Sie sagt, wo mit diesen Angaben mehr übrig bleibt und warum. Was du tun sollst, sagt sie nicht. Fängt dein Projekt erst an, passt der [Projektvergleich](projektvergleichsdatei.md).

## Felder

Beträge und Prozentsätze stehen in Anführungszeichen: `"120000,00"`, `"60"`. Alles Unbekannte bricht ab. Die Spalte „Vorschlag“ ist nur ein Startwert für den ersten Lauf und kein amtlicher Wert.

| Feld | Bedeutung | Vorschlag |
| --- | --- | --- |
| `format` | `"steuern-betriebsvergleich/1"` | |
| `name` | Name für die Ausgabe | |
| `startjahr` | erstes ganzes Jahr der Firma, zurzeit nur `2027`. Der Betrieb geht zum 31.12. davor über | |
| `betrieb.art` | `"gewerbe"` oder `"freier-beruf"` (§ 18 EStG) | |
| `betrieb.hebesatz` | Hebesatz der Gewerbesteuer an deinem Ort. Bei einem freien Beruf `null` | |
| `betrieb.gewinne` | je Jahr ein Betrag, 1 bis 10 Jahre: dein Gewinn wie heute in der EÜR. Gehalt an dich, Kosten der Firma und Steuern noch nicht abziehen. Kein Verlust | 5 Jahre |
| `betrieb.gewinnDavor` | dein Gewinn im letzten Jahr vor dem Wechsel. Damit rechnet das Programm die Steuer auf den Wechsel | |
| `person.andereEinkuenfte` | Gesamtbetrag der Einkünfte ohne den Betrieb, bei Paaren zusammen. Gibt es nichts daneben `"0,00"` | |
| `person.abzuege` | was davon bis zum zu versteuernden Einkommen abgeht, z. B. Vorsorge und Spenden. **Mit dem Abschnitt `krankenkasse` ohne deine Beiträge zur Kranken- und Pflegeversicherung**, die rechnet dann das Programm. Freibeträge für Kinder nicht mitzählen | |
| `person.zusammenveranlagung`, `eigenerLohn`, `kinder`, `freierPauschbetrag`, `teileinkuenfte`, `krankenversicherung` | wie im [Projektvergleich](projektvergleichsdatei.md#felder) | |
| `krankenkasse` | `null`, oder die Felder aus dem [Projektvergleich](projektvergleichsdatei.md#krankenkasse). Statt `einnahmenOhneProjekt` heißt es hier `andereEinnahmen`: was ohne den Betrieb für den Beitrag zählt. Nur bei `"freiwillig"` | |
| `bleibtInFirma` | So viel Prozent ihres Gewinns nach Steuern behält die Firma jedes Jahr, `"0"` bis `"100"`. Den Rest schüttet sie aus | |
| `gehalt.imJahr` | dein Gehalt aus der Firma im Jahr, in jedem Jahr gleich | |
| `gehalt.ohneSozialversicherung` | Es steht fest, dass auf dieses Gehalt keine Sozialversicherung anfällt. Ohne Gehalt egal | |
| `firma` | `rechtsform` (`"ug"`, `"gmbh"`), `stammkapital`, `hebesatz`, `gruendungskosten` (einmal) und `laufendeKosten` (je Jahr, was sie mehr kostet als heute) | laufend `"3000,00"` |
| `holding` | `null`, oder `rechtsform`, `stammkapital`, `hebesatz`, `gibtEsSchon`, `gruendungskosten` und `mehrkosten` je Jahr | neu: `"800,00"` und `"1800,00"` |
| `ausschluss` | Fragen mit `true` oder `false`. Bei `true` bricht das Programm ab. Die Fragen stehen [unten](#ausschlussfragen) | |

**Kosten nicht doppelt eintragen:** In `firma.gruendungskosten` steht, was die Firma selbst bezahlt. Was du bezahlst, steht in der Einbringungsdatei unter `einbringung.kosten`.

## Der Wechsel

**Nur für die GmbH.** Bei `"rechtsform": "ug"` rechnet der Vergleich Kosten und Steuer des Wechsels nicht, und mit `--anlage` bricht er ab. Der Grund: Bei der Gründung einer UG darf der Betrieb nicht die Einlage auf das Stammkapital sein ([§ 5a Abs. 2 Satz 2 GmbHG](https://www.gesetze-im-internet.de/gmbhg/__5a.html)). Ob er daneben zum Buchwert in die UG gehen kann, ist für uns nicht amtlich belegt. Die Jahre danach rechnet das Programm. Das Ergebnis der UG ist dann nur ein Zwischenstand.

Kosten und Steuer des Wechsels kommen aus der [Einbringungsdatei](einbringungsdatei.md). Ohne diese Datei fehlen beide, und das Ergebnis ist ein Zwischenstand. Sie muss dazu passen, sonst bricht das Programm ab:

- Der Abschnitt `einbringung` ist ausgefüllt. Ein Verkauf einzelner Dinge oder ein Neuanfang geht hier nicht.
- Stichtag ist der 31.12. vor `startjahr`, und die Rechtsform ist `gmbh`.
- Die Firma übernimmt zum Buchwert. Muss sie mehr ansetzen, ändern sich ihre Abschreibungen, und das rechnet der Vergleich nicht.
- Von allem, was bei dir bleibt, ist der Wert bekannt.

Die Steuer ist der Unterschied zwischen dem letzten Jahr mit und ohne Wechsel. Zur Gewerbesteuer zählt dabei nur der Teil, der aus dem Umstieg von der EÜR auf die Bilanz kommt, z. B. offene Rechnungen. Was aus der Einbringung selbst kommt oder bei dir bleibt, zählt nicht ([R 7.1 Abs. 3 GewStR](https://gewsth.bundesfinanzministerium.de/gewsth/2024/A-Gewerbesteuergesetz/II-Bemessung-der-Gewerbesteuer/Paragraf-7/inhalt.html)).

**Steuer, die nur früher kommt.** Offene Rechnungen an Kunden und das Lager zählen beim Wechsel sofort als Gewinn, offene Schulden als Minus ([R 4.6 EStR mit Anlage](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/3-Gewinn-4-7i/Paragraf-4/r-4-6-anlage.html)). Als Selbstständiger käme dieselbe Steuer später auch, wenn das Geld fließt oder du aufhörst. Deshalb teilt die Ausgabe die Kosten des Wechsels so auf:

- **Kosten, die du trägst:** aus der Einbringungsdatei.
- **Steuer auf offene Rechnungen, Lager und offene Schulden:** manchmal auch Krankenkasse. Der Teil zählt nicht im Ergebnis, nicht bei „wieder drin“ und nicht bei den Grenzen. Das gilt auch, wenn er Steuer spart.
- **Übrige Steuer:** was nur durch den Wechsel entsteht. Steht ein Minus davor, sparst du hier, weil deine Kosten den Gewinn senken.
- **Zusammen sofort nötig:** die Summe. So viel Geld brauchst du für den Wechsel. Sparst du zusammen, steht dort „Zusammen sofort, Minus heißt gespart“.
- **Zählt im Vergleich:** deine Kosten und die übrige Steuer.

In `--json` stehen die ersten drei unter `wechsel.posten`, jeweils mit `text` und `betragCent`. Posten mit 0 € fehlen. Die Summe steht in `wechsel.gesamtCent`, der Betrag für den Vergleich in `wechsel.zaehltCent`.

Ist dein Steuersatz später ein anderer, bleibt ein Unterschied. Er zählt nicht mit, weil niemand den späteren Satz kennt.

**Offene Rechnungen mit Umsatzsteuer:** In die Einbringungsdatei kommt der volle Rechnungsbetrag als `forderung`. Die Umsatzsteuer darin steht auf jeder Rechnung. Hast du sie noch nicht angemeldet und bezahlt, kommt ihre Summe unter `schulden` mit `"art": "umsatzsteuer"`. So zählt nur der Betrag ohne Umsatzsteuer.

## So rechnet das Programm

Die Jahre rechnet es wie der [Projektvergleich](projektvergleichsdatei.md#so-rechnet-das-programm). Gezeigt ist, was durch den Betrieb zu deinem anderen Einkommen dazukommt.

| Weg | Rechnung |
| --- | --- |
| Selbstständig bleiben | Einkommensteuer auf den ganzen Gewinn. Gewerbesteuer erst ab 24.500 € Gewinn, sie wird zum großen Teil auf die Einkommensteuer angerechnet ([§ 35 EStG](https://www.gesetze-im-internet.de/estg/__35.html)) |
| GmbH oder UG | Körperschaftsteuer, Soli und Gewerbesteuer ohne Freibetrag und ohne Anrechnung. Bei der UG fehlen Kosten und Steuer des Wechsels. Dein Gehalt mindert ihren Gewinn, du versteuerst es selbst. Erst die Ausschüttung kostet dich noch einmal Steuer |
| Firma unter der Holding | Dieselbe Firma. Von der Ausschüttung an die Holding zählen 5 % ([§ 8b KStG](https://www.gesetze-im-internet.de/kstg_1977/__8b.html)), danach kommt deine Steuer |

**Zwei Ergebnisse.** A zählt zusammen, was privat angekommen ist und was noch in Firma und Holding liegt. Auf diesen zweiten Teil kommt später noch Steuer. B rechnet, dass die Firma am Ende des letzten Jahres allen Gewinn seit dem Wechsel ausschüttet. Auch der Gewinn des letzten Jahres fließt dabei sofort. Das kann in der Sperrfrist Steuer auslösen, siehe unten. Aufgelöst wird die Firma nicht, auch das würde Steuer auslösen.

**Ab wann ist der Wechsel wieder drin?** Das Programm rechnet den Vergleich für ein Jahr, für zwei Jahre und so weiter. Es nennt das erste Jahr, ab dem bis zum Ende durchgehend mindestens so viel übrig bleibt wie ohne Wechsel. Gibt es keines, sagt es das.

**Ab wann kippt es?** Es rechnet alle Wege mit anderem Gewinn neu, auf 100 € genau, in der Regel bis 500.000 € im Jahr. Das Gehalt bleibt dabei gleich. Deshalb fängt die Suche erst dort an, wo der Gewinn Gehalt und Kosten deckt. Dasselbe macht es mit dem Teil, der in der Firma bleibt, von 0 bis 100 %.

**Gehalt.** Nach einem Schreiben der Finanzverwaltung ist ein Gehalt im Regelfall angemessen, wenn der Firma danach mindestens ein gleich hoher Gewinn vor Steuern bleibt ([BMF vom 14.10.2002, Rn. 16](https://ksth.bundesfinanzministerium.de/ksth/2026/B-Anlagen/Anlage-17/II/inhalt.html)). Ist das in einem Jahr nicht so, steht es oben beim Ergebnis. Mehr prüft das Programm nicht. Ist ein Gehalt zu hoch, zählt der Teil darüber als verdeckte Gewinnausschüttung ([§ 8 Abs. 3 KStG](https://www.gesetze-im-internet.de/kstg_1977/__8.html)).

**Sperrfrist.** Nach einem Wechsel zum Buchwert gilt sie sieben Jahre ([§ 22 Abs. 1 UmwStG](https://www.gesetze-im-internet.de/umwstg_2006/__22.html)). Mit der Einbringungsdatei zeigt die Ausgabe für jedes Jahr, welcher Gewinn bei einem Verkauf nachträglich zählt und was er kostet. Gewinn, den die Firma seit dem Wechsel gemacht hat, darf sie ausschütten. Schüttet sie mehr aus, als am Ende des Vorjahres an Gewinn da war, kann auch das die Steuer auslösen ([§ 27 Abs. 1 KStG](https://www.gesetze-im-internet.de/kstg_1977/__27.html)).

## Nicht gerechnet

Der begünstigte Steuersatz für Gewinne, die im Einzelunternehmen bleiben (§ 34a EStG), Rentenversicherung, die Künstlersozialkasse, Umsatzsteuer, Kosten und Steuer des Wechsels in eine UG, der Verkauf von Betrieb oder Firma im Vergleich selbst (dafür gibt es `pnpm steuern firmenverkauf`), ein zu hohes Gehalt in Euro und alles, was `pnpm steuern umfang --thema betriebsvergleich` nennt.

<!-- fragen:anfang -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `kirchensteuer` | Du oder dein Ehepartner zahlen Kirchensteuer. |
| `kindSonderfall` | Für ein Kind gibt es nicht das ganze Jahr Kindergeld, es lebt im Ausland, oder Freibeträge für Kinder wurden zwischen den Eltern übertragen. |
| `andereKapitalertraege` | Es gibt andere Zinsen, Dividenden oder Gewinne aus Geldanlagen über dem Sparer-Pauschbetrag, oder dafür gilt schon ein Antrag auf den persönlichen Steuersatz. |
| `lohnersatz` | Es gibt Elterngeld, Arbeitslosengeld, Krankengeld, eine Abfindung oder andere Einkünfte mit besonderem Steuersatz. |
| `weitererBetrieb` | Du hast mehr als einen Betrieb oder freien Beruf, dein Ehepartner hat einen, oder jemand von euch hat einen Anteil an einer GbR oder KG. |
| `verluste` | Der Betrieb hat Verluste aus früheren Jahren, auch bei der Gewerbesteuer, oder es gibt bei dir oder deinem Ehepartner eine andere Einkunftsart mit Verlust. Alte Verluste gehen nicht auf die Firma über (§ 23 Abs. 5 UmwStG). |
| `bleibtZurueck` | Etwas Wichtiges für den Betrieb soll bei dir bleiben und die Firma soll es nutzen, z. B. Räume, ein Grundstück, Maschinen, Software oder Rechte. Dann gilt der Buchwert in der Regel nicht, und du kannst als Vermieter einen zweiten Betrieb haben (Betriebsaufspaltung). |
| `grundstueck` | Zum Betrieb gehört ein Grundstück, ein Gebäude oder ein Teil davon, auch ein Arbeitszimmer im eigenen Haus. Nicht gemeint ist ein Raum bis 30 m² oder bis 40.000 € Wert, den du nie in den Betrieb aufgenommen hast (§ 8 EStDV). |
| `besonderesImBetrieb` | Im Betrieb gibt es einen Investitionsabzugsbetrag, steuerfreie Rücklagen, zugesagte Pensionen, Anteile an Firmen, Wertpapiere, Kryptowerte oder Gewinn, der nach § 34a EStG niedrig besteuert wurde. |
| `landOderKammer` | Es geht um Land- oder Forstwirtschaft oder um einen Beruf mit Kammer, z. B. Arztpraxis, Kanzlei oder Architekturbüro. |
| `firmaGibtEsSchon` | Die GmbH oder UG gibt es schon, und sie hat ein eigenes Geschäft, Vermögen, Schulden oder Verluste. |
| `mitgesellschafter` | An der Firma oder der Holding ist oder wird noch jemand anderes beteiligt. |
| `ausland` | Du, dein Ehepartner oder eine der Firmen wohnen oder sitzen nicht in Deutschland, ein Umzug ist geplant, oder der Betrieb hat Mitarbeiter oder Räume im Ausland. |
| `grosseFinanzierung` | Der Betrieb oder die Firma zahlt Zinsen, Mieten, Leasing und Lizenzen, die für die Gewerbesteuer zusammen über 200.000 € im Jahr zählen. |
| `andererGewinn` | Ein Geschäftsjahr ist nicht das Kalenderjahr, der Betrieb hat Räume in mehreren Gemeinden, oder der Gewinn weicht für die Gewerbesteuer sonst vom Gewinn in der Steuererklärung ab. |

<!-- fragen:ende -->
