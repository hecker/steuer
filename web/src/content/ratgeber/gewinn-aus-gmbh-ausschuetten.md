---
titel: "Gewinn aus der GmbH ausschütten: Schritte, Steuer, Fristen"
suchtitel: "Gewinn aus GmbH ausschütten: Steuer und Ablauf"
beschreibung: "Gewinn privat aus der GmbH oder UG holen: Beschluss, 25 % Kapitalertragsteuer, Anmeldung am Tag der Auszahlung und Bescheinigung, mit Beispielrechnung."
kurz: "Um Gewinn auszuschütten, fassen die Gesellschafter einen Beschluss, und die GmbH behält 25 % Kapitalertragsteuer plus 5,5 % Soli darauf ein. Diese Steuer meldet und zahlt sie am selben Tag, an dem sie laut Beschluss auszahlt. Von 8.000 Euro kommen so ohne Kirchensteuer 5.890 Euro auf dem privaten Konto an."
reihe: 23
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-01"
geprueft: "2027-01-01"
lage: [gmbh-holding]
stichworte: [ausschuettung, gesellschafter, jahresabschluss]
quellen:
  - text: "§ 29 GmbHG: Anspruch auf den Gewinn"
    url: https://www.gesetze-im-internet.de/gmbhg/__29.html
  - text: "§ 42a GmbHG: Frist für den Beschluss"
    url: https://www.gesetze-im-internet.de/gmbhg/__42a.html
  - text: "§ 46 GmbHG: Beschluss der Gesellschafter"
    url: https://www.gesetze-im-internet.de/gmbhg/__46.html
  - text: "§ 48 GmbHG: Niederschrift bei nur einem Gesellschafter"
    url: https://www.gesetze-im-internet.de/gmbhg/__48.html
  - text: "§ 30 GmbHG: Stammkapital bleibt in der Firma"
    url: https://www.gesetze-im-internet.de/gmbhg/__30.html
  - text: "§ 5a GmbHG: Rücklage der UG"
    url: https://www.gesetze-im-internet.de/gmbhg/__5a.html
  - text: "§ 43a EStG: Höhe der Kapitalertragsteuer"
    url: https://www.gesetze-im-internet.de/estg/__43a.html
  - text: "§ 44 EStG: Tag der Zahlung, Abrundung und Haftung"
    url: https://www.gesetze-im-internet.de/estg/__44.html
  - text: "§ 45a EStG: Anmeldung und Steuerbescheinigung"
    url: https://www.gesetze-im-internet.de/estg/__45a.html
  - text: "§ 51a Abs. 2c EStG: Abfrage der Kirchensteuer"
    url: https://www.gesetze-im-internet.de/estg/__51a.html
  - text: "§ 4 SolzG: Solidaritätszuschlag"
    url: https://www.gesetze-im-internet.de/solzg_1995/__4.html
  - text: "§ 32d EStG: Anträge in der eigenen Steuererklärung"
    url: https://www.gesetze-im-internet.de/estg/__32d.html
  - text: "§ 3 Nr. 40 EStG: 40 % steuerfrei beim Teileinkünfteverfahren"
    url: https://www.gesetze-im-internet.de/estg/__3.html
  - text: "§ 8 KStG: Verdeckte Gewinnausschüttung"
    url: https://www.gesetze-im-internet.de/kstg_1977/__8.html
  - text: "Einkommensteuer-Handbuch, H 20.2: Wann der Gewinn als zugeflossen gilt"
    url: https://esth.bundesfinanzministerium.de/esth/2025/A-Einkommensteuergesetz/II-Einkommen-2-24b/8-Die-einzelnen-Einkunftsarten-13-24b/e-Kapitalvermoegen-20/Paragraf-20/h-20-2.html
---

Dieser Ratgeber gilt, wenn dir die Anteile privat gehören. Hält sie deine Holding, lies den [Ratgeber zur Ausschüttung an die Holding](/ratgeber/ausschuettung-an-holding).

## Beispiel mit erfundenen Zahlen

Eine GmbH schüttet 20.000 Euro aus. Anna hält 60&nbsp;% und zahlt 9&nbsp;% Kirchensteuer, Ben hält 40&nbsp;% und ist in keiner Kirche. Beschluss am 1. Juni 2026, Auszahlung am 15. Juni 2026.

| In Euro | Anna | Ben |
| --- | --- | --- |
| Anteil am Gewinn | 12.000,00 | 8.000,00 |
| Kapitalertrag&shy;steuer | 2.933,99 | 2.000,00 |
| Soli | 161,36 | 110,00 |
| Kirchensteuer | 264,06 | 0,00 |
| **Auszahlung** | **8.640,59** | **5.890,00** |

An das Finanzamt gehen 5.468,42 Euro, auch am 15. Juni. Die Kapitalertragsteuer wird dafür auf volle Euro abgerundet. Annas Satz liegt etwas unter 25&nbsp;%, weil das Gesetz die Kirchensteuer dabei berücksichtigt.

