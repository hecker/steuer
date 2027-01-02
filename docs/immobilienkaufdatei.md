# Die Immobilienkaufdatei

Eine JSON-Datei je Haus oder Wohnung, die du als Privatperson in Deutschland kaufst. Das Programm rechnet Grunderwerbsteuer, Notar, Grundbuch und Kreditplan, und je nach Nutzung, was sich absetzen lässt. Fertige Beispiele: [vermietete Wohnung](../beispiel/immobilienkauf-2027.json) und [Haus mit eigener und vermieteter Wohnung](../beispiel/immobilienkauf-gemischt-2027.json).

```sh
pnpm steuern immobilienkauf <datei>          # Kosten, Kredit, Vermietung, Abzüge
pnpm steuern immobilienkauf <datei> --json   # zur Weiterverarbeitung
```

Es ist eine Rechnung mit deinen Annahmen. Das Programm sagt nicht, ob du kaufen sollst, welche Bank passt oder welcher Kredit besser ist. Es sendet nichts.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Prozente** stehen in Anführungszeichen: `"3,6"`. **Tage** haben die Form `JJJJ-MM-TT`.
- Was es nicht gibt, ist `null` oder eine leere Liste `[]`, wo es unten steht.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-immobilienkauf/1"` |
| `objekt` | Bezeichnung, z. B. Adresse |
| `bundesland` | Kürzel: `BW`, `BY`, `BE`, `BB`, `HB`, `HH`, `HE`, `MV`, `NI`, `NW`, `RP`, `SL`, `SN`, `ST`, `SH`, `TH` |
| `art` | `wohnung`, `einfamilienhaus` oder `mehrfamilienhaus` (ab zwei Wohnungen) |
| `nutzung` | `selbst`, `vermietet` oder `gemischt` (ein Haus, eine Wohnung für dich, eine vermietet) |
| `kaufvertrag` | Tag beim Notar, 2026 oder 2027. Er bestimmt den Steuersatz |
| `uebergang` | Tag, ab dem dir laut Vertrag Nutzen und Lasten gehören |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |
| `steuerbescheid` | Datum des Bescheids über die Grunderwerbsteuer, oder `null` |
| `weitereKosten` | Liste mit `text` und `betrag`, z. B. Umzug oder Gutachten. Sie zählen nur für den Geldbedarf, nicht für die Steuer. Bei Vermietung darf kein Kredit sie bezahlen, dessen Zinsen du absetzt |

## `kaufpreis`

| Feld | Bedeutung |
| --- | --- |
| `gesamt` | Preis laut Vertrag, mit Inventar |
| `davonInventar` | Möbel, Küche und anderes, das nicht fest zum Haus gehört. Nur bei `selbst` möglich, sonst `"0,00"` |
| `uebernommeneLeistungen` | was du dem Verkäufer zusätzlich abnimmst, z. B. seinen Anteil am Makler |

## `kaeufer`

Je Person ein Eintrag.

| Feld | Bedeutung |
| --- | --- |
| `name` | Name oder Kürzel |
| `anteil` | Anteil laut Vertrag als Bruch: `"1/2"`, allein `"1/1"` |
| `verhaeltnis` | was du für den Verkäufer bist, siehe unten |
| `eigenesGeld`, `geschenktesGeld`, `familiendarlehen` | woher das Geld ohne Bank kommt |

| `verhaeltnis` | Grunderwerbsteuer |
| --- | --- |
| `fremd`, `geschwister` | fällt an |
| `ehepartner`, `geschieden-aufteilung` | frei. Nach der Scheidung nur, wenn der Kauf zur Aufteilung des Vermögens gehört |
| `gerade-linie`, `stiefkind`, `partner-gerade-linie` | frei: Kinder, Enkel, Eltern, Großeltern, Stiefkinder und die Ehepartner davon |

Die Befreiung gilt nur für den Anteil dieser Person. Kauf unter Wert von der Familie bricht ab.

## `notar`, `grundschuld` und `makler`

| Feld | Bedeutung |
| --- | --- |
| `notar.vollzug` | `voll`, wenn der Notar auch Zustimmungen oder Löschungen einholt, das ist häufig. `nur-behoerden`, wenn er nur eine Auskunft oder Genehmigung bei einer Behörde einholt. Sonst `keiner` |
| `notar.betreuung` | `true`, wenn der Notar die Fälligkeit des Kaufpreises mitteilt oder die Umschreibung überwacht, das ist häufig |
| `notar.weitereAuslagen` | netto, z. B. Kopien. Unbekannt: `"0,00"` |
| `grundschuld` | `betrag` und `brief` (`true` bei einer Briefgrundschuld), oder `null` |
| `makler` | `betrag` ist dein Anteil mit Umsatzsteuer, `verkaeuferZahlt` der des Verkäufers oder `null`, wenn unbekannt. Ohne Makler ist `makler` `null` |

## `kredite`

