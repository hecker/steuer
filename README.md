# steuern: Umsatzsteuer-Voranmeldung und EÜR mit KI-Agent selber machen

**steuern** ist ein Werkzeug für Selbstständige und kleine Firmen in Deutschland. Dein KI-Agent liest deine Belege, fragt nach und führt dich durch „Mein ELSTER“, gerechnet wird in festem, getestetem Code. Heute geht das für die Umsatzsteuer-Voranmeldung, die Einnahmenüberschussrechnung (EÜR) und den Jahresabschluss einer kleinen Holding, jeweils für 2025 und 2026. Andere Bilanzen und die Einkommensteuer gehen noch nicht, und abgeben musst du immer selbst.

Ein Werkzeug zum Selbermachen, keine Steuerberatung. Website: <https://steuern.dev>

**In English:** *steuern* helps freelancers and small businesses in Germany prepare their own German tax filings: the advance VAT return (Umsatzsteuer-Voranmeldung), the cash-based profit statement (EÜR) and the annual accounts of a small holding company (GmbH or UG) for 2025 and 2026. It combines agent skills in the open [Agent Skills](https://agentskills.io) format with a tested TypeScript calculation engine, so the AI agent never does the maths. It does not submit anything to the tax office, and all documentation is in German.

## Was geht heute?

| | Für wen | Jahre |
| --- | --- | --- |
| **Umsatzsteuer-Voranmeldung** | Einzelunternehmen, Freiberufler, UG, GmbH, Kleinunternehmer | 2025, 2026 |
| **EÜR** (Gewinn für das Finanzamt) | Einzelunternehmen und Freiberufler | 2025, 2026 |
| **Jahresabschluss kleine Holding** mit Körperschaft- und Gewerbesteuer | GmbH und UG mit Beteiligungen, einem Gesellschafter, ohne Angestellte und Umsätze | 2025, 2026 |

Bei Voranmeldung und EÜR bekommst du jede Zahl mit Zeile und Kennzahl des amtlichen Formulars. Bei der Holding sind die meisten Zeilen noch nicht geprüft und stehen als „offen“ da. Fälle, die das Programm nicht kennt, brechen mit einer Meldung ab.

## Installation

Du brauchst [Node.js](https://nodejs.org) ab Version 22.18, [Git](https://git-scm.com), [pnpm](https://pnpm.io/installation) und einen KI-Agenten auf deinem Rechner. pnpm richtet das Programm ein: Fehlt es, gib einmal `npx get-pnpm` im Terminal ein und öffne danach ein neues Fenster.

```sh
git clone https://github.com/hecker/steuern.git
cd steuern
pnpm install
```

## Schnellstart mit der Beispielfirma

Alle Zahlen darin sind erfunden.

```sh
pnpm steuern pruefen beispiel/atelier-2025.json
pnpm steuern ustva beispiel/atelier-2025.json --zeitraum 2025-Q1
pnpm steuern euer beispiel/atelier-2025.json
pnpm steuern holding beispiel/holding-2026.json
```

Die Voranmeldung ergibt 114,50 €, die EÜR einen Gewinn von 14.979,34 €, die Holding einen Jahresüberschuss von 80.528,37 €. Der Rechenweg steht in [`beispiel/`](beispiel/README.md).

### Mit deinem KI-Agenten

Starte den Agenten im Ordner `steuern` und schreib:

```text
Zeig mir mit der Beispielfirma die Umsatzsteuer-Voranmeldung für das 1. Quartal 2025.
Mach mir mit der Beispielfirma die EÜR für 2025.
Zeig mir mit der Beispielholding den Jahresabschluss 2026.
```

**Getestet** am 31.12.2026 mit den Skills für Voranmeldung und EÜR und der Beispielfirma, dazu mit erfundenen Belegen, bei denen Angaben fehlten:

| Agent | Starten | Skill direkt aufrufen |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/skills) 2.1 | `claude` | `/umsatzsteuer-voranmeldung` oder `/euer` |
| [Grok Build](https://docs.grok.com/build/features/skills-plugins-marketplaces) (Terminal) 1.0 | `grok`, dann dem Ordner vertrauen | `/umsatzsteuer-voranmeldung` oder `/euer` |
| [Antigravity CLI](https://antigravity.google/docs/skills/) 1.6 | `agy` | `/umsatzsteuer-voranmeldung` oder `/euer` |

**Sollte gehen**, laut Dokumentation der Anbieter, von uns nicht getestet:

| Agent | Skill direkt aufrufen |
| --- | --- |
| [Codex](https://learn.chatgpt.com/docs/build-skills) | `$umsatzsteuer-voranmeldung` oder `$euer` |
| [Cursor](https://cursor.com/docs/context/skills) (Agents Window) | `/` und dann den Namen suchen |
| [GitHub Copilot](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills) | `/umsatzsteuer-voranmeldung` oder `/euer` |
| [Gemini CLI](https://geminicli.com/docs/cli/skills/) | Wunsch beschreiben, der Agent wählt selbst |
| [OpenCode](https://opencode.ai/docs/skills/) | `@umsatzsteuer-voranmeldung` oder `@euer` |

Der Skill für die Holding heißt `jahresabschluss-holding`. Getestet ist er bisher nur mit Claude Code, an einer erfundenen Holding mit Dividende und Rechnungen aus dem Ausland.

**Anderer Agent?** Er muss Dateien lesen und Befehle ausführen können. Schreib ihm: „Lies `AGENTS.md` und folge der Anleitung.“

## Umsatzsteuer-Voranmeldung oder EÜR mit eigenen Zahlen

1. Lege einen Ordner **außerhalb** dieses Projekts an, z. B. `~/Steuern/2026/`. Dort kommen Belege und Kontoauszüge hinein.
2. Starte deinen Agenten im Ordner `steuern` und sag, was du brauchst: „Bereite meine Umsatzsteuer-Voranmeldung für März 2026 vor. Meine Unterlagen liegen in ~/Steuern/2026.“
3. Der Agent fragt nach, was fehlt, und legt deine Buchungsdatei in deinem Ordner an. Das Format steht in [`docs/buchungsdatei.md`](docs/buchungsdatei.md).
4. Prüfe das Ergebnis und trag es mit seiner Hilfe in „Mein ELSTER“ ein. Den Knopf zum Versenden drückst du.

Für den Jahresabschluss einer Holding geht es genauso. Das Format steht in [`docs/holdingdatei.md`](docs/holdingdatei.md).

**Datenschutz:** Das Rechenprogramm läuft nur auf deinem Rechner. Was der Agent liest, also auch deine Belege, geht an den Anbieter des Agenten. Lies vorher, was er damit macht. Willst du das nicht, schreib die Buchungsdatei von Hand und nutze nur die Befehle oben.

## Deine Zahlen im Browser ansehen

```sh
pnpm app --beispiel      # erfundenes Fotostudio
pnpm app ~/Steuern       # dein Ordner
```

Die App zeigt, was als Nächstes bis wann zu tun ist, die Umsatzsteuer je Zeitraum, Einnahmen, Ausgaben und Gewinn. Jede Zahl lässt sich bis zu den einzelnen Buchungen und ihren Belegen aufklappen. Außerdem siehst du, was fehlt oder unklar ist.

Sie läuft nur auf deinem Rechner, holt nichts aus dem Internet, ändert keine Datei und sendet nichts. Sie liest dieselben Dateien wie dein Agent, der auch ohne die App arbeitet. Belege öffnen und Buchungen erfassen kann sie noch nicht. Für Holdings zeigt sie Fristen, Steuern, Bilanz und Gewinn und Verlust.

## Häufige Fragen

### Kann ich die Umsatzsteuer-Voranmeldung selber machen?

Ja. Du brauchst ein Konto bei [ELSTER](https://www.elster.de), deine Rechnungen und den Kontoauszug. Dieses Werkzeug rechnet die Kennzahlen aus und der Agent zeigt dir, wo sie hingehören.

### Bis wann muss die Voranmeldung beim Finanzamt sein?

Bis zum 10. Tag nach Ende des Monats oder Quartals. Alle Tage stehen in den Übersichten für [2026](docs/steuerwissen/umsatzsteuer-voranmeldung-frist-2026.md) und [2025](docs/steuerwissen/umsatzsteuer-voranmeldung-frist-2025.md).

### Kann ich damit eine EÜR erstellen?

Ja, wenn du ein Einzelunternehmen hast oder Freiberufler bist. Nicht abgedeckt sind zum Beispiel Autos im Betrieb und ein eigenes Arbeitszimmer.

### Was ist mit Laptop und Handy, die ich auch privat nutze?

Das geht, auch der Handyvertrag. Du nennst den betrieblichen Anteil, das Programm teilt Kosten und Vorsteuer. Bei der Umsatzsteuer hast du für Geräte zwei Wege. [So funktioniert es](docs/steuerwissen/laptop-handy-privat-und-geschaeftlich-2026.md).

### Schickt das Programm etwas an ELSTER oder das Finanzamt?

Nein. Es hat keine Verbindung zu ELSTER. Du trägst die Werte selbst ein und sendest selbst.

### Rechnet die KI meine Steuern aus?

Nein. Der Agent ordnet Belege zu und erklärt. Jede Zahl im Ergebnis kommt aus Code mit Tests, deren Ergebnisse von Hand nachgerechnet sind. Prüfen solltest du trotzdem: Ordnet der Agent einen Beleg falsch zu, stimmt auch das Ergebnis nicht.

### Geht das auch für eine GmbH, UG oder Holding-GmbH?

Die Umsatzsteuer-Voranmeldung geht für jede GmbH und UG. Den Jahresabschluss mit Bilanz, Körperschaft- und Gewerbesteuer gibt es nur für kleine Holdings:

- ein Gesellschafter, keine Angestellten, keine eigenen Umsätze, volles Kalenderjahr
- Beteiligungen nur an Kapitalgesellschaften in Deutschland, dazu Darlehen, Wandeldarlehen und SAFEs
- Rechnungen aus dem Ausland, z. B. von Bank oder Software, mit der Umsatzsteuer nach § 13b UStG
- kleine Rechnungen über den Jahreswechsel, steuerlich verteilt oder sofort abgezogen
- keine Zahlungsprobleme, keine Umwandlung, keine Organschaft

SAFEs und Wandlungen sind steuerlich nicht abschließend geklärt. Das Programm rechnet dort nur mit einer Annahme, die du selbst wählst. Die E-Bilanz nimmt „Mein ELSTER“ nicht an, dafür brauchst du ein eigenes Programm. Unsere Saldenliste dafür ist noch nicht mit einem solchen Programm ausprobiert.

Noch hat keine Steuerberatung das Holding-Modul gegengelesen. Lass deinen ersten echten Abschluss prüfen.

### Was kostet das?

Für deine eigenen Zwecke nichts, auch in der eigenen Firma. Der KI-Agent kann etwas kosten, das hängt vom Anbieter ab.

## Steuerwissen zum Nachlesen

Kurze Antworten mit amtlicher Quelle und Prüfdatum: [alle Themen](docs/steuerwissen/README.md). Zum Beispiel:

- [Wie hoch ist die Kleinunternehmer-Grenze 2026?](docs/steuerwissen/kleinunternehmer-grenze-2026.md)
- [Ausländische Rechnung ohne Umsatzsteuer: Was muss ich melden?](docs/steuerwissen/umsatzsteuer-auslaendische-rechnungen-13b-2026.md)
- [Anlage EÜR 2026: Welche Ausgabe gehört in welche Zeile?](docs/steuerwissen/anlage-euer-zeilen-kennzahlen-2026.md)
- [Laptop oder Handy auch privat genutzt: Was kann ich 2026 absetzen?](docs/steuerwissen/laptop-handy-privat-und-geschaeftlich-2026.md)
- [Wie hoch ist die GWG-Grenze 2026?](docs/steuerwissen/gwg-grenze-geringwertige-wirtschaftsgueter-2026.md)

## Was geht nicht?

Kennt das Programm einen Fall nicht, bricht es ab. Es kann aber nicht wissen, was du ihm nicht sagst. Nicht unterstützt sind unter anderem:

- Autos und Fahrräder im Betrieb, häusliches Arbeitszimmer, Verpflegungspauschalen
- Software aus dem Ausland, die du auch privat nutzt
- Verkauf von Anlagegütern, Sonderabschreibungen, Gebäude
- Einfuhrumsatzsteuer, Verkauf an Privatkunden im EU-Ausland (OSS), Umsätze zu 0 %, Differenzbesteuerung
- Zusammenfassende Meldung, Antrag auf Dauerfristverlängerung, Umsatzsteuer-Jahreserklärung
- Bilanz, Körperschaft- und Gewerbesteuer außerhalb der kleinen Holding, Einkommensteuer
- Holding mit mehreren Gesellschaftern, Angestellten, eigenen Umsätzen, Beteiligungen im Ausland oder in der Krise
- Personengesellschaften, Wechsel der Besteuerung während des Jahres

EÜR und Holding nennen ihre Lücken am Ende jeder Ausgabe.

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `packages/rechenkern` | Rechenregeln, ohne Netz, Dateizugriff und KI |
| `packages/rechenkern/wissen` | [Steuersätze, Grenzen und Formularzeilen](packages/rechenkern/wissen/README.md) mit Quelle und Prüfdatum |
| `packages/app` | App zum Ansehen im Browser |
| `packages/cli` | die Befehle von oben |
| `.agents/skills` | Anleitungen für KI-Agenten im offenen Format |
| `beispiel` | erfundene Firmen |
| `holding` | Steuerregeln für Holdings, Musterlösung und Bauplan |
| `docs` | Format der Buchungsdatei und der Holdingdatei, Steuerwissen, [Konzept für ein lokales Programm](docs/lokales-programm.md) |

## Mitmachen

Fehler melden, eine veraltete Regel nennen, Text oder Code verbessern: So geht es in [CONTRIBUTING.md](CONTRIBUTING.md). Bitte nie echte Belege, Steuernummern oder Firmenzahlen posten.

Geplant sind Bescheidprüfung und Offenlegung.

## Lizenz

[PolyForm Shield 1.0.0](LICENSE.md): Du darfst den Quellcode für eigene Zwecke nutzen und ändern, auch in der eigenen Firma. Ein Konkurrenzprodukt darfst du daraus nicht machen. Der Projektinhaber darf das Projekt auch selbst kommerziell anbieten.
