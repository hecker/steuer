---
name: gesamtbild
description: Ein Steuerjahr auf einen Blick, wenn mehreres zusammenkommt, 2025 bis 2027. Job, Selbstständigkeit, Gewerbe, Holding, GmbHs oder UGs, Beteiligungen und Darlehen beschreiben, dann je Person und Firma zeigen, was abzugeben ist, bis wann, mit welchem Skill, was fehlt, wo sich zwei Dinge berühren und wie viel Steuer im Jahr zusammenkommt. Verwenden bei „Was muss ich alles abgeben?“, „Wie viel Steuern zahle ich insgesamt?“, „Ich habe Job, Gewerbe und Holding“, „angestellt und selbstständig“, „zwei Betriebe“, „mehrere Firmen“, „Wo fange ich an?“, „Rechnung an die eigene GmbH“.
---

Lies jetzt `${CLAUDE_PLUGIN_ROOT}/.agents/skills/gesamtbild/SKILL.md` vollständig und folge der Anleitung dort.

Lies vorher in `${CLAUDE_PLUGIN_ROOT}/AGENTS.md` den Abschnitt „Regeln, die immer gelten“. Im Plugin gilt außerdem:

- **Befehle:** Statt `pnpm steuern …` schreibst du `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" …`, statt `pnpm app …` `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" app …`. Sie laufen in jedem Ordner. `pnpm install` ist nicht nötig. `pnpm abruf` gibt es im Plugin nicht. Zeig dem Menschen diese langen Befehle nicht. Sag, was er schreiben kann, z. B. „Zeig mir die App“, und starte sie selbst.
- **Pfade:** `docs/…`, `beispiel/…`, `packages/…`, `holding/…` und `.agents/…` liegen in `${CLAUDE_PLUGIN_ROOT}`.
- **Unterlagen:** Lies nur in dem Ordner, den der Mensch nennt, z. B. `~/Steuerunterlagen`. Speichere nie etwas in `${CLAUDE_PLUGIN_ROOT}`, auch nicht in einem anderen Ordner unter `plugins` von Claude Code. Ein Update kann ihn löschen.
- **Ohne Terminal:** Nimm die Werkzeuge des MCP-Servers „steuern“, zuerst `anleitung`. Er liest nur in dem Ordner, der beim Plugin eingestellt ist. Steht bei `dateien` ein `hinweis`, sind es nur erfundene Beispiele.

<!-- Erzeugt mit "pnpm skills". Nicht von Hand ändern. -->
