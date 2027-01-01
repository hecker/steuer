import type { logos } from './logos.ts'

/**
 * KI-Agenten, die auf dem Rechner arbeiten und sich mit fertigem Text öffnen lassen.
 * Aufgenommen wird nur, was der Anbieter selbst beschreibt und was erst nach einem Klick des Menschen losläuft.
 * Reine Web-Chats fehlen: Sie können das Programm nicht auf dem Rechner einrichten.
 * Am Handy gilt dasselbe. Stand 01.01.2027 beschreibt nur Claude einen Link, der dort mit Text öffnet.
 */
export interface Agent {
  name: string
  logo: keyof typeof logos
  link: (prompt: string) => string
  /** Adresse ohne eigenes Protokoll. GitHub zeigt in der README nur solche Links. */
  web?: (prompt: string) => string
  /** Adresse, die am Handy die App oder den Browser öffnet. Die Sitzung läuft dann in der Cloud des Anbieters. */
  handy?: { link: (prompt: string) => string; quelle: string }
  /** Doku des Anbieters, dort steht auch, dass der Text nicht von allein abgeschickt wird */
  quelle: string
}

const t = encodeURIComponent
const vscode = (prompt: string) => `vscode://agents/new?prompt=${t(prompt)}`

export const agenten: readonly Agent[] = [
  {
    name: 'Claude Code',
    logo: 'claude',
    link: (a) => `claude-cli://open?q=${t(a)}`,
    handy: {
      link: (a) => `https://claude.ai/code/new?repo=hecker/steuern&q=${t(a)}`,
      quelle: 'https://code.claude.com/docs/en/mobile#start-a-session-from-a-link',
    },
    quelle: 'https://code.claude.com/docs/en/deep-links',
  },
  {
    name: 'Claude Desktop',
    logo: 'claude',
    link: (a) => `claude://code/new?q=${t(a)}`,
    quelle: 'https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link',
  },
  {
    name: 'Codex',
    logo: 'openai',
    link: (a) => `codex://new?prompt=${t(a)}`,
    quelle: 'https://learn.chatgpt.com/docs/reference/commands',
  },
  {
    // Der Anbieter hat Cursor umbenannt, das Protokoll heißt weiter so.
    name: 'Grok Build',
    logo: 'grok',
    link: (a) => `cursor://anysphere.cursor-deeplink/prompt?text=${t(a)}`,
    web: (a) => `https://cursor.com/link/prompt?text=${t(a)}`,
    quelle: 'https://docs.grok.com/build/agents-window/reference/deeplinks',
  },
  {
    name: 'Antigravity',
    logo: 'antigravity',
    link: (a) => `antigravity://open?prompt=${t(a)}`,
    quelle: 'https://antigravity.google/docs/features/',
  },
  {
    name: 'VS Code',
    logo: 'vscode',
    link: vscode,
    web: (a) => `https://vscode.dev/redirect?url=${t(vscode(a))}`,
    quelle: 'https://code.visualstudio.com/docs/configure/command-line',
  },
]

/** Zu jedem Logo der Agent, der in der Liste zuerst steht */
export const jeLogo = agenten.filter((a, i) => agenten.findIndex((b) => b.logo === a.logo) === i)
