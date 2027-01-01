---
titel: "Das Finanzamt fordert Belege an: So antwortest du"
suchtitel: "Finanzamt fordert Belege: Frist, Antwort, Muster"
beschreibung: "Brief vom Finanzamt mit Fragen zur Steuererklärung? So rechnest du die Frist, findest fehlende Belege und schreibst die Antwort, mit Muster. Stand 2027."
kurz: "Antworte bis zu dem Tag, der im Brief steht, und nur auf das, was gefragt ist. Schick Kopien und behalte die Originale. Fehlt ein Beleg, sag das offen, besorg eine Zweitschrift oder bitte vor Ablauf um mehr Zeit."
reihe: 29
lage: [finanzamt, selbststaendig]
stichworte: [belege, fristen]
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
quellen:
  - text: "§ 93 AO: Das Finanzamt darf fragen"
    url: https://www.gesetze-im-internet.de/ao_1977/__93.html
  - text: "§ 97 AO: Unterlagen vorlegen"
    url: https://www.gesetze-im-internet.de/ao_1977/__97.html
  - text: "§ 90 AO: Mitwirken bei der Klärung"
    url: https://www.gesetze-im-internet.de/ao_1977/__90.html
  - text: "§ 109 AO: Frist verlängern"
    url: https://www.gesetze-im-internet.de/ao_1977/__109.html
  - text: "§ 122 AO: Wann ein Brief als angekommen gilt"
    url: https://www.gesetze-im-internet.de/ao_1977/__122.html
  - text: "§ 108 AO: Fristen rechnen"
    url: https://www.gesetze-im-internet.de/ao_1977/__108.html
  - text: "§ 162 AO: Schätzung, wenn Angaben fehlen"
    url: https://www.gesetze-im-internet.de/ao_1977/__162.html
  - text: "§ 153 AO: Fehler anzeigen"
    url: https://www.gesetze-im-internet.de/ao_1977/__153.html
  - text: "§ 164 AO: Änderung unter Vorbehalt"
    url: https://www.gesetze-im-internet.de/ao_1977/__164.html
  - text: "§ 173 AO: Änderung wegen neuer Tatsachen"
    url: https://www.gesetze-im-internet.de/ao_1977/__173.html
  - text: "§ 351 AO: Einspruch gegen eine Änderung"
    url: https://www.gesetze-im-internet.de/ao_1977/__351.html
  - text: "„Mein ELSTER“: alle Formulare"
    url: https://www.elster.de/eportal/formulare-leistungen/alleformulare
  - text: "§ 15 UStG: Vorsteuer nur mit Rechnung"
    url: https://www.gesetze-im-internet.de/ustg_1980/__15.html
---

Eine Nachfrage ist normal. Belege schickst du mit der Steuererklärung meist nicht mit, deshalb fragt das Finanzamt bei einzelnen Punkten nach.

## Schritt für Schritt

1. **Frist finden.** Steht ein Datum im Brief, gilt das.
2. **Jede Frage einzeln abschreiben.**
3. **Zu jeder Frage Buchung und Beleg suchen.**
4. **Kurz antworten,** in derselben Reihenfolge wie im Brief.
5. **Kopien nummerieren und beilegen.** In „Mein ELSTER“ heißt das Formular „Belegnachreichung“.
6. **Eine Kopie der Antwort behalten,** mit dem Tag des Versands.

**Frist in Wochen?** Ein Beispiel: Der Brief ist vom 7. Dezember 2026 und nennt vier Wochen. Er gilt am 11. Dezember als angekommen. Letzter Tag ist der **8. Januar 2027**. Nennt der Brief einen anderen Beginn, gilt der Brief.

## Muster für die Antwort

Erfundenes Beispiel eines Fotostudios:

> Einkommensteuer 2025, Ihr Schreiben vom 07.12.2026
>
> Sehr geehrte Damen und Herren,
>
> zu Ihren Fragen teile ich Ihnen mit:
>
> 1. Wofür wurde die Kamera gekauft? Für Aufträge von Kunden. Privat nutze ich eine andere. Anlage 1.
> 2. Mietrechnung für das Studio: Die Rechnung liegt bei. Anlage 2.
>
> Anlagen in Kopie: 1. Rechnung der Kamera vom 10.03.2025, 2. Mietrechnung 1. Quartal 2025

Dazu kommen deine Steuernummer, Anschrift und Unterschrift.

**Mit deinen Angaben:** `pnpm steuern pruefung beispiel/pruefung-2026.json` rechnet die Frist, mit `--vorlage antwort` kommt dieser Brief heraus. So ist die [Datei aufgebaut](https://github.com/hecker/steuern/blob/main/docs/pruefungsdatei.md).

## Wenn du Belege nicht mehr hast

Finde zuerst heraus, was wirklich fehlt. `pnpm steuern belege deine-datei.json` zeigt Buchungen ohne Beleg. Im [erfundenen Steuerordner](https://github.com/hecker/steuern/tree/main/beispiel/steuerordner/2026) sind das zwei von 21 Buchungen: Speicherkarten und ein Geschäftsessen. Wie du Belege und Buchungen verbindest, steht in der [Anleitung zur Belegablage](https://github.com/hecker/steuern/blob/main/docs/belegablage.md).

- **Rechnung:** Kopie beim Verkäufer oder im Kundenkonto holen.
- **Nachweis der Zahlung:** Kontoauszug beilegen.
- **Kopie gibt es nicht mehr:** [Eigenbeleg](/vorlagen/eigenbeleg) schreiben, mit heutigem Datum und Grund.

Ob das Finanzamt einen Eigenbeleg anerkennt, entscheidet es im Einzelfall. Die Vorsteuer bekommst du damit nicht, dafür brauchst du die Rechnung. Kannst du etwas nicht belegen, streicht das Finanzamt den Abzug oder schätzt.

**Datiere nie etwas zurück und ändere keine Belege.** Aus einer fehlenden Quittung kann sonst ein Strafverfahren werden.

## Die Zeit reicht nicht

Bitte vor dem letzten Tag um eine längere Frist, mit dem wahren Grund und einem neuen Datum. Verlängert ist sie erst, wenn das Finanzamt zustimmt. Kommt gar keine Antwort von dir, entscheidet es ohne deine Angaben.

## Nachfrage nach dem Steuerbescheid

Auch das kommt vor. Steht der Bescheid unter Vorbehalt der Nachprüfung, kann das Finanzamt ihn noch ändern. Sonst geht das nur aus bestimmten Gründen, zum Beispiel bei neuen Tatsachen. Kommt ein geänderter Bescheid, beginnt eine [neue Einspruchsfrist](/ratgeber/einspruchsfrist-steuerbescheid-pruefen) für die Änderung.

## Häufige Fehler

- **Den ganzen Ordner schicken.** Das führt zu neuen Fragen.
- **Originale weggeben.** Du musst sie selbst [weiter aufbewahren](/ratgeber/belege-aufbewahren).
- **Einen entdeckten Fehler verschweigen.** War deine Erklärung falsch und fehlt dadurch Steuer, musst du das unverzüglich anzeigen und richtigstellen.

## Wann du Hilfe holen solltest

Wenn eine Außenprüfung angekündigt ist, wenn es um ein Straf- oder Bußgeldverfahren geht oder wenn ein Fehler Absicht gewesen sein könnte. Sprich dann mit einer Steuerberatung oder Kanzlei, bevor du antwortest.
