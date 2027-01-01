---
titel: "Geld aus der eigenen GmbH privat nutzen: die Wege im Vergleich"
suchtitel: "Geld aus der GmbH entnehmen: Gehalt, Ausschüttung"
beschreibung: "Gehalt, Ausschüttung, Rückzahlung oder Darlehen: Was von 60.000 Euro Gewinn der GmbH privat ankommt, mit Bedingungen und Risiken je Weg."
kurz: "Einfach abheben darfst du Geld der GmbH nicht. Es kommt als Gehalt, als Ausschüttung, als Rückzahlung von Geld, das du der Firma gegeben hast, oder als Darlehen zu dir. Was privat ankommt, hängt von deinem übrigen Einkommen ab, und jeder Weg braucht vorher einen Vertrag oder Beschluss."
reihe: 41
veroeffentlicht: "2027-01-02"
geaendert: "2027-01-02"
geprueft: "2027-01-02"
lage: [gmbh-holding]
stichworte: [gesellschafter, ausschuettung, lohn, darlehen]
quellen:
  - text: "§ 32d EStG: 25 % und Teileinkünfteverfahren auf Antrag"
    url: https://www.gesetze-im-internet.de/estg/__32d.html
  - text: "§ 27 KStG: Rückzahlung von Einlagen"
    url: https://www.gesetze-im-internet.de/kstg_1977/__27.html
  - text: "§ 8b KStG: Ausschüttung an eine Holding"
    url: https://www.gesetze-im-internet.de/kstg_1977/__8b.html
  - text: "§ 30 GmbHG: Stammkapital darf nicht ausgezahlt werden"
    url: https://www.gesetze-im-internet.de/gmbhg/__30.html
  - text: "§ 43a GmbHG: Darlehen an Geschäftsführer"
    url: https://www.gesetze-im-internet.de/gmbhg/__43a.html
  - text: "§ 135 InsO: Rückzahlung im Jahr vor der Insolvenz"
    url: https://www.gesetze-im-internet.de/inso/__135.html
  - text: "Körperschaftsteuer-Handbuch 2026, R 8.5 und H 8.5: verdeckte Gewinnausschüttung"
    url: https://ksth.bundesfinanzministerium.de/ksth/2026/A-Koerperschaftsteuergesetz/II-Einkommen/1-Allgemeine-Vorschriften/Paragraf-8/inhalt.html
  - text: "BMF-Schreiben vom 14.10.2002: angemessenes Gehalt"
    url: https://ksth.bundesfinanzministerium.de/ksth/2026/B-Anlagen/Anlage-17/II/inhalt.html
---

## Beispiel mit erfundenen Zahlen

Kim gehört eine GmbH mit 140.000 Euro Gewinn vor Steuern. 60.000 Euro davon möchte Kim 2027 privat nutzen. Daneben hat Kim 10.000 Euro zu versteuerndes Einkommen und ist in der Geschäftsführung nicht sozialversicherungspflichtig.

| In Euro | Steuern der Firma | Kims Steuer | Privat auf dem Konto |
| --- | --- | --- | --- |
| Gehalt, 5.000 im Monat | 0,00 | 17.749,00 | 42.251,00 |
| Aus&shy;schüttung, 25&nbsp;% plus Soli | 17.895,00 | 10.841,44 | 31.263,56 |
| Aus&shy;schüttung, Teil&shy;einkünfte&shy;verfahren | 17.895,00 | 5.748,00 | 36.357,00 |
| Gehalt 2.500 im Monat, Rest mit 25&nbsp;% | 8.947,50 | 12.110,85 | 38.941,65 |
| Gehalt 2.500 im Monat, Rest Teil&shy;einkünfte&shy;verfahren | 8.947,50 | 11.043,00 | 40.009,50 |

Kranken- und Altersvorsorge zahlt Kim selbst. Diese Kosten fehlen in allen Zeilen und können je nach Weg verschieden hoch sein. Mit höherem übrigem Einkommen kostet das Gehalt mehr Steuer. Die Tabelle ist deshalb keine Rangliste.

