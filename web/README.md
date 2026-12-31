# Website steuern.dev

Statische Seite mit Astro. Skripte gibt es nur auf der Startseite, für die Figur und den Knopf zum Kopieren, und auf `/warum` für die Karikatur. Ohne JavaScript bleibt das Ruhebild stehen, der Knopf und die Karikatur fehlen. Eigenes `package.json`, eigener pnpm-Arbeitsbereich und eigenes Lockfile, damit niemand für das Rechenprogramm die Pakete der Website installieren muss.

```sh
cd web
pnpm install
pnpm dev      # Entwicklung
pnpm check    # Typprüfung
pnpm build    # Ausgabe in dist/
pnpm test     # Kopfbereich in Chromium, WebKit und Firefox, dazu Raster und Größe jeder Seite, braucht dist/ und einmal: pnpm playwright install
```

- **GitHub-Links:** `githubSichtbar` in `src/config.ts` blendet alle Verweise auf den Quellcode ein oder aus.
- **Fristen:** stehen in `src/lib/fristen.ts`. Wochenenden und bundesweite Feiertage werden dort verrechnet. Für ein neues Jahr Termine, Feiertage und Gesetzestexte neu prüfen.
- **Ratgeber:** je eine Datei in `src/content/ratgeber/`, Felder in `src/content.config.ts`. Nach einer inhaltlichen Änderung `geaendert` setzen, `geprueft` nur nach erneutem Lesen aller Quellen. Beispielzahlen mit dem Rechenkern nachrechnen.
- **Auftrag für KI-Agenten:** Der Text steht nur in `src/lib/auftrag.txt`. Startseite und `llms.txt` der Website lesen ihn beim Bauen, README und `llms.txt` im Hauptordner bekommen ihn mit `pnpm wissen`. Einzelheiten für Agenten gehören in `AGENTS.md`. Nach einer Änderung mit echten Agenten in leeren Ordnern testen.
- **Links zu den Agenten:** Sie stehen in `src/lib/agenten.ts`, je mit der Doku des Anbieters. Rein kommt nur, was am Rechner arbeitet, den Text offiziell vorausfüllt und nicht von allein abschickt. Die Zeichen sind eigene: Anthropic, OpenAI und Microsoft erlauben ihre Logos nicht ohne Freigabe oder umgefärbt.
- **Bild der App:** Die Bilder in `src/bilder/` zeigen `pnpm app --beispiel` bei 640 und 342 px Breite in doppelter Auflösung, je einmal hell und dunkel. Geladen wird nur das passende. Nach sichtbaren Änderungen an der App neu aufnehmen.
- **Suche und KI:** `src/lib/seiten.ts` enthält Titel, Beschreibungen und Änderungsdaten der festen Seiten. Daraus und aus den Ratgebern entstehen beim Bauen `sitemap.xml`, `llms.txt`, die strukturierten Daten und die Vorschaubilder (`src/pages/vorschau/`). Strukturierte Daten nur für Angaben, die auch sichtbar auf der Seite stehen.
- **Farben:** Acht Rollen je Modus oben in `src/styles/global.css`, sonst keine Farbwerte im CSS. `test/farben.test.ts` prüft Kontrast, fremde Farben und das Umschalten bei offener Seite.
- **Raster und Größe:** `test/seiten.test.ts` misst auf jeder Seite linke Kante, Spalten, Abstände und Überschriften bei fünf Breiten, dazu Größe, Zahl der Dateien und Verschiebungen beim Laden. Die Grenzen stehen im Test. `ZEIGEN=1 pnpm test seiten` zeigt die Werte.
- **Vorlagen:** Sobald es `src/pages/vorlagen` gibt, erscheint der Link in der Fußzeile von selbst.
- **Hosting:** Cloudflare Workers mit statischen Dateien (`wrangler.jsonc`), nur von Hand nach `pnpm build`. `pnpm wrangler deploy` stellt die Seite unter steuern.dev live, eine Vorschau geht nur mit `pnpm wrangler deploy --env vorschau --name <name>`. Das Cloudflare-Konto steht nicht im Repo: Vor dem Deploy die Umgebungsvariable `CLOUDFLARE_ACCOUNT_ID` setzen, die ID zeigt `pnpm wrangler whoami`. Auf `workers.dev` sendet `public/_headers` immer `noindex`. Die `Content-Security-Policy` dort lässt nur eigene Dateien zu.
- **Figur:** Glas, Deckel und Tresen in `src/lib/kopf/`. Der Deckel dreht sich nur bei Klick, Tipp, Enter oder Leertaste, `test/deckel.test.ts` zählt die Drehungen. `LANG_FAELLE=1 pnpm test` prüft die langen Fälle, zum Beispiel 60 Sekunden Ruhe. Gezeichnet mit dem Kern von [Hairline](https://github.com/lucasmarkes/hairline) (MIT), siehe `src/hairline/`.
- **Karikatur:** `src/components/Karikatur.astro` und `src/lib/karikatur.ts`, eigene Zeichnung ohne Foto oder fremde Vorlage. Sie gehört nur in den Absatz über die Bierdeckel-Idee auf `/warum`: nicht auf die Startseite, in Vorschaubilder oder Werbung, ohne Worte in seinem Namen und ohne Partei. `test/karikatur.test.ts` prüft Maus, Tastatur und Tipp.
