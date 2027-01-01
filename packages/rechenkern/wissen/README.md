# Steuerwissen

Eine Datei je Jahr und Thema: `<jahr>/<thema>.json`. Der Rechenkern liest Steuersätze, Grenzen und Formularzeilen nur von hier.

- `quellen`: Titel, Adresse und Prüfdatum
- `werte`: Zahl, Einheit, Quelle mit Fundstelle, Prüfdatum und Status
- `zeilen`: Zeile und Kennzahl im amtlichen Vordruck

`status` ist `belegt` oder `offen`. Offene Werte haben keine Zahl. Braucht eine Rechnung einen offenen Wert, bricht sie ab.

**Offen ist zurzeit:**

- Umsatzsteuer: Was genau bei einer Nullmeldung in „Mein ELSTER“ einzutragen ist.
- Umsatzsteuer: Wie die Sondervorauszahlung auf volle Euro gerundet wird. Das Programm zeigt den Betrag mit Cent und als offen.
- Umsatzsteuer: Was im Antrag auf Dauerfristverlängerung in Zeile 8 steht, wenn die Tätigkeit im laufenden Jahr beginnt.
- Umsatzsteuer: Ob die Steuer eines Teiljahres für die Grenze von 9.000 € nach Monaten oder Tagen auf ein Jahr umgerechnet wird (2025 und 2026). Kommt es darauf an, bricht das Programm ab.
- Umsatzsteuer: Ob ein Kleinunternehmer, der im Jahr nach der Gründung zur normalen Besteuerung wechselt, ab 2027 jeden Monat melden muss. Das Programm weist darauf hin.
- Umsatzsteuer: Ob Gründer mit nur steuerfreien Umsätzen jeden Monat melden, wenn sie nur Steuer nach § 13b UStG oder für Waren aus dem EU-Ausland schulden. Das Programm weist darauf hin.
- Umsatzsteuer: Bis wann bei Beginn nach Januar die Meldung je Monat wegen eines hohen Überschusses gewählt werden kann (§ 18 Abs. 2a UStG). Das Gesetz nennt nur den 10. Februar. Das Programm weist darauf hin.
- Zusammenfassende Meldung: Ob Cent abgeschnitten oder gerundet werden. Das Formular nimmt nur ganze Euro. Das Programm zeigt den Betrag mit Cent und lässt die Eintragung offen.
- Zusammenfassende Meldung: In welchen Zeitraum eine Ware gehört, wenn die Rechnung vor der Lieferung kommt, und ob weiter je Monat zu melden ist, wenn die Summe nur zwischendurch über 50.000 € lag. Das Programm nimmt den Tag der Rechnung und bleibt beim Monat, beides mit Hinweis.
- Umsatzsteuer-Jahreserklärung: 2025 fehlt. Den amtlichen Vordruck haben wir auf den Seiten des Bundesfinanzministeriums nicht gefunden. Das Programm bricht ab.
- Umsatzsteuer-Jahreserklärung: Ob in Zeile 18 ein Datum gehört, wenn jemand im Jahr des Beginns auf die Kleinunternehmerregelung verzichtet. Das Programm weist darauf hin.
- Umsatzsteuer-Jahreserklärung: Ob sie reicht, wenn in einer Voranmeldung zu wenig gemeldet war, oder ob auch die Voranmeldung zu berichtigen ist (§ 153 AO). Das Programm weist darauf hin.
- EÜR: Ob eine Lastschrift nach dem 10. Januar noch zum Vorjahr zählt, wenn der 10. Januar auf ein Wochenende fällt. Das Programm nimmt dann den Tag der Abbuchung und weist darauf hin.
- Umsatzsteuer: In welchem Zeitraum die Steuer zu melden ist, wenn das Geld vor und die Leistung oder der Verkauf nach einem Wechsel zwischen Kleinunternehmer und normaler Besteuerung liegt. Das Programm bricht dann ab.
- Umsatzsteuer: Ob Vorsteuer abziehbar ist, wenn als Kleinunternehmer bezahlt und nach dem Wechsel geliefert und berechnet wurde. UStAE 15.1 Abs. 5 lässt den Abzug für Leistungen nach dem Wechsel zu, 15.3 Abs. 2 schließt ihn für die Zahlung davor aus und verweist auf § 15a UStG. Das Programm zieht nichts ab und weist darauf hin. Kam die Rechnung erst nach einem zweiten Wechsel, wieder als Kleinunternehmer, bricht es ab.
- Umsatzsteuer: Wo Erwerbsteuer und Vorsteuer zu melden sind, wenn bei Waren aus dem EU-Ausland die Rechnung noch als Kleinunternehmer kam und die Lieferung erst nach dem Wechsel. Das Programm bricht dann ab.
- Umsatzsteuer: Über welchen Zeitraum die private Nutzung eines Computers versteuert wird, wenn er in der Einkommensteuer nur ein Jahr Nutzungsdauer hat. Der Zeitraum ist deshalb anzugeben. Bei Geräten unter 500 € netto nimmt das Programm den Kaufmonat.
- EÜR: In welche Zeile die anteilige Abschreibung eines privaten Geräts gehört. Das Programm nimmt die übrigen Betriebsausgaben.
- EÜR: Ob bei einem privaten Gerät mit weniger als 10 % betrieblicher Nutzung doch etwas abziehbar ist. R 4.7 EStR nennt keine Grenze, das BMF-Schreiben zu gemischten Kosten schon. Das Programm zieht nichts ab.
- Einkommensteuer: Die Zeilen in Anlage S und Anlage G. Beide gibt es nur elektronisch, geprüft haben wir nur einen Nachbau. Für 2026 sind alle Zeilen offen, weil sie sich verschoben haben.
- Einkommensteuer: Wie das Finanzamt jeden Abzug auf volle Euro rundet. Das Programm rundet jeden Betrag zu Gunsten des Menschen, wie es die Anleitung zum Vordruck erlaubt, und weist auf Abweichungen hin.
- Einkommensteuer: Kirchensteuer wird nicht festgesetzt. Satz, Kappung und Sonderfälle stehen in Gesetzen der Länder und Beschlüssen der Kirchen.
- Bescheid: Welche Regel gilt, wenn ein elektronischer Bescheid Ende 2025 datiert und Anfang 2026 bereitgestellt ist. Das Programm bricht ab.
- Bescheid: Ob ein Feiertag, der nur in einzelnen Ländern gilt, am Ort des Finanzamts oder des Empfängers zählt. Das Programm verschiebt nichts und nennt den früheren, sicheren Tag.
- E-Rechnung: Mit welchem Schlüssel eine berichtigte Rechnung zu kennzeichnen ist, ist technisch nicht abschließend festgelegt (BMF-Schreiben vom 15.10.2026, Rn. 20 und 21). Das Programm fragt nach und schlägt keine Buchung vor.
- E-Rechnung: Ob ein Liefertag je Position in einem Erweiterungsfeld (BT-X-85) als Zeitpunkt der Leistung reicht, ist nicht geregelt (UStAE 14.5 Abs. 1 Satz 6 sagt nur, dass die Pflichtangaben im Kern stehen). Das Programm fragt nach und schlägt keine Vorsteuer vor.
- E-Rechnung: Einfache PDF für Leistungen bis Ende 2026 erlaubt das Gesetz bis 31.12.2026 (§ 27 Abs. 38 Nr. 1 UStG), das Bundesfinanzministerium bis 30.06.2027 (Fragen und Antworten, Frage 11, ohne Bindungswirkung). Das Programm nennt beides.
- EÜR: Ob beim Verkauf, der Entnahme oder dem Verlust eines Anlageguts der angefangene Monat bei der Abschreibung zählt. Das Programm zählt ihn voll und nennt den Betrag.
- EÜR: Ob beim Verschrotten eines auch privat genutzten Geräts der ganze Restbuchwert zählt. Das Programm zieht ihn ganz ab und nennt den strittigen Teil.
- EÜR: Ob Kleinunternehmer den Verkauf eines Anlageguts auch in Zeile 13 (Kennzahl 119) nennen. Die Zeile führt solche Umsätze auf, ist aber ein Teil von Zeile 12, und dort gehören sie nicht hin. Das Programm füllt nur Zeile 19.
- Umsatzsteuer: Ob beim Verkauf oder der Entnahme eines anteilig zugeordneten Geräts nur der zugeordnete Teil zählt. Der Anwendungserlass sagt das nur für Grundstücke. Das Programm überträgt es auf Geräte.
- Umsatzsteuer: Ob die private Nutzung im Monat des Abgangs noch versteuert wird. Das Programm zählt den Monat ab dem 16.
- Umsatzsteuer: Ob die Entnahme Umsatzsteuer kostet, wenn aus dem Kauf nur wegen einer mangelhaften Rechnung keine Vorsteuer abgezogen wurde. Das Programm rechnet ohne und nennt den möglichen Betrag.
- Umsatzsteuer: Ob der Zeitraum für die Berichtigung der Vorsteuer bei Computern und Software mit einem Jahr Nutzungsdauer ein oder fünf Jahre lang ist. Das Programm bricht im ersten Jahr ab, danach rechnet es ohne Berichtigung und weist darauf hin.
- Holding: Ob die 800 € beim Wahlrecht zur Abgrenzung mit oder ohne nicht abziehbare Umsatzsteuer zählen. Im Zweifel verteilt das Programm die Kosten.
- Holding: Wie ein SAFE beim Investor und die Wandlung eines Wandeldarlehens steuerlich behandelt werden. Das Programm rechnet nur mit einer bewusst gewählten Annahme.
- Holding: fast alle Zeilen in den Vordrucken zu Körperschaft- und Gewerbesteuer, für 2026 alle. Die Hilfe von „Mein ELSTER“ für 2026 gab es am 31.12.2026 noch nicht.
- GmbH und UG: Ob die Nutzungsdauer von einem Jahr für Computer und Software (BMF-Schreiben vom 22.02.2022) auch in der Handelsbilanz gilt. Das Schreiben regelt nur die Steuer. Das Programm nimmt sie für neue Geräte nicht an und verlangt die tatsächliche Nutzungsdauer.
- GmbH und UG: fast alle Zeilen in den Vordrucken zu Körperschaft- und Gewerbesteuer, wie bei der Holding.
- E-Bilanz: Ob ERiC, das Prüfprogramm der Finanzverwaltung, die Datei annimmt. Geprüft ist sie gegen Schema und Rechenregeln der amtlichen Taxonomie, 6.9 für 2025 und 2026, 6.10 für 2027. Die Liste der Mussfelder ist aus den Angaben der Taxonomie abgeleitet und mit einer amtlichen Beispieldatei verglichen.
- E-Bilanz: Ob für Jahresüberschuss und Bilanzgewinn in der Bilanz ein Kontennachweis nötig ist. Sie haben kein eigenes Konto, das Programm übermittelt deshalb keinen.
- E-Bilanz: Zu welcher Position einzelne Konten gehören, ist nicht für jedes Konto amtlich geregelt, z. B. Soli bei Forderungen und Rückstellungen. Die Zuordnung steht in `2026/ebilanz.json` und `2027/ebilanz.json`.
- E-Bilanz: Ob das Gehalt eines Gesellschafters in der Geschäftsführung getrennt zu übermitteln ist, wenn die Buchungsdatei es nicht trennt. Das Programm nennt es bei den übrigen Löhnen.
- Gründungsjahr: Ob der Freibetrag für Zinsen und Mieten bei der Gewerbesteuer in einem kurzen Jahr zu kürzen ist. Kommt es darauf an, bricht das Programm ab.
- Gründungsjahr: Ob der Umsatz für die Größenklasse hochzurechnen ist. Kommt es darauf an, sagt das Programm „nicht eindeutig“.
- Gründungsjahr: Welcher Tag bei Dividenden als Beginn des Erhebungszeitraums zählt. Bei Beteiligungen ab 10 % bricht das Programm ab.
- Gründungsjahr: Auf welchen Tag genau die Eröffnungsbilanz gehört. Das Programm nimmt den Tag des Gesellschaftsvertrags.
- Gründungsjahr: Ob der Höchstbetrag für Gründungskosten im Gesellschaftsvertrag die Umsatzsteuer enthält. Das Programm zählt sie mit.
- Jahresabschluss 2027: Die Werte sind der Stand vom 01.01.2027. Gesetze können sich noch rückwirkend ändern. Im Januar 2028 erneut prüfen.
- Anteilstausch: Ob der letzte Nachweis noch verlangt wird, wenn er erst im achten Kalenderjahr fällig wäre. Das Programm rät dazu, ihn abzugeben.
- Anteilstausch: Ob sich das Ende der Sperrfrist auf den nächsten Werktag verschiebt (§ 108 Abs. 3 AO). Für die Tage dazwischen steht „vorher klären“.
- Anteilstausch: Ob es bei einem verpassten Nachweis Wiedereinsetzung gibt (§ 110 AO), und ob für den Einbringungsgewinn II der Freibetrag nach § 17 Abs. 3 EStG gilt. Das Programm zieht keinen ab.
- Anteilstausch: Fehlen mehrere Nachweise, rechnet das Programm mit dem frühesten. Das folgt aus § 22 Abs. 3 Satz 2 UmwStG, ausdrücklich steht es dort nicht.
- Anteilstausch: Dass eine Rückzahlung von Einlagen bis zum Buchwert unschädlich ist, steht nur im Umwandlungssteuererlass (Rn. 22.24). Das Programm sagt „vorher klären“.
- Anteilstausch: Ob das Finanzamt einen verspäteten Nachweis berücksichtigt (Umwandlungssteuererlass Rn. 22.33: „können“). Das Programm nennt eine Spanne.
- Anteilstausch: Wer den Gewinn aus dem angenommenen Verkauf nach § 22 Abs. 3 Satz 2 UmwStG versteuert (Rn. 22.32). Das Programm rechnet ihn nicht.
- Anteilstausch: Lösen mehrere Ereignisse die Steuer aus, z. B. Rückzahlungen von Einlagen und ein Verkauf, ergeben alle Einbringungsgewinne II zusammen höchstens den ganzen Wertzuwachs bis zur Einbringung. Das folgt aus § 22 Abs. 2 Satz 1 und 3 UmwStG, ausdrücklich steht es dort nicht.
- Anteilstausch: Löschung wegen Vermögenslosigkeit, Ablehnung der Insolvenz mangels Masse, Verzicht auf Darlehen und Verpfändung. Das Programm sagt „vorher klären“.
- Anteilstausch: Folgen bei Auflösung der Holding, Verschmelzungen mit Antrag auf Billigkeit und Wechsel in eine andere Kapitalgesellschaft. Das Programm sagt „vorher klären“.
- Anlage V: Alle Zeilen und das Runden für 2026. Vordruck und Anleitung haben wir nicht gefunden. Das Programm zeigt die Zeilen als offen und die Beträge mit Cent.
- Anlage V 2025: Die Anleitung zum Hauptvordruck ist in der Kopie einer Bausparkasse gelesen. Die Anleitung zur Anlage V haben wir nur für 2024 gefunden, als Kopie auf einer privaten Seite.
- Anlage V, gemeinsames Eigentum: Wie ein ungerader Euro in Zeile 86 zu verteilen ist. Das Programm gibt ihn Person A.
- Anlage V, Darlehen für mehrere Objekte: Ob das Verhältnis der Verwendung bei gleichmäßiger Tilgung bleibt, steht in keiner gelesenen Quelle ausdrücklich. Das Programm bleibt dabei. Bei gezielter Tilgung bricht es ab.
- Anlage V: Ob das Feld für die Kürzung bei verbilligter Vermietung Nachkommastellen nimmt. Das Programm nennt den Prozentsatz mit zwei Stellen und weist darauf hin.
- Anlage V: Wie nach späteren Baukosten bei degressiver Abschreibung (§ 7 Abs. 5a EStG) weiter abzuschreiben ist. H 7.4 EStH nennt den Fall nicht. Das Programm bricht ab.
- Anlage V: Ob die drei Jahre nach dem Kauf am gleichen Kalendertag oder am Tag davor enden. Das BMF-Schreiben vom 26.01.2026 (Rn. 62) sagt nur „taggenau“. Das Programm zählt den gleichen Kalendertag noch mit.
- Anlage N: Alle Zeilen für 2026, den Vordruck haben wir am 01.01.2027 nicht gefunden. Die Zeilen für 2025 stammen aus einem Nachdruck auf der Seite eines Softwareanbieters.
- Anlage N: Wie Beträge mit Cent in Felder für ganze Euro kommen. Das Programm zeigt Cent.
- Anlage N: Ob bei weniger als 10 % beruflicher Nutzung eines Arbeitsmittels etwas abziehbar ist. Das Programm bricht ab.
- Anlage N: Eine amtliche Quelle für die Pauschale von 16 € für Kontoführung. Das Programm kennt keine.
- Anlage KAP: Alle Zeilen für 2026, und die Zeilen für 2025 nur aus einem Nachdruck. Auch hier ist offen, wie auf ganze Euro zu runden ist.
- Anlage KAP: Ob Gewinne mit Aktien deutscher Firmen im ausländischen Depot in Zeile 18 oder 19 gehören.
- Anlage KAP: Wie das Finanzamt die Steuer von 25 % auf Cent oder Euro rundet. Das Programm rundet kaufmännisch auf Cent.
- Anlage KAP: Vorabpauschale und Teilfreistellung für Fonds in ausländischen Depots sind nicht recherchiert, das Programm bricht ab. Kirchensteuer auf Kapitalerträge ebenso.
- Gewerbesteuererklärung: Alle Zeilen im Vordruck GewSt 1 A außer Zeile 39 für 2025. Den Vordruck gibt es nur elektronisch, die Hilfe von „Mein ELSTER“ nennt nur wenige Zeilen, für 2026 gab es sie am 01.01.2027 noch nicht. Die Anleitung eines Softwareanbieters nennt für 2025 die Zeilen 50 (Zinsen), 53 (Geräte), 55 (Räume), 56 (Rechte) und 92a bis 92c (Spenden). Weil sie nicht amtlich ist, zeigt das Programm diese Zeilen als offen. Dass Mieten und Lizenzen dort mit vollem Betrag einzutragen sind, steht ebenfalls nur in dieser Anleitung.
- Gewerbesteuererklärung: Die Kürzung für eigene Grundstücke richtet sich ab 2025 nach der gezahlten Grundsteuer (§ 9 Nr. 1 Satz 1, § 36 Abs. 4b GewStG). Die Hilfe von „Mein ELSTER“ für 2025 beschreibt noch den Einheitswert. Es gilt das Gesetz. Das Programm bricht bei eigenem Grundbesitz ab.
- Gewerbesteuererklärung: Wie das Finanzamt bei der Hinzurechnung Zwischenschritte rundet. Das Programm rechnet mit vollen Euro je Betrag und danach mit Cent. Liegt der Gewerbeertrag dicht an vollen 100 €, kann der Bescheid um eine Stufe abweichen.
- Gewerbesteuererklärung: Die gleich lautenden Erlasse der Länder zu § 8 Nr. 1 GewStG (02.07.2012 und 06.04.2022) sind nur über das Gewerbesteuer-Handbuch 2024 gelesen. Welche Mieten und Lizenzen genau zählen, entscheidet das Programm nicht.
- Schenkung und Erbschaft: Ob das Stiefkind eines verstorbenen Kindes 200.000 € oder 400.000 € Freibetrag hat (§ 16 Abs. 1 Nr. 2 ErbStG). H E 15.1 stellt Stiefkinder nur für die Steuerklasse gleich. Der Mensch wählt das Verhältnis, die Doku rät zur Klärung.
- Schenkung und Erbschaft: Ob ein Ereignis am Geburtstag noch zur jüngeren Altersstufe zählt (§ 17 Abs. 2 ErbStG: „mehr als 5 bis zu 10 Jahren“). Das Programm nimmt am Geburtstag noch die jüngere Stufe, ab dem 27. Geburtstag gibt es nichts mehr.
- Vorauszahlungen: Wie das Finanzamt eine Rate der Einkommensteuer oder Körperschaftsteuer rundet. § 37 EStG sagt dazu nichts. Das Programm rundet den Vorschlag auf volle Euro ab und weist darauf hin. Bei der Gewerbesteuer steht es im Gesetz (§ 19 Abs. 5 GewStG).
- Vorauszahlungen: Inhalt des Formulars „Antrag auf Anpassung von Vorauszahlungen“ in „Mein ELSTER“. Dass es das Formular gibt, steht in der amtlichen Liste. Das Programm schreibt einen Brief.
- Vorauszahlungen 2027: Steuersatz, Freigrenze und Freibetrag sind der Stand vom 01.01.2027. Ändert sich das Gesetz im Jahr, stimmt die Schätzung nicht mehr.
- Firmenanteil in der Schenkungsdatei: Das Verfahren 1 BvR 804/22 beim Bundesverfassungsgericht zur Verschonung von Betriebsvermögen. Die Verhandlung war für den 13.10.2026 angekündigt. Auf der Terminseite des Gerichts (Stand 30.12.2026) steht dazu kein Urteil. Gerechnet ist mit dem geltenden Gesetz. Nach dem Urteil sind §§ 13a, 13b, 19a ErbStG und § 203 BewG neu zu prüfen.
- Firmenanteil in der Schenkungsdatei: Ob Schulden beim Test auf 90 % Verwaltungsvermögen abgehen. Das Gesetz und das Handbuch 2020 (R E 13b.9) sagen nein. Der Bundesfinanzhof (II R 49/21) und gleich lautende Erlasse der Länder vom 19.06.2024 (BStBl I S. 1081) sollen abweichen, ihr Wortlaut war nicht frei abrufbar und ist nicht gelesen. Kommt es darauf an, bricht das Programm ab.
- Firmenanteil in der Schenkungsdatei: Wie Zwischenschritte zu runden sind. Die Richtung (volle Euro, zugunsten des Steuerpflichtigen) ist aus den Zahlen in H E 13b.9, 13b.25, 19a.2 und 19a.3 abgeleitet, einen Satz dazu gibt es dort nicht.
- Firmenanteil in der Schenkungsdatei: Welches Wirtschaftsjahr bei den Ausschüttungen das letzte „in die Fünfjahresfrist fallende“ ist (§ 13a Abs. 6 Satz 1 Nr. 3 ErbStG). Das Programm nimmt das letzte, das in der Frist endet.
- Firmenanteil in der Schenkungsdatei: Ob Ausschüttungen bis zur Höhe des nicht begünstigten Vermögens bei der Grenze von 150.000 € außer Betracht bleiben. R E 13a.15 Abs. 1 Satz 7 sagt das für Entnahmen, Abs. 6 wendet die Entnahmeregel auf Ausschüttungen „sinngemäß“ an und nennt nur 150.000 €. Das Programm zeigt beides und nennt den Bereich dazwischen offen.
- Firmenanteil in der Schenkungsdatei: Ob ein Pool ohne schriftlichen Vertrag reicht. R E 13b.6 Abs. 6 verlangt Schriftform, der Bundesfinanzhof bei einer GmbH für die Stimmbindung nicht (II R 25/16, Leitsatz 2). Das Programm bricht ab.
- Darlehen: Welcher Zins fremdüblich ist. Das Programm legt ihn nie fest und nennt nur die Belege, die man sammelt.
- Darlehen: Welchen Wert ein Zinsvorteil bei laufender Tilgung oder angefangenen Jahren hat (§ 13 Abs. 1 BewG, Anlage 9a). Das Programm rechnet mit dem ganzen Betrag und aufgerundeten Jahren und nennt das Ergebnis eine Obergrenze.
- Darlehen: Ob bei einem Zinsvorteil ein Vergleichszins über 5,5 % zählt. Der BFH (II R 20/22) hat nur über einen niedrigeren entschieden. Das Programm zeigt beide Werte.
- Darlehen: Ob fällige, aber nicht gezahlte Zinsen auch jemandem schon zufließen, der einem beherrschenden Gesellschafter nahesteht. Der BFH (VIII R 30/23) nennt nur den Gesellschafter selbst. Das Programm zählt sie bei Zahlung und weist darauf hin.
- Darlehen: Wann Zinsen zufließen, die nach dem vereinbarten Ende weiterlaufen. Das Programm zählt sie bei Zahlung und weist darauf hin.
- Darlehen: Ob bei mehreren Auszahlungen jede eine eigene Schenkung ist. Das Programm nennt dann keinen Wert.
- Darlehen: Zu welchem Jahr regelmäßige Zinsen gehören, deren Zeitraum über den Jahreswechsel reicht. Das Programm nimmt das Jahr der Zahlung und weist darauf hin.
- Darlehen: Ob ein zinsloses oder niedrig verzinstes Darlehen an eine GmbH mit mehreren Gesellschaftern eine Schenkung an die anderen ist (§ 7 Abs. 8 ErbStG). Das Programm weist darauf hin.
- Darlehen: In welche Zeile der Anlage KAP die Zinsen gehören. Das Programm nennt keine.
- Lohnsteuer-Anmeldung: Ob die Lohnsteuer eines Teiljahres für die Grenzen von 1.080 € und 5.000 € nach Monaten oder Tagen auf ein Jahr umgerechnet wird (§ 41a Abs. 2 Satz 3 EStG). Kommt es darauf an, bricht das Programm ab.
- Lohnsteuer-Anmeldung: Ob bei einer ersten Anstellung in einem älteren Betrieb der Tag der Eröffnung oder der erste Lohn zählt. § 41a Abs. 2 EStG stellt auf die Betriebsstätte ab, in der Lohn ermittelt wird (§ 41 Abs. 2 EStG), die Anleitung zum Formular (Nr. 6) auf den Betrieb. Kommt es darauf an, bricht das Programm ab.
- Löhne in der EÜR: Ob Lohnsteuer und Sozialabgaben am Jahreswechsel als regelmäßig wiederkehrend zählen (§ 11 Abs. 2 Satz 2 EStG). Das amtliche Handbuch nennt nur Vorauszahlungen zur Umsatzsteuer (H 11 EStH). Das Programm fragt nach.
- Minijob 2027: Die Umlagen für Krankheit, Mutterschaft und Insolvenzgeld. Das Programm nennt die Kosten ohne sie.
- Geschäftsführergehalt: Ob es ein neueres Rundschreiben zur Sozialversicherung als das vom 01.04.2022 gibt. Das Programm weist darauf hin.
- Verbindliche Auskunft: Ab welchem Betrag steuerliche Auswirkungen „erheblich“ sind (§ 89 Abs. 2 Satz 1 AO). Das Programm weist darauf hin.
- Verbindliche Auskunft: Ob beim gemeinsamen Antrag die Auswirkungen aller Beteiligten zusammenzählen. Das Programm zählt zusammen, was eingetragen ist, und weist darauf hin.
- Verbindliche Auskunft: Wie gegenzurechnen ist, wenn die eigene Ansicht bei einer Steuer oder in einem Jahr teurer wäre, z. B. mehr Gewerbesteuer und dafür weniger Einkommensteuer (§ 35 EStG). Das Programm bricht ab.
- Verbindliche Auskunft: Wie einmalige und jährliche Auswirkungen zusammenzählen und ob Jahre ohne Unterschied in den Durchschnitt gehören (AEAO zu § 89 AO, Nr. 4.2.2 und 4.2.3). Das Programm bricht ab.
- Verbindliche Auskunft: Über welche Jahre bei mehrjährigen Fällen der Durchschnitt zu bilden ist (AEAO zu § 89 AO, Nr. 4.2.3). Das Programm nimmt den beantragten Zeitraum.
- Verbindliche Auskunft: Ob Gründer und Holding den Antrag auch bei Schritten in der Sperrfrist gemeinsam stellen müssen. § 1 Abs. 2 Nr. 5 StAuskV nennt § 21 UmwStG, nicht § 22. Das Programm rät, das Finanzamt zu fragen.
- Schenkung und Erbschaft: Wie die Finanzverwaltung die Verteilung der übrigen Schulden nach § 10 Abs. 6a ErbStG anwendet. Das Handbuch 2020 ist älter als die Regel und verteilt in H E 7.4 (3), Beispiel 2, nach vollen Werten. Das Gesetz zieht vorher die eigenen Schulden jedes Gegenstands ab, das Programm folgt dem Gesetz.
- Schenkung und Erbschaft: Ob Schulden auch beim geschenkten Familienheim unter Eheleuten wegfallen. R E 10.10 Abs. 2 nennt nur die geerbten, § 10 Abs. 6a Satz 1 ErbStG gilt für alle. Das Programm folgt dem Gesetz. Beim ganz steuerfreien Haus schützt das davor, dass ein Kredit andere Geschenke mindert.
- Schenkung und Erbschaft: Wie § 16 BewG den Jahreswert begrenzt, wenn das Recht nur einen Teil des Hauses betrifft, und wie sich so ein Recht auf vermietete und andere Teile verteilt. Das Programm bricht ab, wenn es darauf ankommt.
- Schenkung und Erbschaft: Ob Zinsen, die der Berechtigte weiter zahlt, den Jahreswert eines Nießbrauchs mindern. Das Programm bricht ab.
- Schenkung und Erbschaft: Zu welcher Altersstufe der Geburtstag bei § 14 Abs. 2 BewG gehört („mehr als 30 Jahren bis zu 50 Jahren“). Das Programm nimmt am Geburtstag noch die jüngere Stufe mit der längeren Frist.
- Schenkung und Erbschaft: Die Vervielfältiger für 2025 und 2026 sind nur in Abdrucken gelesen, ebenso die Urteile BFH II R 37/16 und IX R 17/24.
- Schenkung und Erbschaft: Eine eigene Bewertung von Immobilien nach §§ 176 bis 198 BewG. Das Programm übernimmt den Wert, den der Mensch einträgt.
- Liquidation: Ob der Abschluss „für den Schluss eines jeden Jahres“ das Kalenderjahr oder zwölf Monate ab der Auflösung meint (§ 71 Abs. 1 GmbHG). Der Mensch wählt es.
- Liquidation: Ob sich das Ende des Sperrjahres verschiebt, wenn es auf ein Wochenende oder einen Feiertag fällt. Das Programm verschiebt es nicht und nennt auch den sicheren Tag.
- Liquidation: Bis wann die Steuererklärungen für den Abwicklungszeitraum abzugeben sind. § 149 Abs. 2 AO regelt nur Kalenderjahre und abweichende Wirtschaftsjahre. Das Programm rät, das Finanzamt zu fragen.
- Liquidation: Ob eine Abwertung in der Eröffnungsbilanz zum letzten Jahr oder zur Liquidation gehört. Das Programm zeigt sie als eigene Zeile. Auf die Steuer wirkt das nicht.
- Liquidation: Ob und bis wann die Eröffnungsbilanz offenzulegen ist. § 71 Abs. 2 GmbHG verweist nur auf die Regeln für den Jahresabschluss. Das Programm nennt dieselbe Frist.
- Liquidation: In welche Zeilen der Erklärungen die Werte gehören. Die Vordrucke für den Abwicklungszeitraum sind nicht geprüft.
- Liquidation: Ob der sinkende Körperschaftsteuersatz ab 2028 für den ganzen Gewinn gilt, wenn die Liquidation erst dann endet. Das Programm nimmt das nach BFH I R 35/12, Rn. 14 an und weist darauf hin.
- Liquidation: Das BMF-Schreiben vom 26.08.2003 und das Urteil I R 35/12 haben wir nur in Nachdrucken gelesen.
- Vorjahr vergleichen: Ab welcher Abweichung das Finanzamt nachfragt. § 88 Abs. 5 Satz 4 AO verbietet weitgehend, das zu veröffentlichen. Das Programm nennt Zeilen ab 500 € und mehr als 25 % Abweichung und sagt, dass diese Grenze selbst gewählt ist.
- Vorjahr vergleichen: Die Zeilen der Anlagen V, N und KAP für 2026. Ohne sie lässt sich 2026 nicht mit 2027 vergleichen, das Programm bricht ab.
- Offenlegung: Ob sich die Frist von einem Jahr verschiebt, wenn ihr letzter Tag ein Samstag, Sonntag oder Feiertag ist. § 193 BGB nennt Willenserklärungen und Leistungen. Das Programm verschiebt nicht und weist darauf hin.
- Offenlegung: Aufbau der XML- und XBRL-Datei. Die Beschreibung gibt es nur nach persönlicher Freischaltung. Das Programm schreibt RTF, das Unternehmensregister berechnet dafür eine Umwandlung.
- Offenlegung: Ob es das Formular im Browser auch beim Hinterlegen gibt, und ob eine Kleinstgesellschaft lange laufende Forderungen vermerken muss (§ 268 Abs. 4 HGB). Das Programm vermerkt sie.
- Abgabe: Ob und wo eine eigene Schätzung in der Voranmeldung anzugeben ist. Zeile 55 (Kennzahl 500) im Vordruck für 2026 ist für ergänzende Angaben. Grund 1 heißt „konnten steuererhebliche Sachverhalte nicht erklärt werden“. Ob eine eigene Schätzung darunter fällt, steht dort nicht. Die Vordrucke für 2025 und 2027 sind dazu nicht geprüft.
- Abgabe: Wann ein Steuerpflichtiger selbst schätzen darf und wie genau. Der Anwendungserlass (zu § 153 AO) kennt vorläufige Angaben, um keine Frist zu versäumen, nennt aber keine Voraussetzungen. Das Programm erstellt mit Schätzungen keine Datei zum Abgeben.
- Verspätung: Ob das Finanzamt beim Verspätungszuschlag den Soli mitzählt (§ 152 Abs. 5 AO). Gerechnet ist ohne Soli, mit Hinweis.
- Verspätung: Ob sich das Ende der 14 Monate, ab dem der Zuschlag Pflicht ist, am Wochenende auf den nächsten Werktag verschiebt (§ 152 Abs. 2 Nr. 1, § 108 Abs. 3 AO). Betrifft 2025: Sonntag, 28.02.2027. Viel spricht für Montag, 01.03.2027: „binnen 14 Monaten“ ist ein abgegrenzter Zeitraum und damit eine Frist (Anwendungserlass zu § 108 AO, Nr. 1), und mit Steuerberatung endet die Abgabefrist selbst erst dann. Den § 152 AO nennt der Erlass dort aber nicht. Das Programm zeigt für den Montag „offen“ und sagt, was dafür spricht.
- Verspätung: Ob sich auch das Ende eines angefangenen Monats am Wochenende verschiebt, bei Verspätungs- und Säumniszuschlag. Das Programm zählt den Monat und weist darauf hin.
- Verspätung: Für verspätete Voranmeldungen und Lohnsteueranmeldungen nennt § 152 Abs. 8 AO keinen Satz. Der Betrag bleibt offen.
- Verspätung: Das AO-Handbuch 2026 kennt den Zinssatz von 0,3 % ab 2027 noch nicht. Belegt ist er durch das Bundesgesetzblatt: Art. 20 Nr. 17 des Jahressteuergesetzes 2026 (BGBl. 2026 I Nr. 408) fasst § 238 Abs. 1a AO neu, Art. 22 regelt die Anwendung auf Zinsen ab 01.01.2027.
- Verspätung: Seit welchem Jahr Kleinunternehmer keine Umsatzsteuer-Jahreserklärung mehr abgeben müssen. Geprüft ist nur das heutige Recht (§ 19 Abs. 1 Satz 2 UStG). Das Programm fragt nach der Pflicht und entscheidet sie nicht.
- Ausschüttung: Ob sie in Zeile 22 oder 23 der Kapitalertragsteuer-Anmeldung gehört. Die ELSTER-Hilfe nennt beide und erklärt den Unterschied nicht. Das Programm nennt beide.
- Ausschüttung: Ob das Formular den Soli aus der abgerundeten Kapitalertragsteuer rechnet. Das Programm rechnet ihn je Gesellschafter aus der einbehaltenen Steuer.
- Ausschüttung: Das Muster der Steuerbescheinigung für Auszahlungen 2025. Das geprüfte BMF-Schreiben gilt erst ab 2026. `--bescheinigung` bricht für 2025 ab.
- Ausschüttung: Welcher Tag in die Steuerbescheinigung gehört, wenn später ausgezahlt wurde als beschlossen. Steuer und Frist rechnet das Programm, die Bescheinigung hält es zurück.
- Erbfall: Ob sechs Monate für die Ausschlagung gelten, wenn der Erbe beim Beginn der Frist länger auf Reisen im Ausland war (§ 1944 Abs. 3 BGB). Ein Tagesausflug genügt nicht (BGH, IV ZB 20/18). Das Programm rechnet sechs Wochen und weist darauf hin.
- Erbfall: Der Anwendungserlass sagt nicht ausdrücklich, dass der Tod des Unternehmers den Besteuerungszeitraum verkürzt. Das folgt hier aus § 16 Abs. 3 UStG und Abschnitt 2.6 Abs. 5 UStAE. Das Programm nennt die kürzere Frist von einem Monat.
- Erbfall: Wann mehrere Erben nur mit Zinsen und Dividenden eine gemeinsame Erklärung brauchen (§ 180 Abs. 3 Satz 1 Nr. 2 AO). Das hängt vom Fall ab. Das Programm zeigt es als „zu klären“.
- Erbfall: Welcher Landesfeiertag die Frist beim Nachlassgericht verschiebt, wenn zwei Gerichte in verschiedenen Ländern zuständig sind. Das Programm verschiebt nicht und weist darauf hin.
- Alle Fristen: Ob sich die Tage für Aufstellen und Feststellen des Abschlusses an einem Wochenende verschieben (§ 264 Abs. 1 HGB, § 42a Abs. 2 GmbHG). Das Programm verschiebt nicht und weist darauf hin.
- Alle Fristen: Ein eigener Tag für EÜR und E-Bilanz. § 60 EStDV und § 5b EStG nennen keinen. Das Programm nimmt die Frist der Steuererklärung.
- Alle Fristen: Ob eine vom Finanzamt verlängerte Frist auf den nächsten Werktag rückt. Das hängt vom Schreiben ab (§ 108 Abs. 3 und 5 AO). Das Programm verschiebt nicht und weist darauf hin.