Gerechnet ist mit dem Steuertarif von 2026, der nach dem Gesetz vom 1. Januar 2027 auch für 2027 gilt. Im Bundestag liegt ein [Entwurf für einen neuen Tarif](https://dserver.bundestag.de/btd/21/082/2108235.pdf), der schon für das ganze Jahr 2027 gelten soll, mit einem Grundfreibetrag von 12.564 statt 12.348 Euro. Wird er so beschlossen, ändern sich Kims Zahlen.

Drei weitere Wege lassen sich nicht direkt daneben stellen, weil danach noch etwas offen ist:

| Weg | Privat in Euro | Was offen bleibt |
| --- | --- | --- |
| Rücklage zurück&shy;zahlen | 30.000,00 | 12.105,00 bleiben in der Firma, der Gewinn ist noch nicht ausgeschüttet |
| Dein Darlehen zurück&shy;zahlen | 20.000,00 | 22.105,00 bleiben in der Firma, der Gewinn ist noch nicht ausgeschüttet |
| Darlehen der Firma an dich | 42.105,00 | du schuldest 42.105,00 und Zinsen |

**Mit deinen Zahlen rechnen:** Das Beispiel kommt aus `pnpm steuern auszahlungsvergleich beispiel/auszahlungsvergleich-2027.json`. Der Befehl nennt zu jedem Weg die Bedingungen und Risiken. So ist die [Datei aufgebaut](https://github.com/hecker/steuer/blob/main/docs/auszahlungsvergleichsdatei.md). Was das Programm nicht kann, steht in [Was geht nicht](https://github.com/hecker/steuer/blob/main/docs/was-geht-nicht.md). Mit einer KI im Terminal hilft die [Anleitung zum Auszahlungsvergleich](https://github.com/hecker/steuer/blob/main/.agents/skills/auszahlungsvergleich/SKILL.md).

## Gehalt

Das Gehalt senkt den Gewinn der Firma, du versteuerst es als Lohn. Vor der ersten Zahlung brauchst du einen Beschluss der Gesellschafter und einen Vertrag. Gehört dir mehr als die Hälfte, erkennt das Finanzamt nur an, was vorher klar vereinbart war und genau so gezahlt wird. Wie hoch es sein darf, steht im [Ratgeber zum Geschäftsführergehalt](/ratgeber/geschaeftsfuehrergehalt-eigene-gmbh).

## Ausschüttung

Die Firma versteuert zuerst ihren Gewinn, du danach die Ausschüttung. Der Abschluss muss festgestellt und die Ausschüttung beschlossen sein. Das Geld kommt deshalb meist erst im nächsten Jahr. So gehst du vor: [Gewinn aus der GmbH ausschütten](/ratgeber/gewinn-aus-gmbh-ausschuetten).

Mit dem Teileinkünfteverfahren zählen nur 60&nbsp;%, dafür mit deinem Steuersatz. Das geht auf Antrag ab 25&nbsp;% Anteil, oder ab 1&nbsp;%, wenn du mit maßgeblichem Einfluss für die Firma arbeitest. Der Antrag gilt auch für die vier Jahre danach, wenn du ihn nicht widerrufst.

## Rückzahlung von eigenem Geld

- **Einlage:** Geld aus der Kapitalrücklage kann steuerfrei zurückkommen. Zuerst gilt aber der ausschüttbare Gewinn als ausgezahlt. Außerdem muss das Finanzamt die Einlage im Einlagekonto festgestellt haben, und die Firma muss die Rückzahlung rechtzeitig bescheinigen.
- **Darlehen:** Hast du der Firma Geld geliehen, zahlt sie es nach Vertrag zurück. Die Tilgung ist steuerfrei, Zinsen versteuerst du. Mehr dazu im [Ratgeber zum Darlehen an die eigene GmbH](/ratgeber/darlehen-an-eigene-gmbh). Wird die Firma innerhalb eines Jahres danach insolvent, kann die Insolvenzverwaltung das Geld zurückholen.

## Darlehen der GmbH an dich

Das Geld gehört dir nicht. Du zahlst es aus versteuertem Geld zurück, mit Zinsen. Betrag, üblicher Zins, Raten, Ende und Sicherheit müssen vorher schriftlich feststehen. Ist nicht ernsthaft mit der Rückzahlung zu rechnen, ist schon die Auszahlung eine verdeckte Gewinnausschüttung. Geld, das die Firma für ihr Stammkapital braucht, darf sie Geschäftsführern nicht leihen.

## Mit einer Holding dazwischen

Gehören die Anteile einer Holding, kann der Gewinn dorthin fließen. Ab 10&nbsp;% Anteil sind dort 95&nbsp;% der Ausschüttung frei von Körperschaftsteuer. Einzelheiten stehen im [Ratgeber zur Ausschüttung an die Holding](/ratgeber/ausschuettung-an-holding). Privat ist das Geld damit noch nicht: Schüttet die Holding später aus, fällt die Steuer bei dir an.

## Häufige Fehler

- **Private Rechnungen über die Firma zahlen.** Das ist meist eine verdeckte Gewinnausschüttung.
- **Gehalt rückwirkend erhöhen.** Eine Änderung gilt nur für die Zukunft.
- **Alles auszahlen.** Die Steuern der Firma werden später fällig, und das Stammkapital muss erhalten bleiben.

## Wann du Hilfe holen solltest

Vor dem ersten Gehalt, bei mehreren Gesellschaftern, bei einem Darlehen der Firma an dich, bei knappem Geld und immer, wenn du schon Geld ohne Vertrag entnommen hast. Ob du sozialversicherungspflichtig bist, stellt die Deutsche Rentenversicherung auf Antrag fest.
