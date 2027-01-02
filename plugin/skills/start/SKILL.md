---
name: start
description: steuern kennenlernen. Zeigt das Beispiel mit erfundenen Zahlen und fragt dann, welche Steuermeldung ansteht. Verwenden bei „steuern einrichten“, „steuern ausprobieren“, „Beispiel zeigen“, „Was kann steuern?“, „Wie fange ich an?“.
---

Lies jetzt `${CLAUDE_PLUGIN_ROOT}/AGENTS.md` vollständig und folge dem Abschnitt „Einrichten und Beispiel zeigen“ ab Schritt 4. Die Schritte 1 bis 3 entfallen, das Programm ist schon da. Meldet ein Befehl, dass Node.js fehlt oder zu alt ist, frag vor der Installation.

Lies vorher in `${CLAUDE_PLUGIN_ROOT}/AGENTS.md` den Abschnitt „Regeln, die immer gelten“. Im Plugin gilt außerdem:

- **Befehle:** Statt `pnpm steuern …` schreibst du `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" …`, statt `pnpm app …` `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" app …`. Sie laufen in jedem Ordner. `pnpm install` ist nicht nötig. `pnpm abruf` gibt es im Plugin nicht. Zeig dem Menschen diese langen Befehle nicht. Sag, was er schreiben kann, z. B. „Zeig mir die App“, und starte sie selbst.
- **Pfade:** `docs/…`, `beispiel/…`, `packages/…`, `holding/…` und `.agents/…` liegen in `${CLAUDE_PLUGIN_ROOT}`.
- **Unterlagen:** Lies nur in dem Ordner, den der Mensch nennt, z. B. `~/Steuerunterlagen`. Speichere nie etwas in `${CLAUDE_PLUGIN_ROOT}`, auch nicht in einem anderen Ordner unter `plugins` von Claude Code. Ein Update kann ihn löschen.
- **Ohne Terminal:** Nimm die Werkzeuge des MCP-Servers „steuern“, zuerst `anleitung`. Er liest nur in dem Ordner, der beim Plugin eingestellt ist. Steht bei `dateien` ein `hinweis`, sind es nur erfundene Beispiele.

<!-- Erzeugt mit "pnpm skills". Nicht von Hand ändern. -->
