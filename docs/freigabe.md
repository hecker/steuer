# Versionen und Freigabe

Für den Projektinhaber. Hintergrund ist [§ 87c AO](https://www.gesetze-im-internet.de/ao_1977/__87c.html): Wer ein Steuerprogramm herstellt, prüft es vor jeder Freigabe, bewahrt Testprotokoll und Programmstand fünf Jahre auf und nennt deutlich, welche Fälle nicht gehen. Dieser Ablauf hilft dabei. Ob er alle Pflichten abdeckt, ist nicht rechtlich geprüft.

## Einmal einrichten

- Auf GitHub unter **Settings**, **General**, **Releases** die Option **Enable release immutability** einschalten. Dann lassen sich Dateien und Marke einer Freigabe nicht mehr ändern. Titel und Text bleiben änderbar, das braucht die Warnung bei Fehlern.

## Freigeben

1. Pull Request nach `main` mit zwei Änderungen:
   - `version` in `package.json` erhöhen. Bei der ersten Freigabe bleibt `0.1.0`. Danach: letzte Zahl für Korrekturen, mittlere Zahl für neue Fälle, Steuerjahre und geänderte Ergebnisse.
   - In `CHANGELOG.md` aus „Noch nicht freigegeben“ die Überschrift `## 0.1.0 (TT.MM.JJJJ)` machen.
2. Nach dem Merge auf GitHub unter **Actions**, **Freigabe**, **Run workflow** den **Probelauf** starten. Er testet und baut alles, veröffentlicht aber nichts. Die Dateien liegen danach beim Lauf unter **Artifacts**.
3. Dasselbe mit **Freigabe**. Schlägt ein Test fehl oder fehlt etwas aus Schritt 1, entsteht keine Freigabe.
4. Alle Dateien der Freigabe herunterladen und auch außerhalb von GitHub aufheben.

Die Frist von fünf Jahren beginnt mit dem Ende des Jahres, in dem die Version freigegeben wurde. Freigaben und ihre Dateien bis dahin nicht löschen, auch fehlerhafte nicht.

Was fehlt, zeigt vorab `node scripts/freigabe.ts pruefen`.

## Fehler nach einer Freigabe

1. **Sofort warnen.** Pull Request nach `main`:
   - Eintrag in `fehlerhafte-versionen.json`, je betroffener Version einer:

     ```json
     [{"version": "0.1.0", "gemeldet": "2027-02-01", "fehler": "Was falsch ist und wen es betrifft.", "wasTun": "Was Betroffene tun sollen."}]
     ```

   - In `CHANGELOG.md` direkt unter der Überschrift dieser Version: `> **Fehlerhaft, bitte nicht verwenden:** ` und dahinter `fehler` und `wasTun` im gleichen Wortlaut. Ein Test prüft das.
2. **Warnung in die Freigabe schreiben,** nach dem Merge auf dem aktuellen `main`:

   ```sh
   node scripts/freigabe.ts text 0.1.0 > freigabe-text.md
   gh release edit v0.1.0 --title "0.1.0: fehlerhaft, bitte nicht verwenden" --notes-file freigabe-text.md
   ```

3. **Website neu veröffentlichen,** siehe [web/README.md](../web/README.md). Die Startseite zeigt die Warnung aus derselben Datei.
4. **Korrigieren:** Fehler mit einem Test beheben, der ihn vorher gezeigt hätte, und eine neue Version freigeben. Danach die Warnung um die neue Version ergänzen und Schritt 2 und 3 wiederholen.

Das Programm ruft nichts aus dem Netz ab. Wer die fehlerhafte Version schon hat, sieht die Warnung deshalb erst auf GitHub, auf der Website oder nach einem `git pull`.
