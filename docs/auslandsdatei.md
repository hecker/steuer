# Die Auslandsdatei

Für Einkünfte aus dem Ausland in der Einkommensteuer 2025 oder 2026, wenn du das ganze Jahr in Deutschland wohnst. Das Programm rechnet damit die Steuer, die du im Ausland gezahlt hast, auf die deutsche an oder zieht sie ab ([§ 34c EStG](https://www.gesetze-im-internet.de/estg/__34c.html)), berücksichtigt steuerfreie Einkünfte beim Steuersatz ([§ 32b EStG](https://www.gesetze-im-internet.de/estg/__32b.html)) und nennt die Werte für die **Anlage AUS**.

Es gibt keinen eigenen Befehl. Häng die Datei an die Einkommensteuer an, für euch beide zusammen nur eine:

```sh
pnpm steuern est <einkommensteuerdatei> --anlage <vermietungsdatei> --anlage <auslandsdatei>
```

Fertiges Beispiel: [`ausland-2025.json`](../beispiel/ausland-2025.json) mit Wohnungen in Spanien und Großbritannien. Der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md).

## Was geht?

Ob Deutschland eine Miete besteuert, regelt das Abkommen mit dem Staat. Nur geprüfte Staaten gehen, jeder andere bricht ab. Die Fundstellen stehen in [`2025/ausland.json`](../packages/rechenkern/wissen/2025/ausland.json).

| Staat | Was geht | Folge in Deutschland |
| --- | --- | --- |
| Spanien, Schweiz | Miete | steuerpflichtig, die Steuer von dort wird angerechnet oder abgezogen |
| Vereinigtes Königreich, Türkei, USA | Miete | steuerfrei, erhöht aber den Steuersatz |
| Österreich, Italien, Portugal, Polen | Miete | steuerfrei, ändert auch den Steuersatz nicht |
| Brasilien, Chile, Hongkong, Kolumbien, Nigeria, Peru | Miete und freiberufliche Arbeit | kein Abkommen: steuerpflichtig, die Steuer von dort wird angerechnet, bei Miete auf Wunsch abgezogen |

Zinsen, Dividenden und Aktien gehören nicht hierher, sondern in die [Datei für die Anlage KAP](anlage-kap-datei.md). Dort wird auch die Quellensteuer angerechnet.

**Das bricht ab:** Lohn aus dem Ausland, ausländische Renten, Gewerbe und Betriebsstätten im Ausland, Lizenzen mit Steuerabzug aus Staaten mit Abkommen, Verluste aus Vermietung außerhalb der EU und ein Umzug über die Grenze in diesem Jahr. Auch wer nicht in Deutschland wohnt, kann die Datei nicht nutzen. Frag dann eine Steuerberatung. Bei einem Umzug hilft ihr eine Liste mit den Tagen von Umzug und Abmeldung und allen Einkünften davor und danach.

## Felder

Beträge stehen in Euro und in Anführungszeichen, z. B. `"1234,56"`.

| Feld | Bedeutung |
| --- | --- |
| `format`, `jahr` | `"steuern-ausland/1"`, dasselbe Jahr wie die Einkommensteuerdatei |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen) |
| `einkuenfte` | je Person und Objekt oder Auftrag ein Eintrag |

### `einkuenfte`

| Feld | Bedeutung |
| --- | --- |
| `art` | `vermietung` oder `freiberuflich` |
| `person` | Name wie in der Einkommensteuerdatei |
| `staat` | wie in der Tabelle oben geschrieben |
| `objekt` | nur `vermietung`: Name wie in der [Vermietungsdatei](vermietungsdatei.md). Dort steht derselbe `staat`, und von dort kommt der Überschuss. Gehört das Objekt beiden, bekommt jeder einen Eintrag mit seinem Teil der Steuer |
| `text` | nur `freiberuflich`: wofür, z. B. der Auftrag |
| `besteuert` | `true`, wenn der andere Staat diese Einkünfte besteuert. Sonst zählen sie nicht für den Höchstbetrag. Fällt nur wegen eines Freibetrags keine Steuer an, siehe unten |
| `einnahmen`, `kosten` | nur `freiberuflich`: der Teil aus der Buchungsdatei, der zu diesem Staat gehört, mit allen Kosten, die damit zusammenhängen |
| `dortAusgeuebtOderVerwertet` | nur `freiberuflich`: `true`, wenn du dort gearbeitet hast oder die Arbeit dort verwertet wird. Sonst bricht es ab |
| `steuer` | `gezahlt`: festgesetzt und gezahlt. `erstattungsanspruch`: was du zurückholen kannst, auch wenn du es nicht tust. `art`: der Name der Steuer. Eine andere Steuer, z. B. Grundsteuer, zählt nicht |
| `behandlung` | `anrechnung` oder `abzug`. Je Person und Staat nur eines davon |

