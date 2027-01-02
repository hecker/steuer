# Die Einbringungsdatei

Eine JSON-Datei für den Wechsel vom Einzelunternehmen in eine GmbH oder UG. Fertiges Beispiel: [`beispiel/einbringung-2027.json`](../beispiel/einbringung-2027.json).

```sh
pnpm steuern einbringung <datei>              # kurz: Kosten, Wege, Schritte mit Fristen, Sperrfrist
pnpm steuern einbringung <datei> --schreiben  # Vorlagen: Antrag auf den Buchwert, jährlicher Nachweis
pnpm steuern einbringung <datei> --json       # alles, auch die Einzelheiten
```

Die kurze Ausgabe lässt weg, was man erst beim Nachprüfen braucht. Mit `--json` steht es da: Rechenweg (`einbringung.buchwert.sofort`, `einbringung.voll`), Beträge für jedes Jahr der Sperrfrist (`einbringung.jahre`), jedes einzelne Ding (`einzeln.posten`), Erklärung und Fundstelle je Schritt (`schritte`), alle Regeln zur Holding (`holding.regeln`), weitere Hinweise (`einzelheiten`) und Quellen mit Link (`quellen`).

**Ohne Notariat und Bewertung geht es nicht.** Lass alles vor dem Notartermin von einer Steuerberatung prüfen. Danach lässt sich fast nichts mehr ändern.

**Beträge** stehen in Anführungszeichen, z. B. `"1234,56"`, **Tage** haben die Form `JJJJ-MM-TT`. Gibt es etwas nicht, steht `null` oder `[]` da. Wo `"ja"`, `"nein"` oder `"unklar"` steht, ist `"unklar"` eine richtige Antwort.

## Die drei Wege

