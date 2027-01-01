# Website steuer.so

Statische Seite mit Astro. Skripte gibt es auf der Startseite für die Figur und den Knopf zum Kopieren, auf `/warum` für die Karikatur und auf jeder Seite für die Frage zur Statistik. Ohne JavaScript bleibt das Ruhebild stehen, Knopf, Karikatur und Statistik fehlen. Eigenes `package.json`, eigener pnpm-Arbeitsbereich und eigenes Lockfile, damit niemand für das Rechenprogramm die Pakete der Website installieren muss.

```sh
cd web
pnpm install
pnpm dev      # Entwicklung
pnpm check    # Typprüfung
pnpm build    # Ausgabe in dist/
pnpm test     # Kopfbereich in Chromium, WebKit und Firefox, dazu Raster und Größe jeder Seite, braucht dist/ und einmal: pnpm playwright install
```

- **Adresse:** Name und Adresse stehen in `src/adresse.ts`. Was sie nicht von dort lesen kann (`public/_headers`, `wrangler.jsonc`, Skills, README, Lizenz), prüft `scripts/adresse.test.ts` im Hauptordner. Die früheren Adressen leiten mit 301 um, eingerichtet in Cloudflare.
- **GitHub-Links:** `githubSichtbar` in `src/config.ts` blendet alle Verweise auf den Quellcode ein oder aus.
- **Fristen:** stehen in `src/lib/fristen.ts`. Wochenenden und bundesweite Feiertage werden dort verrechnet. Für ein neues Jahr Termine, Feiertage und Gesetzestexte neu prüfen.
- **Ratgeber:** je eine Datei in `src/content/ratgeber/`, Felder in `src/content.config.ts`. Nach einer inhaltlichen Änderung `geaendert` setzen, `geprueft` nur nach erneutem Lesen aller Quellen. Beispielzahlen mit dem Rechenkern nachrechnen. `lage` ordnet den Artikel einer Lebenslage aus `src/lib/lagen.ts` zu, ab drei Artikeln bekommt sie eine eigene Seite. „Weiterlesen“ entsteht aus `stichworte`, Quellen und Links im Text (`src/lib/verwandt.ts`), deshalb vorhandene Stichworte wiederverwenden: `grep -h ^stichworte src/content/ratgeber/*.md`.
- **Prompt für KI-Agenten:** Der Text steht nur in `src/lib/auftrag.txt`. Startseite und `llms.txt` der Website lesen ihn beim Bauen, README und `llms.txt` im Hauptordner bekommen ihn mit `pnpm wissen`. Einzelheiten für Agenten gehören in `AGENTS.md`. Nach einer Änderung mit echten Agenten in leeren Ordnern testen. Fürs Handy gibt es `src/lib/auftrag-handy.txt`, weil die Sitzung dort in der Cloud läuft.
- **Links zu den Agenten:** Sie stehen in `src/lib/agenten.ts`, je mit der Doku des Anbieters. Rein kommt nur, was am Rechner arbeitet, den Text offiziell vorausfüllt und nicht von allein abschickt. Kopf und Abschnitt „Ausprobieren“ nutzen dieselbe Liste. Am Handy öffnet nur, wofür `handy` eine dokumentierte Adresse nennt, sonst wird die Seite an den Rechner geschickt. Die Logos stehen mit Quelle in `src/lib/logos.ts`. Sie gehören den Anbietern, siehe `public/lizenzen.txt`.
- **Bild der App:** Die Bilder in `src/bilder/` zeigen `pnpm app --beispiel` bei 640 und 342 px Breite in doppelter Auflösung, je einmal hell und dunkel. Geladen wird nur das passende. Nach sichtbaren Änderungen an der App neu aufnehmen.
- **Suche und KI:** `src/lib/seiten.ts` enthält Titel, Beschreibungen und Änderungsdaten der festen Seiten. Daraus und aus den Ratgebern entstehen beim Bauen `sitemap.xml`, `llms.txt`, die strukturierten Daten und die Vorschaubilder (`src/pages/vorschau/`). Strukturierte Daten nur für Angaben, die auch sichtbar auf der Seite stehen. `test/suche.test.ts` prüft Verweise, Daten und Texte aller Seiten.
- **Markdown:** Beim Bauen entsteht neben jeder Seite für Suchmaschinen derselbe Text als `.md` (`src/lib/alsMarkdown.ts`). `public/_headers` nennt dafür die Seite als Original. Eine `llms-full.txt` gibt es nicht: Mit allen Ratgebern wäre sie für die meisten KI-Dienste zu lang.
- **IndexNow:** `pnpm indexnow` nach dem Bauen und vor dem Veröffentlichen merkt sich, welche Texte neu, geändert oder weg sind. `pnpm indexnow --senden` danach meldet genau diese Adressen an Bing und Dienste, die Bing nutzen. Nach einem Umzug auf eine neue Adresse einmal `pnpm indexnow --alle` statt des Vergleichs. Der Schlüssel in `public/` ist öffentlich, er belegt nur, dass die Meldung von der Website kommt.
- **Farben:** Acht Rollen je Modus oben in `src/styles/global.css`, sonst keine Farbwerte im CSS. `test/farben.test.ts` prüft Kontrast, fremde Farben und das Umschalten bei offener Seite.
- **Raster und Größe:** `test/seiten.test.ts` misst auf jeder Seite linke Kante, Spalten, Abstände und Überschriften bei fünf Breiten, dazu Größe, Zahl der Dateien und Verschiebungen beim Laden. Die Grenzen stehen im Test. `ZEIGEN=1 pnpm test seiten` zeigt die Werte.
- **Vorlagen:** Sobald es `src/pages/vorlagen` gibt, erscheint der Link in der Fußzeile von selbst.
- **Hosting:** Cloudflare Workers mit statischen Dateien (`wrangler.jsonc`), nur von Hand nach `pnpm build`. `pnpm wrangler deploy` stellt die Seite unter steuer.so live, eine Vorschau geht nur mit `pnpm wrangler deploy --env vorschau --name <name>`. Das Cloudflare-Konto steht nicht im Repo: Vor dem Deploy die Umgebungsvariable `CLOUDFLARE_ACCOUNT_ID` setzen, die ID zeigt `pnpm wrangler whoami`. Auf `workers.dev` sendet `public/_headers` immer `noindex`. Die `Content-Security-Policy` dort lässt nur eigene Dateien zu.
- **Statistik:** PostHog in der EU, nur nach einem Ja und nur auf der Website, nie in App oder Programm.
  - `src/lib/statistik/wahl.ts` kennt die Entscheidung. Ohne Ja lädt kein Skript, und der Worker (`src/worker.ts`) leitet nichts weiter. Ändern sich Zweck, Anbieter oder Umfang, dort `FASSUNG` erhöhen, dann wird neu gefragt.
  - PostHog kommt in fester Version aus dem Paket und wird mitgebaut. Nachgeladen wird kein Skript, deshalb reicht `'self'` in der `Content-Security-Policy`.
  - Der Worker beantwortet nur `/m/*`. Die Seiten laufen absichtlich nicht durch ihn: Im kostenlosen Tarif kämen sie nach 100.000 Aufrufen am Tag als Fehler 429. Besuche ohne Ja zählt deshalb niemand, die groben Zahlen stehen im Cloudflare-Dashboard.
  - Die Wege unter `/m` heißen absichtlich anders als bei PostHog (`WEGE` in `wahl.ts`), weil Werbeblocker die üblichen Pfade auch auf der eigenen Domain sperren. Nimm dort keine Namen aus der Anleitung von PostHog.
  - Eigene Ereignisse stehen in `ereignisse.ts`. Ändert sich eine Stelle auf der Seite, dort die Erkennung anpassen.
  - Außerhalb von steuer.so tragen alle Ereignisse `test: true`, von `localhost` geht nichts raus. `test/statistik.test.ts` und `pruefung/worker.test.ts` senden nie an das echte Projekt.
  - Vor einer neuen Version von `posthog-js` den Test laufen lassen: Der Stopp beim Widerruf überschreibt zwei interne Funktionen. Ein Widerruf erreicht andere offene Tabs über ein eigenes Signal im Speicher, nicht über den Cookie.
- **Figur:** Glas, Deckel und Tresen in `src/lib/kopf/`. Der Deckel dreht sich nur bei Klick, Tipp, Enter oder Leertaste, `test/deckel.test.ts` zählt die Drehungen. `LANG_FAELLE=1 pnpm test` prüft die langen Fälle, zum Beispiel 60 Sekunden Ruhe. Gezeichnet mit dem Kern von [Hairline](https://github.com/lucasmarkes/hairline) (MIT), siehe `src/hairline/`.
- **Karikatur:** `src/components/Karikatur.astro` und `src/lib/karikatur.ts`, eigene Zeichnung ohne Foto oder fremde Vorlage. Sie gehört nur in den Absatz über die Bierdeckel-Idee auf `/warum`: nicht auf die Startseite, in Vorschaubilder oder Werbung, ohne Worte in seinem Namen und ohne Partei. `test/karikatur.test.ts` prüft Maus, Tastatur und Tipp.
