# Die Lohnsteuerdatei

Für die Lohnsteuer-Anmeldung ([§ 41a EStG](https://www.gesetze-im-internet.de/estg/__41a.html)) 2026 und 2027. Die Summen kommen aus deinem Lohnprogramm oder Lohnbüro. Das Programm prüft sie, sagt, wie oft du anmeldest und bis wann, und nennt Zeile und Kennzahl. Fertiges Beispiel: [`lohnsteuer-2027.json`](../beispiel/lohnsteuer-2027.json).

```sh
pnpm steuern lohnsteuer <datei> --zeitraum 2027-Q1          # auch 2027-03 oder 2027
pnpm steuern lohnsteuer <datei> --zeitraum 2027-Q1 --json   # zur Weiterverarbeitung
```

Viele Lohnprogramme senden die Anmeldung selbst. Dann dient das Ergebnis nur zum Vergleichen. Melde nicht doppelt.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`. Gibt es keinen, `"0,00"`.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-lohnsteuer/1"` |
| `arbeitgeber` | Name des Betriebs oder der Firma |
| `jahr` | 2026 oder 2027 |
| `betriebSeit` | Tag, an dem der Betrieb eröffnet wurde |
| `lohnSeit` | Tag, seit dem du Lohn abrechnest, auch für Minijobs. Gab es danach ein ganzes Kalenderjahr ohne Lohn, der erste Tag nach dieser Pause |
| `lohnsteuerVorjahr` | Lohnsteuer des ganzen Vorjahres, einbehalten und pauschal, ohne Soli und Kirchensteuer. `null`, wenn der Betrieb erst in diesem Jahr eröffnet wurde. Gab es ihn schon, aber noch keinen Lohn: `"0,00"` |
| `lohnsteuerErsterVollerMonat` | nur, wenn `lohnSeit` in diesem Jahr liegt: Lohnsteuer des ersten vollen Kalendermonats ab diesem Tag. `null`, solange sie nicht feststeht, und in allen anderen Fällen |
| `rhythmusLautFinanzamt` | `"monat"`, `"quartal"` oder `"jahr"`, wenn das Finanzamt etwas mitgeteilt hat, sonst `null` |
| `anmeldungen` | je Zeitraum ein Eintrag, siehe unten |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

## `anmeldungen`

| Feld | Bedeutung |
| --- | --- |
| `zeitraum` | `"2027-03"`, `"2027-Q1"` oder `"2027"` |
| `berichtigt` | `true`, wenn du eine abgegebene Anmeldung änderst |
| `arbeitnehmer` | Zahl der Beschäftigten, auch Aushilfen, Minijobs und angestellte Geschäftsführer |
| `lohnsteuer` | Lohnsteuer nach Steuerklasse |
| `pauschaleLohnsteuer` | pauschale Lohnsteuer, z. B. 25 % für eine Betriebsfeier. **Nicht** die 2 % für Minijobs: Die gehen an die Minijob-Zentrale |
| `pauschaleLohnsteuer37b` | pauschale Steuer für Geschenke und Sachzuwendungen (§ 37b EStG) |
| `solidaritaetszuschlag` | Soli |
| `kirchensteuerEvangelisch`, `kirchensteuerKatholisch` | einbehaltene Kirchensteuer |
| `kirchensteuerPauschal` | pauschale Kirchensteuer |
| `gesamt` | Gesamtbetrag laut Lohnprogramm. Weicht die Summe ab, bricht das Programm ab |
| `bisherGesamt` | nur mit `"berichtigt": true`: Gesamtbetrag der letzten Anmeldung für diesen Zeitraum |

## So rechnet das Programm

- **Wie oft:** Lohnsteuer im Vorjahr bis 1.080 € einmal im Jahr, bis 5.000 € jedes Quartal, darüber jeden Monat. Gab es den Betrieb nur einen Teil des Vorjahres, wird auf ein Jahr umgerechnet. Ob nach Monaten oder Tagen, steht nicht im Gesetz. Kommt es darauf an, bricht das Programm ab, bis du beim Finanzamt gefragt hast.
- **Erster Lohn in einem älteren Betrieb:** Das Gesetz fragt nach der Betriebsstätte, in der Lohn ermittelt wird ([§ 41 Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__41.html)), die Anleitung zum Formular nach dem Betrieb. Führt beides zu verschiedenen Zeiträumen, bricht das Programm ab. Frag das Finanzamt und trag die Antwort bei `rhythmusLautFinanzamt` ein.
- **Bis wann:** zehn Tage nach dem Zeitraum, am Wochenende oder Feiertag am nächsten Werktag. Eine Dauerfristverlängerung gibt es nicht.
- **Betrag:** alles zusammen. Beträge unter 1 € erhebt das Finanzamt nicht.

Ob die Lohnsteuer je Person stimmt, prüft das Programm nicht. Es findet nur Beträge, die nicht sein können, z. B. mehr als 5,5 % Soli.

## Danach buchen

Wie Lohn und Lohnsteuer in die Buchungsdatei kommen, steht unter [Löhne buchen](buchungsdatei.md#löhne-buchen). Noch keine Steuerberatung hat diesen Teil gegengelesen.
