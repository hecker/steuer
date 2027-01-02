# Die Offenlegungsdatei

Eine JSON-Datei je Gesellschaft und Geschäftsjahr. Sie ergänzt den fertigen Abschluss um das, was das Unternehmensregister braucht. Die Zahlen der Bilanz stehen nicht darin: Das Programm rechnet sie aus den Dateien des Abschlusses neu. Beispiele: [`offenlegung-gmbh-2026.json`](../beispiel/offenlegung-gmbh-2026.json) und [`offenlegung-holding-2026.json`](../beispiel/offenlegung-holding-2026.json).

```sh
# GmbH oder UG mit laufendem Geschäft
pnpm steuern offenlegung <datei> --anlage <buchungsdatei> --anlage <abschlussdatei>
# Holding
pnpm steuern offenlegung <datei> --anlage <holdingdatei>

pnpm steuern offenlegung … --protokoll                 # Vorlage für den Beschluss der Gesellschafter
pnpm steuern offenlegung … --rtf > offenlegung.rtf     # Datei zum Hochladen
pnpm steuern offenlegung … --json                      # zur Weiterverarbeitung
```

Das Programm lädt nichts hoch. `--rtf` gibt es erst, wenn der Abschluss festgestellt und unterschrieben und [nichts mehr offen ist](abgabe.md).

## Was eingereicht wird

| Größe laut Abschluss | Unterlagen | `weg` |
| --- | --- | --- |
| Kleinstgesellschaft | Bilanz mit Buchstaben, Angaben darunter, kein Anhang | `hinterlegen` oder `veroeffentlichen` |
| kleine Gesellschaft, auch jede reine Holding | Bilanz mit Buchstaben und römischen Zahlen, Anhang | nur `veroeffentlichen` |
| nicht eindeutig | wie bei einer kleinen Gesellschaft | nur `veroeffentlichen` |

Die Gewinn- und Verlustrechnung bleibt in allen Fällen privat. Hat eine Kleinstgesellschaft einmal veröffentlicht, kann sie für dieses Jahr nicht mehr zum Hinterlegen wechseln.

**Bricht ab:** Bilanz und Anhang einer UG oder früheren UG, die im Vorjahr Gewinn und eine gesetzliche Rücklage hatte und in diesem Jahr nichts einstellt, z. B. wegen eines Verlusts. Dann zeigen die beiden Bilanzen Gewinn und Vortrag verschieden.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Zwei Jahre:** Felder mit `jahr` und `vorjahr` meinen den 31.12. dieses Jahres und den davor. Im Jahr der Gründung ist `vorjahr` überall `"0,00"`.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-offenlegung/1"` |
| `jahr` | Geschäftsjahr, 2025 bis 2027. Es muss vorbei sein |
| `weg` | `"hinterlegen"` oder `"veroeffentlichen"` |
| `firma`, `sitz`, `registergericht`, `registernummer` | genau wie im Handelsregister, z. B. `"HRB 12345"`. Wer als UG begonnen hat und heute mindestens 25.000 € Stammkapital hat, darf den Namen mit „UG (haftungsbeschränkt)“ behalten |
| `geschaeftsfuehrung` | Namen aller Geschäftsführer, sie unterschreiben alle |
| `festgestelltAm` | Tag des Beschlusses, vorher `null` |
| `unterzeichnetAm` | Datum bei den Unterschriften unter dem Abschluss, vorher `null` |
| `uebermitteltAm` | Tag des Hochladens, vorher `null` |
| `forderungenUeberEinJahr` | Teil der Forderungen, der erst nach mehr als einem Jahr fällig ist, auch Kautionen und Darlehen an Gesellschafter. Ausleihungen im Anlagevermögen zählen nicht. Höchstens so viel wie „Forderungen und sonstige Vermögensgegenstände“ im Abschluss |
| `schuldenUeberEinJahr` | Teil der Schulden, der erst nach mehr als einem Jahr fällig ist. Bei Raten nur der Teil, der danach gezahlt wird. Rückstellungen zählen nicht |
| `forderungenGegenGesellschafter` | alles, was Gesellschafter der Gesellschaft schulden. Eingefordertes und noch nicht gezahltes Stammkapital zählt hier nicht, es bekommt eine eigene Zeile |
| `schuldenGegenueberGesellschaftern` | alles, was die Gesellschaft Gesellschaftern schuldet: Darlehen, offene Gehälter, offene Rechnungen |
| `haftungen` | Bürgschaften und andere Haftungen für fremde Schulden, sonst `[]` |
| `kredite` | Vorschüsse und Kredite an Geschäftsführung, Aufsichtsrat oder Beirat, sonst `[]` |
| `anhang` | nur wenn ein Anhang nötig ist, siehe unten |
| `beschluss` | nur für `--protokoll`, siehe unten |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

