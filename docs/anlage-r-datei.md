# Die Datei für die Anlage R

Für Renten 2025 und 2026, bei denen der Prozentsatz nach dem Jahr des Beginns gilt: gesetzliche Rente, landwirtschaftliche Alterskasse, Versorgungswerk und Basisrente (Rürup). Je Person eine Datei. Die Einkommensteuer selbst rechnet `est`, mit dieser Datei als `--anlage`, siehe [Einkommensteuerdatei](einkommensteuerdatei.md).

**Pension oder Betriebsrente mit Lohnsteuerbescheinigung?** Sie gehört in die [Datei für die Anlage N](anlage-n-datei.md), nicht hierher.

Fertiges Beispiel: [`anlage-r-2025.json`](../beispiel/anlage-r-2025.json). Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

```sh
pnpm steuern anlage-r <datei>          # zum Lesen
pnpm steuern anlage-r <datei> --json   # zur Weiterverarbeitung
```

## Welcher Brief hilft

Die Deutsche Rentenversicherung verschickt auf Anfrage kostenlos die „Information über die Meldung an die Finanzverwaltung“. Dort stehen Rentenbetrag, Anpassungsbetrag und die Beiträge zur Kranken- und Pflegeversicherung für das Jahr. Der Kontoauszug reicht nicht: Dort kommt die Rente erst nach Abzug der Beiträge an. Andere Träger schicken eine eigene Mitteilung.

## Felder

Beträge stehen in Anführungszeichen, z. B. `"1234,56"`, Tage als `JJJJ-MM-TT`. Jedes Feld ist Pflicht, wenn nicht anders gesagt. Alles Unbekannte bricht ab.

| Feld | Bedeutung |
| --- | --- |
| `format`, `jahr` | `"steuern-anlage-r/1"`, 2025 oder 2026 |
| `name` | Name der Person, genau wie in der Einkommensteuerdatei |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen) |
| `renten` | je Rente ein Eintrag, siehe unten |
| `werbungskosten` | Kosten zur Rente, z. B. Rentenberatung, ohne Gewerkschaft. Ohne Kosten `"0,00"`, dann zählt der Pauschbetrag von 102 € |
| `gewerkschaft` | darf fehlen: Beitrag zur Gewerkschaft im Ruhestand. Ab 2026 zählt er zusätzlich zum Pauschbetrag. Nur an einer Stelle eintragen, hier oder in der Datei für die Anlage N |
| `vorsorge` | `kranken` und `pflege`: was der Rententräger von der Rente einbehalten hat, auch der Zusatzbeitrag. `erstattet`: zurückgezahlte Beiträge. `zuschuss`: steuerfreier Zuschuss des Rententrägers, wenn du die Krankenversicherung selbst zahlst |

### `renten`

| Feld | Bedeutung |
| --- | --- |
| `name` | z. B. `"Altersrente"`, jeder Name nur einmal |
| `art` | `gesetzlich`, `landwirtschaft`, `versorgungswerk` oder `basisrente` |
| `beginn` | Beginn der Rente laut Bescheid, nicht der Tag der ersten Zahlung |
| `rentenbetrag` | die Rente im ganzen Jahr, **vor** Abzug der Beiträge und ohne Zuschuss zur Krankenversicherung |
| `anpassungsbetrag` | wie viel davon auf Rentenerhöhungen seit dem Jahr nach dem Beginn entfällt. Steht in der Mitteilung. Im Jahr des Beginns und im Jahr danach `"0,00"` |
| `vorhergehende` | `null`, oder `beginn` und `ende` einer früheren Rente aus derselben Versicherung, z. B. einer Erwerbsminderungsrente vor der Altersrente oder der Rente des Verstorbenen vor der Witwenrente |

Steuerfreies gehört nicht hinein: Renten der gesetzlichen Unfallversicherung und der Zuschlag aus der Grundrente.

## So wird gerechnet

