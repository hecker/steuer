---
titel: "Verlustvortrag der GmbH: Was passiert, wenn ein Investor einsteigt?"
suchtitel: "Verlustvortrag GmbH bei Gesellschafterwechsel, § 8c KStG"
beschreibung: "Neue Gesellschafter können den Verlustvortrag der GmbH löschen. Die 50-Prozent-Grenze nach § 8c KStG, stille Reserven und § 8d mit Beispiel. Stand 2027."
kurz: "Bekommt ein Erwerber innerhalb von fünf Jahren mehr als 50 % der Anteile oder Stimmen, fallen die alten Verluste der GmbH grundsätzlich weg. Genau 50 % sind noch unschädlich. Stille Reserven oder ein Antrag auf den fortführungsgebundenen Verlustvortrag können die Verluste retten."
reihe: 26
lage: [gmbh-holding]
stichworte: [beteiligung, gesellschafter, verlust]
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
quellen:
  - text: "§ 8c KStG: Verlust beim Wechsel der Anteile"
    url: https://www.gesetze-im-internet.de/kstg_1977/__8c.html
  - text: "§ 8d KStG: Fortführungsgebundener Verlustvortrag"
    url: https://www.gesetze-im-internet.de/kstg_1977/__8d.html
  - text: "§ 10a GewStG: Gewerbesteuer"
    url: https://www.gesetze-im-internet.de/gewstg/__10a.html
  - text: "BMF-Schreiben vom 28.11.2017 zu § 8c KStG"
    url: https://ksth.bundesfinanzministerium.de/ksth/2026/B-Anlagen/Anlage-18/I/inhalt.html
  - text: "BMF-Schreiben vom 18.03.2021 zu § 8d KStG"
    url: https://ksth.bundesfinanzministerium.de/ksth/2026/B-Anlagen/Anlage-18/III/inhalt.html
  - text: "Bundesverfassungsgericht: geplante Entscheidungen, 2 BvL 19/17"
    url: https://www.bundesverfassungsgericht.de/DE/Aktuelles/GeplanteEntscheidungen/_documents/zweiter_senat.html
  - text: "§ 363 AO: Wann ein Einspruch ruht"
    url: https://www.gesetze-im-internet.de/ao_1977/__363.html
---

## So wird gezählt

- **Je Erwerber.** Auch Personen, die ihm nahestehen, und Gruppen mit gleichen Interessen zählen zusammen.
- **Über fünf Jahre.** Mehrere kleine Schritte werden addiert.
- **Auch bei einer Kapitalerhöhung.** Der Investor muss niemandem etwas abkaufen.
- **Ab der Eintragung** im Handelsregister, wenn es eine Kapitalerhöhung ist.

Steigen mehrere unabhängige Investoren mit je einem kleinen Anteil ein, bleiben die Verluste meistens erhalten.

## Beispiel: in drei Schritten zur Mehrheit

Erfunden: Die Funkenflug Robotik GmbH hat Ende 2026 einen Verlustvortrag von 900.000 Euro. Bis zum 1. Juli 2027 kommen 200.000 Euro Verlust dazu. Ein Investor steigt schrittweise ein:

| Schritt | sein Anteil | alte Verluste |
| --- | --- | --- |
| Juni 2025, neue Anteile | 20&nbsp;% | bleiben |
| Oktober 2026, Kauf | 36&nbsp;% | bleiben |
| Juli 2027, neue Anteile | 60&nbsp;% | fallen weg |

Bekommt der Investor im letzten Schritt neue Anteile für 8.750 statt 18.750 Euro Stammkapital, landet er bei genau 50&nbsp;%. Dann bleiben alle Verluste.

## Rettung 1: stille Reserven

Ist die GmbH mehr wert als ihr Eigenkapital in der Steuerbilanz, bleiben Verluste in Höhe dieses Unterschieds erhalten. Ist das Eigenkapital positiv, zeigt meistens der Preis der Finanzierungsrunde den Wert:

| | Euro |
| --- | --- |
| Wert aller Anteile | 750.000 |
| abzüglich Eigen&shy;kapital | 50.000 |
| **stille Reserven** | **700.000** |
| Verluste zusammen | 1.100.000 |
| **fällt weg** | **400.000** |

