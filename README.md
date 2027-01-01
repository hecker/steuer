# steuern: Umsatzsteuer-Voranmeldung und EÜR mit KI-Agent selber machen

**steuern** ist ein Werkzeug für Selbstständige und kleine Firmen in Deutschland. Dein KI-Agent liest deine Belege, fragt nach und führt dich durch „Mein ELSTER“, gerechnet wird in festem, getestetem Code. Heute geht das für die Umsatzsteuer-Voranmeldung, die Umsatzsteuer-Jahreserklärung, die Einnahmenüberschussrechnung (EÜR) und den Jahresabschluss einer kleinen Holding. Welche Jahre gehen und was noch dazugehört, steht in der [Tabelle](#was-geht-heute). Andere Bilanzen und die Einkommensteuer gehen nicht, und abgeben musst du immer selbst.

Ein Werkzeug zum Selbermachen, keine Steuerberatung. Website: <https://steuern.dev>

[Installation](#installation) · [Beispiel](#schnellstart-mit-der-beispielfirma) · [Was geht nicht?](#was-geht-nicht) · [Fehler melden](https://github.com/hecker/steuern/issues/new/choose)

![Übersicht der App mit einem erfundenen Fotostudio: Die Umsatzsteuer für das 3. Quartal 2026 ist bis 12.10.2026 fällig, 476,92 € sind zu zahlen.](docs/bilder/app-beispiel.png)

**In English:** *steuern* helps freelancers and small businesses in Germany prepare their own German tax filings: the advance VAT return (Umsatzsteuer-Voranmeldung) for 2025 to 2027, the annual VAT return for 2026 and 2027, and the cash-based profit statement (EÜR) and the annual accounts of a small holding company (GmbH or UG) for 2025 and 2026. It combines agent skills in the open [Agent Skills](https://agentskills.io) format with a tested TypeScript calculation engine, so the AI agent never does the maths. It does not submit anything to the tax office. Everything is in German because this is about German tax law: the statutes, the forms and ELSTER are in German, and a translation would add inaccuracy. Issues in English are welcome too.

## Was geht heute?

<!-- umfang:anfang, erzeugt mit "pnpm wissen" aus packages/rechenkern/src/umfang.ts -->

|  | Für wen | Jahre |
| --- | --- | --- |
| **Umsatzsteuer-Voranmeldung** | Einzelunternehmen, Freiberufler, UG, GmbH, Kleinunternehmer | 2025, 2026, 2027 |
| **Abgabefristen der Voranmeldung, je Monat oder je Quartal** | Einzelunternehmen, Freiberufler, UG, GmbH, Kleinunternehmer | 2025, 2026, 2027 |
| **Sondervorauszahlung für die Dauerfristverlängerung** | Firmen, die je Monat melden | 2027 |
| **Zusammenfassende Meldung für Umsätze in andere EU-Länder** | Einzelunternehmen, Freiberufler, UG, GmbH | 2025, 2026, 2027 |
| **Umsatzsteuer-Jahreserklärung mit Abgleich der Voranmeldungen** | Einzelunternehmen, Freiberufler, UG, GmbH, Kleinunternehmer | 2026, 2027 |
| **EÜR (Gewinn für das Finanzamt)** | Einzelunternehmen und Freiberufler | 2025, 2026 |
| **Jahresabschluss kleine Holding mit Körperschaft- und Gewerbesteuer** | GmbH und UG mit Beteiligungen, einem Gesellschafter, ohne Angestellte und Umsätze | 2025, 2026 |
| **E-Rechnungen lesen und prüfen (XRechnung, ZUGFeRD)** | Alle, die Rechnungen von anderen Firmen bekommen | 2025, 2026, 2027 |
| **Kontoauszug mit den Buchungen abgleichen** | alle mit einer Buchungsdatei und Auszügen als CAMT.053 oder CSV | 2025, 2026, 2027 |
| **Anteilstausch: GmbH-Anteile zum Buchwert in die eigene Holding, mit Sperrfrist und jährlichem Nachweis** | Gründer, die ihre GmbH- oder UG-Anteile privat halten oder hielten, mit Holding in Deutschland | 2026, 2027 |

## Was geht nicht?

**Trifft einer dieser Fälle auf dich zu, stimmt das Ergebnis nicht.** Das Programm erkennt sie nicht immer selbst.

**Umsatzsteuer-Voranmeldung**

- Einfuhrumsatzsteuer für Waren von außerhalb der EU
- Verkauf an Privatkunden im EU-Ausland (OSS), Dreiecksgeschäfte, neue Fahrzeuge aus dem EU-Ausland
- Umsätze zu 0 % (z. B. Photovoltaik), Differenzbesteuerung, Reiseleistungen, Durchschnittssätze für Landwirte
- Private Nutzung betrieblicher Fahrzeuge (1-%-Regelung, Fahrtenbuch)
- Entnahme von Waren oder Leistungen für private Zwecke (Geräte und andere Anlagegüter gehen)
- Verkauf unter Wert an Angehörige oder Gesellschafter (Mindestbemessungsgrundlage, § 10 Abs. 5 UStG)
- Entnahme von Software, aus deren Kauf Vorsteuer abziehbar war
- Gemischt genutzte Leistungen mit § 13b-Steuer, z. B. Software aus dem Ausland, die auch privat genutzt wird
- Berichtigung der Vorsteuer in späteren Jahren, nach einem Wechsel der Besteuerung oder beim Verkauf (§ 15a UStG), selbst zu Unrecht ausgewiesene Steuer (§ 14c UStG)
- Wechsel der Besteuerung während des Jahres (Ist, Soll, Kleinunternehmer), Umsätze vor dem Wechsel zum Kleinunternehmer mit Zahlung danach, Käufe vor diesem Wechsel mit Rechnung oder Gutschrift danach, Zahlung vor und Leistung nach einem Wechsel zwischen Kleinunternehmer und normaler Besteuerung, Organschaft
- Kleinunternehmer mit Waren aus dem EU-Ausland oder mit Anlagegütern, für die § 13b-Steuer anfällt

**Abgabefristen der Voranmeldung, je Monat oder je Quartal**

- Vorratsgesellschaft, gekaufter Firmenmantel, Umwandlung, Organschaft (steht es unter „sonderfall“, bricht das Programm ab)
- Land- und Forstwirte mit Durchschnittssätzen (§ 24 UStG)
- Wechsel vom Kleinunternehmer oder von § 24 UStG zur normalen Besteuerung
- Meldungen, die das Finanzamt abweichend verlangt oder erlässt
- Feiertage, die nur in einzelnen Bundesländern gelten (sie stehen in den Hinweisen)

**Sondervorauszahlung für die Dauerfristverlängerung**

- Vorratsgesellschaft, gekaufter Firmenmantel, Umwandlung, Organschaft (steht es unter „sonderfall“, bricht das Programm ab)
- Kleinunternehmer, die wegen § 13b UStG jeden Monat melden (das Programm bricht ab)
- Niedrigere Festsetzung auf Antrag, z. B. wegen außergewöhnlicher Umsätze im Vorjahr
- Ende der Tätigkeit während des Jahres

**Zusammenfassende Meldung für Umsätze in andere EU-Länder**

- Dreiecksgeschäfte mit Waren zwischen drei EU-Ländern. Sie zählen auch für die Grenze zur monatlichen Meldung mit.
- Eigene Waren in ein anderes EU-Land bringen, z. B. in ein Lager dort, auch Konsignationslager
- Verkauf neuer Fahrzeuge in andere EU-Länder
- Dienstleistungen, die im Land des Kunden steuerfrei sind. Sie gehören nicht in die Meldung.
- Dauerleistungen über mehr als ein Jahr ohne Teilabrechnung: Sie zählen spätestens am Jahresende
- Meldung einmal im Jahr für Firmen, die von Voranmeldungen befreit sind (§ 18a Abs. 9 UStG)
- Berichtigung einer schon abgegebenen Meldung, eigene Meldung einer Organgesellschaft

**Umsatzsteuer-Jahreserklärung mit Abgleich der Voranmeldungen**

- Umsätze vor dem Wechsel zum Kleinunternehmer mit Zahlung danach, Käufe vor diesem Wechsel mit Rechnung oder Gutschrift danach, Zahlung vor und Leistung nach einem Wechsel zwischen Kleinunternehmer und normaler Besteuerung
- Berichtigung der Vorsteuer (§ 15a UStG) für Ware, Material oder Leistungen, die vor einem solchen Wechsel gekauft oder angezahlt und erst danach geliefert, verkauft oder verbraucht wurden
- Organschaft, Anlage UN für Unternehmen mit Sitz im Ausland
- Ist-Versteuerung nur für einen Teil des Unternehmens
- Kleinunternehmer mit Waren aus dem EU-Ausland oder mit Anlagegütern, für die § 13b-Steuer anfällt
- Gemischt genutzte Leistungen mit § 13b-Steuer, z. B. Software aus dem Ausland, die auch privat genutzt wird
- Gebäude, für die Vorsteuer abgezogen wurde und die in diesem Jahr erstmals genutzt werden (Zeile 95, Kennzahl 370)
- Verlängerte Abgabefrist mit Steuerberatung und Fristverlängerungen auf Antrag

<details><summary>Danach fragt das Programm und bricht dann ab</summary>

- Hast du beim Zoll Umsatzsteuer für Waren aus Ländern außerhalb der EU bezahlt (Einfuhrumsatzsteuer) und willst du sie als Vorsteuer zurückholen?
- Trifft einer von zwei Fällen zu? Erstens: Nutzt du etwas, das du in den letzten fünf Jahren gekauft hast (Gebäude: zehn Jahre), jetzt für andere Umsätze als damals? Beispiel: Mit der Kamera hast du erst Fotos mit Umsatzsteuer verkauft, jetzt gibst du damit steuerfreien Unterricht (§ 15a UStG). Verkäufe und Entnahmen mit „abgang“ zählen hier nicht, die prüft das Programm selbst. Zweitens: Hast du in diesem Jahr Ware, Material oder Leistungen bekommen, verkauft oder verbraucht, die du gekauft oder angezahlt hast, als du anders besteuert wurdest als jetzt, also als Kleinunternehmer statt normal oder umgekehrt? Dann kann Vorsteuer zurückzuzahlen oder nachträglich abziehbar sein (§ 15a UStG). An-, Teil- und Restzahlungen für dieselbe Lieferung zählen zusammen. Geräte und andere Anlagegüter mit „art“: „anlage“ zählen hier nicht, die prüft das Programm selbst
- Hast du Waren oder Leistungen deiner Firma privat verbraucht, verschenkt oder beim Aufhören behalten, oder ein Firmenfahrzeug privat gefahren? Antworte mit Nein, wenn es nur um diese Fälle geht: Geräte und Verträge, bei denen „gemischteNutzung“ eingetragen ist. Geräte und andere Anlagegüter, bei denen „abgang“ eingetragen ist. Kleine Geschenke für Kunden, Warenmuster und alles, wofür du beim Kauf keine Vorsteuer abziehen durftest
- Hat sich in diesem Jahr geändert, wie du Umsatzsteuer zahlst? Das sind zwei Fälle: Du bist Kleinunternehmer geworden oder bist es nicht mehr. Oder du zahlst die Steuer jetzt erst, wenn der Kunde bezahlt hat (Ist), und vorher schon mit der Leistung (Soll), oder umgekehrt. War der Wechsel genau am 1. Januar, antworte nur mit Ja, wenn du freiwillig kein Kleinunternehmer mehr bist oder am 1. Januar noch Rechnungen oder Anzahlungen von vorher offen waren
- Hast du einen ganzen Betrieb oder einen selbständigen Teil davon gekauft, verkauft, geschenkt bekommen oder abgegeben?
- Stand auf einer deiner eigenen Rechnungen zu viel Umsatzsteuer, oder Umsatzsteuer, obwohl keine hingehört (§ 14c UStG)?
- Trifft mindestens eins davon zu? Du hast an Privatleute in anderen EU-Ländern verkauft und die Umsatzsteuer dort bezahlt, z. B. über das OSS-Verfahren. Du hast Solaranlagen mit 0 % Umsatzsteuer verkauft. Du handelst mit Gebrauchtem und versteuerst nur den Gewinn (Differenzbesteuerung). Du verkaufst eigene Reisen. Du hast einen Hof mit Pauschalsteuer (§ 24 UStG). Du hast ein neues Fahrzeug aus einem anderen EU-Land gekauft oder dorthin verkauft. Ware ging über drei Firmen in drei EU-Ländern direkt an die letzte (Dreiecksgeschäft). Du hast Waren in einem Umsatzsteuerlager. Du berechnest freiwillig Umsatzsteuer auf etwas, das sonst steuerfrei ist, z. B. Vermietung (§ 9 UStG). Deine Firma sitzt im Ausland. Du hast ein Grundstück gekauft und musst die Umsatzsteuer dafür selbst an das Finanzamt zahlen

</details>

**EÜR (Gewinn für das Finanzamt)**

- Betriebliche Fahrzeuge, auch Fahrräder: Kauf, Leasing, laufende Kosten, private Nutzung (1-%-Regelung, Fahrtenbuch)
- Entnahme von Waren oder Leistungen für private Zwecke (Geräte und andere Anlagegüter gehen)
- Gemischt genutzte Leistungen mit § 13b-Steuer, z. B. Software aus dem Ausland, die auch privat genutzt wird
- Häusliches Arbeitszimmer (tatsächliche Kosten oder Jahrespauschale)
- Verpflegungspauschalen, doppelte Haushaltsführung, Wege zur ersten Betriebsstätte
- Verkauf von Anlagegütern gegen Raten oder im Tausch, nachträglicher Preisnachlass, Rücklage nach Schaden oder Diebstahl (R 6.6 EStR), Verkauf unter Wert an Angehörige
- Entnahme von Software, aus deren Kauf Vorsteuer abziehbar war
- Berichtigung der Vorsteuer beim Verkauf oder nach einem Wechsel zwischen Kleinunternehmer und normaler Besteuerung (§ 15a UStG)
- Privates Gut in den Betrieb einlegen, Nutzungsdauer nachträglich ändern, außergewöhnliche Abnutzung
- Sammelposten, degressive AfA, Sonderabschreibung und Investitionsabzugsbetrag (§ 7g EStG)
- Gebäude, Grundstücke und andere nicht abnutzbare Güter
- Betriebsausgabenpauschalen, steuerfreie Nebentätigkeiten (Übungsleiter, Ehrenamt)
- Übrige Schuldzinsen über 2.050 € (Anlage SZ)
- Mieten und Lizenzen, die für mehr als fünf Jahre im Voraus gezahlt werden
- Personengesellschaften, abweichendes Wirtschaftsjahr, Wechsel der Gewinnermittlung, Betriebsaufgabe

**Jahresabschluss kleine Holding mit Körperschaft- und Gewerbesteuer**

- Beschlossene, aber noch nicht ausgezahlte Dividenden und Ausschüttungen
- Dividenden an mehrere Gesellschafter, Kirchensteuer, Vorabausschüttungen
- Zinseszins, Rangrücktritt, Verzicht auf Darlehen oder Zinsen
- Anteilskäufe mit später fälligem Kaufpreis
- Hinzurechnung von Mieten, Leasing und Lizenzen bei der Gewerbesteuer
- Zinsschranke bei sehr hohen Zinsen, Verlustrücktrag
- Zuschreibungen, Sachanlagen, Bestände in Fremdwährung
- Umsatzsteuer aus der Holdingdatei: Jahreserklärung, Dauerfristverlängerung, anteiliger Vorsteuerabzug, Vorsteuer aus Abschluss- und Verkaufskosten

<details><summary>Danach fragt das Programm und bricht dann ab</summary>

- Die Gesellschaft kann Rechnungen nicht bezahlen, ist vielleicht überschuldet oder das ist in den nächsten 24 Monaten absehbar. Bitte sofort rechtlich beraten lassen: Für einen Insolvenzantrag laufen kurze Fristen.
- Organschaft oder Gewinnabführungsvertrag.
- Umwandlung, Verschmelzung, Spaltung oder Anteilstausch.
- Die Gesellschaft ist aufgelöst oder wird abgewickelt.
- In den letzten fünf Jahren sind mehr als 50 % der Anteile an der Holding übergegangen oder neu ausgegeben worden. Verlustvorträge können dann verloren sein.
- Die Holding hat mehr als einen Gesellschafter.
- Ausländische Beteiligung, ausländischer Gesellschafter oder Geschäftsleitung im Ausland.
- Waren aus dem Ausland, oder eine ausländische Rechnung für den Kauf oder Verkauf einer Beteiligung oder für den Jahresabschluss. Dafür kann Umsatzsteuer anfallen.
- Beteiligung an einer Personengesellschaft, z. B. GmbH & Co. KG oder GbR.
- Die Holding muss einen Konzernabschluss aufstellen.
- Die Holding hat Arbeitnehmer oder zahlt ein Geschäftsführergehalt.
- Die Holding verkauft Leistungen oder vermietet etwas.
- Betriebsstätten in mehreren Gemeinden. Die Gewerbesteuer wird dann aufgeteilt.
- Das Geschäftsjahr ist nicht das volle Kalenderjahr, z. B. im Jahr der Gründung.
- Immobilien, Kryptowerte, Fonds, Aktien an der Börse oder andere Anlagen neben Beteiligungen und Darlehen.
- Eine früher abgeschriebene Beteiligung ist wieder mehr wert.
- Ein Darlehen, Wandeldarlehen oder SAFE ist ausgefallen oder gefährdet. Ob der Verlust steuerlich zählt, muss im Einzelfall geklärt werden.
- Die Steuerbilanz weicht von der Handelsbilanz ab, z. B. bei Beteiligungen mit anderem steuerlichen Wert. Nicht gemeint ist die Abgrenzung kleiner Beträge, dafür gibt es „wahlrechte“.
- Geschäfte mit dem Gesellschafter, die ein Fremder so nicht gemacht hätte (verdeckte Gewinnausschüttung).

</details>

**E-Rechnungen lesen und prüfen (XRechnung, ZUGFeRD)**

- Rechnungen, die du selbst schreibst, auch Gutschriften, mit denen du als Kunde abrechnest
- Text und Bild einer PDF: Gelesen werden nur die eingebetteten Rechnungsdaten
- ZUGFeRD 1 und die Profile MINIMUM und BASIC WL
- Pflichtangaben für besondere Fälle: Dreiecksgeschäft (§ 14a Abs. 7 UStG), Hinweis auf die Aufbewahrung bei Arbeiten am Grundstück und vereinbarte Nachlässe (§ 14 Abs. 4 Satz 1 Nr. 9 und 7 UStG), Fahrausweise (§ 34 UStDV)
- Rechnungen in Fremdwährung, Anzahlungen mit Schlussrechnung, berichtigte Rechnungen: Das Programm liest sie, schlägt aber keine Buchung vor
- § 13b bei Rechnungen aus dem Inland, z. B. Bauleistungen an Bauunternehmer
- Einfuhrumsatzsteuer und Durchschnittssätze der Landwirtschaft
- Vollständige technische Prüfung nach XRechnung und ZUGFeRD, Echtheit und Unterschrift

**Kontoauszug mit den Buchungen abgleichen**

- Holdingdatei: Der Abgleich geht nur mit der Buchungsdatei
- Andere Formate als CAMT.053 (Version 02 und 08) und CSV, z. B. MT940, PDF, Excel und ZIP. ZIP vorher entpacken
- Konten und Umsätze in anderer Währung als Euro
- Vorgemerkte Umsätze, sie zählen nicht
- Einzelbeträge in Sammelumsätzen und Entgelte, die CAMT.053 extra nennt. Verglichen wird der ganze Umsatz
- Mehrere CSV-Dateien mit verschiedenem Aufbau in einem Lauf
- Ob eine Buchung steuerlich richtig ist. Verglichen werden nur Betrag, Tag und Nummern im Text

**Anteilstausch: GmbH-Anteile zum Buchwert in die eigene Holding, mit Sperrfrist und jährlichem Nachweis**

- Einbringung eines Betriebs, einer Einzelfirma oder aus einem Betriebsvermögen
- Gründer, Holding oder GmbH im Ausland
- Ansatz über dem Buchwert, den die Holding freiwillig gewählt hat
- Weiterrechnen, nachdem Anteile verschenkt, vererbt oder weiter eingebracht wurden
- Anteile mit Treuhand, Option oder Rückkaufrecht, bei denen unklar ist, wem sie wirtschaftlich gehören
- Verkaufte Bezugsrechte und Wert, der auf Anteile anderer übergegangen ist
- Bewertung der GmbH: Den Wert schätzt das Programm nie
- Deine persönliche Steuer, Zinsen, Kirchensteuer und die Steuer der Holding
- Verträge, Beschlüsse und die Arbeit von Notariat und Handelsregister

<details><summary>Danach fragt das Programm und bricht dann ab</summary>

- Die Anteile lagen vor der Einbringung in einem Betriebsvermögen, nicht im Privatvermögen.
- Eingebracht hat kein Mensch, sondern eine Gesellschaft, z. B. eine GbR oder eine andere GmbH.
- Gründer, Holding oder GmbH saß bei der Einbringung im Ausland, oder ein anderer Staat durfte den Gewinn aus den Anteilen besteuern.
- Die Holding hat die Anteile in ihrer Steuerbilanz freiwillig mit mehr als dem Buchwert angesetzt, nicht nur wegen einer zu hohen Gegenleistung.
- Für die Anteile lief schon vorher eine Sperrfrist, z. B. aus einer früheren Einbringung oder Umwandlung.
- Zusammen mit den Anteilen wurde ein Betrieb oder ein Teil davon eingebracht.
- Die Anteile sind an verschiedenen Tagen auf die Holding übergegangen. Dann braucht jeder Tag eine eigene Datei.

</details>

**Gar nicht enthalten**

- Einkommensteuererklärung, Lohnsteuer
- Bilanz, Körperschaft- und Gewerbesteuer für Firmen, die keine kleine Holding sind
- Personengesellschaften, z. B. GbR
- Versand an das Finanzamt, auch der Antrag auf Dauerfristverlängerung, E-Bilanz-Datei

<!-- umfang:ende -->

Bei Voranmeldung, Umsatzsteuer-Jahreserklärung und EÜR bekommst du jede Zahl mit Zeile und Kennzahl des amtlichen Formulars. Bei der Holding sind die meisten Zeilen noch nicht geprüft und stehen als „offen“ da. Erkennt das Programm einen Fall, den es nicht rechnen kann, bricht es mit einer Meldung ab.

## Welche Version habe ich?

Unter jeder Ausgabe stehen Version und Commit, auch in der App. „Freigegeben“ heißt: genau der Stand einer [Freigabe](https://github.com/hecker/steuern/releases), für den alle Tests bestanden sind. Das Testprotokoll liegt dort dabei. „Nicht freigegeben“ ist ein Stand dazwischen, „Dateien geändert“ heißt, dass etwas am Programm verändert wurde.

Was sich an Ergebnissen geändert hat und welche Versionen fehlerhaft sind, steht im [Änderungsprotokoll](CHANGELOG.md). Das Programm ruft nichts aus dem Netz ab und kann dich deshalb nicht selbst warnen: Schau vor jeder Abgabe dort nach.

## Installation

Du brauchst einen KI-Agenten, der auf deinem Rechner Dateien lesen und Befehle ausführen darf, zum Beispiel Claude Code, Grok oder Antigravity. Starte ihn und gib ihm diesen Prompt:

<!-- auftrag:anfang, erzeugt mit "pnpm wissen" aus web/src/lib/auftrag.txt -->

```text
Richte https://github.com/hecker/steuern auf meinem Rechner ein.
Hol das Repo in einen neuen Ordner „steuern“, lies darin AGENTS.md und halte dich daran.
Fehlt ein Programm, frag mich, bevor du es installierst.
Zeig mir zuerst das Beispiel mit erfundenen Zahlen.
Frag mich dann, was ich brauche. Sende nichts ab.
```

Mit fertigem Prompt öffnen: [Grok Build](https://cursor.com/link/prompt?text=Richte%20https%3A%2F%2Fgithub.com%2Fhecker%2Fsteuern%20auf%20meinem%20Rechner%20ein.%0AHol%20das%20Repo%20in%20einen%20neuen%20Ordner%20%E2%80%9Esteuern%E2%80%9C%2C%20lies%20darin%20AGENTS.md%20und%20halte%20dich%20daran.%0AFehlt%20ein%20Programm%2C%20frag%20mich%2C%20bevor%20du%20es%20installierst.%0AZeig%20mir%20zuerst%20das%20Beispiel%20mit%20erfundenen%20Zahlen.%0AFrag%20mich%20dann%2C%20was%20ich%20brauche.%20Sende%20nichts%20ab.) oder [VS Code](https://vscode.dev/redirect?url=vscode%3A%2F%2Fagents%2Fnew%3Fprompt%3DRichte%2520https%253A%252F%252Fgithub.com%252Fhecker%252Fsteuern%2520auf%2520meinem%2520Rechner%2520ein.%250AHol%2520das%2520Repo%2520in%2520einen%2520neuen%2520Ordner%2520%25E2%2580%259Esteuern%25E2%2580%259C%252C%2520lies%2520darin%2520AGENTS.md%2520und%2520halte%2520dich%2520daran.%250AFehlt%2520ein%2520Programm%252C%2520frag%2520mich%252C%2520bevor%2520du%2520es%2520installierst.%250AZeig%2520mir%2520zuerst%2520das%2520Beispiel%2520mit%2520erfundenen%2520Zahlen.%250AFrag%2520mich%2520dann%252C%2520was%2520ich%2520brauche.%2520Sende%2520nichts%2520ab.). Links für Claude Code, Claude Desktop, Codex, Antigravity stehen auf [steuern.dev](https://steuern.dev/#ausprobieren), GitHub lässt sie nicht zu. Abschicken musst du den Prompt immer selbst.

<!-- auftrag:ende -->

Er legt einen Ordner `steuern` an. Was der Agent liest, geht an seinen Anbieter, siehe [Datenschutz](#umsatzsteuer-voranmeldung-oder-eür-mit-eigenen-zahlen).

### Von Hand einrichten

Du brauchst [Node.js](https://nodejs.org) ab Version 22.18, [Git](https://git-scm.com) und [pnpm](https://pnpm.io/installation). pnpm richtet das Programm ein: Fehlt es, gib einmal `npx get-pnpm` im Terminal ein und öffne danach ein neues Fenster.

```sh
git clone https://github.com/hecker/steuern.git
cd steuern
pnpm install
pnpm steuern ustva beispiel/steuerordner/2026/buchungen-2026.json --zeitraum 2026-Q3
pnpm app --beispiel                       # dieselbe erfundene Firma im Browser, beenden mit Strg+C
```

Die Voranmeldung des erfundenen Fotostudios ergibt 476,92 €.

## Schnellstart mit der Beispielfirma

Alle Zahlen darin sind erfunden.

```sh
pnpm steuern pruefen beispiel/atelier-2025.json
pnpm steuern ustva beispiel/atelier-2025.json --zeitraum 2025-Q1
pnpm steuern fristen beispiel/monatlich-2027.json
pnpm steuern sondervorauszahlung beispiel/monatlich-2027.json
pnpm steuern zm beispiel/eu-kunden-2026.json --zeitraum 2026-Q1
pnpm steuern ust-jahr beispiel/jahreserklaerung-2026.json
pnpm steuern euer beispiel/atelier-2025.json
pnpm steuern holding beispiel/holding-2026.json
pnpm steuern rechnung beispiel/e-rechnung-2026.xml   # E-Rechnung prüfen
pnpm steuern konto packages/cli/beispiel/konto/buchungen-2026.json --auszug packages/cli/beispiel/konto/auszug-2026-03.xml
pnpm steuern anteilstausch beispiel/anteilstausch-2026.json
pnpm steuern umfang                       # was unterstützt ist und was nicht
```

Die Voranmeldung ergibt 114,50 €, die EÜR einen Gewinn von 14.979,34 €, die Holding einen Jahresüberschuss von 80.528,37 €. Der Rechenweg steht in [`beispiel/`](beispiel/README.md).

### Mit deinem KI-Agenten

Starte den Agenten im Ordner `steuern` und schreib:

```text
Zeig mir mit der Beispielfirma die Umsatzsteuer-Voranmeldung für das 1. Quartal 2025.
Mach mir mit der Beispielfirma die EÜR für 2025.
Zeig mir mit der Beispielholding den Jahresabschluss 2026.
```

**Getestet** am 31.12.2026 mit den Skills für Voranmeldung und EÜR und der Beispielfirma, dazu mit erfundenen Belegen, bei denen Angaben fehlten:

| Agent | Starten | Skill direkt aufrufen |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/skills) 2.1 | `claude` | `/umsatzsteuer-voranmeldung` oder `/euer` |
| [Grok Build](https://docs.grok.com/build/features/skills-plugins-marketplaces) (Terminal) 1.0 | `grok`, dann dem Ordner vertrauen | `/umsatzsteuer-voranmeldung` oder `/euer` |
| [Antigravity CLI](https://antigravity.google/docs/skills/) 1.6 | `agy` | `/umsatzsteuer-voranmeldung` oder `/euer` |

**Sollte gehen**, laut Dokumentation der Anbieter, von uns nicht getestet:

| Agent | Skill direkt aufrufen |
| --- | --- |
| [Codex](https://learn.chatgpt.com/docs/build-skills) | `$umsatzsteuer-voranmeldung` oder `$euer` |
| [Cursor](https://cursor.com/docs/context/skills) (Agents Window) | `/` und dann den Namen suchen |
| [GitHub Copilot](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills) | `/umsatzsteuer-voranmeldung` oder `/euer` |
| [Gemini CLI](https://geminicli.com/docs/cli/skills/) | Wunsch beschreiben, der Agent wählt selbst |
| [OpenCode](https://opencode.ai/docs/skills/) | `@umsatzsteuer-voranmeldung` oder `@euer` |

Der Skill für die Holding heißt `jahresabschluss-holding`. Getestet ist er bisher nur mit Claude Code, an einer erfundenen Holding mit Dividende und Rechnungen aus dem Ausland.

**Anderer Agent?** Er muss Dateien lesen und Befehle ausführen können. Schreib ihm: „Lies `AGENTS.md` und folge der Anleitung.“

## Umsatzsteuer-Voranmeldung oder EÜR mit eigenen Zahlen

1. Lege einen Ordner **außerhalb** dieses Projekts an, z. B. `~/Steuern/2026/`. Dort kommen Belege und Kontoauszüge hinein.
2. Starte deinen Agenten im Ordner `steuern` und sag, was du brauchst: „Bereite meine Umsatzsteuer-Voranmeldung für März 2026 vor. Meine Unterlagen liegen in ~/Steuern/2026.“
3. Der Agent fragt nach, was fehlt, und legt deine Buchungsdatei in deinem Ordner an. Das Format steht in [`docs/buchungsdatei.md`](docs/buchungsdatei.md).
4. Lade deinen Kontoauszug als CAMT.053 oder CSV herunter und lass ihn [mit den Buchungen abgleichen](docs/kontoabgleich.md). So siehst du, was fehlt oder doppelt ist.
5. Prüfe das Ergebnis und trag es mit seiner Hilfe in „Mein ELSTER“ ein. Den Knopf zum Versenden drückst du.

Für den Jahresabschluss einer Holding geht es genauso. Das Format steht in [`docs/holdingdatei.md`](docs/holdingdatei.md).

Hast du GmbH-Anteile in deine Holding eingebracht oder planst es, hilft der Skill `anteilstausch`: Sperrfrist, jährlicher Nachweis bis 31. Mai, Prüfung geplanter Schritte. Das Format steht in [`docs/anteilstauschdatei.md`](docs/anteilstauschdatei.md). Mit einem Agenten durchgespielt ist er noch nicht.

**Datenschutz:** Das Rechenprogramm läuft nur auf deinem Rechner. Was der Agent liest, also auch deine Belege, geht an den Anbieter des Agenten. Lies vorher, was er damit macht. Willst du das nicht, schreib die Buchungsdatei von Hand und nutze nur die Befehle oben.

## Deine Zahlen im Browser ansehen

```sh
pnpm app --beispiel      # erfundenes Fotostudio
pnpm app ~/Steuern       # dein Ordner
```

Die App zeigt den nächsten Schritt mit Frist und Betrag, die Umsatzsteuer je Zeitraum, Einnahmen, Ausgaben und Gewinn, auch je Monat und im Vergleich zum Vorjahr. Jede Zahl führt bis zu den einzelnen Buchungen und ihren Belegen. Buchungen kannst du durchsuchen und filtern.

Für „Mein ELSTER“ gibt es eine Seite zum Danebenlegen oder Drucken: ein Klick markiert den Wert zum Kopieren. Unter „Offen“ steht, was fehlt, wo es fehlt und wie du es löst.

Sie läuft nur auf deinem Rechner, holt nichts aus dem Internet, ändert keine Datei und sendet nichts. Sie liest dieselben Dateien wie dein Agent, der auch ohne die App arbeitet. Belege zeigt sie als Text, Bild oder PDF. PDFs mit Skripten, SVG- und HTML-Dateien zeigt sie aus Sicherheit nicht. Buchungen erfassen kann sie noch nicht. Für Holdings zeigt sie Fristen, Steuern, Bilanz und Gewinn und Verlust, beim Anteilstausch Sperrfrist, Nachweise und geplante Schritte.

## Häufige Fragen

### Kann ich die Umsatzsteuer-Voranmeldung selber machen?

Ja. Du brauchst ein Konto bei [ELSTER](https://www.elster.de), deine Rechnungen und den Kontoauszug. Dieses Werkzeug rechnet die Kennzahlen aus und der Agent zeigt dir, wo sie hingehören.

### Bis wann muss die Voranmeldung beim Finanzamt sein?

Bis zum 10. Tag nach Ende des Monats oder Quartals. Alle Tage stehen in den Übersichten für [2027](docs/steuerwissen/umsatzsteuer-voranmeldung-frist-2027.md), [2026](docs/steuerwissen/umsatzsteuer-voranmeldung-frist-2026.md) und [2025](docs/steuerwissen/umsatzsteuer-voranmeldung-frist-2025.md).

### Kann ich damit eine EÜR erstellen?

Ja, wenn du ein Einzelunternehmen hast oder Freiberufler bist. Nicht abgedeckt sind zum Beispiel Autos im Betrieb und ein eigenes Arbeitszimmer.

### Was ist mit Laptop und Handy, die ich auch privat nutze?

Das geht, auch der Handyvertrag. Du nennst den betrieblichen Anteil, das Programm teilt Kosten und Vorsteuer. Bei der Umsatzsteuer hast du für Geräte zwei Wege. [So funktioniert es](docs/steuerwissen/laptop-handy-privat-und-geschaeftlich-2026.md).

### Schickt das Programm etwas an ELSTER oder das Finanzamt?

Nein. Es hat keine Verbindung zu ELSTER. Du trägst die Werte selbst ein und sendest selbst.

### Rechnet die KI meine Steuern aus?

Nein. Der Agent ordnet Belege zu und erklärt. Jede Zahl im Ergebnis kommt aus Code mit Tests, deren Ergebnisse von Hand nachgerechnet sind. Prüfen solltest du trotzdem: Ordnet der Agent einen Beleg falsch zu, stimmt auch das Ergebnis nicht.

### Geht das auch für eine GmbH, UG oder Holding-GmbH?

Die Umsatzsteuer-Voranmeldung geht für jede GmbH und UG. Den Jahresabschluss mit Bilanz, Körperschaft- und Gewerbesteuer gibt es nur für kleine Holdings:

- ein Gesellschafter, keine Angestellten, keine eigenen Umsätze, volles Kalenderjahr
- Beteiligungen nur an Kapitalgesellschaften in Deutschland, dazu Darlehen, Wandeldarlehen und SAFEs
- Rechnungen aus dem Ausland, z. B. von Bank oder Software, mit der Umsatzsteuer nach § 13b UStG
- kleine Rechnungen über den Jahreswechsel, steuerlich verteilt oder sofort abgezogen
- keine Zahlungsprobleme, keine Umwandlung, keine Organschaft

SAFEs und Wandlungen sind steuerlich nicht abschließend geklärt. Das Programm rechnet dort nur mit einer Annahme, die du selbst wählst. Die E-Bilanz nimmt „Mein ELSTER“ nicht an, dafür brauchst du ein eigenes Programm. Unsere Saldenliste dafür ist noch nicht mit einem solchen Programm ausprobiert.

Noch hat keine Steuerberatung das Holding-Modul gegengelesen. Lass deinen ersten echten Abschluss prüfen.

### Ich habe meine GmbH-Anteile in meine Holding eingebracht. Was muss ich tun?

Sieben Jahre lang jedes Jahr bis 31. Mai nachweisen, dass die Holding die Anteile noch hat. `pnpm steuern anteilstausch` nennt alle Fristen, prüft geplante Schritte, rechnet mit deinen Werten, was ein Verkauf kosten würde, und schreibt eine Vorlage für den Brief. Es unterstützt nur Anteile aus dem Privatvermögen, die zum Buchwert eingebracht wurden. Auch dieses Modul hat noch keine Steuerberatung gegengelesen.

### Kann mir hier jemand bei meinem Steuerfall helfen?

Nein, Fragen zu deinem eigenen Fall können wir nicht beantworten. Frag dein Finanzamt oder eine Steuerberatung. Klappt die Installation nicht oder stimmt eine Zahl nicht, [melde es hier](https://github.com/hecker/steuern/issues/new/choose), bitte ohne echte Daten.

### Was kostet das?

Für deine eigenen Zwecke nichts, auch in der eigenen Firma. Der KI-Agent kann etwas kosten, das hängt vom Anbieter ab.

## Steuerwissen zum Nachlesen

Kurze Antworten mit amtlicher Quelle und Prüfdatum: [alle Themen](docs/steuerwissen/README.md). Zum Beispiel:

- [Wie hoch ist die Kleinunternehmer-Grenze 2026?](docs/steuerwissen/kleinunternehmer-grenze-2026.md)
- [Ausländische Rechnung ohne Umsatzsteuer: Was muss ich melden?](docs/steuerwissen/umsatzsteuer-auslaendische-rechnungen-13b-2026.md)
- [Anlage EÜR 2026: Welche Ausgabe gehört in welche Zeile?](docs/steuerwissen/anlage-euer-zeilen-kennzahlen-2026.md)
- [Laptop oder Handy auch privat genutzt: Was kann ich 2026 absetzen?](docs/steuerwissen/laptop-handy-privat-und-geschaeftlich-2026.md)
- [Wie hoch ist die GWG-Grenze 2026?](docs/steuerwissen/gwg-grenze-geringwertige-wirtschaftsgueter-2026.md)

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `packages/rechenkern` | Rechenregeln, ohne Netz, Dateizugriff und KI |
| `packages/rechenkern/wissen` | [Steuersätze, Grenzen und Formularzeilen](packages/rechenkern/wissen/README.md) mit Quelle und Prüfdatum |
| `packages/app` | App zum Ansehen im Browser |
| `packages/cli` | die Befehle von oben |
| `packages/umgebung` | Version, Commit und Pfade |
| `.agents/skills` | Anleitungen für KI-Agenten im offenen Format |
| `beispiel` | erfundene Firmen |
| `holding` | Steuerregeln für Holdings, Musterlösung und Bauplan |
| `docs` | Format der Buchungsdatei, der Holdingdatei und der Anteilstauschdatei, Steuerwissen, [Konzept für ein lokales Programm](docs/lokales-programm.md) |

## Mitmachen

Fehler melden, eine veraltete Regel nennen, Text oder Code verbessern: So geht es in [CONTRIBUTING.md](CONTRIBUTING.md). Bitte nie echte Belege, Steuernummern oder Firmenzahlen posten.

Bekannte Fehler und Ideen stehen in den [Issues](https://github.com/hecker/steuern/issues).

## Lizenz

[PolyForm Shield 1.0.0](LICENSE.md): Du darfst den Quellcode für eigene Zwecke nutzen und ändern, auch in der eigenen Firma. Ein Konkurrenzprodukt darfst du daraus nicht machen. Der Projektinhaber darf das Projekt auch selbst kommerziell anbieten.

Für die [Vorlagen](https://steuern.dev/vorlagen) gilt eine [Ausnahme](LICENSE-VORLAGEN.md): Du darfst die Vorlagen kostenlos für dich, deinen Betrieb und deine Kunden ausfüllen, anpassen und verwenden, auch geschäftlich. Ausgefüllte Dokumente gehören dir und dürfen weitergegeben werden. Nicht erlaubt ist, die leeren Vorlagen oder die Sammlung zu verkaufen oder als eigenes Vorlagenangebot zu veröffentlichen.
