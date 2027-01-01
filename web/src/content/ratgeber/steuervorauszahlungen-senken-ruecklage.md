---
titel: "Vorauszahlungen senken und genug für Steuern zurücklegen"
suchtitel: "Steuervorauszahlung anpassen und Rücklage berechnen"
beschreibung: "Gewinn gesunken? So lässt du Vorauszahlungen für Einkommensteuer und Gewerbesteuer anpassen und rechnest aus, wie viel du monatlich zurücklegst. Stand 2027."
kurz: "Sinkt dein Gewinn, kannst du beim Finanzamt formlos oder über „Mein ELSTER“ niedrigere Vorauszahlungen beantragen. Bis der neue Bescheid da ist, gelten die alten Beträge. Wie viel du zurücklegen solltest, hängt von Gewinn, Hebesatz und den nächsten Zahlungstagen ab, ein fester Prozentsatz passt selten."
reihe: 22
lage: [selbststaendig, finanzamt]
stichworte: [vorauszahlungen, gewerbesteuer]
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
quellen:
  - text: "§ 37 EStG: Vorauszahlungen zur Einkommensteuer"
    url: https://www.gesetze-im-internet.de/estg/__37.html
  - text: "Einkommensteuer-Handbuch 2025, H 37: gleich hohe Raten"
    url: https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/VI-Steuererhebung-36-47/1-Erhebung-der-Einkommensteuer-36-37b/Paragraf-37/inhalt.html
  - text: "§ 32a EStG: Steuertarif"
    url: https://www.gesetze-im-internet.de/estg/__32a.html
  - text: "§ 35 EStG: Anrechnung der Gewerbesteuer"
    url: https://www.gesetze-im-internet.de/estg/__35.html
  - text: "§ 19 GewStG: Vorauszahlungen zur Gewerbesteuer"
    url: https://www.gesetze-im-internet.de/gewstg/__19.html
  - text: "Gewerbesteuer-Handbuch 2024, R 19.1 und R 19.2"
    url: https://gewsth.bundesfinanzministerium.de/gewsth/2024/A-Gewerbesteuergesetz/V-Entstehung-Festsetzung-und-Erhebung-der-Steuer/Paragraf-19/inhalt.html
  - text: "„Mein ELSTER“: alle Formulare"
    url: https://www.elster.de/eportal/formulare-leistungen/alleformulare
  - text: "§ 108 AO: Zahlungstag am Wochenende"
    url: https://www.gesetze-im-internet.de/ao_1977/__108.html
---

## Wann welche Rate fällig ist

| Steuer | Zahlungstage | wer entscheidet |
| --- | --- | --- |
| Einkommen&shy;steuer | 10. März, Juni, September, Dezember | Finanzamt |
| Gewerbe&shy;steuer | 15. Februar, Mai, August, November | Gemeinde |

Fällt der Tag auf ein Wochenende oder einen Feiertag, zählt der nächste Werktag. Die Höhe richtet sich zuerst nach deinem letzten Steuerbescheid. Läuft es schlechter als damals, zahlst du zu viel voraus.

## Beispiel: Der größte Kunde ist weg

Eine erfundene Fahrradwerkstatt hat von Januar bis März 2027 noch 12.000 Euro Gewinn gemacht. Geht es so weiter, sind es 48.000 Euro im Jahr. 9.000 Euro Abzüge kommen weg, zum Beispiel für die Krankenversicherung. Der Hebesatz ist 400&nbsp;%.

| | fest&shy;gesetzt | erwartet | neue Rate |
| --- | --- | --- | --- |
| Einkommen&shy;steuer | 12.000&nbsp;€ | 3.606&nbsp;€ | 901&nbsp;€ |
| Gewerbe&shy;steuer | 7.600&nbsp;€ | 3.288&nbsp;€ | 822&nbsp;€ |

Die Raten waren bisher 3.000 und 1.900 Euro. Die Einkommensteuer ist so niedrig, weil ein Teil der [Gewerbesteuer angerechnet](/ratgeber/gewerbesteuer-berechnen) wird. Kirchensteuer fehlt in dieser Rechnung.

## Und wie viel zurücklegen?

Bis ein neuer Bescheid da ist, muss die Werkstatt die alten Raten zahlen. Dazu kommen angenommen 1.500 Euro Umsatzsteuer je Quartal. Ende April sind noch 20.700 Euro offen, 2.000 Euro liegen schon auf der Seite.

Damit das Geld an jedem Zahlungstag reicht, muss sie **2.078 Euro im Monat** zurücklegen. Folgt das Finanzamt dem Antrag, rechnet sie neu und der Betrag sinkt.

**So gehst du vor:**

1. Umsatzsteuer gleich nach jedem Zahlungseingang zur Seite legen. Sie gehört dir nicht.
2. Den Gewinn des Jahres schätzen, lieber etwas zu hoch.
3. Steuer ausrechnen und mit den festgesetzten Raten vergleichen.
4. Bis zum nächsten großen Zahlungstag aufteilen.
5. Jedes Quartal neu rechnen.

Im ersten Jahr der Selbständigkeit gibt es oft noch keine Raten. Dann kommt die Steuer für das ganze Jahr auf einmal, und kurz darauf folgen die ersten Vorauszahlungen.

**Mit deinen Zahlen rechnen:** `pnpm steuern vorauszahlungen beispiel/vorauszahlungen-2027.json` zeigt dieses Beispiel mit allen Terminen. So ist die [Datei aufgebaut](https://github.com/hecker/steuern/blob/main/docs/vorauszahlungsdatei.md). Mit `--schreiben` kommen die Entwürfe für beide Briefe heraus.

## So stellst du den Antrag

- **Finanzamt:** In „Mein ELSTER“ gibt es den „Antrag auf Anpassung von Vorauszahlungen“, ein Brief geht auch. Nenn den erwarteten Gewinn, den Grund und deine Zahlen bis heute.
- **Gewerbesteuer:** Bitte das Finanzamt zugleich, den Messbetrag für die Vorauszahlungen neu festzusetzen. Daran ist die Gemeinde gebunden. Du kannst auch direkt bei der Gemeinde fragen.
- **Zeitpunkt:** Am meisten hilft es vor dem nächsten Zahlungstag. Möglich ist die Anpassung für 2027 noch bis zum 31. März 2029.

## Häufige Fehler

- **Einfach weniger überweisen.** Dann entsteht ein [Säumniszuschlag](/ratgeber/steuererklaerung-zu-spaet-abgegeben).
- **Zu knapp schätzen.** Was fehlt, kommt mit dem Steuerbescheid als Nachzahlung.
- **Einen guten Monat hochrechnen.** Bei Saisongeschäft trägst du besser eigene Werte für den Rest des Jahres ein.
- **Steigenden Gewinn vergessen.** Das Finanzamt kann Raten auch nachträglich erhöhen.

## Wann du Hilfe holen solltest

Wenn du eine fällige Rate nicht zahlen kannst, wenn mehrere Betriebe oder Gemeinden beteiligt sind oder wenn du einen Verlust ins Vorjahr zurücktragen willst.
