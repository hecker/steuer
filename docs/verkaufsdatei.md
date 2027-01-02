# Die Verkaufsdatei

Für den Verkauf von Anteilen an einer deutschen GmbH oder UG in den Jahren 2025 bis 2027, geplant oder schon geschehen. Verkaufen kann eine Person aus ihrem Privatvermögen oder eine Holding (GmbH oder UG). Fertige Beispiele: [`firmenverkauf-2026.json`](../beispiel/firmenverkauf-2026.json) und [`firmenverkauf-holding-2027.json`](../beispiel/firmenverkauf-holding-2027.json).

```sh
pnpm steuern firmenverkauf <verkaufsdatei>                                 # was nach Steuern bleibt
pnpm steuern firmenverkauf <verkaufsdatei> --anlage <anteilstauschdatei>   # mit Prüfung der Sperrfrist
pnpm steuern firmenverkauf <verkaufsdatei> --json                          # zur Weiterverarbeitung
```

**Nur ein fester Preis, der auf einmal kommt.** Raten, Earn-out und eine neue Beteiligung beim Käufer brechen ab. Das Ergebnis ist eine Rechnung mit deinen Angaben, kein Rat zum Verkauf.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-firmenverkauf/1"` |
| `gesellschaft` | Name der GmbH, deren Anteile verkauft werden |
| `verkaeufer` | `"privat"` oder `"holding"` |
| `stammkapital` | ganzes Stammkapital der GmbH beim Verkauf |
| `nennbetrag` | Nennbetrag der verkauften Anteile |
| `uebergang` | Tag, an dem die Anteile auf den Käufer übergehen, `JJJJ-MM-TT`. Er entscheidet über das Steuerjahr, nicht die Zahlung |
| `kaufpreis` | Preis für die Anteile |
| `verkaufskosten` | Kosten, die der Verkäufer für den Verkauf trägt, z. B. Notar, Anwalt, Makler. Ohne abziehbare Umsatzsteuer |
| `anschaffungskosten` | privat: was die verkauften Anteile gekostet haben, mit Nebenkosten und späteren Einlagen (§ 17 Abs. 2a EStG). Holding: ihr Buchwert in der Steuerbilanz. Nur der Teil, der verkauft wird |
| `privat` oder `holding` | je nach `verkaeufer`, siehe unten. Der andere Abschnitt fehlt ganz |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

### `privat`

| Feld | Bedeutung |
| --- | --- |
| `hoechsterAnteil` | dein höchster Anteil an der GmbH in den letzten fünf Jahren vor dem Verkauf, in Prozent, z. B. `"33,333333"`. Unter 1 % gilt eine andere Steuer, das Programm bricht ab |
| `zusammen` | `true`, wenn du zusammen mit deinem Ehepartner eine Steuererklärung machst |
| `zuVersteuern` | zu versteuerndes Einkommen dieses Jahres **ohne** den Verkauf, geschätzt oder aus dem Befehl `est`. Bei `zusammen` für beide. Ist es negativ, bricht das Programm ab |

### `holding`

| Feld | Bedeutung |
| --- | --- |
| `name` | Name der Holding |
| `hebesatz` | Hebesatz der Gewerbesteuer am Sitz der Holding, ohne Anführungszeichen |
| `ergebnisKoerperschaftsteuer` | steuerliches Ergebnis des Jahres **ohne** den Verkauf und vor alten Verlusten. Verlust mit Minus |
| `ergebnisGewerbesteuer` | dasselbe für die Gewerbesteuer |
| `verlustvortragKoerperschaftsteuer`, `verlustvortragGewerbesteuer` | festgestellte Verluste aus Vorjahren laut Bescheid, sonst `"0,00"` |
| `eingebracht` | Hat die Holding die Anteile bekommen, weil jemand sie zum Buchwert eingebracht hat? `"ja"`, `"nein"` oder `"unklar"`. Bei `"unklar"` bricht das Programm ab. Es steht im Notarvertrag. Hat die Holding selbst einen Betrieb in die GmbH eingebracht, gehört das nicht hierher, sondern zu `ausBetriebseinbringung` bei `ausschluss` |
| `davonEingebracht` | nur bei `"ja"`: Nennbetrag der verkauften Anteile, die aus der Einbringung stammen |

