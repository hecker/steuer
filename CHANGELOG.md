# Änderungsprotokoll

Was sich an Ergebnissen ändert und welche Fehler im Programm waren. Freigegebene Versionen liegen unter [Releases](https://github.com/hecker/steuern/releases).

Eine fehlerhafte Version trägt hier eine Warnung direkt unter ihrer Nummer.

## Noch nicht freigegeben

Dieser Stand nennt sich schon 0.2.0. Bis zur Freigabe steht „nicht freigegeben“ daneben.

**Falsche Ergebnisse in 0.1.0 beim Jahresabschluss der Holding**

Trifft einer dieser Fälle auf dich zu, rechne neu. Dieselben Fehler hatte der noch nicht freigegebene Befehl `gmbh`.

- **UG ab 25.000 € Stammkapital:** Das Programm stellte ein Viertel des Gewinns in die gesetzliche Rücklage. Diese Pflicht endet mit 25.000 € Stammkapital (§ 5a Abs. 5 GmbHG). Jetzt bleibt der Gewinn im Bilanzgewinn. Jahresergebnis und Steuern ändern sich nicht. Ist der Abschluss schon festgestellt oder offengelegt, lass die Korrektur von einer Steuerberatung prüfen
- **Zinsen und Zuschläge des Finanzamts:** Als Kosten eingetragen minderten sie immer die Steuer. Gehören sie zu Körperschaftsteuer, Soli oder Gewerbesteuer, ist das falsch (§ 10 Nr. 2 KStG, § 4 Abs. 5b EStG), und die Steuer war zu niedrig. Bei Umsatzsteuer und Lohnsteuer mindern sie den Gewinn weiter, außer Hinterziehungszinsen und der Zuschlag nach § 162 Abs. 4 AO. Das neue Feld `nebenleistung` in der [Holdingdatei](https://github.com/hecker/steuern/blob/main/docs/holdingdatei.md) und `nebenleistungen` in der [Abschlussdatei](https://github.com/hecker/steuern/blob/main/docs/abschlussdatei.md) halten die Steuer fest. Ist sie nach dem Text der Ausgabe unklar, bricht das Programm ab und fragt. Auch Bußgelder, Gewerbesteuer und andere Zahlungen an das Finanzamt als normale Kosten brechen ab, wenn der Text sie erkennen lässt, z. B. „Gewerbesteuervorauszahlung“, „KSt 2023“ oder „Zahlung Finanzamt“. Alles findet das Programm so nicht. Jeder Abschluss erinnert deshalb daran, die Ausgaben selbst durchzugehen
- **UG unter 25.000 € Stammkapital mit hohem Verlust:** War das halbe Stammkapital verloren, brach das Programm mit einer Pflicht ab, die für sie nicht gilt. Jetzt rechnet es und weist auf die richtige hin: Gesellschafter einberufen bei drohender Zahlungsunfähigkeit (§ 5a Abs. 4 GmbHG). Bei Überschuldung bricht es weiter ab
- **GmbH unter 25.000 € Stammkapital** bricht jetzt ab, das gibt es nach § 5 Abs. 1 GmbHG nicht. Auf Konto 2000 gehört das ganze Stammkapital laut Vertrag, auch wenn erst ein Teil eingezahlt ist. Nicht voll eingezahltes Stammkapital wird nicht unterstützt. Eine frühere UG darf ihre gesetzliche Rücklage als GmbH behalten, das brach vorher ab

**Korrekturen an Teilen, die noch nicht freigegeben sind**

- **Fehler in der Anlage V: 15-%-Grenze nach dem Kauf.** Betroffen sind nur Stände nach 0.1.0. Zwei Fälle zogen Reparaturen still sofort ab, obwohl sie nur über die Abschreibung zählen. Hast du in den ersten drei Jahren nach dem Kauf modernisiert oder repariert, rechne neu:
  - Arbeiten, die die Wohnung deutlich besser machen, fehlten in der Grenze. Beispiel: 20.000 € netto für Bad, Heizung und Fenster und 10.000 € für den Maler bei einem Gebäude für 160.000 € ergaben 5.976 € Verlust statt 5.686 € Überschuss. Jetzt bricht das Programm ab und nennt die betroffenen Arbeiten. `nachtraeglicheKosten` brauchen dafür `erweiterung` und, wenn nichts größer wurde, `leistung` und `netto`.
  - Früher verteilte Reparaturen unter `erhaltungFrueher` zählten nicht mit. Jetzt fragt das Programm nach `netto`. Stehen sie schon unter `weitereArbeiten`, nimm sie dort heraus.
  - Begann der Besitz an einem 29. Februar, endeten die drei Jahre einen Tag zu spät, am 1. März statt am 28. Februar.
- **Sicherheit im MCP-Server:** Der ganze Benutzerordner ließ sich auf Mac und Windows freigeben, wenn er beim Start anders geschrieben war, z. B. `/users/ich` statt `/Users/ich`. Jetzt vergleicht der Server die Ordner selbst und nicht ihre Namen. Betroffen sind nur Stände nach 0.1.0. Ergebnisse ändern sich nicht
- **Einkommensteuer: Fehler behoben** (2025 und 2026). Betroffen sind nur Stände vor der nächsten Freigabe, in 0.1.0 gibt es diesen Teil nicht. Hast du mit `est` schon gerechnet, rechne neu:
  - **Krankenversicherung mit Krankengeld:** Die 4 %, die nicht zum Basisschutz gehören, fielen ganz weg. Jetzt zählen sie bis zum Höchstbetrag von 1.900 € oder 2.800 € mit. Bei kleinen Beiträgen war die Steuer zu hoch, im Beispiel mit 18.000 € Lohn 512 € statt 501 €
  - **Frist:** Das Programm nannte vier Jahre Zeit, auch wenn die Eingaben eine Pflicht zeigten. Bei Lohnersatz über 410 €, Steuerklasse 6, Lohn von beiden mit Steuerklasse 5, hohen erstatteten Beiträgen zur Krankenversicherung oder Kapitalerträgen ohne deutschen Steuerabzug nennt es jetzt nur die frühere Frist und den Grund
  - **Kirche und Kapitalerträge:** Zeigt die Einkommensteuerdatei oder der Lohn Kirchensteuer, bricht das Programm jetzt ab, weil ein anderer Steuersatz gilt
  - **Widersprüche zwischen den Dateien:** Homeoffice in Lohn und Betrieb derselben Person und eine Behinderung, die in der Datei zur Anlage N fehlt, brechen jetzt ab
- **E-Bilanz:** Zinsen an Gesellschafter, Zinsen und Zuschläge zu Steuern und Anzahlungen auf Software stehen jetzt in ihren eigenen Feldern. Für Zinsen an Gesellschafter braucht ein Darlehen `zinsen` und `ueber25Prozent`, sonst fragt `--ebilanz` nach. Anzahlungen auf Software haben das neue Konto 1015. Stehen sie im Vorjahr auf 1030, trag sie in `salden` auf 1015 um
- **`gmbh`** weist darauf hin, wenn Lizenzen unter den Fremdleistungen die Gewerbesteuer erhöhen könnten
- **`--saldenliste`** zeigt bei `holding` und `gmbh` jetzt auch die Hinweise, getrennt von der Liste

**Neu**

- **Schenkung- und Erbschaftsteuer** (2025 bis 2027): `schenkung <datei>` rechnet die Steuer mit Freibetrag, Härteausgleich und früheren Schenkungen aus zehn Jahren, nennt die Frist für die Anzeige und schreibt mit `--schreiben` den Brief an das Finanzamt. Format: [Schenkungsdatei](https://github.com/hecker/steuern/blob/main/docs/schenkungsdatei.md). Geprüft mit den Beispielen aus dem Erbschaftsteuer-Handbuch, noch keine Steuerberatung hat es gegengelesen. Immobilien, Betriebe, GmbH-Anteile und Nießbrauch brechen ab. Bisherige Ergebnisse ändern sich nicht
- **Anlage KAP für Zinsen, Dividenden und Aktien** (2025 und 2026): `anlage-kap <datei>` rechnet deutsche Steuerbescheinigungen und ausländische Depots zusammen, mit ältesten Käufen zuerst, getrennten Aktienverlusten, Sparer-Pauschbetrag, ausländischer Steuer, 25 % Steuer und Solidaritätszuschlag. Die Datei dafür beschreibt [docs/anlage-kap-datei.md](https://github.com/hecker/steuern/blob/main/docs/anlage-kap-datei.md). Kirchensteuer und Fonds oder ETFs in ausländischen Depots brechen ab. Formularzeilen gibt es nur für 2025, gelesen in einem Nachdruck des Vordrucks. Noch keine Steuerberatung hat diesen Teil gegengelesen. Bisherige Ergebnisse ändern sich nicht
- **Anlage N für Angestellte** (2025 und 2026): `anlage-n <datei>` rechnet Entfernungspauschale, Homeoffice, Arbeitsmittel, Telefon, Fortbildung und Dienstreisen und vergleicht sie mit dem Arbeitnehmer-Pauschbetrag. Die Datei dafür beschreibt [docs/anlage-n-datei.md](https://github.com/hecker/steuern/blob/main/docs/anlage-n-datei.md). Die Einkommensteuer selbst rechnet `est`. Formularzeilen gibt es nur für 2025, gelesen in einem Nachdruck des Vordrucks. Noch keine Steuerberatung hat diesen Teil gegengelesen. Bisherige Ergebnisse ändern sich nicht
- **Steuerbescheid vergleichen** (Bescheide aus 2025, 2026 und 2027): `bescheid <datei>` stellt erklärte und festgesetzte Werte gegenüber, nennt Nachzahlung mit Zahlungstag oder Erstattung und rechnet das Ende der Einspruchsfrist mit Rechenweg, auch für Bescheide im Postfach von „Mein ELSTER“. Ist unklar, wie der Bescheid kam, bricht es ab und fragt nach. Ob sich ein Einspruch lohnt, sagt es nicht. Format: [Bescheiddatei](https://github.com/hecker/steuern/blob/main/docs/bescheiddatei.md). Bisherige Ergebnisse ändern sich nicht
- **Einkommensteuer für Alleinstehende, Paare und Familien** (2025 und 2026): `est <einkommensteuerdatei> --anlage <datei>` rechnet Betrieb, Lohn, Vermietung, Kapitalerträge und Krypto aus ihren eigenen Dateien zusammen. Dazu kommen Splittingtarif, Kindergeld oder Freibetrag, Betreuung und Schulgeld, Entlastung für Alleinerziehende, Vorsorge, Spenden, Krankheitskosten, Pauschbeträge bei Behinderung und Pflege, Elterngeld, Gewerbesteuer, Hilfe im Haushalt und Soli. Lohnsteuer und Vorauszahlungen werden angerechnet. Rente, Ausland, Abfindungen, Verluste aus anderen Jahren und weitere Fälle brechen ab, Kirchensteuer wird nicht festgesetzt. Tarif und Soli sind mit dem Rechner des Bundesfinanzministeriums verglichen. Zeilen gibt es nur für 2025. Noch keine Steuerberatung hat diesen Teil gegengelesen. Format: [Einkommensteuerdatei](https://github.com/hecker/steuern/blob/main/docs/einkommensteuerdatei.md). Bisherige Ergebnisse ändern sich nicht
- **Krypto im Privatvermögen** (2025 und 2026): `krypto <datei> --jahr 2026` rechnet Gewinne aus Verkauf, Tausch und Bezahlen mit Kryptowerten, je Wallet und mit Haltefrist, dazu Staking, Lending und beide Freigrenzen. Grundlage ist das BMF-Schreiben vom 06.03.2025. Format: [Kryptodatei](https://github.com/hecker/steuern/blob/main/docs/kryptodatei.md). Noch keine Steuerberatung hat diesen Teil gegengelesen. Für 2027 bricht das Programm ab, weil eine Gesetzesänderung geplant, aber nicht beschlossen ist. Zeilen der Anlage SO sind offen. Bisherige Ergebnisse ändern sich nicht
- **Aktien privat oder in der Holding** (ab 2027): `aktienvergleich <datei>` rechnet kleine Aktienpakete über bis zu 40 Jahre auf beiden Wegen, mit deinen Annahmen zu Kurs, Dividende und Kosten und mit der sinkenden Körperschaftsteuer. Es ist eine Rechnung mit Annahmen, keine Empfehlung. Format: [Datei für den Aktienvergleich](https://github.com/hecker/steuern/blob/main/docs/aktienvergleichsdatei.md). Noch keine Steuerberatung hat diesen Teil gegengelesen. Bisherige Ergebnisse ändern sich nicht
- **Altersvorsorgedepot** (ab 2027): `altersvorsorgedepot <datei>` rechnet Grundzulage, Kinderzulage, Bonus unter 25 und den zusätzlichen Steuervorteil je Jahr und vergleicht die Auszahlung nach Steuern mit einem normalen Depot, mit deinen Annahmen. Es ist keine Empfehlung und kein Versprechen. Format: [Datei für das Altersvorsorgedepot](https://github.com/hecker/steuern/blob/main/docs/altersvorsorgedatei.md). Noch keine Steuerberatung hat diesen Teil gegengelesen. Bisherige Ergebnisse ändern sich nicht
- **Anlage V für eine vermietete Wohnung oder ein Haus** (2025 und 2026): `anlage-v <datei>` rechnet den Überschuss aus Miete, Abschreibung, Zinsen, Reparaturen, Fahrten und übrigen Kosten, auch bei teilweiser oder verbilligter Vermietung. Die [Vermietungsdatei](https://github.com/hecker/steuern/blob/main/docs/vermietungsdatei.md) ist ein neues Format. Für 2026 sind die Formularzeilen offen. Ferienwohnungen, gemeinsames Eigentum, geerbte und vorher selbst bewohnte Wohnungen und weitere Fälle brechen ab. Noch keine Steuerberatung hat diesen Teil gegengelesen. Bisherige Ergebnisse ändern sich nicht
- **Für KI-Programme ohne Terminal:** `pnpm mcp <ordner>` verbindet sie über das Model Context Protocol mit dem Rechenprogramm. Der Server liest nur in diesem Ordner, ändert nichts und sendet nichts ab. Mit einem solchen Programm durchgespielt ist er noch nicht. [Anleitung](https://github.com/hecker/steuern/blob/main/docs/mcp.md). Ergebnisse ändern sich nicht
- **Vorbereitet, noch nicht veröffentlicht: Installation über npm.** `pnpm npm-paket <ordner>` baut ein Paket mit Programm, App, MCP-Server, Beispielen und Skills. Auch dort nennt jede Ausgabe Version und Commit. Ergebnisse ändern sich nicht
- **Jahresabschluss für GmbH und UG mit laufendem Geschäft** (2025 bis 2027): `gmbh <buchungsdatei> --angaben <abschlussdatei>` rechnet Bilanz, Gewinn- und Verlustrechnung, Körperschaft- und Gewerbesteuer, auch mit Angestellten, Waren, Darlehen und Rückstellungen. Die neue [Abschlussdatei](https://github.com/hecker/steuern/blob/main/docs/abschlussdatei.md) ergänzt die Buchungsdatei. Noch keine Steuerberatung hat diesen Teil gegengelesen. Gründungsjahr, Ausschüttungen, Fahrzeuge und weitere Fälle brechen ab. Bisherige Ergebnisse ändern sich nicht
- **Zusammenfassende Meldung als CSV-Datei** (2025 bis 2027): `zm <datei> --zeitraum 2026-Q4 --csv` schreibt die Zeilen für die Importfunktion in „Mein ELSTER“. Der Aufbau folgt der ELSTER-Hilfe, ausprobiert ist der Import noch nicht. Hat eine Summe Cent, bricht `--csv` ab, weil die Rundung amtlich offen ist. Bisherige Ergebnisse ändern sich nicht
- **Voranmeldung als XML-Datei** (2025 und 2026): `ustva <datei> --zeitraum 2026-Q4 --xml` schreibt eine Datei, die „Mein ELSTER“ in das Formular übernimmt. Geprüft ist sie gegen das amtliche Schema, mit „Mein ELSTER“ noch nicht ausprobiert. Die Buchungsdatei hat dafür das freiwillige Feld `steuernummer`. Für 2027 fehlt das amtliche Schema, dort bricht `--xml` ab. Bisherige Ergebnisse ändern sich nicht.
- **Jahresabschluss einer kleinen Holding auch für 2027.** Die Werte sind der Stand vom 01.01.2027 und im Januar 2028 erneut zu prüfen. Die App zeigt jetzt auch die Frist für die Steuererklärungen 2027. Die EÜR für 2027 fehlt weiter, den Vordruck gibt es noch nicht
- **E-Bilanz-Datei für Holding, GmbH und UG** (2025 bis 2027): `--ebilanz` bei `holding` und `gmbh` schreibt Bilanz, Gewinn- und Verlustrechnung, alle Konten, Anlagenspiegel und Betriebsvermögensvergleich als XBRL-Datei. Sie ist ein Entwurf: ERiC, das Prüfprogramm der Finanzverwaltung, hat sie noch nicht geprüft. Dafür gibt es in der Holdingdatei und der Abschlussdatei den neuen Abschnitt `ebilanz`, er ist freiwillig. Bisherige Ergebnisse ändern sich nicht.

## 0.1.0 (01.01.2027)

> **Fehlerhaft, bitte nicht verwenden:** Das gilt nur für Version 0.1.0, nicht für den aktuellen Stand von „main“. Betroffen ist der Jahresabschluss einer Holding mit dem Befehl „holding“, wenn das Finanzamt Zinsen oder Zuschläge zu Körperschaftsteuer, Soli oder Gewerbesteuer verlangt hat: Als normale Kosten eingetragen minderten sie die Steuer, obwohl sie das nicht dürfen, und die berechnete Steuer war zu niedrig. Bei einer UG ab 25.000 € Stammkapital kam außerdem zu Unrecht ein Teil des Gewinns in die gesetzliche Rücklage. Trifft eines davon auf dich zu, nimm den aktuellen Stand von „main“ oder die nächste Version. In beiden ist das behoben. Unter den Ausgaben von „main“ steht bis zur nächsten Freigabe „Version 0.2.0“ und „nicht freigegeben“. Trag bei Zinsen und Zuschlägen das Feld „nebenleistung“ ein und rechne neu. Ist die Steuererklärung mit zu niedriger Steuer schon beim Finanzamt, melde und berichtige das sofort (§ 153 AO).

Die erste Freigabe. Hast du das Programm schon vorher benutzt, lies zuerst „Falsche Ergebnisse vor dieser Freigabe“.

**Was das Programm kann**

- **Umsatzsteuer-Voranmeldung** für 2025, 2026 und 2027: `pnpm steuern ustva` rechnet die Kennzahlen. `fristen` sagt, ob je Monat oder je Quartal zu melden ist, und nennt alle Abgabetage. `sondervorauszahlung` rechnet den Betrag für die Dauerfristverlängerung 2027.
- **Einnahmenüberschussrechnung (EÜR)** für 2025 und 2026: `euer` rechnet den Gewinn mit Abschreibungen und Anlageverzeichnis.
- **Umsatzsteuer-Jahreserklärung** für 2026 und 2027: `ust-jahr` vergleicht sie mit den gemeldeten Voranmeldungen und erklärt den Rest.
- **Zusammenfassende Meldung** für 2025 bis 2027: `zm` stellt Umsätze mit Firmen in anderen EU-Ländern zusammen, nennt die Frist und vergleicht mit der Voranmeldung.
- **Jahresabschluss einer kleinen Holding** für 2025 und 2026: `holding` rechnet Bilanz, Gewinn und Verlust, Körperschaft- und Gewerbesteuer.
- **Anteilstausch** für 2026 und 2027: `anteilstausch` überwacht Sperrfrist und jährlichen Nachweis, wenn GmbH-Anteile zum Buchwert in die eigene Holding gingen, prüft geplante Schritte und schreibt den Brief vor.
- **Geräte im Betrieb:** Auch privat genutzte Geräte und Verträge gehen mit `gemischteNutzung`, Verkauf, Entnahme, Verschrottung und Verlust mit `abgang`.
- **E-Rechnungen** (XRechnung, ZUGFeRD): `rechnung` rechnet erhaltene Rechnungen nach, nennt fehlende Pflichtangaben und schlägt Buchungen vor. Steuerfall und Kategorie bestätigst du. [Anleitung](https://github.com/hecker/steuern/blob/main/docs/e-rechnung.md)
- **Kontoabgleich** (CAMT.053, CSV): `konto` zeigt, welche Buchungen fehlen, doppelt sind oder abweichen. [Anleitung](https://github.com/hecker/steuern/blob/main/docs/kontoabgleich.md)
- **App im Browser:** `pnpm app` zeigt Fristen, Beträge, Buchungen und Belege und eine Seite zum Übertragen in „Mein ELSTER“. Sie ändert keine Datei.

**Noch nicht geprüft**

- Die Teile für Holding und Anteilstausch hat noch keine Steuerberatung gegengelesen.
- Bei der Holding sind die meisten Formularzeilen noch „offen“, und die Saldenliste ist noch nicht mit einem E-Bilanz-Programm ausprobiert.

**Falsche Ergebnisse vor dieser Freigabe**

Vorher gab es keine festen Versionen. Verglichen ist mit dem ersten öffentlichen Stand vom 31.12.2026. Trifft einer dieser Fälle auf dich zu, rechne neu:

- **Nachlass oder Gutschrift in der Voranmeldung:** Lagen die Änderung und ihr Beleg in verschiedenen Zeiträumen, stand der Betrag im falschen. Beide Voranmeldungen waren dann falsch. Jetzt zählt der Tag der Änderung, bei schon bezahlter Rechnung der Tag der Rückzahlung. Betroffen waren die Kennzahlen 66, 41, 89, 93 und 61, bei § 13b mit Anbietern außerhalb der EU auch 84, 85 und 67 ([#27](https://github.com/hecker/steuern/issues/27)).
- **Ausgaben rund um einen Wechsel zwischen Kleinunternehmer und normaler Besteuerung:** Das Programm nahm immer den heutigen Stand. Kam die Leistung noch als Kleinunternehmer und die Rechnung erst danach, zog es zu viel Vorsteuer ab, bei 1.000 € netto 190 €. Auch die Kosten in der EÜR waren falsch. Jetzt zählt der Stand am Tag der Leistung, bei Vorauszahlung am Tag der Zahlung. Das gilt auch für § 13b-Steuer, für Gutschriften und bei zwei Wechseln. Wo die Regeln nicht eindeutig sind, bricht das Programm ab oder weist darauf hin.
- **Geld vor und Leistung nach einem solchen Wechsel:** Die Umsatzsteuer fehlte ohne Meldung. In der Gegenrichtung fehlte der Hinweis, dass gezahlte Steuer zurückzuholen ist. Jetzt bricht die Voranmeldung für den Zeitraum der Leistung ab und nennt den Grund.
- **Anlagegüter, die du vor einem solchen Wechsel gekauft hast:** Kosten, Abschreibung und Vorsteuer waren falsch. Trag dafür `kaufAlsKleinunternehmer` ein. Ohne die Angabe rechnet das Programm weiter mit dem heutigen Stand und sagt das.
- **Voranmeldung vor dem Beginn der Tätigkeit:** Das Programm verlangte eine Nullmeldung, die nicht nötig ist. Gibt es Buchungen aus dieser Zeit, bricht es jetzt ab.

In den Beispielen für 2025 und 2026 sind alle übrigen Beträge gleich geblieben.

**Neue Pflichtangaben in vorhandenen Dateien**

Fehlt eine Angabe, sagt das Programm, welche. Die Felder stehen in der Anleitung zur [Buchungsdatei](https://github.com/hecker/steuern/blob/main/docs/buchungsdatei.md) und zur [Holdingdatei](https://github.com/hecker/steuern/blob/main/docs/holdingdatei.md).

- `umsatzsteuerSeit` bei der Firma, wenn Rechnung oder Geld in einem anderen Jahr liegen als die Leistung oder ein Lieferant etwas gutschreibt. Hast du nie gewechselt, trag einmal `"umsatzsteuerSeit": "immer"` ein. Reicht das nicht, fragt das Programm bei der Buchung nach `kaufAlsKleinunternehmer` oder `zahlungAlsKleinunternehmer`.
- `rechnungBezahlt` bei Nachlässen und Gutschriften, wenn es für den Zeitraum darauf ankommt.
- Holding: `wahlrechte`, wenn eine Rechnung bis 800 € in das nächste Jahr reicht. Mit `verteilen` bleibt das Ergebnis wie vorher. Hat Konto 1600 aus dem Vorjahr einen Saldo, ist auch `abgrenzungNurHandelsbilanz` nötig.

**Für eigene Skripte**

- Die Befehle laufen jetzt mit `pnpm` statt `npm`.
- `--json` nennt unter `programm` Version und Commit. Ist keine Voranmeldung abzugeben, ist `frist` jetzt `null` und `nullmeldung` `false`.
