---
titel: "Aktien, ETF und Bitcoin in der GmbH: Steuern und Jahresabschluss"
suchtitel: "ETF, Aktien und Bitcoin in der GmbH versteuern"
beschreibung: "Aktien zu 95 % frei, ETF zum Teil, Bitcoin voll: So versteuert eine GmbH oder Holding ihr Depot, und so steht es in der Bilanz. Mit Beispiel."
kurz: "In einer GmbH oder Holding ist jede Geldanlage anders besteuert. Gewinne mit Aktien sind zu 95 % frei, bei Aktien-ETF sind 80 % der Erträge von der Körperschaftsteuer frei, Zinsen und Bitcoin sind voll steuerpflichtig. Eine Haltefrist wie bei Privatpersonen gibt es nicht, und das Depot gehört mit Kaufpreisen und Kursen in den Jahresabschluss."
reihe: 43
veroeffentlicht: "2027-01-02"
geaendert: "2027-01-02"
geprueft: "2027-01-02"
lage: [gmbh-holding, geldanlage]
stichworte: [holding, geldanlage, krypto, jahresabschluss]
quellen:
  - text: "§ 8b KStG: Gewinne, Verluste und Dividenden aus Aktien"
    url: https://www.gesetze-im-internet.de/kstg_1977/__8b.html
  - text: "§ 20 InvStG: Teilfreistellung bei Fonds"
    url: https://www.gesetze-im-internet.de/invstg_2018/__20.html
  - text: "§ 18 InvStG: Vorabpauschale"
    url: https://www.gesetze-im-internet.de/invstg_2018/__18.html
  - text: "§ 26 KStG: ausländische Steuer anrechnen"
    url: https://www.gesetze-im-internet.de/kstg_1977/__26.html
  - text: "§ 253 HGB: Bewertung am Jahresende"
    url: https://www.gesetze-im-internet.de/hgb/__253.html
  - text: "§ 6 EStG: Werte in der Steuerbilanz"
    url: https://www.gesetze-im-internet.de/estg/__6.html
  - text: "BMF-Schreiben vom 02.09.2016: dauernde Wertminderung"
    url: https://ao.bundesfinanzministerium.de/esth/2016/C-Anhaenge/Anhang-09/VI/inhalt.html
  - text: "BMF-Schreiben vom 06.03.2025: Kryptowerte"
    url: https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf
---

## Was wie besteuert wird

Das gilt für eine GmbH, UG oder Holding mit einem normalen Depot und weniger als 10&nbsp;% an jeder Aktiengesellschaft:

| | Gewinn beim Verkauf | Laufende Erträge | Verlust |
| --- | --- | --- | --- |
| Aktien | zu 95&nbsp;% frei | Dividende voll steuer&shy;pflichtig | zählt nicht |
| Aktien-ETF | 80&nbsp;% frei | 80&nbsp;% frei, auch die Vorab&shy;pauschale | zählt nur zu 20&nbsp;% |
| Anleihen | voll steuer&shy;pflichtig | Zinsen voll steuer&shy;pflichtig | zählt |
| Bitcoin | voll steuer&shy;pflichtig | keine | zählt |

Die 80&nbsp;% gelten für die Körperschaftsteuer. Bei der Gewerbesteuer zählt nur die Hälfte davon, also 40&nbsp;%. Für Mischfonds sind es 40&nbsp;% und 20&nbsp;%. Die Vorabpauschale versteuert die Firma jedes Jahr, auch wenn sie nichts verkauft. Beim Verkauf wird sie abgezogen.

## Beispiel mit erfundenen Zahlen

Eine Holding hat 2026 deutsche und amerikanische Aktien, einen Aktien-ETF, eine Anleihe und Bitcoin. Sie verkauft einen Teil:

- Aktien mit 1.990 Euro Gewinn. Davon zählen 99,50 Euro.
- ETF-Anteile mit 3.980 Euro Gewinn.
- Bitcoin mit 3.576,67 Euro Gewinn, voll steuerpflichtig.

Dazu kommen Dividenden, Zinsen und Kosten. Der Jahresüberschuss ist 4.753,03 Euro.

| Steuer für das Jahr | Euro |
| --- | --- |
| Zu versteuern | 4.927,63 |
| Körperschaft&shy;steuer nach Anrechnung | 694,00 |
| Soli | 38,17 |
| Gewerbe&shy;steuer, Hebesatz 400&nbsp;% | 936,00 |

Von den 45,00 Euro Steuer, die in den USA einbehalten wurden, sind 44,99 Euro angerechnet. Mehr Anrechnung lässt das Gesetz hier nicht zu.

