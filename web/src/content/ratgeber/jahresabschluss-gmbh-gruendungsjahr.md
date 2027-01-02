---
titel: "GmbH im Gründungsjahr: Eröffnungsbilanz und erster Jahresabschluss"
suchtitel: "Eröffnungsbilanz und erster Jahresabschluss der GmbH"
beschreibung: "Eröffnungsbilanz und Jahresabschluss im Gründungsjahr einer GmbH oder UG: Stichtag, Beispiel mit Zahlen, Gewerbesteuer und Fristen für 2026. Stand 2027."
kurz: "Eine neue GmbH oder UG braucht zwei Bilanzen: eine Eröffnungsbilanz auf den Tag beim Notar und den ersten Jahresabschluss auf den 31. Dezember. Das erste Geschäftsjahr ist meistens kürzer als zwölf Monate. Auch ohne Umsatz musst du beides machen und Steuererklärungen abgeben."
reihe: 23
lage: [gmbh-holding]
stichworte: [gruendung, jahresabschluss]
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-02"
geprueft: "2027-01-01"
quellen:
  - text: "§ 242 HGB: Eröffnungsbilanz und Jahresabschluss"
    url: https://www.gesetze-im-internet.de/hgb/__242.html
  - text: "§ 240 HGB: Geschäftsjahr höchstens zwölf Monate"
    url: https://www.gesetze-im-internet.de/hgb/__240.html
  - text: "§ 272 HGB: Nicht eingefordertes Kapital"
    url: https://www.gesetze-im-internet.de/hgb/__272.html
  - text: "§ 264 HGB: Frist zum Aufstellen"
    url: https://www.gesetze-im-internet.de/hgb/__264.html
  - text: "§ 267 HGB: Größe im Gründungsjahr"
    url: https://www.gesetze-im-internet.de/hgb/__267.html
  - text: "§ 267a HGB: Kleinstgesellschaft"
    url: https://www.gesetze-im-internet.de/hgb/__267a.html
  - text: "§ 326 HGB: Hinterlegen statt offenlegen"
    url: https://www.gesetze-im-internet.de/hgb/__326.html
  - text: "§ 42a GmbHG: Frist für die Feststellung"
    url: https://www.gesetze-im-internet.de/gmbhg/__42a.html
  - text: "§ 7 GmbHG: Einzahlung vor der Anmeldung"
    url: https://www.gesetze-im-internet.de/gmbhg/__7.html
  - text: "§ 5a GmbHG: Besonderheiten der UG"
    url: https://www.gesetze-im-internet.de/gmbhg/__5a.html
  - text: "§ 5b EStG: E-Bilanz, auch für die Eröffnungsbilanz"
    url: https://www.gesetze-im-internet.de/estg/__5b.html
  - text: "§ 149 AO: Abgabefrist"
    url: https://www.gesetze-im-internet.de/ao_1977/__149.html
  - text: "§ 11 GewStG: Messbetrag"
    url: https://www.gesetze-im-internet.de/gewstg/__11.html
  - text: "Gewerbesteuer-Handbuch 2024, R 2.5: Beginn der Steuerpflicht"
    url: https://gewsth.bundesfinanzministerium.de/gewsth/2024/A-Gewerbesteuergesetz/I-Allgemeines/Paragraf-2/inhalt.html
  - text: "Körperschaftsteuer-Handbuch 2026, H 1.1: Beginn mit dem Notarvertrag"
    url: https://ksth.bundesfinanzministerium.de/ksth/2026/A-Koerperschaftsteuergesetz/I-Steuerpflicht/Paragraf-1/inhalt.html
---

## Drei Daten, die du brauchst

| Tag | wofür er zählt |
| --- | --- |
| Termin beim Notar | Eröffnungs&shy;bilanz, Beginn von Geschäfts&shy;jahr und Körperschaft&shy;steuer |
| Eintragung im Handels&shy;register oder früherer Start nach außen | Beginn der Gewerbe&shy;steuer |
| 31. Dezember | erster Jahres&shy;abschluss, wenn der Vertrag nichts anderes sagt |

## Die Eröffnungsbilanz

Sie zeigt, womit die GmbH startet. Bei einer Bargründung ist das nur das Geld, das die Gesellschafter einzahlen müssen. Auf welchen Tag genau sie gehört, sagt das Gesetz nicht. Wir nehmen den Tag beim Notar.

