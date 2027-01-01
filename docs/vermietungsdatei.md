# Vermietungsdatei

Eine JSON-Datei je Jahr und Objekt: eine vermietete Wohnung oder ein vermietetes Haus in Deutschland, das dir privat und allein gehört, oder mehreren gemeinsam. Daraus rechnet das Programm den Überschuss für die **Anlage V** der Einkommensteuererklärung ([§ 21 EStG](https://www.gesetze-im-internet.de/estg/__21.html)).

```sh
pnpm steuern anlage-v <datei>          # zum Lesen
pnpm steuern anlage-v <datei> --json   # zur Weiterverarbeitung
```

Fertiges Beispiel: [`vermietung-2025.json`](../beispiel/vermietung-2025.json). Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

- Jahre: 2025 und 2026. Für 2026 sind die Formularzeilen noch offen.
- Beträge stehen als Text mit zwei Nachkommastellen: `"1234,56"`. Tage: `"2025-03-31"`.
- Alle Beträge sind mit Umsatzsteuer, nur `netto` ist ohne.
- Jede Liste muss da sein. Gibt es nichts, schreib `[]`.
- Bei jedem Fehler bricht das Programm ab.

Gehört die Wohnung mehreren, auch einem Ehepaar, trag `"miteigentum": true` ein. Dann bricht `anlage-v` ab, und der Befehl `feststellung` rechnet Überschuss und Anteile, siehe [Feststellungsdatei](feststellungsdatei.md). Trag hier die Zahlen für die ganze Wohnung ein.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-vermietung/1"` |
| `jahr` | Steuerjahr |
| `objekt` | Name für die Ausgabe |
| `eigentumswohnung` | `true` oder `false` |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Namen stehen im Beispiel, die Bedeutung in [`format.ts`](../packages/rechenkern/src/vermietung/format.ts) |
| `wohnflaeche` | `gesamt` und `vermietet` in Quadratmetern, z. B. `"72,50"`. Ist alles vermietet, sind beide gleich. Leer stehende Räume, die du vermieten willst, zählen zu `vermietet` |

## `gebaeude`

| Feld | Bedeutung |
| --- | --- |
| `erwerb` | `kauf` oder `bau` (selbst gebaut) |
| `fertigstellungsjahr` | Baujahr. Es bestimmt den Satz der Abschreibung: ab 2023 3 %, 1925 bis 2022 2 %, davor 2,5 % |
| `uebergang` | Kauf: Tag, an dem Nutzen und Lasten übergehen, steht im Kaufvertrag. Bau: Tag der Fertigstellung |
| `gebaeudekosten` | Anteil des Gebäudes am Kaufpreis **mit** Nebenkosten (Grunderwerbsteuer, Notar, Makler), ohne Boden |
| `bodenkosten` | Anteil des Bodens, ebenso. Er wird nicht abgeschrieben |
| `abschreibung` | `linear` oder `degressiv` (5 % vom Restwert, nur für neue Wohnungen) |
| `baubeginnOderKaufvertrag` | Nur bei `degressiv`: Tag der Baubeginnsanzeige oder des Kaufvertrags |
| `bisherAbgeschrieben` | Abschreibung aller Vorjahre für das ganze Gebäude, im ersten Jahr `"0,00"` |
| `nachtraeglicheKosten` | Spätere Baukosten, die nicht sofort abziehbar sind, auch aus früheren Jahren, siehe unten |

Wie sich Kaufpreis und Nebenkosten auf Gebäude und Boden verteilen, rechnet das Programm nicht. Nimm die Aufteilung aus dem Kaufvertrag oder dem letzten Steuerbescheid.

**`nachtraeglicheKosten`:** `text`, `jahr` (der Arbeiten), `betrag` und `kaufnah`. `kaufnah` ist `true`, wenn Reparaturen wegen der [15-%-Grenze](#reparaturen) nicht sofort abziehbar sind. Dann kommen `leistung` (Tag der Arbeiten) und `netto` dazu.

Bei `"kaufnah": false` kommt nach einem Kauf `erweiterung` dazu. Das Programm fragt danach bis zum Ende des Jahres, das auf die ersten drei Jahre folgt.

| `erweiterung` | Bedeutung |
| --- | --- |
| `true` | Die Wohnung wurde größer, z. B. durch Anbau oder Ausbau des Dachs. Zählt nicht für die 15-%-Grenze |
| `false` | Die Wohnung wurde deutlich besser, z. B. durch Bad, Heizung und Fenster. Zählt für die Grenze, mit `leistung` und `netto` |

## `wohnungen`

Je vermieteter Wohnung `name`, `vereinbarteWarmmiete`, `ortsueblicheWarmmiete` und `angehoerige` (`true` bei Vermietung an Angehörige). Beide Mieten gelten für denselben Zeitraum und enthalten die umlagefähigen Nebenkosten. Die ortsübliche Miete kommt in der Regel aus dem Mietspiegel.

| Miete im Vergleich | Folge |
| --- | --- |
| ab 66 % | alle Kosten zählen |
| 50 bis unter 66 % | Abbruch, es braucht eine Prognose |
| unter 50 % | Kosten zählen nur im selben Verhältnis, die Miete ganz |

## `einnahmen` und `ausgaben`

Es zählt der Tag, an dem Geld fließt. Zwei Schreibweisen:

- **Einzeln:** `text`, `art`, `betrag`, `datum`
- **Jeden Monat gleich:** `text`, `art`, `betrag` je Monat, `vonMonat`, `bisMonat` (1 bis 12). Nur, wenn jede Zahlung in diesem Jahr geflossen ist und zu ihm gehört

**10-Tage-Regel:** Regelmäßige Zahlungen zwischen dem 22. Dezember und dem 10. Januar zählen zu dem Jahr, zu dem sie gehören. Trag dafür einzeln `gehoertZuJahr` und `faelligkeit` ein. Den Rest entscheidet das Programm.

| `art` bei Einnahmen | Bedeutung |
| --- | --- |
| `miete` | Miete ohne Nebenkosten. Gibt es keine getrennten Nebenkosten: die ganze Miete |
| `nebenkosten` | laufende Vorauszahlung des Mieters |
| `nebenkosten-abrechnung` | Nachzahlung des Mieters, Erstattung an ihn mit Minus |
| `miete-frueherer-jahre` | verspätete Miete für frühere Jahre, einbehaltene Kaution. Eine Kaution, die du zurückgeben musst, ist keine Einnahme |
| `garage` | Garage oder Stellplatz |

| `art` bei Ausgaben | Bedeutung |
| --- | --- |
| `schuldzinsen` | nur Zinsen, keine Tilgung |
| `finanzierung` | z. B. Notar und Grundbuch für die Grundschuld |
| `umgelegt` | Kosten, die der Mieter trägt: Grundsteuer, Müll, Wasser, Heizung, Versicherung, Hauswart |
| `nicht-umgelegt` | Verwaltung, Bankgebühren. **Nicht** die Zahlung in die Erhaltungsrücklage |
| `sonstige` | z. B. Anzeige, Porto, Steuerberatung für die Anlage V, Bahnfahrt zur Wohnung |

## `fahrten`

Fahrten mit dem eigenen Auto: `text`, `datum`, `kilometer` (ganze Zahl, hin und zurück). Je Kilometer zählen 0,30 €.

## Reparaturen

**`erhaltung`:** Reparaturen, die in diesem Jahr bezahlt wurden.

| Feld | Bedeutung |
| --- | --- |
| `text` | Was wurde gemacht? |
| `art` | `instandsetzung`, `jaehrlich` (Wartung, die jedes Jahr anfällt) oder `spaeterer-schaden` (nachweislich erst nach dem Kauf entstanden, durch Zufall oder Schuld eines Dritten) |
| `bezahlt`, `leistung` | Tag der Zahlung und Tag der Arbeiten |
| `betrag`, `netto` | mit und ohne Umsatzsteuer |
| `verteilenAufJahre` | `1` für sofort. Größere Reparaturen darfst du auf 2 bis 5 Jahre verteilen, alle eines Jahres gleich |

**`erhaltungFrueher`:** Reparaturen aus früheren Jahren, die noch verteilt werden: `jahr`, `betrag` (der ganze verteilte Betrag, nicht der Rest, nur für den vermieteten Teil) und `jahre`. Je Jahr ein Eintrag. Nach einem Kauf kommt `netto` dazu, solange die 15-%-Grenze eine Rolle spielen kann: was diese Arbeiten ohne Umsatzsteuer kosteten, auch nur für den vermieteten Teil. Lass jährliche Wartung, später entstandene Schäden und Arbeiten nach den drei Jahren weg, notfalls `"0,00"`.

**`weitereArbeiten`:** Nur in den ersten drei Jahren nach dem Kauf. Arbeiten aus früheren Jahren und solche, die noch nicht bezahlt sind: `text`, `leistung`, `netto`. Sie werden hier nicht abgezogen, zählen aber für die 15-%-Grenze. Trag dieselbe Arbeit nicht auch unter `erhaltung`, `erhaltungFrueher` oder `nachtraeglicheKosten` ein, sonst zählt sie doppelt.

**15-%-Grenze:** Kosten alle Arbeiten in den drei Jahren nach dem Kauf netto mehr als 15 % des Gebäudes, sind sie nur über die Abschreibung abziehbar ([§ 6 Abs. 1 Nr. 1a EStG](https://www.gesetze-im-internet.de/estg/__6.html)). Mit zählen auch Arbeiten, die die Wohnung deutlich besser machen. Nicht mit zählen Erweiterungen, jährliche Wartung und später entstandene Schäden. Wird die Grenze überschritten, bricht das Programm ab und nennt die Arbeiten, die noch sofort oder verteilt abgezogen werden.

**Bis zur Grenze** prüft das Finanzamt in diesen drei Jahren in der Regel nicht, ob die Wohnung besser wurde. Solche Arbeiten gehören dann meist unter `erhaltung`. Ausnahmen sind eine Sanierung in Raten und ein Haus mit mehreren Wohnungen, von denen nur einzelne besser werden (BMF-Schreiben vom 26.01.2026, Rn. 77).

## Teilweise vermietet

Ist `vermietet` kleiner als `gesamt`, braucht jeder Eintrag in `ausgaben`, `fahrten`, `erhaltung`, `weitereArbeiten` und `nachtraeglicheKosten` das Feld `zuordnung`:

- `vermietet`: gehört nur zum vermieteten Teil, zählt ganz
- `gemeinsam`: gehört zum ganzen Haus, zählt nach Wohnfläche

Kosten nur für deinen eigenen Teil gehören nicht in die Datei.

## Ergebnis

Mit `--json`: `einnahmenCent`, `werbungskostenCent`, `kuerzungCent` und `ueberschussCent` (negativ bei Verlust), dazu `positionen` mit Zeile, Kennzahl und dem Betrag in ganzen Euro zum Eintragen.