Bei steuerfreier Miete fallen `steuer` und `behandlung` weg.

**Besteuert, aber 0 € Steuer:** Erfasst der andere Staat die Miete und es fällt nur wegen eines Freibetrags keine Steuer an, gilt sie als besteuert, also `true`. So legt das Bundesfinanzministerium Abkommen aus, die eine Besteuerung verlangen, z. B. das mit dem Vereinigten Königreich ([Schreiben vom 20.06.2013](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Internationales_Steuerrecht/Allgemeine_Informationen/2013-07-20-rueckfallklauseln.pdf?__blob=publicationFile&v=3), Tz. 2.3). Heb den Bescheid von dort auf. Ob das auch für den Höchstbetrag der Anrechnung gilt, haben wir nicht belegt gefunden. Frag dann beim Finanzamt nach. Taucht die Miete dort gar nicht in der Steuer auf, ist es `false`.

**Umrechnen:** Steuer in fremder Währung rechnest du mit dem Referenzkurs der Europäischen Zentralbank am Tag der Zahlung um. Erlaubt ist auch der monatliche Umsatzsteuer-Umrechnungskurs (R 34c Abs. 1 EStR).

**Freiberuflich:** In der Buchungsdatei steht das volle Honorar, vor Abzug der ausländischen Steuer. Die Steuer selbst steht dort nicht.

## So wird gerechnet

- **Anrechnung:** höchstens deutsche Steuer × Einkünfte aus dem Staat ÷ zu versteuerndes Einkommen, auf volle Euro aufgerundet. Für jeden Staat einzeln, bei Paaren für beide zusammen. Der Rest verfällt. Kapitalerträge zählen dabei nicht mit, auch nicht im normalen Tarif.
- **Abzug:** Die Steuer mindert die Einkünfte statt der Steuer. Was besser ist, zeigt nur der Vergleich: Rechne mit je einer Datei.
- **Steuerfrei mit Steuersatz:** Die Miete kommt nur für den Steuersatz dazu. Über 410 € musst du auch als Angestellter eine Erklärung abgeben.
- **Reihenfolge:** zuerst die ausländische Steuer, dann Gewerbesteuer und Handwerker.

Für 2026 sind alle Zeilen der Anlage AUS offen: Den Vordruck haben wir am 01.01.2027 nicht gefunden. Heb Bescheide und Zahlungsbelege aus dem Ausland auf, das Finanzamt darf sie verlangen ([§ 68b EStDV](https://www.gesetze-im-internet.de/estdv_1955/__68b.html)). Noch keine Steuerberatung hat diesen Teil gegengelesen.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `umzug` | Jemand von euch ist in diesem Jahr nach Deutschland gezogen oder weggezogen, oder hatte auch im Ausland eine Wohnung zur eigenen Nutzung. |
| `lohn` | Jemand hat im Ausland als Angestellter gearbeitet oder Lohn aus dem Ausland bekommen (Anlage N-AUS). |
| `betrieb` | Jemand hat im Ausland ein Gewerbe, ein festes Büro oder eine Betriebsstätte, oder ist an einer ausländischen Gesellschaft mit mindestens 1 % oder als Mitunternehmer beteiligt. |
| `lizenzen` | Kunden oder Plattformen im Ausland haben von Honoraren oder Lizenzen Steuer einbehalten, und mit diesem Staat gibt es ein Doppelbesteuerungsabkommen. |
| `kapital` | Es gibt Zinsen, Dividenden oder Kursgewinne aus dem Ausland, die nicht in der Datei zur Anlage KAP stehen. |
| `rente` | Jemand bekommt eine Rente oder Pension aus dem Ausland. |
| `verkauf` | Jemand hat eine Immobilie im Ausland verkauft, oder ein Objekt wurde nicht das ganze Jahr nur zum Wohnen vermietet, sondern z. B. als Ferienwohnung. |
| `familienstiftung` | Jemand ist Stifter oder Begünstigter einer ausländischen Familienstiftung oder eines Trusts. |
| `verlustVorjahre` | Aus früheren Jahren gibt es einen noch nicht verrechneten Verlust aus einem Staat außerhalb der EU (§ 2a EStG). |
| `anderesJahr` | Die ausländische Steuer gehört ganz oder zum Teil zu Einkünften eines anderen Jahres. |
| `pauschal` | Du willst die ausländischen Einkünfte pauschal mit 25 % versteuern (§ 34c Abs. 5 EStG) oder eine fiktive Steuer anrechnen. |
| `andersBehandelt` | Der andere Staat lässt die Einkünfte wegen des Abkommens frei, besteuert sie nur ermäßigt oder ordnet sie anders ein als Deutschland. |
| `usBuerger` | Jemand ist Staatsbürger der USA oder hat eine Green Card. |

<!-- fragen:ende -->
