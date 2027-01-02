---
name: verbindliche-auskunft
description: Verbindliche Auskunft beim Finanzamt vor einem großen Schritt vorbereiten. Prüfen, ob sie möglich ist, Gebühr aus dem Gegenstandswert rechnen, Vorlage für den Antrag mit Sachverhalt, Rechtsfrage und eigener Ansicht füllen. Verwenden bei „verbindliche Auskunft“, „vorher beim Finanzamt fragen“, „§ 89 AO“, „Gegenstandswert“, „Sicherheit vor Verkauf, Einbringung, Auflösung oder Schenkung“.
---

Lies jetzt `${CLAUDE_PLUGIN_ROOT}/.agents/skills/verbindliche-auskunft/SKILL.md` vollständig und folge der Anleitung dort.

Lies vorher in `${CLAUDE_PLUGIN_ROOT}/AGENTS.md` den Abschnitt „Regeln, die immer gelten“. Im Plugin gilt außerdem:

- **Befehle:** Statt `pnpm steuern …` schreibst du `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" …`, statt `pnpm app …` `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" app …`. Sie laufen in jedem Ordner. `pnpm install` ist nicht nötig. `pnpm abruf` gibt es im Plugin nicht. Zeig dem Menschen diese langen Befehle nicht. Sag, was er schreiben kann, z. B. „Zeig mir die App“, und starte sie selbst.
- **Pfade:** `docs/…`, `beispiel/…`, `packages/…`, `holding/…` und `.agents/…` liegen in `${CLAUDE_PLUGIN_ROOT}`.
- **Unterlagen:** Lies nur in dem Ordner, den der Mensch nennt, z. B. `~/Steuerunterlagen`. Speichere nie etwas in `${CLAUDE_PLUGIN_ROOT}`, auch nicht in einem anderen Ordner unter `plugins` von Claude Code. Ein Update kann ihn löschen.
- **Ohne Terminal:** Nimm die Werkzeuge des MCP-Servers „steuern“, zuerst `anleitung`. Er liest nur in dem Ordner, der beim Plugin eingestellt ist. Steht bei `dateien` ein `hinweis`, sind es nur erfundene Beispiele.

<!-- Erzeugt mit "pnpm skills". Nicht von Hand ändern. -->
