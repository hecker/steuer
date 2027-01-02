# Vermietungsdatei

Eine JSON-Datei je Jahr für vermietete Wohnungen und Häuser, die dir privat gehören, in Deutschland und [einigen anderen Staaten](auslandsdatei.md#was-geht). Gehört dir ein Objekt allein, reicht das Format auf dieser Seite. Für mehrere Objekte, gemeinsames Eigentum von Ehepaaren, geteilte Darlehen und den Vergleich mit dem Vorjahr gibt es [eine Datei für alle](#mehrere-objekte). Gehört es mehreren, die keine gemeinsame Steuererklärung abgeben, rechnet der Befehl `feststellung` die Anteile. Daraus rechnet das Programm den Überschuss für die **Anlage V** der Einkommensteuererklärung ([§ 21 EStG](https://www.gesetze-im-internet.de/estg/__21.html)).

```sh
pnpm steuern anlage-v <datei>          # zum Lesen
pnpm steuern anlage-v <datei> --json   # zur Weiterverarbeitung
```

Fertige Beispiele: [`vermietung-2025.json`](../beispiel/vermietung-2025.json) für ein Objekt, [`vermietungen-2025.json`](../beispiel/vermietungen-2025.json) für zwei Objekte eines Ehepaars. Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

- Jahre: 2025 und 2026. Für 2026 sind die Formularzeilen noch offen.
- Beträge stehen als Text mit zwei Nachkommastellen: `"1234,56"`. Tage: `"2025-03-31"`.
- Alle Beträge sind mit Umsatzsteuer, nur `netto` ist ohne.
- Jede Liste muss da sein. Gibt es nichts, schreib `[]`.
- Bei jedem Fehler bricht das Programm ab.

Gehört die Wohnung mehreren, gibt es zwei Wege:

- **Ehepaar mit gemeinsamer Steuererklärung:** Nehmt [die Datei für mehrere Objekte](#mehrere-objekte), auch bei nur einer Wohnung.
- **Alle anderen:** Trag `"miteigentum": true` ein und hier die Zahlen für die ganze Wohnung. Dann bricht `anlage-v` ab, und der Befehl `feststellung` rechnet Überschuss und Anteile, siehe [Feststellungsdatei](feststellungsdatei.md). Das geht auch für ein Ehepaar, z. B. wenn das Finanzamt eine Feststellungserklärung verlangt.

Nehmt für eine Wohnung nur einen Weg, sonst zählt sie doppelt. `est` bricht dann ab oder fragt nach. Steht sie unter zwei Namen da, warnt es, und `abgabe` sagt Nein, bis ihr mit `verschiedeneWohnungen` in der [Einkommensteuerdatei](einkommensteuerdatei.md) bestätigt, dass es verschiedene sind. Die Anteile zum Eintragen können sich zwischen den Wegen um einige Euro unterscheiden: Die Datei für mehrere Objekte rundet jede Zeile und teilt dann auf, `feststellung` rundet jeden Anteil für sich.

Gerade gekauft? Der Befehl `immobilienkauf` rechnet die Kosten von Gebäude und Boden aus Kaufpreis und Nebenkosten und gibt die Abschnitte `gebaeude` und `ausgaben` aus, siehe [Immobilienkaufdatei](immobilienkaufdatei.md).

Vermietest du nur ein Zimmer der Wohnung, in der du selbst wohnst, oder wohnst du selbst zur Miete? Dann lies [Zimmer in der eigenen Wohnung](#zimmer-in-der-eigenen-wohnung).

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-vermietung/1"` |
| `jahr` | Steuerjahr |
| `objekt` | Name für die Ausgabe |
| `staat` | nur im Ausland, sonst weglassen: z. B. `"Spanien"`. Die Steuer von dort gehört nicht in diese Datei, sondern in die [Auslandsdatei](auslandsdatei.md). Gerechnet wird trotzdem nach deutschem Recht und in Euro |
| `eigentumswohnung` | `true` oder `false` |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen) |
| `denkmal` | nur bei Denkmal oder Sanierungsgebiet mit Bescheinigung, sonst weglassen, siehe [Denkmal und Sanierungsgebiet](#denkmal-und-sanierungsgebiet). `denkmal` in `ausschluss` bleibt dann `false` |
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
| `verteilenAufJahre` | `1` für sofort. Größere Reparaturen darfst du auf 2 bis 5 Jahre verteilen, alle eines Jahres gleich, wenn das Gebäude überwiegend zum Wohnen dient ([§ 82b EStDV](https://www.gesetze-im-internet.de/estdv_1955/__82b.html)). Die Ausgabe nennt, was für die nächsten Jahre bleibt |

**`erhaltungFrueher`:** Reparaturen aus früheren Jahren, die noch verteilt werden: `jahr`, `betrag` (der ganze verteilte Betrag, nicht der Rest, nur für den vermieteten Teil) und `jahre`. Je Jahr ein Eintrag. Nach einem Kauf kommt `netto` dazu, solange die 15-%-Grenze eine Rolle spielen kann: was diese Arbeiten ohne Umsatzsteuer kosteten, auch nur für den vermieteten Teil. Lass jährliche Wartung, später entstandene Schäden und Arbeiten nach den drei Jahren weg, notfalls `"0,00"`.

**`weitereArbeiten`:** Nur in den ersten drei Jahren nach dem Kauf. Arbeiten aus früheren Jahren und solche, die noch nicht bezahlt sind: `text`, `leistung`, `netto`. Sie werden hier nicht abgezogen, zählen aber für die 15-%-Grenze. Trag dieselbe Arbeit nicht auch unter `erhaltung`, `erhaltungFrueher` oder `nachtraeglicheKosten` ein, sonst zählt sie doppelt.

**15-%-Grenze:** Kosten alle Arbeiten in den drei Jahren nach dem Kauf netto mehr als 15 % des Gebäudes, sind sie nur über die Abschreibung abziehbar ([§ 6 Abs. 1 Nr. 1a EStG](https://www.gesetze-im-internet.de/estg/__6.html)). Mit zählen auch Arbeiten, die die Wohnung deutlich besser machen. Nicht mit zählen Erweiterungen, jährliche Wartung und später entstandene Schäden. Wird die Grenze überschritten, bricht das Programm ab und nennt die Arbeiten, die noch sofort oder verteilt abgezogen werden.

**Bis zur Grenze** prüft das Finanzamt in diesen drei Jahren in der Regel nicht, ob die Wohnung besser wurde. Solche Arbeiten gehören dann meist unter `erhaltung`. Ausnahmen sind eine Sanierung in Raten und ein Haus mit mehreren Wohnungen, von denen nur einzelne besser werden (BMF-Schreiben vom 26.01.2026, Rn. 77).

## Ferienwohnung

Für eine ganze Wohnung oder ein Haus in Deutschland, tage- oder wochenweise an Gäste vermietet. Vermietest du nur ein Zimmer der Wohnung, in der du selbst wohnst, kommt der Abschnitt [`zimmer`](#zimmer-in-der-eigenen-wohnung) dazu. Der Abschnitt `ferienwohnung` kommt dazu, `wohnungen` bleibt `[]`, und in `ausschluss` bleiben `ferienwohnung`, `umsatzsteuer` und `einrichtung` auf `false`. Beispiel: [`ferienwohnung-2025.json`](../beispiel/ferienwohnung-2025.json). Die Umsatzsteuer rechnet eine [Buchungsdatei](buchungsdatei.md#ferienwohnung-vermieter-und-uebernachtung).

| Feld | Bedeutung |
| --- | --- |
| `einordnung` | fünf Merkmale für ein Gewerbe, je `nein`, `ja` oder `unklar`. Nur mit fünfmal `nein` rechnet das Programm, beim [einzelnen Zimmer](#zimmer-in-der-eigenen-wohnung) auch mit Frühstück und Reinigung |
| `ausschluss` | eigene Fragen, siehe [unten](#ausschlussfragen) |
| `umsatzsteuer` | `kleinunternehmer` oder `regelbesteuert` |
| `nutzung` | `selbstnutzung` und die Tage `vermietet`, `selbst` und `leer`. Zusammen das ganze Jahr, nach einem Kauf ab dem Übergang |
| `gewinnabsicht` | Ergebnis einer Prognose, ob die Vermietung auf Dauer mehr einbringt als sie kostet: `positiv`, `negativ` oder `offen`. Nötig bei eigener Nutzung und wenn die Wohnung mindestens 25 % weniger vermietet war als üblich. Das Programm rechnet die Prognose nicht |
| `auslastung` | nur ohne eigene Nutzung: je Jahr `jahr`, `vermietet`, `ortsueblich`, bis zu fünf Jahre bis zum Steuerjahr. Nimm alle, die du hast: Ein schwaches Jahr allein sagt wenig. Unbekannt: `[]` |
| `nachweise` | nur ohne eigene Nutzung, mit `true` oder `false`: `vermittlerSchliesstAus` (ein fremder Vermittler, der dir eigene Nutzung im Vertrag verbietet), `inDerNaehe` (im Haus, das du sonst selbst nutzt, oder ganz in der Nähe), `andereFerienwohnung` (am selben Ort noch eine, die du selbst nutzt) |
| `moebel` | Möbel und Geräte, sonst `[]` |

**`einordnung`** (H 15.7 (2) EStH):

| Feld | Trifft das zu? |
| --- | --- |
| `verpflegung` | Gäste bekommen Frühstück oder andere Mahlzeiten |
| `service` | Während des Aufenthalts wird geputzt, werden Betten gemacht oder Gäste betreut. Endreinigung und frische Wäsche zur Anreise zählen nicht |
| `rezeption` | Es ist ständig jemand für die Gäste da, oder die Wohnung wird wie ein Hotelzimmer ohne Buchung vergeben |
| `wohnanlage` | Ferienanlage mit vielen gleichartigen Wohnungen, und eine Organisation wirbt für alle und verwaltet sie wie ein Hotel |
| `betrieb` | So viele Unterkünfte oder so häufiger Wechsel, dass du eine Organisation wie eine Pension brauchst |

**Wie Leerstand zählt** (BMF-Schreiben vom 08.10.2004, Rn. 16 bis 23):

| `selbstnutzung` | Bedeutung | Anteil der Vermietung |
| --- | --- | --- |
| `keine` | Du darfst die Wohnung nicht selbst nutzen und tust es nicht | alles |
| `beschraenkt` | Nur in Zeiten, die vorher feststehen. Dazu `vorbehalten`: Zahl dieser Tage | alle übrigen Tage |
| `jederzeit` | Immer, wenn sie frei ist | vermietet ÷ (vermietet + selbst) |
| `unklar` | Die Tage der eigenen Nutzung lassen sich wirklich nicht klären | vermietete Tage und die Hälfte der leeren |

**`zuordnung`** bei Ausgaben, Fahrten, Reparaturen und Möbeln: `gaeste` zählt ganz (Portal, Endreinigung), `wohnung` nach der Tabelle oben, `haus` zuerst nach Fläche. Ohne eigene Nutzung und bei ganz vermietetem Haus darf sie fehlen. Zinsen gehören nie nur zu den Gästen.

**`moebel`:** `text`, `angeschafft`, `netto`, `umsatzsteuer` und `abschreibung`. `sofort` geht im Jahr des Kaufs bis 800 € netto je Gegenstand. `linear` braucht `nutzungsdauerJahre` und `bisherAbgeschrieben`.

**`art`** bei Einnahmen: `miete` (dein Preis für den Aufenthalt, bevor das Portal deine Gebühr abzieht), `garage`. Bei Ausgaben: `schuldzinsen`, `finanzierung`, `nicht-umgelegt` (Grundsteuer, Strom, Versicherung), `sonstige` (Portal, Reinigung) und `umsatzsteuer-gezahlt`, auch für die Steuer auf die Gebühr des Portals.

**Gebühr des Gasts:** Zahlt der Gast zusätzlich eine eigene Gebühr an das Portal, gehört sie nicht in die Datei. Beispiel: Dein Preis ist 1.000 €, der Gast zahlt dem Portal dazu 150 €, und das Portal zieht dir 30 € ab. Einnahme sind 1.000 €, Ausgabe 30 €.

**`datum` bei Gästen:** Zieht das Portal das Geld in deinem Auftrag ein, zählt der Tag, an dem der Gast bezahlt hat, nicht der Tag der Auszahlung und nicht die Anreise ([R 11 EStR](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/6-Vereinnahmung-und-Verausgabung-11-11b/Paragraf-11/inhalt.html)). Ob es in deinem Auftrag handelt, steht im Vertrag mit dem Portal. Eine amtliche Aussage zu Portalen haben wir nicht gefunden. `gehoertZuJahr` und `faelligkeit` gibt es bei Gästen nicht.

**Bei `regelbesteuert`** nennt jede Einnahme, was darin an `umsatzsteuer` steckt, jede Ausgabe und Reparatur ihre `vorsteuer`, und jedes Möbelstück `bezahlt`. Dazu kommt die Einnahme `umsatzsteuer-erstattet`. Steckt keine Steuer darin: `"0,00"`.

**Eigentümer:** Ein Ehepaar nimmt [die Datei für mehrere Objekte](#mehrere-objekte). Andere setzen `miteigentum` auf `true` und nehmen `feststellung`, aber nur ohne eigene Nutzung.

**Abbruch** bei Ausland, Denkmal, degressiver Abschreibung, auf Jahre verteilten Reparaturen und bei eigener Nutzung zusammen mit `regelbesteuert`.

## Zimmer in der eigenen Wohnung

Für ein Zimmer oder mehrere in der Wohnung oder dem Haus in Deutschland, in dem du selbst wohnst, egal ob es dir gehört oder du zur Miete wohnst. Der Abschnitt `zimmer` kommt dazu, `wohnungen` bleibt `[]`. In `ausschluss` dürfen `zimmer`, `ferienwohnung`, `befristet`, `selbstGenutzt`, `endeImJahr` und `einrichtung` fehlen, danach fragt der Abschnitt selbst.

- **Fester Mieter:** nur `zimmer`. Beispiel: [`zimmer-untermiete-2025.json`](../beispiel/zimmer-untermiete-2025.json)
- **Gäste für Tage oder Wochen**, z. B. über ein Portal: `zimmer` und dazu [`ferienwohnung`](#ferienwohnung). Die Tage dort gelten für das Zimmer und ergeben zusammen die Zeit von `von` bis `bis`. Beispiel: [`zimmer-gaeste-2025.json`](../beispiel/zimmer-gaeste-2025.json)

`wohnflaeche`: `gesamt` ist die ganze Wohnung, in der du wohnst, `vermietet` nur das Zimmer.

| Feld in `zimmer` | Bedeutung |
| --- | --- |
| `wohnung` | `eigentum` oder `gemietet` |
| `von`, `bis` | Zeit der Vermietung in diesem Jahr. Ein Leerstand, in dem du weiter jemanden suchst, gehört dazu. Läuft sie das ganze Jahr: 01.01. und 31.12. |
| `gemeinsameFlaeche` | Küche, Bad, Flur und andere Räume, die alle nutzen, in Quadratmetern. Keine: `"0,00"` |
| `belegung` | Liste der Tage mit Mietern oder Gästen: `tage`, `mieter` (wie viele an diesen Tagen da waren) und `bewohner` (alle anderen, die dort wohnen, du eingerechnet, auch wenn jemand verreist war). Je Zahl an Personen ein Eintrag, jeder Tag nur einmal. Tage ohne Mieter lässt du weg. Bei Gästen ergeben die `tage` zusammen `vermietet` unter `nutzung`. Mehr dazu unter der Tabelle |
| `voruebergehend` | `true`, wenn du nur vorübergehend vermietest und nicht auf Dauer |
| `ausschluss` | eigene Fragen, siehe [unten](#ausschlussfragen) |
| `moebel` | nur bei festen Mietern, Felder wie bei der [Ferienwohnung](#ferienwohnung), `umsatzsteuer` gehört zu den Kosten. Sonst `[]` |

**Tage zählen:**

- **Gäste:** Zähl so viele Tage wie Nächte, der Anreisetag zählt, der Abreisetag nicht. So zählt kein Tag doppelt, wenn am selben Tag der nächste Gast kommt. Eine amtliche Regel dafür haben wir nicht gefunden.
- **Zwei feste Mieter, die sich überschneiden:** Der erste wohnt vom 01.01. bis 31.08.2025 da, der zweite vom 01.07. bis 31.12.2025. Vom 01.07. bis 31.08. sind es zwei, also 62 Tage mit `"mieter": 2` und die übrigen 303 Tage mit `"mieter": 1`.

**`zuordnung`** bei Ausgaben, Fahrten, Reparaturen und Möbeln:

| `zuordnung` | Beispiel | Was zählt |
| --- | --- | --- |
| `mieter` | Anzeige, Gebühr des Portals | alles |
| `zimmer` | Bett, Anstrich des Zimmers | alles. Nutzt du das Zimmer auch selbst, nach Tagen wie bei der Ferienwohnung |
| `gemeinschaft` | Reparatur in Bad oder Küche | Tag für Tag nach Personen: an jedem Tag Mieter ÷ (Mieter + Bewohner), ohne Mieter nichts |
| `wohnung` | Miete, Zinsen, Strom, Versicherung | nach Fläche: das Zimmer und der Teil der gemeinsamen Räume, geteilt durch die ganze Wohnung |

Gemeinsame Räume nach Personen zu teilen, hat der Bundesfinanzhof für feste Mieter bestätigt ([BFH vom 22.01.2013, IX R 19/11](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE201310076/)). Für Gäste haben wir keine amtliche Aussage gefunden. Das Programm teilt jeden Tag für sich, weil Miete, Zinsen und Abschreibung jeden Tag gleich entstehen. Beispiel: Du wohnst allein und hast an 60 von 365 Tagen zwei Gäste. Dann zählen 60 × 2/3 ÷ 365 = 10,96 %.

**Frühstück und Reinigung:** Beim Zimmer bricht ein `ja` bei `verpflegung` oder `service` unter `einordnung` nicht ab. Als Nebenleistung machen sie das Vermieten möblierter Zimmer nicht zum Gewerbe (H 15.7 (2) EStH).

Trag Kosten der Wohnung nur für die Zeit von `von` bis `bis` ein. Das Programm kürzt eine Jahresrechnung nicht. Nur die `wohnungsmiete` mit `vonMonat` und `bisMonat` rechnet es im ersten und letzten Monat auf die Tage der Vermietung um. Eine Jahresmiete mit einem einzigen `datum` zählt ganz.

**Wohnung gemietet:** `gebaeude` entfällt, `eigentumswohnung`, `erhaltung`, `weitereArbeiten` und `erhaltungFrueher` auch. In `ausschluss` fehlen die Fragen zu Kauf und Gebäude: `miteigentum`, `unentgeltlich`, `niessbrauch`, `denkmal`, `sonderabschreibung` und `andereNutzungsdauer`. Ausgaben haben die `art` `wohnungsmiete` (deine Miete mit Nebenkosten), `sonstige` und bei Gästen `umsatzsteuer-gezahlt`. Das Ergebnis ist eine einzige Zahl für die Anlage V-Sonstige, nicht für die Anlage V. Für die Untervermietung brauchst du die Erlaubnis deines Vermieters ([§ 540](https://www.gesetze-im-internet.de/bgb/__540.html) und [§ 553 BGB](https://www.gesetze-im-internet.de/bgb/__553.html)).

**Ein Paar in der gemieteten Wohnung:** Steht ihr beide im Mietvertrag, vermietet zusammen und gebt eine gemeinsame Steuererklärung ab, nehmt ihr die [Datei für mehrere Objekte](#mehrere-objekte), auch bei nur einem Zimmer. Unter `eigentuemer` stehen dann beide mit `"1/2"` ([§ 742 BGB](https://www.gesetze-im-internet.de/bgb/__742.html)), `vorjahr` ist `null`. Jeder trägt seine Hälfte in die Anlage V-Sonstige ein. Steht nur einer im Mietvertrag und vermietet, steht nur diese Person mit `"1/1"` da.

**Wohnung im Eigentum:** `bisherAbgeschrieben` enthält auch die Jahre, in denen du das Zimmer selbst genutzt hast, so als wäre es immer vermietet gewesen (H 7.4 EStH). Abziehbar ist die Abschreibung nur für die Tage der Vermietung.

**Kleine Einnahmen:** Vermietest du nur vorübergehend und nimmst im Jahr höchstens 520 € ein, kann das Finanzamt auf die Steuer verzichten, wenn du einverstanden bist (R 21.2 Abs. 1 EStR). Dann zählen auch die Kosten nicht. Einen Anspruch gibt es nicht. Das Programm sagt, ob die Grenze passt, und rechnet trotzdem normal. Bei mehr als 520 € zählt alles.

**Umsatzsteuer:** Die Miete eines festen Mieters ist steuerfrei, wenn er länger als sechs Monate bleiben soll. Für Gäste gilt dasselbe wie bei einer Ferienwohnung, auch für die Gebühr des Portals.

## Denkmal und Sanierungsgebiet

Für Baukosten an einem Denkmal ([§ 7i EStG](https://www.gesetze-im-internet.de/estg/__7i.html)) oder in einem Sanierungsgebiet oder städtebaulichen Entwicklungsbereich ([§ 7h EStG](https://www.gesetze-im-internet.de/estg/__7h.html)) gibt es statt der normalen eine erhöhte Abschreibung: acht Jahre bis zu 9 %, dann vier Jahre bis zu 7 %. Das Programm nimmt immer den höchsten Satz. Das alte Gebäude schreibst du daneben normal ab.

**Ohne Bescheinigung rechnet das Programm nicht.** Es sagt dann, was fehlt und welche Stelle sie ausstellt.

`denkmal` ist eine Liste mit einem Eintrag je Maßnahme:

| Feld | Bedeutung |
| --- | --- |
| `text` | Was wurde gebaut? |
| `art` | `denkmal` oder `sanierungsgebiet` |
| `kostenart` | `herstellung`: du hast selbst bauen lassen. `kauf`: Die Arbeiten stecken im Kaufpreis, z. B. vom Bauträger. Dann zählen nur Arbeiten nach dem Kaufvertrag |
| `schutzBesteht` | nur bei `denkmal`: Steht das Haus weiter unter Schutz? |
| `abstimmung` | Denkmal: Tag, an dem die Arbeiten mit der Behörde abgestimmt waren. Sanierungsgebiet: Tag des Vertrags mit der Gemeinde oder ihrer Anordnung. Muss vor `beginn` liegen |
| `beginn`, `abgeschlossen` | erster und letzter Tag der Arbeiten. Die Abschreibung beginnt in dem Jahr, in dem sie fertig sind, mit dem ganzen Jahresbetrag |
| `kaufvertrag` | nur bei `kauf`: Tag des Notarvertrags |
| `kosten` | begünstigte Kosten vor Abzug der Zuschüsse, höchstens der bescheinigte Betrag. Ohne Boden und ohne das alte Gebäude |
| `bescheinigung` | `behoerde`, `datum`, `betrag` und `nurDiesesObjekt` (gilt sie genau für dieses Haus oder diese Wohnung?). Eine Zusage vor dem Ende der Arbeiten reicht nicht |
| `zuschuesse` | je Zuschuss `jahr` der Bewilligung und `betrag`, sonst `[]`. Er mindert die Kosten ab diesem Jahr |
| `kostenNurHier` | `true`: Dieselben Kosten stehen nicht auch unter `gebaeudekosten`, `nachtraeglicheKosten` oder `erhaltung` |
| `bisherAbgezogen` | erhöhte Abschreibung aller Vorjahre laut den Bescheiden, im ersten Jahr `"0,00"` |
| `erweiterung`, `netto` | nur bei `herstellung`, wenn die Arbeiten in den ersten drei Jahren nach dem Kauf begannen: Wurde das Haus größer? Was kostete es ohne Umsatzsteuer? Auch diese Arbeiten zählen für die [15-%-Grenze](#reparaturen) |

- **Reparaturen** gehören nicht hierher, sondern unter `erhaltung`. Mit Bescheinigung darfst du sie auf 2 bis 5 Jahre verteilen (§§ 11a und 11b EStG).
- **Teilweise vermietet:** Trag nur Kosten und Bescheinigung für den vermieteten Teil ein. Das Programm kürzt hier nicht nach Fläche.
- **Mehrere Objekte:** `denkmal` steht beim Objekt, im `vorjahr` heißt die Zeile `erhoeht`.
- **Verkauf in zehn Jahren:** Auch die erhöhte Abschreibung erhöht den Gewinn, siehe [Immobilienverkaufsdatei](immobilienverkaufsdatei.md).
- **Selbst bewohnt:** Dafür gibt es einen eigenen Abzug in der [Einkommensteuerdatei](einkommensteuerdatei.md#denkmal).

Das Programm bricht ab bei Häusern im Ausland, eigener Feststellungserklärung, degressiver Abschreibung des Gebäudes, nach dem zwölften Jahr und wenn schon mehr abgezogen wurde, als erlaubt war.

Beispiel: [`denkmal-vermietung-2025.json`](../beispiel/denkmal-vermietung-2025.json).

## Teilweise vermietet

Ist `vermietet` kleiner als `gesamt`, braucht jeder Eintrag in `ausgaben`, `fahrten`, `erhaltung`, `weitereArbeiten` und `nachtraeglicheKosten` das Feld `zuordnung`:

- `vermietet`: gehört nur zum vermieteten Teil, zählt ganz
- `gemeinsam`: gehört zum ganzen Haus, zählt nach Wohnfläche

Kosten nur für deinen eigenen Teil gehören nicht in die Datei.

## Mehrere Objekte

Mit `"format": "steuern-vermietungen/1"` stehen alle Objekte in einer Datei. Jedes bekommt seine eigene Anlage V, dazu kommt die Summe je Person für die Einkommensteuer.

| Feld | Bedeutung |
| --- | --- |
| `jahr` | Steuerjahr, gilt für alle Objekte |
| `personen` | dein Name. Gebt ihr eine gemeinsame Einkommensteuererklärung ab: beide Namen, so geschrieben und in der Reihenfolge wie dort, auch wenn nur einem etwas gehört. Der erste ist „Person A“ |
| `paar` | nur bei zwei Namen: Fragen mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |
| `objekte` | je Haus oder Eigentumswohnung ein Eintrag |
| `darlehen` | nur Darlehen, die für mehrere Objekte oder auch für anderes verwendet wurden. Sonst `[]` |

Ein Eintrag in `objekte` hat alle Felder von oben außer `format` und `jahr`, dazu:

| Feld | Bedeutung |
| --- | --- |
| `eigentuemer` | `name` und `anteil` wie im Grundbuch, bei einem Zimmer der gemieteten Wohnung alle, die im Mietvertrag stehen und untervermieten: `"1/2"`, allein `"1/1"`. Zusammen muss es das ganze Objekt sein. Alle Beträge des Objekts bleiben ganz, das Programm teilt erst das Ergebnis |
| `ausschluss` | bei zwei Eigentümern ohne `miteigentum` |
| `vorjahr` | Zahlen aus der letzten Anlage V oder `null` |

**`vorjahr`:** `ueberschuss` (vor einer Kürzung, Verlust mit Minus) und die Zeilen, die es gab: `miete`, `nebenkosten`, `abrechnung`, `nachzahlung`, `garage`, `abschreibung`, `erhoeht`, `schuldzinsen`, `geldbeschaffung`, `erhaltungSofort`, `erhaltungVerteilt`, `umgelegt`, `nichtUmgelegt`, `sonstige`, bei einer Ferienwohnung auch `moebel`, `umsatzsteuer`, `umsatzsteuerErstattet`, `umsatzsteuerGezahlt`. Geht die Rechnung nicht auf, sagt das Programm es. Auffällig nennt es Abweichungen ab 20 % und 200 €, bei linearer Abschreibung über 5 €. Das ist eine eigene Schwelle, keine des Finanzamts.

### Darlehen aufteilen

Zinsen zählen bei dem Objekt, für das das Geld ausgegeben wurde. Auf welchem Grundstück die Grundschuld liegt, ist egal ([§ 9 EStG](https://www.gesetze-im-internet.de/estg/__9.html), H 21.2 EStH).

| Feld | Bedeutung |
| --- | --- |
| `text` | Name des Darlehens |
| `zahlungen` | Zinsen und Kosten der Finanzierung für das ganze Darlehen, geschrieben wie `ausgaben`. `art` ist `schuldzinsen` oder `finanzierung`. Trag sie nicht auch beim Objekt ein |
| `verwendung` | je Objekt `objekt` (der Name) und `betrag`: was von dem Darlehen dort ausgegeben wurde. Bei teilweise vermieteten Häusern auch `zuordnung` |
| `andereZwecke` | der Teil für alles andere, z. B. das eigene Haus oder ein Auto. Seine Zinsen zählen hier nicht |
| `ausschluss` | Fragen mit `true` oder `false`, [unten](#ausschlussfragen) |

Das Programm teilt jedes Jahr im selben Verhältnis. Dass es bei gleichmäßiger Tilgung so bleibt, steht in den gelesenen Quellen nicht ausdrücklich.

### Gemeinsames Eigentum

Nur für Ehe- und Lebenspartner mit gemeinsamer Einkommensteuererklärung. Ihr füllt je Objekt eine Anlage V aus, Zeile 86 verteilt das Ergebnis auf euch beide. Eine eigene Erklärung für die Gemeinschaft entfällt in der Regel ([AEAO zu § 180, Nr. 4](https://ao.bundesfinanzministerium.de/ao/2026/Abgabenordnung/Vierter-Teil/Dritter-Abschnitt/Zweiter-Unterabschnitt/I/Paragraf-180/ae-180.html)). Andere Gemeinschaften, auch eine GbR, brechen ab.

## Ergebnis

Mit `--json`: `einnahmenCent`, `werbungskostenCent`, `kuerzungCent` und `ueberschussCent` (negativ bei Verlust), dazu `positionen` mit Zeile, Kennzahl und dem Betrag in ganzen Euro zum Eintragen und `verteilung` mit dem Rest verteilter Reparaturen. `denkmal` nennt je Maßnahme die erhöhte Abschreibung, den Rest und den Plan für die nächsten Jahre.

Bei mehreren Objekten: `objekte` mit denselben Feldern, `anteile` und `vorjahr`, dazu `darlehen` und `summe`. `summe.personen` geht in die Einkommensteuer.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `ferienwohnung` | Die Wohnung wird als Ferienwohnung oder nur kurz vermietet, auch zeitweise, und „ferienwohnung“ steht nicht in der Datei. |
| `befristet` | Die Vermietung ist nicht auf Dauer angelegt, z. B. weil bald verkauft oder selbst eingezogen werden soll, und „zimmer“ steht nicht in der Datei. |
| `keineVermietungsabsicht` | Die Wohnung stand leer, und es wurde nicht ernsthaft ein Mieter gesucht. |
| `umsatzsteuer` | Die Vermietung ist umsatzsteuerpflichtig, und es ist keine Ferienwohnung mit dem Abschnitt „ferienwohnung“. |
| `keinWohnraum` | Vermietet sind auch Räume, die nicht zum Wohnen dienen, z. B. Laden, Büro oder Praxis. |
| `zimmer` | Vermietet sind nur einzelne Zimmer der Wohnung, in der du selbst wohnst, oder du bist selbst nur Mieter (Untervermietung), und „zimmer“ steht nicht in der Datei. |
| `ausland` | Du wohnst im Ausland, oder die Wohnung liegt im Ausland und „staat“ steht nicht in der Datei. |
| `miteigentum` | Die Wohnung gehört auch anderen Personen oder einer Gesellschaft. Ein Ehepaar mit gemeinsamer Erklärung nimmt am besten die Datei für mehrere Objekte. |
| `betriebsvermoegen` | Die Wohnung gehört zu einem Betrieb. |
| `unentgeltlich` | Die Wohnung wurde geerbt, geschenkt oder unter Wert gekauft. |
| `niessbrauch` | Es gibt Nießbrauch, ein Wohnrecht, Erbbaurecht oder eine Rente als Teil des Kaufpreises. |
| `selbstGenutzt` | Die vermieteten Räume wurden vor der Vermietung selbst bewohnt oder kostenlos überlassen. Eigene Nutzung einer Ferienwohnung zwischen den Gästen ist nicht gemeint, ein Zimmer mit dem Abschnitt „zimmer“ auch nicht. |
| `endeImJahr` | Im Jahr wurde die Wohnung verkauft, verschenkt oder die Vermietung beendet, oder die selbst genutzte Fläche hat sich geändert. Das Ende der Vermietung eines Zimmers steht dort unter „bis“ und ist nicht gemeint. |
| `denkmal` | Für das Gebäude gibt es erhöhte Abschreibungen, z. B. als Denkmal oder im Sanierungsgebiet, und „denkmal“ steht nicht in der Datei. |
| `sonderabschreibung` | Es gibt eine Sonderabschreibung für neue Mietwohnungen (§ 7b EStG) oder eine alte degressive Abschreibung mit Bauantrag oder Kaufvertrag vor 2006. |
| `andereNutzungsdauer` | Die Abschreibung richtet sich nach einem Gutachten über eine kürzere Nutzungsdauer, oder die Methode wurde gewechselt. |
| `zuschuesse` | Es gab Zuschüsse, Zahlungen einer Versicherung oder Geld vom Verkäufer oder von Handwerkern zurück, außer Zuschüssen, die unter „denkmal“ stehen. |
| `einrichtung` | Möbel, Einbauküche, Geräte oder Gartenanlagen sind noch abzuschreiben oder wurden gekauft und stehen nicht unter „ferienwohnung“ oder „zimmer“. |

Unter `ferienwohnung`, im Abschnitt `ausschluss`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `auchLangfristig` | Die Wohnung war im selben Jahr auch auf Dauer an einen festen Mieter vermietet. |
| `verbilligt` | Freunde, Angehörige oder andere Gäste haben weniger bezahlt als Fremde. Kostenlose Aufenthalte sind nicht gemeint, sie zählen als eigene Nutzung. |
| `vorsteuerGebaeude` | Aus Kauf, Bau oder Umbau des Hauses wurde Vorsteuer abgezogen, oder das ist geplant. |
| `wechsel` | Seit dem Kauf der Wohnung oder der Möbel hast du zwischen Kleinunternehmer und normaler Umsatzsteuer gewechselt. |
| `moebelGebraucht` | Möbel oder Geräte, die noch abgeschrieben werden, hast du vorher privat genutzt oder geschenkt bekommen. |
| `moebelAbgang` | Möbel oder Geräte, die noch abgeschrieben werden, wurden in diesem Jahr verkauft, weggeworfen oder privat mitgenommen. |

Unter `zimmer`, im Abschnitt `ausschluss`. Steht `ferienwohnung` in der Datei, entfallen die letzten drei:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `angehoerige` | Das Zimmer geht an Partner, Angehörige oder Freunde, oder die Miete ist niedriger als für Fremde. |
| `gemeinsamVermietet` | Noch jemand vermietet das Zimmer mit dir, oder in einer gemieteten Wohnung steht noch jemand im Mietvertrag, z. B. eine Mitbewohnerin. Ein Paar mit gemeinsamer Steuererklärung, das zusammen vermietet, nimmt stattdessen die Datei für mehrere Objekte und trägt dort beide ein. |
| `anderes` | In derselben Wohnung oder im selben Haus vermietest du noch etwas anderes, z. B. eine zweite Wohnung, oder zeitweise die ganze Wohnung. |
| `geaendert` | Zwischen dem ersten und dem letzten Tag der Vermietung haben sich die Flächen geändert, z. B. erst ein Zimmer vermietet, dann zwei. |
| `arbeitszimmer` | Im vermieteten Zimmer arbeitest du auch, oder du ziehst es als Arbeitszimmer ab. |
| `zwischendurch` | Zwischen zwei Mietern hast du das Zimmer selbst genutzt, oder es stand leer, und du hast niemanden gesucht. |
| `hotelaehnlich` | Du bietest so viele Zimmer oder Leistungen an, dass du dafür eine Organisation wie ein Hotel oder eine Pension brauchst. |
| `moebelPrivat` | Möbel oder Geräte, die noch abgeschrieben werden, hast du vorher privat genutzt, geschenkt bekommen, verkauft oder danach privat behalten. |

Unter `paar`, nur bei zwei Namen:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `getrennteErklaerung` | Ihr seid nicht verheiratet oder verpartnert, oder ihr gebt keine gemeinsame Einkommensteuererklärung ab. Gehört euch etwas gemeinsam, braucht es dann eine eigene Erklärung für die Gemeinschaft (§ 180 Abs. 1 Satz 1 Nr. 2 Buchst. a AO). |
| `weitereEigentuemer` | Ein Objekt gehört auch anderen Personen oder einer Gesellschaft, auch einer GbR nur aus euch beiden. Bei einer gemieteten Wohnung: Außer euch beiden steht noch jemand im Mietvertrag oder vermietet mit. |
| `feststellung` | Das Finanzamt stellt die Einkünfte aus einem gemeinsamen Objekt gesondert fest oder hat dafür eine eigene Erklärung verlangt. |
| `andersGeteilt` | Ihr habt vereinbart, Miete oder Kosten eines gemeinsamen Objekts anders zu teilen als nach euren Anteilen (R 21.6 EStR). |
| `ungleichBezahlt` | Bei einem gemeinsamen Objekt hat nicht jeder Kauf oder Bau nach seinem Anteil bezahlt. Die Abschreibung bekommt nur, wer die Kosten getragen hat (R 21.6 EStR). |
| `anteilUebertragen` | Ein Objekt oder ein Anteil daran wurde zwischen euch verschenkt oder verkauft. |
| `fremdesDarlehen` | Für ein Objekt fallen Zinsen aus einem Darlehen an, das einer seiner Eigentümer nicht selbst mit aufgenommen hat. Solche Zinsen sind oft nicht abziehbar (H 21.2 EStH). |

Je Eintrag unter `darlehen`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `vermischt` | Das geliehene Geld lief über ein Konto mit anderem Geld, und es lässt sich nicht nachweisen, was damit bezahlt wurde. |
| `nochNichtAusgezahlt` | Das Darlehen war bei der ersten Zinszahlung dieses Jahres noch nicht ganz ausgezahlt oder noch nicht ganz verwendet. |
| `ungleichGetilgt` | Ein Teil des Darlehens wurde gezielt für einen der Zwecke getilgt, oder es wurde später aufgestockt. |
| `zweckGeaendert` | Etwas, das mit dem Darlehen bezahlt wurde, ist inzwischen verkauft, verschenkt oder anders genutzt. |
| `fremdwaehrung` | Das Darlehen lautet auf eine fremde Währung oder hat ein solches Darlehen abgelöst. |

<!-- fragen:ende -->
