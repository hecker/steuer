# Mitmachen

Schön, dass du helfen willst. Du musst dafür nicht programmieren können: Eine veraltete Steuerregel oder ein unverständlicher Satz ist genauso wichtig wie ein Fehler im Code.

## Keine echten Daten

Poste nie echte Belege, Steuernummern, Kontonummern, Bescheide oder Beträge. Nicht in Issues, nicht in Pull Requests, nicht in Tests. Erfinde Zahlen, die denselben Fehler zeigen.

Ist es doch passiert: Lösche den Beitrag und sag Bescheid. Bei Commits reicht Löschen nicht, sie bleiben in der Historie.

## Etwas melden

Nutze die [Vorlagen für Issues](../../issues/new/choose): Fehler in der Berechnung, veraltete Steuerregel, Idee oder Einrichtung. Die [Issues](https://github.com/hecker/steuer/issues) sind der Ort für Fehler und Planung. Sicherheitslücken bitte nur wie in [SECURITY.md](SECURITY.md) beschrieben.

Fragen zu deinem eigenen Steuerfall können wir nicht beantworten. Das hier ist keine Steuerberatung.

### So gehen wir mit Fehlern um

1. Mit erfundenen Zahlen nachstellen. Erst dann gilt der Fehler als bestätigt.
2. Ist eine freigegebene Version betroffen? Dann zuerst warnen, wie in [docs/freigabe.md](docs/freigabe.md) beschrieben.
3. Einen Test schreiben, der den Fehler zeigt und vor der Korrektur fehlschlägt. Die Nummer des Issues steht im Namen, z. B. „#12: …“.
4. Beheben und in `CHANGELOG.md` eintragen.

Falsche Zahlen, vor denen das Programm nicht warnt, kommen zuerst dran.

## Etwas ändern

1. Beim ersten Beitrag und bei jeder neuen Rechenregel zuerst ein Issue öffnen und auf ein Ja warten. Das erspart dir vergebliche Arbeit. Kleine Textfehler gehen direkt.
2. Repo forken, eigenen Branch anlegen.
3. Einrichten, du brauchst Node.js ab Version 22.18 und pnpm (einmalig mit `npx get-pnpm`, danach ein neues Terminal öffnen):

   ```sh
   pnpm install
   pnpm check
   ```

4. Ändern, `pnpm check` noch einmal ausführen. Es prüft Typen, Tests, Skills, Wissensseiten, Links und ob versehentlich echte Daten dabei sind.
5. Pull Request öffnen und die Vorlage ausfüllen.

Gemergt wird nur von `@hecker`. Das kann ein paar Tage dauern.

## Was ein guter Pull Request braucht

- **Klein und nur ein Thema.** Mehrere kleine sind besser als ein großer.
- **Eine amtliche Quelle für jede Steuerregel:** Gesetz, Schreiben des Bundesfinanzministeriums, amtlicher Vordruck oder amtliches Handbuch. Blogs und Antworten einer KI reichen nicht. Trag Adresse, Fundstelle und Prüfdatum in [`packages/rechenkern/wissen`](packages/rechenkern/wissen/README.md) ein. Unsicheres als offen kennzeichnen. Danach `pnpm wissen` ausführen, das erneuert die Seiten in `docs/steuerwissen`.
- **Einen Test für jede Rechenregel,** mit von Hand gerechnetem Ergebnis und Rechenweg im Kommentar.
- **Einen klaren Abbruch,** wenn ein Fall nicht unterstützt ist. Lieber kein Ergebnis als ein falsches.
- **Ausschlussfragen an einer Stelle:** Neue Fragen mit `true` oder `false` stehen im `format.ts` ihres Themas und in `packages/rechenkern/src/ausschlussfragen.ts`. Danach `pnpm wissen` ausführen, das erneuert die Tabellen in `docs`.
- **Einen Eintrag in [CHANGELOG.md](CHANGELOG.md),** wenn sich ein Ergebnis ändert oder ein Fehler behoben wird: Was war falsch, wen betrifft es?
- **Einfache deutsche Texte,** für Leute ohne Steuerwissen.
- **Keinen fremden Code ohne passende Lizenz.** Code unter GPL oder AGPL können wir nicht übernehmen. Bei MIT und Ähnlichem den Lizenzhinweis mitliefern und im Pull Request nennen.

## Wenn amtliche Quellen sich widersprechen

1. Das Gesetz geht vor.
2. Für Zeilen und Kennzahlen gilt der amtliche Vordruck des Jahres, nicht die Hilfe von ELSTER.
3. Bleibt es unklar, ist der Wert `offen`. Das Programm bricht dann ab oder weist deutlich darauf hin.

Den Widerspruch in der [Übersicht zum Steuerwissen](packages/rechenkern/wissen/README.md) festhalten, mit beiden Quellen.

## Beiträge mit KI

KI ist willkommen, die Verantwortung bleibt bei dir. KI-Agenten finden ihre Regeln in [AGENTS.md](AGENTS.md).

- Lies alles selbst, prüfe die Quellen selbst und reiche nichts ein, was du nicht erklären kannst.
- Schreib das Warum in eigenen Worten und nenne, welche KI wobei geholfen hat.
- Trag in der Vorlage ehrlich ein, was ein Mensch, was eine KI und was die Tests geprüft haben. Das gilt auch für den Projektinhaber.
- Höchstens ein offener Pull Request je Person. Ausgenommen ist nur der Projektinhaber.

Fehlen diese Angaben, können wir einen Pull Request ohne lange Begründung schließen.

## Skills

Skills werden nur in `.agents/skills` geändert. Danach `pnpm skills` ausführen, das erneuert die Verweise in `.claude/skills` und die gemeinsame Regel „Kein eigener Betrag“, die in jedem Skill steht. Ein neuer Skill kommt zusätzlich in die Tabelle in `AGENTS.md`.

Ein Skill nennt keine Werkzeuge eines einzelnen KI-Anbieters. Alles läuft über die Befehle dieses Projekts und normale Dateien.

## Rechte an deinem Beitrag

Dein Beitrag bleibt deiner. Du erlaubst dem Projektinhaber Jan Clemens Hecker aber, ihn unter jeder Lizenz zu nutzen. Er darf das Projekt auch kommerziell anbieten, andere dürfen kein Konkurrenzprodukt daraus machen. Die Einzelheiten stehen in [CLA.md](CLA.md).

Du stimmst mit dem Kästchen im Pull Request zu. Beim ersten Mal trägst du dich außerdem in [CLA-ZUSTIMMUNGEN.md](CLA-ZUSTIMMUNGEN.md) ein. Fehlt etwas, schlägt die Prüfung `keine-echten-daten` fehl und zeigt dir die Zeile zum Kopieren. Ohne Zustimmung können wir nichts übernehmen.

Für den Umgang miteinander gilt der [Verhaltenskodex](CODE_OF_CONDUCT.md).
