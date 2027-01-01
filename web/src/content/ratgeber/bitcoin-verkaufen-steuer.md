---
titel: "Bitcoin verkaufen: Wann ist der Gewinn steuerfrei?"
suchtitel: "Bitcoin verkaufen: Haltefrist, Freigrenze, Tausch"
beschreibung: "Nach mehr als einem Jahr ist der Gewinn aus Bitcoin steuerfrei. Was bei Tausch, Freigrenze und Staking gilt und was der Entwurf ab 2027 ändern würde."
kurz: "Liegen zwischen Kauf und Verkauf mehr als ein Jahr, ist der Gewinn aus privaten Bitcoin steuerfrei. Verkaufst du früher, bleibt er nur frei, wenn alle privaten Veräußerungsgewinne des Jahres zusammen unter 1.000 Euro liegen. Ein Tausch in eine andere Kryptowährung zählt wie ein Verkauf. Für Käufe ab 2027 plant das Finanzministerium neue Regeln, am 1. Januar 2027 war das ein Entwurf."
reihe: 20
veroeffentlicht: "2027-01-01"
geaendert: "2027-01-02"
geprueft: "2027-01-01"
lage: [geldanlage]
stichworte: [krypto, geldanlage]
quellen:
  - text: "§ 23 EStG: Haltefrist, Freigrenze und Verluste"
    url: https://www.gesetze-im-internet.de/estg/__23.html
  - text: "§ 22 Nr. 3 EStG: Staking und andere Leistungen"
    url: https://www.gesetze-im-internet.de/estg/__22.html
  - text: "§ 188 BGB: Wann eine Jahresfrist endet"
    url: https://www.gesetze-im-internet.de/bgb/__188.html
  - text: "BMF-Schreiben vom 6. März 2025 zu Kryptowerten"
    url: https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.html
  - text: "Bundesregierung, Drucksache 21/9451, Antwort auf Frage 1: Anlage SO ab 2026"
    url: https://dserver.bundestag.de/btd/21/094/2109451.pdf
  - text: "Referentenentwurf vom 30. September 2026 zur Besteuerung von Kryptowerten"
    url: https://www.bundesfinanzministerium.de/Content/DE/Gesetzestexte/Gesetze_Gesetzesvorhaben/Abteilungen/Abteilung_IV/21_Legislaturperiode/2026-09-30-Reform-Besteuerung-Kryptowerte-PV/0-Gesetz.html
---

## Beispiel mit erfundenen Zahlen

Mara kauft im Februar und im September 2025 Bitcoin. 2026 verkauft sie einen Teil und tauscht einen anderen in Ether.

| 2026 | Gekauft am | Gewinn | Zählt? |
| --- | --- | --- | --- |
| 2. März: 0,05 BTC verkauft | 10.02.2025 | 1.480&nbsp;€ | nein, über ein Jahr |
| 2. März: 0,01 BTC verkauft | 01.09.2025 | 196&nbsp;€ | ja |
| 10. Juni: 0,01 BTC in Ether getauscht | 01.09.2025 | 990&nbsp;€ | ja |

Dazu kommen 120 Euro Gewinn aus einem Goldverkauf innerhalb eines Jahres. Zusammen sind das 1.306 Euro. Die Grenze von 1.000 Euro ist erreicht, also versteuert Mara die **ganzen 1.306 Euro** mit ihrem persönlichen Steuersatz. Die 1.480 Euro bleiben frei.

Steuerpflichtige Gewinne gehören in die Anlage SO der Steuererklärung. Ab der Erklärung für 2026 fragt sie laut Bundesregierung auch nach Verkäufen außerhalb der Haltefrist.

