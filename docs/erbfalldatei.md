# Die Erbfalldatei

Eine JSON-Datei je Todesfall und je Person, die erbt oder erben könnte. Daraus entsteht eine Liste: was zu tun ist und bis wann. Beträge braucht sie nicht. Fertiges Beispiel: [`beispiel/erbfall-2026.json`](../beispiel/erbfall-2026.json).

```sh
pnpm steuern erbfall <datei>           # die Liste mit Fristen
pnpm steuern erbfall <datei> --json    # zur Weiterverarbeitung
```

Die Liste hängt vom heutigen Tag ab. Ändert sich etwas, z. B. weil ein Testament auftaucht, ergänze die Datei und ruf sie neu ab.

## Grundregeln

- **Tage** haben die Form `JJJJ-MM-TT` und liegen zwischen Todestag und heute. Möglich sind Todestage von 2025 bis 2027.
- **Trifft etwas nicht zu, schreib `null`** oder `false`. Fehlt ein Feld, bricht das Programm ab. So bleibt keine Frage still offen.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-erbfall/1"` |
| `verstorben`, `erbe` | Name der verstorbenen Person, und wer diese Liste braucht |
| `todestag` | laut Sterbeurkunde |
| `bekanntSeit` | Tag, an dem `erbe` vom Tod wusste und davon, dass und warum er oder sie erbt |
| `annahme` | `"offen"`: noch nicht entschieden. `"angenommen"`: Erbe ausdrücklich angenommen oder Erbschein beantragt. `"ausgeschlagen"`: schon beim Gericht ausgeschlagen. Kam das rechtzeitig an, bricht das Programm ab, weil die Liste dann nicht gilt. Kam es zu spät, warnt es |
| `ausschlagungEingang` | nur bei `"ausgeschlagen"`: Tag, an dem die Erklärung beim Gericht **ankam**. Sonst `null` |
| `ueberschuldet` | `"ja"`, wenn es mehr Schulden als Vermögen gibt, `"nein"` oder `"unklar"` |
| `letzterWohnsitzNurAusland` | `true`, wenn die verstorbene Person zuletzt nur im Ausland gewohnt hat. Gilt dann ausländisches Erbrecht oder ist das unklar, setz auch `auslaendischesRecht` auf `true` |
| `aufenthaltBeiFristbeginn` | Wo `erbe` an dem Tag **war**, an dem die Frist zur Ausschlagung begann. Ohne Testament ist das `bekanntSeit`. Mit Testament ist es der Tag der Bekanntgabe durch das Gericht, oder `bekanntSeit`, wenn das später war. `"deutschland"`, auch wenn `erbe` im Ausland lebt und nur zu Besuch hier war. `"ausland-wohnsitz"`: war an diesem Tag im Ausland und lebt dort. `"ausland-reise"`: war nur zu Besuch oder im Urlaub dort. `null`, wenn das Gericht das Testament noch nicht bekannt gegeben hat. Trag es danach gleich nach |
| `testament` | `null` ohne Testament. Sonst siehe unten, auch bei einem Erbvertrag ohne Gegenleistung |
| `erben` | Zahl der Erben, `erbe` mitgezählt |
| `aufteilung` | `null`, solange der Nachlass nicht ganz verteilt ist. Sonst `am` (Tag der verbindlichen Vereinbarung) und `rueckwirkend` (`true`, wenn sie ab dem Todestag gilt) |
| `verheiratet` | `true`, wenn die verstorbene Person verheiratet war oder in eingetragener Lebenspartnerschaft lebte |
| `steuerberatung` | `true`, wenn eine Steuerberatung oder ein Lohnsteuerhilfeverein die Erklärungen macht |
| `umsatzsteuer` | `"ja"`, wenn die verstorbene Person Umsatzsteuer erklären musste. Das geht auch ohne Betrieb, z. B. bei einem vermieteten Laden, einer Ferienwohnung oder einer Solaranlage. `"nein"`, wenn sicher nicht, z. B. als Kleinunternehmer. Sonst `"unklar"` |
| `vorjahr` | Einkommensteuererklärung für das Jahr vor dem Tod: `"erledigt"` (abgegeben oder sicher nicht nötig), `"offen"` oder `"unklar"`. Bei einem Tod am Jahresanfang fehlt sie fast immer |
| `offeneJahre` | noch frühere Jahre, für die eine fehlt: `[{ "jahr": 2023 }]`, sonst `[]` |
| `erledigt` | Aufgaben, die du schon geschafft hast: `[{ "id": "depot" }]`, sonst `[]`. Die Kennung jeder Aufgabe zeigt `--json` unter `id`. Die Ausschlagung hakst du nicht ab, dafür gibt es `annahme` |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |

## `testament`

| Feld | Bedeutung |
| --- | --- |
| `bekanntgabe` | Tag, an dem das Nachlassgericht `erbe` den Inhalt bekannt gegeben hat, meist der Tag, an dem der Brief ankam. `null`, wenn noch nicht. Dann rechnet das Programm den früheren, sicheren Tag |
| `eroeffnetUndVerhaeltnisKlar` | `true`, wenn ein deutsches Gericht, ein deutscher Notar oder ein deutscher Konsul es eröffnet hat **und** klar darin steht, wie ihr verwandt seid. Im Zweifel `false` |

## `nachlass`

