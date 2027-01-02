---
titel: "Familie, Immobilie, Geldanlage: Regeln, die Steuern senken"
suchtitel: "Steuern senken bei Familie, Immobilien, Geldanlage"
beschreibung: "Freibeträge, Familienheim, Zehnjahresfrist, Abschreibung, Krypto und Altersvorsorgedepot: Regeln mit Bedingungen, Fallen, Rechtslage und Quelle. Stand 2027."
kurz: "Für Familien, Immobilien und Geldanlage kennt das Gesetz viele Freibeträge und Fristen. Oft entscheidet der Zeitpunkt: zehn Jahre bei Schenkungen und privaten Immobilien, ein Jahr bei Krypto. Zu jeder Regel stehen hier Bedingungen, Fallen und Rechtslage. Die Übersicht empfiehlt keine davon."
reihe: 46
lage: [familie-erbe, immobilien, geldanlage]
stichworte: [steuern-senken, freibetrag, immobilie, geldanlage]
veroeffentlicht: "2027-01-02"
geaendert: "2027-01-02"
geprueft: "2027-01-02"
quellen:
  - text: "§ 16 ErbStG: Freibeträge"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__16.html
  - text: "§ 13 ErbStG: Familienheim"
    url: https://www.gesetze-im-internet.de/erbstg_1974/__13.html
  - text: "§ 23 EStG: Private Verkäufe"
    url: https://www.gesetze-im-internet.de/estg/__23.html
  - text: "§ 35a EStG: Haushalt und Handwerker"
    url: https://www.gesetze-im-internet.de/estg/__35a.html
  - text: "Bundestags-Drucksache 21/8235: Entwurf zur Einkommensteuer"
    url: https://dserver.bundestag.de/btd/21/082/2108235.pdf
---

## Vorher lesen

Was erlaubt ist, was du melden musst, wann eine Anfrage beim Finanzamt hilft und welche Gesetze sich ändern sollen, steht im [ersten Teil](/ratgeber/steuern-senken-regeln-grenzen). Kurz: Verträge in der Familie müssen wie unter Fremden sein und wirklich so gelebt werden. Wer etwas verschweigt, kann sich strafbar machen.

<!-- wege:anfang, erzeugt mit „pnpm wissen“ aus packages/rechenkern/wissen/seiten/steuern-senken-regeln-grenzen.md -->

## Familie, Schenken und Erben

### Als Paar gemeinsam erklären