- **Den ganzen Betrieb einbringen** (`einbringung`): Du bekommst neue Anteile. Auf Antrag übernimmt die GmbH den Buchwert, und die stillen Reserven, also Wert minus Buchwert, bleiben erst einmal unversteuert ([§ 20 UmwStG](https://www.gesetze-im-internet.de/umwstg_2006/__20.html)). Danach läuft eine Sperrfrist von sieben Jahren ([§ 22 UmwStG](https://www.gesetze-im-internet.de/umwstg_2006/__22.html)).
- **Einzelne Dinge übertragen** (`einzeln`): verkaufen, ohne Geld geben oder der GmbH nur überlassen. Den Buchwert gibt es hier nicht.
- **Neu anfangen** (`einzeln` mit leerer Liste): Nichts geht über, der alte Betrieb läuft aus.

Füll einen Weg aus oder beide Abschnitte zum Vergleich.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-einbringung/1"` |
| `person`, `betrieb`, `gesellschaft` | du, dein Einzelunternehmen und die GmbH oder UG |
| `rechtsform` | `"gmbh"` oder `"ug"`. Bei einer UG sind Sacheinlagen ausgeschlossen ([§ 5a Abs. 2 GmbHG](https://www.gesetze-im-internet.de/gmbhg/__5a.html)), deshalb gibt es dort nur `einzeln`. Ausnahme: Eine bestehende UG erhöht ihr Stammkapital mit dem Betrieb auf mindestens 25.000 € (Abs. 5). Dann hier `"gmbh"` und bei `weg` `sachkapitalerhoehung` eintragen |
| `gewinnermittlung` | `"euer"` oder `"bilanz"`, so wie dein Betrieb bisher rechnet |
| `beschaeftigte` | `true`, wenn jemand bei dir angestellt ist |
| `dinge`, `schulden` | alles, was zum Betrieb gehört, siehe unten |
| `einbringung`, `einzeln`, `steuer`, `holding` | siehe unten, sonst `null` |
| `ausschluss` | Fragen mit `true` oder `false`. Bei `true` bricht das Programm ab. Die Fragen stehen [unten](#ausschlussfragen) |

### `dinge`

Gib alles an, auch was nichts gekostet hat oder längst abgeschrieben ist.

| Feld | Bedeutung |
| --- | --- |
| `name` | eindeutiger Name |
| `art` | siehe nächste Tabelle |
| `buchwert` | Wert in den Büchern am `stichtag`. Abgeschrieben: `"0,00"`. Offene Rechnungen mit Umsatzsteuer. Die Umsatzsteuer darin, die du noch nicht bezahlt hast, kommt zusätzlich unter `schulden` |
| `wert` | echter Wert am `stichtag`, ohne Umsatzsteuer. Nicht bekannt: `null`. **Das Programm schätzt ihn nie** |
| `wesentlich` | `"ja"`, `"nein"` oder `"unklar"`: Braucht der Betrieb das, um so weiterzulaufen wie bisher? Auch etwas mit viel stillen Reserven kann wesentlich sein |

| `art` | Was dazugehört |
| --- | --- |
| `anlage` | Geräte, Möbel, Auto, **gekaufte** Software, Domains und Marken |
| `selbst-geschaffen` | selbst gebaute Software, eigene Domain oder Marke. Steht nicht in der Bilanz, `buchwert` ist immer `"0,00"` ([§ 5 Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__5.html)) |
| `kunden` | Kundenstamm, Ruf, Firmenwert |
| `ware` | Ware und Material |
| `forderung` | offene Rechnungen an Kunden |
| `erstattung` | Geld, das der Betrieb noch bekommt, z. B. Vorsteuer |
| `vorausbezahlt` | schon bezahlt, aber für die Zeit nach dem Stichtag |
| `geld` | Konto und Kasse |

### `schulden`

Je Schuld `name`, `betrag` und `art`: `kredit`, `rechnung` (offene Rechnungen und Kosten), `umsatzsteuer`, `rueckstellung` oder `erhalten` (Geld für Leistungen nach dem Stichtag).

## `einbringung`

| Feld | Bedeutung |
| --- | --- |
| `weg` | `sachgruendung`: Die GmbH entsteht mit dem Betrieb. `sachkapitalerhoehung`: Eine bestehende GmbH gibt neue Anteile gegen den Betrieb aus. `aufgeld`: Die Anteile werden mit Geld bezahlt, der Betrieb kommt im selben Schritt dazu. `ausgliederung`: nach dem Umwandlungsgesetz, nur für im Handelsregister Eingetragene |
| `stichtag` | Tag, mit dessen Ende der Betrieb steuerlich übergeht. Er darf höchstens acht Monate vor Vertrag und Übergang liegen |
| `vertragAm`, `uebergangAm` | Tag beim Notariat und Tag, ab dem Nutzen und Lasten bei der GmbH liegen. Beide dürfen geplant sein |
| `anmeldungAm` | nur bei `ausgliederung`: Anmeldung zum Handelsregister |
| `neueAnteile` | Nennbetrag der neuen Anteile |
| `neueGmbh` | nur bei `aufgeld` und `ausgliederung`: `true`, wenn die GmbH mit diesem Vertrag erst entsteht |
| `alteAnteile` | nur bei einer bestehenden GmbH: Nennbetrag deiner Anteile davor. Auch sie können mitgesperrt sein ([§ 22 Abs. 7 UmwStG](https://www.gesetze-im-internet.de/umwstg_2006/__22.html)) |
| `bareinlage` | nur bei `aufgeld`: Geld, das du für die neuen Anteile einzahlst, mindestens der Nennbetrag |
| `wertBetrieb` | Wert des ganzen Betriebs am `stichtag`, nach Schulden. Nicht bekannt: `null` |
| `kosten` | Kosten der Einbringung, die du selbst trägst, z. B. Notariat und Beratung |
| `sonstigeGegenleistung` | was du neben den Anteilen bekommst, z. B. Geld oder ein Darlehen der GmbH an dich |
| `entnahmen`, `einlagen` | Geld zwischen `stichtag` und `uebergangAm` |
| `bleibt` | Dinge, die bei dir bleiben, je Eintrag `{ "name": "…" }` |
| `antragGestellt` | Tag, an dem der Antrag auf den Buchwert beim Finanzamt der GmbH ankam. Noch nicht: `null` |
| `schlussbilanzAbgegeben` | Tag, an dem die GmbH ihre erste Steuerbilanz mit dem Betrieb abgegeben hat. Das ist die für das Wirtschaftsjahr, in dem der `stichtag` liegt, beim Stichtag 31.12.2026 also die für 2026. Noch nicht: `null` |
| `nachweise` | abgegebene Nachweise wie in der [Anteilstauschdatei](anteilstauschdatei.md) |
| `imSelbenSchritt` | nur bei `aufgeld`: `true`, wenn der Betrieb im selben Vertrag oder Beschluss zugesagt wird |
| `imHandelsregister` | nur bei `ausgliederung`: `true`, wenn dein Einzelunternehmen dort steht |

## `einzeln`

| Feld | Bedeutung |
| --- | --- |
| `am` | Tag der Übergabe |
| `gruendungAm` | Tag beim Notariat, wenn die GmbH oder UG dafür neu gegründet wird. Gibt es sie schon oder steht der Tag nicht fest: `null` |
| `uebertragungen` | je Ding `ding` (Name aus `dinge`) und `weg`: `verkauf` mit `preis`, `ohne-geld` oder `ueberlassen`. Bei den ersten beiden auch `inDreiJahren`: in den letzten drei Jahren gekauft oder gebaut? Neuanfang: `[]` |
| `gleicheKunden` | Arbeitet die GmbH mit deinen bisherigen Kunden weiter? |
| `einkommen` | zu versteuerndes Einkommen in diesem Jahr ohne den Wechsel. Nicht bekannt: `null`, dann fehlt die Steuer |

## `steuer`

Ohne diesen Abschnitt (`null`) kommen nur Gewinne heraus. Alles gilt für das Jahr des `stichtag`.

| Feld | Bedeutung |
| --- | --- |
| `einkommen` | zu versteuerndes Einkommen ohne den Wechsel, mit dem laufenden Gewinn des Betriebs. Als Paar das gemeinsame |
| `zusammen` | `true` bei gemeinsamer Steuererklärung mit Ehepartner |
| `geburtstag`, `dauerndBerufsunfaehig` | für Freibetrag und ermäßigten Satz |
| `freibetragGenutzt`, `ermaessigterSatzGenutzt` | schon einmal genutzt? Beides gibt es nur einmal im Leben |

## `holding`

Sollen die Anteile später unter deine Holding: `name` und `am` (Tag des Tauschs, oder `null`). Das Programm zeigt, was das in der ersten Sperrfrist bedeutet. Den Tausch selbst beschreibt die [Anteilstauschdatei](anteilstauschdatei.md).

## So rechnet das Programm

- **Buchwert:** Dinge minus Schulden, ohne das, was bei dir bleibt. Höher muss die GmbH ansetzen, wenn die Schulden größer sind als das Vermögen, oder wenn du neben den Anteilen zu viel bekommst. Erlaubt sind 25 % des Buchwerts oder 500.000 €, aber nie mehr als der Buchwert (§ 20 Abs. 2 UmwStG).
- **Übergang von der EÜR:** Offene Rechnungen, Ware und Schulden werden so gezählt, als hättest du zur Bilanz gewechselt (R 4.5 Abs. 6 und R 4.6 EStR). Das ist auch beim Buchwert sofort Gewinn oder Verlust.
- **Voller Wert:** `wertBetrieb` minus Kosten minus Buchwert, dazu der Gewinn aus dem, was bei dir bleibt (Umwandlungssteuererlass Rn. 20.27). Der Freibetrag von 45.000 € gilt ab 55 oder bei dauernder Berufsunfähigkeit und schmilzt über 136.000 € Gewinn ab ([§ 16 Abs. 4 EStG](https://www.gesetze-im-internet.de/estg/__16.html)). Dazu die Fünftelregelung und der ermäßigte Satz ([§ 34 EStG](https://www.gesetze-im-internet.de/estg/__34.html)). Sperrfrist und Nachweise gibt es dann nicht.
- **Anschaffungskosten der Anteile:** Ansatz der GmbH plus `bareinlage`, minus Gegenleistung und Entnahmen, plus Einlagen.
- **Verkauf in der Sperrfrist:** Wert minus Kosten minus Ansatz, je vollem Jahr ein Siebtel weniger. Versteuert wird er rückwirkend im Jahr des Stichtags, ohne Freibetrag und ohne ermäßigten Satz (§ 22 Abs. 1 UmwStG).
- **Einzelne Dinge:** Es zählt immer der volle Wert. Liegt der Preis darunter, ist der Rest eine verdeckte Einlage ([§ 6 Abs. 6 EStG](https://www.gesetze-im-internet.de/estg/__6.html)). Liegt er darüber, bricht das Programm ab.
- **Steuer:** Einkommensteuer und Soli mit dem Wechsel minus ohne ihn. Gewerbesteuer und Kirchensteuer fehlen.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `mehrerePersonen` | Der Betrieb gehört nicht dir allein, sondern z. B. einer GbR, OHG oder Erbengemeinschaft. |
| `nurTeil` | Es geht um einen Teil eines Betriebs, der für sich allein laufen kann (Teilbetrieb), oder du hast mehrere Betriebe. |
| `ausland` | Du, der Betrieb oder die GmbH sitzt im Ausland, oder zum Betrieb gehört dort etwas. |
| `grundstueck` | Zum Betrieb gehört ein Grundstück, ein Gebäude oder ein Teil davon, auch ein Arbeitszimmer im eigenen Haus. Nicht gemeint ist ein Raum bis 30 m² oder bis 40.000 € Wert, den du nie in den Betrieb aufgenommen hast (§ 8 EStDV). |
| `beteiligungen` | Zum Betrieb gehören Anteile an Firmen, Wertpapiere oder Kryptowerte. |
| `andereGesellschafter` | An der GmbH ist oder wird noch jemand anderes beteiligt. |
| `gehoertHolding` | Die GmbH gehört schon deiner Holding oder einer anderen Firma. Dann bekommst nicht du die neuen Anteile, und der Weg hier passt nicht. |
| `ruecklagen` | Im Betrieb gibt es steuerfreie Rücklagen, einen Investitionsabzugsbetrag oder Gewinn, der nach § 34a EStG niedrig besteuert wurde. |
| `pension` | Der Betrieb hat Pensionen zugesagt, oder ein Vertrag mit Angehörigen oder der GmbH hängt am Betrieb, z. B. ein Nießbrauch oder eine stille Beteiligung. |
| `zwischenwert` | Die GmbH soll freiwillig mehr als den Buchwert, aber weniger als den vollen Wert ansetzen. |
| `landOderKammer` | Es geht um Land- oder Forstwirtschaft oder um einen Beruf mit Kammer, z. B. Arztpraxis, Kanzlei oder Architekturbüro. |
| `schuldenZurueck` | Schulden des Betriebs sollen bei dir bleiben, oder die GmbH übernimmt private Schulden. |
| `rueckzahlung` | Der Betrieb gehört zu einer Umwandlung, Erbschaft oder Schenkung, für die noch eine Sperrfrist läuft. |

<!-- fragen:ende -->