**`haftungen`:** `art` (`wechsel`, `buergschaft`, `gewaehrleistung`, `sicherheit-fuer-andere`), `betrag`, `sicherheit` (Text oder `null`), `gegenueberVerbundenen`, `altersversorgung` und `fuerOrgane`, alle drei mit `true` oder `false`. `fuerOrgane` heißt: zugunsten von Geschäftsführung, Aufsichtsrat oder Beirat.

**`kredite`:** `an` (`geschaeftsfuehrung`, `aufsichtsrat`, `beirat`), `betrag` am 31.12., `zinssatz` und `bedingungen` als Text, `zurueckgezahlt` und `erlassen` im Geschäftsjahr.

## `anhang`

| Feld | Bedeutung |
| --- | --- |
| `schuldenUeberFuenfJahre` | Teil der Schulden, der erst nach mehr als fünf Jahren fällig ist |
| `gesicherteSchulden` | Liste mit `betrag` und `sicherheit`, z. B. Grundschuld oder verpfändetes Guthaben, sonst `[]` |
| `verpflichtungen` | Pflichten, die nicht in der Bilanz stehen und für die Finanzlage wichtig sind, z. B. lange Mietverträge. Je Eintrag `was`, `betrag`, `gegenueberVerbundenen`, `altersversorgung`. Den Gesamtbetrag rechnet das Programm |
| `weitere` | weitere Sätze für den Anhang, sonst `[]`. Sie werden veröffentlicht |

Bewertung und Zahl der Arbeitnehmer schreibt das Programm selbst. Lies jeden Satz: Stimmt einer nicht, nutz die Datei nicht.

## `beschluss`

| Feld | Bedeutung |
| --- | --- |
| `ort` | Ort der Versammlung |
| `alleAnwesend` | `true`: alle Gesellschafter sind da oder vertreten. Sonst bricht das Programm ab |
| `besondereRegeln` | `true`, wenn der Gesellschaftsvertrag Mehrheit, Stimmen, Gewinn oder Zuständigkeit anders regelt. Dann bricht das Programm ab |
| `gesellschafter` | Liste mit `name`, `anteil` am Stammkapital und bei Bedarf `vertretenDurch`. Zusammen ergeben sie das Stammkapital |
| `ausschuettung` | Betrag vor Steuern, `"0,00"` bei keiner |
| `fruehereAusschuettungen` | was seit dem Ende des Geschäftsjahres schon ausgeschüttet wurde, vor Steuern, sonst `"0,00"`. Die Bilanz zeigt dieses Geld noch im Vortrag |
| `auszahlungAm` | nur mit Ausschüttung |

Steuer, Anmeldung und Steuerbescheinigung zur Ausschüttung rechnet der Befehl [`ausschuettung`](ausschuettungsdatei.md). Eine UG unter 25.000 € Stammkapital kann hier nur im Jahr nach dem Geschäftsjahr auszahlen. Eine Ausschüttung darf höchstens so hoch sein wie Jahresergebnis und Vortrag, bei der UG ohne die gesetzliche Rücklage. Das Protokoll geht nicht an das Unternehmensregister.

## Fristen

- **Feststellen:** elf Monate nach dem Stichtag, also bis 30.11. (§ 42a Abs. 2 GmbHG).
- **Einreichen:** ein Jahr nach dem Stichtag, also bis 31.12. (§ 325 Abs. 1a HGB). Es zählt der Tag der Übermittlung. Vorher muss der Abschluss festgestellt sein.
- **Wochenende:** Dass sich die Frist dann verschiebt, haben wir nicht belegt gefunden. Das Programm verschiebt nichts und weist darauf hin.