Die Regeln für Holdings mit Erklärung stehen in [`holding/wissen`](../../../holding/wissen/README.md).

**Seiten zum Nachlesen:** `seiten/` enthält Vorlagen. `pnpm wissen` füllt sie mit den Werten von hier und schreibt [`docs/steuerwissen`](../../../docs/steuerwissen/README.md) und `llms.txt`. Platzhalter: `{{gwgGrenzeNetto}}` für einen Wert, `{{zeile:gwg}}` für eine Formularzeile, `{{jahr}}`, `{{vorjahr}}`, `{{folgejahr}}`. Text nur für bestimmte Jahre steht zwischen `{{ab:2027}}` und `{{/ab}}` oder `{{bis:2026}}` und `{{/bis}}`. Der Kopf braucht Titel, Beschreibung und Thema.

**Neues Jahr oder Thema:** Datei anlegen, jeden Wert an der amtlichen Quelle prüfen, Datei in `src/gemeinsam/wissen.ts` eintragen. Nie nur das alte Jahr kopieren: Zeilennummern verschieben sich. Die Schritte mit Zeitpunkten stehen in [`docs/neues-steuerjahr.md`](../../../docs/neues-steuerjahr.md).

**Widersprechen sich amtliche Quellen,** gilt die [Rangfolge in CONTRIBUTING.md](../../../CONTRIBUTING.md#wenn-amtliche-quellen-sich-widersprechen). Halte den Widerspruch hier fest: worum es geht, beide Quellen, was das Programm tut. Ist er nicht zu klären, gehört er in die Liste oben.

- Sondervorauszahlung 2027: Die ELSTER-Hilfe zur Dauerfristverlängerung nennt noch Zeilen und Beispieljahre aus älteren Vordrucken, der Vordruck USt 1 H 2027 (BMF-Schreiben vom 18.12.2026) andere. Das Programm nimmt die Zeilen des Vordrucks.
- Verbindliche Auskunft: Die StAuskV erlaubt den Antrag „schriftlich oder elektronisch“ (§ 1 Abs. 1), der Anwendungserlass verlangt ihn „schriftlich“ (zu § 89 AO, Nr. 3.4.1). Das Programm nennt beides und rät, den elektronischen Weg vorher zu erfragen.
- Firmenverkauf: Die Zeilen in Anlage G und in den Erklärungen zur Körperschaft- und Gewerbesteuer sind nicht geprüft. Das Programm nennt keine Zeile.
- Firmenverkauf: Wie das Finanzamt den Freibetrag nach § 17 Abs. 3 EStG rundet, wenn nur ein Teil der GmbH verkauft wird. Das Programm rundet kaufmännisch auf Cent.
- Firmenverkauf: Der Tarif für 2027 ist der aus § 32a EStG in der Fassung vom 01.01.2027. Ändert ein Gesetz ihn im Lauf des Jahres, ändert sich das Ergebnis. Das Programm weist darauf hin.
- Firmenverkauf: Ob der Gründer bei verletzter Sperrfrist den Freibetrag nach § 17 Abs. 3 EStG bekommt und wie hoch seine Steuer wirklich ist, rechnet das Programm nicht. Es zeigt ein Beispiel mit dem höchsten Steuersatz.
- Beteiligungswechsel: Ob der Zeitraum von fünf Jahren mit jedem Erwerb neu zurückzählt. Das BMF-Schreiben vom 28.11.2017, Rn. 17, lässt ihn mit dem ersten Erwerb beginnen. Das Programm zählt bei jedem Schritt fünf Jahre zurück.
- Beteiligungswechsel: Ob sich das Ende der fünf Jahre an einem Samstag, Sonntag oder Feiertag verschiebt (§ 108 Abs. 3 AO). Kommt es darauf an, bricht das Programm ab.
- Beteiligungswechsel: Ob dieselben Anteile zweimal zählen, wenn sie hin und her oder innerhalb eines Kreises wechseln (BMF-Schreiben, Rn. 22 und 23). Kommt es darauf an, bricht das Programm ab.
- Beteiligungswechsel: Das BMF-Schreiben beschreibt noch die frühere Grenze von 25 %. Es gilt das Gesetz: mehr als 50 % (§ 8c Abs. 1 Satz 1 KStG).
- Beteiligungswechsel: Die gleich lautenden Erlasse der Länder zur Gewerbesteuer vom 29.11.2017 und 19.03.2021 sind nicht gelesen. Grundlage ist § 10a Satz 10 bis 12 GewStG.
