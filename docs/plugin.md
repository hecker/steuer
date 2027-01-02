# steuern als Plugin für Claude

Das Plugin bringt dasselbe Programm, dieselben Anleitungen und denselben [MCP-Server](mcp.md) wie dieses Repo mit. Du musst kein Repo holen und keine Pakete laden. Mit anderen KI-Agenten geht dasselbe über den Weg im [README](../README.md#installation), ohne Nachteil.

Keine Steuerberatung. Abgeben musst du immer selbst.

## Einrichten

Du brauchst Claude Code und [Node.js](https://nodejs.org) ab Version 22.18.

1. Gib in Claude Code ein:

   ```text
   /plugin install steuern --marketplace hecker/steuer
   ```

   Kennt deine Version das nicht, geht es in zwei Schritten: `/plugin marketplace add hecker/steuer`, dann `/plugin install steuern@steuer-so`.
2. Starte Claude Code neu und schreib `/steuern:start`. Du siehst das Beispiel mit erfundenen Zahlen: Die Voranmeldung des Fotostudios ergibt 476,92 €.
3. Lege für deine Unterlagen einen eigenen Ordner an, z. B. `~/Steuerunterlagen/2026`, und nenn ihn Claude.

Der MCP-Server kennt am Anfang nur die erfundenen Beispiele. Soll er deine Unterlagen lesen, stell den Ordner mit `/plugin configure steuern@steuer-so` ein.

## Drei Beispiele

```text
Zeig mir mit der Beispielfirma die Umsatzsteuer-Voranmeldung für das 3. Quartal 2026.
Mach mir mit der Beispielfirma die EÜR für 2025.
Bereite meine Voranmeldung für März 2026 vor. Meine Unterlagen liegen in ~/Steuerunterlagen/2026.
```

Eine Anleitung startest du auch direkt, z. B. `/steuern:euer` oder `/steuern:einkommensteuer`.

## Was das Plugin tut

- **Es startet Programme auf deinem Rechner:** Node.js mit dem Code aus dem Plugin, einmal als MCP-Server und einmal je Befehl. Es lädt nichts nach und installiert nichts.
- **Es sendet nichts.** Es öffnet keine Verbindung ins Netz. Den [Abruf](abruf.md) bei Qonto und Stripe gibt es im Plugin nicht.
- **Der MCP-Server liest nur** in dem Ordner, den du einstellst.
- **Claude selbst** liest in dem Ordner, den du nennst, und schreibt dort z. B. deine Buchungsdatei. Was es darf, bestimmst du in Claude Code. Alles, was Claude liest, geht an Anthropic.

**Leg deine Unterlagen nie in den Ordner `plugins` von Claude Code**, meist `~/.claude/plugins`. Dort löscht Claude Code bei Updates und beim Entfernen. Das Programm bricht ab, wenn ein Pfad dort liegt.

## Aktualisieren und entfernen

**Aktualisieren**, beide Befehle nacheinander im Terminal, danach Claude Code neu starten:

```sh
claude plugin marketplace update steuer-so
claude plugin update steuern@steuer-so
```

Der zweite allein kann den neuesten Stand melden, obwohl es einen neueren gibt. Du bekommst den Stand von `main`, auch wenn er noch nicht freigegeben ist. Unter jeder Ausgabe stehen Version und Commit. Schau vor jeder Abgabe ins [Änderungsprotokoll](../CHANGELOG.md).

**Entfernen:**

```sh
claude plugin uninstall steuern@steuer-so
claude plugin marketplace remove steuer-so
```

Nach dem ersten Befehl liegt noch eine Kopie dieses Repos auf deinem Rechner, und der Eintrag `steuer-so` bleibt. Beides entfernt der zweite. Dein eigener Ordner bleibt.

## Wo es geht

| Programm | Stand |
| --- | --- |
| Claude Code im Terminal | getestet am 02.01.2027 mit Version 2.1.358 unter macOS |
| Claude Code in der Desktop-App oder im Editor | sollte laut Anbieter gehen, nicht getestet |
| Cowork | nicht getestet. Den MCP-Server lädt es nur, wenn die Sitzung auf deinem Rechner läuft |
| Chat auf claude.ai | der MCP-Server geht dort nicht |

## Wenn etwas nicht geht

- **„steuern braucht Node.js ab Version 22.18“** oder `node` wird nicht gefunden: Installiere Node.js und starte Claude Code neu.
- **Der MCP-Server steht auf „failed“:** Der eingestellte Ordner fehlt, liegt im Ordner `plugins` von Claude Code oder ist dein ganzer Benutzerordner. Stell einen anderen ein.
- **Es kommen nur erfundene Beispiele:** Der Ordner ist noch nicht eingestellt, siehe oben.
- **Eine Zahl stimmt nicht:** [Fehler melden](https://github.com/hecker/steuer/issues/new/choose), nur mit erfundenen Daten. Fragen an kontakt@steuer.so.
