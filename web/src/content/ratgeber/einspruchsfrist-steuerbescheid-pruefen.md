---
titel: "Steuerbescheid prüfen und Einspruchsfrist ausrechnen"
suchtitel: "Einspruchsfrist Steuerbescheid berechnen und prüfen"
beschreibung: "So prüfst du deinen Steuerbescheid und rechnest die Einspruchsfrist aus, mit Beispiel und der neuen Regel für elektronische Bescheide ab 2027. Stand 2027."
kurz: "Du hast einen Monat Zeit für den Einspruch, gerechnet ab dem vierten Tag nach dem Versand des Bescheids. Fällt ein Ende auf ein Wochenende oder einen Feiertag, zählt der nächste Werktag. Vergleich in dieser Zeit jede Zahl im Bescheid mit deiner Erklärung."
reihe: 21
lage: [finanzamt, selbststaendig]
stichworte: [einspruch, fristen]
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
quellen:
  - text: "§ 122 AO: Bescheid per Post gilt am vierten Tag als bekannt"
    url: https://www.gesetze-im-internet.de/ao_1977/__122.html
  - text: "§ 122a AO: Bescheid zum Abruf"
    url: https://www.gesetze-im-internet.de/ao_1977/__122a.html
  - text: "Art. 97 § 28 EGAO: Elektronische Bescheide als Regel ab 2027"
    url: https://www.gesetze-im-internet.de/aoeg_1977/art_97__28.html
  - text: "§ 108 AO: Fristende am Wochenende oder Feiertag"
    url: https://www.gesetze-im-internet.de/ao_1977/__108.html
  - text: "§ 355 AO: Einspruchsfrist"
    url: https://www.gesetze-im-internet.de/ao_1977/__355.html
  - text: "§ 356 AO: Fehlende Belehrung"
    url: https://www.gesetze-im-internet.de/ao_1977/__356.html
  - text: "§ 357 AO: Form des Einspruchs"
    url: https://www.gesetze-im-internet.de/ao_1977/__357.html
  - text: "§ 361 AO: Zahlung trotz Einspruch"
    url: https://www.gesetze-im-internet.de/ao_1977/__361.html
  - text: "§ 367 AO: Das Finanzamt prüft alles neu"
    url: https://www.gesetze-im-internet.de/ao_1977/__367.html
  - text: "§ 110 AO: Frist ohne Schuld verpasst"
    url: https://www.gesetze-im-internet.de/ao_1977/__110.html
  - text: "§ 129 AO: Schreib- und Rechenfehler"
    url: https://www.gesetze-im-internet.de/ao_1977/__129.html
  - text: "§ 164 AO: Vorbehalt der Nachprüfung"
    url: https://www.gesetze-im-internet.de/ao_1977/__164.html
  - text: "§ 172 AO: Antrag auf Änderung"
    url: https://www.gesetze-im-internet.de/ao_1977/__172.html
  - text: "§ 173 AO: Neue Tatsachen"
    url: https://www.gesetze-im-internet.de/ao_1977/__173.html
---

## So rechnest du die Frist

Mit erfundenen Zahlen, Bescheid vom 14. September 2026:

| Schritt | Tag |
| --- | --- |
| Finanzamt gibt den Brief zur Post | Montag, 14. September |
| vierter Tag, gilt als angekommen | Freitag, 18. September |
| einen Monat später | Sonntag, 18. Oktober |
| **letzter Tag für den Einspruch** | **Montag, 19. Oktober 2026** |

Der Einspruch muss an diesem Tag beim Finanzamt sein. Kam der Brief nachweislich später an, zählt der spätere Tag. Heb deshalb den Umschlag auf. Fehlt die Belehrung über den Einspruch, hast du ein Jahr.

**Neu ab 2027:** Hast du die Erklärung selbst über „Mein ELSTER“ abgegeben, soll auch der Bescheid dort zum Abruf bereitliegen. Die Frist läuft ab dem vierten Tag nach der Bereitstellung, auch wenn du ihn nicht öffnest. Willst du weiter Post, kannst du das beantragen. Der Antrag gilt nur für die Zukunft.

