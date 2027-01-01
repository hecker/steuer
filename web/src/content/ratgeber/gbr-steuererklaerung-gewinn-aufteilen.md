---
titel: "GbR: Gewinn aufteilen und Steuererklärung selber machen"
suchtitel: "GbR-Steuererklärung: Gewinn aufteilen und abgeben"
beschreibung: "Welche Steuererklärung braucht eine GbR? Feststellungserklärung, Gewinnverteilung mit Beispiel für drei Personen, Formulare und Frist. Stand 2027."
kurz: "Die GbR zahlt selbst keine Einkommensteuer. Sie gibt eine Feststellungserklärung ab, in der steht, welcher Teil des Gewinns auf wen entfällt. Jeder versteuert seinen Teil danach in der eigenen Einkommensteuererklärung, auch wenn das Geld noch auf dem Konto der GbR liegt."
reihe: 27
lage: [selbststaendig]
stichworte: [gewerbesteuer, euer, elster]
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
quellen:
  - text: "§ 180 AO: Gemeinsame Einkünfte werden festgestellt"
    url: https://www.gesetze-im-internet.de/ao_1977/__180.html
  - text: "§ 181 AO: Wer abgibt, nur elektronisch"
    url: https://www.gesetze-im-internet.de/ao_1977/__181.html
  - text: "§ 182 AO: Der Bescheid bindet alle"
    url: https://www.gesetze-im-internet.de/ao_1977/__182.html
  - text: "§ 351 AO: Einspruch nur gegen den richtigen Bescheid"
    url: https://www.gesetze-im-internet.de/ao_1977/__351.html
  - text: "§ 183 AO: An wen der Bescheid geht"
    url: https://www.gesetze-im-internet.de/ao_1977/__183.html
  - text: "§ 149 AO: Abgabefrist"
    url: https://www.gesetze-im-internet.de/ao_1977/__149.html
  - text: "§ 709 BGB: Anteile ohne Vereinbarung"
    url: https://www.gesetze-im-internet.de/bgb/__709.html
  - text: "§ 15 EStG: Vergütungen an Gesellschafter"
    url: https://www.gesetze-im-internet.de/estg/__15.html
  - text: "§ 35 EStG: Anrechnung der Gewerbesteuer"
    url: https://www.gesetze-im-internet.de/estg/__35.html
  - text: "§ 5 GewStG: Die GbR schuldet die Gewerbesteuer"
    url: https://www.gesetze-im-internet.de/gewstg/__5.html
  - text: "§ 11 GewStG: Freibetrag"
    url: https://www.gesetze-im-internet.de/gewstg/__11.html
  - text: "§ 25 GewStDV: Wann eine Gewerbesteuererklärung nötig ist"
    url: https://www.gesetze-im-internet.de/gewstdv_1955/__25.html
  - text: "Hilfe von „Mein ELSTER“ zur Feststellungserklärung 2025"
    url: https://www.elster.de/eportal/helpGlobal?themaGlobal=help_fein_2025
---

## Welche Erklärungen sind nötig?

| Wer | Was | Wann |
| --- | --- | --- |
| GbR | Feststellungs&shy;erklärung mit [EÜR](/ratgeber/euer-selber-machen) | bei gemeinsamem Gewinn oder Verlust |
| GbR | Umsatz&shy;steuer | nach den normalen Regeln für Unternehmen |
| GbR | Gewerbe&shy;steuer | bei einem Gewerbe mit mehr als 24.500&nbsp;€ Gewerbe&shy;ertrag, mit festgestelltem Gewerbe&shy;verlust aus dem Vorjahr oder nach Aufforderung |
| jede Person | Einkommen&shy;steuer | mit ihrem Anteil |

Ohne Steuerberatung ist die Feststellungserklärung für 2026 am **2. August 2027** fällig. Sie geht nur elektronisch, zum Beispiel über „Mein ELSTER“.

## Beispiel: drei Personen, ein Gewinn