## Dateiformat

Das Unternehmensregister nimmt ohne Zusatzprogramm RTF-, Word-, Excel- und PDF-Dateien an und wandelt sie gegen Entgelt um. Der Preis hängt an der Zahl der Zeichen, das Programm schätzt ihn. Mit dem Formular im Browser entfällt er. XML und XBRL schreibt das Programm nicht: Die amtliche Beschreibung gibt es nur nach persönlicher Freischaltung.

## Quellen

- Größe, Bilanz und Anhang: §§ [264](https://www.gesetze-im-internet.de/hgb/__264.html), [265](https://www.gesetze-im-internet.de/hgb/__265.html), [266](https://www.gesetze-im-internet.de/hgb/__266.html), [268](https://www.gesetze-im-internet.de/hgb/__268.html), [284](https://www.gesetze-im-internet.de/hgb/__284.html), [285](https://www.gesetze-im-internet.de/hgb/__285.html), [288](https://www.gesetze-im-internet.de/hgb/__288.html) HGB
- Offenlegung: §§ [325](https://www.gesetze-im-internet.de/hgb/__325.html), [326](https://www.gesetze-im-internet.de/hgb/__326.html), [328](https://www.gesetze-im-internet.de/hgb/__328.html), [335](https://www.gesetze-im-internet.de/hgb/__335.html) HGB
- Gesellschafter: §§ [4](https://www.gesetze-im-internet.de/gmbhg/__4.html), [5a](https://www.gesetze-im-internet.de/gmbhg/__5a.html), [29](https://www.gesetze-im-internet.de/gmbhg/__29.html), [42](https://www.gesetze-im-internet.de/gmbhg/__42.html), [42a](https://www.gesetze-im-internet.de/gmbhg/__42a.html), [46](https://www.gesetze-im-internet.de/gmbhg/__46.html) bis [48](https://www.gesetze-im-internet.de/gmbhg/__48.html), [51](https://www.gesetze-im-internet.de/gmbhg/__51.html) GmbHG
- Dateien und Kosten: [Nutzungsbedingungen](https://www.publikations-plattform.de/order/D088.pdf), [Preisliste](https://www.publikations-plattform.de/order/D051Preisliste.pdf), [Kostenverzeichnis zum JVKostG](https://www.gesetze-im-internet.de/jvkostg/anlage.html)

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `abschlussWeichtAb` | Der aufgestellte Abschluss hat andere Zahlen als die Ausgabe von „holding“ oder „gmbh“. |
| `vorjahrWeichtAb` | Die Bilanz des Vorjahres wurde mit anderen Zahlen oder anders gegliedert festgestellt, als es in „vorjahr“ steht, oder sie lässt sich aus einem anderen Grund nicht vergleichen. |
| `schonEingereicht` | Für dieses Jahr wurde schon ein Abschluss eingereicht, der jetzt geändert oder ersetzt werden soll. |
| `pruefung` | Der Abschluss muss von einer Wirtschaftsprüfung geprüft werden oder wurde freiwillig geprüft. |
| `besondereGesellschaft` | Die Gesellschaft ist eine Bank, Versicherung, Investment- oder Unternehmensbeteiligungsgesellschaft oder ihre Anleihen werden an der Börse gehandelt. |
| `konzern` | Die Gesellschaft wird in einen Konzernabschluss einbezogen oder nutzt deshalb Befreiungen bei der Offenlegung. |
| `andereMethoden` | Bewertung oder Bilanzierung sind anders als im Vorjahr oder anders, als es das Programm rechnet, z. B. nicht lineare Abschreibung. |
| `sonderposten` | Es gibt Derivate, Sicherungsgeschäfte, miteinander verrechnete Posten, latente Steuern oder einen gekauften Firmenwert. |
| `besondereUmstaende` | Besondere Umstände führen dazu, dass der Abschluss kein zutreffendes Bild der Lage zeigt (§ 264 Abs. 2 HGB). |

<!-- fragen:ende -->
