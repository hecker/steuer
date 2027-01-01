# Die Einkommensteuerdatei

Für die Einkommensteuer 2025 oder 2026 von Alleinstehenden, die nur von einem eigenen Betrieb leben, als Freiberufler oder mit Gewerbe.

Gebraucht werden zwei Dateien:

1. die normale [Buchungsdatei](buchungsdatei.md) für das ganze Jahr. Daraus kommt der Gewinn, du tippst ihn nicht neu
2. die Einkommensteuerdatei mit allem Privaten: Vorsorge, Spenden, Kirchensteuer, Vorauszahlungen

Fertiges Beispiel: [`maklerin-2025.json`](../beispiel/maklerin-2025.json) und [`maklerin-einkommensteuer-2025.json`](../beispiel/maklerin-einkommensteuer-2025.json). Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

```sh
pnpm steuern est <buchungsdatei> --angaben <einkommensteuerdatei>         # zum Lesen
pnpm steuern est <buchungsdatei> --angaben <einkommensteuerdatei> --json  # zur Weiterverarbeitung
```

## Felder

Beträge stehen in Anführungszeichen, z. B. `"1234,56"`. Jedes Feld ist Pflicht. Gibt es nichts, `"0,00"` eintragen. Es zählt, was in diesem Jahr gezahlt wurde.

| Feld | Bedeutung |
| --- | --- |
| `format`, `jahr` | `"steuern-einkommensteuer/1"`, dasselbe Jahr wie die Buchungsdatei |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Namen stehen im Beispiel, die Bedeutung in [`format.ts`](../packages/rechenkern/src/einkommensteuer/format.ts) |
| `kirchensteuerpflichtig` | `true`, wenn du in der Kirche bist. Die Kirchensteuer selbst rechnet das Programm nicht |
| `altersvorsorge` | `gesetzlicheRente`, `versorgungswerk`, `basisrente` (Rürup). Nur eigene Beiträge |
| `krankenversicherung` | siehe unten |
| `pflegeversicherung` | `beitraege` und `erstattet`, nur die Pflichtversicherung |
| `krankheitskostenAnspruch` | `true`, wenn andere einen Teil deiner Krankheitskosten oder Beiträge steuerfrei tragen, z. B. Beihilfe. Dann ist der Höchstbetrag niedriger |
| `weitereVorsorge` | `arbeitslosigkeit`, `erwerbsunfaehigkeit` (nur eigenständige Verträge), `unfallHaftpflichtRisikoleben`. Keine Sachversicherungen wie Hausrat |
| `spenden` | Spenden und Mitgliedsbeiträge an gemeinnützige Empfänger in Deutschland, mit Bestätigung |
| `kirchensteuer` | `gezahlt` und `erstattet` in diesem Jahr, auch für andere Jahre. Nicht die Kirchensteuer, die eine Bank auf Zinsen einbehält |
| `gewerbesteuer` | `null` bei Freiberuflern, sonst siehe unten |
| `vorauszahlungen` | `einkommensteuer` und `solidaritaetszuschlag` für dieses Jahr, laut Vorauszahlungsbescheid und bezahlt |

Was schon als Betriebsausgabe in der Buchungsdatei steht, z. B. die Berufshaftpflicht, gehört nicht noch einmal hierher.

### `krankenversicherung`

| Feld | Bedeutung |
| --- | --- |
| `art` | `gesetzlich` oder `privat` |
| `beitraege` | gesetzlich: die Beiträge laut Bescheinigung, mit Zusatzbeitrag. Privat: **nur der Basisschutz** laut Bescheinigung |
| `erstattet` | zurückgezahlte Beiträge, bei gesetzlich auch Prämien der Kasse laut Bescheinigung |
| `krankengeld` | nur bei gesetzlich: `true`, wenn der Beitrag einen Anspruch auf Krankengeld einschließt. Dann zählen 4 % nicht zum Basisschutz |
| `wahlleistungen` | alles darüber hinaus: Chefarzt, Zahnzusatz, Krankentagegeld, abzüglich Erstattungen |

### `gewerbesteuer`

Sind beide Bescheide da, trag ihre Werte ein:

```json
"gewerbesteuer": { "messbetrag": "1792,00", "zuZahlen": "7347,20" }
```

Fehlen sie noch, schätzt das Programm aus Gewinn und Hebesatz der Gemeinde:

```json
"gewerbesteuer": { "hebesatz": 410, "hinzurechnungenOderKuerzungen": false }
```

`hinzurechnungenOderKuerzungen` ist `true`, wenn der Betrieb zusammen mehr als 200.000 € Zinsen, Mieten und Lizenzen im Jahr hat, ein eigenes Grundstück oder Spenden. Dann braucht es die Bescheide.

## Wie gerundet wird

Jeder Betrag wird zu deinen Gunsten auf volle Euro gerundet, so wie es die amtliche Anleitung für die Formulare erlaubt: Gewinn und Erstattungen ab, Beiträge und Spenden auf. Das Finanzamt kann einzelne Beträge um einen Euro anders runden.

## Was geprüft ist

- **Tarif und Soli:** je 15 Einkommen für 2025 und 2026 mit dem [Rechner des Bundesfinanzministeriums](https://www.bmf-steuerrechner.de) verglichen, alle gleich. Die Abzüge davor rechnet jener Rechner nicht, sie sind von Hand nachgerechnet.
- **Zeilen und Kennzahlen:** für 2025 in den Anlagen Vorsorgeaufwand und Sonderausgaben. Anlage S, Anlage G und alle Zeilen für 2026 sind „offen“.
- Noch keine Steuerberatung hat diesen Teil gegengelesen.