Je Kredit ein Eintrag, ohne Darlehen aus der Familie. Das rechnet der Befehl `darlehen` ([Darlehensdatei](darlehensdatei.md)).

| Feld | Bedeutung |
| --- | --- |
| `name`, `betrag`, `auszahlung` | Auszahlung in einer Summe |
| `zinssatz` | fester Zins im Jahr (Sollzins, nicht Effektivzins) |
| `rate` oder `anfangstilgung` | Rate im Monat oder Tilgung in Prozent im ersten Jahr, genau eines davon |
| `ersteRate` | Tag der ersten Rate: Monatsende, Monatserster oder 11. bis 28. |
| `zinsbindungBis` | letzter Tag mit festem Zins. Weiter rechnet das Programm nicht |
| `sondertilgungen` | Liste mit `datum` und `betrag`, oder `[]` |
| `zinsmethode` | freiwillig: `30/360` (Standard), `act/365` oder `act/360` |
| `zweck` | nur bei `gemischt`: `vermietet`, `selbst` oder `gemeinsam` |

Bei Vermietung bricht das Programm ab, wenn die Kredite höher sind als Preis, Nebenkosten und Kosten der Grundschuld zusammen. Dann bezahlen sie auch etwas anderes, und Zinsen dafür sind nicht abziehbar ([§ 9 EStG](https://www.gesetze-im-internet.de/estg/__9.html)). Bei `gemischt` darf dem vermieteten Teil höchstens so viel Kredit zugeordnet sein, wie er kostet. Kredite mit `gemeinsam` zählen dabei nach Fläche mit. Ein Kredit mit `selbst` darf höher sein, seine Zinsen zählen nicht.

## `vermietung`

Nur bei `vermietet` und `gemischt`.

| Feld | Bedeutung |
| --- | --- |
| `fertigstellungsjahr` | Baujahr. Es bestimmt den Satz der Abschreibung |
| `abschreibung` | `linear` oder `degressiv`. Degressiv geht nur bei Kauf im Jahr der Fertigstellung |
| `aufteilung` | `boden`, `gebaeude` und `grundlage`: `kaufvertrag`, `arbeitshilfe` (des BMF), `gutachten` oder `annahme` |
| `mietbeginn`, `mieteImMonat` | erster Tag, ab dem du Miete bekommst, und Kaltmiete für den vermieteten Teil. Wohnt schon jemand dort, gilt der Tag aus `uebergang` |
| `nichtUmgelegtImJahr`, `reparaturenImJahr` | Kosten im Jahr für den vermieteten Teil |
| `steuer` | `zuVersteuerndesEinkommen` ohne diese Vermietung und `zusammenveranlagung`, oder `null` |
| `ausschluss` | wieder Fragen, [unten](#ausschlussfragen) |
| `flaecheGesamt`, `flaecheVermietet` | nur bei `gemischt`: Wohnfläche in m², z. B. `"80,00"` |
| `getrenntBezahlt` | nur bei `gemischt`: `true`, wenn der vermietete Teil nachweisbar getrennt aus seinem eigenen Kredit bezahlt wird |

Am Ende gibt das Programm die Abschnitte `gebaeude` und `ausgaben` für die [Vermietungsdatei](vermietungsdatei.md) aus, bei `gemischt` auch `wohnflaeche`. Die Zinsen kommen aus dem Plan. Ersetz sie durch die Bescheinigung der Bank. Makler, Notar und Grunderwerbsteuer stecken schon in den Kosten von Gebäude und Boden, trag sie nicht noch einmal ein. Der Befehl `anlage-v` kennt zurzeit 2025 und 2026. Bei einem Übergang ab 2027 bewahrst du die Werte auf, bis das Jahr unterstützt ist.

## `selbstnutzung`

Nur bei `selbst` und `gemischt`. Beide Felder müssen da sein, ohne Arbeiten `null`.

| Feld | Bedeutung |
| --- | --- |
| `handwerker` | `jahr`, `arbeitskosten` (Lohn und Fahrt mit Umsatzsteuer, ohne Material), `rechnungUndUeberweisung`, `gefoerdert` |
| `sanierung` | energetische Sanierung: `text`, `beginn`, `abschluss`, `kosten`, `herstellungBegonnen` (Baubeginn des Hauses), `bescheinigungFachunternehmen`, `gefoerdert`, `auchAlsHandwerker`, `nurSelbstBewohnt`, `vorherSchonGutGenug` |

Erfüllt eine Arbeit die Bedingungen nicht, bricht das Programm ab. Lass sie dann weg.

## So rechnet das Programm

1. **Grunderwerbsteuer:** Preis ohne Inventar, mit übernommenen Leistungen, mal Satz des Landes. Jeder Käufer hat seine eigene Steuer, abgerundet auf volle Euro. Bis 2.500 € je Käufer fällt nichts an ([§ 3](https://www.gesetze-im-internet.de/grestg_1983/__3.html), [§ 11 GrEStG](https://www.gesetze-im-internet.de/grestg_1983/__11.html)). Fällig ist sie einen Monat nach Bekanntgabe des Bescheids.
2. **Notar und Grundbuch:** Gebühren nach Tabelle B ([§ 34 GNotKG](https://www.gesetze-im-internet.de/gnotkg/__34.html)) und [Kostenverzeichnis](https://www.gesetze-im-internet.de/gnotkg/anlage_1.html). Die echte Rechnung kann abweichen, weil mehr oder weniger Tätigkeiten anfallen.
3. **Kredit:** Zinsen auf den Rest, die Rate tilgt den Teil darüber. Am Ende der Zinsbindung steht die Restschuld.
4. **Vermietung:** Nebenkosten des Kaufs werden auf Gebäude und Boden verteilt, abgeschrieben wird nur das Gebäude. Notar und Grundbuch für die Grundschuld sind Kosten des Kredits und im ersten Jahr abziehbar. Die Steuerwirkung ist die Steuer mit Vermietung minus die Steuer ohne sie, mit dem Tarif 2026.
5. **Halb und halb:** Getrennt bezahlt zählen die Zinsen des vermieteten Kredits ganz, sonst nur der Teil nach Fläche. Beide Ergebnisse stehen nebeneinander ([BMF-Schreiben vom 16.04.2004](https://esth.bundesfinanzministerium.de/esth/2025/B-Anhaenge/Anhang-30/VII/inhalt.html)).
6. **Selbst bewohnt:** Handwerker 20 %, höchstens 1.200 € im Jahr ([§ 35a EStG](https://www.gesetze-im-internet.de/estg/__35a.html)). Energetische Sanierung ab 2027: drei Jahre je 5 %, höchstens 10.000 € im Jahr ([§ 35c EStG](https://www.gesetze-im-internet.de/estg/__35c.html)).

**Offen:** ob Handwerker schon vor dem Einzug zählen, wie sich die 50 % für die Energieberatung auf die Jahre verteilen, ob das Finanzamt eine Aufteilung in Verträgen bis zum 22.12.2026 annimmt und ob Thüringen seinen Zuschuss zum ersten Eigenheim gerade zahlt. Die Steuersätze haben den Stand 01.01.2027. Liegt dein Kaufvertrag später, prüf den Satz vorher.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `unfertig` | Das Gebäude ist noch nicht fertig, oder du kaufst ein Grundstück und lässt darauf bauen. Dann kann auch der Bauvertrag Grunderwerbsteuer auslösen |
| `zwangsversteigerung` | Kauf in der Zwangsversteigerung oder Tausch |
| `erbbaurecht` | Erbbaurecht, oder zum Kauf gehören nur Anteile an einer Gesellschaft |
| `unterWert` | Kauf unter Wert, z. B. von den Eltern. Der geschenkte Teil gehört in den Befehl „schenkung“, die Abschreibung folgt dann anderen Regeln |
| `nutzungsrecht` | Der Verkäufer behält ein Wohnrecht oder Nießbrauch, oder ein Teil des Preises ist eine Rente oder Rate |
| `gesellschaft` | Eine GmbH, GbR oder andere Gesellschaft kauft oder verkauft, oder der Kauf gehört zu einem Betrieb |
| `verkaeuferGemischt` | Mehrere Verkäufer, zu denen ein Käufer unterschiedlich verwandt ist |
| `ausland` | Das Haus liegt im Ausland oder in mehreren Bundesländern, oder ein Käufer wohnt im Ausland |
| `umsatzsteuer` | Auf den Kaufpreis kommt Umsatzsteuer |
| `gewerberaum` | Im Gebäude sind Räume, die nicht zum Wohnen dienen, z. B. Laden, Büro oder Praxis, oder ein Arbeitszimmer, das abgesetzt werden soll |
| `denkmal` | Erhöhte Abschreibung als Denkmal oder im Sanierungsgebiet, oder Sonderabschreibung für neue Mietwohnungen (§ 7b EStG) |
| `besondererKredit` | Kredit in fremder Währung, mit veränderlichem Zins, mit Auszahlung in Teilen oder mit Bausparvertrag oder Versicherung zur Tilgung |

Bei der Vermietung:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `ferienwohnung` | Vermietung als Ferienwohnung, auf kurze Zeit oder nicht auf Dauer |
| `verbilligt` | Miete unter 66 % der ortsüblichen Miete |
| `selbstGenutzt` | Die vermieteten Räume sollen vorher oder zwischendurch selbst genutzt oder kostenlos überlassen werden |
| `kuerzereNutzungsdauer` | Abschreibung nach einem Gutachten über eine kürzere Nutzungsdauer |
| `andereAufteilung` | Haus mit eigener und vermieteter Wohnung, bei dem der Kaufpreis anders als nach der Wohnfläche verteilt werden soll |

<!-- fragen:ende -->
