# Versionen und Freigabe

Für den Projektinhaber. Hintergrund ist [§ 87c AO](https://www.gesetze-im-internet.de/ao_1977/__87c.html): Wer ein Steuerprogramm herstellt, prüft es vor jeder Freigabe, bewahrt Testprotokoll und Programmstand fünf Jahre auf und nennt deutlich, welche Fälle nicht gehen. Dieser Ablauf hilft dabei. Ob er alle Pflichten abdeckt, ist nicht rechtlich geprüft.

## Einmal einrichten

- Auf GitHub unter **Settings**, **General**, **Releases** die Option **Enable release immutability** einschalten. Dann lassen sich Dateien und Marke einer Freigabe nicht mehr ändern. Titel und Text bleiben änderbar, das braucht die Warnung bei Fehlern.

## Freigeben

1. Pull Request nach `main`:
   - `version` in `package.json` prüfen. `main` trägt schon die nächste Nummer. Sie muss zum Inhalt passen: letzte Zahl für Korrekturen, mittlere Zahl für neue Fälle, Steuerjahre und geänderte Ergebnisse. Sonst anpassen.
   - In `CHANGELOG.md` aus „Noch nicht freigegeben“ die Überschrift `## 0.2.0 (TT.MM.JJJJ)` machen und den Satz darunter zur Nummer entfernen.
2. Nach dem Merge auf GitHub unter **Actions**, **Freigabe**, **Run workflow** den **Probelauf** starten. Er testet und baut alles, veröffentlicht aber nichts. Die Dateien liegen danach beim Lauf unter **Artifacts**.
3. Dasselbe mit **Freigabe**. Schlägt ein Test fehl oder fehlt etwas aus Schritt 1, entsteht keine Freigabe.
4. **Gleich danach die Nummer auf `main` erhöhen,** als Pull Request: `version` in `package.json` auf die nächste mittlere Zahl, z. B. nach 0.2.0 auf `0.3.0`, und in `CHANGELOG.md` oben wieder `## Noch nicht freigegeben` mit dem Satz „Dieser Stand nennt sich schon 0.3.0. Bis zur Freigabe steht „nicht freigegeben“ daneben.“ Sonst heißt der weiterentwickelte Stand wie die Freigabe und zeigt auch deren Warnungen.
5. Alle Dateien der Freigabe herunterladen und auch außerhalb von GitHub aufheben.
6. Auf npm veröffentlichen, sobald der Name feststeht, siehe unten.

Die Frist von fünf Jahren beginnt mit dem Ende des Jahres, in dem die Version freigegeben wurde. Freigaben und ihre Dateien bis dahin nicht löschen, auch fehlerhafte nicht.

Was fehlt, zeigt vorab `node scripts/freigabe.ts pruefen`.

## Auf npm veröffentlichen

Noch nicht geschehen. Erst danach dürfen README und Website den kurzen Weg über npm nennen. Nur der Eigentümer veröffentlicht, von Hand und nach der Freigabe auf GitHub. Version 0.1.0 kennt das Skript noch nicht, es geht erst ab der nächsten.

**Einmal vorher klären:**

- Name: Im Skript steht `steuern`. Unter diesem Namen gab es 2023 ein fremdes Paket, das gelöscht wurde. Ob npm ihn freigibt, zeigt erst der Versuch. Sonst einen Namen wie `@<konto>/steuern` in `scripts/npm-paket.ts` eintragen.
- npm-Konto mit Zwei-Faktor-Anmeldung.

**Je Version:**

1. Genau den freigegebenen Stand holen und das Paket bauen:

   ```sh
   git fetch --tags && git switch --detach v0.2.0
   pnpm install --frozen-lockfile
   pnpm npm-paket freigabe/npm
   ```

   Am Ende muss „freigegeben“ stehen. Für jeden anderen Stand setzt das Skript `private`, und npm lehnt ihn ab.
2. In einem leeren Ordner ausprobieren: `npm install <Pfad zur .tgz>`, dann `npx steuern umfang`. Version und Commit müssen zur Freigabe passen.
3. `npm publish freigabe/npm/steuern-0.2.0.tgz`, bei einem Namen mit `@` zusätzlich `--access public`. Das lässt sich nicht zurücknehmen: Eine Versionsnummer ist für immer vergeben.
4. Die Datei `.tgz` zu den aufgehobenen Dateien der Freigabe legen.

Dass die Ausgaben aller Beispiele im installierten Paket dieselben sind wie im Repo, prüft `scripts/npm-paket.test.ts` bei jedem Testlauf.

## Ins Plugin-Verzeichnis von Claude

Vorerst nicht geplant. Einreichen darf nur der Eigentümer. Das [Plugin](plugin.md) lässt sich auch ohne Verzeichnis aus diesem Repo einrichten. Ein Paket bei npm braucht es nicht.

Gelesen am 02.01.2027: [Einreichen](https://code.claude.com/docs/en/plugins/publish), [Prüfliste](https://claude.com/docs/plugins/pre-submission-checklist), [Angaben im Plugin](https://code.claude.com/docs/en/plugins/manifest-reference), [Richtlinie](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy) vom 27.10.2026 und [Bedingungen](https://support.claude.com/en/articles/13145338-anthropic-software-directory-terms) vom 16.03.2026. Vor dem Einreichen neu lesen.

**Fehlt noch:**

- **`export-subst` entfernen.** Die Prüfung des Verzeichnisses lehnt ein Repo ab, wenn es in `.gitattributes` steht. Für die Einrichtung aus diesem Repo stört es nicht. Hier trägt es den Commit in Archive ein und bleibt deshalb. Vor dem Einreichen muss die Freigabe ihn selbst eintragen, und „Download ZIP“ auf GitHub zeigt dann „Commit unbekannt“.
- **Status „Verified“.** Ohne ihn lehnt das Verzeichnis jedes Plugin mit lokalem MCP-Server ab. Er wird unter <https://claude.ai/directory/manage> beantragt. Nötig sind ein bezahltes Claude-Konto und eine nachgewiesene Domain. Darüber entscheidet ein Mensch bei Anthropic.
- **Name.** `steuern` ist ein allgemeines Wort, das kann bei der Prüfung auffallen.
- **Datenschutz.** Die Erklärung auf der Website beschreibt nur Website und E-Mail. Das Formular fragt, welche Daten das Plugin liest, speichert und weitergibt.
- **Krypto.** Die Richtlinie erlaubt Krypto-Programme in der Regel nicht. steuern rechnet nur Steuern und bewegt kein Geld. Das gehört in die Bewerbung.

**Ein Mensch schaut voraussichtlich länger hin,** weil das Plugin mehr als 512 Dateien hat und Node.js startet.

**Das Formular verlangt:** Repo, Ordner und Branch, E-Mail für Rückfragen, Angaben zu Daten und zu Nutzern unter 18, den Weg für Updates und vier Bestätigungen. Mit den Bedingungen sagst du zu, dass du alle Rechte hast und die Angaben stimmen. Du stellst Anthropic von Ansprüchen frei und erlaubst, Namen, Logo, Beschreibung und Doku zu zeigen.

**Lizenz:** Die Seiten verlangen keine bestimmte. PolyForm Shield spricht nach ihnen nicht dagegen. Rechtlich geprüft ist das nicht.

**Vor dem Einreichen prüfen:** `claude plugin validate . --profile directory`. Zwei Warnungen sind gewollt: Ohne `version` zählt jeder Commit auf `main` als Update, und `CLAUDE.md` im Hauptordner gehört zum Repo. Dass `export-subst` stört, meldet der Befehl nicht.

## Fehler nach einer Freigabe

1. **Sofort warnen.** Pull Request nach `main`:
   - Eintrag in `fehlerhafte-versionen.json`, je betroffener Version einer:

     ```json
     [{"version": "0.1.0", "gemeldet": "2027-02-01", "kurz": "Wen es betrifft, was falsch ist, was zu tun ist.", "fehler": "Ob auch main betroffen ist, was falsch ist und wen es betrifft.", "wasTun": "Was Betroffene tun sollen."}]
     ```

   - In `CHANGELOG.md` direkt unter der Überschrift dieser Version: `> **Fehlerhaft, bitte nicht verwenden:** ` und dahinter `fehler` und `wasTun` im gleichen Wortlaut. Ein Test prüft das.
   - Die Startseite der Website warnt nur mit `"website": true` im Eintrag, gedacht für Versionen, die viele nutzen. Sie zeigt dann `kurz`, höchstens 300 Zeichen. Davor setzt die Seite „Version … bitte nicht verwenden.“, dahinter den Link zu diesem Abschnitt im CHANGELOG. Die englische Seite `/en` warnt mit einem festen Satz und demselben Link. Programm, CHANGELOG und Freigabe zeigen immer die ausführliche Fassung.
   - `main` trägt schon die nächste Nummer und warnt deshalb nicht selbst. Sag am Anfang von `fehler`, ob auch der aktuelle Stand von `main` betroffen ist. Wenn ja, behebe den Fehler dort sofort oder rate ausdrücklich auch von `main` ab.
2. **Warnung in die Freigabe schreiben,** nach dem Merge auf dem aktuellen `main`:

   ```sh
   node scripts/freigabe.ts text 0.1.0 > freigabe-text.md
   gh release edit v0.1.0 --title "0.1.0: fehlerhaft, bitte nicht verwenden" --notes-file freigabe-text.md
   ```

3. **Website neu veröffentlichen,** wenn der Eintrag `"website": true` hat, siehe [web/README.md](../web/README.md).
4. **Auf npm warnen,** falls die Version dort liegt: `npm deprecate steuern@0.2.0 "Fehlerhaft: … Bitte 0.2.1 installieren."` npm zeigt den Text bei jeder Installation. Die Version nicht löschen.
5. **Korrigieren:** Fehler mit einem Test beheben, der ihn vorher gezeigt hätte, und eine neue Version freigeben. Danach die Warnung um die neue Version ergänzen und Schritt 2 bis 4 wiederholen.

Das Programm sucht nicht nach neuen Versionen, ins Netz geht es nur mit `pnpm abruf`. Wer die fehlerhafte Version schon hat, sieht die Warnung deshalb erst auf GitHub oder, falls dort gezeigt, auf der Website. Ein `git pull` holt den aktuellen Stand, dort steht sie nur noch in `CHANGELOG.md`. Mit npm sieht man sie beim Installieren, danach nicht mehr von selbst. `npx steuern` nimmt außerdem eine schon geladene Version, `npx steuern@latest` immer die neueste.
