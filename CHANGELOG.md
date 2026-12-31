# Änderungsprotokoll

Was sich an Ergebnissen ändert und welche Fehler im Programm waren. Freigegebene Versionen liegen unter [Releases](https://github.com/hecker/steuern/releases).

Eine fehlerhafte Version trägt hier eine Warnung direkt unter ihrer Nummer.

## Noch nicht freigegeben

Vor der ersten Freigabe gab es keine festen Versionen. Verglichen wird mit dem ersten öffentlichen Stand vom 31.12.2026.

**Ergebnisse**

- EÜR und Voranmeldung: Geräte und Verträge, die auch privat genutzt werden, gehen jetzt mit `gemischteNutzung`. Buchungen ohne diese Angabe rechnen wie vorher.
- Holding: Reicht eine Rechnung bis 800 € in das nächste Jahr, musst du jetzt eine steuerliche Wahl angeben (`wahlrechte`). Vorher hat das Programm solche Kosten immer verteilt. Mit `verteilen` bleibt das Ergebnis gleich.
- Holding: Hat Konto 1600 aus dem Vorjahr einen Saldo, ist `abgrenzungNurHandelsbilanz` Pflicht.
- Holding: Eine Rechnung darf in mehreren Teilen bezahlt sein (`zahlungen`).

**Ausgabe**

- Jede Ausgabe nennt Version und Commit und sagt, ob der Stand freigegeben ist. Bei `--json` steht das unter `programm`, bei `--saldenliste` in den Meldungen statt in der Liste.
- Auch die Voranmeldung nennt jetzt, was nicht unterstützt ist. `pnpm steuern umfang` zeigt alles auf einmal.
- App: Belege ansehen, Buchungen suchen, Monate und Vorjahr vergleichen, Werte für „Mein ELSTER“ einzeln kopieren oder drucken. Ein dunkler Modus folgt der Einstellung des Systems. Die Rechenregeln sind gleich geblieben.

**Behobene Fehler**

- Windows: Pfade wie `~/Steuern/2026` wurden nicht in jeder Eingabeaufforderung gefunden.
- Fehler in Rechenergebnissen wurden bisher nicht gefunden.
