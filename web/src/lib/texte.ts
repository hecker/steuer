/** Texte der Bausteine, die auf der deutschen und auf der englischen Startseite stehen. Alle anderen Seiten sind deutsch. */
export type Sprache = 'de' | 'en'

const de = {
  start: '/',
  locale: 'de_DE',
  bild: 'Daneben ein gezeichneter Bierdeckel mit einer kurzen Rechnung.',
  sprung: 'Zum Inhalt springen',
  menue: 'Hauptmenü',
  ratgeber: 'Ratgeber',
  vorlagen: 'Vorlagen',
  fristen: 'Fristen',
  hinweis: 'Ein Werkzeug zum Selbermachen, keine Steuerberatung.',
  grenzen: { text: 'Grenzen', id: 'grenzen' },
  warum: 'Warum steuer.so',
  gestaltung: 'Gestaltung',
  impressum: 'Impressum',
  datenschutz: 'Datenschutz',
  kopf: {
    starten: 'Mit deinem KI-Agenten starten',
    oeffnen: (name: string) => `In ${name} öffnen`,
    schicken: (name: string) => `${name} öffnet sich am Rechner: Seite dorthin schicken`,
    handy: 'Claude öffnet sich in der Cloud, zum Ausprobieren. Die anderen öffnen sich nur am Rechner.',
  },
  auftrag: {
    titel: 'Ausprobieren',
    id: 'ausprobieren',
    gruppe: 'KI-Agenten öffnen',
    satz: 'Klick auf deinen KI-Agenten. Er öffnet sich mit dem fertigen',
    wort: 'Prompt',
    kopieren: 'Prompt kopieren',
    handy: 'Am Handy öffnet sich nur Claude. Es läuft dort in der Cloud und ist zum Ausprobieren gedacht. Du brauchst ein bezahltes Claude-Abo und ein GitHub-Konto.',
    reihe: 'Funktioniert mit',
    rechner: 'Mit echten Belegen und den anderen Agenten geht es am Rechner. Schick dir die Seite und öffne sie dort.',
    senden: 'An deinen Rechner schicken',
    /** Das liest das Skript der Seite aus dem HTML, in dieser Reihenfolge. */
    meldungen: {
      kopiert: 'kopiert',
      markiert: 'Der Text ist markiert. Kopier ihn mit Strg+C oder ⌘C.',
      offen: 'Öffnet sich NAME? Dann lies den Prompt und schick ihn ab.',
      schon: 'Sonst füg ihn selbst ein, er ist schon kopiert.',
      hier: 'Sonst kopier ihn von hier.',
      unter: 'Sonst kopier ihn unter',
    },
  },
  markdown: { seite: 'Seite', prompt: 'Gib diesen Prompt einem KI-Agenten, der Dateien lesen und Befehle ausführen darf:' },
}

/** Auf der englischen Seite führt alles außer GitHub zu deutschen Seiten, und das steht dabei. */
const en: typeof de = {
  start: '/en',
  locale: 'en_US',
  bild: 'Next to it, a drawing of a beer coaster with a short sum on it.',
  sprung: 'Skip to content',
  menue: 'Main menu',
  ratgeber: 'Guides (German)',
  vorlagen: 'Templates (German)',
  fristen: 'Deadlines (German)',
  hinweis: 'A tool for doing it yourself. It is not tax advice.',
  grenzen: { text: 'Limits', id: 'limits' },
  warum: 'Why steuer.so (German)',
  gestaltung: 'Design (German)',
  impressum: 'Legal notice (German)',
  datenschutz: 'Privacy (German)',
  kopf: {
    starten: 'Start with your AI agent',
    oeffnen: (name) => `Open in ${name}`,
    schicken: (name) => `${name} opens on a computer: send this page there`,
    handy: 'Claude opens in the cloud, to try it out. The others only open on a computer.',
  },
  auftrag: {
    titel: 'Try it',
    id: 'try-it',
    gruppe: 'Open an AI agent',
    satz: 'Click your AI agent. It opens with a ready-made',
    wort: 'prompt',
    kopieren: 'Copy prompt',
    handy: 'On a phone, only Claude opens. It runs in the cloud there and is meant for trying things out. You need a paid Claude plan and a GitHub account.',
    reihe: 'Works with',
    rechner: 'For real receipts and the other agents, use a computer. Send yourself this page and open it there.',
    senden: 'Send to your computer',
    meldungen: {
      kopiert: 'copied',
      markiert: 'The text is selected. Copy it with Ctrl+C or ⌘C.',
      offen: 'Did NAME open? Then read the prompt and send it.',
      schon: 'If it did not, paste the prompt yourself. It is already copied.',
      hier: 'If it did not, copy the prompt from here.',
      unter: 'If it did not, copy the prompt under',
    },
  },
  markdown: { seite: 'Page', prompt: 'Give this prompt to an AI agent that can read files and run commands:' },
}

export const texte = { de, en }
