# Die Erbfalldatei

Eine JSON-Datei je Todesfall und je Erbe. Das Programm macht daraus eine Liste: was bei Gericht und Finanzamt zu tun ist und bis wann. Fertiges Beispiel: [`beispiel/erbfall-2026.json`](../beispiel/erbfall-2026.json).

```sh
pnpm steuern erbfall <datei>          # Liste mit Fristen
pnpm steuern erbfall <datei> --json   # zur Weiterverarbeitung
```

**Testament, Pflichtteil und Erbvertrag gehören zu einem Notariat oder Anwalt.** Das Programm legt nichts aus, sagt nicht, ob du annehmen oder ausschlagen sollst, und sendet nichts.

## Grundregeln

- **Tage** haben die Form `JJJJ-MM-TT` und liegen nicht in der Zukunft.
- **Nichts raten.** Ist etwas unklar, gibt es dafür oft `"unklar"`. Dann nennt das Programm den früheren, sicheren Tag.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen.

## Felder

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-erbfall/1"` |
| `verstorben`, `erbe` | Namen |
| `todestag` | 2025, 2026 oder 2027 |
| `kenntnis` | Tag, seit dem du vom Tod weißt und davon, dass und warum du erbst. Erbst du nur, weil jemand anderes ausgeschlagen hat: der Tag, an dem du davon erfahren hast |
| `berufung` | Warum du erbst: `"gesetz"`, `"testament"` (auch Erbvertrag) oder `"unklar"` |
| `bekanntgabe` | nur bei `"testament"`: Tag, an dem dir das deutsche Nachlassgericht das Testament bekannt gegeben hat, z. B. Zugang des Briefs. Noch nicht passiert: `null` |
| `testamentZuHause` | `true`, wenn ein Testament noch nicht beim Gericht ist |
| `letzterWohnsitz` | `"inland"` oder `"nur-ausland"`, wenn die verstorbene Person in Deutschland keinen Wohnsitz mehr hatte |
| `erbeBeiFristbeginn` | Wo du warst, als die Frist begann: `"inland"`, `"ausland"` oder `"kurz-ausland"`, z. B. im Urlaub |
| `entscheidung` | `"offen"`, `"angenommen"` oder `"ausgeschlagen"` |
| `ausgeschlagenAm` | nur bei `"ausgeschlagen"`: Tag, an dem die Erklärung beim Gericht war, nicht der Tag beim Notariat |
| `ehepartner` | War die verstorbene Person verheiratet? `"keiner"`, `"erbe"` (du bist es) oder `"andere-person"`. Eine eingetragene Lebenspartnerschaft zählt genauso |
| `miterben` | `true`, wenn du nicht allein erbst |
| `geteiltAm` | nur mit Miterben: Tag, an dem das Erbe verteilt war, sonst `null` |
| `nachlass` | siehe unten |
| `steuererklaerungen` | Liste mit `jahr`, `stand` (`"offen"` oder `"abgegeben"`) und bei `"offen"` `pflicht` (`"ja"`, `"nein"`, `"unklar"`). Das Todesjahr und das Jahr davor müssen dastehen |
| `erledigt` | Kennungen erledigter Schritte, z. B. `["erbschaft-anzeigen"]`. Die Kennung steht bei jedem Schritt |
| `ausschluss` | jede Frage mit `true` oder `false`. Ein `true` bricht ab und nennt, wer hilft. Die Fragen stehen in [Was geht nicht](was-geht-nicht.md) |

Nach dem Ausschlagen braucht es `nachlass` und `steuererklaerungen` nicht.

## `nachlass`

| Feld | Bedeutung |
| --- | --- |
| `immobilie` | `"keine"`, `"nicht-vermietet"` oder `"vermietet"` |
| `betrieb` | `"keiner"`, `"gewerbe"` oder `"freiberuflich"` |
| `handelsgeschaeft` | nur bei `"gewerbe"`: `true`, wenn es kaufmännisch geführt wird, z. B. im Handelsregister steht |
| `kleinunternehmer` | nur mit Betrieb: ohne Umsatzsteuer nach § 19 UStG |
| `depot` | Aktien, Fonds oder ETFs bei einer Bank |
| `gmbhAnteile` | Anteile an GmbH oder UG: `"keine"`, `"ja"` oder `"eingebracht"`, wenn sie in den letzten sieben Jahren steuerfrei in eine Holding eingebracht wurden und der jährliche Nachweis läuft |
| `auslandsvermoegen` | `true` bei Konto, Haus oder anderem Vermögen im Ausland |
| `schuldenHoeher` | `true`, wenn die Schulden höher sein könnten als das Vermögen |
| `unversteuert` | Geld, das nie versteuert wurde: `"nein"`, `"falsch-erklaert"` (es fehlt in einer abgegebenen Erklärung), `"nie-erklaert"` (es gab keine Erklärung) oder `"unklar"` |

## So rechnet das Programm

- **Ausschlagen:** sechs Wochen ab `kenntnis`, bei einem Testament frühestens ab `bekanntgabe` (§ 1944 BGB). Sechs Monate bei `"nur-ausland"` oder `"ausland"`. Bei `"kurz-ausland"` bleibt es vorsichtig bei sechs Wochen.
- **Anzeige der Erbschaft:** drei Monate ab `kenntnis` (§ 30 ErbStG). Mit eröffnetem Testament ist sie oft nicht nötig, außer bei Immobilie, Betrieb, GmbH-Anteilen oder Vermögen im Ausland.
- **Steuererklärungen:** sieben Monate nach Ende des Jahres (§ 149 AO). Für Jahre vor 2025 nennt das Programm keinen Tag.
- **Wochenende und bundesweiter Feiertag:** Diese Fristen enden am nächsten Werktag. Feiertage einzelner Länder verschieben hier nichts.
- **Grundbuch und Handelsgeschäft** bleiben auf dem gerechneten Tag.
