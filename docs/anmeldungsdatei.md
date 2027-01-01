# Die Anmeldungsdatei

Eine JSON-Datei für ein neues Unternehmen. Daraus füllt das Programm den **Fragebogen zur steuerlichen Erfassung** Feld für Feld vor, nennt die Frist und sagt, wie du zur Umsatzsteuer-Identifikationsnummer kommst und was zu tun ist, wenn sie nicht kommt. Fertige Beispiele: [`beispiel/anmeldung-2027.json`](../beispiel/anmeldung-2027.json) (Laden) und [`beispiel/anmeldung-ug-2026.json`](../beispiel/anmeldung-ug-2026.json) (UG).

```sh
pnpm steuern anmeldung <datei>               # Frist, Felder, nächste Schritte
pnpm steuern anmeldung <datei> --json        # zur Weiterverarbeitung
pnpm steuern anmeldung <datei> --schreiben   # Schreiben, wenn Steuernummer oder USt-IdNr. fehlen
```

Du überträgst die Felder selbst in „Mein ELSTER“. Das Programm sendet nichts.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **Schätzungen** sind deine. Nach dem Gewinn setzt das Finanzamt Vorauszahlungen fest.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-anmeldung/1"` |
| `name` | Name des Betriebs, bei GmbH und UG genau wie im Gesellschaftsvertrag |
| `art` | `"einzelunternehmen"` (Gewerbe), `"freiberufler"`, `"gmbh"` oder `"ug"` |
| `taetigkeit` | was du machst, kurz und genau |
| `beginn` | erster Tag der Tätigkeit, 2026 oder 2027. Vorbereitungen zählen mit, z. B. Räume mieten oder Ware kaufen |
| `gesellschaft` | nur GmbH und UG: `notartermin` und `eintragung` (Handelsregister, `null`, solange sie fehlt) |
| `gewinnermittlung` | nur Einzelunternehmen und freie Berufe: `"euer"` oder `"bilanz"` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

## Schätzungen

| Feld | Bedeutung |
| --- | --- |
| `umsatz` | `jahr`: vom Beginn bis 31.12., `folgejahr`: das ganze nächste Jahr. Ohne Umsatzsteuer |
| `gewinn` | dieselben zwei Zeiträume, vor Steuern. Ein Verlust mit Minus |

## `umsatzsteuer`

| Feld | Bedeutung |
| --- | --- |
| `art` | `"kleinunternehmer"` oder `"normal"` |
| `nurSteuerfreieUmsaetze` | `true`, wenn alle Umsätze nach § 4 UStG steuerfrei sind und du keine Vorsteuer abziehst, z. B. Heilbehandlungen. Die Kleinunternehmer-Regelung ist damit nicht gemeint |
| `erwarteteSteuer` | Umsatzsteuer minus Vorsteuer vom Beginn bis 31.12., bei einem Überschuss mit Minus |
| `versteuerung` | nur bei `"normal"`: `"ist"` (Steuer, wenn der Kunde zahlt, nur auf Antrag) oder `"soll"` (Steuer mit der Leistung) |

Für die Ist-Versteuerung zählt im ersten Jahr `umsatz.jahr`, ohne Umrechnung auf zwölf Monate. Über 800.000 € bricht das Programm ab, außer bei freien Berufen mit EÜR.

## `ustId`

| Feld | Bedeutung |
| --- | --- |
| `brauche` | `true`, wenn du eine USt-IdNr. brauchst, z. B. für Geschäfte mit Firmen in anderen EU-Ländern |
| `fragebogenAbgeschickt` | Tag, an dem du den Fragebogen abgeschickt hast, oder `null` |
| `steuernummerErhalten` | `true`, sobald die Steuernummer für den Betrieb da ist |
| `antragBzst` | Tag deines eigenen Antrags beim Bundeszentralamt für Steuern, oder `null` |

Ändere diese vier Felder, sobald etwas passiert, und rechne neu. Die nächsten Schritte und das Schreiben passen sich an.

| Stand | Schreiben |
| --- | --- |
| Fragebogen noch nicht abgeschickt | keins, im Fragebogen ankreuzen |
| abgeschickt, keine Steuernummer | Nachfrage beim Finanzamt |
| Steuernummer da, kein eigener Antrag | Antrag beim Bundeszentralamt für Steuern |
| Antrag gestellt, keine Nummer | Nachfrage beim Finanzamt, ob es die Daten weitergegeben hat |

## `beschaeftigte`

`null`, wenn du keine hast. Bei GmbH und UG zählt ein angestellter Geschäftsführer mit.

| Feld | Bedeutung |
| --- | --- |
| `anzahl`, `davonMinijobs`, `davonFamilie` | Zahl der Menschen |
| `beginn` | ab wann du Lohn zahlst |
| `lohnsteuerErsterMonat` | Lohnsteuer im ersten vollen Monat, ohne die 2 % Pauschsteuer für Minijobs. Daraus folgt, wie oft du sie anmeldest |
