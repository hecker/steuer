# Die Anteilstauschdatei

Eine JSON-Datei je Einbringung: Ein Gründer hat Anteile an seiner GmbH zum Buchwert in seine Holding eingebracht oder plant es ([§ 21 UmwStG](https://www.gesetze-im-internet.de/umwstg_2006/__21.html)). Du führst dieselbe Datei sieben Jahre lang weiter. Fertiges Beispiel: [`beispiel/anteilstausch-2026.json`](../beispiel/anteilstausch-2026.json).

```sh
pnpm steuern anteilstausch <datei>               # Sperrfrist, Nachweise, Rechnung, geplante Schritte
pnpm steuern anteilstausch <datei> --json        # zur Weiterverarbeitung
pnpm steuern anteilstausch <datei> --schreiben   # Vorlage für den jährlichen Brief an das Finanzamt
```

Das Ergebnis gilt für den Tag, an dem du den Befehl ausführst. Es nutzt das Recht dieses Jahres.

## Grundregeln

- **Beträge** stehen in Anführungszeichen, mit zwei Nachkommastellen und ohne Tausenderpunkt: `"1234,56"`.
- **Tage** haben die Form `JJJJ-MM-TT`.
- **Fragen** beantwortest du mit `"ja"`, `"nein"` oder `"unklar"`. Bei `"unklar"` rät das Programm nicht, sondern schreibt „vorher klären“ oder „offen“.
- **Alles Unbekannte bricht ab**, auch ein Tippfehler im Feldnamen. Widersprüche brechen ebenfalls ab, z. B. ein Nachweis zu einem Stichtag, den es nicht gibt.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-anteilstausch/1"` |
| `gruender`, `holding`, `gesellschaft` | Namen. `gesellschaft` ist die GmbH, deren Anteile eingebracht werden. |
| `stammkapital` | Stammkapital dieser GmbH am Tag der Einbringung |

## `einbringung`

| Feld | Bedeutung |
| --- | --- |
| `vertrag` | Tag des Notarvertrags |
| `uebergang` | Tag, an dem die Anteile wirtschaftlich auf die Holding übergehen. Er steht meist im Vertrag. Am nächsten Tag beginnt die Sperrfrist. |
| `nennbetrag` | Nennbetrag der eingebrachten Anteile |
| `stimmrechteDanach` | Stimmrechte der Holding an der GmbH danach in Prozent, z. B. `"70"`, oder `"unklar"` |
| `neueAnteile` | Hat die Holding dafür neue Anteile ausgegeben? `"ja"` gilt auch, wenn die Anteile als Aufgeld zu einer Bargründung oder Kapitalerhöhung dazukamen. |
| `anschaffungskosten` | was der Gründer für die eingebrachten Anteile gezahlt hat: die Einlage bei der Gründung, dazu spätere Zuzahlungen in die Kapitalrücklage, ein Kaufpreis und Nebenkosten |
| `sonstigeGegenleistung` | was er außer den neuen Anteilen bekommen hat, z. B. Geld oder ein Darlehen, sonst `"0,00"`. Ist es zu viel, rechnet das Programm mit einem Zwischenwert. |
| `antragGestellt` | Tag, an dem die Holding den Buchwert beantragt hat. `null`: noch nicht. `"unklar"`: nicht bekannt. |
| `schlussbilanzAbgegeben` | Tag, an dem die Holding ihre erste Steuerbilanz mit diesen Anteilen abgegeben hat, sonst `null` oder `"unklar"` |
| `gemeinerWert` | Wert der eingebrachten Anteile am Tag des Übergangs, sonst `null`. Das Programm schätzt ihn nie. Ohne ihn gibt es Fristen, aber keine Rechnung. |
| `kosten` | Kosten des Vorgangs, die der Gründer getragen hat, z. B. Notar |

## `nachweise`

Je Nachweis, der beim Finanzamt angekommen ist, ein Eintrag. Am Anfang ist die Liste leer.

```json
{"stichtag": "2027-03-02", "eingegangen": "2027-04-12", "beleg": "nachweis-2027.pdf"}
```

`stichtag` steht in der Ausgabe. Den Eingang belegt z. B. das Protokoll von „Mein ELSTER“. `beleg` darf `null` sein. Ist ein Nachweis vor dem Stichtag eingegangen, zählt er nicht: Er bestätigt etwas, das noch nicht vorbei ist.

Kam ein Nachweis nach der Frist an, trag ihn trotzdem ein. Solange offen ist, ob das Finanzamt ihn berücksichtigt, nennt die Ausgabe die Folgen und die Spanne der möglichen Beträge. Hast du eine schriftliche Antwort, ergänze `"vomFinanzamtBeruecksichtigt": "ja"` oder `"nein"`. Ohne das Feld gilt `"unklar"`. Bei pünktlichen Nachweisen gibt es das Feld nicht.

## `schritte`

Was geplant oder schon passiert ist. Jeder Schritt hat `art` und `am`. Das Ergebnis ist „schädlich“, „unschädlich“ oder „vorher klären“, immer mit Quelle. Die Schritte werden nach Datum geprüft, als kämen alle so. Bei „vorher klären“ steht oft dabei, was im ungünstigsten Fall zu versteuern wäre.

| `art` | Was passiert | Weitere Felder |
| --- | --- | --- |
| `verkauf-gesellschaft` | Die Holding verkauft Anteile an der GmbH. | `nennbetrag`: nur der eingebrachten Anteile, nicht anderer, die sie auch noch hat |
| `verkauf-holding` | Der Gründer verkauft Anteile an der Holding. | `zumVollenWert` |
| `schenkung-holding`, `erbfall` | Anteile an der Holding gehen an jemand anderen. | `an`: `person-inland`, `person-ausland`, `gesellschaft-oder-stiftung`, `unklar` |
| `schenkung-gesellschaft` | Die Holding gibt GmbH-Anteile ohne Gegenleistung ab. | `nennbetrag`, `an`: wie oben, dazu `kapitalgesellschaft` |
| `weitereinbringung` | Die Holding bringt die GmbH-Anteile in eine weitere Gesellschaft ein. | `nennbetrag`, `in` (`kapitalgesellschaft`, `personengesellschaft`), `zumBuchwert`, `gegenNeueAnteile`, `gegenleistungInGrenzen` |
| `liquidation` | Auflösung und Abwicklung. `am` ist der Tag, an dem das restliche Vermögen verteilt wird. | `wer`: `gesellschaft` oder `holding` |
| `loeschung` | Löschung im Handelsregister wegen Vermögenslosigkeit | `wer` |
| `insolvenz` | Insolvenz von GmbH oder Holding | `wer`, `verfahren`: `eroeffnet`, `mangels-masse-abgelehnt`, `unklar` |
| `gewinnausschuettung` | Die GmbH schüttet an die Holding aus. | `ausEinlagekonto` |
| `einlagenrueckgewaehr` | Die GmbH zahlt Einlagen oder herabgesetztes Kapital zurück. | `betrag`: was davon aus dem steuerlichen Einlagekonto an die Holding fließt. `nennbetragHolding`: alle Anteile der Holding an der GmbH, auch nicht eingebrachte. `buchwertVorher`: Buchwert nur der eingebrachten Anteile vor der Zahlung |
| `verschmelzung` | Gesellschaften werden verschmolzen. | `wie`: `gesellschaft-auf-holding`, `gesellschaft-auf-andere`, `holding-auf-andere`, `andere-auf-gesellschaft`, `andere-auf-holding`, `unklar` |
| `spaltung` | GmbH oder Holding wird aufgespalten oder spaltet einen Teil ab. | `wer` |
| `formwechsel` | GmbH oder Holding wechselt die Rechtsform. | `wer`, `in` (`kapitalgesellschaft`, `personengesellschaft`) |
| `kapitalerhoehung` | Die GmbH nimmt neue Investoren auf. | `neueZahlenVollenWert`, `holdingVerkauftRechteOderAnteile` |
| `kapitalerhoehung-holding` | Die Holding nimmt neue Investoren auf. | `neueZahlenVollenWert`, `gruenderVerkauftRechteOderAnteile` |
| `kapitalerhoehung-aus-ruecklagen` | Die GmbH erhöht ihr Stammkapital aus eigenen Rücklagen. | keine |
| `darlehensverzicht` | Jemand verzichtet auf ein Darlehen an GmbH oder Holding. | `wer`: die Firma, die das Geld schuldet |
| `verpfaendung` | Anteile dienen als Sicherheit. | `wer`: die Firma, deren Anteile verpfändet werden |
| `umzug` | Holding oder Gründer zieht um. | `wer`: `holding` oder `gruender`, `wohin`: `inland`, `eu-ewr`, `drittstaat`, `unklar` |
| `anderer-schritt` | alles, was hier nicht steht. Das Ergebnis ist immer „vorher klären“. | `text`: kurz, was passiert |

`am` ist der Tag, an dem Anteile wirtschaftlich übergehen, nicht der Tag des Vertrags.

## `ausschluss`

Sieben Fragen, jede mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Bedeutung steht in [`format.ts`](../packages/rechenkern/src/anteilstausch/format.ts).

## Was das Ergebnis sagt und was nicht

- **Einbringungsgewinn II** ist der Gewinn, den der Gründer rückwirkend versteuert. Das Programm nennt ihn vor und nach dem Abbau um ein Siebtel je volles Jahr und den steuerpflichtigen Teil. Deine persönliche Steuer rechnet es nicht.
- **Zwischenwert:** Fließt neben den neuen Anteilen zu viel, versteuert der Gründer einen Teil sofort. Für den Rest gelten Sperrfrist und Nachweis. Die Ausgabe nennt beides. Die Kosten mindern zuerst den sofortigen Gewinn. Entsteht später ein Einbringungsgewinn II, werden sie dort abgezogen, und der sofortige Gewinn steigt rückwirkend (Umwandlungssteuererlass Rn. 22.09 und 22.14).
- **Mehrere Ereignisse:** Was ein Schritt schon versteuert hat, zählt bei späteren Schritten und Nachweisen nicht noch einmal. Trag deshalb alle Schritte in dieselbe Datei ein. `gesamt` in `--json` nennt, was bisher zusammenkommt, ohne unklare Schritte und verkaufte Bezugsrechte.
- **Fehlt ein Nachweis oder kam er zu spät,** nennt die Ausgabe den Tag, an dem die Anteile als verkauft gelten, und was noch möglich ist. Hängt das vom Finanzamt ab, steht eine Spanne da. Fehlen mehrere, nennt sie alle, gerechnet wird mit dem frühesten.
- **Offene Rechtsfragen** stehen eigens da. Dort entscheidet das Programm nicht.
- Nicht unterstützt sind die Fälle, die `pnpm steuern umfang` beim Anteilstausch nennt.
