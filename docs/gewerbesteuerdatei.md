# Die Gewerbesteuerdatei

Für die Gewerbesteuererklärung 2025 oder 2026 eines Einzelunternehmens oder einer GbR mit Gewerbe. Der Gewinn kommt aus der [Buchungsdatei](buchungsdatei.md), alles andere steht hier. Fertiges Beispiel: [`beispiel/gewerbesteuer-2025.json`](../beispiel/gewerbesteuer-2025.json).

```sh
pnpm steuern gewerbesteuer <buchungsdatei> --angaben <gewerbesteuerdatei>          # Steuer, Messbetrag, Pflicht, Frist
pnpm steuern gewerbesteuer <buchungsdatei> --angaben <gewerbesteuerdatei> --json   # zur Weiterverarbeitung
pnpm steuern gewerbesteuer <buchungsdatei> --angaben <gewerbesteuerdatei> --anlage <feststellungsdatei>   # GbR
```

In der Buchungsdatei muss `rechtsform` `"einzelunternehmen"` oder `"gbr"` sein. Freie Berufe zahlen keine Gewerbesteuer, UG und GmbH rechnen die Befehle `gmbh` und `holding`.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-gewerbesteuer/1"` |
| `jahr` | 2025 oder 2026, wie in der Buchungsdatei |
| `betrieb` | Name der Firma, genau wie in der Buchungsdatei |
| `gemeinde` | Gemeinde, in der der Betrieb ist |
| `hebesatz` | Hebesatz der Gewerbesteuer für dieses Jahr in Prozent, ohne Anführungszeichen. Er steht auf der Seite der Gemeinde oder im letzten Gewerbesteuerbescheid |
| `finanzierung` | Zinsen, Mieten und Lizenzen, siehe unten |
| `spenden` | Liste mit `an` und `betrag`, sonst `[]`. Nur Spenden vom Geschäftskonto mit Bestätigung, keine Mitgliedsbeiträge und keine Spenden an Parteien. In der Buchungsdatei sind sie `privatentnahme`, keine Ausgabe |
| `verlustvortrag` | Gewerbeverlust, den das Finanzamt zum Ende des Vorjahres festgestellt hat, laut Bescheid. Sonst `"0,00"` |
| `gleicheBeteiligteSeitVerlust` | nur bei einer GbR mit `verlustvortrag`, siehe unten |
| `vomFinanzamtVerlangt` | `true`, wenn das Finanzamt dich zur Erklärung aufgefordert hat |
| `vorauszahlungen` | Gewerbesteuer, die du für dieses Jahr schon an die Gemeinde gezahlt hast |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

## `finanzierung`

Ein Teil dieser Kosten kommt zum Gewinn wieder dazu, aber erst wenn zusammen mehr als 200.000 € zählen. Die meisten kleinen Betriebe liegen weit darunter.

| Feld | Bedeutung | Davon zählen |
| --- | --- | --- |
| `schuldzinsen` | Zinsen für Kredite. `null`: aus den Kategorien `schuldzinsenAnlage` und `schuldzinsenUebrige` | 100 % |
| `mieteGeraete` | Miete und Leasing von Geräten. `null`: aus `mieteBeweglich` | 20 % |
| `mieteRaeume` | Miete und Pacht für Räume. `null`: aus `miete` | 50 % |
| `lizenzen` | Kosten für befristete Rechte, z. B. Lizenzen und Konzessionen. In der Buchungsdatei gibt es dafür keine eigene Kategorie, deshalb ist der Betrag immer anzugeben | 25 % |
| `mietfahrzeuge` | Miete für kurz gemietete Fahrzeuge, z. B. ein Mietwagen auf einer Dienstreise, sonst `"0,00"`. Gebucht ist sie meist unter `reise`. Leasing unter `kfzLeasing` nimmt das Programm selbst aus der Buchungsdatei dazu | nichts, siehe unten |
| `begruendung` | nur nötig, wenn ein Betrag kleiner ist als gebucht, z. B. `"Nebenkosten laut Mietvertrag"` | |

Trag die Beträge so ein, wie sie den Gewinn gemindert haben, also ohne abziehbare Umsatzsteuer.

