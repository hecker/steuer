# Mitmachen

Schön, dass du helfen willst. Du musst dafür nicht programmieren können: Eine veraltete Steuerregel oder ein unverständlicher Satz ist genauso wichtig wie ein Fehler im Code.

## Keine echten Daten

Poste nie echte Belege, Steuernummern, Kontonummern, Bescheide oder Beträge. Nicht in Issues, nicht in Pull Requests, nicht in Tests. Erfinde Zahlen, die denselben Fehler zeigen.

Ist es doch passiert: Lösche den Beitrag und sag Bescheid. Bei Commits reicht Löschen nicht, sie bleiben in der Historie.

## Etwas melden

Nutze die [Vorlagen für Issues](../../issues/new/choose): Fehler in der Berechnung, veraltete Steuerregel oder Idee. Sicherheitslücken bitte nur wie in [SECURITY.md](SECURITY.md) beschrieben.

Fragen zu deinem eigenen Steuerfall können wir nicht beantworten. Das hier ist keine Steuerberatung.

## Etwas ändern

1. Bei größeren Änderungen zuerst ein Issue öffnen. Das erspart dir vergebliche Arbeit.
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
- **Einen Eintrag in [CHANGELOG.md](CHANGELOG.md),** wenn sich ein Ergebnis ändert oder ein Fehler behoben wird: Was war falsch, wen betrifft es?
- **Einfache deutsche Texte,** für Leute ohne Steuerwissen.
- **Keinen fremden Code ohne passende Lizenz.** Code unter GPL oder AGPL können wir nicht übernehmen. Bei MIT und Ähnlichem den Lizenzhinweis mitliefern und im Pull Request nennen.

Beiträge mit KI sind willkommen. Du bist aber dafür verantwortlich: Lies alles selbst, prüfe die Quellen selbst und reiche nichts ein, was du nicht erklären kannst. KI-Agenten finden ihre Regeln in [AGENTS.md](AGENTS.md).

## Skills

Skills werden nur in `.agents/skills` geändert. Danach `pnpm skills` ausführen, das erneuert die Verweise in `.claude/skills`. Ein neuer Skill kommt zusätzlich in die Tabelle in `AGENTS.md`.

Ein Skill nennt keine Werkzeuge eines einzelnen KI-Anbieters. Alles läuft über die Befehle dieses Projekts und normale Dateien.

## Rechte an deinem Beitrag

Dein Beitrag bleibt deiner. Du erlaubst dem Projektinhaber Jan Clemens Hecker aber, ihn unter jeder Lizenz zu nutzen. Er darf das Projekt auch kommerziell anbieten, andere dürfen kein Konkurrenzprodukt daraus machen. Die Einzelheiten stehen in [CLA.md](CLA.md).

Du stimmst mit dem Kästchen im Pull Request zu. Beim ersten Mal trägst du dich außerdem in [CLA-ZUSTIMMUNGEN.md](CLA-ZUSTIMMUNGEN.md) ein. Fehlt etwas, schlägt die Prüfung `keine-echten-daten` fehl und zeigt dir die Zeile zum Kopieren. Ohne Zustimmung können wir nichts übernehmen.

Für den Umgang miteinander gilt der [Verhaltenskodex](CODE_OF_CONDUCT.md).
