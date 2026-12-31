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
| `neueAnteile` | Hat die Holding dafür neue Anteile ausgegeben? |
| `anschaffungskosten` | was der Gründer für die eingebrachten Anteile gezahlt hat, meist die Einlage bei der Gründung |
| `sonstigeGegenleistung` | was er außer den neuen Anteilen bekommen hat, z. B. Geld oder ein Darlehen, sonst `"0,00"` |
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

## `schritte`

Was geplant oder schon passiert ist. Jeder Schritt hat `art` und `am`. Das Ergebnis ist „schädlich“, „unschädlich“ oder „vorher klären“, immer mit Quelle. Jeder Schritt wird einzeln geprüft.

| `art` | Was passiert | Weitere Felder |
| --- | --- | --- |
| `verkauf-gesellschaft` | Die Holding verkauft Anteile an der GmbH. | `nennbetrag` |
| `verkauf-holding` | Der Gründer verkauft Anteile an der Holding. | `zumVollenWert` |
| `schenkung-holding`, `erbfall` | Anteile an der Holding gehen an jemand anderen. | `an`: `person-inland`, `person-ausland`, `gesellschaft-oder-stiftung`, `unklar` |
| `schenkung-gesellschaft` | Die Holding gibt GmbH-Anteile ohne Gegenleistung ab. | `nennbetrag`, `an`: wie oben, dazu `kapitalgesellschaft` |
| `weitereinbringung` | Die Holding bringt die GmbH-Anteile in eine weitere Gesellschaft ein. | `nennbetrag`, `in` (`kapitalgesellschaft`, `personengesellschaft`), `zumBuchwert`, `gegenNeueAnteile`, `gegenleistungInGrenzen` |
| `liquidation`, `insolvenz` | Auflösung oder Insolvenzverfahren | `wer`: `gesellschaft` oder `holding` |
| `gewinnausschuettung` | Die GmbH schüttet an die Holding aus. | `ausEinlagekonto` |
| `einlagenrueckgewaehr` | Die GmbH zahlt Einlagen oder herabgesetztes Kapital zurück. | `betrag`, `buchwertVorher` (Buchwert der eingebrachten Anteile vor der Zahlung) |
| `verschmelzung` | Gesellschaften werden verschmolzen. | `wie`: `gesellschaft-auf-holding`, `gesellschaft-auf-andere`, `holding-auf-andere`, `andere-auf-gesellschaft`, `andere-auf-holding`, `unklar` |
| `formwechsel` | GmbH oder Holding wechselt die Rechtsform. | `wer`, `in` (`kapitalgesellschaft`, `personengesellschaft`) |
| `kapitalerhoehung` | Die GmbH nimmt neue Investoren auf. | `neueZahlenVollenWert`, `holdingVerkauftRechteOderAnteile` |
| `umzug` | Holding oder Gründer zieht um. | `wer`: `holding` oder `gruender`, `wohin`: `inland`, `eu-ewr`, `drittstaat`, `unklar` |

`am` ist der Tag, an dem Anteile wirtschaftlich übergehen, nicht der Tag des Vertrags.

## `ausschluss`

Sieben Fragen, jede mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Bedeutung steht in [`format.ts`](../packages/rechenkern/src/anteilstausch/format.ts).

## Was das Ergebnis sagt und was nicht

- **Einbringungsgewinn II** ist der Gewinn, den der Gründer rückwirkend versteuert. Das Programm nennt ihn vor und nach dem Abbau um ein Siebtel je volles Jahr und den steuerpflichtigen Teil. Deine persönliche Steuer rechnet es nicht.
- **Fehlt ein Nachweis,** nennt die Ausgabe den Tag, an dem die Anteile als verkauft gelten, und was noch möglich ist.
- **Offene Rechtsfragen** stehen eigens da. Dort entscheidet das Programm nicht.
- Nicht unterstützt sind die Fälle, die `pnpm steuern umfang` beim Anteilstausch nennt.
