---
name: neues-projekt
description: Ein neues Projekt oder Nebengeschäft ab 2027 auf mehreren Wegen vergleichen. Selbstständig, eigene UG oder GmbH, Firma unter der Holding oder in einer vorhandenen GmbH, mit Gehalt aus dem Job, Verlusten am Anfang, alten Verlusten der GmbH, Verkauf und der Grenze, ab der es kippt. Verwenden bei „lohnt sich eine UG neben meinem Job“, „soll mein Nebenprojekt in die Holding“, „Einzelunternehmen oder GmbH“, „ab wann lohnt sich eine GmbH“, „neues Projekt in meiner GmbH“, „nebenberuflich selbstständig oder UG“, „Verlust der GmbH nutzen“.
---

Lies jetzt `${CLAUDE_PLUGIN_ROOT}/.agents/skills/neues-projekt/SKILL.md` vollständig und folge der Anleitung dort.

Lies vorher in `${CLAUDE_PLUGIN_ROOT}/AGENTS.md` den Abschnitt „Regeln, die immer gelten“. Im Plugin gilt außerdem:

- **Befehle:** Statt `pnpm steuern …` schreibst du `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" …`, statt `pnpm app …` `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" app …`. Sie laufen in jedem Ordner. `pnpm install` ist nicht nötig. `pnpm abruf` gibt es im Plugin nicht. Zeig dem Menschen diese langen Befehle nicht. Sag, was er schreiben kann, z. B. „Zeig mir die App“, und starte sie selbst.
- **Pfade:** `docs/…`, `beispiel/…`, `packages/…`, `holding/…` und `.agents/…` liegen in `${CLAUDE_PLUGIN_ROOT}`.
- **Unterlagen:** Lies nur in dem Ordner, den der Mensch nennt, z. B. `~/Steuerunterlagen`. Speichere nie etwas in `${CLAUDE_PLUGIN_ROOT}`, auch nicht in einem anderen Ordner unter `plugins` von Claude Code. Ein Update kann ihn löschen.
- **Ohne Terminal:** Nimm die Werkzeuge des MCP-Servers „steuern“, zuerst `anleitung`. Er liest nur in dem Ordner, der beim Plugin eingestellt ist. Steht bei `dateien` ein `hinweis`, sind es nur erfundene Beispiele.

<!-- Erzeugt mit "pnpm skills". Nicht von Hand ändern. -->
