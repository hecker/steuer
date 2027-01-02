# Die Liquidationsdatei

Eine JSON-Datei je GmbH oder UG, die aufgelöst wird: letzter Abschluss, Termine, alles, was danach passiert, und die Gesellschafter. Fertiges Beispiel: [`beispiel/liquidation-2027.json`](../beispiel/liquidation-2027.json).

```sh
pnpm steuern liquidation <datei>          # Termine, Bilanzen, Steuern, Verteilung, Folgen für die Gesellschafter
pnpm steuern liquidation <datei> --json   # zur Weiterverarbeitung
```

Du kannst vorher planen: Trag erwartete Tage und Beträge ein und ersetze sie später durch die echten.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`. Die Auflösung muss 2026 oder 2027 liegen, die Verteilung höchstens drei Jahre später.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-liquidation/1"` |
| `firma`, `rechtsform` | Name, und `"gmbh"` oder `"ug"` |
| `stammkapital` | ganzes Stammkapital laut Vertrag. Es muss voll eingezahlt sein |
| `einlagekonto` | steuerliches Einlagekonto aus dem letzten Bescheid |
| `sonderausweis` | Sonderausweis nach § 28 KStG aus dem letzten Bescheid. Es gibt ihn nur, wenn Stammkapital aus Gewinnen erhöht wurde. Sonst `"0,00"` |
| `verlustvortragKoerperschaftsteuer`, `verlustvortragGewerbesteuer` | aus den letzten Bescheiden, sonst `"0,00"` |
| `letzterAbschluss` | Stichtag des letzten Abschlusses, immer der Tag vor `aufloesung`. Mitten im Jahr ist das ein kurzes Geschäftsjahr |
| `beschluss` | Tag des Beschlusses |
| `aufloesung` | erster Tag der Liquidation. Liegt er nach dem Beschluss, muss er darin stehen |
| `glaeubigeraufruf` | Tag, an dem der Aufruf im Bundesanzeiger erschienen ist. Verlangt der Vertrag weitere Blätter, der späteste Tag |
| `verteilung` | Tag der Schlussverteilung, frühestens am Tag nach dem Sperrjahr |
| `abschluesse` | `"kalenderjahr"` oder `"zwoelf-monate"` ab der Auflösung. Das Gesetz sagt nur „für den Schluss eines jeden Jahres“. Beginnt die Liquidation am 1. Januar, ist beides gleich |
| `hebesaetze` | Hebesatz der Gemeinde für jedes Jahr der Liquidation, z. B. `{ "2027": 410, "2028": 410 }` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

## `vermoegen` und `schulden`

Die Werte aus dem letzten Abschluss. Jeder Posten braucht einen eigenen Namen.

| Feld | Bedeutung |
| --- | --- |
| `name` | frei wählbar. Vorgänge beziehen sich darauf |
| `art` | Vermögen: `bank`, `forderung` oder `gegenstand`. Schulden: `verbindlichkeit`, `rueckstellung`, `steuer`, `umsatzsteuer` oder `gesellschafterdarlehen` |
| `buchwert` | nur Vermögen: Wert im letzten Abschluss |
| `niedrigererWert` | nur Vermögen, freiwillig: Wert in der Eröffnungsbilanz, wenn er niedriger ist, z. B. weil ein Gerät verkauft werden soll (§ 71 Abs. 2 Satz 3 GmbHG) |
| `betrag` | nur Schulden |

Rückstellungen stehen ohne Umsatzsteuer. `steuer` ist Körperschaftsteuer, Soli oder Gewerbesteuer für Jahre vor der Auflösung.

## `vorgaenge`

Alles nach der Auflösung, mit `art` und `datum`. Am Ende darf nur noch Geld auf dem Konto sein.