Mietfahrzeuge zählen mit 20 %, elektrische nur zur Hälfte ([§ 8 Nr. 1 Buchst. d GewStG](https://www.gesetze-im-internet.de/gewstg/__8.html)). Das Programm prüft nur: Bleibt alles zusammen auch mit 20 % bei höchstens 200.000 €, ändern sie die Steuer nicht. Sonst bricht es ab.

**Offen:** Wie das Finanzamt die Zwischenschritte der Hinzurechnung rundet, ist nicht belegt. Der Messbetrag kann dadurch um rund 3,50 € abweichen. Kommt etwas hinzu, steht das auch in der Ausgabe.

## GbR

Die GbR gibt eine eigene Gewerbesteuererklärung ab und schuldet die Steuer selbst ([§ 5 Abs. 1 Satz 3 GewStG](https://www.gesetze-im-internet.de/gewstg/__5.html)). Der Freibetrag gilt einmal für die ganze GbR. Zum Gewinn laut EÜR kommen die Vergütungen an die Beteiligten dazu ([H 7.1 (3) GewStH](https://gewsth.bundesfinanzministerium.de/gewsth/2024/A-Gewerbesteuergesetz/II-Bemessung-der-Gewerbesteuer/Paragraf-7/inhalt.html)), ihre eigenen Kosten gehen ab ([R 10a.3 Abs. 3 Satz 2 GewStR](https://gewsth.bundesfinanzministerium.de/gewsth/2024/A-Gewerbesteuergesetz/II-Bemessung-der-Gewerbesteuer/Paragraf-10a/inhalt.html)). Beides nimmt das Programm aus der [Feststellungsdatei](feststellungsdatei.md). Beispiel: [`beispiel/gbr-gewerbesteuer-2025.json`](../beispiel/gbr-gewerbesteuer-2025.json).

- **Alte Verluste** zählen nur, wenn `gleicheBeteiligteSeitVerlust` `true` ist: Der Verlust entstand in dieser GbR, und seitdem sind dieselben Personen mit denselben Anteilen beteiligt. Sonst wird je Person gerechnet ([R 10a.3 Abs. 3 GewStR](https://gewsth.bundesfinanzministerium.de/gewsth/2024/A-Gewerbesteuergesetz/II-Bemessung-der-Gewerbesteuer/Paragraf-10a/inhalt.html)), und das Programm bricht ab.
- **Beide Dateien müssen zusammenpassen.** Stehen in der Feststellungsdatei andere Werte für Messbetrag oder Gewerbesteuer, bricht das Programm ab und nennt beide. Der Hebesatz dort schätzt ohne Hinzurechnung und alten Verlust. Gibt es so etwas, trag dort `{"offen": true}` ein.
- **Spenden** einer GbR werden nicht unterstützt.
- Sind die Bescheide da, tragt Messbetrag und Gewerbesteuer in die Feststellungsdatei ein. Der nächste Abschnitt zur Einkommensteuer gilt nur für Einzelunternehmen.

## So rechnet das Programm

1. Gewinn laut EÜR, bei einer GbR mit Vergütungen und eigenen Kosten, plus Hinzurechnung, minus Spenden ([§§ 7 bis 9 GewStG](https://www.gesetze-im-internet.de/gewstg/__7.html)). Jede Angabe wird zu deinen Gunsten auf volle Euro gerundet, wie es die Hilfe in „Mein ELSTER“ sagt.
2. Minus Verlust aus Vorjahren ([§ 10a GewStG](https://www.gesetze-im-internet.de/gewstg/__10a.html)). Auf volle 100 € abgerundet.
3. Minus Freibetrag von 24.500 €, mal 3,5 %: der Messbetrag, auf volle Euro abgerundet ([§ 11 GewStG](https://www.gesetze-im-internet.de/gewstg/__11.html), R 14.1 GewStR).
4. Messbetrag mal Hebesatz: die Gewerbesteuer.

## Weiter zur Einkommensteuer

Ein Teil der Gewerbesteuer wird bei der Einkommensteuer angerechnet. Schreib in die [Einkommensteuerdatei](einkommensteuerdatei.md) `"gewerbesteuer": { "ausDatei": true }` und häng beide Dateien an:

```sh
pnpm steuern est <einkommensteuerdatei> --anlage <buchungsdatei> --anlage <gewerbesteuerdatei>
```

Sind die Bescheide da, trag dort deren Werte ein.

## Freier Beruf oder Gewerbe?

Das entscheidet das Finanzamt, nicht dieses Programm. Worauf es ankommt, steht in [§ 15 Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__15.html), [§ 18 Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__18.html) und mit vielen Beispielen im [Einkommensteuer-Handbuch, H 15.6](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/b-Gewerbebetrieb-15-17/Paragraf-15/inhalt.html).

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `mehrereGemeinden` | Der Betrieb hatte in diesem Jahr Räume, Lager, Werkstätten oder andere feste Orte in mehr als einer Gemeinde, auch nur zeitweise. Dazu zählen ein Umzug in eine andere Gemeinde und Baustellen über sechs Monate. Die Steuer wird dann aufgeteilt (§ 28 GewStG, § 12 AO). |
| `ausland` | Der Betrieb hat einen festen Ort im Ausland (§ 9 Nr. 3 GewStG). |
| `mehrereBetriebe` | Du hast mehrere Betriebe, oder in der Buchungsdatei stecken auch freiberufliche Einkünfte. Ob das ein Betrieb ist oder mehrere, ist oft eine Frage des Einzelfalls (R 2.4 GewStR). |
| `beteiligungen` | Zum Betrieb gehören Anteile an anderen Firmen, z. B. an einer GmbH, GbR oder KG (§ 8 Nr. 5 und 8, § 9 Nr. 2 und 2a GewStG). |
| `stilleBeteiligungOderRente` | Am Betrieb ist jemand still beteiligt, oder der Betrieb zahlt eine Rente oder dauernde Last, z. B. für den Kauf des Betriebs (§ 8 Nr. 1 Buchst. b und c GewStG). |
| `grundbesitz` | Ein eigenes Grundstück, ein Gebäude oder ein Teil davon gehört zum Betrieb (§ 9 Nr. 1 GewStG). Auch die EÜR dafür rechnet das Programm nicht. |
| `fahrzeuge` | Der Betrieb hat ein Fahrrad, einen Lastwagen oder ein anderes Fahrzeug geleast oder auf Dauer gemietet, das nicht unter „fahrzeuge“ in der Buchungsdatei steht. Ein geleastes Auto mit der Kategorie „kfzLeasing“ zählt hier nicht. Ein kurz gemieteter Wagen, z. B. auf einer Dienstreise, zählt hier nicht: Er gehört in „mietfahrzeuge“. |
| `hausgewerbe` | Du arbeitest als Hausgewerbetreibender zu Hause für andere Firmen (§ 11 Abs. 3 GewStG). |
| `reisegewerbe` | Du hast nur ein Reisegewerbe, z. B. mit Reisegewerbekarte (§ 35a GewStG). |
| `befreiung` | Der Betrieb oder ein Teil davon kann von der Gewerbesteuer befreit sein, z. B. kleine Solaranlagen, Pflege oder Unterricht (§ 3 GewStG). |
| `betriebsende` | Der Betrieb oder ein Teil davon wurde in diesem Jahr verkauft, verpachtet, aufgegeben oder für längere Zeit eingestellt (R 2.6, R 7.1 Abs. 3 GewStR). |
| `uebernommen` | Du hast den Betrieb oder einen Teil davon in diesem Jahr gekauft, geerbt oder geschenkt bekommen, oder die Rechtsform hat gewechselt (§ 2 Abs. 5 GewStG). |
| `kostenVorEroeffnung` | In der Buchungsdatei stehen Kosten aus der Zeit vor der Eröffnung. Bei der Gewerbesteuer zählen sie nicht (H 2.5 (1) GewStH). |
| `erstattungen` | Du hast Zinsen, Mieten oder Lizenzen zurückbekommen, die in einem früheren Jahr den Gewerbeertrag erhöht haben (R 7.1 Abs. 1 GewStR). |
| `besondereSpenden` | Es gibt Spenden in das Vermögen einer Stiftung, oder aus einem früheren Jahr sind Spenden übrig, die noch nicht abgezogen sind (§ 9 Nr. 5 Satz 8 und 9 GewStG). |

<!-- fragen:ende -->
