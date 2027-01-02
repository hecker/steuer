# Checkliste für ein neues Steuerjahr

Einmal im Jahr daraus ein Issue machen und abhaken. Jeder Schritt ist ein eigener kleiner Pull Request. Was noch fehlt, bleibt gesperrt: Das Programm bricht für dieses Jahr mit einer Meldung ab.

Die Zeitpunkte zeigen, wann die Unterlagen bisher da waren. Sie können sich ändern.

## Im Dezember davor

- [ ] **Vordruck der Voranmeldung.** Quelle: Schreiben des Bundesfinanzministeriums (BMF) mit den Mustern USt 1 A und USt 1 E. Bisher vom 09.12.2024 für 2025 und vom 29.12.2025 für 2026. Jede Zeile und Kennzahl einzeln vergleichen.
- [ ] **Vordruck der Umsatzsteuer-Jahreserklärung.** Quelle: BMF-Schreiben mit den Mustern USt 2 A und USt 2 E. Bisher vom 29.12.2025 für 2026 und vom 18.12.2026 für 2027. Jede Zeile und Kennzahl einzeln vergleichen.
- [ ] **Gesetze zum 1. Januar.** Quelle: [Bundesgesetzblatt](https://www.recht.bund.de). Welche Steuersätze, Grenzen und Fristen ändern sich?

## Im Januar

- [ ] **Gesetze noch einmal prüfen.** Quelle: [Gesetze im Internet](https://www.gesetze-im-internet.de). Dort steht die Fassung des Tages, an dem du nachsiehst. Jeden Wert mit Fundstelle und Prüfdatum eintragen.
- [ ] **Anteilstausch.** §§ 21 und 22 UmwStG, § 3 Nr. 40 EStG und den Umwandlungssteuererlass auf Änderungen prüfen. Ohne neue Wissensdatei rechnet das Programm mit dem letzten geprüften Jahr weiter und weist darauf hin.
- [ ] **Einkommensteuertarif und Soli.** § 32a EStG, § 3 SolzG 1995 und noch nicht eingearbeitete Gesetze prüfen. Gilt der alte Tarif weiter, ein `steuertarif.json` für das Jahr anlegen. Gibt es einen neuen Tarif, darf das alte Jahr nicht weiter benutzt werden. Liegt nur ein Gesetzentwurf vor, gehört er dort als offener Wert `entwurf` hinein. Wird er beschlossen oder abgelehnt, den Eintrag ändern oder löschen.
- [ ] **Fristen und Feiertage.** Quelle: Abgabenordnung und Feiertagsgesetze. Trifft ein Feiertag, der nur in einem Bundesland gilt, eine Abgabefrist? Der Test „Landesfeiertage“ prüft das, das neue Jahr dort eintragen.
- [ ] **Körperschaft- und Gewerbesteuer für das abgelaufene Jahr.** Quelle: Vordrucke und Hilfe in „Mein ELSTER“. Für 2026 gab es die Hilfe am 31.12.2026 noch nicht. Fehlt sie, bleiben die Zeilen `offen`, später erneut nachsehen.

## Ab Ende August

- [ ] **Anlage EÜR mit Anlage AVEÜR** für das laufende Jahr. Quelle: BMF-Schreiben, bisher vom 29.08.2025 für 2025 und vom 01.09.2026 für 2026. Zeilennummern verschieben sich, nie nur kopieren.

## Bei jedem Schritt

- [ ] Neue Datei in [`packages/rechenkern/wissen`](../packages/rechenkern/wissen/README.md) anlegen und in `packages/rechenkern/src/gemeinsam/wissen.ts` eintragen.
- [ ] Alle offenen Werte erneut prüfen: Liste in der Übersicht zum Steuerwissen, dazu alles mit `"status": "offen"`.
- [ ] Beispielfirma für das neue Jahr anlegen, Ergebnis von Hand rechnen, Rechenweg in [`beispiel/README.md`](../beispiel/README.md) und Test dazu.
- [ ] Alte Jahre bleiben gleich: `pnpm steuern … --json` für die Beispiele vorher und nachher vergleichen. Nur Version und Commit dürfen sich unterscheiden.
- [ ] Jahreszahlen in README, Skills, `AGENTS.md` und auf der englischen Seite (`web/src/pages/en.astro`) anpassen, Eintrag in `CHANGELOG.md`.
- [ ] `pnpm wissen`, `pnpm skills` und `pnpm check` ausführen.

Widersprechen sich zwei amtliche Quellen, gilt die [Rangfolge in CONTRIBUTING.md](../CONTRIBUTING.md#wenn-amtliche-quellen-sich-widersprechen).