| `art` | Weitere Felder | Wofür |
| --- | --- | --- |
| `einzug` | `posten`, `betrag` | Kunde zahlt eine alte Forderung, auch in Teilen |
| `verkauf` | `posten`, `netto`, `umsatzsteuer`, `bezahltAm` | ein ganzer Gegenstand wird verkauft |
| `abwertung` | `posten`, `betrag` | Forderung fällt aus, oder ein Gegenstand ist weniger wert |
| `zahlung` | `posten`, `betrag`, `umsatzsteuer` | alte Schuld bezahlen. `umsatzsteuer` nur bei einer Rückstellung: die Vorsteuer aus der Rechnung, zusätzlich zum Betrag |
| `aufloesung-rueckstellung` | `posten`, `betrag`, `zaehltFuerSteuer` | Rückstellung oder Steuer war zu hoch eingeplant |
| `ertrag` | `was`, `netto`, `umsatzsteuer`, `bezahltAm`, `zaehltFuerSteuer` | neue Einnahme, auch der Verkauf von Software oder Marke, die nicht in den Büchern steht |
| `kosten` | `was`, `netto`, `umsatzsteuer`, `bezahltAm`, `zaehltFuerSteuer` | neue Ausgabe |
| `umsatzsteuer-zahlung`, `umsatzsteuer-erstattung` | `betrag` | Zahlung an das Finanzamt oder von ihm |
| `steuer-vorauszahlung` | `betrag` | Vorauszahlung auf Körperschaftsteuer, Soli oder Gewerbesteuer für die Zeit der Liquidation |

- `bezahltAm` ist nur nötig, wenn das Geld an einem anderen Tag fließt als `datum`. Spätestens am Tag der Verteilung muss alles bezahlt sein. Die letzte Rechnung, z. B. vom Notar für die Löschung, zahlst du deshalb vorher oder als Vorschuss.
- Kann die GmbH die Vorsteuer nicht abziehen, trag bei `kosten` den ganzen Betrag als `netto` ein und `"0,00"` als `umsatzsteuer`.
- `zaehltFuerSteuer` ist `false` bei Körperschaftsteuer, Soli und Gewerbesteuer und allem, was dazu gehört, z. B. Nachzahlungen für frühere Jahre. Ebenso bei Kosten, die nie abziehbar sind, z. B. Bußgeldern. Zählt nur ein Teil, mach zwei Vorgänge daraus.
- Die Steuer auf den Gewinn der Liquidation rechnet das Programm selbst. Trag sie nicht ein.

## `gesellschafter`

Alle, mit allen Anteilen.

| Feld | Bedeutung |
| --- | --- |
| `name`, `art` | `"mensch"` oder `"gmbh"` (auch UG) |
| `nennbetrag` | Summe der Nennbeträge der eigenen Geschäftsanteile |
| `anschaffungskosten` | nur Mensch: Kaufpreis oder eingezahltes Stammkapital, mit Nebenkosten und weiteren Einlagen. Nach Erbe oder Geschenk die Kosten des Vorgängers |
| `buchwert` | nur GmbH: Wert der Beteiligung in ihrer Steuerbilanz |
| `eingebrachtAm` | Tag der Einbringung, wenn die Anteile aus einem Anteilstausch oder der Einbringung eines Betriebs unter dem wahren Wert stammen, sonst `null`. Läuft die Sperrfrist von sieben Jahren noch, warnt das Programm |
| `kirchensteuer` | nur Mensch. Bei `true` rechnet das Programm die einbehaltene Steuer nicht |
| `verlustZaehlt` | nur Mensch, siehe unten |
| `hebesatz` | nur GmbH: Hebesatz an ihrem Sitz im Jahr der Verteilung |
| `anteilSeitJahresbeginn` | nur GmbH: Gehörte ihr der Anteil schon am 1. Januar des Jahres der Verteilung? |

`verlustZaehlt` ist `true`, wenn beides stimmt (§ 17 Abs. 2 Satz 6 EStG):

- Du hast die Anteile in den letzten fünf Jahren nicht geschenkt bekommen.
- Dir gehörte in den letzten fünf Jahren immer mindestens 1 %, oder du hast mit Gründung oder Kauf mindestens 1 % erreicht.

Sonst `false`. Bleibt dann ein Verlust, rechnet das Programm ihn nicht.

## So rechnet das Programm

