# Die Einkommensteuerdatei

Für die Einkommensteuer 2025 oder 2026: allein oder als Paar mit gemeinsamer Erklärung, mit oder ohne Kinder.

Die Datei enthält alles Private: Personen, Kinder, Vorsorge, Spenden, Krankheitskosten, Vorauszahlungen. Die Einkünfte kommen aus eigenen Dateien. Nimm nur, was es bei euch gibt:

| Einkünfte | Datei | Zuordnung über |
| --- | --- | --- |
| eigener Betrieb | [Buchungsdatei](buchungsdatei.md) | `name` der Firma |
| Gewerbesteuer, nur mit `ausDatei` | [Gewerbesteuerdatei](gewerbesteuerdatei.md) | `betrieb`, gleich wie der Name der Firma |
| Lohn | [Datei für die Anlage N](anlage-n-datei.md), je Person eine | `name` der Person |
| Pension oder Betriebsrente mit Lohnsteuerbescheinigung | [Datei für die Anlage N](anlage-n-datei.md), zusammen mit dem Lohn | `name` der Person |
| Gesetzliche Rente, Versorgungswerk, Basisrente | [Datei für die Anlage R](anlage-r-datei.md), je Person eine | `name` der Person |
| Vermietung | [Vermietungsdatei](vermietungsdatei.md), je Wohnung eine oder eine für alle | `objekt`, bei mehreren auch die Namen der Personen |
| Anteil an einer GbR oder gemeinsamen Vermietung | [Feststellungsdatei](feststellungsdatei.md) und dazu die Buchungs- oder Vermietungsdatei der Gemeinschaft | `name` der Gemeinschaft und `name` der Person |
| Miete oder freiberufliche Arbeit im Ausland | [Auslandsdatei](auslandsdatei.md), eine für alle, dazu die Vermietungsdatei oder Buchungsdatei | `person`, `objekt` und `staat` |
| Kapitalerträge | [Datei für die Anlage KAP](anlage-kap-datei.md) | `name` der Person |
| Riester oder Altersvorsorgedepot, keine Einkünfte, aber ein möglicher Abzug | [Datei für die Anlage AV](anlage-av-datei.md), eine für alle | `name` der Personen und Kinder |
| Krypto | [Kryptodatei](kryptodatei.md) | `name` der Person |
| Privater Verkauf von Haus, Wohnung oder Grundstück | [Immobilienverkaufsdatei](immobilienverkaufsdatei.md), je Person eine | `name` der Person |

```sh
pnpm steuern est <einkommensteuerdatei> --anlage <datei> --anlage <datei>   # --anlage so oft wie nötig
pnpm steuern est <einkommensteuerdatei> --anlage <datei> --json             # zur Weiterverarbeitung
```

Jede Datei muss zu einer Person gehören und jede angekündigte Datei muss dabei sein. Sonst bricht das Programm ab. Kein Betrag wird doppelt eingetippt. Auch Widersprüche zwischen den Dateien brechen ab: Tage im Homeoffice, die in Lohn und Betrieb nicht zusammenpassen, ein Arbeitszimmer im Betrieb und Homeoffice-Tage in derselben Zeit, oder eine Behinderung, die beim Arbeitsweg andere Regeln hat.

Für 2027 bricht das Programm ab. Eine Reform der Einkommensteuer für 2027 ist geplant, am 01.01.2027 war sie nicht verkündet.

Fertige Beispiele, der Rechenweg steht in [`beispiel/README.md`](../beispiel/README.md):

- [`familie-einkommensteuer-2025.json`](../beispiel/familie-einkommensteuer-2025.json): Paar mit zwei Kindern, Lohn, Betrieb und Vermietung
- [`rente-einkommensteuer-2025.json`](../beispiel/rente-einkommensteuer-2025.json): Paar, eine Person mit Rente, Betriebsrente und Miete, die andere mit Lohn
- [`maklerin-einkommensteuer-2025.json`](../beispiel/maklerin-einkommensteuer-2025.json): alleinstehend mit Gewerbe
- [`ausland-einkommensteuer-2025.json`](../beispiel/ausland-einkommensteuer-2025.json): dieselbe Person mit vermieteten Wohnungen in Spanien und Großbritannien
- [`gbr-einkommensteuer-2025.json`](../beispiel/gbr-einkommensteuer-2025.json): alleinstehend, Anteil an einer GbR und an einer gemeinsamen Wohnung

## Felder