## Sperrfrist

Hat ein Gründer seine Anteile zum Buchwert in die Holding eingebracht, läuft sieben Jahre lang eine Sperrfrist. Verkauft die Holding vorher, zahlt **der Gründer** rückwirkend Steuern ([§ 22 Abs. 2 UmwStG](https://www.gesetze-im-internet.de/umwstg_2006/__22.html)). Je volles Jahr wird es ein Siebtel weniger.

Dafür braucht das Programm die [Anteilstauschdatei](anteilstauschdatei.md) als `--anlage`. Die Namen der GmbH und der Holding müssen in beiden Dateien gleich sein, `gemeinerWert` muss dort ausgefüllt sein. Den Verkauf setzt das Programm selbst ein.

Die Ausgabe nennt den Betrag, den der Gründer versteuert, und ein Beispiel mit dem höchsten Steuersatz. Seine echte Steuer hängt von seinem Einkommen im Jahr der Einbringung ab, das rechnet das Programm nicht. Sie ist in „Bleibt in der Holding“ **nicht** abgezogen.

## So rechnet das Programm

**Privat**, [§ 17 EStG](https://www.gesetze-im-internet.de/estg/__17.html):

1. Preis minus Kosten minus Anschaffungskosten ist der Gewinn. Ein Verlust bricht ab.
2. Davon sind 60 % steuerpflichtig ([§ 3 Nr. 40 Buchst. c](https://www.gesetze-im-internet.de/estg/__3.html), [§ 3c Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__3c.html)).
3. Minus Freibetrag: 9.060 € für die ganze GmbH, bei 10 % der Anteile ein Zehntel. Er sinkt um jeden Euro, den die 60 % über 36.100 € liegen, auch hier nur anteilig.
4. Steuer mit dem Verkauf minus Steuer ohne den Verkauf, mit Soli. Für 2027 gilt nach heutigem Gesetz der Tarif von 2026. Ein Entwurf im Bundestag kann das noch ändern, das Programm weist darauf hin.

**Holding**, [§ 8b KStG](https://www.gesetze-im-internet.de/kstg_1977/__8b.html):

1. Vom Gewinn zählen 5 % für Körperschaftsteuer, Soli und Gewerbesteuer. Ein Verlust zählt gar nicht.
2. Laufende und alte Verluste werden verrechnet, mit den Grenzen über 1 Mio. €.
3. Die Steuer ist der Unterschied zwischen dem Jahr mit und ohne Verkauf.
4. Als Rechenbeispiel zeigt die Ausgabe, was ankommt, wenn die Holding den ganzen Gewinn an dich ausschüttet.

**Offen:** In welche Zeile von Anlage G und den Erklärungen der Holding die Beträge gehören, ist nicht amtlich geprüft. Das Programm nennt deshalb keine Zeile.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `raten` | Der Preis kommt nicht auf einmal: Raten, Rente, ein gestundeter Teil, Geld auf einem Treuhandkonto oder ein Darlehen an den Käufer (R 17 Abs. 7 EStR). |
| `preisOffen` | Der Preis steht noch nicht fest: Earn-out, Bonus nach Zielen oder eine spätere Anpassung des Preises. Für Verkäufe ab 2027 gibt es dafür eine neue Regel (§ 17 Abs. 2 Satz 7 EStG). |
| `rueckbeteiligung` | Der Verkäufer bekommt Anteile an der Firma des Käufers oder beteiligt sich dort wieder. |
| `andereZahlungen` | Der Käufer zahlt auch für etwas anderes als die Anteile, z. B. für ein Wettbewerbsverbot, Beratung, ein Gesellschafterdarlehen oder einen Gewinnanspruch (H 17 Abs. 7 EStH). |
| `nichtMarktpreis` | Der Preis ist kein Preis wie unter Fremden, z. B. beim Verkauf an Angehörige, an die eigene Firma oder teilweise geschenkt. |
| `ausland` | Verkäufer oder GmbH sitzt oder wohnt im Ausland, ist von dort zugezogen, oder der Preis ist nicht in Euro. |
| `eigeneAnteile` | Die GmbH hält eigene Anteile, oder sie ist selbst der Käufer. |
| `einlageOffen` | Auf die verkauften Anteile ist das Stammkapital nicht ganz eingezahlt. |
| `geldAusEinlagen` | Die GmbH hat Einlagen zurückgezahlt, das Kapital herabgesetzt oder wird aufgelöst (§ 17 Abs. 4 EStG). |
| `darlehenOderBuergschaft` | Ein Darlehen an die GmbH oder eine Bürgschaft für sie ist ausgefallen und soll mitzählen (§ 17 Abs. 2a EStG). |
| `treuhand` | Jemand hält die Anteile als Treuhänder, oder es gibt Optionen, Vorverträge oder virtuelle Anteile für Mitarbeiter, die beim Verkauf bezahlt werden. |
| `weitereVerkaeufe` | In demselben Jahr gibt es noch einen Verkauf von Anteilen an dieser oder einer anderen Firma, beim gemeinsamen Versteuern auch durch den Ehepartner. |

Dazu bei `privat`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `betriebsvermoegen` | Die Anteile gehören zum Vermögen eines Einzelunternehmens oder einer Personengesellschaft, auch bei einer Betriebsaufspaltung (R 17 Abs. 1 EStR). |
| `geschenktOderGeerbt` | Die Anteile sind ganz oder teilweise geschenkt oder geerbt (§ 17 Abs. 2 Satz 5 EStG). |
| `ausEinbringung` | Die Anteile kamen aus einer Einbringung oder Umwandlung, z. B. Anteile an einer Holding, in die eine GmbH eingebracht wurde. Dafür gilt § 22 UmwStG, siehe den Befehl „anteilstausch“. |
| `mitarbeiteranteile` | Die Anteile kamen verbilligt vom Arbeitgeber, oder der Gewinn kann Arbeitslohn sein. |
| `besondereSteuer` | Für das Jahr gibt es Besonderheiten bei der Steuer: Elterngeld, Arbeitslosengeld oder ähnliche Zahlungen, ausländische Einkünfte, eine Abfindung mit ermäßigtem Steuersatz oder einen Verlust aus einem anderen Jahr. |

Dazu bei `holding`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `ausBetriebseinbringung` | Die Holding hat Anteile an der GmbH bekommen, weil sie einen Betrieb oder einen Teil davon dort eingebracht oder ausgegliedert hat, oder die Anteile kommen aus einer Abspaltung oder anderen Umwandlung. Dann kann ein viel größerer Teil des Gewinns zu versteuern sein als 5 % (§ 22 Abs. 1, § 15 Abs. 2 UmwStG). |
| `finanzunternehmen` | Die Holding ist eine Bank oder ein Finanzinstitut, oder einer Bank gehört mehr als die Hälfte der Holding und die Anteile waren von Anfang an zum schnellen Verkauf gedacht (§ 8b Abs. 7 KStG). |
| `fruehereAbschreibung` | Die Holding hat die Anteile früher mit Wirkung für die Steuer abgeschrieben (§ 8b Abs. 2 Satz 4 KStG). |
| `organschaft` | Zwischen Holding und GmbH oder zwischen Holding und ihrer Mutter gibt es einen Gewinnabführungsvertrag. |
| `mehrereGemeinden` | Die Holding hat Betriebsstätten in mehr als einer Gemeinde (§ 28 GewStG). |
| `abweichendesJahr` | Das Geschäftsjahr der Holding ist nicht das Kalenderjahr. |

<!-- fragen:ende -->
