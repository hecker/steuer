---
version: alpha
name: steuer.so
description: Ruhig wie eine kurze Rechnung auf Papier. Weiße oder fast schwarze Fläche, Haarlinien, wenig Text.
colors:
  primary: "{colors.light.text}"
  light:
    grund: "#ffffff"
    text: "#1b1b1f"
    leise: "#66666f"
    linie: "#e6e6ea"
    akzent: "#3150c8"
    strich: "#93939c"
    strich-leise: "#d6d6dc"
    kontur: "#1b1b1f"
  dark:
    grund: "#0b0c0e"
    text: "#e6e7eb"
    leise: "#9598a1"
    linie: "#24262a"
    akzent: "#7599fb"
    strich: "#7f8596"
    strich-leise: "#3a3f4b"
    kontur: "#c4c8d2"
typography:
  text:
    fontFamily: Geist, system-ui, sans-serif
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.6
  neben:
    fontFamily: Geist, system-ui, sans-serif
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.4
  klein:
    fontFamily: Geist, system-ui, sans-serif
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.4
  h2:
    fontFamily: Geist, system-ui, sans-serif
    fontSize: 20px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: -0.01em
  sm:
    h1:
      fontFamily: Geist, system-ui, sans-serif
      fontSize: 34px
      fontWeight: 500
      lineHeight: 1.1
      letterSpacing: -0.025em
    start:
      fontFamily: Geist, system-ui, sans-serif
      fontSize: 32px
      fontWeight: 500
      lineHeight: 1.06
      letterSpacing: -0.035em
  lg:
    h1:
      fontFamily: Geist, system-ui, sans-serif
      fontSize: 48px
      fontWeight: 500
      lineHeight: 1.1
      letterSpacing: -0.025em
    start:
      fontFamily: Geist, system-ui, sans-serif
      fontSize: 72px
      fontWeight: 500
      lineHeight: 1.02
      letterSpacing: -0.04em
spacing:
  a1: 4px
  a2: 8px
  a3: 16px
  a4: 24px
  seite: 992px
  lesen: 640px
  sm:
    luft: 32px
  lg:
    luft: 44px
rounded:
  radius: 12px
  radius-klein: 6px
motion:
  schnell:
    duration: 150ms
    timingFunction: ease-out
  ruhig:
    duration: 300ms
    timingFunction: ease-out
components:
  seite:
    backgroundColor: "{colors.light.grund}"
    textColor: "{colors.light.text}"
    typography: "{typography.text}"
  seite-dunkel:
    backgroundColor: "{colors.dark.grund}"
    textColor: "{colors.dark.text}"
  nebentext:
    backgroundColor: "{colors.light.grund}"
    textColor: "{colors.light.leise}"
  nebentext-dunkel:
    backgroundColor: "{colors.dark.grund}"
    textColor: "{colors.dark.leise}"
  download:
    backgroundColor: "{colors.light.grund}"
    textColor: "{colors.light.akzent}"
  download-dunkel:
    backgroundColor: "{colors.dark.grund}"
    textColor: "{colors.dark.akzent}"
  knopf:
    backgroundColor: "{colors.light.grund}"
    textColor: "{colors.light.text}"
    typography: "{typography.neben}"
    rounded: "{rounded.radius}"
    padding: 8px 16px
    height: 44px
  knopf-voll:
    backgroundColor: "{colors.light.text}"
    textColor: "{colors.light.grund}"
    typography: "{typography.neben}"
    rounded: "{rounded.radius}"
    padding: 8px 16px
    height: 44px
  knopf-voll-dunkel:
    backgroundColor: "{colors.dark.text}"
    textColor: "{colors.dark.grund}"
  trennlinie:
    backgroundColor: "{colors.light.linie}"
    height: 1px
  trennlinie-dunkel:
    backgroundColor: "{colors.dark.linie}"
    height: 1px
---

# Gestaltung von steuer.so