**Mit deinen Zahlen rechnen:** Das Beispiel kommt aus `pnpm steuern holding beispiel/holding-depot-2026.json`. Aus der CSV von Depot oder Börse macht `pnpm steuern depotimport` eine [Vorschau zum Einfügen](https://github.com/hecker/steuer/blob/main/docs/depotimport.md). So ist die [Datei aufgebaut](https://github.com/hecker/steuer/blob/main/docs/holdingdatei.md#depot). Was das Programm nicht kann, steht in [Was geht nicht](https://github.com/hecker/steuer/blob/main/docs/was-geht-nicht.md). Mit einer KI im Terminal hilft die [Anleitung zum Jahresabschluss der Holding](https://github.com/hecker/steuer/blob/main/.agents/skills/jahresabschluss-holding/SKILL.md).

**Vor dem Kauf vergleichen:** Ob privat oder in der Holding mehr übrig bleibt, rechnet ein anderer Befehl über mehrere Jahre mit deinen Annahmen. Für einen Aktien-ETF ist das `pnpm steuern aktienvergleich beispiel/aktienvergleich-etf-2027.json`. Beispiele gibt es auch für [deutsche Aktien](/ratgeber/aktien-privat-oder-holding), ausländische Aktien und Bitcoin. Das Geld kann am Anfang privat sein oder schon in der Holding liegen. Anleihen und ein gemischtes Depot vergleicht dieser Befehl nicht. So ist die [Datei für den Vergleich aufgebaut](https://github.com/hecker/steuer/blob/main/docs/aktienvergleichsdatei.md).

## So steht das Depot in der Bilanz

Die Firma entscheidet beim Kauf: Was dauerhaft bleiben soll, ist Anlagevermögen. Alles andere ist Umlaufvermögen. Angesetzt wird höchstens der Kaufpreis mit Nebenkosten. Kursgewinne stehen erst nach dem Verkauf in der Bilanz. Liegt der Kurs am 31. Dezember unter dem Kaufpreis, muss Umlaufvermögen in der Handelsbilanz auf den Kurs herunter.

Für die Steuer gelten eigene Regeln, deshalb können die Werte verschieden sein:

| Im Beispiel, in Euro | Kurswert | Handels&shy;bilanz | Steuer&shy;bilanz |
| --- | --- | --- | --- |
| Deutsche Aktie, Anlage | 21.000,00 | 15.000,00 | 15.000,00 |
| US-Aktie, Umlauf | 9.000,00 | 9.000,00 | 10.015,00 |
| Aktien-ETF, Anlage | 36.600,00 | 30.000,00 | 30.000,00 |
| Bitcoin, Umlauf | 30.000,00 | 30.000,00 | 32.746,67 |

In der Steuerbilanz steht hier überall der Kaufpreis. Heb beide Werte für das nächste Jahr auf. Ab welchem Kursverlust Bitcoin auch steuerlich abgeschrieben werden darf, sagt das Finanzministerium nicht. Das Programm schreibt sie deshalb nur in der Handelsbilanz ab.

## Was du für den Abschluss brauchst

1. Jede Abrechnung über Kauf, Verkauf, Dividende, Zinsen und Gebühren.
2. Den Depotauszug zum 31. Dezember mit Stückzahl und Kurs.
3. Die Steuerbescheinigung der Bank. Nur damit wird einbehaltene Steuer angerechnet.
4. Für Fonds die Anlagebedingungen oder die Angabe der Fondsgesellschaft zur Art des Fonds.
5. Für Bitcoin die Abrechnungen der Handelsplätze, Wallets und Tageskurse.

Die übrigen Schritte stehen im [Ratgeber zum Jahresabschluss der Holding](/ratgeber/holding-jahresabschluss-selber-machen). Für die E-Bilanz gibt das Programm einen Entwurf aus, mit der Überleitung von der Handelsbilanz zur Steuerbilanz. Prüfen und senden musst du ihn mit einem E-Bilanz-Programm.

## Häufige Fehler

- **Auf die Haltefrist warten.** Ein Jahr wie bei [privaten Bitcoin](/ratgeber/bitcoin-verkaufen-steuer) gibt es in der GmbH nicht.
- **Verluste mit Aktien einplanen.** Sie senken die Steuer der GmbH nicht.
- **Dividenden für steuerfrei halten.** Das gilt bei der Körperschaftsteuer erst ab 10&nbsp;% Anteil.
- **Die zweite Steuer vergessen.** Willst du das Geld privat, kommt die Steuer auf die Ausschüttung dazu. Was am Ende bleibt, zeigt für deutsche Aktien der [Vergleich privat oder Holding](/ratgeber/aktien-privat-oder-holding).

## Wann du Hilfe holen solltest

Bei Optionen, Futures, Krediten auf das Depot, Staking, Fremdwährungskonten, Anteilen ab 10&nbsp;% oder wenn eine Bank oder ein Wertpapierinstitut an der Firma beteiligt ist.