1. **Gewinn:** Vermögen am Ende minus Vermögen im letzten Abschluss (§ 11 KStG). Dafür gilt ein einziger Zeitraum, auch über mehrere Jahre.
2. **Körperschaftsteuer:** mit dem Satz des Jahres, in dem die Liquidation endet: 2027 15 %, 2028 14 %, 2029 13 %, 2030 12 %.
3. **Gewerbesteuer:** Der Gewinn wird nach Kalendermonaten auf die Jahre verteilt. Angefangene Monate zählen voll (§ 16 GewStDV).
4. **Verteilung:** Was über Stammkapital und Einlagekonto hinausgeht, ist Kapitalertrag. Ein Sonderausweis zählt auch dazu.
5. **Gesellschafter:** Auf den Kapitalertrag behält die GmbH 25 % und Soli ein. Der Rest wird mit den Anschaffungskosten verglichen.

Die Bilanzen zeigen Zahlen, keine fertigen Abschlüsse. Was nicht amtlich geklärt ist, steht in der Ausgabe unter „Offen“.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `insolvenz` | Die GmbH kann fällige Rechnungen nicht bezahlen, das Vermögen deckt die Schulden womöglich nicht, oder ein Insolvenzverfahren läuft. Dann kann eine Pflicht zum Insolvenzantrag bestehen, auch für Liquidatoren (§ 15a InsO). Bitte sofort an eine Kanzlei für Insolvenzrecht wenden. |
| `einlagenOffen` | Das Stammkapital ist nicht voll eingezahlt. |
| `ausschuettungInLiquidation` | Nach der Auflösung wurde oder wird vor der Schlussverteilung schon etwas an Gesellschafter gezahlt, auch ein Gewinn aus einem früheren Jahr, ein Abschlag oder ein Darlehen. |
| `sachverteilung` | Gesellschafter bekommen statt Geld auch Gegenstände, Rechte oder Forderungen. |
| `andereVerteilung` | Der Gesellschaftsvertrag oder ein Beschluss verteilt den Rest anders als nach den Geschäftsanteilen, oder die GmbH hält eigene Anteile. |
| `streitigeSchulden` | Eine Schuld ist streitig, noch nicht fällig oder der Gläubiger meldet sich nicht, sodass Geld hinterlegt oder Sicherheit geleistet werden muss. |
| `gesellschafterSchuldet` | Ein Gesellschafter oder eine ihm nahestehende Person schuldet der GmbH Geld. |
| `verdeckteAusschuettung` | Gesellschafter oder ihnen nahestehende Personen kaufen etwas unter Wert, oder die GmbH zahlt ihnen mehr als üblich. |
| `glaeubigerVerzichtet` | Ein Gläubiger verzichtet auf sein Geld, auch ein Gesellschafter auf sein Darlehen. |
| `immobilien` | Der GmbH gehört ein Grundstück oder Gebäude. |
| `beteiligungen` | Die GmbH hält Anteile an anderen Gesellschaften, Fonds, Wertpapiere oder Krypto, oder es gibt einen Organkreis. |
| `steuerabzug` | Die GmbH bekommt Zinsen oder andere Erträge, von denen schon Kapitalertragsteuer abgezogen ist. |
| `andereSteuerwerte` | Ein Posten hat in der Steuerbilanz einen anderen Wert als in der Handelsbilanz. |
| `abweichendesWirtschaftsjahr` | Das Geschäftsjahr war vor der Auflösung nicht das Kalenderjahr. Ein kurzes Geschäftsjahr bis zur Auflösung ist erlaubt. |
| `mehrereGemeinden` | Es gab oder gibt Betriebsstätten in mehreren Gemeinden oder im Ausland, oder die GmbH zieht während der Liquidation um. |
| `hoheFinanzierungskosten` | Zinsen, Mieten, Leasing und Lizenzen kosten in der ganzen Liquidation zusammen mehr als 200.000 €, oder andere Beträge sind bei der Gewerbesteuer hinzuzurechnen oder zu kürzen, z. B. Spenden. |
| `verlusteUnsicher` | In den letzten fünf Jahren haben mehr als 50 % der Anteile den Besitzer gewechselt, und es gibt Verlustvorträge. |
| `nichtKlein` | Die GmbH ist mittelgroß oder groß, oder ihr Abschluss muss geprüft werden. |
| `auslandGesellschafter` | Ein Gesellschafter wohnt oder sitzt nicht in Deutschland. |
| `nichtPrivatvermoegen` | Ein Mensch hält seine Anteile in einem Betrieb oder über eine Personengesellschaft oder Treuhand. |

<!-- fragen:ende -->
