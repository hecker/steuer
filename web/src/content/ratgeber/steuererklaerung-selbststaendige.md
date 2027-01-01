---
titel: "Steuererklärung für Selbstständige selber machen: Formulare und Beispiel"
suchtitel: "Steuererklärung für Selbstständige selber machen"
beschreibung: "Welche Formulare Freiberufler und Gewerbetreibende für die Einkommensteuer 2026 brauchen, bis wann sie fällig ist und wie aus dem Gewinn die Steuer wird."
kurz: "Als Selbstständiger gibst du den Hauptvordruck, die Anlage EÜR, die Anlage S oder G und die Anlage Vorsorgeaufwand ab, alles elektronisch über ELSTER. Für 2026 hast du ohne Steuerberatung bis zum 2. August 2027 Zeit. Versteuert wird dein Gewinn minus Vorsorge und andere private Abzüge. Vorauszahlungen werden angerechnet."
reihe: 37
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
lage: [selbststaendig]
stichworte: [einkommensteuer, euer, elster]
quellen:
  - text: "§ 25 EStG: Abgabe über ELSTER"
    url: https://www.gesetze-im-internet.de/estg/__25.html
  - text: "§ 56 EStDV: Wer abgeben muss"
    url: https://www.gesetze-im-internet.de/estdv_1955/__56.html
  - text: "§ 60 Abs. 4 EStDV: EÜR elektronisch"
    url: https://www.gesetze-im-internet.de/estdv_1955/__60.html
  - text: "§ 149 AO: Fristen"
    url: https://www.gesetze-im-internet.de/ao_1977/__149.html
  - text: "§ 108 AO: Frist am Wochenende"
    url: https://www.gesetze-im-internet.de/ao_1977/__108.html
  - text: "§ 152 AO: Verspätungszuschlag"
    url: https://www.gesetze-im-internet.de/ao_1977/__152.html
  - text: "§ 32a EStG: Steuertarif und Grundfreibetrag"
    url: https://www.gesetze-im-internet.de/estg/__32a.html
  - text: "§ 10 EStG: Vorsorge und Sonderausgaben"
    url: https://www.gesetze-im-internet.de/estg/__10.html
  - text: "§ 35 EStG: Gewerbesteuer anrechnen"
    url: https://www.gesetze-im-internet.de/estg/__35.html
  - text: "§ 25 GewStDV: Wer eine Gewerbesteuererklärung abgibt"
    url: https://www.gesetze-im-internet.de/gewstdv_1955/__25.html
  - text: "§ 355 AO: Ein Monat für den Einspruch"
    url: https://www.gesetze-im-internet.de/ao_1977/__355.html
  - text: "§ 46 EStG: Selbstständig neben dem Job"
    url: https://www.gesetze-im-internet.de/estg/__46.html
---

## Diese Formulare brauchst du

| Formular | Wofür |
| --- | --- |
| Haupt&shy;vordruck | Name, Steuernummer, Bankkonto |
| [Anlage EÜR](/ratgeber/euer-selber-machen) | Einnahmen, Ausgaben, Gewinn |
| Anlage S | Gewinn aus freiem Beruf |
| Anlage G | Gewinn aus einem Gewerbe |
| Anlage Vorsorge&shy;aufwand | Krankenkasse, Pflege, Rente, andere Versicherungen |
| Anlage Sonder&shy;ausgaben | Spenden, Kirchensteuer |

Du brauchst nur S oder G, je nach Tätigkeit. Dazu kommen je nach Leben weitere, etwa Anlage N für einen Job, Anlage Kind, Anlage KAP für Kapitalerträge oder die [Anlage V](/ratgeber/anlage-v-ausfuellen) für eine vermietete Wohnung.

Mit einem Gewerbe gibst du auch eine [Gewerbesteuererklärung](/ratgeber/gewerbesteuer-berechnen) ab, wenn dein Gewerbeertrag über 24.500 Euro liegt. Die Umsatzsteuererklärung ist eine eigene Erklärung.

## Bis wann?

- **Ohne Steuerberatung:** 2. August 2027 für das Jahr 2026. Der 31. Juli ist ein Samstag.
- **Mit Steuerberatung:** 29. Februar 2028.
- **[Zu spät](/ratgeber/steuererklaerung-zu-spaet-abgegeben):** für jeden angefangenen Monat 0,25 % der noch offenen Steuer, mindestens 25 Euro im Monat.