Mit dieser Datei kann ein KI-Agent eine Seite, ein Bild oder ein PDF bauen, das zu steuer.so passt. Oben stehen die Werte, hier das Warum und die Regeln. Die Überschriften sind englisch, weil das [Format](https://github.com/google-labs-code/design.md) sie so vorgibt. Ansehen und herunterladen: <https://steuer.so/design>

## Overview

Alles sieht aus wie eine kurze Rechnung auf Papier: ruhig und knapp. Die meisten lesen am Handy, deshalb dort zuerst ansehen, hell und dunkel.

- **Name:** steuer.so, immer klein, auch am Satzanfang und in Überschriften. Der Befehl heißt `steuern`.
- **Schriftzug:** der Name in Geist 500, in Textfarbe. Auf der Website steht kein Zeichen davor.
- **Zeichen:** drei gestapelte Bierdeckel. Auf der Website nur als Favicon und App-Symbol.
- **Bierdeckel:** das Bild der Marke, in dünnen Linien gezeichnet, mit einer kurzen Rechnung. Er steht auf der Startseite und in Vorschaubildern.
- **Dateien:** `https://steuer.so/marke/NAME-hell.svg` für hellen Grund, `-dunkel` für dunklen, auch als `.png`. NAME ist `zeichen`, `schriftzug` oder `bierdeckel`. Farben, Form und Seitenverhältnis bleiben, wie sie sind.
- **Nutzung:** Wer über steuer.so schreibt, darf Name und Zeichen dafür nutzen, aber nicht so, als käme das eigene Angebot von uns. Für alles andere gilt die [Lizenz](https://github.com/hecker/steuer/blob/main/LICENSE.md).

## Colors

Schwarz, Weiß und Grau. Blau ist die Tinte auf dem Deckel und sonst nur für Downloads, Fokus und den Zustand unter der Maus da. `light` und `dark` haben dieselben Rollen, das Gerät wählt.

- `grund`: Fläche. `text`: Schrift und gefüllter Knopf. `leise`: Nebentext.
- `linie`: Trennlinien und Rahmen.
- `akzent`: Blau.
- `strich`: Zeichnung, Unterstreichung, Rand von Knöpfen. `strich-leise`: feine Linien der Zeichnung. `kontur`: Rand des Deckels.

## Typography

Nur [Geist](https://fonts.google.com/specimen/Geist), frei unter der SIL Open Font License. 400 für Text, 500 für Überschriften und Fettes. Nichts kursiv, keine Großbuchstaben zur Zierde. Zahlen in Tabellen sind gleich breit (`tabular-nums`).

`h1` und `start` (nur Startseite) wachsen fließend von `sm` bis `lg`. Keine Schrift unter 13 px.

## Layout

- Eine Spalte am Handy. Ab 896 px zwei, 1 zu 2: links die Überschrift des Abschnitts, rechts der Inhalt.
- `seite` ist die größte Breite, `lesen` die größte für Text, am Rand bleiben 24 px.
- `luft` steht über und unter jeder Trennlinie. `a1` bis `a4` trennen alles andere.

**Bild** (1200 × 630): weißer Grund, links 80 px Rand, oben und unten 64. Links oben der Schriftzug in 32 px, darunter ein kurzer Satz in 54 bis 66 px, rechts der Bierdeckel. Sonst nichts.

**PDF:** A4, weiß, Rand links 25 mm, rechts und oben 20, unten 22. Helle Farben, nur Nebentext (`#55555e`) und Linien (`#c8c8ce`) sind auf Papier dunkler, damit sie im Druck zu sehen sind. Das gilt auch für Word, Excel und gedruckte Seiten. Text in 10 pt, nichts unter 8 pt. Getrennt wird mit Linien.

## Elevation & Depth

Keine Schatten, keine Verläufe. Linie und Abstand trennen, nicht Kästen oder Flächen.

## Shapes

`radius` für Knöpfe und Bilder, `radius-klein` für kleine Hinweise. Papier ist eckig, auch das Blatt einer Vorlage.

## Motion & Micro-interaction

Nur als Antwort auf eine Handlung: `schnell` unter der Maus, `ruhig` für den Haken nach dem Kopieren. Ausnahme ist der Bierdeckel, dessen Rechnung beim Laden geschrieben wird. `prefers-reduced-motion` gilt immer.

## Voice & Content Strategy

- Du, kurze Sätze, Alltagswörter. Zuerst die Antwort, dann die Bedingung.
- Keine Werbung, keine Ausrufezeichen, keine Angst. Grenzen offen nennen, auch dass es keine Steuerberatung ist.
- „Code auf GitHub“, nicht „Open Source“.
- Ein Knopf sagt, was passiert: „An deinen Rechner schicken“, nicht „OK“.
- Beträge wie 1.234,56 €, Tage wie 12. Oktober 2026. Beispiele sind immer erfunden, und das steht dabei.

## Components

Alle Werte stehen als CSS-Variablen gleichen Namens in `web/src/styles/global.css`, Schriftgrößen mit `--schrift-` davor.

| Baustein | Wofür |
| --- | --- |
| `Seitenkopf.astro` | Überschrift und Einleitung jeder Seite außer der Startseite. `rueckweg` nur auf Unterseiten, nur eine Ebene. |
| `Abschnitt.astro` | Überschrift links, Inhalt rechts. Text aus Markdown (`.text`) sieht genauso aus. |
| `Links.astro` (`.punkte`) | Links ohne Erklärung: Quellen, Weiterlesen |
| `.paare` | Name und kurze Erklärung |
| `.liste` | Übersicht von Seiten, je Eintrag eine Linie |
| `table` in `.rollen` | Zahlen und Vergleiche. Im Ratgeber kommt der Rahmen von selbst dazu. |
| `.knopf`, `.knopf.voll` | Etwas auslösen. Rand in `strich`. Zu einer anderen Seite führt ein Link. |
| `.leise`, `.hinweis`, `.meldung` | Nebentext, kleiner Hinweis, Rückmeldung nach einem Klick |
| `.verweis` | Download |

## Do's and Don'ts

- Erst einen vorhandenen Baustein nehmen. Ein neuer lohnt sich ab der zweiten Stelle.
- Text mit mindestens 4,5:1 Kontrast, hell und dunkel.
- Ein gefüllter Knopf höchstens einmal je Seite.
- Tabellen haben bis 512 px Breite die Schrift `neben`, darüber `text`. Passt eine nicht, rollt sie zur Seite, kleiner wird sie nicht.
- Was man am Handy antippt, ist allein stehend mindestens 44 px hoch. In Listen vergrößert ein Innenabstand die Fläche.
- Links sind unterstrichen, außer in Kopf und Fuß. Im Kopf ist nur der aktive Menüpunkt unterstrichen.
- Keine Fotos, Symbole oder Verläufe zur Zierde. Die Karikatur gehört nur auf `/warum`.