| Feld | Bedeutung |
| --- | --- |
| `immobilie` | Haus, Wohnung oder Grundstück, auch ein Anteil daran |
| `vermietung` | `true`, wenn davon etwas vermietet ist |
| `depot` | Konto mit Zinsen, Aktien, Fonds oder andere Wertpapiere |
| `firmenanteile` | Anteile an einer GmbH oder UG |
| `ausland` | irgendetwas davon liegt im Ausland, z. B. ein Konto |
| `betrieb` | `null` ohne Betrieb. Sonst `art` (`"gewerbe"` oder `"freiberuf"`), `fortgefuehrtSeit` und `geschlossenAm`, beide mit Tag oder `null`. Wird ein Betrieb ab dem Todestag weitergeführt, ist das der Todestag |

## `unversteuert`

`null`, wenn nichts aufgefallen ist. Sonst, wenn im Nachlass Geld auftaucht, für das Einnahmen in früheren Steuererklärungen fehlen:

| Feld | Bedeutung |
| --- | --- |
| `selbstBeteiligt` | `true`, wenn `erbe` schon vor dem Tod davon wusste, mitgemacht hat oder es auch die eigene Steuererklärung betrifft. Das bricht ab: Dann zuerst zu einer Steuerberatung oder Anwaltskanzlei |
| `verfahrenOderPruefung` | `true`, wenn das Finanzamt schon prüft oder ermittelt. Das bricht ab |
| `ausserhalbEuEfta` | `true`, wenn die Erträge aus einem Land außerhalb von EU, Island, Liechtenstein, Norwegen und der Schweiz kommen oder das unklar ist. Die Steuer kann dann viel länger festgesetzt werden |
| `jahre` | je Jahr vor dem Todesjahr `jahr` und `abgegebenIn`: das Kalenderjahr, in dem die Erklärung beim Finanzamt ankam, oder `null`, wenn es nie eine gab |

## Was die Liste bedeutet

Oben steht die Ausschlagung, dann Schulden und fehlende Einnahmen, dann die Termine der nächsten sechs Wochen. Danach kommt, was vorbei ist, was keinen festen Tag hat, und alles Spätere. Endet die Ausschlagung erst in mehr als sechs Wochen, steht sie bei den späteren Terminen.

| Anzeige | `dringlichkeit` | Bedeutung |
| --- | --- | --- |
| War bis … | `vorbei` | Der Tag ist vorbei. Ob es erledigt ist, weiß das Programm nicht |
| Möglichst bald | `sofort` | kein fester Tag, aber nicht liegen lassen |
| Ohne festen Termin | `ohne-termin` | eilt nicht, gehört aber dazu |
| Bis … | `termin` | letzter Tag |
| Zu klären | `klaeren` | Ob etwas zu tun ist, steht nicht fest. Ein Tag dahinter gilt für den Zweifelsfall |

Endet eine Frist am Wochenende oder an einem bundesweiten Feiertag, nennt die Liste den nächsten Werktag. Feiertage einzelner Länder verschieben den Tag nicht, darauf weist das Programm hin. Drei Tage verschiebt es nie: sechs Monate für die Aufteilung, drei Monate nach § 27 HGB und zwei Jahre für das Grundbuch. So nennt es den sicheren Tag.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `todestagUnklar` | Der Todestag steht nicht genau fest. |
| `auslaendischesRecht` | Für das Erbe gilt ausländisches Recht oder das ist unklar. So ist es oft, wenn die verstorbene Person im Ausland oder in mehreren Ländern gelebt hat, im Testament das Recht eines anderen Landes gewählt hat oder Staatsangehörige der Türkei, des Iran oder eines Nachfolgestaats der Sowjetunion war. Dann können ganz andere und auch kürzere Fristen gelten. Frag sofort ein Notariat oder eine Anwaltskanzlei. |
| `nichtSelbst` | Die erbende Person ist minderjährig, wird rechtlich betreut oder kann gerade nicht selbst entscheiden. Dann braucht eine Ausschlagung oft eine Genehmigung vom Gericht, und die Frist läuft anders. Frag sofort beim Nachlassgericht. |
| `erbeVerstorben` | Die erbende Person ist selbst gestorben, bevor sie sich entschieden hat. Ihr Recht auszuschlagen geht auf ihre eigenen Erben über, und die Frist endet anders (§ 1952 BGB). Frag sofort beim Nachlassgericht oder in einer Anwaltskanzlei. |
| `erbfolgeUnklar` | Wer erbt, ist strittig oder unklar. Das klären Nachlassgericht, Notariat oder Anwaltskanzlei. |
| `keinErbe` | Es geht nicht um ein normales Erbe, sondern um Pflichtteil, Vermächtnis, Erbvertrag mit Gegenleistung oder Vor- und Nacherbschaft. Dafür ist ein Notariat oder eine Anwaltskanzlei zuständig. |
| `andereVerwalten` | Ein Testamentsvollstrecker, Nachlasspfleger, Nachlassverwalter oder Insolvenzverwalter kümmert sich um den Nachlass. Frag dort, wer welche Erklärung abgibt. |
| `besondererBetrieb` | Zum Nachlass gehören Land- und Forstwirtschaft oder ein Anteil an einer Personengesellschaft, z. B. GbR, OHG oder KG. Dafür gelten teils andere Fristen und Regeln. |

<!-- fragen:ende -->
