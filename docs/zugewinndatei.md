# Die Zugewinndatei

Eine JSON-Datei für den Zugewinnausgleich unter Eheleuten **zu Lebzeiten**: bei einem Ehevertrag, z. B. mit Wechsel in die Gütertrennung, oder bei einer Scheidung. Im Todesfall gilt der Abschnitt `zugewinn` der [Schenkungsdatei](schenkungsdatei.md). Fertiges Beispiel: [`beispiel/zugewinn-2027.json`](../beispiel/zugewinn-2027.json).

```sh
pnpm steuern zugewinn <datei>          # Ende der Zugewinngemeinschaft 2025, 2026 oder 2027
pnpm steuern zugewinn <datei> --json   # zur Weiterverarbeitung
```

Der Befehl rechnet, was nach dem Gesetz auszugleichen ist, und zeigt die Folgen für Schenkungsteuer und Einkommensteuer. Er sagt nicht, ob ein Ehevertrag für euch richtig ist. **Lasst alles vor der Unterschrift von Notariat und Steuerberatung prüfen.** Die Schritte sind groß und lassen sich kaum zurücknehmen.

**Beträge** stehen in Anführungszeichen, z. B. `"1234,56"`, **Tage** haben die Form `JJJJ-MM-TT`. Gibt es etwas nicht, steht `null` oder `[]` da.

## Was gilt

