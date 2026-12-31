# Änderungsprotokoll

Was sich an Ergebnissen ändert und welche Fehler im Programm waren. Freigegebene Versionen liegen unter [Releases](https://github.com/hecker/steuern/releases).

Eine fehlerhafte Version trägt hier eine Warnung direkt unter ihrer Nummer.

## Noch nicht freigegeben

Vor der ersten Freigabe gab es keine festen Versionen. Verglichen wird mit dem ersten öffentlichen Stand vom 31.12.2026.

**Ergebnisse**

- EÜR und Voranmeldung: Geräte und Verträge, die auch privat genutzt werden, gehen jetzt mit `gemischteNutzung`. Buchungen ohne diese Angabe rechnen wie vorher.
- EÜR und Voranmeldung: Verkauf, Entnahme, Verschrottung und Verlust von Anlagegütern gehen jetzt mit `abgang`, in der Voranmeldung auch für 2027. Verkäufe in andere EU-Länder stehen auch in der Zusammenfassenden Meldung. Dateien ohne diese Angabe rechnen wie vorher.
- EÜR und Voranmeldung: Mit `kaufAlsKleinunternehmer` zählt bei Anlagegütern aus früheren Jahren der Stand beim Kauf. Ohne die Angabe rechnet das Programm wie vorher mit dem heutigen Stand, sagt das jetzt aber. War er beim Kauf ein anderer, waren Kosten, Abschreibung und Vorsteuer bisher falsch.
- EÜR und Voranmeldung: Bei Anzeichen für ein Fahrzeug, ein Gebäude oder Raten steht jetzt eine Frage bei der Buchung.
- Holding: Reicht eine Rechnung bis 800 € in das nächste Jahr, musst du jetzt eine steuerliche Wahl angeben (`wahlrechte`). Vorher hat das Programm solche Kosten immer verteilt. Mit `verteilen` bleibt das Ergebnis gleich.
- Holding: Hat Konto 1600 aus dem Vorjahr einen Saldo, ist `abgrenzungNurHandelsbilanz` Pflicht.
- Holding: Eine Rechnung darf in mehreren Teilen bezahlt sein (`zahlungen`).
- Neu: `pnpm steuern zm` stellt für 2025 bis 2027 die Zusammenfassende Meldung für Umsätze mit Firmen in anderen EU-Ländern zusammen, nennt die Frist und vergleicht mit Kennzahl 21 und 41. Voranmeldung und EÜR rechnen wie vorher.

- Voranmeldung: Sie geht jetzt auch für 2027. EÜR und Holding brechen für 2027 weiter ab.
- Neu: `pnpm steuern fristen` sagt, ob je Monat oder je Quartal zu melden ist, und nennt alle Abgabetage. `pnpm steuern sondervorauszahlung` rechnet den Betrag für die Dauerfristverlängerung 2027.
- Neu: `pnpm steuern anteilstausch` für GmbH-Anteile, die zum Buchwert in die eigene Holding eingebracht wurden (§ 21 UmwStG). Der Befehl nennt Sperrfrist und Nachweisfristen, rechnet den Einbringungsgewinn II mit deinen Werten, bei zu hoher Gegenleistung auch den Zwischenwert, nennt bei verspäteten Nachweisen die Spanne der möglichen Beträge, prüft geplante Schritte und liefert mit `--schreiben` die Vorlage für den jährlichen Nachweis. Die App zeigt dasselbe und führt den Nachweis bei den Aufgaben.
- Steht `nurSteuerfreieUmsaetze` auf `true`, obwohl es Einnahmen mit Umsatzsteuer oder abgezogene Vorsteuer gibt, bricht das Programm ab.
- Neu: `pnpm steuern ust-jahr` rechnet die Umsatzsteuer-Jahreserklärung für 2026 und 2027, vergleicht sie mit den gemeldeten Voranmeldungen und erklärt den Rest. Mit `kennzahlen` vergleicht es jede Kennzahl, sonst nur Kennzahl 83.
- Neu: Endete die Dauerfristverlängerung während des Jahres, nennt `dauerfristverlaengerungBis` den letzten Monat. Voranmeldung, Fristen, EÜR und Jahreserklärung richten sich danach.
- Neu: `ende` in `firma`. Nach dem Ende der Tätigkeit verlangt das Programm keine Voranmeldung mehr, die Sondervorauszahlung geht im letzten Monat ab. Ohne `ende` rechnet alles wie vorher.
- Voranmeldung für einen Zeitraum vor `gruendung`: Das Programm verlangt keine Nullmeldung mehr. Gibt es Buchungen dafür, bricht es ab. Das gilt für alle Jahre.
- Voranmeldung mit `--json`: Ist nichts abzugeben (vor `gruendung` oder bei Kleinunternehmern ohne § 13b-Steuer), ist `frist` jetzt `null` und `nullmeldung` `false`.
- Voranmeldung 2027: Liegt `gruendung` erst nach 2027, bricht das Programm ab.
- Neu: `pnpm steuern rechnung` liest erhaltene E-Rechnungen (XRechnung, ZUGFeRD), rechnet sie nach, nennt fehlende Pflichtangaben und schlägt Buchungen vor. Steuerfall und Kategorie bestätigst du. Siehe [`docs/e-rechnung.md`](docs/e-rechnung.md).
- E-Rechnung: Steht eine Anzahlung nur im Text, z. B. „Abzüglich Anzahlung 500 EUR“, „1. Abschlag 500 EUR“ oder „Akontorechnung“, gibt es keinen Vorschlag, bis geklärt ist, was schon gebucht ist. Vorher wurde die volle Vorsteuer vorgeschlagen. Allgemeine Sätze aus AGB sperren nicht mehr.
- E-Rechnung: Ein negativer Teil einer normalen Rechnung (Pfand, Rabatt) gilt nicht mehr als Gutschrift zu einer früheren Rechnung. Er steht als eigene Buchung mit dem neuen Feld `negativerTeil` da und zählt im selben Zeitraum wie der Rest. Fehlt eine Pflichtangabe, mindert er die Vorsteuer nicht mehr.
- `negativerTeil`: Das Programm fragt jetzt nach, wenn `vorsteuerabzug`, `kaufAlsKleinunternehmer`, `gemischteNutzung`, `wiederkehrend` oder bei Bewirtung, Geschenken und nicht abziehbaren Kosten die `kategorie` anders ist als beim Rest der Rechnung, wenn die negativen Teile zusammen größer sind als der Rest oder wenn der Rest fehlt. Zu einem Anlagegut bricht es ab: Der Rabatt gehört dort in den Anschaffungspreis. Vorher kam still ein falscher Betrag heraus, z. B. 190 € statt 176 € Vorsteuer.
- Sonst bleiben die Ergebnisse für 2025 und 2026 gleich.

**Neu**

- `pnpm steuern konto` gleicht Kontoauszüge (CAMT.053 oder CSV) mit den Buchungen ab: was fehlt, doppelt ist oder abweicht. Voranmeldung, EÜR und Holding rechnen wie vorher. Anleitung: [docs/kontoabgleich.md](docs/kontoabgleich.md) (#16).

**Ausgabe**

- Passen Meldezeitraum, Beginn, Steuerbeträge und Buchungen nicht zusammen, steht in allen Befehlen und in der App „Bitte klären“. In der App ist das die erste Aufgabe und steht über den Beträgen. Für 2025 und 2026 gilt das nur, wenn `umsatzsteuerangaben` ausgefüllt sind oder eine Firma im Jahr des Beginns oder danach auf `befreit` steht.
- Jede Ausgabe nennt Version und Commit und sagt, ob der Stand freigegeben ist. Bei `--json` steht das unter `programm`, bei `--saldenliste` in den Meldungen statt in der Liste.
- Auch die Voranmeldung nennt jetzt, was nicht unterstützt ist. `pnpm steuern umfang` zeigt alles auf einmal.
- App: Belege ansehen, Buchungen suchen, Monate und Vorjahr vergleichen, Werte für „Mein ELSTER“ einzeln kopieren oder drucken. Ein dunkler Modus folgt der Einstellung des Systems. Die Rechenregeln sind gleich geblieben.

**Behobene Fehler**

- Voranmeldung und EÜR: Kam die Leistung noch als Kleinunternehmer und die Rechnung oder die Gutschrift erst nach dem Wechsel zur normalen Besteuerung, zog das Programm die Umsatzsteuer aus Ausgaben als Vorsteuer ab, bei 1.000 € netto also 190 € zu viel. Das galt auch für bezahlte, noch nicht gelieferte Käufe, für § 13b-Steuer (Kennzahl 67) und für Waren aus dem EU-Ausland. In der Gegenrichtung fehlte die Meldung, dass Vorsteuer noch abziehbar oder zurückzuzahlen ist. Jetzt zählt der Stand am Tag der Leistung, bei Vorauszahlung am Tag der Zahlung (UStAE 15.1 Abs. 5 und 6, 15.3 Abs. 2). Neu dafür: `umsatzsteuerSeit` bei der Firma, für ältere Käufe und Gutschriften `kaufAlsKleinunternehmer` bei der Buchung.
- Voranmeldung und EÜR: Bei zwei Wechseln der Besteuerung war ein Betrag still falsch. Beispiel: 2024 normal besteuert bezahlt, 2025 als Kleinunternehmer geliefert, Rechnung 2026 wieder normal besteuert. Das Programm zog bei 1.000 € netto 190 € Vorsteuer ab, richtig sind 0 € (UStAE 15.1 Abs. 5 und 15.3 Abs. 1). Bei einem Anlagegut gehört die Umsatzsteuer dann zu den Kosten. In umgekehrter Reihenfolge fehlte jede Meldung, jetzt bricht der Zeitraum der Rechnung ab, weil der Fall nicht eindeutig geregelt ist. Ist der Stand am entscheidenden Tag nicht bekannt, fragt das Programm.
- **Neue Frage:** Kommt eine Rechnung erst im Jahr nach der Leistung oder gibt es eine Gutschrift vom Lieferanten, bricht die Voranmeldung für diesen Zeitraum ohne `umsatzsteuerSeit` ab. Hast du nie gewechselt, trag einmal `"umsatzsteuerSeit": "immer"` ein. Das Ergebnis ist dann dasselbe wie vorher. Das gilt auch für Anlagegüter.
- Fragen zu Kundengeld und zum Kauf eines Anlageguts nennen jetzt auch `umsatzsteuerSeit`. Eine Antwort klärt alles. Anzahlungen für dieselbe Lieferung zählen beim Hinweis auf § 15a UStG zusammen.
- Verkauf eines Anlageguts mit Geld vor und Verkauf nach einem Wechsel: Es bricht nur noch die Voranmeldung für den betroffenen Zeitraum ab, nicht mehr die ganze Datei. Die EÜR rechnet.
- Voranmeldung: Kam das Geld als Kleinunternehmer und die Leistung erst in einem späteren Jahr nach dem Wechsel, fehlte die Umsatzsteuer ohne Meldung. Umgekehrt fehlte der Hinweis, dass schon gezahlte Steuer zurückzuholen ist. Jetzt fragt das Programm bei Geld aus einem früheren Jahr nach `zahlungAlsKleinunternehmer`. Ohne die Angabe und nach einem Wechsel bricht die Voranmeldung für den Zeitraum der Leistung ab. Die EÜR rechnet wie vorher.
- App: Ein besonders ungünstig gebautes PDF konnte die App beim Öffnen des Belegs lange blockieren. Jetzt wird es sofort abgelehnt.
- Windows: Pfade wie `~/Steuern/2026` wurden nicht in jeder Eingabeaufforderung gefunden.
- Voranmeldung: Nachlässe und Gutschriften standen nach dem Datum des Belegs im Zeitraum statt nach dem Tag der Änderung. Betroffen waren die Kennzahlen 66, 41, 89, 93 und 61, bei § 13b mit Anbietern außerhalb der EU auch 84, 85 und 67. Lagen Änderung und Beleg in verschiedenen Zeiträumen, waren beide Voranmeldungen falsch. War die Rechnung schon bezahlt, zählt jetzt in allen Kennzahlen der Tag der Rückzahlung. Neu dafür: `rechnungBezahlt`. Fehlt die Angabe und kommt es darauf an, bricht die Voranmeldung für diesen Zeitraum ab. Sie fragt auch nach, wenn das Geld laut Buchung vor der Änderung zurückfloss ([#27](https://github.com/hecker/steuern/issues/27)). EÜR und Holding rechnen wie vorher, die Holding weist bei `kostenerstattung` jetzt auf die Umsatzsteuer hin.