## So prüfst du den Bescheid

1. **Name, Steuernummer und Jahr.**
2. **Erläuterungen am Ende lesen.** Dort steht, was das Finanzamt geändert hat und warum.
3. **Einkünfte vergleichen,** jede Zeile mit deiner Erklärung.
4. **Abzüge vergleichen:** Spenden, Versicherungen, Werbungskosten, Kinder.
5. **Abgezogene Beträge:** Lohnsteuer und Vorauszahlungen müssen vollständig sein.
6. **Auf Zusätze achten,** zum Beispiel „unter Vorbehalt der Nachprüfung“ oder „vorläufig“.
7. **Neue Vorauszahlungen ansehen.** Passen sie nicht mehr, kannst du sie [anpassen lassen](/ratgeber/steuervorauszahlungen-senken-ruecklage).

**Im Beispiel** hat eine Maklerin diese Zahlen vor sich:

| | erklärt | festgesetzt |
| --- | --- | --- |
| Einkünfte aus Gewerbe | 75.712&nbsp;€ | 75.712&nbsp;€ |
| Spenden | 300&nbsp;€ | 0&nbsp;€ |
| zu versteuern | 60.868&nbsp;€ | 61.132&nbsp;€ |
| **Einkommen&shy;steuer** | **7.587&nbsp;€** | **7.690&nbsp;€** |

Die Spenden fehlen, das kostet 103 Euro. Hat sie die Bestätigung, kann sie diese mit dem Einspruch schicken.

**Mit deinen Zahlen rechnen:** `pnpm steuern bescheid beispiel/bescheid-2025.json` rechnet dieses Beispiel nach, mit Frist und Unterschieden. Trag deine Werte in eine eigene Datei ein, so ist sie [aufgebaut](https://github.com/hecker/steuern/blob/main/docs/bescheiddatei.md). Bescheide an Ehepaare und den Gewerbesteuerbescheid der Gemeinde kann das Programm nicht.

## Einspruch einlegen

Das geht in „Mein ELSTER“ oder per Brief. Schreib dazu, welchen Bescheid du meinst, was falsch ist und warum. Die Begründung darf nachkommen.

Der Einspruch schiebt die Zahlung nicht auf. Dafür brauchst du zusätzlich einen Antrag auf [Aussetzung der Vollziehung](/ratgeber/geschaetzter-steuerbescheid).

Geht es nur um einen klaren Punkt, reicht auch ein Antrag auf Änderung. Auch er muss vor Ablauf des Monats gestellt sein, wenn du weniger Steuer willst.

## Frist verpasst?

| Lage | Möglichkeit |
| --- | --- |
| Vorbehalt der Nach&shy;prüfung im Bescheid | Änderung beantragen, solange der Vorbehalt gilt |
| Schreib- oder Rechen&shy;fehler des Finanzamts | Berichtigung verlangen |
| Tatsache wird erst jetzt bekannt | Änderung, wenn dich kein grobes Verschulden trifft |
| ohne Schuld verhindert | Antrag binnen eines Monats, nachdem das Hindernis weg ist |

Sonst bleibt der Bescheid meistens, wie er ist.

## Häufige Fehler

- **Ab dem Tag rechnen, an dem du den Brief geöffnet hast.**
- **Auf eine Antwort am Telefon vertrauen.** Ein Anruf hält die Frist nicht an.
- **Nur auf die Endsumme schauen.** Auch bei einer Erstattung kann ein Abzug fehlen.

## Wann du Hilfe holen solltest

Wenn der letzte Tag nah ist und du den Grund für die Abweichung nicht verstehst, oder wenn es um eine Rechtsfrage und viel Geld geht. Das Finanzamt prüft im Einspruch den ganzen Bescheid und kann ihn nach einem Hinweis auch zu deinem Nachteil ändern.
