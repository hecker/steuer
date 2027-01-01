---
titel: "Umsatzsteuer verproben: Voranmeldungen mit den Konten abgleichen"
suchtitel: "Umsatzsteuerverprobung: so geht es, mit Beispiel"
beschreibung: "Stimmen Voranmeldungen, Konten und Zahlungen überein? So verprobst du die Umsatzsteuer deiner GmbH, findest Unterschiede und berichtigst sie."
kurz: "Bei der Umsatzsteuerverprobung vergleichst du je Zeitraum drei Beträge: was auf den Steuerkonten steht, was nach den Buchungen zu melden war und was du gemeldet hast. Jeder Unterschied braucht einen Grund, zum Beispiel eine Anzahlung oder Runden. Hast du zu wenig Steuer gemeldet, musst du das sofort berichtigen."
reihe: 44
veroeffentlicht: "2027-01-02"
geaendert: "2027-01-02"
geprueft: "2027-01-02"
lage: [gmbh-holding, finanzamt]
stichworte: [umsatzsteuer, voranmeldung, jahresabschluss]
quellen:
  - text: "§ 22 UStG: Aufzeichnungen"
    url: https://www.gesetze-im-internet.de/ustg_1980/__22.html
  - text: "§ 13 UStG: wann die Steuer entsteht"
    url: https://www.gesetze-im-internet.de/ustg_1980/__13.html
  - text: "§ 15 UStG: wann Vorsteuer zählt"
    url: https://www.gesetze-im-internet.de/ustg_1980/__15.html
  - text: "§ 17 UStG: wenn sich der Preis ändert"
    url: https://www.gesetze-im-internet.de/ustg_1980/__17.html
  - text: "§ 18 UStG: Voranmeldung und Jahreserklärung"
    url: https://www.gesetze-im-internet.de/ustg_1980/__18.html
  - text: "§ 153 AO: Fehler berichtigen"
    url: https://www.gesetze-im-internet.de/ao_1977/__153.html
  - text: "§ 168 AO: Erklärung wirkt wie ein Bescheid"
    url: https://www.gesetze-im-internet.de/ao_1977/__168.html
---

## Beispiel mit erfundenen Zahlen

Eine GmbH verkauft Lampen und meldet jedes Quartal. Im zweiten Quartal 2026 vergisst sie in der Voranmeldung eine Rechnung über 285 Euro Umsatzsteuer. In den Büchern steht sie.

| Zweites Quartal 2026, in Euro | Steuer | Vorsteuer | Zu zahlen |
| --- | --- | --- | --- |
| Laut Konten | | | 6.213,00 |
| Nach den Buchungen | 11.400,00 | 5.187,00 | 6.213,00 |
| Gemeldet | 11.400,00 | 4.902,00 | 6.498,00 |
| **Unterschied** | | **285,00** | **285,00** |

Der Unterschied liegt nur bei der Vorsteuer, und genau eine Buchung hat diesen Betrag: die Rechnung für den Jahresabschluss 2025. Die GmbH hat 285 Euro zu viel gemeldet und holt sie mit einer berichtigten Voranmeldung zurück.

**Mit deinen Zahlen rechnen:** Die Buchungen kommen aus `pnpm steuern buecher beispiel/gmbh-2026.json --angaben beispiel/gmbh-abschluss-2026.json --zeige umsatzsteuer`. In der Beispieldatei passen alle vier Quartale. Änderst du dort beim zweiten Quartal den Betrag auf 6498,00 und die Kennzahl 66 auf 4902,00, nennt das Programm die vergessene Rechnung. Der Befehl ist für GmbH, UG und Holding. So [liest du das Ergebnis](https://github.com/hecker/steuer/blob/main/docs/buecher.md#umsatzsteuer). Was das Programm nicht kann, steht in [Was geht nicht](https://github.com/hecker/steuer/blob/main/docs/was-geht-nicht.md). Mit einer KI im Terminal hilft die [Anleitung zu den Büchern](https://github.com/hecker/steuer/blob/main/.agents/skills/buecher/SKILL.md).

## Schritt für Schritt

1. **Alle Meldungen holen.** Du brauchst jede abgegebene [Voranmeldung](/ratgeber/umsatzsteuer-voranmeldung-selber-machen) des Jahres, auch die berichtigten.
2. **Je Zeitraum vergleichen.** Stell Steuer und Vorsteuer getrennt neben die Konten. Vergleichst du nur den Betrag am Ende, können sich zwei Fehler aufheben.
3. **Unterschiede erklären.** Die häufigen Gründe stehen in der Tabelle unten.
4. **Zahlungen prüfen.** Zu jeder Meldung gehört eine Zahlung oder Erstattung auf dem Bankkonto. Die vom letzten Quartal kommt meist erst im neuen Jahr und steht am 31. Dezember noch offen auf dem Konto.
5. **Das Jahr prüfen.** Die Jahreserklärung muss zu den Buchungen des ganzen Jahres passen.

Am besten machst du das vor dem Jahresabschluss und vor der Jahreserklärung.

## Unterschiede, die einen Grund haben

| Grund | Was passiert |
| --- | --- |
| Ist-Versteuerung | Das Konto zeigt die Steuer mit der Leistung, gemeldet wird sie mit der Zahlung |
| Anzahlung | Die Steuer zählt ab der Zahlung, nicht erst ab der Leistung |
| Rechnung kommt später | Vorsteuer zählt erst, wenn Leistung und Rechnung da sind |
| Gutschrift oder Nachlass | zählt, wenn sich der Preis ändert oder Geld zurückfließt |
| Runden | Die Meldung rechnet mit vollen Euro, das Konto mit Cent |
| Sonder&shy;voraus&shy;zahlung | wird in der letzten Meldung abgezogen, mehr bei der [Dauerfrist](/ratgeber/dauerfristverlaengerung-sondervorauszahlung) |

## Wenn etwas nicht passt

Such zuerst nach einer Buchung mit genau diesem Steuerbetrag. Sie kann fehlen, doppelt sein oder im falschen Zeitraum stehen. Auch die Bücher können falsch sein, nicht nur die Meldung.

War die Meldung falsch und die Steuer zu niedrig, musst du das unverzüglich berichtigen. Schick dafür dieselbe Voranmeldung noch einmal, mit dem Haken „Berichtigte Anmeldung“.

## Häufige Fehler

- **Den Unterschied ausbuchen.** Dann ist er weg, aber nicht erklärt. Bei einer Prüfung fällt er wieder auf.
- **Nur die Summe vergleichen.** Auch Steuer auf [Software aus dem Ausland](/ratgeber/reverse-charge-software-ausland) fällt dabei nicht auf, weil sich Steuer und Vorsteuer ausgleichen.
- **Die Zahlung vom Januar dem falschen Jahr zuordnen.** Sie gehört zum letzten Quartal des Vorjahres.

## Wann du Hilfe holen solltest

Wenn du Unterschiede aus früheren Jahren findest, größere Beträge zu wenig gemeldet hast oder schon eine Umsatzsteuerprüfung angekündigt ist.