Erfunden: Ada, Ben und Mia haben eine Webagentur als GbR, jeder zu einem Drittel. Die EÜR für 2025 zeigt 61.001 Euro Gewinn. Im Vertrag steht außerdem:

- Ben bekommt vorab 6.000 Euro vom Gewinn.
- Mia bekommt 12.000 Euro für ihre Arbeit. Die GbR hat das als Ausgabe abgezogen.
- Ada hat 1.000 Euro eigene Kosten für die GbR, für Kurs, Homeoffice und Fahrten.

Vom Gewinn gehen zuerst Bens 6.000 Euro ab. Der Rest von 55.001 Euro wird gedrittelt:

| | Rechnung | zu ver&shy;steuern |
| --- | --- | --- |
| Ada | 18.333,67 − 1.000 | **17.333,67** |
| Ben | 18.333,67 + 6.000 | **24.333,67** |
| Mia | 18.333,66 + 12.000 | **30.333,66** |

Mias Vergütung ist kein Lohn. Sie zählt bei ihr wieder zum Gewinn, obwohl die GbR sie abgezogen hat.

**Selbst nachrechnen:** `pnpm steuern feststellung beispiel/gbr-feststellung-2025.json --anlage beispiel/gbr-2025.json` rechnet dieses Beispiel. Die Ausgabe nennt auch die Zeilen der Formulare. So ist die [Datei aufgebaut](https://github.com/hecker/steuern/blob/main/docs/feststellungsdatei.md). Auch gemeinsame [Vermietung](/ratgeber/anlage-v-ausfuellen) geht. Nicht unterstützt sind KG und OHG, Gesellschaften mit Bilanz und ein Wechsel der Beteiligten im Jahr.

## Diese Formulare brauchst du

- **Hauptvordruck ESt 1 B** mit den Daten der GbR
- **Anlage FB** für jede Person, mit Anteil und Steuernummer
- **Anlage FE-G** bei einem Gewerbe, für andere Einkünfte die passende Anlage
- **Anlage SE** für Vergütungen und eigene Kosten einer Person
- **Anlage EÜR** der GbR

## Und die Gewerbesteuer?

Sie trifft nur ein Gewerbe. Arbeiten alle in einem freien Beruf, fällt keine an. Im Beispiel rechnet das Programm mit Vergütungen und eigenen Kosten und kommt bei einem Hebesatz von 410&nbsp;% auf geschätzt 6.814,20 Euro. Zahlen muss die GbR.

Jede Person bekommt ein Drittel davon bei der eigenen [Einkommensteuer](/ratgeber/steuererklaerung-selbststaendige) berücksichtigt. Dafür zählt nur der feste Anteil. Bens Vorab-Gewinn und Mias Vergütung ändern daran nichts. Wie die Anrechnung funktioniert, steht in [Gewerbesteuer berechnen](/ratgeber/gewerbesteuer-berechnen).

## Was gilt ohne Vertrag?

Dann zählt, was jeder vereinbart beigetragen hat. Lässt sich das nicht in Werten ausdrücken, bekommen alle gleich viel. Schreibt eure Aufteilung auf, bevor das Jahr beginnt.

## Häufige Fehler

- **Nur Entnahmen versteuern.** Es zählt der Anteil am Gewinn.
- **Eigene Kosten in die private Steuererklärung schreiben.** Sie gehören in die Erklärung der GbR und fehlen sonst.
- **Gegen den falschen Bescheid Einspruch einlegen.** Eine falsche Aufteilung greifst du nur mit einem Einspruch gegen den Feststellungsbescheid an.
- **Die GbR vergessen, weil der Gewinn klein ist.** Nur in Fällen von geringer Bedeutung geht es ohne Feststellung. Frag vorher das Finanzamt.

## Wann du Hilfe holen solltest

Wenn jemand ein- oder aussteigt, Auto oder Räume an die GbR gibt, unter Angehörigen ungewöhnlich verteilt wird, oder wenn unklar ist, ob ihr ein Gewerbe habt.