- **Regel:** Ehe- und Lebenspartner können eine gemeinsame Erklärung wählen. Der Tarif behandelt das Einkommen dann so, als hätte jeder die Hälfte.
- **Für wen:** Verheiratete und eingetragene Partner, die in dem Jahr an mindestens einem Tag nicht dauernd getrennt leben und beide in Deutschland steuerpflichtig sind.
- **Kosten und Fallen:** Beide haften für die gemeinsame Steuer. Mit Lohnersatz wie Elterngeld können zwei einzelne Erklärungen günstiger sein. Wählt einer die einzelne, gilt das für beide.
- **Rechtslage:** Steht so im Gesetz.
- **Rechnen:** `pnpm steuern est beispiel/familie-einkommensteuer-2025.json --anlage beispiel/familie-anlage-n-2025.json --anlage beispiel/atelier-2025.json --anlage beispiel/vermietung-2025.json` rechnet die gemeinsame Erklärung, den Vergleich mit zwei einzelnen nicht.
- **Quelle:** [§ 2 EStG](https://www.gesetze-im-internet.de/estg/__2.html), Abs. 8; [§ 26 EStG](https://www.gesetze-im-internet.de/estg/__26.html), Abs. 1 und 2; [§ 32a EStG](https://www.gesetze-im-internet.de/estg/__32a.html), Abs. 5; [§ 32b EStG](https://www.gesetze-im-internet.de/estg/__32b.html), Abs. 1 Nr. 1; [§ 44 AO](https://www.gesetze-im-internet.de/ao_1977/__44.html), Abs. 1. Geprüft am 02.01.2027.

### Betreuung und Schulgeld für Kinder

- **Regel:** 80 % der Betreuungskosten zählen, höchstens 4.800 € je Kind und Jahr. Vom Schulgeld zählen 30 %, höchstens 5.000 €.
- **Für wen:** Betreuung für Kinder unter 14 im eigenen Haushalt. Schulgeld nur für Schulen mit anerkanntem Abschluss.
- **Kosten und Fallen:** Für die Betreuung braucht es eine Rechnung und eine Zahlung auf das Konto, bar zählt nicht. Essen, Unterricht und Freizeit zählen dort nicht, beim Schulgeld fallen Unterkunft und Essen weg.
- **Rechtslage:** Steht so im Gesetz.
- **Rechnen:** `pnpm steuern est …`, Felder in der Einkommensteuerdatei.
- **Quelle:** [§ 10 EStG](https://www.gesetze-im-internet.de/estg/__10.html), Abs. 1 Nr. 5 und 9. Geprüft am 02.01.2027.

### Hilfe im Haushalt und Handwerker

- **Regel:** 20 % der Arbeitskosten gehen direkt von der Steuer ab: bis 510 € für einen Minijob, bis 4.000 € für Dienste und Pflege, bis 1.200 € für Handwerker.
- **Für wen:** Alle mit Haushalt in der EU oder im EWR, auch zur Miete.
- **Kosten und Fallen:** Dienste und Handwerker zählen nur mit Rechnung und Überweisung. Material zählt nicht. Ohne Steuer im selben Jahr verfällt der Abzug. Gefördertes wie eine bezuschusste Sanierung zählt nicht.
- **Rechtslage:** Geplant, nicht beschlossen: für Handwerker 15 %, höchstens 900 €, schon für 2027.
- **Rechnen:** `pnpm steuern est …`, Felder in der Einkommensteuerdatei.
- **Quelle:** [§ 35a EStG](https://www.gesetze-im-internet.de/estg/__35a.html), Abs. 1 bis 5; [Entwurf eines Einkommensteuerreformgesetzes 2027, Bundestags-Drucksache 21/8235](https://dserver.bundestag.de/btd/21/082/2108235.pdf), Art. 1 Nr. 5. Geprüft am 02.01.2027.

### Schenken mit Freibetrag

- **Regel:** Jeder kann jedem einen Betrag ohne Steuer schenken: 500.000 € unter Ehepartnern, 400.000 € je Elternteil und Kind, 200.000 € von Großeltern an Enkel. Nach 10 Jahren zählt er neu.
- **Für wen:** Alle. Für weiter entfernte Personen ist der Betrag viel kleiner.
- **Kosten und Fallen:** Das Geld ist wirklich weg. Geschenke und Erbe derselben Person innerhalb der zehn Jahre zählen zusammen. Reicht jemand das Geschenk nach Plan weiter, zählt oft die erste Person als Schenker.
- **Rechtslage:** Steht so im Gesetz.
- **Rechnen:** `pnpm steuern schenkung beispiel/schenkung-2026.json`, mehr [im Ratgeber](/ratgeber/freibetrag-schenkung-erbschaft).
- **Quelle:** [§ 14 ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__14.html), Abs. 1; [§ 16 ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__16.html), Abs. 1; [§ 30 ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__30.html). Geprüft am 02.01.2027.

### Immobilie schenken und weiter nutzen

- **Regel:** Behältst du Nießbrauch oder Wohnrecht, mindert dessen Wert die Schenkung. Je jünger du bist, desto höher ist er. Zwischen Eltern und Kindern fällt keine Grunderwerbsteuer an.
- **Für wen:** Eigentümer, die das Haus sicher abgeben und trotzdem bewohnen oder vermieten wollen. Es braucht einen Notar.
- **Kosten und Fallen:** Stirbst du früh, wird der Wert neu gerechnet, und Steuer kommt nach. Das Haus gehört dir dann nicht mehr. Mit Kredit kann ein Teil als Verkauf gelten.
- **Rechtslage:** Steht im Gesetz und im Handbuch der Finanzverwaltung.
- **Rechnen:** `pnpm steuern schenkung beispiel/schenkung-immobilie-2027.json`, mehr [im Ratgeber](/ratgeber/haus-ueberschreiben-niessbrauch).
- **Quelle:** [§ 14 BewG (lebenslange Nutzungen)](https://www.gesetze-im-internet.de/bewg/__14.html), Abs. 1 und 2; [Erbschaftsteuer-Handbuch 2020, R E 7.4 und H E 7.4 (Schulden, Nutzungsrechte und Kosten bei Schenkungen)](https://erbsth.bundesfinanzministerium.de/erbsth/2020/A-ErbStG-ErbStDV-BewG/ErbStG/I-Steuerpflicht/Paragraf-7/inhalt.html), R E 7.4; [BFH, Urteil vom 11.03.2025, IX R 17/24 (Übernahme von Schulden als Verkauf)](https://www.bundesfinanzhof.de/de/entscheidung/entscheidungen-online/detail/STRE202510112/); [§ 3 GrEStG](https://www.gesetze-im-internet.de/grestg_1983/__3.html), Nr. 6. Geprüft am 01.01.2027.

### Familienheim

- **Regel:** Ein Ehepartner kann dem anderen das selbst bewohnte Haus ohne Schenkungsteuer übertragen. Nach einem Todesfall bleibt es für Ehepartner frei, für Kinder bis 200 Quadratmeter.
- **Für wen:** Nur für das Haus oder die Wohnung, in der die Familie lebt. Im Todesfall muss der Verstorbene bis zuletzt dort gewohnt haben, außer zwingende Gründe hinderten ihn. Erben müssen dort selbst wohnen oder unverzüglich einziehen.
- **Kosten und Fallen:** Ziehen Erben in den ersten 10 Jahren ohne zwingenden Grund aus oder verkaufen, fällt die Befreiung rückwirkend ganz weg.
- **Rechtslage:** Steht so im Gesetz.
- **Rechnen:** `pnpm steuern schenkung …`, Bedingungen [im Ratgeber](/ratgeber/elternhaus-erben-steuerfrei).
- **Quelle:** [§ 13 ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__13.html), Abs. 1 Nr. 4a bis 4c. Geprüft am 02.01.2027.

### Firma verschenken oder vererben

- **Regel:** 85 % des begünstigten Werts bleiben frei, auf Antrag und unter strengeren Bedingungen 100 %.
- **Für wen:** Betriebe und GmbH-Anteile über 25 %, bis 26.000.000 € begünstigtes Vermögen. Geld und Wertpapiere, die der Betrieb nicht braucht, zählen nur eingeschränkt. Macht solches Vermögen 90 % oder mehr aus, entfällt die Befreiung ganz.
- **Kosten und Fallen:** Der neue Inhaber muss die Firma 5 oder 7 Jahre behalten und bei mehr als fünf Beschäftigten die Löhne halten. Sonst kommt Steuer nach.
- **Rechtslage:** Unsicher. Das Bundesverfassungsgericht prüft die Regeln.
- **Rechnen:** `pnpm steuern schenkung beispiel/schenkung-firmenanteil-2026.json`, mehr [im Ratgeber](/ratgeber/gmbh-anteile-verschenken-vererben).
- **Quelle:** [§ 13a ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__13a.html), Abs. 1, 3, 6 und 10; [§ 13b ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__13b.html), Abs. 1 und 2; [Bundesverfassungsgericht, Pressemitteilung 49/2026 zu 1 BvR 804/22](https://www.bundesverfassungsgericht.de/SharedDocs/Pressemitteilungen/DE/2026/bvg26-049.html). Geprüft am 02.01.2027.

### Darlehen in der Familie

- **Regel:** Geld lässt sich leihen statt schenken. Nur ein zu niedriger Zins gilt als Schenkung, nicht das Darlehen selbst.
- **Für wen:** Familien mit schriftlichem Vertrag, festem Plan für die Rückzahlung und Zahlungen, die wirklich fließen.
- **Kosten und Fallen:** Zinsen versteuert, wer sie bekommt. Wird nie zurückgezahlt, kann das Darlehen als Schenkung gelten.
- **Rechtslage:** Gefestigt für den Vergleich mit Fremden. Der Wert des Zinsvorteils ist im Einzelfall strittig.
- **Rechnen:** `pnpm steuern darlehen beispiel/darlehen-familie-2027.json --jahr 2027`, für die Holding eines Kindes `pnpm steuern finanzierungsvergleich beispiel/finanzierungsvergleich-2027.json`.
- **Quelle:** [BMF-Schreiben „Darlehensverträge zwischen Angehörigen“ vom 23.12.2010, geändert am 29.04.2014 (Amtliches Einkommensteuer-Handbuch 2025, Anhang 2 I)](https://esth.bundesfinanzministerium.de/esth/2025/B-Anhaenge/Anhang-02/I/inhalt.html); [§ 7 ErbStG](https://www.gesetze-im-internet.de/erbstg_1974/__7.html); [§ 15 BewG](https://www.gesetze-im-internet.de/bewg/__15.html). Geprüft am 01.01.2027.

## Immobilien

### Privat nach zehn Jahren oder nach eigener Nutzung verkaufen

- **Regel:** Der Gewinn ist frei, wenn zwischen Kauf- und Verkaufsvertrag mehr als 10 Jahre liegen. Vorher auch, wenn du die Immobilie durchgehend selbst bewohnt hast, oder im Jahr des Verkaufs und den zwei Jahren davor.
- **Für wen:** Privatpersonen. Firmen haben diese Frist nicht.
- **Kosten und Fallen:** Ein Tag zu früh macht den ganzen Gewinn steuerpflichtig, auch die frühere Abschreibung. Wer in kurzer Zeit mehrere Objekte verkauft, kann als Händler gelten.
- **Rechtslage:** Steht so im Gesetz.
- **Rechnen:** `pnpm steuern immobilienverkauf beispiel/immobilienverkauf-2025.json`
- **Quelle:** [§ 23 EStG](https://www.gesetze-im-internet.de/estg/__23.html), Abs. 1 Satz 1 Nr. 1. Geprüft am 02.01.2027.

### Vermietete Wohnung schneller abschreiben

- **Regel:** Neue Wohnungen dürfen statt mit 3 % vom Preis mit 5 % vom Restwert abgeschrieben werden. Dazu gibt es für bestimmte Neubauten bis 5 % im Jahr extra, 4 Jahre lang.
- **Für wen:** Baubeginn oder Kauf vom 1. Oktober 2023 bis 30. September 2029. Wer kauft, muss die Wohnung bis zum Ende des Jahres übernehmen, in dem sie fertig wird. Die Sonderabschreibung verlangt einen Bauantrag von 2023 bis 30. September 2029, einen hohen Energiestandard mit Siegel und Baukosten bis 5.200 € je Quadratmeter, von denen höchstens 4.000 € zählen.
- **Kosten und Fallen:** Die Abschreibung fehlt später. Die Sonderabschreibung fällt rückwirkend weg, wenn die Wohnung nicht 10 Jahre vermietet ist oder in dieser Zeit steuerfrei verkauft wird.
- **Rechtslage:** Steht so im Gesetz, befristet bis Ende September 2029.
- **Rechnen:** `pnpm steuern anlage-v beispiel/vermietung-2025.json`, ohne Sonderabschreibung.
- **Quelle:** [§ 7 EStG](https://www.gesetze-im-internet.de/estg/__7.html), Abs. 4 und 5a; [§ 7b EStG](https://www.gesetze-im-internet.de/estg/__7b.html), Abs. 1 bis 4; [§ 9a EStDV](https://www.gesetze-im-internet.de/estdv_1955/__9a.html). Geprüft am 02.01.2027.

### Vermieten über eine GmbH

- **Regel:** Verwaltet eine GmbH nur eigene Immobilien und eigenes Kapital, fällt auf die Mieten auf Antrag keine Gewerbesteuer an. Es bleibt die Körperschaftsteuer mit Soli.
- **Für wen:** Firmen ohne anderes Geschäft, das ganze Jahr über.
- **Kosten und Fallen:** Schon kleine andere Tätigkeiten können alles kosten. Nutzt ein Gesellschafter die Immobilie auch nur zum Teil für seinen Gewerbebetrieb, gilt die Regel nicht. Der Verkauf ist immer steuerpflichtig, die Auszahlung an dich auch. Der Wechsel von privat in die Firma kann Grunderwerbsteuer und Einkommensteuer auslösen.
- **Rechtslage:** Steht im Gesetz, im Einzelfall oft strittig. Geplant, nicht beschlossen: neue Regeln zur Grunderwerbsteuer.
- **Rechnen:** `pnpm steuern immobilienvergleich beispiel/immobilienvergleich-2027.json`
- **Quelle:** [§ 9 GewStG](https://www.gesetze-im-internet.de/gewstg/__9.html), Nr. 1 Satz 2 bis 5; [Amtliches Gewerbesteuer-Handbuch 2024, R 9.2 und H 9.2](https://gewsth.bundesfinanzministerium.de/gewsth/2024/A-Gewerbesteuergesetz/II-Bemessung-der-Gewerbesteuer/Paragraf-9/inhalt.html), R 9.2; [BMF, Entwurf vom 23.11.2026 zur Weiterentwicklung der Grunderwerbsteuer](https://www.bundesfinanzministerium.de/Content/DE/Gesetzestexte/Gesetze_Gesetzesvorhaben/Abteilungen/Abteilung_IV/21_Legislaturperiode/2026-11-23-G-Weiterentwicklung-GrESt/0-Gesetz.html). Geprüft am 01.01.2027.

## Geldanlage

### Pauschbetrag und niedriger persönlicher Satz

- **Regel:** 1.000 € Kapitalerträge im Jahr bleiben frei, für Paare 2.000 €. Liegt dein persönlicher Satz unter 25 %, gilt er auf Antrag auch für Kapitalerträge.
- **Für wen:** Alle mit Zinsen, Dividenden oder Kursgewinnen. Der zweite Teil hilft vor allem bei wenig Einkommen.
- **Kosten und Fallen:** Ohne Auftrag an die Bank behält sie Steuer ein, zurück gibt es sie über die Anlage KAP. Nicht genutzte Beträge verfallen am Jahresende. Der Antrag gilt für alle Kapitalerträge des Jahres.
- **Rechtslage:** Steht so im Gesetz.
- **Rechnen:** `pnpm steuern anlage-kap beispiel/anlage-kap-2026.json`, den Vergleich mit dem persönlichen Satz macht `est`.
- **Quelle:** [§ 20 EStG](https://www.gesetze-im-internet.de/estg/__20.html), Abs. 9; [§ 32d EStG](https://www.gesetze-im-internet.de/estg/__32d.html), Abs. 6. Geprüft am 02.01.2027.

### Krypto länger als ein Jahr halten

- **Regel:** Private Gewinne sind frei, wenn zwischen Kauf und Verkauf mehr als 1 Jahr liegt. Vorher bleiben Gewinne unter 1.000 € im Jahr frei.
- **Für wen:** Privatpersonen. Für Firmen gilt das nicht.
- **Kosten und Fallen:** Auch ein Tausch in andere Coins ist ein Verkauf. Liegt der Gewinn bei der Grenze oder darüber, zählt er ganz. Ohne Aufzeichnungen lässt sich die Frist nicht zeigen.
- **Rechtslage:** Unsicher für Käufe ab 2027. Geplant, nicht beschlossen: Die Frist soll für sie wegfallen.
- **Rechnen:** `pnpm steuern krypto beispiel/krypto-2026.json --jahr 2026`, mehr [im Ratgeber](/ratgeber/bitcoin-verkaufen-steuer).
- **Quelle:** [§ 23 EStG](https://www.gesetze-im-internet.de/estg/__23.html), Abs. 1 Satz 1 Nr. 2, Abs. 3; [BMF-Schreiben vom 06.03.2025 zu Kryptowerten (BStBl I S. 658)](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.html); [BMF, Referentenentwurf vom 30.09.2026 zur Besteuerung bestimmter Kryptowerte](https://www.bundesfinanzministerium.de/Content/DE/Gesetzestexte/Gesetze_Gesetzesvorhaben/Abteilungen/Abteilung_IV/21_Legislaturperiode/2026-09-30-Reform-Besteuerung-Kryptowerte-PV/0-Gesetz.html). Geprüft am 01.01.2027.

### Aktien über eine Holding

- **Regel:** Verkauft eine GmbH Aktien mit Gewinn, zählen im Ergebnis nur 5 % davon für die Steuer.
- **Für wen:** GmbH und UG. Für Banken und ihre Töchter gelten andere Regeln.
- **Kosten und Fallen:** Dividenden unter 10 % Beteiligung sind voll steuerpflichtig, Verluste aus Aktien zählen nicht. Die Firma kostet jedes Jahr Geld, und die Ausschüttung an dich wird noch einmal besteuert.
- **Rechtslage:** Steht so im Gesetz.
- **Rechnen:** `pnpm steuern aktienvergleich beispiel/aktienvergleich-2027.json`, mehr [im Ratgeber](/ratgeber/aktien-privat-oder-holding).
- **Quelle:** [§ 8b KStG](https://www.gesetze-im-internet.de/kstg_1977/__8b.html), Abs. 2 bis 5 und 7. Geprüft am 02.01.2027.

### Altersvorsorgedepot

- **Regel:** Zulagen gibt es auf bis zu 1.800 € eigene Einzahlung im Jahr. Ist der Abzug bei der Einkommensteuer günstiger, kommt die Differenz dazu. Während der Laufzeit fällt keine Steuer an.
- **Für wen:** Ab 2027 auch viele Selbstständige, ab 120 € eigener Einzahlung im Jahr.
- **Kosten und Fallen:** Die Auszahlung beginnt frühestens mit 65 und ist dann voll zu versteuern, soweit sie gefördert war. Wer früher an das Geld geht, zahlt Zulagen und Steuervorteil zurück.
- **Rechtslage:** Steht so im Gesetz, ist aber neu. Es gibt noch kaum Erfahrung.
- **Rechnen:** `pnpm steuern altersvorsorgedepot beispiel/altersvorsorgedepot-2027.json`, mehr [im Ratgeber](/ratgeber/altersvorsorgedepot-2027).
- **Quelle:** [§ 10a EStG](https://www.gesetze-im-internet.de/estg/__10a.html); [§ 22 EStG](https://www.gesetze-im-internet.de/estg/__22.html); [§ 93 EStG](https://www.gesetze-im-internet.de/estg/__93.html). Geprüft am 01.01.2027.

## Was hier fehlt

Die Liste ist nicht vollständig. Es fehlen z. B. der Zugewinnausgleich zu Lebzeiten, Stiftungen, Spenden, Denkmäler, energetische Sanierung, der [INVEST-Zuschuss](/ratgeber/invest-zuschuss-wagniskapital) und Regeln für Land- und Forstwirte. Modelle, für die wir keine amtliche Quelle gelesen haben, stehen nicht hier.

<!-- wege:ende -->
