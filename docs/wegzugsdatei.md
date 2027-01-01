# Die Wegzugsdatei

Eine JSON-Datei je Umzug ins Ausland, für Menschen mit Anteilen an einer GmbH, UG oder AG. Beim Umzug besteuert Deutschland den Wertzuwachs dieser Anteile, als wären sie verkauft ([§ 6 AStG](https://www.gesetze-im-internet.de/astg/__6.html)). Fertiges Beispiel: [`beispiel/wegzug-2026.json`](../beispiel/wegzug-2026.json).

```sh
pnpm steuern wegzug <datei>          # Steuer, Raten, Rückkehr, Pflichten, Geschäftsleitung
pnpm steuern wegzug <datei> --json   # zur Weiterverarbeitung
```

Das Programm rechnet mit **deinem** Wert der Anteile und schätzt ihn nie. Es wendet kein Abkommen an und sendet nichts. Ausländische Einkünfte und im Ausland gezahlte Steuer (Anlage AUS) rechnet es nicht.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Prozente** stehen in Anführungszeichen: `"6,25"`. **Tage** haben die Form `JJJJ-MM-TT`.
- Was du nicht weißt oder nicht planst, ist `null`, wo es unten steht.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-wegzug/1"` |
| `name` | dein Name oder ein Kürzel |
| `umzug.letzterTag` | letzter Tag, an dem du noch eine Wohnung in Deutschland hast, 2025 bis 2027. Er bestimmt das Steuerjahr und alle Fristen |
| `umzug.land` | neues Land |
| `wohnzeiten` | Liste mit `von` und `bis`: wann du in Deutschland gewohnt hast, beide Tage zählen mit. Nötig sind die letzten zwölf Jahre. Die letzte Zeit endet am `letzterTag` |
| `rueckkehrregelGenutzt` | `true`, wenn bei dir schon einmal Wegzugsteuer weggefallen ist, weil du zurückgekommen bist |
| `einkommen` | siehe unten, oder `null`. Dann rechnet das Programm nur den Gewinn |
| `anteile` | je Firma ein Eintrag, siehe unten |
| `rueckkehr` | geplanter Tag der Rückkehr nach Deutschland, oder `null` |
| `bescheid` | Tag, an dem der Steuerbescheid bekannt gegeben ist, oder eine Annahme für den Ratenplan, oder `null` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

## `anteile`

Gehört dir eine Holding, zählt dein Anteil an der Holding, nicht die Firmen darunter. Ihr Wert steckt im Wert der Holding.

| Feld | Bedeutung |
| --- | --- |
| `gesellschaft` | Name der Firma |
| `sitz` | `"inland"` oder `"ausland"`, laut Gesellschaftsvertrag |
| `leitung` | Führst du das Tagesgeschäft? `"allein"`, `"mit-anderen"` oder `"nicht"` |
| `nennbetrag` und `stammkapital` | dein Anteil am Tag des Umzugs in Euro und das ganze Stammkapital, beides aus der Gesellschafterliste. So wird der Freibetrag auf den Cent genau |
| `anteil` | stattdessen geht auch der Anteil in Prozent, z. B. `"6,25"`. Nimm das nur, wenn die Zahl nicht gerundet ist: „33“ ist weniger als ein Drittel |
| `hoechsterAnteil` | dein höchster Anteil in Prozent in den letzten fünf Jahren, direkt und über andere Firmen zusammen. In den letzten fünf Jahren geschenkt oder geerbt: auch der höchste Anteil der Vorbesitzer |
| `ausEinbringung` | `true`, wenn du die Anteile für eingebrachte Anteile oder einen Betrieb bekommen hast, ohne damals den vollen Wert zu versteuern |
| `anschaffungskosten` | was du für die Anteile gezahlt hast, mit Notar und späteren Einlagen. Geschenkt oder geerbt: was der letzte Käufer vor dir gezahlt hat. Nach einem Anteilstausch zum Buchwert: die alten Anschaffungskosten |
| `wert` | Wert deiner Anteile am Tag des Umzugs, oder `null` |
| `wertGrundlage` | woher der Wert kommt, z. B. `"Gutachten vom 12.05.2026"`. Ohne Wert `null` |
| `vorbesitzer` | nur bei geschenkten oder geerbten Anteilen: alle Vorbesitzer bis zum letzten Kauf, je mit `name`, `wohnzeiten` in Deutschland und `rueckkehrregelGenutzt`. Sonst `[]` |

## `einkommen`

Für das Jahr des Umzugs. Bei Zusammenveranlagung für beide zusammen.

| Feld | Bedeutung |
| --- | --- |
| `zuVersteuern` | zu versteuerndes Einkommen in Deutschland **ohne** den Gewinn aus den Anteilen |
| `auslandNachUmzug` | Einkünfte nach dem Umzug, die Deutschland nicht besteuert. Sie erhöhen nur den Steuersatz ([§ 32b EStG](https://www.gesetze-im-internet.de/estg/__32b.html)) |
| `splitting` | `true` bei Zusammenveranlagung mit Ehe- oder Lebenspartner |
| `sonderfaelle` | `true` bei Verlusten, auch aus Vorjahren, Lohnersatz wie Elterngeld, Abfindung, Firmenverkauf oder Anteilen des Partners, der mit umzieht. Dann bricht das Programm ab, und du setzt `einkommen` auf `null` |

## So rechnet das Programm

1. **Trifft es dich?** Mindestens 1 % an einer Firma in den letzten fünf Jahren, und mindestens sieben der letzten zwölf Jahre in Deutschland gewohnt.
2. **Gewinn je Firma:** Wert minus Anschaffungskosten. Ein Verlust zählt nicht.
3. **60 %** davon sind steuerpflichtig, minus Freibetrag von höchstens 9.060 € für 100 % der Firma. Über 36.100 € sinkt er ([§ 17 Abs. 3 EStG](https://www.gesetze-im-internet.de/estg/__17.html), R 17 Abs. 9 EStR).
4. **Steuer:** Einkommensteuer und Soli mit dem Gewinn minus dieselbe Steuer ohne ihn. Für 2027 gilt nach heutigem Gesetz der Tarif von 2026. Ein Entwurf im Bundestag kann das noch ändern, das Programm weist darauf hin.
5. **Raten:** auf Antrag sieben gleiche, die erste einen Monat nach dem Bescheid, die anderen am 31. Juli der Folgejahre. Die erste Rate muss pünktlich gezahlt sein, auch wenn über den Antrag noch nicht entschieden ist. Sonst gibt es keine Raten. Der Soli steckt nicht in den Raten.
6. **Rückkehr:** innerhalb von sieben Jahren kann die Steuer wegfallen, auf Antrag nach höchstens zwölf. Das gilt nur, solange die Anteile bei dir bleiben und die Ausschüttungen zusammen höchstens 25 % des Werts betragen.

Die Regeln für Beispiele und Fristen stehen im [BMF-Schreiben vom 15.12.2026](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Internationales_Steuerrecht/Allgemeine_Informationen/2026-12-15-grundsaetze-zur-anwendung-des-aussensteuergesetzes.pdf?__blob=publicationFile), Tz. 6.

**Offen:** wie einzelne Tage bei der Sieben-Jahre-Grenze zu Monaten werden (kommt es darauf an, bricht das Programm ab), wie ein krummer Betrag auf die Raten verteilt wird, ob der Soli in Raten geht und ob sich Termine am Wochenende verschieben. Im Zweifel nennt das Programm den früheren Tag.
