# Die Immobilienverkaufsdatei

Eine JSON-Datei je Person und Steuerjahr für Häuser, Wohnungen und Grundstücke, die privat verkauft wurden oder verkauft werden sollen. Fertiges Beispiel: [`beispiel/immobilienverkauf-2025.json`](../beispiel/immobilienverkauf-2025.json).

```sh
pnpm steuern immobilienverkauf <datei>          # 2025, 2026 und 2027
pnpm steuern immobilienverkauf <datei> --json   # zur Weiterverarbeitung
```

Der Befehl sagt, ab wann ein Verkauf steuerfrei ist, ob eigene Nutzung ihn vorher frei macht, und rechnet sonst den Gewinn oder Verlust. Die Steuer darauf rechnet `est`, siehe [Einkommensteuerdatei](einkommensteuerdatei.md).

Grundlage sind [§ 23 EStG](https://www.gesetze-im-internet.de/estg/__23.html) und das BMF-Schreiben dazu mit allen Änderungen im [Einkommensteuer-Handbuch 2025, Anhang 26](https://esth.bundesfinanzministerium.de/esth/2025/B-Anhaenge/Anhang-26/inhalt.html). „Rz.“ meint dieses Schreiben.

**Beträge** stehen in Anführungszeichen, z. B. `"1234,56"`, und gelten immer für das **ganze Objekt**, auch wenn dir nur ein Teil gehört. **Tage** haben die Form `JJJJ-MM-TT`. Gibt es etwas nicht, steht `null` oder `[]` da.

## Kopf

| Feld | Bedeutung |
| --- | --- |
| `format` | `"steuern-immobilienverkauf/1"` |
| `name` | Name der Person. Gehört das Objekt einem Ehepaar, schreibt jede Person ihre eigene Datei mit ihrem Anteil |
| `jahr` | Jahr, in dem der Kaufpreis bezahlt wird. In diesem Jahr wird versteuert, auch wenn der Vertrag älter ist |
| `andereVeraeusserungen` | Gewinn oder Verlust aus allen anderen steuerbaren privaten Verkäufen des Jahres, z. B. Krypto oder Gold. Ein Verlust steht mit Minus da |
| `objekteInFuenfJahren` | wie viele Objekte du in den letzten fünf Jahren verkauft hast, mit denen aus dieser Datei, siehe unten |
| `objekte` | siehe unten |
| `ausschluss` | Fragen mit `true` oder `false`. Bei `true` bricht das Programm ab. Die Fragen stehen [unten](#ausschlussfragen) |

**`objekteInFuenfJahren`:** Jedes Haus, jede Eigentumswohnung und jedes Grundstück zählt einzeln, auch Geschenktes. Nicht mit zählen Geerbtes, was du selbst bewohnt hast, und Häuser und Wohnungen, die mindestens zehn Jahre vermietet waren. Unbebautes Land zähl im Zweifel mit, auch wenn du es lange hattest ([BMF-Schreiben vom 26.03.2004](https://esth.bundesfinanzministerium.de/esth/2025/B-Anhaenge/Anhang-17/inhalt.html), Tz. 2, 3, 9 und 10). Hast du weniger als fünf Jahre selbst dort gewohnt, zähl es im Zweifel mit. Ab vier Objekten bricht das Programm ab.

## `objekte`

| Feld | Bedeutung |
| --- | --- |
| `objekt` | Name, z. B. die Adresse |
| `art` | `haus`, `wohnung` oder `grundstueck` (unbebaut, auch ein abgetrennter Garten) |
| `anteil` | dein Anteil laut Grundbuch: `{"zaehler": 1, "nenner": 2}`. Allein: 1 und 1 |
| `erwerb` | siehe unten |
| `unentgeltlich` | `null`, wenn du selbst gekauft hast. Sonst `art` (`schenkung` oder `erbschaft`) und `am`. In `erwerb` steht dann der **letzte Kauf davor**, mit dessen Tagen und Kosten |
| `teile` | Wohnungen und Räume mit ihrer Nutzung, siehe unten. Bei `grundstueck` immer `[]`. Sind die zehn Jahre schon vorbei, reicht auch sonst `[]` |
| `scheidung` | `null` oder `trennungAm`. Nur, wenn der Verkauf Teil oder Folge einer Scheidungsfolgenvereinbarung oder eines Scheidungsverbundverfahrens vor dem Familiengericht ist |
| `verkauf` | `null`, wenn noch nichts verkauft ist. Dann zeigt das Programm nur die Tage: nach zehn Jahren und, wenn es passt, früher durch eigene Nutzung |

### `erwerb`

| Feld | Bedeutung |
| --- | --- |
| `art` | `kauf` oder `entnahme` (aus dem eigenen Betrieb ins Privatvermögen, auch beim Ende des Betriebs) |
| `vertragAm` | Tag des Kaufvertrags beim Notar, bei einer Zwangsversteigerung dein Meistgebot (H 23 EStH), bei einer Entnahme der Tag der Entnahme |
| `uebergangAm` | Tag, ab dem Besitz, Nutzen und Lasten übergingen. Steht im Kaufvertrag |
| `preis` | Kaufpreis, bei einer Entnahme der Wert, den das Finanzamt angesetzt hat |
| `nebenkosten` | Notar, Grundbuch, Grunderwerbsteuer, Makler beim Kauf |
| `baukosten` | Bau, Anbau, Ausbau und Modernisierung, soweit sie nicht sofort als Werbungskosten abgezogen wurden |
| `fertigAm` | Tag der Fertigstellung, wenn nach dem Kauf neu gebaut wurde. Sonst `null` |

### `teile`

| Feld | Bedeutung |
| --- | --- |
| `name`, `flaeche` | z. B. `"Erdgeschoss"` und `"84,50"` m². Alles Nutzbare zusammen ergibt die ganze Fläche |
| `abschreibung` | alle Abschreibungen auf diesen Teil bis zum Verkauf, auch Sonderabschreibungen, die erhöhte für Denkmal oder Sanierungsgebiet (§§ 7h, 7i EStG) und die des Vorgängers. Der Abzug für das selbst bewohnte Denkmal (§ 10f EStG) gehört nicht dazu. Steht in den Anlagen V oder N. Nach einer Entnahme nur die Abschreibungen danach, nicht die aus der Zeit im Betrieb (Rz. 38). Ohne: `"0,00"` |
| `nutzung` | lückenlos, jede Zeit mit ihrem ersten Tag `ab` und ihrer `art`. Die erste beginnt am Tag des Übergangs oder der Fertigstellung, je nachdem, was später ist. Auch die Nutzung durch den Vorgänger zählt (Rz. 26) |

| `art` in `nutzung` | Wann | Zählt als eigene Nutzung |
| --- | --- | --- |
| `eigen` | du wohnst dort, auch als Zweit- oder Ferienwohnung, die nicht vermietet wird | ja |
| `kind` | dein Kind wohnt dort ohne Miete, und du hast für es Anspruch auf Kindergeld oder Kinderfreibetrag | ja |
| `arbeitszimmer` | häusliches Arbeitszimmer von Angestellten oder für die Vermietung | ja |
| `arbeitszimmer-selbstaendig` | häusliches Arbeitszimmer für Betrieb oder freien Beruf | bricht ab |
| `leer-vor-einzug` | leer, du wolltest von Anfang an selbst einziehen und bist es auch | schadet nicht |
| `leer-nach-auszug` | leer nach deinem Auszug, und du wolltest nachweislich verkaufen | schadet nicht |
| `leer` | anderer Leerstand | nein |
| `vermietet` | vermietet, auch kurz, auch ein einzelnes Zimmer | nein |
| `angehoerige` | Eltern, Geschwister, Kind ohne Kindergeld, der frühere Partner, auch ohne Miete | nein |

Vermietest du nur ein Zimmer, ist es ein eigener Teil mit eigener Fläche. Eine Grenze, bis zu der das nicht schadet, gibt es nicht (BFH, IX R 20/21).

### `verkauf`

| Feld | Bedeutung |
| --- | --- |
| `vertragAm`, `uebergangAm`, `gezahltAm` | Notarvertrag, Übergang von Besitz, Nutzen und Lasten, Eingang des Kaufpreises. Ein Tag in der Zukunft ist ein geplanter Verkauf |
| `preis` | Kaufpreis ohne Möbel und Einbauküche |
| `kosten` | je Posten `was`, `betrag` und `teil` (Name eines Teils oder `null` für alles): Makler, Notar, Anzeigen. Auch die Vorfälligkeitsentschädigung der Bank, wenn du den Kredit wegen des Verkaufs ablösen musst ([H 23 EStH](https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/g-Sonstige-Einkuenfte-22-23/Paragraf-23/inhalt.html) „Werbungskosten“, BFH, VIII R 34/04) |

## So rechnet das Programm

- **Zehn Jahre:** Von Vertrag zu Vertrag. Der Jahrestag gehört noch dazu, am Tag danach ist der Verkauf frei. Wurde auf gekauftem Land gebaut, zählt der Kauf des Landes (Rz. 9).
- **Wochenende und Feiertag:** Ob sich das Ende der zehn Jahre dann verschiebt, ist nicht amtlich belegt. Für Verträge in diesen Tagen bricht das Programm ab und nennt den ersten sicheren Tag. Dabei zählen auch Feiertage, die nur in einem Land gelten.
- **Eigene Nutzung, erster Weg:** von Übergang oder Fertigstellung bis zur Übergabe an den Käufer immer selbst bewohnt.
- **Eigene Nutzung, zweiter Weg:** selbst bewohnt am 31. Dezember vor zwei Jahren, im ganzen Vorjahr und am 1. Januar des Jahres, in dem verkauft wird. Was danach im selben Jahr kommt, schadet nicht, auch keine Vermietung. Steht die Wohnung nach dem Auszug bis zum Verkauf leer, zählt das Jahr des Auszugs (Rz. 25). Liegen Vertrag und Übergabe in verschiedenen Jahren, prüft das Programm beide Tage. Kommt dabei nicht dasselbe heraus, bricht es ab.
- **Noch nicht verkauft:** „Frei durch eigene Nutzung“ geht davon aus, dass alles so bleibt wie heute, und nennt die Bedingungen: dort wohnen bleiben, leer lassen und die Absicht zu verkaufen nachweisen, Verkauf wegen der Scheidung, oder Vertrag und Übergabe noch in diesem Jahr.
- **Scheidung:** Bis zur räumlichen Trennung immer selbst bewohnt, oder im Jahr der Trennung und in den zwei Jahren davor nach demselben Muster. Die Ausnahme steht seit Dezember 2026 im Gesetz und gilt für alle offenen Fälle.
- **Gewinn:** Preis minus Kauf, Nebenkosten und Bau, plus Abschreibung, minus Kosten des Verkaufs. Ist nur ein Teil frei, wird nach Fläche geteilt (Rz. 32). Danach kommt dein Anteil.
- **Freigrenze:** Bleiben alle privaten Verkäufe des Jahres zusammen unter 1.000 €, sind sie frei. Ab 1.000,00 € zählt alles. Jeder Ehepartner hat seine eigene (Rz. 41).
- **Zeilen der Anlage SO** gibt es nur für 2025. Für 2026 und 2027 lag der Vordruck nicht vor.

## Zusammen mit Krypto

Die Freigrenze gilt für beides zusammen. Trag den Gewinn aus der Immobilie in der [Kryptodatei](kryptodatei.md) unter `andereVeraeusserungen` ein und den Gewinn aus Krypto hier. `est` prüft, ob beide Dateien auf dieselbe Summe kommen, und zählt sie nur einmal.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `zumVerkaufGebaut` | Du hast gebaut, geteilt oder gekauft, um gleich wieder zu verkaufen, z. B. mit Makler oder Vorvertrag schon während der Bauzeit. Das kann ein Gewerbe sein, auch bei einem einzigen Objekt. |
| `modernisiertVorVerkauf` | Du hast vor dem Verkauf umfassend saniert, umgebaut oder erweitert, um besser zu verkaufen. Das kann ein Gewerbe sein. |
| `baulandErschlossen` | Du hast Land in Bauplätze aufgeteilt und erschließen lassen oder einen Bebauungsplan betrieben. Das kann ein Gewerbe sein. |
| `beruflich` | Du handelst beruflich mit Immobilien oder arbeitest hauptberuflich auf dem Bau, als Makler oder in der Architektur. |
| `betriebsvermoegen` | Das Objekt oder ein Teil davon gehört beim Verkauf zu einem Betrieb oder wurde früher einmal aus dem Privatvermögen in einen Betrieb eingelegt. |
| `gesellschaft` | Das Objekt gehört einer GbR oder anderen Gesellschaft, einer Erbengemeinschaft oder mehreren Personen, die keine gemeinsame Steuererklärung abgeben. |
| `teilweiseBezahlt` | Bei einer Schenkung, Erbschaft oder Trennung hast du etwas bezahlt, Schulden übernommen oder Geschwister, Miterben oder den Partner ausgezahlt. |
| `anteilSpaeter` | Dein Anteil kam in mehreren Schritten zusammen, z. B. erst eine Hälfte, später die zweite. |
| `verbilligt` | Du verkaufst unter Wert an Angehörige, tauschst oder überträgst gegen Übernahme von Schulden, oder der Verkauf erfüllt einen Anspruch, z. B. auf Zugewinn. Für den Zugewinn gibt es den Befehl „zugewinn“. |
| `raten` | Der Kaufpreis wird in verschiedenen Jahren gezahlt, als Rente, oder ein Teil hängt von einer Bedingung ab. |
| `vorvertrag` | Vor dem Kaufvertrag gab es beim Kauf oder Verkauf einen bindenden Vorvertrag, ein bindendes Angebot oder ein Ankaufsrecht, oder der Vertrag war zuerst unwirksam. |
| `staatlich` | Es gab eine Enteignung, eine Zwangsversteigerung deines Objekts, ein Umlegungsverfahren oder eine Rückgabe nach dem Vermögensgesetz. |
| `erbbaurecht` | Es geht um ein Erbbaurecht oder ein Haus auf fremdem Grund. |
| `nichtFertig` | Das Haus, ein Anbau oder ein Ausbau ist beim Verkauf noch nicht fertig. |
| `grosseFlaeche` | Zu einem selbst bewohnten Haus gehört mehr Land als üblich, oder ein Teil davon ließe sich als eigener Bauplatz verkaufen. |
| `zuschuesse` | Andere haben Kosten für Kauf oder Bau übernommen oder bezuschusst, außer Eigenheimzulage und Investitionszulage. |
| `ausland` | Das Objekt liegt im Ausland, oder du wohnst beim Verkauf nicht in Deutschland. |
| `verlusteAndererJahre` | Ein Verlust aus privaten Verkäufen eines anderen Jahres soll abgezogen werden. |

<!-- fragen:ende -->
