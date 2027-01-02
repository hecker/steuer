---
name: geldanlage
description: Private Geldanlage und Steuern mit dem Menschen durchrechnen. Gewinne mit Krypto (Bitcoin, Ether, Staking, Haltefrist, Freigrenze), Aktien, ETFs oder Bitcoin privat oder in der eigenen Holding vergleichen, Altersvorsorgedepot mit Zulagen gegen ein normales Depot rechnen. Verwenden bei „Krypto Steuer“, „Bitcoin verkauft“, „Haltefrist“, „Staking“, „Aktien über Holding oder privat“, „ETF in der GmbH“, „Lohnt sich das Altersvorsorgedepot?“, „Bitcoin in der Holding“, „Altersvorsorgedepot“, „Riester-Nachfolger“.
---

Lies jetzt `${CLAUDE_PLUGIN_ROOT}/.agents/skills/geldanlage/SKILL.md` vollständig und folge der Anleitung dort.

Lies vorher in `${CLAUDE_PLUGIN_ROOT}/AGENTS.md` den Abschnitt „Regeln, die immer gelten“. Im Plugin gilt außerdem:

- **Befehle:** Statt `pnpm steuern …` schreibst du `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" …`, statt `pnpm app …` `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" app …`. Sie laufen in jedem Ordner. `pnpm install` ist nicht nötig. `pnpm abruf` gibt es im Plugin nicht. Zeig dem Menschen diese langen Befehle nicht. Sag, was er schreiben kann, z. B. „Zeig mir die App“, und starte sie selbst.
- **Pfade:** `docs/…`, `beispiel/…`, `packages/…`, `holding/…` und `.agents/…` liegen in `${CLAUDE_PLUGIN_ROOT}`.
- **Unterlagen:** Lies nur in dem Ordner, den der Mensch nennt, z. B. `~/Steuerunterlagen`. Speichere nie etwas in `${CLAUDE_PLUGIN_ROOT}`, auch nicht in einem anderen Ordner unter `plugins` von Claude Code. Ein Update kann ihn löschen.
- **Ohne Terminal:** Nimm die Werkzeuge des MCP-Servers „steuern“, zuerst `anleitung`. Er liest nur in dem Ordner, der beim Plugin eingestellt ist. Steht bei `dateien` ein `hinweis`, sind es nur erfundene Beispiele.

<!-- Erzeugt mit "pnpm skills". Nicht von Hand ändern. -->
