/**
 * KI-Agenten, die auf dem Rechner arbeiten und sich mit fertigem Text öffnen lassen.
 * Aufgenommen wird nur, was der Anbieter selbst beschreibt und was erst nach einem Klick des Menschen losläuft.
 * Reine Web-Chats fehlen: Sie können das Programm nicht auf dem Rechner einrichten.
 */
export interface Agent {
  name: string
  /** wo er aufgeht */
  ort: string
  zeichen: 'terminal' | 'app' | 'editor'
  link: (auftrag: string) => string
  /** Adresse ohne eigenes Protokoll. GitHub zeigt in der README nur solche Links. */
  web?: (auftrag: string) => string
  /** Doku des Anbieters, dort steht auch, dass der Text nicht von allein abgeschickt wird */
  quelle: string
}

const t = encodeURIComponent
const vscode = (auftrag: string) => `vscode://agents/new?prompt=${t(auftrag)}`

export const agenten: readonly Agent[] = [
  {
    name: 'Claude Code',
    ort: 'im Terminal',
    zeichen: 'terminal',
    link: (a) => `claude-cli://open?q=${t(a)}`,
    quelle: 'https://code.claude.com/docs/en/deep-links',
  },
  {
    name: 'Claude',
    ort: 'Desktop-App',
    zeichen: 'app',
    link: (a) => `claude://code/new?q=${t(a)}`,
    quelle: 'https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link',
  },
  {
    name: 'Codex',
    ort: 'ChatGPT-App',
    zeichen: 'app',
    link: (a) => `codex://new?prompt=${t(a)}`,
    quelle: 'https://learn.chatgpt.com/docs/reference/commands',
  },
  {
    // Der Anbieter hat Cursor umbenannt, das Protokoll heißt weiter so.
    name: 'Grok Build',
    ort: 'App, früher Cursor',
    zeichen: 'app',
    link: (a) => `cursor://anysphere.cursor-deeplink/prompt?text=${t(a)}`,
    web: (a) => `https://cursor.com/link/prompt?text=${t(a)}`,
    quelle: 'https://docs.grok.com/build/agents-window/reference/deeplinks',
  },
  {
    name: 'Antigravity',
    ort: 'Desktop-App',
    zeichen: 'app',
    link: (a) => `antigravity://open?prompt=${t(a)}`,
    quelle: 'https://antigravity.google/docs/features/',
  },
  {
    name: 'VS Code',
    ort: 'im Editor',
    zeichen: 'editor',
    link: vscode,
    web: (a) => `https://vscode.dev/redirect?url=${t(vscode(a))}`,
    quelle: 'https://code.visualstudio.com/docs/configure/command-line',
  },
]