- **Prozentsatz:** Er hängt vom Jahr des Beginns ab und bleibt für immer gleich: 50 % bis 2005, 83,5 % für 2025, 84 % für 2026 ([§ 22 Nr. 1 Satz 3 EStG](https://www.gesetze-im-internet.de/estg/__22.html)).
- **Erhöhungen:** Sie sind voll steuerpflichtig. Steuerpflichtig ist also (Rentenbetrag − Anpassungsbetrag) × Prozentsatz + Anpassungsbetrag.
- **Frühere Rente:** Folgt eine Rente auf eine andere, rückt der Beginn um deren Laufzeit nach vorn. Dann gilt der kleinere Prozentsatz. Eine frühere Rente, die vor 2005 endete, zählt nicht.
- **Kosten oder Pauschbetrag:** was höher ist, für alle Renten zusammen.

## Was abbricht

- private Rentenversicherung, private Berufsunfähigkeitsrente, VBL und andere Zusatzversorgung (Ertragsanteil)
- Riester, Pensionskasse, Pensionsfonds und Direktversicherung (Anlage R-AV/bAV)
- Renten aus dem Ausland
- Nachzahlungen für mehrere Jahre, Kapitalauszahlungen, Sterbegeld und zurückgezahlte Renten
- Öffnungsklausel, mehrere frühere Renten, eine Teilung wegen Scheidung nach dem Beginn
- eine gesetzliche Rente ohne `anpassungsbetrag` ab dem dritten Jahr: Sonst bliebe zu viel steuerfrei
- eine frühere Rente mit angefangenen Monaten, wenn davon der Prozentsatz abhängt

## Ergebnis

`steuerpflichtigCent` ist der steuerpflichtige Teil, `einkuenfteCent` sind die Einkünfte nach dem Abzug. Die Zeilen für 2025 stammen aus einem Nachdruck des amtlichen Vordrucks. Für 2026 haben wir ihn noch nicht gefunden, dort steht „offen“.

Die Regeln sind mit den Beispielen im [BMF-Schreiben vom 19.08.2013](https://lsth.bundesfinanzministerium.de/lsth/2025/B-Anhaenge/Anhang-03/II/inhalt.html) geprüft, und mit erfundenen Zahlen mit dem [Alterseinkünfte-Rechner](https://www.lfst.bayern.de/steuerinfos/steuerberechnung/alterseinkuenfte-rechner) des Bayerischen Landesamts für Steuern. Noch keine Steuerberatung hat diesen Teil gegengelesen.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `privateRente` | Rente aus einer privaten Rentenversicherung, private Berufsunfähigkeitsrente oder Rente einer Zusatzversorgung wie VBL oder ZVK. Dort zählt der Ertragsanteil oder eine andere Regel. |
| `riesterOderBetrieblich` | Leistungen aus Riester, Pensionskasse, Pensionsfonds oder Direktversicherung (Leistungsmitteilung nach § 22 Nr. 5 EStG, Anlage R-AV/bAV). Eine Betriebsrente auf einer Lohnsteuerbescheinigung gehört in die Datei zur Anlage N und ist hier kein Ja. |
| `ausland` | Rente aus dem Ausland oder ein Wohnsitz im Ausland. |
| `nachzahlung` | Nachzahlung für mehrere frühere Jahre, Kapitalauszahlung, Abfindung oder Sterbegeld. |
| `rueckzahlung` | Du musstest Rente aus einem früheren Jahr zurückzahlen. |
| `oeffnungsklausel` | Dein Versorgungsträger hat einen Prozentsatz für die Öffnungsklausel bescheinigt. |
| `wiederaufgelebt` | Witwen- oder Witwerrente, die nach dem Ende einer neuen Ehe wieder gezahlt wird. |
| `mehrereVorherige` | Einer Rente gingen mehr als eine andere Rente aus derselben Versicherung voraus. |
| `versorgungsausgleich` | Die Rente wurde nach dem Beginn wegen einer Scheidung geteilt. |

<!-- fragen:ende -->
