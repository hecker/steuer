---
name: auszahlungsvergleich
description: Wege vergleichen, wie Geld aus der eigenen GmbH oder UG privat ankommt, für 2027. Gehalt als Geschäftsführer, Ausschüttung mit 25 % oder Teileinkünfteverfahren, Rückzahlung von Einlagen oder Darlehen, Darlehen der Firma, Weg über die Holding und Mischungen, mit demselben Betrag, Bedingungen und Risiken. Verwenden bei „Geld aus der GmbH holen“, „Gehalt oder Ausschüttung“, „Was ist günstiger, Gehalt oder Dividende?“, „Gewinn privat nutzen“, „Geld aus der Firma entnehmen“, „Verrechnungskonto“.
---

Lies jetzt `${CLAUDE_PLUGIN_ROOT}/.agents/skills/auszahlungsvergleich/SKILL.md` vollständig und folge der Anleitung dort.

Lies vorher in `${CLAUDE_PLUGIN_ROOT}/AGENTS.md` den Abschnitt „Regeln, die immer gelten“. Im Plugin gilt außerdem:

- **Befehle:** Statt `pnpm steuern …` schreibst du `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" …`, statt `pnpm app …` `node "${CLAUDE_PLUGIN_ROOT}/plugin/start.mjs" app …`. Sie laufen in jedem Ordner. `pnpm install` ist nicht nötig. `pnpm abruf` gibt es im Plugin nicht. Zeig dem Menschen diese langen Befehle nicht. Sag, was er schreiben kann, z. B. „Zeig mir die App“, und starte sie selbst.
- **Pfade:** `docs/…`, `beispiel/…`, `packages/…`, `holding/…` und `.agents/…` liegen in `${CLAUDE_PLUGIN_ROOT}`.
- **Unterlagen:** Lies nur in dem Ordner, den der Mensch nennt, z. B. `~/Steuerunterlagen`. Speichere nie etwas in `${CLAUDE_PLUGIN_ROOT}`, auch nicht in einem anderen Ordner unter `plugins` von Claude Code. Ein Update kann ihn löschen.
- **Ohne Terminal:** Nimm die Werkzeuge des MCP-Servers „steuern“, zuerst `anleitung`. Er liest nur in dem Ordner, der beim Plugin eingestellt ist. Steht bei `dateien` ein `hinweis`, sind es nur erfundene Beispiele.

<!-- Erzeugt mit "pnpm skills". Nicht von Hand ändern. -->
