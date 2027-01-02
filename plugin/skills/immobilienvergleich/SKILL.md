---
name: immobilienvergleich
description: Vor dem Kauf einer vermieteten Wohnung durchrechnen, was nach Steuern bleibt, wenn sie privat, in der Holding oder in einer eigenen GmbH gehalten wird, mit Verkauf, Gewerbesteuer, erweiterter Kürzung, Grunderwerbsteuer und Eigennutzung. Verwenden bei „Immobilie privat oder GmbH“, „Lohnt sich eine Firma für die Wohnung?“, „Wohnung in der Holding kaufen“, „Immobilien-GmbH“, „vermögensverwaltende GmbH“, „erweiterte Kürzung“, „Spekulationsfrist zehn Jahre“.
---

Lies jetzt `${CLAUDE_PLUGIN_ROOT}/.agents/skills/immobilienvergleich/SKILL.md` vollständig und folge der Anleitung dort.

Lies vorher in `${CLAUDE_PLUGIN_ROOT}/AGENTS.md` den Abschnitt „Regeln, die immer gelten“. Im Plugin gilt außerdem:

- **Befehle:** Statt `pnpm steuern …` schreibst du `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" …`, statt `pnpm app …` `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" app …`. Sie laufen in jedem Ordner. `pnpm install` ist nicht nötig. `pnpm abruf` gibt es im Plugin nicht. Zeig dem Menschen diese langen Befehle nicht. Sag, was er schreiben kann, z. B. „Zeig mir die App“, und starte sie selbst.
- **Pfade:** `docs/…`, `beispiel/…`, `packages/…`, `holding/…` und `.agents/…` liegen in `${CLAUDE_PLUGIN_ROOT}`.
- **Unterlagen:** Lies nur in dem Ordner, den der Mensch nennt, z. B. `~/Steuerunterlagen`. Speichere nie etwas in `${CLAUDE_PLUGIN_ROOT}`, auch nicht in einem anderen Ordner unter `plugins` von Claude Code. Ein Update kann ihn löschen.
- **Ohne Terminal:** Nimm die Werkzeuge des MCP-Servers „steuern“, zuerst `anleitung`. Er liest nur in dem Ordner, der beim Plugin eingestellt ist. Steht bei `dateien` ein `hinweis`, sind es nur erfundene Beispiele.

<!-- Erzeugt mit "pnpm skills". Nicht von Hand ändern. -->