**Mit deinen Zahlen rechnen:** Die Tabelle kommt aus `pnpm steuern krypto beispiel/krypto-2026.json --jahr 2026`. Der Befehl zeigt zusätzlich 270 Euro aus Staking, die Mara auch versteuert. Trag deine Käufe und Verkäufe in eine eigene Datei ein. So ist die [Datei aufgebaut](https://github.com/hecker/steuer/blob/main/docs/kryptodatei.md). Verkäufe ab 2027 rechnet dieser Befehl nicht, solange das neue Gesetz offen ist. Ob Bitcoin privat oder in einer Holding mehr übrig lässt, zeigt `pnpm steuern aktienvergleich beispiel/aktienvergleich-bitcoin-2027.json` mit Annahmen und nach geltendem Recht. Alle Grenzen stehen in [Was geht nicht](https://github.com/hecker/steuer/blob/main/docs/was-geht-nicht.md). Mit einer KI im Terminal hilft die [Anleitung zur Geldanlage](https://github.com/hecker/steuer/blob/main/.agents/skills/geldanlage/SKILL.md).

## Die Regeln

- **Haltefrist:** Mara hat am 10. Februar 2025 gekauft. Steuerfrei verkaufen kann sie ab dem 11. Februar 2026.
- **Freigrenze:** Bei 999 Euro Gewinn zahlst du nichts, bei 1.000 Euro versteuerst du alles. Es zählt der Gewinn aus allen privaten Verkäufen des Jahres innerhalb der Frist, auch aus Gold.
- **Tausch:** Bitcoin gegen Ether oder gegen Waren ist ein Verkauf zum Marktwert. Für die neuen Coins beginnt die Frist von vorn. Maras Ether sind ab dem 11. Juni 2027 steuerfrei.
- **Reihenfolge:** Lässt sich der einzelne Coin nicht zuordnen, darfst du annehmen, dass die zuerst gekauften zuerst verkauft werden. Das gilt je Wallet.
- **Staking:** Erträge zählen mit dem Marktwert am Tag, an dem sie ankommen. Frei bleiben sie, wenn sie mit ähnlichen Einkünften zusammen unter 256 Euro im Jahr liegen. Auf die Haltefrist deiner Coins hat Staking keinen Einfluss.
- **Verluste:** Innerhalb der Frist zählen sie nur gegen Gewinne aus privaten Verkäufen, auch im Vorjahr und in späteren Jahren.

Das gilt für Coins im Privatvermögen. In einer Firma ist jeder Gewinn steuerpflichtig.

## Was sich ab 2027 ändern soll

**Das ist ein Entwurf und kein geltendes Recht.** Das Bundesfinanzministerium hat ihn am 30. September 2026 veröffentlicht. Auf seiner Seite war am 1. Januar 2027 noch kein Beschluss der Regierung vermerkt.

| Gekauft oder erhalten | Geplant |
| --- | --- |
| bis 31.12.2026 | Haltefrist von einem Jahr bleibt |
| ab 01.01.2027 | keine Haltefrist, 25&nbsp;% Steuer wie bei Aktien |

Die neuen Regeln sollen für die gängigen Kryptowerte gelten, die zum Tauschen oder Anlegen dienen. Ab 2028 sollen Anbieter die Steuer direkt einbehalten. Bis zu einem Gesetz kann sich alles ändern. Halte Käufe ab 2027 getrennt fest, damit du sie später zuordnen kannst.

## Häufige Fehler

- **Den Tausch vergessen.** Auch ohne einen Euro auf dem Konto kann Steuer anfallen.
- **Die Übersicht der Börse zu spät laden.** Manche Anbieter zeigen sie nur eine Zeit lang. Heb Kaufdatum, Preis, Gebühren und die Kursquelle auf.
- **Wallets vermischen.** Beim Umzug auf eine eigene Wallet bleibt das Kaufdatum gleich. Schreib es mit auf.
- **Einem Steuerreport blind vertrauen.** Fehlt dort eine Wallet, stimmt der Gewinn nicht.

## Wann du Hilfe holen solltest

Bei sehr vielen Käufen und Verkäufen, Mining, Lending, [Coins in einer Firma](/ratgeber/aktien-etf-bitcoin-in-gmbh), fehlenden Kaufdaten oder Gewinnen aus früheren Jahren, die du noch nicht angegeben hast.