- **Anspruch:** Jeder rechnet Vermögen am Ende minus Vermögen am Anfang. Wer mehr dazugewonnen hat, schuldet dem anderen die Hälfte des Unterschieds in Geld ([§§ 1373 bis 1378 BGB](https://www.gesetze-im-internet.de/bgb/__1378.html)).
- **Keine Schenkung:** Dieser Anspruch löst keine Schenkungsteuer aus ([§ 5 Abs. 2 ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__5.html)). Das gilt nur, wenn die Zugewinngemeinschaft wirklich endet.
- **Wo das aufhört:** Ein Ausgleich ohne Ende der Zugewinngemeinschaft ist eine Schenkung. Ändert ein Ehevertrag oder ein Vertrag zur Scheidung den Ausgleich, ist das grundsätzlich keine. Ein höherer Betrag kann aber eine sein, vor allem soweit es in erster Linie um das Erbe geht. Auch der Verzicht auf einen schon geltend gemachten Anspruch kann eine sein (R E 5.2 im [Erbschaftsteuer-Handbuch](https://erbsth.bundesfinanzministerium.de/erbsth/2020/A-ErbStG-ErbStDV-BewG/ErbStG/I-Steuerpflicht/Paragraf-5/inhalt.html)).
- **Geld vorab:** Vor dem Ende der Zugewinngemeinschaft gibt es keinen Anspruch, bei der Scheidung also nicht vor der Rechtskraft. Geld, das vorher fließt, kann zuerst eine Schenkung sein. Die Steuer darauf erlischt erst mit der Anrechnung (§ 29 Abs. 1 Nr. 3 ErbStG).
- **Gütertrennung und wieder zurück:** Das ist möglich, wenn die Zugewinngemeinschaft wirklich beendet und der Anspruch abgerechnet wurde (BFH, II R 29/02). Wie lange die Gütertrennung dauern muss, ist nicht amtlich belegt.
- **Sachen statt Geld:** Wer mit einer Immobilie oder mit Anteilen bezahlt, verkauft sie aus Sicht der Einkommensteuer. Der Preis ist der Betrag, der damit erledigt ist (BFH, IX B 114/10).
- **Notar:** nötig für den Ehevertrag ([§ 1410 BGB](https://www.gesetze-im-internet.de/bgb/__1410.html)), für eine Vereinbarung zum Ausgleich vor der Scheidung (oder vor Gericht, § 1378 Abs. 3 BGB), für Immobilien (§ 311b BGB) und für GmbH-Anteile (§ 15 GmbHG).

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-zugewinn/1"` |
| `beginn` | Tag der Hochzeit. Bei späterem Wechsel in die Zugewinngemeinschaft der Tag des Vertrags. Ehen von vor dem 01.07.1958: dieser Tag |
| `ende` | siehe unten |
| `preisindexEnde` | nur, wenn das Programm danach fragt: Verbraucherpreisindex des Statistischen Bundesamts mit 2020 = 100, z. B. `"124,5"`. Nimm den Jahreswert, solange es ihn nicht gibt den neuesten Monatswert. Das Ergebnis ist dann vorläufig |
| `personen` | genau zwei, siehe unten |
| `geschenke` | Geschenke zwischen euch, die angerechnet werden, siehe unten. Ohne: `[]` |
| `vereinbart` | Ausgleich laut Vertrag oder Entwurf. Noch keiner: `null`, dann gilt der gesetzliche Anspruch |
| `zahlungen` | womit bezahlt wird, siehe unten. Noch offen: `[]` |
| `stundung` | `"verzinst"` oder `"zinslos"`, wenn ein Teil später gezahlt wird. Sonst `null` |
| `ausschluss` | Fragen mit `true` oder `false`. Bei `true` bricht das Programm ab. Die Bedeutung steht in [`format.ts`](../packages/rechenkern/src/zugewinn/format.ts) unter `ZUGEWINN_AUSSCHLUESSE` |

### `ende`

| Feld | Bedeutung |
| --- | --- |
| `durch` | `ehevertrag` oder `scheidung` |
| `stichtag` | Für diesen Tag zählt das Vermögen am Ende. Ehevertrag: Tag beim Notar. Scheidung: Tag, an dem der Antrag zugestellt wurde ([§ 1384 BGB](https://www.gesetze-im-internet.de/bgb/__1384.html)) |
| `beendetAm` | Tag, an dem die Zugewinngemeinschaft endet. Ehevertrag: derselbe Tag. Scheidung: Tag der Rechtskraft. Er darf geplant sein |
| `danach` | nur beim Ehevertrag: `guetertrennung` oder `wieder-zugewinn` |

### `personen`

| Feld | Bedeutung |
| --- | --- |
| `name` | Name |
| `anfang` | Vermögen minus Schulden am Tag `beginn`, zu den Werten von damals. Darf negativ sein |
| `dazu` | während der Ehe geerbt oder von **anderen** geschenkt bekommen: je Posten `am` und `betrag`, zum Wert von damals |
| `ende` | Vermögen minus Schulden am `stichtag`, zu echten Werten, mit allem, was noch von Geschenken da ist. Darf negativ sein |

Ansprüche auf Renten und andere Versorgung gehören nicht hinein ([§ 2 Abs. 4 VersAusglG](https://www.gesetze-im-internet.de/versausglg/__2.html)). Habt ihr kein Verzeichnis vom Anfang, wird vermutet, dass alles am Ende Zugewinn ist (§ 1377 Abs. 3 BGB). Nachweise braucht dann, wer etwas anderes sagt.

### `geschenke`

Angerechnet wird, was angerechnet werden soll. Im Zweifel sind das Geschenke, die größer sind als unter Eheleuten üblich ([§ 1380 BGB](https://www.gesetze-im-internet.de/bgb/__1380.html)).

| Feld | Bedeutung |
| --- | --- |
| `was`, `am` | Gegenstand und Tag |
| `von` | Name des Schenkers. Es geht nur eine Richtung |
| `wert` | Wert am Tag des Geschenks |
| `nochDa` | was davon am `stichtag` noch im Vermögen des Beschenkten steckt, höchstens `wert` |
| `steuer` | damals gezahlte Schenkungsteuer. Ohne: `"0,00"` |

Die Steuer auf angerechnete Geschenke erlischt rückwirkend ([§ 29 Abs. 1 Nr. 3 ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__29.html)). Das Programm nennt den letzten Tag für die Änderung: vier Jahre nach dem Ende des Jahres, in dem der Anspruch entsteht.

## `zahlungen`

Jede Zahlung hat `art` und `betrag`, den Betrag, der damit vom Anspruch erledigt ist. Zusammen dürfen sie nicht höher sein als der Ausgleich.

**`geld`** braucht sonst nichts.

**`immobilie`:**

| Feld | Bedeutung |
| --- | --- |
| `vertragAm`, `uebergangAm` | Tag beim Notar und Tag, ab dem Besitz, Nutzen und Lasten übergehen. Beide im selben Jahr, und nicht vor dem Ende der Zugewinngemeinschaft. Nur bei der Scheidung darf der Vertrag älter sein |
| `kosten` | Kosten, die der bisherige Eigentümer trägt: `was`, `betrag`, `teil` wie in der [Immobilienverkaufsdatei](immobilienverkaufsdatei.md) |
| `objekteInFuenfJahren` | wie dort, dieses Objekt zählt mit |
| `objekt` | ein Eintrag wie unter `objekte` in der [Immobilienverkaufsdatei](immobilienverkaufsdatei.md), **ohne** `verkauf`. `anteil` ist der Anteil, der übergeht. Kaufpreis und Kosten gelten für das ganze Objekt, `betrag` nur für den Anteil |
| `ausschluss` | Fragen aus `ZUGEWINN_SACHE_AUSSCHLUESSE` und `ZUGEWINN_IMMOBILIE_AUSSCHLUESSE` |

**`gmbh-anteil`:**

| Feld | Bedeutung |
| --- | --- |
| `gesellschaft`, `stammkapital`, `nennbetrag` | GmbH oder UG, ihr Stammkapital und der Nennbetrag der übertragenen Anteile |
| `hoechsterAnteil` | höchster Anteil des bisherigen Eigentümers in den letzten fünf Jahren, in Prozent, z. B. `"10"`. Ab 1 % gilt § 17 EStG, darunter § 20 EStG. Anteile unter 1 % aus der Zeit vor 2009 brechen ab, für sie gilt altes Recht ([§ 52 Abs. 28 EStG](https://www.gesetze-im-internet.de/estg/__52.html)) |
| `anschaffungskosten`, `kosten` | nur für die übertragenen Anteile |
| `vertragAm`, `uebergangAm` | Tag beim Notar und Tag des Übergangs |
| `ausschluss` | Fragen aus `ZUGEWINN_SACHE_AUSSCHLUESSE` und `ZUGEWINN_ANTEILE_AUSSCHLUESSE` |

Mit Aktien, Fonds, Krypto und anderen Sachen rechnet das Programm nicht.

## So rechnet das Programm

- **Geschenke an andere:** Gemeinsame Geschenke, z. B. an die Kinder, ändern nichts. Nur Geschenke ohne Einverständnis des anderen brechen ab (§ 1375 Abs. 2 und 3 BGB).
- **Preise:** Anfangsvermögen und `dazu` werden mit dem Jahreswert des Verbraucherpreisindex auf das Ende umgerechnet (H E 5.1 (2) ErbStH). Ob zu Lebzeiten Monatswerte zählen, ist offen.
- **Nie unter null:** Wer Vermögen verloren hat, hat einen Zugewinn von null.
- **Grenze:** Der Anspruch ist nie höher als das Vermögen des Zahlenden am `stichtag` (§ 1378 Abs. 2 BGB).
- **Geschenke:** Sie zählen zum Zugewinn des Schenkers, nicht zu dem des Beschenkten, und gehen vom Ausgleich ab (H E 5.1 (5) ErbStH). Sind sie höher als der Anspruch oder greift zugleich die Grenze, bricht das Programm ab.
- **Immobilie:** Gewinn, zehn Jahre und eigene Nutzung wie bei `immobilienverkauf`. Wer sie bekommt, hat sie gekauft, und für ihn beginnen neue zehn Jahre. Grunderwerbsteuer fällt zwischen Ehepartnern nicht an (§ 3 Nr. 4 und 5 GrEStG).
- **Anteile:** `betrag` minus Anschaffungskosten und Kosten. Nach § 17 EStG sind 60 % davon steuerpflichtig, vor dem Freibetrag.
- **Sachen und abweichender Betrag:** Weicht `vereinbart` vom Anspruch ab und wird mit Sachen bezahlt, bricht das Programm ab. Der Preis ist dann unklar.
- **Sachen vor dem Anspruch oder gegen Verzicht:** bricht ab. Die Finanzgerichte haben beides als Kauf oder Verkauf behandelt (FG Niedersachsen, 9 K 170/24, und [FG Münster, 8 K 901/23 E](https://nrwe.justiz.nrw.de/fgs/muenster/j2026/8_K_901_23_E_Urteil_20260618.html)). Der BFH prüft das noch (IX R 4/26 und IX R 10/26).