Abgeben musst du, wenn deine Einkünfte 2026 zusammen über 12.348 Euro liegen, als zusammen veranlagtes Paar über dem Doppelten. Neben einem Job als Angestellter reicht schon ein Gewinn über 410 Euro. Das Finanzamt kann dich auch darunter auffordern.

## Beispiel mit erfundenen Zahlen

Die Texterin aus dem [Artikel zur EÜR](/ratgeber/euer-selber-machen) hat 2026 einen Gewinn von 43.186 Euro. Sie ist ledig und hat keine anderen Einkünfte. Für die gesetzliche Krankenkasse zahlt sie 6.600 Euro, für die Pflegeversicherung 1.600 Euro, für eine Basisrente 2.400 Euro. Gespendet hat sie 200 Euro.

| Posten | Betrag |
| --- | --- |
| Gewinn | 43.186&nbsp;€ |
| Basisrente | −2.400&nbsp;€ |
| Kranken- und Pflege&shy;versicherung | −7.936&nbsp;€ |
| Spenden | −200&nbsp;€ |
| **Zu versteuern** | **32.650&nbsp;€** |
| Einkommen&shy;steuer | 4.976&nbsp;€ |
| Schon voraus&shy;gezahlt | −4.000&nbsp;€ |
| **Nachzahlung** | **976&nbsp;€** |

Von der Krankenkasse fehlen 264 Euro. Ihr Beitrag enthält Krankengeld, und dafür gehen pauschal 4 % ab. Auch Haftpflicht und Berufsunfähigkeit bringen hier nichts mehr: Solche Versicherungen zählen nur, solange alles zusammen unter 2.800 Euro bleibt.

**Mit deinen Zahlen rechnen:** `pnpm steuern est` nimmt deine Buchungen und eine Datei mit den privaten Angaben. Zum Ausprobieren: `pnpm steuern est beispiel/maklerin-einkommensteuer-2025.json --anlage beispiel/maklerin-2025.json`. Die Ausgabe zeigt, was in welches Formular gehört. So ist die [Datei aufgebaut](https://github.com/hecker/steuern/blob/main/docs/einkommensteuerdatei.md). Was das Programm nicht kann, steht in [Was geht nicht](https://github.com/hecker/steuern/blob/main/docs/was-geht-nicht.md).

## So gehst du vor

1. **Konto bei ELSTER anlegen.** Der Aktivierungscode kommt per Post, fang also Wochen vorher an.
2. **Gewinn ausrechnen** mit der EÜR.
3. **Bescheinigungen sammeln:** Krankenkasse, Rente, Spenden, Bank.
4. **Daten abrufen.** Vieles hat das Finanzamt schon. Vergleich es mit deinen Unterlagen.
5. **Formulare ausfüllen und prüfen** lassen, ELSTER zeigt fehlende Angaben.
6. **Absenden und Bescheid vergleichen.** Gegen Fehler hast du einen Monat Zeit für einen [Einspruch](/ratgeber/einspruchsfrist-steuerbescheid-pruefen).

## Häufige Fehler

- **Private Kosten in die EÜR schreiben.** Krankenkasse und Rente gehören in die Anlage Vorsorgeaufwand.
- **Die Einkommensteuer als Ausgabe buchen.** Sie mindert den Gewinn nicht.
- **Die Gewerbesteuer vergessen.** Sie wird teilweise auf die Einkommensteuer angerechnet. Dafür muss der Messbetrag in der Anlage G stehen.
- **Kein Geld zurücklegen.** Nach dem ersten guten Jahr kommen Nachzahlung und neue [Vorauszahlungen](/ratgeber/steuervorauszahlungen-senken-ruecklage) oft gleichzeitig.

Auch Kleinunternehmer geben alle diese Formulare ab. Die Regel betrifft nur die Umsatzsteuer.

## Wann du Hilfe holen solltest

Im Jahr der Gründung oder Aufgabe mit viel Vermögen, bei Einkünften aus dem Ausland, beim Verkauf des Betriebs und wenn das Finanzamt an deiner Selbstständigkeit zweifelt. Für eine einzelne Frage reicht oft eine Stunde Beratung.