Das ist die Rechnung für die Körperschaftsteuer. Bei der Gewerbesteuer fallen im Beispiel 365.000 Euro weg, weil der Verlust dort etwas kleiner ist. Wert und Eigenkapital müssen vom selben Stand sein: beide vor oder beide nach der Einzahlung.

**Ist das Eigenkapital negativ,** reicht der Preis der Anteile nicht. Dann zählt der Wert des Betriebsvermögens, und dafür brauchst du eine Bewertung der Firma. Das Programm rechnet diesen Fall nicht.

## Rettung 2: der Antrag auf Fortführung

Läuft derselbe Betrieb weiter, kann die GmbH nach § 8d KStG den „fortführungsgebundenen Verlustvortrag“ beantragen. Im Beispiel müssen die Bedingungen von Anfang 2024 bis Ende 2027 durchgehend stimmen:

- nur ein Betrieb, ohne Pause und ohne neue Branche
- keine Beteiligung an einer Personengesellschaft
- kein Organträger, also keine Tochterfirma mit steuerlicher Organschaft
- nichts unter Wert übernommen, etwa bei einer Umwandlung

Der Antrag gehört in die Körperschaftsteuererklärung für das Jahr des Wechsels.

**Der Haken:** Die Bedingungen gelten auch danach weiter. Endet oder pausiert der Betrieb, kommt ein zweiter dazu oder ist eine andere Bedingung verletzt, fallen die Verluste doch noch weg, soweit keine stillen Reserven da sind. Ein Startup, das sein Geschäftsmodell ändert, kann das auslösen. Beide Wege zusammen gehen nicht.

**Mit deinen Zahlen rechnen:** `pnpm steuern beteiligungswechsel` zeigt Anteile, Verluste und Bedingungen für jeden Schritt. Das Beispiel liegt im Ordner `beispiel` als `beteiligungswechsel-2027.json`. So ist die [Datei aufgebaut](https://github.com/hecker/steuern/blob/main/docs/beteiligungsdatei.md). Ob Investoren zusammengehören und was die GmbH wert ist, gibst du an. Das prüft das Programm nicht.

## Die Regel liegt beim Verfassungsgericht

Ob alle Verluste wegfallen dürfen, wenn mehr als 50&nbsp;% wechseln, prüft das Bundesverfassungsgericht unter dem Aktenzeichen 2 BvL 19/17. Vorgelegt ist die Fassung von 2008. Auf der Liste des Gerichts stand das Verfahren am 1. Januar 2027 noch ohne Entscheidung.

Bis dahin gilt die Regel. Stützt du einen [Einspruch](/ratgeber/einspruchsfrist-steuerbescheid-pruefen) auf dieses Verfahren, ruht er in diesem Punkt. Das gilt nicht, wenn der Bescheid dazu schon vorläufig ist.

## Häufige Fehler

- **Nur die aktuelle Runde ansehen.** Der Kauf vor vier Jahren zählt mit.
- **Wandeldarlehen vergessen.** Werden sie zu Anteilen, ist das eine Kapitalerhöhung.
- **Den Verlust des laufenden Jahres übersehen.** Auch er kann bis zum Tag des Wechsels wegfallen.
- **Den Wert nicht belegen.** Heb Beteiligungsvertrag, Bewertung und Zwischenabschluss auf.
- **Annehmen, dass [Geschenke](/ratgeber/gmbh-anteile-verschenken-vererben) nie zählen.** Ausgenommen sind nur Erbfälle und das unentgeltliche Vorziehen des Erbes unter Angehörigen.

## Wann du Hilfe holen solltest

Vor dem Notartermin, sobald ein Erwerber in die Nähe von 50&nbsp;% kommt, mehrere Investoren sich absprechen oder die Verluste groß sind. Nach der Eintragung lässt sich der Wechsel nicht mehr zurückdrehen. Auch eine [verbindliche Auskunft](/ratgeber/verbindliche-auskunft-kosten) muss vorher beantragt sein.