Die Steuer der GmbH auf ihren Gewinn ist schon vorher angefallen. Ausgeschüttet wird, was danach übrig ist. 2027 gelten für den Abzug dieselben Sätze.

**Mit deinen Zahlen rechnen:** Das Beispiel kommt aus `pnpm steuern ausschuettung beispiel/ausschuettung-2026.json`. Mit `--protokoll` bekommst du einen Entwurf für den Beschluss, mit `--bescheinigung` nach der Auszahlung die Steuerbescheinigungen. So ist die [Datei aufgebaut](https://github.com/hecker/steuern/blob/main/docs/ausschuettungsdatei.md). Was das Programm nicht kann, steht in [Was geht nicht](https://github.com/hecker/steuern/blob/main/docs/was-geht-nicht.md). Mit einer KI im Terminal hilft die [Anleitung zur Gewinnausschüttung](https://github.com/hecker/steuern/blob/main/.agents/skills/gewinnausschuettung/SKILL.md).

## Schritt für Schritt

1. **Abschluss feststellen.** Die Gesellschafter beschließen über Abschluss und Gewinn, in einer kleinen GmbH spätestens elf Monate nach Ende des Geschäftsjahres, sonst acht.
2. **Prüfen, was verteilt werden darf.** Das Stammkapital muss gedeckt bleiben, und die Firma muss danach ihre Rechnungen zahlen können. Eine UG legt vorher ein Viertel des Jahresüberschusses, nach Abzug eines alten Verlusts, in die Rücklage.
3. **Kirchensteuer abfragen.** Die GmbH fragt beim Bundeszentralamt für Steuern ab, ob sie für die Gesellschafter Kirchensteuer einbehalten muss. Das geschieht einmal im Jahr zwischen dem 1. September und dem 31. Oktober, und außerdem, wenn jemand neu dazukommt.
4. **Beschluss schreiben,** mit Betrag und Tag der Auszahlung. Gehört dir alles allein, musst du ihn sofort aufschreiben und unterschreiben. Dafür gibt es eine [Vorlage](/vorlagen/gesellschafterbeschluss-jahresabschluss).
5. **Steuer anmelden und zahlen.** Das macht die GmbH über ELSTER, spätestens am Tag der Auszahlung.
6. **Den Rest überweisen** und jedem Gesellschafter eine Steuerbescheinigung geben.

## Musst du privat noch etwas tun?

Meist ist deine Steuer damit erledigt. Drei Anträge in der eigenen Steuererklärung können das Ergebnis ändern:

- **Sparer-Pauschbetrag:** Die eigene GmbH darf ihn nicht abziehen. Sind von deinen 1.000 Euro noch welche frei, geht das über die Anlage KAP.
- **Persönlicher Steuersatz:** Liegt er unter 25&nbsp;%, kannst du ihn für alle Kapitalerträge des Jahres beantragen.
- **Teileinkünfteverfahren:** 40&nbsp;% bleiben frei, der Rest zählt mit deinem persönlichen Satz. Das geht ab 25&nbsp;% Anteil, oder ab 1&nbsp;%, wenn du für die GmbH arbeitest und maßgeblichen Einfluss hast. Den Antrag stellst du spätestens mit der ersten Erklärung für das Jahr. Er gilt auch für die nächsten vier Jahre, solange du ihn nicht widerrufst. Nach einem Widerruf gibt es ihn für diesen Anteil nicht noch einmal.

Ben hat im Beispiel 30.000 Euro anderes Einkommen nach allen Abzügen, 500 Euro Kosten für die Beteiligung und seinen Pauschbetrag noch ganz frei. Mit dem festen Satz bekäme er 263,75 Euro zurück, mit dem Teileinkünfteverfahren 807,00 Euro. Bei höherem Einkommen sieht das anders aus.

## Häufige Fehler

- **Bis zum 10. des nächsten Monats warten.** Diese Frist kennst du von der Umsatzsteuer. Hier zählt der Tag der Auszahlung.
- **Keinen Tag im Beschluss nennen.** Dann gilt der Tag nach dem Beschluss.
- **Den vollen Betrag überweisen.** Behält die GmbH zu wenig ein, haftet sie für die Steuer.
- **Geld einfach entnehmen.** Ohne Beschluss fehlt die Grundlage. Das Finanzamt kann darin eine verdeckte Ausschüttung sehen. Auch ein [Gehalt](/ratgeber/geschaeftsfuehrergehalt-eigene-gmbh) musst du vorher vereinbaren. Alle Wege stehen im [Vergleich](/ratgeber/geld-aus-gmbh-entnehmen).
- **Den Jahreswechsel übersehen.** Bei Gesellschaftern, die die GmbH beherrschen, gilt das Geld in der Regel schon am Tag des Beschlusses als zugeflossen, auch bei späterer Auszahlung.

## Wann du Hilfe holen solltest

Bei knappem Geld in der Firma, alten Verlusten, Rückzahlung von Einlagen, Verteilung abweichend von den Anteilen, Gesellschaftern im Ausland oder wenn Beschluss und Auszahlung in verschiedenen Jahren liegen.