Beträge stehen in Anführungszeichen, z. B. `"1234,56"`. Jedes Feld ist Pflicht. Gibt es nichts, `"0,00"`, `[]` oder `null` eintragen, so wie im Beispiel. Es zählt, was in diesem Jahr gezahlt wurde.

| Feld | Bedeutung |
| --- | --- |
| `format`, `jahr` | `"steuern-einkommensteuer/1"`, dasselbe Jahr wie alle Anlagen |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab und nennt den Grund. Die Fragen stehen [unten](#ausschlussfragen) |
| `veranlagung` | `einzeln` oder `zusammen` (Ehe oder eingetragene Lebenspartnerschaft, gemeinsame Erklärung) |
| `personen` | eine oder zwei, siehe unten. Die erste ist „Person A“ im Formular |
| `verschiedeneWohnungen` | nur, wenn das Programm danach fragt: Namen aus Vermietungs- und Feststellungsdatei, z. B. `["Wohnung 1", "Wohnung 2"]`. Damit bestätigst du, dass es nicht dieselbe Wohnung ist. Ohne diese Bestätigung sagt `abgabe` Nein. Sonst weglassen |
| `kinder` | siehe unten |
| `spenden` | Spenden und Mitgliedsbeiträge an gemeinnützige Empfänger in Deutschland, mit Bestätigung, von beiden. Ohne Parteien und Wählervereinigungen |
| `parteispenden` | nur für Spenden und Mitgliedsbeiträge an Parteien oder unabhängige Wählervereinigungen, siehe unten. Sonst weglassen |
| `kirchensteuer` | `gezahlt` und `erstattet` in diesem Jahr, auch vom Lohn einbehaltene. Nicht die auf Kapitalerträge mit festem Satz, egal ob die Bank sie einbehalten oder das Finanzamt sie festgesetzt hat (§ 10 Abs. 1 Nr. 4 EStG). Zählen die Erträge dieses Jahres im normalen Tarif, rechnet das Programm den Betrag der Bank selbst dazu. Zählten Erträge eines früheren Jahres im normalen Tarif und du zahlst die Kirchensteuer darauf erst jetzt nach, gehört sie hierher |
| `belastungen` | je `art` ein Eintrag mit `aufwendungen` und `erstattet`: `krankheit`, `pflege`, `behinderung`, `sonstige` |
| `pflege` | wen du zu Hause unbezahlt pflegst: `pflegegrad` (2 bis 5), `hilflos` (Merkzeichen H), `pflegende` (wie viele pflegen, mit dir) |
| `haushalt` | `minijob`, `dienste` (z. B. Putzhilfe, Garten), `handwerker`. Nur Arbeitskosten, mit Rechnung und überwiesen. Auch aus der Nebenkostenabrechnung. Wohnen zwei Alleinstehende zusammen, gelten die Höchstbeträge für beide zusammen nur einmal |
| `denkmal` | nur für ein eigenes, selbst bewohntes Denkmal oder Haus im Sanierungsgebiet, siehe unten. Sonst weglassen |
| `vorauszahlungen` | `einkommensteuer` und `solidaritaetszuschlag` für dieses Jahr, laut Bescheid und bezahlt |
| `verlustabzug` | nur bei Verlusten aus anderen Jahren, siehe unten. Sonst weglassen |

Was schon in einer Buchungs- oder Vermietungsdatei steht, gehört nicht noch einmal hierher.

### `personen`

| Feld | Bedeutung |
| --- | --- |
| `name` | genau wie in den Dateien zu Lohn, Kapital, Krypto und Immobilienverkauf |
| `geboren` | Geburtstag. Pflicht mit Rente oder Pension und für alle, die vor diesem Jahr 64 wurden. Davon hängt der Altersentlastungsbetrag ab. Sonst darf das Feld fehlen |
| `kirchensteuerpflichtig` | `true`, wenn die Person in der Kirche ist. Das Programm rechnet nur die Kirchensteuer auf Kapitalerträge. Dafür muss in der Datei zur Anlage KAP dasselbe stehen: mit Kirche ein Bundesland, ohne Kirche `null`. Ist bei Paaren nur eine Person in der Kirche, trag auch `kirche` ein |
| `kirche` | darf fehlen. Nur wichtig bei Paaren mit Kapitalerträgen, wenn nur eine Person in der Kirche ist. Von Land und Kirche hängt ab, wie die Kirchensteuer aufgeteilt wird und ob es Kirchgeld gibt, und davon, welche Steuer auf die Kapitalerträge günstiger ist. `land`: Bundesland des Wohnsitzes als Kürzel, z. B. `NW`. `gemeinschaft`: `evangelisch` (Landeskirche), `katholisch` (römisch-katholisch) oder `andere`, z. B. altkatholisch oder jüdisch, in Hamburg und Schleswig-Holstein auch evangelisch-reformiert. `ganzesJahr`: `true`, wenn ihr das ganze Jahr verheiratet wart, nicht getrennt gelebt habt und diese Person das ganze Jahr in der Kirche war, sonst `false`. `beitraegeAndereGemeinschaft`: `true`, wenn jemand von euch Beiträge an eine Religionsgemeinschaft zahlt, die keine Kirchensteuer erhebt, z. B. eine Freikirche, sonst `false`. `badWimpfenKatholisch`: nur wenn es zutrifft, `true`. Bei `"ganzesJahr": false` oder Beiträgen kann das Kirchgeld kleiner sein. Das Programm rechnet dann jeden Betrag bis zur Tabelle, ebenso wenn eine Angabe fehlt. Es bricht nur ab, wenn es darauf ankommt, und nennt, was fehlt. Ist die Person im Jahr in ein anderes Bundesland gezogen, lass `kirche` weg. Sind beide in der Kirche, brauchst du `kirche` nur, wenn jemand nicht das ganze Jahr Mitglied war oder ihr verschiedene Länder habt |
| `anlagen` | `betrieb` (Name der Firma oder `null`), `lohn` (auch Pension und Betriebsrente), `kapital`, `krypto` (`true` oder `false`), `rente` (Anlage R) und `immobilienverkauf` (`true` oder `false`, dürfen fehlen), `vermietung` (Liste der `objekt`-Namen), `beteiligungen` (Liste der `name` aus den Feststellungsdateien, darf fehlen). Gehört ein Objekt beiden, steht es bei beiden, jeder versteuert seinen Anteil |
| `aktivrente` | nur, wenn das Programm danach fragt: ab 2026 bei Lohn aus einem Job im Jahr des 66. Geburtstags oder später. Nur mit Pension oder Betriebsrente fragt es nicht. `true`, wenn ein Teil des Lohns deshalb steuerfrei ist ([§ 3 Nr. 21 EStG](https://www.gesetze-im-internet.de/estg/__3.html)). Das bricht ab |
| `lohnersatz` | Elterngeld, Arbeitslosengeld, Krankengeld und Ähnliches, laut Bescheinigung. Was auf der Lohnsteuerbescheinigung steht, gehört nur in die Datei für die Anlage N |
| `altersvorsorge` | `arbeitnehmeranteil` (Nr. 23 der Lohnsteuerbescheinigung), `arbeitgeberanteil` (Nr. 22). Selbst gezahlt: `gesetzlicheRente`, `versorgungswerk`, `basisrente` (Rürup) |
| `krankenversicherung` | siehe unten |
| `pflegeversicherung` | `beitraege` (Nr. 26), `erstattet`, `zuschuss` des Arbeitgebers (Nr. 24 c) |
| `krankheitskostenAnspruch` | `true`, wenn andere Krankheitskosten oder Beiträge steuerfrei mittragen: bei Angestellten, mit gesetzlicher Rente, wenn die Rentenversicherung zur Krankenversicherung dazuzahlt (nur Rente von der Alterskasse oder einem Versorgungswerk, ohne Zuschuss und Beihilfe: `false`), mit Beihilfe, oder wenn du über den angestellten Partner familienversichert bist. Dann ist der Höchstbetrag niedriger |
| `weitereVorsorge` | `arbeitslosigkeit` (Nr. 27), `erwerbsunfaehigkeit` (nur eigenständige Verträge), `unfallHaftpflichtRisikoleben`. Keine Sachversicherungen wie Hausrat |
| `behinderung` | `null` oder `grad`, `merkzeichen` (`nein`, `G`, `aG`) und `hilflosOderBlind` (Merkzeichen H, Bl, TBl oder Pflegegrad 4 oder 5) |
| `hinterbliebenenPauschbetrag` | `true`, wenn Hinterbliebenenbezüge bewilligt sind, z. B. aus der Unfallversicherung |
| `gewerbesteuer` | `null` ohne eigenes Gewerbe, sonst siehe unten. Die Gewerbesteuer einer GbR steht in der Feststellungsdatei |

### `krankenversicherung`

| Feld | Bedeutung |
| --- | --- |
| `art` | `arbeitnehmer` (gesetzlich, der Arbeitgeber führt ab), `gesetzlich` (selbst gezahlt oder familienversichert) oder `privat` |
| `beitraege` | Angestellte: Nr. 25 der Lohnsteuerbescheinigung. Sonst laut Bescheinigung der Kasse. Privat: **nur der Basisschutz** |
| `erstattet` | zurückgezahlte Beiträge, bei gesetzlich auch Prämien der Kasse laut Bescheinigung |
| `zuschuss` | steuerfreier Zuschuss des Arbeitgebers, Nr. 24 a oder b. Freiwillig gesetzlich versicherte Angestellte tragen den vollen Beitrag und hier den Zuschuss ein |
| `krankengeld` | nicht bei privat: `true`, wenn der Beitrag einen Anspruch auf Krankengeld einschließt, wie bei fast allen Angestellten. **Für Beiträge aus Monaten mit voller Alters- oder Erwerbsminderungsrente oder Pension `false`, auch mit Job. Für Beiträge aus einem Job davor bleibt es `true`** ([BMF-Schreiben](https://esth.bundesfinanzministerium.de/esth/2025/B-Anhaenge/Anhang-01a/II/inhalt.html), Rz. 103, 104 und 108). Bei `true` zählen 4 % nicht zum Basisschutz, sondern zu den weiteren Versicherungen |
| `wahlleistungen` | alles darüber hinaus: Chefarzt, Zahnzusatz, Krankentagegeld, abzüglich Erstattungen |

**Mit Rente:** Was die Rentenversicherung einbehält oder dazuzahlt, steht nur in der Datei für die Anlage R unter `vorsorge`. Hierher kommt der Rest:

| Fall | `art` und `beitraege` |
| --- | --- |
| Alle Beiträge gehen von der gesetzlichen Rente ab | `gesetzlich`, `"0,00"`, `krankengeld` ist `false` |
| Auch von Betriebsrente oder Lohn gehen Beiträge ab, Nr. 25 und 26 der Lohnsteuerbescheinigung | `arbeitnehmer`, diese Beträge. `krankengeld` ist `false`, wenn sie aus Monaten mit voller Rente oder Pension stammen, auch mit Job. Es ist `true`, wenn sie aus einem Job vor der Rente stammen, und meist auch bei einer Teilrente mit Job |
| Du zahlst selbst an die Kasse oder private Versicherung und bekommst einen Zuschuss zur Rente | `gesetzlich` oder `privat`, der volle eigene Beitrag. Der Zuschuss steht in der Datei für die Anlage R |

**Das geht nicht:** Hattest du im selben Jahr einen Job vor der vollen Rente und einen Job daneben, gilt für die einen Beiträge `true` und für die anderen `false`. Das eine Feld kann das nicht trennen, und das Ergebnis ist mit beiden Werten ungenau. Wähl nicht einfach einen davon, sondern wende dich an eine Steuerberatung oder einen Lohnsteuerhilfeverein. Im Jahr, in dem Rente oder Pension beginnt, erinnert das Programm daran.

### `kinder`

| Feld | Bedeutung |
| --- | --- |
| `name`, `geboren` | Vorname und Geburtstag |
| `monate` | Monate in diesem Jahr mit Anspruch auf Kindergeld, auch wenn es nicht beantragt war |
| `grundAb18` | `null`, oder für Monate ab 18: `ausbildung` (bis 25), `arbeitslos` (bis 21), `behinderung` |
| `freibetraege` | `voll` bei gemeinsamem Kind und gemeinsamer Erklärung, oder wenn der andere Elternteil tot ist oder im Ausland lebt. Sonst `halb` |
| `monateAlleinerziehend` | Monate, in denen das Kind bei dir wohnte, du Kindergeld bekamst und kein anderer Erwachsener im Haushalt lebte |
| `betreuungskosten` | Kita, Hort, Tagesmutter bis zum 14. Geburtstag, mit Rechnung und überwiesen. Ohne Essen, Sport und Unterricht |
| `schulgeld` | für eine Privatschule, ohne Unterkunft, Betreuung und Essen |
| `monateAuswaerts` | Monate ab 18, in denen das Kind in Ausbildung war und nicht zu Hause wohnte |
| `krankenversicherung` | `kranken` und `pflege`: Beiträge des Kindes, die du trägst, nur Basisschutz |
| `behinderung` | wie bei `personen`, wenn der Pauschbetrag des Kindes auf dich übertragen werden soll |

Ob Kindergeld oder Freibetrag besser ist, rechnet das Programm für jedes Kind aus.

### `gewerbesteuer`

Sind beide Bescheide da, trag ihre Werte ein:

```json
"gewerbesteuer": { "messbetrag": "1792,00", "zuZahlen": "7347,20" }
```

Fehlen sie noch, schätzt das Programm aus Gewinn und Hebesatz der Gemeinde:

```json
"gewerbesteuer": { "hebesatz": 410, "hinzurechnungenOderKuerzungen": false }
```

`hinzurechnungenOderKuerzungen` ist `true`, wenn der Betrieb zusammen mehr als 200.000 € Zinsen, Mieten und Lizenzen im Jahr hat, ein eigenes Grundstück oder Spenden. Dann braucht es die Bescheide oder eine Gewerbesteuerdatei.

Mit dieser Schätzung sagt `abgabe` Nein, auch wenn sie aus der Feststellungsdatei einer GbR kommt. Trag vor der Abgabe die Werte aus den Bescheiden ein oder rechne mit der Gewerbesteuerdatei.

Genauer als der Hebesatz allein ist die [Gewerbesteuerdatei](gewerbesteuerdatei.md), mit der du auch die Gewerbesteuererklärung vorbereitest. Häng sie mit `--anlage` an. Ihr `betrieb` muss genau so heißen wie die Firma in der Buchungsdatei:

```json
"gewerbesteuer": { "ausDatei": true }
```

### `parteispenden`

Für Spenden und Mitgliedsbeiträge an Parteien und unabhängige Wählervereinigungen, bei einer gemeinsamen Erklärung von beiden zusammen:

```json
"parteispenden": { "parteien": "50,00", "waehlervereinigungen": "0,00", "nachweise": true, "ausgeschlosseneParteien": false }
```

| Feld | Bedeutung |
| --- | --- |
| `parteien` | gezahlt im Steuerjahr, voller Betrag, auch über den Höchstbeträgen |
| `waehlervereinigungen` | ebenso, nur wenn die Bestätigung § 34g EStG nennt. Das können nur Vereine sein, die bei Wahlen mit eigenen Vorschlägen antreten |
| `nachweise` | `true`, wenn für jeden Betrag ein Nachweis da ist ([§ 50 EStDV](https://www.gesetze-im-internet.de/estdv_1955/__50.html)). Meist ist das die Bestätigung des Empfängers. Bei Parteien reicht für Mitgliedsbeiträge der Kontoauszug oder die Beitragsquittung, für Spenden bis 300 € der Zahlungsbeleg, wenn der Verwendungszweck auf einem Beleg der Partei aufgedruckt ist. Bei `false` bricht das Programm ab |
| `ausgeschlosseneParteien` | `true` oder `false`. Die Frage steht [unten](#ausschlussfragen), bei `true` bricht das Programm ab |

Die Hälfte geht direkt von der Steuer ab ([§ 34g EStG](https://www.gesetze-im-internet.de/estg/__34g.html)), für Parteien und Wählervereinigungen je bis zum Höchstbetrag. Was bei Parteien darüber liegt, zählt als Sonderausgabe ([§ 10b Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__10b.html)), bei Wählervereinigungen nicht.

| | 2025 | 2026 |
| --- | --- | --- |
| Höchstens von der Steuer, allein / zusammen | 825 € / 1.650 € | 1.650 € / 3.300 € |
| Höchstens als Sonderausgabe, allein / zusammen | 1.650 € / 3.300 € | 3.300 € / 6.600 € |

Ist die Steuer für die Ermäßigung zu niedrig, verfällt der Rest. Ob er stattdessen als Sonderausgabe zählt, ist offen. Hängt das Ergebnis davon ab, bricht das Programm ab.

### `denkmal`

Für ein Haus oder eine Wohnung, die dir gehört und in der du wohnst: Zehn Jahre lang zählen bis zu 9 % der Kosten wie Sonderausgaben ([§ 10f EStG](https://www.gesetze-im-internet.de/estg/__10f.html)). Vermietete Häuser gehören in die [Vermietungsdatei](vermietungsdatei.md#denkmal-und-sanierungsgebiet).

**Ohne Bescheinigung rechnet das Programm nicht**, sondern sagt, was fehlt.

| Feld | Bedeutung |
| --- | --- |
| `andereGebaeude` | Für wie viele andere Häuser habt ihr diesen Abzug schon einmal genutzt, auch früher? Im ganzen Leben gibt es ihn für ein Haus, bei einem Ehepaar für zwei |
| `gebaeude` | je Haus `objekt`, `uebergang`, `einzug`, `ausschluss` und `massnahmen` |
| `uebergang` | Tag, ab dem das Haus dir gehörte, laut Kaufvertrag |
| `einzug` | Tag, seit dem du dort wohnst, auch wenn er Jahre zurückliegt |
| `ausschluss` | Fragen mit `true` oder `false`. Ein `true` bricht ab. Die Fragen stehen [unten](#ausschlussfragen) |
| `massnahmen` | dieselben Felder wie `denkmal` in der [Vermietungsdatei](vermietungsdatei.md#denkmal-und-sanierungsgebiet), ohne `bisherAbgezogen`, `erweiterung` und `netto` |

Anders als bei Vermietung gilt:

- `kostenart` kann auch `erhaltung` sein, also Reparaturen mit Bescheinigung.
- Gibt es einen Zuschuss aus dem Steuerjahr, kommt `zuschuesseOeffentlich` dazu: wie viel davon aus öffentlichen Mitteln stammt. Das fragt das Formular.
- Wurde ein Zuschuss erst nach dem Jahr der Fertigstellung bewilligt, bricht das Programm ab. Wie er dann zählt, haben wir amtlich nicht gefunden.
- **Einzug im Steuerjahr:** Wurden alle Arbeiten im selben Jahr fertig, rechnet das Programm den ganzen Jahresbetrag. Amtlich geklärt ist das nicht. Dafür spricht ein Urteil des [Finanzgerichts Niedersachsen](https://voris.wolterskluwer-online.de/browse/document/b0f8c99f-3c6f-4603-94f2-f7e121363c7a) (06.05.2013, 9 K 279/12). Entschieden hat es aber einen Auszug, das erste Jahr steht nur in der Begründung. Viele Fachleute wollen nach Monaten kürzen, und das Finanzamt kann das auch tun. `est` und `abgabe` zeigen das an. Waren Arbeiten schon in einem früheren Jahr fertig, bricht das Programm für das Jahr des Einzugs ab. Dasselbe gilt, wenn dir das Haus erst in diesem Jahr gehört.
- **Auszug im Steuerjahr** (`auszugImJahr`): Das Programm bricht ab.
- **Ein Jahr auslassen:** Nachholen geht wohl nicht (R 10f und R 7h Abs. 3 EStR). Bricht das Programm ab, frag deshalb eine Steuerberatung, statt den Abzug wegzulassen.
- Ist das Einkommen zu niedrig, verfällt der Rest des Abzugs.

Die Zeilen stehen in der Anlage FW, je Haus eine. Beispiel: [`denkmal-einkommensteuer-2025.json`](../beispiel/denkmal-einkommensteuer-2025.json), zusammen mit `maklerin-2025.json`.

### `verlustabzug`

Für Verluste aus anderen Jahren ([§ 10d EStG](https://www.gesetze-im-internet.de/estg/__10d.html)). Verluste aus Kapital oder Krypto stehen in deren Dateien.

| Feld | Bedeutung |
| --- | --- |
| `vortrag` | je Person `name`, `festgestellt` (verbleibender Verlustvortrag zum 31.12. des Vorjahres, laut Bescheid) und `bescheidVom`. Fehlt der Bescheid noch, `null`: Dann bleibt der Punkt offen, und `abgabe` sagt Nein. Ohne Vortrag `[]` |
| `ruecktrag` | `betrag` und `ausJahr`, wenn ein Verlust aus einem der beiden nächsten Jahre hierher zurückgeht. Der Betrag ist nur der Teil für dieses Jahr, der Befehl [`verluste`](verlustedatei.md) teilt ihn auf. Sonst `null` |

Endet das Jahr selbst mit Verlust, braucht es diesen Abschnitt nicht. Dann ist die Steuer 0 €, und die Ausgabe nennt den neuen Verlust. Spenden, für die nach einem Verlust kein Platz ist, zählen erst in späteren Jahren, die Ausgabe nennt den Betrag. Für ihn hat `est` im Folgejahr noch kein Feld: Ist ein Spendenbetrag aus einem früheren Jahr übrig, ist `parteispenden` unter den [Ausschlussfragen](#ausschlussfragen) `true`, und das Programm bricht ab. Zusammen mit Kapitalerträgen bricht das Programm ab.

## Was das Programm selbst entscheidet

- **Kindergeld oder Freibetrag**, für jedes Kind einzeln, das älteste zuerst ([§ 31 EStG](https://www.gesetze-im-internet.de/estg/__31.html)).
- **Kapitalerträge mit festem Satz oder im normalen Tarif** ([§ 32d Abs. 6 EStG](https://www.gesetze-im-internet.de/estg/__32d.html)). Ist der Tarif besser, steht der Antrag in der Liste der Einträge.
- **Altersentlastungsbetrag** für alle, die vor dem Steuerjahr 64 wurden, bei Paaren für jede Person einzeln ([§ 24a EStG](https://www.gesetze-im-internet.de/estg/__24a.html)). Renten und Pensionen zählen dafür nicht mit, Lohn und andere Einkünfte schon.
- **Werbungskosten oder Pauschbetrag** bei Lohn und Rente, **Sonderausgaben oder Pauschbetrag**.
- **Reihenfolge der Abzüge von der Steuer:** ausländische Steuer, Gewerbesteuer, Parteien und Wählervereinigungen, dann Hilfe im Haushalt (R 2 Abs. 2 EStR).
- **Lohnersatz** ist steuerfrei, erhöht aber den Steuersatz ([§ 32b EStG](https://www.gesetze-im-internet.de/estg/__32b.html)).

Ob für ein Paar zwei einzelne Erklärungen besser wären, rechnet es nicht.

## Wie gerundet wird

Jeder Betrag wird zu deinen Gunsten auf volle Euro gerundet, so wie es die amtliche Anleitung für die Formulare erlaubt: Einnahmen und Erstattungen ab, Beiträge und Verluste auf. Das Finanzamt kann einzelne Beträge um einen Euro anders runden.

## Was geprüft ist

- **Tarif und Soli:** je 15 Einkommen im Grundtarif und je 8 im Splittingtarif für 2025 und 2026 mit dem [Rechner des Bundesfinanzministeriums](https://www.bmf-steuerrechner.de) verglichen, alle gleich. Den Steuersatz bei Lohnersatz vergleicht ein Test mit dem Beispiel im amtlichen Handbuch (H 32b EStH). Alles davor ist von Hand nachgerechnet.
- **Rente, Pension und Altersentlastungsbetrag:** sieben erfundene Fälle für 2025 und 2026 mit dem [Alterseinkünfte-Rechner](https://www.lfst.bayern.de/steuerinfos/steuerberechnung/alterseinkuenfte-rechner) des Bayerischen Landesamts für Steuern verglichen, darunter drei Paare. Steuer und Einkommen sind in den sieben gleich. In einem achten, einer Pension nur für einen Teil des Jahres mit krummem Ergebnis, weicht der Freibetrag um weniger als 1 € ab, siehe [offene Punkte](../packages/rechenkern/wissen/README.md).
- **Zeilen und Kennzahlen:** für 2025 an den amtlichen Vordrucken. Alle Zeilen für 2026 sind „offen“.
- Noch keine Steuerberatung hat diesen Teil gegengelesen.

<!-- fragen:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/ausschlussfragen.ts -->

## Ausschlussfragen

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `partnerGestorben` | Dein Ehe- oder Lebenspartner ist in diesem oder im letzten Jahr gestorben. |
| `ehepaarGetrenntVeranlagt` | Ihr seid verheiratet oder verpartnert, habt in diesem Jahr zusammengelebt und wollt trotzdem zwei einzelne Erklärungen abgeben. |
| `ausland` | Jemand von euch oder ein Kind hat nicht das ganze Jahr in Deutschland gewohnt, oder ihr hattet Einkünfte aus dem Ausland, die weder in der Auslandsdatei noch in der Datei zur Anlage KAP stehen. |
| `rente` | Du hast eine Rente, Pension oder Leistung aus Riester oder betrieblicher Altersversorgung bekommen, die weder in einer Datei zur Anlage R noch in einer Datei zur Anlage N steht. Steuerfreie Renten der gesetzlichen Unfallversicherung zählen nicht. |
| `kapitalOhneDatei` | Du hattest Zinsen, Dividenden oder Kursgewinne ohne Abzug von deutscher Steuer, und es gibt dafür keine Datei zur Anlage KAP. |
| `weitereEinkuenfte` | Du hast privat GmbH-Anteile oder andere Dinge mit Gewinn oder Verlust verkauft, Unterhalt bekommen oder hattest weitere Einkünfte, die in keiner der Dateien stehen. Kryptowerte und Immobilien stehen in ihren eigenen Dateien. |
| `weitererBetrieb` | Eine Person hat zwei Betriebe oder zwei selbständige Tätigkeiten mit eigener Gewinnermittlung, ist an einer GbR, KG oder anderen Gemeinschaft beteiligt, für die es keine Feststellungsdatei gibt, oder betreibt Land- und Forstwirtschaft. |
| `betriebsende` | Du hast den Betrieb oder einen Teil davon in diesem Jahr verkauft, verschenkt oder aufgegeben. |
| `verluste` | Es gibt einen Verlust aus einem anderen Jahr, der hier abgezogen werden soll und nicht unter „verlustabzug“ steht. Ein Verlustvortrag in den Dateien zu Kapital oder Krypto zählt nicht. |
| `alter` | Eine Person hatte spätestens am 1. Januar dieses Jahres ihren 64. Geburtstag, und bei ihr fehlt „geboren“ (Altersentlastungsbetrag). Steht „geboren“ dort, ist die Antwort false. |
| `ohneRentenversicherung` | Du bist Beamter, Richter oder Soldat, Vorstand einer AG oder beherrschender Geschäftsführer einer GmbH, oder dein Lohn ist aus anderen Gründen frei von der Rentenversicherung. Ein Minijob zählt nicht, und auch nicht, wer das ganze Jahr im Ruhestand war oder nur wegen einer vollen Altersrente keine Beiträge mehr zahlt. |
| `parteispenden` | Du hast in das Vermögen einer Stiftung oder an Empfänger im Ausland gespendet, aus einem früheren Jahr ist noch ein Spendenbetrag übrig, oder du hast an eine Partei oder Wählervereinigung gezahlt, und es steht nicht in dieser Datei im Abschnitt „parteispenden“. |
| `riester` | Jemand von euch zahlt in einen Riester-Vertrag oder ein Altersvorsorgedepot ein, und es gibt dafür keine Datei zur Anlage AV. |
| `kuenstlersozialkasse` | Du bist über die Künstlersozialkasse versichert. |
| `vorausgezahlt` | Du hast Beiträge zur Kranken- oder Pflegeversicherung für spätere Jahre im Voraus gezahlt. |
| `weitereSonderausgaben` | Du willst Kosten für eine eigene erste Ausbildung, Unterhalt an geschiedene Partner oder Versorgungsleistungen absetzen. |
| `unterhalt` | Du willst Unterhalt an Angehörige absetzen, z. B. an Eltern oder an ein Kind, für das es kein Kindergeld mehr gibt. |
| `besondereKinder` | Es geht um Enkel, oder ein Freibetrag für ein Kind wurde zwischen Eltern, Stief- oder Großeltern übertragen oder anders als je zur Hälfte aufgeteilt. |
| `energetisch` | Du willst eine energetische Sanierung deines eigenen Hauses absetzen (§ 35c EStG). |
| `steuerabzug` | Von deinen Einnahmen hat jemand Steuer einbehalten, die in keiner der Dateien steht, z. B. Bauabzugsteuer. |
| `sonderregeln` | Du willst eine Sonderregel nutzen, z. B. für nicht entnommene Gewinne (§ 34a EStG) oder außerordentliche Einkünfte (§ 34 EStG). |

Im Abschnitt `parteispenden`, nur bei Zahlungen an Parteien oder Wählervereinigungen:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `ausgeschlosseneParteien` | Geld ging an eine Partei, die das Bundesverfassungsgericht von der staatlichen Finanzierung ausgeschlossen hat. Das senkt die Steuer nicht (§ 34g Satz 1 Nr. 1, § 10b Abs. 2 EStG). |

Je Haus unter `denkmal`:

| Feld | `true`, wenn das zutrifft |
| --- | --- |
| `weitereEigentuemer` | Das Haus oder die Wohnung gehört auch anderen Personen. Der Ehe- oder Lebenspartner zählt bei einer gemeinsamen Erklärung nicht als andere Person. |
| `auszugImJahr` | Du bist in diesem Jahr ausgezogen, hast verkauft oder nach dem Einzug zeitweise nicht dort gewohnt. Ob dann der ganze Jahresbetrag zählt, ist amtlich offen: Das Finanzgericht Niedersachsen gab ihn nach einem Auszug ganz (06.05.2013, 9 K 279/12), die meisten Fachleute wollen nach Monaten kürzen. Lass das Jahr nicht einfach aus: Nachholen geht wohl nicht (R 10f und R 7h Abs. 3 EStR). |
| `andersGenutzt` | Ein Teil ist vermietet, steht leer, wird als Arbeitszimmer oder im Betrieb genutzt oder ist eine eigene Wohnung für andere. |
| `unentgeltlich` | Das Haus oder ein Anteil daran wurde geerbt oder geschenkt. Der Abzug geht meist nicht auf Erben über (BFH vom 25.03.2026, X R 23/24). |
| `andereFoerderung` | Dieselben Kosten stehen auch an anderer Stelle: als Handwerker (§ 35a EStG), energetische Sanierung (§ 35c EStG), bei der Eigenheimzulage oder früher als Abschreibung bei einer Vermietung. |

<!-- fragen:ende -->