**Erfundenes Beispiel:** Die Teeschule Nebelhorn GmbH war am 10. April 2026 beim Notar. Das Stammkapital ist 25.000 Euro, die Hälfte ist sofort fällig.

| Eröffnungsbilanz, 10.04.2026 | in Euro |
| --- | --- |
| Vermögen: eingeforderte, noch nicht gezahlte Einlagen | 12.500 |
| Kapital: eingefordertes Kapital | 12.500 |

Daneben steht der Rest: gezeichnetes Kapital 25.000 Euro, davon 12.500 Euro noch nicht eingefordert. Bei einer UG muss das ganze Kapital vor der Anmeldung eingezahlt sein.

## Der erste Jahresabschluss

Die Teeschule wurde am 18. Mai eingetragen und hat am 1. Juni eröffnet. Bis Dezember sind auch die zweiten 12.500 Euro eingezahlt. Der Hebesatz ist 410&nbsp;%.

| 10.04. bis 31.12.2026 | in Euro |
| --- | --- |
| Umsatz | 25.000,00 |
| Abschreibung | −450,00 |
| übrige Kosten | −6.850,00 |
| **Ergebnis vor Steuern** | **17.700,00** |
| Körperschaft&shy;steuer 15&nbsp;% | −2.655,00 |
| Soli | −146,02 |
| Gewerbe&shy;steuer | −2.812,60 |
| **Jahres&shy;überschuss** | **12.086,38** |

**Die Falle bei der Gewerbesteuer:** 1.900 Euro hat die GmbH ausgegeben, bevor sie eingetragen war, vor allem für Notar, Register und die erste Miete. Diese Kosten senken die Körperschaftsteuer. Bei der Gewerbesteuer zählen sie nicht. Sie wird deshalb auf 19.600 Euro berechnet.

Kosten von vor dem Notartermin sind ein eigenes Thema: [Gründungskosten vor dem Start](/ratgeber/gruendungskosten-vor-dem-start).

**Selbst nachrechnen:** `pnpm steuern gmbh beispiel/gmbh-gruendung-2026.json --angaben beispiel/gmbh-gruendung-abschluss-2026.json` zeigt beide Bilanzen, die Steuern und die Fristen. Für deine GmbH legst du zwei eigene Dateien an, so sind sie [aufgebaut](https://github.com/hecker/steuer/blob/main/docs/abschlussdatei.md#gruendung). Das Programm kann das Gründungsjahr nur, wenn du bar gegründet hast. Die E-Bilanz schreibt es als Entwurf, für die Eröffnungsbilanz eine eigene Datei. Beide Dateien sind noch nicht mit dem Prüfprogramm des Finanzamts geprüft.

## Fristen für 2026

| Aufgabe | spätestens |
| --- | --- |
| Abschluss aufstellen, kleine GmbH | 30. Juni 2027 |
| Steuer&shy;erklärungen und E-Bilanz, ohne Steuer&shy;beratung | 2. August 2027 |
| Abschluss feststellen | 30. November 2027 |
| beim Unternehmens&shy;register einreichen | 31. Dezember 2027 |

Auch die Eröffnungsbilanz geht elektronisch an das Finanzamt. Für die Größe deiner GmbH zählt im ersten Jahr nur der erste Stichtag. Die meisten Gründungen sind Kleinstgesellschaften, dann reicht [Hinterlegen](/ratgeber/jahresabschluss-offenlegen-oder-hinterlegen).

## Häufige Fehler

- **Die Eröffnungsbilanz vergessen,** weil noch nichts passiert ist.
- **Den Tag der Eintragung als Beginn nehmen.** Die Buchhaltung startet beim Notar.
- **Ein Jahr ohne Umsatz nicht melden.** Die Pflichten gelten trotzdem, und nur so wird dein Verlust festgestellt.
- **Private Zahlungen nicht aufschreiben.** Was du für die GmbH ausgelegt hast, schuldet sie dir.

## Wann du Hilfe holen solltest

Bei einer Sachgründung, wenn du Auto, Software oder einen laufenden Betrieb einbringst, wenn das Kapital nicht voll eingezahlt ist und wenn die Schulden das Vermögen übersteigen.
