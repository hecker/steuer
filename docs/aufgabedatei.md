# Die Aufgabedatei

Für das letzte Jahr eines Einzelunternehmens oder einer freiberuflichen Tätigkeit, wenn du ganz aufhörst und niemand weitermacht. Das geht für 2026. Die Zahlen kommen aus der [Buchungsdatei](buchungsdatei.md), hier steht, was zum Aufhören gehört. Fertiges Beispiel: [`beispiel/aufgabe-2026.json`](../beispiel/aufgabe-2026.json) mit [`beispiel/fotostudio-2026.json`](../beispiel/fotostudio-2026.json).

```sh
pnpm steuern aufgabe <buchungsdatei> --angaben <aufgabedatei>              # Gewinne, Umsatzsteuer, Abmeldungen, Fristen
pnpm steuern aufgabe <buchungsdatei> --angaben <aufgabedatei> --schreiben  # Brief an das Finanzamt
pnpm steuern aufgabe <buchungsdatei> --angaben <aufgabedatei> --json       # zur Weiterverarbeitung
```

Eine GmbH oder UG wird aufgelöst, dafür gibt es die [Liquidationsdatei](liquidationsdatei.md). Den Wechsel vom Einzelunternehmen in eine GmbH erklärt [diese Seite](steuerwissen/einzelunternehmen-in-gmbh-umwandeln-2026.md). Gerechnet wird er nicht.

## Zuerst die Buchungsdatei

- **Alles, was zum Betrieb gehört, steht als `anlage` in der Datei,** auch wenn es längst abgeschrieben ist. Möbel, Kamera und Rechner haben noch einen Wert, auch wenn in den Büchern 0 € steht.
- **Jede Anlage braucht einen `abgang`:** verkauft, behalten (`entnahme`), weggeworfen (`verschrottung`) oder `verlust`.
- **Offene Rechnungen** haben `"zahlungsdatum": null`, bei Kunden und bei eigenen Ausgaben.
- **`ende` bleibt weg,** bis wirklich alles bezahlt ist. In der Umsatzsteuer bist du so lange noch Unternehmer. Dann trägst du den Tag der letzten Zahlung ein, nicht den Tag der Aufgabe.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-aufgabe/1"` |
| `jahr` | 2026, wie in der Buchungsdatei |
| `aufgabe` | Tag, an dem das letzte Wichtige verkauft oder ins Private genommen war |
| `gegenstaende` | Liste, ein Eintrag für jede Anlage, die in diesem Jahr weggegangen ist, siehe unten |
| `kosten` | Liste mit `{"id": "…"}`: Ausgaben aus der Buchungsdatei, die nur wegen des Aufhörens anfielen, z. B. Räumung, Anzeige für den Verkauf oder Miete, die nach der Aufgabe nur wegen der Kündigungsfrist weiterläuft. Sonst `[]`. Miete über den Tag der Aufgabe hinweg teilst du in der Buchungsdatei in zwei Buchungen: bis zu diesem Tag und danach |
| `vollstaendig` | `true`, wenn wirklich alle Dinge des Betriebs in der Buchungsdatei stehen |
| `umsatzsteuerVorjahreOffen` | Umsatzsteuer früherer Jahre, die du noch zahlen musst und die nicht in der Buchungsdatei steht. Bekommst du Geld zurück, mit Minus. Sonst `"0,00"` |
| `hatPersonal` | `true`, wenn du Beschäftigte hast oder in diesem Jahr hattest |
| `freibetrag` | `geburtstag`, `dauerndBerufsunfaehig` und `schonGenutzt`: Hast du den Freibetrag nach § 16 Abs. 4 EStG schon einmal bekommen? |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

**Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`. Alles Unbekannte bricht ab, auch ein Tippfehler im Feldnamen.

### `gegenstaende`

| Feld | Bedeutung |
| --- | --- |
| `id` | `id` der Anlage in der Buchungsdatei |
| `zu` | `"aufgabe"`, wenn das Ding nur wegging, weil du aufhörst. `"laufend"`, wenn du es auch sonst verkauft hättest, z. B. eine alte Kamera im Frühjahr |
| `gemeinerWert` | nur bei `"aufgabe"` und behaltenen Dingen: Für wie viel könntest du es gebraucht verkaufen, ohne Umsatzsteuer? |

Bei behaltenen Dingen gibt es drei Werte, oft sind sie gleich hoch: `teilwert` und `einkaufspreis` in der Buchungsdatei und hier `gemeinerWert`. Der Einkaufspreis ist die Grundlage für die Umsatzsteuer, der gemeine Wert für den Gewinn.

## So rechnet das Programm

1. **Laufender Gewinn:** die EÜR ohne das, was zur Aufgabe gehört.
2. **Übergang:** In der EÜR zählt Geld erst, wenn es fließt. Beim Aufhören rechnet das Finanzamt so, als hättest du kurz vorher zur Bilanz gewechselt (R 4.5 Abs. 6 EStR). Offene Rechnungen an Kunden kommen dazu, offene Ausgaben und offene Umsatzsteuer gehen ab.
3. **Gewinn aus der Aufgabe:** Verkaufspreis oder gemeiner Wert, minus Restbuchwert, minus Kosten der Aufgabe ([§ 16 Abs. 2 und 3 EStG](https://www.gesetze-im-internet.de/estg/__16.html), für freie Berufe über [§ 18 Abs. 3 EStG](https://www.gesetze-im-internet.de/estg/__18.html)).
4. **Freibetrag:** bis 45.000 €, ab 55 Jahren oder bei dauernder Berufsunfähigkeit, einmal im Leben und nur auf Antrag. Über 136.000 € Gewinn wird er kleiner. Der 55. Geburtstag muss vor dem Ende der Auflösung liegen. Später im selben Jahr reicht nicht ([BMF vom 20.12.2005, Abschnitt IV](https://esth.bundesfinanzministerium.de/esth/2025/B-Anhaenge/Anhang-16/XII/inhalt.html)).
5. **Umsatzsteuer auf behaltene Dinge:** nur, wenn du beim Kauf Vorsteuer abziehen durftest. Kleinunternehmer zahlen keine.

Bei der Gewerbesteuer zählt der laufende Gewinn mit dem Übergang, der Gewinn aus der Aufgabe nicht (R 7.1 Abs. 3 GewStR).

## Offen

- In welche Zeilen der Anlagen EÜR, G oder S die beiden Gewinne gehören, haben wir nicht an einer amtlichen Quelle geprüft. Frag das Finanzamt.
- Ob der gemeine Wert die Umsatzsteuer enthält, steht nirgends ausdrücklich. Das Programm rechnet ohne und nennt den möglichen Unterschied.
- Ob laufende Kosten nach der Aufgabe, z. B. Miete bis zum Ende der Kündigungsfrist, den Gewinn aus der Aufgabe mindern oder nachträgliche Ausgaben sind (§ 24 Nr. 2 EStG), haben wir nicht amtlich belegt. Das Programm zieht sie beim Gewinn aus der Aufgabe ab und weist darauf hin.
- Ist dein 55. Geburtstag genau der Tag nach der Aufgabe, bleibt der Freibetrag offen.
